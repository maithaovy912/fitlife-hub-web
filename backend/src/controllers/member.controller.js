// MEM-01 – API Hội viên (F07, F08, F09, F10)
// Tài liệu: docs/dto-member-kiosk.md (mục 1)
const { getPool, sql } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const SDT_RE = /^0\d{9}$/;
const CCCD_RE = /^\d{12}$/;
const MAHV_RE = /^HV[A-Z0-9_]{1,8}$/i;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const GIOI_TINH = ['Nam', 'Nữ', 'Khác'];
const CREATE_FIELDS = new Set(['hoTen', 'sdt', 'email', 'cccd', 'gioiTinh', 'ngaySinh', 'diaChi']);
const UPDATE_FIELDS = new Set(['sdt', 'email', 'diaChi']);
const FORBIDDEN_UPDATE = new Set([
  'mahang', 'diemloyalty', 'tongchitieu12t', 'ngaydangky', 'ngaycapnhatchitieu',
]);

// latencyMs do utils/response.js tự thêm (qua req.getLatencyMs của middleware latency)
const ok = (req, res, data, message = 'Thành công', status = 200) =>
  sendSuccess(req, res, data, message, status);
const fail = (req, res, status, message, data = null) =>
  sendError(req, res, message, status, data);

// ---------- helpers ----------
function mapDbError(err) {
  const msg = (err.originalError && err.originalError.info && err.originalError.info.message) || err.message || '';
  const number = err.number || (err.originalError && err.originalError.info && err.originalError.info.number);
  if (number === 2627 || number === 2601) {
    if (msg.includes('UQ_HV_CCCD')) return [409, 'CCCD đã tồn tại'];
    if (msg.includes('UQ_HV_SDT')) return [409, 'Số điện thoại đã tồn tại'];
    if (msg.includes('UX_HV_Email')) return [409, 'Email đã tồn tại'];
    return [409, 'Dữ liệu bị trùng'];
  }
  if (number === 547) return [400, 'Dữ liệu vi phạm ràng buộc của hệ thống'];
  return null; // để error handler chung xử lý (500)
}

function getTodayVNDate() {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${vnNow.getUTCFullYear()}-${String(vnNow.getUTCMonth() + 1).padStart(2, '0')}-${String(vnNow.getUTCDate()).padStart(2, '0')}`;
}

function isValidDateOnly(ngaySinh) {
  if (typeof ngaySinh !== 'string') return false;
  const m = DATE_RE.exec(ngaySinh.trim());
  if (!m) return false;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day;
}

function duTuoi(ngaySinh, tuoiToiThieu) {
  if (!isValidDateOnly(ngaySinh)) return false;

  const [year, month, day] = ngaySinh.split('-').map(Number);
  const eligibleYear = year + tuoiToiThieu;
  const eligibleDay = month === 2 && day === 29 &&
    new Date(Date.UTC(eligibleYear, 1, 29)).getUTCMonth() !== 1 ? 28 : day;
  const eligibleDate = `${eligibleYear}-${String(month).padStart(2, '0')}-${String(eligibleDay).padStart(2, '0')}`;
  return eligibleDate <= getTodayVNDate();
}

function isOptionalText(value) {
  return value === undefined || value === null || typeof value === 'string';
}

function validateCreate(body) {
  const errs = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return ['Nội dung yêu cầu không hợp lệ'];
  }
  const unexpected = Object.keys(body).filter((key) => !CREATE_FIELDS.has(key));
  if (unexpected.length) errs.push(`Trường không được hỗ trợ: ${unexpected.join(', ')}`);

  if (typeof body.hoTen !== 'string' || !body.hoTen.trim()) {
    errs.push('Họ tên không được để trống');
  } else if (body.hoTen.trim().length > 100) {
    errs.push('Họ tên không được vượt quá 100 ký tự');
  }

  const sdt = typeof body.sdt === 'string' ? body.sdt.trim() : '';
  if (!SDT_RE.test(sdt)) errs.push('SĐT phải gồm 10 chữ số, bắt đầu bằng 0');

  const cccd = typeof body.cccd === 'string' ? body.cccd.trim() : '';
  if (!CCCD_RE.test(cccd)) errs.push('CCCD phải gồm đúng 12 chữ số');

  if (!GIOI_TINH.includes(body.gioiTinh)) errs.push('Giới tính phải là Nam, Nữ hoặc Khác');
  if (!duTuoi(body.ngaySinh, 12)) {
    errs.push('Ngày sinh không hợp lệ hoặc hội viên chưa đủ 12 tuổi');
  }

  if (!isOptionalText(body.email)) {
    errs.push('Email không hợp lệ');
  } else if (body.email && (
    body.email.trim().length > 100 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
  )) {
    errs.push('Email không hợp lệ hoặc vượt quá 100 ký tự');
  }

  if (!isOptionalText(body.diaChi) || (body.diaChi && body.diaChi.trim().length > 255)) {
    errs.push('Địa chỉ không hợp lệ hoặc vượt quá 255 ký tự');
  }
  return errs;
}

function parsePositiveQueryInt(value, name, defaultValue) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return null;
  if (name === 'size' && parsed > 100) return null;
  return parsed;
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
    if (typeof req.query.q !== 'string') return fail(req, res, 400, 'Thiếu từ khóa tìm kiếm (q)');
    const q = req.query.q.trim();
    if (!q) return fail(req, res, 400, 'Thiếu từ khóa tìm kiếm (q)');
    const page = parsePositiveQueryInt(req.query.page, 'page', 1);
    const size = parsePositiveQueryInt(req.query.size, 'size', 20);
    if (page === null) return fail(req, res, 400, 'page phải là số nguyên dương');
    if (size === null) return fail(req, res, 400, 'size phải là số nguyên từ 1 đến 100');
    if ((page - 1) * size > 2147483647) {
      return fail(req, res, 400, 'page và size vượt quá giới hạn phân trang');
    }

    const pool = await getPool();
    const rq = pool.request()
      .input('offset', sql.Int, (page - 1) * size)
      .input('size', sql.Int, size);
    const countRequest = pool.request();

    // Tách nhánh để SQL Server dùng Index Seek khi tìm theo MaHV / SDT / CCCD
    let whereClause;
    if (MAHV_RE.test(q)) {
      rq.input('qExact', sql.VarChar(10), q.toUpperCase());
      countRequest.input('qExact', sql.VarChar(10), q.toUpperCase());
      whereClause = 'hv.MaHV = @qExact';
    } else if (SDT_RE.test(q)) {
      rq.input('qExact', sql.VarChar(10), q);
      countRequest.input('qExact', sql.VarChar(10), q);
      whereClause = 'hv.SDT = @qExact';
    } else if (CCCD_RE.test(q)) {
      rq.input('qExact', sql.VarChar(12), q);
      countRequest.input('qExact', sql.VarChar(12), q);
      whereClause = 'hv.CCCD = @qExact';
    } else {
      const like = q.replace(/[\[%_]/g, (c) => '[' + c + ']'); // escape ký tự đặc biệt của LIKE
      rq.input('qName', sql.NVarChar(200), '%' + like + '%');
      countRequest.input('qName', sql.NVarChar(200), '%' + like + '%');
      whereClause = 'hv.HoTen LIKE @qName';
    }

    const [r, countResult] = await Promise.all([
      rq.query(`
      SELECT hv.MaHV, hv.HoTen, hv.SDT, hv.Email, hv.CCCD, h.TenHang, hv.DiemLoyalty
      FROM HOI_VIEN hv
      JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
      WHERE ${whereClause}
      ORDER BY hv.HoTen, hv.MaHV
      OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY`),
      countRequest.query(`SELECT COUNT(*) AS Total FROM HOI_VIEN hv WHERE ${whereClause}`),
    ]);

    const rows = r.recordset;
    return ok(req, res, {
      items: rows.map((x) => ({
        maHV: x.MaHV, hoTen: x.HoTen, sdt: x.SDT, email: x.Email, cccd: x.CCCD,
        tenHang: x.TenHang, diemLoyalty: x.DiemLoyalty,
      })),
      total: countResult.recordset[0].Total, page, size,
    });
  } catch (e) { next(e); }
};

// ---------- F10: chi tiết ----------
exports.getById = async (req, res, next) => {
  try {
    const maHV = req.params.id;
    if (maHV.length > 10) return fail(req, res, 404, 'Không tìm thấy hội viên');
    const pool = await getPool();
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
      SELECT ISNULL(MAX(TRY_CONVERT(INT, SUBSTRING(MaHV, 3, 8))), 0) AS LastNumber
      FROM HOI_VIEN WITH (UPDLOCK, HOLDLOCK)`);
    const nextNumber = idRes.recordset[0].LastNumber + 1;
    if (nextNumber > 99999999) {
      const error = new Error('Đã hết dải mã hội viên có thể cấp');
      error.statusCode = 409;
      throw error;
    }
    const maHV = `HV${String(nextNumber).padStart(8, '0')}`;

    await new sql.Request(tx)
      .input('MaHV', sql.VarChar(10), maHV)
      .input('HoTen', sql.NVarChar(100), String(b.hoTen).trim())
      .input('SDT', sql.VarChar(10), b.sdt.trim())
      .input('Email', sql.VarChar(100), b.email ? b.email.trim().toLowerCase() : null)
      .input('CCCD', sql.VarChar(12), b.cccd.trim())
      .input('GioiTinh', sql.NVarChar(5), b.gioiTinh)
      .input('NgaySinh', sql.Date, b.ngaySinh.trim())
      .input('DiaChi', sql.NVarChar(255), b.diaChi ? b.diaChi.trim() : null)
      .query(`
        INSERT INTO HOI_VIEN (MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi)
        VALUES (@MaHV, @HoTen, @SDT, @Email, @CCCD, @GioiTinh, @NgaySinh, @DiaChi)`);

    const member = await new sql.Request(tx)
      .input('MaHV', sql.VarChar(10), maHV)
      .query(`
        SELECT h.TenHang, hv.DiemLoyalty
        FROM HOI_VIEN hv
        JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
        WHERE hv.MaHV = @MaHV`);

    await tx.commit();
    return ok(req, res, {
      maHV,
      tenHang: member.recordset[0].TenHang,
      diemLoyalty: member.recordset[0].DiemLoyalty,
    }, 'Đăng ký hội viên thành công', 201);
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
    if (req.params.id.length > 10) return fail(req, res, 404, 'Không tìm thấy hội viên');
    const b = req.body || {};
    if (!b || typeof b !== 'object' || Array.isArray(b)) {
      return fail(req, res, 400, 'Nội dung yêu cầu không hợp lệ');
    }
    const bad = Object.keys(b).filter((key) => FORBIDDEN_UPDATE.has(key.toLowerCase()));
    if (bad.length) return fail(req, res, 400, 'Không được sửa trực tiếp: ' + bad.join(', '));
    const unsupported = Object.keys(b).filter((key) => !UPDATE_FIELDS.has(key));
    if (unsupported.length) return fail(req, res, 400, 'Trường không được hỗ trợ: ' + unsupported.join(', '));

    const sets = [];
    const pool = await getPool();
    const rq = pool.request().input('MaHV', sql.VarChar(10), req.params.id);

    if ('sdt' in b) {
      const sdt = typeof b.sdt === 'string' ? b.sdt.trim() : '';
      if (!SDT_RE.test(sdt)) return fail(req, res, 400, 'SĐT phải gồm 10 chữ số, bắt đầu bằng 0');
      sets.push('SDT = @SDT'); rq.input('SDT', sql.VarChar(10), sdt);
    }
    if ('email' in b) {
      if (!isOptionalText(b.email)) return fail(req, res, 400, 'Email không hợp lệ');
      const email = b.email ? b.email.trim().toLowerCase() : '';
      if (email && (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
        return fail(req, res, 400, 'Email không hợp lệ hoặc vượt quá 100 ký tự');
      }
      sets.push('Email = @Email'); rq.input('Email', sql.VarChar(100), email || null);
    }
    if ('diaChi' in b) {
      if (!isOptionalText(b.diaChi) || (b.diaChi && b.diaChi.trim().length > 255)) {
        return fail(req, res, 400, 'Địa chỉ không hợp lệ hoặc vượt quá 255 ký tự');
      }
      const diaChi = b.diaChi ? b.diaChi.trim() : '';
      sets.push('DiaChi = @DiaChi'); rq.input('DiaChi', sql.NVarChar(255), diaChi || null);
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