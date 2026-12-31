// Dùng FitLifeHub demo. Đăng nhập cập nhật LanDangNhapCuoi.
require('dotenv').config();
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('../src/app');
const { getPool } = require('../src/config/db');

const password = process.env.AUTH_TEST_PASSWORD;
test('HR-03 trên SQL Server', { skip: !password && 'Thiếu AUTH_TEST_PASSWORD' }, async (t) => {
  const pool = await getPool();
  t.after(() => pool.close());
  const [db] = (await pool.request().query('SELECT DB_NAME() AS name')).recordset;
  assert.equal(db.name, process.env.DB_NAME || 'FitLifeHub');
  // Dữ liệu mẫu có thể được nạp từ tháng trước.
  const [period] = (
    await pool.request().query(`
    SELECT TOP 1 b.Thang AS thang, b.Nam AS nam
    FROM BANG_LUONG b JOIN LICH_SU_CONG_TAC l ON l.MaNV=b.MaNV
    CROSS APPLY (SELECT DATEFROMPARTS(b.Nam,b.Thang,1) AS startDate) p
    WHERE b.TrangThaiDuyet=N'Chưa duyệt' AND l.MaCNMoi='CN01'
      AND l.NgayBatDau<=EOMONTH(p.startDate) AND (l.NgayKetThuc IS NULL OR l.NgayKetThuc>=EOMONTH(p.startDate))
      AND EXISTS (SELECT 1 FROM LICH_HEN_PT lh WHERE lh.MaHLV=b.MaNV AND lh.TrangThai=N'Đã hoàn thành'
        AND lh.NgayGioTap>=p.startDate AND lh.NgayGioTap<DATEADD(month,1,p.startDate))
    ORDER BY b.Nam DESC,b.Thang DESC`)
  ).recordset;
  assert.ok(period, 'Cần HLV CN01 có buổi hoàn thành trong kỳ chưa duyệt trên DB demo.');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function call(token, path, status, body) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    });
    const json = await res.json();
    assert.equal(res.status, status, path + ' ' + json.message);
    assert.equal(json.success, status < 400);
    assert.equal(typeof json.latencyMs, 'number');
    return json.data;
  }
  async function login(tenDangNhap, matKhau = password) {
    return (await call(null, '/auth/login', 200, { tenDangNhap, matKhau })).token;
  }
  const token = await login('ql_nv0001');
  const p = { maCN: 'CN01', ...period };
  const url = '/payroll?' + new URLSearchParams(p);
  const get = () => call(token, url, 200);
  const write = (action, version, status = 200, extra = {}) =>
    call(token, '/payroll/' + action, status, { ...p, version, ...extra });

  // Giữ giao dịch qua nhiều request trong cùng kịch bản rồi rollback toàn bộ.
  const begin = pool.transaction.bind(pool);
  let active;
  t.mock.method(pool, 'transaction', () => {
    if (active) return active;
    const tx = begin();
    tx.commit = () => tx.rollback();
    return tx;
  });
  async function scenario(fn) {
    const tx = begin();
    await tx.begin();
    let ended = false;
    tx.on('rollback', () => {
      ended = true;
    });
    active = {
      begin: async () => {},
      commit: async () => {},
      request: () => tx.request(),
      rollback: () => tx.rollback(),
      on: tx.on.bind(tx),
    };
    try {
      await fn(tx);
    } finally {
      active = null;
      if (!ended) await tx.rollback();
    }
  }

  await t.test('Chỉ quản lý phụ trách được truy cập', async () => {
    await call(null, url, 401);
    for (const name of ['hlv_nv0013', 'lt_nv0253', 'bh_nv0373', 'ql_nv0002']) {
      const other = await login(name);
      await call(other, url, 403);
      await call(other, '/payroll/approve', 403, p);
    }
  });
  await t.test(
    'Ban Giám đốc chỉ được xem báo cáo',
    { skip: !process.env.AUTH_TEST_BGD_PASSWORD },
    async () => {
      const director = await login(process.env.BGD_USERNAME, process.env.AUTH_TEST_BGD_PASSWORD);
      await call(director, url, 403);
      await call(director, '/payroll/approve', 403, p);
    },
  );
  await t.test('Chặn kỳ sai, kỳ tương lai, sửa số tiền và thiếu phiên bản', async () => {
    for (const q of ['thang=13&nam=2026', 'thang=1&nam=2100', 'thang=0&nam=2026', 'thang=1.5&nam=2026']) {
      await call(token, '/payroll?' + q, 400);
    }
    await write('generate', undefined, 400);
    await write('approve', ' ', 400);
    await write('approve', 'old', 400, { tongLuong: 1 });
    await write('approve', 'old', 409);
    await write('commissions/approve', 'old', 400);
  });
  const before = await get();
  assert.ok(before.items.length > 0);
  const otherRows = async () =>
    (
      await pool.request().input('thang', p.thang).input('nam', p.nam).query(`
    SELECT b.* FROM BANG_LUONG b JOIN LICH_SU_CONG_TAC l ON l.MaNV=b.MaNV
    WHERE b.Thang=@thang AND b.Nam=@nam AND l.MaCNMoi='CN02'
      AND l.NgayBatDau<=EOMONTH(DATEFROMPARTS(@nam,@thang,1))
      AND (l.NgayKetThuc IS NULL OR l.NgayKetThuc>=EOMONTH(DATEFROMPARTS(@nam,@thang,1)))
    ORDER BY b.MaNV`)
    ).recordset;
  await t.test('CN01 không duyệt CN02 hoặc mạo danh người duyệt', async () => {
    const original = await otherRows();
    assert.ok(original.length);
    await call(token, url.replace('CN01', 'CN02'), 403);
    for (const action of ['generate', 'commissions/calculate', 'approve', 'commissions/approve']) {
      await write(action, before.version, 403, { maCN: 'CN02' });
    }
    await write('approve', before.version, 403, { maNV: original[0].MaNV });
    await write('approve', before.version, 403, { maQLDuyet: 'NV0002' });
    assert.deepEqual(await otherRows(), original);
  });
  async function prepare() {
    const calculated = await write('commissions/calculate', before.version);
    const generated = await write('generate', calculated.version);
    assert.ok(generated.soDong > 0);
    return generated;
  }
  await t.test('Tính hoa hồng, lập lương, duyệt HLV rồi duyệt cả chi nhánh', async () => {
    await scenario(async () => {
      const generated = await prepare();
      const trainer = generated.items.find(
        (r) => r.donGiaHienTai && r.trangThai === 'Chưa duyệt' && r.soBuoi,
      );
      assert.ok(trainer);
      assert.equal(trainer.soBuoi, trainer.buoiDay.length);
      assert.equal(trainer.tienHoaHong, trainer.soBuoi * trainer.donGia);
      assert.equal(trainer.tongLuong, trainer.luongCoBan + trainer.tienHoaHong);
      const one = await write('commissions/approve', generated.version, 200, { maNV: trainer.maNV });
      assert.equal(one.soDong, 1);
      const approved = one.items.find((r) => r.maNV === trainer.maNV);
      assert.equal(approved.maQLDuyet, 'NV0001');
      assert.equal(approved.trangThaiHoaHong, 'Đã duyệt');
      const all = await write('approve', one.version);
      assert.equal(all.soDong, one.items.filter((r) => r.trangThai === 'Chưa duyệt').length);
      assert.ok(all.items.every((r) => r.trangThai === 'Đã duyệt'));
      const again = await write('generate', all.version);
      assert.equal(again.soDong, 0);
      assert.deepEqual(again.items, all.items);
      await write('approve', again.version, 409);
    });
    assert.deepEqual(await get(), before);
  });
  await t.test('Đơn giá thay đổi buộc tính hoa hồng và lập lương lại', async () => {
    await scenario(async (tx) => {
      const generated = await prepare();
      const trainer = generated.items.find((r) => r.soBuoi && r.trangThai === 'Chưa duyệt');
      await tx
        .request()
        .input('id', trainer.maNV)
        .query('UPDATE HLV SET DonGiaHoaHong=DonGiaHoaHong+1 WHERE MaNV=@id');
      const changed = await get();
      assert.notEqual(changed.version, generated.version);
      assert.ok(changed.items.find((r) => r.maNV === trainer.maNV).canTinhLai);
      const calculated = await write('commissions/calculate', changed.version);
      assert.ok(calculated.items.find((r) => r.maNV === trainer.maNV).canLapLai);
      await write('approve', calculated.version, 409);
    });
    assert.deepEqual(await get(), before);
  });
});
