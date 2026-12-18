const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const ROLE_BRANCH_MANAGER = 'Quản lý chi nhánh';
const ROLE_CHAIN_MANAGER = 'Quản lý cấp cao';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MIN_SQL_DATE = '1900-01-01';
const MAX_SQL_DATE = '9999-12-30';
const INTEGER_REGEX = /^\d+$/;
const MIN_TOP_N = 1;
const MAX_TOP_N = 50;

function parseIsoDate(rawValue, fieldName) {
  if (typeof rawValue !== 'string' || !ISO_DATE_REGEX.test(rawValue.trim())) {
    return { error: `${fieldName} phải có định dạng YYYY-MM-DD` };
  }
  const value = rawValue.trim();
  const dateObj = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(dateObj.getTime()) || dateObj.toISOString().slice(0, 10) !== value) {
    return { error: `${fieldName} không phải ngày hợp lệ` };
  }
  if (value < MIN_SQL_DATE || value > MAX_SQL_DATE) {
    return { error: `${fieldName} phải nằm trong khoảng từ ${MIN_SQL_DATE} đến ${MAX_SQL_DATE}` };
  }
  return { value, dateObj };
}

function validateDateRange(tuNgayRaw, denNgayRaw) {
  const tuNgay = parseIsoDate(tuNgayRaw, 'tuNgay');
  if (tuNgay.error) return { error: tuNgay.error };

  const denNgay = parseIsoDate(denNgayRaw, 'denNgay');
  if (denNgay.error) return { error: denNgay.error };

  if (tuNgay.value > denNgay.value) {
    return { error: 'tuNgay phải nhỏ hơn hoặc bằng denNgay' };
  }

  return { tuNgay, denNgay };
}

function resolveBranchAccess(req, { allowAllForChainManager = false } = {}) {
  const { chucVu } = req.user || {};
  const requestedMaCN = String(req.query.MaCN ?? req.query.maCN ?? '').trim();

  if (chucVu === ROLE_BRANCH_MANAGER) {
    const userMaCN = String(req.user.maCN ?? req.user.MaCN ?? '').trim();
    if (!userMaCN) {
      return { status: 403, error: 'Tài khoản quản lý chi nhánh chưa được gắn mã chi nhánh' };
    }
    if (requestedMaCN && requestedMaCN !== userMaCN) {
      return { status: 403, error: 'Quản lý chi nhánh không được xem báo cáo của chi nhánh khác' };
    }
    return { maCN: userMaCN };
  }

  if (chucVu === ROLE_CHAIN_MANAGER) {
    if (!requestedMaCN) {
      if (allowAllForChainManager) {
        return { maCN: null };
      }
      return { status: 400, error: 'Vui lòng cung cấp mã chi nhánh (MaCN)' };
    }
    if (requestedMaCN.length > 10) {
      return { status: 400, error: 'Mã chi nhánh (MaCN) không hợp lệ (tối đa 10 ký tự)' };
    }
    return { maCN: requestedMaCN };
  }

  return { status: 403, error: 'Bạn không có quyền xem báo cáo này' };
}

function parseTopN(rawTopN) {
  if (rawTopN === undefined || rawTopN === null || String(rawTopN).trim() === '') {
    return { value: 10 };
  }
  const text = String(rawTopN).trim();
  if (!INTEGER_REGEX.test(text)) {
    return { error: `topN phải là số nguyên từ ${MIN_TOP_N} đến ${MAX_TOP_N}` };
  }
  const num = Number(text);
  if (!Number.isInteger(num) || num < MIN_TOP_N || num > MAX_TOP_N) {
    return { error: `topN phải là số nguyên từ ${MIN_TOP_N} đến ${MAX_TOP_N}` };
  }
  return { value: num };
}

// Danh sách chi nhánh cho bộ lọc báo cáo (SCR-72)
// GET /api/reports/branches
async function listReportBranches(req, res, next) {
  try {
    const { chucVu } = req.user || {};
    const targetMaCN = chucVu === ROLE_BRANCH_MANAGER
      ? String(req.user.maCN ?? req.user.MaCN ?? '').trim()
      : null;

    if (chucVu === ROLE_BRANCH_MANAGER && !targetMaCN) {
      return sendError(req, res, 'Tài khoản quản lý chi nhánh chưa được gắn mã chi nhánh', 403);
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .query(`
        SELECT MaCN, TenCN, TrangThai
        FROM dbo.CHI_NHANH
        WHERE (@MaCN IS NULL OR MaCN = @MaCN)
        ORDER BY MaCN ASC;
      `);

    return sendSuccess(req, res, result.recordset || [], 'Lấy danh sách chi nhánh báo cáo thành công');
  } catch (err) {
    return next(err);
  }
}

// F33: Báo cáo sản phẩm & gói dịch vụ bán chạy
// GET /api/reports/best-sellers?MaCN=&tuNgay=&denNgay=&topN=10
async function getBestSellers(req, res, next) {
  try {
    const branchCheck = resolveBranchAccess(req, { allowAllForChainManager: true });
    if (branchCheck.error) {
      return sendError(req, res, branchCheck.error, branchCheck.status);
    }

    const range = validateDateRange(req.query.tuNgay, req.query.denNgay);
    if (range.error) {
      return sendError(req, res, range.error, 400);
    }

    const topNCheck = parseTopN(req.query.topN);
    if (topNCheck.error) {
      return sendError(req, res, topNCheck.error, 400);
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), branchCheck.maCN)
      .input('tuNgay', sql.Date, range.tuNgay.dateObj)
      .input('denNgay', sql.Date, range.denNgay.dateObj)
      .input('topN', sql.Int, topNCheck.value)
      .query(`
        CREATE TABLE #HD_Loc (
            MaHD        VARCHAR(15) COLLATE DATABASE_DEFAULT NOT NULL PRIMARY KEY CLUSTERED,
            TyLeGiamGia DECIMAL(5,4) NOT NULL
        );

        INSERT INTO #HD_Loc (MaHD, TyLeGiamGia)
        SELECT hd.MaHD, hd.TyLeGiamGia
        FROM dbo.HOA_DON hd
        WHERE hd.TrangThai = N'Đã thanh toán'
          AND hd.NgayThanhToan >= @tuNgay
          AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
          AND (@MaCN IS NULL OR hd.MaCN = @MaCN)
        OPTION (RECOMPILE);

        SELECT TOP (@topN)
            sp.MaSP,
            sp.TenSP,
            sp.LoaiSP,
            SUM(ct.SoLuong) AS SoLuongBan,
            CAST(
                ROUND(
                    SUM(
                        CAST(ct.SoLuong AS DECIMAL(18, 2))
                        * CAST(ct.DonGia AS DECIMAL(18, 2))
                        * (CAST(1 AS DECIMAL(5, 4)) - hd.TyLeGiamGia)
                    ),
                    2
                ) AS DECIMAL(18, 2)
            ) AS DoanhThuSauGiam
        FROM #HD_Loc hd
        JOIN dbo.CT_HOA_DON_SP ct ON ct.MaHD = hd.MaHD
        JOIN dbo.SAN_PHAM sp ON sp.MaSP = ct.MaSP
        GROUP BY sp.MaSP, sp.TenSP, sp.LoaiSP
        ORDER BY SoLuongBan DESC, DoanhThuSauGiam DESC, sp.MaSP ASC;

        SELECT TOP (@topN)
            g.MaGoi,
            g.TenGoi,
            g.LoaiGoi,
            COUNT(*) AS SoLuotBan,
            CAST(
                ROUND(
                    SUM(
                        CAST(dk.DonGia AS DECIMAL(18, 2))
                        * (CAST(1 AS DECIMAL(5, 4)) - hd.TyLeGiamGia)
                    ),
                    2
                ) AS DECIMAL(18, 2)
            ) AS DoanhThuSauGiam
        FROM #HD_Loc hd
        JOIN dbo.DANG_KY_GOI dk ON dk.MaHD = hd.MaHD
        JOIN dbo.GOI_DICH_VU g ON g.MaGoi = dk.MaGoi
        WHERE dk.TrangThai <> N'Đã hủy'
        GROUP BY g.MaGoi, g.TenGoi, g.LoaiGoi
        ORDER BY SoLuotBan DESC, DoanhThuSauGiam DESC, g.MaGoi ASC;

        DROP TABLE #HD_Loc;
      `);

    const sanPham = (result.recordsets[0] || []).map((row) => ({
      MaSP: row.MaSP,
      TenSP: row.TenSP,
      LoaiSP: row.LoaiSP,
      SoLuongBan: Number(row.SoLuongBan),
      DoanhThuSauGiam: Number(row.DoanhThuSauGiam),
    }));

    const goi = (result.recordsets[1] || []).map((row) => ({
      MaGoi: row.MaGoi,
      TenGoi: row.TenGoi,
      LoaiGoi: row.LoaiGoi,
      SoLuotBan: Number(row.SoLuotBan),
      DoanhThuSauGiam: Number(row.DoanhThuSauGiam),
    }));

    return sendSuccess(
      req,
      res,
      { sanPham, goi },
      'Lấy báo cáo sản phẩm và gói dịch vụ bán chạy thành công'
    );
  } catch (err) {
    return next(err);
  }
}

// F34: Báo cáo cảnh báo tồn kho thấp
// GET /api/reports/low-stock?MaCN=
async function getLowStock(req, res, next) {
  try {
    const branchCheck = resolveBranchAccess(req, { allowAllForChainManager: false });
    if (branchCheck.error) {
      return sendError(req, res, branchCheck.error, branchCheck.status);
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), branchCheck.maCN)
      .query(`
        SELECT
            tk.MaCN,
            cn.TenCN,
            tk.MaSP,
            sp.TenSP,
            sp.LoaiSP,
            tk.SoLuongTon,
            tk.SoLuongToiThieu,
            tk.SoLuongToiDa,
            (tk.SoLuongToiThieu - tk.SoLuongTon) AS ThieuHut
        FROM dbo.TON_KHO tk
        JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
        JOIN dbo.CHI_NHANH cn ON cn.MaCN = tk.MaCN
        WHERE tk.MaCN = @MaCN
          AND tk.TrangThai = N'Đang bán'
          AND tk.SoLuongTon <= tk.SoLuongToiThieu
        ORDER BY ThieuHut DESC, tk.SoLuongTon ASC, tk.MaSP ASC;
      `);

    const rows = (result.recordset || []).map((row) => ({
      MaCN: row.MaCN,
      TenCN: row.TenCN,
      MaSP: row.MaSP,
      TenSP: row.TenSP,
      LoaiSP: row.LoaiSP,
      SoLuongTon: Number(row.SoLuongTon),
      SoLuongToiThieu: Number(row.SoLuongToiThieu),
      SoLuongToiDa: Number(row.SoLuongToiDa),
      ThieuHut: Number(row.ThieuHut),
    }));

    return sendSuccess(req, res, rows, 'Lấy báo cáo cảnh báo tồn kho thấp thành công');
  } catch (err) {
    return next(err);
  }
}

// F35: Báo cáo hiệu suất huấn luyện viên
// GET /api/reports/trainer-performance?MaCN=&MaHLV=&tuNgay=&denNgay=
async function getTrainerPerformance(req, res, next) {
  try {
    const branchCheck = resolveBranchAccess(req, { allowAllForChainManager: false });
    if (branchCheck.error) {
      return sendError(req, res, branchCheck.error, branchCheck.status);
    }

    const range = validateDateRange(req.query.tuNgay, req.query.denNgay);
    if (range.error) {
      return sendError(req, res, range.error, 400);
    }

    const requestedMaHLV = String(req.query.MaHLV ?? req.query.maHLV ?? '').trim();
    if (requestedMaHLV.length > 10) {
      return sendError(req, res, 'Mã huấn luyện viên (MaHLV) không hợp lệ (tối đa 10 ký tự)', 400);
    }
    const targetMaHLV = requestedMaHLV || null;

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), branchCheck.maCN)
      .input('MaHLV', sql.VarChar(10), targetMaHLV)
      .input('tuNgay', sql.Date, range.tuNgay.dateObj)
      .input('denNgay', sql.Date, range.denNgay.dateObj)
      .query(`
        SELECT
            lh.MaHLV,
            nv.HoTen,
            h.ChuyenMon,
            COUNT(*) AS SoBuoiHoanThanh,
            COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
            CAST(AVG(1.0 * lh.DiemDanhGia) AS DECIMAL(3, 2)) AS DiemDanhGiaTB
        FROM dbo.LICH_HEN_PT lh
        JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
        JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
        WHERE lh.MaCN = @MaCN
          AND lh.TrangThai = N'Đã hoàn thành'
          AND lh.NgayGioTap >= @tuNgay
          AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgay)
          AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
        GROUP BY lh.MaHLV, nv.HoTen, h.ChuyenMon
        ORDER BY SoBuoiHoanThanh DESC, DiemDanhGiaTB DESC, lh.MaHLV ASC;
      `);

    const rows = (result.recordset || []).map((row) => ({
      MaHLV: row.MaHLV,
      HoTen: row.HoTen,
      ChuyenMon: row.ChuyenMon,
      SoBuoiHoanThanh: Number(row.SoBuoiHoanThanh),
      SoLuotDanhGia: Number(row.SoLuotDanhGia),
      DiemDanhGiaTB:
        row.DiemDanhGiaTB === null || row.DiemDanhGiaTB === undefined
          ? null
          : Number(row.DiemDanhGiaTB),
    }));

    return sendSuccess(req, res, rows, 'Lấy báo cáo hiệu suất huấn luyện viên thành công');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReportBranches,
  getBestSellers,
  getLowStock,
  getTrainerPerformance,
};
