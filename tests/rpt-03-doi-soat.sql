/*
 * RPT-03 · Script đối soát báo cáo F33 (Bán chạy), F34 (Tồn kho thấp), F35 (Hiệu suất HLV)
 * Chạy trực tiếp trên SQL Server (FitLifeHub hoặc FitLifeHub_Mock) để đối chiếu với API:
 *   1. GET /api/reports/best-sellers?MaCN=CN01&tuNgay=2026-11-01&denNgay=2026-12-03&topN=10
 *   2. GET /api/reports/low-stock?MaCN=CN01
 *   3. GET /api/reports/trainer-performance?MaCN=CN01&tuNgay=2026-01-01&denNgay=2026-12-14
 */

DECLARE @MaCN    VARCHAR(10) = 'CN01';
DECLARE @tuNgay  DATE        = '2026-11-01';
DECLARE @denNgay DATE        = '2026-12-03';
DECLARE @topN    INT         = 10;

-- =============================================================================
-- 1. ĐỐI SOÁT F33: TOP SẢN PHẨM & GÓI BÁN CHẠY (CHI NHÁNH & TOÀN CHUỖI)
--    - Chỉ tính HOA_DON.TrangThai = N'Đã thanh toán', lọc theo NgayThanhToan
--    - DoanhThuSauGiam = DonGia (* SoLuong) * (1 - HOA_DON.TyLeGiamGia)
--    - Loại DANG_KY_GOI.TrangThai = N'Đã hủy'
-- =============================================================================

-- 1A. Top sản phẩm tại @MaCN
SELECT TOP (@topN)
    sp.MaSP,
    sp.TenSP,
    sp.LoaiSP,
    SUM(ct.SoLuong) AS SoLuongBan,
    CAST(
        ROUND(
            SUM(
                CAST(ct.DonGia AS DECIMAL(18, 2))
                * CAST(ct.SoLuong AS DECIMAL(18, 2))
                * (CAST(1 AS DECIMAL(5, 4)) - hd.TyLeGiamGia)
            ),
            2
        ) AS DECIMAL(18, 2)
    ) AS DoanhThuSauGiam
FROM dbo.HOA_DON hd
JOIN dbo.CT_HOA_DON_SP ct ON ct.MaHD = hd.MaHD
JOIN dbo.SAN_PHAM sp ON sp.MaSP = ct.MaSP
WHERE hd.TrangThai = N'Đã thanh toán'
  AND hd.NgayThanhToan >= @tuNgay
  AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
  AND hd.MaCN = @MaCN
GROUP BY sp.MaSP, sp.TenSP, sp.LoaiSP
ORDER BY DoanhThuSauGiam DESC, SoLuongBan DESC, sp.MaSP ASC;

-- 1B. Top gói dịch vụ tại @MaCN (loại DANG_KY_GOI.TrangThai = N'Đã hủy')
SELECT TOP (@topN)
    g.MaGoi,
    g.TenGoi,
    g.LoaiGoi,
    COUNT(*) AS SoLuotBan,
    CAST(
        ROUND(
            SUM(
                CAST(dk.DonGia AS DECIMAL(18, 2))
                * (CAST(1 AS DECIMAL(5, 4)) - hd.TyLeGiamGia)
            ),
            2
        ) AS DECIMAL(18, 2)
    ) AS DoanhThuSauGiam
FROM dbo.HOA_DON hd
JOIN dbo.DANG_KY_GOI dk ON dk.MaHD = hd.MaHD
JOIN dbo.GOI_DICH_VU g ON g.MaGoi = dk.MaGoi
WHERE hd.TrangThai = N'Đã thanh toán'
  AND hd.NgayThanhToan >= @tuNgay
  AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
  AND dk.TrangThai <> N'Đã hủy'
  AND hd.MaCN = @MaCN
GROUP BY g.MaGoi, g.TenGoi, g.LoaiGoi
ORDER BY DoanhThuSauGiam DESC, SoLuotBan DESC, g.MaGoi ASC;

-- 1C. Đối soát tổng doanh thu SP + Gói sau giảm vs tổng HOA_DON.TongThanhToan tại @MaCN
WITH TongSP AS (
    SELECT ISNULL(SUM(CAST(ct.DonGia AS DECIMAL(18, 2)) * CAST(ct.SoLuong AS DECIMAL(18, 2)) * (CAST(1 AS DECIMAL(5, 4)) - hd.TyLeGiamGia)), 0) AS DT_SP
    FROM dbo.HOA_DON hd
    JOIN dbo.CT_HOA_DON_SP ct ON ct.MaHD = hd.MaHD
    WHERE hd.TrangThai = N'Đã thanh toán'
      AND hd.NgayThanhToan >= @tuNgay
      AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
      AND hd.MaCN = @MaCN
),
TongGoi AS (
    SELECT ISNULL(SUM(CAST(dk.DonGia AS DECIMAL(18, 2)) * (CAST(1 AS DECIMAL(5, 4)) - hd.TyLeGiamGia)), 0) AS DT_Goi
    FROM dbo.HOA_DON hd
    JOIN dbo.DANG_KY_GOI dk ON dk.MaHD = hd.MaHD
    WHERE hd.TrangThai = N'Đã thanh toán'
      AND hd.NgayThanhToan >= @tuNgay
      AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
      AND dk.TrangThai <> N'Đã hủy'
      AND hd.MaCN = @MaCN
),
TongHD AS (
    SELECT ISNULL(SUM(hd.TongThanhToan), 0) AS DT_HoaDon
    FROM dbo.HOA_DON hd
    WHERE hd.TrangThai = N'Đã thanh toán'
      AND hd.NgayThanhToan >= @tuNgay
      AND hd.NgayThanhToan < DATEADD(DAY, 1, @denNgay)
      AND hd.MaCN = @MaCN
)
SELECT
    CAST(ROUND(sp.DT_SP, 2) AS DECIMAL(18, 2)) AS DoanhThuSP,
    CAST(ROUND(g.DT_Goi, 2) AS DECIMAL(18, 2)) AS DoanhThuGoi,
    CAST(ROUND(sp.DT_SP + g.DT_Goi, 2) AS DECIMAL(18, 2)) AS TongSPVaGoi,
    CAST(ROUND(hd.DT_HoaDon, 2) AS DECIMAL(18, 2)) AS TongHoaDon,
    CAST(ROUND((sp.DT_SP + g.DT_Goi) - hd.DT_HoaDon, 2) AS DECIMAL(18, 2)) AS ChenhLechLamTron
FROM TongSP sp
CROSS JOIN TongGoi g
CROSS JOIN TongHD hd;

-- =============================================================================
-- 2. ĐỐI SOÁT F34: TỒN KHO THẤP (ĐANG BÁN & SoLuongTon <= SoLuongToiThieu)
--    - Kiểm chứng ca biên: sản phẩm tồn 4 và tồn bằng 10 (ngưỡng 10) đều hiện
--    - Thiếu nhiều nhất lên đầu: (SoLuongToiThieu - SoLuongTon) DESC
-- =============================================================================
SELECT
    tk.MaCN,
    cn.TenCN,
    tk.MaSP,
    sp.TenSP,
    sp.LoaiSP,
    tk.SoLuongTon,
    tk.SoLuongToiThieu,
    tk.SoLuongToiDa,
    (tk.SoLuongToiThieu - tk.SoLuongTon) AS SoLuongThieu,
    tk.TrangThai,
    CONVERT(VARCHAR(10), tk.ThoiDiemCapNhat, 23) AS NgayCapNhat
FROM dbo.TON_KHO tk
JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
JOIN dbo.CHI_NHANH cn ON cn.MaCN = tk.MaCN
WHERE tk.TrangThai = N'Đang bán'
  AND tk.SoLuongTon <= tk.SoLuongToiThieu
  AND tk.MaCN = @MaCN
ORDER BY (tk.SoLuongToiThieu - tk.SoLuongTon) DESC, tk.SoLuongTon ASC, tk.MaSP ASC;

-- Kiểm chứng các sản phẩm 'Ngừng bán' dù SoLuongTon <= SoLuongToiThieu KHÔNG xuất hiện ở F34
SELECT COUNT(*) AS SoSanPhamNgungBanBiLoai
FROM dbo.TON_KHO
WHERE TrangThai = N'Ngừng bán'
  AND SoLuongTon <= SoLuongToiThieu
  AND MaCN = @MaCN;

-- =============================================================================
-- 3. ĐỐI SOÁT F35: HIỆU SUẤT HLV THEO CHI NHÁNH DẠY (LICH_HEN_PT.MaCN)
--    - Chỉ tính TrangThai = N'Đã hoàn thành'
--    - SoBuoi = COUNT(*), SoLuotDanhGia = COUNT(DiemDanhGia), DiemTB = AVG(1.0*DiemDanhGia)
--    - Kiểm chứng HLV đã điều chuyển sang chi nhánh khác vẫn tính đúng buổi ở chi nhánh cũ
-- =============================================================================
DECLARE @tuNgayPT  DATE = '2026-01-01';
DECLARE @denNgayPT DATE = '2026-12-14';

-- 3A. Bảng hiệu suất HLV tại @MaCN (so khớp trực tiếp với API F35)
SELECT
    lh.MaHLV,
    nv.HoTen,
    h.ChuyenMon,
    lh.MaCN,
    cn.TenCN,
    COUNT(*) AS SoBuoi,
    COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
    CAST(ROUND(AVG(1.0 * lh.DiemDanhGia), 2) AS DECIMAL(4, 2)) AS DiemTB
FROM dbo.LICH_HEN_PT lh
JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
JOIN dbo.CHI_NHANH cn ON cn.MaCN = lh.MaCN
WHERE lh.TrangThai = N'Đã hoàn thành'
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
  AND lh.MaCN = @MaCN
GROUP BY lh.MaHLV, nv.HoTen, h.ChuyenMon, lh.MaCN, cn.TenCN
ORDER BY SoBuoi DESC, DiemTB DESC, lh.MaHLV ASC;

-- 3B. Kiểm chứng ca điều chuyển: HLV có chi nhánh hiện tại <> chi nhánh nơi dạy @MaCN
WITH ChiNhanhHienTai AS (
    SELECT MaNV, MaCNMoi AS MaCNHienTai
    FROM dbo.LICH_SU_CONG_TAC
    WHERE NgayKetThuc IS NULL
)
SELECT
    lh.MaHLV,
    nv.HoTen,
    lh.MaCN AS MaCNDay,
    cnht.MaCNHienTai,
    COUNT(*) AS SoBuoiTaiChiNhanhCu,
    COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
    CAST(ROUND(AVG(1.0 * lh.DiemDanhGia), 2) AS DECIMAL(4, 2)) AS DiemTB
FROM dbo.LICH_HEN_PT lh
JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
JOIN ChiNhanhHienTai cnht ON cnht.MaNV = h.MaNV
WHERE lh.TrangThai = N'Đã hoàn thành'
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
  AND lh.MaCN = @MaCN
  AND cnht.MaCNHienTai <> lh.MaCN
GROUP BY lh.MaHLV, nv.HoTen, lh.MaCN, cnht.MaCNHienTai
ORDER BY SoBuoiTaiChiNhanhCu DESC, lh.MaHLV ASC;

-- 3C. Kiểm chứng ca chưa có đánh giá (DiemTB IS NULL -> UI hiển thị "Chưa có")
SELECT
    lh.MaHLV,
    nv.HoTen,
    lh.MaCN,
    COUNT(*) AS SoBuoi,
    COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
    AVG(1.0 * lh.DiemDanhGia) AS DiemTB
FROM dbo.LICH_HEN_PT lh
JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
WHERE lh.TrangThai = N'Đã hoàn thành'
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
GROUP BY lh.MaHLV, nv.HoTen, lh.MaCN
HAVING COUNT(lh.DiemDanhGia) = 0
ORDER BY lh.MaCN ASC, lh.MaHLV ASC;
