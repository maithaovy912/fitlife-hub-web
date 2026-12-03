/* ============================================================================
   FitLife Hub - Mock Stored Procedures (QA-01)
   Mục đích:
     - Cung cấp 13 Mock SP giả lập dữ liệu cố định cho giai đoạn phát triển API
       khi các SP thật trong DB FitLifeHub chưa hoàn thiện.
     - Không đọc/ghi bất kỳ bảng thật nào.
     - An toàn khi chạy lại nhiều lần (idempotent): chỉ tạo mock khi SP chưa
       tồn tại (KHÔNG dùng CREATE OR ALTER hay DROP để không ghi đè SP thật).
     - Mô phỏng lỗi nghiệp vụ bằng THROW >= 50000 để khớp errorHandler.js
       (SQL error number >= 50000 -> HTTP 400).

   Hướng dẫn chạy:
     - Mở SQL Server Management Studio (SSMS), chọn database FitLifeHub
       (hoặc bỏ comment dòng USE FitLifeHub bên dưới) rồi bấm Execute.

   BẢNG QUY ƯỚC GIÁ TRỊ ĐẦU VÀO MÔ PHỎNG LỖI (THROW 50000+ -> HTTP 400):
     50001 | sp_DieuChuyenNhanVien | @MaCNMoi IN ('CN_TRUNG', 'CN01')     -> Trùng chi nhánh hiện tại
     50002 | sp_DieuChuyenNhanVien | @NgayBatDau < '2020-01-01'           -> Ngày bắt đầu không hợp lệ
     50003 | sp_TinhHoaHong        | @MaNV = 'NV_DA_TINH' hoặc (12/2025)  -> Hoa hồng tháng này đã được tính
     50004 | sp_TinhHoaHong        | @Thang NOT BETWEEN 1 AND 12          -> Tháng không hợp lệ
     50005 | sp_DuyetHoaHong       | @MaNV = 'NV_DA_DUYET' hoặc (11/2025) -> Hoa hồng đã được duyệt
     50006 | sp_DangKyGoi / GiaHan | @MaGoi = 'GOI_404' hoặc NULL         -> Gói tập không tồn tại
     50007 | sp_GiaHanGoi          | @MaHV = 'HV_KHONG_GOI' hoặc          -> Không có gói cùng loại để gia hạn
                                     @MaGoi = 'GOI_KHONG_CUNG_LOAI'
     50008 | sp_DatLichPT          | @MaHLV = 'HLV_TRUNG' hoặc            -> HLV bị trùng lịch khung giờ này
                                     giờ tập = '18:00'
     50009 | sp_DatLichPT          | @MaHD = 'HD_HET_BUOI' hoặc @STT = 99 -> Hết số buổi PT còn lại
     50010 | sp_HuyLichPT          | @MaLH IN ('LH_DA_HUY',               -> Trạng thái lịch không hợp lệ để hủy
                                     'LH_DA_HOAN_THANH')
     50011 | sp_HuyLichPT          | @MaLH = 'LH_QUA_HAN'                 -> Quá thời hạn hủy lịch
     50012 | sp_HoanThanhBuoiPT    | @MaLH IN ('LH_DA_HUY',               -> Trạng thái lịch không hợp lệ để hoàn thành
                                     'LH_DA_HOAN_THANH')
     50013 | sp_CheckIn            | @MaHV = 'HV_HET_HAN'                 -> Gói tập đã hết hạn
     50014 | sp_CheckIn            | @MaHV = 'HV_PASSBACK'                -> Anti-passback: đã check-in chưa check-out
     50015 | sp_CheckOut           | @MaHV = 'HV_CHUA_VAO'                -> Chưa check-in trước đó
     50016 | sp_GiamSatCoMat /     | @MaCN = 'CN_404' hoặc NULL           -> Chi nhánh không tồn tại
             sp_LapHoaDon
     50017 | sp_LapHoaDon /        | @SanPham chứa 'SP_HET_KHO' /         -> Không đủ tồn kho tại chi nhánh
             sp_ThanhToanHoaDon      '"SoLuong":999' hoặc @MaHD = 'HD_HET_KHO'
     50018 | sp_LapHoaDon          | @SanPham hoặc @Goi không phải JSON   -> Dữ liệu JSON không hợp lệ
     50019 | sp_ThanhToanHoaDon    | @MaHD = 'HD_DA_TT'                   -> Hóa đơn đã được thanh toán
   ============================================================================ */

-- USE FitLifeHub;
-- GO

/* ============================================================================
   1. F04 - sp_DieuChuyenNhanVien
   Input : @MaNV, @MaCNMoi, @NgayBatDau
   Output: MaNV, NgayBatDau, NgayKetThuc, MaCNCu, MaCNMoi
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_DieuChuyenNhanVien', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_DieuChuyenNhanVien
        @MaNV NVARCHAR(20),
        @MaCNMoi NVARCHAR(20),
        @NgayBatDau DATE
    AS
    BEGIN
        SET NOCOUNT ON;

        DECLARE @MaCNCu NVARCHAR(20) = N''CN01'';

        IF @MaCNMoi IS NULL OR @MaCNMoi = N''CN_TRUNG'' OR @MaCNMoi = @MaCNCu
        BEGIN
            ;THROW 50001, N''Chi nhánh mới trùng với chi nhánh hiện tại của nhân viên.'', 1;
        END

        IF @NgayBatDau IS NULL OR @NgayBatDau < ''2020-01-01''
        BEGIN
            ;THROW 50002, N''Ngày bắt đầu điều chuyển không hợp lệ (nhỏ hơn ngày điều chuyển trước).'', 1;
        END

        SELECT
            @MaNV AS MaNV,
            @NgayBatDau AS NgayBatDau,
            CAST(NULL AS DATE) AS NgayKetThuc,
            @MaCNCu AS MaCNCu,
            @MaCNMoi AS MaCNMoi;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_DieuChuyenNhanVien';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_DieuChuyenNhanVien đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   2. F06 - sp_TinhHoaHong
   Input : @MaNV, @Thang, @Nam
   Output: MaNV, Thang, Nam, SoBuoi, TongTien, TrangThaiDuyet
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_TinhHoaHong', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_TinhHoaHong
        @MaNV NVARCHAR(20),
        @Thang INT,
        @Nam INT
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @Thang IS NULL OR @Thang < 1 OR @Thang > 12
        BEGIN
            ;THROW 50004, N''Tháng tính hoa hồng phải nằm trong khoảng 1 đến 12.'', 1;
        END

        IF @MaNV = N''NV_DA_TINH'' OR (@Thang = 12 AND @Nam = 2025)
        BEGIN
            ;THROW 50003, N''Hoa hồng của nhân viên trong kỳ này đã được tính trước đó.'', 1;
        END

        SELECT
            @MaNV AS MaNV,
            @Thang AS Thang,
            @Nam AS Nam,
            CAST(12 AS INT) AS SoBuoi,
            CAST(2400000.00 AS DECIMAL(18, 2)) AS TongTien,
            N''Chờ duyệt'' AS TrangThaiDuyet;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_TinhHoaHong';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_TinhHoaHong đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   3. F06 - sp_DuyetHoaHong
   Input : @MaNV, @Thang, @Nam, @MaQLDuyet
   Output: TrangThaiDuyet, MaQLDuyet
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_DuyetHoaHong', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_DuyetHoaHong
        @MaNV NVARCHAR(20),
        @Thang INT,
        @Nam INT,
        @MaQLDuyet NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaNV = N''NV_DA_DUYET'' OR (@Thang = 11 AND @Nam = 2025)
        BEGIN
            ;THROW 50005, N''Bảng hoa hồng kỳ này đã được duyệt trước đó.'', 1;
        END

        SELECT
            N''Đã duyệt'' AS TrangThaiDuyet,
            @MaQLDuyet AS MaQLDuyet;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_DuyetHoaHong';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_DuyetHoaHong đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   4. F13 - sp_DangKyGoi
   Input : @MaHD, @MaGoi, @NgayBatDau
   Output: MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai,
           DaSuDungSpa, DonGia, TrangThai
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_DangKyGoi', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_DangKyGoi
        @MaHD NVARCHAR(20),
        @MaGoi NVARCHAR(20),
        @NgayBatDau DATE
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaGoi IS NULL OR @MaGoi = N''GOI_404''
        BEGIN
            ;THROW 50006, N''Gói tập không tồn tại trong hệ thống.'', 1;
        END

        DECLARE @Start DATE = ISNULL(@NgayBatDau, CAST(GETDATE() AS DATE));

        SELECT
            @MaHD AS MaHD,
            CAST(1 AS INT) AS STT,
            @MaGoi AS MaGoi,
            @Start AS NgayBatDau,
            DATEADD(DAY, 30, @Start) AS NgayHetHan,
            CAST(10 AS INT) AS SoBuoiPTConLai,
            CAST(0 AS BIT) AS DaSuDungSpa,
            CAST(1500000.00 AS DECIMAL(18, 2)) AS DonGia,
            N''Chờ kích hoạt'' AS TrangThai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_DangKyGoi';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_DangKyGoi đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   5. F14 - sp_GiaHanGoi
   Input : @MaHV, @MaHD, @MaGoi
   Output: MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai,
           DonGia, TrangThai
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_GiaHanGoi', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_GiaHanGoi
        @MaHV NVARCHAR(20),
        @MaHD NVARCHAR(20),
        @MaGoi NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaGoi IS NULL OR @MaGoi = N''GOI_404''
        BEGIN
            ;THROW 50006, N''Gói tập cần gia hạn không tồn tại.'', 1;
        END

        IF @MaHV = N''HV_KHONG_GOI'' OR @MaGoi = N''GOI_KHONG_CUNG_LOAI''
        BEGIN
            ;THROW 50007, N''Hội viên không có gói tập cùng loại để thực hiện gia hạn.'', 1;
        END

        SELECT
            @MaHD AS MaHD,
            CAST(2 AS INT) AS STT,
            @MaGoi AS MaGoi,
            CAST(''2026-12-15'' AS DATE) AS NgayBatDau,
            CAST(''2027-01-14'' AS DATE) AS NgayHetHan,
            CAST(10 AS INT) AS SoBuoiPTConLai,
            CAST(1500000.00 AS DECIMAL(18, 2)) AS DonGia,
            N''Chờ kích hoạt'' AS TrangThai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_GiaHanGoi';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_GiaHanGoi đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   6. F17 - sp_DatLichPT
   Input : @MaHD, @STT, @MaCN, @MaHLV, @NgayGioTap
   Output: MaLH, TrangThai, SoBuoiPTConLai
   Lưu ý Enum LICH_HEN_PT.TrangThai: ''Đã đặt'', ''Hoàn thành'', ''Hủy''
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_DatLichPT', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_DatLichPT
        @MaHD NVARCHAR(20),
        @STT INT,
        @MaCN NVARCHAR(20),
        @MaHLV NVARCHAR(20),
        @NgayGioTap DATETIME2
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaHLV = N''HLV_TRUNG'' OR CONVERT(VARCHAR(5), @NgayGioTap, 108) = ''18:00''
        BEGIN
            ;THROW 50008, N''HLV đã có lịch hẹn khác trong khung giờ này (trùng lịch PT).'', 1;
        END

        IF @MaHD = N''HD_HET_BUOI'' OR @STT = 99
        BEGIN
            ;THROW 50009, N''Gói tập đã hết số buổi PT còn lại.'', 1;
        END

        SELECT
            N''LH001'' AS MaLH,
            N''Đã đặt'' AS TrangThai,
            CAST(9 AS INT) AS SoBuoiPTConLai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_DatLichPT';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_DatLichPT đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   7. F18 - sp_HuyLichPT
   Input : @MaLH (Server/SP tự lấy NgayGioTap để kiểm tra quy tắc hủy)
   Output: MaLH, TrangThai
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_HuyLichPT', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_HuyLichPT
        @MaLH NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaLH IN (N''LH_DA_HUY'', N''LH_DA_HOAN_THANH'')
        BEGIN
            ;THROW 50010, N''Trạng thái lịch hẹn không hợp lệ (chỉ hủy lịch đang ở trạng thái Đã đặt).'', 1;
        END

        IF @MaLH = N''LH_QUA_HAN''
        BEGIN
            ;THROW 50011, N''Đã quá thời hạn cho phép hủy lịch trước giờ tập.'', 1;
        END

        SELECT
            @MaLH AS MaLH,
            N''Hủy'' AS TrangThai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_HuyLichPT';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_HuyLichPT đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   8. F19 - sp_HoanThanhBuoiPT
   Input : @MaLH
   Output: MaLH, TrangThai, MaHD, STT, SoBuoiPTConLai
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_HoanThanhBuoiPT', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_HoanThanhBuoiPT
        @MaLH NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaLH IN (N''LH_DA_HUY'', N''LH_DA_HOAN_THANH'')
        BEGIN
            ;THROW 50012, N''Trạng thái lịch hẹn không hợp lệ để xác nhận hoàn thành.'', 1;
        END

        SELECT
            @MaLH AS MaLH,
            N''Hoàn thành'' AS TrangThai,
            N''HD001'' AS MaHD,
            CAST(1 AS INT) AS STT,
            CAST(8 AS INT) AS SoBuoiPTConLai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_HoanThanhBuoiPT';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_HoanThanhBuoiPT đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   9. F21 - sp_CheckIn
   Input : @MaHV, @MaCuaVao
   Output: MaCheckIn, MaHV, MaCN, MaCuaVao, MaHD, STT, ThoiGianVao
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_CheckIn', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_CheckIn
        @MaHV NVARCHAR(20),
        @MaCuaVao NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaHV = N''HV_HET_HAN''
        BEGIN
            ;THROW 50013, N''Gói tập của hội viên đã hết hạn hoặc không hợp lệ tại chi nhánh này.'', 1;
        END

        IF @MaHV = N''HV_PASSBACK''
        BEGIN
            ;THROW 50014, N''Vi phạm anti-passback: hội viên đang ở trong phòng tập (chưa check-out).'', 1;
        END

        SELECT
            N''CI20261203001'' AS MaCheckIn,
            @MaHV AS MaHV,
            N''CN01'' AS MaCN,
            @MaCuaVao AS MaCuaVao,
            N''HD001'' AS MaHD,
            CAST(1 AS INT) AS STT,
            SYSDATETIME() AS ThoiGianVao;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_CheckIn';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_CheckIn đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   10. F22 - sp_CheckOut
   Input : @MaHV, @MaCuaRa
   Output: MaCheckIn, MaCuaRa, ThoiGianRa
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_CheckOut', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_CheckOut
        @MaHV NVARCHAR(20),
        @MaCuaRa NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaHV = N''HV_CHUA_VAO''
        BEGIN
            ;THROW 50015, N''Không thể check-out: hội viên chưa check-in hoặc đã check-out trước đó.'', 1;
        END

        SELECT
            N''CI20261203001'' AS MaCheckIn,
            @MaCuaRa AS MaCuaRa,
            SYSDATETIME() AS ThoiGianRa;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_CheckOut';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_CheckOut đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   11. F25 - sp_GiamSatCoMat
   Input : @MaCN
   Output: MaCN, TenCN, SucChuaToiDa, SoLuotDangCoMat
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_GiamSatCoMat', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_GiamSatCoMat
        @MaCN NVARCHAR(20)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaCN IS NULL OR @MaCN = N''CN_404''
        BEGIN
            ;THROW 50016, N''Chi nhánh không tồn tại trong hệ thống.'', 1;
        END

        SELECT
            @MaCN AS MaCN,
            N''FitLife Hub Quận 1'' AS TenCN,
            CAST(120 AS INT) AS SucChuaToiDa,
            CAST(48 AS INT) AS SoLuotDangCoMat;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_GiamSatCoMat';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_GiamSatCoMat đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   12. F27 - sp_LapHoaDon
   Input : @MaHV, @MaCN, @MaNVLap, @TyLeGiamGia,
           @SanPham NVARCHAR(MAX) (JSON: [{"MaSP":"SP001","SoLuong":2}]),
           @Goi NVARCHAR(MAX)     (JSON: [{"MaGoi":"GOI01","NgayBatDau":"2026-12-03"}])
   Output:
     - Result Set 1: MaHD, NgayLap, TrangThai, TongThanhToan, SanPham (JSON), Goi (JSON)
     - Result Set 2: Danh sách SanPham mock
     - Result Set 3: Danh sách Goi mock
   Lưu ý: HOA_DON không có MaCN; SP thật sẽ ghi nhận MaCN qua HOA_DON_CN(MaHD, MaCN).
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_LapHoaDon', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_LapHoaDon
        @MaHV NVARCHAR(20),
        @MaCN NVARCHAR(20),
        @MaNVLap NVARCHAR(20),
        @TyLeGiamGia DECIMAL(5, 2) = 0,
        @SanPham NVARCHAR(MAX) = N''[]'',
        @Goi NVARCHAR(MAX) = N''[]''
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaCN IS NULL OR @MaCN = N''CN_404''
        BEGIN
            ;THROW 50016, N''Chi nhánh lập hóa đơn không tồn tại.'', 1;
        END

        IF (@SanPham IS NOT NULL AND ISJSON(@SanPham) = 0)
            OR (@Goi IS NOT NULL AND ISJSON(@Goi) = 0)
        BEGIN
            ;THROW 50018, N''Dữ liệu mảng SanPham hoặc Goi không đúng định dạng JSON.'', 1;
        END

        IF @SanPham LIKE N''%SP_HET_KHO%'' OR @SanPham LIKE N''%"SoLuong":999%''
        BEGIN
            ;THROW 50017, N''Không đủ tồn kho sản phẩm tại chi nhánh.'', 1;
        END

        DECLARE @SanPhamOut NVARCHAR(MAX) = ISNULL(NULLIF(@SanPham, N''''), N''[{"MaSP":"SP001","SoLuong":2,"DonGia":175000}]'');
        DECLARE @GoiOut NVARCHAR(MAX) = ISNULL(NULLIF(@Goi, N''''), N''[{"MaGoi":"GOI01","NgayBatDau":"2026-12-03","DonGia":1500000}]'');

        -- Result Set 1: Thông tin hóa đơn tổng hợp
        SELECT
            N''HD001'' AS MaHD,
            SYSDATETIME() AS NgayLap,
            N''Chưa thanh toán'' AS TrangThai,
            CAST(1850000.00 AS DECIMAL(18, 2)) AS TongThanhToan,
            @SanPhamOut AS SanPham,
            @GoiOut AS Goi;

        -- Result Set 2: Chi tiết sản phẩm (mock cố định)
        SELECT
            N''SP001'' AS MaSP,
            CAST(2 AS INT) AS SoLuong,
            CAST(175000.00 AS DECIMAL(18, 2)) AS DonGia;

        -- Result Set 3: Chi tiết gói tập (mock cố định)
        SELECT
            N''GOI01'' AS MaGoi,
            CAST(1 AS INT) AS STT,
            CAST(''2026-12-03'' AS DATE) AS NgayBatDau,
            CAST(''2027-01-02'' AS DATE) AS NgayHetHan,
            CAST(1500000.00 AS DECIMAL(18, 2)) AS DonGia;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_LapHoaDon';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_LapHoaDon đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   13. F28 - sp_ThanhToanHoaDon
   Input : @MaHD, @HinhThucThanhToan
   Output:
     - Result Set 1: MaHD, TrangThai, NgayThanhToan, HinhThucThanhToan,
                     TonKho (JSON), Goi (JSON), DiemLoyalty
     - Result Set 2: TonKho sau khi trừ kho tại chi nhánh (qua HOA_DON_CN)
     - Result Set 3: Goi đã kích hoạt
   ============================================================================ */
IF OBJECT_ID(N'dbo.sp_ThanhToanHoaDon', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.sp_ThanhToanHoaDon
        @MaHD NVARCHAR(20),
        @HinhThucThanhToan NVARCHAR(50)
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaHD = N''HD_DA_TT''
        BEGIN
            ;THROW 50019, N''Hóa đơn này đã được thanh toán trước đó.'', 1;
        END

        IF @MaHD = N''HD_HET_KHO''
        BEGIN
            ;THROW 50017, N''Không đủ tồn kho tại chi nhánh để hoàn tất thanh toán hóa đơn.'', 1;
        END

        -- Result Set 1: Kết quả thanh toán hóa đơn
        SELECT
            @MaHD AS MaHD,
            N''Đã thanh toán'' AS TrangThai,
            SYSDATETIME() AS NgayThanhToan,
            @HinhThucThanhToan AS HinhThucThanhToan,
            N''[{"MaCN":"CN01","MaSP":"SP001","SoLuongTon":28}]'' AS TonKho,
            N''[{"MaHD":"HD001","STT":1,"MaGoi":"GOI01","TrangThai":"Đang hoạt động","SoBuoiPTConLai":10}]'' AS Goi,
            CAST(185 AS INT) AS DiemLoyalty;

        -- Result Set 2: Tồn kho còn lại sau khi trừ (mock cố định)
        SELECT
            N''CN01'' AS MaCN,
            N''SP001'' AS MaSP,
            CAST(28 AS INT) AS SoLuongTon;

        -- Result Set 3: Gói tập đã kích hoạt (mock cố định)
        SELECT
            @MaHD AS MaHD,
            CAST(1 AS INT) AS STT,
            N''GOI01'' AS MaGoi,
            N''Đang hoạt động'' AS TrangThai,
            CAST(''2026-12-03'' AS DATE) AS NgayBatDau,
            CAST(''2027-01-02'' AS DATE) AS NgayHetHan,
            CAST(10 AS INT) AS SoBuoiPTConLai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.sp_ThanhToanHoaDon';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.sp_ThanhToanHoaDon đã tồn tại (không ghi đè).';
END
GO

/* ============================================================================
   LỆNH EXEC MẪU (Bỏ comment từng dòng để kiểm thử nhanh trên SSMS)
   ============================================================================

-- [HAPPY PATH]
-- EXEC dbo.sp_DieuChuyenNhanVien @MaNV = N'NV001', @MaCNMoi = N'CN02', @NgayBatDau = '2026-12-10';
-- EXEC dbo.sp_TinhHoaHong        @MaNV = N'NV005', @Thang = 11, @Nam = 2026;
-- EXEC dbo.sp_DuyetHoaHong       @MaNV = N'NV005', @Thang = 11, @Nam = 2026, @MaQLDuyet = N'NV000';
-- EXEC dbo.sp_DangKyGoi          @MaHD = N'HD001', @MaGoi = N'GOI01', @NgayBatDau = '2026-12-03';
-- EXEC dbo.sp_GiaHanGoi          @MaHV = N'HV001', @MaHD = N'HD002', @MaGoi = N'GOI01';
-- EXEC dbo.sp_DatLichPT          @MaHD = N'HD001', @STT = 1, @MaCN = N'CN01', @MaHLV = N'NV005', @NgayGioTap = '2026-12-05T09:00:00';
-- EXEC dbo.sp_HuyLichPT          @MaLH = N'LH001';
-- EXEC dbo.sp_HoanThanhBuoiPT    @MaLH = N'LH001';
-- EXEC dbo.sp_CheckIn            @MaHV = N'HV001', @MaCuaVao = N'CUA_VAO_01';
-- EXEC dbo.sp_CheckOut           @MaHV = N'HV001', @MaCuaRa = N'CUA_RA_01';
-- EXEC dbo.sp_GiamSatCoMat       @MaCN = N'CN01';
-- EXEC dbo.sp_LapHoaDon          @MaHV = N'HV001', @MaCN = N'CN01', @MaNVLap = N'NV001', @TyLeGiamGia = 5,
--                                @SanPham = N'[{"MaSP":"SP001","SoLuong":2}]',
--                                @Goi = N'[{"MaGoi":"GOI01","NgayBatDau":"2026-12-03"}]';
-- EXEC dbo.sp_ThanhToanHoaDon    @MaHD = N'HD001', @HinhThucThanhToan = N'Chuyển khoản';

-- [MÔ PHỎNG LỖI - THROW 50000+ -> HTTP 400]
-- EXEC dbo.sp_DieuChuyenNhanVien @MaNV = N'NV001', @MaCNMoi = N'CN_TRUNG', @NgayBatDau = '2026-12-10';     -- 50001
-- EXEC dbo.sp_DieuChuyenNhanVien @MaNV = N'NV001', @MaCNMoi = N'CN02', @NgayBatDau = '2019-01-01';         -- 50002
-- EXEC dbo.sp_TinhHoaHong        @MaNV = N'NV_DA_TINH', @Thang = 11, @Nam = 2026;                          -- 50003
-- EXEC dbo.sp_DuyetHoaHong       @MaNV = N'NV_DA_DUYET', @Thang = 11, @Nam = 2026, @MaQLDuyet = N'NV000';  -- 50005
-- EXEC dbo.sp_DangKyGoi          @MaHD = N'HD001', @MaGoi = N'GOI_404', @NgayBatDau = '2026-12-03';        -- 50006
-- EXEC dbo.sp_GiaHanGoi          @MaHV = N'HV_KHONG_GOI', @MaHD = N'HD002', @MaGoi = N'GOI01';             -- 50007
-- EXEC dbo.sp_DatLichPT          @MaHD = N'HD001', @STT = 1, @MaCN = N'CN01', @MaHLV = N'HLV_TRUNG', @NgayGioTap = '2026-12-05T18:00:00'; -- 50008
-- EXEC dbo.sp_DatLichPT          @MaHD = N'HD_HET_BUOI', @STT = 1, @MaCN = N'CN01', @MaHLV = N'NV005', @NgayGioTap = '2026-12-05T09:00:00'; -- 50009
-- EXEC dbo.sp_HuyLichPT          @MaLH = N'LH_DA_HOAN_THANH';                                              -- 50010
-- EXEC dbo.sp_HoanThanhBuoiPT    @MaLH = N'LH_DA_HUY';                                                     -- 50012
-- EXEC dbo.sp_CheckIn            @MaHV = N'HV_HET_HAN', @MaCuaVao = N'CUA_VAO_01';                         -- 50013
-- EXEC dbo.sp_CheckIn            @MaHV = N'HV_PASSBACK', @MaCuaVao = N'CUA_VAO_01';                        -- 50014
-- EXEC dbo.sp_CheckOut           @MaHV = N'HV_CHUA_VAO', @MaCuaRa = N'CUA_RA_01';                          -- 50015
-- EXEC dbo.sp_GiamSatCoMat       @MaCN = N'CN_404';                                                        -- 50016
-- EXEC dbo.sp_LapHoaDon          @MaHV = N'HV001', @MaCN = N'CN01', @MaNVLap = N'NV001', @TyLeGiamGia = 0,
--                                @SanPham = N'[{"MaSP":"SP_HET_KHO","SoLuong":2}]', @Goi = N'[]';          -- 50017
-- EXEC dbo.sp_ThanhToanHoaDon    @MaHD = N'HD_DA_TT', @HinhThucThanhToan = N'Tiền mặt';                    -- 50019

   ============================================================================ */
