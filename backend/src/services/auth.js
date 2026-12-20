const { getPool, sql } = require('../config/db');

const director = {
  maNV: null, hoTen: 'Ban Giám đốc', chucVu: 'Quản lý cấp cao',
  maCN: null, laHLV: false, laQuanLy: false,
};

function isDirectorUsername(username) {
  const configured = process.env.BGD_USERNAME?.trim();
  return Boolean(configured && process.env.BGD_PASSWORD_HASH && username === configured);
}

// Tra theo tên khi đăng nhập, theo mã nhân viên khi xác minh phiên.
async function findEmployee({ tenDangNhap, maNV }) {
  const login = tenDangNhap !== undefined;
  const pool = await getPool();
  const request = pool.request();
  if (login) request.input('username', sql.VarChar(50), tenDangNhap);
  else request.input('maNV', sql.VarChar(10), maNV);

  const { recordset } = await request.query(`
    DECLARE @today date = CONVERT(date, GETDATE());
    SELECT tk.MaNV AS maNV, nv.HoTen AS hoTen, nv.ChucVu AS chucVu,
           tk.TrangThai AS trangThai, ct.MaCNMoi AS maCN,
           ${login ? 'tk.MatKhau AS passwordHash,' : ''}
           CAST(IIF(h.MaNV IS NULL, 0, 1) AS bit) AS laHLV,
           CAST(IIF(cn.MaQL = nv.MaNV, 1, 0) AS bit) AS laQuanLy
    FROM dbo.TAI_KHOAN tk
    JOIN dbo.NHAN_VIEN nv ON nv.MaNV = tk.MaNV
    LEFT JOIN dbo.LICH_SU_CONG_TAC ct ON ct.MaNV = nv.MaNV
      AND ct.NgayBatDau <= @today AND (ct.NgayKetThuc IS NULL OR ct.NgayKetThuc >= @today)
    LEFT JOIN dbo.HLV h ON h.MaNV = nv.MaNV
    LEFT JOIN dbo.CHI_NHANH cn ON cn.MaCN = ct.MaCNMoi
    WHERE ${login ? 'tk.TenDangNhap = @username' : 'tk.MaNV = @maNV'}`);

  if (!recordset.length) return null;
  const { passwordHash, trangThai, ...user } = recordset[0];
  const valid = recordset.length === 1 && user.maCN
    && trangThai === 'Còn hoạt động'
    && ['HLV', 'Quản lý chi nhánh', 'Lễ tân', 'Nhân viên bán hàng'].includes(user.chucVu)
    && user.laHLV === (user.chucVu === 'HLV')
    && user.laQuanLy === (user.chucVu === 'Quản lý chi nhánh');
  return { passwordHash, user: valid ? user : null };
}

async function recordLogin(maNV) {
  const pool = await getPool();
  const result = await pool.request().input('maNV', sql.VarChar(10), maNV).query(`
    UPDATE dbo.TAI_KHOAN SET LanDangNhapCuoi = SYSDATETIME()
    WHERE MaNV = @maNV AND TrangThai = N'Còn hoạt động'`);
  return result.rowsAffected[0] === 1;
}

module.exports = { director, isDirectorUsername, findEmployee, recordLogin };
