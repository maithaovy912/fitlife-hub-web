# Kiểm thử API trên bản sao demo

Ba khối này dùng **bảng và thủ tục thật**. Chỉ chạy từng khối trong SSMS trên một instance thử nghiệm đã nạp dữ liệu theo [README](../README.md). Kiểm tra đích của lệnh `USE FitLifeHub` ở đầu mỗi khối. Khối 1 và 3 ghi hoặc xóa dữ liệu. Sao lưu trước khi chạy và khôi phục bản sao nếu cần trả về trạng thái ban đầu.

## Khối 1. Tạo dữ liệu cho Postman

Chạy riêng khối này trước khi kiểm thử GroupX, POS và lịch PT. Chép các giá trị `maLHHuyDung24h`, `maLHHuyThieu1s`, `maLHHoanThanh` và `maLHDanhGia` vào biến của collection. Lịch hủy hợp lệ được đặt trước 24 giờ 10 phút. Ca còn 23 giờ 30 phút phải bị từ chối.

```sql
USE FitLifeHub;
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Now          DATETIME2(0) = CAST(SYSDATETIME() AS DATETIME2(0));
DECLARE @MocHuyDemo   DATETIME2(0) = DATEADD(MINUTE, 1450, @Now); -- +24h10p (đủ thời gian quay đến phút 1:50-3:00)
DECLARE @MocQuaHan    DATETIME2(0) = DATEADD(MINUTE, 1410, @Now); -- +23h30p (< 24h -> SP 50184)
DECLARE @MocHoanThanh DATETIME2(0) = DATEADD(HOUR, -3, @Now);     -- -3h (đã quá 60 phút -> sẵn sàng F19/F20)
DECLARE @MaLHDu24h INT, @MaLHThieu1s INT, @MaLHHoanThanh INT;

BEGIN TRY
    BEGIN TRAN;

    -- 1. Sản phẩm giá lẻ 12.345đ để test làm tròn 2 chữ số thập phân (12.345 * (1 - 0.1234) = 10.821,63)
    IF NOT EXISTS (SELECT 1 FROM dbo.SAN_PHAM WHERE MaSP = 'SP_12345')
        INSERT INTO dbo.SAN_PHAM (MaSP, TenSP, LoaiSP, GiaBan)
        VALUES ('SP_12345', N'Nước điện giải QA-02 (Giá lẻ 12.345đ)', N'Thực phẩm bổ sung', 12345);

    IF NOT EXISTS (SELECT 1 FROM dbo.TON_KHO WHERE MaCN = 'CN01' AND MaSP = 'SP_12345')
        INSERT INTO dbo.TON_KHO (MaCN, MaSP, SoLuongTon, SoLuongToiThieu, SoLuongToiDa, TrangThai)
        VALUES ('CN01', 'SP_12345', 50, 10, 200, N'Đang bán');
    ELSE
        UPDATE dbo.TON_KHO SET SoLuongTon = 50, TrangThai = N'Đang bán'
        WHERE MaCN = 'CN01' AND MaSP = 'SP_12345';

    -- 2. Hội viên demo GroupX còn hạn (HV_DEMO_GX, 10 ký tự) và GroupX hết hạn (HV_GX_EXP, 9 ký tự)
    IF NOT EXISTS (SELECT 1 FROM dbo.HOI_VIEN WHERE MaHV = 'HV_DEMO_GX')
        INSERT INTO dbo.HOI_VIEN (MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi)
        VALUES ('HV_DEMO_GX', N'Lê Minh GroupX Còn Hạn', '0988000101', 'demo.gx.ok@fitlife.vn',
                '079095000101', N'Nam', '1995-05-10', N'Quận 1, TP.HCM');

    IF NOT EXISTS (SELECT 1 FROM dbo.HOI_VIEN WHERE MaHV = 'HV_GX_EXP')
        INSERT INTO dbo.HOI_VIEN (MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi)
        VALUES ('HV_GX_EXP', N'Trần Lan GroupX Hết Hạn', '0988000102', 'demo.gx.exp@fitlife.vn',
                '079096000102', N'Nữ', '1996-08-20', N'Quận 1, TP.HCM');

    -- Hóa đơn & đăng ký gói GroupX (G06) còn hạn cho HV_DEMO_GX
    IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON WHERE MaHD = 'HD_DEMO_GX_OK')
    BEGIN
        INSERT INTO dbo.HOA_DON (MaHD, MaCN, NgayLap, MaHV, MaNVLap, TyLeGiamGia, TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai)
        VALUES ('HD_DEMO_GX_OK', 'CN01', @Now, 'HV_DEMO_GX', 'NV0001', 0, 2400000.00, N'VNPay', @Now, N'Đã thanh toán');
        INSERT INTO dbo.DANG_KY_GOI (MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai)
        VALUES ('HD_DEMO_GX_OK', 1, 'G06', CAST(GETDATE() AS DATE), DATEADD(MONTH, 6, CAST(GETDATE() AS DATE)), NULL, 0, 2400000, N'Đang hiệu lực');
    END;

    -- Hóa đơn & đăng ký gói GroupX (G06) hết hạn cho HV_GX_EXP
    IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON WHERE MaHD = 'HD_DEMO_GX_EXP')
    BEGIN
        INSERT INTO dbo.HOA_DON (MaHD, MaCN, NgayLap, MaHV, MaNVLap, TyLeGiamGia, TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai)
        VALUES ('HD_DEMO_GX_EXP', 'CN01', DATEADD(MONTH, -7, @Now), 'HV_GX_EXP', 'NV0001', 0, 2400000.00, N'Tiền mặt', DATEADD(MONTH, -7, @Now), N'Đã thanh toán');
        INSERT INTO dbo.DANG_KY_GOI (MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai)
        VALUES ('HD_DEMO_GX_EXP', 1, 'G06', DATEADD(MONTH, -7, CAST(GETDATE() AS DATE)), DATEADD(DAY, -10, CAST(GETDATE() AS DATE)), NULL, 0, 2400000, N'Hết hạn');
    END;

    -- 3. Hóa đơn & gói PT demo riêng (HD_DEMO_PT) để tái tạo sạch 3 lịch PT mỗi lần chạy (không sinh trùng)
    IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON WHERE MaHD = 'HD_DEMO_PT')
    BEGIN
        INSERT INTO dbo.HOA_DON (MaHD, MaCN, NgayLap, MaHV, MaNVLap, TyLeGiamGia, TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai)
        VALUES ('HD_DEMO_PT', 'CN01', @Now, 'HV_DEMO_GX', 'NV0001', 0, 6000000.00, N'VNPay', @Now, N'Đã thanh toán');
        INSERT INTO dbo.DANG_KY_GOI (MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai)
        VALUES ('HD_DEMO_PT', 1, 'G07', CAST(GETDATE() AS DATE), DATEADD(MONTH, 3, CAST(GETDATE() AS DATE)), 5, 0, 6000000, N'Đang hiệu lực');
    END
    ELSE
        UPDATE dbo.DANG_KY_GOI SET SoBuoiPTConLai = 5, TrangThai = N'Đang hiệu lực'
        WHERE MaHD = 'HD_DEMO_PT' AND STT = 1;

    -- Xóa bộ lịch PT demo cũ (nếu chạy lại script) trước khi tạo bộ mới sạch sẽ
    DELETE FROM dbo.LICH_HEN_PT WHERE MaHD = 'HD_DEMO_PT';

    INSERT INTO dbo.LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai)
    VALUES ('HD_DEMO_PT', 1, 'CN01', 'NV0017', @MocHuyDemo, N'Đã đặt');
    SET @MaLHDu24h = SCOPE_IDENTITY();

    INSERT INTO dbo.LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai)
    VALUES ('HD_DEMO_PT', 1, 'CN01', 'NV0017', @MocQuaHan, N'Đã đặt');
    SET @MaLHThieu1s = SCOPE_IDENTITY();

    INSERT INTO dbo.LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai)
    VALUES ('HD_DEMO_PT', 1, 'CN01', 'NV0017', @MocHoanThanh, N'Đã đặt');
    SET @MaLHHoanThanh = SCOPE_IDENTITY();

    COMMIT;

    -- In đủ 4 biến để dán vào Postman Collection Variables
    SELECT @MaLHDu24h     AS maLHHuyDung24h,  @MocHuyDemo   AS NgayGioTap_Du24h10p,
           @MaLHThieu1s   AS maLHHuyThieu1s,  @MocQuaHan    AS NgayGioTap_QuaHan,
           @MaLHHoanThanh AS maLHHoanThanh,   @MaLHHoanThanh AS maLHDanhGia,
           @MocHoanThanh  AS NgayGioTap_HoanThanh;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK;
    THROW;
END CATCH;
```

## Khối 2. Kiểm tra mốc hủy PT

Sau khối 1, chạy riêng hai trường hợp trong cùng khối bên dưới. Mốc đủ 24 giờ cho phép hủy. Thiếu một giây phải trả mã 50184. Các giao dịch thử được rollback.

```sql
USE FitLifeHub;
SET NOCOUNT ON;
SET XACT_ABORT ON;

-- (2a) ĐÚNG MỐC 24:00:00 (+86400 giây): chờ đầu giây (<500ms) để @Now trong SP trùng đúng giây với @NowExact
--      Kỳ vọng: @Now <= DATEADD(HOUR, -24, @NgayGioTap) -> TrangThai = N'Hủy', HoanBuoi = 1
WHILE DATEPART(MILLISECOND, SYSDATETIME()) >= 500
    WAITFOR DELAY '00:00:00.050';

BEGIN TRAN;
    DECLARE @NowExact DATETIME2(0) = CAST(SYSDATETIME() AS DATETIME2(0));
    DECLARE @LH_Exact INT, @TT_Exact NVARCHAR(50), @HB_Exact BIT;
    INSERT INTO dbo.LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai)
    VALUES ('HD0000100001', 1, 'CN01', 'NV0017', DATEADD(SECOND, 86400, @NowExact), N'Đã đặt');
    SET @LH_Exact = SCOPE_IDENTITY();
    EXEC dbo.SP_LICHHEN_HuyLich @MaLH = @LH_Exact, @TrangThai = @TT_Exact OUTPUT, @HoanBuoi = @HB_Exact OUTPUT;
    SELECT 'DUNG_24_00_00' AS CaTest, @LH_Exact AS MaLH, @TT_Exact AS TrangThai, @HB_Exact AS HoanBuoi;
ROLLBACK;

-- (2b) THIẾU ĐÚNG 1 GIÂY 23:59:59 (+86399 giây): kỳ vọng THROW 50184, lịch giữ 'Đã đặt'
BEGIN TRY
    BEGIN TRAN;
        DECLARE @NowLate DATETIME2(0) = CAST(SYSDATETIME() AS DATETIME2(0));
        DECLARE @LH_Late INT, @TT_Late NVARCHAR(50), @HB_Late BIT;
        INSERT INTO dbo.LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai)
        VALUES ('HD0000100001', 1, 'CN01', 'NV0017', DATEADD(SECOND, 86399, @NowLate), N'Đã đặt');
        SET @LH_Late = SCOPE_IDENTITY();
        EXEC dbo.SP_LICHHEN_HuyLich @MaLH = @LH_Late, @TrangThai = @TT_Late OUTPUT, @HoanBuoi = @HB_Late OUTPUT;
    ROLLBACK;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK;
    SELECT 'THIEU_1_GIAY_23_59_59' AS CaTest, ERROR_NUMBER() AS MaLoi, ERROR_MESSAGE() AS ThongBao; -- Kỳ vọng 50184
END CATCH;
```

## Khối 3. Dọn dữ liệu thử

**Chỉ chạy sau khi kiểm tra danh sách hóa đơn sẽ bị xóa.** Khối này bao gồm mọi hóa đơn chứa SP_12345 và hai mã tùy chọn. Nó cũng điều chỉnh lại điểm tích lũy và chi tiêu. Khối này không khôi phục toàn bộ tồn kho hoặc các thay đổi khác của Postman.

```sql
USE FitLifeHub;
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @MaHDPosThu VARCHAR(15) = NULL; -- Tùy chọn: điền mã hóa đơn POS thử (vd: 'HD0000000000001') nếu không dùng SP_12345
DECLARE @MaHDChoTT  VARCHAR(15) = NULL; -- Tùy chọn: điền mã hóa đơn Chờ thanh toán tạo từ bước chuẩn bị F13/F14

BEGIN TRY
    BEGIN TRAN;

    -- Gom danh sách các hóa đơn thử cần dọn (mọi HĐ gắn SP_12345 + HĐ chỉ định thủ công + 3 HĐ demo cố định)
    DECLARE @DemoHD TABLE (MaHD VARCHAR(15) PRIMARY KEY);
    INSERT INTO @DemoHD (MaHD)
    SELECT DISTINCT MaHD FROM dbo.CT_HOA_DON_SP WHERE MaSP = 'SP_12345'
    UNION
    SELECT v.MaHD FROM (VALUES ('HD_DEMO_GX_OK'), ('HD_DEMO_GX_EXP'), ('HD_DEMO_PT'), (@MaHDPosThu), (@MaHDChoTT)) AS v(MaHD)
    WHERE v.MaHD IS NOT NULL;

    -- Hoàn tác phần TongChiTieu12T và DiemLoyalty mà trigger TG02 đã cộng cho hội viên thật (ngoài HV_DEMO_GX / HV_GX_EXP)
    ;WITH posPaid AS (
        SELECT hd.MaHV,
               SUM(hd.TongThanhToan) AS TongTien,
               SUM(CONVERT(BIGINT, FLOOR(hd.TongThanhToan / 100000))) AS TongDiem
        FROM dbo.HOA_DON hd
        JOIN @DemoHD d ON d.MaHD = hd.MaHD
        WHERE hd.TrangThai = N'Đã thanh toán'
          AND hd.MaHV NOT IN ('HV_DEMO_GX', 'HV_GX_EXP')
        GROUP BY hd.MaHV
    )
    UPDATE hv
    SET hv.TongChiTieu12T = CASE WHEN hv.TongChiTieu12T >= p.TongTien THEN hv.TongChiTieu12T - p.TongTien ELSE 0 END,
        hv.DiemLoyalty    = CASE WHEN hv.DiemLoyalty    >= p.TongDiem THEN hv.DiemLoyalty    - p.TongDiem ELSE 0 END
    FROM dbo.HOI_VIEN hv
    JOIN posPaid p ON p.MaHV = hv.MaHV;

    -- Xóa đúng thứ tự bảng phụ thuộc khóa ngoại trước khi xóa HOA_DON và SAN_PHAM (tránh lỗi FK_CTHD_SANPHAM)
    DECLARE @MinCI INT = ISNULL((SELECT MAX(MaCheckIn) - 10000 FROM dbo.CHECK_IN WITH (NOLOCK)), 0);
    DELETE FROM dbo.CHECK_IN      WHERE MaCheckIn >= @MinCI AND MaHV IN ('HV_DEMO_GX', 'HV_GX_EXP');
    DELETE FROM dbo.LICH_HEN_PT   WHERE MaHD IN (SELECT MaHD FROM @DemoHD);
    DELETE FROM dbo.DANG_KY_GOI   WHERE MaHD IN (SELECT MaHD FROM @DemoHD);
    DELETE FROM dbo.CT_HOA_DON_SP WHERE MaSP = 'SP_12345' OR MaHD IN (SELECT MaHD FROM @DemoHD);
    DELETE FROM dbo.HOA_DON       WHERE MaHD IN (SELECT MaHD FROM @DemoHD);
    DELETE FROM dbo.HOI_VIEN      WHERE MaHV IN ('HV_DEMO_GX', 'HV_GX_EXP');
    DELETE FROM dbo.TON_KHO       WHERE MaCN = 'CN01' AND MaSP = 'SP_12345';
    DELETE FROM dbo.SAN_PHAM      WHERE MaSP = 'SP_12345';

    COMMIT;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK;
    THROW;
END CATCH;
```
