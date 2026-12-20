/* ============================================================================
   FITLIFE HUB – GIAI ĐOẠN 2: SCRIPT SINH DỮ LIỆU MẪU QUY MÔ LỚN (insert_data.sql)
   ----------------------------------------------------------------------------
   - Người phụ trách : Lê Văn Quốc (M4 – Nhóm 4, CSC12002 – 2627.ADB.01)
   - Nguồn lược đồ   : GIAI ĐOẠN 2 _ CSDLNC_TABLES.xlsx (20 bảng, HOA_DON.MaCN)
   - Thứ tự chạy     : 1) create_tables.sql  -->  2) insert_data.sql
                       3) create_triggers_*.sql --> 4) create_sp_*.sql
   - Tương thích     : Chạy giống hệt trên CẢ 2 DB (Có Partition & Không Partition).
                       Chọn đúng DB cần nạp ở dòng USE (hoặc trên SSMS) rồi bấm F5.
   - Quy mô mặc định (@Scale = 1.00):
       * HOI_VIEN       : ~100.005 dòng   | HOA_DON       : ~220.009 dòng
       * DANG_KY_GOI    : ~183.003 dòng   | CT_HOA_DON_SP : ~103.508 dòng
       * LICH_HEN_PT    : ~80.171 dòng    | CHECK_IN      : ~440.000 dòng (12 tháng)
       * Tổng toàn CSDL : ~1,17 triệu dòng (đã test thực tế SQL Server 2022)
   - Chế độ test nhanh: Đổi @Scale = 0.10 để nạp ~115k dòng trong ~3–5 giây khi
                       kiểm tra cú pháp ghép với create_tables.sql của Minh.
   ============================================================================ */

-- Bỏ comment dòng dưới và đổi tên DB tương ứng (FitLifeHub_Partition / FitLifeHub_NoPartition):
-- USE FitLifeHub;
-- GO

SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET DATEFIRST 1;

/* ============================================================================
   0. BIẾN CẤU HÌNH ĐẦU FILE (Sửa nhanh trong 5 giây nếu cần khớp create_tables.sql)
   ============================================================================ */
DECLARE @Scale          DECIMAL(4,2) = 1.00;   -- 1.00 = Bản chuẩn (~1.17M dòng) | 0.10 = Test nhanh
DECLARE @MaHangSilver   VARCHAR(10)  = 'HG01';
DECLARE @MaHangGold     VARCHAR(10)  = 'HG02';
DECLARE @MaHangPlatinum VARCHAR(10)  = 'HG03';

DECLARE @Now            DATETIME2(0) = CAST(GETDATE() AS DATETIME2(0));
DECLARE @Today          DATE         = CAST(@Now AS DATE);
DECLARE @FirstOfMonth   DATE         = DATEFROMPARTS(YEAR(@Today), MONTH(@Today), 1);
DECLARE @PrevMonthStart DATE         = DATEADD(MONTH, -1, @FirstOfMonth);
DECLARE @HireDate       DATE         = DATEADD(MONTH, -18, @FirstOfMonth);
DECLARE @TransferDatePT DATE         = DATEFROMPARTS(YEAR(@PrevMonthStart), MONTH(@PrevMonthStart), 15);
DECLARE @TransferDateLT DATE         = DATEADD(MONTH, -2, @FirstOfMonth);
DECLARE @TransferDateBH DATE         = DATEADD(MONTH, -3, @FirstOfMonth);

DECLARE @NumMembers     INT = CAST(100000 * @Scale AS INT);               -- 100.000 hội viên
DECLARE @NumPTPkgs      INT = CAST(50000  * @Scale AS INT);               --  50.000 hội viên có gói PT
DECLARE @NumPlatinum    INT = CAST(8000   * @Scale AS INT);               --   8.000 hội viên nhóm Platinum (~8%)
DECLARE @NumGoldEnd     INT = CAST(30000  * @Scale AS INT);               --  22.000 hội viên nhóm Gold (~22%)
DECLARE @NumSpaInv      INT = CAST(25000  * @Scale AS INT);               --  25.000 hóa đơn vé Spa lẻ
DECLARE @NumSpaToday    INT = CASE WHEN CAST(500 * @Scale AS INT) < 20 THEN 20 ELSE CAST(500 * @Scale AS INT) END;
DECLARE @NumRetailInv   INT = CAST(45000  * @Scale AS INT);               --  45.000 hóa đơn sản phẩm (~103k dòng)
DECLARE @PastPTDays     INT = CASE WHEN CAST(300 * @Scale AS INT) < 10 THEN 10 ELSE CAST(300 * @Scale AS INT) END;
DECLARE @FuturePTDays   INT = CASE WHEN CAST(34  * @Scale AS INT) < 3  THEN 3  ELSE CAST(34  * @Scale AS INT) END;
DECLARE @NumPastPT      INT = 240 * @PastPTDays;                          --  72.000 lịch PT quá khứ (bội số 240 HLV)
DECLARE @NumFuturePT    INT = 240 * @FuturePTDays;                        --   8.160 lịch PT tương lai (> 24h)
DECLARE @NumLiveCheckin INT = CASE WHEN @Scale >= 0.50 THEN 300 ELSE 60 END;

DECLARE @tStart DATETIME2(3) = SYSDATETIME();
PRINT N'=== BẮT ĐẦU NẠP DỮ LIỆU FITLIFE HUB (Scale = ' + CAST(@Scale AS NVARCHAR(10)) + N') ===';

/* ============================================================================
   1. TẠO BẢNG SỐ TALLY TABLE #N (1 .. 500.000) – SINH SET-BASED SIÊU TỐC
   ============================================================================ */
IF OBJECT_ID('tempdb..#N') IS NOT NULL DROP TABLE #N;
;WITH E1(N) AS (SELECT 1 FROM (VALUES (1),(1),(1),(1),(1),(1),(1),(1),(1),(1)) v(n)),
      E2(N) AS (SELECT 1 FROM E1 a CROSS JOIN E1 b),
      E4(N) AS (SELECT 1 FROM E2 a CROSS JOIN E2 b),
      E6(N) AS (SELECT ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n FROM E4 a CROSS JOIN E2 b)
SELECT CAST(n AS INT) AS n
INTO #N
FROM E6
WHERE n <= 500000;

CREATE UNIQUE CLUSTERED INDEX IX_Tally_N ON #N(n);

/* ============================================================================
   2. TẦNG DANH MỤC & CẤU HÌNH CƠ SỞ (10 BẢNG NỀN; HANG_HOI_VIEN ĐÃ SEED TRONG create_tables.sql)
   ============================================================================ */

-- 2.1. HANG_HOI_VIEN: Dùng lại 3 dòng chuẩn (HG01/HG02/HG03) đã được chèn sẵn trong create_tables.sql.

-- 2.2. NHAN_VIEN (480 dòng: 12 Quản lý CN, 240 HLV, 120 Lễ tân, 108 NV bán hàng)
-- Nạp trước CHI_NHANH để thỏa FK CHI_NHANH.MaQL -> NHAN_VIEN.MaNV
INSERT INTO NHAN_VIEN (MaNV, HoTen, SDT, ChucVu, LuongCoBan)
SELECT
    'NV' + RIGHT('0000' + CAST(n AS VARCHAR(4)), 4) AS MaNV,
    CHOOSE((n % 12) + 1,
        N'Nguyễn ', N'Trần ', N'Lê ', N'Phạm ', N'Hoàng ', N'Huỳnh ',
        N'Phan ', N'Vũ ', N'Võ ', N'Đặng ', N'Bùi ', N'Đỗ ')
    + CHOOSE(((n / 3) % 8) + 1,
        N'Minh ', N'Hoàng ', N'Quốc ', N'Gia ', N'Ngọc ', N'Thảo ', N'Thanh ', N'Anh ')
    + CHOOSE(((n / 5) % 15) + 1,
        N'Tuấn', N'Hùng', N'Dũng', N'Khoa', N'Nam', N'Long', N'Phúc', N'Khánh',
        N'Linh', N'Trang', N'Vy', N'Xuân', N'Hương', N'Nhi', N'An') AS HoTen,
    '08' + RIGHT('00000000' + CAST(10000000 + n AS VARCHAR(8)), 8) AS SDT,
    CASE
        WHEN n <= 12  THEN N'Quản lý chi nhánh'
        WHEN n <= 252 THEN N'HLV'
        WHEN n <= 372 THEN N'Lễ tân'
        ELSE               N'Nhân viên bán hàng'
    END AS ChucVu,
    CASE
        WHEN n <= 12  THEN CAST(25000000 + (n % 3) * 2000000 AS DECIMAL(15,0))
        WHEN n <= 252 THEN CAST(9000000  + (n % 5) * 1000000 AS DECIMAL(15,0))
        WHEN n <= 372 THEN CAST(8000000  + (n % 4) * 500000  AS DECIMAL(15,0))
        ELSE               CAST(8500000  + (n % 4) * 500000  AS DECIMAL(15,0))
    END AS LuongCoBan
FROM #N
WHERE n <= 480;

-- 2.3. CHI_NHANH (12 chi nhánh cố định theo GĐ-01, RB-NS-01..04)
INSERT INTO CHI_NHANH (MaCN, TenCN, DiaChi, SDT, GioMo, GioDong, TrangThai, SucChuaToiDa, MaQL)
VALUES
    ('CN01', N'FitLife Quận 1 - Nguyễn Huệ',      N'125 Nguyễn Huệ, Quận 1, TP.HCM',               '0281000001', '05:30:00', '22:00:00', N'Đang hoạt động', 260, 'NV0001'),
    ('CN02', N'FitLife Quận 3 - Võ Văn Tần',      N'218 Võ Văn Tần, Quận 3, TP.HCM',               '0281000002', '05:30:00', '22:00:00', N'Đang hoạt động', 220, 'NV0002'),
    ('CN03', N'FitLife Quận 7 - Phú Mỹ Hưng',     N'88 Nguyễn Đức Cảnh, Quận 7, TP.HCM',           '0281000003', '05:30:00', '22:00:00', N'Đang hoạt động', 300, 'NV0003'),
    ('CN04', N'FitLife Thủ Đức - Võ Văn Ngân',    N'142 Võ Văn Ngân, TP. Thủ Đức, TP.HCM',         '0281000004', '05:30:00', '22:00:00', N'Đang hoạt động', 240, 'NV0004'),
    ('CN05', N'FitLife Tân Bình - Cộng Hòa',      N'364 Cộng Hòa, Quận Tân Bình, TP.HCM',          '0281000005', '05:30:00', '22:00:00', N'Đang hoạt động', 200, 'NV0005'),
    ('CN06', N'FitLife Hoàn Kiếm - Tràng Tiền',   N'56 Tràng Tiền, Quận Hoàn Kiếm, Hà Nội',        '0241000006', '05:30:00', '22:00:00', N'Đang hoạt động', 240, 'NV0006'),
    ('CN07', N'FitLife Cầu Giấy - Duy Tân',       N'79 Duy Tân, Quận Cầu Giấy, Hà Nội',            '0241000007', '05:30:00', '22:00:00', N'Đang hoạt động', 280, 'NV0007'),
    ('CN08', N'FitLife Hà Đông - Quang Trung',    N'190 Quang Trung, Quận Hà Đông, Hà Nội',        '0241000008', '05:30:00', '22:00:00', N'Đang hoạt động', 200, 'NV0008'),
    ('CN09', N'FitLife Hải Châu - Bạch Đằng',     N'112 Bạch Đằng, Quận Hải Châu, Đà Nẵng',        '0236100009', '05:30:00', '22:00:00', N'Đang hoạt động', 180, 'NV0009'),
    ('CN10', N'FitLife Sơn Trà - Võ Nguyên Giáp', N'45 Võ Nguyên Giáp, Quận Sơn Trà, Đà Nẵng',     '0236100010', '05:30:00', '22:00:00', N'Đang hoạt động', 160, 'NV0010'),
    ('CN11', N'FitLife Ninh Kiều - 30 Tháng 4',   N'205 Đường 30 Tháng 4, Quận Ninh Kiều, Cần Thơ','0292100011', '05:30:00', '22:00:00', N'Đang hoạt động', 150, 'NV0011'),
    ('CN12', N'FitLife Lê Chân - Lạch Tray',      N'98 Lạch Tray, Quận Lê Chân, Hải Phòng',        '0225100012', '05:30:00', '22:00:00', N'Đang hoạt động', 150, 'NV0012');

-- 2.4. CN_DICH_VU_TIEN_ICH (60 dòng: 5 tiện ích/chi nhánh)
INSERT INTO CN_DICH_VU_TIEN_ICH (MaCN, DichVuTienIch)
SELECT cn.MaCN, dv.TenDV
FROM CHI_NHANH cn
CROSS JOIN (VALUES
    (N'Phòng tập Gym tiêu chuẩn'),
    (N'Phòng tập Yoga'),
    (N'Phòng tập GroupX'),
    (N'Khu huấn luyện PT 1-1'),
    (N'Khu Spa & Sauna')
) dv(TenDV);

-- 2.5. CUA_KIEM_SOAT (36 cửa: 3 cửa/chi nhánh: C1, C2 vào; C3 ra)
-- LƯU Ý CHO create_tables.sql: Phải khai báo UNIQUE(MaCua, MaCN) (KHÔNG đặt UNIQUE riêng trên MaCN).
INSERT INTO CUA_KIEM_SOAT (MaCua, TenThietBi, MaCN)
SELECT
    cn.MaCN + '-C' + CAST(g.SoCua AS VARCHAR(1)) AS MaCua,
    N'Cổng kiểm soát ' + g.MoTa + N' – ' + cn.MaCN AS TenThietBi,
    cn.MaCN
FROM CHI_NHANH cn
CROSS JOIN (VALUES
    (1, N'Vào 1 (Thẻ/QR)'),
    (2, N'Vào 2 (Thẻ/QR)'),
    (3, N'Ra 1 (Thẻ/QR)')
) g(SoCua, MoTa);

-- 2.6. GOI_DICH_VU (10 gói đủ 5 loại theo RB-GD-01)
INSERT INTO GOI_DICH_VU (MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia)
VALUES
    ('G01', N'Gym Tiêu chuẩn 3 tháng',               N'Gym',    3,  NULL, 1500000),
    ('G02', N'Gym Tiêu chuẩn 6 tháng',               N'Gym',    6,  NULL, 2700000),
    ('G03', N'Gym Toàn hệ thống 12 tháng',           N'Gym',    12, NULL, 4800000),
    ('G04', N'Yoga Thư giãn 3 tháng',                N'Yoga',   3,  NULL, 1800000),
    ('G05', N'Yoga Toàn diện 12 tháng',              N'Yoga',   12, NULL, 5400000),
    ('G06', N'GroupX Năng động 6 tháng',             N'GroupX', 6,  NULL, 2400000),
    ('G07', N'PT 1-1 Cơ bản 10 buổi (3 tháng)',      N'PT 1-1', 3,  10,   6000000),
    ('G08', N'PT 1-1 Nâng cao 20 buổi (6 tháng)',    N'PT 1-1', 6,  20,   11500000),
    ('G09', N'PT 1-1 Chuyên sâu 30 buổi (12 tháng)', N'PT 1-1', 12, 30,   16500000),
    ('G10', N'Vé Spa & Sauna lẻ trong ngày',         N'Spa',    0,  NULL, 350000);

-- 2.7. SAN_PHAM (40 sản phẩm thực tế đủ 4 loại theo BR_HD_06)
INSERT INTO SAN_PHAM (MaSP, TenSP, LoaiSP, GiaBan)
VALUES
    ('SP001', N'Optimum Nutrition Gold Standard Whey 2lbs', N'Thực phẩm bổ sung', 980000),
    ('SP002', N'Optimum Nutrition Gold Standard Whey 5lbs', N'Thực phẩm bổ sung', 2150000),
    ('SP003', N'Dymatize ISO100 Hydrolyzed 3lbs',           N'Thực phẩm bổ sung', 1650000),
    ('SP004', N'Rule 1 Proteins Isolate 5lbs',              N'Thực phẩm bổ sung', 1950000),
    ('SP005', N'Mutant Mass Gainer 6lbs',                   N'Thực phẩm bổ sung', 1150000),
    ('SP006', N'Creatine Monohydrate Micronized 300g',      N'Thực phẩm bổ sung', 420000),
    ('SP007', N'Xtend Original BCAA 30 servings',           N'Thực phẩm bổ sung', 650000),
    ('SP008', N'C4 Original Pre-Workout 30 servings',       N'Thực phẩm bổ sung', 690000),
    ('SP009', N'Applied Nutrition ABE Pre-Workout',         N'Thực phẩm bổ sung', 720000),
    ('SP010', N'OstroVit Omega 3 90 viên',                  N'Thực phẩm bổ sung', 260000),
    ('SP011', N'Now Foods Vitamin D3 & K2 120 viên',        N'Thực phẩm bổ sung', 340000),
    ('SP012', N'ZMA Hỗ trợ phục hồi giấc ngủ 90 viên',      N'Thực phẩm bổ sung', 390000),
    ('SP013', N'Thanh Protein Quest Bar vị Socola',         N'Thực phẩm bổ sung', 85000),
    ('SP014', N'Thanh Protein Grenade Carb Killa',          N'Thực phẩm bổ sung', 95000),
    ('SP015', N'Nước uống điện giải Pocari Sweat 500ml',    N'Thực phẩm bổ sung', 25000),
    ('SP016', N'Nước uống tăng lực không đường Monster',    N'Thực phẩm bổ sung', 45000),
    ('SP017', N'Bình lắc BlenderBottle Classic 600ml',      N'Bình nước',         260000),
    ('SP018', N'Bình lắc BlenderBottle Pro 820ml',          N'Bình nước',         350000),
    ('SP019', N'Bình lắc FitLife Inox giữ nhiệt 700ml',     N'Bình nước',         420000),
    ('SP020', N'Bình nước thể thao LocknLock 1000ml',       N'Bình nước',         290000),
    ('SP021', N'Bình nước Gallon Gym 2.2L',                 N'Bình nước',         240000),
    ('SP022', N'Bình lắc 3 ngăn chứa bột Protein',          N'Bình nước',         185000),
    ('SP023', N'Bình giữ nhiệt Hydro Sport 750ml',          N'Bình nước',         490000),
    ('SP024', N'Bình nước nhựa Tritan không BPA 800ml',     N'Bình nước',         210000),
    ('SP025', N'Thảm Yoga TPE 2 lớp 6mm chống trượt',       N'Thảm yoga',         350000),
    ('SP026', N'Thảm Yoga TPE 2 lớp 8mm êm ái',             N'Thảm yoga',         420000),
    ('SP027', N'Thảm Yoga cao su tự nhiên PU định tuyến',   N'Thảm yoga',         950000),
    ('SP028', N'Thảm Yoga Manduka PROlite 4.7mm',           N'Thảm yoga',         2450000),
    ('SP029', N'Thảm Yoga du lịch gấp gọn 2mm',             N'Thảm yoga',         310000),
    ('SP030', N'Thảm tập Pilates cao cấp 10mm',             N'Thảm yoga',         480000),
    ('SP031', N'Khăn trải thảm Yoga sợi Microfiber',        N'Thảm yoga',         220000),
    ('SP032', N'Túi đựng thảm Yoga chống thấm nước',        N'Thảm yoga',         160000),
    ('SP033', N'Găng tay tập Gym có quấn cổ tay',           N'Phụ kiện khác',     240000),
    ('SP034', N'Đai lưng tập tạ da thật hỗ trợ cột sống',   N'Phụ kiện khác',     850000),
    ('SP035', N'Đai lưng mềm tập Gym FitLife',              N'Phụ kiện khác',     320000),
    ('SP036', N'Bộ 5 dây kháng lực Mini Band cao su',       N'Phụ kiện khác',     190000),
    ('SP037', N'Dây kéo lưng Lifting Straps chống trượt',   N'Phụ kiện khác',     175000),
    ('SP038', N'Dây nhảy tốc độ lõi thép bọc PVC',          N'Phụ kiện khác',     150000),
    ('SP039', N'Bọc bảo vệ đầu gối Knee Sleeves 7mm',       N'Phụ kiện khác',     680000),
    ('SP040', N'Khăn tập thể thao thấm hút FitLife',        N'Phụ kiện khác',     120000);

-- 2.8. TON_KHO (480 dòng = 12 CN x 40 SP; cài sẵn ngưỡng cảnh báo F34 & hàng Ngừng bán)
-- Lưu ý: Chỉ đánh dấu 'Ngừng bán' cho SP039 (CN09-CN10) và SP040 (CN11-CN12) vì Block D bán SP001..SP038,
--        còn các hóa đơn test SP040 lập tại CN01 & CN02 (đều đang 'Đang bán').
INSERT INTO TON_KHO (MaCN, MaSP, SoLuongTon, SoLuongToiThieu, SoLuongToiDa, ThoiDiemCapNhat, TrangThai)
SELECT
    cn.MaCN,
    sp.MaSP,
    CASE
        WHEN cn.MaCN = 'CN01' AND sp.MaSP = 'SP001' THEN 1       -- Ca test tranh sản phẩm cuối (SP12)
        WHEN (CAST(RIGHT(cn.MaCN, 2) AS INT) + CAST(RIGHT(sp.MaSP, 3) AS INT)) % 17 = 0 THEN 4  -- Dưới định mức (cảnh báo F34)
        WHEN (CAST(RIGHT(cn.MaCN, 2) AS INT) + CAST(RIGHT(sp.MaSP, 3) AS INT)) % 23 = 0 THEN 10 -- Bằng định mức (cảnh báo F34)
        ELSE 35 + ((CAST(RIGHT(cn.MaCN, 2) AS INT) * 13 + CAST(RIGHT(sp.MaSP, 3) AS INT) * 7) % 120)
    END AS SoLuongTon,
    10  AS SoLuongToiThieu,
    200 AS SoLuongToiDa,
    DATEADD(HOUR, -((CAST(RIGHT(sp.MaSP, 3) AS INT)) % 48), @Now) AS ThoiDiemCapNhat,
    CASE
        WHEN sp.MaSP = 'SP039' AND cn.MaCN IN ('CN09', 'CN10') THEN N'Ngừng bán'
        WHEN sp.MaSP = 'SP040' AND cn.MaCN IN ('CN11', 'CN12') THEN N'Ngừng bán'
        ELSE N'Đang bán'
    END AS TrangThai
FROM CHI_NHANH cn
CROSS JOIN SAN_PHAM sp;

-- 2.9. HLV (240 dòng khớp 1-1 với NHAN_VIEN có ChucVu = N'HLV', đơn giá 100.000đ)
INSERT INTO HLV (MaNV, ChungChi, ChuyenMon, DonGiaHoaHong)
SELECT
    nv.MaNV,
    CHOOSE((CAST(RIGHT(nv.MaNV, 4) AS INT) % 5) + 1,
        N'NASM Certified Personal Trainer (CPT)',
        N'ACE Certified Personal Trainer',
        N'ISSA Fitness Trainer Certification',
        N'Chứng chỉ HLV Liên đoàn Thể hình Việt Nam',
        N'Yoga Alliance RYT-200 & Functional Training') AS ChungChi,
    CHOOSE((CAST(RIGHT(nv.MaNV, 4) AS INT) % 5) + 1,
        N'Tăng cơ – Giảm mỡ',
        N'Sức mạnh & Powerlifting',
        N'Phục hồi chức năng & Giãn cơ',
        N'HIIT, Boxing & Giảm cân',
        N'Yoga trị liệu & Mobility') AS ChuyenMon,
    100000 AS DonGiaHoaHong
FROM NHAN_VIEN nv
WHERE nv.ChucVu = N'HLV';

-- 2.10. TAI_KHOAN (480 dòng khớp 1-1 với NHAN_VIEN, mật khẩu dạng hash)
-- Đánh dấu 'Ngừng hoạt động' trên 6 tài khoản dự phòng (NV0262, NV0282, NV0302, NV0381, NV0408, NV0435)
-- không được dùng làm MaNVLap trong bất kỳ hóa đơn nào -> nhất quán 100% với lịch sử giao dịch.
INSERT INTO TAI_KHOAN (MaNV, TenDangNhap, MatKhau, TrangThai, LanDangNhapCuoi)
SELECT
    nv.MaNV,
    CASE nv.ChucVu
        WHEN N'Quản lý chi nhánh'  THEN 'ql_'  + LOWER(nv.MaNV)
        WHEN N'HLV'                THEN 'hlv_' + LOWER(nv.MaNV)
        WHEN N'Lễ tân'             THEN 'lt_'  + LOWER(nv.MaNV)
        ELSE                            'bh_'  + LOWER(nv.MaNV)
    END AS TenDangNhap,
    -- Mật khẩu demo chung: FitLifeDemo2026 (hash đã kiểm khớp bằng bcryptjs của backend)
    '$2a$10$wMLuuJNn4JBJiBpH6ZsS6Ols0rNqps4XI7oUVyDUeK4cqAwHLGRLu' AS MatKhau,
    CASE
        WHEN nv.MaNV IN ('NV0262', 'NV0282', 'NV0302', 'NV0381', 'NV0408', 'NV0435')
            THEN N'Ngừng hoạt động'
        ELSE N'Còn hoạt động'
    END AS TrangThai,
    CASE
        WHEN nv.MaNV IN ('NV0262', 'NV0282', 'NV0302', 'NV0381', 'NV0408', 'NV0435')
            THEN DATEADD(DAY, -40, @Now)
        ELSE DATEADD(MINUTE, -(CAST(RIGHT(nv.MaNV, 4) AS INT) % 720), @Now)
    END AS LanDangNhapCuoi
FROM NHAN_VIEN nv;

-- 2.11. LICH_SU_CONG_TAC (564 dòng: 480 kỳ ban đầu + 84 kỳ điều chuyển không chồng lấn)
-- - 12 Quản lý (NV0001..NV0012): cố định tại CN01..CN12
-- - 240 HLV (NV0013..NV0252): 20 HLV/CN; 4 HLV đầu mỗi CN (48 HLV, gồm NV0013 & NV0014: CN01 -> CN02)
--   điều chuyển ĐÚNG NGÀY 15 THÁNG TRƯỚC để kiểm chứng bài toán 5 (tính hoa hồng chuyển CN giữa tháng).
-- - 120 Lễ tân (NV0253..NV0372): 10/CN; 2 người đầu mỗi CN (24 người) chuyển cách đây 2 tháng.
-- - 108 NV bán hàng (NV0373..NV0480): 9/CN; 1 người đầu mỗi CN (12 người) chuyển cách đây 3 tháng.
;WITH EmpBase AS (
    SELECT
        n,
        'NV' + RIGHT('0000' + CAST(n AS VARCHAR(4)), 4) AS MaNV,
        CASE
            WHEN n <= 12  THEN n
            WHEN n <= 252 THEN ((n - 13)  / 20) + 1
            WHEN n <= 372 THEN ((n - 253) / 10) + 1
            ELSE               ((n - 373) / 9)  + 1
        END AS Branch0,
        CASE
            WHEN n BETWEEN 13  AND 252 AND ((n - 13)  % 20) < 4 THEN @TransferDatePT
            WHEN n BETWEEN 253 AND 372 AND ((n - 253) % 10) < 2 THEN @TransferDateLT
            WHEN n BETWEEN 373 AND 480 AND ((n - 373) % 9)  = 0 THEN @TransferDateBH
            ELSE NULL
        END AS TransferDate
    FROM #N
    WHERE n <= 480
)
INSERT INTO LICH_SU_CONG_TAC (MaNV, NgayBatDau, NgayKetThuc, MaCNCu, MaCNMoi)
-- Kỳ 1 (kỳ ban đầu, MaCNCu = NULL)
SELECT
    MaNV,
    @HireDate AS NgayBatDau,
    CASE WHEN TransferDate IS NOT NULL THEN DATEADD(DAY, -1, TransferDate) ELSE NULL END AS NgayKetThuc,
    NULL AS MaCNCu,
    'CN' + RIGHT('00' + CAST(Branch0 AS VARCHAR(2)), 2) AS MaCNMoi
FROM EmpBase
UNION ALL
-- Kỳ 2 (kỳ sau điều chuyển, NgayKetThuc = NULL, MaCNCu <> MaCNMoi)
SELECT
    MaNV,
    TransferDate AS NgayBatDau,
    NULL AS NgayKetThuc,
    'CN' + RIGHT('00' + CAST(Branch0 AS VARCHAR(2)), 2) AS MaCNCu,
    'CN' + RIGHT('00' + CAST((Branch0 % 12) + 1 AS VARCHAR(2)), 2) AS MaCNMoi
FROM EmpBase
WHERE TransferDate IS NOT NULL;

PRINT N'  + Đã nạp xong nhóm Danh mục & Nhân sự (10 bảng nền; dùng lại HANG_HOI_VIEN HG01..HG03).';

/* ============================================================================
   3. NẠP HOI_VIEN (100.000 dòng) – ĐÚNG ĐỊNH DẠNG SĐT, CCCD, TUỔI >= 12
   ============================================================================ */
INSERT INTO HOI_VIEN (
    MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi,
    NgayDangKy, NgayCapNhatChiTieu, TongChiTieu12T, DiemLoyalty, MaHang
)
SELECT
    'HV' + RIGHT('0000000' + CAST(n AS VARCHAR(7)), 7) AS MaHV,
    CHOOSE((n % 15) + 1,
        N'Nguyễn ', N'Trần ', N'Lê ', N'Phạm ', N'Hoàng ', N'Huỳnh ', N'Phan ', N'Vũ ',
        N'Võ ', N'Đặng ', N'Bùi ', N'Đỗ ', N'Hồ ', N'Ngô ', N'Dương ')
    + CASE
        WHEN (n % 10) IN (0, 2, 4, 6, 8) THEN -- Nam
            CHOOSE(((n / 7) % 10) + 1,
                N'Văn ', N'Minh ', N'Đức ', N'Hoàng ', N'Quốc ', N'Gia ', N'Anh ', N'Tuấn ', N'Hữu ', N'Thành ')
            + CHOOSE(((n / 13) % 16) + 1,
                N'An', N'Bảo', N'Cường', N'Dũng', N'Hải', N'Hùng', N'Khang', N'Khoa',
                N'Long', N'Nam', N'Nghĩa', N'Phát', N'Phúc', N'Quân', N'Tài', N'Việt')
        WHEN (n % 10) IN (1, 3, 5, 7) THEN    -- Nữ
            CHOOSE(((n / 7) % 10) + 1,
                N'Thị ', N'Ngọc ', N'Thảo ', N'Khánh ', N'Phương ', N'Thanh ', N'Thu ', N'Hồng ', N'Minh ', N'Bảo ')
            + CHOOSE(((n / 13) % 16) + 1,
                N'Anh', N'Châu', N'Dung', N'Hà', N'Hân', N'Hương', N'Lan', N'Linh',
                N'Mai', N'My', N'Ngân', N'Nhi', N'Như', N'Quỳnh', N'Trang', N'Vy')
        ELSE                                  -- Khác
            CHOOSE(((n / 7) % 6) + 1, N'Minh ', N'Gia ', N'Thanh ', N'Anh ', N'Khánh ', N'Bảo ')
            + CHOOSE(((n / 13) % 8) + 1, N'An', N'Anh', N'Châu', N'Khánh', N'Lâm', N'Linh', N'Minh', N'Tú')
      END AS HoTen,
    '09' + RIGHT('00000000' + CAST(n AS VARCHAR(8)), 8) AS SDT,
    CASE
        WHEN n % 10 = 0 THEN NULL
        ELSE 'hv' + RIGHT('0000000' + CAST(n AS VARCHAR(7)), 7)
             + CHOOSE((n % 3) + 1, '@gmail.com', '@fitlife.vn', '@outlook.com')
    END AS Email,
    '079' + RIGHT('000000000' + CAST(100000000 + n AS VARCHAR(9)), 9) AS CCCD,
    CASE
        WHEN (n % 10) IN (0, 2, 4, 6, 8) THEN N'Nam'
        WHEN (n % 10) IN (1, 3, 5, 7)    THEN N'Nữ'
        ELSE                                  N'Khác'
    END AS GioiTinh,
    -- Tuổi khi đăng ký: 18 đến 55 tuổi (luôn thỏa >= 12 tuổi theo sinh nhật RB-HV-02)
    DATEADD(DAY, -(6575 + (n * 137) % 13500), DATEADD(DAY, -(430 + (n * 17) % 240), @Today)) AS NgaySinh,
    N'Số ' + CAST((n % 999) + 1 AS NVARCHAR(5))
    + CHOOSE((n % 10) + 1,
        N' Nguyễn Trãi, ', N' Lê Lợi, ', N' Cách Mạng Tháng 8, ', N' Hai Bà Trưng, ', N' Trần Hưng Đạo, ',
        N' Lý Thường Kiệt, ', N' Phan Xích Long, ', N' Nguyễn Văn Cừ, ', N' Hoàng Diệu, ', N' Cầu Giấy, ')
    + CHOOSE(((n / 10) % 6) + 1,
        N'Quận 1, TP.HCM', N'Quận 3, TP.HCM', N'TP. Thủ Đức, TP.HCM',
        N'Quận Cầu Giấy, Hà Nội', N'Quận Hải Châu, Đà Nẵng', N'Quận Ninh Kiều, Cần Thơ') AS DiaChi,
    DATEADD(HOUR, 8 + (n % 12), CAST(DATEADD(DAY, -(430 + (n * 17) % 240), @Today) AS DATETIME2(0))) AS NgayDangKy,
    @Now AS NgayCapNhatChiTieu,
    0.00 AS TongChiTieu12T,
    0    AS DiemLoyalty,
    @MaHangSilver AS MaHang
FROM #N
WHERE n <= @NumMembers;

PRINT N'  + Đã nạp ' + CAST(@NumMembers AS NVARCHAR(20)) + N' dòng HOI_VIEN.';

/* ============================================================================
   4. NẠP HOA_DON (~220.000 dòng), DANG_KY_GOI (~183.000 dòng), CT_HOA_DON_SP (~103.500 dòng)
      - Block A (1 .. 100.000): Gói Gym/Yoga/GroupX (1 HĐ/hội viên; 2% Chờ thanh toán; ~4% sắp hết hạn 1-7 ngày)
      - Block B (100.001 .. 150.000): Gói PT 1-1 (50.000 HĐ; 8.000 Platinum có thêm STT=2 nối tiếp)
      - Block C (150.001 .. 175.000): Vé Spa lẻ trong ngày (25.000 HĐ)
      - Block D (175.001 .. 220.000): Bán sản phẩm lẻ (45.000 HĐ, ~103.500 dòng chi tiết)
   ============================================================================ */

-- 4.1. HOA_DON – Block A: Gói Gym / Yoga / GroupX
-- Đồng bộ ngay ngày lập/thanh toán cho các gói cài sắp hết hạn 1–7 ngày (n % 25 = 1) để khớp 100% NgayBatDau.
-- MaNVLap: Lễ tân đang hoạt động, không điều chuyển (slot +2..+8 của mỗi CN).
;WITH BlockA AS (
    SELECT
        x.n,
        g.MaGoi,
        g.ThoiHan,
        CASE WHEN x.n > CAST(@NumMembers * 0.98 AS INT) THEN 1 ELSE 0 END AS IsUnpaid,
        CASE
            WHEN x.n <= CAST(@NumMembers * 0.98 AS INT) AND x.n % 25 = 1
                THEN DATEADD(DAY, (x.n % 7) + 1, DATEADD(MONTH, -g.ThoiHan, @Today))
            ELSE DATEADD(DAY, -((x.n * 29) % 415 + 1), @Today)
        END AS BaseDate
    FROM #N x
    JOIN GOI_DICH_VU g ON g.MaGoi =
        CASE
            WHEN x.n <= @NumPlatinum THEN 'G03'                                -- Nhóm Platinum: Gym 12T (4.8tr)
            WHEN x.n <= @NumGoldEnd  THEN CASE WHEN x.n % 2 = 0 THEN 'G03' ELSE 'G05' END -- Nhóm Gold: 12T (4.8/5.4tr)
            -- Gói GroupX còn hiệu lực được phép check-in như Gym/Yoga.
            WHEN x.n % 10 = 9        THEN 'G06'
            ELSE CHOOSE((x.n % 5) + 1, 'G01', 'G02', 'G03', 'G04', 'G05')
        END
    WHERE x.n <= @NumMembers
)
INSERT INTO HOA_DON (
    MaHD, MaHV, MaCN, MaNVLap, MaNVHuy, NgayLap, TyLeGiamGia,
    TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai, NgayHuy
)
SELECT
    'HD' + RIGHT('0000000000' + CAST(a.n AS VARCHAR(10)), 10) AS MaHD,
    'HV' + RIGHT('0000000'    + CAST(a.n AS VARCHAR(7)),  7)  AS MaHV,
    'CN' + RIGHT('00' + CAST(((a.n - 1) % 12) + 1 AS VARCHAR(2)), 2) AS MaCN,
    'NV' + RIGHT('0000' + CAST(253 + (((a.n - 1) % 12) * 10) + 2 + (a.n % 7) AS VARCHAR(4)), 4) AS MaNVLap,
    NULL AS MaNVHuy,
    DATEADD(MINUTE, (a.n * 19) % 720, DATEADD(HOUR, 8, CAST(a.BaseDate AS DATETIME2(0)))) AS NgayLap,
    CASE WHEN a.n % 10 = 0 THEN 0.0500 WHEN a.n % 25 = 0 THEN 0.1000 ELSE 0.0000 END AS TyLeGiamGia,
    0.00 AS TongThanhToan,
    CASE
        WHEN a.IsUnpaid = 1 THEN NULL
        ELSE CHOOSE((a.n % 20) + 1,
            N'VNPay', N'VNPay', N'VNPay', N'VNPay', N'VNPay', N'VNPay', N'VNPay', N'VNPay', N'VNPay',
            N'Thẻ',   N'Thẻ',   N'Thẻ',   N'Thẻ',   N'Thẻ',   N'Thẻ',   N'Thẻ',
            N'Tiền mặt', N'Tiền mặt', N'Tiền mặt', N'Tiền mặt')
    END AS HinhThucThanhToan,
    CASE
        WHEN a.IsUnpaid = 1 THEN NULL
        ELSE DATEADD(MINUTE, ((a.n * 19) % 720) + 3, DATEADD(HOUR, 8, CAST(a.BaseDate AS DATETIME2(0))))
    END AS NgayThanhToan,
    CASE WHEN a.IsUnpaid = 1 THEN N'Chờ thanh toán' ELSE N'Đã thanh toán' END AS TrangThai,
    NULL AS NgayHuy
FROM BlockA a;

-- 4.2. DANG_KY_GOI – Block A (STT = 1; NgayBatDau khớp tuyệt đối CAST(NgayThanhToan AS DATE))
INSERT INTO DANG_KY_GOI (
    MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai
)
SELECT
    hd.MaHD,
    1 AS STT,
    g.MaGoi,
    CASE WHEN hd.TrangThai = N'Chờ thanh toán' THEN NULL ELSE CAST(hd.NgayThanhToan AS DATE) END AS NgayBatDau,
    CASE WHEN hd.TrangThai = N'Chờ thanh toán' THEN NULL ELSE DATEADD(MONTH, g.ThoiHan, CAST(hd.NgayThanhToan AS DATE)) END AS NgayHetHan,
    NULL AS SoBuoiPTConLai,
    0    AS DaSuDungSpa,
    g.Gia AS DonGia,
    CASE
        WHEN hd.TrangThai = N'Chờ thanh toán' THEN N'Chờ kích hoạt'
        WHEN DATEADD(MONTH, g.ThoiHan, CAST(hd.NgayThanhToan AS DATE)) < @Today THEN N'Hết hạn'
        ELSE N'Đang hiệu lực'
    END AS TrangThai
FROM HOA_DON hd
CROSS APPLY (SELECT TRY_CAST(RIGHT(hd.MaHD, 10) AS INT) AS n) x
JOIN GOI_DICH_VU g ON g.MaGoi =
    CASE
        WHEN x.n <= @NumPlatinum THEN 'G03'
        WHEN x.n <= @NumGoldEnd  THEN CASE WHEN x.n % 2 = 0 THEN 'G03' ELSE 'G05' END
        WHEN x.n % 10 = 9        THEN 'G06'
        ELSE CHOOSE((x.n % 5) + 1, 'G01', 'G02', 'G03', 'G04', 'G05')
    END
WHERE x.n BETWEEN 1 AND @NumMembers;

-- 4.3. HOA_DON – Block B: Gói PT 1-1 (50.000 hóa đơn cho HV0000001..HV0050000)
INSERT INTO HOA_DON (
    MaHD, MaHV, MaCN, MaNVLap, MaNVHuy, NgayLap, TyLeGiamGia,
    TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai, NgayHuy
)
SELECT
    'HD' + RIGHT('0000000000' + CAST(100000 + n AS VARCHAR(10)), 10) AS MaHD,
    'HV' + RIGHT('0000000'    + CAST(n AS VARCHAR(7)), 7)            AS MaHV,
    'CN' + RIGHT('00' + CAST(((n - 1) % 12) + 1 AS VARCHAR(2)), 2)   AS MaCN,
    'NV' + RIGHT('0000' + CAST(253 + (((n - 1) % 12) * 10) + 2 + (n % 7) AS VARCHAR(4)), 4) AS MaNVLap,
    NULL AS MaNVHuy,
    -- Ngày bắt đầu gói: Platinum -310 (G09 12T -> +55), Gold -142 (G08 6T -> +39), Silver -52 (G07 3T -> +37)
    -- Đảm bảo mọi buổi PT (-300..-1 và +2..+35) luôn diễn ra sau NgayThanhToan ít nhất 24h và nằm trọn trong hạn gói.
    DATEADD(HOUR, 9 + (n % 10), CAST(
        CASE
            WHEN n <= @NumPlatinum THEN DATEADD(DAY, -310, @Today)
            WHEN n <= @NumGoldEnd  THEN DATEADD(DAY, -142, @Today)
            ELSE                        DATEADD(DAY, -52,  @Today)
        END AS DATETIME2(0))) AS NgayLap,
    0.0000 AS TyLeGiamGia,
    0.00   AS TongThanhToan,
    CHOOSE((n % 3) + 1, N'Thẻ', N'VNPay', N'Tiền mặt') AS HinhThucThanhToan,
    DATEADD(MINUTE, 5, DATEADD(HOUR, 9 + (n % 10), CAST(
        CASE
            WHEN n <= @NumPlatinum THEN DATEADD(DAY, -310, @Today)
            WHEN n <= @NumGoldEnd  THEN DATEADD(DAY, -142, @Today)
            ELSE                        DATEADD(DAY, -52,  @Today)
        END AS DATETIME2(0)))) AS NgayThanhToan,
    N'Đã thanh toán' AS TrangThai,
    NULL AS NgayHuy
FROM #N
WHERE n <= @NumPTPkgs;

-- 4.4. DANG_KY_GOI – Block B (STT = 1: 50.000 gói PT 1-1; STT = 2: 8.000 gói gia hạn nối tiếp cho Platinum)
INSERT INTO DANG_KY_GOI (
    MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai
)
-- STT = 1: Gói PT chính
SELECT
    'HD' + RIGHT('0000000000' + CAST(100000 + n AS VARCHAR(10)), 10) AS MaHD,
    1 AS STT,
    g.MaGoi,
    b.StartDate AS NgayBatDau,
    DATEADD(MONTH, g.ThoiHan, b.StartDate) AS NgayHetHan,
    g.SoBuoiPT AS SoBuoiPTConLai,
    0          AS DaSuDungSpa,
    g.Gia      AS DonGia,
    N'Đang hiệu lực' AS TrangThai
FROM #N
CROSS APPLY (
    SELECT
        CASE WHEN n <= @NumPlatinum THEN 'G09' WHEN n <= @NumGoldEnd THEN 'G08' ELSE 'G07' END AS MaGoi,
        CASE WHEN n <= @NumPlatinum THEN DATEADD(DAY, -310, @Today)
             WHEN n <= @NumGoldEnd  THEN DATEADD(DAY, -142, @Today)
             ELSE                        DATEADD(DAY, -52,  @Today) END AS StartDate
) b
JOIN GOI_DICH_VU g ON g.MaGoi = b.MaGoi
WHERE n <= @NumPTPkgs
UNION ALL
-- STT = 2: Gói PT gia hạn nối tiếp (DATEADD(DAY, 1, NgayHetHan_1)) cho 8.000 hội viên Platinum -> tổng chi > 35 triệu
SELECT
    'HD' + RIGHT('0000000000' + CAST(100000 + n AS VARCHAR(10)), 10) AS MaHD,
    2 AS STT,
    g.MaGoi,
    DATEADD(DAY, 1, DATEADD(MONTH, g.ThoiHan, DATEADD(DAY, -310, @Today))) AS NgayBatDau,
    DATEADD(MONTH, g.ThoiHan, DATEADD(DAY, 1, DATEADD(MONTH, g.ThoiHan, DATEADD(DAY, -310, @Today)))) AS NgayHetHan,
    g.SoBuoiPT AS SoBuoiPTConLai,
    0          AS DaSuDungSpa,
    g.Gia      AS DonGia,
    N'Đang hiệu lực' AS TrangThai
FROM #N
JOIN GOI_DICH_VU g ON g.MaGoi = 'G09'
WHERE n <= @NumPlatinum;

-- 4.5. HOA_DON & DANG_KY_GOI – Block C: 25.000 vé Spa lẻ (gồm 500 vé hiệu lực HÔM NAY để test SP09)
INSERT INTO HOA_DON (
    MaHD, MaHV, MaCN, MaNVLap, MaNVHuy, NgayLap, TyLeGiamGia,
    TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai, NgayHuy
)
SELECT
    'HD' + RIGHT('0000000000' + CAST(150000 + n AS VARCHAR(10)), 10) AS MaHD,
    'HV' + RIGHT('0000000'    + CAST(((@NumMembers / 2) + ((n - 1) % (@NumMembers / 2)) + 1) AS VARCHAR(7)), 7) AS MaHV,
    'CN' + RIGHT('00' + CAST(((n - 1) % 12) + 1 AS VARCHAR(2)), 2) AS MaCN,
    'NV' + RIGHT('0000' + CAST(253 + (((n - 1) % 12) * 10) + 2 + (n % 7) AS VARCHAR(4)), 4) AS MaNVLap,
    NULL AS MaNVHuy,
    CASE
        WHEN n <= @NumSpaToday THEN DATEADD(HOUR, 7, CAST(@Today AS DATETIME2(0)))
        ELSE DATEADD(HOUR, 9 + (n % 10), CAST(DATEADD(DAY, -((n % 340) + 1), @Today) AS DATETIME2(0)))
    END AS NgayLap,
    0.0000 AS TyLeGiamGia,
    0.00   AS TongThanhToan,
    CHOOSE((n % 3) + 1, N'VNPay', N'Tiền mặt', N'Thẻ') AS HinhThucThanhToan,
    CASE
        WHEN n <= @NumSpaToday THEN DATEADD(MINUTE, 2, DATEADD(HOUR, 7, CAST(@Today AS DATETIME2(0))))
        ELSE DATEADD(MINUTE, 2, DATEADD(HOUR, 9 + (n % 10), CAST(DATEADD(DAY, -((n % 340) + 1), @Today) AS DATETIME2(0))))
    END AS NgayThanhToan,
    N'Đã thanh toán' AS TrangThai,
    NULL AS NgayHuy
FROM #N
WHERE n <= @NumSpaInv;

INSERT INTO DANG_KY_GOI (
    MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai
)
SELECT
    hd.MaHD,
    1 AS STT,
    'G10' AS MaGoi,
    CAST(hd.NgayThanhToan AS DATE) AS NgayBatDau,
    CAST(hd.NgayThanhToan AS DATE) AS NgayHetHan,
    NULL   AS SoBuoiPTConLai,
    0      AS DaSuDungSpa,  -- Sẽ cập nhật = 1 cho các vé đã check-in ở mục 7.1
    350000 AS DonGia,
    CASE WHEN CAST(hd.NgayThanhToan AS DATE) < @Today THEN N'Hết hạn' ELSE N'Đang hiệu lực' END AS TrangThai
FROM HOA_DON hd
WHERE TRY_CAST(RIGHT(hd.MaHD, 10) AS INT) BETWEEN 150001 AND (150000 + @NumSpaInv);

-- 4.6. HOA_DON & CT_HOA_DON_SP – Block D: 45.000 hóa đơn sản phẩm bán lẻ (~103.500 dòng chi tiết)
-- MaNVLap: NV bán hàng đang hoạt động, không điều chuyển (slot +1..+7 của mỗi CN).
INSERT INTO HOA_DON (
    MaHD, MaHV, MaCN, MaNVLap, MaNVHuy, NgayLap, TyLeGiamGia,
    TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai, NgayHuy
)
SELECT
    'HD' + RIGHT('0000000000' + CAST(175000 + n AS VARCHAR(10)), 10) AS MaHD,
    'HV' + RIGHT('0000000'    + CAST(((n * 7) % @NumMembers) + 1 AS VARCHAR(7)), 7) AS MaHV,
    'CN' + RIGHT('00' + CAST(((n - 1) % 12) + 1 AS VARCHAR(2)), 2) AS MaCN,
    'NV' + RIGHT('0000' + CAST(373 + (((n - 1) % 12) * 9) + 1 + (n % 7) AS VARCHAR(4)), 4) AS MaNVLap,
    NULL AS MaNVHuy,
    DATEADD(MINUTE, (n * 13) % 720, DATEADD(HOUR, 8, CAST(DATEADD(DAY, -((n * 11) % 360 + 1), @Today) AS DATETIME2(0)))) AS NgayLap,
    CASE WHEN n % 12 = 0 THEN 0.0500 ELSE 0.0000 END AS TyLeGiamGia,
    0.00 AS TongThanhToan,
    CASE WHEN n > CAST(@NumRetailInv * 0.96 AS INT) THEN NULL
         ELSE CHOOSE((n % 3) + 1, N'VNPay', N'Thẻ', N'Tiền mặt') END AS HinhThucThanhToan,
    CASE WHEN n > CAST(@NumRetailInv * 0.96 AS INT) THEN NULL
         ELSE DATEADD(MINUTE, ((n * 13) % 720) + 2, DATEADD(HOUR, 8, CAST(DATEADD(DAY, -((n * 11) % 360 + 1), @Today) AS DATETIME2(0)))) END AS NgayThanhToan,
    CASE WHEN n > CAST(@NumRetailInv * 0.96 AS INT) THEN N'Chờ thanh toán' ELSE N'Đã thanh toán' END AS TrangThai,
    NULL AS NgayHuy
FROM #N
WHERE n <= @NumRetailInv;

-- Mỗi hóa đơn bán lẻ có 1 đến 3 dòng sản phẩm khác nhau thuộc SP001..SP038 (100% Đang bán ở mọi CN)
INSERT INTO CT_HOA_DON_SP (MaHD, MaSP, SoLuong, DonGia)
SELECT
    'HD' + RIGHT('0000000000' + CAST(175000 + x.n AS VARCHAR(10)), 10) AS MaHD,
    sp.MaSP,
    1 + ((x.n + v.ItemIdx) % 3) AS SoLuong,
    sp.GiaBan AS DonGia
FROM #N x
CROSS JOIN (VALUES (0),(1),(2)) v(ItemIdx)
JOIN SAN_PHAM sp ON sp.MaSP = 'SP' + RIGHT('000' + CAST(((x.n * 3 + v.ItemIdx * 7) % 38) + 1 AS VARCHAR(3)), 3)
WHERE x.n <= @NumRetailInv
  AND (
        v.ItemIdx = 0
     OR (v.ItemIdx = 1 AND x.n % 5 <> 0)    -- 80% hóa đơn có dòng thứ 2
     OR (v.ItemIdx = 2 AND x.n % 2 = 0)     -- 50% hóa đơn có dòng thứ 3 (TB = 2.3 dòng/HĐ => ~103.500 dòng)
  );

PRINT N'  + Đã nạp xong HOA_DON, DANG_KY_GOI và CT_HOA_DON_SP.';

/* ============================================================================
   5. NẠP LICH_HEN_PT (~80.160 dòng)
      - Trải đều đủ 300 ngày quá khứ ở MỌI mức @Scale (luôn có buổi trước & sau @TransferDatePT)
      - Đảm bảo 0 trùng/giao thoa 60 phút cho cả HLV & Hội viên (RB-LH-03, RB-LH-06)
      - MaCN khớp tuyệt đối LICH_SU_CONG_TAC của HLV tại ngày tập (RB-LH-04)
      - Ngày tập nằm trọn trong [NgayBatDau, NgayHetHan] gói PT (RB-LH-02)
      - Lịch tương lai 'Đã đặt' luôn cách >= 48 giờ (thỏa RB-LH-08 >= 24h)
   ============================================================================ */
;WITH PTBase AS (
    SELECT
        k,
        'NV' + RIGHT('0000' + CAST(13 + (k % 240) AS VARCHAR(4)), 4) AS MaHLV,
        (k % 240) AS h,
        (k / 240) AS q,
        CASE
            WHEN k < @NumPastPT THEN -1 - (((k / 240) * 300) / @PastPTDays)
            ELSE                      2 + ((k - @NumPastPT) / 240)
        END AS DayOffset,
        CASE
            WHEN k >= @NumPastPT THEN N'Đã đặt'
            WHEN ((k / 240) + (k % 240)) % 8 = 0 THEN N'Hủy'
            ELSE                      N'Đã hoàn thành'
        END AS TrangThai
    FROM (SELECT n - 1 AS k FROM #N WHERE n <= (@NumPastPT + @NumFuturePT)) s
),
PTGen AS (
    SELECT
        k, MaHLV, h, q, TrangThai,
        DATEADD(DAY, DayOffset, @Today) AS SessionDate,
        CASE
            WHEN DayOffset <= -141 THEN (k % @NumPlatinum) + 1
            WHEN DayOffset <= -51  THEN @NumPlatinum + ((k % (@NumGoldEnd - @NumPlatinum)) + 1)
            ELSE                        @NumGoldEnd  + ((k % (@NumPTPkgs  - @NumGoldEnd))  + 1)
        END AS PkgMemberNum
    FROM PTBase
)
INSERT INTO LICH_HEN_PT (
    MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai, DiemDanhGia, NhanXet, NgayDanhGia
)
SELECT
    'HD' + RIGHT('0000000000' + CAST(100000 + p.PkgMemberNum AS VARCHAR(10)), 10) AS MaHD,
    1 AS STT,
    ls.MaCNMoi AS MaCN,
    p.MaHLV,
    DATEADD(HOUR, 7 + ((p.h + p.q) % 12), CAST(p.SessionDate AS DATETIME2(0))) AS NgayGioTap,
    p.TrangThai,
    -- Điểm đánh giá chỉ khác NULL khi 'Đã hoàn thành'; giữ 3 HLV cuối (NV0250..NV0252) chưa có đánh giá để test BR_BC_06
    CASE
        WHEN p.TrangThai = N'Đã hoàn thành' AND (p.q + p.h) % 10 < 7 AND p.h < 237 THEN
            CHOOSE(((p.q * 3 + p.h) % 20) + 1,
                5, 5, 5, 5, 5, 5, 5, 5, 5,
                4, 4, 4, 4, 4, 4,
                3, 3, 3,
                2, 1)
        ELSE NULL
    END AS DiemDanhGia,
    CASE
        WHEN p.TrangThai = N'Đã hoàn thành' AND (p.q + p.h) % 10 < 5 AND p.h < 237 THEN
            CHOOSE(((p.q + p.h) % 6) + 1,
                N'HLV hướng dẫn rất tận tâm, chỉnh kỹ thuật chuẩn.',
                N'Buổi tập hiệu quả, cường độ phù hợp thể lực.',
                N'Nhiệt tình, đúng giờ, giáo án rõ ràng.',
                N'Rất hài lòng với buổi tập PT hôm nay.',
                N'Tốt, nên tăng thêm phần giãn cơ cuối buổi.',
                N'HLV chuyên nghiệp, theo sát động tác.')
        ELSE NULL
    END AS NhanXet,
    CASE
        WHEN p.TrangThai = N'Đã hoàn thành' AND (p.q + p.h) % 10 < 7 AND p.h < 237
            THEN DATEADD(HOUR, 9 + ((p.h + p.q) % 12), CAST(p.SessionDate AS DATETIME2(0)))
        ELSE NULL
    END AS NgayDanhGia
FROM PTGen p
JOIN LICH_SU_CONG_TAC ls
  ON ls.MaNV = p.MaHLV
 AND p.SessionDate >= ls.NgayBatDau
 AND (ls.NgayKetThuc IS NULL OR p.SessionDate <= ls.NgayKetThuc);

PRINT N'  + Đã nạp xong LICH_HEN_PT (' + CAST(@NumPastPT + @NumFuturePT AS NVARCHAR(20)) + N' dòng).';

/* ============================================================================
   6. NẠP CHECK_IN (~440.000 dòng trải đều 12 tháng, đủ cả 3 nhánh vào cổng BR_CI_01)
      - Phần 6.1: ~410.000 lượt check-in bằng gói Gym/Yoga/GroupX (~70% vào khung 17h–20h)
      - Phần 6.2: ~14.000 lượt check-in bằng vé Spa quá khứ (chặn trùng ngày với 6.1)
      - Phần 6.3: ~15.000 lượt check-in bằng lịch hẹn PT đã hoàn thành (vào sớm 15 phút; chặn trùng ngày)
      - Phần 6.4: 300 lượt check-in ĐANG MỞ (cài CN11 đạt ~93% sức chứa để test cảnh báo F25/SP14)
   ============================================================================ */

-- 6.1. Check-in gói Gym / Yoga / GroupX (5 lượt/gói cách nhau 16 ngày -> thỏa Anti-passback & phủ đều 12 tháng)
INSERT INTO CHECK_IN (MaHV, MaCN, MaCuaVao, MaCuaRa, MaHD, STT, ThoiGianVao, ThoiGianRa)
SELECT
    hd.MaHV,
    ci.MaCN,
    ci.MaCN + CASE WHEN (x.n + v.VisitIdx) % 2 = 0 THEN '-C1' ELSE '-C2' END AS MaCuaVao,
    ci.MaCN + '-C3' AS MaCuaRa,
    dkg.MaHD,
    dkg.STT,
    ci.TimeIn  AS ThoiGianVao,
    DATEADD(MINUTE, 45 + ((x.n * 3 + v.VisitIdx * 11) % 76), ci.TimeIn) AS ThoiGianRa
FROM DANG_KY_GOI dkg
JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
CROSS APPLY (SELECT TRY_CAST(RIGHT(dkg.MaHD, 10) AS INT) AS n) x
CROSS JOIN (VALUES (1),(2),(3),(4),(5)) v(VisitIdx)
CROSS APPLY (
    SELECT
        'CN' + RIGHT('00' + CAST(((x.n + v.VisitIdx) % 12) + 1 AS VARCHAR(2)), 2) AS MaCN,
        DATEADD(DAY, (v.VisitIdx * 16) + (x.n % 7), dkg.NgayBatDau) AS VisitDate
) d
CROSS APPLY (
    SELECT
        -- ~70% giờ cao điểm 17h-20h, 20% buổi sáng 06h-09h, 10% khung trưa/chiều
        DATEADD(MINUTE,
            (x.n * 7 + v.VisitIdx * 13) % 60,
            DATEADD(HOUR,
                CASE
                    WHEN (x.n + v.VisitIdx) % 10 < 7 THEN 17 + ((x.n + v.VisitIdx) % 3)  -- 17h..19h
                    WHEN (x.n + v.VisitIdx) % 10 < 9 THEN  6 + ((x.n + v.VisitIdx) % 3)  -- 06h..08h
                    ELSE                                  10 + ((x.n + v.VisitIdx) % 6)  -- 10h..15h
                END,
                CAST(d.VisitDate AS DATETIME2(0))
            )
        ) AS TimeIn,
        d.MaCN
) ci
WHERE x.n BETWEEN 1 AND @NumMembers
  AND dkg.TrangThai IN (N'Đang hiệu lực', N'Hết hạn')
  AND g.LoaiGoi IN (N'Gym', N'Yoga', N'GroupX')
  AND d.VisitDate >= dkg.NgayBatDau
  AND d.VisitDate <= dkg.NgayHetHan
  AND d.VisitDate < @Today
  AND d.VisitDate >= DATEADD(MONTH, -11, @FirstOfMonth);

-- 6.2. Check-in bằng vé Spa lẻ (các vé quá khứ; mỗi vé dùng tối đa 1 lần; không trùng ngày với 6.1)
INSERT INTO CHECK_IN (MaHV, MaCN, MaCuaVao, MaCuaRa, MaHD, STT, ThoiGianVao, ThoiGianRa)
SELECT
    hd.MaHV,
    hd.MaCN,
    hd.MaCN + '-C1' AS MaCuaVao,
    hd.MaCN + '-C3' AS MaCuaRa,
    dkg.MaHD,
    dkg.STT,
    DATEADD(MINUTE, 30, hd.NgayThanhToan)  AS ThoiGianVao,
    DATEADD(MINUTE, 105, hd.NgayThanhToan) AS ThoiGianRa
FROM DANG_KY_GOI dkg
JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
CROSS APPLY (SELECT TRY_CAST(RIGHT(dkg.MaHD, 10) AS INT) AS n) x
WHERE x.n BETWEEN 150001 AND (150000 + @NumSpaInv)
  AND dkg.NgayBatDau < @Today
  AND x.n % 5 < 3
  AND NOT EXISTS (
      SELECT 1 FROM CHECK_IN c
      WHERE c.MaHV = hd.MaHV
        AND CAST(c.ThoiGianVao AS DATE) = dkg.NgayBatDau
  );

-- 6.3. Check-in bằng lịch hẹn PT 1-1 đã hoàn thành (vào sớm 15 phút đúng cửa sổ 30 phút của RB-CI-03)
INSERT INTO CHECK_IN (MaHV, MaCN, MaCuaVao, MaCuaRa, MaHD, STT, ThoiGianVao, ThoiGianRa)
SELECT
    hd.MaHV,
    lh.MaCN,
    lh.MaCN + '-C2' AS MaCuaVao,
    lh.MaCN + '-C3' AS MaCuaRa,
    lh.MaHD,
    lh.STT,
    DATEADD(MINUTE, -15, lh.NgayGioTap) AS ThoiGianVao,
    DATEADD(MINUTE,  65, lh.NgayGioTap) AS ThoiGianRa
FROM LICH_HEN_PT lh
JOIN HOA_DON hd ON hd.MaHD = lh.MaHD
WHERE lh.TrangThai = N'Đã hoàn thành'
  AND CAST(lh.NgayGioTap AS DATE) < @Today
  AND DATEADD(MINUTE, -15, lh.NgayGioTap) >= hd.NgayThanhToan
  AND lh.MaLH % 4 = 0
  AND NOT EXISTS (
      SELECT 1 FROM CHECK_IN c
      WHERE c.MaHV = hd.MaHV
        AND CAST(c.ThoiGianVao AS DATE) = CAST(lh.NgayGioTap AS DATE)
  );

-- 6.4. Lượt Check-in ĐANG MỞ (ThoiGianRa IS NULL, MaCuaRa IS NULL, tối đa 1 lượt/MaHV)
-- An toàn khi chạy ở mọi khung giờ; cài CN11 đạt 140/150 khách (~93.3%) ở @Scale=1.0 để test cảnh báo quá tải F25/SP14.
DECLARE @LiveBaseTime DATETIME2(0) =
    CASE
        WHEN CAST(@Now AS TIME) < '06:30:00' THEN DATEADD(HOUR, 19, CAST(DATEADD(DAY, -1, @Today) AS DATETIME2(0)))
        WHEN CAST(@Now AS TIME) > '21:45:00' THEN DATEADD(HOUR, 19, CAST(@Today AS DATETIME2(0)))
        ELSE DATEADD(MINUTE, -75, @Now)
    END;
DECLARE @LiveDate DATE = CAST(@LiveBaseTime AS DATE);
DECLARE @CN11LiveTarget INT = CASE WHEN @Scale >= 0.50 THEN 140 ELSE 25 END;

;WITH ActiveGym AS (
    SELECT TOP (@NumLiveCheckin)
        ROW_NUMBER() OVER (ORDER BY hd.MaHV) AS rn,
        hd.MaHV,
        dkg.MaHD,
        dkg.STT
    FROM DANG_KY_GOI dkg
    JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
    JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
    CROSS APPLY (SELECT TRY_CAST(RIGHT(dkg.MaHD, 10) AS INT) AS n) x
    WHERE x.n BETWEEN 11 AND @NumMembers
      AND dkg.TrangThai = N'Đang hiệu lực'
      AND g.LoaiGoi IN (N'Gym', N'Yoga', N'GroupX')
      AND hd.NgayThanhToan <= @LiveBaseTime
      AND @LiveDate BETWEEN dkg.NgayBatDau AND dkg.NgayHetHan
      AND NOT EXISTS (
          SELECT 1 FROM CHECK_IN c
          WHERE c.MaHV = hd.MaHV
            AND (c.ThoiGianRa IS NULL OR CAST(c.ThoiGianVao AS DATE) = @LiveDate)
      )
)
INSERT INTO CHECK_IN (MaHV, MaCN, MaCuaVao, MaCuaRa, MaHD, STT, ThoiGianVao, ThoiGianRa)
SELECT
    a.MaHV,
    b.MaCN,
    b.MaCN + CASE WHEN a.rn % 2 = 0 THEN '-C1' ELSE '-C2' END AS MaCuaVao,
    NULL AS MaCuaRa,
    a.MaHD,
    a.STT,
    DATEADD(MINUTE, (a.rn % 50), @LiveBaseTime) AS ThoiGianVao,
    NULL AS ThoiGianRa
FROM ActiveGym a
CROSS APPLY (
    SELECT
        CASE
            WHEN a.rn <= @CN11LiveTarget THEN 'CN11'
            ELSE CHOOSE(((a.rn - @CN11LiveTarget - 1) % 11) + 1,
                'CN01','CN02','CN03','CN04','CN05','CN06','CN07','CN08','CN09','CN10','CN12')
        END AS MaCN
) b;

PRINT N'  + Đã nạp xong CHECK_IN (đủ Gym/Yoga/GroupX, Spa, PT 1-1 và ' + CAST(@NumLiveCheckin AS NVARCHAR(10)) + N' lượt đang mở).';

/* ============================================================================
   6.5. DỮ LIỆU "MẪU VÀNG" PHỤC VỤ DEMO & KIỂM THỬ CÁC CA BIÊN (KNOWN TEST IDs)
        Nạp TRƯỚC bước 7 để mọi cột dẫn xuất (TongThanhToan, SoBuoiPTConLai,
        TongChiTieu12T, DiemLoyalty, HOA_HONG_HLV, BANG_LUONG) tự động khớp 100%!
   ----------------------------------------------------------------------------
   - HV_TESTPT  + HD_TEST_PT1 : Gói PT G07 còn ĐÚNG 1 buổi (9/10 đã hoàn thành với NV0020) -> test tranh buổi cuối (SP06)
   - HV_TESTPT2 + HD_TEST_PT2 : Gói PT G07 có 1 lịch 'Đã đặt' hôm qua (test SP08) & 1 lịch +3 ngày (test SP07 hoàn buổi)
   - HV_TESTSPA + HD_TEST_SPA : CHỈ có vé Spa hôm nay chưa dùng -> test 2 cổng tranh 1 vé Spa (SP09)
   - HD_TEST_SP1 & HD_TEST_SP2: 2 HĐ 'Chờ thanh toán' tại CN01 cùng mua 1 hộp SP001 (tồn=1) -> test SP12
   - HV_TEST15M + HD_TEST_15A/B: Chi tiêu 14.880.000 (Silver) + HĐ 120.000 -> chạm ĐÚNG 15.000.000 (Gold) (TG02 + SP03 + TG01)
   - HV_TEST35M + HD_TEST_35A/B: Chi tiêu ĐÚNG 35.000.000 (Gold biên trên) + HĐ 120.000 -> lên Platinum (TG02 + SP03 + TG01)
   - NV0013 (Chưa duyệt tháng trước) & NV0014 (Đã duyệt tháng trước): HLV chuyển CN01 -> CN02 ngày 15 tháng trước -> test SP02/SP15/SP16
   ============================================================================ */

-- 6.5.1. 5 hội viên mẫu vàng độc lập (không trùng gói với tập 100k hội viên nền)
INSERT INTO HOI_VIEN (
    MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi,
    NgayDangKy, NgayCapNhatChiTieu, TongChiTieu12T, DiemLoyalty, MaHang
)
VALUES
    ('HV_TEST15M', N'Nguyễn Văn Mốc Mười Lăm',  '0999999001', 'test15m@fitlife.vn', '079999999001', N'Nam', '1996-05-15', N'10 Nguyễn Huệ, Quận 1, TP.HCM',  DATEADD(DAY, -200, @Now), @Now, 0.00, 0, @MaHangSilver),
    ('HV_TEST35M', N'Trần Thị Mốc Ba Mươi Lăm', '0999999002', 'test35m@fitlife.vn', '079999999002', N'Nữ',  '1994-08-20', N'20 Võ Văn Tần, Quận 3, TP.HCM',  DATEADD(DAY, -200, @Now), @Now, 0.00, 0, @MaHangSilver),
    ('HV_TESTPT',  N'Lê Hoàng Tranh Buổi Cuối', '0999999003', 'testpt1@fitlife.vn', '079999999003', N'Nam', '1995-03-10', N'30 Lê Lợi, Quận 1, TP.HCM',      DATEADD(DAY, -200, @Now), @Now, 0.00, 0, @MaHangSilver),
    ('HV_TESTPT2', N'Phạm Ngọc Hủy Và Hoàn',    '0999999004', 'testpt2@fitlife.vn', '079999999004', N'Nữ',  '1997-11-22', N'40 Hai Bà Trưng, Quận 1, TP.HCM',DATEADD(DAY, -200, @Now), @Now, 0.00, 0, @MaHangSilver),
    ('HV_TESTSPA', N'Võ Minh Vé Spa Độc Lập',   '0999999005', 'testspa@fitlife.vn', '079999999005', N'Nam', '1993-07-08', N'50 Đồng Khởi, Quận 1, TP.HCM',   DATEADD(DAY, -200, @Now), @Now, 0.00, 0, @MaHangSilver);

-- 6.5.2. Hóa đơn mẫu vàng (TongThanhToan sẽ được đồng bộ chính xác ở mục 7.3)
INSERT INTO HOA_DON (MaHD, MaHV, MaCN, MaNVLap, MaNVHuy, NgayLap, TyLeGiamGia, TongThanhToan, HinhThucThanhToan, NgayThanhToan, TrangThai, NgayHuy)
VALUES
    ('HD_TEST_PT1', 'HV_TESTPT',  'CN01', 'NV0255', NULL, DATEADD(DAY, -12, @Now), 0.0000, 0.00, N'Thẻ',   DATEADD(DAY, -12, @Now), N'Đã thanh toán', NULL),
    ('HD_TEST_PT2', 'HV_TESTPT2', 'CN01', 'NV0255', NULL, DATEADD(DAY, -12, @Now), 0.0000, 0.00, N'Thẻ',   DATEADD(DAY, -12, @Now), N'Đã thanh toán', NULL),
    ('HD_TEST_SPA', 'HV_TESTSPA', 'CN01', 'NV0255', NULL, DATEADD(HOUR, 7, CAST(@Today AS DATETIME2(0))), 0.0000, 0.00, N'VNPay', DATEADD(MINUTE, 2, DATEADD(HOUR, 7, CAST(@Today AS DATETIME2(0)))), N'Đã thanh toán', NULL),
    ('HD_TEST_SP1', 'HV0000004',  'CN01', 'NV0374', NULL, @Now,                    0.0000, 0.00, NULL,     NULL,                    N'Chờ thanh toán', NULL),
    ('HD_TEST_SP2', 'HV0000005',  'CN01', 'NV0374', NULL, @Now,                    0.0000, 0.00, NULL,     NULL,                    N'Chờ thanh toán', NULL),
    ('HD_TEST_15A', 'HV_TEST15M', 'CN01', 'NV0374', NULL, DATEADD(DAY, -30, @Now), 0.0000, 0.00, N'VNPay', DATEADD(DAY, -30, @Now), N'Đã thanh toán', NULL),
    ('HD_TEST_15B', 'HV_TEST15M', 'CN01', 'NV0374', NULL, @Now,                    0.0000, 0.00, NULL,     NULL,                    N'Chờ thanh toán', NULL),
    ('HD_TEST_35A', 'HV_TEST35M', 'CN02', 'NV0383', NULL, DATEADD(DAY, -30, @Now), 0.0000, 0.00, N'Thẻ',   DATEADD(DAY, -30, @Now), N'Đã thanh toán', NULL),
    ('HD_TEST_35B', 'HV_TEST35M', 'CN02', 'NV0383', NULL, @Now,                    0.0000, 0.00, NULL,     NULL,                    N'Chờ thanh toán', NULL);

-- 6.5.3. Dòng gói & dòng sản phẩm chuẩn giá niêm yết cho các hóa đơn mẫu vàng
INSERT INTO DANG_KY_GOI (MaHD, STT, MaGoi, NgayBatDau, NgayHetHan, SoBuoiPTConLai, DaSuDungSpa, DonGia, TrangThai)
VALUES
    ('HD_TEST_PT1', 1, 'G07', DATEADD(DAY, -12, @Today), DATEADD(MONTH, 3, DATEADD(DAY, -12, @Today)), 10,   0, 6000000, N'Đang hiệu lực'),
    ('HD_TEST_PT2', 1, 'G07', DATEADD(DAY, -12, @Today), DATEADD(MONTH, 3, DATEADD(DAY, -12, @Today)), 10,   0, 6000000, N'Đang hiệu lực'),
    ('HD_TEST_SPA', 1, 'G10', @Today,                    @Today,                                       NULL, 0,  350000, N'Đang hiệu lực');

-- HD_TEST_15A = 6*2.450.000 + 4*45.000 = 14.880.000 | + HD_TEST_15B (120.000) = ĐÚNG 15.000.000
-- HD_TEST_35A = 14*2.450.000 + 2*350.000 = 35.000.000 | + HD_TEST_35B (120.000) = 35.120.000 (> 35tr)
INSERT INTO CT_HOA_DON_SP (MaHD, MaSP, SoLuong, DonGia)
VALUES
    ('HD_TEST_SP1', 'SP001',  1,  980000),
    ('HD_TEST_SP2', 'SP001',  1,  980000),
    ('HD_TEST_15A', 'SP028',  6, 2450000),
    ('HD_TEST_15A', 'SP016',  4,   45000),
    ('HD_TEST_15B', 'SP040',  1,  120000),
    ('HD_TEST_35A', 'SP028', 14, 2450000),
    ('HD_TEST_35A', 'SP025',  2,  350000),
    ('HD_TEST_35B', 'SP040',  1,  120000);

-- 6.5.4. Lịch hẹn PT mẫu vàng (đặt lúc 06:00 để không bao giờ giao thoa với khung 07:00..18:00 của mục 5)
-- - HD_TEST_PT1: 9 buổi 'Đã hoàn thành' với NV0020 (CN01) -> SoBuoiPTConLai tự đồng bộ = 10 - 9 = 1 buổi!
-- - HD_TEST_PT2: 1 buổi hôm qua 06:00 'Đã đặt' (sẵn sàng gọi SP08) + 1 buổi +3 ngày 06:00 'Đã đặt' (sẵn sàng gọi SP07)
INSERT INTO LICH_HEN_PT (MaHD, STT, MaCN, MaHLV, NgayGioTap, TrangThai, DiemDanhGia, NhanXet, NgayDanhGia)
SELECT
    'HD_TEST_PT1', 1, 'CN01', 'NV0020',
    DATEADD(HOUR, 6, CAST(DATEADD(DAY, -(11 - n), @Today) AS DATETIME2(0))),
    N'Đã hoàn thành',
    5, N'Buổi tập mẫu kiểm thử SP06.',
    DATEADD(HOUR, 8, CAST(DATEADD(DAY, -(11 - n), @Today) AS DATETIME2(0)))
FROM #N
WHERE n <= 9
UNION ALL
SELECT 'HD_TEST_PT2', 1, 'CN01', 'NV0021', DATEADD(HOUR, 6, CAST(DATEADD(DAY, -1, @Today) AS DATETIME2(0))), N'Đã đặt', NULL, NULL, NULL
UNION ALL
SELECT 'HD_TEST_PT2', 1, 'CN01', 'NV0021', DATEADD(HOUR, 6, CAST(DATEADD(DAY,  3, @Today) AS DATETIME2(0))), N'Đã đặt', NULL, NULL, NULL;

PRINT N'  + Đã nạp xong nhóm dữ liệu mẫu vàng (5 hội viên test, 9 HĐ test, 11 lịch PT test).';

/* ============================================================================
   7. ĐỒNG BỘ 100% CÁC CỘT DẪN XUẤT & SINH CÁC BẢNG TỔNG HỢP
   ============================================================================ */

-- 7.1. Đồng bộ DANG_KY_GOI.DaSuDungSpa cho các vé Spa đã check-in
UPDATE dkg
SET dkg.DaSuDungSpa = 1
FROM DANG_KY_GOI dkg
WHERE dkg.MaGoi = 'G10'
  AND EXISTS (SELECT 1 FROM CHECK_IN c WHERE c.MaHD = dkg.MaHD AND c.STT = dkg.STT);

-- 7.2. Đồng bộ DANG_KY_GOI.SoBuoiPTConLai theo LICH_HEN_PT ('Đã đặt' và 'Đã hoàn thành')
UPDATE dkg
SET dkg.SoBuoiPTConLai = g.SoBuoiPT - ISNULL(u.UsedSessions, 0)
FROM DANG_KY_GOI dkg
JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
LEFT JOIN (
    SELECT MaHD, STT, COUNT(*) AS UsedSessions
    FROM LICH_HEN_PT
    WHERE TrangThai IN (N'Đã đặt', N'Đã hoàn thành')
    GROUP BY MaHD, STT
) u ON u.MaHD = dkg.MaHD AND u.STT = dkg.STT
WHERE g.LoaiGoi = N'PT 1-1';

-- 7.3. Đồng bộ HOA_DON.TongThanhToan khớp chính xác công thức DA-05 / RB-HD-03
;WITH LineTotals AS (
    SELECT MaHD, SUM(SubTotal) AS GrossAmount
    FROM (
        SELECT MaHD, SUM(CAST(DonGia AS DECIMAL(18,2))) AS SubTotal
        FROM DANG_KY_GOI
        GROUP BY MaHD
        UNION ALL
        SELECT MaHD, SUM(CAST(SoLuong AS DECIMAL(18,2)) * CAST(DonGia AS DECIMAL(18,2))) AS SubTotal
        FROM CT_HOA_DON_SP
        GROUP BY MaHD
    ) t
    GROUP BY MaHD
)
UPDATE hd
SET hd.TongThanhToan = CAST(ROUND(lt.GrossAmount * (1.0 - hd.TyLeGiamGia), 2) AS DECIMAL(15,2))
FROM HOA_DON hd
JOIN LineTotals lt ON lt.MaHD = hd.MaHD;

-- 7.4. Đồng bộ HOI_VIEN: TongChiTieu12T (365 ngày), DiemLoyalty (toàn bộ Đã thanh toán), MaHang
;WITH MemberStats AS (
    SELECT
        MaHV,
        SUM(CASE WHEN NgayThanhToan >= DATEADD(DAY, -365, @Now) THEN TongThanhToan ELSE 0 END) AS Spend12T,
        SUM(CAST(FLOOR(TongThanhToan / 100000.0) AS INT)) AS TotalPoints
    FROM HOA_DON
    WHERE TrangThai = N'Đã thanh toán'
    GROUP BY MaHV
)
UPDATE hv
SET hv.TongChiTieu12T    = ISNULL(ms.Spend12T, 0.00),
    hv.DiemLoyalty       = ISNULL(ms.TotalPoints, 0),
    hv.NgayCapNhatChiTieu = @Now,
    hv.MaHang            = CASE
                               WHEN ISNULL(ms.Spend12T, 0.00) <  15000000.00 THEN @MaHangSilver
                               WHEN ISNULL(ms.Spend12T, 0.00) <= 35000000.00 THEN @MaHangGold
                               ELSE                                               @MaHangPlatinum
                           END
FROM HOI_VIEN hv
LEFT JOIN MemberStats ms ON ms.MaHV = hv.MaHV;

-- 7.5. LICH_SU_HANG_HOI_VIEN (nhật ký thăng hạng cho mọi hội viên Gold và Platinum, gồm HV_TEST35M)
INSERT INTO LICH_SU_HANG_HOI_VIEN (MaHV, NgayDoi, MaHangCu, MaHangMoi, TongChiTieu12T)
-- Silver -> Gold
SELECT
    hv.MaHV,
    DATEADD(DAY, -45, @Now) AS NgayDoi,
    @MaHangSilver AS MaHangCu,
    @MaHangGold   AS MaHangMoi,
    CASE WHEN hv.MaHang = @MaHangGold THEN hv.TongChiTieu12T ELSE 21300000.00 END AS TongChiTieu12T
FROM HOI_VIEN hv
WHERE hv.MaHang IN (@MaHangGold, @MaHangPlatinum)
UNION ALL
-- Gold -> Platinum
SELECT
    hv.MaHV,
    DATEADD(DAY, -15, @Now) AS NgayDoi,
    @MaHangGold     AS MaHangCu,
    @MaHangPlatinum AS MaHangMoi,
    hv.TongChiTieu12T
FROM HOI_VIEN hv
WHERE hv.MaHang = @MaHangPlatinum;

-- 7.6. HOA_HONG_HLV (240 HLV x 12 tháng = 2.880 dòng)
-- - Tháng hiện tại: tất cả 'Chưa duyệt'.
-- - Tháng trước (@PrevMonthStart): giữ riêng NV0013 (chuyển CN01->CN02 ngày 15) ở trạng thái 'Chưa duyệt'
--   để demo SP02 & SP15; còn NV0014 (cũng chuyển CN01->CN02 ngày 15) ở trạng thái 'Đã duyệt' để test khóa bất biến!
;WITH Months12 AS (
    SELECT
        DATEADD(MONTH, -(n - 1), @FirstOfMonth) AS MonthStart,
        EOMONTH(DATEADD(MONTH, -(n - 1), @FirstOfMonth)) AS MonthEnd,
        CAST(MONTH(DATEADD(MONTH, -(n - 1), @FirstOfMonth)) AS TINYINT) AS Thang,
        CAST(YEAR(DATEADD(MONTH, -(n - 1), @FirstOfMonth)) AS SMALLINT) AS Nam
    FROM #N
    WHERE n <= 12
),
PTCount AS (
    SELECT
        MaHLV,
        CAST(MONTH(NgayGioTap) AS TINYINT) AS Thang,
        CAST(YEAR(NgayGioTap) AS SMALLINT) AS Nam,
        COUNT(*) AS SoBuoi
    FROM LICH_HEN_PT
    WHERE TrangThai = N'Đã hoàn thành'
    GROUP BY MaHLV, MONTH(NgayGioTap), YEAR(NgayGioTap)
)
INSERT INTO HOA_HONG_HLV (MaNV, Thang, Nam, SoBuoi, TongTien, TrangThaiDuyet, MaQLDuyet)
SELECT
    h.MaNV,
    m.Thang,
    m.Nam,
    ISNULL(pc.SoBuoi, 0) AS SoBuoi,
    CAST(ISNULL(pc.SoBuoi, 0) AS DECIMAL(15,0)) * h.DonGiaHoaHong AS TongTien,
    CASE
        WHEN m.MonthStart = @FirstOfMonth THEN N'Chưa duyệt'
        WHEN m.MonthStart = @PrevMonthStart AND h.MaNV = 'NV0013' THEN N'Chưa duyệt'
        ELSE N'Đã duyệt'
    END AS TrangThaiDuyet,
    CASE
        WHEN m.MonthStart = @FirstOfMonth THEN NULL
        WHEN m.MonthStart = @PrevMonthStart AND h.MaNV = 'NV0013' THEN NULL
        ELSE cn.MaQL
    END AS MaQLDuyet
FROM HLV h
CROSS JOIN Months12 m
LEFT JOIN PTCount pc ON pc.MaHLV = h.MaNV AND pc.Thang = m.Thang AND pc.Nam = m.Nam
OUTER APPLY (
    SELECT TOP (1) ls.MaCNMoi
    FROM LICH_SU_CONG_TAC ls
    WHERE ls.MaNV = h.MaNV
      AND ls.NgayBatDau <= m.MonthEnd
      AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= m.MonthEnd)
    ORDER BY ls.NgayBatDau DESC
) cur_br
JOIN CHI_NHANH cn ON cn.MaCN = cur_br.MaCNMoi;

-- 7.7. BANG_LUONG (480 NV x 12 tháng = 5.760 dòng; KHÔNG INSERT TongLuong vì là cột PERSISTED)
;WITH Months12 AS (
    SELECT
        DATEADD(MONTH, -(n - 1), @FirstOfMonth) AS MonthStart,
        EOMONTH(DATEADD(MONTH, -(n - 1), @FirstOfMonth)) AS MonthEnd,
        CAST(MONTH(DATEADD(MONTH, -(n - 1), @FirstOfMonth)) AS TINYINT) AS Thang,
        CAST(YEAR(DATEADD(MONTH, -(n - 1), @FirstOfMonth)) AS SMALLINT) AS Nam
    FROM #N
    WHERE n <= 12
)
INSERT INTO BANG_LUONG (
    MaNV, Thang, Nam, LuongCoBanApDung, DonGiaHoaHongApDung,
    TongHoaHong, TrangThaiDuyet, NgayDuyet, MaQLDuyet
)
SELECT
    nv.MaNV,
    m.Thang,
    m.Nam,
    nv.LuongCoBan AS LuongCoBanApDung,
    ISNULL(h.DonGiaHoaHong, 0) AS DonGiaHoaHongApDung,
    ISNULL(hh.TongTien, 0)     AS TongHoaHong,
    CASE
        WHEN m.MonthStart = @FirstOfMonth THEN N'Chưa duyệt'
        WHEN m.MonthStart = @PrevMonthStart AND nv.MaNV = 'NV0013' THEN N'Chưa duyệt'
        ELSE N'Đã duyệt'
    END AS TrangThaiDuyet,
    CASE
        WHEN m.MonthStart = @FirstOfMonth THEN NULL
        WHEN m.MonthStart = @PrevMonthStart AND nv.MaNV = 'NV0013' THEN NULL
        ELSE m.MonthEnd
    END AS NgayDuyet,
    CASE
        WHEN m.MonthStart = @FirstOfMonth THEN NULL
        WHEN m.MonthStart = @PrevMonthStart AND nv.MaNV = 'NV0013' THEN NULL
        ELSE cn.MaQL
    END AS MaQLDuyet
FROM NHAN_VIEN nv
CROSS JOIN Months12 m
LEFT JOIN HLV h ON h.MaNV = nv.MaNV
LEFT JOIN HOA_HONG_HLV hh ON hh.MaNV = nv.MaNV AND hh.Thang = m.Thang AND hh.Nam = m.Nam
OUTER APPLY (
    SELECT TOP (1) ls.MaCNMoi
    FROM LICH_SU_CONG_TAC ls
    WHERE ls.MaNV = nv.MaNV
      AND ls.NgayBatDau <= m.MonthEnd
      AND (ls.NgayKetThuc IS NULL OR ls.NgayKetThuc >= m.MonthEnd)
    ORDER BY ls.NgayBatDau DESC
) cur_br
JOIN CHI_NHANH cn ON cn.MaCN = cur_br.MaCNMoi;

-- Dọn bảng tạm Tally Table
DROP TABLE #N;

PRINT N'  + Đã đồng bộ xong 100% cột dẫn xuất & nạp LICH_SU_HANG_HOI_VIEN, HOA_HONG_HLV, BANG_LUONG.';

/* ============================================================================
   8. KHỐI TỰ KIỂM TRA TOÀN VẸN & THỐNG KÊ (SELF-CHECK)
      Mọi dòng kiểm tra lỗi ở mục 8.2 PHẢI trả về SoLoi = 0.
   ============================================================================ */
PRINT N'=== HOÀN TẤT NẠP DỮ LIỆU TRONG ' + CAST(DATEDIFF(MILLISECOND, @tStart, SYSDATETIME()) / 1000.0 AS NVARCHAR(20)) + N' GIÂY ===';

-- 8.1. Thống kê số dòng 20 bảng
SELECT TableName, RowCnt
FROM (
    SELECT 1  AS Ord, 'HANG_HOI_VIEN'         AS TableName, COUNT(*) AS RowCnt FROM HANG_HOI_VIEN
    UNION ALL SELECT 2,  'CHI_NHANH',             COUNT(*) FROM CHI_NHANH
    UNION ALL SELECT 3,  'CN_DICH_VU_TIEN_ICH',   COUNT(*) FROM CN_DICH_VU_TIEN_ICH
    UNION ALL SELECT 4,  'CUA_KIEM_SOAT',         COUNT(*) FROM CUA_KIEM_SOAT
    UNION ALL SELECT 5,  'GOI_DICH_VU',           COUNT(*) FROM GOI_DICH_VU
    UNION ALL SELECT 6,  'SAN_PHAM',              COUNT(*) FROM SAN_PHAM
    UNION ALL SELECT 7,  'TON_KHO',               COUNT(*) FROM TON_KHO
    UNION ALL SELECT 8,  'NHAN_VIEN',             COUNT(*) FROM NHAN_VIEN
    UNION ALL SELECT 9,  'HLV',                   COUNT(*) FROM HLV
    UNION ALL SELECT 10, 'TAI_KHOAN',             COUNT(*) FROM TAI_KHOAN
    UNION ALL SELECT 11, 'LICH_SU_CONG_TAC',      COUNT(*) FROM LICH_SU_CONG_TAC
    UNION ALL SELECT 12, 'HOI_VIEN',              COUNT(*) FROM HOI_VIEN
    UNION ALL SELECT 13, 'LICH_SU_HANG_HOI_VIEN', COUNT(*) FROM LICH_SU_HANG_HOI_VIEN
    UNION ALL SELECT 14, 'HOA_DON',               COUNT(*) FROM HOA_DON
    UNION ALL SELECT 15, 'DANG_KY_GOI',           COUNT(*) FROM DANG_KY_GOI
    UNION ALL SELECT 16, 'CT_HOA_DON_SP',         COUNT(*) FROM CT_HOA_DON_SP
    UNION ALL SELECT 17, 'LICH_HEN_PT',           COUNT(*) FROM LICH_HEN_PT
    UNION ALL SELECT 18, 'CHECK_IN',              COUNT(*) FROM CHECK_IN
    UNION ALL SELECT 19, 'HOA_HONG_HLV',          COUNT(*) FROM HOA_HONG_HLV
    UNION ALL SELECT 20, 'BANG_LUONG',            COUNT(*) FROM BANG_LUONG
) s
ORDER BY Ord;

-- 8.2. Kiểm chứng 13 quy tắc toàn vẹn dữ liệu cốt lõi (mọi dòng SoLoi PHẢI = 0)
;WITH CheckInLag AS (
    SELECT MaHV, ThoiGianVao,
           LAG(ThoiGianVao) OVER (PARTITION BY MaHV ORDER BY ThoiGianVao, MaCheckIn) AS PrevIn
    FROM CHECK_IN
),
PT_HLV_Lag AS (
    SELECT MaHLV, NgayGioTap,
           LAG(NgayGioTap) OVER (PARTITION BY MaHLV ORDER BY NgayGioTap, MaLH) AS PrevTap
    FROM LICH_HEN_PT
    WHERE TrangThai <> N'Hủy'
),
PT_HV_Lag AS (
    SELECT hd.MaHV, lh.NgayGioTap,
           LAG(lh.NgayGioTap) OVER (PARTITION BY hd.MaHV ORDER BY lh.NgayGioTap, lh.MaLH) AS PrevTap
    FROM LICH_HEN_PT lh
    JOIN HOA_DON hd ON hd.MaHD = lh.MaHD
    WHERE lh.TrangThai <> N'Hủy'
),
PkgLag AS (
    SELECT hd.MaHV, g.LoaiGoi, dkg.NgayBatDau,
           LAG(dkg.NgayHetHan) OVER (PARTITION BY hd.MaHV, g.LoaiGoi ORDER BY dkg.NgayBatDau, dkg.MaHD, dkg.STT) AS PrevEnd
    FROM DANG_KY_GOI dkg
    JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
    JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
    WHERE g.LoaiGoi <> N'Spa'
      AND dkg.TrangThai IN (N'Đang hiệu lực', N'Hết hạn')
)
SELECT N'01. Hóa đơn rỗng chi tiết (RB-HD-04)' AS KiemTra, COUNT(*) AS SoLoi
FROM HOA_DON hd
WHERE NOT EXISTS (SELECT 1 FROM DANG_KY_GOI d WHERE d.MaHD = hd.MaHD)
  AND NOT EXISTS (SELECT 1 FROM CT_HOA_DON_SP c WHERE c.MaHD = hd.MaHD)
UNION ALL
SELECT N'02. Lệch TongThanhToan hóa đơn (RB-HD-03)', COUNT(*)
FROM HOA_DON hd
JOIN (
    SELECT MaHD, SUM(Sub) AS Gross FROM (
        SELECT MaHD, SUM(CAST(DonGia AS DECIMAL(18,2))) AS Sub FROM DANG_KY_GOI GROUP BY MaHD
        UNION ALL
        SELECT MaHD, SUM(CAST(SoLuong AS DECIMAL(18,2)) * CAST(DonGia AS DECIMAL(18,2))) FROM CT_HOA_DON_SP GROUP BY MaHD
    ) x GROUP BY MaHD
) g ON g.MaHD = hd.MaHD
WHERE hd.TongThanhToan <> CAST(ROUND(g.Gross * (1.0 - hd.TyLeGiamGia), 2) AS DECIMAL(15,2))
UNION ALL
SELECT N'03. Hội viên có >= 2 phiên CHECK_IN đang mở (RB-CI-04)', COUNT(*)
FROM (SELECT MaHV FROM CHECK_IN WHERE ThoiGianRa IS NULL GROUP BY MaHV HAVING COUNT(*) > 1) x
UNION ALL
SELECT N'04. Vi phạm Anti-passback < 5 phút giữa 2 lần vào (RB-CI-02)', COUNT(*)
FROM CheckInLag
WHERE PrevIn IS NOT NULL AND DATEADD(MINUTE, 5, PrevIn) > ThoiGianVao
UNION ALL
SELECT N'05. Vé Spa check-in nhưng DaSuDungSpa = 0 hoặc dùng > 1 lần (RB-GD-02)', COUNT(*)
FROM DANG_KY_GOI d
LEFT JOIN (SELECT MaHD, STT, COUNT(*) AS Cnt FROM CHECK_IN GROUP BY MaHD, STT) c
  ON c.MaHD = d.MaHD AND c.STT = d.STT
WHERE d.MaGoi = 'G10'
  AND ((ISNULL(c.Cnt, 0) > 1) OR (ISNULL(c.Cnt, 0) = 1 AND d.DaSuDungSpa = 0) OR (ISNULL(c.Cnt, 0) = 0 AND d.DaSuDungSpa = 1))
UNION ALL
SELECT N'06. Lịch PT trùng/giao thoa 60p của HLV (RB-LH-03)', COUNT(*)
FROM PT_HLV_Lag
WHERE PrevTap IS NOT NULL AND DATEADD(MINUTE, 60, PrevTap) > NgayGioTap
UNION ALL
SELECT N'07. Lịch PT trùng/giao thoa 60p của Hội viên (RB-LH-06)', COUNT(*)
FROM PT_HV_Lag
WHERE PrevTap IS NOT NULL AND DATEADD(MINUTE, 60, PrevTap) > NgayGioTap
UNION ALL
SELECT N'08. Lịch PT sai CN công tác HLV (RB-LH-04) hoặc ngoài hạn gói (RB-LH-02)', COUNT(*)
FROM LICH_HEN_PT lh
JOIN DANG_KY_GOI d ON d.MaHD = lh.MaHD AND d.STT = lh.STT
WHERE lh.TrangThai <> N'Hủy'
  AND (
        CAST(lh.NgayGioTap AS DATE) < d.NgayBatDau
     OR CAST(lh.NgayGioTap AS DATE) > d.NgayHetHan
     OR NOT EXISTS (
            SELECT 1 FROM LICH_SU_CONG_TAC ls
            WHERE ls.MaNV = lh.MaHLV AND ls.MaCNMoi = lh.MaCN
              AND CAST(lh.NgayGioTap AS DATE) >= ls.NgayBatDau
              AND (ls.NgayKetThuc IS NULL OR CAST(lh.NgayGioTap AS DATE) <= ls.NgayKetThuc)
        )
  )
UNION ALL
SELECT N'09. Gói PT sai SoBuoiPTConLai (RB-GD-05 / DA-04)', COUNT(*)
FROM DANG_KY_GOI d
JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
LEFT JOIN (
    SELECT MaHD, STT, COUNT(*) AS UsedCnt
    FROM LICH_HEN_PT
    WHERE TrangThai IN (N'Đã đặt', N'Đã hoàn thành')
    GROUP BY MaHD, STT
) u ON u.MaHD = d.MaHD AND u.STT = d.STT
WHERE g.LoaiGoi = N'PT 1-1'
  AND (d.SoBuoiPTConLai < 0 OR d.SoBuoiPTConLai > g.SoBuoiPT OR d.SoBuoiPTConLai <> g.SoBuoiPT - ISNULL(u.UsedCnt, 0))
UNION ALL
SELECT N'10. Gói dịch vụ cùng loại bị chồng lấn ngày (RB-GD-03)', COUNT(*)
FROM PkgLag
WHERE PrevEnd IS NOT NULL AND NgayBatDau <= PrevEnd
UNION ALL
SELECT N'11. Phân bổ hạng hội viên lệch TongChiTieu12T (RB-HV-04)', COUNT(*)
FROM HOI_VIEN hv
JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
WHERE hv.TongChiTieu12T < h.NCTToiThieu OR (h.NCTToiDa IS NOT NULL AND hv.TongChiTieu12T > h.NCTToiDa)
UNION ALL
SELECT N'12. Lệch hoa hồng HLV hoặc bảng lương (RB-NS-09 / RB-NS-10)', COUNT(*)
FROM HOA_HONG_HLV hh
JOIN HLV h ON h.MaNV = hh.MaNV
JOIN BANG_LUONG bl ON bl.MaNV = hh.MaNV AND bl.Thang = hh.Thang AND bl.Nam = hh.Nam
LEFT JOIN (
    SELECT MaHLV, MONTH(NgayGioTap) AS Thang, YEAR(NgayGioTap) AS Nam, COUNT(*) AS Cnt
    FROM LICH_HEN_PT WHERE TrangThai = N'Đã hoàn thành'
    GROUP BY MaHLV, MONTH(NgayGioTap), YEAR(NgayGioTap)
) pt ON pt.MaHLV = hh.MaNV AND pt.Thang = hh.Thang AND pt.Nam = hh.Nam
WHERE hh.SoBuoi <> ISNULL(pt.Cnt, 0)
   OR hh.TongTien <> CAST(hh.SoBuoi AS DECIMAL(15,0)) * h.DonGiaHoaHong
   OR bl.TongHoaHong <> hh.TongTien
UNION ALL
SELECT N'13. Lượt CHECK_IN có ThoiGianVao trước giờ thanh toán hóa đơn', COUNT(*)
FROM CHECK_IN ci
JOIN HOA_DON hd ON hd.MaHD = ci.MaHD
WHERE ci.ThoiGianVao < hd.NgayThanhToan;
GO
