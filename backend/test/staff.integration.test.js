// Chỉ chạy trên FitLifeHub demo. Đăng nhập thật cập nhật LanDangNhapCuoi.
require('dotenv').config();
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('../src/app');
const { getPool } = require('../src/config/db');

const password = process.env.AUTH_TEST_PASSWORD;
test('HR-02 trên SQL Server', { skip: !password && 'Thiếu AUTH_TEST_PASSWORD' }, async (t) => {
  const pool = await getPool();
  t.after(() => pool.close());
  const [clock] = (
    await pool.request().query(`SELECT DB_NAME() AS db,
    CONVERT(char(10),GETDATE(),23) today, CONVERT(char(10),DATEADD(day,1,GETDATE()),23) tomorrow`)
  ).recordset;
  assert.equal(clock.db, process.env.DB_NAME || 'FitLifeHub');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function call(token, path, status = 200, body, method = body ? 'POST' : 'GET') {
    const res = await fetch(base + path, {
      method,
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    });
    const json = await res.json();
    assert.equal(res.status, status, method + ' ' + path + ' ' + json.message);
    assert.equal(json.success, status < 400);
    assert.equal(typeof json.latencyMs, 'number');
    return json.data;
  }
  const login = async (tenDangNhap, matKhau = password) =>
    (await call(null, '/auth/login', 200, { tenDangNhap, matKhau })).token;
  const manager = await login('ql_nv0002');
  const api = (...args) => call(manager, '/staff' + args[0], ...args.slice(1));
  const begin = pool.transaction.bind(pool);
  let inspect, prepare;
  // Quan sát trạng thái sau ghi ngay trong giao dịch, luôn rollback trước khi trả kết quả.
  t.mock.method(pool, 'transaction', () => {
    const tx = begin();
    if (prepare) {
      const start = tx.begin.bind(tx);
      tx.begin = async () => {
        await start();
        try {
          await prepare(tx);
        } catch (err) {
          await tx.rollback();
          throw err;
        }
      };
    }
    tx.commit = async () => {
      try {
        if (inspect) await inspect(tx);
      } finally {
        await tx.rollback();
      }
    };
    return tx;
  });

  await t.test('Lọc, phân trang, danh sách chi nhánh đích', async () => {
    const list = await api('?q=NV0013&chucVu=HLV&size=1');
    assert.equal(list.total, 1);
    assert.equal(list.items[0].maNV, 'NV0013');
    assert.ok(list.summary.total > 1);
    assert.equal((await api('?q=NV0013&page=2&size=1')).items.length, 0);
    assert.ok((await api('/transfer-options')).every((row) => row.maCN !== 'CN02'));
    await api('?maCN=CN01', 403);
    await api('?size=0', 400);
  });
  await t.test('Cá nhân chỉ được xem hồ sơ và lịch sử của mình', async () => {
    await call(null, '/staff', 401);
    for (const [name, id] of [
      ['hlv_nv0013', 'NV0013'],
      ['lt_nv0253', 'NV0253'],
      ['bh_nv0373', 'NV0373'],
    ]) {
      const token = await login(name);
      const own = await call(token, '/staff/' + id);
      assert.equal(own.maNV, id);
      assert.equal(own.matKhau, undefined);
      assert.deepEqual(await call(token, '/staff/' + id + '/history'), own.history);
      await call(token, '/staff', 403);
      await call(token, '/staff/NV0002', 403);
      await call(token, '/staff/NV0002/history', 403);
      await call(token, '/staff/' + id, 403, {}, 'PUT');
      await call(token, '/staff/' + id + '/transfer', 403, {});
    }
    await api('/NV0001', 404);
    await api('/NV0001/history', 404);
  });
  await t.test('Chặn Ban Giám đốc', { skip: !process.env.AUTH_TEST_BGD_PASSWORD }, async () => {
    const token = await login(process.env.BGD_USERNAME, process.env.AUTH_TEST_BGD_PASSWORD);
    await call(token, '/staff', 403);
    await call(token, '/staff/NV0013', 403);
  });
  const input = {
    hoTen: 'Kiểm thử',
    sdt: '0901234567',
    luongCoBan: 7000000,
    tenDangNhap: 'test_hr02_' + Date.now(),
    matKhau: password,
    chucVu: 'HLV',
  };
  await t.test('Thêm HLV, nhân viên thường, băm mật khẩu và tạo kỳ đầu', async () => {
    inspect = async (tx) => {
      const {
        recordset: [row],
      } = await tx
        .request()
        .input('name', input.tenDangNhap)
        .query('SELECT MatKhau FROM dbo.TAI_KHOAN WHERE TenDangNhap=@name');
      assert.ok(await require('bcryptjs').compare(password, row.MatKhau));
    };
    const created = await api('', 201, input);
    assert.equal(created.maCN, 'CN02');
    assert.equal(created.donGiaHoaHong, 100000);
    assert.equal(created.history[0].ngayBatDau, clock.today);
    assert.equal(created.history[0].maCNCu, null);
    assert.equal((await api('', 201, { ...input, chucVu: 'Lễ tân' })).donGiaHoaHong, null);
    inspect = null;
    await api('/' + created.maNV, 404);
  });
  await t.test('Trùng tài khoản rollback cả hồ sơ, chặn tạo quản lý và gán chi nhánh', async () => {
    const count = async () =>
      (await pool.request().query('SELECT COUNT(*) AS n FROM dbo.NHAN_VIEN')).recordset[0].n;
    const before = await count();
    await api('', 409, { ...input, tenDangNhap: 'ql_nv0002' });
    assert.equal(await count(), before);
    await api('', 400, { ...input, maCN: 'CN01' });
    await api('', 400, { ...input, chucVu: 'Quản lý chi nhánh' });
    await api('', 400, { ...input, donGiaHoaHong: 0 });
  });
  await t.test('Sửa lương và đơn giá không làm đổi bảng lương đã lập', async () => {
    const staff = await api('/NV0013');
    const payroll = async (db) =>
      (await db.request().query("SELECT * FROM dbo.BANG_LUONG WHERE MaNV='NV0013' ORDER BY Nam,Thang"))
        .recordset;
    const before = await payroll(pool);
    assert.ok(before.some((row) => row.TrangThaiDuyet === 'Đã duyệt'));
    inspect = async (tx) => assert.deepEqual(await payroll(tx), before);
    const patch = {
      hoTen: staff.hoTen,
      sdt: staff.sdt,
      version: staff.version,
      luongCoBan: staff.luongCoBan + 1,
      donGiaHoaHong: staff.donGiaHoaHong + 1,
      chungChi: 'Test',
      chuyenMon: 'Yoga',
    };
    const saved = await api('/NV0013', 200, patch, 'PUT');
    inspect = null;
    assert.equal(saved.luongCoBan, patch.luongCoBan);
    assert.equal(saved.donGiaHoaHong, patch.donGiaHoaHong);
    assert.deepEqual(await api('/NV0013'), staff);
    const conflict = await api('/NV0013', 409, { ...patch, version: saved.version }, 'PUT');
    assert.equal(conflict.code, 'VERSION_CONFLICT');
    await api('/NV0013', 400, { ...patch, chucVu: 'Lễ tân' }, 'PUT');
    await api('/NV0002', 403, patch, 'PUT');
    await api('/NV0001', 404, patch, 'PUT');
  });
  await t.test('Chuẩn hóa trường HLV tùy chọn và giữ kiểm tra trường bắt buộc', async () => {
    const staff = await api('/NV0013');
    const { hoTen, sdt, luongCoBan, donGiaHoaHong, version } = staff;
    const patch = { hoTen, sdt, luongCoBan, donGiaHoaHong, version };
    for (const value of [null, '', '  \t ']) {
      const saved = await api('/NV0013', 200, { ...patch, chungChi: value, chuyenMon: value }, 'PUT');
      assert.equal(saved.chungChi, null);
      assert.equal(saved.chuyenMon, null);
    }
    const saved = await api('/NV0013', 200, { ...patch, chuyenMon: '  Yoga  ' }, 'PUT');
    assert.equal(saved.chuyenMon, 'Yoga');
    for (const invalid of [
      { hoTen: '  ' },
      { chungChi: 123 },
      { chuyenMon: false },
      { chuyenMon: 'a'.repeat(101) },
    ]) {
      await api('/NV0013', 400, { ...patch, ...invalid }, 'PUT');
    }
    assert.deepEqual(await api('/NV0013'), staff);
  });
  const move = { maCNMoi: 'CN01', ngayBatDau: clock.tomorrow };
  await t.test('Chuyển hôm nay thay đổi ngay phạm vi hồ sơ', async () => {
    const before = await api('/NV0253/history');
    inspect = async (tx) => {
      const { profile } = require('../src/services/staff');
      await assert.rejects(profile(tx, { maCN: 'CN02', laQuanLy: true }, 'NV0253'), { status: 404 });
      const moved = await profile(tx, { maCN: 'CN01', laQuanLy: true }, 'NV0253');
      assert.equal(moved.history[0].period, 'current');
      assert.equal(moved.history[1].period, 'past');
      assert.equal(moved.history[0].ngayBatDau, clock.today);
    };
    try {
      await api('/NV0253/transfer', 200, { ...move, ngayBatDau: clock.today });
    } finally {
      inspect = null;
    }
    assert.deepEqual(await api('/NV0253/history'), before);
  });
  await t.test('Không xếp thêm kỳ khi đã có lịch chuyển tương lai', async () => {
    const before = await api('/NV0253/history');
    prepare = async (tx) => {
      const result = await tx
        .request()
        .input('date', clock.tomorrow)
        .query("EXEC dbo.SP_DIEUCHUYEN_NHANSU 'NV0253','CN01',@date");
      assert.equal(result.recordset[0].MaLoi, 0);
    };
    try {
      const conflict = await api('/NV0253/transfer', 409, { maCNMoi: 'CN03', ngayBatDau: '2099-01-01' });
      assert.equal(conflict, null);
    } finally {
      prepare = null;
    }
    assert.deepEqual(await api('/NV0253/history'), before);
  });
  await t.test('Chặn điều chuyển sai quyền, hồi tố, ngày sai, trùng chi nhánh', async () => {
    await api('/NV0002/transfer', 403, move);
    await api('/NV0001/transfer', 404, move);
    await api('/NV0253/transfer', 400, { ...move, ngayBatDau: '2020-01-01' });
    await api('/NV0253/transfer', 400, { ...move, ngayBatDau: '2030-02-30' });
    const conflict = await api('/NV0253/transfer', 409, { ...move, maCNMoi: 'CN02' });
    assert.equal(conflict.maLoi, 50041);
  });
  await t.test('SP trả 50043 kèm danh sách lịch, lịch sử không đổi', async () => {
    const before = await api('/NV0013/history');
    const conflict = await api('/NV0013/transfer', 409, move);
    assert.equal(conflict.maLoi, 50043);
    assert.ok(conflict.lichCanXuLy[0].maLH);
    assert.deepEqual(await api('/NV0013/history'), before);
  });
  await t.test('SP đóng kỳ hôm nay, mở kỳ ngày mai và rollback sau khi đối chiếu', async () => {
    const before = await api('/NV0253/history');
    inspect = async (tx) => {
      const { history } = await require('../src/services/staff').profile(
        tx,
        { maCN: 'CN02', laQuanLy: true },
        'NV0253',
      );
      assert.equal(history.length, before.length + 1);
      assert.equal(history[0].maCNMoi, 'CN01');
      assert.equal(history[0].maCNCu, 'CN02');
      assert.equal(history[0].ngayBatDau, clock.tomorrow);
      assert.equal(history[1].ngayKetThuc, clock.today);
    };
    assert.equal((await api('/NV0253/transfer', 200, move)).maLoi, 0);
    inspect = null;
    assert.deepEqual(await api('/NV0253/history'), before);
  });
});
