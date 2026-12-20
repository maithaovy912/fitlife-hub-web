// PT-02 / PT-03 – API Lịch HLV, Đặt/Hủy, Xác nhận Hoàn thành & Đánh giá PT (F16–F20)
// Đồng bộ 100% với SP thật: SP_LICHHEN_DatLich (SP06), SP_LICHHEN_HuyLich (SP07), SP_LICHHEN_XacNhanHoanThanh (SP08)
const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

const PT_STATUS = {
  BOOKED: 'Đã đặt',
  COMPLETED: 'Đã hoàn thành',
  CANCELLED: 'Hủy',
};

const VALID_STATUS_SET = new Set(Object.values(PT_STATUS));

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function pickField(obj, ...keys) {
  if (!obj) return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      return obj[key];
    }
  }
  return undefined;
}

function parsePositiveInt(rawVal, fieldName) {
  const num = Number(rawVal);
  if (!Number.isInteger(num) || num <= 0) {
    throw createHttpError(400, `${fieldName} phải là số nguyên dương hợp lệ`);
  }
  return num;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function resolveBranchScope(user, requestedMaCN) {
  const cleanReq = typeof requestedMaCN === 'string' ? requestedMaCN.trim() : requestedMaCN;
  if (!user.maCN) {
    throw createHttpError(403, 'Không xác định được chi nhánh công tác của nhân viên');
  }
  if (cleanReq && cleanReq !== user.maCN) {
    throw createHttpError(403, 'Bạn không có quyền thao tác dữ liệu của chi nhánh khác');
  }
  return user.maCN;
}

function getTodayVNDateStr() {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${vnNow.getUTCFullYear()}-${pad2(vnNow.getUTCMonth() + 1)}-${pad2(vnNow.getUTCDate())}`;
}

function parseDateOnly(rawDate) {
  if (!rawDate) {
    return getTodayVNDateStr();
  }
  const str = String(rawDate).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    throw createHttpError(400, 'Định dạng ngày không hợp lệ (yêu cầu YYYY-MM-DD)');
  }
  const dt = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== str) {
    throw createHttpError(400, 'Ngày không hợp lệ');
  }
  return str;
}

// Parse wall-clock datetime (giờ VN) thành Date UTC tương ứng để node-mssql (useUTC=true)
// ghi đúng y giờ địa phương vào cột DATETIME2(0) của SQL Server, không bị lệch -7 giờ.
function parseWallClockDateTime(rawDateTime) {
  if (!rawDateTime) {
    throw createHttpError(400, 'Vui lòng cung cấp thời gian hẹn tập (ngayGioTap)');
  }
  const str = String(rawDateTime).trim();

  // Dạng wall-clock không có timezone: YYYY-MM-DDTHH:mm[:ss] hoặc YYYY-MM-DD HH:mm[:ss]
  const localMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const [, yStr, mStr, dStr, hhStr, mmStr, ssStr = '00'] = localMatch;
    const y = Number(yStr);
    const m = Number(mStr);
    const d = Number(dStr);
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    const ss = Number(ssStr);
    const utcDate = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
    if (
      Number.isNaN(utcDate.getTime()) ||
      utcDate.getUTCFullYear() !== y ||
      utcDate.getUTCMonth() + 1 !== m ||
      utcDate.getUTCDate() !== d ||
      utcDate.getUTCHours() !== hh ||
      utcDate.getUTCMinutes() !== mm ||
      utcDate.getUTCSeconds() !== ss
    ) {
      throw createHttpError(400, 'Thời gian ngayGioTap không hợp lệ');
    }
    return {
      sqlDate: utcDate,
      wallClockStr: `${yStr}-${mStr}-${dStr}T${hhStr}:${mmStr}:${ssStr}`,
    };
  }

  // Dạng có timezone (Z hoặc ±HH:mm) -> quy đổi về wall-clock giờ VN (+07:00)
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    throw createHttpError(400, 'Định dạng ngayGioTap không hợp lệ (yêu cầu YYYY-MM-DDTHH:mm:ss)');
  }
  const vnMs = parsed.getTime() + 7 * 60 * 60 * 1000;
  const vnDate = new Date(vnMs);
  const wallClockStr = `${vnDate.getUTCFullYear()}-${pad2(vnDate.getUTCMonth() + 1)}-${pad2(vnDate.getUTCDate())}T${pad2(vnDate.getUTCHours())}:${pad2(vnDate.getUTCMinutes())}:${pad2(vnDate.getUTCSeconds())}`;
  return {
    sqlDate: new Date(Date.UTC(
      vnDate.getUTCFullYear(),
      vnDate.getUTCMonth(),
      vnDate.getUTCDate(),
      vnDate.getUTCHours(),
      vnDate.getUTCMinutes(),
      vnDate.getUTCSeconds()
    )),
    wallClockStr,
  };
}

// Chuyển DATETIME2(0) từ mssql (useUTC=true) về chuỗi wall-clock YYYY-MM-DDTHH:mm:ss
function formatSqlDateTime(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return `${val.getUTCFullYear()}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())}T${pad2(val.getUTCHours())}:${pad2(val.getUTCMinutes())}:${pad2(val.getUTCSeconds())}`;
  }
  return String(val);
}

function formatSqlDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return `${val.getUTCFullYear()}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())}`;
  }
  return String(val).slice(0, 10);
}

// Sinh danh sách khung giờ tròn 60 phút nằm trọn trong [gioMo, gioDong]
function buildHourlySlots(gioMo, gioDong) {
  const [openH, openM] = String(gioMo || '05:30').split(':').map(Number);
  const [closeH, closeM] = String(gioDong || '22:00').split(':').map(Number);
  const openTotal = openH * 60 + openM;
  const closeTotal = closeH * 60 + closeM;

  const firstHour = openM === 0 ? openH : openH + 1;
  const slots = [];
  for (let h = firstHour; h * 60 + 60 <= closeTotal; h += 1) {
    if (h * 60 >= openTotal) {
      slots.push(`${pad2(h)}:00`);
    }
  }
  return slots;
}

async function checkBookingAccess(pool, maLH, user, { trainerSelfOnly = false, allowMissingInMock = false } = {}) {
  const isMockMode = allowMissingInMock && process.env.USE_MOCK_SP === 'true';
  try {
    const result = await pool
      .request()
      .input('MaLH', sql.Int, maLH)
      .query(`
        SELECT lh.MaLH, lh.MaHD, lh.STT, lh.MaHLV, lh.MaCN, lh.NgayGioTap,
               lh.TrangThai, lh.DiemDanhGia, dkg.SoBuoiPTConLai
        FROM LICH_HEN_PT lh
        LEFT JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
        WHERE lh.MaLH = @MaLH
      `);

    const booking = result.recordset[0];
    if (!booking) {
      if (isMockMode) return null;
      throw createHttpError(404, 'Không tìm thấy lịch hẹn PT');
    }

    if (user.chucVu === ROLES.TRAINER) {
      if (trainerSelfOnly && booking.MaHLV !== user.maNV) {
        throw createHttpError(403, 'HLV chỉ được thao tác trên lịch hẹn của chính mình');
      }
      return booking;
    }

    if (!user.maCN || booking.MaCN !== user.maCN) {
      throw createHttpError(403, 'Bạn không có quyền thao tác lịch hẹn của chi nhánh khác');
    }

    return booking;
  } catch (err) {
    if (err.number === 208 && isMockMode) {
      return null;
    }
    throw err;
  }
}

async function fetchRemainingPTSessions(pool, maHD, stt) {
  if (!maHD || !stt) return null;
  try {
    const res = await pool
      .request()
      .input('MaHD', sql.VarChar(15), maHD)
      .input('STT', sql.SmallInt, stt)
      .query('SELECT SoBuoiPTConLai FROM DANG_KY_GOI WHERE MaHD = @MaHD AND STT = @STT');
    return res.recordset?.[0]?.SoBuoiPTConLai ?? null;
  } catch (_) {
    return null;
  }
}

function handleControllerError(req, res, next, err) {
  if (err && err.name === 'RequestError') {
    if (err.number === 2627 || err.number === 2601 || err.number === 1205) {
      return sendError(req, res, 'Khung giờ này của HLV hoặc hội viên đã có người đặt', 409);
    }
    if (err.number === 547) {
      return sendError(req, res, 'Dữ liệu tham chiếu hoặc ràng buộc toàn vẹn không hợp lệ', 400);
    }
  }
  return next(err);
}

// F16: Tra cứu lịch trống & lịch đã đặt của HLV tại chi nhánh
async function getSchedule(req, res, next) {
  try {
    const rawMaCN = pickField(req.query, 'maCN', 'MaCN');
    const maHLV = req.params.maHLV || pickField(req.query, 'maHLV', 'MaHLV') || null;
    const rawNgay = pickField(req.query, 'ngay', 'Ngay') || pickField(req.query, 'ngayGioTap', 'NgayGioTap');

    const targetMaCN = resolveBranchScope(req.user, rawMaCN);
    const ngay = rawNgay && String(rawNgay).length > 10
      ? parseDateOnly(String(rawNgay).slice(0, 10))
      : parseDateOnly(rawNgay);

    const pool = await getPool();

    const branchResult = await pool
      .request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .query(`
        SELECT MaCN, TenCN,
               CONVERT(VARCHAR(5), GioMo, 108) AS GioMo,
               CONVERT(VARCHAR(5), GioDong, 108) AS GioDong
        FROM CHI_NHANH
        WHERE MaCN = @MaCN
      `);

    const branch = branchResult.recordset[0];
    if (!branch) {
      return sendError(req, res, 'Chi nhánh không tồn tại', 404);
    }

    const trainersResult = await pool
      .request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('Ngay', sql.Date, ngay)
      .input('MaHLV', sql.VarChar(10), maHLV)
      .query(`
        SELECT nv.MaNV AS MaHLV, nv.HoTen, h.ChuyenMon, h.ChungChi
        FROM HLV h
        JOIN NHAN_VIEN nv ON nv.MaNV = h.MaNV
        JOIN LICH_SU_CONG_TAC ct ON ct.MaNV = h.MaNV
        WHERE ct.MaCNMoi = @MaCN
          AND ct.NgayBatDau <= @Ngay
          AND (ct.NgayKetThuc IS NULL OR ct.NgayKetThuc >= @Ngay)
          AND (@MaHLV IS NULL OR h.MaNV = @MaHLV)
        ORDER BY nv.HoTen, nv.MaNV
      `);

    // Dùng điều kiện khoảng SARGable trên NgayGioTap để tận dụng index
    const bookingsResult = await pool
      .request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('Ngay', sql.Date, ngay)
      .input('MaHLV', sql.VarChar(10), maHLV)
      .query(`
        SELECT lh.MaLH, lh.MaHD, lh.STT, lh.MaHLV, lh.NgayGioTap, lh.TrangThai,
               hd.MaHV, hv.HoTen AS TenHoiVien
        FROM LICH_HEN_PT lh
        JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
        JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
        JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
        WHERE lh.MaCN = @MaCN
          AND lh.NgayGioTap >= CAST(@Ngay AS DATETIME2(0))
          AND lh.NgayGioTap < DATEADD(DAY, 1, CAST(@Ngay AS DATETIME2(0)))
          AND lh.TrangThai <> N'Hủy'
          AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
        ORDER BY lh.NgayGioTap, lh.MaLH
      `);

    return sendSuccess(req, res, {
      maCN: branch.MaCN,
      tenCN: branch.TenCN,
      ngay,
      gioMo: branch.GioMo,
      gioDong: branch.GioDong,
      khungGio: buildHourlySlots(branch.GioMo, branch.GioDong),
      huanLuyenVien: trainersResult.recordset.map((t) => ({
        maHLV: t.MaHLV,
        hoTen: t.HoTen,
        chuyenMon: t.ChuyenMon,
        chungChi: t.ChungChi,
      })),
      lichDaDat: bookingsResult.recordset.map((b) => ({
        maLH: b.MaLH,
        maHD: b.MaHD,
        stt: b.STT,
        maHLV: b.MaHLV,
        ngayGioTap: formatSqlDateTime(b.NgayGioTap),
        trangThai: b.TrangThai,
        maHV: b.MaHV,
        tenHoiVien: b.TenHoiVien,
      })),
    }, 'Lấy lịch HLV thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// Danh sách lịch hẹn PT phục vụ màn hình quản lý buổi tập (SCR-41, SCR-42)
async function listBookings(req, res, next) {
  try {
    const rawMaCN = pickField(req.query, 'maCN', 'MaCN');
    const rawMaHLV = pickField(req.query, 'maHLV', 'MaHLV') || null;
    const maHV = pickField(req.query, 'maHV', 'MaHV') || null;
    const trangThai = pickField(req.query, 'trangThai', 'TrangThai') || null;
    const tuNgayRaw = pickField(req.query, 'tuNgay', 'TuNgay');
    const denNgayRaw = pickField(req.query, 'denNgay', 'DenNgay');
    const rawChuaDanhGia = pickField(req.query, 'chuaDanhGia', 'ChuaDanhGia');
    const rawSort = String(pickField(req.query, 'sort', 'Sort') || 'desc').trim().toLowerCase();

    if (trangThai && !VALID_STATUS_SET.has(trangThai)) {
      return sendError(req, res, "Trạng thái phải thuộc {'Đã đặt', 'Đã hoàn thành', 'Hủy'}", 400);
    }

    let filterChuaDanhGia = null;
    if (rawChuaDanhGia !== undefined) {
      const normalized = String(rawChuaDanhGia).trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') {
        filterChuaDanhGia = 1;
      } else if (normalized === 'false' || normalized === '0') {
        filterChuaDanhGia = 0;
      } else {
        return sendError(req, res, 'chuaDanhGia phải là true hoặc false', 400);
      }
    }

    const orderDir = rawSort === 'asc' ? 'ASC' : 'DESC';

    const tuNgay = tuNgayRaw ? parseDateOnly(tuNgayRaw) : null;
    const denNgay = denNgayRaw ? parseDateOnly(denNgayRaw) : null;
    if (tuNgay && denNgay && tuNgay > denNgay) {
      return sendError(req, res, 'tuNgay không được lớn hơn denNgay', 400);
    }

    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const size = Math.min(100, Math.max(1, parseInt(req.query.size || '20', 10) || 20));
    const offset = (page - 1) * size;

    let scopedMaCN = null;
    let scopedMaHLV = rawMaHLV;

    if (req.user.chucVu === ROLES.TRAINER) {
      scopedMaHLV = req.user.maNV;
    } else {
      scopedMaCN = resolveBranchScope(req.user, rawMaCN);
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), scopedMaCN)
      .input('MaHLV', sql.VarChar(10), scopedMaHLV)
      .input('MaHV', sql.VarChar(10), maHV)
      .input('TrangThai', sql.NVarChar(20), trangThai)
      .input('TuNgay', sql.Date, tuNgay)
      .input('DenNgay', sql.Date, denNgay)
      .input('ChuaDanhGia', sql.Bit, filterChuaDanhGia)
      .input('Offset', sql.Int, offset)
      .input('Size', sql.Int, size)
      .query(`
        SELECT lh.MaLH, lh.MaHD, lh.STT, lh.MaCN, cn.TenCN,
               lh.MaHLV, nv.HoTen AS TenHLV,
               hd.MaHV, hv.HoTen AS TenHoiVien, hv.SDT AS SdtHoiVien,
               dkg.SoBuoiPTConLai,
               lh.NgayGioTap, lh.TrangThai, lh.DiemDanhGia, lh.NhanXet, lh.NgayDanhGia,
               COUNT(*) OVER() AS Total
        FROM LICH_HEN_PT lh
        JOIN CHI_NHANH cn ON cn.MaCN = lh.MaCN
        JOIN NHAN_VIEN nv ON nv.MaNV = lh.MaHLV
        JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
        JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
        JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
        WHERE (@MaCN IS NULL OR lh.MaCN = @MaCN)
          AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
          AND (@MaHV IS NULL OR hd.MaHV = @MaHV)
          AND (@TrangThai IS NULL OR lh.TrangThai = @TrangThai)
          AND (@TuNgay IS NULL OR lh.NgayGioTap >= CAST(@TuNgay AS DATETIME2(0)))
          AND (@DenNgay IS NULL OR lh.NgayGioTap < DATEADD(DAY, 1, CAST(@DenNgay AS DATETIME2(0))))
          AND (
                @ChuaDanhGia IS NULL
             OR (@ChuaDanhGia = 1 AND lh.DiemDanhGia IS NULL)
             OR (@ChuaDanhGia = 0 AND lh.DiemDanhGia IS NOT NULL)
          )
        ORDER BY lh.NgayGioTap ${orderDir}, lh.MaLH ${orderDir}
        OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY
      `);

    const rows = result.recordset || [];
    const total = rows.length > 0 ? rows[0].Total : 0;

    return sendSuccess(req, res, {
      items: rows.map((row) => ({
        maLH: row.MaLH,
        maHD: row.MaHD,
        stt: row.STT,
        maCN: row.MaCN,
        tenCN: row.TenCN,
        maHLV: row.MaHLV,
        tenHLV: row.TenHLV,
        maHV: row.MaHV,
        tenHoiVien: row.TenHoiVien,
        sdtHoiVien: row.SdtHoiVien,
        soBuoiPTConLai: row.SoBuoiPTConLai,
        ngayGioTap: formatSqlDateTime(row.NgayGioTap),
        trangThai: row.TrangThai,
        diemDanhGia: row.DiemDanhGia,
        nhanXet: row.NhanXet,
        ngayDanhGia: formatSqlDateTime(row.NgayDanhGia),
      })),
      total,
      page,
      size,
    }, 'Lấy danh sách lịch hẹn PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// Tra nhanh các gói PT 1-1 đang hiệu lực của 1 hội viên để hỗ trợ form đặt lịch (SCR-41)
async function getMemberPTPackages(req, res, next) {
  try {
    const maHV = String(req.params.maHV || '').trim();
    if (!maHV || maHV.length > 10) {
      return sendError(req, res, 'Mã hội viên (maHV) không hợp lệ', 400);
    }

    const pool = await getPool();
    const hvRes = await pool
      .request()
      .input('MaHV', sql.VarChar(10), maHV)
      .query('SELECT MaHV, HoTen, SDT FROM HOI_VIEN WHERE MaHV = @MaHV');

    const hv = hvRes.recordset?.[0];
    if (!hv) {
      return sendError(req, res, 'Không tìm thấy hội viên', 404);
    }

    const pkgRes = await pool
      .request()
      .input('MaHV', sql.VarChar(10), maHV)
      .query(`
        SELECT dkg.MaHD, dkg.STT, dkg.MaGoi, g.TenGoi, g.SoBuoiPT,
               dkg.NgayBatDau, dkg.NgayHetHan, dkg.SoBuoiPTConLai, dkg.TrangThai
        FROM DANG_KY_GOI dkg
        JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
        JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
        WHERE hd.MaHV = @MaHV
          AND g.LoaiGoi = N'PT 1-1'
          AND dkg.TrangThai = N'Đang hiệu lực'
        ORDER BY dkg.NgayBatDau ASC, dkg.MaHD ASC, dkg.STT ASC
      `);

    return sendSuccess(req, res, {
      hoiVien: {
        maHV: hv.MaHV,
        hoTen: hv.HoTen,
        sdt: hv.SDT,
      },
      goiPT: pkgRes.recordset.map((p) => ({
        maHD: p.MaHD,
        stt: p.STT,
        maGoi: p.MaGoi,
        tenGoi: p.TenGoi,
        soBuoiPT: p.SoBuoiPT,
        soBuoiPTConLai: p.SoBuoiPTConLai,
        ngayBatDau: formatSqlDate(p.NgayBatDau),
        ngayHetHan: formatSqlDate(p.NgayHetHan),
        trangThai: p.TrangThai,
      })),
    }, 'Lấy danh sách gói PT của hội viên thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F17: Đặt lịch hẹn PT qua SP06 (dbo.SP_LICHHEN_DatLich)
// Bắt buộc truyền MaHV; nếu SP06 trả về MaLH = NULL -> báo lỗi HTTP 400 kèm KetQua.
async function bookPT(req, res, next) {
  try {
    const rawMaHV = pickField(req.body, 'maHV', 'MaHV');
    const rawMaHD = pickField(req.body, 'maHD', 'MaHD');
    const rawSTT = pickField(req.body, 'stt', 'STT');
    const rawMaCN = pickField(req.body, 'maCN', 'MaCN');
    const rawMaHLV = pickField(req.body, 'maHLV', 'MaHLV');
    const rawNgayGioTap = pickField(req.body, 'ngayGioTap', 'NgayGioTap');

    const maHV = rawMaHV ? String(rawMaHV).trim() : '';
    const maHD = rawMaHD ? String(rawMaHD).trim() : '';
    const maHLV = rawMaHLV ? String(rawMaHLV).trim() : '';

    if (!maHV || maHV.length > 10) {
      return sendError(req, res, 'Thiếu hoặc sai định dạng mã hội viên (maHV)', 400);
    }
    if (!maHD || maHD.length > 15) {
      return sendError(req, res, 'Thiếu hoặc sai định dạng mã hóa đơn (maHD)', 400);
    }
    const stt = parsePositiveInt(rawSTT, 'stt');
    if (!maHLV || maHLV.length > 10) {
      return sendError(req, res, 'Thiếu hoặc sai định dạng mã HLV (maHLV)', 400);
    }

    const targetMaCN = resolveBranchScope(req.user, rawMaCN);
    const { sqlDate, wallClockStr } = parseWallClockDateTime(rawNgayGioTap);

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaHV', sql.VarChar(10), maHV)
      .input('MaHD', sql.VarChar(15), maHD)
      .input('STT', sql.SmallInt, stt)
      .input('MaHLV', sql.VarChar(10), maHLV)
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('NgayGioTap', sql.DateTime2(0), sqlDate)
      .output('MaLH', sql.Int)
      .output('KetQua', sql.NVarChar(100))
      .execute('dbo.SP_LICHHEN_DatLich');

    const row = result.recordset?.[0] || {};
    const maLH = result.output?.MaLH ?? row.MaLH ?? null;
    const ketQua = result.output?.KetQua ?? row.KetQua ?? '';

    // Tiêu chí PT-02: báo lỗi rõ ràng khi SP06 trả MaLH rỗng (NULL)
    if (maLH === null || maLH === undefined) {
      return sendError(req, res, ketQua || 'Đặt lịch hẹn PT thất bại', 400, {
        maLH: null,
        ketQua: ketQua || null,
      });
    }

    const soBuoiPTConLai = await fetchRemainingPTSessions(pool, maHD, stt);

    return sendSuccess(req, res, {
      maLH,
      ketQua: ketQua || 'Đặt lịch thành công',
      maHV,
      maHD,
      stt,
      maCN: targetMaCN,
      maHLV,
      ngayGioTap: wallClockStr,
      trangThai: PT_STATUS.BOOKED,
      soBuoiPTConLai,
    }, ketQua || 'Đặt lịch hẹn PT thành công', 201);
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F18: Hủy lịch hẹn PT qua SP07 (dbo.SP_LICHHEN_HuyLich)
// Đủ >= 24 giờ -> Hủy & hoàn 1 buổi (HoanBuoi = 1); muộn 1 giây -> SP07 THROW 50184 (HTTP 400), giữ 'Đã đặt'.
async function cancelPT(req, res, next) {
  try {
    const maLH = parsePositiveInt((req.params.maLH || '').trim(), 'maLH');

    const pool = await getPool();
    const booking = await checkBookingAccess(pool, maLH, req.user, {
      trainerSelfOnly: true,
      allowMissingInMock: true,
    });

    const result = await pool
      .request()
      .input('MaLH', sql.Int, maLH)
      .output('TrangThai', sql.NVarChar(50))
      .output('HoanBuoi', sql.Bit)
      .execute('dbo.SP_LICHHEN_HuyLich');

    const row = result.recordset?.[0] || {};
    const trangThai = result.output?.TrangThai ?? row.TrangThai ?? PT_STATUS.CANCELLED;
    const rawHoanBuoi = result.output?.HoanBuoi ?? row.HoanBuoi ?? false;
    const hoanBuoi = Boolean(rawHoanBuoi);

    const soBuoiPTConLai = booking
      ? await fetchRemainingPTSessions(pool, booking.MaHD, booking.STT)
      : null;

    return sendSuccess(req, res, {
      maLH,
      trangThai,
      hoanBuoi,
      soBuoiPTConLai,
    }, hoanBuoi ? 'Hủy lịch hẹn PT thành công (đã hoàn 1 buổi tập)' : 'Hủy lịch hẹn PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F19: Xác nhận hoàn thành buổi tập PT qua SP08 (dbo.SP_LICHHEN_XacNhanHoanThanh)
async function completePT(req, res, next) {
  try {
    const maLH = parsePositiveInt((req.params.maLH || '').trim(), 'maLH');

    const pool = await getPool();
    const booking = await checkBookingAccess(pool, maLH, req.user, {
      trainerSelfOnly: true,
      allowMissingInMock: true,
    });

    const result = await pool
      .request()
      .input('MaLH', sql.Int, maLH)
      .output('TrangThaiMoi', sql.NVarChar(50))
      .output('SoBuoiConLai', sql.Int)
      .execute('dbo.SP_LICHHEN_XacNhanHoanThanh');

    const row = result.recordset?.[0] || {};
    const trangThaiMoi = result.output?.TrangThaiMoi ?? row.TrangThaiMoi ?? PT_STATUS.COMPLETED;
    const soBuoiConLai = result.output?.SoBuoiConLai ?? row.SoBuoiConLai ?? null;

    return sendSuccess(req, res, {
      maLH,
      trangThai: trangThaiMoi,
      maHD: booking?.MaHD ?? null,
      stt: booking?.STT ?? null,
      soBuoiPTConLaiTruoc: booking?.SoBuoiPTConLai ?? null,
      soBuoiPTConLai: soBuoiConLai,
    }, 'Xác nhận hoàn thành buổi tập PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F20: Đánh giá buổi tập / HLV (1–5 sao, tối đa 1 lần sau khi 'Đã hoàn thành')
async function reviewPT(req, res, next) {
  try {
    const maLH = parsePositiveInt((req.params.maLH || '').trim(), 'maLH');

    const rawScore = pickField(req.body, 'diemDanhGia', 'DiemDanhGia');
    const score = Number(rawScore);
    if (typeof rawScore === 'boolean' || !Number.isInteger(score) || score < 1 || score > 5) {
      return sendError(req, res, 'diemDanhGia phải là số nguyên từ 1 đến 5', 400);
    }

    const rawComment = pickField(req.body, 'nhanXet', 'NhanXet');
    const nhanXet = rawComment !== undefined ? String(rawComment).trim() : null;
    if (nhanXet && nhanXet.length > 500) {
      return sendError(req, res, 'nhanXet không được vượt quá 500 ký tự', 400);
    }

    const pool = await getPool();
    const booking = await checkBookingAccess(pool, maLH, req.user);

    if (booking.TrangThai !== PT_STATUS.COMPLETED) {
      return sendError(req, res, 'Chỉ được đánh giá buổi tập đã hoàn thành', 400);
    }
    if (booking.DiemDanhGia !== null && booking.DiemDanhGia !== undefined) {
      return sendError(req, res, 'Buổi tập này đã được đánh giá trước đó', 409);
    }

    const updateResult = await pool
      .request()
      .input('MaLH', sql.Int, maLH)
      .input('DiemDanhGia', sql.TinyInt, score)
      .input('NhanXet', sql.NVarChar(500), nhanXet || null)
      .query(`
        UPDATE LICH_HEN_PT
        SET DiemDanhGia = @DiemDanhGia,
            NhanXet = @NhanXet,
            NgayDanhGia = CAST(SYSDATETIME() AS DATETIME2(0))
        OUTPUT inserted.MaLH, inserted.DiemDanhGia, inserted.NhanXet, inserted.NgayDanhGia
        WHERE MaLH = @MaLH
          AND TrangThai = N'Đã hoàn thành'
          AND DiemDanhGia IS NULL
      `);

    const updated = updateResult.recordset?.[0];
    if (!updated) {
      return sendError(req, res, 'Không thể lưu đánh giá (trạng thái chưa hoàn thành hoặc đã đánh giá)', 409);
    }

    return sendSuccess(req, res, {
      maLH: updated.MaLH,
      diemDanhGia: updated.DiemDanhGia,
      nhanXet: updated.NhanXet,
      ngayDanhGia: formatSqlDateTime(updated.NgayDanhGia),
    }, 'Đánh giá buổi tập PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

module.exports = {
  getSchedule,
  listBookings,
  getMemberPTPackages,
  bookPT,
  cancelPT,
  completePT,
  reviewPT,
};
