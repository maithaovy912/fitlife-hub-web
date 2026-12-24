process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_pos_01';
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
  NV0253: { maNV: 'NV0253', hoTen: 'LT CN01', chucVu: 'Lễ tân', maCN: 'CN01', laHLV: false, laQuanLy: false, trangThai: 'Còn hoạt động' },
  NV0373: { maNV: 'NV0373', hoTen: 'BH CN01', chucVu: 'Nhân viên bán hàng', maCN: 'CN01', laHLV: false, laQuanLy: false, trangThai: 'Còn hoạt động' },
  NV0013: { maNV: 'NV0013', hoTen: 'HLV CN01', chucVu: 'HLV', maCN: 'CN01', laHLV: true, laQuanLy: false, trangThai: 'Còn hoạt động' },
};

function createFakePool() {
  const members = {
    HV00000001: { MaHV: 'HV00000001', HoTen: 'Nguyễn Văn An', SDT: '0901111111', DiemLoyalty: 10, TongChiTieu12T: 1000000, TenHang: 'Silver' },
  };
  const products = {
    SP_12345: { MaSP: 'SP_12345', TenSP: 'SP Test 12345', LoaiSP: 'Phụ kiện khác', GiaBan: 12345 },
    SP001: { MaSP: 'SP001', TenSP: 'Whey 2lbs', LoaiSP: 'Thực phẩm bổ sung', GiaBan: 980000 },
  };
  const packages = {
    G01: { MaGoi: 'G01', TenGoi: 'Gym 3 tháng', LoaiGoi: 'Gym', ThoiHan: 3, SoBuoiPT: null, Gia: 1500000 },
  };
  const stocks = {
    'CN01:SP_12345': { MaCN: 'CN01', MaSP: 'SP_12345', SoLuongTon: 20, SoLuongToiThieu: 5, TrangThai: 'Đang bán' },
    'CN01:SP001': { MaCN: 'CN01', MaSP: 'SP001', SoLuongTon: 5, SoLuongToiThieu: 2, TrangThai: 'Đang bán' },
  };
  const invoices = new Map();
  const invoiceSpLines = new Map();
  const invoicePkgLines = new Map();
  let seq = 1;

  function createRequest() {
    const inputs = {};
    const outputs = {};
    return {
      input(name, _type, value) {
        inputs[name] = value;
        return this;
      },
      output(name, _type) {
        outputs[name] = null;
        return this;
      },
      async query(sqlText) {
        if (sqlText.includes('FROM dbo.TAI_KHOAN tk')) {
          const u = USERS[inputs.maNV];
          return { recordset: u ? [{ ...u }] : [] };
        }
        if (sqlText.includes('FROM dbo.TON_KHO tk') && sqlText.includes('JOIN dbo.SAN_PHAM sp')) {
          return {
            recordset: Object.values(stocks)
              .filter((k) => k.MaCN === inputs.MaCN && k.TrangThai === 'Đang bán')
              .map((k) => ({ ...products[k.MaSP], ...k })),
          };
        }
        if (sqlText.includes('FROM dbo.GOI_DICH_VU') && !sqlText.includes('JOIN dbo.DANG_KY_GOI')) {
          return { recordset: Object.values(packages) };
        }
        if (
          sqlText.includes('SELECT MaHD, MaHV, MaCN, TrangThai FROM dbo.HOA_DON WHERE MaHD = @MaHD')
          || sqlText.includes('SELECT MaHD, MaCN, TrangThai FROM dbo.HOA_DON WHERE MaHD = @MaHD')
        ) {
          const inv = invoices.get(inputs.MaHD);
          return { recordset: inv ? [{ MaHD: inv.MaHD, MaHV: inv.MaHV, MaCN: inv.MaCN, TrangThai: inv.TrangThai }] : [] };
        }
        if (sqlText.includes('FROM dbo.HOA_DON hd') && sqlText.includes('WHERE hd.MaHD = @MaHD')) {
          const inv = invoices.get(inputs.MaHD);
          return { recordset: inv ? [{ ...inv }] : [] };
        }
        if (sqlText.includes('FROM dbo.CT_HOA_DON_SP ct')) {
          return { recordset: invoiceSpLines.get(inputs.MaHD) || [] };
        }
        if (sqlText.includes('FROM dbo.DANG_KY_GOI d')) {
          return { recordset: invoicePkgLines.get(inputs.MaHD) || [] };
        }
        if (sqlText.includes('FROM dbo.HOI_VIEN hv') && sqlText.includes('WHERE hv.MaHV = @MaHV')) {
          const m = members[inputs.MaHV];
          return { recordset: m ? [{ ...m }] : [] };
        }
        if (sqlText.includes('FROM dbo.TON_KHO tk') && sqlText.includes('JOIN dbo.CT_HOA_DON_SP ct')) {
          const spRows = invoiceSpLines.get(inputs.MaHD) || [];
          return {
            recordset: spRows.map((l) => {
              const k = stocks[`${inputs.MaCN}:${l.MaSP}`];
              return { MaCN: k.MaCN, MaSP: k.MaSP, SoLuongTon: k.SoLuongTon };
            }),
          };
        }
        if (sqlText.includes('FROM dbo.HOA_DON hd') && sqlText.includes('SELECT COUNT(*) AS Total')) {
          const list = [...invoices.values()].filter((h) => (
            h.MaCN === inputs.MaCN
            && (!inputs.MaHD || h.MaHD === inputs.MaHD)
            && (!inputs.MaHV || h.MaHV === inputs.MaHV)
            && (!inputs.TrangThai || h.TrangThai === inputs.TrangThai)
          ));
          return { recordset: [{ Total: list.length }] };
        }
        if (sqlText.includes('FROM dbo.HOA_DON hd') && sqlText.includes('OFFSET @Offset ROWS')) {
          const list = [...invoices.values()].filter((h) => (
            h.MaCN === inputs.MaCN
            && (!inputs.MaHD || h.MaHD === inputs.MaHD)
            && (!inputs.MaHV || h.MaHV === inputs.MaHV)
            && (!inputs.TrangThai || h.TrangThai === inputs.TrangThai)
          ));
          return { recordset: list.slice(inputs.Offset || 0, (inputs.Offset || 0) + (inputs.Size || 20)) };
        }
        throw new Error(`Unexpected SQL in test: ${sqlText.slice(0, 120)}`);
      },
      async execute(spName) {
        if (spName === 'dbo.SP_HOADON_Lap') {
          if (!members[inputs.MaHV]) {
            const err = new Error('Hội viên không tồn tại.');
            err.name = 'RequestError';
            err.number = 51113;
            throw err;
          }
          const maHD = `HD${String(seq++).padStart(13, '0')}`;
          const spMatches = [...inputs.ChiTietXML.matchAll(/<SP MaSP="([^"]+)" SoLuong="(\d+)"\/>/g)];
          const goiMatches = [...inputs.ChiTietXML.matchAll(/<Goi MaGoi="([^"]+)"\/>/g)];

          const spRows = [];
          let tienSp = 0;
          for (const [, maSP, slStr] of spMatches) {
            const soLuong = Number(slStr);
            const p = products[maSP];
            const k = stocks[`${inputs.MaCN}:${maSP}`];
            if (!p || !k || k.TrangThai !== 'Đang bán' || k.SoLuongTon < soLuong) {
              const err = new Error('Sản phẩm không bán tại chi nhánh hoặc không đủ tồn.');
              err.name = 'RequestError';
              err.number = 51115;
              throw err;
            }
            const thanhTien = p.GiaBan * soLuong;
            tienSp += thanhTien;
            spRows.push({ MaSP: p.MaSP, TenSP: p.TenSP, LoaiSP: p.LoaiSP, SoLuong: soLuong, DonGia: p.GiaBan, ThanhTien: thanhTien });
          }

          const pkgRows = [];
          let tienGoi = 0;
          goiMatches.forEach(([, maGoi], i) => {
            const g = packages[maGoi];
            tienGoi += g.Gia;
            pkgRows.push({
              STT: i + 1, MaGoi: g.MaGoi, TenGoi: g.TenGoi, LoaiGoi: g.LoaiGoi,
              ThoiHan: g.ThoiHan, SoBuoiPT: g.SoBuoiPT, NgayBatDau: null, NgayHetHan: null,
              SoBuoiPTConLai: null, DaSuDungSpa: false, DonGia: g.Gia, TrangThai: 'Chờ kích hoạt',
            });
          });

          const tong = Number(((tienSp + tienGoi) * (1 - inputs.TyLeGiamGia)).toFixed(2));
          const hv = members[inputs.MaHV];
          const nv = USERS[inputs.MaNVLap];
          invoices.set(maHD, {
            MaHD: maHD, MaCN: inputs.MaCN, TenCN: 'FitLife Quận 1',
            NgayLap: new Date(Date.UTC(2026, 11, 18, 22, 0, 0)),
            MaHV: hv.MaHV, HoTen: hv.HoTen, SDT: hv.SDT,
            MaNVLap: nv.maNV, TenNVLap: nv.hoTen,
            TyLeGiamGia: inputs.TyLeGiamGia, TongThanhToan: tong,
            HinhThucThanhToan: null, NgayThanhToan: null, TrangThai: 'Chờ thanh toán',
          });
          invoiceSpLines.set(maHD, spRows);
          invoicePkgLines.set(maHD, pkgRows);

          return { output: { MaHD: maHD, TongThanhToan: tong } };
        }

        if (spName === 'dbo.SP_HOADON_ThanhToanTruKho') {
          const inv = invoices.get(inputs.MaHD);
          const spRows = invoiceSpLines.get(inputs.MaHD) || [];
          for (const line of spRows) {
            const k = stocks[`${inv.MaCN}:${line.MaSP}`];
            if (k.SoLuongTon < line.SoLuong) {
              const err = new Error('Kho tại chi nhánh phát hành không đủ hoặc sản phẩm đã ngừng bán.');
              err.name = 'RequestError';
              err.number = 51124;
              throw err;
            }
            k.SoLuongTon -= line.SoLuong;
          }
          const pkgRows = invoicePkgLines.get(inputs.MaHD) || [];
          for (const p of pkgRows) {
            p.TrangThai = 'Đang hiệu lực';
            p.NgayBatDau = new Date(Date.UTC(2026, 11, 18));
            p.NgayHetHan = new Date(Date.UTC(2027, 2, 18));
          }
          const now = new Date(Date.UTC(2026, 11, 18, 22, 5, 0));
          inv.TrangThai = 'Đã thanh toán';
          inv.HinhThucThanhToan = inputs.HinhThucTT;
          inv.NgayThanhToan = now;

          // TG02: cộng FLOOR(TongThanhToan / 100000) và TongChiTieu12T
          const hv = members[inv.MaHV];
          hv.DiemLoyalty += Math.floor(inv.TongThanhToan / 100000);
          hv.TongChiTieu12T = Number((hv.TongChiTieu12T + inv.TongThanhToan).toFixed(2));

          return { output: { KetQua: 1, NgayThanhToan: now } };
        }
        throw new Error(`Unexpected SP: ${spName}`);
      },
    };
  }

  return { request: createRequest };
}

test('POS-01 API & Business Rules Verification (F27–F29)', async (t) => {
  activeFakePool = createFakePool();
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

  const tokLT = makeToken(USERS.NV0253);
  const tokBH = makeToken(USERS.NV0373);
  const tokHLV = makeToken(USERS.NV0013);
  const tokBGD = makeToken({ maNV: null, hoTen: 'Ban Giám đốc', chucVu: 'Quản lý cấp cao', maCN: null, laHLV: false, laQuanLy: false });

  await t.test('RBAC: Chặn BGD ở mọi route POS & Hóa đơn; chặn NVBH bán gói; HLV chỉ được xem F29', async () => {
    await call('/invoices', 401);
    await call('/invoices', 403, tokBGD);
    await call('/invoices/pos-catalog', 403, tokBGD);
    await call('/invoices/pos-catalog', 403, tokHLV);
    await call('/invoices', 403, tokHLV, 'POST', { maHV: 'HV00000001', sanPham: [{ maSP: 'SP001', soLuong: 1 }] });

    // Nhân viên bán hàng không được bán gói -> 403
    await call('/invoices', 403, tokBH, 'POST', {
      maHV: 'HV00000001',
      sanPham: [],
      goi: [{ maGoi: 'G01' }],
    });

    // HLV được xem danh sách hóa đơn F29 -> 200
    await call('/invoices', 200, tokHLV);
    // Sai chi nhánh -> 403
    await call('/invoices?maCN=CN02', 403, tokLT);
  });

  await t.test('F27 -> F28 -> F29: Làm tròn 12,34% trên 12.345đ còn 10.821,63đ + trừ kho + chặn hủy sau trả', async () => {
    // Validate tyLeGiamGia ngoài [0,1] -> 400
    await call('/invoices', 400, tokLT, 'POST', {
      maHV: 'HV00000001',
      tyLeGiamGia: 5,
      sanPham: [{ maSP: 'SP_12345', soLuong: 1 }],
    });

    // Lập hóa đơn giảm 12,34% trên 12.345đ -> 10.821,63đ (dùng PascalCase giống Postman)
    const created = await call('/invoices', 201, tokLT, 'POST', {
      MaHV: 'HV00000001',
      MaCN: 'CN01',
      MaNVLap: 'NV9999', // phải bị bỏ qua, server dùng NV0253
      TyLeGiamGia: 0.1234,
      SanPham: [{ MaSP: 'SP_12345', SoLuong: 1 }],
      Goi: [],
    });
    assert.equal(created.data.maCN, 'CN01');
    assert.equal(created.data.maNVLap, 'NV0253');
    assert.equal(created.data.tongThanhToan, 10821.63);
    assert.equal(created.data.trangThai, 'Chờ thanh toán');
    const maHD = created.data.maHD;

    // Sai hình thức thanh toán -> 400
    await call(`/invoices/${maHD}/pay`, 400, tokLT, 'POST', { hinhThucThanhToan: 'Chuyển khoản' });

    // Thanh toán VNPay -> 200, trừ kho SP_12345 từ 20 còn 19, giữ nguyên 10821.63
    const paid = await call(`/invoices/${maHD}/pay`, 200, tokLT, 'POST', { hinhThucThanhToan: 'VNPay' });
    assert.equal(paid.data.trangThai, 'Đã thanh toán');
    assert.equal(paid.data.tongThanhToan, 10821.63);
    assert.equal(paid.data.tonKho[0].soLuongTon, 19);

    // Thanh toán lần 2 -> 400
    await call(`/invoices/${maHD}/pay`, 400, tokLT, 'POST', { hinhThucThanhToan: 'Tiền mặt' });

    // Thử hủy hóa đơn đã thanh toán -> bị chặn 400!
    await call(`/invoices/${maHD}/cancel`, 400, tokLT, 'POST');
    await call(`/invoices/${maHD}`, 400, tokLT, 'DELETE');

    // Tra cứu lại F29 (cả danh sách và chi tiết)
    const searchRes = await call(`/invoices?MaHD=${maHD}`, 200, tokLT);
    assert.equal(searchRes.data.items[0].tongThanhToan, 10821.63);
    const detailRes = await call(`/invoices/${maHD}`, 200, tokLT);
    assert.equal(detailRes.data.chiTietSanPham.length, 1);
    assert.equal(detailRes.data.tongThanhToan, 10821.63);
  });

  await t.test('F27 + F28: Lập và thanh toán gói dịch vụ (kích hoạt gói + cộng điểm TG02)', async () => {
    const created = await call('/invoices', 201, tokLT, 'POST', {
      maHV: 'HV00000001',
      tyLeGiamGia: 0,
      sanPham: [{ maSP: 'SP001', soLuong: 1 }],
      goi: [{ maGoi: 'G01' }],
    });
    assert.equal(created.data.tongThanhToan, 2480000);
    assert.equal(created.data.chiTietGoi[0].trangThai, 'Chờ kích hoạt');

    const paid = await call(`/invoices/${created.data.maHD}/pay`, 200, tokLT, 'POST', {
      hinhThucThanhToan: 'Thẻ',
    });
    // 2.480.000 -> FLOOR(2480000 / 100000) = 24 điểm; 10 + 24 = 34 điểm
    assert.equal(paid.data.diemLoyalty, 34);
    assert.equal(paid.data.goi[0].trangThai, 'Đang hiệu lực');
    assert.equal(paid.data.tonKho[0].soLuongTon, 4);
  });

  await t.test('F29 phân trang server hóa đơn chờ thanh toán (page/size/total)', async () => {
    for (let i = 0; i < 3; i += 1) {
      await call('/invoices', 201, tokLT, 'POST', {
        maHV: 'HV00000001',
        tyLeGiamGia: 0,
        sanPham: [{ maSP: 'SP_12345', soLuong: 1 }],
      });
    }
    const page1 = await call('/invoices?trangThai=Ch%E1%BB%9D+thanh+to%C3%A1n&page=1&size=2', 200, tokLT);
    assert.equal(page1.data.total, 3);
    assert.equal(page1.data.items.length, 2);
    const page2 = await call('/invoices?trangThai=Ch%E1%BB%9D+thanh+to%C3%A1n&page=2&size=2', 200, tokLT);
    assert.equal(page2.data.total, 3);
    assert.equal(page2.data.page, 2);
    assert.equal(page2.data.items.length, 1);

    // Từ chối maHV hoặc sdt vượt quá 10 ký tự -> 400
    await call('/invoices?maHV=HV0000000001', 400, tokLT);
    await call('/invoices?sdt=090123456789', 400, tokLT);
  });
});
