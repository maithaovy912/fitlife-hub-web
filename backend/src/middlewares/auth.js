const jwt = require('jsonwebtoken');
const { sendError } = require('../utils/response');

function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return sendError(req, res, 'Chưa đăng nhập (thiếu token)', 401);
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fitlife_hub_secret_key_change_me');
    req.user = decoded; // { maNV, chucVu, maCN, laHLV, laQuanLy }
    return next();
  } catch (err) {
    return sendError(req, res, 'Token không hợp lệ hoặc đã hết hạn', 401);
  }
}

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(req, res, 'Chưa xác thực người dùng', 401);
    }
    if (allowedRoles.length === 0 || allowedRoles.includes(req.user.chucVu)) {
      return next();
    }
    return sendError(req, res, 'Bạn không có quyền thực hiện chức năng này', 403);
  };
}

module.exports = { verifyToken, requireRoles };