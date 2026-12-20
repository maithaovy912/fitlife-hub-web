// INV-01 – API Danh mục Sản phẩm & Tồn kho chi nhánh (F26, F39)
const { createHash } = require('node:crypto');
const { sql, getPool } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const PRODUCT_TYPES = [
  'Thực phẩm bổ sung',
  'Bình nước',
  'Thảm yoga',
  'Phụ kiện khác',
];

const STOCK_STATUSES = ['Đang bán', 'Ngừng bán'];

const PRODUCT_BODY_KEYS = new Set(['tenSP', 'TenSP', 'loaiSP', 'LoaiSP', 'giaBan', 'GiaBan']);
const PRODUCT_UPDATE_KEYS = new Set([...PRODUCT_BODY_KEYS, 'version', 'Version']);
const STOCK_CREATE_KEYS = new Set([
  'maCN', 'MaCN', 'maSP', 'MaSP',
  'soLuongTon', 'SoLuongTon',
  'soLuongToiThieu', 'SoLuongToiThieu',
  'soLuongToiDa', 'SoLuongToiDa',
  'trangThai', 'TrangThai',
]);
const STOCK_PATCH_KEYS = new Set([
  'soLuongTon', 'SoLuongTon',
  'soLuongToiThieu', 'SoLuongToiThieu',
  'soLuongToiDa', 'SoLuongToiDa',
  'trangThai', 'TrangThai',
  'version', 'Version',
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
    if (Object.hasOwn(obj, key) && obj[key] !== undefined) {
      return obj[key];
    }
  }
  return undefined;
}

function ensureObjectBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createHttpError(400, 'Dữ liệu gửi lên không hợp lệ');
  }
}

function checkAllowedKeys(body, allowedSet) {
  const unexpected = Object.keys(body).filter((k) => !allowedSet.has(k));
  if (unexpected.length > 0) {
    throw createHttpError(400, `Trường không được hỗ trợ: ${unexpected.join(', ')}`);
  }
}

function resolveBranchScope(user, requestedMaCN) {
  if (!user || !user.maCN) {
    throw createHttpError(403, 'Không xác định được chi nhánh công tác của nhân viên');
  }
  if (requestedMaCN !== undefined && requestedMaCN !== null && String(requestedMaCN).trim() !== '') {
    const cleanReq = String(requestedMaCN).trim();
    if (cleanReq !== user.maCN) {
      throw createHttpError(403, 'Bạn chỉ được xem và thao tác tồn kho tại chi nhánh của mình');
    }
  }
  return user.maCN;
}

function parsePositiveQueryInt(raw, fieldName, defaultVal, maxVal = 2147483647) {
  if (raw === undefined || raw === null || raw === '') return defaultVal;
  const str = String(raw).trim();
  if (!/^[1-9]\d*$/.test(str)) {
    throw createHttpError(400, `${fieldName} phải là số nguyên dương`);
  }
  const val = Number(str);
  if (!Number.isSafeInteger(val) || val > maxVal) {
    throw createHttpError(400, `${fieldName} phải từ 1 đến ${maxVal}`);
  }
  return val;
}

function parseOptionalBoolean(raw, fieldName) {
  if (raw === undefined || raw === null || raw === '') return false;
  const norm = String(raw).trim().toLowerCase();
  if (norm === 'true' || norm === '1') return true;
  if (norm === 'false' || norm === '0') return false;
  throw createHttpError(400, `${fieldName} phải là true hoặc false`);
}

function parseIntegerField(val, fieldName, { min = 0, max = 2147483647 } = {}) {
  if (typeof val === 'boolean' || val === null || val === undefined || val === '') {
    throw createHttpError(400, `${fieldName} phải là số nguyên hợp lệ`);
  }
  const num = typeof val === 'number' ? val : Number(String(val).trim());
  if (!Number.isInteger(num) || num < min || num > max) {
    throw createHttpError(400, `${fieldName} phải là số nguyên từ ${min.toLocaleString('vi-VN')} đến ${max.toLocaleString('vi-VN')}`);
  }
  return num;
}

function validateProductPayload(body, allowedKeys = PRODUCT_BODY_KEYS) {
  ensureObjectBody(body);
  checkAllowedKeys(body, allowedKeys);

  const rawTen = pickField(body, 'tenSP', 'TenSP');
  const rawLoai = pickField(body, 'loaiSP', 'LoaiSP');
  const rawGia = pickField(body, 'giaBan', 'GiaBan');

  if (typeof rawTen !== 'string' || !rawTen.trim()) {
    throw createHttpError(400, 'Tên sản phẩm không được để trống');
  }
  const tenSP = rawTen.trim();
  if (tenSP.length > 100) {
    throw createHttpError(400, 'Tên sản phẩm không được vượt quá 100 ký tự');
  }

  if (typeof rawLoai !== 'string' || !PRODUCT_TYPES.includes(rawLoai.trim())) {
    throw createHttpError(400, `Loại sản phẩm phải thuộc: ${PRODUCT_TYPES.join(', ')}`);
  }
  const loaiSP = rawLoai.trim();

  const giaBan = parseIntegerField(rawGia, 'giaBan', { min: 1, max: 999999999999999 });
  return { tenSP, loaiSP, giaBan };
}

function buildVersionHash(payload) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function buildProductVersion(row) {
  return buildVersionHash({
    maSP: row.MaSP,
    tenSP: row.TenSP,
    loaiSP: row.LoaiSP,
    giaBan: Number(row.GiaBan),
  });
}

function buildStockVersion(row) {
  return buildVersionHash({
    maCN: row.MaCN,
    maSP: row.MaSP,
    soLuongTon: row.SoLuongTon,
    soLuongToiThieu: row.SoLuongToiThieu,
    soLuongToiDa: row.SoLuongToiDa,
    trangThai: row.TrangThai,
    thoiDiemCapNhat: formatSqlDateTime(row.ThoiDiemCapNhat),
  });
}

function requireVersionField(body) {
  const raw = pickField(body, 'version', 'Version');
  if (typeof raw !== 'string' || !raw.trim()) {
    throw createHttpError(400, 'Phiên bản dữ liệu không hợp lệ.');
  }
  return raw;
}

function formatProductDto(row) {
  return {
    maSP: row.MaSP,
    tenSP: row.TenSP,
    loaiSP: row.LoaiSP,
    giaBan: Number(row.GiaBan),
    version: buildProductVersion(row),
  };
}

function formatStockDto(row) {
  return {
    maCN: row.MaCN,
    ...(row.TenCN !== undefined ? { tenCN: row.TenCN } : {}),
    maSP: row.MaSP,
    ...(row.TenSP !== undefined ? { tenSP: row.TenSP } : {}),
    ...(row.LoaiSP !== undefined ? { loaiSP: row.LoaiSP } : {}),
    ...(row.GiaBan !== undefined ? { giaBan: Number(row.GiaBan) } : {}),
    soLuongTon: row.SoLuongTon,
    soLuongToiThieu: row.SoLuongToiThieu,
    soLuongToiDa: row.SoLuongToiDa,
    thoiDiemCapNhat: formatSqlDateTime(row.ThoiDiemCapNhat),
    trangThai: row.TrangThai,
    sapHetHang: row.TrangThai === 'Đang bán' && row.SoLuongTon <= row.SoLuongToiThieu,
    version: buildStockVersion(row),
  };
}

function handleControllerError(req, res, next, err) {
  if (err && err.statusCode) {
    return sendError(req, res, err.message, err.statusCode, err.data ?? null);
  }
  const sqlNum = err?.number || err?.originalError?.info?.number;
  if (err?.name === 'RequestError' || sqlNum) {
    if (sqlNum === 2627 || sqlNum === 2601) {
      const msg = String(err?.originalError?.info?.message || err?.message || '');
      if (msg.includes('UQ_SANPHAM_TenSP')) {
        return sendError(req, res, 'Tên sản phẩm đã tồn tại trong danh mục', 409);
      }
      if (msg.includes('PK_TON_KHO')) {
        return sendError(req, res, 'Sản phẩm này đã tồn tại trong tồn kho của chi nhánh', 409);
      }
      return sendError(req, res, 'Dữ liệu bị trùng trong hệ thống', 409);
    }
    if (sqlNum === 547) {
      return sendError(req, res, 'Dữ liệu không thỏa ràng buộc của cơ sở dữ liệu', 400);
    }
    if (sqlNum === 1205) {
      return sendError(req, res, 'Xung đột dữ liệu đồng thời, vui lòng thử lại', 409);
    }
  }
  return next(err);
}

// F26 (GET): Danh mục sản phẩm (SAN_PHAM)
async function listProducts(req, res, next) {
  try {
    const rawLoai = pickField(req.query, 'loaiSP', 'LoaiSP');
    const rawQ = pickField(req.query, 'q', 'Q');
    const loaiSP = typeof rawLoai === 'string' && rawLoai.trim() ? rawLoai.trim() : null;
    if (loaiSP && !PRODUCT_TYPES.includes(loaiSP)) {
      return sendError(req, res, `Loại sản phẩm phải thuộc: ${PRODUCT_TYPES.join(', ')}`, 400);
    }

    const q = typeof rawQ === 'string' && rawQ.trim() ? rawQ.trim() : null;
    const hasPagination = req.query.page !== undefined || req.query.size !== undefined;
    const page = parsePositiveQueryInt(req.query.page, 'page', 1);
    const size = parsePositiveQueryInt(req.query.size, 'size', hasPagination ? 20 : 200, 500);
    const offset = (page - 1) * size;
    if (offset > 2147483647) {
      return sendError(req, res, 'Tham số phân trang vượt quá giới hạn', 400);
    }

    const qPattern = q ? `%${q.replace(/[\[%_]/g, (c) => `[${c}]`)}%` : null;
    const qExact = q && q.length <= 10 ? q : null;

    const pool = await getPool();
    const buildReq = () => pool.request()
      .input('LoaiSP', sql.NVarChar(25), loaiSP)
      .input('QExact', sql.VarChar(10), qExact)
      .input('QPattern', sql.NVarChar(120), qPattern);

    const whereClause = `
      WHERE (@LoaiSP IS NULL OR LoaiSP = @LoaiSP)
        AND (
              @QPattern IS NULL
           OR (@QExact IS NOT NULL AND MaSP = @QExact)
           OR TenSP LIKE @QPattern
        )
    `;

    const [rowsRes, countRes] = await Promise.all([
      buildReq()
        .input('Offset', sql.Int, offset)
        .input('Size', sql.Int, size)
        .query(`
          SELECT MaSP, TenSP, LoaiSP, GiaBan
          FROM dbo.SAN_PHAM
          ${whereClause}
          ORDER BY LoaiSP, TenSP, MaSP
          OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY
        `),
      buildReq().query(`SELECT COUNT(*) AS Total FROM dbo.SAN_PHAM ${whereClause}`),
    ]);

    const items = (rowsRes.recordset || []).map(formatProductDto);
    const total = countRes.recordset?.[0]?.Total ?? 0;

    return sendSuccess(req, res, { items, total, page, size }, 'Lấy danh mục sản phẩm thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F26 (POST): Thêm sản phẩm mới vào danh mục SAN_PHAM (Chỉ Quản lý chi nhánh)
async function createProduct(req, res, next) {
  let tx;
  try {
    const { tenSP, loaiSP, giaBan } = validateProductPayload(req.body);
    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    const idRes = await new sql.Request(tx).query(`
      SELECT ISNULL(MAX(TRY_CONVERT(INT, SUBSTRING(MaSP, 3, 8))), 0) AS LastNumber
      FROM dbo.SAN_PHAM WITH (UPDLOCK, HOLDLOCK)
      WHERE MaSP LIKE 'SP[0-9]%'
        AND TRY_CONVERT(INT, SUBSTRING(MaSP, 3, 8)) IS NOT NULL
    `);
    const nextNum = (idRes.recordset?.[0]?.LastNumber ?? 0) + 1;
    const maSP = nextNum < 1000
      ? `SP${String(nextNum).padStart(3, '0')}`
      : `SP${String(nextNum)}`;

    if (maSP.length > 10) {
      throw createHttpError(409, 'Đã hết dải mã sản phẩm khả dụng');
    }

    const insertRes = await new sql.Request(tx)
      .input('MaSP', sql.VarChar(10), maSP)
      .input('TenSP', sql.NVarChar(100), tenSP)
      .input('LoaiSP', sql.NVarChar(25), loaiSP)
      .input('GiaBan', sql.Decimal(15, 0), giaBan)
      .query(`
        INSERT INTO dbo.SAN_PHAM (MaSP, TenSP, LoaiSP, GiaBan)
        OUTPUT inserted.MaSP, inserted.TenSP, inserted.LoaiSP, inserted.GiaBan
        VALUES (@MaSP, @TenSP, @LoaiSP, @GiaBan)
      `);

    await tx.commit();
    tx = null;

    const created = insertRes.recordset[0];
    return sendSuccess(req, res, formatProductDto(created), 'Thêm sản phẩm thành công', 201);
  } catch (err) {
    if (tx) await tx.rollback().catch(() => {});
    return handleControllerError(req, res, next, err);
  }
}

// F26 (PUT): Cập nhật thông tin sản phẩm (Chỉ Quản lý chi nhánh, có kiểm tra version)
async function updateProduct(req, res, next) {
  let tx;
  try {
    const maSP = String(req.params.maSP || '').trim();
    if (!maSP || maSP.length > 10) {
      return sendError(req, res, 'Mã sản phẩm không hợp lệ', 400);
    }

    const { tenSP, loaiSP, giaBan } = validateProductPayload(req.body, PRODUCT_UPDATE_KEYS);
    const clientVersion = requireVersionField(req.body);

    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    const currentRes = await new sql.Request(tx)
      .input('MaSP', sql.VarChar(10), maSP)
      .query(`
        SELECT MaSP, TenSP, LoaiSP, GiaBan
        FROM dbo.SAN_PHAM WITH (UPDLOCK, HOLDLOCK)
        WHERE MaSP = @MaSP
      `);

    const current = currentRes.recordset?.[0];
    if (!current) {
      throw createHttpError(404, 'Không tìm thấy sản phẩm');
    }
    if (clientVersion !== buildProductVersion(current)) {
      throw createHttpError(409, 'Dữ liệu sản phẩm đã thay đổi. Hãy tải lại trước khi sửa.', {
        code: 'VERSION_CONFLICT',
      });
    }

    const updateRes = await new sql.Request(tx)
      .input('MaSP', sql.VarChar(10), maSP)
      .input('TenSP', sql.NVarChar(100), tenSP)
      .input('LoaiSP', sql.NVarChar(25), loaiSP)
      .input('GiaBan', sql.Decimal(15, 0), giaBan)
      .query(`
        UPDATE dbo.SAN_PHAM
        SET TenSP = @TenSP,
            LoaiSP = @LoaiSP,
            GiaBan = @GiaBan
        OUTPUT inserted.MaSP, inserted.TenSP, inserted.LoaiSP, inserted.GiaBan
        WHERE MaSP = @MaSP
      `);

    await tx.commit();
    tx = null;

    const updated = updateRes.recordset[0];
    return sendSuccess(req, res, formatProductDto(updated), 'Cập nhật sản phẩm thành công');
  } catch (err) {
    if (tx) await tx.rollback().catch(() => {});
    return handleControllerError(req, res, next, err);
  }
}

// F39 (GET): Tra cứu tồn kho chi nhánh (khóa theo req.user.maCN)
async function listStock(req, res, next) {
  try {
    const rawMaCN = pickField(req.query, 'maCN', 'MaCN');
    const targetMaCN = resolveBranchScope(req.user, rawMaCN);

    const rawLoai = pickField(req.query, 'loaiSP', 'LoaiSP');
    const loaiSP = typeof rawLoai === 'string' && rawLoai.trim() ? rawLoai.trim() : null;
    if (loaiSP && !PRODUCT_TYPES.includes(loaiSP)) {
      return sendError(req, res, `Loại sản phẩm phải thuộc: ${PRODUCT_TYPES.join(', ')}`, 400);
    }

    const rawTrangThai = pickField(req.query, 'trangThai', 'TrangThai');
    const trangThai = typeof rawTrangThai === 'string' && rawTrangThai.trim() ? rawTrangThai.trim() : null;
    if (trangThai && !STOCK_STATUSES.includes(trangThai)) {
      return sendError(req, res, `Trạng thái tồn kho phải thuộc: ${STOCK_STATUSES.join(', ')}`, 400);
    }

    const lowStockOnly = parseOptionalBoolean(pickField(req.query, 'lowStockOnly', 'LowStockOnly'), 'lowStockOnly');
    const rawQ = pickField(req.query, 'q', 'Q');
    const q = typeof rawQ === 'string' && rawQ.trim() ? rawQ.trim() : null;
    const qPattern = q ? `%${q.replace(/[\[%_]/g, (c) => `[${c}]`)}%` : null;
    const qExact = q && q.length <= 10 ? q : null;

    const page = parsePositiveQueryInt(req.query.page, 'page', 1);
    const size = parsePositiveQueryInt(req.query.size, 'size', 20, 100);
    const offset = (page - 1) * size;
    if (offset > 2147483647) {
      return sendError(req, res, 'Tham số phân trang vượt quá giới hạn', 400);
    }

    const pool = await getPool();
    const buildReq = () => pool.request()
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('LoaiSP', sql.NVarChar(25), loaiSP)
      .input('TrangThai', sql.NVarChar(10), trangThai)
      .input('LowStockOnly', sql.Bit, lowStockOnly ? 1 : 0)
      .input('QExact', sql.VarChar(10), qExact)
      .input('QPattern', sql.NVarChar(120), qPattern);

    const whereClause = `
      WHERE tk.MaCN = @MaCN
        AND (@LoaiSP IS NULL OR sp.LoaiSP = @LoaiSP)
        AND (@TrangThai IS NULL OR tk.TrangThai = @TrangThai)
        AND (@LowStockOnly = 0 OR (tk.TrangThai = N'Đang bán' AND tk.SoLuongTon <= tk.SoLuongToiThieu))
        AND (
              @QPattern IS NULL
           OR (@QExact IS NOT NULL AND tk.MaSP = @QExact)
           OR sp.TenSP LIKE @QPattern
        )
    `;

    const [rowsRes, countRes, summaryRes] = await Promise.all([
      buildReq()
        .input('Offset', sql.Int, offset)
        .input('Size', sql.Int, size)
        .query(`
          SELECT tk.MaCN, cn.TenCN, tk.MaSP, sp.TenSP, sp.LoaiSP, sp.GiaBan,
                 tk.SoLuongTon, tk.SoLuongToiThieu, tk.SoLuongToiDa,
                 tk.ThoiDiemCapNhat, tk.TrangThai
          FROM dbo.TON_KHO tk
          JOIN dbo.CHI_NHANH cn ON cn.MaCN = tk.MaCN
          JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
          ${whereClause}
          ORDER BY
            CASE WHEN tk.TrangThai = N'Đang bán' AND tk.SoLuongTon <= tk.SoLuongToiThieu THEN 0 ELSE 1 END,
            sp.TenSP, tk.MaSP
          OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY
        `),
      buildReq().query(`
        SELECT COUNT(*) AS Total
        FROM dbo.TON_KHO tk
        JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
        ${whereClause}
      `),
      pool.request()
        .input('MaCN', sql.VarChar(10), targetMaCN)
        .query(`
          SELECT
            COUNT(*) AS TongMatHang,
            SUM(CASE WHEN TrangThai = N'Đang bán' THEN 1 ELSE 0 END) AS DangBan,
            SUM(CASE WHEN TrangThai = N'Ngừng bán' THEN 1 ELSE 0 END) AS NgungBan,
            SUM(CASE WHEN TrangThai = N'Đang bán' AND SoLuongTon <= SoLuongToiThieu THEN 1 ELSE 0 END) AS SapHetHang,
            SUM(CASE WHEN TrangThai = N'Đang bán' AND SoLuongTon = 0 THEN 1 ELSE 0 END) AS HetHang
          FROM dbo.TON_KHO
          WHERE MaCN = @MaCN
        `),
    ]);

    const items = (rowsRes.recordset || []).map(formatStockDto);

    const summaryRow = summaryRes.recordset?.[0] || {};
    return sendSuccess(req, res, {
      maCN: targetMaCN,
      items,
      total: countRes.recordset?.[0]?.Total ?? 0,
      page,
      size,
      summary: {
        tongMatHang: summaryRow.TongMatHang ?? 0,
        dangBan: summaryRow.DangBan ?? 0,
        ngungBan: summaryRow.NgungBan ?? 0,
        sapHetHang: summaryRow.SapHetHang ?? 0,
        hetHang: summaryRow.HetHang ?? 0,
      },
    }, 'Lấy tồn kho chi nhánh thành công');
  } catch (err) {
    return handleControllerError(req, res, next, err);
  }
}

// F39 (POST): Khởi tạo tồn kho cho 1 sản phẩm danh mục tại chi nhánh hiện tại
async function createBranchStock(req, res, next) {
  let tx;
  try {
    ensureObjectBody(req.body);
    checkAllowedKeys(req.body, STOCK_CREATE_KEYS);

    const targetMaCN = resolveBranchScope(req.user, pickField(req.body, 'maCN', 'MaCN'));
    const rawMaSP = pickField(req.body, 'maSP', 'MaSP');
    const maSP = typeof rawMaSP === 'string' ? rawMaSP.trim() : '';
    if (!maSP || maSP.length > 10) {
      return sendError(req, res, 'Mã sản phẩm (maSP) không hợp lệ', 400);
    }

    const soLuongTon = parseIntegerField(pickField(req.body, 'soLuongTon', 'SoLuongTon'), 'soLuongTon', { min: 0 });
    const rawMin = pickField(req.body, 'soLuongToiThieu', 'SoLuongToiThieu');
    const soLuongToiThieu = rawMin === undefined ? 0 : parseIntegerField(rawMin, 'soLuongToiThieu', { min: 0 });
    const soLuongToiDa = parseIntegerField(pickField(req.body, 'soLuongToiDa', 'SoLuongToiDa'), 'soLuongToiDa', { min: 1 });

    if (soLuongToiThieu > soLuongToiDa) {
      return sendError(req, res, 'soLuongToiThieu không được lớn hơn soLuongToiDa', 400);
    }
    if (soLuongTon > soLuongToiDa) {
      return sendError(req, res, 'soLuongTon không được vượt quá soLuongToiDa', 400);
    }

    const rawTrangThai = pickField(req.body, 'trangThai', 'TrangThai');
    const trangThai = rawTrangThai === undefined ? 'Đang bán' : String(rawTrangThai).trim();
    if (!STOCK_STATUSES.includes(trangThai)) {
      return sendError(req, res, `trangThai phải thuộc: ${STOCK_STATUSES.join(', ')}`, 400);
    }

    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    const spCheck = await new sql.Request(tx)
      .input('MaSP', sql.VarChar(10), maSP)
      .query('SELECT MaSP, TenSP FROM dbo.SAN_PHAM WHERE MaSP = @MaSP');
    if (!spCheck.recordset?.length) {
      throw createHttpError(404, 'Không tìm thấy sản phẩm trong danh mục');
    }

    const insertRes = await new sql.Request(tx)
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('MaSP', sql.VarChar(10), maSP)
      .input('SoLuongTon', sql.Int, soLuongTon)
      .input('SoLuongToiThieu', sql.Int, soLuongToiThieu)
      .input('SoLuongToiDa', sql.Int, soLuongToiDa)
      .input('TrangThai', sql.NVarChar(10), trangThai)
      .query(`
        INSERT INTO dbo.TON_KHO (MaCN, MaSP, SoLuongTon, SoLuongToiThieu, SoLuongToiDa, ThoiDiemCapNhat, TrangThai)
        OUTPUT inserted.MaCN, inserted.MaSP, inserted.SoLuongTon,
               inserted.SoLuongToiThieu, inserted.SoLuongToiDa,
               inserted.TrangThai, inserted.ThoiDiemCapNhat
        VALUES (@MaCN, @MaSP, @SoLuongTon, @SoLuongToiThieu, @SoLuongToiDa, CAST(SYSDATETIME() AS DATETIME2(0)), @TrangThai)
      `);

    await tx.commit();
    tx = null;

    const row = insertRes.recordset[0];
    return sendSuccess(req, res, formatStockDto(row), 'Đã thêm sản phẩm vào tồn kho chi nhánh', 201);
  } catch (err) {
    if (tx) await tx.rollback().catch(() => {});
    return handleControllerError(req, res, next, err);
  }
}

// F39 (PATCH): Cập nhật số lượng tồn, ngưỡng tối thiểu/tối đa, trạng thái bán tại chi nhánh
async function updateStock(req, res, next) {
  let tx;
  try {
    const targetMaCN = resolveBranchScope(req.user, req.params.maCN);
    const maSP = String(req.params.maSP || '').trim();
    if (!maSP || maSP.length > 10) {
      return sendError(req, res, 'Mã sản phẩm không hợp lệ', 400);
    }

    ensureObjectBody(req.body);
    checkAllowedKeys(req.body, STOCK_PATCH_KEYS);

    const rawTon = pickField(req.body, 'soLuongTon', 'SoLuongTon');
    const rawMin = pickField(req.body, 'soLuongToiThieu', 'SoLuongToiThieu');
    const rawMax = pickField(req.body, 'soLuongToiDa', 'SoLuongToiDa');
    const rawTrangThai = pickField(req.body, 'trangThai', 'TrangThai');

    if (rawTon === undefined && rawMin === undefined && rawMax === undefined && rawTrangThai === undefined) {
      return sendError(req, res, 'Cần gửi ít nhất một trường để cập nhật (soLuongTon, soLuongToiThieu, soLuongToiDa, trangThai)', 400);
    }

    const patchTon = rawTon !== undefined ? parseIntegerField(rawTon, 'soLuongTon', { min: 0 }) : undefined;
    const patchMin = rawMin !== undefined ? parseIntegerField(rawMin, 'soLuongToiThieu', { min: 0 }) : undefined;
    const patchMax = rawMax !== undefined ? parseIntegerField(rawMax, 'soLuongToiDa', { min: 0 }) : undefined;
    let patchStatus;
    if (rawTrangThai !== undefined) {
      if (typeof rawTrangThai !== 'string' || !STOCK_STATUSES.includes(rawTrangThai.trim())) {
        return sendError(req, res, `trangThai phải thuộc: ${STOCK_STATUSES.join(', ')}`, 400);
      }
      patchStatus = rawTrangThai.trim();
    }
    const clientVersion = requireVersionField(req.body);

    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    const currentRes = await new sql.Request(tx)
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('MaSP', sql.VarChar(10), maSP)
      .query(`
        SELECT MaCN, MaSP, SoLuongTon, SoLuongToiThieu, SoLuongToiDa, TrangThai, ThoiDiemCapNhat
        FROM dbo.TON_KHO WITH (UPDLOCK, HOLDLOCK)
        WHERE MaCN = @MaCN AND MaSP = @MaSP
      `);

    const current = currentRes.recordset?.[0];
    if (!current) {
      throw createHttpError(404, 'Không tìm thấy mặt hàng này trong tồn kho chi nhánh');
    }
    if (clientVersion !== buildStockVersion(current)) {
      throw createHttpError(
        409,
        'Dữ liệu tồn kho đã thay đổi (có thể vừa phát sinh bán hàng hoặc cập nhật khác). Hãy tải lại trước khi sửa.',
        { code: 'VERSION_CONFLICT' }
      );
    }

    const newTon = patchTon ?? current.SoLuongTon;
    const newMin = patchMin ?? current.SoLuongToiThieu;
    const newMax = patchMax ?? current.SoLuongToiDa;
    const newTrangThai = patchStatus ?? current.TrangThai;

    if (newMin > newMax) {
      throw createHttpError(400, 'soLuongToiThieu không được lớn hơn soLuongToiDa');
    }
    if (newTon > newMax) {
      throw createHttpError(400, 'soLuongTon không được vượt quá soLuongToiDa');
    }

    const updateRes = await new sql.Request(tx)
      .input('MaCN', sql.VarChar(10), targetMaCN)
      .input('MaSP', sql.VarChar(10), maSP)
      .input('SoLuongTon', sql.Int, newTon)
      .input('SoLuongToiThieu', sql.Int, newMin)
      .input('SoLuongToiDa', sql.Int, newMax)
      .input('TrangThai', sql.NVarChar(10), newTrangThai)
      .query(`
        UPDATE dbo.TON_KHO
        SET SoLuongTon = @SoLuongTon,
            SoLuongToiThieu = @SoLuongToiThieu,
            SoLuongToiDa = @SoLuongToiDa,
            TrangThai = @TrangThai,
            ThoiDiemCapNhat = CAST(SYSDATETIME() AS DATETIME2(0))
        OUTPUT inserted.MaCN, inserted.MaSP, inserted.SoLuongTon,
               inserted.SoLuongToiThieu, inserted.SoLuongToiDa,
               inserted.TrangThai, inserted.ThoiDiemCapNhat
        WHERE MaCN = @MaCN AND MaSP = @MaSP
      `);

    await tx.commit();
    tx = null;

    const updated = updateRes.recordset[0];
    return sendSuccess(req, res, formatStockDto(updated), 'Cập nhật tồn kho thành công');
  } catch (err) {
    if (tx) await tx.rollback().catch(() => {});
    return handleControllerError(req, res, next, err);
  }
}

module.exports = {
  listProducts,
  createProduct,
  updateProduct,
  listStock,
  createBranchStock,
  updateStock,
  PRODUCT_TYPES,
  STOCK_STATUSES,
};
