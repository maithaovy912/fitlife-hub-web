const { createHash } = require('node:crypto');
const { sql, getPool } = require('../config/db');
const { fail } = require('../utils/httpError');

async function transaction(user, action) {
  const tx = (await getPool()).transaction();
  await tx.begin();
  let rolledBack = false;
  tx.on('rollback', () => {
    rolledBack = true;
  });
  try {
    // Kiểm tra lại quyền ngay trong giao dịch ghi.
    const check = await tx
      .request()
      .input('cn', sql.VarChar(10), user.maCN)
      .input('actor', sql.VarChar(10), user.maNV)
      .query('SELECT MaQL FROM dbo.CHI_NHANH WITH (HOLDLOCK) WHERE MaCN=@cn AND MaQL=@actor');
    if (!user.laQuanLy || !check.recordset.length) fail(403, 'Bạn không phụ trách chi nhánh này.');
    const data = await action(tx);
    await tx.commit();
    return data;
  } catch (err) {
    if (!rolledBack) await tx.rollback().catch(() => {});
    throw err;
  }
}

const current = `ct.NgayBatDau <= @today AND (ct.NgayKetThuc IS NULL OR ct.NgayKetThuc >= @today)`;

async function list(user, query) {
  const { q = '', chucVu = '', trangThai = '', page = '1', size = '10' } = query;
  if (query.maCN !== undefined && query.maCN !== user.maCN) fail(403, 'Không có quyền xem chi nhánh khác.');
  if (
    ![q, chucVu, trangThai].every((v) => typeof v === 'string') ||
    q.length > 100 ||
    chucVu.length > 20 ||
    trangThai.length > 20 ||
    ![page, size].every((v) => typeof v === 'string' && /^[1-9]\d{0,5}$/.test(v)) ||
    Number(size) > 100
  ) {
    fail(400, 'Bộ lọc không hợp lệ.');
  }
  const {
    recordsets: [[summary], [count], items],
  } = await (
    await getPool()
  )
    .request()
    .input('cn', sql.VarChar(10), user.maCN)
    .input('q', sql.NVarChar(100), q.trim())
    .input('role', sql.NVarChar(20), chucVu)
    .input('status', sql.NVarChar(20), trangThai)
    .input('offset', sql.Int, (Number(page) - 1) * Number(size))
    .input('size', sql.Int, Number(size))
    .query(
      `
      DECLARE @today date = CAST(GETDATE() AS date);
      SELECT n.MaNV AS maNV, n.HoTen AS hoTen, n.SDT AS sdt, n.ChucVu AS chucVu,
             a.TrangThai AS trangThai, CONVERT(char(10),ct.NgayBatDau,23) AS ngayBatDau
      INTO #staff
      FROM dbo.LICH_SU_CONG_TAC ct JOIN dbo.NHAN_VIEN n ON n.MaNV=ct.MaNV
      JOIN dbo.TAI_KHOAN a ON a.MaNV=n.MaNV
      WHERE ct.MaCNMoi=@cn AND ` +
        current +
        `;
      SELECT COUNT(*) AS total, COUNT(CASE WHEN chucVu=N'HLV' THEN 1 END) AS hlv,
        COUNT(CASE WHEN chucVu=N'Lễ tân' THEN 1 END) AS leTan,
        COUNT(CASE WHEN chucVu=N'Nhân viên bán hàng' THEN 1 END) AS banHang,
        (SELECT TenCN FROM dbo.CHI_NHANH WHERE MaCN=@cn) AS tenCN FROM #staff;
      DELETE FROM #staff WHERE (@role<>'' AND chucVu<>@role) OR (@status<>'' AND trangThai<>@status)
        OR (@q<>'' AND CHARINDEX(@q,hoTen)=0 AND CHARINDEX(@q,maNV)=0 AND CHARINDEX(@q,sdt)=0);
      SELECT COUNT(*) AS total FROM #staff;
      SELECT * FROM #staff ORDER BY maNV OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;`,
    );
  return { summary, total: count.total, items };
}

async function profile(db, user, id, lock = false) {
  if (!/^[A-Za-z0-9_-]{1,10}$/.test(id)) fail(400, 'Mã nhân viên không hợp lệ.');
  if (!user.laQuanLy && user.maNV !== id) fail(403, 'Bạn chỉ được xem hồ sơ cá nhân.');
  const {
    recordsets: [[person], history],
  } = await db
    .request()
    .input('id', sql.VarChar(10), id)
    .input('cn', sql.VarChar(10), user.maCN)
    .query(
      `
      DECLARE @today date = CAST(GETDATE() AS date);
      SELECT n.MaNV AS maNV, n.HoTen AS hoTen, n.SDT AS sdt, n.ChucVu AS chucVu,
        n.LuongCoBan AS luongCoBan, h.ChungChi AS chungChi, h.ChuyenMon AS chuyenMon,
        h.DonGiaHoaHong AS donGiaHoaHong, a.TenDangNhap AS tenDangNhap, a.TrangThai AS trangThai,
        cn.TenCN AS tenCN, cn.MaCN AS maCN
      FROM dbo.NHAN_VIEN n ` +
        (lock ? 'WITH (UPDLOCK,HOLDLOCK)' : '') +
        `
      JOIN dbo.TAI_KHOAN a ON a.MaNV=n.MaNV
      LEFT JOIN dbo.HLV h ON h.MaNV=n.MaNV
      JOIN dbo.LICH_SU_CONG_TAC ct ON ct.MaNV=n.MaNV
      JOIN dbo.CHI_NHANH cn ON cn.MaCN=ct.MaCNMoi
      WHERE n.MaNV=@id AND ct.MaCNMoi=@cn AND ` +
        current +
        `;
      SELECT ct.MaCNCu AS maCNCu, old.TenCN AS tenCNCu, ct.MaCNMoi AS maCNMoi, dest.TenCN AS tenCNMoi,
        CONVERT(char(10),ct.NgayBatDau,23) AS ngayBatDau,
        CONVERT(char(10),ct.NgayKetThuc,23) AS ngayKetThuc,
        CASE WHEN ct.NgayBatDau>@today THEN 'future' WHEN ct.NgayKetThuc<@today THEN 'past' ELSE 'current' END AS period
      FROM dbo.LICH_SU_CONG_TAC ct
      JOIN dbo.CHI_NHANH dest ON dest.MaCN=ct.MaCNMoi
      LEFT JOIN dbo.CHI_NHANH old ON old.MaCN=ct.MaCNCu
      WHERE ct.MaNV=@id ORDER BY ct.NgayBatDau DESC;`,
    );
  if (!person || !history.some((h) => h.period === 'current' && h.maCNMoi === user.maCN)) {
    fail(404, 'Không tìm thấy nhân viên tại chi nhánh của bạn.');
  }
  const version = createHash('sha256')
    .update(JSON.stringify([person, history]))
    .digest('hex');
  return { ...person, history, version };
}

module.exports = { transaction, list, profile, fail };
