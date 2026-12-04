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