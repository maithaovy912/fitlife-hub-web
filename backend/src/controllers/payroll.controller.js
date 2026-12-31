const { createHash } = require('node:crypto');
const { sql } = require('../config/db');
const { transaction, fail } = require('../services/staff');
const { sendSuccess, sendError } = require('../utils/response');

function period(req, action) {
  const { maCN, laQuanLy } = req.user;
  const input = action ? req.body : req.query;
  if (!maCN || !laQuanLy) fail(403, 'Bạn không phụ trách chi nhánh này.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'Thiếu thông tin kỳ lương.');
  for (const source of [req.query, input]) {
    for (const key of Object.keys(source)) {
      if (key.toLowerCase() === 'macn' && source[key] !== maCN)
        fail(403, 'Không được truy cập lương chi nhánh khác.');
      if (key.toLowerCase() === 'maqlduyet') fail(403, 'Người duyệt được xác định từ phiên đăng nhập.');
    }
  }
  const keys = ['maCN', 'thang', 'nam'];
  if (action) keys.push('version');
  if (action === 'approve' || action === 'trainer') keys.push('maNV');
  if (Object.keys(input).some((k) => !keys.includes(k)) || (action && Object.keys(req.query).length)) {
    fail(400, 'Tham số không hợp lệ.');
  }
  const { thang, nam, maNV, version } = input;
  const digits = (v) => (typeof v === 'string' || typeof v === 'number') && /^\d+$/.test(v);
  if (!digits(thang) || !digits(nam) || +thang < 1 || +thang > 12 || +nam < 2000 || +nam > 2100) {
    fail(400, 'Tháng phải từ 1 đến 12, năm từ 2000 đến 2100.');
  }
  if (
    (maNV !== undefined || action === 'trainer') &&
    (typeof maNV !== 'string' || !/^[A-Za-z0-9_-]{1,10}$/.test(maNV))
  )
    fail(400, 'Mã nhân viên không hợp lệ.');
  if (action && (typeof version !== 'string' || !version.trim())) fail(400, 'Thiếu phiên bản bảng lương.');
  return { maCN, thang: +thang, nam: +nam, maNV, version };
}

function request(tx, p) {
  return tx
    .request()
    .input('MaCN', sql.VarChar(10), p.maCN)
    .input('Thang', sql.TinyInt, p.thang)
    .input('Nam', sql.SmallInt, p.nam);
}

// Cùng quy tắc với SP18 và SP16: thuộc chi nhánh cuối tháng, tính buổi ở mọi chi nhánh.
async function snapshot(tx, p, writing) {
  const lock = writing ? 'WITH (HOLDLOCK)' : '';
  const {
    recordsets: [[clock], staff, sessions],
  } = await request(tx, p).query(`
    DECLARE @start date=DATEFROMPARTS(@Nam,@Thang,1), @end date=EOMONTH(DATEFROMPARTS(@Nam,@Thang,1));
    SELECT IIF(@start > CAST(GETDATE() AS date),1,0) AS future;
    SELECT ls.MaNV INTO #Team FROM dbo.LICH_SU_CONG_TAC ls ${lock}
      WHERE ls.MaCNMoi=@MaCN AND ls.NgayBatDau<=@end AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc>=@end);
    SELECT n.MaNV AS maNV,n.HoTen AS hoTen,n.ChucVu AS chucVu,n.LuongCoBan AS luongHienTai,
      h.DonGiaHoaHong AS donGiaHienTai, hh.SoBuoi AS soBuoi,hh.TongTien AS tienHoaHong,
      hh.TrangThaiDuyet AS trangThaiHoaHong, b.LuongCoBanApDung AS luongCoBan,
      b.DonGiaHoaHongApDung AS donGia, b.TongHoaHong AS tongHoaHong,b.TongLuong AS tongLuong,
      b.TrangThaiDuyet AS trangThai,b.MaQLDuyet AS maQLDuyet,CONVERT(char(10),b.NgayDuyet,23) AS ngayDuyet
    FROM #Team t JOIN dbo.NHAN_VIEN n ${lock} ON n.MaNV=t.MaNV
    LEFT JOIN dbo.HLV h ${lock} ON h.MaNV=t.MaNV
    LEFT JOIN dbo.HOA_HONG_HLV hh ${lock} ON hh.MaNV=t.MaNV AND hh.Thang=@Thang AND hh.Nam=@Nam
    LEFT JOIN dbo.BANG_LUONG b ${lock} ON b.MaNV=t.MaNV AND b.Thang=@Thang AND b.Nam=@Nam
    ORDER BY n.MaNV;
    SELECT l.MaHLV AS maNV,l.MaLH AS maLH,l.MaCN AS maCN,CONVERT(char(19),l.NgayGioTap,126) AS ngayGioTap
    FROM #Team t JOIN dbo.LICH_HEN_PT l ${lock} ON l.MaHLV=t.MaNV
    WHERE l.TrangThai=N'Đã hoàn thành' AND l.NgayGioTap>=@start AND l.NgayGioTap<DATEADD(month,1,@start)
    ORDER BY l.NgayGioTap,l.MaLH;`);
  if (clock.future) fail(400, 'Không thể chọn kỳ lương tương lai.');
  const byId = new Map(staff.map((row) => [row.maNV, { ...row, buoiDay: [] }]));
  for (const session of sessions) byId.get(session.maNV).buoiDay.push(session);
  const items = [...byId.values()];
  for (const row of items) {
    const approved = row.trangThai === 'Đã duyệt';
    row.canTinhLai =
      !approved &&
      row.donGiaHienTai != null &&
      (row.soBuoi !== row.buoiDay.length || row.tienHoaHong !== row.buoiDay.length * row.donGiaHienTai);
    row.canLapLai =
      !approved &&
      row.trangThai != null &&
      (row.luongCoBan !== row.luongHienTai ||
        row.donGia !== (row.donGiaHienTai ?? 0) ||
        row.tongHoaHong !== (row.tienHoaHong ?? 0));
  }
  const data = { maCN: p.maCN, thang: p.thang, nam: p.nam, items };
  return { ...data, version: createHash('sha256').update(JSON.stringify(data)).digest('hex') };
}

const procedures = {
  calculate: ['SP_HOAHONG_TinhChiNhanh', 'SoHLVCapNhat'],
  generate: ['SP_BANGLUONG_Lap', 'SoDongCapNhat'],
  approve: ['SP_BANGLUONG_Duyet', 'SoDongDuyet'],
  trainer: ['SP_BANGLUONG_Duyet', 'SoDongDuyet'],
};

async function apply(tx, user, p, action) {
  const current = await snapshot(tx, p, !!action);
  if (!action) return current;
  const rows = current.items.filter((r) => !p.maNV || r.maNV === p.maNV);
  if (p.maNV && !rows.length) fail(403, 'Nhân viên không thuộc chi nhánh ở cuối kỳ.');
  if (current.version !== p.version)
    fail(409, 'Dữ liệu đã thay đổi. Hãy tải lại và kiểm tra trước khi tiếp tục.');
  if (action === 'trainer' && rows[0].donGiaHienTai == null) fail(400, 'Nhân viên không phải HLV.');
  const approving = action === 'approve' || action === 'trainer';
  const pending = rows.filter((r) => r.trangThai !== 'Đã duyệt');
  if (action !== 'calculate' && pending.some((r) => r.canTinhLai))
    fail(409, 'Hãy tính lại hoa hồng trước khi lập hoặc duyệt lương.');
  if (approving && pending.some((r) => !r.trangThai || r.canLapLai))
    fail(409, 'Hãy lập lại bảng lương trước khi duyệt.');
  const [name, count] = procedures[action];
  const cmd = request(tx, p).output(count, sql.Int);
  if (approving)
    cmd.input('MaQLDuyet', sql.VarChar(10), user.maNV).input('MaNV', sql.VarChar(10), p.maNV ?? null);
  const { output } = await cmd.execute('dbo.' + name);
  return { ...(await snapshot(tx, p, false)), soDong: output[count] };
}

function endpoint(action) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const p = period(req, action);
      const data = await transaction(req.user, (tx) => apply(tx, req.user, p, action));
      return sendSuccess(req, res, data);
    } catch (err) {
      if (err.status) return sendError(req, res, err.message, err.status);
      const known = [err, ...(err.precedingErrors || [])].find((e) =>
        [50032, 50033, 50034, 50036, 50037, 50065, 50067].includes(e.number),
      );
      if (known) return sendError(req, res, known.message, [50033, 50065].includes(known.number) ? 400 : 409);
      if (err.number === 1205)
        return sendError(req, res, 'Dữ liệu đang được cập nhật. Vui lòng tải lại.', 409);
      console.error('Lỗi bảng lương', err.number || err.code || err.name);
      return sendError(req, res, 'Không thể xử lý bảng lương. Vui lòng thử lại.', 503);
    }
  };
}

exports.list = endpoint();
exports.calculate = endpoint('calculate');
exports.generate = endpoint('generate');
exports.approve = endpoint('approve');
exports.approveTrainer = endpoint('trainer');
