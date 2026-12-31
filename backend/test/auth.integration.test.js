// Chạy riêng trên FitLifeHub đã nạp seed. Đăng nhập thật cập nhật LanDangNhapCuoi.
require('dotenv').config();
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const { getPool } = require('../src/config/db');

const password = process.env.AUTH_TEST_PASSWORD;

test('AUTH-01 trên SQL Server', { skip: !password && 'Thiếu AUTH_TEST_PASSWORD' }, async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const pool = await getPool();
  t.after(() => pool.close());

  async function call(url, expected, token, body, method = body ? 'POST' : 'GET') {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api' + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body && JSON.stringify(body),
    });
    const json = await res.json();
    assert.equal(res.status, expected, method + ' ' + url + ' ' + json.message);
    assert.equal(json.success, expected === 200);
    assert.equal(typeof json.latencyMs, 'number');
    return json.data;
  }
  const login = (tenDangNhap, matKhau, status = 200) =>
    call('/auth/login', status, null, { tenDangNhap, matKhau });
  const lastLogin = async () =>
    (
      await pool
        .request()
        .query("SELECT LanDangNhapCuoi AS lastLogin FROM dbo.TAI_KHOAN WHERE MaNV = 'NV0001'")
    ).recordset[0].lastLogin;

  const health = await call('/health', 200);
  assert.equal(health.dbName, process.env.DB_NAME || 'FitLifeHub');
  assert.equal(health.ok, 1);

  await t.test('Sai thông tin, tài khoản khóa, thiếu hoặc hết hạn JWT', async () => {
    const before = await lastLogin();
    await login('', '', 400);
    await login('ql_nv0001', 'invalid-' + password, 401);
    await login('lt_nv0262', password, 403);
    assert.deepEqual(await lastLogin(), before);
    await call('/auth/me', 401);
    await call('/auth/me', 401, 'invalid-token');
    await call('/auth/me', 401, jwt.sign({ maNV: 'NV0001' }, process.env.JWT_SECRET, { expiresIn: -1 }));
  });

  const tokens = {};
  for (const [name, role, maNV, maCN] of [
    ['ql_nv0001', 'Quản lý chi nhánh', 'NV0001', 'CN01'],
    ['hlv_nv0013', 'HLV', 'NV0013', 'CN02'],
    ['lt_nv0253', 'Lễ tân', 'NV0253', 'CN02'],
    ['bh_nv0373', 'Nhân viên bán hàng', 'NV0373', 'CN02'],
    [process.env.BGD_USERNAME, 'Quản lý cấp cao', null, null],
  ]) {
    await t.test(role, { skip: !maNV && !process.env.AUTH_TEST_BGD_PASSWORD }, async () => {
      const { token, user } = await login(name, maNV ? password : process.env.AUTH_TEST_BGD_PASSWORD);
      tokens[role] = token;
      const claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      assert.equal(claims.exp - claims.iat, 8 * 3600);
      const expected = {
        maNV,
        maCN,
        chucVu: role,
        laHLV: role === 'HLV',
        laQuanLy: role === 'Quản lý chi nhánh',
      };
      for (const [key, value] of Object.entries(expected)) assert.equal(claims[key], value);
      assert.ok(user.hoTen);
      assert.deepEqual(user, { ...expected, hoTen: user.hoTen });
      assert.deepEqual((await call('/auth/me', 200, token)).user, user);
      if (maNV === 'NV0001') {
        const { recordset } = await pool
          .request()
          .query(
            "SELECT DATEDIFF(second,LanDangNhapCuoi,GETDATE()) AS elapsed FROM dbo.TAI_KHOAN WHERE MaNV='NV0001'",
          );
        assert.ok(Math.abs(recordset[0].elapsed) < 10);
      }
    });
  }

  const bgd = tokens['Quản lý cấp cao'];
  await t.test('BGD_USERNAME có khoảng trắng khi đăng nhập và xác minh phiên', { skip: !bgd }, async (t) => {
    const original = process.env.BGD_USERNAME;
    t.after(() => {
      process.env.BGD_USERNAME = original;
    });
    process.env.BGD_USERNAME = '  ' + original.trim() + '  ';
    const { token, user } = await login(original.trim(), process.env.AUTH_TEST_BGD_PASSWORD);
    assert.equal(user.chucVu, 'Quản lý cấp cao');
    assert.deepEqual((await call('/auth/me', 200, token)).user, user);
  });
  await t.test('Router hội viên', async () => {
    await call('/members/search?q=HV_TESTPT', 401);
    const result = await call('/members/search?q=HV_TESTPT', 200, tokens['Lễ tân']);
    assert.ok(result.items.some((h) => h.maHV === 'HV_TESTPT'));
    await call('/members', 403, tokens.HLV, {});
    if (bgd) await call('/members/HV_TESTPT', 403, bgd);
  });
  await t.test('INT-01 · Gói, kiosk và báo cáo theo vai trò', async () => {
    const reception = tokens['Lễ tân'];
    const manager = tokens['Quản lý chi nhánh'];
    const sales = tokens['Nhân viên bán hàng'];
    for (const path of ['/packages', '/subscriptions?size=1', '/kiosk/gates']) {
      await call(path, 401);
      await call(path, 200, reception);
      await call(path, 200, manager);
      for (const token of [sales, tokens.HLV, bgd].filter(Boolean)) {
        await call(path, 403, token);
      }
    }
    await call('/packages', 403, reception, {});
    await call('/branches/CN01/occupancy', 403, reception);
    await call('/reports/branches', 200, manager);
    if (bgd) await call('/reports/branches', 200, bgd);
    for (const token of [reception, sales, tokens.HLV]) {
      await call('/reports/branches', 403, token);
    }
  });

  await t.test('INT-01 · Tra đúng hóa đơn chờ thanh toán ở trang sau', async () => {
    const reception = tokens['Lễ tân'];
    const path = '/invoices?maCN=CN02&trangThai=Chờ thanh toán&size=20';
    const { items } = await call(path + '&page=2', 200, reception);
    assert.ok(items.length, 'Cần hơn 20 hóa đơn chờ thanh toán tại CN02 trong DB demo');
    const { maHD, maHV } = items[0];
    const result = await call(path + '&' + new URLSearchParams({ maHD, maHV }), 200, reception);
    assert.equal(result.total, 1);
    assert.equal(result.items[0].maHD, maHD);
    assert.equal(result.items[0].maHV, maHV);
  });

  await t.test('INT-01 · SCR-71 và kiosk đếm cùng lượt chưa quét ra', async () => {
    const manager = tokens['Quản lý chi nhánh'];
    const kiosk = await call('/branches/CN01/occupancy', 200, manager);
    const live = await call('/reports/occupancy/live?MaCN=CN01', 200, manager);
    assert.equal(live.KhachHienTai, kiosk.soKhachHienTai);
    assert.equal(live.TyLeHienTai, kiosk.tyLeLapDay);
    await call('/reports/occupancy/live?MaCN=CN02', 403, manager);
  });

  await t.test('Router PT', async () => {
    await call('/pt/schedule?maCN=CN02', 200, tokens.HLV);
    await call('/pt/bookings?size=1', 200, tokens.HLV);
    await call('/pt/schedule?maCN=CN02', 403, tokens['Quản lý chi nhánh']);
    await call('/pt/bookings', 403, tokens['Nhân viên bán hàng']);
    if (bgd) {
      await call('/pt/bookings', 403, bgd);
      await call('/pt/bookings', 403, bgd, {});
      await call('/pt/bookings/0/cancel', 403, bgd, null, 'PATCH');
    }
  });
});
