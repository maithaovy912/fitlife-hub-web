/* ============================================================================
   FitLife Hub - Đối soát Báo cáo Mật độ Check-in & Lấp đầy RPT-02 (F32)
   Mục đích:
     1. Đối chiếu 1 chi nhánh, 1 ngày: phân biệt rõ 2 số đo theo từng khung giờ
        nằm trong GioMo..GioDong:
        - SoLuotVao: đếm CHECK_IN theo DATEPART(HOUR, ThoiGianVao) trong ngày.
        - KhachCoMat: đếm DISTINCT MaHV có mặt trong [TuGio, DenGio) với điều kiện
          ThoiGianVao >= DauNgay AND ThoiGianVao < DenGio
          AND (ThoiGianRa IS NULL OR ThoiGianRa > TuGio).
        - TyLeLapDay = KhachCoMat * 100.0 / SucChuaToiDa.
     2. Kiểm chứng tổng SoLuotVao các khung giờ = tổng lượt check-in trong ngày
        của chi nhánh (khi không lọc khungGio).
     3. Kiểm chứng ca biên (mô phỏng độc lập không ghi bảng thật):
        - Khách vào 16:50, ra 18:10 -> có mặt ở 16h, 17h, 18h nhưng chỉ 1 lượt vào ở 16h.
        - Khách vào ngày hôm trước có ThoiGianRa IS NULL -> KHÔNG bị tính tràn sang ngày hôm sau.
   ============================================================================ */

-- USE FitLifeHub;
-- GO

DECLARE @MaCN VARCHAR(10) = 'CN01';
DECLARE @Ngay DATE        = '2026-12-10';

-- ============================================================================
-- 1. ĐỐI CHIẾU 1 CHI NHÁNH, 1 NGÀY THEO TỪNG KHUNG GIỜ (KHỚP API F32)
-- ============================================================================
WITH ChiNhanhInfo AS (
    SELECT
        MaCN,
        TenCN,
        SucChuaToiDa,
        DATEPART(HOUR, GioMo) AS GioMoInt,
        CASE
            WHEN DATEPART(MINUTE, GioDong) = 0 AND DATEPART(SECOND, GioDong) = 0
            THEN DATEPART(HOUR, GioDong) - 1
            ELSE DATEPART(HOUR, GioDong)
        END AS GioDongInt
    FROM dbo.CHI_NHANH
    WHERE MaCN = @MaCN
),
DanhSachGio AS (
    SELECT GioMoInt AS Gio, GioDongInt, SucChuaToiDa
    FROM ChiNhanhInfo
    UNION ALL
    SELECT Gio + 1, GioDongInt, SucChuaToiDa
    FROM DanhSachGio
    WHERE Gio < GioDongInt
),
KhungNgay AS (
    SELECT
        CAST(@Ngay AS DATETIME2(0)) AS DauNgay,
        Gio,
        SucChuaToiDa,
        DATEADD(HOUR, Gio, CAST(@Ngay AS DATETIME2(0))) AS TuGio,
        DATEADD(HOUR, Gio + 1, CAST(@Ngay AS DATETIME2(0))) AS DenGio
    FROM DanhSachGio
),
CheckInNgay AS (
    SELECT MaCheckIn, MaHV, ThoiGianVao, ThoiGianRa
    FROM dbo.CHECK_IN
    WHERE MaCN = @MaCN
      AND ThoiGianVao >= @Ngay
      AND ThoiGianVao < DATEADD(DAY, 1, @Ngay)
)
SELECT
    RIGHT('0' + CAST(k.Gio AS VARCHAR(2)), 2) + ':00-' + RIGHT('0' + CAST(k.Gio + 1 AS VARCHAR(2)), 2) + ':00' AS KhungGio,
    k.SucChuaToiDa,
    SUM(
        CASE
            WHEN ci.MaCheckIn IS NOT NULL AND DATEPART(HOUR, ci.ThoiGianVao) = k.Gio
            THEN 1 ELSE 0
        END
    ) AS SoLuotVao,
    COUNT(DISTINCT ci.MaHV) AS KhachCoMat,
    CAST(
        ISNULL(ROUND(COUNT(DISTINCT ci.MaHV) * 100.0 / NULLIF(k.SucChuaToiDa, 0), 2), 0)
        AS DECIMAL(6, 2)
    ) AS TyLeLapDay
FROM KhungNgay k
LEFT JOIN CheckInNgay ci
    ON  ci.ThoiGianVao >= k.DauNgay
    AND ci.ThoiGianVao < k.DenGio
    AND (ci.ThoiGianRa IS NULL OR ci.ThoiGianRa > k.TuGio)
GROUP BY k.Gio, k.SucChuaToiDa
ORDER BY k.Gio ASC
OPTION (MAXRECURSION 30);

-- ============================================================================
-- 2. ĐỐI SOÁT TỔNG LƯỢT VÀO TRONG NGÀY (TRỰC TIẾP TRÊN dbo.CHECK_IN)
-- ============================================================================
SELECT
    @MaCN AS MaCN,
    CONVERT(VARCHAR(10), @Ngay, 23) AS NgayDoiSoat,
    COUNT(MaCheckIn) AS TongLuotVaoTrucTiep,
    COUNT(DISTINCT MaHV) AS SoHoiVienDuyNhat,
    SUM(CASE WHEN ThoiGianRa IS NULL THEN 1 ELSE 0 END) AS SoLuotChuaQuetRa
FROM dbo.CHECK_IN
WHERE MaCN = @MaCN
  AND ThoiGianVao >= @Ngay
  AND ThoiGianVao < DATEADD(DAY, 1, @Ngay);

-- ============================================================================
-- 3. KIỂM CHỨNG CA BIÊN (VÀO 16:50 - RA 18:10 & LƯỢT NULL NGÀY CŨ)
-- Kỳ vọng trên ngày 2026-12-10:
--   15:00-16:00 -> SoLuotVao = 0, KhachCoMat = 0
--   16:00-17:00 -> SoLuotVao = 1, KhachCoMat = 1
--   17:00-18:00 -> SoLuotVao = 0, KhachCoMat = 1
--   18:00-19:00 -> SoLuotVao = 0, KhachCoMat = 1
--   19:00-20:00 -> SoLuotVao = 0, KhachCoMat = 0
--   (Lượt vào 2026-12-09 20:00 ThoiGianRa NULL không được tính sang 2026-12-10)
-- ============================================================================
DECLARE @MocBien TABLE (
    MaCheckIn   BIGINT,
    MaHV        VARCHAR(10),
    ThoiGianVao DATETIME2(0),
    ThoiGianRa  DATETIME2(0)
);
INSERT INTO @MocBien (MaCheckIn, MaHV, ThoiGianVao, ThoiGianRa) VALUES
    (1, 'HV_BIEN_1', '2026-12-10T16:50:00', '2026-12-10T18:10:00'),
    (2, 'HV_CU_NULL','2026-12-09T20:00:00', NULL);

WITH KhungBien AS (
    SELECT v.Gio,
           CAST('2026-12-10' AS DATETIME2(0)) AS DauNgay,
           DATEADD(HOUR, v.Gio, CAST('2026-12-10' AS DATETIME2(0))) AS TuGio,
           DATEADD(HOUR, v.Gio + 1, CAST('2026-12-10' AS DATETIME2(0))) AS DenGio
    FROM (VALUES (15), (16), (17), (18), (19)) v(Gio)
)
SELECT
    RIGHT('0' + CAST(k.Gio AS VARCHAR(2)), 2) + ':00-' + RIGHT('0' + CAST(k.Gio + 1 AS VARCHAR(2)), 2) + ':00' AS KhungGio,
    SUM(CASE WHEN m.MaCheckIn IS NOT NULL AND DATEPART(HOUR, m.ThoiGianVao) = k.Gio THEN 1 ELSE 0 END) AS SoLuotVao,
    COUNT(DISTINCT m.MaHV) AS KhachCoMat
FROM KhungBien k
LEFT JOIN @MocBien m
    ON  m.ThoiGianVao >= k.DauNgay
    AND m.ThoiGianVao < k.DenGio
    AND (m.ThoiGianRa IS NULL OR m.ThoiGianRa > k.TuGio)
GROUP BY k.Gio
ORDER BY k.Gio ASC;
