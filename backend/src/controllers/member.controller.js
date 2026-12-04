// MEM-01 – API Hội viên (F07, F08, F09, F10)
// Tài liệu: docs/dto-member-kiosk.md (mục 1)
const { getPool, sql } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const SDT_RE = /^0\d{9}$/;
const CCCD_RE = /^\d{12}$/;
const GIOI_TINH = ['Nam', 'Nữ', 'Khác'];
const FORBIDDEN_UPDATE = ['maHang', 'diemLoyalty', 'tongChiTieu12T']; // cột dẫn xuất DA-01..03

// latencyMs do utils/response.js tự thêm (qua req.getLatencyMs của middleware latency)
const ok = (req, res, data, message = 'Thành công', status = 200) =>
  sendSuccess(req, res, data, message, status);
const fail = (req, res, status, message, data = null) =>
  sendError(req, res, message, status, data);

// ---------- F09: tìm kiếm ----------
exports.search = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return fail(req, res, 400, 'Thiếu từ khóa tìm kiếm (q)');
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const size = Math.min(Math.max(parseInt(req.query.size, 10) || 20, 1), 100);
    const like = q.replace(/[\[%_]/g, (c) => '[' + c + ']'); // escape ký tự đặc biệt của LIKE

    const pool = await getPool();
    const r = await pool.request()
      // VARCHAR cho so khớp chính xác (tránh ép kiểu cột → mất index seek); NVARCHAR cho tên
      .input('qExact', sql.VarChar(100), q)
      .input('qName', sql.NVarChar(100), '%' + like + '%')
      .input('offset', sql.Int, (page - 1) * size)
      .input('size', sql.Int, size)
      .query(`
        SELECT hv.MaHV, hv.HoTen, hv.SDT, hv.Email, hv.CCCD, h.TenHang, hv.DiemLoyalty,
               COUNT(*) OVER() AS Total
        FROM HOI_VIEN hv
        JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
        WHERE hv.MaHV = @qExact OR hv.SDT = @qExact OR hv.CCCD = @qExact
           OR hv.HoTen LIKE @qName
        ORDER BY hv.HoTen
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