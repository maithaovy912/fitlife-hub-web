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