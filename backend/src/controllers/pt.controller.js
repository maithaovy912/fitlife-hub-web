const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
  CHAIN_MANAGER: 'Quản lý cấp cao',
};

const PT_STATUS = {
  BOOKED: 'Đã đặt',
  COMPLETED: 'Hoàn thành',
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

function resolveBranchScope(user, requestedMaCN) {
  const cleanReq = typeof requestedMaCN === 'string' ? requestedMaCN.trim() : requestedMaCN;
  if (user.chucVu === ROLES.CHAIN_MANAGER) {
    if (!cleanReq && !user.maCN) {
      throw createHttpError(400, 'Vui lòng cung cấp mã chi nhánh (maCN)');
    }
    return cleanReq || user.maCN;
  }
  if (cleanReq && user.maCN && cleanReq !== user.maCN) {
    throw createHttpError(403, 'Bạn không có quyền thao tác dữ liệu của chi nhánh khác');
  }
  if (!user.maCN && !cleanReq) {
    throw createHttpError(400, 'Không xác định được chi nhánh công tác của nhân viên');
  }
  return user.maCN || cleanReq;
}

function parseDateOnly(rawDate) {
  if (!rawDate) {
    return new Date().toISOString().slice(0, 10);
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

function parseDateTime(rawDateTime) {
  if (!rawDateTime) {
    throw createHttpError(400, 'Vui lòng cung cấp thời gian hẹn tập (ngayGioTap)');
  }
  const dt = new Date(rawDateTime);
  if (Number.isNaN(dt.getTime())) {
    throw createHttpError(400, 'Định dạng ngayGioTap không hợp lệ (yêu cầu ISO 8601)');
  }
  return dt;
}

async function checkBookingAccess(pool, maLH, user, { trainerSelfOnly = false, allowMissingInMock = false } = {}) {
  const isMockMode = allowMissingInMock && process.env.USE_MOCK_SP === 'true';
  try {
    const result = await pool
      .request()
      .input('MaLH', sql.VarChar(20), maLH)
      .query('SELECT MaLH, MaHLV, MaCN, TrangThai, DiemDanhGia FROM LICH_HEN_PT WHERE MaLH = @MaLH');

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

    if (user.chucVu !== ROLES.CHAIN_MANAGER && user.maCN && booking.MaCN !== user.maCN) {
      throw createHttpError(403, 'Bạn không có quyền thao tác lịch hẹn của chi nhánh khác');
    }

    return booking;
  } catch (err) {
    // Cho phép chạy qua Mock SP (QA-01) khi bảng LICH_HEN_PT chưa tạo ở local
    if (err.number === 208 && isMockMode) {
      return null;
    }
    throw err;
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
    const maHLV = pickField(req.query, 'maHLV', 'MaHLV') || null;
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
        ORDER BY nv.HoTen
      `);

    const bookingsResult = await pool
      .request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('Ngay', sql.Date, ngay)
      .input('MaHLV', sql.VarChar(10), maHLV)
      .query(`
        SELECT lh.MaLH, lh.MaHLV, lh.NgayGioTap, lh.TrangThai,
               hd.MaHV, hv.HoTen AS TenHoiVien
        FROM LICH_HEN_PT lh
        JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
        JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
        JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
        WHERE lh.MaCN = @MaCN
          AND CAST(lh.NgayGioTap AS DATE) = @Ngay
          AND lh.TrangThai <> N'Hủy'
          AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
        ORDER BY lh.NgayGioTap
      `);

    return sendSuccess(req, res, {
      maCN: branch.MaCN,
      tenCN: branch.TenCN,
      ngay,
      gioMo: branch.GioMo,
      gioDong: branch.GioDong,
      huanLuyenVien: trainersResult.recordset.map((t) => ({
        maHLV: t.MaHLV,
        hoTen: t.HoTen,
        chuyenMon: t.ChuyenMon,
        chungChi: t.ChungChi,
      })),
      lichDaDat: bookingsResult.recordset.map((b) => ({
        maLH: b.MaLH,
        maHLV: b.MaHLV,
        ngayGioTap: b.NgayGioTap,
        trangThai: b.TrangThai,
        maHV: b.MaHV,
        tenHoiVien: b.TenHoiVien,
      })),
    }, 'Lấy lịch HLV thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// Danh sách buổi tập PT phục vụ màn hình quản lý buổi tập (SCR-41, SCR-42)
async function listBookings(req, res, next) {
  try {
    const rawMaCN = pickField(req.query, 'maCN', 'MaCN');
    const rawMaHLV = pickField(req.query, 'maHLV', 'MaHLV') || null;
    const maHV = pickField(req.query, 'maHV', 'MaHV') || null;
    const trangThai = pickField(req.query, 'trangThai', 'TrangThai') || null;
    const tuNgayRaw = pickField(req.query, 'tuNgay', 'TuNgay');
    const denNgayRaw = pickField(req.query, 'denNgay', 'DenNgay');

    if (trangThai && !VALID_STATUS_SET.has(trangThai)) {
      return sendError(req, res, "Trạng thái phải thuộc {'Đã đặt', 'Hoàn thành', 'Hủy'}", 400);
    }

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
    } else if (req.user.chucVu !== ROLES.CHAIN_MANAGER) {
      scopedMaCN = resolveBranchScope(req.user, rawMaCN);
    } else if (rawMaCN) {
      scopedMaCN = rawMaCN;
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), scopedMaCN)
      .input('MaHLV', sql.VarChar(10), scopedMaHLV)
      .input('MaHV', sql.VarChar(10), maHV)
      .input('TrangThai', sql.NVarChar(30), trangThai)
      .input('TuNgay', sql.Date, tuNgay)
      .input('DenNgay', sql.Date, denNgay)
      .input('Offset', sql.Int, offset)
      .input('Size', sql.Int, size)
      .query(`
        SELECT lh.MaLH, lh.MaHD, lh.STT, lh.MaCN, cn.TenCN,
               lh.MaHLV, nv.HoTen AS TenHLV,
               hd.MaHV, hv.HoTen AS TenHoiVien, hv.SDT AS SdtHoiVien,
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
          AND (@TuNgay IS NULL OR CAST(lh.NgayGioTap AS DATE) >= @TuNgay)
          AND (@DenNgay IS NULL OR CAST(lh.NgayGioTap AS DATE) <= @DenNgay)
        ORDER BY lh.NgayGioTap DESC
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
        ngayGioTap: row.NgayGioTap,
        trangThai: row.TrangThai,
        diemDanhGia: row.DiemDanhGia,
        nhanXet: row.NhanXet,
        ngayDanhGia: row.NgayDanhGia,
      })),
      total,
      page,
      size,
    }, 'Lấy danh sách lịch hẹn PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F17: Đặt lịch hẹn PT (gọi SP chống Overbooking)
async function bookPT(req, res, next) {
  try {
    const maHD = pickField(req.body, 'maHD', 'MaHD');
    const rawSTT = pickField(req.body, 'stt', 'STT');
    const rawMaCN = pickField(req.body, 'maCN', 'MaCN');
    const maHLV = pickField(req.body, 'maHLV', 'MaHLV');
    const rawNgayGioTap = pickField(req.body, 'ngayGioTap', 'NgayGioTap');

    const stt = Number(rawSTT);
    if (!maHD || !Number.isInteger(stt) || stt <= 0 || !maHLV) {
      return sendError(req, res, 'Thiếu hoặc sai định dạng maHD, stt, maHLV', 400);
    }

    const targetMaCN = resolveBranchScope(req.user, rawMaCN);
    const ngayGioTap = parseDateTime(rawNgayGioTap);

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaHD', sql.VarChar(20), String(maHD).trim())
      .input('STT', sql.Int, stt)
      .input('MaCN', sql.VarChar(20), targetMaCN)
      .input('MaHLV', sql.VarChar(20), String(maHLV).trim())
      .input('NgayGioTap', sql.DateTime2, ngayGioTap)
      .execute('dbo.sp_DatLichPT');

    const row = result.recordset?.[0] || {};
    return sendSuccess(req, res, {
      maLH: row.MaLH ?? null,
      trangThai: row.TrangThai ?? PT_STATUS.BOOKED,
      soBuoiPTConLai: row.SoBuoiPTConLai ?? null,
    }, 'Đặt lịch hẹn PT thành công', 201);
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F18: Hủy lịch hẹn PT (gọi SP)
async function cancelPT(req, res, next) {
  try {
    const maLH = (req.params.maLH || '').trim();
    if (!maLH) {
      return sendError(req, res, 'Thiếu mã lịch hẹn (maLH)', 400);
    }

    const pool = await getPool();
    await checkBookingAccess(pool, maLH, req.user, { trainerSelfOnly: true, allowMissingInMock: true });

    const result = await pool
      .request()
      .input('MaLH', sql.VarChar(20), maLH)
      .execute('dbo.sp_HuyLichPT');

    const row = result.recordset?.[0] || {};
    return sendSuccess(req, res, {
      maLH: row.MaLH ?? maLH,
      trangThai: row.TrangThai ?? PT_STATUS.CANCELLED,
    }, 'Hủy lịch hẹn PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F19: Xác nhận hoàn thành buổi tập PT (gọi SP, chốt Enum 'Hoàn thành')
async function completePT(req, res, next) {
  try {
    const maLH = (req.params.maLH || '').trim();
    if (!maLH) {
      return sendError(req, res, 'Thiếu mã lịch hẹn (maLH)', 400);
    }

    const pool = await getPool();
    await checkBookingAccess(pool, maLH, req.user, { trainerSelfOnly: true, allowMissingInMock: true });

    const result = await pool
      .request()
      .input('MaLH', sql.VarChar(20), maLH)
      .execute('dbo.sp_HoanThanhBuoiPT');

    const row = result.recordset?.[0] || {};
    return sendSuccess(req, res, {
      maLH: row.MaLH ?? maLH,
      trangThai: row.TrangThai ?? PT_STATUS.COMPLETED,
      maHD: row.MaHD ?? null,
      stt: row.STT ?? null,
      soBuoiPTConLai: row.SoBuoiPTConLai ?? null,
    }, 'Xác nhận hoàn thành buổi tập PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F20: Đánh giá buổi tập / HLV
async function reviewPT(req, res, next) {
  try {
    const maLH = (req.params.maLH || '').trim();
    if (!maLH) {
      return sendError(req, res, 'Thiếu mã lịch hẹn (maLH)', 400);
    }

    const rawScore = pickField(req.body, 'diemDanhGia', 'DiemDanhGia');
    const score = Number(rawScore);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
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
      .input('MaLH', sql.VarChar(20), maLH)
      .input('DiemDanhGia', sql.Int, score)
      .input('NhanXet', sql.NVarChar(500), nhanXet || null)
      .query(`
        UPDATE LICH_HEN_PT
        SET DiemDanhGia = @DiemDanhGia,
            NhanXet = @NhanXet,
            NgayDanhGia = SYSDATETIME()
        OUTPUT inserted.MaLH, inserted.DiemDanhGia, inserted.NhanXet, inserted.NgayDanhGia
        WHERE MaLH = @MaLH
          AND TrangThai = N'Hoàn thành'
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
      ngayDanhGia: updated.NgayDanhGia,
    }, 'Đánh giá buổi tập PT thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

module.exports = {
  getSchedule,
  listBookings,
  bookPT,
  cancelPT,
  completePT,
  reviewPT,
};
