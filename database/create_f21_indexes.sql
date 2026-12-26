-- F21: tìm lượt vào gần nhất và tìm gói còn hiệu lực theo mã hội viên.
-- Chạy trên database FitLife Hub đã có bảng. Có thể chạy lại sau khi cài đặt.

BEGIN TRY
    BEGIN TRANSACTION;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.CHECK_IN', N'U')
          AND name = N'IX_CHECK_IN_MaHV_ThoiGianVao'
    )
        CREATE NONCLUSTERED INDEX IX_CHECK_IN_MaHV_ThoiGianVao
            ON dbo.CHECK_IN (MaHV, ThoiGianVao DESC);

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.HOA_DON', N'U')
          AND name = N'IX_HOA_DON_MaHV'
    )
        CREATE NONCLUSTERED INDEX IX_HOA_DON_MaHV
            ON dbo.HOA_DON (MaHV);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
