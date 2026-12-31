function latencyMiddleware(req, _res, next) {
  const start = process.hrtime.bigint();

  req.getLatencyMs = () => {
    const diffNs = Number(process.hrtime.bigint() - start);
    return Number((diffNs / 1e6).toFixed(2));
  };

  next();
}

module.exports = latencyMiddleware;
