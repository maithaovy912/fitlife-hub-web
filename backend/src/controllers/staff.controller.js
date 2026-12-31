const bcrypt = require('bcryptjs');
const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const { transaction, list, profile, fail } = require('../services/staff');

function endpoint(action, message, status = 200) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      return sendSuccess(req, res, await action(req), message, status);
    } catch (err) {
      if (err.status) return sendError(req, res, err.message, err.status, err.data);
      if ([2601, 2627].includes(err.number))
        return sendError(req, res, 'Tên đăng nhập hoặc mã nhân viên đã tồn tại.', 409);
      console.error('Lỗi nhân sự', err.number || err.code || err.name);
      return sendError(req, res, 'Không thể xử lý yêu cầu nhân sự. Vui lòng thử lại.', 503);
    }
  };
}

function allow(body, fields) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((k) => !fields.includes(k))
  )
    fail(400, 'Có trường không được phép cập nhật.');
}

function text(value, max, optional = false) {
  if (optional && value == null) return null;
  const trimmed = typeof value === 'string' ? value.trim() : null;
  if (optional && trimmed === '') return null;
  if (!trimmed || trimmed.length > max) {
    fail(400, 'Thông tin trống hoặc quá dài.');
  }
  return trimmed;
}

function money(value, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum || value > 999999999999999) {
    fail(400, 'Lương hoặc đơn giá không hợp lệ.');
  }
  return value;
}

function bindProfile(request, body, trainer, self = false) {
  if (typeof body.sdt !== 'string' || !/^0\d{9}$/.test(body.sdt))
    fail(400, 'Số điện thoại phải có 10 số, bắt đầu bằng 0.');
  request.input('name', sql.NVarChar(100), text(body.hoTen, 100)).input('phone', sql.VarChar(10), body.sdt);
  if (!self) request.input('salary', sql.Decimal(15, 0), money(body.luongCoBan));
  if (trainer) {
    request
      .input('cert', sql.NVarChar(200), text(body.chungChi, 200, true))
      .input('specialty', sql.NVarChar(100), text(body.chuyenMon, 100, true))
      .input('rate', sql.Decimal(15, 0), money(body.donGiaHoaHong, 1));
  }
}

const trainerFields = ['chungChi', 'chuyenMon', 'donGiaHoaHong'];

exports.list = endpoint((req) => list(req.user, req.query));
exports.detail = endpoint(async (req) => profile(await getPool(), req.user, req.params.id));
exports.history = endpoint(async (req) => (await profile(await getPool(), req.user, req.params.id)).history);
exports.options = endpoint(async (req) => {
  const { recordset } = await (await getPool()).request().input('cn', sql.VarChar(10), req.user.maCN)
    .query(`SELECT MaCN AS maCN, TenCN AS tenCN FROM dbo.CHI_NHANH
      WHERE MaCN<>@cn AND TrangThai=N'Đang hoạt động' ORDER BY MaCN`);
  return recordset;
});

exports.create = endpoint(
  async ({ body, user }) => {
    const trainer = body?.chucVu === 'HLV';
    allow(body, [
      'hoTen',
      'sdt',
      'luongCoBan',
      'chucVu',
      'tenDangNhap',
      'matKhau',
      ...(trainer ? trainerFields : []),
    ]);
    if (!['HLV', 'Lễ tân', 'Nhân viên bán hàng'].includes(body.chucVu)) fail(400, 'Chức vụ không hợp lệ.');
    const name = text(body.tenDangNhap, 50);
    if (
      !/^[a-zA-Z0-9_.-]+$/.test(name) ||
      name.toLowerCase() === process.env.BGD_USERNAME?.trim().toLowerCase()
    ) {
      fail(400, 'Tên đăng nhập không hợp lệ hoặc đã được dành riêng.');
    }
    if (typeof body.matKhau !== 'string' || !body.matKhau.trim() || Buffer.byteLength(body.matKhau) > 72) {
      fail(400, 'Mật khẩu không được trống và tối đa 72 byte.');
    }
    const hash = await bcrypt.hash(body.matKhau, 10);
    return transaction(user, async (tx) => {
      const request = tx.request();
      bindProfile(request, { donGiaHoaHong: 100000, ...body }, trainer);
      const result = await request
        .input('cn', sql.VarChar(10), user.maCN)
        .input('role', sql.NVarChar(20), body.chucVu)
        .input('login', sql.VarChar(50), name)
        .input('hash', sql.VarChar(255), hash)
        .query(
          `
        DECLARE @next bigint, @id varchar(10);
        SELECT @next=ISNULL(MAX(TRY_CONVERT(bigint,SUBSTRING(MaNV,3,8))),0)+1
        FROM dbo.NHAN_VIEN WITH (UPDLOCK,HOLDLOCK) WHERE MaNV LIKE 'NV%';
        IF @next>99999999 THROW 50090, N'Hết mã nhân viên', 1;
        SET @id='NV'+CASE WHEN @next<10000 THEN RIGHT('0000'+CAST(@next AS varchar(8)),4)
                          ELSE CAST(@next AS varchar(8)) END;
        INSERT dbo.NHAN_VIEN (MaNV,HoTen,SDT,ChucVu,LuongCoBan) VALUES (@id,@name,@phone,@role,@salary);
        ` +
            (trainer
              ? 'INSERT dbo.HLV (MaNV,ChungChi,ChuyenMon,DonGiaHoaHong) VALUES (@id,@cert,@specialty,@rate);'
              : '') +
            `
        INSERT dbo.TAI_KHOAN (MaNV,TenDangNhap,MatKhau) VALUES (@id,@login,@hash);
        INSERT dbo.LICH_SU_CONG_TAC (MaNV,NgayBatDau,MaCNCu,MaCNMoi) VALUES (@id,CAST(GETDATE() AS date),NULL,@cn);
        SELECT @id AS maNV;`,
        );
      return profile(tx, user, result.recordset[0].maNV);
    });
  },
  'Đã tạo nhân viên và tài khoản.',
  201,
);

exports.update = endpoint(
  ({ body, user, params }) =>
    transaction(user, async (tx) => {
      const current = await profile(tx, user, params.id, true);
      const self = current.maNV === user.maNV;
      const trainer = current.chucVu === 'HLV';
      if (self && body && Object.hasOwn(body, 'luongCoBan')) fail(403, 'Không được tự sửa lương.');
      allow(body, [
        'version',
        'hoTen',
        'sdt',
        ...(self ? [] : ['luongCoBan']),
        ...(trainer ? trainerFields : []),
      ]);
      if (text(body.version, 64) !== current.version) {
        fail(409, 'Hồ sơ đã thay đổi. Vui lòng tải lại trước khi sửa.', { code: 'VERSION_CONFLICT' });
      }
      const request = tx.request().input('id', sql.VarChar(10), current.maNV);
      bindProfile(request, body, trainer, self);
      await request.query(
        'UPDATE dbo.NHAN_VIEN SET HoTen=@name, SDT=@phone' +
          (self ? '' : ', LuongCoBan=@salary') +
          ' WHERE MaNV=@id;' +
          (trainer
            ? 'UPDATE dbo.HLV SET ChungChi=@cert, ChuyenMon=@specialty, DonGiaHoaHong=@rate WHERE MaNV=@id;'
            : ''),
      );
      return profile(tx, user, current.maNV);
    }),
  'Đã cập nhật hồ sơ.',
);

exports.transfer = endpoint(async ({ body, user, params }) => {
  allow(body, ['maCNMoi', 'ngayBatDau']);
  const dest = text(body.maCNMoi, 10);
  const date = text(body.ngayBatDau, 10);
  if (!/^[A-Za-z0-9_-]+$/.test(dest) || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    fail(400, 'Chi nhánh hoặc ngày không hợp lệ.');
  return transaction(user, async (tx) => {
    const person = await profile(tx, user, params.id, true);
    if (person.chucVu === 'Quản lý chi nhánh') fail(403, 'Không thể điều chuyển quản lý.');
    // Giữ khóa đến khi SP kết thúc để không xếp hai kỳ tương lai cùng lúc.
    const {
      recordset: [check],
    } = await tx
      .request()
      .input('id', sql.VarChar(10), person.maNV)
      .input('dest', sql.VarChar(10), dest)
      .input('date', sql.VarChar(10), date).query(`DECLARE @today date=CAST(GETDATE() AS date);
        SELECT CASE WHEN TRY_CONVERT(date,@date,23)>=@today THEN 1 ELSE 0 END AS validDate,
          (SELECT TrangThai FROM dbo.CHI_NHANH WITH (HOLDLOCK) WHERE MaCN=@dest) AS status,
          COUNT(*) AS pending FROM dbo.LICH_SU_CONG_TAC WITH (UPDLOCK,HOLDLOCK)
          WHERE MaNV=@id AND NgayBatDau>@today;`);
    if (!check.validDate) fail(400, 'Ngày điều chuyển phải hợp lệ và từ hôm nay.');
    if (check.status !== 'Đang hoạt động') fail(400, 'Chi nhánh đích không tồn tại hoặc ngừng hoạt động.');
    if (check.pending) fail(409, 'Nhân viên đã có lịch điều chuyển chưa đến ngày hiệu lực.');
    const request = tx
      .request()
      .input('MaNV', sql.VarChar(10), person.maNV)
      .input('MaCNMoi', sql.VarChar(10), dest)
      .input('NgayBatDau', sql.Date, new Date(date))
      .output('MaLoi', sql.Int)
      .output('ThongBao', sql.NVarChar(255));
    // SP tự rollback cả giao dịch ngoài khi lỗi. Đọc các dòng trước khi
    // driver báo 266 để vẫn nhận được MaLoi và lịch PT của SP.
    const rows = [];
    const errors = [];
    request.stream = true;
    request.on('row', (row) => rows.push(row));
    request.on('error', (err) => errors.push(err));
    await request.execute('dbo.SP_DIEUCHUYEN_NHANSU');
    const { MaLoi, ThongBao } = rows[0] || {};
    const unexpected = errors.find((err) => err.number !== 266 || !MaLoi);
    if (unexpected) throw unexpected;
    if (MaLoi !== 0) {
      if (![50040, 50041, 50042, 50043, 50045].includes(MaLoi)) fail(500, 'Không thể ghi lịch sử công tác.');
      const lichCanXuLy = rows.slice(1).map((row) => ({
        maLH: row.MaLH,
        ngayGioTap: row.NgayGioTap.toISOString().slice(0, 19),
      }));
      fail(409, ThongBao, { maLoi: MaLoi, lichCanXuLy });
    }
    return { maNV: person.maNV, maCNCu: user.maCN, maCNMoi: dest, ngayBatDau: date, maLoi: MaLoi };
  });
}, 'Đã ghi nhận điều chuyển.');
