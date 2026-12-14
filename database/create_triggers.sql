SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
-- TG02. Làm tròn điểm từng hóa đơn, sau đó mới cộng theo hội viên.
CREATE OR ALTER TRIGGER dbo.TRG_HOADON_TichDiemVaChiTieu ON dbo.HOA_DON AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE(TrangThai) RETURN;
    ;WITH daTra AS (
        SELECT i.MaHV,SUM(i.TongThanhToan) AS tien,
               SUM(CONVERT(bigint,FLOOR(i.TongThanhToan/100000))) AS diem
        FROM inserted i JOIN deleted d ON d.MaHD=i.MaHD
        WHERE d.TrangThai=N'Chờ thanh toán' AND i.TrangThai=N'Đã thanh toán' GROUP BY i.MaHV
    )
    UPDATE v SET DiemLoyalty=v.DiemLoyalty+t.diem, TongChiTieu12T=v.TongChiTieu12T+t.tien,
                 NgayCapNhatChiTieu=SYSDATETIME()
    FROM dbo.HOI_VIEN v JOIN daTra t ON t.MaHV=v.MaHV;
END;
GO
-- TG01. PK lịch sử có độ phân giải 1 giây. Hai lần đổi quá sát nhau được xếp vào
-- hai mốc kế tiếp để không mất bản ghi. UPDATE hội viên đã khóa theo MaHV.
CREATE OR ALTER TRIGGER dbo.TRG_HOIVIEN_LuuLichSuHang ON dbo.HOI_VIEN AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE(MaHang) RETURN;
    DECLARE @now datetime2(0)=SYSDATETIME();
    INSERT dbo.LICH_SU_HANG_HOI_VIEN(MaHV,NgayDoi,MaHangCu,MaHangMoi,TongChiTieu12T)
    SELECT i.MaHV,CASE WHEN l.cuoi>=@now THEN DATEADD(second,1,l.cuoi) ELSE @now END,
           d.MaHang,i.MaHang,i.TongChiTieu12T
    FROM inserted i JOIN deleted d ON d.MaHV=i.MaHV
    OUTER APPLY (SELECT MAX(NgayDoi) AS cuoi FROM dbo.LICH_SU_HANG_HOI_VIEN WHERE MaHV=i.MaHV) l
    WHERE d.MaHang<>i.MaHang;
END;
GO
