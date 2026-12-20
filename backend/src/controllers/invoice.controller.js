// POS-01 – API Lập Hóa đơn, Thanh toán Trừ kho & Tra cứu/In lại Hóa đơn (F27–F29)
// Đồng bộ 100% với SP thật: dbo.SP_HOADON_Lap (SP11) và dbo.SP_HOADON_ThanhToanTruKho (SP12),
// dùng trực tiếp HOA_DON.MaCN và làm tròn TongThanhToan 2 chữ số thập phân (FN_N2_TongHoaDon).
const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

const PAYMENT_METHODS = ['Tiền mặt', 'VNPay', 'Thẻ'];
const INVOICE_STATUSES = ['Chờ thanh toán', 'Đã thanh toán', 'Đã hủy'];
const SAFE_CODE_RE = /^[A-Za-z0-9_-]{1,10}$/;
const SAFE_HD_RE = /^[A-Za-z0-9_-]{1,15}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const CREATE_BODY_KEYS = new Set([
  'maHV', 'MaHV',
  'maCN', 'MaCN',
  'maNVLap', 'MaNVLap', // Cho phép truyền trong Postman mẫu, nhưng server luôn ghi đè bằng req.user.maNV
  'tyLeGiamGia', 'TyLeGiamGia',
  'sanPham', 'SanPham',
  'goi', 'Goi',
]);

function createHttpError(statusCode, message, data = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (data !== null) err.data = data;
  return err;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatSqlDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return `${val.getUTCFullYear()}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())}`;
  }
  return String(val).slice(0, 10);
}

function formatSqlDateTime(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return `${val.getUTCFullYear()}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())}T${pad2(val.getUTCHours())}:${pad2(val.getUTCMinutes())}:${pad2(val.getUTCSeconds())}`;
  }
  return String(val);
}

function pickField(obj, ...keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of keys) {
    if (Object.hasOwn(obj, key) && obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  return undefined;
}

function resolveBranchScope(user, requestedMaCN) {
  if (!user || !user.maCN) {
    throw createHttpError(403, 'Không xác định được chi nhánh công tác của nhân viên');
  }
  if (requestedMaCN !== undefined && requestedMaCN !== null && String(requestedMaCN).trim() !== '') {
    const cleanReq = String(requestedMaCN).trim();
    if (cleanReq !== user.maCN) {
      throw createHttpError(403, 'Bạn chỉ được lập, thanh toán và tra cứu hóa đơn tại chi nhánh của mình');
    }
  }
  return user.maCN;
}

function parseDateOnly(raw, fieldName) {
  const str = String(raw).trim();
  if (!DATE_RE.test(str)) {
    throw createHttpError(400, `${fieldName} phải có định dạng YYYY-MM-DD`);
  }
  const dt = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== str) {
    throw createHttpError(400, `${fieldName} không phải ngày hợp lệ`);
  }
  return str;
}

function parsePositiveQueryInt(raw, fieldName, defaultVal, maxVal = 2147483647) {
  if (raw === undefined || raw === null || raw === '') return defaultVal;
  const str = String(raw).trim();
  if (!/^[1-9]\d*$/.test(str)) {
    throw createHttpError(400, `${fieldName} phải là số nguyên dương`);
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num > maxVal) {
    throw createHttpError(400, `${fieldName} phải từ 1 đến ${maxVal}`);
  }
  return num;
}

function buildChiTietXml(sanPhamList, goiList) {
  const spTags = sanPhamList.map((item) => `<SP MaSP="${item.maSP}" SoLuong="${item.soLuong}"/>`);
  const goiTags = goiList.map((item) => `<Goi MaGoi="${item.maGoi}"/>`);
  return `<ChiTiet>${spTags.join('')}${goiTags.join('')}</ChiTiet>`;
}

function handleControllerError(req, res, next, err) {
  if (err && err.statusCode) {
    return sendError(req, res, err.message, err.statusCode, err.data ?? null);
  }
  const sqlNum = err?.number || err?.originalError?.info?.number;
  if (err?.name === 'RequestError' || sqlNum) {
    if (sqlNum === 51113 || sqlNum === 51041 || sqlNum === 51121) {
      return sendError(req, res, err.message || 'Không tìm thấy dữ liệu liên quan', 404);
    }
    if (sqlNum === 51114 || sqlNum === 51040) {
      return sendError(req, res, err.message || 'Bạn không có quyền thực hiện thao tác này', 403);
    }
    if (sqlNum >= 50000 || sqlNum === 547) {
      return sendError(req, res, err.message || 'Dữ liệu không hợp lệ theo quy tắc nghiệp vụ', 400);
    }
    if (sqlNum === 2627 || sqlNum === 2601 || sqlNum === 1205) {
      return sendError(req, res, 'Xung đột dữ liệu đồng thời, vui lòng thử lại', 409);
    }
  }
  return next(err);
}

async function fetchInvoiceDetail(pool, maHD) {
  const headerRes = await pool.request()
    .input('MaHD', sql.VarChar(15), maHD)
    .query(`
      SELECT hd.MaHD, hd.MaCN, cn.TenCN, hd.NgayLap, hd.MaHV, hv.HoTen, hv.SDT,
             hd.MaNVLap, nv.HoTen AS TenNVLap, hd.TyLeGiamGia, hd.TongThanhToan,
             hd.HinhThucThanhToan, hd.NgayThanhToan, hd.TrangThai
      FROM dbo.HOA_DON hd
      JOIN dbo.CHI_NHANH cn ON cn.MaCN = hd.MaCN
      JOIN dbo.HOI_VIEN hv ON hv.MaHV = hd.MaHV
      JOIN dbo.NHAN_VIEN nv ON nv.MaNV = hd.MaNVLap
      WHERE hd.MaHD = @MaHD
    `);

  const hd = headerRes.recordset?.[0];
  if (!hd) return null;

  const [spRes, goiRes] = await Promise.all([
    pool.request()
      .input('MaHD', sql.VarChar(15), maHD)
      .query(`
        SELECT ct.MaSP, sp.TenSP, sp.LoaiSP, ct.SoLuong, ct.DonGia,
               (ct.SoLuong * ct.DonGia) AS ThanhTien
        FROM dbo.CT_HOA_DON_SP ct
        JOIN dbo.SAN_PHAM sp ON sp.MaSP = ct.MaSP
        WHERE ct.MaHD = @MaHD
        ORDER BY ct.MaSP
      `),
    pool.request()
      .input('MaHD', sql.VarChar(15), maHD)
      .query(`
        SELECT d.STT, d.MaGoi, g.TenGoi, g.LoaiGoi, g.ThoiHan, g.SoBuoiPT,
               d.NgayBatDau, d.NgayHetHan, d.SoBuoiPTConLai, d.DaSuDungSpa,
               d.DonGia, d.TrangThai
        FROM dbo.DANG_KY_GOI d
        JOIN dbo.GOI_DICH_VU g ON g.MaGoi = d.MaGoi
        WHERE d.MaHD = @MaHD
        ORDER BY d.STT
      `),
  ]);

  return {
    maHD: hd.MaHD,
    maCN: hd.MaCN,
    tenCN: hd.TenCN,
    ngayLap: formatSqlDateTime(hd.NgayLap),
    maHV: hd.MaHV,
    hoTen: hd.HoTen,
    sdt: hd.SDT,
    maNVLap: hd.MaNVLap,
    tenNVLap: hd.TenNVLap,
    tyLeGiamGia: Number(hd.TyLeGiamGia),
    tongThanhToan: Number(hd.TongThanhToan),
    hinhThucThanhToan: hd.HinhThucThanhToan,
    ngayThanhToan: formatSqlDateTime(hd.NgayThanhToan),
    trangThai: hd.TrangThai,
    chiTietSanPham: (spRes.recordset || []).map((r) => ({
      maSP: r.MaSP,
      tenSP: r.TenSP,
      loaiSP: r.LoaiSP,
      soLuong: r.SoLuong,
      donGia: Number(r.DonGia),
      thanhTien: Number(r.ThanhTien),
    })),
    chiTietGoi: (goiRes.recordset || []).map((d) => ({
      stt: d.STT,
      maGoi: d.MaGoi,
      tenGoi: d.TenGoi,
      loaiGoi: d.LoaiGoi,
      thoiHan: d.ThoiHan,
      soBuoiPT: d.SoBuoiPT,
      ngayBatDau: formatSqlDate(d.NgayBatDau),
      ngayHetHan: formatSqlDate(d.NgayHetHan),
      soBuoiPTConLai: d.SoBuoiPTConLai,
      daSuDungSpa: Boolean(d.DaSuDungSpa),
      donGia: Number(d.DonGia),
      trangThai: d.TrangThai,
    })),
  };
}

// Danh mục phục vụ màn hình POS (SCR-62): sản phẩm đang bán tại chi nhánh + danh mục gói dịch vụ
async function getPosCatalog(req, res, next) {
  try {
    const targetMaCN = resolveBranchScope(req.user, pickField(req.query, 'maCN', 'MaCN'));
    const pool = await getPool();

    const [spRes, goiRes] = await Promise.all([
      pool.request()
        .input('MaCN', sql.VarChar(10), targetMaCN)
        .query(`
          SELECT sp.MaSP, sp.TenSP, sp.LoaiSP, sp.GiaBan,
                 tk.SoLuongTon, tk.SoLuongToiThieu, tk.TrangThai
          FROM dbo.TON_KHO tk
          JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
          WHERE tk.MaCN = @MaCN
            AND tk.TrangThai = N'Đang bán'
          ORDER BY sp.LoaiSP, sp.TenSP, sp.MaSP
        `),
      pool.request().query(`
        SELECT MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia
        FROM dbo.GOI_DICH_VU
        ORDER BY LoaiGoi, ThoiHan, Gia, MaGoi
      `),
    ]);

    return sendSuccess(req, res, {
      maCN: targetMaCN,
      canSellPackages: req.user.chucVu !== ROLES.SALES,
      sanPham: (spRes.recordset || []).map((r) => ({
        maSP: r.MaSP,
        tenSP: r.TenSP,
        loaiSP: r.LoaiSP,
        giaBan: Number(r.GiaBan),
        soLuongTon: r.SoLuongTon,
        soLuongToiThieu: r.SoLuongToiThieu,
        trangThai: r.TrangThai,
      })),
      goi: (goiRes.recordset || []).map((g) => ({
        maGoi: g.MaGoi,
        tenGoi: g.TenGoi,
        loaiGoi: g.LoaiGoi,
        thoiHan: g.ThoiHan,
        soBuoiPT: g.SoBuoiPT,
        gia: Number(g.Gia),
      })),
    }, 'Lấy dữ liệu danh mục POS thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F27: Lập hóa đơn bán lẻ / gói dịch vụ qua SP11 (dbo.SP_HOADON_Lap)
async function createInvoice(req, res, next) {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendError(req, res, 'Dữ liệu lập hóa đơn không hợp lệ', 400);
    }
    const unexpected = Object.keys(body).filter((k) => !CREATE_BODY_KEYS.has(k));
    if (unexpected.length > 0) {
      return sendError(req, res, `Trường không được hỗ trợ: ${unexpected.join(', ')}`, 400);
    }

    const rawMaHV = pickField(body, 'maHV', 'MaHV');
    const maHV = typeof rawMaHV === 'string' ? rawMaHV.trim() : '';
    if (!SAFE_CODE_RE.test(maHV)) {
      return sendError(req, res, 'Mã hội viên (maHV) không hợp lệ', 400);
    }

    const targetMaCN = resolveBranchScope(req.user, pickField(body, 'maCN', 'MaCN'));

    const rawDiscount = pickField(body, 'tyLeGiamGia', 'TyLeGiamGia');
    let tyLeGiamGia = 0;
    if (rawDiscount !== undefined) {
      if (typeof rawDiscount === 'boolean' || rawDiscount === '') {
        return sendError(req, res, 'tyLeGiamGia phải là số thực trong [0, 1]', 400);
      }
      tyLeGiamGia = Number(rawDiscount);
      if (!Number.isFinite(tyLeGiamGia) || tyLeGiamGia < 0 || tyLeGiamGia > 1) {
        return sendError(req, res, 'Tỷ lệ giảm giá phải nằm trong [0, 1]', 400);
      }
      tyLeGiamGia = Number(tyLeGiamGia.toFixed(4));
    }

    const rawSanPham = pickField(body, 'sanPham', 'SanPham');
    const rawGoi = pickField(body, 'goi', 'Goi');
    if (rawSanPham !== undefined && !Array.isArray(rawSanPham)) {
      return sendError(req, res, 'sanPham phải là danh sách mảng', 400);
    }
    if (rawGoi !== undefined && !Array.isArray(rawGoi)) {
      return sendError(req, res, 'goi phải là danh sách mảng', 400);
    }

    const sanPhamList = (rawSanPham || []).map((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw createHttpError(400, `Dòng sản phẩm thứ ${idx + 1} không hợp lệ`);
      }
      const rawMaSP = pickField(item, 'maSP', 'MaSP');
      const rawSoLuong = pickField(item, 'soLuong', 'SoLuong');
      const maSP = typeof rawMaSP === 'string' ? rawMaSP.trim() : '';
      const soLuong = typeof rawSoLuong === 'boolean' ? NaN : Number(rawSoLuong);
      if (!SAFE_CODE_RE.test(maSP)) {
        throw createHttpError(400, `Mã sản phẩm ở dòng ${idx + 1} không hợp lệ`);
      }
      if (!Number.isInteger(soLuong) || soLuong <= 0 || soLuong > 2147483647) {
        throw createHttpError(400, `Số lượng sản phẩm ở dòng ${idx + 1} phải là số nguyên dương`);
      }
      return { maSP, soLuong };
    });

    const goiList = (rawGoi || []).map((item, idx) => {
      const rawMaGoi = typeof item === 'string' ? item : pickField(item, 'maGoi', 'MaGoi');
      const maGoi = typeof rawMaGoi === 'string' ? rawMaGoi.trim() : '';
      if (!SAFE_CODE_RE.test(maGoi)) {
        throw createHttpError(400, `Mã gói ở dòng ${idx + 1} không hợp lệ`);
      }
      return { maGoi };
    });

    if (sanPhamList.length + goiList.length === 0) {
      return sendError(req, res, 'Hóa đơn phải có ít nhất 1 dòng sản phẩm hoặc gói dịch vụ', 400);
    }

    if (req.user.chucVu === ROLES.SALES && goiList.length > 0) {
      return sendError(req, res, 'Nhân viên bán hàng chỉ được lập hóa đơn sản phẩm, không được bán gói dịch vụ', 403);
    }

    const chiTietXml = buildChiTietXml(sanPhamList, goiList);
    const pool = await getPool();

    const spRes = await pool.request()
      .input('MaNVLap', sql.VarChar(10), req.user.maNV)
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('MaHV', sql.VarChar(10), maHV)
      .input('TyLeGiamGia', sql.Decimal(5, 4), tyLeGiamGia)
      .input('ChiTietXML', sql.Xml, chiTietXml)
      .output('MaHD', sql.VarChar(15))
      .output('TongThanhToan', sql.Decimal(15, 2))
      .execute('dbo.SP_HOADON_Lap');

    const maHD = spRes.output?.MaHD;
    const tongThanhToan = Number(spRes.output?.TongThanhToan ?? 0);

    if (!maHD) {
      return sendError(req, res, 'Không thể tạo mã hóa đơn', 500);
    }

    const detail = await fetchInvoiceDetail(pool, maHD);
    return sendSuccess(req, res, detail || {
      maHD,
      maHV,
      maCN: targetMaCN,
      maNVLap: req.user.maNV,
      tyLeGiamGia,
      tongThanhToan,
      trangThai: 'Chờ thanh toán',
      chiTietSanPham: [],
      chiTietGoi: [],
    }, 'Lập hóa đơn thành công', 201);
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F28: Thanh toán hóa đơn nguyên tử qua SP12 (dbo.SP_HOADON_ThanhToanTruKho)
async function payInvoice(req, res, next) {
  try {
    const maHD = String(req.params.maHD || '').trim();
    if (!SAFE_HD_RE.test(maHD)) {
      return sendError(req, res, 'Mã hóa đơn không hợp lệ', 400);
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendError(req, res, 'Dữ liệu thanh toán không hợp lệ', 400);
    }

    const rawMethod = pickField(body, 'hinhThucThanhToan', 'HinhThucThanhToan', 'hinhThucTT', 'HinhThucTT');
    const hinhThucTT = typeof rawMethod === 'string' ? rawMethod.trim() : '';
    if (!PAYMENT_METHODS.includes(hinhThucTT)) {
      return sendError(req, res, `Hình thức thanh toán phải thuộc: ${PAYMENT_METHODS.join(', ')}`, 400);
    }

    const pool = await getPool();
    const existingRes = await pool.request()
      .input('MaHD', sql.VarChar(15), maHD)
      .query('SELECT MaHD, MaHV, MaCN, TrangThai FROM dbo.HOA_DON WHERE MaHD = @MaHD');

    const existing = existingRes.recordset?.[0];
    if (!existing) {
      return sendError(req, res, 'Không tìm thấy hóa đơn', 404);
    }
    if (existing.MaCN !== req.user.maCN) {
      return sendError(req, res, 'Bạn không có quyền thanh toán hóa đơn của chi nhánh khác', 403);
    }
    if (existing.TrangThai === 'Đã thanh toán') {
      return sendError(req, res, 'Hóa đơn đã được thanh toán trước đó', 400);
    }
    if (existing.TrangThai !== 'Chờ thanh toán') {
      return sendError(req, res, 'Hóa đơn không còn ở trạng thái Chờ thanh toán', 400);
    }

    const spRes = await pool.request()
      .input('MaHD', sql.VarChar(15), maHD)
      .input('HinhThucTT', sql.NVarChar(10), hinhThucTT)
      .output('KetQua', sql.Int)
      .output('NgayThanhToan', sql.DateTime2(0))
      .execute('dbo.SP_HOADON_ThanhToanTruKho');

    const ketQua = spRes.output?.KetQua ?? 1;
    const ngayThanhToan = formatSqlDateTime(spRes.output?.NgayThanhToan);

    const [detail, memberRes, stockRes] = await Promise.all([
      fetchInvoiceDetail(pool, maHD),
      pool.request()
        .input('MaHV', sql.VarChar(10), existing.MaHV)
        .query(`
          SELECT hv.DiemLoyalty, hv.TongChiTieu12T, h.TenHang
          FROM dbo.HOI_VIEN hv
          JOIN dbo.HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
          WHERE hv.MaHV = @MaHV
        `),
      pool.request()
        .input('MaCN', sql.VarChar(10), existing.MaCN)
        .input('MaHD', sql.VarChar(15), maHD)
        .query(`
          SELECT tk.MaCN, tk.MaSP, tk.SoLuongTon
          FROM dbo.TON_KHO tk
          JOIN dbo.CT_HOA_DON_SP ct ON ct.MaSP = tk.MaSP
          WHERE tk.MaCN = @MaCN AND ct.MaHD = @MaHD
          ORDER BY tk.MaSP
        `),
    ]);

    const memberRow = memberRes.recordset?.[0] || {};
    return sendSuccess(req, res, {
      maHD,
      ketQua,
      trangThai: detail?.trangThai || 'Đã thanh toán',
      hinhThucThanhToan: detail?.hinhThucThanhToan || hinhThucTT,
      ngayThanhToan: detail?.ngayThanhToan || ngayThanhToan,
      tongThanhToan: detail?.tongThanhToan ?? null,
      diemLoyalty: memberRow.DiemLoyalty ?? null,
      tongChiTieu12T: memberRow.TongChiTieu12T !== undefined ? Number(memberRow.TongChiTieu12T) : null,
      tenHang: memberRow.TenHang ?? null,
      tonKho: (stockRes.recordset || []).map((k) => ({
        maCN: k.MaCN,
        maSP: k.MaSP,
        soLuongTon: k.SoLuongTon,
      })),
      goi: detail?.chiTietGoi || [],
      chiTietSanPham: detail?.chiTietSanPham || [],
    }, 'Thanh toán hóa đơn thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F29 (GET list): Tra cứu hóa đơn theo chi nhánh (HOA_DON.MaCN)
async function listInvoices(req, res, next) {
  try {
    const targetMaCN = resolveBranchScope(req.user, pickField(req.query, 'maCN', 'MaCN'));

    const rawMaHD = pickField(req.query, 'maHD', 'MaHD');
    const maHD = typeof rawMaHD === 'string' && rawMaHD.trim() ? rawMaHD.trim() : null;
    if (maHD && maHD.length > 15) {
      return sendError(req, res, 'Mã hóa đơn không hợp lệ', 400);
    }

    const rawMaHV = pickField(req.query, 'maHV', 'MaHV');
    const maHV = typeof rawMaHV === 'string' && rawMaHV.trim() ? rawMaHV.trim() : null;
    if (maHV && maHV.length > 10) {
      return sendError(req, res, 'Mã hội viên không hợp lệ', 400);
    }

    const rawSdt = pickField(req.query, 'sdt', 'SDT');
    const sdt = typeof rawSdt === 'string' && rawSdt.trim() ? rawSdt.trim() : null;
    if (sdt && sdt.length > 10) {
      return sendError(req, res, 'Số điện thoại không hợp lệ', 400);
    }

    const rawTrangThai = pickField(req.query, 'trangThai', 'TrangThai');
    const trangThai = typeof rawTrangThai === 'string' && rawTrangThai.trim() ? rawTrangThai.trim() : null;
    if (trangThai && !INVOICE_STATUSES.includes(trangThai)) {
      return sendError(req, res, `Trạng thái hóa đơn phải thuộc: ${INVOICE_STATUSES.join(', ')}`, 400);
    }

    const rawTuNgay = pickField(req.query, 'tuNgay', 'TuNgay');
    const rawDenNgay = pickField(req.query, 'denNgay', 'DenNgay');
    const tuNgay = rawTuNgay && String(rawTuNgay).trim() ? parseDateOnly(rawTuNgay, 'tuNgay') : null;
    const denNgay = rawDenNgay && String(rawDenNgay).trim() ? parseDateOnly(rawDenNgay, 'denNgay') : null;
    if (tuNgay && denNgay && tuNgay > denNgay) {
      return sendError(req, res, 'tuNgay không được lớn hơn denNgay', 400);
    }

    const page = parsePositiveQueryInt(req.query.page, 'page', 1);
    const size = parsePositiveQueryInt(req.query.size, 'size', 20, 100);
    const offset = (page - 1) * size;
    if (offset > 2147483647) {
      return sendError(req, res, 'Tham số phân trang vượt quá giới hạn', 400);
    }

    const pool = await getPool();
    const buildReq = () => pool.request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('MaHD', sql.VarChar(15), maHD)
      .input('MaHV', sql.VarChar(10), maHV)
      .input('SDT', sql.VarChar(10), sdt)
      .input('TrangThai', sql.NVarChar(20), trangThai)
      .input('TuNgay', sql.Date, tuNgay)
      .input('DenNgay', sql.Date, denNgay);

    const whereClause = `
      WHERE hd.MaCN = @MaCN
        AND (@MaHD IS NULL OR hd.MaHD = @MaHD)
        AND (@MaHV IS NULL OR hd.MaHV = @MaHV)
        AND (@SDT IS NULL OR hv.SDT = @SDT)
        AND (@TrangThai IS NULL OR hd.TrangThai = @TrangThai)
        AND (@TuNgay IS NULL OR hd.NgayLap >= CAST(@TuNgay AS DATETIME2(0)))
        AND (@DenNgay IS NULL OR hd.NgayLap < DATEADD(DAY, 1, CAST(@DenNgay AS DATETIME2(0))))
    `;

    const [rowsRes, countRes] = await Promise.all([
      buildReq()
        .input('Offset', sql.Int, offset)
        .input('Size', sql.Int, size)
        .query(`
          SELECT hd.MaHD, hd.MaCN, cn.TenCN, hd.NgayLap, hd.MaHV, hv.HoTen, hv.SDT,
                 hd.MaNVLap, nv.HoTen AS TenNVLap, hd.TyLeGiamGia, hd.TongThanhToan,
                 hd.HinhThucThanhToan, hd.NgayThanhToan, hd.TrangThai
          FROM dbo.HOA_DON hd
          JOIN dbo.CHI_NHANH cn ON cn.MaCN = hd.MaCN
          JOIN dbo.HOI_VIEN hv ON hv.MaHV = hd.MaHV
          JOIN dbo.NHAN_VIEN nv ON nv.MaNV = hd.MaNVLap
          ${whereClause}
          ORDER BY hd.NgayLap DESC, hd.MaHD DESC
          OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY
        `),
      buildReq().query(`
        SELECT COUNT(*) AS Total
        FROM dbo.HOA_DON hd
        JOIN dbo.HOI_VIEN hv ON hv.MaHV = hd.MaHV
        ${whereClause}
      `),
    ]);

    const items = (rowsRes.recordset || []).map((row) => ({
      maHD: row.MaHD,
      maCN: row.MaCN,
      tenCN: row.TenCN,
      ngayLap: formatSqlDateTime(row.NgayLap),
      maHV: row.MaHV,
      hoTen: row.HoTen,
      sdt: row.SDT,
      maNVLap: row.MaNVLap,
      tenNVLap: row.TenNVLap,
      tyLeGiamGia: Number(row.TyLeGiamGia),
      tongThanhToan: Number(row.TongThanhToan),
      hinhThucThanhToan: row.HinhThucThanhToan,
      ngayThanhToan: formatSqlDateTime(row.NgayThanhToan),
      trangThai: row.TrangThai,
    }));

    return sendSuccess(req, res, {
      items,
      total: countRes.recordset?.[0]?.Total ?? 0,
      page,
      size,
    }, 'Tra cứu hóa đơn thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F29 (GET detail): Xem chi tiết & dữ liệu in lại phiếu thu
async function getInvoiceById(req, res, next) {
  try {
    const maHD = String(req.params.maHD || '').trim();
    if (!maHD || maHD.length > 15) {
      return sendError(req, res, 'Mã hóa đơn không hợp lệ', 400);
    }

    const pool = await getPool();
    const detail = await fetchInvoiceDetail(pool, maHD);
    if (!detail) {
      return sendError(req, res, 'Không tìm thấy hóa đơn', 404);
    }
    if (detail.maCN !== req.user.maCN) {
      return sendError(req, res, 'Bạn không có quyền xem hóa đơn của chi nhánh khác', 403);
    }

    return sendSuccess(req, res, detail, 'Lấy chi tiết hóa đơn thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// Chặn hủy hóa đơn đã thanh toán / không hỗ trợ hủy hóa đơn trên Web
async function rejectVoidInvoice(req, res, next) {
  try {
    const maHD = String(req.params.maHD || '').trim();
    if (!maHD || maHD.length > 15) {
      return sendError(req, res, 'Mã hóa đơn không hợp lệ', 400);
    }

    const pool = await getPool();
    const existingRes = await pool.request()
      .input('MaHD', sql.VarChar(15), maHD)
      .query('SELECT MaHD, MaCN, TrangThai FROM dbo.HOA_DON WHERE MaHD = @MaHD');

    const existing = existingRes.recordset?.[0];
    if (!existing) {
      return sendError(req, res, 'Không tìm thấy hóa đơn', 404);
    }
    if (existing.MaCN !== req.user.maCN) {
      return sendError(req, res, 'Bạn không có quyền thao tác hóa đơn của chi nhánh khác', 403);
    }

    if (existing.TrangThai === 'Đã thanh toán') {
      return sendError(req, res, 'Không được phép hủy hóa đơn đã thanh toán (SCR-63 chỉ hỗ trợ tra cứu và in lại)', 400);
    }
    return sendError(req, res, 'Hệ thống Web không hỗ trợ hủy hóa đơn', 400);
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

module.exports = {
  getPosCatalog,
  createInvoice,
  payInvoice,
  listInvoices,
  getInvoiceById,
  rejectVoidInvoice,
  PAYMENT_METHODS,
  INVOICE_STATUSES,
};
