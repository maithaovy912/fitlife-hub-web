const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { director, isDirectorUsername, findEmployee, recordLogin } = require('../services/auth');
const { sendSuccess, sendError } = require('../utils/response');

async function login(req, res) {
  const { tenDangNhap, matKhau } = req.body || {};
  const username = typeof tenDangNhap === 'string' ? tenDangNhap.trim() : '';
  if (
    !username ||
    username.length > 50 ||
    typeof matKhau !== 'string' ||
    !matKhau ||
    Buffer.byteLength(matKhau) > 72
  ) {
    return sendError(req, res, 'Tên đăng nhập hoặc mật khẩu không hợp lệ.', 400);
  }

  try {
    const employee = await findEmployee({ tenDangNhap: username });
    // Không cho tên đăng nhập nhân viên trùng cấu hình BGD được nâng quyền.
    const isDirector = !employee && isDirectorUsername(username);
    const hash = isDirector ? process.env.BGD_PASSWORD_HASH : employee?.passwordHash;
    if (!hash || !(await bcrypt.compare(matKhau, hash))) {
      return sendError(req, res, 'Tên đăng nhập hoặc mật khẩu không đúng.', 401);
    }

    const user = isDirector ? director : employee.user;
    if (!user) {
      return sendError(req, res, 'Tài khoản đã ngừng hoạt động hoặc thông tin công tác không hợp lệ.', 403);
    }
    const { maNV, maCN, chucVu, laHLV, laQuanLy } = user;
    const token = jwt.sign({ maNV, maCN, chucVu, laHLV, laQuanLy }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '8h',
      subject: isDirector ? username : maNV,
    });
    if (!isDirector && !(await recordLogin(maNV))) {
      return sendError(req, res, 'Tài khoản đã ngừng hoạt động.', 403);
    }
    res.set('Cache-Control', 'no-store');
    return sendSuccess(req, res, { token, user }, 'Đăng nhập thành công');
  } catch (err) {
    console.error('Lỗi đăng nhập:', err.code || err.name);
    return sendError(req, res, 'Không thể đăng nhập lúc này. Vui lòng thử lại.', 503);
  }
}

function me(req, res) {
  res.set('Cache-Control', 'no-store');
  return sendSuccess(req, res, { user: req.user });
}

module.exports = { login, me };
