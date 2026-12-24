// F12–F15 – API danh mục gói và đăng ký gói.
const { getPool, sql } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const PACKAGE_TYPES = ['Gym', 'Yoga', 'GroupX', 'PT 1-1', 'Spa'];
const SUBSCRIPTION_STATUSES = ['Sắp hết hạn', 'Đang hiệu lực', 'Chờ kích hoạt', 'Hết hạn', 'Đã hủy'];
const PACKAGE_FIELDS = new Set(['tenGoi', 'loaiGoi', 'thoiHan', 'soBuoiPT', 'gia']);
const MAX_PRICE = 999999999999999;

const ok = (req, res, data, message = 'Thành công', status = 200) =>
  sendSuccess(req, res, data, message, status);
const fail = (req, res, status, message, data = null) =>
  sendError(req, res, message, status, data);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readPackageInput(body) {
  if (!isPlainObject(body)) {
    return { error: 'Nội dung yêu cầu không hợp lệ' };
  }
  const unexpected = Object.keys(body).filter((key) => !PACKAGE_FIELDS.has(key));
  if (unexpected.length) {
    return { error: `Trường không được hỗ trợ: ${unexpected.join(', ')}` };
  }
  const required = ['tenGoi', 'loaiGoi', 'thoiHan', 'gia'];
  const missing = required.filter((key) => !Object.prototype.hasOwnProperty.call(body, key));
  if (missing.length) {
    return { error: `Thiếu trường bắt buộc: ${missing.join(', ')}` };
  }

  if (typeof body.tenGoi !== 'string' || !body.tenGoi.trim() || body.tenGoi.trim().length > 100) {
    return { error: 'Tên gói phải có từ 1 đến 100 ký tự' };
  }
  if (typeof body.loaiGoi !== 'string' || !PACKAGE_TYPES.includes(body.loaiGoi)) {
    return { error: `Loại gói phải là một trong: ${PACKAGE_TYPES.join(', ')}` };
  }

  const thoiHan = body.thoiHan;
  if (body.loaiGoi === 'Spa') {
    if (thoiHan !== null && thoiHan !== 0) {
      return { error: 'Gói Spa chỉ được có thời hạn null hoặc 0' };
    }
  } else if (!Number.isInteger(thoiHan) || ![3, 6, 12].includes(thoiHan)) {
    return { error: 'Thời hạn gói phải là số nguyên 3, 6 hoặc 12 tháng' };
  }

  let soBuoiPT = body.soBuoiPT;
  if (body.loaiGoi === 'PT 1-1') {
    if (!Number.isInteger(soBuoiPT) || soBuoiPT < 1 || soBuoiPT > 32767) {
      return { error: 'Gói PT 1-1 phải có số buổi PT là số nguyên từ 1 đến 32767' };
    }
  } else {
    if (soBuoiPT !== undefined && soBuoiPT !== null && soBuoiPT !== 0) {
      return { error: 'Gói không phải PT 1-1 phải có số buổi PT là null hoặc 0' };
    }
    soBuoiPT = null;
  }

  if (!Number.isSafeInteger(body.gia) || body.gia < 1 || body.gia > MAX_PRICE) {
    return { error: `Giá phải là số nguyên từ 1 đến ${MAX_PRICE}` };
  }

  return {
    value: {
      tenGoi: body.tenGoi.trim(),
      loaiGoi: body.loaiGoi,
      thoiHan,
      soBuoiPT,
      gia: body.gia,
    },
  };
}

function readIdentifier(value, name, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    return { error: `${name} không hợp lệ` };
  }
  return { value: value.trim() };
}

function readPagination(query) {
  const parsePositive = (value, fallback) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  };
  const page = parsePositive(query.page, 1);
  const size = parsePositive(query.size, 20);
  if (page === null) {
    return { error: 'page phải là số nguyên dương' };
  }
  if (size === null || size > 100) {
    return { error: 'size phải là số nguyên từ 1 đến 100' };
  }
  const offset = (page - 1) * size;
  if (!Number.isSafeInteger(offset) || offset > 2147483647) {
    return { error: 'page và size vượt quá giới hạn phân trang' };
  }
  return { page, size, offset };
}

function sqlErrorDetails(err) {
  const info = err?.originalError?.info;
  const precedingNumbers = Array.isArray(err?.precedingErrors)
    ? err.precedingErrors.map((preceding) => preceding?.number ?? preceding?.originalError?.info?.number)
    : [];
  const numbers = [err?.number, info?.number, ...precedingNumbers]
    .filter((number) => number !== undefined && number !== null);
  return {
    numbers,
    number: numbers[0],
    message: info?.message || err?.message || 'Lỗi truy vấn cơ sở dữ liệu',
  };
}

function sendDatabaseError(req, res, next, err) {
  const { numbers, number, message } = sqlErrorDetails(err);
  if (numbers.includes(51040)) {
    return fail(req, res, 403, message);
  }
  if (numbers.includes(51041)) {
    return fail(req, res, 404, message);
  }
  if (number === 2627 || number === 2601) {
    return fail(req, res, 409, message.includes('UQ_GOI_TenGoi')
      ? 'Tên gói đã tồn tại'
      : 'Dữ liệu gói bị trùng');
  }
  if (number === 547) {
    return fail(req, res, 409, 'Dữ liệu vi phạm ràng buộc của hệ thống');
  }
  if (number >= 50000) {
    return fail(req, res, 400, message);
  }
  return next(err);
}

function toPackage(row) {
  return {
    maGoi: row.MaGoi,
    tenGoi: row.TenGoi,
    loaiGoi: row.LoaiGoi,
    thoiHan: row.ThoiHan,
    soBuoiPT: row.SoBuoiPT,
    gia: row.Gia,
  };
}

// GET /packages?loaiGoi=
exports.listPackages = async (req, res, next) => {
  try {
    const allowedQuery = new Set(['loaiGoi']);
    const unexpected = Object.keys(req.query).filter((key) => !allowedQuery.has(key));
    if (unexpected.length) {
      return fail(req, res, 400, `Tham số không được hỗ trợ: ${unexpected.join(', ')}`);
    }

    let loaiGoi = req.query.loaiGoi;
    if (loaiGoi !== undefined) {
      if (typeof loaiGoi !== 'string' || !PACKAGE_TYPES.includes(loaiGoi)) {
        return fail(req, res, 400, `loaiGoi phải là một trong: ${PACKAGE_TYPES.join(', ')}`);
      }
    } else {
      loaiGoi = null;
    }

    const pool = await getPool();
    const result = await pool.request()
      .input('LoaiGoi', sql.NVarChar(10), loaiGoi)
      .query(`
        SELECT MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia
        FROM dbo.GOI_DICH_VU
        WHERE @LoaiGoi IS NULL OR LoaiGoi = @LoaiGoi
        ORDER BY LoaiGoi, ThoiHan, TenGoi`);
    return ok(req, res, result.recordset.map(toPackage), 'Lấy danh sách gói thành công');
  } catch (err) {
    return sendDatabaseError(req, res, next, err);
  }
};

// GET /packages/:id
exports.getPackageById = async (req, res, next) => {
  try {
    const maGoi = readIdentifier(req.params.id, 'maGoi', 10);
    if (maGoi.error) return fail(req, res, 400, maGoi.error);

    const pool = await getPool();
    const result = await pool.request()
      .input('MaGoi', sql.VarChar(10), maGoi.value)
      .query(`
        SELECT MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia
        FROM dbo.GOI_DICH_VU
        WHERE MaGoi = @MaGoi`);
    if (!result.recordset.length) return fail(req, res, 404, 'Không tìm thấy gói dịch vụ');
    return ok(req, res, toPackage(result.recordset[0]), 'Lấy thông tin gói thành công');
  } catch (err) {
    return sendDatabaseError(req, res, next, err);
  }
};

// POST /packages — mã gói mới có dạng GD + 6 chữ số.
exports.createPackage = async (req, res, next) => {
  const input = readPackageInput(req.body);
  if (input.error) return fail(req, res, 400, input.error);

  let transaction;
  try {
    const pool = await getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    const idResult = await new sql.Request(transaction).query(`
      SELECT ISNULL(MAX(TRY_CONVERT(INT, SUBSTRING(MaGoi, 3, 6))), 0) AS LastNumber
      FROM dbo.GOI_DICH_VU WITH (UPDLOCK, HOLDLOCK)
      WHERE MaGoi LIKE 'GD[0-9][0-9][0-9][0-9][0-9][0-9]'`);
    const nextNumber = idResult.recordset[0].LastNumber + 1;
    if (nextNumber > 999999) {
      const error = new Error('Đã hết dải mã gói có thể cấp');
      error.statusCode = 409;
      throw error;
    }
    const maGoi = `GD${String(nextNumber).padStart(6, '0')}`;
    const result = await new sql.Request(transaction)
      .input('MaGoi', sql.VarChar(10), maGoi)
      .input('TenGoi', sql.NVarChar(100), input.value.tenGoi)
      .input('LoaiGoi', sql.NVarChar(10), input.value.loaiGoi)
      .input('ThoiHan', sql.TinyInt, input.value.thoiHan)
      .input('SoBuoiPT', sql.SmallInt, input.value.soBuoiPT)
      .input('Gia', sql.Decimal(15, 0), input.value.gia)
      .query(`
        INSERT INTO dbo.GOI_DICH_VU (MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia)
        OUTPUT INSERTED.MaGoi, INSERTED.TenGoi, INSERTED.LoaiGoi,
               INSERTED.ThoiHan, INSERTED.SoBuoiPT, INSERTED.Gia
        VALUES (@MaGoi, @TenGoi, @LoaiGoi, @ThoiHan, @SoBuoiPT, @Gia)`);

    await transaction.commit();
    return ok(req, res, toPackage(result.recordset[0]), 'Tạo gói dịch vụ thành công', 201);
  } catch (err) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error('Không thể rollback giao dịch tạo gói:', rollbackError);
      }
    }
    if (err.statusCode) return fail(req, res, err.statusCode, err.message);
    return sendDatabaseError(req, res, next, err);
  }
};

// PUT /packages/:id
exports.updatePackage = async (req, res, next) => {
  const maGoi = readIdentifier(req.params.id, 'maGoi', 10);
  if (maGoi.error) return fail(req, res, 400, maGoi.error);
  const input = readPackageInput(req.body);
  if (input.error) return fail(req, res, 400, input.error);

  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('MaGoi', sql.VarChar(10), maGoi.value)
      .input('TenGoi', sql.NVarChar(100), input.value.tenGoi)
      .input('LoaiGoi', sql.NVarChar(10), input.value.loaiGoi)
      .input('ThoiHan', sql.TinyInt, input.value.thoiHan)
      .input('SoBuoiPT', sql.SmallInt, input.value.soBuoiPT)
      .input('Gia', sql.Decimal(15, 0), input.value.gia)
      .query(`
        UPDATE dbo.GOI_DICH_VU
        SET TenGoi = @TenGoi, LoaiGoi = @LoaiGoi, ThoiHan = @ThoiHan,
            SoBuoiPT = @SoBuoiPT, Gia = @Gia
        OUTPUT INSERTED.MaGoi, INSERTED.TenGoi, INSERTED.LoaiGoi,
               INSERTED.ThoiHan, INSERTED.SoBuoiPT, INSERTED.Gia
        WHERE MaGoi = @MaGoi`);
    if (!result.recordset.length) return fail(req, res, 404, 'Không tìm thấy gói dịch vụ');
    return ok(req, res, toPackage(result.recordset[0]), 'Cập nhật gói dịch vụ thành công');
  } catch (err) {
    return sendDatabaseError(req, res, next, err);
  }
};

// GET /subscriptions?maHV=&trangThai=&sapHetHan=&page=&size=
exports.listSubscriptions = async (req, res, next) => {
  try {
    const allowedQuery = new Set(['maHV', 'trangThai', 'sapHetHan', 'page', 'size']);
    const unexpected = Object.keys(req.query).filter((key) => !allowedQuery.has(key));
    if (unexpected.length) {
      return fail(req, res, 400, `Tham số không được hỗ trợ: ${unexpected.join(', ')}`);
    }

    const pagination = readPagination(req.query);
    if (pagination.error) return fail(req, res, 400, pagination.error);

    let maHV = null;
    if (req.query.maHV !== undefined) {
      const parsed = readIdentifier(req.query.maHV, 'maHV', 10);
      if (parsed.error) return fail(req, res, 400, parsed.error);
      maHV = parsed.value;
    }

    const trangThai = req.query.trangThai;
    if (trangThai !== undefined && !SUBSCRIPTION_STATUSES.includes(trangThai)) {
      return fail(req, res, 400, `trangThai phải là một trong: ${SUBSCRIPTION_STATUSES.join(', ')}`);
    }

    let sapHetHan = false;
    if (req.query.sapHetHan !== undefined) {
      if (typeof req.query.sapHetHan !== 'string'
        || !['true', 'false', '1', '0'].includes(req.query.sapHetHan)) {
        return fail(req, res, 400, 'sapHetHan phải là true, false, 1 hoặc 0');
      }
      sapHetHan = req.query.sapHetHan === 'true' || req.query.sapHetHan === '1';
    }

    const conditions = [];
    if (maHV !== null) conditions.push('hd.MaHV = @MaHV');
    if (trangThai !== undefined) conditions.push('st.TrangThai = @TrangThai');
    if (sapHetHan) conditions.push(`st.TrangThai = N'Sắp hết hạn'`);
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const pool = await getPool();
    const createRequest = () => {
      const request = pool.request();
      if (maHV !== null) request.input('MaHV', sql.VarChar(10), maHV);
      return request;
    };
    const [rows, count] = await Promise.all([
      createRequest()
        .input('Offset', sql.Int, pagination.offset)
        .input('Size', sql.Int, pagination.size)
        .input('TrangThai', sql.NVarChar(30), trangThai || null)
        .query(`
          SELECT hd.MaHV, hv.HoTen, g.TenGoi, g.LoaiGoi, d.MaHD, d.STT,
                 d.NgayBatDau, d.NgayHetHan, d.SoBuoiPTConLai, d.DaSuDungSpa, st.TrangThai
          FROM dbo.DANG_KY_GOI d
          JOIN dbo.HOA_DON hd ON hd.MaHD = d.MaHD
          JOIN dbo.HOI_VIEN hv ON hv.MaHV = hd.MaHV
          JOIN dbo.GOI_DICH_VU g ON g.MaGoi = d.MaGoi
          CROSS APPLY (
            SELECT CASE
              WHEN d.TrangThai = N'Chờ kích hoạt' THEN N'Chờ kích hoạt'
              WHEN d.TrangThai = N'Đã hủy' THEN N'Đã hủy'
              WHEN d.TrangThai = N'Hết hạn'
                OR (d.TrangThai = N'Đang hiệu lực' AND d.NgayHetHan < CONVERT(date, GETDATE()))
                THEN N'Hết hạn'
              WHEN d.TrangThai = N'Đang hiệu lực'
                AND d.NgayHetHan BETWEEN CONVERT(date, GETDATE())
                  AND DATEADD(DAY, 7, CONVERT(date, GETDATE()))
                THEN N'Sắp hết hạn'
              WHEN d.TrangThai = N'Đang hiệu lực' THEN N'Đang hiệu lực'
              ELSE d.TrangThai
            END AS TrangThai
          ) st
          ${whereClause}
          ORDER BY d.NgayHetHan, d.MaHD, d.STT
          OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY`),
      createRequest()
        .input('TrangThai', sql.NVarChar(30), trangThai || null)
        .query(`
        SELECT COUNT(*) AS Total
        FROM dbo.DANG_KY_GOI d
        JOIN dbo.HOA_DON hd ON hd.MaHD = d.MaHD
        JOIN dbo.HOI_VIEN hv ON hv.MaHV = hd.MaHV
        JOIN dbo.GOI_DICH_VU g ON g.MaGoi = d.MaGoi
        CROSS APPLY (
          SELECT CASE
            WHEN d.TrangThai = N'Chờ kích hoạt' THEN N'Chờ kích hoạt'
            WHEN d.TrangThai = N'Đã hủy' THEN N'Đã hủy'
            WHEN d.TrangThai = N'Hết hạn'
              OR (d.TrangThai = N'Đang hiệu lực' AND d.NgayHetHan < CONVERT(date, GETDATE()))
              THEN N'Hết hạn'
            WHEN d.TrangThai = N'Đang hiệu lực'
              AND d.NgayHetHan BETWEEN CONVERT(date, GETDATE())
                AND DATEADD(DAY, 7, CONVERT(date, GETDATE()))
              THEN N'Sắp hết hạn'
            WHEN d.TrangThai = N'Đang hiệu lực' THEN N'Đang hiệu lực'
            ELSE d.TrangThai
          END AS TrangThai
        ) st
        ${whereClause}`),
    ]);

    return ok(req, res, {
      items: rows.recordset.map((row) => ({
        maHV: row.MaHV,
        hoTen: row.HoTen,
        tenGoi: row.TenGoi,
        loaiGoi: row.LoaiGoi,
        maHD: row.MaHD,
        stt: row.STT,
        ngayBatDau: row.NgayBatDau,
        ngayHetHan: row.NgayHetHan,
        soBuoiPTConLai: row.SoBuoiPTConLai,
        daSuDungSpa: Boolean(row.DaSuDungSpa),
        trangThai: row.TrangThai,
      })),
      total: count.recordset[0].Total,
      page: pagination.page,
      size: pagination.size,
    }, 'Lấy danh sách đăng ký gói thành công');
  } catch (err) {
    return sendDatabaseError(req, res, next, err);
  }
};

function readSaleInput(body, includeMember) {
  if (!isPlainObject(body)) return { error: 'Nội dung yêu cầu không hợp lệ' };
  const fields = includeMember ? ['maHV', 'maHD', 'maGoi'] : ['maHD', 'maGoi'];
  const unexpected = Object.keys(body).filter((key) => !fields.includes(key));
  if (unexpected.length) {
    return { error: `Trường không được hỗ trợ: ${unexpected.join(', ')}` };
  }
  const values = {};
  for (const field of fields) {
    const maxLength = field === 'maHD' ? 15 : 10;
    const parsed = readIdentifier(body[field], field, maxLength);
    if (parsed.error) return parsed;
    values[field] = parsed.value;
  }
  return { value: values };
}

async function addSubscription(req, res, next, renew) {
  const input = readSaleInput(req.body, renew);
  if (input.error) return fail(req, res, 400, input.error);

  try {
    const pool = await getPool();
    const invoice = await pool.request()
      .input('MaHD', sql.VarChar(15), input.value.maHD)
      .query(`
        SELECT MaCN
        FROM dbo.HOA_DON
        WHERE MaHD = @MaHD`);
    if (!invoice.recordset.length) {
      return fail(req, res, 404, 'Không tìm thấy hóa đơn');
    }

    const isSystemAdmin = req.user?.chucVu === 'Quản lý cấp cao';
    if (!isSystemAdmin && req.user?.maCN !== undefined
      && req.user?.maCN !== null
      && req.user.maCN !== invoice.recordset[0].MaCN) {
      return fail(req, res, 403, 'Hóa đơn không thuộc chi nhánh của người dùng');
    }

    const request = pool.request();
    if (renew) request.input('MaHV', sql.VarChar(10), input.value.maHV);
    request
      .input('MaHD', sql.VarChar(15), input.value.maHD)
      .input('MaGoi', sql.VarChar(10), input.value.maGoi)
      .output('STT', sql.SmallInt)
      .output('DonGia', sql.Decimal(15, 0));
    const result = await request.execute(renew
      ? 'dbo.SP_GOI_GiaHan'
      : 'dbo.SP_GOI_ThemVaoHoaDon');

    const row = result.recordset?.[0] || {};
    const stt = result.output?.STT ?? row.STT;
    const donGia = result.output?.DonGia ?? row.DonGia;
    if (stt === undefined || stt === null || donGia === undefined || donGia === null) {
      return fail(req, res, 400, 'Stored procedure không trả đủ kết quả đăng ký gói');
    }

    return ok(req, res, {
      maHV: input.value.maHV ?? null,
      maHD: input.value.maHD,
      maGoi: input.value.maGoi,
      stt,
      donGia,
    }, renew ? 'Gia hạn gói thành công' : 'Thêm gói vào hóa đơn thành công', 201);
  } catch (err) {
    return sendDatabaseError(req, res, next, err);
  }
}

// POST /subscriptions/activate — SP chỉ thêm gói chờ kích hoạt vào hóa đơn.
exports.activateSubscription = (req, res, next) =>
  addSubscription(req, res, next, false);

// POST /subscriptions/renew
exports.renewSubscription = (req, res, next) =>
  addSubscription(req, res, next, true);
