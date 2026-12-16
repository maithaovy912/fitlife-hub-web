const jwt = require('jsonwebtoken');
const { sendError } = require('../utils/response');
const { director, directorEnabled, findEmployee } = require('../services/auth');

if (!process.env.JWT_SECRET?.trim()) {
  throw new Error('Thiếu JWT_SECRET trong backend/.env');
}

async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return sendError(req, res, 'Chưa đăng nhập (thiếu token)', 401);
  }

  const invalid = () => sendError(req, res, 'Phiên không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.', 401);
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return invalid();
  }
  if (!claims.exp) return invalid();

  if (claims.chucVu === director.chucVu) {
    if (!directorEnabled() || claims.sub !== process.env.BGD_USERNAME
      || claims.maNV !== null || claims.maCN !== null) return invalid();
    // Chặn cả khi một router nghiệp vụ vô tình cấp quyền cho Quản lý cấp cao.
    const path = req.originalUrl.split('?')[0];
    if (req.method !== 'GET' || !/^\/api\/(auth\/me\/?|dashboard\/?|reports(?:\/.*)?)$/.test(path)) {
      return sendError(req, res, 'Ban Giám đốc chỉ được xem tổng quan và báo cáo.', 403);
    }
    req.user = director;
  } else {
    if (!claims.maNV || claims.sub !== claims.maNV) return invalid();
    try {
      const employee = await findEmployee({ maNV: claims.maNV });
      const user = employee?.user;
      if (!user || user.chucVu !== claims.chucVu || user.maCN !== claims.maCN) return invalid();
      req.user = user;
    } catch {
      return sendError(req, res, 'Không thể kiểm tra phiên lúc này.', 503);
    }
  }
  return next();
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
