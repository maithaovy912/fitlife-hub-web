const { sendError } = require('../utils/response');

function errorHandler(err, req, res, _next) {
  console.error('Lỗi API:', err.number || err.code || err.name);

  if (err && err.name === 'RequestError') {
    const status = err.number >= 50000 ? 400 : 500;
    return sendError(req, res, err.message || 'Lỗi truy vấn cơ sở dữ liệu', status);
  }

  const statusCode = err.statusCode || 500;
  return sendError(req, res, err.message || 'Lỗi hệ thống', statusCode);
}

module.exports = errorHandler;
