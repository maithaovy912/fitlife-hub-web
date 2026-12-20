// MEM-01 – API Hội viên (F07, F08, F09, F10)
// Tài liệu: docs/dto-member-kiosk.md (mục 1)
const { getPool, sql } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const SDT_RE = /^0\d{9}$/;
const CCCD_RE = /^\d{12}$/;
const MAHV_RE = /^HV/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const GIOI_TINH = ['Nam', 'Nữ', 'Khác'];
const FORBIDDEN_UPDATE = ['maHang', 'diemLoyalty', 'tongChiTieu12T']; // cột dẫn xuất DA-01..03

// latencyMs do utils/response.js tự thêm (qua req.getLatencyMs của middleware latency)
const ok = (req, res, data, message = 'Thành công', status = 200) =>
  sendSuccess(req, res, data, message, status);
const fail = (req, res, status, message, data = null) =>
  sendError(req, res, message, status, data);

// ---------- helpers ----------
function mapDbError(err) {
  const msg = (err.originalError && err.originalError.info && err.originalError.info.message) || err.message || '';
  if (err.number === 2627 || err.number === 2601) {
    if (msg.includes('UQ_HV_CCCD')) return [409, 'CCCD đã tồn tại'];
    if (msg.includes('UQ_HV_SDT')) return [409, 'Số điện thoại đã tồn tại'];
    if (msg.includes('UX_HV_Email')) return [409, 'Email đã tồn tại'];
    return [409, 'Dữ liệu bị trùng'];
  }
  if (err.number === 547) return [400, 'Dữ liệu vi phạm ràng buộc của hệ thống'];
  return null; // để error handler chung xử lý (500)
}

function duTuoi(ngaySinh, tuoiToiThieu) {
  const m = DATE_RE.exec(String(ngaySinh || '').trim());
  if (!m) return false;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);

  // Kiểm tra ngày lịch hợp lệ (tránh JS tự cuốn 2000-02-31 -> 2000-03-02)
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return false;
  }

  // Lấy ngày hiện tại theo giờ địa phương VN (UTC+7)
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const curYear = vnNow.getUTCFullYear();
  const curMonth = vnNow.getUTCMonth() + 1;
  const curDay = vnNow.getUTCDate();

  const targetYear = year + tuoiToiThieu;
  if (targetYear !== curYear) return targetYear < curYear;
  if (month !== curMonth) return month < curMonth;
  return day <= curDay;
}

function validateCreate(b) {
  const errs = [];
  if (!b.hoTen || !String(b.hoTen).trim()) errs.push('Họ tên không được để trống');
  if (!SDT_RE.test(b.sdt || '')) errs.push('SĐT phải gồm 10 chữ số, bắt đầu bằng 0');
  if (!CCCD_RE.test(b.cccd || '')) errs.push('CCCD phải gồm đúng 12 chữ số');
  if (!GIOI_TINH.includes(b.gioiTinh)) errs.push('Giới tính phải là Nam, Nữ hoặc Khác');
  if (!b.ngaySinh || !duTuoi(b.ngaySinh, 12)) errs.push('Ngày sinh không hợp lệ (YYYY-MM-DD) hoặc hội viên chưa đủ 12 tuổi');
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) errs.push('Email không hợp lệ');
  return errs;
}

function toMember(r) {
  return {
    maHV: r.MaHV, hoTen: r.HoTen, sdt: r.SDT, email: r.Email, cccd: r.CCCD,
    gioiTinh: r.GioiTinh, ngaySinh: r.NgaySinh, diaChi: r.DiaChi,
    ngayDangKy: r.NgayDangKy, tenHang: r.TenHang, diemLoyalty: r.DiemLoyalty,
    tongChiTieu12T: r.TongChiTieu12T, ngayCapNhatChiTieu: r.NgayCapNhatChiTieu,
  };
}

// ---------- F09: tìm kiếm ----------
exports.search = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return fail(req, res, 400, 'Thiếu từ khóa tìm kiếm (q)');
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 20, 1), 100);

    const pool = await getPool();
    const rq = pool.request()
      .input('offset', sql.Int, (page - 1) * size)
      .input('size', sql.Int, size);

    // Tách nhánh để SQL Server dùng Index Seek khi tìm theo MaHV / SDT / CCCD
    let whereClause;
    if (MAHV_RE.test(q)) {
      rq.input('qExact', sql.VarChar(10), q.toUpperCase());
      whereClause = 'hv.MaHV = @qExact';
    } else if (SDT_RE.test(q)) {
      rq.input('qExact', sql.VarChar(10), q);
      whereClause = 'hv.SDT = @qExact';
    } else if (CCCD_RE.test(q)) {
      rq.input('qExact', sql.VarChar(12), q);
      whereClause = 'hv.CCCD = @qExact';
    } else {
      const like = q.replace(/[\[%_]/g, (c) => '[' + c + ']'); // escape ký tự đặc biệt của LIKE
      rq.input('qName', sql.NVarChar(200), '%' + like + '%');
      whereClause = 'hv.HoTen LIKE @qName';
    }

    const r = await rq.query(`
      SELECT hv.MaHV, hv.HoTen, hv.SDT, hv.Email, hv.CCCD, h.TenHang, hv.DiemLoyalty,
             COUNT(*) OVER() AS Total
      FROM HOI_VIEN hv
      JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
      WHERE ${whereClause}
      ORDER BY hv.HoTen, hv.MaHV
      OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY`);

    const rows = r.recordset;
    return ok(req, res, {
      items: rows.map((x) => ({
        maHV: x.MaHV, hoTen: x.HoTen, sdt: x.SDT, email: x.Email, cccd: x.CCCD,
        tenHang: x.TenHang, diemLoyalty: x.DiemLoyalty,
      })),
      total: rows.length ? rows[0].Total : 0, page, size,
    });
  } catch (e) { next(e); }
};

// ---------- F10: chi tiết ----------
exports.getById = async (req, res, next) => {
  try {
    const pool = await getPool();
    const maHV = req.params.id;
    const hv = await pool.request().input('MaHV', sql.VarChar(10), maHV).query(`
      SELECT hv.MaHV, hv.HoTen, hv.SDT, hv.Email, hv.CCCD, hv.GioiTinh, hv.NgaySinh, hv.DiaChi,
             hv.NgayDangKy, hv.DiemLoyalty, hv.TongChiTieu12T, hv.NgayCapNhatChiTieu, h.TenHang
      FROM HOI_VIEN hv JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
      WHERE hv.MaHV = @MaHV`);
    if (!hv.recordset.length) return fail(req, res, 404, 'Không tìm thấy hội viên');

    const goi = await pool.request().input('MaHV', sql.VarChar(10), maHV).query(`
      SELECT d.MaHD, d.STT, g.TenGoi, g.LoaiGoi, d.NgayBatDau, d.NgayHetHan,
             d.SoBuoiPTConLai, d.DaSuDungSpa, d.TrangThai
      FROM DANG_KY_GOI d
      JOIN HOA_DON hd ON hd.MaHD = d.MaHD
      JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
      WHERE hd.MaHV = @MaHV
      ORDER BY d.NgayHetHan DESC`);

    return ok(req, res, {
      ...toMember(hv.recordset[0]),
      goiSoHuu: goi.recordset.map((d) => ({
        maHD: d.MaHD, stt: d.STT, tenGoi: d.TenGoi, loaiGoi: d.LoaiGoi,
        ngayBatDau: d.NgayBatDau, ngayHetHan: d.NgayHetHan,
        soBuoiPTConLai: d.SoBuoiPTConLai, daSuDungSpa: !!d.DaSuDungSpa, trangThai: d.TrangThai,
      })),
    });
  } catch (e) { next(e); }
};

// ---------- F07: đăng ký mới ----------
exports.create = async (req, res, next) => {
  const b = req.body || {};
  const errs = validateCreate(b);
  if (errs.length) return fail(req, res, 400, errs.join('; '));

  let tx;
  try {
    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    // Sinh MaHV: 'HV' + 8 chữ số (khóa để 2 request không sinh trùng mã)
    const idRes = await new sql.Request(tx).query(`
      SELECT 'HV' + RIGHT('00000000' + CAST(ISNULL(MAX(TRY_CAST(SUBSTRING(MaHV, 3, 8) AS INT)), 0) + 1 AS VARCHAR(8)), 8) AS MaHV
      FROM HOI_VIEN WITH (UPDLOCK, HOLDLOCK)`);
    const maHV = idRes.recordset[0].MaHV;

    await new sql.Request(tx)
      .input('MaHV', sql.VarChar(10), maHV)
      .input('HoTen', sql.NVarChar(100), String(b.hoTen).trim())
      .input('SDT', sql.VarChar(10), b.sdt)
      .input('Email', sql.VarChar(100), b.email ? String(b.email).trim() : null)
      .input('CCCD', sql.VarChar(12), b.cccd)
      .input('GioiTinh', sql.NVarChar(5), b.gioiTinh)
      .input('NgaySinh', sql.Date, b.ngaySinh)
      .input('DiaChi', sql.NVarChar(255), b.diaChi || null)
      .query(`
        INSERT INTO HOI_VIEN (MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi, MaHang)
        VALUES (@MaHV, @HoTen, @SDT, @Email, @CCCD, @GioiTinh, @NgaySinh, @DiaChi,
                (SELECT MaHang FROM HANG_HOI_VIEN WHERE TenHang = 'Silver'))`);

    await tx.commit();
    return ok(req, res, { maHV, tenHang: 'Silver', diemLoyalty: 0 }, 'Đăng ký hội viên thành công', 201);
  } catch (e) {
    if (tx) { try { await tx.rollback(); } catch (_) { /* đã rollback */ } }
    const mapped = mapDbError(e);
    if (mapped) return fail(req, res, mapped[0], mapped[1]);
    next(e);
  }
};

// ---------- F08: cập nhật hồ sơ ----------
exports.update = async (req, res, next) => {
  try {
    const b = req.body || {};
    const bad = FORBIDDEN_UPDATE.filter((k) => k in b);
    if (bad.length) return fail(req, res, 400, 'Không được sửa trực tiếp: ' + bad.join(', '));

    const sets = [];
    const pool = await getPool();
    const rq = pool.request().input('MaHV', sql.VarChar(10), req.params.id);

    if ('sdt' in b) {
      if (!SDT_RE.test(b.sdt || '')) return fail(req, res, 400, 'SĐT phải gồm 10 chữ số, bắt đầu bằng 0');
      sets.push('SDT = @SDT'); rq.input('SDT', sql.VarChar(10), b.sdt);
    }
    if ('email' in b) {
      if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return fail(req, res, 400, 'Email không hợp lệ');
      sets.push('Email = @Email'); rq.input('Email', sql.VarChar(100), b.email ? String(b.email).trim() : null);
    }
    if ('diaChi' in b) {
      sets.push('DiaChi = @DiaChi'); rq.input('DiaChi', sql.NVarChar(255), b.diaChi || null);
    }
    if (!sets.length) return fail(req, res, 400, 'Không có trường nào để cập nhật (sdt, email, diaChi)');

    const r = await rq.query(`UPDATE HOI_VIEN SET ${sets.join(', ')} WHERE MaHV = @MaHV`);
    if (r.rowsAffected[0] === 0) return fail(req, res, 404, 'Không tìm thấy hội viên');
    return ok(req, res, { maHV: req.params.id }, 'Cập nhật thành công');
  } catch (e) {
    const mapped = mapDbError(e);
    if (mapped) return fail(req, res, mapped[0], mapped[1]);
    next(e);
  }
};