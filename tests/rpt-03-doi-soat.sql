/*
 * RPT-03 · Script đối soát SQL trực tiếp cho F33 (Bán chạy), F34 (Tồn kho thấp), F35 (Hiệu suất HLV)
 * Chạy trên SQL Server (FitLifeHub hoặc FitLifeHub_Mock) để so khớp 1-1 với API:
 *   1. GET /api/reports/best-sellers?MaCN=CN01&tuNgay=2026-11-01&denNgay=2026-12-03&topN=10
 *   2. GET /api/reports/low-stock?MaCN=CN01
 *   3. GET /api/reports/trainer-performance?MaCN=CN01&tuNgay=2026-01-01&denNgay=2026-12-14
 */

DECLARE @MaCN    VARCHAR(10) = 'CN01';
DECLARE @tuNgay  DATE        = '2026-11-01';
DECLARE @denNgay DATE        = '2026-12-03';
DECLARE @topN    INT         = 10;

-- =============================================================================
-- 1. ĐỐI SOÁT F33: SẢN PHẨM & GÓI BÁN CHẠY
--    - Chỉ tính HOA_DON.TrangThai = N'Đã thanh toán', lọc theo NgayThanhToan
--    - ORDER BY số lượng giảm dần, làm tròn doanh thu DECIMAL(18, 2) (khớp FN_N2_TongHoaDon)
--    - Loại DANG_KY_GOI.TrangThai = N'Đã hủy'
-- =============================================================================

-- 1A. Top Sản phẩm tại @MaCN (so khớp trực tiếp với data.sanPham của API F33)
SELECT TOP (@topN)
    sp.MaSP,
    sp.TenSP,
    sp.LoaiSP,
    SUM(ct.SoLuong) AS SoLuongBan,
    CAST(
        ROUND(
            SUM(
                CAST(ct.SoLuong AS DECIMAL(18, 2))
                * CAST(ct.DonGia AS DECIMAL(18, 2))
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
ORDER BY SoLuongBan DESC, DoanhThuSauGiam DESC, sp.MaSP ASC;

-- 1B. Top Gói dịch vụ tại @MaCN (so khớp trực tiếp với data.goi của API F33)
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
ORDER BY SoLuotBan DESC, DoanhThuSauGiam DESC, g.MaGoi ASC;

-- 1C. Kiểm chứng hóa đơn chưa thanh toán / đã hủy bị loại khỏi F33
SELECT
    hd.TrangThai,
    COUNT(DISTINCT hd.MaHD) AS SoHoaDonBiLoai,
    ISNULL(SUM(ct.SoLuong), 0) AS TongSoLuongSPBiLoai
FROM dbo.HOA_DON hd
LEFT JOIN dbo.CT_HOA_DON_SP ct ON ct.MaHD = hd.MaHD
WHERE hd.MaCN = @MaCN
  AND hd.TrangThai IN (N'Chờ thanh toán', N'Đã hủy')
  AND hd.NgayLap >= @tuNgay
  AND hd.NgayLap < DATEADD(DAY, 1, @denNgay)
GROUP BY hd.TrangThai;

-- 1D. Kiểm chứng quy tắc làm tròn 2 chữ số thập phân (12.345đ giảm 12,34% = 10.821,63đ)
SELECT
    CAST(
        ROUND(
            CAST(1 AS DECIMAL(18, 2))
            * CAST(12345 AS DECIMAL(18, 2))
            * (CAST(1 AS DECIMAL(5, 4)) - CAST(0.1234 AS DECIMAL(5, 4))),
            2
        ) AS DECIMAL(18, 2)
    ) AS KetQuaLamTron2ChuSo;

-- =============================================================================
-- 2. ĐỐI SOÁT F34: TỒN KHO THẤP (ĐANG BÁN & SoLuongTon <= SoLuongToiThieu)
--    - Sản phẩm tồn 4 và tồn bằng ngưỡng 10 đều phải hiện
--    - Thiếu nhiều nhất lên đầu (ThieuHut DESC), không lẫn chi nhánh khác & 'Ngừng bán'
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
    (tk.SoLuongToiThieu - tk.SoLuongTon) AS ThieuHut
FROM dbo.TON_KHO tk
JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
JOIN dbo.CHI_NHANH cn ON cn.MaCN = tk.MaCN
WHERE tk.MaCN = @MaCN
  AND tk.TrangThai = N'Đang bán'
  AND tk.SoLuongTon <= tk.SoLuongToiThieu
ORDER BY ThieuHut DESC, tk.SoLuongTon ASC, tk.MaSP ASC;

-- Kiểm chứng sản phẩm 'Ngừng bán' toàn chuỗi (không được lọt vào F34)
SELECT
    tk.MaCN,
    tk.MaSP,
    sp.TenSP,
    tk.SoLuongTon,
    tk.SoLuongToiThieu,
    tk.TrangThai
FROM dbo.TON_KHO tk
JOIN dbo.SAN_PHAM sp ON sp.MaSP = tk.MaSP
WHERE tk.TrangThai = N'Ngừng bán'
  AND tk.SoLuongTon <= tk.SoLuongToiThieu
ORDER BY tk.MaCN, tk.MaSP;

-- =============================================================================
-- 3. ĐỐI SOÁT F35: HIỆU SUẤT HLV THEO CHI NHÁNH NƠI DẠY (LICH_HEN_PT.MaCN)
--    - Chỉ tính TrangThai = N'Đã hoàn thành' (loại 'Đã đặt', 'Hủy')
--    - SoBuoiHoanThanh = COUNT(*), SoLuotDanhGia = COUNT(DiemDanhGia)
--    - DiemDanhGiaTB = CAST(AVG(1.0 * DiemDanhGia) AS DECIMAL(3, 2))
--    - HLV đã điều chuyển vẫn tính đúng buổi ở chi nhánh cũ
-- =============================================================================
DECLARE @tuNgayPT  DATE = '2026-01-01';
DECLARE @denNgayPT DATE = '2026-12-14';

-- 3A. Bảng hiệu suất HLV tại @MaCN (so khớp trực tiếp với API F35)
SELECT
    lh.MaHLV,
    nv.HoTen,
    h.ChuyenMon,
    COUNT(*) AS SoBuoiHoanThanh,
    COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
    CAST(AVG(1.0 * lh.DiemDanhGia) AS DECIMAL(3, 2)) AS DiemDanhGiaTB
FROM dbo.LICH_HEN_PT lh
JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
WHERE lh.MaCN = @MaCN
  AND lh.TrangThai = N'Đã hoàn thành'
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
GROUP BY lh.MaHLV, nv.HoTen, h.ChuyenMon
ORDER BY SoBuoiHoanThanh DESC, DiemDanhGiaTB DESC, lh.MaHLV ASC;

-- 3B. Kiểm chứng số buổi 'Đã đặt' và 'Hủy' tại @MaCN không được tính vào F35
SELECT
    lh.TrangThai,
    COUNT(*) AS SoBuoi
FROM dbo.LICH_HEN_PT lh
WHERE lh.MaCN = @MaCN
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
GROUP BY lh.TrangThai;

-- 3C. Kiểm chứng HLV đã điều chuyển sang chi nhánh khác vẫn có mặt trong F35 tại chi nhánh cũ @MaCN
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
    COUNT(*) AS SoBuoiHoanThanh,
    COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
    CAST(AVG(1.0 * lh.DiemDanhGia) AS DECIMAL(3, 2)) AS DiemDanhGiaTB
FROM dbo.LICH_HEN_PT lh
JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
JOIN ChiNhanhHienTai cnht ON cnht.MaNV = h.MaNV
WHERE lh.MaCN = @MaCN
  AND lh.TrangThai = N'Đã hoàn thành'
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
  AND cnht.MaCNHienTai <> lh.MaCN
GROUP BY lh.MaHLV, nv.HoTen, lh.MaCN, cnht.MaCNHienTai
ORDER BY SoBuoiHoanThanh DESC, lh.MaHLV ASC;

-- 3D. Kiểm chứng HLV có buổi hoàn thành nhưng chưa có đánh giá (DiemDanhGiaTB IS NULL)
SELECT
    lh.MaHLV,
    nv.HoTen,
    lh.MaCN,
    COUNT(*) AS SoBuoiHoanThanh,
    COUNT(lh.DiemDanhGia) AS SoLuotDanhGia,
    CAST(AVG(1.0 * lh.DiemDanhGia) AS DECIMAL(3, 2)) AS DiemDanhGiaTB
FROM dbo.LICH_HEN_PT lh
JOIN dbo.HLV h ON h.MaNV = lh.MaHLV
JOIN dbo.NHAN_VIEN nv ON nv.MaNV = h.MaNV
WHERE lh.TrangThai = N'Đã hoàn thành'
  AND lh.NgayGioTap >= @tuNgayPT
  AND lh.NgayGioTap < DATEADD(DAY, 1, @denNgayPT)
GROUP BY lh.MaHLV, nv.HoTen, lh.MaCN
HAVING COUNT(lh.DiemDanhGia) = 0
ORDER BY lh.MaCN, lh.MaHLV;
