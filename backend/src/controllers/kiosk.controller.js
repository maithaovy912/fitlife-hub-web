// F21–F25 – API kiosk check-in/check-out và số khách hiện tại.
const { getPool, sql } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const SERVICE_TYPES = ['Gym', 'Yoga', 'GroupX', 'PT 1-1', 'Spa'];

function fail(req, res, status, message, data = null) {
  return sendError(req, res, message, status, data);
}

function readIdentifier(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 10) {
    return { error: `${name} không hợp lệ` };
  }
  return { value: value.trim() };
}

function readCheckInInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Nội dung yêu cầu không hợp lệ' };
  }
  const allowedFields = new Set(['maHV', 'maCuaVao', 'maCua', 'loaiVao']);
  const unexpected = Object.keys(body).filter((key) => !allowedFields.has(key));
  if (unexpected.length) {
    return { error: `Trường không được hỗ trợ: ${unexpected.join(', ')}` };
  }

  const maHV = readIdentifier(body.maHV, 'maHV');
  if (maHV.error) return maHV;
  const maCua = readIdentifier(body.maCuaVao ?? body.maCua, 'maCuaVao');
  if (maCua.error) return maCua;
  if (typeof body.loaiVao !== 'string' || !SERVICE_TYPES.includes(body.loaiVao)) {
    return { error: `loaiVao phải là một trong: ${SERVICE_TYPES.join(', ')}` };
  }
  return { value: { maHV: maHV.value, maCua: maCua.value, loaiVao: body.loaiVao } };
}

function readCheckOutInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Nội dung yêu cầu không hợp lệ' };
  }
  const unexpected = Object.keys(body).filter((key) => !['maHV', 'maCuaRa', 'maCua'].includes(key));
  if (unexpected.length) {
    return { error: `Trường không được hỗ trợ: ${unexpected.join(', ')}` };
  }
  const maHV = readIdentifier(body.maHV, 'maHV');
  if (maHV.error) return maHV;
  const maCua = readIdentifier(body.maCuaRa ?? body.maCua, 'maCuaRa');
  if (maCua.error) return maCua;
  return { value: { maHV: maHV.value, maCua: maCua.value } };
}

// GET /api/kiosk/gates
exports.listGates = async (req, res, next) => {
  const maCN = String(req.user?.maCN ?? req.user?.MaCN ?? '').trim();
  if (!maCN) return fail(req, res, 403, 'Tài khoản không có mã chi nhánh');

  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('MaCN', sql.VarChar(10), maCN)
      .query(`
        DECLARE @sql nvarchar(max) =
          N'SELECT MaCua, TenThietBi, MaCN FROM dbo.CUA_KIEM_SOAT WHERE MaCN = @MaCN';
        IF COL_LENGTH('dbo.CUA_KIEM_SOAT', 'TrangThai') IS NOT NULL
          SET @sql = N'SELECT MaCua, TenThietBi, MaCN, TrangThai
                       FROM dbo.CUA_KIEM_SOAT WHERE MaCN = @MaCN
                       ORDER BY CASE WHEN TrangThai IN (N''Đang hoạt động'', N''Hoạt động'', N''Active'')
                                     THEN 0 ELSE 1 END, MaCua';
        ELSE
          SET @sql += N' ORDER BY MaCua';
        EXEC sys.sp_executesql @sql, N'@MaCN varchar(10)', @MaCN = @MaCN;`);
    return sendSuccess(req, res, result.recordset.map(row => ({
      maCua: row.MaCua,
      tenThietBi: row.TenThietBi,
      maCN: row.MaCN,
    })), 'Lấy danh sách cửa kiểm soát thành công');
  } catch (err) {
    return next(err);
  }
};

async function getDoorBranch(pool, maCua) {
  const result = await pool.request()
    .input('MaCua', sql.VarChar(10), maCua)
    .query('SELECT MaCN FROM dbo.CUA_KIEM_SOAT WHERE MaCua = @MaCua');
  return result.recordset[0]?.MaCN ?? null;
}

function canAccessBranch(req, maCN) {
  const tokenMaCN = String(req.user?.maCN ?? req.user?.MaCN ?? '').trim();
  return Boolean(tokenMaCN && tokenMaCN === maCN);
}

function spValues(result, outputNames) {
  const row = result.recordset?.[0] || {};
  const values = {};
  for (const name of outputNames) {
    values[name] = result.output?.[name] ?? row[name];
  }
  return values;
}

function isSystemMessage(message) {
  return /^Lỗi hệ thống/i.test(message || '');
}

function checkInFailureStatus(message) {
  if (isSystemMessage(message)) return 500;
  const normalized = String(message || '').toLocaleLowerCase('vi');
  if (normalized.includes('không tìm thấy hội viên')) return 404;
  if (normalized.includes('đang có lượt vào chưa quét ra')
    || normalized.includes('quét lại quá nhanh')) {
    return 409;
  }
  if (normalized.includes('không có gói')
    || normalized.includes('không có lịch pt')
    || normalized.includes('không có vé spa')
    || normalized.includes('vé spa đã được sử dụng')) {
    return 403;
  }
  return 403;
}

function checkOutFailureStatus(message) {
  if (isSystemMessage(message)) return 500;
  if (String(message || '').includes('không thuộc chi nhánh')) return 403;
  return 409;
}

// POST /api/kiosk/checkin
exports.checkIn = async (req, res, next) => {
  const input = readCheckInInput(req.body);
  if (input.error) return fail(req, res, 400, input.error);

  try {
    const pool = await getPool();
    const branch = String(req.user?.maCN ?? req.user?.MaCN ?? '').trim();
    const result = await pool.request()
      .input('MaHV', sql.VarChar(10), input.value.maHV)
      .input('MaCuaVao', sql.VarChar(10), input.value.maCua)
      .input('LoaiVao', sql.NVarChar(10), input.value.loaiVao)
      .input('UserBranch', sql.VarChar(10), branch)
      .query(`
        DECLARE @MaCN varchar(10), @KetQua int, @ThongBao nvarchar(255), @TenHoiVien nvarchar(100);
        SELECT @MaCN = MaCN FROM dbo.CUA_KIEM_SOAT WHERE MaCua = @MaCuaVao;
        SELECT @MaCN AS MaCN;
        IF @MaCN IS NULL OR @MaCN <> @UserBranch RETURN;

        EXEC dbo.SP_CHECKIN_QuetVao @MaHV, @MaCuaVao, @LoaiVao,
             @KetQua OUTPUT, @ThongBao OUTPUT, @TenHoiVien OUTPUT;
        IF @KetQua = 1
          SELECT h.TenHang, ci.ThoiGianVao
          FROM dbo.CHECK_IN ci
          JOIN dbo.HOI_VIEN hv ON hv.MaHV = ci.MaHV
          JOIN dbo.HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
          WHERE ci.MaHV = @MaHV AND ci.MaCuaVao = @MaCuaVao
            AND ci.MaCN = @MaCN AND ci.ThoiGianRa IS NULL;`);
    const [door, outcome, openVisits] = result.recordsets;
    if (!door[0].MaCN) return fail(req, res, 404, 'Không tìm thấy cửa kiểm soát');
    if (!canAccessBranch(req, door[0].MaCN)) {
      return fail(req, res, 403, 'Bạn không có quyền thao tác cửa của chi nhánh khác');
    }

    const values = outcome[0];
    const message = values.ThongBao || 'Check-in không thành công';
    if (Number(values.KetQua) !== 1) {
      return fail(req, res, checkInFailureStatus(message), message);
    }

    const checkIn = openVisits?.[0];
    if (!checkIn) {
      return fail(req, res, 500, 'SP check-in thành công nhưng không tìm thấy lượt vào vừa ghi');
    }

    return sendSuccess(req, res, {
      maHV: input.value.maHV,
      maCuaVao: input.value.maCua,
      tenHoiVien: values.TenHoiVien,
      tenHang: checkIn.TenHang,
      gioVao: checkIn.ThoiGianVao,
    }, message);
  } catch (err) {
    return next(err);
  }
};

// POST /api/kiosk/checkout
exports.checkOut = async (req, res, next) => {
  const input = readCheckOutInput(req.body);
  if (input.error) return fail(req, res, 400, input.error);

  try {
    const pool = await getPool();
    const maCN = await getDoorBranch(pool, input.value.maCua);
    if (!maCN) return fail(req, res, 404, 'Không tìm thấy cửa kiểm soát');
    if (!canAccessBranch(req, maCN)) {
      return fail(req, res, 403, 'Bạn không có quyền thao tác cửa của chi nhánh khác');
    }

    const result = await pool.request()
      .input('MaHV', sql.VarChar(10), input.value.maHV)
      .input('MaCuaRa', sql.VarChar(10), input.value.maCua)
      .output('KetQua', sql.Int)
      .output('ThoiLuongTap', sql.Int)
      .output('ThongBao', sql.NVarChar(255))
      .execute('dbo.SP_CHECKIN_QuetRa');

    const values = spValues(result, ['KetQua', 'ThoiLuongTap', 'ThongBao']);
    const message = values.ThongBao || 'Check-out không thành công';
    if (Number(values.KetQua) !== 1) {
      return fail(req, res, checkOutFailureStatus(message), message);
    }

    return sendSuccess(req, res, {
      maHV: input.value.maHV,
      maCuaRa: input.value.maCua,
      thoiLuongTap: values.ThoiLuongTap,
    }, message);
  } catch (err) {
    return next(err);
  }
};

// GET /api/branches/:maCN/occupancy
exports.getOccupancy = async (req, res, next) => {
  const parsedMaCN = readIdentifier(req.params.maCN, 'maCN');
  if (parsedMaCN.error) return fail(req, res, 400, parsedMaCN.error);

  if (!canAccessBranch(req, parsedMaCN.value)) {
    return fail(req, res, 403, 'Bạn không có quyền xem dữ liệu của chi nhánh khác');
  }

  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('MaCN', sql.VarChar(10), parsedMaCN.value)
      .query(`
        SELECT MaCN, SoKhachHienTai, SucChuaToiDa, TyLeLapDay, CanhBao
        FROM dbo.FN_CHECKIN_DemKhachHienTai(@MaCN)`);
    const row = result.recordset[0];
    if (!row) return fail(req, res, 404, 'Không tìm thấy chi nhánh');

    const soKhachHienTai = Number(row.SoKhachHienTai);
    const sucChuaToiDa = Number(row.SucChuaToiDa);
    return sendSuccess(req, res, {
      maCN: row.MaCN,
      soKhachHienTai,
      sucChuaToiDa,
      tyLeLapDay: Number(row.TyLeLapDay),
      canhBao: row.CanhBao ?? null,
      quaTai: soKhachHienTai >= sucChuaToiDa,
    }, 'Lấy số khách đang có mặt thành công');
  } catch (err) {
    return next(err);
  }
};
