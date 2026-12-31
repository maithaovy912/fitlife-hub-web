// Chạy riêng trên FitLifeHub demo. Đăng nhập cập nhật LanDangNhapCuoi.
// Thay commit bằng rollback trong tiến trình test để không lưu thay đổi nghiệp vụ.
require('dotenv').config();
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('../src/app');
const { getPool } = require('../src/config/db');

const password = process.env.AUTH_TEST_PASSWORD;
test('HR-01 trên SQL Server', { skip: !password && 'Thiếu AUTH_TEST_PASSWORD' }, async (t) => {
  const pool = await getPool();
  t.after(() => pool.close());
  assert.equal(
    (await pool.request().query('SELECT DB_NAME() AS dbName')).recordset[0].dbName,
    process.env.DB_NAME || 'FitLifeHub',
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const path = '/branches/CN02';
  const transaction = pool.transaction.bind(pool);
  t.mock.method(pool, 'transaction', () => {
    const tx = transaction();
    tx.commit = () => tx.rollback();
    return tx;
  });

  async function call(url, expected, token, method = 'GET', body) {
    const res = await fetch(base + url, {
      method,
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    });
    const json = await res.json();
    assert.equal(res.status, expected, method + ' ' + url + ' ' + json.message);
    assert.equal(json.success, expected < 400);
    assert.equal(typeof json.message, 'string');
    assert.equal(typeof json.latencyMs, 'number');
    assert.ok(Object.hasOwn(json, 'data'));
    return json.data;
  }
  const login = async (tenDangNhap, matKhau = password) =>
    (await call('/auth/login', 200, null, 'POST', { tenDangNhap, matKhau })).token;
  const manager = await login('ql_nv0002');
  const original = await call(path, 200, manager);
  const { version, diaChi, sdt, gioMo, gioDong, sucChuaToiDa, tienIch, gates } = original;
  const body = { version, diaChi, sdt, gioMo, gioDong, sucChuaToiDa, tienIch };
  const gate = { version, tenThietBi: 'Thiết bị kiểm thử' };

  await t.test('Chỉ quản lý CN02 được xem và ghi tại CN02', async () => {
    assert.equal(original.maCN, 'CN02');
    assert.equal(original.maQL, 'NV0002');
    assert.ok(gates.length);
    await call(path, 401);
    for (const user of ['hlv_nv0013', 'lt_nv0253', 'bh_nv0373']) {
      const token = await login(user);
      await call(path, 403, token);
      await call(path, 403, token, 'PUT', body);
    }
    await call('/branches/CN01', 403, manager);
    await call('/branches/CN01', 403, manager, 'PUT', body);
    await call('/branches/CN01/gates', 403, manager, 'POST', gate);
    await call(path + '/gates/CN01-C1', 404, manager, 'PUT', gate);
  });
  await t.test(
    'Ban Giám đốc không được truy cập',
    { skip: !process.env.AUTH_TEST_BGD_PASSWORD },
    async () => {
      const token = await login(process.env.BGD_USERNAME, process.env.AUTH_TEST_BGD_PASSWORD);
      await call(path, 403, token);
      await call(path + '/gates', 403, token, 'POST', gate);
    },
  );
  await t.test('Từ chối trường chỉ đọc và dữ liệu không hợp lệ', async () => {
    for (const patch of [
      { maCN: 'CN01' },
      { trangThai: 'Ngừng hoạt động' },
      { maQL: 'NV0001' },
      { tenCN: 'Đổi tên' },
      { sdt: '123' },
      { diaChi: '  ' },
      { gioMo: gioDong },
      { gioDong: '25:00' },
      { sucChuaToiDa: 0 },
      { sucChuaToiDa: 2.5 },
      { tienIch: ['Gym', ' gym '] },
      { tienIch: ['x'.repeat(51)] },
    ])
      await call(path, 400, manager, 'PUT', { ...body, ...patch });
    await call(path + '/gates', 400, manager, 'POST', { ...gate, maCua: 'CN01-C1' });
    await call(path + '/gates', 400, manager, 'POST', { ...gate, tenThietBi: ' ' });
  });
  await t.test('Từ chối version không phải chuỗi hoặc chỉ có khoảng trắng trước giao dịch', async () => {
    const before = pool.transaction.mock.callCount();
    for (const invalid of [undefined, null, '', '  ', 123, true, {}, []]) {
      await call(path, 400, manager, 'PUT', { ...body, version: invalid });
    }
    await call(path + '/gates', 400, manager, 'POST', { ...gate, version: 1 });
    await call(path + '/gates/' + gates[0].maCua, 400, manager, 'PUT', { ...gate, version: ' ' });
    assert.equal(pool.transaction.mock.callCount(), before);
  });
  await t.test('Đọc lại thông tin và tiện ích trong giao dịch, chặn bản cũ', async () => {
    const updated = await call(path, 200, manager, 'PUT', {
      ...body,
      gioMo: '06:12',
      gioDong: '21:45',
      sucChuaToiDa: 303,
      tienIch: [' Tủ đồ ', 'Yoga'],
    });
    assert.equal(updated.gioMo, '06:12:00');
    assert.equal(updated.gioDong, '21:45:00');
    assert.equal(updated.sucChuaToiDa, 303);
    assert.deepEqual(updated.tienIch.sort(), ['Tủ đồ', 'Yoga']);
    assert.equal(updated.trangThai, original.trangThai);
    assert.notEqual(updated.version, version);
    const conflict = await call(path, 409, manager, 'PUT', { ...body, version: updated.version });
    assert.equal(conflict.code, 'VERSION_CONFLICT');
  });
  await t.test('Địa chỉ trùng trả 409 nhưng không báo xung đột phiên bản', async () => {
    const other = (await pool.request().query("SELECT DiaChi FROM dbo.CHI_NHANH WHERE MaCN='CN01'"))
      .recordset[0];
    const duplicate = await call(path, 409, manager, 'PUT', { ...body, diaChi: other.DiaChi });
    assert.notEqual(duplicate?.code, 'VERSION_CONFLICT');
  });
  await t.test('Sinh mã và đổi tên cửa đúng chi nhánh', async () => {
    const created = await call(path + '/gates', 201, manager, 'POST', gate);
    const added = created.gates.find((g) => !gates.some((old) => old.maCua === g.maCua));
    assert.match(added.maCua, /^CN02-C[0-9]+$/);
    assert.equal(added.tenThietBi, gate.tenThietBi);
    const edited = await call(path + '/gates/' + gates[0].maCua, 200, manager, 'PUT', gate);
    assert.equal(edited.gates[0].tenThietBi, gate.tenThietBi);
    assert.equal(edited.gates[0].maCua, gates[0].maCua);
  });
  assert.deepEqual(await call(path, 200, manager), original);
});
