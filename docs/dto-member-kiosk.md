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
Output (HTTP 200):
```json
{ "success": true,  "data": { "ketQua":1, "tenHoiVien":"Nguyễn Văn A" }, "message": "Mời vào", "latencyMs": 18 }
{ "success": false, "data": { "ketQua":0, "tenHoiVien":"Nguyễn Văn A" }, "message": "Quét lại quá nhanh, vui lòng chờ đủ 5 phút", "latencyMs": 9 }
```
`success = (KetQua === 1)`. SP **tự bắt mọi lỗi** và trả `KetQua = 0` kèm `ThongBao`, nên không có exception mssql. Nếu `ThongBao` bắt đầu bằng "Lỗi hệ thống" thì backend trả HTTP 500.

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
Lớp bảo vệ cuối ở DB: unique index `UX_CI_LuotDangMo` (`CHECK_IN(MaHV) WHERE ThoiGianRa IS NULL`). Phía Web chỉ nhận `ketQua = 0` + `message` từ F21 và hiển thị đỏ.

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

Output: `{ "success":true, "data":{ "ketQua":1, "thoiLuongTap":75 }, "message":"Mời ra", "latencyMs":11 }`
Cũng tự bắt lỗi, `KetQua = 0` kèm `ThongBao`: 50220 cửa ra không hợp lệ · 50221 chưa check-in · 50222 cửa ra không thuộc chi nhánh của lượt vào · 50223 thời điểm ra không hợp lệ · 50224 không cập nhật được. Thông báo bắt đầu bằng "Lỗi hệ thống" → HTTP 500.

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