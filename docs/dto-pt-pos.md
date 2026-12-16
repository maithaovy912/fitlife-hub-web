# SQL Query & DTO Mẫu — Phân hệ PT & POS/Kho (`PREP-02`)

- **Người thực hiện:** Lê Văn Quốc · **Reviewer:** Minh · **Nhánh:** `feat/prep-02`
- **Phạm vi:** `F16`, `F17`, `F18`, `F19`, `F20` (Lịch hẹn PT & Đánh giá); `F26`, `F39` (Danh mục Sản phẩm & Tồn kho chi nhánh); `F27`, `F28`, `F29` (Lập hóa đơn, Thanh toán trừ kho, Tra cứu & In lại hóa đơn)
- **Căn cứ:** `database/create_tables.sql` (20 bảng — bỏ `HOA_DON_CN`), `database/create_sp.sql`, `database/create_triggers.sql` (PR `#12`), `README.md`, `frontend/src/constants/roles.js` (`CORE-02`), `backend/src/routes/pt.routes.js` & `backend/src/controllers/pt.controller.js` (PR `#11` / `PT-02`–`PT-03`), `docs/dto-member-kiosk.md` (`PREP-01`), `backend/src/utils/response.js`, `backend/src/middlewares/auth.js`, `backend/src/middlewares/errorHandler.js`.
- **Lưu ý:** Các giá trị trong DTO mẫu chỉ mang tính minh họa cho cấu trúc request/response. Khi kiểm thử, sử dụng mã và dữ liệu thực tế trong database `FitLifeHub`.

---

## 0. Quy ước chung & Bảng Tổng hợp Endpoint

### 0.1 Format Response chuẩn (`backend/src/utils/response.js`)
Mọi endpoint dùng `sendSuccess(req, res, data, message, statusCode)` hoặc `sendError(req, res, message, statusCode, data)`:
```json
{ "success": true, "data": {}, "message": "Thành công", "latencyMs": 14 }
```
`latencyMs` do middleware `latency.js` gắn tự động; controller không tự đo.

### 0.2 Mã lỗi HTTP & Map lỗi SQL Server (`errorHandler.js`)
| Tình huống | HTTP | `success` | Ghi chú |
| :--- | :---: | :---: | :--- |
| Thành công (`GET` / `PUT` / `PATCH` / `POST` action) | `200` | `true` | |
| Tạo mới thành công (`POST` tạo resource) | `201` | `true` | |
| Thiếu/sai input (validate controller) | `400` | `false` | |
| Thiếu/sai JWT (`verifyToken`) | `401` | `false` | |
| Không đủ quyền hoặc sai phạm vi `maCN` / `maHLV` (`requireRoles` / RBAC) | `403` | `false` | Riêng `SP_HOADON_Lap` lỗi `51114` hoặc `SP04` lỗi `51040` → `403` |
| Không tìm thấy bản ghi (`@@ROWCOUNT = 0` / rỗng) | `404` | `false` | Riêng `SP11` lỗi `51113`, `SP04` lỗi `51041`, `SP12` lỗi `51121` → `404` |
| Vi phạm `UNIQUE` (`2627`, `2601`) hoặc deadlock (`1205`) | `409` | `false` | Hoặc đánh giá lại buổi PT đã đánh giá (`F20`) |
| Vi phạm `CHECK`/`FK` (`547`), SP `THROW >= 50000`, hoặc `SP_LICHHEN_DatLich` trả `@MaLH = NULL` | `400` | `false` | `errorHandler.js` tự trả `400` với `err.number >= 50000`; controller cần kiểm tra riêng `@MaLH == null` cho `SP06` |
| Lỗi hệ thống khác | `500` | `false` | |

### 0.3 Phân quyền (`CORE-02` — `frontend/src/constants/roles.js` & `README.md`)
JWT payload của `verifyToken` gán `req.user = { maNV, chucVu, maCN, laHLV, laQuanLy }`.

| Nhóm / Chức vụ | Giá trị `req.user.chucVu` | Phạm vi tại PT, Kho và POS |
| :--- | :--- | :--- |
| Nhân viên chi nhánh (`EMPLOYEE_ROLES`) | `'Lễ tân'`, `'Nhân viên bán hàng'`, `'HLV'`, `'Quản lý chi nhánh'` | Chỉ thao tác đúng chức năng được cấp và **khóa theo `req.user.maCN`** (riêng `'HLV'` ở PT khóa theo `MaHLV = req.user.maNV` cho thao tác trên lịch cá nhân). |
| Ban Giám đốc (`CHAIN_MANAGER`) | `'Quản lý cấp cao'` (`maNV = null`, `maCN = null`) | **KHÔNG có quyền truy cập hay thao tác nghiệp vụ** trên toàn bộ phân hệ **PT, Kho và POS** (chỉ mở `SCR-00` Tổng quan và `SCR-71`/`SCR-72` Báo cáo). Gọi bất kỳ endpoint nào trong tài liệu này đều nhận **`403 Forbidden`** ngay từ middleware `requireRoles(...)`. |

### 0.4 Quy ước Bắt buộc theo Database `#12` (20 bảng)
1. **Bỏ bảng `HOA_DON_CN` — dùng trực tiếp `HOA_DON.MaCN`:** Bảng `HOA_DON` đã có cột `MaCN VARCHAR(10) NOT NULL` (`FK_HOADON_CHINHANH`). Toàn bộ thao tác lập hóa đơn (`F27`), trừ kho (`F28`), tra cứu/in lại (`F29`) dùng trực tiếp `HOA_DON.MaCN`.
2. **Chặn hủy hóa đơn đã thanh toán:** Không mở thao tác hủy hóa đơn trên Web (`SCR-63` chỉ tra cứu và in lại phiếu thu).
3. **Enum `LICH_HEN_PT.TrangThai`:** Đúng 3 giá trị theo `CK_LH_TrangThai`: **`N'Đã đặt'`**, **`N'Đã hoàn thành'`**, **`N'Hủy'`**.
4. **Quy tắc mốc hủy PT 24 giờ (`SP07`):** Hủy trước `NgayGioTap` ít nhất **24 giờ** (`@Now <= DATEADD(HOUR, -24, @NgayGioTap)`) → đổi sang `'Hủy'` và hoàn 1 buổi (`@HoanBuoi = 1`). Muộn dù chỉ **1 giây** → SP `THROW 50184` (`400`), giữ nguyên trạng thái `'Đã đặt'` và giữ nguyên `SoBuoiPTConLai`.
5. **Kiểu cột & tham số `mssql` chuẩn theo `create_tables.sql`:**
   - `MaLH`: **`INT IDENTITY(1,1)`** → `sql.Int` (không dùng chuỗi).
   - `STT`: **`SMALLINT`** → `sql.SmallInt`.
   - `MaHD`: **`VARCHAR(15)`** → `sql.VarChar(15)` (do `SP_HOADON_Lap` tự sinh qua `dbo.Seq_HoaDon_N2` theo mẫu `'HD' + 13 chữ số`).
   - `MaHV`, `MaCN`, `MaNV`, `MaHLV`, `MaGoi`, `MaSP`: `VARCHAR(10)` → `sql.VarChar(10)`.
   - `TyLeGiamGia`: **`DECIMAL(5,4)`** → `sql.Decimal(5, 4)`, miền `[0, 1]` (`CK_HD_TyLeGiamGia`).
   - `TongThanhToan`: **`DECIMAL(15,2)`** → `sql.Decimal(15, 2)` (làm tròn 2 chữ số thập phân bởi `dbo.FN_N2_TongHoaDon`).
   - `DonGia`, `GiaBan`, `Gia`: `DECIMAL(15,0)` → `sql.Decimal(15, 0)`.
   - `DiemDanhGia`: `TINYINT` → `sql.TinyInt` (`1..5`).
   - `HinhThucThanhToan`: `NVARCHAR(10)` → `sql.NVarChar(10)`, miền `N'Tiền mặt'`, `N'VNPay'`, `N'Thẻ'`.
   - `ChiTietXML`: `XML` → `sql.Xml`.
   - `NgayGioTap`, `NgayLap`, `NgayThanhToan`, `NgayDanhGia`, `ThoiDiemCapNhat`: `DATETIME2(0)` → `sql.DateTime2(0)`. **Lưu ý timezone:** `node-mssql` mặc định `useUTC = true`, cần quy đổi chuỗi giờ địa phương VN (`YYYY-MM-DDTHH:mm:ss`) bằng `Date.UTC(...)` khi truyền vào `sql.DateTime2(0)` để tránh lệch `-7 giờ` trong SQL Server.
   - Tên trường JSON dùng **camelCase**; controller đầu vào hỗ trợ đọc linh hoạt cả camelCase và PascalCase (`maHV` / `MaHV`).

### 0.5 Bảng Tổng hợp Endpoint (`PT-02`, `PT-03`, `INV-01`, `POS-01`)
| Mã F | Method & Endpoint | Quyền (`ChucVu` — không gồm QLCC) | Cơ chế DB |
| :---: | :--- | :--- | :--- |
| `F16` | `GET /api/pt/schedule`<br>`GET /api/pt/trainers/:maHLV/schedule` | `Lễ tân`, `HLV`, `Quản lý chi nhánh` | SQL Query (`CHI_NHANH`, `LICH_SU_CONG_TAC`, `LICH_HEN_PT`) |
| `F16`–`F20` | `GET /api/pt/bookings` | `Lễ tân`, `HLV` *(chính chủ)*, `Quản lý chi nhánh` | SQL Query phân trang (`LICH_HEN_PT`, `DANG_KY_GOI`) |
| `F17` *(hỗ trợ)* | `GET /api/pt/member-packages/:maHV` | `Lễ tân`, `Quản lý chi nhánh` | SQL Query gói `PT 1-1` đang hiệu lực của hội viên |
| `F17` | `POST /api/pt/bookings` | `Lễ tân`, `Quản lý chi nhánh` | SP06 `dbo.SP_LICHHEN_DatLich` (`SERIALIZABLE`) |
| `F18` | `PATCH /api/pt/bookings/:maLH/cancel` | `Lễ tân`, `HLV` *(chính chủ)*, `Quản lý chi nhánh` | SP07 `dbo.SP_LICHHEN_HuyLich` (mốc 24 giờ) |
| `F19` | `PATCH /api/pt/bookings/:maLH/complete` | `HLV` *(chính chủ)*, `Quản lý chi nhánh` | SP08 `dbo.SP_LICHHEN_XacNhanHoanThanh` (sau 60 phút) |
| `F20` | `POST /api/pt/bookings/:maLH/review` | `Lễ tân`, `Quản lý chi nhánh` | SQL `SELECT` + `UPDATE ... OUTPUT` trên `LICH_HEN_PT` |
| `F26` | `GET /api/inventory/products` | `Nhân viên bán hàng`, `Lễ tân`, `Quản lý chi nhánh` | SQL `SELECT SAN_PHAM` |
| `F26` | `POST / PUT /api/inventory/products(/:maSP)` | Chỉ `Quản lý chi nhánh` | SQL Transaction `INSERT` / `UPDATE SAN_PHAM` |
| `F39` | `GET /api/inventory/stock` | `Nhân viên bán hàng`, `Lễ tân`, `Quản lý chi nhánh` | SQL `SELECT TON_KHO` (khóa `MaCN = req.user.maCN`) |
| `F39` | `PATCH /api/inventory/stock/:maCN/:maSP` | `Nhân viên bán hàng`, `Quản lý chi nhánh` | SQL Transaction `UPDATE TON_KHO` (khóa `req.user.maCN`) |
| `F27` | `POST /api/invoices` | `Lễ tân`, `Nhân viên bán hàng` *(chỉ SP)*, `Quản lý chi nhánh` | SP11 `dbo.SP_HOADON_Lap` (`@ChiTietXML`, `HOA_DON.MaCN`) |
| `F28` | `POST /api/invoices/:maHD/pay` | `Lễ tân`, `Nhân viên bán hàng`, `Quản lý chi nhánh` | SP12 `dbo.SP_HOADON_ThanhToanTruKho` + SP17 + TG02 |
| `F29` | `GET /api/invoices` & `GET /api/invoices/:maHD` | `Lễ tân`, `Nhân viên bán hàng`, `HLV`, `Quản lý chi nhánh` | SQL `SELECT HOA_DON` (dùng trực tiếp `HOA_DON.MaCN`) |

---

## 1. PHÂN HỆ LỊCH HẸN PT & ĐÁNH GIÁ (`F16` – `F20`)

> **Routes (`backend/src/routes/pt.routes.js` — chuẩn hóa theo PR `#11` và `PT-03`):** gắn tại `/api/pt`. Toàn bộ route yêu cầu `verifyToken` và **không cho phép `'Quản lý cấp cao'`**.

### `F16` — Tra cứu Lịch trống & Lịch đã đặt của HLV
- **Endpoints:**
  - `GET /api/pt/schedule?maCN=&maHLV=&ngay=`
  - Alias: `GET /api/pt/trainers/:maHLV/schedule?maCN=&ngay=`
- **Quyền:** `'Lễ tân'`, `'HLV'`, `'Quản lý chi nhánh'`
- **Validate & Phạm vi:**
  - `maCN`: bắt buộc khớp `req.user.maCN` (bỏ trống thì lấy mặc định `req.user.maCN`; truyền `maCN` khác → `403`).
  - `ngay`: định dạng `YYYY-MM-DD`, mặc định ngày hiện tại theo giờ Việt Nam (`+07:00`).

**SQL Query:**
```sql
-- (1) Giờ mở/đóng cửa chi nhánh
SELECT MaCN, TenCN,
       CONVERT(VARCHAR(5), GioMo, 108) AS GioMo,
       CONVERT(VARCHAR(5), GioDong, 108) AS GioDong
FROM CHI_NHANH
WHERE MaCN = @MaCN;

-- (2) Danh sách HLV đang công tác tại @MaCN vào ngày @Ngay
SELECT nv.MaNV AS MaHLV, nv.HoTen, h.ChuyenMon, h.ChungChi
FROM HLV h
JOIN NHAN_VIEN nv ON nv.MaNV = h.MaNV
JOIN LICH_SU_CONG_TAC ct ON ct.MaNV = h.MaNV
WHERE ct.MaCNMoi = @MaCN
  AND ct.NgayBatDau <= @Ngay
  AND (ct.NgayKetThuc IS NULL OR ct.NgayKetThuc >= @Ngay)
  AND (@MaHLV IS NULL OR h.MaNV = @MaHLV)
ORDER BY nv.HoTen, nv.MaNV;

-- (3) Các lịch đã đặt / đã hoàn thành trong ngày @Ngay (điều kiện khoảng SARGable)
SELECT lh.MaLH, lh.MaHD, lh.STT, lh.MaHLV, lh.NgayGioTap, lh.TrangThai,
       hd.MaHV, hv.HoTen AS TenHoiVien
FROM LICH_HEN_PT lh
JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
WHERE lh.MaCN = @MaCN
  AND lh.NgayGioTap >= CAST(@Ngay AS DATETIME2(0))
  AND lh.NgayGioTap < DATEADD(DAY, 1, CAST(@Ngay AS DATETIME2(0)))
  AND lh.TrangThai <> N'Hủy'
  AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
ORDER BY lh.NgayGioTap, lh.MaLH;
```
> **Lưu ý hiển thị lưới lịch trống (`SCR-41`):** Mọi buổi PT kéo dài 60 phút. Trên giao diện lưới theo khung giờ (`khungGio`), một khung giờ `[slotStart, slotStart + 60m)` được xem là **bận** khi tồn tại lịch có `bookStart < slotEnd && slotStart < bookEnd` (ví dụ lịch `09:30–10:30` chặn cả ô `09:00` và `10:00`), khớp hoàn toàn với kiểm tra giao nhau 60 phút trong `SP06`.

**Output (`200`):**
```json
{
  "maCN": "CN01",
  "tenCN": "FitLife Hub Quận 1",
  "ngay": "2026-12-20",
  "gioMo": "05:30",
  "gioDong": "22:00",
  "khungGio": ["06:00", "07:00", "08:00", "09:00", "10:00", "21:00"],
  "huanLuyenVien": [
    { "maHLV": "NV0005", "hoTen": "Trần Văn PT", "chuyenMon": "Hypertrophy", "chungChi": "NASM-CPT" }
  ],
  "lichDaDat": [
    {
      "maLH": 101,
      "maHD": "HD0000000000001",
      "stt": 1,
      "maHLV": "NV0005",
      "ngayGioTap": "2026-12-20T09:00:00",
      "trangThai": "Đã đặt",
      "maHV": "HV00000001",
      "tenHoiVien": "Nguyễn Văn A"
    }
  ]
}
```
**Lỗi:** Không tìm thấy `MaCN` → `404`; truyền `maCN` khác chi nhánh → `403`; sai định dạng `ngay` → `400`.

---

### Endpoint hỗ trợ `SCR-41` / `SCR-42` (từ PR `#11` & `PT-03`)

#### (a) Danh sách lịch hẹn PT có lọc & phân trang
- **Endpoint:** `GET /api/pt/bookings?maCN=&maHLV=&maHV=&trangThai=&tuNgay=&denNgay=&chuaDanhGia=&sort=desc&page=1&size=20`
- **Quyền:** `'Lễ tân'`, `'HLV'`, `'Quản lý chi nhánh'`
  - `'HLV'`: tự động khóa `lh.MaHLV = req.user.maNV` (chỉ xem lịch của chính mình).
  - `'Lễ tân'`, `'Quản lý chi nhánh'`: khóa `lh.MaCN = req.user.maCN` (truyền `maCN` khác → `403`).
- **Validate:** `trangThai ∈ {'Đã đặt', 'Đã hoàn thành', 'Hủy'}`; `chuaDanhGia ∈ {true, false}`; `sort ∈ {asc, desc}` (mặc định `desc`); `tuNgay <= denNgay`.

**SQL Query:**
```sql
SELECT lh.MaLH, lh.MaHD, lh.STT, lh.MaCN, cn.TenCN,
       lh.MaHLV, nv.HoTen AS TenHLV,
       hd.MaHV, hv.HoTen AS TenHoiVien, hv.SDT AS SdtHoiVien,
       dkg.SoBuoiPTConLai,
       lh.NgayGioTap, lh.TrangThai, lh.DiemDanhGia, lh.NhanXet, lh.NgayDanhGia,
       COUNT(*) OVER() AS Total
FROM LICH_HEN_PT lh
JOIN CHI_NHANH cn ON cn.MaCN = lh.MaCN
JOIN NHAN_VIEN nv ON nv.MaNV = lh.MaHLV
JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
WHERE (@MaCN IS NULL OR lh.MaCN = @MaCN)
  AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
  AND (@MaHV IS NULL OR hd.MaHV = @MaHV)
  AND (@TrangThai IS NULL OR lh.TrangThai = @TrangThai)
  AND (@TuNgay IS NULL OR lh.NgayGioTap >= CAST(@TuNgay AS DATETIME2(0)))
  AND (@DenNgay IS NULL OR lh.NgayGioTap < DATEADD(DAY, 1, CAST(@DenNgay AS DATETIME2(0))))
  AND (
        @ChuaDanhGia IS NULL
     OR (@ChuaDanhGia = 1 AND lh.DiemDanhGia IS NULL)
     OR (@ChuaDanhGia = 0 AND lh.DiemDanhGia IS NOT NULL)
  )
ORDER BY lh.NgayGioTap DESC, lh.MaLH DESC   -- hoặc ASC theo @Sort đã whitelist
OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY;
```

**Output (`200`):**
```json
{
  "items": [
    {
      "maLH": 101,
      "maHD": "HD0000000000001",
      "stt": 1,
      "maCN": "CN01",
      "tenCN": "FitLife Hub Quận 1",
      "maHLV": "NV0005",
      "tenHLV": "Trần Văn PT",
      "maHV": "HV00000001",
      "tenHoiVien": "Nguyễn Văn A",
      "sdtHoiVien": "0901234567",
      "soBuoiPTConLai": 11,
      "ngayGioTap": "2026-12-20T09:00:00",
      "trangThai": "Đã hoàn thành",
      "diemDanhGia": 5,
      "nhanXet": "HLV hướng dẫn kỹ thuật tốt.",
      "ngayDanhGia": "2026-12-20T10:15:00"
    }
  ],
  "total": 1,
  "page": 1,
  "size": 20
}
```

#### (b) Tra nhanh gói `PT 1-1` đang hiệu lực của hội viên (hỗ trợ form đặt lịch `SCR-41`)
- **Endpoint:** `GET /api/pt/member-packages/:maHV`
- **Quyền:** `'Lễ tân'`, `'Quản lý chi nhánh'`

```sql
SELECT MaHV, HoTen, SDT FROM HOI_VIEN WHERE MaHV = @MaHV;

SELECT dkg.MaHD, dkg.STT, dkg.MaGoi, g.TenGoi, g.SoBuoiPT,
       dkg.NgayBatDau, dkg.NgayHetHan, dkg.SoBuoiPTConLai, dkg.TrangThai
FROM DANG_KY_GOI dkg
JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
JOIN GOI_DICH_VU g ON g.MaGoi = dkg.MaGoi
WHERE hd.MaHV = @MaHV
  AND g.LoaiGoi = N'PT 1-1'
  AND dkg.TrangThai = N'Đang hiệu lực'
ORDER BY dkg.NgayBatDau ASC, dkg.MaHD ASC, dkg.STT ASC;
```
**Output (`200`):** `{ "hoiVien": { "maHV", "hoTen", "sdt" }, "goiPT": [{ "maHD", "stt", "maGoi", "tenGoi", "soBuoiPT", "soBuoiPTConLai", "ngayBatDau", "ngayHetHan", "trangThai" }] }`. Không tìm thấy `MaHV` → `404`.

---

### `F17` — Đặt Lịch hẹn PT (`dbo.SP_LICHHEN_DatLich` — SP06)
- **Endpoint:** `POST /api/pt/bookings`
- **Quyền:** `'Lễ tân'`, `'Quản lý chi nhánh'`
- **Input:**
```json
{
  "maHV": "HV00000001",
  "maHD": "HD0000000000001",
  "stt": 1,
  "maCN": "CN01",
  "maHLV": "NV0005",
  "ngayGioTap": "2026-12-20T09:00:00"
}
```
- **Validate controller:**
  - Bắt buộc có `maHV` (`VARCHAR(10)`), `maHD` (`VARCHAR(15)`), `stt` (số nguyên dương `SMALLINT`), `maHLV` (`VARCHAR(10)`), `ngayGioTap` (`YYYY-MM-DDTHH:mm:ss`).
  - `maCN`: mặc định lấy `req.user.maCN`; nếu body truyền `maCN` khác → `403`.

**Bảng tham số `dbo.SP_LICHHEN_DatLich` (IN + OUTPUT):**
| Chiều | Tham số SP | Kiểu SQL / `mssql` | Ghi chú |
| :---: | :--- | :--- | :--- |
| IN | `@MaHV` | `VARCHAR(10)` / `sql.VarChar(10)` | Bắt buộc khớp chủ hóa đơn `@MaHD` |
| IN | `@MaHD` | `VARCHAR(15)` / `sql.VarChar(15)` | Mã hóa đơn chứa gói `PT 1-1` |
| IN | `@STT` | `SMALLINT` / `sql.SmallInt` | Thứ tự dòng gói trong `DANG_KY_GOI` |
| IN | `@MaHLV` | `VARCHAR(10)` / `sql.VarChar(10)` | Mã HLV |
| IN | `@MaCN` | `VARCHAR(10)` / `sql.VarChar(10)` | Chi nhánh diễn ra buổi tập |
| IN | `@NgayGioTap` | `DATETIME2(0)` / `sql.DateTime2(0)` | Thời điểm bắt đầu (đặt trước ≥ 24 giờ) |
| OUT | `@MaLH` | `INT` / `sql.Int` | `MaLH` vừa tạo (`NULL` nếu bị từ chối) |
| OUT | `@KetQua` | `NVARCHAR(100)` / `sql.NVarChar(100)` | Thông báo kết quả hoặc lý do từ chối |

**Cách gọi trong Node.js (`pt.controller.js`):**
```js
const result = await pool.request()
  .input('MaHV', sql.VarChar(10), maHV)
  .input('MaHD', sql.VarChar(15), maHD)
  .input('STT', sql.SmallInt, stt)
  .input('MaHLV', sql.VarChar(10), maHLV)
  .input('MaCN', sql.VarChar(10), targetMaCN)
  .input('NgayGioTap', sql.DateTime2(0), sqlDate)
  .output('MaLH', sql.Int)
  .output('KetQua', sql.NVarChar(100))
  .execute('dbo.SP_LICHHEN_DatLich');

const row = result.recordset?.[0] || {};
const maLH = result.output?.MaLH ?? row.MaLH ?? null;
const ketQua = result.output?.KetQua ?? row.KetQua ?? '';

// SP06 tự bắt lỗi trong CATCH và trả @MaLH = NULL + @KetQua -> bắt buộc trả 400
if (maLH === null || maLH === undefined) {
  return sendError(req, res, ketQua || 'Đặt lịch hẹn PT thất bại', 400, { maLH: null, ketQua });
}
```
**Logic Transaction tại DB (`SP06`):**
- `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`; kiểm tra đặt trước tối thiểu **24 giờ** (`DATEDIFF(MINUTE, SYSDATETIME(), @NgayGioTap) >= 1440`).
- Kiểm tra chi nhánh `'Đang hoạt động'` và trọn 60 phút nằm trong `[GioMo, GioDong]`.
- Kiểm tra HLV có kỳ công tác (`LICH_SU_CONG_TAC`) bao phủ ngày tập tại `@MaCN`.
- Khóa dòng `DANG_KY_GOI WITH (UPDLOCK, HOLDLOCK)`: đúng `@MaHV`, `LoaiGoi = N'PT 1-1'`, `TrangThai = N'Đang hiệu lực'`, ngày tập nằm trong `[NgayBatDau, NgayHetHan]`, `SoBuoiPTConLai > 0`.
- Kiểm tra không giao nhau khoảng 60 phút (`NgayGioTap > @NgayGioTap - 60m AND NgayGioTap < @NgayGioTap + 60m`, `TrangThai <> N'Hủy'`) của cả **HLV** và **hội viên** (toàn chuỗi).
- Giảm ngay **1 buổi** (`SoBuoiPTConLai = SoBuoiPTConLai - 1`) và `INSERT LICH_HEN_PT` với `TrangThai = N'Đã đặt'`.

**Output (`201`):**
```json
{
  "maLH": 101,
  "ketQua": "Đặt lịch thành công",
  "maHV": "HV00000001",
  "maHD": "HD0000000000001",
  "stt": 1,
  "maCN": "CN01",
  "maHLV": "NV0005",
  "ngayGioTap": "2026-12-20T09:00:00",
  "trangThai": "Đã đặt",
  "soBuoiPTConLai": 11
}
```
**Các mã lỗi nội bộ của `SP06` (trả về qua `@MaLH = NULL`, `@KetQua` → HTTP `400`):**
| Mã lỗi nội bộ | Thông báo `@KetQua` |
| :---: | :--- |
| `50170` | Phải đặt lịch trước giờ tập ít nhất 24 giờ |
| `50172` | Gói không tồn tại/không thuộc hội viên, không phải `PT 1-1`, hoặc không còn hiệu lực vào ngày tập |
| `50173` | Buổi tập 60 phút phải nằm trong giờ hoạt động của chi nhánh |
| `50174` | HLV không công tác tại chi nhánh vào ngày tập |
| `50175` | HLV đã có lịch giao nhau với khung giờ này |
| `50176` | Hội viên đã có lịch giao nhau với khung giờ này |
| `50177` | Gói đã hết buổi PT |
| `1205` | Có yêu cầu khác đang đặt cùng lúc, vui lòng thử lại |

---

### `F18` — Hủy Lịch hẹn PT (`dbo.SP_LICHHEN_HuyLich` — SP07)
- **Endpoint:** `PATCH /api/pt/bookings/:maLH/cancel`
- **Quyền:** `'Lễ tân'`, `'HLV'`, `'Quản lý chi nhánh'`
- **Validate RBAC trước khi gọi SP07:**
  - `maLH`: số nguyên dương (`sql.Int`).
  - Controller truy vấn `LICH_HEN_PT` theo `MaLH`: không thấy → `404`.
  - `'HLV'`: bắt buộc `MaHLV === req.user.maNV` (khác → `403`).
  - `'Lễ tân'`, `'Quản lý chi nhánh'`: bắt buộc `MaCN === req.user.maCN` (khác → `403`).

**Bảng tham số `dbo.SP_LICHHEN_HuyLich` (IN + OUTPUT):**
| Chiều | Tham số SP | Kiểu SQL / `mssql` | Ghi chú |
| :---: | :--- | :--- | :--- |
| IN | `@MaLH` | `INT` / `sql.Int` | Mã lịch hẹn cần hủy |
| OUT | `@TrangThai` | `NVARCHAR(50)` / `sql.NVarChar(50)` | `N'Hủy'` khi thành công |
| OUT | `@HoanBuoi` | `BIT` / `sql.Bit` | `1` (hoàn đúng 1 buổi khi hủy hợp lệ) |

```js
const result = await pool.request()
  .input('MaLH', sql.Int, maLH)
  .output('TrangThai', sql.NVarChar(50))
  .output('HoanBuoi', sql.Bit)
  .execute('dbo.SP_LICHHEN_HuyLich');
```
**Quy tắc mốc 24 giờ (`SP07`):**
- Còn **≥ 24 giờ** trước `NgayGioTap` (`@Now <= DATEADD(HOUR, -24, @NgayGioTap)`): đổi `TrangThai = N'Hủy'`, hoàn 1 buổi (`SoBuoiPTConLai + 1`), `@HoanBuoi = 1`.
- Còn **< 24 giờ** (muộn dù chỉ **1 giây**): `SP07` `THROW 50184` → HTTP `400`, giữ nguyên `TrangThai = N'Đã đặt'` và giữ nguyên `SoBuoiPTConLai`.

**Output (`200`):**
```json
{
  "maLH": 101,
  "trangThai": "Hủy",
  "hoanBuoi": true,
  "soBuoiPTConLai": 12
}
```
**Mã lỗi `THROW` từ `SP07` (HTTP `400` qua `errorHandler.js`):**
`50180` (Lịch hẹn không tồn tại) · `50181` (Không còn ở trạng thái `'Đã đặt'`) · `50182` (Không cập nhật được trạng thái) · `50183` (Không hoàn được buổi cho gói) · `50184` (Chỉ được hủy lịch trước giờ tập ít nhất 24 giờ).

---

### `F19` — Xác nhận Hoàn thành Buổi tập PT (`dbo.SP_LICHHEN_XacNhanHoanThanh` — SP08)
- **Endpoint:** `PATCH /api/pt/bookings/:maLH/complete`
- **Quyền:** **chỉ `'HLV'` *(phụ trách buổi tập)* và `'Quản lý chi nhánh'`** *(không cấp cho `'Lễ tân'` và `'Quản lý cấp cao'`)*.
- **Validate RBAC trước khi gọi SP08:**
  - `maLH`: số nguyên dương (`sql.Int`). Truy vấn `LICH_HEN_PT` kèm `DANG_KY_GOI.SoBuoiPTConLai`: không thấy → `404`.
  - `'HLV'`: bắt buộc `MaHLV === req.user.maNV` (khác → `403`).
  - `'Quản lý chi nhánh'`: bắt buộc `MaCN === req.user.maCN` (khác → `403`).

**Bảng tham số `dbo.SP_LICHHEN_XacNhanHoanThanh` (IN + OUTPUT):**
| Chiều | Tham số SP | Kiểu SQL / `mssql` | Ghi chú |
| :---: | :--- | :--- | :--- |
| IN | `@MaLH` | `INT` / `sql.Int` | Mã lịch hẹn cần xác nhận |
| OUT | `@TrangThaiMoi` | `NVARCHAR(50)` / `sql.NVarChar(50)` | `N'Đã hoàn thành'` |
| OUT | `@SoBuoiConLai` | `INT` / `sql.Int` | Số buổi PT còn lại (không đổi) |

```js
const result = await pool.request()
  .input('MaLH', sql.Int, maLH)
  .output('TrangThaiMoi', sql.NVarChar(50))
  .output('SoBuoiConLai', sql.Int)
  .execute('dbo.SP_LICHHEN_XacNhanHoanThanh');
```
**Quy tắc (`SP08`):**
- Chỉ cho xác nhận khi `TrangThai = N'Đã đặt'` và đã qua **đủ 60 phút** kể từ `NgayGioTap` (`@Now >= DATEADD(MINUTE, 60, @NgayGioTap)`).
- Chuyển `TrangThai = N'Đã hoàn thành'`, **không trừ `SoBuoiPTConLai` lần thứ 2** (vì `SP06` đã trừ khi đặt).

**Output (`200`):**
```json
{
  "maLH": 101,
  "trangThai": "Đã hoàn thành",
  "maHD": "HD0000000000001",
  "stt": 1,
  "soBuoiPTConLaiTruoc": 11,
  "soBuoiPTConLai": 11
}
```
**Mã lỗi `THROW` từ `SP08` (HTTP `400`):**
`50190` (Lịch hẹn không tồn tại) · `50192` (Không còn ở trạng thái `'Đã đặt'`) · `50193` (Buổi tập chưa kết thúc — chưa đủ 60 phút) · `50194` (Không cập nhật được trạng thái).

---

### `F20` — Đánh giá Buổi tập / HLV (1–5 sao, tối đa 1 lần)
- **Endpoint:** `POST /api/pt/bookings/:maLH/review`
- **Quyền:** `'Lễ tân'`, `'Quản lý chi nhánh'` *(khóa `MaCN === req.user.maCN`; nhập đánh giá theo yêu cầu của hội viên)*.
- **Input:**
```json
{ "diemDanhGia": 5, "nhanXet": "HLV hướng dẫn kỹ thuật chuẩn và đúng giờ." }
```
- **Validate controller:** `maLH` nguyên dương (`sql.Int`); `diemDanhGia` số nguyên trong `[1, 5]` (từ chối `boolean`/số thập phân); `nhanXet` tùy chọn (`NVARCHAR(500)`).

**SQL Query:**
```sql
-- (1) Kiểm tra tồn tại, chi nhánh và điều kiện đánh giá
SELECT MaLH, MaCN, TrangThai, DiemDanhGia
FROM LICH_HEN_PT
WHERE MaLH = @MaLH;

-- (2) Cập nhật có điều kiện để chống ghi đè khi 2 request đến đồng thời
UPDATE LICH_HEN_PT
SET DiemDanhGia = @DiemDanhGia,
    NhanXet = @NhanXet,
    NgayDanhGia = CAST(SYSDATETIME() AS DATETIME2(0))
OUTPUT inserted.MaLH, inserted.DiemDanhGia, inserted.NhanXet, inserted.NgayDanhGia
WHERE MaLH = @MaLH
  AND TrangThai = N'Đã hoàn thành'
  AND DiemDanhGia IS NULL;
```
**Output (`200`):**
```json
{
  "maLH": 101,
  "diemDanhGia": 5,
  "nhanXet": "HLV hướng dẫn kỹ thuật chuẩn và đúng giờ.",
  "ngayDanhGia": "2026-12-20T10:15:00"
}
```
**Lỗi:** Không tìm thấy `MaLH` → `404`; khác chi nhánh → `403`; `TrangThai <> N'Đã hoàn thành'` → `400`; `DiemDanhGia IS NOT NULL` (hoặc `OUTPUT` rỗng do đã đánh giá) → `409`.

---

## 2. PHÂN HỆ SẢN PHẨM & TỒN KHO CHI NHÁNH (`F26`, `F39`)

> **Routes (`backend/src/routes/inventory.routes.js`):** gắn tại `/api/inventory`. Toàn bộ route yêu cầu `verifyToken` và **không cho phép `'Quản lý cấp cao'`** (theo `CORE-02`).

### `F26` — Quản lý Danh mục Sản phẩm (`SAN_PHAM`)
- **Endpoints:**
  - `GET /api/inventory/products?loaiSP=&q=` — Quyền: `'Nhân viên bán hàng'`, `'Lễ tân'`, `'Quản lý chi nhánh'` *(phục vụ `SCR-61` Kho và `SCR-62` POS)*
  - `POST /api/inventory/products` — Quyền: **chỉ `'Quản lý chi nhánh'`** *(đồng bộ `CORE-02` `ACCESS.inventory` và `F12` của `PREP-01`)*
  - `PUT /api/inventory/products/:maSP` — Quyền: **chỉ `'Quản lý chi nhánh'`**
- **Input (`POST` / `PUT`):**
```json
{
  "tenSP": "Whey Isolate 1kg",
  "loaiSP": "Thực phẩm bổ sung",
  "giaBan": 950000
}
```
- **Validate (khớp `CK_SANPHAM_*` trong `create_tables.sql`):**
  - `tenSP`: chuỗi không rỗng, tối đa 100 ký tự (`NVARCHAR(100)`, duy nhất `UQ_SANPHAM_TenSP`).
  - `loaiSP ∈ {'Thực phẩm bổ sung', 'Bình nước', 'Thảm yoga', 'Phụ kiện khác'}`.
  - `giaBan`: số nguyên dương `> 0` (`DECIMAL(15,0)`).

**SQL Query:**
```sql
-- GET
SELECT MaSP, TenSP, LoaiSP, GiaBan
FROM SAN_PHAM
WHERE (@LoaiSP IS NULL OR LoaiSP = @LoaiSP)
  AND (@Q IS NULL OR MaSP = @Q OR TenSP LIKE N'%' + @Q + N'%')
ORDER BY LoaiSP, TenSP;

-- POST (bọc sql.Transaction để UPDLOCK, HOLDLOCK có hiệu lực; khớp định dạng seed 'SP001'..'SP030')
SELECT CASE
         WHEN NextNum < 1000 THEN 'SP' + RIGHT('000' + CAST(NextNum AS VARCHAR(8)), 3)
         ELSE 'SP' + CAST(NextNum AS VARCHAR(8))
       END AS NextId
FROM (
    SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(MaSP, 3, 8) AS INT)), 0) + 1 AS NextNum
    FROM SAN_PHAM WITH (UPDLOCK, HOLDLOCK)
    WHERE MaSP LIKE 'SP[0-9]%'
) t;

INSERT INTO SAN_PHAM (MaSP, TenSP, LoaiSP, GiaBan)
VALUES (@MaSP, @TenSP, @LoaiSP, @GiaBan);

-- PUT
UPDATE SAN_PHAM
SET TenSP = @TenSP, LoaiSP = @LoaiSP, GiaBan = @GiaBan
WHERE MaSP = @MaSP;
```
> Không cung cấp API `DELETE` cho `SAN_PHAM` vì FK `TON_KHO` và `CT_HOA_DON_SP` dùng `ON DELETE NO ACTION`; để ngừng bán tại một chi nhánh, chuyển `TON_KHO.TrangThai = N'Ngừng bán'` qua `F39`.

**Output (`201` cho `POST`, `200` cho `PUT`):**
```json
{ "maSP": "SP031", "tenSP": "Whey Isolate 1kg", "loaiSP": "Thực phẩm bổ sung", "giaBan": 950000 }
```
**Lỗi:** Input sai → `400`; sai quyền → `403`; trùng `TenSP` (`2627`/`2601`, `UQ_SANPHAM_TenSP`) → `409`; `PUT` không tìm thấy `MaSP` (`@@ROWCOUNT = 0`) → `404`.

---

### `F39` — Xem & Điều chỉnh Tồn kho Chi nhánh (`TON_KHO`)
- **Endpoints:**
  - `GET /api/inventory/stock?maCN=&lowStockOnly=false&trangThai=&q=&page=1&size=20` — Quyền: `'Nhân viên bán hàng'`, `'Lễ tân'`, `'Quản lý chi nhánh'`
  - `PATCH /api/inventory/stock/:maCN/:maSP` — Quyền: `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`
- **Phạm vi chi nhánh (RBAC):** Luôn khóa theo **`req.user.maCN`** (nếu query/param truyền `maCN` khác `req.user.maCN` → `403`).
- **Input (`PATCH`, truyền 1 hoặc nhiều trường cần cập nhật):**
```json
{
  "soLuongTon": 50,
  "soLuongToiThieu": 5,
  "soLuongToiDa": 100,
  "trangThai": "Đang bán"
}
```
- **Validate `PATCH` (khớp `CK_TONKHO_*` và nghiệp vụ `BR_HD_06`):**
  - Sau khi ghép với bản ghi hiện tại: `newTon >= 0`, `0 <= newToiThieu <= newToiDa`, `newTon <= newToiDa`, `newTrangThai ∈ {'Đang bán', 'Ngừng bán'}`.
  - Cho phép `newTon < newToiThieu` để vẫn đổi được trạng thái hoặc điều chỉnh với mặt hàng đang dưới ngưỡng cảnh báo (cảnh báo tồn thấp khi `TrangThai = N'Đang bán' AND SoLuongTon <= SoLuongToiThieu`).

**SQL Query:**
```sql
-- GET
SELECT tk.MaCN, cn.TenCN, tk.MaSP, sp.TenSP, sp.LoaiSP, sp.GiaBan,
       tk.SoLuongTon, tk.SoLuongToiThieu, tk.SoLuongToiDa,
       tk.ThoiDiemCapNhat, tk.TrangThai,
       COUNT(*) OVER() AS Total
FROM TON_KHO tk
JOIN CHI_NHANH cn ON cn.MaCN = tk.MaCN
JOIN SAN_PHAM sp ON sp.MaSP = tk.MaSP
WHERE tk.MaCN = @MaCN
  AND (@TrangThai IS NULL OR tk.TrangThai = @TrangThai)
  AND (@LowStockOnly = 0 OR (tk.TrangThai = N'Đang bán' AND tk.SoLuongTon <= tk.SoLuongToiThieu))
  AND (@Q IS NULL OR tk.MaSP = @Q OR sp.TenSP LIKE N'%' + @Q + N'%')
ORDER BY sp.TenSP, tk.MaSP
OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY;

-- PATCH (bọc Transaction: khóa dòng, validate ngưỡng, cập nhật)
SELECT SoLuongTon, SoLuongToiThieu, SoLuongToiDa, TrangThai
FROM TON_KHO WITH (UPDLOCK, HOLDLOCK)
WHERE MaCN = @MaCN AND MaSP = @MaSP;

UPDATE TON_KHO
SET SoLuongTon = @NewSoLuongTon,
    SoLuongToiThieu = @NewSoLuongToiThieu,
    SoLuongToiDa = @NewSoLuongToiDa,
    TrangThai = @NewTrangThai,
    ThoiDiemCapNhat = CAST(SYSDATETIME() AS DATETIME2(0))
OUTPUT inserted.MaCN, inserted.MaSP, inserted.SoLuongTon,
       inserted.SoLuongToiThieu, inserted.SoLuongToiDa,
       inserted.TrangThai, inserted.ThoiDiemCapNhat
WHERE MaCN = @MaCN AND MaSP = @MaSP;
```
**Output (`GET` `200`):**
```json
{
  "items": [
    {
      "maCN": "CN01",
      "tenCN": "FitLife Hub Quận 1",
      "maSP": "SP001",
      "tenSP": "Optimum Nutrition Gold Standard Whey 2lbs",
      "loaiSP": "Thực phẩm bổ sung",
      "giaBan": 980000,
      "soLuongTon": 12,
      "soLuongToiThieu": 5,
      "soLuongToiDa": 100,
      "thoiDiemCapNhat": "2026-12-16T10:30:00",
      "trangThai": "Đang bán"
    }
  ],
  "total": 1,
  "page": 1,
  "size": 20
}
```
**Output (`PATCH` `200`):**
```json
{
  "maCN": "CN01",
  "maSP": "SP001",
  "soLuongTon": 50,
  "soLuongToiThieu": 5,
  "soLuongToiDa": 100,
  "trangThai": "Đang bán",
  "thoiDiemCapNhat": "2026-12-16T11:00:00"
}
```
**Lỗi (`PATCH`):** Không tìm thấy `(MaCN, MaSP)` → `404`; khác chi nhánh → `403`; sai ngưỡng hoặc vi phạm `CHECK 547` → `400`.

---

## 3. PHÂN HỆ HÓA ĐƠN, THANH TOÁN & TRA CỨU (`F27`, `F28`, `F29`)

> **Routes (`backend/src/routes/invoice.routes.js`):** gắn tại `/api/invoices`. Toàn bộ route yêu cầu `verifyToken`, **dùng trực tiếp `HOA_DON.MaCN`** (đã bỏ `HOA_DON_CN`), **không cho phép `'Quản lý cấp cao'`**, và **chặn hủy hóa đơn đã thanh toán** (`SCR-63` chỉ tra cứu & in lại).

### `F27` — Lập Hóa đơn Bán lẻ / Gói dịch vụ (`dbo.SP_HOADON_Lap` — SP11)
- **Endpoint:** `POST /api/invoices`
- **Quyền:** `'Lễ tân'`, `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`
  - **`'Nhân viên bán hàng'`:** chỉ được lập dòng **sản phẩm** (`sanPham`); nếu có dòng gói (`goi.length > 0`) → từ chối `403` (DB `SP11` cũng kiểm tra và `THROW 51114`).
  - **`'Lễ tân'`, `'Quản lý chi nhánh'`:** lập được dòng sản phẩm, dòng gói hoặc kết hợp cả hai.
- **Input JSON (controller chuyển sang `@ChiTietXML` khi gọi `SP11`):**
```json
{
  "maHV": "HV00000001",
  "maCN": "CN01",
  "tyLeGiamGia": 0.1234,
  "sanPham": [
    { "maSP": "SP001", "soLuong": 2 }
  ],
  "goi": [
    { "maGoi": "G01" }
  ]
}
```
- **Validate controller:**
  - `maNVLap`: **luôn lấy từ `req.user.maNV`** (không nhận từ client).
  - `maCN`: khóa theo `req.user.maCN` (bỏ trống thì dùng `req.user.maCN`; truyền khác → `403`).
  - `maHV`: chuỗi `VARCHAR(10)` hợp lệ.
  - `tyLeGiamGia`: số thực trong `[0, 1]` (mặc định `0`, kiểu `DECIMAL(5,4)` — ví dụ giảm `12,34%` truyền `0.1234`).
  - `sanPham` / `goi`: chuẩn hóa thành mảng; bắt buộc `sanPham.length + goi.length >= 1`.
  - Mỗi dòng `sanPham`: `maSP` khớp `^[A-Za-z0-9_-]{1,10}$`, `soLuong` là số nguyên dương `> 0` (trùng `maSP` sẽ được `SP11` tự cộng gộp `SUM(SoLuong)`).
  - Mỗi dòng `goi`: `maGoi` khớp `^[A-Za-z0-9_-]{1,10}$` (mỗi thẻ `<Goi>` là một lần mua `STT` tăng tuần tự; **không** gửi `ngayBatDau` vì `SP04` để `NgayBatDau = NULL`, `TrangThai = N'Chờ kích hoạt'` cho tới khi thanh toán ở `F28`).
  - **Cấu trúc `@ChiTietXML` gửi vào `SP11`:**
    ```xml
    <ChiTiet><SP MaSP="SP001" SoLuong="2"/><Goi MaGoi="G01"/></ChiTiet>
    ```

**Bảng tham số `dbo.SP_HOADON_Lap` (IN + OUTPUT):**
| Chiều | Tham số SP | Kiểu SQL / `mssql` | Ghi chú |
| :---: | :--- | :--- | :--- |
| IN | `@MaNVLap` | `VARCHAR(10)` / `sql.VarChar(10)` | Lấy từ `req.user.maNV` |
| IN | `@MaCN` | `VARCHAR(10)` / `sql.VarChar(10)` | Lấy từ `req.user.maCN` (ghi vào `HOA_DON.MaCN`) |
| IN | `@MaHV` | `VARCHAR(10)` / `sql.VarChar(10)` | Mã hội viên |
| IN | `@TyLeGiamGia` | `DECIMAL(5,4)` / `sql.Decimal(5, 4)` | Miền `[0, 1]` |
| IN | `@ChiTietXML` | `XML` / `sql.Xml` | Gốc `<ChiTiet>` chứa `<SP .../>` và/hoặc `<Goi .../>` |
| OUT | `@MaHD` | `VARCHAR(15)` / `sql.VarChar(15)` | Mã hóa đơn tự sinh (`'HD' + 13 chữ số`) |
| OUT | `@TongThanhToan` | `DECIMAL(15,2)` / `sql.Decimal(15, 2)` | Tổng sau giảm giá, làm tròn 2 chữ số thập phân |

**Cách gọi trong Node.js (`invoice.controller.js`):**
```js
const r = await pool.request()
  .input('MaNVLap', sql.VarChar(10), req.user.maNV)
  .input('MaCN', sql.VarChar(10), targetMaCN)
  .input('MaHV', sql.VarChar(10), maHV)
  .input('TyLeGiamGia', sql.Decimal(5, 4), tyLeGiamGia)
  .input('ChiTietXML', sql.Xml, chiTietXml)
  .output('MaHD', sql.VarChar(15))
  .output('TongThanhToan', sql.Decimal(15, 2))
  .execute('dbo.SP_HOADON_Lap');

const maHD = r.output.MaHD;
const tongThanhToan = Number(r.output.TongThanhToan);
```
> **Lưu ý:** `SP_HOADON_Lap` chỉ trả dữ liệu qua tham số `OUTPUT` (không trả resultset). Sau khi gọi SP thành công, controller truy vấn lại `HOA_DON`, `CT_HOA_DON_SP`, `DANG_KY_GOI` theo `@MaHD` để trả đầy đủ DTO `201`.

**Logic Transaction tại DB (`SP11`):**
- Kiểm tra hội viên tồn tại (`51113`), kiểm tra `@MaNVLap` có kỳ công tác hiệu lực hôm nay tại `@MaCN` và đúng quyền bán dòng hàng (`51114`).
- Sinh `@MaHD` từ `dbo.Seq_HoaDon_N2` (`'HD0000000000001'`, tránh trùng mã có sẵn).
- `INSERT HOA_DON` với `MaCN = @MaCN`, `TrangThai = N'Chờ thanh toán'`.
- `INSERT CT_HOA_DON_SP` chốt `DonGia = SAN_PHAM.GiaBan`, kiểm tra `TON_KHO` tại `@MaCN` có `TrangThai = N'Đang bán'` và `SoLuongTon >= SoLuong` (`51115`).
- Lặp gọi `dbo.SP_GOI_ThemVaoHoaDon` (`SP04`) cho từng thẻ `<Goi>`: chốt `DonGia = GOI_DICH_VU.Gia`, `NgayBatDau = NULL`, `NgayHetHan = NULL`, `SoBuoiPTConLai = NULL`, `DaSuDungSpa = 0`, `TrangThai = N'Chờ kích hoạt'`.
- Tính `TongThanhToan` bằng **`dbo.FN_N2_TongHoaDon(@MaHD)`**: `ROUND((TienSP + TienGoi) * (1 - TyLeGiamGia), 2)` *(ví dụ kiểm thử `POS-01`: giảm `12,34%` (`0.1234`) trên `12.345` đồng → `10.821,63` đồng)*.

**Output (`201`):**
```json
{
  "maHD": "HD0000000000001",
  "maHV": "HV00000001",
  "maCN": "CN01",
  "maNVLap": "NV0002",
  "ngayLap": "2026-12-16T10:15:00",
  "trangThai": "Chờ thanh toán",
  "tyLeGiamGia": 0.1234,
  "tongThanhToan": 3909636,
  "chiTietSanPham": [
    { "maSP": "SP001", "tenSP": "Optimum Nutrition Gold Standard Whey 2lbs", "soLuong": 2, "donGia": 980000, "thanhTien": 1960000 }
  ],
  "chiTietGoi": [
    { "stt": 1, "maGoi": "G01", "tenGoi": "Gym 3 tháng", "loaiGoi": "Gym", "ngayBatDau": null, "ngayHetHan": null, "soBuoiPTConLai": null, "daSuDungSpa": false, "donGia": 2500000, "trangThai": "Chờ kích hoạt" }
  ]
}
```
**Bảng mã lỗi `THROW` của `SP11` (và `SP04` nội bộ):**
| `err.number` | Ý nghĩa | HTTP đề xuất |
| :---: | :--- | :---: |
| `51110` | Tỷ lệ giảm giá ngoài `[0, 1]` | `400` |
| `51111` | XML chi tiết không đúng cấu trúc `<ChiTiet>` hoặc rỗng | `400` |
| `51112` | Mã dòng hàng dài > 10 ký tự hoặc `SoLuong <= 0` | `400` |
| `51113` | Hội viên không tồn tại | `404` |
| `51114` / `51040` | Nhân viên không công tác tại `@MaCN` hoặc không có quyền bán dòng gói | `403` |
| `51115` | Sản phẩm không bán tại chi nhánh hoặc không đủ tồn | `400` |
| `51041` | Mã gói không tồn tại | `404` |

---

### `F28` — Xác nhận Thanh toán & Trừ kho (`dbo.SP_HOADON_ThanhToanTruKho` — SP12)
- **Endpoint:** `POST /api/invoices/:maHD/pay`
- **Quyền:** `'Lễ tân'`, `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`
- **Input:**
```json
{ "hinhThucThanhToan": "VNPay" }
```
- **Validate controller trước khi gọi SP12:**
  - `hinhThucThanhToan ∈ {'Tiền mặt', 'VNPay', 'Thẻ'}`.
  - Truy vấn `SELECT MaHD, MaHV, MaCN, TrangThai FROM HOA_DON WHERE MaHD = @MaHD`: không tồn tại → `404`; `MaCN !== req.user.maCN` → `403`.

**Bảng tham số `dbo.SP_HOADON_ThanhToanTruKho` (IN + OUTPUT):**
| Chiều | Tham số SP | Kiểu SQL / `mssql` | Ghi chú |
| :---: | :--- | :--- | :--- |
| IN | `@MaHD` | `VARCHAR(15)` / `sql.VarChar(15)` | Mã hóa đơn ở trạng thái `'Chờ thanh toán'` |
| IN | `@HinhThucTT` | `NVARCHAR(10)` / `sql.NVarChar(10)` | `'Tiền mặt'`, `'VNPay'` hoặc `'Thẻ'` |
| OUT | `@KetQua` | `INT` / `sql.Int` | `1` = thanh toán thành công, `0` = thất bại |
| OUT | `@NgayThanhToan` | `DATETIME2(0)` / `sql.DateTime2(0)` | Thời điểm thanh toán do SQL Server chốt |

**Cách gọi trong Node.js (`invoice.controller.js`):**
```js
const r = await pool.request()
  .input('MaHD', sql.VarChar(15), maHD)
  .input('HinhThucTT', sql.NVarChar(10), hinhThucThanhToan)
  .output('KetQua', sql.Int)
  .output('NgayThanhToan', sql.DateTime2(0))
  .execute('dbo.SP_HOADON_ThanhToanTruKho');

const ketQua = r.output.KetQua;
const ngayThanhToan = r.output.NgayThanhToan;
```
**Luồng nguyên tử tại DB (`SP12` + `SP17` + `TG02`):**
1. Khóa `HOI_VIEN WITH (UPDLOCK)` trước, rồi khóa `HOA_DON WITH (UPDLOCK)` kiểm tra `TrangThai = N'Chờ thanh toán'` và lấy `HOA_DON.MaCN`.
2. Kiểm tra hóa đơn có ít nhất 1 dòng `CT_HOA_DON_SP` hoặc 1 dòng `DANG_KY_GOI` ở trạng thái `'Chờ kích hoạt'` (`51123`).
3. Trừ `TON_KHO` tại đúng **`HOA_DON.MaCN`** (`WITH (UPDLOCK)`, yêu cầu `SoLuongTon >= SoLuong` và `TrangThai = N'Đang bán'`, cập nhật `ThoiDiemCapNhat = @NgayThanhToan`). Nếu thiếu tồn → `THROW 51124`, rollback toàn bộ.
4. Gọi nội bộ **`dbo.SP_GOI_KichHoat`** (`SP17`): đổi từng dòng `'Chờ kích hoạt'` sang `'Đang hiệu lực'`, nối tiếp `MAX(NgayHetHan) + 1 ngày` nếu còn gói cùng `LoaiGoi` có `ThoiHan > 0` (vé `Spa` có `NgayBatDau = NgayHetHan = @NgayThanhToan`), khởi tạo `SoBuoiPTConLai = GOI_DICH_VU.SoBuoiPT` cho gói `'PT 1-1'`.
5. Tính lại `TongThanhToan = dbo.FN_N2_TongHoaDon(@MaHD)` và cập nhật `HOA_DON` (`HinhThucThanhToan`, `NgayThanhToan`, `TrangThai = N'Đã thanh toán'`).
6. Trigger **`TG02` (`dbo.TRG_HOADON_TichDiemVaChiTieu`)** tự động kích hoạt khi `TrangThai` chuyển từ `'Chờ thanh toán'` → `'Đã thanh toán'`: cộng `DiemLoyalty += FLOOR(TongThanhToan / 100000)` (làm tròn từng hóa đơn), `TongChiTieu12T += TongThanhToan`, `NgayCapNhatChiTieu = SYSDATETIME()`.

Sau khi `SP12` thành công, controller truy vấn lại trạng thái hóa đơn, `DiemLoyalty`/`TongChiTieu12T` của hội viên, tồn kho hiện tại các sản phẩm vừa bán và các gói vừa kích hoạt để trả DTO `200`:

**Output (`200`):**
```json
{
  "maHD": "HD0000000000001",
  "ketQua": 1,
  "trangThai": "Đã thanh toán",
  "ngayThanhToan": "2026-12-16T10:16:10",
  "hinhThucThanhToan": "VNPay",
  "tongThanhToan": 3909636,
  "diemLoyalty": 39,
  "tongChiTieu12T": 3909636,
  "tonKho": [
    { "maCN": "CN01", "maSP": "SP001", "soLuongTon": 10 }
  ],
  "goi": [
    { "maHD": "HD0000000000001", "stt": 1, "maGoi": "G01", "trangThai": "Đang hiệu lực", "ngayBatDau": "2026-12-16", "ngayHetHan": "2027-03-16", "soBuoiPTConLai": null }
  ]
}
```
**Bảng mã lỗi `THROW` của `SP12` (và `SP17` nội bộ):**
| `err.number` | Ý nghĩa | HTTP đề xuất |
| :---: | :--- | :---: |
| `51120` | Hình thức thanh toán không hợp lệ | `400` |
| `51121` | Không tìm thấy hội viên của hóa đơn | `404` |
| `51122` | Hóa đơn không còn ở trạng thái `'Chờ thanh toán'` | `400` |
| `51123` | Hóa đơn không có dòng hàng để thanh toán | `400` |
| `51124` | Kho tại chi nhánh phát hành không đủ hoặc sản phẩm đã ngừng bán | `400` |
| `51170`–`51172` | Lỗi kích hoạt gói trong `SP_GOI_KichHoat` | `400` |

---

### `F29` — Tra cứu, Xem Chi tiết & In lại Hóa đơn (`SCR-63`)
- **Endpoints:**
  - `GET /api/invoices?maHD=&sdt=&maHV=&maCN=&trangThai=&tuNgay=&denNgay=&page=1&size=20`
  - `GET /api/invoices/:maHD`
- **Quyền:** `'Lễ tân'`, `'Nhân viên bán hàng'`, `'HLV'`, `'Quản lý chi nhánh'` *(khớp `ACCESS.invoices = EMPLOYEE_ROLES`; **không cấp cho `'Quản lý cấp cao'`**)*.
  - Danh sách: khóa `hd.MaCN = req.user.maCN` (truyền `maCN` khác → `403`).
  - Chi tiết `:maHD`: không tìm thấy → `404`; nếu `hd.MaCN !== req.user.maCN` → `403`.
- **Chính sách hủy hóa đơn:** Không cung cấp endpoint hủy hóa đơn trên Web và chặn mọi thao tác hủy hóa đơn đã thanh toán (`README.md`, `POS-01`).

**SQL Query (dùng trực tiếp `HOA_DON.MaCN`, điều kiện ngày SARGable):**
```sql
-- Danh sách hóa đơn
SELECT hd.MaHD, hd.MaCN, cn.TenCN, hd.NgayLap, hd.MaHV, hv.HoTen, hv.SDT,
       hd.MaNVLap, nv.HoTen AS TenNVLap, hd.TyLeGiamGia, hd.TongThanhToan,
       hd.HinhThucThanhToan, hd.NgayThanhToan, hd.TrangThai,
       COUNT(*) OVER() AS Total
FROM HOA_DON hd
JOIN CHI_NHANH cn ON cn.MaCN = hd.MaCN
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
JOIN NHAN_VIEN nv ON nv.MaNV = hd.MaNVLap
WHERE hd.MaCN = @MaCN
  AND (@MaHD IS NULL OR hd.MaHD = @MaHD)
  AND (@MaHV IS NULL OR hd.MaHV = @MaHV)
  AND (@SDT IS NULL OR hv.SDT = @SDT)
  AND (@TrangThai IS NULL OR hd.TrangThai = @TrangThai)
  AND (@TuNgay IS NULL OR hd.NgayLap >= CAST(@TuNgay AS DATETIME2(0)))
  AND (@DenNgay IS NULL OR hd.NgayLap < DATEADD(DAY, 1, CAST(@DenNgay AS DATETIME2(0))))
ORDER BY hd.NgayLap DESC, hd.MaHD DESC
OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY;

-- Chi tiết 2 bảng con cho GET /api/invoices/:maHD
SELECT ct.MaSP, sp.TenSP, sp.LoaiSP, ct.SoLuong, ct.DonGia,
       (ct.SoLuong * ct.DonGia) AS ThanhTien
FROM CT_HOA_DON_SP ct
JOIN SAN_PHAM sp ON sp.MaSP = ct.MaSP
WHERE ct.MaHD = @MaHD
ORDER BY ct.MaSP;

SELECT d.STT, d.MaGoi, g.TenGoi, g.LoaiGoi, d.NgayBatDau, d.NgayHetHan,
       d.SoBuoiPTConLai, d.DaSuDungSpa, d.DonGia, d.TrangThai
FROM DANG_KY_GOI d
JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
WHERE d.MaHD = @MaHD
ORDER BY d.STT;
```

**Output (`GET /api/invoices/:maHD`, `200`):**
```json
{
  "maHD": "HD0000000000001",
  "maCN": "CN01",
  "tenCN": "FitLife Hub Quận 1",
  "ngayLap": "2026-12-16T10:15:00",
  "maHV": "HV00000001",
  "hoTen": "Nguyễn Văn A",
  "sdt": "0901234567",
  "maNVLap": "NV0002",
  "tenNVLap": "Trần Lễ Tân",
  "tyLeGiamGia": 0.1234,
  "tongThanhToan": 3909636,
  "hinhThucThanhToan": "VNPay",
  "ngayThanhToan": "2026-12-16T10:16:10",
  "trangThai": "Đã thanh toán",
  "chiTietSanPham": [
    { "maSP": "SP001", "tenSP": "Optimum Nutrition Gold Standard Whey 2lbs", "loaiSP": "Thực phẩm bổ sung", "soLuong": 2, "donGia": 980000, "thanhTien": 1960000 }
  ],
  "chiTietGoi": [
    { "stt": 1, "maGoi": "G01", "tenGoi": "Gym 3 tháng", "loaiGoi": "Gym", "ngayBatDau": "2026-12-16", "ngayHetHan": "2027-03-16", "soBuoiPTConLai": null, "daSuDungSpa": false, "donGia": 2500000, "trangThai": "Đang hiệu lực" }
  ]
}
```
**Lỗi:** Không tìm thấy `MaHD` → `404`; khác chi nhánh → `403`; tham số lọc ngày/trạng thái không hợp lệ → `400`.

---

## 4. Checklist Đối soát khi Triển khai (`PT-02`, `PT-03`, `INV-01`, `POS-01`)

- [x] **Không cấp quyền `'Quản lý cấp cao'`** ở bất kỳ route/controller/UI nào của PT, Kho và POS (`CORE-02`).
- [x] **PT (`F16`–`F20`):** dùng `MaHV`, `MaLH INT`, `STT SMALLINT`, trạng thái `N'Đã hoàn thành'`, đầy đủ tham số `OUTPUT` của `SP06`/`SP07`/`SP08`, mốc hủy **24 giờ** (muộn 1 giây báo lỗi, giữ lịch và số buổi), `F19` chỉ HLV phụ trách / QLCN sau đủ 60 phút và không trừ buổi lần hai.
- [x] **POS & Kho (`F26`–`F29`, `F39`):** bỏ hoàn toàn `HOA_DON_CN`, dùng trực tiếp `HOA_DON.MaCN`; gọi `dbo.SP_HOADON_Lap` với `@ChiTietXML` + `@TyLeGiamGia DECIMAL(5,4)` và `dbo.SP_HOADON_ThanhToanTruKho` để trừ kho, kích hoạt gói (`SP17`) và tích điểm qua `TG02`; làm tròn tổng tiền 2 chữ số thập phân (`12,34%` trên `12.345` = `10.821,63`); chặn hủy hóa đơn đã thanh toán.
- [x] **Tham số hóa & An toàn:** mọi truy vấn dùng `.input(...)` (không nối chuỗi SQL); validate chặt ký tự mã trước khi dựng `@ChiTietXML`; không sửa trực tiếp các cột dẫn xuất (`DiemLoyalty`, `TongChiTieu12T`, `MaHang`, `SoBuoiPTConLai`, `TongThanhToan`) ngoài SP/trigger.
