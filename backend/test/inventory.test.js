process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_inv_01';
process.env.BGD_USERNAME = process.env.BGD_USERNAME || 'bgd_demo';
process.env.BGD_PASSWORD_HASH = process.env.BGD_PASSWORD_HASH || '$2a$10$wMLuuJNn4JBJiBpH6ZsS6Ols0rNqps4XI7oUVyDUeK4cqAwHLGRLu';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');

const db = require('../src/config/db');

let activeFakePool = null;
db.getPool = async () => activeFakePool;

const app = require('../src/app');

function makeToken(user) {
  return jwt.sign(user, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
    subject: user.maNV ? user.maNV : process.env.BGD_USERNAME,
  });
}

const USERS = {
  NV0001: { maNV: 'NV0001', hoTen: 'QL CN01', chucVu: 'Quản lý chi nhánh', maCN: 'CN01', laHLV: false, laQuanLy: true, trangThai: 'Còn hoạt động' },
  NV0373: { maNV: 'NV0373', hoTen: 'BH CN01', chucVu: 'Nhân viên bán hàng', maCN: 'CN01', laHLV: false, laQuanLy: false, trangThai: 'Còn hoạt động' },
  NV0253: { maNV: 'NV0253', hoTen: 'LT CN01', chucVu: 'Lễ tân', maCN: 'CN01', laHLV: false, laQuanLy: false, trangThai: 'Còn hoạt động' },
  NV0013: { maNV: 'NV0013', hoTen: 'HLV CN01', chucVu: 'HLV', maCN: 'CN01', laHLV: true, laQuanLy: false, trangThai: 'Còn hoạt động' },
};

function createFakePool() {
  const products = [
    { MaSP: 'SP001', TenSP: 'Whey Isolate 2lbs', LoaiSP: 'Thực phẩm bổ sung', GiaBan: 980000 },
    { MaSP: 'SP_12345', TenSP: 'Mẫu Test 12.345', LoaiSP: 'Phụ kiện khác', GiaBan: 12345 },
  ];
  const stocks = [
    {
      MaCN: 'CN01', TenCN: 'FitLife Q1', MaSP: 'SP001', TenSP: 'Whey Isolate 2lbs',
      LoaiSP: 'Thực phẩm bổ sung', GiaBan: 980000, SoLuongTon: 4, SoLuongToiThieu: 10,
      SoLuongToiDa: 100, ThoiDiemCapNhat: new Date(Date.UTC(2026, 11, 18, 10, 0, 0)), TrangThai: 'Đang bán',
    },
    {
      MaCN: 'CN01', TenCN: 'FitLife Q1', MaSP: 'SP_12345', TenSP: 'Mẫu Test 12.345',
      LoaiSP: 'Phụ kiện khác', GiaBan: 12345, SoLuongTon: 152, SoLuongToiThieu: 5,
      SoLuongToiDa: 200, ThoiDiemCapNhat: new Date(Date.UTC(2026, 11, 18, 10, 0, 0)), TrangThai: 'Đang bán',
    },
  ];

  function createRequest() {
    const inputs = {};
    return {
      input(name, _type, value) {
        inputs[name] = value;
        return this;
      },
      async query(sqlText) {
        // verifyToken -> findEmployee
        if (sqlText.includes('FROM dbo.TAI_KHOAN tk')) {
          const u = USERS[inputs.maNV];
          return { recordset: u ? [{ ...u }] : [] };
        }
        // F26 PUT /products/:maSP (check lock select before paginated list, avoid matching LastNumber)
        if (!sqlText.includes('AS LastNumber') && sqlText.includes('FROM dbo.SAN_PHAM WITH (UPDLOCK, HOLDLOCK)')) {
          const found = products.find((p) => p.MaSP === inputs.MaSP);
          return { recordset: found ? [{ ...found }] : [] };
        }
        // F26 GET /products
        if (sqlText.includes('FROM dbo.SAN_PHAM') && sqlText.includes('SELECT COUNT(*) AS Total')) {
          const filtered = products.filter((p) => {
            if (inputs.LoaiSP && p.LoaiSP !== inputs.LoaiSP) return false;
            if (inputs.QPattern) {
              const kw = inputs.QPattern.replace(/^%|%$/g, '').toLowerCase();
              return p.MaSP === inputs.QExact || p.TenSP.toLowerCase().includes(kw);
            }
            return true;
          });
          return { recordset: [{ Total: filtered.length }] };
        }
        if (sqlText.includes('SELECT MaSP, TenSP, LoaiSP, GiaBan') && sqlText.includes('FROM dbo.SAN_PHAM') && sqlText.includes('OFFSET @Offset ROWS')) {
          const filtered = products.filter((p) => {
            if (inputs.LoaiSP && p.LoaiSP !== inputs.LoaiSP) return false;
            if (inputs.QPattern) {
              const kw = inputs.QPattern.replace(/^%|%$/g, '').toLowerCase();
              return p.MaSP === inputs.QExact || p.TenSP.toLowerCase().includes(kw);
            }
            return true;
          });
          return { recordset: filtered.slice(inputs.Offset || 0, (inputs.Offset || 0) + (inputs.Size || 100)) };
        }
        // F26 POST /products ID gen + INSERT
        if (sqlText.includes('AS LastNumber') && sqlText.includes('FROM dbo.SAN_PHAM')) {
          const nums = products
            .map((p) => (/^SP\d+$/.test(p.MaSP) ? Number(p.MaSP.slice(2)) : null))
            .filter((n) => n !== null);
          return { recordset: [{ LastNumber: nums.length ? Math.max(...nums) : 0 }] };
        }
        if (sqlText.includes('INSERT INTO dbo.SAN_PHAM')) {
          if (products.some((p) => p.TenSP.toLowerCase() === inputs.TenSP.toLowerCase())) {
            const err = new Error("Violation of UNIQUE KEY constraint 'UQ_SANPHAM_TenSP'");
            err.name = 'RequestError';
            err.number = 2627;
            throw err;
          }
          const row = { MaSP: inputs.MaSP, TenSP: inputs.TenSP, LoaiSP: inputs.LoaiSP, GiaBan: inputs.GiaBan };
          products.push(row);
          return { recordset: [row], rowsAffected: [1] };
        }
        if (sqlText.includes('UPDATE dbo.SAN_PHAM')) {
          const found = products.find((p) => p.MaSP === inputs.MaSP);
          if (!found) return { recordset: [], rowsAffected: [0] };
          if (products.some((p) => p.MaSP !== inputs.MaSP && p.TenSP.toLowerCase() === inputs.TenSP.toLowerCase())) {
            const err = new Error("Violation of UNIQUE KEY constraint 'UQ_SANPHAM_TenSP'");
            err.name = 'RequestError';
            err.number = 2627;
            throw err;
          }
          found.TenSP = inputs.TenSP;
          found.LoaiSP = inputs.LoaiSP;
          found.GiaBan = inputs.GiaBan;
          return { recordset: [{ ...found }], rowsAffected: [1] };
        }
        // F39 GET /stock summary
        if (sqlText.includes('AS TongMatHang') && sqlText.includes('FROM dbo.TON_KHO')) {
          const branchRows = stocks.filter((s) => s.MaCN === inputs.MaCN);
          return {
            recordset: [{
              TongMatHang: branchRows.length,
              DangBan: branchRows.filter((s) => s.TrangThai === 'Đang bán').length,
              NgungBan: branchRows.filter((s) => s.TrangThai === 'Ngừng bán').length,
              SapHetHang: branchRows.filter((s) => s.TrangThai === 'Đang bán' && s.SoLuongTon <= s.SoLuongToiThieu).length,
              HetHang: branchRows.filter((s) => s.TrangThai === 'Đang bán' && s.SoLuongTon === 0).length,
            }],
          };
        }
        // F39 GET /stock count + rows
        if (sqlText.includes('FROM dbo.TON_KHO tk')) {
          const filtered = stocks.filter((s) => {
            if (s.MaCN !== inputs.MaCN) return false;
            if (inputs.LoaiSP && s.LoaiSP !== inputs.LoaiSP) return false;
            if (inputs.TrangThai && s.TrangThai !== inputs.TrangThai) return false;
            if (inputs.LowStockOnly && !(s.TrangThai === 'Đang bán' && s.SoLuongTon <= s.SoLuongToiThieu)) return false;
            if (inputs.QPattern) {
              const kw = inputs.QPattern.replace(/^%|%$/g, '').toLowerCase();
              return s.MaSP === inputs.QExact || s.TenSP.toLowerCase().includes(kw);
            }
            return true;
          });
          if (sqlText.includes('SELECT COUNT(*) AS Total')) {
            return { recordset: [{ Total: filtered.length }] };
          }
          return { recordset: filtered.slice(inputs.Offset || 0, (inputs.Offset || 0) + (inputs.Size || 20)) };
        }
        // F39 POST /stock
        if (sqlText.includes('SELECT MaSP, TenSP FROM dbo.SAN_PHAM')) {
          const sp = products.find((p) => p.MaSP === inputs.MaSP);
          return { recordset: sp ? [{ MaSP: sp.MaSP, TenSP: sp.TenSP }] : [] };
        }
        if (sqlText.includes('INSERT INTO dbo.TON_KHO')) {
          if (stocks.some((s) => s.MaCN === inputs.MaCN && s.MaSP === inputs.MaSP)) {
            const err = new Error("Violation of PRIMARY KEY constraint 'PK_TON_KHO'");
            err.name = 'RequestError';
            err.number = 2627;
            throw err;
          }
          const sp = products.find((p) => p.MaSP === inputs.MaSP);
          const row = {
            MaCN: inputs.MaCN, TenCN: 'FitLife Q1', MaSP: inputs.MaSP,
            TenSP: sp.TenSP, LoaiSP: sp.LoaiSP, GiaBan: sp.GiaBan,
            SoLuongTon: inputs.SoLuongTon, SoLuongToiThieu: inputs.SoLuongToiThieu,
            SoLuongToiDa: inputs.SoLuongToiDa, TrangThai: inputs.TrangThai,
            ThoiDiemCapNhat: new Date(Date.UTC(2026, 11, 18, 12, 0, 0)),
          };
          stocks.push(row);
          return { recordset: [row], rowsAffected: [1] };
        }
        // F39 PATCH /stock/:maCN/:maSP
        if (sqlText.includes('FROM dbo.TON_KHO WITH (UPDLOCK, HOLDLOCK)')) {
          const found = stocks.find((s) => s.MaCN === inputs.MaCN && s.MaSP === inputs.MaSP);
          return { recordset: found ? [{ ...found }] : [] };
        }
        if (sqlText.includes('UPDATE dbo.TON_KHO')) {
          const found = stocks.find((s) => s.MaCN === inputs.MaCN && s.MaSP === inputs.MaSP);
          if (!found) return { recordset: [], rowsAffected: [0] };
          found.SoLuongTon = inputs.SoLuongTon;
          found.SoLuongToiThieu = inputs.SoLuongToiThieu;
          found.SoLuongToiDa = inputs.SoLuongToiDa;
          found.TrangThai = inputs.TrangThai;
          found.ThoiDiemCapNhat = new Date(Date.UTC(2026, 11, 18, 12, 30, 0));
          return { recordset: [{ ...found }], rowsAffected: [1] };
        }
        throw new Error(`Unexpected SQL in test: ${sqlText.slice(0, 120)}`);
      },
    };
  }

  let txBegins = 0;
  function simulatePosDeduction(maCN, maSP, qty) {
    const found = stocks.find((s) => s.MaCN === maCN && s.MaSP === maSP);
    found.SoLuongTon -= qty;
    found.ThoiDiemCapNhat = new Date(found.ThoiDiemCapNhat.getTime() + 5000);
  }

  return {
    request: createRequest,
    Transaction: null,
    getTxCount: () => txBegins,
    bumpTx: () => { txBegins += 1; },
    simulatePosDeduction,
  };
}

test('INV-01 API & RBAC verification (F26, F39)', async (t) => {
  const fakePool = createFakePool();
  activeFakePool = fakePool;

  // Patch sql.Transaction & sql.Request cleanly for controller transactions
  const OrigTx = db.sql.Transaction;
  const OrigReq = db.sql.Request;
  db.sql.Transaction = class MockTx {
    constructor(pool) { this.pool = pool; }
    async begin() { this.pool.bumpTx?.(); }
    async commit() {}
    async rollback() {}
  };
  db.sql.Request = function MockReq(txOrPool) {
    return (txOrPool?.pool || fakePool).request();
  };
  t.after(() => {
    db.sql.Transaction = OrigTx;
    db.sql.Request = OrigReq;
  });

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

  const tokQL = makeToken(USERS.NV0001);
  const tokBH = makeToken(USERS.NV0373);
  const tokLT = makeToken(USERS.NV0253);
  const tokHLV = makeToken(USERS.NV0013);
  const tokBGD = makeToken({ maNV: null, hoTen: 'Ban Giám đốc', chucVu: 'Quản lý cấp cao', maCN: null, laHLV: false, laQuanLy: false });

  await t.test('Chặn chưa đăng nhập, Ban Giám đốc và sai vai trò', async () => {
    await call('/inventory/products', 401);
    await call('/inventory/products', 403, tokBGD);
    await call('/inventory/stock', 403, tokBGD);
    await call('/inventory/products', 403, tokHLV);
    await call('/inventory/stock', 403, tokHLV);

    // Chỉ Quản lý chi nhánh được tạo/sửa sản phẩm (NVBH và Lễ tân nhận 403)
    await call('/inventory/products', 403, tokBH, 'POST', { tenSP: 'Test', loaiSP: 'Bình nước', giaBan: 100000 });
    await call('/inventory/products/SP001', 403, tokBH, 'PUT', { tenSP: 'Test', loaiSP: 'Bình nước', giaBan: 100000 });
    await call('/inventory/products', 403, tokLT, 'POST', { tenSP: 'Test', loaiSP: 'Bình nước', giaBan: 100000 });
    await call('/inventory/stock/CN01/SP001', 403, tokLT, 'PATCH', { soLuongTon: 10 });
  });

  await t.test('F26 CRUD danh mục sản phẩm (GET/POST/PUT + bắt trùng & validate)', async () => {
    const listRes = await call('/inventory/products', 200, tokBH);
    assert.equal(listRes.data.total, 2);

    const created = await call('/inventory/products', 201, tokQL, 'POST', {
      tenSP: 'Bình nước FitLife 750ml',
      loaiSP: 'Bình nước',
      giaBan: 250000,
    });
    assert.equal(created.data.maSP, 'SP002');

    // Trùng tên -> 409
    await call('/inventory/products', 409, tokQL, 'POST', {
      tenSP: 'Bình nước FitLife 750ml',
      loaiSP: 'Bình nước',
      giaBan: 250000,
    });

    // Sai enum loại hoặc giá <= 0 -> 400
    await call('/inventory/products', 400, tokQL, 'POST', {
      tenSP: 'Sai loại',
      loaiSP: 'Không hợp lệ',
      giaBan: 100000,
    });
    await call('/inventory/products', 400, tokQL, 'POST', {
      tenSP: 'Giá 0',
      loaiSP: 'Bình nước',
      giaBan: 0,
    });

    // PUT cập nhật kiểm tra version, xung đột 409, trùng tên 409 (không báo VERSION_CONFLICT) & 404
    const sp002Version = created.data.version;
    assert.equal(typeof sp002Version, 'string');
    const updated = await call('/inventory/products/SP002', 200, tokQL, 'PUT', {
      tenSP: 'Bình nước FitLife 1L',
      loaiSP: 'Bình nước',
      giaBan: 310000,
      version: sp002Version,
    });
    assert.equal(updated.data.giaBan, 310000);
    assert.notEqual(updated.data.version, sp002Version);

    // Dùng version cũ -> 409 VERSION_CONFLICT
    const prodConflict = await call('/inventory/products/SP002', 409, tokQL, 'PUT', {
      tenSP: 'Bình nước FitLife 1L',
      loaiSP: 'Bình nước',
      giaBan: 320000,
      version: sp002Version,
    });
    assert.equal(prodConflict.data?.code, 'VERSION_CONFLICT');

    // Trùng tên -> 409 nhưng không báo VERSION_CONFLICT
    const prodDup = await call('/inventory/products/SP002', 409, tokQL, 'PUT', {
      tenSP: 'Whey Isolate 2lbs',
      loaiSP: 'Bình nước',
      giaBan: 310000,
      version: updated.data.version,
    });
    assert.notEqual(prodDup.data?.code, 'VERSION_CONFLICT');

    await call('/inventory/products/SP999999', 404, tokQL, 'PUT', {
      tenSP: 'Không có',
      loaiSP: 'Bình nước',
      giaBan: 100000,
      version: sp002Version,
    });
  });

  await t.test('Từ chối version không phải chuỗi hoặc chỉ có khoảng trắng trước giao dịch', async () => {
    const before = fakePool.getTxCount();
    for (const invalid of [undefined, null, '', '  ', 123, true, {}, []]) {
      await call('/inventory/products/SP001', 400, tokQL, 'PUT', {
        tenSP: 'Whey Isolate 2lbs',
        loaiSP: 'Thực phẩm bổ sung',
        giaBan: 990000,
        version: invalid,
      });
      await call('/inventory/stock/CN01/SP001', 400, tokBH, 'PATCH', {
        soLuongToiThieu: 12,
        version: invalid,
      });
    }
    assert.equal(fakePool.getTxCount(), before);
  });

  await t.test('F39 Tồn kho chi nhánh (lọc tồn thấp, khóa chi nhánh, partial PATCH & version)', async () => {
    // Khác chi nhánh -> 403
    await call('/inventory/stock?maCN=CN02', 403, tokBH);
    await call('/inventory/stock/CN02/SP001', 403, tokBH, 'PATCH', { soLuongTon: 10, version: 'v1' });

    // Lọc lowStockOnly=true -> chỉ trả SP001 (4 <= 10)
    const low = await call('/inventory/stock?lowStockOnly=true', 200, tokBH);
    assert.equal(low.data.total, 1);
    assert.equal(low.data.items[0].maSP, 'SP001');
    assert.equal(low.data.items[0].sapHetHang, true);
    const sp001Version = low.data.items[0].version;

    // Cho phép vẫn đổi trạng thái hoặc tăng nhẹ khi đang dưới Min (newTon=6 < 10 <= Max=100)
    const partialRestock = await call('/inventory/stock/CN01/SP001', 200, tokBH, 'PATCH', {
      soLuongTon: 6,
      trangThai: 'Ngừng bán',
      version: sp001Version,
    });
    assert.equal(partialRestock.data.soLuongTon, 6);
    assert.equal(partialRestock.data.trangThai, 'Ngừng bán');
    assert.notEqual(partialRestock.data.version, sp001Version);

    // Không tồn tại (CN01, SP999) -> 404
    await call('/inventory/stock/CN01/SP999', 404, tokBH, 'PATCH', {
      soLuongTon: 10,
      version: sp001Version,
    });

    // Vượt Max -> 400
    await call('/inventory/stock/CN01/SP001', 400, tokBH, 'PATCH', {
      soLuongTon: 101,
      version: partialRestock.data.version,
    });

    // Mô phỏng ca POS bán trừ tồn kho 152 -> 150 trong lúc đang mở form chỉnh ngưỡng tối thiểu
    const beforePos = await call('/inventory/stock?q=SP_12345', 200, tokBH);
    const row12345 = beforePos.data.items[0];
    assert.equal(row12345.soLuongTon, 152);
    fakePool.simulatePosDeduction('CN01', 'SP_12345', 2);

    // Gửi PATCH chỉ đổi ngưỡng tối thiểu với version cũ trước khi POS bán -> 409 VERSION_CONFLICT
    const stockConflict = await call('/inventory/stock/CN01/SP_12345', 409, tokBH, 'PATCH', {
      soLuongToiThieu: 12,
      version: row12345.version,
    });
    assert.equal(stockConflict.data?.code, 'VERSION_CONFLICT');

    // Tải lại bản mới (tồn còn 150) và chỉ gửi trường thay đổi (soLuongToiThieu) -> giữ nguyên 150
    const afterPos = await call('/inventory/stock?q=SP_12345', 200, tokBH);
    const freshRow = afterPos.data.items[0];
    assert.equal(freshRow.soLuongTon, 150);
    const patchedMin = await call('/inventory/stock/CN01/SP_12345', 200, tokBH, 'PATCH', {
      soLuongToiThieu: 12,
      version: freshRow.version,
    });
    assert.equal(patchedMin.data.soLuongTon, 150);
    assert.equal(patchedMin.data.soLuongToiThieu, 12);

    // Khởi tạo SP002 vào kho CN01 -> 201 (có trả version), gọi lại -> 409
    const initRes = await call('/inventory/stock', 201, tokBH, 'POST', {
      maSP: 'SP002',
      soLuongTon: 25,
      soLuongToiThieu: 5,
      soLuongToiDa: 100,
    });
    assert.equal(typeof initRes.data.version, 'string');
    await call('/inventory/stock', 409, tokBH, 'POST', {
      maSP: 'SP002',
      soLuongTon: 25,
      soLuongToiThieu: 5,
      soLuongToiDa: 100,
    });
  });
});
