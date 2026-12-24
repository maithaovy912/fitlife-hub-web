# DTO & SQL mẫu — Hội viên, Gói, Kiosk (PREP-01)

- **Người viết:** Minh · **Reviewer:** Quốc · **Nhánh:** `feat/prep-01`
- **Phạm vi:** F07–F15 và F21–F25 (đủ theo tiêu đề PREP-01). F11, F23, F24 **không có endpoint Web** nên chỉ ghi SQL/SP tương ứng ở tầng DB (mục 1, 3).
- **Căn cứ:** `create_tables.sql`, `create_sp_1.sql`, `create_sp_2.sql`, `test_sp_triggers_1.sql`, `test_sp_triggers_2.sql` (bộ SQL chính thức của nhóm) và `Chi tiết nhiệm vụ (Web)`.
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
| SP `THROW` lỗi nghiệp vụ (mssql `err.number` 51000–51999 cho SP04/SP05, 50xxx cho nhóm khác) | 400, `message` = `err.message`; riêng `51040` → 403, `51041` → 404 | false |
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
Middleware `requireRoles(...)` so sánh với `req.user.chucVu` trong JWT, nên dùng đúng giá trị `ChucVu`:

| Ký hiệu trong tài liệu | Giá trị `chucVu` |
|---|---|
| LT | `'Lễ tân'` |
| BH | `'Nhân viên bán hàng'` |
| HLV | `'HLV'` |
| QLCN | `'Quản lý chi nhánh'` |
| QLCC (Ban Giám đốc) | Chỉ xem dashboard và báo cáo |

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
`GET /api/members/search?q=&page=1&size=20` · Quyền: LT, BH, QLCN, HLV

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
`@offset = (page-1)*size`. API tách nhánh theo định dạng để MaHV/SDT/CCCD so khớp chính xác bằng tham số đúng kiểu (có UNIQUE/PK → index seek); chỉ họ tên dùng LIKE. `page` mặc định 1, `size` mặc định 20 và giới hạn 1–100; `q` rỗng/space-only → 400. Tổng số bản ghi được truy vấn độc lập nên vẫn chính xác khi trang vượt quá trang cuối.

Output:
```json
{ "items": [ { "maHV":"HV00000001","hoTen":"Nguyễn Văn A","sdt":"0901234567",
               "email":"a@mail.com","cccd":"079200000001","tenHang":"Silver","diemLoyalty":0 } ],
  "total": 1, "page": 1, "size": 20 }
```
Lỗi: `q` rỗng → 400.

### F07 — Đăng ký hội viên mới
`POST /api/members` · Quyền: LT, QLCN

Input:
```json
{ "hoTen":"Nguyễn Văn A", "sdt":"0901234567", "email":"a@mail.com",
  "cccd":"079200000001", "gioiTinh":"Nam", "ngaySinh":"2000-05-20", "diaChi":"Q1, TP.HCM" }
```
Validate backend (DB cũng có CHECK): SDT `^0\d{9}$` · CCCD `^\d{12}$` · GioiTinh ∈ {Nam, Nữ, Khác} · tuổi ≥ 12 tính đến hôm nay · email có thể null.

Quy tắc tuổi theo schema đang có trong repository là **đủ 12 tuổi** (`CK_HV_Du12Tuoi` trong `database/create_tables.sql`); DTO Web cũng ghi 12 tuổi. Task MEM-02 có nhắc tài liệu thiết kế CSDL quy định 15 tuổi, nhưng tài liệu đó không có trong repository. Nếu triển khai trên DB được tạo từ tài liệu khác, cần đối chiếu constraint thực tế trước khi đổi quy tắc.

Transaction:
```sql
-- (1) Khóa phạm vi, lấy số lớn nhất; ứng dụng sinh MaHV = 'HV' + số kế tiếp, đủ 8 chữ số
SELECT ISNULL(MAX(TRY_CONVERT(INT, SUBSTRING(MaHV, 3, 8))), 0) AS LastNumber
FROM HOI_VIEN WITH (UPDLOCK, HOLDLOCK);

-- (2) Không ghi các cột do DB quản lý; MaHang, DiemLoyalty,
--     TongChiTieu12T và NgayDangKy nhận DEFAULT từ schema.
INSERT INTO HOI_VIEN (MaHV, HoTen, SDT, Email, CCCD, GioiTinh, NgaySinh, DiaChi)
VALUES (@MaHV, @HoTen, @SDT, @Email, @CCCD, @GioiTinh, @NgaySinh, @DiaChi);
```
Không SELECT kiểm tra trùng trước; cứ INSERT rồi bắt lỗi 2627/2601 (mục 0.3) để tránh race.

Hạng và điểm trong response được đọc lại từ bản ghi đã tạo, không hard-code giá trị mặc định.
Output (201): `{ "maHV":"HV00000001", "tenHang":"Silver", "diemLoyalty":0 }`

### F08 — Cập nhật hồ sơ
`PUT /api/members/:id` · Quyền: LT, QLCN

Input (chỉ 3 trường): `{ "sdt":"...", "email":"...", "diaChi":"..." }`
```sql
UPDATE HOI_VIEN SET SDT = @SDT, Email = @Email, DiaChi = @DiaChi WHERE MaHV = @MaHV;
```
`@@ROWCOUNT = 0` → 404. **Từ chối** nếu body có `maHang`, `diemLoyalty`, `tongChiTieu12T` (cột dẫn xuất DA-01..03, chỉ SP/job được ghi).
Chỉ chấp nhận `sdt`, `email`, `diaChi`; mọi trường khác đều bị từ chối. Email/SĐT trùng được phát hiện từ UNIQUE constraint/index của DB và trả 409.

### F10 — Chi tiết hồ sơ & dịch vụ
`GET /api/members/:id` · Quyền: LT, BH, HLV, QLCN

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

### F11 — Tích điểm Loyalty & xét hạng *(tầng DB, không có endpoint Web)*
Web chỉ **hiển thị** `diemLoyalty`, `tongChiTieu12T`, `tenHang` ở F10. Hai phần chạy trong DB:

**(a) Cộng điểm khi thanh toán — trigger TG02 trên `HOA_DON`.** Khi một hóa đơn chuyển sang 'Đã thanh toán' (do `SP_HOADON_ThanhToanTruKho`), trigger cộng `DiemLoyalty += FLOOR(TongThanhToan / 100000)` (làm tròn **từng hóa đơn**), `TongChiTieu12T += TongThanhToan`, cập nhật `NgayCapNhatChiTieu`. Không cộng khi sửa các cột khác, khi gán lại cùng trạng thái, hay khi hủy (theo `test_sp_triggers_2.sql`, nhóm TG02).

**(b) Xét hạng — `dbo.SP_JOB_XetHangHoiVien`** (SQL Agent Job 01:00).

| SP | Kiểu |
|---|---|
| IN `@MaHV` | VARCHAR(10) = NULL (NULL = mọi hội viên, xử lý theo lô 500) |
| OUT `@SoHoiVienCapNhat` | INT |
| OUT `@SoHoiVienChuyenHang` | INT |

Truy vấn lõi của SP: chi tiêu = tổng `TongThanhToan` của hóa đơn 'Đã thanh toán' trong 365 ngày gần nhất; hạng = dòng `HANG_HOI_VIEN` thỏa `Tien >= NCTToiThieu AND (NCTToiDa IS NULL OR Tien <= NCTToiDa)`, ưu tiên Gold khi trùng biên (đúng 15 triệu và 35 triệu → Gold). Ghi lại `TongChiTieu12T`, `NgayCapNhatChiTieu`, `MaHang`; đổi hạng thì trigger TG01 ghi `LICH_SU_HANG_HOI_VIEN`. Lỗi `51003` nếu bộ ngưỡng không bao phủ số chi tiêu.
Chạy thử: `EXEC dbo.SP_JOB_XetHangHoiVien @MaHV = 'HV001';`

---

## 2. GÓI DỊCH VỤ

### F12 — CRUD danh mục gói
`GET /api/packages?loaiGoi=` (LT, QLCN) · `POST`, `PUT /api/packages/:id` (chỉ **QLCN**)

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
`GOI_DICH_VU` không có cột trạng thái bán, nên GET trả các gói hiện có trong danh mục và chỉ lọc theo `loaiGoi`.

### F15 — Tra cứu trạng thái & hạn gói
`GET /api/subscriptions?maHV=&trangThai=&sapHetHan=&page=&size=` · Quyền: LT, QLCN

`trangThai` ∈ `Chờ kích hoạt` | `Đang hiệu lực` | `Sắp hết hạn`; bỏ trống = tất cả.
`sapHetHan=true` lọc gói đang hiệu lực, hết hạn trong hôm nay đến 7 ngày tới. `page` mặc định 1, `size` mặc định 20, tối đa 100.
```sql
SELECT hd.MaHV, hv.HoTen, g.TenGoi, g.LoaiGoi, d.MaHD, d.STT,
       d.NgayBatDau, d.NgayHetHan, d.SoBuoiPTConLai, d.DaSuDungSpa, d.TrangThai
FROM DANG_KY_GOI d
JOIN HOA_DON hd  ON hd.MaHD = d.MaHD
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
WHERE (@MaHV IS NULL OR hd.MaHV = @MaHV)
  AND (@TrangThai IS NULL
     OR (@TrangThai = N'Chờ kích hoạt' AND d.TrangThai = N'Chờ kích hoạt')
     OR (@TrangThai = N'Đang hiệu lực' AND d.TrangThai = N'Đang hiệu lực'
         AND d.NgayHetHan >= CONVERT(date, GETDATE()))
     OR (@TrangThai = N'Sắp hết hạn' AND d.TrangThai = N'Đang hiệu lực'
         AND d.NgayHetHan BETWEEN CONVERT(date, GETDATE())
                              AND DATEADD(DAY, 7, CONVERT(date, GETDATE()))))
  AND (COALESCE(@SapHetHan, 0) = 0 OR (d.TrangThai = N'Đang hiệu lực'
     AND d.NgayHetHan BETWEEN CONVERT(date, GETDATE())
                          AND DATEADD(DAY, 7, CONVERT(date, GETDATE()))))
ORDER BY d.NgayHetHan
OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY;

-- COUNT riêng, dùng cùng JOIN và WHERE để trả phân trang
SELECT COUNT(*) AS Total
FROM DANG_KY_GOI d
JOIN HOA_DON hd  ON hd.MaHD = d.MaHD
JOIN HOI_VIEN hv ON hv.MaHV = hd.MaHV
JOIN GOI_DICH_VU g ON g.MaGoi = d.MaGoi
WHERE (@MaHV IS NULL OR hd.MaHV = @MaHV)
  AND (@TrangThai IS NULL
     OR (@TrangThai = N'Chờ kích hoạt' AND d.TrangThai = N'Chờ kích hoạt')
     OR (@TrangThai = N'Đang hiệu lực' AND d.TrangThai = N'Đang hiệu lực'
         AND d.NgayHetHan >= CONVERT(date, GETDATE()))
     OR (@TrangThai = N'Sắp hết hạn' AND d.TrangThai = N'Đang hiệu lực'
         AND d.NgayHetHan BETWEEN CONVERT(date, GETDATE())
                              AND DATEADD(DAY, 7, CONVERT(date, GETDATE()))))
  AND (COALESCE(@SapHetHan, 0) = 0 OR (d.TrangThai = N'Đang hiệu lực'
     AND d.NgayHetHan BETWEEN CONVERT(date, GETDATE())
                          AND DATEADD(DAY, 7, CONVERT(date, GETDATE()))));
```
Điều kiện `NgayHetHan >= hôm nay` ở `active` là cần thiết: chưa có job nào đổi trạng thái sang "Hết hạn".

Output: `{ "items":[ {..cột trên, camelCase..} ], "total":n, "page":1, "size":20 }`

### F13 — Thêm gói vào hóa đơn (`dbo.SP_GOI_ThemVaoHoaDon`)
`POST /api/subscriptions/activate` · Quyền: Lễ tân, Quản lý chi nhánh

Input: `{ "maHD":"HD0000000000001", "maGoi":"G101" }`

| SP | Kiểu |
|---|---|
| IN `@MaHD` | VARCHAR(15) |
| IN `@MaGoi` | VARCHAR(10) |
| OUT `@STT` | SMALLINT |
| OUT `@DonGia` | DECIMAL(15,0) |

```js
const r = await pool.request()
  .input('MaHD',  sql.VarChar(15), maHD)
  .input('MaGoi', sql.VarChar(10), maGoi)
  .output('STT',    sql.SmallInt)
  .output('DonGia', sql.Decimal(15, 0))
  .execute('dbo.SP_GOI_ThemVaoHoaDon');
```
Output (201): `{ "maHD":"HD0000000000001", "stt":2, "donGia":1500000 }`

Lỗi (SP `THROW`):
| `err.number` | Ý nghĩa | HTTP |
|---|---|---|
| 51004 | Hóa đơn không tồn tại hoặc không còn 'Chờ thanh toán' | 400 |
| 51040 | Người lập hóa đơn không có quyền bán gói (chỉ Lễ tân, QL chi nhánh) | 403 |
| 51041 | Mã gói không tồn tại | 404 |

> SP chỉ thêm dòng **'Chờ kích hoạt'** (chưa có ngày) và cập nhật `HOA_DON.TongThanhToan`. Việc kích hoạt và tính ngày nằm trong `SP_GOI_KichHoat`, được gọi bởi `SP_HOADON_ThanhToanTruKho`. Vì thế tên route `/activate` dễ gây hiểu nhầm; giữ nguyên để khớp Postman, và ghi rõ trong mô tả endpoint. Để test cần sẵn một `HOA_DON` trạng thái 'Chờ thanh toán' (do Lễ tân lập).

### F14 — Gia hạn gói (`dbo.SP_GOI_GiaHan`)
`POST /api/subscriptions/renew` · Quyền: Lễ tân, Quản lý chi nhánh

Input: `{ "maHV":"HV001", "maHD":"HD0000000000002", "maGoi":"G101" }`

| SP | Kiểu |
|---|---|
| IN `@MaHV` | VARCHAR(10) |
| IN `@MaHD` | VARCHAR(15) |
| IN `@MaGoi` | VARCHAR(10) |
| OUT `@STT` | SMALLINT |
| OUT `@DonGia` | DECIMAL(15,0) |

Output (201): `{ "maHD":"...", "stt":3, "donGia":1500000 }`

Lỗi: `51005` (hóa đơn không thuộc hội viên hoặc đã đóng) → 400; `51050` (chỉ gia hạn được gói có thời hạn, không phải Spa) → 400; cộng thêm các lỗi 51004/51040/51041 của SP04 (SP05 gọi SP04 bên trong).
Ngày bắt đầu/hết hạn **không trả ở bước này**: `SP_GOI_KichHoat` tính khi thanh toán, nối tiếp từ ngày hết hạn lớn nhất của gói cùng loại còn hiệu lực + 1 ngày.

---

## 3. KIOSK CHECK-IN / CHECK-OUT

> Mục tiêu benchmark: `POST /api/kiosk/checkin` < 50 ms. Dùng **một** connection pool dùng chung; không `new ConnectionPool` mỗi request.

### F21 + F23 — Check-in (`dbo.SP_CHECKIN_QuetVao`)
`POST /api/kiosk/checkin` · Quyền: Lễ tân, Quản lý chi nhánh

Input: `{ "maHV":"HV001", "maCuaVao":"CUA01", "loaiVao":"Gym" }`
`loaiVao` ∈ `Gym`, `Yoga`, `GroupX`, `PT 1-1`, `Spa` (hội viên chọn loại dịch vụ khi quét; sai giá trị → SP trả lỗi 50216).

| SP | Kiểu |
|---|---|
| IN `@MaHV` | VARCHAR(10) |
| IN `@MaCuaVao` | VARCHAR(10) |
| IN `@LoaiVao` | NVARCHAR(10) |
| OUT `@KetQua` | INT (1 = mở cổng, 0 = chặn) |
| OUT `@ThongBao` | NVARCHAR(255) |
| OUT `@TenHoiVien` | NVARCHAR(100) |

**Quyền vào cổng theo `loaiVao`:** `Gym` / `Yoga` / `GroupX` → có gói đúng loại 'Đang hiệu lực' hôm nay; `PT 1-1` → có lịch PT 'Đã đặt' tại chi nhánh của cửa, vào sớm tối đa 30 phút; `Spa` → có vé Spa hôm nay chưa dùng (SP đánh dấu `DaSuDungSpa = 1` trong cùng giao dịch).

```js
const r = await pool.request()
  .input('MaHV',     sql.VarChar(10),  maHV)
  .input('MaCuaVao', sql.VarChar(10),  maCuaVao)
  .input('LoaiVao',  sql.NVarChar(10), loaiVao)
  .output('KetQua',     sql.Int)
  .output('ThongBao',   sql.NVarChar(255))
  .output('TenHoiVien', sql.NVarChar(100))
  .execute('dbo.SP_CHECKIN_QuetVao');
const o = r.output;   // SP cũng trả 1 result set cùng nội dung
```
Khi SP trả `KetQua = 1`, API trả HTTP 200. Ví dụ
```json
{ "success": true, "data": { "maHV":"HV001", "maCuaVao":"CN02-C1", "tenHoiVien":"Nguyễn Văn A", "tenHang":"Silver", "gioVao":"2026-12-24T08:00:00" }, "message":"Mời vào", "latencyMs":18 }
```
Khi SP chặn lượt vào, API trả `success: false`, `data: null` và lý do trong `message`. HTTP 403 khi thiếu quyền hoặc gói phù hợp, 404 khi thiếu cửa hoặc hội viên, 409 khi còn lượt mở hoặc quét quá nhanh, 500 khi SP báo lỗi hệ thống. UI chỉ hiển thị mở cổng khi `success === true` và nếu có `data.ketQua` thì giá trị phải bằng 1.

Mã lỗi trong SP (không ném ra ngoài, chỉ để tham khảo `ThongBao`):

| Mã | Thông báo |
|---|---|
| 50210 | Không tìm thấy hội viên |
| 50211 | Cửa vào không hợp lệ hoặc chi nhánh ngừng hoạt động |
| 50212 | Hội viên đang có lượt vào chưa quét ra |
| 50213 | Quét lại quá nhanh (dưới 5 phút) |
| 50214 | Không có gói / lịch PT / vé Spa hợp lệ |
| 50215 | Vé Spa đã được sử dụng |
| 50216 | Loại dịch vụ không hợp lệ |

### F23 — Kiểm tra Anti-Passback *(trong SP check-in, không có endpoint riêng)*
Chạy trong `SP_CHECKIN_QuetVao` trước khi kiểm tra quyền:
```sql
-- (a) đang có lượt vào chưa ra  → 50212
SELECT 1 FROM CHECK_IN WHERE MaHV = @MaHV AND ThoiGianRa IS NULL;
-- (b) lượt vào gần nhất cách dưới 300 giây → 50213
SELECT TOP 1 ThoiGianVao FROM CHECK_IN WHERE MaHV = @MaHV ORDER BY ThoiGianVao DESC;
```
Lớp bảo vệ cuối ở DB: unique index `UX_CI_LuotDangMo` (`CHECK_IN(MaHV) WHERE ThoiGianRa IS NULL`). Web hiển thị lý do từ chối trong `message` của F21.

### F22 — Check-out (`dbo.SP_CHECKIN_QuetRa`)
`POST /api/kiosk/checkout` · Quyền: Lễ tân, Quản lý chi nhánh

Input: `{ "maHV":"HV001", "maCuaRa":"CUA02" }`

| SP | Kiểu |
|---|---|
| IN `@MaHV` | VARCHAR(10) |
| IN `@MaCuaRa` | VARCHAR(10) |
| OUT `@KetQua` | INT (1 = mở, 0 = chặn) |
| OUT `@ThoiLuongTap` | INT (phút; NULL khi bị chặn) |
| OUT `@ThongBao` | NVARCHAR(255) |

Output: `{ "success":true, "data":{ "maHV":"HV001", "maCuaRa":"CN02-C1", "thoiLuongTap":75 }, "message":"Mời ra", "latencyMs":11 }`
Cửa không tồn tại trả 404, sai chi nhánh trả 403, xung đột lượt ra trả 409. SP tự bắt lỗi, `KetQua = 0` kèm `ThongBao`: 50220 cửa ra không hợp lệ · 50221 chưa check-in · 50222 cửa ra không thuộc chi nhánh của lượt vào · 50223 thời điểm ra không hợp lệ · 50224 không cập nhật được. Thông báo bắt đầu bằng "Lỗi hệ thống" → HTTP 500.

### F25 — Số khách đang có mặt (`dbo.FN_CHECKIN_DemKhachHienTai`)
`GET /api/branches/:maCN/occupancy` · Quyền: Lễ tân, Quản lý chi nhánh

```sql
SELECT MaCN, SoKhachHienTai, SucChuaToiDa, TyLeLapDay, CanhBao
FROM dbo.FN_CHECKIN_DemKhachHienTai(@MaCN);   -- @MaCN VARCHAR(10); NULL = mọi chi nhánh
```
Output: `{ "maCN":"CN01","soKhachHienTai":9,"sucChuaToiDa":10,"tyLeLapDay":90.00,"canhBao":"Sắp đầy" }`

`canhBao`: `null` (dưới 90%) · `"Sắp đầy"` (≥ 90%) · `"Vượt sức chứa"` (≥ 100%). Chỉ **cảnh báo**, không chặn cổng (GĐ-11). Hàm không trả dòng (mã chi nhánh sai) → 404 "Chi nhánh không tồn tại".

### F24 — Tự chốt check-out quên quẹt *(job, không có endpoint Web)*
`dbo.SP_JOB_AutoCheckOut` (SQL Agent Job cuối ngày).

| SP | Kiểu |
|---|---|
| IN `@MaCN` | VARCHAR(10) = NULL (NULL = mọi chi nhánh) |
| OUT `@SoLuotDaDong` | INT |

Với mỗi lượt chưa ra, SP đặt `ThoiGianRa = ngày của ThoiGianVao + GioDong của chi nhánh` (nếu mốc đó đã qua), `MaCuaRa = NULL`, xử lý theo lô 500. Lượt có `ThoiGianVao` từ giờ đóng cửa trở đi được **để nguyên để đối soát** và SP ném lỗi `51130` (sau khi đã xử lý các chi nhánh khác). Chạy thử: `EXEC dbo.SP_JOB_AutoCheckOut @MaCN = 'CN01', @SoLuotDaDong = @n OUTPUT;`
Ý nghĩa với kiosk: nếu job chưa chạy, hội viên quên quẹt ra hôm trước sẽ bị chặn bởi anti-passback (50212).

---

## 4. Điểm cần xác nhận với nhóm (không tự sửa)

| # | Vấn đề | Cách xử lý tạm |
|---|---|---|
| 1 | Không có job đổi 'Đang hiệu lực' → 'Hết hạn' | F15 lọc thêm `NgayHetHan >= hôm nay` |
| 2 | Phân quyền QLCC (Ban Giám đốc) theo CORE-02 | Chỉ xem dashboard và báo cáo; không cấp quyền thao tác trên các endpoint F07–F15, F21–F25 |
| 3 | Phản hồi khi chặn lượt quét | HTTP 403/404/409 tùy nguyên nhân. Benchmark kiểm tra cả mã HTTP và `success`. |
| 4 | SP check-in/check-out nuốt mọi lỗi thành `KetQua = 0`, nên lỗi hạ tầng (mất kết nối SP, deadlock) khó phân biệt với chặn nghiệp vụ | Chỉ bắt tiền tố "Lỗi hệ thống"; báo M2 nếu cần mã lỗi riêng |
| 5 | Route `/subscriptions/activate` thực chất gọi SP thêm gói vào hóa đơn (trạng thái 'Chờ kích hoạt'), kích hoạt thật nằm trong luồng thanh toán | Giữ tên route theo Postman, ghi rõ trong mô tả |
| 6 | Gia hạn nối tiếp: `SP_GOI_KichHoat` bắt đầu từ ngày hết hạn gói cũ **+ 1 ngày**; BR_GD_04 ghi "từ ngày hết hạn của gói cũ" | Theo SP; báo nhóm xác nhận |


---

## 5. Checklist cho MEM-01 / MEM-02 / KIOSK-01

- [ ] Mọi route qua `auth` + `rbac(...)` đúng bảng quyền ở trên
- [ ] Mọi response đúng format mục 0.1; lỗi qua error handler chuẩn
- [ ] Không ghi trực tiếp các cột dẫn xuất (`MaHang`, `DiemLoyalty`, `TongChiTieu12T`, `SoBuoiPTConLai`)
- [ ] Dùng tham số (`.input`) cho mọi câu SQL, không nối chuỗi
- [ ] Kiosk dùng pool dùng chung; kiểm tra `latencyMs` thực tế
