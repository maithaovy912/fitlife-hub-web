const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

// Middleware kiểm tra cấu hình ngay khi app được nạp.
process.env.JWT_SECRET ||= randomBytes(48).toString('hex');
process.env.BGD_USERNAME ||= 'bgd_demo';
process.env.BGD_PASSWORD_HASH ||= bcrypt.hashSync(randomBytes(32).toString('hex'), 4);

function makeToken(user) {
  return jwt.sign(user, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
    subject: user.maNV ? user.maNV : process.env.BGD_USERNAME,
  });
}

async function startTestApi(app, t) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function call(path, expectedStatus, token, method = 'GET', body) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    assert.equal(res.status, expectedStatus, `${method} ${path} -> ${json.message}`);
    assert.equal(json.success, expectedStatus < 400);
    assert.equal(typeof json.latencyMs, 'number');
    return json;
  }

  return call;
}

module.exports = { makeToken, startTestApi };
