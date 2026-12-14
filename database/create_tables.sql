/* =====================================================================
   FitLife Hub - Giai doan 2 (M1) - Script tao bang
   Nguon: sheet List Tables, List Foreign Keys, Derived Attributes
   Pham vi: bang, PK, FK, UNIQUE, CHECK, DEFAULT, filtered unique index.
   KHONG co: trigger, stored procedure, partition, index hieu nang (de GD2/GD3).
   Chay tren SQL Server 2019+. Co the chay lai nhieu lan (drop/create).
   ===================================================================== */

IF DB_ID(N'FitLifeHub') IS NULL
    CREATE DATABASE FitLifeHub COLLATE Vietnamese_CI_AS;
GO
USE FitLifeHub;
GO
/* Bat buoc cho filtered index va cot tinh toan PERSISTED (sqlcmd mac dinh QUOTED_IDENTIFIER OFF) */
SET QUOTED_IDENTIFIER ON;
GO

/* ---------- 0. Drop theo thu tu nguoc phu thuoc (de chay lai) ---------- */
DROP TABLE IF EXISTS dbo.CHECK_IN;
DROP TABLE IF EXISTS dbo.LICH_HEN_PT;
DROP TABLE IF EXISTS dbo.CT_HOA_DON_SP;
DROP TABLE IF EXISTS dbo.DANG_KY_GOI;
DROP TABLE IF EXISTS dbo.HOA_DON;
DROP TABLE IF EXISTS dbo.LICH_SU_HANG_HOI_VIEN;
DROP TABLE IF EXISTS dbo.TON_KHO;
DROP TABLE IF EXISTS dbo.CN_DICH_VU_TIEN_ICH;
DROP TABLE IF EXISTS dbo.CUA_KIEM_SOAT;
DROP TABLE IF EXISTS dbo.LICH_SU_CONG_TAC;
DROP TABLE IF EXISTS dbo.BANG_LUONG;
DROP TABLE IF EXISTS dbo.HOA_HONG_HLV;
DROP TABLE IF EXISTS dbo.TAI_KHOAN;
DROP TABLE IF EXISTS dbo.HLV;
DROP TABLE IF EXISTS dbo.CHI_NHANH;
DROP TABLE IF EXISTS dbo.NHAN_VIEN;
DROP TABLE IF EXISTS dbo.HOI_VIEN;
DROP TABLE IF EXISTS dbo.SAN_PHAM;
DROP TABLE IF EXISTS dbo.GOI_DICH_VU;
DROP TABLE IF EXISTS dbo.HANG_HOI_VIEN;
GO

/* ---------- 1. Bang goc (khong phu thuoc bang khac) ---------- */

CREATE TABLE dbo.HANG_HOI_VIEN (
    MaHang       VARCHAR(10)   NOT NULL,
    TenHang      VARCHAR(10)   NOT NULL,
    NCTToiThieu  DECIMAL(15,2) NOT NULL CONSTRAINT DF_HANG_NCTToiThieu DEFAULT 0,
    NCTToiDa     DECIMAL(15,2) NULL,                       -- NULL voi Platinum
    CONSTRAINT PK_HANG_HOI_VIEN PRIMARY KEY (MaHang),
    CONSTRAINT UQ_HANG_TenHang  UNIQUE (TenHang),
    CONSTRAINT CK_HANG_TenHang  CHECK (TenHang IN ('Silver','Gold','Platinum')),   -- RB-HV-03
    CONSTRAINT CK_HANG_NCTToiThieu CHECK (NCTToiThieu >= 0),                       -- RB-HV-03
    CONSTRAINT CK_HANG_NCTToiDa CHECK (NCTToiDa IS NULL OR NCTToiDa > NCTToiThieu) -- RB-HV-03
);
GO

CREATE TABLE dbo.GOI_DICH_VU (
    MaGoi    VARCHAR(10)   NOT NULL,
    TenGoi   NVARCHAR(100) NOT NULL,
    LoaiGoi  NVARCHAR(10)  NOT NULL,
    ThoiHan  TINYINT       NULL,        -- thang; NULL/0 voi ve Spa le
    SoBuoiPT SMALLINT      NULL,
    Gia      DECIMAL(15,0) NOT NULL,
    CONSTRAINT PK_GOI_DICH_VU PRIMARY KEY (MaGoi),
    CONSTRAINT UQ_GOI_TenGoi  UNIQUE (TenGoi),                                            -- RB-GD-01
    CONSTRAINT CK_GOI_LoaiGoi CHECK (LoaiGoi IN (N'Gym',N'Yoga',N'GroupX',N'PT 1-1',N'Spa')), -- RB-GD-01
    CONSTRAINT CK_GOI_ThoiHan CHECK (ThoiHan IS NULL OR ThoiHan IN (0,3,6,12)),           -- RB-GD-01
    -- ISNULL de tranh UNKNOWN: PT 1-1 ma SoBuoiPT NULL phai bi tu choi
    CONSTRAINT CK_GOI_SoBuoiPT CHECK (
        (LoaiGoi = N'PT 1-1' AND ISNULL(SoBuoiPT,0) > 0) OR
        (LoaiGoi <> N'PT 1-1' AND ISNULL(SoBuoiPT,0) = 0)),                               -- RB-GD-01
    CONSTRAINT CK_GOI_Gia CHECK (Gia > 0)                                                 -- RB-GD-01
);
GO

CREATE TABLE dbo.SAN_PHAM (
    MaSP   VARCHAR(10)   NOT NULL,
    TenSP  NVARCHAR(100) NOT NULL,
    LoaiSP NVARCHAR(25)  NOT NULL,
    GiaBan DECIMAL(15,0) NOT NULL,
    CONSTRAINT PK_SAN_PHAM PRIMARY KEY (MaSP),
    CONSTRAINT UQ_SANPHAM_TenSP UNIQUE (TenSP),                                           -- RB-HD-01
    CONSTRAINT CK_SANPHAM_LoaiSP CHECK (LoaiSP IN
        (N'Thực phẩm bổ sung', N'Bình nước', N'Thảm yoga', N'Phụ kiện khác')),           -- BR_HD_06
    CONSTRAINT CK_SANPHAM_GiaBan CHECK (GiaBan > 0)                                       -- RB-HD-01
);
GO

CREATE TABLE dbo.NHAN_VIEN (
    MaNV       VARCHAR(10)   NOT NULL,
    HoTen      NVARCHAR(100) NOT NULL,
    SDT        VARCHAR(10)   NOT NULL,
    ChucVu     NVARCHAR(20)  NOT NULL,
    LuongCoBan DECIMAL(15,0) NOT NULL CONSTRAINT DF_NV_LuongCoBan DEFAULT 0,
    CONSTRAINT PK_NHAN_VIEN PRIMARY KEY (MaNV),
    -- T-SQL LIKE khong co {9}, phai lap 9 lan [0-9]
    CONSTRAINT CK_NV_SDT CHECK (SDT LIKE '0[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'), -- RB-HV-01
    CONSTRAINT CK_NV_ChucVu CHECK (ChucVu IN
        (N'HLV', N'Lễ tân', N'Quản lý chi nhánh', N'Nhân viên bán hàng')),               -- RB-NS-05
    CONSTRAINT CK_NV_LuongCoBan CHECK (LuongCoBan >= 0)                                   -- RB-NS-05
);
GO

/* ---------- 2. Bang phu thuoc cap 1 ---------- */

CREATE TABLE dbo.HOI_VIEN (
    MaHV               VARCHAR(10)   NOT NULL,
    HoTen              NVARCHAR(100) NOT NULL,
    SDT                VARCHAR(10)   NOT NULL,
    Email              VARCHAR(100)  NULL,
    CCCD               VARCHAR(12)   NOT NULL,
    GioiTinh           NVARCHAR(5)   NOT NULL,
    NgaySinh           DATE          NOT NULL,
    DiaChi             NVARCHAR(255) NULL,
    NgayDangKy         DATETIME2(0)  NOT NULL CONSTRAINT DF_HV_NgayDangKy DEFAULT GETDATE(),
    NgayCapNhatChiTieu DATETIME2(0)  NOT NULL CONSTRAINT DF_HV_NgayCapNhatChiTieu DEFAULT GETDATE(),
    TongChiTieu12T     DECIMAL(15,2) NOT NULL CONSTRAINT DF_HV_TongChiTieu12T DEFAULT 0,   -- DA-01
    DiemLoyalty        INT           NOT NULL CONSTRAINT DF_HV_DiemLoyalty DEFAULT 0,      -- DA-02
    MaHang             VARCHAR(10)   NOT NULL CONSTRAINT DF_HV_MaHang DEFAULT 'HG01',      -- DA-03 (HG01 = Silver, xem seed)
    CONSTRAINT PK_HOI_VIEN PRIMARY KEY (MaHV),
    CONSTRAINT UQ_HV_SDT  UNIQUE (SDT),                                                    -- RB-HV-01
    CONSTRAINT UQ_HV_CCCD UNIQUE (CCCD),                                                   -- RB-HV-01
    CONSTRAINT CK_HV_SDT CHECK (SDT LIKE '0[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),-- RB-HV-01
    CONSTRAINT CK_HV_GioiTinh CHECK (GioiTinh IN (N'Nam', N'Nữ', N'Khác')),                -- RB-HV-06
    CONSTRAINT CK_HV_NgaySinh_TruocDangKy CHECK (CAST(NgaySinh AS DATETIME2(0)) < NgayDangKy), -- RB-HV-02
    -- du 12 tuoi tinh theo sinh nhat (DATEDIFF(year) se sai neu chua qua sinh nhat)
    CONSTRAINT CK_HV_Du12Tuoi CHECK (DATEADD(YEAR, 12, NgaySinh) <= CAST(NgayDangKy AS DATE)), -- RB-HV-02
    CONSTRAINT CK_HV_TongChiTieu12T CHECK (TongChiTieu12T >= 0),                           -- RB-HV-04
    CONSTRAINT CK_HV_DiemLoyalty CHECK (DiemLoyalty >= 0)                                  -- RB-HV-07
);
GO
-- Email co the NULL nhung neu co thi duy nhat (UNIQUE thuong chi cho 1 NULL) -> filtered unique index
CREATE UNIQUE INDEX UX_HV_Email ON dbo.HOI_VIEN (Email) WHERE Email IS NOT NULL;           -- RB-HV-01
GO

CREATE TABLE dbo.CHI_NHANH (
    MaCN         VARCHAR(10)   NOT NULL,
    TenCN        NVARCHAR(100) NOT NULL,
    DiaChi       NVARCHAR(255) NOT NULL,
    SDT          VARCHAR(10)   NOT NULL,
    GioMo        TIME(0)       NOT NULL CONSTRAINT DF_CN_GioMo DEFAULT '05:30',
    GioDong      TIME(0)       NOT NULL CONSTRAINT DF_CN_GioDong DEFAULT '22:00',
    TrangThai    NVARCHAR(20)  NOT NULL CONSTRAINT DF_CN_TrangThai DEFAULT N'Đang hoạt động',
    SucChuaToiDa INT           NOT NULL,
    MaQL         VARCHAR(10)   NOT NULL,
    CONSTRAINT PK_CHI_NHANH PRIMARY KEY (MaCN),
    CONSTRAINT UQ_CN_DiaChi UNIQUE (DiaChi),                                               -- RB-NS-03
    CONSTRAINT UQ_CN_MaQL   UNIQUE (MaQL),                                                 -- RB-NS-04 (1 quan ly - 1 chi nhanh)
    CONSTRAINT CK_CN_SDT CHECK (SDT LIKE '0[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),-- RB-HV-01
    CONSTRAINT CK_CN_Gio CHECK (GioDong > GioMo),                                          -- RB-NS-01
    CONSTRAINT CK_CN_TrangThai CHECK (TrangThai IN (N'Đang hoạt động', N'Ngừng hoạt động')),
    CONSTRAINT CK_CN_SucChua CHECK (SucChuaToiDa > 0)                                      -- RB-NS-01
);
GO

CREATE TABLE dbo.HLV (
    MaNV          VARCHAR(10)   NOT NULL,
    ChungChi      NVARCHAR(200) NULL,
    ChuyenMon     NVARCHAR(100) NULL,
    DonGiaHoaHong DECIMAL(15,0) NOT NULL CONSTRAINT DF_HLV_DonGiaHoaHong DEFAULT 100000,
    CONSTRAINT PK_HLV PRIMARY KEY (MaNV),
    CONSTRAINT CK_HLV_DonGiaHoaHong CHECK (DonGiaHoaHong > 0)                              -- RB-NS-06
);
GO

CREATE TABLE dbo.TAI_KHOAN (
    MaNV            VARCHAR(10)  NOT NULL,
    TenDangNhap     VARCHAR(50)  NOT NULL,
    MatKhau         VARCHAR(255) NOT NULL,          -- chi luu hash (bcrypt ~60 ky tu)
    TrangThai       NVARCHAR(20) NOT NULL CONSTRAINT DF_TK_TrangThai DEFAULT N'Còn hoạt động',
    LanDangNhapCuoi DATETIME2(0) NULL,
    CONSTRAINT PK_TAI_KHOAN PRIMARY KEY (MaNV),
    CONSTRAINT UQ_TK_TenDangNhap UNIQUE (TenDangNhap),                                     -- RB-NS-07
    CONSTRAINT CK_TK_TrangThai CHECK (TrangThai IN (N'Còn hoạt động', N'Ngừng hoạt động')) -- RB-NS-07
);
GO

CREATE TABLE dbo.HOA_HONG_HLV (
    MaNV           VARCHAR(10)   NOT NULL,
    Thang          TINYINT       NOT NULL,
    Nam            SMALLINT      NOT NULL,
    SoBuoi         INT           NOT NULL CONSTRAINT DF_HH_SoBuoi DEFAULT 0,               -- DA-06
    TongTien       DECIMAL(15,0) NOT NULL CONSTRAINT DF_HH_TongTien DEFAULT 0,             -- DA-07
    TrangThaiDuyet NVARCHAR(10)  NOT NULL CONSTRAINT DF_HH_TrangThaiDuyet DEFAULT N'Chưa duyệt',
    MaQLDuyet      VARCHAR(10)   NULL,
    CONSTRAINT PK_HOA_HONG_HLV PRIMARY KEY (MaNV, Thang, Nam),
    CONSTRAINT CK_HH_Thang CHECK (Thang BETWEEN 1 AND 12),
    CONSTRAINT CK_HH_SoBuoi CHECK (SoBuoi >= 0),                                           -- RB-NS-10
    CONSTRAINT CK_HH_TongTien CHECK (TongTien >= 0),                                       -- RB-NS-10
    CONSTRAINT CK_HH_TrangThaiDuyet CHECK (TrangThaiDuyet IN (N'Chưa duyệt', N'Đã duyệt')),
    -- da duyet thi phai co nguoi duyet (kiem tra chuc vu = Quan ly chi nhanh: trigger)
    CONSTRAINT CK_HH_QLDuyet CHECK (TrangThaiDuyet <> N'Đã duyệt' OR MaQLDuyet IS NOT NULL) -- RB-NS-10
);
GO

CREATE TABLE dbo.BANG_LUONG (
    MaNV                VARCHAR(10)   NOT NULL,
    Thang               TINYINT       NOT NULL,
    Nam                 SMALLINT      NOT NULL,
    LuongCoBanApDung    DECIMAL(15,0) NOT NULL,
    DonGiaHoaHongApDung DECIMAL(15,0) NOT NULL,
    TongHoaHong         DECIMAL(15,0) NOT NULL CONSTRAINT DF_BL_TongHoaHong DEFAULT 0,     -- DA-08
    TongLuong           AS CAST(LuongCoBanApDung + TongHoaHong AS DECIMAL(15,0)) PERSISTED, -- DA-09 (cot tinh toan)
    TrangThaiDuyet      NVARCHAR(10)  NOT NULL CONSTRAINT DF_BL_TrangThaiDuyet DEFAULT N'Chưa duyệt',
    NgayDuyet           DATE          NULL,
    MaQLDuyet           VARCHAR(10)   NULL,
    CONSTRAINT PK_BANG_LUONG PRIMARY KEY (MaNV, Thang, Nam),
    CONSTRAINT CK_BL_Thang CHECK (Thang BETWEEN 1 AND 12),                                 -- RB-NS-09
    CONSTRAINT CK_BL_LuongCoBan CHECK (LuongCoBanApDung >= 0),
    CONSTRAINT CK_BL_DonGiaHH CHECK (DonGiaHoaHongApDung >= 0),
    CONSTRAINT CK_BL_TongHoaHong CHECK (TongHoaHong >= 0),
    CONSTRAINT CK_BL_TrangThaiDuyet CHECK (TrangThaiDuyet IN (N'Chưa duyệt', N'Đã duyệt')),
    -- NgayDuyet co gia tri <=> Da duyet; Da duyet thi phai co MaQLDuyet
    CONSTRAINT CK_BL_NgayDuyet CHECK (
        (TrangThaiDuyet = N'Đã duyệt' AND NgayDuyet IS NOT NULL AND MaQLDuyet IS NOT NULL) OR
        (TrangThaiDuyet = N'Chưa duyệt' AND NgayDuyet IS NULL))                            -- RB-NS-09
);
GO

CREATE TABLE dbo.LICH_SU_CONG_TAC (
    MaNV        VARCHAR(10) NOT NULL,
    NgayBatDau  DATE        NOT NULL,
    NgayKetThuc DATE        NULL,                    -- NULL = ky hien tai
    MaCNCu      VARCHAR(10) NULL,                    -- NULL voi nhan vien moi
    MaCNMoi     VARCHAR(10) NOT NULL,
    CONSTRAINT PK_LICH_SU_CONG_TAC PRIMARY KEY (MaNV, NgayBatDau),
    CONSTRAINT CK_LSCT_NgayKetThuc CHECK (NgayKetThuc IS NULL OR NgayKetThuc >= NgayBatDau), -- RB-NS-08
    CONSTRAINT CK_LSCT_CNKhacNhau CHECK (MaCNCu IS NULL OR MaCNCu <> MaCNMoi)              -- RB-NS-08
);
GO
-- Toi da 1 ky dang mo / nhan vien. Chong lan thoi gian (overlap): SP01 + trigger (RB-NS-08)
CREATE UNIQUE INDEX UX_LSCT_KyDangMo ON dbo.LICH_SU_CONG_TAC (MaNV) WHERE NgayKetThuc IS NULL;
GO

CREATE TABLE dbo.CN_DICH_VU_TIEN_ICH (
    MaCN          VARCHAR(10)  NOT NULL,
    DichVuTienIch NVARCHAR(50) NOT NULL,
    CONSTRAINT PK_CN_DICH_VU_TIEN_ICH PRIMARY KEY (MaCN, DichVuTienIch)
);
GO

CREATE TABLE dbo.CUA_KIEM_SOAT (
    MaCua      VARCHAR(10)   NOT NULL,
    TenThietBi NVARCHAR(100) NOT NULL,
    MaCN       VARCHAR(10)   NOT NULL,
    CONSTRAINT PK_CUA_KIEM_SOAT PRIMARY KEY (MaCua),
    -- Can UNIQUE (MaCua, MaCN) de CHECK_IN tham chieu FK ghep (cua phai thuoc dung chi nhanh)
    CONSTRAINT UQ_CUA_MaCua_MaCN UNIQUE (MaCua, MaCN)                                      -- RB-CI-03
);
GO

CREATE TABLE dbo.TON_KHO (
    MaCN            VARCHAR(10)  NOT NULL,
    MaSP            VARCHAR(10)  NOT NULL,
    SoLuongTon      INT          NOT NULL CONSTRAINT DF_TONKHO_SoLuongTon DEFAULT 0,
    SoLuongToiThieu INT          NOT NULL CONSTRAINT DF_TONKHO_SoLuongToiThieu DEFAULT 0,
    SoLuongToiDa    INT          NOT NULL,
    ThoiDiemCapNhat DATETIME2(0) NOT NULL CONSTRAINT DF_TONKHO_ThoiDiemCapNhat DEFAULT GETDATE(),
    TrangThai       NVARCHAR(10) NOT NULL CONSTRAINT DF_TONKHO_TrangThai DEFAULT N'Đang bán',
    CONSTRAINT PK_TON_KHO PRIMARY KEY (MaCN, MaSP),
    CONSTRAINT CK_TONKHO_SoLuongTon CHECK (SoLuongTon >= 0),                               -- RB-HD-01, RB-HD-05
    CONSTRAINT CK_TONKHO_Min_Max CHECK (SoLuongToiThieu >= 0 AND SoLuongToiThieu <= SoLuongToiDa), -- RB-HD-01
    CONSTRAINT CK_TONKHO_TrangThai CHECK (TrangThai IN (N'Đang bán', N'Ngừng bán'))        -- BR_HD_06
);
GO

/* ---------- 3. Hoa don va cac bang phu thuoc hoa don ---------- */

CREATE TABLE dbo.HOA_DON (
    MaHD              VARCHAR(15)   NOT NULL,
    MaHV              VARCHAR(10)   NOT NULL,
    MaCN              VARCHAR(10)   NOT NULL,   -- LUU Y: GD1 tach rieng HOA_DON_CN, xem file ghi chu muc 6
    MaNVLap           VARCHAR(10)   NOT NULL,
    MaNVHuy           VARCHAR(10)   NULL,
    NgayLap           DATETIME2(0)  NOT NULL CONSTRAINT DF_HD_NgayLap DEFAULT GETDATE(),
    TyLeGiamGia       DECIMAL(5,4)  NOT NULL CONSTRAINT DF_HD_TyLeGiamGia DEFAULT 0,
    TongThanhToan     DECIMAL(15,2) NOT NULL CONSTRAINT DF_HD_TongThanhToan DEFAULT 0,     -- DA-05
    HinhThucThanhToan NVARCHAR(10)  NULL,
    NgayThanhToan     DATETIME2(0)  NULL,
    TrangThai         NVARCHAR(20)  NOT NULL CONSTRAINT DF_HD_TrangThai DEFAULT N'Chờ thanh toán',
    NgayHuy           DATETIME2(0)  NULL,
    CONSTRAINT PK_HOA_DON PRIMARY KEY (MaHD),
    CONSTRAINT CK_HD_TyLeGiamGia CHECK (TyLeGiamGia BETWEEN 0 AND 1),                      -- RB-HD-03
    CONSTRAINT CK_HD_TongThanhToan CHECK (TongThanhToan >= 0),
    CONSTRAINT CK_HD_HinhThuc CHECK (HinhThucThanhToan IS NULL OR HinhThucThanhToan IN (N'Tiền mặt', N'VNPay', N'Thẻ')), -- BR_HD_04
    CONSTRAINT CK_HD_TrangThai CHECK (TrangThai IN (N'Chờ thanh toán', N'Đã thanh toán', N'Đã hủy')),                      -- BR_HD_04
    CONSTRAINT CK_HD_DaThanhToan CHECK (TrangThai <> N'Đã thanh toán'
        OR (NgayThanhToan IS NOT NULL AND HinhThucThanhToan IS NOT NULL)),                 -- 5.3 #31, BR_HD_04
    CONSTRAINT CK_HD_DaHuy CHECK (TrangThai <> N'Đã hủy'
        OR (NgayHuy IS NOT NULL AND MaNVHuy IS NOT NULL))                                  -- RB-HD-02
);
GO

CREATE TABLE dbo.DANG_KY_GOI (
    MaHD           VARCHAR(15)   NOT NULL,
    STT            SMALLINT      NOT NULL,
    MaGoi          VARCHAR(10)   NOT NULL,
    NgayBatDau     DATE          NULL,               -- NULL khi 'Cho kich hoat'
    NgayHetHan     DATE          NULL,
    SoBuoiPTConLai SMALLINT      NULL,                                                     -- DA-04
    DaSuDungSpa    BIT           NOT NULL CONSTRAINT DF_DKG_DaSuDungSpa DEFAULT 0,
    DonGia         DECIMAL(15,0) NOT NULL,
    TrangThai      NVARCHAR(20)  NOT NULL CONSTRAINT DF_DKG_TrangThai DEFAULT N'Chờ kích hoạt',
    CONSTRAINT PK_DANG_KY_GOI PRIMARY KEY (MaHD, STT),
    CONSTRAINT CK_DKG_NgayHetHan CHECK (NgayHetHan IS NULL OR NgayBatDau IS NULL OR NgayHetHan >= NgayBatDau), -- RB-GD-04
    CONSTRAINT CK_DKG_NgayBatDau CHECK (TrangThai = N'Chờ kích hoạt' OR NgayBatDau IS NOT NULL),             -- BR_GD_03
    CONSTRAINT CK_DKG_SoBuoiConLai CHECK (SoBuoiPTConLai IS NULL OR SoBuoiPTConLai >= 0),  -- RB-GD-05 (phan <= SoBuoiPT: SP)
    CONSTRAINT CK_DKG_DonGia CHECK (DonGia > 0),                                           -- RB-GD-02
    CONSTRAINT CK_DKG_TrangThai CHECK (TrangThai IN (N'Chờ kích hoạt', N'Đang hiệu lực', N'Hết hạn', N'Đã hủy'))
);
GO

CREATE TABLE dbo.CT_HOA_DON_SP (
    MaHD    VARCHAR(15)   NOT NULL,
    MaSP    VARCHAR(10)   NOT NULL,
    SoLuong INT           NOT NULL,
    DonGia  DECIMAL(15,0) NOT NULL,
    CONSTRAINT PK_CT_HOA_DON_SP PRIMARY KEY (MaHD, MaSP),   -- 1 san pham chi 1 dong / hoa don (BR_HD_02)
    CONSTRAINT CK_CTHD_SoLuong CHECK (SoLuong > 0),                                        -- RB-HV-08
    CONSTRAINT CK_CTHD_DonGia CHECK (DonGia >= 0)                                          -- RB-HV-08
);
GO

CREATE TABLE dbo.LICH_SU_HANG_HOI_VIEN (
    MaHV           VARCHAR(10)   NOT NULL,
    NgayDoi        DATETIME2(0)  NOT NULL CONSTRAINT DF_LSH_NgayDoi DEFAULT GETDATE(),
    MaHangCu       VARCHAR(10)   NOT NULL,
    MaHangMoi      VARCHAR(10)   NOT NULL,
    TongChiTieu12T DECIMAL(15,2) NOT NULL,
    CONSTRAINT PK_LICH_SU_HANG_HOI_VIEN PRIMARY KEY (MaHV, NgayDoi),
    CONSTRAINT CK_LSH_HangKhacNhau CHECK (MaHangMoi <> MaHangCu),                          -- RB-HV-05
    CONSTRAINT CK_LSH_TongChiTieu CHECK (TongChiTieu12T >= 0)                              -- RB-HV-05
);
GO

/* ---------- 4. Lich hen PT va Check-in ---------- */

CREATE TABLE dbo.LICH_HEN_PT (
    MaLH        INT IDENTITY(1,1) NOT NULL,
    MaHD        VARCHAR(15)   NOT NULL,
    STT         SMALLINT      NOT NULL,
    MaCN        VARCHAR(10)   NOT NULL,              -- chi nhanh thuc te (luu cung, BR-S05)
    MaHLV       VARCHAR(10)   NOT NULL,
    NgayGioTap  DATETIME2(0)  NOT NULL,
    TrangThai   NVARCHAR(20)  NOT NULL CONSTRAINT DF_LH_TrangThai DEFAULT N'Đã đặt',
    DiemDanhGia TINYINT       NULL,
    NhanXet     NVARCHAR(500) NULL,
    NgayDanhGia DATETIME2(0)  NULL,
    CONSTRAINT PK_LICH_HEN_PT PRIMARY KEY (MaLH),
    -- Gia tri 'Da hoan thanh' theo GD1; Web doc dang ghi 'Hoan thanh' -> cho nhom chot (muc 6)
    CONSTRAINT CK_LH_TrangThai CHECK (TrangThai IN (N'Đã đặt', N'Đã hoàn thành', N'Hủy')),   -- RB-LH-05
    CONSTRAINT CK_LH_DiemDanhGia CHECK (DiemDanhGia IS NULL
        OR (DiemDanhGia BETWEEN 1 AND 5 AND TrangThai = N'Đã hoàn thành')),                  -- RB-LH-07
    CONSTRAINT CK_LH_NgayDanhGia CHECK (
        (DiemDanhGia IS NULL AND NgayDanhGia IS NULL) OR
        (DiemDanhGia IS NOT NULL AND NgayDanhGia IS NOT NULL))                               -- RB-LH-07
);
GO
-- Chan 2 lich cung HLV, cung gio bat dau, chua huy. Lich giao nhau lech 30 phut: SP06 (SERIALIZABLE)
CREATE UNIQUE INDEX UX_LH_HLV_Slot ON dbo.LICH_HEN_PT (MaHLV, NgayGioTap) WHERE TrangThai <> N'Hủy'; -- RB-LH-03
GO

CREATE TABLE dbo.CHECK_IN (
    MaCheckIn   BIGINT IDENTITY(1,1) NOT NULL,
    MaHV        VARCHAR(10)  NOT NULL,
    MaCN        VARCHAR(10)  NOT NULL,
    MaCuaVao    VARCHAR(10)  NOT NULL,
    MaCuaRa     VARCHAR(10)  NULL,
    MaHD        VARCHAR(15)  NOT NULL,
    STT         SMALLINT     NOT NULL,
    ThoiGianVao DATETIME2(0) NOT NULL CONSTRAINT DF_CI_ThoiGianVao DEFAULT GETDATE(),
    ThoiGianRa  DATETIME2(0) NULL,
    CONSTRAINT PK_CHECK_IN PRIMARY KEY (MaCheckIn),
    CONSTRAINT CK_CI_ThoiGianRa CHECK (ThoiGianRa IS NULL OR ThoiGianRa > ThoiGianVao)     -- RB-CI-01
);
GO
-- Moi hoi vien chi co 1 luot dang mo tren toan he thong
CREATE UNIQUE INDEX UX_CI_LuotDangMo ON dbo.CHECK_IN (MaHV) WHERE ThoiGianRa IS NULL;      -- RB-CI-04
GO

/* ---------- 5. Khoa ngoai (ten theo sheet List Foreign Keys) ---------- */

ALTER TABLE dbo.HOI_VIEN ADD CONSTRAINT FK_HOIVIEN_HANG
    FOREIGN KEY (MaHang) REFERENCES dbo.HANG_HOI_VIEN(MaHang) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_SU_HANG_HOI_VIEN ADD CONSTRAINT FK_LSHANG_HOIVIEN
    FOREIGN KEY (MaHV) REFERENCES dbo.HOI_VIEN(MaHV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_SU_HANG_HOI_VIEN ADD CONSTRAINT FK_LSHANG_HANGCU
    FOREIGN KEY (MaHangCu) REFERENCES dbo.HANG_HOI_VIEN(MaHang) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_SU_HANG_HOI_VIEN ADD CONSTRAINT FK_LSHANG_HANGMOI
    FOREIGN KEY (MaHangMoi) REFERENCES dbo.HANG_HOI_VIEN(MaHang) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.DANG_KY_GOI ADD CONSTRAINT FK_DKG_HOADON
    FOREIGN KEY (MaHD) REFERENCES dbo.HOA_DON(MaHD) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE dbo.DANG_KY_GOI ADD CONSTRAINT FK_DKG_GOI
    FOREIGN KEY (MaGoi) REFERENCES dbo.GOI_DICH_VU(MaGoi) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.CHECK_IN ADD CONSTRAINT FK_CHECKIN_HOIVIEN
    FOREIGN KEY (MaHV) REFERENCES dbo.HOI_VIEN(MaHV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.CHECK_IN ADD CONSTRAINT FK_CHECKIN_CHINHANH
    FOREIGN KEY (MaCN) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.CHECK_IN ADD CONSTRAINT FK_CHECKIN_CUAVAO            -- FK ghep: cua phai thuoc chi nhanh cua luot
    FOREIGN KEY (MaCuaVao, MaCN) REFERENCES dbo.CUA_KIEM_SOAT(MaCua, MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.CHECK_IN ADD CONSTRAINT FK_CHECKIN_CUARA             -- MaCuaRa NULL => khong kiem tra (MATCH SIMPLE)
    FOREIGN KEY (MaCuaRa, MaCN) REFERENCES dbo.CUA_KIEM_SOAT(MaCua, MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.CHECK_IN ADD CONSTRAINT FK_CHECKIN_DKG
    FOREIGN KEY (MaHD, STT) REFERENCES dbo.DANG_KY_GOI(MaHD, STT) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.LICH_HEN_PT ADD CONSTRAINT FK_LHPT_DKG
    FOREIGN KEY (MaHD, STT) REFERENCES dbo.DANG_KY_GOI(MaHD, STT) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_HEN_PT ADD CONSTRAINT FK_LHPT_CHINHANH
    FOREIGN KEY (MaCN) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_HEN_PT ADD CONSTRAINT FK_LHPT_HLV
    FOREIGN KEY (MaHLV) REFERENCES dbo.HLV(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.HOA_DON ADD CONSTRAINT FK_HOADON_HOIVIEN
    FOREIGN KEY (MaHV) REFERENCES dbo.HOI_VIEN(MaHV) ON DELETE NO ACTION ON UPDATE NO ACTION;
-- FK nay co trong List Tables (HOA_DON.MaCN) nhung THIEU trong sheet List Foreign Keys -> bo sung, bao nhom
ALTER TABLE dbo.HOA_DON ADD CONSTRAINT FK_HOADON_CHINHANH
    FOREIGN KEY (MaCN) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.HOA_DON ADD CONSTRAINT FK_HOADON_NVLAP
    FOREIGN KEY (MaNVLap) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.HOA_DON ADD CONSTRAINT FK_HOADON_NVHUY
    FOREIGN KEY (MaNVHuy) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.CT_HOA_DON_SP ADD CONSTRAINT FK_CTHD_HOADON
    FOREIGN KEY (MaHD) REFERENCES dbo.HOA_DON(MaHD) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE dbo.CT_HOA_DON_SP ADD CONSTRAINT FK_CTHD_SANPHAM
    FOREIGN KEY (MaSP) REFERENCES dbo.SAN_PHAM(MaSP) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.CUA_KIEM_SOAT ADD CONSTRAINT FK_CUA_CHINHANH
    FOREIGN KEY (MaCN) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.CHI_NHANH ADD CONSTRAINT FK_CHINHANH_QL
    FOREIGN KEY (MaQL) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.HLV ADD CONSTRAINT FK_HLV_NHANVIEN
    FOREIGN KEY (MaNV) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_SU_CONG_TAC ADD CONSTRAINT FK_LSCT_NHANVIEN
    FOREIGN KEY (MaNV) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_SU_CONG_TAC ADD CONSTRAINT FK_LSCT_CNCU
    FOREIGN KEY (MaCNCu) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.LICH_SU_CONG_TAC ADD CONSTRAINT FK_LSCT_CNMOI
    FOREIGN KEY (MaCNMoi) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.TAI_KHOAN ADD CONSTRAINT FK_TAIKHOAN_NHANVIEN
    FOREIGN KEY (MaNV) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.HOA_HONG_HLV ADD CONSTRAINT FK_HOAHONG_HLV
    FOREIGN KEY (MaNV) REFERENCES dbo.HLV(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.HOA_HONG_HLV ADD CONSTRAINT FK_HOAHONG_QLDUYET
    FOREIGN KEY (MaQLDuyet) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.BANG_LUONG ADD CONSTRAINT FK_BANGLUONG_NHANVIEN
    FOREIGN KEY (MaNV) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.BANG_LUONG ADD CONSTRAINT FK_BANGLUONG_QLDUYET
    FOREIGN KEY (MaQLDuyet) REFERENCES dbo.NHAN_VIEN(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE dbo.CN_DICH_VU_TIEN_ICH ADD CONSTRAINT FK_CNDVTI_CHINHANH
    FOREIGN KEY (MaCN) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE dbo.TON_KHO ADD CONSTRAINT FK_TONKHO_CHINHANH
    FOREIGN KEY (MaCN) REFERENCES dbo.CHI_NHANH(MaCN) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE dbo.TON_KHO ADD CONSTRAINT FK_TONKHO_SANPHAM
    FOREIGN KEY (MaSP) REFERENCES dbo.SAN_PHAM(MaSP) ON DELETE NO ACTION ON UPDATE NO ACTION;
GO

/* ---------- 6. Du lieu mau toi thieu: 3 hang hoi vien ----------
   Bat buoc vi HOI_VIEN.MaHang co DEFAULT 'HG01' + FK.
   Dung muc cent (DECIMAL(15,2)) de khoang dong va khong chong lan:
   Silver 0 -> 14.999.999,99 | Gold 15.000.000 -> 35.000.000 | Platinum >= 35.000.000,01
   (khop DA-03: Silver < 15tr, Gold <= 35tr, Platinum > 35tr).  Cho nhom xac nhan. */
INSERT INTO dbo.HANG_HOI_VIEN (MaHang, TenHang, NCTToiThieu, NCTToiDa) VALUES
 ('HG01', 'Silver',   0,           14999999.99),
 ('HG02', 'Gold',     15000000,    35000000),
 ('HG03', 'Platinum', 35000000.01, NULL);
GO

/* ---------- 7. Kiem tra nhanh sau khi chay ---------- */
SELECT 'Tables'      AS Loai, COUNT(*) AS SoLuong, 20 AS KyVong FROM sys.tables WHERE is_ms_shipped = 0
UNION ALL SELECT 'Primary keys', COUNT(*), 20 FROM sys.key_constraints WHERE type = 'PK'
UNION ALL SELECT 'Foreign keys', COUNT(*), 34 FROM sys.foreign_keys
UNION ALL SELECT 'Check constraints', COUNT(*), NULL FROM sys.check_constraints
UNION ALL SELECT 'Unique constraints', COUNT(*), NULL FROM sys.key_constraints WHERE type = 'UQ'
UNION ALL SELECT 'Filtered unique indexes', COUNT(*), 4 FROM sys.indexes WHERE has_filter = 1 AND is_unique = 1;
GO