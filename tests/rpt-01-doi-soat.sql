/* ============================================================================
   FitLife Hub - Đối soát Báo cáo Doanh thu RPT-01 (F30 & F31)
   Mục đích:
     1. Đối soát tổng doanh thu và số hóa đơn từng chi nhánh (F30).
     2. Đối soát tổng toàn chuỗi, tỷ trọng và xếp hạng chi nhánh (F31).
     3. Kiểm chứng:
        - Tổng F30 (theoKy & theoHinhThuc) của 1 chi nhánh = dòng chi nhánh đó trong F31.
        - Tổng F31 toàn chuỗi = SUM(TongThanhToan) trực tiếp trên dbo.HOA_DON.
        - Các hóa đơn trạng thái 'Chờ thanh toán', 'Đã hủy' KHÔNG được tính vào doanh thu.
   Quy ước dữ liệu:
     - Chi nhánh hóa đơn lấy trực tiếp từ HOA_DON.MaCN (không có bảng HOA_DON_CN).
     - Chỉ tính HOA_DON.TrangThai = N'Đã thanh toán', lọc theo NgayThanhToan:
       NgayThanhToan >= @tuNgay AND NgayThanhToan < DATEADD(DAY, 1, @denNgay).
   ============================================================================ */

-- USE FitLifeHub;
-- GO

DECLARE @tuNgay DATE        = '2026-12-01';
DECLARE @denNgay DATE       = '2026-12-31';
DECLARE @MaCN   VARCHAR(10) = 'CN01';

-- ============================================================================
-- 1. ĐỐI SOÁT F30: Tổng từng chi nhánh theo kỳ (ngay) và theo hình thức TT
-- ============================================================================
SELECT
    cn.MaCN,
    cn.TenCN,
    CONVERT(VARCHAR(10), CAST(hd.NgayThanhToan AS DATE), 23) AS KyBatDau,
    COUNT(hd.MaHD) AS SoHoaDon,
    CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
FROM dbo.HOA_DON hd
JOIN dbo.CHI_NHANH cn ON cn.MaCN = hd.MaCN
WHERE hd.MaCN = @MaCN
  AND hd.TrangThai = N'Đã thanh toán'
  AND hd.NgayThanhToan >= @tuNgay
  AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
GROUP BY cn.MaCN, cn.TenCN, CAST(hd.NgayThanhToan AS DATE)
ORDER BY CAST(hd.NgayThanhToan AS DATE) ASC;

SELECT
    hd.HinhThucThanhToan,
    COUNT(hd.MaHD) AS SoHoaDon,
    CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
FROM dbo.HOA_DON hd
WHERE hd.MaCN = @MaCN
  AND hd.TrangThai = N'Đã thanh toán'
  AND hd.NgayThanhToan >= @tuNgay
  AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
GROUP BY hd.HinhThucThanhToan
ORDER BY DoanhThu DESC, hd.HinhThucThanhToan ASC;

-- ============================================================================
-- 2. ĐỐI SOÁT F31: Tổng toàn chuỗi (CHI_NHANH LEFT JOIN HOA_DON, điều kiện ở ON)
-- ============================================================================
WITH DoanhThuCN AS (
    SELECT
        cn.MaCN,
        cn.TenCN,
        COUNT(hd.MaHD) AS SoHoaDon,
        CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
    FROM dbo.CHI_NHANH cn
    LEFT JOIN dbo.HOA_DON hd
        ON  hd.MaCN = cn.MaCN
        AND hd.TrangThai = N'Đã thanh toán'
        AND hd.NgayThanhToan >= @tuNgay
        AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
    GROUP BY cn.MaCN, cn.TenCN
)
SELECT
    MaCN,
    TenCN,
    SoHoaDon,
    DoanhThu,
    CAST(
        ISNULL(
            ROUND(DoanhThu * 100.0 / NULLIF(SUM(DoanhThu) OVER (), 0), 2),
            0
        ) AS DECIMAL(5, 2)
    ) AS TyTrong,
    CAST(RANK() OVER (ORDER BY DoanhThu DESC) AS INT) AS Hang
FROM DoanhThuCN
ORDER BY Hang ASC, MaCN ASC;

-- ============================================================================
-- 3. KIỂM CHỨNG KHỚP SỐ LIỆU (Kỳ vọng ChenhLech = 0 ở mọi dòng)
-- ============================================================================
WITH F30_Ky AS (
    SELECT
        COUNT(hd.MaHD) AS SoHoaDon,
        CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
    FROM dbo.HOA_DON hd
    WHERE hd.MaCN = @MaCN
      AND hd.TrangThai = N'Đã thanh toán'
      AND hd.NgayThanhToan >= @tuNgay
      AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
),
F30_HTTT AS (
    SELECT
        ISNULL(SUM(SoHoaDon), 0) AS SoHoaDon,
        CAST(ISNULL(SUM(DoanhThu), 0) AS DECIMAL(18, 2)) AS DoanhThu
    FROM (
        SELECT COUNT(hd.MaHD) AS SoHoaDon, SUM(hd.TongThanhToan) AS DoanhThu
        FROM dbo.HOA_DON hd
        WHERE hd.MaCN = @MaCN
          AND hd.TrangThai = N'Đã thanh toán'
          AND hd.NgayThanhToan >= @tuNgay
          AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
        GROUP BY hd.HinhThucThanhToan
    ) t
),
F31_ToanChuoi AS (
    SELECT
        cn.MaCN,
        COUNT(hd.MaHD) AS SoHoaDon,
        CAST(ISNULL(SUM(hd.TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
    FROM dbo.CHI_NHANH cn
    LEFT JOIN dbo.HOA_DON hd
        ON  hd.MaCN = cn.MaCN
        AND hd.TrangThai = N'Đã thanh toán'
        AND hd.NgayThanhToan >= @tuNgay
        AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
    GROUP BY cn.MaCN
),
TrucTiep_HoaDon AS (
    SELECT
        COUNT(MaHD) AS SoHoaDon,
        CAST(ISNULL(SUM(TongThanhToan), 0) AS DECIMAL(18, 2)) AS DoanhThu
    FROM dbo.HOA_DON
    WHERE TrangThai = N'Đã thanh toán'
      AND NgayThanhToan >= @tuNgay
      AND NgayThanhToan < DATEADD(DAY, 1, @denNgay)
)
SELECT
    N'F30 (theoKy) vs F31 [1 chi nhánh]' AS HangMuc,
    (SELECT SoHoaDon FROM F30_Ky) AS SoHD_A,
    ISNULL((SELECT SoHoaDon FROM F31_ToanChuoi WHERE MaCN = @MaCN), 0) AS SoHD_B,
    (SELECT DoanhThu FROM F30_Ky) AS DoanhThu_A,
    ISNULL((SELECT DoanhThu FROM F31_ToanChuoi WHERE MaCN = @MaCN), 0) AS DoanhThu_B,
    (SELECT DoanhThu FROM F30_Ky) - ISNULL((SELECT DoanhThu FROM F31_ToanChuoi WHERE MaCN = @MaCN), 0) AS ChenhLech
UNION ALL
SELECT
    N'F30 (theoKy) vs F30 (theoHinhThuc)' AS HangMuc,
    (SELECT SoHoaDon FROM F30_Ky),
    (SELECT SoHoaDon FROM F30_HTTT),
    (SELECT DoanhThu FROM F30_Ky),
    (SELECT DoanhThu FROM F30_HTTT),
    (SELECT DoanhThu FROM F30_Ky) - (SELECT DoanhThu FROM F30_HTTT)
UNION ALL
SELECT
    N'Tổng F31 toàn chuỗi vs SUM trực tiếp HOA_DON' AS HangMuc,
    ISNULL((SELECT SUM(SoHoaDon) FROM F31_ToanChuoi), 0),
    (SELECT SoHoaDon FROM TrucTiep_HoaDon),
    CAST(ISNULL((SELECT SUM(DoanhThu) FROM F31_ToanChuoi), 0) AS DECIMAL(18, 2)),
    (SELECT DoanhThu FROM TrucTiep_HoaDon),
    CAST(ISNULL((SELECT SUM(DoanhThu) FROM F31_ToanChuoi), 0) AS DECIMAL(18, 2)) - (SELECT DoanhThu FROM TrucTiep_HoaDon);

-- ============================================================================
-- 4. KIỂM CHỨNG HÓA ĐƠN LOẠI TRỪ ('Chờ thanh toán', 'Đã hủy' KHÔNG được cộng)
-- ============================================================================
SELECT
    TrangThai,
    COUNT(MaHD) AS SoHoaDonBiLoaiTru,
    CAST(ISNULL(SUM(TongThanhToan), 0) AS DECIMAL(18, 2)) AS TongTienKhongTinhVaoDoanhThu
FROM dbo.HOA_DON
WHERE TrangThai IN (N'Chờ thanh toán', N'Đã hủy')
  AND NgayLap >= @tuNgay
  AND NgayLap < DATEADD(DAY, 1, @denNgay)
GROUP BY TrangThai;
