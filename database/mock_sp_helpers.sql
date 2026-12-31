-- Chỉ chạy trên database mock riêng. Các đối tượng đã tồn tại sẽ được bỏ qua.
-- Xem tests/qa-demo.md để kiểm thử với bảng và thủ tục thật trên bản sao demo.

IF OBJECT_ID(N'dbo.SP_DIEUCHUYEN_NHANSU', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_DIEUCHUYEN_NHANSU
        @MaNV        VARCHAR(10),
        @MaCNMoi     VARCHAR(10),
        @NgayBatDau  DATE,
        @MaLoi       INT            = 0    OUTPUT,
        @ThongBao    NVARCHAR(255)  = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        DECLARE @MaCNCu VARCHAR(10) = ''CN01'';

        IF @MaNV IS NULL OR @MaNV = ''NV_404''
        BEGIN
            SET @MaLoi    = 50040;
            SET @ThongBao = N''Nhân viên không tồn tại'';
        END
        ELSE IF @MaCNMoi IS NULL OR @MaCNMoi = ''CN_404''
        BEGIN
            SET @MaLoi    = 50045;
            SET @ThongBao = N''Chi nhánh mới không tồn tại'';
        END
        ELSE IF @MaCNMoi = ''CN_TRUNG'' OR @MaCNMoi = @MaCNCu
        BEGIN
            SET @MaLoi    = 50041;
            SET @ThongBao = N''Chi nhánh mới trùng chi nhánh hiện tại'';
        END
        ELSE IF @NgayBatDau IS NULL OR @NgayBatDau < ''2020-01-01''
        BEGIN
            SET @MaLoi    = 50042;
            SET @ThongBao = N''Ngày bắt đầu kỳ mới phải sau ngày bắt đầu kỳ công tác hiện tại'';
        END
        ELSE IF @MaNV = ''HLV_CO_LH''
        BEGIN
            SET @MaLoi    = 50043;
            SET @ThongBao = N''HLV còn lịch hẹn Đã đặt tại chi nhánh cũ, cần xử lý trước khi điều chuyển'';
        END
        ELSE
        BEGIN
            SET @MaLoi    = 0;
            SET @ThongBao = N''Điều chuyển thành công'';
        END;

        SELECT @MaNV AS MaNV, @NgayBatDau AS NgayBatDau, @MaLoi AS MaLoi, @ThongBao AS ThongBao;

        IF @MaLoi = 50043
            SELECT CAST(1001 AS INT) AS MaLH, CAST(''2027-06-15T09:00:00'' AS DATETIME2(0)) AS NgayGioTap;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_DIEUCHUYEN_NHANSU';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_DIEUCHUYEN_NHANSU đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_HOAHONG_Tinh', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_HOAHONG_Tinh
        @MaHLV           VARCHAR(10),
        @Thang           TINYINT,
        @Nam             SMALLINT,
        @SoBuoi          INT            = NULL OUTPUT,
        @TongTien        DECIMAL(15,0)  = NULL OUTPUT,
        @TrangThaiDuyet  NVARCHAR(10)   = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @Thang IS NULL OR @Thang NOT BETWEEN 1 AND 12
           OR @Nam IS NULL OR @Nam NOT BETWEEN 2000 AND 2100
            THROW 50065, N''Kỳ tính hoa hồng không hợp lệ'', 1;

        IF @MaHLV IS NULL OR @MaHLV = ''HLV_404''
            THROW 50064, N''HLV không tồn tại'', 1;

        SET @SoBuoi         = 12;
        SET @TongTien       = 2400000;
        SET @TrangThaiDuyet = CASE WHEN @MaHLV = ''NV_DA_DUY'' THEN N''Đã duyệt'' ELSE N''Chưa duyệt'' END;

        SELECT @MaHLV AS MaNV, @Thang AS Thang, @Nam AS Nam,
               @SoBuoi AS SoBuoi, @TongTien AS TongTien, @TrangThaiDuyet AS TrangThaiDuyet;

        SELECT ''CN01'' AS MaCN, CAST(12 AS INT) AS SoBuoi, CAST(2400000 AS DECIMAL(15,0)) AS TongTien;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_HOAHONG_Tinh';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_HOAHONG_Tinh đã tồn tại (không ghi đè).';
END
GO

-- SP15 chốt lương và hoa hồng trong cùng giao dịch.
IF OBJECT_ID(N'dbo.SP_BANGLUONG_Duyet', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_BANGLUONG_Duyet
        @MaCN         VARCHAR(10),
        @Thang        TINYINT,
        @Nam          SMALLINT,
        @MaQLDuyet    VARCHAR(10),
        @MaNV         VARCHAR(10) = NULL,
        @SoDongDuyet  INT         = 0 OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @Thang IS NULL OR @Thang NOT BETWEEN 1 AND 12
           OR @Nam IS NULL OR @Nam NOT BETWEEN 2000 AND 2100
            THROW 50033, N''Kỳ lương không hợp lệ'', 1;

        IF @MaCN IS NULL OR @MaCN = ''CN_404''
            THROW 50032, N''Chi nhánh không tồn tại'', 1;

        IF @MaNV = ''NV_DA_DUY''
            THROW 50036, N''Không có bảng lương nào đang chờ duyệt'', 1;

        IF @MaNV = ''NV_LECH_HH''
            THROW 50037, N''Hoa hồng đã thay đổi sau khi lập lương, hãy lập lại bảng lương trước khi duyệt'', 1;

        SET @SoDongDuyet = CASE WHEN @MaNV IS NULL THEN 5 ELSE 1 END;

        SELECT @MaCN AS MaCN, @Thang AS Thang, @Nam AS Nam,
               @SoDongDuyet AS SoDongDuyet, @MaQLDuyet AS MaQLDuyet;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_BANGLUONG_Duyet';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_BANGLUONG_Duyet đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_GOI_ThemVaoHoaDon', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_GOI_ThemVaoHoaDon
        @MaHD   VARCHAR(15),
        @MaGoi  VARCHAR(10),
        @STT    SMALLINT       = NULL OUTPUT,
        @DonGia DECIMAL(15,0)  = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaHD IS NULL OR @MaHD = ''HD_DA_TT''
            THROW 51004, N''Hóa đơn không tồn tại hoặc đã đóng.'', 1;

        IF @MaGoi IS NULL OR @MaGoi = ''GOI_404''
            THROW 51041, N''Mã gói không tồn tại.'', 1;

        SET @STT    = 1;
        SET @DonGia = 1500000;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_GOI_ThemVaoHoaDon';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_GOI_ThemVaoHoaDon đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_GOI_GiaHan', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_GOI_GiaHan
        @MaHV   VARCHAR(10),
        @MaHD   VARCHAR(15),
        @MaGoi  VARCHAR(10),
        @STT    SMALLINT       = NULL OUTPUT,
        @DonGia DECIMAL(15,0)  = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @MaHD IS NULL OR @MaHD = ''HD_DA_TT'' OR @MaHV IS NULL OR @MaHV = ''HV_404''
            THROW 51005, N''Hóa đơn không thuộc hội viên hoặc đã đóng.'', 1;

        IF @MaGoi = ''GOI_SPA''
            THROW 51050, N''Chỉ được gia hạn gói có thời hạn.'', 1;

        IF @MaGoi IS NULL OR @MaGoi = ''GOI_404''
            THROW 51041, N''Mã gói không tồn tại.'', 1;

        SET @STT    = 2;
        SET @DonGia = 1500000;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_GOI_GiaHan';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_GOI_GiaHan đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_LICHHEN_DatLich', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_LICHHEN_DatLich
        @MaHV        VARCHAR(10),
        @MaHD        VARCHAR(15),
        @STT         SMALLINT,
        @MaHLV       VARCHAR(10),
        @MaCN        VARCHAR(10),
        @NgayGioTap  DATETIME2(0),
        @MaLH        INT            = NULL OUTPUT,
        @KetQua      NVARCHAR(100)  = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @MaLH = NULL;

        IF @MaHV = ''HV_LT24H'' OR @NgayGioTap IS NULL OR DATEDIFF(MINUTE, SYSDATETIME(), @NgayGioTap) < 1440
        BEGIN
            SET @KetQua = N''Phải đặt lịch trước giờ tập ít nhất 24 giờ'';
        END
        ELSE IF @MaCN IS NULL OR @MaCN = ''CN_404''
        BEGIN
            SET @KetQua = N''Buổi tập 60 phút phải nằm trong giờ hoạt động của chi nhánh'';
        END
        ELSE IF @MaHLV = ''HLV_SAI_CN''
        BEGIN
            SET @KetQua = N''HLV không công tác tại chi nhánh vào ngày tập'';
        END
        ELSE IF @MaHV IS NULL OR @MaHV = ''HV_SAI_GOI''
        BEGIN
            SET @KetQua = N''Gói không tồn tại hoặc không thuộc hội viên'';
        END
        ELSE IF @MaHD = ''HD_HET_BUOI'' OR @STT = 99
        BEGIN
            SET @KetQua = N''Gói đã hết buổi PT'';
        END
        ELSE IF @MaHLV = ''HLV_TRUNG'' OR CONVERT(VARCHAR(5), @NgayGioTap, 108) = ''18:00''
        BEGIN
            SET @KetQua = N''HLV đã có lịch giao nhau với khung giờ này'';
        END
        ELSE IF @MaHV = ''HV_TRUNG''
        BEGIN
            SET @KetQua = N''Hội viên đã có lịch giao nhau với khung giờ này'';
        END
        ELSE
        BEGIN
            SET @MaLH   = 1001;
            SET @KetQua = N''Đặt lịch thành công'';
        END;

        SELECT @MaLH AS MaLH, @KetQua AS KetQua;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_LICHHEN_DatLich';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_LICHHEN_DatLich đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_LICHHEN_HuyLich', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_LICHHEN_HuyLich
        @MaLH       INT,
        @TrangThai  NVARCHAR(50) = NULL OUTPUT,
        @HoanBuoi   BIT          = 0    OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @TrangThai = NULL;
        SET @HoanBuoi  = 0;

        IF @MaLH IS NULL OR @MaLH <= 0 OR @MaLH = 9001
            THROW 50180, N''Lịch hẹn không tồn tại'', 1;

        IF @MaLH = 9002
            THROW 50181, N''Lịch hẹn không còn ở trạng thái Đã đặt'', 1;

        IF @MaLH = 9003
            THROW 50184, N''Chỉ được hủy lịch trước giờ tập ít nhất 24 giờ'', 1;

        SET @TrangThai = N''Hủy'';
        SET @HoanBuoi  = 1;

        SELECT @MaLH AS MaLH, @TrangThai AS TrangThai, @HoanBuoi AS HoanBuoi;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_LICHHEN_HuyLich';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_LICHHEN_HuyLich đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_LICHHEN_XacNhanHoanThanh', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_LICHHEN_XacNhanHoanThanh
        @MaLH          INT,
        @TrangThaiMoi  NVARCHAR(50) = NULL OUTPUT,
        @SoBuoiConLai  INT          = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @TrangThaiMoi = NULL;
        SET @SoBuoiConLai = NULL;

        IF @MaLH IS NULL OR @MaLH <= 0 OR @MaLH = 9001
            THROW 50190, N''Lịch hẹn không tồn tại'', 1;

        IF @MaLH = 9002
            THROW 50192, N''Lịch hẹn không còn ở trạng thái Đã đặt'', 1;

        IF @MaLH = 9004
            THROW 50193, N''Buổi tập chưa kết thúc, chưa thể xác nhận'', 1;

        SET @TrangThaiMoi = N''Đã hoàn thành'';
        SET @SoBuoiConLai = 9;

        SELECT @MaLH AS MaLH, @TrangThaiMoi AS TrangThaiMoi, @SoBuoiConLai AS SoBuoiConLai;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_LICHHEN_XacNhanHoanThanh';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_LICHHEN_XacNhanHoanThanh đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_CHECKIN_QuetVao', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_CHECKIN_QuetVao
        @MaHV        VARCHAR(10),
        @MaCuaVao    VARCHAR(10),
        @LoaiVao     NVARCHAR(10),
        @KetQua      INT            = 0    OUTPUT,
        @ThongBao    NVARCHAR(255)  = NULL OUTPUT,
        @TenHoiVien  NVARCHAR(100)  = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @KetQua     = 0;
        SET @ThongBao   = NULL;
        SET @TenHoiVien = NULL;

        IF @LoaiVao IS NULL OR @LoaiVao NOT IN (N''Gym'', N''Yoga'', N''GroupX'', N''PT 1-1'', N''Spa'')
        BEGIN
            SET @ThongBao = N''Loại dịch vụ không hợp lệ'';
        END
        ELSE IF @MaHV IS NULL OR @MaHV = ''HV_404''
        BEGIN
            SET @ThongBao = N''Không tìm thấy hội viên'';
        END
        ELSE
        BEGIN
            SET @TenHoiVien = CASE
                                  WHEN @MaHV = ''HV_GX_OK''  THEN N''Trần Minh Khoa''
                                  WHEN @MaHV = ''HV_GX_EXP'' THEN N''Lê Thu Hà''
                                  ELSE N''Trần Thị Lan Anh''
                              END;

            IF @MaCuaVao IS NULL OR @MaCuaVao = ''CUA_404''
            BEGIN
                SET @ThongBao = N''Cửa vào không hợp lệ hoặc chi nhánh ngừng hoạt động'';
            END
            ELSE IF @MaHV = ''HV_OPEN''
            BEGIN
                SET @ThongBao = N''Hội viên đang có lượt vào chưa quét ra'';
            END
            ELSE IF @MaHV = ''HV_FAST''
            BEGIN
                SET @ThongBao = N''Quét lại quá nhanh, vui lòng chờ đủ 5 phút'';
            END
            ELSE IF @MaHV = ''HV_HET_HAN''
            BEGIN
                SET @ThongBao = CASE
                                    WHEN @LoaiVao = N''PT 1-1'' THEN N''Không có lịch PT tại chi nhánh này trong 30 phút tới''
                                    WHEN @LoaiVao = N''Spa''    THEN N''Không có vé Spa hợp lệ hôm nay''
                                    ELSE N''Không có gói '' + @LoaiVao + N'' còn hiệu lực''
                                END;
            END
            ELSE IF @MaHV = ''HV_GX_EXP''
            BEGIN
                SET @ThongBao = N''Không có gói '' + @LoaiVao + N'' còn hiệu lực'';
            END
            ELSE IF @MaHV = ''HV_GX_OK'' AND @LoaiVao <> N''GroupX''
            BEGIN
                SET @ThongBao = N''Không có gói '' + @LoaiVao + N'' còn hiệu lực'';
            END
            ELSE
            BEGIN
                SET @KetQua   = 1;
                SET @ThongBao = N''Mời vào'';
            END;
        END;

        SELECT @KetQua AS KetQua, @ThongBao AS ThongBao, @TenHoiVien AS TenHoiVien;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_CHECKIN_QuetVao';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_CHECKIN_QuetVao đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_CHECKIN_QuetRa', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_CHECKIN_QuetRa
        @MaHV          VARCHAR(10),
        @MaCuaRa       VARCHAR(10),
        @KetQua        INT            = 0    OUTPUT,
        @ThoiLuongTap  INT            = NULL OUTPUT,
        @ThongBao      NVARCHAR(255)  = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @KetQua       = 0;
        SET @ThoiLuongTap = NULL;

        IF @MaCuaRa IS NULL OR @MaCuaRa = ''CUA_404''
        BEGIN
            SET @ThongBao = N''Cửa ra không hợp lệ'';
        END
        ELSE IF @MaHV IS NULL OR @MaHV = ''HV_NO_IN''
        BEGIN
            SET @ThongBao = N''Thẻ chưa check-in, không có lượt vào đang mở'';
        END
        ELSE IF @MaCuaRa = ''CUA_RA_CN2''
        BEGIN
            SET @ThongBao = N''Cửa ra không thuộc chi nhánh của lượt vào'';
        END
        ELSE
        BEGIN
            SET @KetQua       = 1;
            SET @ThoiLuongTap = 65;
            SET @ThongBao     = N''Mời ra'';
        END;

        SELECT @KetQua AS KetQua, @ThoiLuongTap AS ThoiLuongTap, @ThongBao AS ThongBao;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_CHECKIN_QuetRa';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_CHECKIN_QuetRa đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.FN_CHECKIN_DemKhachHienTai', N'IF') IS NULL
   AND OBJECT_ID(N'dbo.FN_CHECKIN_DemKhachHienTai', N'TF') IS NULL
BEGIN
    EXEC(N'
    CREATE FUNCTION dbo.FN_CHECKIN_DemKhachHienTai(@MaCN VARCHAR(10))
    RETURNS TABLE
    AS
    RETURN
    (
        SELECT v.MaCN,
               v.SoKhachHienTai,
               v.SucChuaToiDa,
               CONVERT(DECIMAL(5,2), 100.0 * v.SoKhachHienTai / NULLIF(v.SucChuaToiDa, 0)) AS TyLeLapDay,
               CONVERT(NVARCHAR(50),
                   CASE WHEN v.SoKhachHienTai >= v.SucChuaToiDa THEN N''Vượt sức chứa''
                        WHEN v.SoKhachHienTai >= 0.9 * v.SucChuaToiDa THEN N''Sắp đầy''
                   END) AS CanhBao
        FROM (VALUES
            (CAST(''CN01'' AS VARCHAR(10)), 48, 120),
            (CAST(''CN02'' AS VARCHAR(10)), 95, 100)
        ) v(MaCN, SoKhachHienTai, SucChuaToiDa)
        WHERE @MaCN IS NULL OR v.MaCN = @MaCN
    );
    ');
    PRINT N'[MOCK] Đã tạo dbo.FN_CHECKIN_DemKhachHienTai';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.FN_CHECKIN_DemKhachHienTai đã tồn tại (không ghi đè).';
END
GO

-- SP_12345 dùng giá cố định 12.345 đồng để kiểm tra làm tròn sau giảm giá.
IF OBJECT_ID(N'dbo.SP_HOADON_Lap', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_HOADON_Lap
        @MaNVLap       VARCHAR(10),
        @MaCN          VARCHAR(10),
        @MaHV          VARCHAR(10),
        @TyLeGiamGia   DECIMAL(5,4),
        @ChiTietXML    XML,
        @MaHD          VARCHAR(15)   = NULL OUTPUT,
        @TongThanhToan DECIMAL(15,2) = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        IF @TyLeGiamGia IS NULL OR @TyLeGiamGia NOT BETWEEN 0 AND 1
            THROW 51110, N''Tỷ lệ giảm giá phải nằm trong [0,1].'', 1;

        IF @ChiTietXML IS NULL
           OR @ChiTietXML.value(''count(/*)'', ''int'') <> 1
           OR @ChiTietXML.exist(''/ChiTiet/*'') = 0
           OR @ChiTietXML.exist(''/ChiTiet/*[not(self::SP or self::Goi)]'') = 1
           OR @ChiTietXML.exist(''/ChiTiet/*/*'') = 1
            THROW 51111, N''Chi tiết phải có một gốc ChiTiet chứa các dòng SP hoặc Goi.'', 1;

        IF @ChiTietXML.exist(''/ChiTiet/SP[not(@MaSP) or string-length(@MaSP)>10 or not(@SoLuong) or string-length(@SoLuong)>10]'') = 1
           OR @ChiTietXML.exist(''/ChiTiet/Goi[not(@MaGoi) or string-length(@MaGoi)>10]'') = 1
           OR EXISTS (
                SELECT 1
                FROM @ChiTietXML.nodes(''/ChiTiet/SP'') t(n)
                WHERE ISNULL(TRY_CONVERT(INT, n.value(''(@SoLuong)[1]'', ''varchar(10)'')), 0) <= 0
              )
            THROW 51112, N''Mã dòng hàng hoặc số lượng không hợp lệ.'', 1;

        IF @MaHV IS NULL OR @MaHV = ''HV_404''
            THROW 51113, N''Hội viên không tồn tại.'', 1;

        IF @MaNVLap IS NULL OR @MaNVLap = ''NV_NO_PERM'' OR @MaCN IS NULL OR @MaCN = ''CN_404''
            THROW 51114, N''Người lập không có quyền bán các dòng này tại chi nhánh.'', 1;

        IF @ChiTietXML.exist(''/ChiTiet/SP[@MaSP="SP_HET_KHO" or @SoLuong="999"]'') = 1
            THROW 51115, N''Sản phẩm không bán tại chi nhánh hoặc không đủ tồn.'', 1;

        -- Mock giá cố định theo quy ước (không đọc bảng SAN_PHAM / GOI_DICH_VU):
        -- Ca xuyên suốt: SP_12345 (tổng trước giảm cố định 12.345đ), giảm 12,34% -> 0.1234
        IF @ChiTietXML.exist(''/ChiTiet/SP[@MaSP="SP_12345"]'') = 1
        BEGIN
            SET @MaHD          = ''HD0000000012345'';
            SET @TongThanhToan = CONVERT(DECIMAL(15,2), ROUND(CONVERT(DECIMAL(26,0), 12345) * (1 - @TyLeGiamGia), 2));
        END
        ELSE
        BEGIN
            SET @MaHD          = ''HD0000000000001'';
            SET @TongThanhToan = CONVERT(DECIMAL(15,2), ROUND(CONVERT(DECIMAL(26,0), 1850000) * (1 - @TyLeGiamGia), 2));
        END;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_HOADON_Lap';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_HOADON_Lap đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_HOADON_ThanhToanTruKho', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_HOADON_ThanhToanTruKho
        @MaHD          VARCHAR(15),
        @HinhThucTT    NVARCHAR(10),
        @KetQua        INT          = NULL OUTPUT,
        @NgayThanhToan DATETIME2(0) = NULL OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @KetQua = 0;

        IF @HinhThucTT IS NULL OR @HinhThucTT NOT IN (N''Tiền mặt'', N''VNPay'', N''Thẻ'')
            THROW 51120, N''Hình thức thanh toán không hợp lệ.'', 1;

        IF @MaHD IS NULL OR @MaHD = ''HD_NO_HV''
            THROW 51121, N''Không tìm thấy hội viên của hóa đơn.'', 1;

        IF @MaHD = ''HD_DA_TT''
            THROW 51122, N''Hóa đơn không còn chờ thanh toán.'', 1;

        IF @MaHD = ''HD_RONG''
            THROW 51123, N''Hóa đơn không có dòng để thanh toán.'', 1;

        IF @MaHD = ''HD_HET_KHO''
            THROW 51124, N''Kho tại chi nhánh phát hành không đủ hoặc sản phẩm đã ngừng bán.'', 1;

        SET @NgayThanhToan = SYSDATETIME();
        SET @KetQua        = 1;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_HOADON_ThanhToanTruKho';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_HOADON_ThanhToanTruKho đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_BANGLUONG_Lap', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_BANGLUONG_Lap
        @MaCN           VARCHAR(10),
        @Thang          TINYINT,
        @Nam            SMALLINT,
        @SoDongCapNhat  INT = 0 OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @SoDongCapNhat = 0;

        IF @Thang IS NULL OR @Thang NOT BETWEEN 1 AND 12
           OR @Nam IS NULL OR @Nam NOT BETWEEN 2000 AND 2100
           OR DATEFROMPARTS(@Nam, @Thang, 1) > CAST(GETDATE() AS DATE)
            THROW 50033, N''Kỳ lương không hợp lệ'', 1;

        IF @MaCN IS NULL OR @MaCN = ''CN_404''
            THROW 50032, N''Chi nhánh không tồn tại'', 1;

        IF @MaCN = ''CN_CHUA_HH''
            THROW 50034, N''Còn HLV chưa được tính hoa hồng tháng này, cần chạy tính hoa hồng trước khi lập lương'', 1;

        SET @SoDongCapNhat = 8;

        SELECT @MaCN AS MaCN, @Thang AS Thang, @Nam AS Nam, @SoDongCapNhat AS SoDongCapNhat;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_BANGLUONG_Lap';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_BANGLUONG_Lap đã tồn tại (không ghi đè).';
END
GO

IF OBJECT_ID(N'dbo.SP_HOAHONG_TinhChiNhanh', N'P') IS NULL
BEGIN
    EXEC(N'
    CREATE PROCEDURE dbo.SP_HOAHONG_TinhChiNhanh
        @MaCN          VARCHAR(10),
        @Thang         TINYINT,
        @Nam           SMALLINT,
        @SoHLVCapNhat  INT = 0 OUTPUT
    AS
    BEGIN
        SET NOCOUNT ON;

        SET @SoHLVCapNhat = 0;

        IF @Thang IS NULL OR @Thang NOT BETWEEN 1 AND 12
           OR @Nam IS NULL OR @Nam NOT BETWEEN 2000 AND 2100
           OR DATEFROMPARTS(@Nam, @Thang, 1) > CAST(GETDATE() AS DATE)
            THROW 50065, N''Kỳ tính hoa hồng không hợp lệ'', 1;

        IF @MaCN IS NULL OR @MaCN = ''CN_404''
            THROW 50067, N''Chi nhánh không tồn tại'', 1;

        SET @SoHLVCapNhat = 2;

        SELECT v.MaNV, v.HoTen, v.SoBuoi, v.TongTien, v.TrangThaiDuyet
        FROM (VALUES
            (CAST(''NV005'' AS VARCHAR(10)), N''Nguyễn Văn Minh'', CAST(12 AS INT), CAST(2400000 AS DECIMAL(15,0)), CAST(N''Chưa duyệt'' AS NVARCHAR(10))),
            (CAST(''NV006'' AS VARCHAR(10)), N''Trần Quốc Bảo'',  CAST(8  AS INT), CAST(1600000 AS DECIMAL(15,0)), CAST(N''Chưa duyệt'' AS NVARCHAR(10)))
        ) v(MaNV, HoTen, SoBuoi, TongTien, TrangThaiDuyet)
        ORDER BY v.HoTen;
    END
    ');
    PRINT N'[MOCK] Đã tạo dbo.SP_HOAHONG_TinhChiNhanh';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.SP_HOAHONG_TinhChiNhanh đã tồn tại (không ghi đè).';
END
GO
