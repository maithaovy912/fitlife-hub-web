const { createHash } = require('node:crypto');
const { getPool, sql } = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

function fail(status, message, data = null) {
  throw Object.assign(new Error(message), { status, data });
}

function text(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    fail(400, 'Nội dung trống hoặc vượt quá độ dài cho phép.');
  }
  return value.trim();
}

function validate(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some(key => key !== 'version' && !fields.includes(key))) {
    fail(400, 'Chỉ được gửi các trường cho phép chỉnh sửa.');
  }
  if (typeof body.version !== 'string' || !body.version.trim()) {
    fail(400, 'Phiên bản dữ liệu không hợp lệ.');
  }
}

function validateBranch(body) {
  validate(body, ['diaChi', 'sdt', 'gioMo', 'gioDong', 'sucChuaToiDa', 'tienIch']);
  const { sdt, gioMo, gioDong, sucChuaToiDa, tienIch } = body;
  const isTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v);
  if (!isTime(gioMo) || !isTime(gioDong) || gioMo.padEnd(8, ':00') >= gioDong.padEnd(8, ':00')) {
    fail(400, 'Giờ đóng cửa phải sau giờ mở cửa trong cùng ngày.');
  }
  if (typeof sdt !== 'string' || !/^0\d{9}$/.test(sdt)) fail(400, 'Hotline phải có 10 số và bắt đầu bằng 0.');
  if (!Number.isInteger(sucChuaToiDa) || sucChuaToiDa < 1 || sucChuaToiDa > 2147483647) {
    fail(400, 'Sức chứa phải là số nguyên dương hợp lệ.');
  }
  if (!Array.isArray(tienIch)) fail(400, 'Cần gửi danh sách tiện ích.');
  const items = tienIch.map(item => text(item, 50));
  if (new Set(items.map(item => item.toLowerCase())).size !== items.length) {
    fail(400, 'Danh sách tiện ích bị trùng.');
  }
  return { diaChi: text(body.diaChi, 255), sdt, gioMo, gioDong, sucChuaToiDa, tienIch: items };
}

// Khóa dòng chi nhánh trước khi đọc phiên bản và ghi các bảng con.
async function load(tx, user, forUpdate) {
  const lock = forUpdate ? 'UPDLOCK, HOLDLOCK' : 'HOLDLOCK';
  const { recordsets: [[branch], amenities, gates] } = await tx.request()
    .input('cn', sql.VarChar(10), user.maCN)
    .input('manager', sql.VarChar(10), user.maNV)
    .query(`
      SELECT c.MaCN AS maCN, c.TenCN AS tenCN, c.MaQL AS maQL, n.HoTen AS tenQL,
             c.DiaChi AS diaChi, c.SDT AS sdt, c.TrangThai AS trangThai,
             c.SucChuaToiDa AS sucChuaToiDa, CONVERT(char(8),c.GioMo,108) AS gioMo,
             CONVERT(char(8),c.GioDong,108) AS gioDong
      FROM dbo.CHI_NHANH c WITH (${lock})
      JOIN dbo.NHAN_VIEN n ON c.MaQL=n.MaNV
      WHERE c.MaCN=@cn AND c.MaQL=@manager;
      SELECT DichVuTienIch AS name FROM dbo.CN_DICH_VU_TIEN_ICH
      WHERE MaCN=@cn ORDER BY DichVuTienIch;
      SELECT MaCua AS maCua, TenThietBi AS tenThietBi FROM dbo.CUA_KIEM_SOAT
      WHERE MaCN=@cn ORDER BY LEN(MaCua), MaCua;`);
  if (!branch) fail(403, 'Bạn không còn phụ trách chi nhánh này.');
  const data = { ...branch, tienIch: amenities.map(a => a.name), gates };
  const version = createHash('sha256').update(JSON.stringify(data)).digest('hex');
  return { ...data, version };
}

async function saveBranch(tx, current, input) {
  const { diaChi, sdt, gioMo, gioDong, sucChuaToiDa, tienIch } = input;
  await tx.request()
    .input('cn', sql.VarChar(10), current.maCN)
    .input('address', sql.NVarChar(255), diaChi)
    .input('phone', sql.VarChar(10), sdt)
    .input('start', sql.VarChar(8), gioMo)
    .input('endTime', sql.VarChar(8), gioDong)
    .input('capacity', sql.Int, sucChuaToiDa)
    .input('items', sql.NVarChar(sql.MAX), JSON.stringify(tienIch))
    .query(`
      UPDATE dbo.CHI_NHANH SET DiaChi=@address, SDT=@phone, GioMo=@start,
        GioDong=@endTime, SucChuaToiDa=@capacity WHERE MaCN=@cn;
      DELETE FROM dbo.CN_DICH_VU_TIEN_ICH WHERE MaCN=@cn;
      INSERT INTO dbo.CN_DICH_VU_TIEN_ICH (MaCN, DichVuTienIch)
        SELECT @cn, [value] FROM OPENJSON(@items);`);
}

function validateGate(body) {
  validate(body, ['tenThietBi']);
  return text(body.tenThietBi, 100);
}

async function insertGate(tx, current, name) {
  const prefix = current.maCN + '-C';
  const codes = new Set(current.gates.map(g => g.maCua.toUpperCase()));
  let number = 1;
  while (codes.has(prefix.toUpperCase() + number)) number++;
  const code = prefix + number;
  if (code.length > 10) fail(409, 'Không còn mã cửa phù hợp cho chi nhánh.');
  await tx.request()
    .input('cn', sql.VarChar(10), current.maCN)
    .input('code', sql.VarChar(10), code)
    .input('name', sql.NVarChar(100), name)
    .query('INSERT INTO dbo.CUA_KIEM_SOAT (MaCN, MaCua, TenThietBi) VALUES (@cn, @code, @name)');
}

async function editGate(tx, current, name, code) {
  if (!current.gates.some(g => g.maCua === code)) fail(404, 'Không tìm thấy cửa tại chi nhánh.');
  const result = await tx.request()
    .input('cn', sql.VarChar(10), current.maCN)
    .input('code', sql.VarChar(10), code)
    .input('name', sql.NVarChar(100), name)
    .query('UPDATE dbo.CUA_KIEM_SOAT SET TenThietBi=@name WHERE MaCN=@cn AND MaCua=@code');
  if (!result.rowsAffected[0]) fail(404, 'Không tìm thấy cửa tại chi nhánh.');
}

function handle(validateInput, write, message, status = 200) {
  return async (req, res) => {
    if (!req.user.laQuanLy || req.params.maCN !== req.user.maCN) {
      return sendError(req, res, 'Bạn chỉ được quản lý chi nhánh mình phụ trách.', 403);
    }
    let tx;
    try {
      const input = validateInput?.(req.body);
      const pool = await getPool();
      tx = pool.transaction();
      await tx.begin();
      let data = await load(tx, req.user, Boolean(write));
      if (write) {
        if (req.body.version !== data.version) {
          fail(409, 'Dữ liệu đã thay đổi. Hãy tải lại trước khi sửa.', { code: 'VERSION_CONFLICT' });
        }
        await write(tx, data, input, req.params.maCua);
        data = await load(tx, req.user, false);
      }
      await tx.commit();
      tx = null;
      return sendSuccess(req, res, data, message, status);
    } catch (err) {
      if (tx) await tx.rollback().catch(() => {});
      if (err.status) return sendError(req, res, err.message, err.status, err.data);
      if ([2601, 2627].includes(err.number)) {
        return sendError(req, res, 'Địa chỉ, tiện ích hoặc mã cửa bị trùng.', 409);
      }
      console.error('Lỗi chi nhánh', err.number || err.code || err.name);
      return sendError(req, res, 'Không thể xử lý dữ liệu chi nhánh. Vui lòng thử lại.', 503);
    }
  };
}

exports.getBranch = handle();
exports.updateBranch = handle(validateBranch, saveBranch, 'Đã cập nhật chi nhánh.');
exports.addGate = handle(validateGate, insertGate, 'Đã thêm cửa kiểm soát.', 201);
exports.renameGate = handle(validateGate, editGate, 'Đã đổi tên thiết bị.');
