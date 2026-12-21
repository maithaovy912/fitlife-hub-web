const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const ROLE_BRANCH_MANAGER = 'Quản lý chi nhánh';
const ROLE_CHAIN_MANAGER = 'Quản lý cấp cao';

const PERIOD_SQL_MAP = {
  ngay: 'CAST(hd.NgayThanhToan AS DATE)',
  thang: 'DATEFROMPARTS(YEAR(hd.NgayThanhToan), MONTH(hd.NgayThanhToan), 1)',
  quy: 'DATEFROMPARTS(YEAR(hd.NgayThanhToan), ((DATEPART(QUARTER, hd.NgayThanhToan) - 1) * 3) + 1, 1)',
  nam: 'DATEFROMPARTS(YEAR(hd.NgayThanhToan), 1, 1)',
};

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MIN_SQL_DATE = '1900-01-01';
const MAX_SQL_DATE = '9999-12-30';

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

// F30: Báo cáo doanh thu chi nhánh theo kỳ và theo hình thức thanh toán
// GET /api/reports/revenue?MaCN=&kyThongKe=ngay|thang|quy|nam&tuNgay=&denNgay=
async function getBranchRevenue(req, res, next) {
  try {
    const { chucVu } = req.user || {};
    const requestedMaCN = String(req.query.MaCN ?? req.query.maCN ?? '').trim();
    let targetMaCN = '';

    if (chucVu === ROLE_BRANCH_MANAGER) {
      const userMaCN = String(req.user.maCN ?? req.user.MaCN ?? '').trim();
      if (!userMaCN) {
        return sendError(req, res, 'Tài khoản quản lý chi nhánh chưa được gắn mã chi nhánh', 403);
      }
      if (requestedMaCN && requestedMaCN !== userMaCN) {
        return sendError(req, res, 'Quản lý chi nhánh không được xem báo cáo của chi nhánh khác', 403);
      }
      targetMaCN = userMaCN;
    } else if (chucVu === ROLE_CHAIN_MANAGER) {
      if (!requestedMaCN) {
        return sendError(req, res, 'Vui lòng cung cấp mã chi nhánh (MaCN)', 400);
      }
      if (requestedMaCN.length > 10) {
        return sendError(req, res, 'Mã chi nhánh (MaCN) không hợp lệ (tối đa 10 ký tự)', 400);
      }
      targetMaCN = requestedMaCN;
    } else {
      return sendError(req, res, 'Bạn không có quyền xem báo cáo doanh thu', 403);
    }

    const kyThongKe = String(req.query.kyThongKe || 'ngay').trim().toLowerCase();
    const periodExpr = PERIOD_SQL_MAP[kyThongKe];
    if (!periodExpr) {
      return sendError(req, res, 'kyThongKe phải thuộc một trong các giá trị: ngay, thang, quy, nam', 400);
    }

    const range = validateDateRange(req.query.tuNgay, req.query.denNgay);
    if (range.error) {
      return sendError(req, res, range.error, 400);
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('tuNgay', sql.Date, range.tuNgay.dateObj)
      .input('denNgay', sql.Date, range.denNgay.dateObj)
      .query(`
        SELECT
            cn.MaCN,
            cn.TenCN,
            CONVERT(VARCHAR(10), ${periodExpr}, 23) AS KyBatDau,
            COUNT(hd.MaHD) AS SoHoaDon,
            CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
        FROM dbo.HOA_DON hd
        JOIN dbo.CHI_NHANH cn ON cn.MaCN = hd.MaCN
        WHERE hd.MaCN = @MaCN
          AND hd.TrangThai = N'Đã thanh toán'
          AND hd.NgayThanhToan >= @tuNgay
          AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
        GROUP BY cn.MaCN, cn.TenCN, ${periodExpr}
        ORDER BY ${periodExpr} ASC;

        SELECT
            hd.HinhThucThanhToan,
            COUNT(hd.MaHD) AS SoHoaDon,
            CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
        FROM dbo.HOA_DON hd
        WHERE hd.MaCN = @MaCN
          AND hd.TrangThai = N'Đã thanh toán'
          AND hd.NgayThanhToan >= @tuNgay
          AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
        GROUP BY hd.HinhThucThanhToan
        ORDER BY DoanhThu DESC, hd.HinhThucThanhToan ASC;
      `);

    const theoKy = (result.recordsets[0] || []).map((row) => ({
      MaCN: row.MaCN,
      TenCN: row.TenCN,
      KyBatDau: row.KyBatDau,
      SoHoaDon: Number(row.SoHoaDon),
      DoanhThu: Number(row.DoanhThu),
    }));

    const theoHinhThuc = (result.recordsets[1] || []).map((row) => ({
      HinhThucThanhToan: row.HinhThucThanhToan,
      SoHoaDon: Number(row.SoHoaDon),
      DoanhThu: Number(row.DoanhThu),
    }));

    return sendSuccess(
      req,
      res,
      { theoKy, theoHinhThuc },
      'Lấy báo cáo doanh thu chi nhánh thành công'
    );
  } catch (err) {
    return next(err);
  }
}

// F31: Báo cáo doanh thu toàn hệ thống (chỉ Quản lý cấp cao)
// GET /api/reports/revenue/system?tuNgay=&denNgay=
async function getSystemRevenue(req, res, next) {
  try {
    if (req.user?.chucVu !== ROLE_CHAIN_MANAGER) {
      return sendError(req, res, 'Chỉ Quản lý cấp cao được phép xem báo cáo doanh thu toàn hệ thống', 403);
    }

    const range = validateDateRange(req.query.tuNgay, req.query.denNgay);
    if (range.error) {
      return sendError(req, res, range.error, 400);
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input('tuNgay', sql.Date, range.tuNgay.dateObj)
      .input('denNgay', sql.Date, range.denNgay.dateObj)
      .query(`
        WITH DoanhThuCN AS (
            SELECT
                cn.MaCN,
                cn.TenCN,
                COUNT(hd.MaHD) AS SoHoaDon,
                CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
            FROM dbo.CHI_NHANH cn
            LEFT JOIN dbo.HOA_DON hd
                ON  hd.MaCN = cn.MaCN
                AND hd.TrangThai = N'Đã thanh toán'
                AND hd.NgayThanhToan >= @tuNgay
                AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
            GROUP BY cn.MaCN, cn.TenCN
        )
        SELECT
            MaCN,
            TenCN,
            SoHoaDon,
            DoanhThu,
            CAST(
                ISNULL(
                    ROUND(DoanhThu * 100.0 / NULLIF(SUM(DoanhThu) OVER (), 0), 2),
                    0
                ) AS DECIMAL(5, 2)
            ) AS TyTrong,
            CAST(RANK() OVER (ORDER BY DoanhThu DESC) AS INT) AS Hang
        FROM DoanhThuCN
        ORDER BY Hang ASC, MaCN ASC;
      `);

    const rows = (result.recordset || []).map((row) => ({
      MaCN: row.MaCN,
      TenCN: row.TenCN,
      SoHoaDon: Number(row.SoHoaDon),
      DoanhThu: Number(row.DoanhThu),
      TyTrong: Number(row.TyTrong),
      Hang: Number(row.Hang),
    }));

    return sendSuccess(req, res, rows, 'Lấy báo cáo doanh thu toàn hệ thống thành công');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getBranchRevenue,
  getSystemRevenue,
};
