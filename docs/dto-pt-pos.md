# SQL Query & DTO Mẫu — Phân hệ PT & POS/Kho (`PREP-02`)

- **Người thực hiện:** Lê Văn Quốc · **Reviewer:** Minh · **Nhánh:** `feat/prep-02`
- **Phạm vi:** `F16`, `F17`, `F18`, `F19`, `F20` (Lịch hẹn PT & Đánh giá); `F26`, `F39` (Sản phẩm & Tồn kho); `F27`, `F28`, `F29` (Lập hóa đơn, Thanh toán, Tra cứu & In lại hóa đơn)
- **Căn cứ:** `README.md`, `backend/src/utils/response.js`, `backend/src/middlewares/auth.js`, `backend/src/middlewares/errorHandler.js`, `docs/dto-member-kiosk.md` (`PREP-01`), `database/mock_sp_helpers.sql` (`QA-01`), lược đồ 21 bảng GĐ1. *(Nhóm đã thống nhất bỏ nghiệp vụ hủy hóa đơn.)*

---

## 0. Quy ước chung & Bảng Tổng hợp Endpoint

### 0.1 Format Response chuẩn (`backend/src/utils/response.js`)
Mọi endpoint dùng `sendSuccess(req, res, data, message, statusCode)` hoặc `sendError(req, res, message, statusCode)`:
```json
{ "success": true, "data": {}, "message": "Thành công", "latencyMs": 14 }
```

### 0.2 Mã lỗi HTTP & Map lỗi SQL Server (`errorHandler.js`)
| Tình huống | HTTP | `success` | Ghi chú |
| :--- | :---: | :---: | :--- |
| Thành công (`GET`/`PUT`/`PATCH`/`POST` action) | `200` | `true` | |
| Tạo mới thành công (`POST` tạo resource) | `201` | `true` | |
| Thiếu/sai input (validate ở controller) | `400` | `false` | |
| Thiếu/sai JWT (`verifyToken`) | `401` | `false` | |
| Không đủ quyền hoặc sai phạm vi `maCN` (`requireRoles` / RBAC) | `403` | `false` | |
| Không tìm thấy bản ghi (`@@ROWCOUNT = 0` / empty) | `404` | `false` | |
| Vi phạm `UNIQUE` (`2627`, `2601`) hoặc deadlock (`1205`) | `409` | `false` | |
| Vi phạm `CHECK`/`FK` (`547`) hoặc SP `THROW >= 50000` | `400` | `false` | `errorHandler.js` tự trả `400` khi `err.number >= 50000` |
| Lỗi hệ thống khác | `500` | `false` | |

### 0.3 Phân quyền theo `req.user` (`auth.js` & `roles.js`)
JWT payload của `verifyToken` gán `req.user = { maNV, chucVu, maCN, laHLV, laQuanLy }`. Giá trị `chucVu` chuẩn từ `CORE-02`:
- `'Lễ tân'`
- `'Nhân viên bán hàng'`
- `'HLV'`
- `'Quản lý chi nhánh'`
- `'Quản lý cấp cao'`

### 0.4 Quy ước Bắt buộc của Repo (`README.md`)
1. **Bảng `HOA_DON_CN`:** Bảng `HOA_DON` **không có** cột `MaCN`. Mọi thao tác lập hóa đơn (`F27`), trừ kho (`F28`), tra cứu/in hóa đơn (`F29`) bắt buộc `INSERT`/`JOIN` qua `HOA_DON_CN(MaHD, MaCN)`.
2. **Enum `LICH_HEN_PT.TrangThai`:** Chỉ dùng đúng 3 giá trị: `N'Đã đặt'`, `N'Hoàn thành'`, `N'Hủy'`.
3. **Kiểu tham số `mssql` & JSON:**
   - `MaHV`, `MaCN`, `MaNV`, `MaHLV`, `MaGoi`, `MaSP`, `MaLH`: `sql.VarChar(10)` (tương thích `NVARCHAR(20)` ở mock SP).
   - `MaHD`: `sql.VarChar(15)`.
   - Chuỗi tiếng Việt: `sql.NVarChar(...)`.
   - Ngày giờ hẹn (`NgayGioTap`): `sql.DateTime2` (ISO 8601, ví dụ `"2026-12-05T09:00:00"`).
   - Tiền: `sql.Decimal(15, 0)` (VNĐ nguyên) hoặc `sql.Decimal(15, 2)`.
   - Tên field JSON thống nhất theo **camelCase** giống `PREP-01` (xem mục 4 về đồng bộ Postman `QA-01`).

### 0.5 Bảng Tổng hợp Endpoint (`PT-01`, `POS-01`, `POS-02`)
| Mã F | Method & Endpoint | Quyền (`ChucVu`) | Cơ chế DB |
| :---: | :--- | :--- | :--- |
| `F16` | `GET /api/pt/schedule` | `Lễ tân`, `HLV`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SQL Query (`CHI_NHANH`, `LICH_SU_CONG_TAC`, `LICH_HEN_PT`) |
| `F17` | `POST /api/pt/bookings` | `Lễ tân`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SP `dbo.sp_DatLichPT` (`SERIALIZABLE`) |
| `F18` | `PATCH /api/pt/bookings/:maLH/cancel` | `Lễ tân`, `HLV` *(chính chủ)*, `Quản lý chi nhánh`, `Quản lý cấp cao` | SP `dbo.sp_HuyLichPT` |
| `F19` | `PATCH /api/pt/bookings/:maLH/complete` | `HLV` *(chính chủ)*, `Quản lý chi nhánh`, `Lễ tân`, `Quản lý cấp cao` | SP `dbo.sp_HoanThanhBuoiPT` |
| `F20` | `POST /api/pt/bookings/:maLH/review` | `Lễ tân`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SQL `SELECT` + `UPDATE LICH_HEN_PT` |
| `F26` | `GET /api/inventory/products` | Mọi nhân viên đã đăng nhập | SQL `SELECT SAN_PHAM` |
| `F26` | `POST / PUT /api/inventory/products(/:maSP)` | Chỉ `Quản lý cấp cao` | SQL Transaction `INSERT` / `UPDATE SAN_PHAM` |
| `F39` | `GET /api/inventory/stock` | `Nhân viên bán hàng`, `Lễ tân`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SQL `SELECT TON_KHO` (lọc theo `MaCN`) |
| `F39` | `PATCH /api/inventory/stock/:maCN/:maSP` | `Nhân viên bán hàng`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SQL Transaction `UPDATE TON_KHO` |
| `F27` | `POST /api/invoices` | `Lễ tân`, `Nhân viên bán hàng`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SP `dbo.sp_LapHoaDon` (ghi `HOA_DON` + `HOA_DON_CN`) |
| `F28` | `POST /api/invoices/:maHD/pay` | `Lễ tân`, `Nhân viên bán hàng`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SP `dbo.sp_ThanhToanHoaDon` (qua `HOA_DON_CN`) |
| `F29` | `GET /api/invoices` & `GET /api/invoices/:maHD` | `Lễ tân`, `Nhân viên bán hàng`, `Quản lý chi nhánh`, `Quản lý cấp cao` | SQL `SELECT` (bắt buộc `JOIN HOA_DON_CN`) |

---

## 1. PHÂN HỆ LỊCH HẸN PT & ĐÁNH GIÁ (`F16` – `F20`)

> **Routes (`backend/src/routes/pt.routes.js`):** gắn tại `/api/pt` (có thể gắn thêm alias `/api/trainers/:maHLV/schedule` và `/api/appointments` theo Postman `QA-01` — xem mục 4).

### `F16` — Tra cứu Lịch trống & Lịch đã đặt của HLV
- **Endpoint:** `GET /api/pt/schedule?maHLV=&maCN=&ngay=` *(bỏ trống `maHLV` để lấy toàn bộ HLV đang trực thuộc `maCN` trong ngày đó)*
- **Quyền:** `'Lễ tân'`, `'HLV'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Validate:**
  - `maCN`: nếu `req.user.chucVu !== 'Quản lý cấp cao'`, mặc định lấy `req.user.maCN` (nếu query truyền `maCN` khác → `403`).
  - `ngay`: định dạng `YYYY-MM-DD`, mặc định ngày hiện tại.
  - *(Liên kết UI `FE-PT-01`: danh sách gói `'PT 1-1'` còn hiệu lực & `(maHD, stt)` của hội viên để đặt ở `F17` lấy từ `GET /api/subscriptions?maHV=&status=active` của `PREP-01`.)*

**SQL Query:**
```sql
-- (1) Giờ mở/đóng cửa chi nhánh
SELECT cn.MaCN, cn.TenCN,
       CONVERT(VARCHAR(5), cn.GioMo, 108) AS GioMo,
       CONVERT(VARCHAR(5), cn.GioDong, 108) AS GioDong
FROM CHI_NHANH cn
WHERE cn.MaCN = @MaCN;

-- (2) Danh sách HLV đang công tác tại MaCN vào ngày @Ngay
SELECT nv.MaNV AS MaHLV, nv.HoTen, h.ChuyenMon, h.ChungChi, ct.MaCNMoi AS MaCN
FROM HLV h
JOIN NHAN_VIEN nv ON nv.MaNV = h.MaNV
JOIN LICH_SU_CONG_TAC ct ON ct.MaNV = h.MaNV
WHERE ct.MaCNMoi = @MaCN
  AND ct.NgayBatDau <= @Ngay
  AND (ct.NgayKetThuc IS NULL OR ct.NgayKetThuc >= @Ngay)
  AND (@MaHLV IS NULL OR h.MaNV = @MaHLV)
ORDER BY nv.HoTen;

-- (3) Các khung giờ đã có lịch đặt (chưa hủy) trong ngày @Ngay
SELECT lh.MaLH, lh.MaHLV, lh.MaCN, lh.NgayGioTap, lh.TrangThai,
       hd.MaHV, hv.HoTen AS TenHoiVien
FROM LICH_HEN_PT lh
JOIN DANG_KY_GOI dkg ON dkg.MaHD = lh.MaHD AND dkg.STT = lh.STT
JOIN HOA_DON hd ON hd.MaHD = dkg.MaHD
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
WHERE lh.MaCN = @MaCN
  AND CAST(lh.NgayGioTap AS DATE) = @Ngay
  AND lh.TrangThai <> N'Hủy'
  AND (@MaHLV IS NULL OR lh.MaHLV = @MaHLV)
ORDER BY lh.NgayGioTap;
```

**Output (`200`):**
```json
{
  "maCN": "CN01",
  "tenCN": "FitLife Hub Quận 1",
  "ngay": "2026-12-05",
  "gioMo": "05:30",
  "gioDong": "22:00",
  "huanLuyenVien": [
    { "maHLV": "NV005", "hoTen": "Trần Văn PT", "chuyenMon": "Hypertrophy", "chungChi": "NASM-CPT" }
  ],
  "lichDaDat": [
    {
      "maLH": "LH001",
      "maHLV": "NV005",
      "ngayGioTap": "2026-12-05T09:00:00",
      "trangThai": "Đã đặt",
      "maHV": "HV00000001",
      "tenHoiVien": "Nguyễn Văn A"
    }
  ]
}
```
**Lỗi:** `CHI_NHANH` rỗng (không tìm thấy `MaCN`) → `404` (*"Chi nhánh không tồn tại"*); sai quyền `maCN` → `403`; sai định dạng `ngay` → `400`.

---

### `F17` — Đặt Lịch hẹn PT (Chống Overbooking)
- **Endpoint:** `POST /api/pt/bookings`
- **Quyền:** `'Lễ tân'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Input:**
```json
{
  "maHD": "HD00000001",
  "stt": 1,
  "maCN": "CN01",
  "maHLV": "NV005",
  "ngayGioTap": "2026-12-05T09:00:00"
}
```
- **Validate controller:**
  - Đủ `maHD`, `stt` (số nguyên > 0), `maHLV`, `ngayGioTap` (ISO 8601 hợp lệ, ở tương lai).
  - Nếu `req.user.chucVu !== 'Quản lý cấp cao'`, `maCN` mặc định là `req.user.maCN` (nếu body truyền khác → `403`).

**Gọi Stored Procedure (`dbo.sp_DatLichPT`):**
```js
const r = await pool.request()
  .input('MaHD', sql.VarChar(15), maHD)
  .input('STT', sql.Int, stt)
  .input('MaCN', sql.VarChar(10), targetMaCN)
  .input('MaHLV', sql.VarChar(10), maHLV)
  .input('NgayGioTap', sql.DateTime2, new Date(ngayGioTap))
  .execute('dbo.sp_DatLichPT');
```
**Logic Transaction tại DB (khi cài đặt SP thật của M2):**
- Chạy mức cô lập `SERIALIZABLE` (hoặc khóa `UPDLOCK, HOLDLOCK`).
- Kiểm tra gói `(MaHD, STT)` loại `'PT 1-1'`, `TrangThai = N'Đang hiệu lực'`, `SoBuoiPTConLai > 0`.
- Kiểm tra HLV đang trực thuộc `MaCN` vào `CAST(@NgayGioTap AS DATE)` qua `LICH_SU_CONG_TAC` và giờ tập nằm trong `[GioMo, GioDong - 60']`.
- Kiểm tra không trùng lịch HLV (`WHERE TrangThai <> N'Hủy'`) và không trùng giờ Hội viên; `INSERT LICH_HEN_PT` với `TrangThai = N'Đã đặt'`.

**Output (`201`):**
```json
{ "maLH": "LH001", "trangThai": "Đã đặt", "soBuoiPTConLai": 9 }
```
**Lỗi:** Trùng lịch HLV / trùng giờ hội viên / hết buổi / ngoài giờ mở cửa → SP `THROW >= 50000` (`400`) hoặc trùng Filtered Unique Index `2601`/`2627` / deadlock `1205` (`409` *"Khung giờ này của HLV đã có người đặt"*).

---

### `F18` — Hủy Lịch hẹn PT
- **Endpoint:** `PATCH /api/pt/bookings/:maLH/cancel`
- **Quyền:** `'Lễ tân'`, `'HLV'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Validate RBAC chi tiết:**
  - Nếu `req.user.chucVu === 'HLV'`, controller phải truy vấn `SELECT MaHLV, MaCN FROM LICH_HEN_PT WHERE MaLH = @MaLH` trước: không tồn tại → `404`; nếu `MaHLV !== req.user.maNV` → `403` (*"HLV chỉ được hủy lịch của chính mình"*).
  - Nếu là `'Lễ tân'` / `'Quản lý chi nhánh'`, kiểm tra `MaCN === req.user.maCN` (khác → `403`).

**Gọi Stored Procedure (`dbo.sp_HuyLichPT`):**
```js
const r = await pool.request()
  .input('MaLH', sql.VarChar(10), maLH)
  .execute('dbo.sp_HuyLichPT');
```
**Output (`200`):**
```json
{ "maLH": "LH001", "trangThai": "Hủy" }
```
**Lỗi:** Lịch không tồn tại (`404`), sai quyền chi nhánh/HLV (`403`), lịch đã `'Hoàn thành'` hoặc `'Hủy'` (`THROW 50010` → `400`), hoặc quá hạn hủy trước giờ tập (`THROW 50011` → `400`).

---

### `F19` — Xác nhận Hoàn thành Buổi PT
- **Endpoint:** `PATCH /api/pt/bookings/:maLH/complete`
- **Quyền:** `'HLV'`, `'Quản lý chi nhánh'`, `'Lễ tân'`, `'Quản lý cấp cao'` *(khớp cả `BR_LH_07` GĐ1 lẫn bảng M3)*
- **Validate RBAC chi tiết:** Tương tự `F18`, nếu `req.user.chucVu === 'HLV'` thì bắt buộc `MaHLV === req.user.maNV` (`403` nếu khác).

**Gọi Stored Procedure (`dbo.sp_HoanThanhBuoiPT`):**
```js
const r = await pool.request()
  .input('MaLH', sql.VarChar(10), maLH)
  .execute('dbo.sp_HoanThanhBuoiPT');
```
**Output (`200`):**
```json
{
  "maLH": "LH001",
  "trangThai": "Hoàn thành",
  "maHD": "HD00000001",
  "stt": 1,
  "soBuoiPTConLai": 8
}
```
**Lỗi:** Không tìm thấy `MaLH` (`404`), sai quyền HLV/chi nhánh (`403`), trạng thái không phải `'Đã đặt'` hoặc chưa hết 60 phút buổi tập (`THROW 50012` → `400`).

---

### `F20` — Đánh giá Buổi tập / HLV
- **Endpoint:** `POST /api/pt/bookings/:maLH/review`
- **Quyền:** `'Lễ tân'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Input:**
```json
{ "diemDanhGia": 5, "nhanXet": "HLV hướng dẫn kỹ thuật chuẩn và đúng giờ." }
```
- **Validate controller:** `diemDanhGia` là số nguyên trong `[1, 5]`; `nhanXet` cho phép `null`/rỗng (`NVARCHAR(500)`).

**SQL Query:**
```sql
-- (1) Kiểm tra tồn tại & điều kiện đánh giá
SELECT MaLH, MaCN, TrangThai, DiemDanhGia
FROM LICH_HEN_PT
WHERE MaLH = @MaLH;

-- (2) Cập nhật đánh giá (chỉ khi TrangThai = N'Hoàn thành' và chưa đánh giá)
UPDATE LICH_HEN_PT
SET DiemDanhGia = @DiemDanhGia,
    NhanXet = @NhanXet,
    NgayDanhGia = SYSDATETIME()
WHERE MaLH = @MaLH
  AND TrangThai = N'Hoàn thành'
  AND DiemDanhGia IS NULL;
```
**Output (`200`):**
```json
{
  "maLH": "LH001",
  "diemDanhGia": 5,
  "nhanXet": "HLV hướng dẫn kỹ thuật chuẩn và đúng giờ.",
  "ngayDanhGia": "2026-12-05T11:15:00"
}
```
**Lỗi:** Không tìm thấy `MaLH` → `404`; khác chi nhánh (với `LT`/`QLCN`) → `403`; `TrangThai <> N'Hoàn thành'` → `400` (*"Chỉ được đánh giá buổi tập đã hoàn thành"*); `DiemDanhGia IS NOT NULL` → `409` (*"Buổi tập này đã được đánh giá"*).

---

## 2. PHÂN HỆ SẢN PHẨM & TỒN KHO CHI NHÁNH (`F26`, `F39`)

> **Routes (`backend/src/routes/inventory.routes.js`):** gắn tại `/api/inventory` (có thể gắn thêm alias `/api/products` cho `F26` nếu đồng bộ Postman `QA-01`).

### `F26` — Quản lý Danh mục Sản phẩm (`SAN_PHAM`)
- **Endpoints:**
  - `GET /api/inventory/products?loaiSP=&q=` — Quyền: mọi nhân viên đã đăng nhập (`verifyToken`)
  - `POST /api/inventory/products` — Quyền: **chỉ `'Quản lý cấp cao'`**
  - `PUT /api/inventory/products/:maSP` — Quyền: **chỉ `'Quản lý cấp cao'`**
- **Input (`POST` / `PUT`):**
```json
{
  "tenSP": "Whey Isolate 1kg",
  "loaiSP": "Thực phẩm bổ sung",
  "giaBan": 950000
}
```
- **Validate:** `tenSP` không rỗng (`NVARCHAR(100)`); `loaiSP ∈ {'Thực phẩm bổ sung', 'Bình nước', 'Thảm yoga', 'Phụ kiện khác'}`; `giaBan > 0`.

**SQL Query:**
```sql
-- GET
SELECT MaSP, TenSP, LoaiSP, GiaBan
FROM SAN_PHAM
WHERE (@LoaiSP IS NULL OR LoaiSP = @LoaiSP)
  AND (@Q IS NULL OR MaSP = @Q OR TenSP LIKE N'%' + @Q + N'%')
ORDER BY LoaiSP, TenSP;

-- POST (bắt buộc bọc trong sql.Transaction để UPDLOCK, HOLDLOCK có hiệu lực)
SELECT 'SP' + RIGHT('000000' + CAST(
    ISNULL(MAX(TRY_CAST(SUBSTRING(MaSP, 3, 6) AS INT)), 0) + 1 AS VARCHAR(6)
), 6) AS NextId
FROM SAN_PHAM WITH (UPDLOCK, HOLDLOCK)
WHERE MaSP LIKE 'SP[0-9]%';

INSERT INTO SAN_PHAM (MaSP, TenSP, LoaiSP, GiaBan)
VALUES (@MaSP, @TenSP, @LoaiSP, @GiaBan);

-- PUT
UPDATE SAN_PHAM
SET TenSP = @TenSP, LoaiSP = @LoaiSP, GiaBan = @GiaBan
WHERE MaSP = @MaSP;
```
**Output (`201` cho `POST`, `200` cho `PUT`):**
```json
{ "maSP": "SP000001", "tenSP": "Whey Isolate 1kg", "loaiSP": "Thực phẩm bổ sung", "giaBan": 950000 }
```
**Lỗi:** Input sai → `400`; không phải `'Quản lý cấp cao'` (`POST`/`PUT`) → `403`; trùng `TenSP` (`2627`/`2601`) → `409`; `@@ROWCOUNT = 0` khi `PUT` → `404`.

---

### `F39` — Xem & Điều chỉnh Tồn kho Chi nhánh (`TON_KHO`)
- **Endpoints:**
  - `GET /api/inventory/stock?maCN=&lowStockOnly=false&trangThai=&q=&page=1&size=20` — Quyền: `'Nhân viên bán hàng'`, `'Lễ tân'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
  - `PATCH /api/inventory/stock/:maCN/:maSP` — Quyền: `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Phạm vi chi nhánh (RBAC):** Nếu `req.user.chucVu !== 'Quản lý cấp cao'`, **bắt buộc dùng `req.user.maCN`** (nếu query/param truyền `maCN` khác → `403`).
- **Input (`PATCH`, cho phép gửi 1 hoặc nhiều trường):**
```json
{
  "soLuongTon": 50,
  "soLuongToiThieu": 5,
  "soLuongToiDa": 100,
  "trangThai": "Đang bán"
}
```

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
WHERE (@MaCN IS NULL OR tk.MaCN = @MaCN)
  AND (@TrangThai IS NULL OR tk.TrangThai = @TrangThai)
  AND (@LowStockOnly = 0 OR (tk.TrangThai = N'Đang bán' AND tk.SoLuongTon <= tk.SoLuongToiThieu))
  AND (@Q IS NULL OR tk.MaSP = @Q OR sp.TenSP LIKE N'%' + @Q + N'%')
ORDER BY tk.MaCN, sp.TenSP
OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY;

-- PATCH (bọc Transaction: đọc bản ghi hiện tại để validate đủ 3 ngưỡng rồi UPDATE)
SELECT SoLuongTon, SoLuongToiThieu, SoLuongToiDa, TrangThai
FROM TON_KHO WITH (UPDLOCK, HOLDLOCK)
WHERE MaCN = @MaCN AND MaSP = @MaSP;

UPDATE TON_KHO
SET SoLuongTon = @NewSoLuongTon,
    SoLuongToiThieu = @NewSoLuongToiThieu,
    SoLuongToiDa = @NewSoLuongToiDa,
    TrangThai = @NewTrangThai,
    ThoiDiemCapNhat = SYSDATETIME()
WHERE MaCN = @MaCN AND MaSP = @MaSP;
```
- **Validate `PATCH`:** Sau khi ghép giá trị mới với giá trị cũ vừa `SELECT`, kiểm tra `0 <= newToiThieu <= newTon <= newToiDa` (`RB-HD-01`) và `newTrangThai ∈ {'Đang bán', 'Ngừng bán'}`.

**Output (`GET` `200`):**
```json
{
  "items": [
    {
      "maCN": "CN01",
      "tenCN": "FitLife Hub Quận 1",
      "maSP": "SP000001",
      "tenSP": "Whey Isolate 1kg",
      "loaiSP": "Thực phẩm bổ sung",
      "giaBan": 950000,
      "soLuongTon": 12,
      "soLuongToiThieu": 5,
      "soLuongToiDa": 100,
      "thoiDiemCapNhat": "2026-12-04T10:30:00",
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
  "maSP": "SP000001",
  "soLuongTon": 50,
  "soLuongToiThieu": 5,
  "soLuongToiDa": 100,
  "trangThai": "Đang bán",
  "thoiDiemCapNhat": "2026-12-04T19:20:00"
}
```
**Lỗi (`PATCH`):** Không tìm thấy dòng `(MaCN, MaSP)` → `404`; sai chi nhánh → `403`; vi phạm ngưỡng `0 <= Min <= Ton <= Max` hoặc `CHECK 547` → `400`.

---

## 3. PHÂN HỆ HÓA ĐƠN, THANH TOÁN & TRA CỨU (`F27`, `F28`, `F29`)

> **Routes (`backend/src/routes/invoice.routes.js`):** gắn tại `/api/invoices`.  
> **Cảnh báo bắt buộc (`README.md`):** Bảng `HOA_DON` không có `MaCN`; mọi thao tác tạo, trừ kho, tra cứu phải đi qua **`HOA_DON_CN(MaHD, MaCN)`**. *(Không triển khai nghiệp vụ hủy hóa đơn.)*

### `F27` — Lập Hóa đơn Bán lẻ / Gói tập
- **Endpoint:** `POST /api/invoices`
- **Quyền:** `'Lễ tân'`, `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Input:**
```json
{
  "maHV": "HV00000001",
  "maCN": "CN01",
  "tyLeGiamGia": 0.05,
  "sanPham": [
    { "maSP": "SP000001", "soLuong": 2 }
  ],
  "goi": [
    { "maGoi": "GD000001", "ngayBatDau": "2026-12-05" }
  ]
}
```
- **Validate controller:**
  - `maNVLap`: **luôn lấy từ `req.user.maNV`** (không nhận từ client để tránh giả mạo).
  - `maCN`: với `'Lễ tân'`, `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'` thì luôn lấy `req.user.maCN` (nếu body truyền `maCN` khác → `403`); chỉ `'Quản lý cấp cao'` được truyền `maCN` tùy ý (bắt buộc).
  - Chuẩn hóa mảng: `const sanPhamList = Array.isArray(sanPham) ? sanPham : [];` và `const goiList = Array.isArray(goi) ? goi : [];` (tránh truyền `undefined` vào `JSON.stringify`).
  - Bắt buộc `sanPhamList.length + goiList.length >= 1` (`RB-HD-04`).
  - Mỗi dòng `sanPhamList`: `soLuong` là số nguyên `> 0`, không trùng `maSP` trong cùng hóa đơn (`BR_HD_02`).
  - `0 <= tyLeGiamGia <= 1` (mặc định `0`; xem mục 4 về đồng bộ `%` với `QA-01`).

**Gọi Stored Procedure (`dbo.sp_LapHoaDon` — xử lý Multi-Result Set):**
```js
const r = await pool.request()
  .input('MaHV', sql.VarChar(10), maHV)
  .input('MaCN', sql.VarChar(10), targetMaCN)
  .input('MaNVLap', sql.VarChar(10), req.user.maNV)
  .input('TyLeGiamGia', sql.Decimal(5, 2), tyLeGiamGia ?? 0)
  .input('SanPham', sql.NVarChar(sql.MAX), JSON.stringify(sanPhamList))
  .input('Goi', sql.NVarChar(sql.MAX), JSON.stringify(goiList))
  .execute('dbo.sp_LapHoaDon');

const hd = r.recordsets[0]?.[0];
const sanPhamOut = r.recordsets[1] || [];
const goiOut = r.recordsets[2] || [];
```
**Logic Transaction tại DB (khi cài đặt SP thật của M2):**
- Chụp `DonGia` từ `SAN_PHAM.GiaBan` / `GOI_DICH_VU.Gia` (không nhận giá từ client).
- Kiểm tra `TON_KHO` tại `@MaCN` có `TrangThai = N'Đang bán'` và `SoLuongTon >= SoLuong`.
- Tính `TongThanhToan = (SUM(SoLuong * DonGia) + SUM(DonGia_Goi)) * (1 - TyLeGiamGia)`.
- `INSERT` vào `HOA_DON` (`TrangThai = N'Chờ thanh toán'`), **`HOA_DON_CN(MaHD, MaCN)`**, `CT_HOA_DON_SP`, và `DANG_KY_GOI` (`TrangThai = N'Chờ kích hoạt'`).

**Output (`201`):**
```json
{
  "maHD": "HD00000001",
  "maCN": "CN01",
  "ngayLap": "2026-12-04T19:15:00",
  "trangThai": "Chờ thanh toán",
  "tyLeGiamGia": 0.05,
  "tongThanhToan": 5130000,
  "sanPham": [
    { "maSP": "SP000001", "soLuong": 2, "donGia": 950000 }
  ],
  "goi": [
    { "maGoi": "GD000001", "stt": 1, "ngayBatDau": "2026-12-05", "ngayHetHan": "2027-03-05", "donGia": 3600000 }
  ]
}
```
**Lỗi:** Hóa đơn rỗng / trùng `maSP` / `tyLeGiamGia` ngoài `[0, 1]` / `soLuong <= 0` → `400`; truyền `maCN` khác chi nhánh → `403`; sản phẩm `'Ngừng bán'`, hết tồn kho, hoặc không tồn tại `MaHV`/`MaCN`/`MaSP`/`MaGoi` → SP `THROW >= 50000` / FK `547` (`400`).

---

### `F28` — Xác nhận Thanh toán Hóa đơn (Nguyên tử)
- **Endpoint:** `POST /api/invoices/:maHD/pay`
- **Quyền:** `'Lễ tân'`, `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`
- **Input:**
```json
{ "hinhThucThanhToan": "VNPay" }
```
- **Validate:** `hinhThucThanhToan ∈ {'Tiền mặt', 'VNPay', 'Thẻ'}` (`BR_HD_04`). Nếu không phải `'Quản lý cấp cao'`, kiểm tra hóa đơn thuộc `req.user.maCN` qua `HOA_DON_CN` (`403` nếu khác, `404` nếu không tồn tại).

**Gọi Stored Procedure (`dbo.sp_ThanhToanHoaDon` — xử lý Multi-Result Set):**
```js
const r = await pool.request()
  .input('MaHD', sql.VarChar(15), maHD)
  .input('HinhThucThanhToan', sql.NVarChar(30), hinhThucThanhToan)
  .execute('dbo.sp_ThanhToanHoaDon');

const summary = r.recordsets[0]?.[0];
const tonKho = r.recordsets[1] || [];
const goi = r.recordsets[2] || [];
```
**Logic Transaction tại DB (khi cài đặt SP thật của M2):**
- Lấy `MaCN` từ **`HOA_DON_CN(MaHD, MaCN)`**; khóa dòng `TON_KHO WITH (UPDLOCK, ROWLOCK)` và trừ `SoLuongTon` (`CHECK >= 0`).
- Kích hoạt các dòng `DANG_KY_GOI` sang `N'Đang hiệu lực'` (nối tiếp ngày hết hạn nếu gia hạn gói cùng loại `F14`).
- Chốt `HOA_DON.TrangThai = N'Đã thanh toán'`, `NgayThanhToan = SYSDATETIME()`, `HinhThucThanhToan`.
- Cộng `DiemLoyalty` và `TongChiTieu12T` cho `HOI_VIEN` (`F11`) trong cùng Transaction.

**Output (`200`):**
```json
{
  "maHD": "HD00000001",
  "trangThai": "Đã thanh toán",
  "ngayThanhToan": "2026-12-04T19:16:10",
  "hinhThucThanhToan": "VNPay",
  "diemLoyalty": 51,
  "tonKho": [
    { "maCN": "CN01", "maSP": "SP000001", "soLuongTon": 10 }
  ],
  "goi": [
    { "maHD": "HD00000001", "stt": 1, "maGoi": "GD000001", "trangThai": "Đang hiệu lực", "ngayBatDau": "2026-12-05", "ngayHetHan": "2027-03-05", "soBuoiPTConLai": 12 }
  ]
}
```
**Lỗi:** Hóa đơn không tồn tại (`404`), sai chi nhánh (`403`), đã thanh toán (`THROW 50019` → `400`), hoặc hết tồn kho khi chốt trừ (`THROW 50017` / `CHECK 547` → `400`, rollback toàn bộ).

---

### `F29` — Tra cứu & Xem Chi tiết / In lại Hóa đơn
- **Endpoints:**
  - `GET /api/invoices?maHD=&sdt=&maCN=&trangThai=&tuNgay=&denNgay=&page=1&size=20`
  - `GET /api/invoices/:maHD`
- **Quyền:** `'Lễ tân'`, `'Nhân viên bán hàng'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`.
  - Ở danh sách: nếu không phải `'Quản lý cấp cao'`, tự động khóa lọc `hdcn.MaCN = req.user.maCN`.
  - Ở chi tiết `:maHD`: nếu không tìm thấy → `404`; nếu không phải `'Quản lý cấp cao'` và `hdcn.MaCN !== req.user.maCN` → `403`.

**SQL Query:**
```sql
-- Danh sách hóa đơn (bắt buộc JOIN HOA_DON_CN)
SELECT hd.MaHD, hdcn.MaCN, cn.TenCN, hd.NgayLap, hd.MaHV, hv.HoTen, hv.SDT,
       hd.MaNVLap, nv.HoTen AS TenNVLap, hd.TyLeGiamGia, hd.TongThanhToan,
       hd.HinhThucThanhToan, hd.NgayThanhToan, hd.TrangThai,
       COUNT(*) OVER() AS Total
FROM HOA_DON hd
JOIN HOA_DON_CN hdcn ON hdcn.MaHD = hd.MaHD
JOIN CHI_NHANH cn ON cn.MaCN = hdcn.MaCN
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
JOIN NHAN_VIEN nv ON nv.MaNV = hd.MaNVLap
WHERE (@MaHD IS NULL OR hd.MaHD = @MaHD)
  AND (@SDT IS NULL OR hv.SDT = @SDT)
  AND (@MaCN IS NULL OR hdcn.MaCN = @MaCN)
  AND (@TrangThai IS NULL OR hd.TrangThai = @TrangThai)
  AND (@TuNgay IS NULL OR CAST(hd.NgayLap AS DATE) >= @TuNgay)
  AND (@DenNgay IS NULL OR CAST(hd.NgayLap AS DATE) <= @DenNgay)
ORDER BY hd.NgayLap DESC
OFFSET @Offset ROWS FETCH NEXT @Size ROWS ONLY;

-- Chi tiết 2 bảng con cho GET /api/invoices/:maHD
SELECT ct.MaSP, sp.TenSP, sp.LoaiSP, ct.SoLuong, ct.DonGia,
       (ct.SoLuong * ct.DonGia) AS ThanhTien
FROM CT_HOA_DON_SP ct
JOIN SAN_PHAM sp ON sp.MaSP = ct.MaSP
WHERE ct.MaHD = @MaHD;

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
  "maHD": "HD00000001",
  "maCN": "CN01",
  "tenCN": "FitLife Hub Quận 1",
  "ngayLap": "2026-12-04T19:15:00",
  "maHV": "HV00000001",
  "hoTen": "Nguyễn Văn A",
  "sdt": "0901234567",
  "maNVLap": "NV001",
  "tenNVLap": "Trần Lễ Tân",
  "tyLeGiamGia": 0.05,
  "tongThanhToan": 5130000,
  "hinhThucThanhToan": "VNPay",
  "ngayThanhToan": "2026-12-04T19:16:10",
  "trangThai": "Đã thanh toán",
  "chiTietSanPham": [
    { "maSP": "SP000001", "tenSP": "Whey Isolate 1kg", "loaiSP": "Thực phẩm bổ sung", "soLuong": 2, "donGia": 950000, "thanhTien": 1900000 }
  ],
  "chiTietGoi": [
    { "stt": 1, "maGoi": "GD000001", "tenGoi": "PT 12 buổi", "loaiGoi": "PT 1-1", "ngayBatDau": "2026-12-05", "ngayHetHan": "2027-03-05", "soBuoiPTConLai": 12, "daSuDungSpa": false, "donGia": 3600000, "trangThai": "Đang hiệu lực" }
  ]
}
```
**Lỗi:** Không tìm thấy `MaHD` → `404`; truy vấn hóa đơn chi nhánh khác (khi không phải `QLCC`) → `403`; tham số lọc ngày/trang không hợp lệ → `400`.

---

## 4. Điểm cần đối chiếu & chốt với nhóm trước khi code `PT-01`, `POS-01`, `POS-02`

| # | Vấn đề phát hiện khi đối chiếu `PREP-01`, `QA-01`, `CORE-02` | Đề xuất xử lý khi triển khai |
| :-: | :--- | :--- |
| **1** | **Tên đường dẫn (Routes) & Key JSON giữa `PREP-01` và `QA-01`:** `PREP-01` dùng camelCase (`maHV`, `maCN`) theo quy ước JS; trong khi Postman `QA-01` dùng PascalCase (`MaHV`, `MaCN`) và path `/api/appointments`, `/api/products`, `/api/trainers/:id/schedule`. | Backend controller hỗ trợ đọc linh hoạt `req.body.maHV ?? req.body.MaHV` ở đầu vào; thống nhất đầu ra camelCase theo `PREP-01` và gắn thêm route alias (hoặc báo Xuân cập nhật Postman theo route cuối). |
| **2** | **Tên Stored Procedure thật (M2) vs Mock SP (`QA-01`):** `QA-01` dùng tên `sp_DatLichPT`, `sp_HuyLichPT`, `sp_HoanThanhBuoiPT`, `sp_LapHoaDon`, `sp_ThanhToanHoaDon`; còn `PREP-01` gọi theo tên `SP_GOI_*`, `SP_CHECKIN_*` của M2. | Kiểm tra tên SP chính thức trên sheet M2 trước khi ghép DB thật; giữ tương thích với `mock_sp_helpers.sql` lúc dev local. |
| **3** | **Đơn vị `TyLeGiamGia`:** `RB-HD-03` ở GĐ1 quy định `0 <= TyLeGiamGia <= 1.0`, trong khi Postman `QA-01` gửi `"TyLeGiamGia": 5` (tức 5%). | Cần chốt với M1/M2 kiểu cột `DECIMAL` của `TyLeGiamGia` (nếu DB lưu `0..1` mà client gửi `> 1` thì thống nhất quy đổi hoặc từ chối rõ). |
| **4** | **Giá trị `HinhThucThanhToan` & `HOA_DON.TrangThai`:** GĐ1 quy định `{'Tiền mặt', 'VNPay', 'Thẻ'}` và `N'Chờ thanh toán'`; `QA-01` test `'Chuyển khoản'` và trả `N'Chưa thanh toán'`. | Giữ đúng miền giá trị GĐ1 (`'Tiền mặt'`, `'VNPay'`, `'Thẻ'` và `'Chờ thanh toán'`, `'Đã thanh toán'`) và báo Xuân chỉnh body test Postman. |
| **5** | **Thời điểm trừ `SoBuoiPTConLai` (`F17` vs `F19`):** M3 mô tả `F19` (hoàn thành) trừ `SoBuoiPTConLai`, trong khi GĐ1 `BR_LH_01` trừ giữ chỗ ở `F17` (đặt lịch) và hoàn lại ở `F18`. | Tuân theo logic trong SP chính thức của M2 để không bị trừ 2 lần. |
| **6** | **Tên Role trong `requireRoles(...)`:** `PREP-01` viết tắt `LT`, `BH`, `QLCN`, `QLCC`; còn `CORE-02` (`roles.js`) đã chốt chuỗi đầy đủ `'Lễ tân'`, `'Nhân viên bán hàng'`, `'HLV'`, `'Quản lý chi nhánh'`, `'Quản lý cấp cao'`. | Các route `pt.routes.js`, `inventory.routes.js`, `invoice.routes.js` dùng đúng chuỗi tiếng Việt khớp `NHAN_VIEN.ChucVu` và `roles.js`. |
