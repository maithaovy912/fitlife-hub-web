/* ============================================================================
   FitLife Hub - Mock Stored Procedures & Functions (QA-01)
   Mục đích:
     - Cung cấp 15 Mock SP/Function với TÊN, CHỮ KÝ (Input/Output/Result Set)
       và CƠ CHẾ LỖI khớp 100% với SP thật trong create_sp_1.sql & create_sp_2.sql.
     - Không đọc/ghi bất kỳ bảng thật nào, trả dữ liệu cố định theo giá trị
       đầu vào quy ước.
     - An toàn khi chạy lại nhiều lần (idempotent): chỉ tạo khi chưa tồn tại
       (IF OBJECT_ID(...) IS NULL; KHÔNG dùng DROP hay CREATE OR ALTER để
       tránh ghi đè nhầm nếu lỡ chạy trên DB chứa SP thật).
       LƯU Ý QUAN TRỌNG: KHÔNG giả định file SP thật sẽ tự ghi đè Mock SP
       (vì một số thủ tục trong create_sp_1.sql có thể dùng CREATE PROCEDURE
       thay vì CREATE OR ALTER). Luôn tách riêng DB mock và DB thật theo
       hướng dẫn bên dưới.
     - Cơ chế báo lỗi mô phỏng đúng từng SP thật:
       + SP06 (SP_LICHHEN_DatLich), SP09 (SP_CHECKIN_QuetVao),
         SP10 (SP_CHECKIN_QuetRa), SP01 (SP_DIEUCHUYEN_NHANSU):
         Bắt lỗi trong SP và kết thúc bình thường qua OUTPUT + Result Set
         (KHÔNG THROW).
       + SP07 (SP_LICHHEN_HuyLich), SP08 (SP_LICHHEN_XacNhanHoanThanh),
         SP11 (SP_HOADON_Lap), SP12 (SP_HOADON_ThanhToanTruKho),
         SP02, SP04, SP05, SP15, SP16, SP18:
         Mô phỏng lỗi nghiệp vụ bằng THROW >= 50000 (errorHandler.js -> HTTP 400).
     - Lưu ý nguồn sự thật từ create_sp_1.sql, create_sp_2.sql, create_trigger_2.sql:
       + Enum LICH_HEN_PT.TrangThai trong SP thật: 'Đã đặt', 'Đã hoàn thành', 'Hủy'.
       + Chi nhánh phát hành hóa đơn lưu trực tiếp tại HOA_DON.MaCN (không dùng HOA_DON_CN).
       + Tổng tiền hóa đơn trong FN_N2_TongHoaDon làm tròn đến 2 chữ số thập
         phân sau giảm giá: ROUND(..., 2) (VD: 12.345đ giảm 12,34% = 10.821,63đ).
       + Tích điểm loyalty và TongChiTieu12T khi thanh toán (SP12) nằm ở trigger
         TG02 (TRG_HOADON_TichDiemVaChiTieu), không nằm trong SP12.
       + Quy tắc đặt/hủy/hoàn thành lịch PT (SP06-SP08) và anti-passback/quyền
         vào cổng/check-out (SP09-SP10) nằm trực tiếp trong SP (không có trigger
         tác động lên LICH_HEN_PT, DANG_KY_GOI, CHECK_IN trong create_trigger_2.sql).

   Hướng dẫn chạy & quản lý môi trường (TRÁNH XUNG ĐỘT VỚI SP THẬT):
     1. Môi trường kiểm thử bằng Mock SP (tách riêng DB):
        - Tạo và chọn database riêng, ví dụ FitLifeHub_Mock (bỏ comment dòng
          CREATE DATABASE / USE FitLifeHub_Mock bên dưới), rồi bấm Execute.
        - Đổi DB_NAME=FitLifeHub_Mock trong backend/.env khi test API với mock.
     2. Môi trường kiểm thử tích hợp / nghiệm thu (DB chính thức):
        - Luôn dùng database FitLifeHub đã cài đặt bộ SP chính thức
          (create_sp_1.sql, create_sp_2.sql, create_trigger_2.sql).
        - KHÔNG cài Mock SP vào cùng database FitLifeHub để tránh lỗi trùng tên
          đối tượng hoặc API gọi nhầm Mock SP lúc nghiệm thu.
     3. Cách cập nhật phiên bản Mock SP mới khi FitLifeHub_Mock đã có mock cũ:
        - Do script giữ cơ chế IF OBJECT_ID(...) IS NULL (sẽ [SKIP] nếu object
          đã tồn tại), khi cần nâng cấp mock trên FitLifeHub_Mock hãy:
          (a) Tạo mới lại DB FitLifeHub_Mock, HOẶC
          (b) Chạy khối lệnh DROP dạng comment ở cuối file (CHỈ chạy trên
              FitLifeHub_Mock, tuyệt đối không chạy trên FitLifeHub) rồi Execute
              lại file mock_sp_helpers.sql này.

   BẢNG QUY ƯỚC GIÁ TRỊ ĐẦU VÀO MÔ PHỎNG LỖI (lưu ý độ dài VARCHAR(10)/VARCHAR(15)):
     SP01 | SP_DIEUCHUYEN_NHANSU        | @MaNV='NV_404' -> MaLoi=50040
                                        | @MaCNMoi='CN_404' -> MaLoi=50045
                                        | @MaCNMoi IN ('CN_TRUNG','CN01') -> MaLoi=50041
                                        | @NgayBatDau < '2020-01-01' -> MaLoi=50042
                                        | @MaNV='HLV_CO_LH' -> MaLoi=50043 (+ RS2 lịch cần xử lý)
     SP02 | SP_HOAHONG_Tinh             | @Thang NOT BETWEEN 1 AND 12 -> THROW 50065
                                        | @MaHLV='HLV_404' -> THROW 50064
     SP15 | SP_BANGLUONG_Duyet          | @MaCN='CN_404' -> THROW 50032
                                        | @Thang NOT BETWEEN 1 AND 12 -> THROW 50033
                                        | @MaNV='NV_DA_DUY' -> THROW 50036
                                        | @MaNV='NV_LECH_HH' -> THROW 50037
     SP04 | SP_GOI_ThemVaoHoaDon        | @MaHD='HD_DA_TT' -> THROW 51004
                                        | @MaGoi='GOI_404' hoặc NULL -> THROW 51041
     SP05 | SP_GOI_GiaHan               | @MaHD='HD_DA_TT' hoặc @MaHV='HV_404' -> THROW 51005
                                        | @MaGoi='GOI_SPA' -> THROW 51050
                                        | @MaGoi='GOI_404' hoặc NULL -> THROW 51041
     SP06 | SP_LICHHEN_DatLich          | (Kết thúc bình thường, MaLH=NULL, KetQua=<lý do>):
                                        | @MaHV='HV_LT24H' hoặc @NgayGioTap < NOW+24h -> đặt < 24h
                                        | @MaCN='CN_404' -> ngoài giờ hoạt động chi nhánh
                                        | @MaHLV='HLV_SAI_CN' -> HLV không công tác tại CN
                                        | @MaHV='HV_SAI_GOI' -> gói không thuộc HV/không hợp lệ
                                        | @MaHD='HD_HET_BUOI' hoặc @STT=99 -> Gói đã hết buổi PT
                                        | @MaHLV='HLV_TRUNG' hoặc giờ='18:00' -> trùng lịch HLV
                                        | @MaHV='HV_TRUNG' -> trùng lịch hội viên
     SP07 | SP_LICHHEN_HuyLich          | @MaLH=9001 hoặc <=0 -> THROW 50180 (không tồn tại)
                                        | @MaLH=9002 -> THROW 50181 (không ở trạng thái Đã đặt)
                                        | @MaLH=9003 -> THROW 50184 (còn < 24h trước giờ tập)
     SP08 | SP_LICHHEN_XacNhanHoanThanh | @MaLH=9001 hoặc <=0 -> THROW 50190 (không tồn tại)
                                        | @MaLH=9002 -> THROW 50192 (không ở trạng thái Đã đặt)
                                        | @MaLH=9004 -> THROW 50193 (chưa đủ 60 phút từ giờ tập)
     SP09 | SP_CHECKIN_QuetVao          | (Kết thúc bình thường, KetQua=0, ThongBao=<lý do>):
                                        | @LoaiVao ngoài Gym/Yoga/GroupX/PT 1-1/Spa -> không hợp lệ
                                        | @MaHV='HV_404' -> không tìm thấy hội viên
                                        | @MaCuaVao='CUA_404' -> cửa không hợp lệ/CN ngừng HĐ
                                        | @MaHV='HV_OPEN' -> anti-passback: còn lượt chưa quét ra
                                        | @MaHV='HV_FAST' -> anti-passback: quét lại < 5 phút
                                        | @MaHV='HV_HET_HAN' -> không có gói <LoaiVao> còn hiệu lực
                                        | @MaHV='HV_GX_OK' + @LoaiVao='GroupX' -> KetQua=1 (Mời vào)
                                        | @MaHV='HV_GX_EXP' + @LoaiVao='GroupX' -> KetQua=0 (hết hạn)
     SP10 | SP_CHECKIN_QuetRa           | (Kết thúc bình thường, KetQua=0, ThoiLuongTap=NULL):
                                        | @MaCuaRa='CUA_404' -> cửa ra không hợp lệ
                                        | @MaHV='HV_NO_IN' -> thẻ chưa check-in, không có lượt mở
                                        | @MaCuaRa='CUA_RA_CN2' -> cửa ra khác chi nhánh lượt vào
     SP11 | SP_HOADON_Lap               | @TyLeGiamGia ngoài [0,1] -> THROW 51110
                                        | @ChiTietXML sai cấu trúc gốc -> THROW 51111
                                        | @ChiTietXML sai thuộc tính/SoLuong<=0 -> THROW 51112
                                        | @MaHV='HV_404' -> THROW 51113
                                        | @MaNVLap='NV_NO_PERM' -> THROW 51114
                                        | XML có SP_HET_KHO hoặc SoLuong=999 -> THROW 51115
                                        | XML có SP_12345 & @TyLeGiamGia=0.1234 -> TongThanhToan=10821.63
     SP12 | SP_HOADON_ThanhToanTruKho   | @HinhThucTT ngoài Tiền mặt/VNPay/Thẻ -> THROW 51120
                                        | @MaHD='HD_NO_HV' -> THROW 51121
                                        | @MaHD='HD_DA_TT' -> THROW 51122
                                        | @MaHD='HD_RONG' -> THROW 51123
                                        | @MaHD='HD_HET_KHO' -> THROW 51124
     SP16 | SP_BANGLUONG_Lap            | @Thang/@Nam không hợp lệ -> THROW 50033
                                        | @MaCN='CN_404' -> THROW 50032
                                        | @MaCN='CN_CHUA_HH' -> THROW 50034 (còn HLV chưa tính HH)
     SP18 | SP_HOAHONG_TinhChiNhanh     | @Thang/@Nam không hợp lệ -> THROW 50065
                                        | @MaCN='CN_404' -> THROW 50067
   ============================================================================ */

-- IF DB_ID(N'FitLifeHub_Mock') IS NULL CREATE DATABASE FitLifeHub_Mock;
-- GO
-- USE FitLifeHub_Mock;
-- GO

/* ============================================================================
   1. SP01 (F04) - dbo.SP_DIEUCHUYEN_NHANSU (nguồn: create_sp_1.sql)
   Input : @MaNV VARCHAR(10), @MaCNMoi VARCHAR(10), @NgayBatDau DATE
   Output: @MaLoi INT OUTPUT, @ThongBao NVARCHAR(255) OUTPUT
   RS1   : MaNV, NgayBatDau, MaLoi, ThongBao
   RS2   : MaLH, NgayGioTap (chỉ khi @MaLoi = 50043)
   ============================================================================ */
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

/* ============================================================================
   2. SP02 (F06) - dbo.SP_HOAHONG_Tinh (nguồn: create_sp_1.sql)
   Input : @MaHLV VARCHAR(10), @Thang TINYINT, @Nam SMALLINT
   Output: @SoBuoi INT OUTPUT, @TongTien DECIMAL(15,0) OUTPUT,
           @TrangThaiDuyet NVARCHAR(10) OUTPUT
   RS1   : MaNV, Thang, Nam, SoBuoi, TongTien, TrangThaiDuyet
   RS2   : MaCN, SoBuoi, TongTien
   ============================================================================ */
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

/* ============================================================================
   3. SP15 (F03/F06) - dbo.SP_BANGLUONG_Duyet (nguồn: create_sp_1.sql)
   Lưu ý: Trong create_sp_1.sql, SP_HOAHONG_Duyet đã bị comment và thay bằng
          SP_BANGLUONG_Duyet (chốt cả bảng lương lẫn hoa hồng trong 1 giao dịch).
   Input : @MaCN VARCHAR(10), @Thang TINYINT, @Nam SMALLINT,
           @MaQLDuyet VARCHAR(10), @MaNV VARCHAR(10) = NULL
   Output: @SoDongDuyet INT OUTPUT
   RS    : MaCN, Thang, Nam, SoDongDuyet, MaQLDuyet
   ============================================================================ */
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

/* ============================================================================
   4. SP04 (F13) - dbo.SP_GOI_ThemVaoHoaDon (nguồn: create_sp_2.sql)
   Input : @MaHD VARCHAR(15), @MaGoi VARCHAR(10)
   Output: @STT SMALLINT OUTPUT, @DonGia DECIMAL(15,0) OUTPUT
   RS    : Không trả Result Set (trả qua tham số OUTPUT, lỗi dùng THROW)
   ============================================================================ */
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

/* ============================================================================
   5. SP05 (F14) - dbo.SP_GOI_GiaHan (nguồn: create_sp_2.sql)
   Input : @MaHV VARCHAR(10), @MaHD VARCHAR(15), @MaGoi VARCHAR(10)
   Output: @STT SMALLINT OUTPUT, @DonGia DECIMAL(15,0) OUTPUT
   RS    : Không trả Result Set (trả qua tham số OUTPUT, lỗi dùng THROW)
   ============================================================================ */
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

/* ============================================================================
   6. SP06 (F17) - dbo.SP_LICHHEN_DatLich (nguồn: create_sp_1.sql)
   Input : @MaHV VARCHAR(10), @MaHD VARCHAR(15), @STT SMALLINT,
           @MaHLV VARCHAR(10), @MaCN VARCHAR(10), @NgayGioTap DATETIME2(0)
   Output: @MaLH INT OUTPUT, @KetQua NVARCHAR(100) OUTPUT
   RS    : MaLH, KetQua
   Hành vi lỗi thật: KHÔNG THROW; kết thúc bình thường với MaLH = NULL và
   KetQua chứa lý do thất bại. Controller phải kiểm tra MaLH IS NULL để trả lỗi,
   không được trả HTTP 201 / success: true.
   Lưu ý DB thật: SP06 trừ SoBuoiPTConLai = SoBuoiPTConLai - 1 ngay khi đặt lịch.
   ============================================================================ */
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

/* ============================================================================
   7. SP07 (F18) - dbo.SP_LICHHEN_HuyLich (nguồn: create_sp_1.sql)
   Input : @MaLH INT
   Output: @TrangThai NVARCHAR(50) OUTPUT, @HoanBuoi BIT OUTPUT
   RS    : MaLH, TrangThai, HoanBuoi (chỉ trả khi thành công)
   Hành vi thật:
     - Mốc hủy chính xác 24 giờ trước giờ tập (@Now > DATEADD(HOUR, -24, @NgayGioTap) -> THROW 50184).
     - Hủy hợp lệ (trước >= 24h, VD 09:00:00 thứ Hai cho lịch 09:00:00 thứ Ba):
       TrangThai = N''Hủy'', HoanBuoi = 1, hoàn +1 buổi trong DANG_KY_GOI.SoBuoiPTConLai.
     - Hủy muộn (dưới 24h, VD 09:00:01 thứ Hai): THROW 50184, lịch giữ N''Đã đặt'', không hoàn buổi.
     - Toàn bộ quy tắc nằm trong SP07 (không có trigger trên LICH_HEN_PT trong create_trigger_2.sql).
   ============================================================================ */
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

/* ============================================================================
   8. SP08 (F19) - dbo.SP_LICHHEN_XacNhanHoanThanh (nguồn: create_sp_1.sql)
   Input : @MaLH INT
   Output: @TrangThaiMoi NVARCHAR(50) OUTPUT, @SoBuoiConLai INT OUTPUT
   RS    : MaLH, TrangThaiMoi, SoBuoiConLai (chỉ trả khi thành công)
   Hành vi thật:
     - Chuyển trạng thái sang N''Đã hoàn thành'' (đồng nhất SP08, SP02, SP16, SP18).
     - Từ chối nếu chưa đủ 60 phút kể từ giờ bắt đầu (@Now < DATEADD(MINUTE, 60, @NgayGioTap) -> THROW 50193).
     - KHÔNG trừ số buổi (đã trừ lúc đặt lịch ở SP06), chỉ đọc SoBuoiPTConLai trả về.
     - Kiểm tra đúng HLV phụ trách do tầng backend xử lý (HTTP 403), không nằm trong SP08.
   ============================================================================ */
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

/* ============================================================================
   9. SP09 (F21) - dbo.SP_CHECKIN_QuetVao (nguồn: create_sp_1.sql)
   Input : @MaHV VARCHAR(10), @MaCuaVao VARCHAR(10), @LoaiVao NVARCHAR(10)
           (@LoaiVao thuộc: N''Gym'', N''Yoga'', N''GroupX'', N''PT 1-1'', N''Spa'')
   Output: @KetQua INT OUTPUT (1: Mở cổng, 0: Chặn),
           @ThongBao NVARCHAR(255) OUTPUT,
           @TenHoiVien NVARCHAR(100) OUTPUT
   RS    : KetQua, ThongBao, TenHoiVien
   Hành vi thật:
     - KHÔNG THROW; mọi lỗi nghiệp vụ đều trả KetQua = 0 và ThongBao = <lý do>.
     - GroupX có quyền vào cổng tương đương Gym/Yoga (kiểm tra gói LoaiGoi = @LoaiVao
       đang hiệu lực trong ngày).
     - Anti-passback (còn lượt mở ở bất kỳ CN nào, hoặc quét lại < 5 phút) nằm trong SP09.
   ============================================================================ */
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

/* ============================================================================
   10. SP10 (F22) - dbo.SP_CHECKIN_QuetRa (nguồn: create_sp_1.sql)
   Input : @MaHV VARCHAR(10), @MaCuaRa VARCHAR(10)
   Output: @KetQua INT OUTPUT (1: Mở cửa ra, 0: Chặn),
           @ThoiLuongTap INT OUTPUT (phút),
           @ThongBao NVARCHAR(255) OUTPUT
   RS    : KetQua, ThoiLuongTap, ThongBao
   Hành vi thật:
     - KHÔNG THROW; không có lượt mở / sai chi nhánh / sai cửa -> KetQua = 0,
       ThoiLuongTap = NULL, ThongBao = <lý do>.
   ============================================================================ */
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

/* ============================================================================
   11. SP14 (F25) - dbo.FN_CHECKIN_DemKhachHienTai (nguồn: create_sp_2.sql)
   Lưu ý: Trong DB thật đây là Inline Table-Valued Function, không phải SP.
   Input : @MaCN VARCHAR(10) (NULL trả toàn hệ thống)
   Output: MaCN, SoKhachHienTai, SucChuaToiDa, TyLeLapDay DECIMAL(5,2), CanhBao
   ============================================================================ */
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

/* ============================================================================
   12. SP11 (F27) - dbo.SP_HOADON_Lap (nguồn: create_sp_2.sql)
   Input : @MaNVLap VARCHAR(10), @MaCN VARCHAR(10), @MaHV VARCHAR(10),
           @TyLeGiamGia DECIMAL(5,4) (trong [0, 1], VD 0.1234 = 12,34%),
           @ChiTietXML XML (<ChiTiet><SP MaSP="SP01" SoLuong="2"/><Goi MaGoi="G01"/></ChiTiet>)
   Output: @MaHD VARCHAR(15) OUTPUT, @TongThanhToan DECIMAL(15,2) OUTPUT
   RS    : Không trả Result Set (trả qua tham số OUTPUT, lỗi dùng THROW)
   Lưu ý :
     - Chi nhánh phát hành lưu trực tiếp tại HOA_DON.MaCN (không có HOA_DON_CN).
     - Hàm FN_N2_TongHoaDon trong create_sp_2.sql làm tròn đến 2 chữ số thập
       phân sau khi áp dụng giảm giá bằng ROUND(..., 2):
       Với tổng trước giảm 12.345đ và @TyLeGiamGia = 0.1234 ->
       12345 * (1 - 0.1234) = 10821.627 -> ROUND(..., 2) = 10821.63đ
       (thống nhất ở cả bước lập SP11 và thanh toán SP12; ca xuyên suốt vẫn
       cần chạy lại trên SP thật vì mock dùng giá gốc cố định theo mã SP_12345).
   ============================================================================ */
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

/* ============================================================================
   13. SP12 (F28) - dbo.SP_HOADON_ThanhToanTruKho (nguồn: create_sp_2.sql)
   Input : @MaHD VARCHAR(15), @HinhThucTT NVARCHAR(10) (N''Tiền mặt'', N''VNPay'', N''Thẻ'')
   Output: @KetQua INT OUTPUT (1: Thành công), @NgayThanhToan DATETIME2(0) OUTPUT
   RS    : Không trả Result Set (trả qua tham số OUTPUT, lỗi dùng THROW)
   Lưu ý DB thật:
     - Trừ tồn kho tại chi nhánh HOA_DON.MaCN và gọi nội bộ SP17 (SP_GOI_KichHoat).
     - Cập nhật lại TongThanhToan từ FN_N2_TongHoaDon và đổi TrangThai -> N''Đã thanh toán''.
     - Trigger TG02 (TRG_HOADON_TichDiemVaChiTieu trong create_trigger_2.sql) tự cộng
       HOI_VIEN.DiemLoyalty và HOI_VIEN.TongChiTieu12T khi TrangThai đổi sang N''Đã thanh toán''.
   ============================================================================ */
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

/* ============================================================================
   14. SP16 (F03) - dbo.SP_BANGLUONG_Lap (nguồn: create_sp_1.sql)
   Input : @MaCN VARCHAR(10), @Thang TINYINT, @Nam SMALLINT
   Output: @SoDongCapNhat INT OUTPUT
   RS    : MaCN, Thang, Nam, SoDongCapNhat
   Hành vi thật:
     - Lập/cập nhật bảng lương 'Chưa duyệt' cho toàn bộ NV tại @MaCN vào cuối tháng.
     - Từ chối nếu còn HLV có buổi 'Đã hoàn thành' nhưng chưa chạy tính hoa hồng (50034).
   ============================================================================ */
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

/* ============================================================================
   15. SP18 (F06/F03) - dbo.SP_HOAHONG_TinhChiNhanh (nguồn: create_sp_1.sql)
   Input : @MaCN VARCHAR(10), @Thang TINYINT, @Nam SMALLINT
   Output: @SoHLVCapNhat INT OUTPUT
   RS    : MaNV, HoTen, SoBuoi, TongTien, TrangThaiDuyet (danh sách HLV chi nhánh)
   Hành vi thật:
     - Tính/cập nhật hoa hồng 'Chưa duyệt' toàn chi nhánh theo số buổi 'Đã hoàn thành'
       trước khi gọi SP16 lập bảng lương tháng; giữ nguyên dòng 'Đã duyệt'.
   ============================================================================ */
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

/* ============================================================================
   LỆNH EXEC MẪU (Bỏ comment từng khối để kiểm thử nhanh trên SSMS)
   ============================================================================

-- [SP01 - Điều chuyển nhân sự]
-- DECLARE @MaLoi INT, @TB NVARCHAR(255);
-- EXEC dbo.SP_DIEUCHUYEN_NHANSU @MaNV='NV001', @MaCNMoi='CN02', @NgayBatDau='2027-01-10', @MaLoi=@MaLoi OUTPUT, @ThongBao=@TB OUTPUT;
-- SELECT @MaLoi AS MaLoi, @TB AS ThongBao;

-- [SP02 - Tính hoa hồng]
-- DECLARE @SB INT, @TT DECIMAL(15,0), @TTD NVARCHAR(10);
-- EXEC dbo.SP_HOAHONG_Tinh @MaHLV='NV005', @Thang=11, @Nam=2026, @SoBuoi=@SB OUTPUT, @TongTien=@TT OUTPUT, @TrangThaiDuyet=@TTD OUTPUT;
-- SELECT @SB AS SoBuoi, @TT AS TongTien, @TTD AS TrangThaiDuyet;

-- [SP15 - Duyệt bảng lương & hoa hồng]
-- DECLARE @SoDong INT;
-- EXEC dbo.SP_BANGLUONG_Duyet @MaCN='CN01', @Thang=11, @Nam=2026, @MaQLDuyet='NV000', @MaNV='NV005', @SoDongDuyet=@SoDong OUTPUT;
-- SELECT @SoDong AS SoDongDuyet;

-- [SP04 & SP05 - Thêm gói / Gia hạn gói]
-- DECLARE @STT SMALLINT, @DG DECIMAL(15,0);
-- EXEC dbo.SP_GOI_ThemVaoHoaDon @MaHD='HD0000000000001', @MaGoi='GOI01', @STT=@STT OUTPUT, @DonGia=@DG OUTPUT;
-- SELECT @STT AS STT, @DG AS DonGia;
-- EXEC dbo.SP_GOI_GiaHan @MaHV='HV001', @MaHD='HD0000000000001', @MaGoi='GOI01', @STT=@STT OUTPUT, @DonGia=@DG OUTPUT;
-- SELECT @STT AS STT, @DG AS DonGia;

-- [SP06 - Đặt lịch PT: thành công & thất bại kết thúc bình thường với MaLH=NULL]
-- DECLARE @MaLH INT, @KQ NVARCHAR(100);
-- EXEC dbo.SP_LICHHEN_DatLich @MaHV='HV001', @MaHD='HD0000000000001', @STT=1, @MaHLV='NV005', @MaCN='CN01', @NgayGioTap='2027-06-15T09:00:00', @MaLH=@MaLH OUTPUT, @KetQua=@KQ OUTPUT;
-- SELECT @MaLH AS MaLH, @KQ AS KetQua;
-- EXEC dbo.SP_LICHHEN_DatLich @MaHV='HV001', @MaHD='HD_HET_BUOI', @STT=1, @MaHLV='NV005', @MaCN='CN01', @NgayGioTap='2027-06-15T09:00:00', @MaLH=@MaLH OUTPUT, @KetQua=@KQ OUTPUT;
-- SELECT @MaLH AS MaLH, @KQ AS KetQua; -- Kỳ vọng: MaLH=NULL, KetQua=N'Gói đã hết buổi PT'

-- [SP07 - Hủy lịch PT: hợp lệ (>=24h -> HoanBuoi=1) & quá hạn (<24h -> THROW 50184)]
-- DECLARE @TT_Huy NVARCHAR(50), @HB BIT;
-- EXEC dbo.SP_LICHHEN_HuyLich @MaLH=1001, @TrangThai=@TT_Huy OUTPUT, @HoanBuoi=@HB OUTPUT;
-- SELECT @TT_Huy AS TrangThai, @HB AS HoanBuoi;
-- EXEC dbo.SP_LICHHEN_HuyLich @MaLH=9003, @TrangThai=@TT_Huy OUTPUT, @HoanBuoi=@HB OUTPUT; -- THROW 50184

-- [SP08 - Xác nhận hoàn thành: thành công ('Đã hoàn thành') & chưa đủ 60 phút (THROW 50193)]
-- DECLARE @TT_Moi NVARCHAR(50), @SBCL INT;
-- EXEC dbo.SP_LICHHEN_XacNhanHoanThanh @MaLH=1001, @TrangThaiMoi=@TT_Moi OUTPUT, @SoBuoiConLai=@SBCL OUTPUT;
-- SELECT @TT_Moi AS TrangThaiMoi, @SBCL AS SoBuoiConLai;
-- EXEC dbo.SP_LICHHEN_XacNhanHoanThanh @MaLH=9004, @TrangThaiMoi=@TT_Moi OUTPUT, @SoBuoiConLai=@SBCL OUTPUT; -- THROW 50193

-- [SP09 - Check-in: Gym / GroupX còn hạn (KetQua=1) & GroupX hết hạn / Anti-passback (KetQua=0)]
-- DECLARE @KQ_CI INT, @TB_CI NVARCHAR(255), @TenHV NVARCHAR(100);
-- EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV001',     @MaCuaVao='CUA_VAO_01', @LoaiVao=N'Gym',    @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT;
-- EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV_GX_OK',  @MaCuaVao='CUA_VAO_01', @LoaiVao=N'GroupX', @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT; -- KetQua=1
-- EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV_GX_EXP', @MaCuaVao='CUA_VAO_01', @LoaiVao=N'GroupX', @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT; -- KetQua=0
-- EXEC dbo.SP_CHECKIN_QuetVao @MaHV='HV_OPEN',   @MaCuaVao='CUA_VAO_01', @LoaiVao=N'Gym',    @KetQua=@KQ_CI OUTPUT, @ThongBao=@TB_CI OUTPUT, @TenHoiVien=@TenHV OUTPUT; -- KetQua=0

-- [SP10 - Check-out: có lượt mở (KetQua=1) & không có lượt mở (KetQua=0)]
-- DECLARE @KQ_CO INT, @TLT INT, @TB_CO NVARCHAR(255);
-- EXEC dbo.SP_CHECKIN_QuetRa @MaHV='HV001',    @MaCuaRa='CUA_RA_01', @KetQua=@KQ_CO OUTPUT, @ThoiLuongTap=@TLT OUTPUT, @ThongBao=@TB_CO OUTPUT; -- KetQua=1, ThoiLuongTap=65
-- EXEC dbo.SP_CHECKIN_QuetRa @MaHV='HV_NO_IN', @MaCuaRa='CUA_RA_01', @KetQua=@KQ_CO OUTPUT, @ThoiLuongTap=@TLT OUTPUT, @ThongBao=@TB_CO OUTPUT; -- KetQua=0, ThoiLuongTap=NULL

-- [SP14 - Đếm khách hiện tại]
-- SELECT * FROM dbo.FN_CHECKIN_DemKhachHienTai('CN01');
-- SELECT * FROM dbo.FN_CHECKIN_DemKhachHienTai(NULL);

-- [SP11 & SP12 - Lập hóa đơn (XML + TyLeGiamGia DECIMAL(5,4)) & Thanh toán]
-- DECLARE @MaHD VARCHAR(15), @Tong DECIMAL(15,2), @KQ_TT INT, @NgayTT DATETIME2(0);
-- EXEC dbo.SP_HOADON_Lap @MaNVLap='NV001', @MaCN='CN01', @MaHV='HV001', @TyLeGiamGia=0.1234,
--      @ChiTietXML=N'<ChiTiet><SP MaSP="SP_12345" SoLuong="1"/></ChiTiet>',
--      @MaHD=@MaHD OUTPUT, @TongThanhToan=@Tong OUTPUT;
-- SELECT @MaHD AS MaHD, @Tong AS TongThanhToan; -- Mock: HD0000000012345, 10821.63 (ROUND(..., 2) theo FN_N2_TongHoaDon)
-- EXEC dbo.SP_HOADON_ThanhToanTruKho @MaHD=@MaHD, @HinhThucTT=N'Tiền mặt', @KetQua=@KQ_TT OUTPUT, @NgayThanhToan=@NgayTT OUTPUT;
-- SELECT @KQ_TT AS KetQua, @NgayTT AS NgayThanhToan;

-- [SP16 & SP18 - Tính hoa hồng toàn chi nhánh & Lập bảng lương tháng]
-- DECLARE @SoHLV INT, @SoDongLuong INT;
-- EXEC dbo.SP_HOAHONG_TinhChiNhanh @MaCN='CN01', @Thang=11, @Nam=2026, @SoHLVCapNhat=@SoHLV OUTPUT;
-- SELECT @SoHLV AS SoHLVCapNhat;
-- EXEC dbo.SP_BANGLUONG_Lap @MaCN='CN01', @Thang=11, @Nam=2026, @SoDongCapNhat=@SoDongLuong OUTPUT;
-- SELECT @SoDongLuong AS SoDongCapNhat;
-- EXEC dbo.SP_BANGLUONG_Lap @MaCN='CN_CHUA_HH', @Thang=11, @Nam=2026, @SoDongCapNhat=@SoDongLuong OUTPUT; -- THROW 50034

-- [CHỈ DÙNG TRÊN DB FitLifeHub_Mock KHI CẦN CẬP NHẬT LẠI PHIÊN BẢN MOCK MỚI]
-- (Tuyệt đối KHÔNG chạy khối này trên DB chính thức FitLifeHub!)
-- USE FitLifeHub_Mock;
-- DROP PROCEDURE IF EXISTS
--     dbo.SP_DIEUCHUYEN_NHANSU, dbo.SP_HOAHONG_Tinh, dbo.SP_BANGLUONG_Duyet,
--     dbo.SP_GOI_ThemVaoHoaDon, dbo.SP_GOI_GiaHan, dbo.SP_LICHHEN_DatLich,
--     dbo.SP_LICHHEN_HuyLich, dbo.SP_LICHHEN_XacNhanHoanThanh,
--     dbo.SP_CHECKIN_QuetVao, dbo.SP_CHECKIN_QuetRa, dbo.SP_HOADON_Lap,
--     dbo.SP_HOADON_ThanhToanTruKho, dbo.SP_BANGLUONG_Lap, dbo.SP_HOAHONG_TinhChiNhanh;
-- DROP FUNCTION IF EXISTS dbo.FN_CHECKIN_DemKhachHienTai;
-- Sau đó Execute lại toàn bộ file mock_sp_helpers.sql trên FitLifeHub_Mock.

   ============================================================================ */

/* ============================================================================
   PHẦN BỔ SUNG QA-02: BỘ DỮ LIỆU DEMO QUAY 5 PHÚT & KIỂM THỬ CA BIÊN (IDEMPOTENT)
   Mục đích:
     - Chuẩn bị nhanh dữ liệu trên DB chính thức FitLifeHub (đã nạp insert_data.sql
       và create_sp.sql) cho 6 ca kiểm thử bắt buộc + kịch bản quay video 5 phút:
         1. Tiền (làm tròn 2 số thập phân): SP_12345 (12.345đ), giảm 12,34% = 10.821,63đ.
         2. Hủy sau trả: hóa đơn đã thanh toán trên CN01 bị chặn POST /cancel & DELETE.
         3. GroupX: HV_DEMO_GX (10 ký tự, gói G06 còn hạn) & HV_GX_EXP (9 ký tự, gói G06 hết hạn).
         4. Hủy PT & Hoàn thành/Đánh giá PT:
            - Khối 1 (quay demo 5 phút): dùng HD_DEMO_PT riêng, xóa-tạo lại sạch sẽ mỗi lần chạy
              (idempotent tuyệt đối), đặt lịch hủy hợp lệ ở +24h10p để không quá hạn khi quay tới
              phút 1:50–3:00, kèm lịch quá hạn (+23h30p) và lịch đã tập xong (-3h) cho F19/F20.
            - Khối 2 (test SQL ca biên chính xác): kiểm thử riêng đúng mốc 24:00:00 (+86400s) vs
              thiếu đúng 1 giây 23:59:59 (+86399s -> SP 50184) và tự ROLLBACK sạch.
         5. Tồn kho: SP001 (tồn 1), SP016 (tồn 4), SP022 (tồn 10 = định mức 10) tại CN01.
         6. Duyệt chéo CN: ql_nv0001 (CN01) vs ql_nv0002 (CN02) / lt_nv0253 / BGD.
     - Đóng gói trong khối comment hướng dẫn chạy riêng trên DB FitLifeHub có đủ bảng,
       không gây lỗi khi Execute toàn file trên FitLifeHub_Mock trống.

   ----------------------------------------------------------------------------
   KHỐI 1: CHUẨN BỊ DỮ LIỆU QUAY DEMO 5 PHÚT (Bôi đen từ USE FitLifeHub đến hết END CATCH và F5)
   ----------------------------------------------------------------------------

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

   ----------------------------------------------------------------------------
   KHỐI 2: KIỂM THỬ SQL CA BIÊN ĐÚNG MỐC 24:00:00 VÀ THIẾU 1 GIÂY 23:59:59 (TỰ ROLLBACK)
   ----------------------------------------------------------------------------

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

   ----------------------------------------------------------------------------
   KHỐI 3: DỌN SẠCH 100% DỮ LIỆU DEMO QA-02 SAU KHI QUAY XONG (IDEMPOTENT)
   Lưu ý: Tự động gom mọi hóa đơn POS thử có dùng SP_12345 (và tùy chọn truyền thêm
          @MaHDPosThu / @MaHDChoTT nếu muốn dọn thêm hóa đơn thử khác), hoàn tác
          chi tiêu/điểm loyalty từ trigger TG02, xóa bảng con trước để không vướng
          khóa ngoại FK_CTHD_SANPHAM, rồi mới xóa SP_12345.
   ----------------------------------------------------------------------------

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

   ============================================================================ */
