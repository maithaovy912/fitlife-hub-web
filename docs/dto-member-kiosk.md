# DTO & SQL mẫu — Hội viên, Gói, Kiosk (PREP-01)

- **Người viết:** Nguyễn Thảo Minh · **Reviewer:** Lê Văn Quốc · **Nhánh:** `feat/prep-01`
- **Phạm vi:** F07, F08, F09, F10, F12, F13, F14, F15, F21, F22, F25 (+ ghi chú F11, F23, F24)
- **Căn cứ:** List Tables, List Foreign Keys, Derived Attributes, Stored Procedures .
- Tên bảng/cột lấy nguyên văn từ List Tables. Tham số SQL viết dạng `@Biến`.

---

## 0. Quy ước chung

### 0.1 Response (mọi endpoint)
```json
{ "success": true, "data": {}, "message": "", "latencyMs": 12 }
```
`latencyMs` do middleware gắn tự động; controller không tự đo.

### 0.2 Mã lỗi HTTP

| Tình huống | HTTP | `success` |
|---|---|---|
| Thành công | 200 / 201 (POST tạo mới) | true |
| Thiếu/sai dữ liệu đầu vào (validate backend) | 400 | false |
| Chưa đăng nhập / token sai | 401 | false |
| Sai quyền | 403 | false |
| Không tìm thấy | 404 | false |
| Vi phạm UNIQUE (mssql `2627`, `2601`) | 409 | false |
| Vi phạm CHECK/FK (mssql `547`) | 400 | false |
| SP báo lỗi nghiệp vụ (`THROW`/`RAISERROR`, mssql `50000`) | 400, `message` = nội dung SP | false |
| Lỗi hệ thống khác | 500 | false |
| **Kiosk bị chặn theo nghiệp vụ** (hết hạn, anti-passback...) | **200**, `success:false` | false |

### 0.3 Map lỗi trùng dữ liệu hội viên
Đọc `err.message`/`err.originalError.info.message` tìm tên constraint:

| Constraint | Thông báo trả về |
|---|---|
| `UQ_HV_CCCD` | "CCCD đã tồn tại" |
| `UQ_HV_SDT` | "Số điện thoại đã tồn tại" |
| `UX_HV_Email` | "Email đã tồn tại" |
| `UQ_GOI_TenGoi` | "Tên gói đã tồn tại" |

### 0.4 Vai trò (RBAC)
Dùng mã theo JWT của Lead (CORE-01). Tạm quy ước: `LT` (Lễ tân), `BH` (NV bán hàng), `HLV`, `QLCN`, `QLCC` (Ban Giám đốc / quản lý cấp cao).

### 0.5 Kiểu tham số mssql

| Cột | Kiểu Node |
|---|---|
| MaHV, MaGoi, MaCN, MaCua, MaNV | `sql.VarChar(10)` |
| **MaHD** | `sql.VarChar(15)` (cột là VARCHAR(15)) |
| HoTen, DiaChi, TenGoi | `sql.NVarChar(n)` |
| SDT | `sql.VarChar(10)` · CCCD `sql.VarChar(12)` · Email `sql.VarChar(100)` |
| Ngày (NgaySinh, NgayBatDau...) | `sql.Date` |
| Tiền | `sql.Decimal(15,0)` |
| Chuỗi tiếng Việt trong WHERE (`N'Đang hiệu lực'`) | `sql.NVarChar` hoặc literal `N'...'` |

### 0.6 Định dạng dữ liệu
Ngày: `"YYYY-MM-DD"`. Thời điểm: ISO 8601. Tiền: số nguyên (VNĐ). Tên field JSON dùng **camelCase** (`maHV`, `tongChiTieu12T`).

---

## 1. HỘI VIÊN

### F09 — Tìm kiếm hội viên
`GET /api/members/search?q=&page=1&size=20` · Quyền: LT, BH, QLCN, QLCC, HLV

```sql
SELECT hv.MaHV, hv.HoTen, hv.SDT, hv.Email, hv.CCCD,
       h.TenHang, hv.DiemLoyalty,
       COUNT(*) OVER() AS Total
FROM HOI_VIEN hv
JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
WHERE hv.MaHV = @q OR hv.SDT = @q OR hv.CCCD = @q
   OR hv.HoTen LIKE N'%' + @q + N'%'
ORDER BY hv.HoTen
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;
```
`@offset = (page-1)*size`. SDT/CCCD/MaHV so khớp chính xác (có UNIQUE/PK → index seek); chỉ họ tên dùng LIKE.

Output:
```json
{ "items": [ { "maHV":"HV00000001","hoTen":"Nguyễn Văn A","sdt":"0901234567",
               "email":"a@mail.com","cccd":"079200000001","tenHang":"Silver","diemLoyalty":0 } ],
  "total": 1, "page": 1, "size": 20 }
```
Lỗi: `q` rỗng → 400.

### F07 — Đăng ký hội viên mới
`POST /api/members` · Quyền: LT, QLCN, QLCC

Input:
```json
{ "hoTen":"Nguyễn Văn A", "sdt":"0901234567", "email":"a@mail.com",
  "cccd":"079200000001", "gioiTinh":"Nam", "ngaySinh":"2000-05-20", "diaChi":"Q1, TP.HCM" }
```
Validate backend (DB cũng có CHECK): SDT `^0\d{9}$` · CCCD `^\d{12}$` · GioiTinh ∈ {Nam, Nữ, Khác} · tuổi ≥ 12 tính đến hôm nay · email có thể null.

Transaction:
```sql
-- (1) sinh MaHV: 'HV' + 8 chữ số (VARCHAR(10))
SELECT 'HV' + RIGHT('00000000' + CAST(ISNULL(MAX(CAST(SUBSTRING(MaHV, 3, 8) AS INT)), 0) + 1 AS VARCHAR(8)), 8)
FROM HOI_VIEN WITH (UPDLOCK, HOLDLOCK);

-- (2) tạo hồ sơ — hạng Silver, điểm 0, chi tiêu 0, ngày đăng ký lấy DEFAULT
INSERT INTO HOI_VIEN (MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi, MaHang)
VALUES (@MaHV, @HoTen, @SDT, @Email, @CCCD, @GioiTinh, @NgaySinh, @DiaChi,
        (SELECT MaHang FROM HANG_HOI_VIEN WHERE TenHang = 'Silver'));
```
Không SELECT kiểm tra trùng trước; cứ INSERT rồi bắt lỗi 2627/2601 (mục 0.3) để tránh race.

Output (201): `{ "maHV":"HV00000001", "tenHang":"Silver", "diemLoyalty":0 }`

### F08 — Cập nhật hồ sơ
`PUT /api/members/:id` · Quyền: LT, QLCN, QLCC

Input (chỉ 3 trường): `{ "sdt":"...", "email":"...", "diaChi":"..." }`
```sql
UPDATE HOI_VIEN SET SDT = @SDT, Email = @Email, DiaChi = @DiaChi WHERE MaHV = @MaHV;
```
`@@ROWCOUNT = 0` → 404. **Từ chối** nếu body có `maHang`, `diemLoyalty`, `tongChiTieu12T` (cột dẫn xuất DA-01..03, chỉ SP/job được ghi).

### F10 — Chi tiết hồ sơ & dịch vụ
`GET /api/members/:id` · Quyền: LT, BH, HLV, QLCN, QLCC

`DANG_KY_GOI` không có MaHV → đi qua `HOA_DON.MaHV`.
```sql
-- (1) hồ sơ + hạng
SELECT hv.MaHV, hv.HoTen, hv.SDT, hv.Email, hv.CCCD, hv.GioiTinh, hv.NgaySinh, hv.DiaChi,
       hv.NgayDangKy, hv.DiemLoyalty, hv.TongChiTieu12T, hv.NgayCapNhatChiTieu, h.TenHang
FROM HOI_VIEN hv JOIN HANG_HOI_VIEN h ON h.MaHang = hv.MaHang
WHERE hv.MaHV = @MaHV;

-- (2) gói sở hữu
SELECT d.MaHD, d.STT, g.TenGoi, g.LoaiGoi, d.NgayBatDau, d.NgayHetHan,
       d.SoBuoiPTConLai, d.DaSuDungSpa, d.TrangThai
FROM DANG_KY_GOI d
JOIN HOA_DON hd ON hd.MaHD = d.MaHD
JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
WHERE hd.MaHV = @MaHV
ORDER BY d.NgayHetHan DESC;
```
Output:
```json
{ "maHV":"HV00000001","hoTen":"...","sdt":"...","email":"...","cccd":"...","gioiTinh":"Nam",
  "ngaySinh":"2000-05-20","diaChi":"...","ngayDangKy":"2026-12-03T09:00:00",
  "tenHang":"Silver","diemLoyalty":120,"tongChiTieu12T":12500000,
  "goiSoHuu":[ { "maHD":"HD0001","stt":1,"tenGoi":"Gym 6 tháng","loaiGoi":"Gym",
                 "ngayBatDau":"2026-12-01","ngayHetHan":"2027-06-01",
                 "soBuoiPTConLai":null,"daSuDungSpa":false,"trangThai":"Đang hiệu lực" } ] }
```
Query (1) rỗng → 404.

### F11 — Tích điểm & xét hạng *(không có endpoint Web)*
Cộng điểm/chi tiêu nằm trong SP thanh toán (POS, F28); xét hạng là job 01:00. Web chỉ **hiển thị** `diemLoyalty`, `tongChiTieu12T`, `tenHang` ở F10.

---

## 2. GÓI DỊCH VỤ

### F12 — CRUD danh mục gói
`GET /api/packages?loai=` (mọi role đăng nhập) · `POST`, `PUT /api/packages/:id` (chỉ **QLCC**)

```sql
-- GET
SELECT MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia
FROM GOI_DICH_VU
WHERE (@Loai IS NULL OR LoaiGoi = @Loai)
ORDER BY LoaiGoi, ThoiHan, TenGoi;

-- POST (MaGoi do server sinh: 'GD' + 6 chữ số, cùng cách sinh MaHV)
INSERT INTO GOI_DICH_VU (MaGoi, TenGoi, LoaiGoi, ThoiHan, SoBuoiPT, Gia)
VALUES (@MaGoi, @TenGoi, @LoaiGoi, @ThoiHan, @SoBuoiPT, @Gia);

-- PUT
UPDATE GOI_DICH_VU
SET TenGoi = @TenGoi, LoaiGoi = @LoaiGoi, ThoiHan = @ThoiHan, SoBuoiPT = @SoBuoiPT, Gia = @Gia
WHERE MaGoi = @MaGoi;
```
Input (POST/PUT):
```json
{ "tenGoi":"PT 12 buổi", "loaiGoi":"PT 1-1", "thoiHan":3, "soBuoiPT":12, "gia":3600000 }
```
Validate (khớp CHECK trong DB):
- `loaiGoi` ∈ {Gym, Yoga, GroupX, PT 1-1, Spa}
- `thoiHan` ∈ {3, 6, 12} hoặc null/0 (vé Spa lẻ)
- `loaiGoi = 'PT 1-1'` ⇒ `soBuoiPT > 0`; loại khác ⇒ `soBuoiPT` null hoặc 0
- `gia > 0`

Không làm DELETE (FK `DANG_KY_GOI → GOI_DICH_VU` là NO ACTION, bảng không có cột trạng thái). Đổi giá chỉ ảnh hưởng đăng ký tạo sau đó (`DANG_KY_GOI.DonGia` đã chốt).

### F15 — Tra cứu trạng thái & hạn gói
`GET /api/subscriptions?maHV=&status=&page=&size=` · Quyền: LT, BH, QLCN, QLCC

`status` ∈ `pending` | `active` | `expiring` (≤ 7 ngày) | bỏ trống = tất cả.
```sql
SELECT hd.MaHV, hv.HoTen, g.TenGoi, g.LoaiGoi, d.MaHD, d.STT,
       d.NgayBatDau, d.NgayHetHan, d.SoBuoiPTConLai, d.DaSuDungSpa, d.TrangThai,
       COUNT(*) OVER() AS Total
FROM DANG_KY_GOI d
JOIN HOA_DON hd  ON hd.MaHD = d.MaHD
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
WHERE (@MaHV IS NULL OR hd.MaHV = @MaHV)
  AND ( @Status IS NULL
     OR (@Status = 'pending'  AND d.TrangThai = N'Chờ kích hoạt')
     OR (@Status = 'active'   AND d.TrangThai = N'Đang hiệu lực'
                              AND d.NgayHetHan >= CAST(GETDATE() AS DATE))
     OR (@Status = 'expiring' AND d.TrangThai = N'Đang hiệu lực'
                              AND d.NgayHetHan BETWEEN CAST(GETDATE() AS DATE)
                                                   AND DATEADD(DAY, 7, CAST(GETDATE() AS DATE))) )
ORDER BY d.NgayHetHan
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;
```
Điều kiện `NgayHetHan >= hôm nay` ở `active` là cần thiết: chưa có job nào đổi trạng thái sang "Hết hạn".

Output: `{ "items":[ {..cột trên, camelCase..} ], "total":n, "page":1, "size":20 }`

### F13 — Đăng ký gói mới (SP04 `SP_GOI_DangKyMoi`)
`POST /api/subscriptions/activate` · Quyền: LT, QLCN, QLCC

Input: `{ "maHD":"HD0001", "maGoi":"GD000001", "ngayBatDau":"2026-12-05" }`

| SP | Kiểu |
|---|---|
| IN `@MaHD` | VARCHAR(10) *(node truyền `VarChar(15)`, xem mục 4)* |
| IN `@MaGoi` | VARCHAR(10) |
| IN `@NgayBatDau` | DATE |
| OUT `@STT` | INT |
| OUT `@NgayHetHan` | DATE |
| OUT `@DonGia` | DECIMAL(15,2) |

Output: `{ "maHD":"HD0001", "stt":2, "ngayHetHan":"2027-06-05", "donGia":3600000 }`
Lỗi nghiệp vụ (mã gói không tồn tại, ngày không hợp lệ): SP `THROW` → 400.

> SP04 chỉ tạo dòng **'Chờ kích hoạt'** và cập nhật `HOA_DON.TongThanhToan`; việc chuyển 'Đang hiệu lực' nằm trong SP thanh toán. Để test độc lập cần sẵn một `HOA_DON` trạng thái 'Chờ thanh toán'.

### F14 — Gia hạn gói (SP05 `SP_GOI_GiaHan`)
`POST /api/subscriptions/renew` · Quyền: LT, QLCN, QLCC

Input: `{ "maHV":"HV00000001", "maHD":"HD0002", "maGoi":"GD000001" }`

| SP | Kiểu |
|---|---|
| IN `@MaHV`, `@MaHD`, `@MaGoi` | VARCHAR(10) |
| OUT `@NgayBatDauMoi`, `@NgayHetHanMoi` | DATE |

Output: `{ "ngayBatDauMoi":"2027-01-01", "ngayHetHanMoi":"2027-02-01" }`
SP chạy SERIALIZABLE; nếu bị deadlock (mssql `1205`) trả 409 "Thao tác xung đột, vui lòng thử lại".

---

## 3. KIOSK CHECK-IN / CHECK-OUT

> Mục tiêu benchmark: `POST /api/kiosk/checkin` < 50 ms. Dùng **một** connection pool dùng chung; không `new ConnectionPool` mỗi request.

### F21 + F23 — Check-in (SP09 `SP_CHECKIN_QuetVao`)
`POST /api/kiosk/checkin` · Quyền: LT, QLCN

Input: `{ "maVach":"HV00000001", "maCuaVao":"CUA01" }`

| SP | Kiểu |
|---|---|
| IN `@MaVach` | NVARCHAR(50) |
| IN `@MaCuaVao` | VARCHAR(10) |
| OUT `@KetQua` | INT (1 = mở cổng, 0 = chặn) |
| OUT `@ThongBao` | NVARCHAR(255) |
| OUT `@TenHoiVien` | NVARCHAR(100) |

```js
const r = await pool.request()
  .input('MaVach',   sql.NVarChar(50), maVach)
  .input('MaCuaVao', sql.VarChar(10),  maCuaVao)
  .output('KetQua',     sql.Int)
  .output('ThongBao',   sql.NVarChar(255))
  .output('TenHoiVien', sql.NVarChar(100))
  .execute('SP_CHECKIN_QuetVao');
```
Output (HTTP 200):
```json
{ "success": true,  "data": { "ketQua":1, "tenHoiVien":"Nguyễn Văn A" }, "message": "Mời vào", "latencyMs": 18 }
{ "success": false, "data": { "ketQua":0, "tenHoiVien":null }, "message": "Quẹt trùng trong 5 phút (Anti-passback)", "latencyMs": 9 }
```
`success = (KetQua === 1)`. Anti-passback (F23) nằm trong SP09 nên không có endpoint riêng.

### F22 — Check-out (SP10 `SP_CHECKIN_QuetRa`)
`POST /api/kiosk/checkout` · Quyền: LT, QLCN

Input: `{ "maVach":"HV00000001", "maCuaRa":"CUA02" }`

| SP | Kiểu |
|---|---|
| IN `@MaVach` | NVARCHAR(50) |
| IN `@MaCuaRa` | VARCHAR(10) |
| OUT `@KetQua` | INT (1 = mở, 0 = chặn) |
| OUT `@ThoiLuongTap` | INT (phút) |

Output: `{ "success":true, "data":{ "ketQua":1, "thoiLuongTap":75 }, "message":"Tạm biệt", "latencyMs":11 }`
`@ThongBao` không có ở SP10 → backend tự gán message ("Tạm biệt" khi 1; "Không có lượt check-in đang mở" khi 0).

### F25 — Số khách đang có mặt (FN `FN_CHECKIN_DemKhachHienTai`)
`GET /api/branches/:maCN/occupancy` · Quyền: LT, QLCN, QLCC

```sql
SELECT MaCN, SoKhachHienTai, SucChuaToiDa, TyLeLapDay, CanhBao
FROM dbo.FN_CHECKIN_DemKhachHienTai(@MaCN);
```
Output: `{ "maCN":"CN01","soKhachHienTai":80,"sucChuaToiDa":100,"tyLeLapDay":80.00,"canhBao":"Bình thường" }`
`canhBao` ∈ Bình thường / Sắp đầy (≥ 85%) / Quá tải (≥ 100%). Quá tải chỉ **cảnh báo**, không chặn cổng (GĐ-11). Hàm không trả dòng → 404 "Chi nhánh không tồn tại".

### F24 — Tự chốt check-out quên quẹt *(không có endpoint Web)*
Job cuối ngày (SQL Agent), không thuộc API.

---

## 4. Điểm cần xác nhận với nhóm (không tự sửa)

| # | Vấn đề | Cách xử lý tạm |
|---|---|---|
| 1 | SP09/SP10 nhận `@MaVach` nhưng **HOI_VIEN không có cột mã vạch/thẻ** | Coi `MaVach = MaHV` (khớp UI "quét/nhập MaHV"). Cần M2 xác nhận |
| 2 | SP04/SP05 khai báo `@MaHD VARCHAR(10)`, cột `HOA_DON.MaHD` là `VARCHAR(15)` | Node truyền `VarChar(15)`; đề nghị M2 sửa SP |
| 3 | SP04 nhận `@NgayBatDau` nhưng List Tables ghi `NgayBatDau` NULL khi 'Chờ kích hoạt' | Truyền `ngayBatDau` theo hóa đơn; chờ chốt |
| 4 | SP05 dùng `DATEADD(day,1,NgayHetHanCu)`; BR_GD_04 nói bắt đầu **đúng** ngày hết hạn cũ | Theo SP; báo M2 |
| 5 | Không có job đổi 'Đang hiệu lực' → 'Hết hạn' | F15 lọc thêm `NgayHetHan >= hôm nay` |
| 6 | Trigger TG01 ghi cột `NgayThayDoi`, bảng LICH_SU_HANG_HOI_VIEN dùng `NgayDoi` | Báo M2 |
| 7 | Kiosk bị chặn theo nghiệp vụ: HTTP 200 + `success:false` | Đề xuất; Lead xác nhận để benchmark đếm đúng |
| 8 | Mã vai trò (`LT`, `BH`, `QLCN`, `QLCC`) | Theo JWT của CORE-01 |

---