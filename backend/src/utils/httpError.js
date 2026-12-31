function createHttpError(statusCode, message, data = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (data !== null) err.data = data;
  return err;
}

function fail(status, message, data = null) {
  throw Object.assign(new Error(message), { status, data });
}

module.exports = { createHttpError, fail };
