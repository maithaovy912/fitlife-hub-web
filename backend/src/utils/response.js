function sendSuccess(req, res, data = null, message = 'Thành công', statusCode = 200) {
  const latencyMs = typeof req.getLatencyMs === 'function' ? req.getLatencyMs() : 0;
  return res.status(statusCode).json({
    success: true,
    data,
    message,
    latencyMs,
  });
}

function sendError(req, res, message = 'Có lỗi xảy ra', statusCode = 500, data = null) {
  const latencyMs = typeof req.getLatencyMs === 'function' ? req.getLatencyMs() : 0;
  return res.status(statusCode).json({
    success: false,
    data,
    message,
    latencyMs,
  });
}

module.exports = { sendSuccess, sendError };
