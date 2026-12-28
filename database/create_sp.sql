-- Các SP trả dữ liệu qua tham số OUTPUT. Lỗi nghiệp vụ dùng THROW.
-- Lập hóa đơn: <ChiTiet><SP MaSP="SP01" SoLuong="2"/><Goi MaGoi="G01"/></ChiTiet>
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
IF OBJECT_ID(N'dbo.Seq_HoaDon_N2', N'SO') IS NULL
    EXEC(N'CREATE SEQUENCE dbo.Seq_HoaDon_N2 AS bigint START WITH 1 INCREMENT BY 1 MAXVALUE 9999999999999 NO CYCLE');
GO
-- Tính từ giá đã chốt của từng dòng. Làm tròn đến hai chữ số thập phân sau giảm giá.
CREATE OR ALTER FUNCTION dbo.FN_N2_TongHoaDon(@MaHD varchar(15))
RETURNS TABLE AS RETURN
(
    SELECT CONVERT(decimal(15,2), ROUND(
        CONVERT(decimal(26,0), ISNULL(sp.Tien,0) + ISNULL(g.Tien,0)) * (1-h.TyLeGiamGia), 2)) AS Tong
    FROM dbo.HOA_DON h
    CROSS APPLY (SELECT SUM(c.SoLuong*c.DonGia) AS Tien FROM dbo.CT_HOA_DON_SP c WHERE c.MaHD=h.MaHD) sp
    CROSS APPLY (SELECT SUM(d.DonGia) AS Tien FROM dbo.DANG_KY_GOI d WHERE d.MaHD=h.MaHD AND d.TrangThai<>N'Đã hủy') g
    WHERE h.MaHD=@MaHD
);
GO
-- SP04. Khóa hóa đơn cũng tuần tự hóa các thao tác sinh STT, sửa tổng và thanh toán.
CREATE OR ALTER PROCEDURE dbo.SP_GOI_ThemVaoHoaDon
    @MaHD varchar(15), @MaGoi varchar(10), @STT smallint=NULL OUTPUT, @DonGia decimal(15,0)=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;
        IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON WITH (UPDLOCK)
                       WHERE MaHD=@MaHD AND TrangThai=N'Chờ thanh toán')
            THROW 51004, N'Hóa đơn không tồn tại hoặc đã đóng.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON h JOIN dbo.NHAN_VIEN n ON n.MaNV=h.MaNVLap
                       WHERE h.MaHD=@MaHD AND n.ChucVu IN (N'Lễ tân',N'Quản lý chi nhánh'))
            THROW 51040, N'Người lập hóa đơn không có quyền bán gói.', 1;
        SELECT @DonGia=Gia FROM dbo.GOI_DICH_VU WHERE MaGoi=@MaGoi;
        IF @@ROWCOUNT=0 THROW 51041, N'Mã gói không tồn tại.', 1;
        SELECT @STT=ISNULL(MAX(STT),0)+1 FROM dbo.DANG_KY_GOI WHERE MaHD=@MaHD;
        INSERT dbo.DANG_KY_GOI(MaHD,STT,MaGoi,NgayBatDau,NgayHetHan,SoBuoiPTConLai,DaSuDungSpa,DonGia,TrangThai)
        VALUES(@MaHD,@STT,@MaGoi,NULL,NULL,NULL,0,@DonGia,N'Chờ kích hoạt');
        UPDATE dbo.HOA_DON SET TongThanhToan=(SELECT Tong FROM dbo.FN_N2_TongHoaDon(@MaHD)) WHERE MaHD=@MaHD;
        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE()<>0 ROLLBACK;
        THROW;
    END CATCH
END;
GO
-- SP05. Gói cũ đã hết hạn vẫn được mua tiếp; SP17 chọn mốc tại lúc trả tiền.
CREATE OR ALTER PROCEDURE dbo.SP_GOI_GiaHan
    @MaHV varchar(10), @MaHD varchar(15), @MaGoi varchar(10),
    @STT smallint=NULL OUTPUT, @DonGia decimal(15,0)=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;
        IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON WITH (UPDLOCK)
                       WHERE MaHD=@MaHD AND MaHV=@MaHV AND TrangThai=N'Chờ thanh toán')
            THROW 51005, N'Hóa đơn không thuộc hội viên hoặc đã đóng.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.GOI_DICH_VU WHERE MaGoi=@MaGoi AND ThoiHan>0 AND LoaiGoi<>N'Spa')
            THROW 51050, N'Chỉ được gia hạn gói có thời hạn.', 1;
        EXEC dbo.SP_GOI_ThemVaoHoaDon @MaHD,@MaGoi,@STT OUTPUT,@DonGia OUTPUT;
        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE()<>0 ROLLBACK;
        THROW;
    END CATCH
END;
GO
-- SP11. Mỗi thẻ Goi là một lần mua; các thẻ SP trùng mã được gộp số lượng.
CREATE OR ALTER PROCEDURE dbo.SP_HOADON_Lap
    @MaNVLap varchar(10), @MaCN varchar(10), @MaHV varchar(10), @TyLeGiamGia decimal(5,4), @ChiTietXML xml,
    @MaHD varchar(15)=NULL OUTPUT, @TongThanhToan decimal(15,2)=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @now datetime2(0)=SYSDATETIME(), @chucVu nvarchar(20), @so bigint, @goi varchar(10);
    IF @TyLeGiamGia IS NULL OR @TyLeGiamGia NOT BETWEEN 0 AND 1
        THROW 51110, N'Tỷ lệ giảm giá phải nằm trong [0,1].', 1;
    IF @ChiTietXML IS NULL OR @ChiTietXML.value('count(/*)','int')<>1 OR @ChiTietXML.exist('/ChiTiet/*')=0
       OR @ChiTietXML.exist('/ChiTiet/*[not(self::SP or self::Goi)]')=1
       OR @ChiTietXML.exist('/ChiTiet/*/*')=1
        THROW 51111, N'Chi tiết phải có một gốc ChiTiet chứa các dòng SP hoặc Goi.', 1;
    DECLARE @sp TABLE(MaSP varchar(10) PRIMARY KEY, SoLuong int NOT NULL);
    DECLARE @dsGoi TABLE(STT int PRIMARY KEY, MaGoi varchar(10) NOT NULL);
    -- Kiểm tra trước khi ép kiểu để một mã dài không bị cắt thành mã hợp lệ.
    IF @ChiTietXML.exist('/ChiTiet/SP[not(@MaSP) or string-length(@MaSP)>10 or not(@SoLuong) or string-length(@SoLuong)>10]')=1
       OR @ChiTietXML.exist('/ChiTiet/Goi[not(@MaGoi) or string-length(@MaGoi)>10]')=1
       OR EXISTS (SELECT 1 FROM @ChiTietXML.nodes('/ChiTiet/SP') t(n)
                  WHERE ISNULL(TRY_CONVERT(int,n.value('(@SoLuong)[1]','varchar(10)')),0)<=0)
        THROW 51112, N'Mã dòng hàng hoặc số lượng không hợp lệ.', 1;
    INSERT @sp SELECT d.MaSP, SUM(CONVERT(bigint,d.SoLuong))
        FROM @ChiTietXML.nodes('/ChiTiet/SP') t(n)
        CROSS APPLY (VALUES(n.value('(@MaSP)[1]','varchar(10)'),n.value('(@SoLuong)[1]','int'))) d(MaSP,SoLuong)
        GROUP BY d.MaSP;
    DECLARE @i int=1, @n int=@ChiTietXML.value('count(/ChiTiet/Goi)','int');
    WHILE @i<=@n
    BEGIN
        INSERT @dsGoi VALUES(@i,@ChiTietXML.value('(/ChiTiet/Goi[sql:variable("@i")]/@MaGoi)[1]','varchar(10)'));
        SET @i+=1;
    END;
    BEGIN TRY
        BEGIN TRANSACTION;
        IF NOT EXISTS (SELECT 1 FROM dbo.HOI_VIEN WHERE MaHV=@MaHV)
            THROW 51113, N'Hội viên không tồn tại.', 1;
        SELECT @chucVu=n.ChucVu FROM dbo.NHAN_VIEN n JOIN dbo.LICH_SU_CONG_TAC l ON l.MaNV=n.MaNV
        WHERE n.MaNV=@MaNVLap AND l.MaCNMoi=@MaCN AND l.NgayBatDau<=CONVERT(date,@now)
          AND (l.NgayKetThuc IS NULL OR l.NgayKetThuc>=CONVERT(date,@now));
        IF @chucVu IS NULL OR @chucVu NOT IN (N'Lễ tân',N'Quản lý chi nhánh',N'Nhân viên bán hàng')
           OR (@chucVu=N'Nhân viên bán hàng' AND @n>0)
            THROW 51114, N'Người lập không có quyền bán các dòng này tại chi nhánh.', 1;
        -- Bỏ qua mã trùng với hóa đơn được nhập từ trước khi có sequence.
        WHILE 1=1
        BEGIN
            SET @so=NEXT VALUE FOR dbo.Seq_HoaDon_N2;
            SET @MaHD='HD'+RIGHT(REPLICATE('0',13)+CONVERT(varchar(13),@so),13);
            IF NOT EXISTS (SELECT 1 FROM dbo.HOA_DON WHERE MaHD=@MaHD) BREAK;
        END;
        INSERT dbo.HOA_DON(MaHD,MaHV,MaCN,MaNVLap,NgayLap,TyLeGiamGia,TongThanhToan,TrangThai)
        VALUES(@MaHD,@MaHV,@MaCN,@MaNVLap,@now,@TyLeGiamGia,0,N'Chờ thanh toán');
        INSERT dbo.CT_HOA_DON_SP(MaHD,MaSP,SoLuong,DonGia)
        SELECT @MaHD,p.MaSP,d.SoLuong,p.GiaBan FROM @sp d JOIN dbo.SAN_PHAM p ON p.MaSP=d.MaSP
        JOIN dbo.TON_KHO k ON k.MaSP=p.MaSP AND k.MaCN=@MaCN
        WHERE k.TrangThai=N'Đang bán' AND k.SoLuongTon>=d.SoLuong;
        IF @@ROWCOUNT<>(SELECT COUNT(*) FROM @sp)
            THROW 51115, N'Sản phẩm không bán tại chi nhánh hoặc không đủ tồn.', 1;
        SET @i=1;
        WHILE @i<=@n
        BEGIN
            SELECT @goi=MaGoi FROM @dsGoi WHERE STT=@i;
            EXEC dbo.SP_GOI_ThemVaoHoaDon @MaHD,@goi;
            SET @i+=1;
        END;
        SELECT @TongThanhToan=Tong FROM dbo.FN_N2_TongHoaDon(@MaHD);
        UPDATE dbo.HOA_DON SET TongThanhToan=@TongThanhToan WHERE MaHD=@MaHD;
        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE()<>0 ROLLBACK;
        THROW;
    END CATCH
END;
GO
-- SP17. Chỉ cấp quyền EXECUTE SP12 cho thu ngân; SP17 là bước nội bộ.
CREATE OR ALTER PROCEDURE dbo.SP_GOI_KichHoat
    @MaHD varchar(15), @NgayThanhToan date, @SoGoiKichHoat int=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @@TRANCOUNT=0 OR @NgayThanhToan IS NULL
        THROW 51170, N'Kích hoạt gói cần giao dịch thanh toán và ngày thanh toán.', 1;
    DECLARE @hv varchar(10), @stt smallint, @loai nvarchar(10), @thang tinyint, @buoi smallint,
            @moc date, @batDau date;
    SELECT @hv=v.MaHV FROM dbo.HOA_DON h JOIN dbo.HOI_VIEN v WITH (UPDLOCK) ON v.MaHV=h.MaHV
    WHERE h.MaHD=@MaHD AND h.TrangThai=N'Chờ thanh toán';
    IF @hv IS NULL THROW 51171, N'Hóa đơn kích hoạt không hợp lệ.', 1;
    SET @SoGoiKichHoat=0;
    WHILE 1=1
    BEGIN
        SELECT TOP (1) @stt=d.STT,@loai=g.LoaiGoi,@thang=g.ThoiHan,@buoi=g.SoBuoiPT
        FROM dbo.DANG_KY_GOI d JOIN dbo.GOI_DICH_VU g ON g.MaGoi=d.MaGoi
        WHERE d.MaHD=@MaHD AND d.TrangThai=N'Chờ kích hoạt' ORDER BY d.STT;
        IF @@ROWCOUNT=0 BREAK;
        IF (@loai<>N'Spa' AND ISNULL(@thang,0)=0) OR (@loai=N'PT 1-1' AND ISNULL(@buoi,0)<=0)
            THROW 51172, N'Cấu hình thời hạn hoặc số buổi PT không hợp lệ.', 1;
        SET @moc=NULL;
        IF @loai<>N'Spa'
            SELECT @moc=MAX(d.NgayHetHan)
            FROM dbo.HOA_DON h JOIN dbo.DANG_KY_GOI d ON d.MaHD=h.MaHD
            JOIN dbo.GOI_DICH_VU g ON g.MaGoi=d.MaGoi
            WHERE h.MaHV=@hv AND (h.TrangThai=N'Đã thanh toán' OR h.MaHD=@MaHD)
              AND d.TrangThai=N'Đang hiệu lực' AND d.NgayHetHan>=@NgayThanhToan
              AND g.LoaiGoi=@loai AND g.ThoiHan>0;
        SET @batDau=COALESCE(DATEADD(day,1,@moc),@NgayThanhToan);
        UPDATE dbo.DANG_KY_GOI SET NgayBatDau=@batDau,
            NgayHetHan=CASE WHEN @loai=N'Spa' THEN @batDau ELSE DATEADD(month,@thang,@batDau) END,
            SoBuoiPTConLai=CASE WHEN @loai=N'PT 1-1' THEN @buoi END, TrangThai=N'Đang hiệu lực'
        WHERE MaHD=@MaHD AND STT=@stt;
        SET @SoGoiKichHoat+=1;
    END;
END;
GO
-- SP12. Khóa hội viên trước khi sửa hóa đơn, cùng thứ tự với job xét hạng.
CREATE OR ALTER PROCEDURE dbo.SP_HOADON_ThanhToanTruKho
    @MaHD varchar(15), @HinhThucTT nvarchar(10), @KetQua int=NULL OUTPUT, @NgayThanhToan datetime2(0)=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @hv varchar(10), @cn varchar(10), @ngay date, @soSP int;
    SET @KetQua=0;
    IF @HinhThucTT IS NULL OR @HinhThucTT NOT IN (N'Tiền mặt',N'VNPay',N'Thẻ')
        THROW 51120, N'Hình thức thanh toán không hợp lệ.', 1;
    BEGIN TRY
        BEGIN TRANSACTION;
        SELECT @hv=MaHV FROM dbo.HOA_DON WHERE MaHD=@MaHD;
        IF NOT EXISTS (SELECT 1 FROM dbo.HOI_VIEN WITH (UPDLOCK) WHERE MaHV=@hv)
            THROW 51121, N'Không tìm thấy hội viên của hóa đơn.', 1;
        SELECT @cn=MaCN FROM dbo.HOA_DON WITH (UPDLOCK)
        WHERE MaHD=@MaHD AND MaHV=@hv AND TrangThai=N'Chờ thanh toán';
        IF @cn IS NULL THROW 51122, N'Hóa đơn không còn chờ thanh toán.', 1;
        SET @NgayThanhToan=SYSDATETIME();
        SET @ngay=CONVERT(date,@NgayThanhToan);
        SELECT @soSP=COUNT(*) FROM dbo.CT_HOA_DON_SP WHERE MaHD=@MaHD;
        IF @soSP=0 AND NOT EXISTS (SELECT 1 FROM dbo.DANG_KY_GOI WHERE MaHD=@MaHD AND TrangThai=N'Chờ kích hoạt')
            THROW 51123, N'Hóa đơn không có dòng để thanh toán.', 1;
        UPDATE k SET SoLuongTon=k.SoLuongTon-c.SoLuong, ThoiDiemCapNhat=@NgayThanhToan
        FROM dbo.TON_KHO k WITH (UPDLOCK) JOIN dbo.CT_HOA_DON_SP c ON c.MaSP=k.MaSP
        WHERE c.MaHD=@MaHD AND k.MaCN=@cn AND k.SoLuongTon>=c.SoLuong AND k.TrangThai=N'Đang bán';
        IF @@ROWCOUNT<>@soSP THROW 51124, N'Kho tại chi nhánh phát hành không đủ hoặc sản phẩm đã ngừng bán.', 1;
        EXEC dbo.SP_GOI_KichHoat @MaHD,@ngay;
        UPDATE dbo.HOA_DON SET TongThanhToan=(SELECT Tong FROM dbo.FN_N2_TongHoaDon(@MaHD)),
            HinhThucThanhToan=@HinhThucTT,NgayThanhToan=@NgayThanhToan,TrangThai=N'Đã thanh toán'
        WHERE MaHD=@MaHD;
        COMMIT;
        SET @KetQua=1;
    END TRY
    BEGIN CATCH
        IF XACT_STATE()<>0 ROLLBACK;
        THROW;
    END CATCH
END;
GO
-- SP03. Mỗi lô chốt thời điểm sau khi đã giữ khóa hội viên. Điểm là tích lũy trọn đời.
CREATE OR ALTER PROCEDURE dbo.SP_JOB_XetHangHoiVien
    @MaHV varchar(10)=NULL, @SoHoiVienCapNhat int=NULL OUTPUT, @SoHoiVienChuyenHang int=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @cuoi varchar(10), @now datetime2(0), @sl int;
    DECLARE @lo TABLE(MaHV varchar(10) PRIMARY KEY, Tien decimal(15,2), HangMoi varchar(10));
    DECLARE @doi TABLE(HangCu varchar(10), HangMoi varchar(10));
    SELECT @SoHoiVienCapNhat=0,@SoHoiVienChuyenHang=0;
    BEGIN TRY
        WHILE 1=1
        BEGIN
            DELETE FROM @lo;
            DELETE FROM @doi;
            BEGIN TRANSACTION;
            INSERT @lo(MaHV) SELECT TOP (500) MaHV FROM dbo.HOI_VIEN WITH (UPDLOCK)
            WHERE (@cuoi IS NULL OR MaHV>@cuoi) AND (@MaHV IS NULL OR MaHV=@MaHV)
            ORDER BY MaHV OPTION (RECOMPILE);
            SET @sl=@@ROWCOUNT;
            IF @sl=0 BEGIN COMMIT; BREAK; END;
            SET @now=SYSDATETIME();
            UPDATE l SET Tien=ISNULL(t.tien,0) FROM @lo l
            CROSS APPLY (SELECT SUM(h.TongThanhToan) AS tien FROM dbo.HOA_DON h
                         WHERE h.MaHV=l.MaHV AND h.TrangThai=N'Đã thanh toán'
                         AND h.NgayThanhToan BETWEEN DATEADD(day,-365,@now) AND @now) t;
            -- Nếu hai hạng cùng ghi cận 15/35 triệu, Gold bao gồm cả hai đầu (RB-HV-03).
            UPDATE l SET HangMoi=t.MaHang FROM @lo l
            OUTER APPLY (SELECT TOP (1) h.MaHang FROM dbo.HANG_HOI_VIEN h
                         WHERE l.Tien>=h.NCTToiThieu AND (h.NCTToiDa IS NULL OR l.Tien<=h.NCTToiDa)
                         ORDER BY CASE WHEN h.TenHang='Gold' THEN 0 ELSE 1 END,h.NCTToiThieu DESC) t;
            IF EXISTS (SELECT 1 FROM @lo WHERE HangMoi IS NULL)
                THROW 51003, N'Bộ ngưỡng hạng không bao phủ số chi tiêu của hội viên.', 1;
            UPDATE v SET TongChiTieu12T=l.Tien,NgayCapNhatChiTieu=@now,MaHang=l.HangMoi
            OUTPUT deleted.MaHang,inserted.MaHang INTO @doi
            FROM dbo.HOI_VIEN v JOIN @lo l ON l.MaHV=v.MaHV;
            COMMIT;
            SET @SoHoiVienCapNhat+=@sl;
            SELECT @SoHoiVienChuyenHang+=COUNT(*) FROM @doi WHERE HangCu<>HangMoi;
            SELECT @cuoi=MAX(MaHV) FROM @lo;
            IF @sl<500 BREAK;
        END;
    END TRY
    BEGIN CATCH
        IF XACT_STATE()<>0 ROLLBACK;
        THROW;
    END CATCH
END;
GO
-- SP13. Chốt theo giờ đóng cửa của ngày vào, kể cả lượt tồn từ hôm trước.
-- Một lượt vào từ giờ đóng cửa trở đi cần đối soát; job báo lỗi sau khi xử lý các CN khác.
CREATE OR ALTER PROCEDURE dbo.SP_JOB_AutoCheckOut
    @MaCN varchar(10)=NULL, @SoLuotDaDong int=NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @now datetime2(0)=SYSDATETIME(),@cn varchar(10),@cuoi varchar(10),@sl int,
            @loi nvarchar(2048)=N'',@mau bigint;
    SET @SoLuotDaDong=0;
    WHILE 1=1
    BEGIN
        SELECT TOP (1) @cn=MaCN FROM dbo.CHI_NHANH
        WHERE (@cuoi IS NULL OR MaCN>@cuoi) AND (@MaCN IS NULL OR MaCN=@MaCN) ORDER BY MaCN;
        IF @@ROWCOUNT=0 BREAK;
        SET @cuoi=@cn;
        BEGIN TRY
            SET @sl=500;
            WHILE @sl=500
            BEGIN
                BEGIN TRANSACTION;
                UPDATE TOP (500) c SET ThoiGianRa=m.dong,MaCuaRa=NULL
                FROM dbo.CHECK_IN c JOIN dbo.CHI_NHANH b ON b.MaCN=c.MaCN
                CROSS APPLY (VALUES (DATEADD(second,DATEDIFF(second,CONVERT(time,'00:00'),b.GioDong),
                                             CONVERT(datetime2(0),CONVERT(date,c.ThoiGianVao))))) m(dong)
                WHERE c.MaCN=@cn AND c.ThoiGianRa IS NULL AND c.ThoiGianVao<m.dong AND m.dong<=@now;
                SET @sl=@@ROWCOUNT;
                COMMIT;
                SET @SoLuotDaDong+=@sl;
            END;
            SELECT @mau=MIN(c.MaCheckIn) FROM dbo.CHECK_IN c JOIN dbo.CHI_NHANH b ON b.MaCN=c.MaCN
            WHERE c.MaCN=@cn AND c.ThoiGianRa IS NULL AND c.ThoiGianVao<=@now
              AND CONVERT(time,c.ThoiGianVao)>=b.GioDong;
            IF @mau IS NOT NULL SET @loi=CONCAT(@loi,N' ',@cn,N' (lượt ',@mau,N' vào từ giờ đóng cửa).');
        END TRY
        BEGIN CATCH
            IF XACT_STATE()<>0 ROLLBACK;
            SET @loi=CONCAT(@loi,N' ',@cn,N' ',ERROR_MESSAGE());
        END CATCH
    END;
    IF @loi<>N'' THROW 51130,@loi,1;
END;
GO
-- SP14. NULL trả về toàn hệ thống. DECIMAL(5,2) theo danh mục.
CREATE OR ALTER FUNCTION dbo.FN_CHECKIN_DemKhachHienTai(@MaCN varchar(10))
RETURNS TABLE AS RETURN
(
    SELECT b.MaCN,c.n AS SoKhachHienTai,b.SucChuaToiDa,
           CONVERT(decimal(5,2),100.0*c.n/NULLIF(b.SucChuaToiDa,0)) AS TyLeLapDay,
           CONVERT(nvarchar(50),CASE WHEN c.n>=b.SucChuaToiDa THEN N'Vượt sức chứa'
                                     WHEN c.n>=0.9*b.SucChuaToiDa THEN N'Sắp đầy' END) AS CanhBao
    FROM dbo.CHI_NHANH b CROSS APPLY (
        SELECT COUNT(*) AS n FROM dbo.CHECK_IN i WHERE i.MaCN=b.MaCN AND i.ThoiGianRa IS NULL
    ) c WHERE @MaCN IS NULL OR b.MaCN=@MaCN
);
GO

/* 
    ==============================
    SP NHÂN SỰ VÀ LỊCH HẸN PT
    ==============================
*/ 

GO
--SP01: Dieu chuyen nhan su
CREATE OR ALTER PROCEDURE SP_DIEUCHUYEN_NHANSU
    @MaNV        VARCHAR(10),
    @MaCNMoi     VARCHAR(10),
    @NgayBatDau  DATE,
    @MaLoi       INT            = 0    OUTPUT,
    @ThongBao    NVARCHAR(255)  = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON; --Nếu lỗi: ROLLBACK toàn bộ Transaction

    DECLARE @MaCNCu   VARCHAR(10), 
            @NgayBDCu DATE;        

    -- Biến bảng không bị ROLLBACK xóa, dùng để trả danh sách lịch PT cần xử lý
    DECLARE @LichCanXuLy TABLE (MaLH INT, NgayGioTap DATETIME2(0));

    BEGIN TRY
        BEGIN TRAN;

        -- Kiểm tra dữ liệu vào tồn tại
        IF NOT EXISTS (SELECT 1 FROM NHAN_VIEN WHERE MaNV = @MaNV)
            THROW 50040, N'Nhân viên không tồn tại', 1;

        IF NOT EXISTS (SELECT 1 FROM CHI_NHANH WHERE MaCN = @MaCNMoi)
            THROW 50045, N'Chi nhánh mới không tồn tại', 1;

        -- Khóa toàn bộ kỳ công tác của nhân viên đến hết giao dịch
        -- (chặn 2 người cùng điều chuyển 1 nhân viên, kể cả khi chưa có kỳ nào)
        SELECT @MaNV = MaNV
        FROM   LICH_SU_CONG_TAC WITH (UPDLOCK, HOLDLOCK)
        WHERE  MaNV = @MaNV;

        -- Kỳ đang mở (nếu có)
        SELECT @MaCNCu   = MaCNMoi,
               @NgayBDCu = NgayBatDau
        FROM   LICH_SU_CONG_TAC
        WHERE  MaNV = @MaNV
          AND  NgayKetThuc IS NULL;

        -- Chi nhánh mới phải khác chi nhánh cũ
        IF @MaCNCu = @MaCNMoi
            THROW 50041, N'Chi nhánh mới trùng chi nhánh hiện tại', 1;

        -- Không chồng lấn: kỳ mới phải bắt đầu sau mọi kỳ đã có
        IF EXISTS (
            SELECT 1
            FROM   LICH_SU_CONG_TAC
            WHERE  MaNV = @MaNV
              AND  NgayBatDau >= @NgayBatDau
        )
            THROW 50042, N'Ngày bắt đầu kỳ mới phải sau ngày bắt đầu kỳ công tác hiện tại', 1;

        -- HLV còn lịch 'Đã đặt' tại chi nhánh cũ từ ngày điều chuyển
        IF @MaCNCu IS NOT NULL
        BEGIN
            INSERT INTO @LichCanXuLy (MaLH, NgayGioTap)
            SELECT MaLH, NgayGioTap
            FROM   LICH_HEN_PT
            WHERE  MaHLV      = @MaNV
              AND  MaCN       = @MaCNCu
              AND  TrangThai  = N'Đã đặt'
              AND  NgayGioTap >= @NgayBatDau;

            IF @@ROWCOUNT > 0
                THROW 50043, N'HLV còn lịch hẹn Đã đặt tại chi nhánh cũ, cần xử lý trước khi điều chuyển', 1;
        END;

        -- Đóng kỳ cũ vào ngày liền trước kỳ mới (phải làm TRƯỚC khi mở kỳ mới)
        IF @MaCNCu IS NOT NULL
            UPDATE LICH_SU_CONG_TAC
            SET    NgayKetThuc = DATEADD(DAY, -1, @NgayBatDau)
            WHERE  MaNV       = @MaNV
              AND  NgayBatDau = @NgayBDCu;

        -- Mở kỳ mới (kỳ đầu tiên thì MaCNCu = NULL)
        INSERT INTO LICH_SU_CONG_TAC (MaNV, NgayBatDau, NgayKetThuc, MaCNCu, MaCNMoi)
        VALUES (@MaNV, @NgayBatDau, NULL, @MaCNCu, @MaCNMoi);

        COMMIT;

        SET @MaLoi    = 0;
        SET @ThongBao = CASE WHEN @MaCNCu IS NULL
                             THEN N'Tạo kỳ công tác đầu tiên thành công'
                             ELSE N'Điều chuyển thành công' END;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;

        SET @MaLoi    = ERROR_NUMBER();
        SET @ThongBao = CASE WHEN ERROR_NUMBER() BETWEEN 50040 AND 50049
                             THEN ERROR_MESSAGE()
                             ELSE LEFT(N'Lỗi hệ thống: ' + ERROR_MESSAGE(), 255) END;
    END CATCH;

    -- Result set 1: kết quả
    SELECT @MaNV AS MaNV, @NgayBatDau AS NgayBatDau, @MaLoi AS MaLoi, @ThongBao AS ThongBao;

    -- Result set 2: danh sách lịch PT cần xử lý (chỉ khi lỗi 50043)
    IF @MaLoi = 50043
        SELECT MaLH, NgayGioTap FROM @LichCanXuLy ORDER BY NgayGioTap;
END;
GO

GO
--SP06: ĐẶT LỊCH HẸN PT
CREATE OR ALTER PROCEDURE SP_LICHHEN_DatLich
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
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;

    DECLARE @NgayTap     DATE         = CAST(@NgayGioTap AS DATE),
            @GioTap      TIME(0)      = CAST(@NgayGioTap AS TIME(0)),
            @KetThuc     DATETIME2(0) = DATEADD(MINUTE, 60, @NgayGioTap),
            @BatDauTruoc DATETIME2(0) = DATEADD(MINUTE, -60, @NgayGioTap);

    DECLARE @MaHVGoi      VARCHAR(10),
            @Loai         NVARCHAR(20),
            @TrangThaiGoi NVARCHAR(20),
            @NgayBD       DATE,
            @NgayHH       DATE,
            @SoBuoi       INT;

    SET @MaLH = NULL;

    BEGIN TRY
        -- Đặt trước ít nhất 24 giờ (kiểm tra trước khi mở giao dịch để từ chối sớm)
        IF DATEDIFF(MINUTE, SYSDATETIME(), @NgayGioTap) < 1440
            THROW 50170, N'Phải đặt lịch trước giờ tập ít nhất 24 giờ', 1;

        BEGIN TRAN;

        -- Toàn bộ buổi 60 phút nằm trong giờ hoạt động của chi nhánh
        IF NOT EXISTS (
            SELECT 1
            FROM   CHI_NHANH
            WHERE  MaCN = @MaCN
              AND  TrangThai = N'Đang hoạt động'
              AND  @GioTap >= GioMo
              AND  DATEDIFF(MINUTE, @GioTap, GioDong) >= 60
        )
            THROW 50173, N'Buổi tập 60 phút phải nằm trong giờ hoạt động của chi nhánh', 1;

        -- HLV có kỳ công tác bao phủ ngày tập tại đúng chi nhánh
        IF NOT EXISTS (
            SELECT 1
            FROM   LICH_SU_CONG_TAC
            WHERE  MaNV       = @MaHLV
              AND  MaCNMoi    = @MaCN
              AND  NgayBatDau <= @NgayTap
              AND  (NgayKetThuc IS NULL OR NgayKetThuc >= @NgayTap)
        )
            THROW 50174, N'HLV không công tác tại chi nhánh vào ngày tập', 1;

        -- Khóa dòng gói (MaHD, STT) rồi kiểm tra
        SELECT @MaHVGoi      = hd.MaHV,
               @Loai         = g.LoaiGoi,
               @TrangThaiGoi = dkg.TrangThai,
               @NgayBD       = dkg.NgayBatDau,
               @NgayHH       = dkg.NgayHetHan,
               @SoBuoi       = dkg.SoBuoiPTConLai
        FROM   DANG_KY_GOI dkg WITH (UPDLOCK, HOLDLOCK)
        JOIN   HOA_DON     hd ON hd.MaHD = dkg.MaHD
        JOIN   GOI_DICH_VU g  ON g.MaGoi = dkg.MaGoi
        WHERE  dkg.MaHD = @MaHD
          AND  dkg.STT  = @STT;

        IF @MaHVGoi IS NULL OR @MaHVGoi <> @MaHV
            THROW 50172, N'Gói không tồn tại hoặc không thuộc hội viên', 1;

        IF @Loai <> N'PT 1-1'
            THROW 50172, N'Gói không phải gói PT 1-1', 1;

        IF @TrangThaiGoi <> N'Đang hiệu lực' OR @NgayTap NOT BETWEEN @NgayBD AND @NgayHH
            THROW 50172, N'Gói không còn hiệu lực vào ngày tập', 1;

        IF ISNULL(@SoBuoi, 0) <= 0
            THROW 50177, N'Gói đã hết buổi PT', 1;

        -- Không giao nhau 60 phút với lịch khác của HLV (bỏ qua lịch 'Hủy')
        IF EXISTS (
            SELECT 1
            FROM   LICH_HEN_PT WITH (UPDLOCK)
            WHERE  MaHLV      = @MaHLV
              AND  TrangThai  <> N'Hủy'
              AND  NgayGioTap > @BatDauTruoc
              AND  NgayGioTap < @KetThuc
        )
            THROW 50175, N'HLV đã có lịch giao nhau với khung giờ này', 1;

        -- Không giao nhau 60 phút với lịch khác của hội viên (bỏ qua lịch 'Hủy')
        IF EXISTS (
            SELECT 1
            FROM   LICH_HEN_PT lh WITH (UPDLOCK)
            JOIN   HOA_DON     h  ON h.MaHD = lh.MaHD
            WHERE  h.MaHV        = @MaHV
              AND  lh.TrangThai  <> N'Hủy'
              AND  lh.NgayGioTap > @BatDauTruoc
              AND  lh.NgayGioTap < @KetThuc
        )
            THROW 50176, N'Hội viên đã có lịch giao nhau với khung giờ này', 1;

        -- Giảm đúng một buổi (chỉ khi còn > 0) và tạo lịch 'Đã đặt'
        UPDATE DANG_KY_GOI
        SET    SoBuoiPTConLai = SoBuoiPTConLai - 1
        WHERE  MaHD = @MaHD
          AND  STT  = @STT
          AND  SoBuoiPTConLai > 0;

        IF @@ROWCOUNT <> 1
            THROW 50177, N'Gói đã hết buổi PT', 1;

        INSERT INTO LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai)
        VALUES (@MaHD, @STT, @MaCN, @MaHLV, @NgayGioTap, N'Đã đặt');

        SET @MaLH = SCOPE_IDENTITY();

        COMMIT;

        SET @KetQua = N'Đặt lịch thành công';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;

        SET @MaLH   = NULL;
        SET @KetQua = CASE
                          WHEN ERROR_NUMBER() BETWEEN 50170 AND 50179 THEN ERROR_MESSAGE()
                          WHEN ERROR_NUMBER() = 1205 THEN N'Có yêu cầu khác đang đặt cùng lúc, vui lòng thử lại'
                          ELSE LEFT(N'Lỗi hệ thống: ' + ERROR_MESSAGE(), 100)
                      END;
    END CATCH;

    SELECT @MaLH AS MaLH, @KetQua AS KetQua;
END;
GO

GO
--SP07: HỦY LỊCH HẸN PT
CREATE OR ALTER PROCEDURE SP_LICHHEN_HuyLich
    @MaLH       INT,
    @TrangThai  NVARCHAR(50) = NULL OUTPUT,
    @HoanBuoi   BIT          = 0    OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @MaHD        VARCHAR(15),
            @STT         SMALLINT,
            @NgayGioTap  DATETIME2(0),
            @TrangThaiCu NVARCHAR(50),
            @Now         DATETIME2(0) = SYSDATETIME();

    BEGIN TRY
        BEGIN TRAN;

        -- (1) Khóa dòng lịch: hủy và xác nhận hoàn thành không thể cùng thành công
        SELECT @MaHD        = MaHD,
               @STT         = STT,
               @NgayGioTap  = NgayGioTap,
               @TrangThaiCu = TrangThai
        FROM   LICH_HEN_PT WITH (UPDLOCK, ROWLOCK)
        WHERE  MaLH = @MaLH;

        IF @TrangThaiCu IS NULL
            THROW 50180, N'Lịch hẹn không tồn tại', 1;

        IF @TrangThaiCu <> N'Đã đặt'
            THROW 50181, N'Lịch hẹn không còn ở trạng thái Đã đặt', 1;

        -- (2) Còn dưới 24 giờ trước giờ tập thì từ chối hủy, lịch giữ nguyên 'Đã đặt'
        IF @Now > DATEADD(HOUR, -24, @NgayGioTap)
            THROW 50184, N'Chỉ được hủy lịch trước giờ tập ít nhất 24 giờ', 1;

        -- (3) Chuyển sang 'Hủy' để giải phóng khung giờ HLV
        UPDATE LICH_HEN_PT
        SET    TrangThai = N'Hủy'
        WHERE  MaLH = @MaLH
          AND  TrangThai = N'Đã đặt';

        IF @@ROWCOUNT <> 1
            THROW 50182, N'Không cập nhật được trạng thái lịch hẹn', 1;

        -- (4) Hủy hợp lệ thì luôn hoàn đúng 1 buổi
        SET @HoanBuoi = 1;

        UPDATE DANG_KY_GOI
        SET    SoBuoiPTConLai = SoBuoiPTConLai + 1
        WHERE  MaHD = @MaHD
          AND  STT  = @STT;

        IF @@ROWCOUNT <> 1
            THROW 50183, N'Không hoàn được buổi cho gói', 1;

        -- (5) Trạng thái lịch và số buổi được ghi trong cùng giao dịch
        COMMIT;

        SET @TrangThai = N'Hủy';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        SET @TrangThai = NULL;
        SET @HoanBuoi  = 0;
        THROW;   -- trả lỗi (mã + thông báo) về cho API
    END CATCH;

    SELECT @MaLH AS MaLH, @TrangThai AS TrangThai, @HoanBuoi AS HoanBuoi;
END;
GO

GO
--SP08: XÁC NHẬN HOÀN THÀNH LỊCH TẬP
CREATE OR ALTER PROCEDURE SP_LICHHEN_XacNhanHoanThanh
    @MaLH          INT,
    @TrangThaiMoi  NVARCHAR(50) = NULL OUTPUT,
    @SoBuoiConLai  INT          = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @MaHD        VARCHAR(15),
            @STT         SMALLINT,
            @NgayGioTap  DATETIME2(0),
            @TrangThaiCu NVARCHAR(50),
            @Now         DATETIME2(0) = SYSDATETIME();

    BEGIN TRY
        BEGIN TRAN;

        -- (1) Khóa dòng lịch và kiểm tra trạng thái 'Đã đặt'
        SELECT @MaHD        = MaHD,
               @STT         = STT,
               @NgayGioTap  = NgayGioTap,
               @TrangThaiCu = TrangThai
        FROM   LICH_HEN_PT WITH (UPDLOCK, ROWLOCK)
        WHERE  MaLH = @MaLH;

        IF @TrangThaiCu IS NULL
            THROW 50190, N'Lịch hẹn không tồn tại', 1;

        IF @TrangThaiCu <> N'Đã đặt'
            THROW 50192, N'Lịch hẹn không còn ở trạng thái Đã đặt', 1;

        -- (2) Chỉ xác nhận sau khi đủ 60 phút kể từ giờ tập
        IF @Now < DATEADD(MINUTE, 60, @NgayGioTap)
            THROW 50193, N'Buổi tập chưa kết thúc, chưa thể xác nhận', 1;

        -- (3) Chuyển sang 'Đã hoàn thành'
        UPDATE LICH_HEN_PT
        SET    TrangThai = N'Đã hoàn thành'
        WHERE  MaLH = @MaLH
          AND  TrangThai = N'Đã đặt';

        IF @@ROWCOUNT <> 1
            THROW 50194, N'Không cập nhật được trạng thái lịch hẹn', 1;

        -- (4) Đọc số buổi còn lại (không thay đổi, vì đã trừ khi đặt lịch)
        SELECT @SoBuoiConLai = SoBuoiPTConLai
        FROM   DANG_KY_GOI
        WHERE  MaHD = @MaHD
          AND  STT  = @STT;

        COMMIT;

        SET @TrangThaiMoi = N'Đã hoàn thành';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        SET @TrangThaiMoi = NULL;
        SET @SoBuoiConLai = NULL;
        THROW;
    END CATCH;

    SELECT @MaLH AS MaLH, @TrangThaiMoi AS TrangThaiMoi, @SoBuoiConLai AS SoBuoiConLai;
END;
GO

/*
    SP CHEKC IN _ CHECK OUT
*/

GO
--SP09: CHECK IN
CREATE OR ALTER PROCEDURE SP_CHECKIN_QuetVao
    @MaHV        VARCHAR(10),
    @MaCuaVao    VARCHAR(10),
    @LoaiVao     NVARCHAR(10),                    -- N'Gym', N'Yoga', N'GroupX', N'PT 1-1', N'Spa'
    @KetQua      INT            = 0    OUTPUT,    -- 1: Mở cổng, 0: Chặn
    @ThongBao    NVARCHAR(255)  = NULL OUTPUT,
    @TenHoiVien  NVARCHAR(100)  = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Now      DATETIME2(0) = SYSDATETIME(),
            @Today    DATE         = CAST(SYSDATETIME() AS DATE),
            @MaCN     VARCHAR(10),
            @MaHD     VARCHAR(15),
            @STT      SMALLINT,
            @VaoTruoc DATETIME2(0),
            @Loi      NVARCHAR(255);

    SET @KetQua = 0;

    BEGIN TRY
        -- (0) Loại dịch vụ hội viên chọn khi quét
        IF @LoaiVao IS NULL OR @LoaiVao NOT IN (N'Gym', N'Yoga', N'GroupX', N'PT 1-1', N'Spa')
            THROW 50216, N'Loại dịch vụ không hợp lệ', 1;

        -- (1) Hội viên và chi nhánh của cửa vào
        SELECT @TenHoiVien = HoTen
        FROM   HOI_VIEN
        WHERE  MaHV = @MaHV;

        IF @TenHoiVien IS NULL
            THROW 50210, N'Không tìm thấy hội viên', 1;

        SELECT @MaCN = ck.MaCN
        FROM   CUA_KIEM_SOAT ck
        JOIN   CHI_NHANH     cn ON cn.MaCN = ck.MaCN
        WHERE  ck.MaCua = @MaCuaVao
          AND  cn.TrangThai = N'Đang hoạt động';

        IF @MaCN IS NULL
            THROW 50211, N'Cửa vào không hợp lệ hoặc chi nhánh ngừng hoạt động', 1;

        -- (3) Anti-passback: còn lượt mở ở bất kỳ chi nhánh nào
        IF EXISTS (SELECT 1 FROM CHECK_IN WHERE MaHV = @MaHV AND ThoiGianRa IS NULL)
            THROW 50212, N'Hội viên đang có lượt vào chưa quét ra', 1;

        -- (3) Anti-passback: lần vào trước cách chưa đủ 5 phút (300 giây)
        SELECT TOP 1 @VaoTruoc = ThoiGianVao
        FROM   CHECK_IN
        WHERE  MaHV = @MaHV
        ORDER BY ThoiGianVao DESC;

        IF @VaoTruoc IS NOT NULL AND DATEDIFF(SECOND, @VaoTruoc, @Now) < 300
            THROW 50213, N'Quét lại quá nhanh, vui lòng chờ đủ 5 phút', 1;

        -- (2) Chỉ kiểm tra đúng quyền của loại dịch vụ đã chọn
        IF @LoaiVao IN (N'Gym', N'Yoga', N'GroupX')
        BEGIN
            -- Gói Gym / Yoga / GroupX đúng loại, còn hiệu lực hôm nay
            -- MIN giữ thứ tự ưu tiên hết hạn sớm mà không cần sort cấp bộ nhớ.
            ;WITH GoiHopLe AS (
                SELECT dkg.MaHD, dkg.STT, dkg.NgayHetHan
                FROM HOA_DON hd
                JOIN DANG_KY_GOI dkg ON dkg.MaHD = hd.MaHD
                JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
                WHERE hd.MaHV = @MaHV
                  AND g.LoaiGoi = @LoaiVao
                  AND dkg.TrangThai = N'Đang hiệu lực'
                  AND @Today BETWEEN dkg.NgayBatDau AND dkg.NgayHetHan
            )
            SELECT TOP (1) @MaHD = MaHD, @STT = STT
            FROM GoiHopLe
            WHERE NgayHetHan = (SELECT MIN(NgayHetHan) FROM GoiHopLe);

            IF @MaHD IS NULL
            BEGIN
                SET @Loi = N'Không có gói ' + @LoaiVao + N' còn hiệu lực';
                THROW 50214, @Loi, 1;
            END;
        END
        ELSE IF @LoaiVao = N'PT 1-1'
        BEGIN
            -- Lịch PT 'Đã đặt' đúng chi nhánh, vào sớm tối đa 30 phút
            SELECT TOP 1 @MaHD = lh.MaHD, @STT = lh.STT
            FROM   LICH_HEN_PT lh
            JOIN   HOA_DON hd ON hd.MaHD = lh.MaHD
            WHERE  hd.MaHV = @MaHV
              AND  lh.MaCN = @MaCN
              AND  lh.TrangThai = N'Đã đặt'
              AND  @Now BETWEEN DATEADD(MINUTE, -30, lh.NgayGioTap) AND lh.NgayGioTap
            ORDER BY lh.NgayGioTap;

            IF @MaHD IS NULL
                THROW 50214, N'Không có lịch PT tại chi nhánh này trong 30 phút tới', 1;
        END
        ELSE  -- N'Spa'
        BEGIN
            -- Vé Spa đúng ngày, chưa dùng
            SELECT TOP 1 @MaHD = dkg.MaHD, @STT = dkg.STT
            FROM   HOA_DON hd
            JOIN   DANG_KY_GOI dkg ON dkg.MaHD = hd.MaHD
            JOIN   GOI_DICH_VU g   ON g.MaGoi  = dkg.MaGoi
            WHERE  hd.MaHV = @MaHV
              AND  g.LoaiGoi = N'Spa'
              AND  dkg.TrangThai = N'Đang hiệu lực'
              AND  dkg.DaSuDungSpa = 0
              AND  dkg.NgayBatDau = @Today;

            IF @MaHD IS NULL
                THROW 50214, N'Không có vé Spa hợp lệ hôm nay', 1;
        END;

        BEGIN TRAN;

        -- (5) Vé Spa: cập nhật có điều kiện, chỉ một yêu cầu được dùng vé
        IF @LoaiVao = N'Spa'
        BEGIN
            UPDATE DANG_KY_GOI
            SET    DaSuDungSpa = 1
            WHERE  MaHD = @MaHD
              AND  STT  = @STT
              AND  DaSuDungSpa = 0;

            IF @@ROWCOUNT = 0
                THROW 50215, N'Vé Spa đã được sử dụng', 1;
        END;

        -- (4) Ghi lượt vào kèm gói dùng để vào
        INSERT INTO CHECK_IN (MaHV, MaCN, MaCuaVao, MaHD, STT, ThoiGianVao)
        VALUES (@MaHV, @MaCN, @MaCuaVao, @MaHD, @STT, @Now);

        COMMIT;

        -- (6) Mở cổng sau khi giao dịch thành công
        SET @KetQua   = 1;
        SET @ThongBao = N'Mời vào';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;   -- giữ nguyên vé Spa, không ghi lượt vào

        SET @KetQua   = 0;
        SET @ThongBao = CASE
                            WHEN ERROR_NUMBER() BETWEEN 50210 AND 50219 THEN ERROR_MESSAGE()
                            WHEN ERROR_NUMBER() IN (2601, 2627) THEN N'Hội viên đang có lượt vào chưa quét ra'
                            ELSE LEFT(N'Lỗi hệ thống: ' + ERROR_MESSAGE(), 255)
                        END;
    END CATCH;

    SELECT @KetQua AS KetQua, @ThongBao AS ThongBao, @TenHoiVien AS TenHoiVien;
END;
GO

GO
--SP10: CHECK OUT
CREATE OR ALTER PROCEDURE SP_CHECKIN_QuetRa
    @MaHV          VARCHAR(10),
    @MaCuaRa       VARCHAR(10),
    @KetQua        INT            = 0    OUTPUT,   -- 1: Mở cửa ra, 0: Chặn
    @ThoiLuongTap  INT            = NULL OUTPUT,   -- phút
    @ThongBao      NVARCHAR(255)  = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Now         DATETIME2(0) = SYSDATETIME(),
            @MaCNCua     VARCHAR(10),
            @MaCheckIn   BIGINT,
            @MaCN        VARCHAR(10),
            @ThoiGianVao DATETIME2(0);

    SET @KetQua       = 0;
    SET @ThoiLuongTap = NULL;

    BEGIN TRY
        SELECT @MaCNCua = MaCN
        FROM   CUA_KIEM_SOAT
        WHERE  MaCua = @MaCuaRa;

        IF @MaCNCua IS NULL
            THROW 50220, N'Cửa ra không hợp lệ', 1;

        BEGIN TRAN;

        -- (1) Tìm và khóa lượt đang mở của hội viên
        SELECT TOP 1
               @MaCheckIn   = MaCheckIn,
               @MaCN        = MaCN,
               @ThoiGianVao = ThoiGianVao
        FROM   CHECK_IN WITH (UPDLOCK, ROWLOCK)
        WHERE  MaHV = @MaHV
          AND  ThoiGianRa IS NULL
        ORDER BY ThoiGianVao DESC;

        IF @MaCheckIn IS NULL
            THROW 50221, N'Thẻ chưa check-in, không có lượt vào đang mở', 1;

        IF @MaCN <> @MaCNCua
            THROW 50222, N'Cửa ra không thuộc chi nhánh của lượt vào', 1;

        IF @Now <= @ThoiGianVao
            THROW 50223, N'Thời điểm ra phải sau thời điểm vào', 1;

        -- (2) Chỉ cập nhật ThoiGianRa và MaCuaRa
        UPDATE CHECK_IN
        SET    ThoiGianRa = @Now,
               MaCuaRa    = @MaCuaRa
        WHERE  MaCheckIn  = @MaCheckIn
          AND  ThoiGianRa IS NULL;

        IF @@ROWCOUNT <> 1
            THROW 50224, N'Không cập nhật được lượt ra', 1;

        COMMIT;

        -- (3) Tính thời lượng tập và mở cửa
        SET @ThoiLuongTap = DATEDIFF(MINUTE, @ThoiGianVao, @Now);
        SET @KetQua       = 1;
        SET @ThongBao     = N'Mời ra';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;

        SET @KetQua       = 0;
        SET @ThoiLuongTap = NULL;
        SET @ThongBao     = CASE
                                WHEN ERROR_NUMBER() BETWEEN 50220 AND 50229 THEN ERROR_MESSAGE()
                                ELSE LEFT(N'Lỗi hệ thống: ' + ERROR_MESSAGE(), 255)
                            END;
    END CATCH;

    SELECT @KetQua AS KetQua, @ThoiLuongTap AS ThoiLuongTap, @ThongBao AS ThongBao;
END;
GO

/*
    SP HOA HỒNG VÀ LƯƠNG
*/

GO
--SP02: TÍNH HOA HỒNG
CREATE OR ALTER PROCEDURE SP_HOAHONG_Tinh
    @MaHLV           VARCHAR(10),
    @Thang           TINYINT,
    @Nam             SMALLINT,
    @SoBuoi          INT            = NULL OUTPUT,
    @TongTien        DECIMAL(15,0)  = NULL OUTPUT,
    @TrangThaiDuyet  NVARCHAR(10)   = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

    DECLARE @DonGia DECIMAL(15,0),
            @Tu     DATETIME2(0),
            @Den    DATETIME2(0);

    -- Chi tiết theo chi nhánh nơi buổi tập diễn ra
    DECLARE @ChiTiet TABLE (MaCN VARCHAR(10), SoBuoi INT, TongTien DECIMAL(15,0));

    SET @TrangThaiDuyet = NULL;

    BEGIN TRY
        -- Kiểm tra kỳ và HLV
        IF @Thang NOT BETWEEN 1 AND 12
           OR @Nam NOT BETWEEN 2000 AND 2100
           OR DATEFROMPARTS(@Nam, @Thang, 1) > CAST(GETDATE() AS DATE)
            THROW 50065, N'Kỳ tính hoa hồng không hợp lệ', 1;

        SELECT @DonGia = DonGiaHoaHong
        FROM   HLV
        WHERE  MaNV = @MaHLV;

        IF @DonGia IS NULL
            THROW 50064, N'HLV không tồn tại', 1;

        SET @Tu  = DATEFROMPARTS(@Nam, @Thang, 1);
        SET @Den = DATEADD(MONTH, 1, @Tu);

        BEGIN TRAN;

        -- (1)(2) Tổng hợp buổi 'Đã hoàn thành' theo LICH_HEN_PT.MaCN
        INSERT INTO @ChiTiet (MaCN, SoBuoi, TongTien)
        SELECT MaCN, COUNT(*), COUNT(*) * @DonGia
        FROM   LICH_HEN_PT
        WHERE  MaHLV      = @MaHLV
          AND  TrangThai  = N'Đã hoàn thành'
          AND  NgayGioTap >= @Tu
          AND  NgayGioTap <  @Den
        GROUP BY MaCN;

        SELECT @SoBuoi   = ISNULL(SUM(SoBuoi), 0),
               @TongTien = ISNULL(SUM(TongTien), 0)
        FROM   @ChiTiet;

        -- (3) Khóa dòng tổng tháng (MaNV, Thang, Nam)
        SELECT @TrangThaiDuyet = TrangThaiDuyet
        FROM   HOA_HONG_HLV WITH (UPDLOCK, HOLDLOCK)
        WHERE  MaNV = @MaHLV
          AND  Thang = @Thang
          AND  Nam = @Nam;

        IF @TrangThaiDuyet IS NULL
            INSERT INTO HOA_HONG_HLV (MaNV, Thang, Nam, SoBuoi, TongTien, TrangThaiDuyet)
            VALUES (@MaHLV, @Thang, @Nam, @SoBuoi, @TongTien, N'Chưa duyệt');
        ELSE IF @TrangThaiDuyet = N'Chưa duyệt'
            UPDATE HOA_HONG_HLV
            SET    SoBuoi   = @SoBuoi,
                   TongTien = @TongTien
            WHERE  MaNV = @MaHLV
              AND  Thang = @Thang
              AND  Nam = @Nam
              AND  TrangThaiDuyet = N'Chưa duyệt';
        -- Dòng 'Đã duyệt': giữ nguyên

        -- (4) Đọc lại tổng tháng đã lưu
        SELECT @SoBuoi         = SoBuoi,
               @TongTien       = TongTien,
               @TrangThaiDuyet = TrangThaiDuyet
        FROM   HOA_HONG_HLV
        WHERE  MaNV = @MaHLV
          AND  Thang = @Thang
          AND  Nam = @Nam;

        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        THROW;
    END CATCH;

    -- Result set 1: tổng tháng
    SELECT @MaHLV AS MaNV, @Thang AS Thang, @Nam AS Nam,
           @SoBuoi AS SoBuoi, @TongTien AS TongTien, @TrangThaiDuyet AS TrangThaiDuyet;

    -- Result set 2: chi tiết theo chi nhánh
    SELECT MaCN, SoBuoi, TongTien
    FROM   @ChiTiet
    ORDER BY MaCN;
END;
GO

/*--SP15: DUYỆT HOA HỒNG HVL
CREATE PROCEDURE SP_HOAHONG_Duyet
    @MaNV            VARCHAR(10),
    @Thang           TINYINT,
    @Nam             SMALLINT,
    @MaQLDuyet       VARCHAR(10)   OUTPUT,
    @TrangThaiDuyet  NVARCHAR(10)  = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;

    DECLARE @CuoiThang   DATE,
            @MaCNHLV     VARCHAR(10),
            @TrangThaiCu NVARCHAR(10);

    SET @TrangThaiDuyet = NULL;

    BEGIN TRY
        IF @Thang NOT BETWEEN 1 AND 12 OR @Nam NOT BETWEEN 2000 AND 2100
            THROW 50065, N'Kỳ hoa hồng không hợp lệ', 1;

        SET @CuoiThang = EOMONTH(DATEFROMPARTS(@Nam, @Thang, 1));

        BEGIN TRAN;

        -- (1) Người duyệt có chức vụ 'Quản lý chi nhánh'
        IF NOT EXISTS (
            SELECT 1
            FROM   NHAN_VIEN
            WHERE  MaNV   = @MaQLDuyet
              AND  ChucVu = N'Quản lý chi nhánh'
        )
            THROW 50060, N'Người duyệt không phải Quản lý chi nhánh', 1;

        -- (1) Quản lý đúng chi nhánh nơi HLV công tác vào cuối tháng
        SELECT @MaCNHLV = MaCNMoi
        FROM   LICH_SU_CONG_TAC
        WHERE  MaNV       = @MaNV
          AND  NgayBatDau <= @CuoiThang
          AND  (NgayKetThuc IS NULL OR NgayKetThuc >= @CuoiThang);

        IF @MaCNHLV IS NULL
           OR NOT EXISTS (SELECT 1 FROM CHI_NHANH WHERE MaCN = @MaCNHLV AND MaQL = @MaQLDuyet)
            THROW 50061, N'Người duyệt không quản lý chi nhánh của HLV vào cuối tháng', 1;

        -- (2)(3) Chỉ duyệt dòng 'Chưa duyệt'; giữ nguyên SoBuoi, TongTien
        UPDATE HOA_HONG_HLV
        SET    TrangThaiDuyet = N'Đã duyệt',
               MaQLDuyet      = @MaQLDuyet
        WHERE  MaNV  = @MaNV
          AND  Thang = @Thang
          AND  Nam   = @Nam
          AND  TrangThaiDuyet = N'Chưa duyệt';

        IF @@ROWCOUNT = 0
        BEGIN
            SELECT @TrangThaiCu = TrangThaiDuyet
            FROM   HOA_HONG_HLV
            WHERE  MaNV  = @MaNV
              AND  Thang = @Thang
              AND  Nam   = @Nam;

            IF @TrangThaiCu IS NULL
                THROW 50062, N'Chưa có hoa hồng của HLV trong tháng này', 1;

            THROW 50066, N'Hoa hồng tháng này đã được duyệt', 1;
        END;

        COMMIT;

        SET @TrangThaiDuyet = N'Đã duyệt';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        THROW;
    END CATCH;

    SELECT @MaNV AS MaNV, @Thang AS Thang, @Nam AS Nam,
           @TrangThaiDuyet AS TrangThaiDuyet, @MaQLDuyet AS MaQLDuyet;
END;
GO
*/

GO
--SP15 (option thay thế) DUYỆT LƯƠNG
CREATE OR ALTER PROCEDURE SP_BANGLUONG_Duyet
    @MaCN         VARCHAR(10),
    @Thang        TINYINT,
    @Nam          SMALLINT,
    @MaQLDuyet    VARCHAR(10),
    @MaNV         VARCHAR(10) = NULL,      -- NULL: duyệt cả chi nhánh; có giá trị: duyệt một nhân viên
    @SoDongDuyet  INT         = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;

    DECLARE @CuoiThang DATE;
    DECLARE @DuocDuyet TABLE (MaNV VARCHAR(10) PRIMARY KEY);

    SET @SoDongDuyet = 0;

    BEGIN TRY
        -- (1) Kiểm tra kỳ lương và chi nhánh
        IF @Thang NOT BETWEEN 1 AND 12
           OR @Nam NOT BETWEEN 2000 AND 2100
           OR DATEFROMPARTS(@Nam, @Thang, 1) > CAST(GETDATE() AS DATE)
            THROW 50033, N'Kỳ lương không hợp lệ', 1;

        IF NOT EXISTS (SELECT 1 FROM CHI_NHANH WHERE MaCN = @MaCN)
            THROW 50032, N'Chi nhánh không tồn tại', 1;

        SET @CuoiThang = EOMONTH(DATEFROMPARTS(@Nam, @Thang, 1));

        BEGIN TRAN;

        -- (2) Khóa và lấy các dòng lương 'Chưa duyệt' của nhân viên thuộc chi nhánh vào cuối tháng
        INSERT INTO @DuocDuyet (MaNV)
        SELECT bl.MaNV
        FROM   BANG_LUONG bl WITH (UPDLOCK, HOLDLOCK)
        JOIN   LICH_SU_CONG_TAC ls
               ON  ls.MaNV       = bl.MaNV
               AND ls.MaCNMoi    = @MaCN
               AND ls.NgayBatDau <= @CuoiThang
               AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= @CuoiThang)
        WHERE  bl.Thang = @Thang
          AND  bl.Nam   = @Nam
          AND  bl.TrangThaiDuyet = N'Chưa duyệt'
          AND  (@MaNV IS NULL OR bl.MaNV = @MaNV);

        IF @@ROWCOUNT = 0
            THROW 50036, N'Không có bảng lương nào đang chờ duyệt', 1;

        -- (3) Hoa hồng trong bảng lương phải khớp số hoa hồng hiện tại
        --     (tránh trường hợp tính lại hoa hồng sau khi đã lập lương)
        IF EXISTS (
            SELECT 1
            FROM   BANG_LUONG bl
            JOIN   @DuocDuyet d ON d.MaNV = bl.MaNV
            LEFT JOIN HOA_HONG_HLV hh WITH (UPDLOCK, HOLDLOCK)
                   ON  hh.MaNV  = bl.MaNV
                   AND hh.Thang = @Thang
                   AND hh.Nam   = @Nam
            WHERE  bl.Thang = @Thang
              AND  bl.Nam   = @Nam
              AND  bl.TongHoaHong <> ISNULL(hh.SoBuoi, 0) * bl.DonGiaHoaHongApDung
        )
            THROW 50037, N'Hoa hồng đã thay đổi sau khi lập lương, hãy lập lại bảng lương trước khi duyệt', 1;

        -- (4) Duyệt bảng lương
        UPDATE bl
        SET    bl.TrangThaiDuyet = N'Đã duyệt',
               bl.NgayDuyet      = CAST(GETDATE() AS DATE),
               bl.MaQLDuyet      = @MaQLDuyet
        FROM   BANG_LUONG bl
        JOIN   @DuocDuyet d ON d.MaNV = bl.MaNV
        WHERE  bl.Thang = @Thang
          AND  bl.Nam   = @Nam
          AND  bl.TrangThaiDuyet = N'Chưa duyệt';

        SET @SoDongDuyet = @@ROWCOUNT;

        -- (5) Chốt hoa hồng của các HLV vừa được duyệt lương (cùng giao dịch)
        UPDATE hh
        SET    hh.TrangThaiDuyet = N'Đã duyệt',
               hh.MaQLDuyet      = @MaQLDuyet
        FROM   HOA_HONG_HLV hh
        JOIN   @DuocDuyet d ON d.MaNV = hh.MaNV
        WHERE  hh.Thang = @Thang
          AND  hh.Nam   = @Nam
          AND  hh.TrangThaiDuyet = N'Chưa duyệt';

        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        THROW;
    END CATCH;

    SELECT @MaCN AS MaCN, @Thang AS Thang, @Nam AS Nam,
           @SoDongDuyet AS SoDongDuyet, @MaQLDuyet AS MaQLDuyet;
END;
GO

GO
--SP16: LẬP BẢNG LƯƠNG THÁNG
CREATE OR ALTER PROCEDURE SP_BANGLUONG_Lap
    @MaCN           VARCHAR(10),
    @Thang          TINYINT,
    @Nam            SMALLINT,
    @SoDongCapNhat  INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;

    DECLARE @CuoiThang DATE;

    SET @SoDongCapNhat = 0;

    BEGIN TRY
        -- (1) Kiểm tra kỳ lương và chi nhánh
        IF @Thang NOT BETWEEN 1 AND 12
           OR @Nam NOT BETWEEN 2000 AND 2100
           OR DATEFROMPARTS(@Nam, @Thang, 1) > CAST(GETDATE() AS DATE)
            THROW 50033, N'Kỳ lương không hợp lệ', 1;

        IF NOT EXISTS (SELECT 1 FROM CHI_NHANH WHERE MaCN = @MaCN)
            THROW 50032, N'Chi nhánh không tồn tại', 1;

        SET @CuoiThang = EOMONTH(DATEFROMPARTS(@Nam, @Thang, 1));

        -- (1b) Mọi HLV công tác tại @MaCN vào cuối tháng, có buổi hoàn thành trong tháng
        --      (ở bất kỳ chi nhánh nào), phải được tính hoa hồng trước khi lập lương
        IF EXISTS (
            SELECT 1
            FROM   LICH_SU_CONG_TAC ls
            JOIN   HLV h ON h.MaNV = ls.MaNV
            WHERE  ls.MaCNMoi    = @MaCN
              AND  ls.NgayBatDau <= @CuoiThang
              AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= @CuoiThang)
              AND  EXISTS (
                     SELECT 1
                     FROM   LICH_HEN_PT lh
                     WHERE  lh.MaHLV      = h.MaNV
                       AND  lh.TrangThai  = N'Đã hoàn thành'
                       AND  lh.NgayGioTap >= DATEFROMPARTS(@Nam, @Thang, 1)
                       AND  lh.NgayGioTap <  DATEADD(DAY, 1, @CuoiThang))
              AND  NOT EXISTS (
                     SELECT 1
                     FROM   HOA_HONG_HLV hh
                     WHERE  hh.MaNV  = h.MaNV
                       AND  hh.Thang = @Thang
                       AND  hh.Nam   = @Nam)
        )
            THROW 50034, N'Còn HLV chưa được tính hoa hồng tháng này, cần chạy tính hoa hồng trước khi lập lương', 1;

        BEGIN TRAN;

        -- (2)(3)(4) Nhân viên có kỳ công tác tại @MaCN bao phủ ngày cuối tháng.
        --           Tạo dòng 'Chưa duyệt' hoặc cập nhật dòng còn 'Chưa duyệt'; giữ nguyên dòng đã duyệt.
        --           TongHoaHong = SoBuoi × DonGiaHoaHongApDung (DA-08); không phải HLV thì bằng 0.
        --           TongLuong là cột tính toán PERSISTED nên không ghi.
        MERGE BANG_LUONG WITH (HOLDLOCK) AS t
        USING (
            SELECT nv.MaNV,
                   nv.LuongCoBan                                    AS LuongCoBanApDung,
                   ISNULL(h.DonGiaHoaHong, 0)                       AS DonGiaHoaHongApDung,
                   ISNULL(hh.SoBuoi, 0) * ISNULL(h.DonGiaHoaHong, 0) AS TongHoaHong
            FROM   NHAN_VIEN nv
            JOIN   LICH_SU_CONG_TAC ls
                   ON  ls.MaNV       = nv.MaNV
                   AND ls.MaCNMoi    = @MaCN
                   AND ls.NgayBatDau <= @CuoiThang
                   AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= @CuoiThang)
            LEFT JOIN HLV h
                   ON  h.MaNV = nv.MaNV
            LEFT JOIN HOA_HONG_HLV hh
                   ON  hh.MaNV  = nv.MaNV
                   AND hh.Thang = @Thang
                   AND hh.Nam   = @Nam
        ) AS s
        ON  t.MaNV  = s.MaNV
        AND t.Thang = @Thang
        AND t.Nam   = @Nam
        WHEN MATCHED AND t.TrangThaiDuyet = N'Chưa duyệt' THEN
            UPDATE SET LuongCoBanApDung    = s.LuongCoBanApDung,
                       DonGiaHoaHongApDung = s.DonGiaHoaHongApDung,
                       TongHoaHong         = s.TongHoaHong
        WHEN NOT MATCHED THEN
            INSERT (MaNV, Thang, Nam, LuongCoBanApDung, DonGiaHoaHongApDung, TongHoaHong, TrangThaiDuyet)
            VALUES (s.MaNV, @Thang, @Nam, s.LuongCoBanApDung, s.DonGiaHoaHongApDung, s.TongHoaHong, N'Chưa duyệt');

        SET @SoDongCapNhat = @@ROWCOUNT;

        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        THROW;
    END CATCH;

    SELECT @MaCN AS MaCN, @Thang AS Thang, @Nam AS Nam, @SoDongCapNhat AS SoDongCapNhat;
END;
GO

-- SP18: TÍNH HOA HỒNG TOÀN CHI NHÁNH (dùng khi chốt lương tháng)
CREATE OR ALTER PROCEDURE SP_HOAHONG_TinhChiNhanh
    @MaCN          VARCHAR(10),
    @Thang         TINYINT,
    @Nam           SMALLINT,
    @SoHLVCapNhat  INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

    DECLARE @Tu        DATETIME2(0),
            @Den       DATETIME2(0),
            @CuoiThang DATE;

    SET @SoHLVCapNhat = 0;

    BEGIN TRY
        -- (1) Kiểm tra kỳ và chi nhánh
        IF @Thang NOT BETWEEN 1 AND 12
           OR @Nam NOT BETWEEN 2000 AND 2100
           OR DATEFROMPARTS(@Nam, @Thang, 1) > CAST(GETDATE() AS DATE)
            THROW 50065, N'Kỳ tính hoa hồng không hợp lệ', 1;

        IF NOT EXISTS (SELECT 1 FROM CHI_NHANH WHERE MaCN = @MaCN)
            THROW 50067, N'Chi nhánh không tồn tại', 1;

        SET @Tu        = DATEFROMPARTS(@Nam, @Thang, 1);
        SET @Den       = DATEADD(MONTH, 1, @Tu);
        SET @CuoiThang = EOMONTH(@Tu);

        BEGIN TRAN;

        -- (2) HLV có kỳ công tác tại @MaCN bao phủ ngày cuối tháng (cùng tập nhân viên với SP16).
        -- (3) Đếm buổi 'Đã hoàn thành' trong tháng ở MỌI chi nhánh × đơn giá; không có buổi thì = 0.
        -- (4) Thêm mới hoặc cập nhật dòng 'Chưa duyệt'; giữ nguyên dòng 'Đã duyệt'.
        MERGE HOA_HONG_HLV WITH (HOLDLOCK) AS t
        USING (
            SELECT h.MaNV,
                   COUNT(lh.MaLH)                   AS SoBuoi,
                   COUNT(lh.MaLH) * h.DonGiaHoaHong AS TongTien
            FROM   HLV h
            JOIN   LICH_SU_CONG_TAC ls
                   ON  ls.MaNV       = h.MaNV
                   AND ls.MaCNMoi    = @MaCN
                   AND ls.NgayBatDau <= @CuoiThang
                   AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= @CuoiThang)
            LEFT JOIN LICH_HEN_PT lh
                   ON  lh.MaHLV      = h.MaNV
                   AND lh.TrangThai  = N'Đã hoàn thành'
                   AND lh.NgayGioTap >= @Tu
                   AND lh.NgayGioTap <  @Den
            GROUP BY h.MaNV, h.DonGiaHoaHong
        ) AS s
        ON  t.MaNV  = s.MaNV
        AND t.Thang = @Thang
        AND t.Nam   = @Nam
        WHEN MATCHED AND t.TrangThaiDuyet = N'Chưa duyệt' THEN
            UPDATE SET SoBuoi   = s.SoBuoi,
                       TongTien = s.TongTien
        WHEN NOT MATCHED THEN
            INSERT (MaNV, Thang, Nam, SoBuoi, TongTien, TrangThaiDuyet)
            VALUES (s.MaNV, @Thang, @Nam, s.SoBuoi, s.TongTien, N'Chưa duyệt');

        SET @SoHLVCapNhat = @@ROWCOUNT;

        COMMIT;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK;
        THROW;
    END CATCH;

    -- (5) Trả danh sách hoa hồng của các HLV thuộc chi nhánh trong tháng để quản lý xem trước khi duyệt
    SELECT hh.MaNV, nv.HoTen, hh.SoBuoi, hh.TongTien, hh.TrangThaiDuyet
    FROM   HOA_HONG_HLV hh
    JOIN   NHAN_VIEN nv ON nv.MaNV = hh.MaNV
    JOIN   LICH_SU_CONG_TAC ls
           ON  ls.MaNV       = hh.MaNV
           AND ls.MaCNMoi    = @MaCN
           AND ls.NgayBatDau <= @CuoiThang
           AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= @CuoiThang)
    WHERE  hh.Thang = @Thang
      AND  hh.Nam   = @Nam
    ORDER BY nv.HoTen;
END;
GO