# INT-01 · Kiểm tra tích hợp FitLife Hub

Mai Thảo Vy · Nhánh `chore/int-01` · Người review dự kiến là Xuân

## Phạm vi ngày 24/12/2026

Ghép `origin/main` tại `17197d1` bằng commit `79426e6`. Các kết quả dưới đây được ghi trên bản sửa INT-01 sau khi ghép, với SQL Server local `FitLifeHub`. Chưa xác minh ngày nạp dữ liệu mẫu. Kết quả trên nhánh cần được kiểm tra lại sau khi merge.

- `npm ci --offline` thành công với hai lockfile trong thư mục tạm. `npm run build` trong frontend thành công, Vite cảnh báo chunk JS khoảng 1,58 MB.
- Chạy `node --test --test-concurrency=1` trong backend với biến kiểm thử theo [AUTH-01](auth-01.md). Kết quả 51/51, không bỏ qua ca nào. Bộ test gồm cả SQL Server và mock. Test phân trang cần trên 20 hóa đơn chờ thanh toán tại CN02.
- Các phép đối chiếu liên phân hệ bên dưới chạy riêng. Các thao tác ghi thử dùng transaction và rollback. Đăng nhập thật có cập nhật lần đăng nhập cuối. Bộ đếm cấp mã hóa đơn và mã lịch có thể tăng sau rollback. Không chạy lại script tạo DB trên dữ liệu đang dùng.

## Quyền và giao diện

Chrome dùng bản build với API local, nạp phiên từ đăng nhập qua API, tải lại trang rồi đăng xuất. Kiểm tra ở chiều rộng 504 và 1.348 px. Bảng ghi các URL đại diện. Thử cả API trong bộ test backend.

| Vai trò | Số mục menu | Mở được | Bị chặn 403 |
| --- | ---: | --- | --- |
| Quản lý CN02 | 16 | Danh mục gói, báo cáo phân tích | API doanh thu CN01 |
| Lễ tân CN02 | 11 | Đăng ký gói | Báo cáo phân tích |
| HLV CN02 | 6 | Lịch PT | Danh mục gói |
| Bán hàng CN02 | 6 | Kho | Kiosk |
| Ban Giám đốc | 3 | Tổng quan và hai báo cáo | Nhân sự |

Đã dùng API giả lập trên Chrome để chủ động tạo lỗi. Khi tìm hóa đơn ở trang 2 rồi đổi mã, lỗi 503 khóa nút gửi, phản hồi chậm của lượt trước không thay lựa chọn mới. Gia hạn gửi kèm mã hội viên. Kiosk xóa kết quả cũ ngay khi quét, khóa ô nhập trong lúc chờ và từ chối cả phản hồi HTTP 200 có `success: false`.

## Đối chiếu trên SQL Server

| Luồng | Kết quả quan sát |
| --- | --- |
| Hồ sơ → hóa đơn → gói | Tra được mã mẫu có dấu gạch dưới `HV_TESTPT`. Thử GroupX G06 và SP023 trên hóa đơn `HD0000000000002` của CN02. Sau thanh toán, gói đúng hội viên và đang hiệu lực. Gia hạn riêng trên hóa đơn trang 2 `HD0000098270` tạo dòng số 2 chờ kích hoạt. |
| POS → kho → doanh thu | Giảm 12,34%, tổng thu 2.533.374 đ. Doanh thu ngày 24/12 tăng đúng số tiền đó. Tồn 102 → 101. Thanh toán lại và hủy đều bị chặn 400. Sau rollback tồn về 102 và hai hóa đơn thử không còn. |
| Cổng → SCR-71 | CN02-C1 vào và ra GroupX. Kiosk và báo cáo cùng đếm 15 → 16 → 15. Có 15 lượt từ ngày trước chưa quét ra. Kiểm tra riêng lượt còn mở trả 409, mã không tồn tại trả 404. |
| PT → hoa hồng | SP đặt lịch, hủy đúng 24 giờ hoàn một buổi. Còn 23:59:59 trả 50184. Hoàn thành lịch 80170, tính hoa hồng tháng 12 hai lần, NV0021 tăng từ 11 lên 12 buổi. |
| Điều chuyển → lương | Thử chuyển NV0253 từ CN02 sang CN01. Lập kỳ 12/2026 theo chi nhánh cuối tháng, CN01 có 41 dòng và CN02 có 39 dòng. NV0001 duyệt đúng NV0253, đối chiếu các dòng CN02 không đổi. |
| SCR-71 và SCR-72 | CN02 từ 01 đến 14/12/2026 khớp SQL với doanh thu 1.244.695.000 đ, 1.371 lượt vào và 229 buổi PT hoàn thành. Danh sách tồn thấp khớp 3 sản phẩm. API bán chạy trả 10 sản phẩm và 6 gói. |

Khi chạy đồng thời các phiên kiểm thử trên máy local đã có lượt vượt 15 giây. Thử lại riêng với cấu hình mặc định thành công. Chưa đo tải đồng thời. Ca từ chối quét được chạy riêng vì SP tự rollback khi từ chối, lồng giao dịch thử bên ngoài sẽ gây lỗi SQL 266.

## Bàn giao QA-02 sau khi merge

- [ ] Ghi SHA mới của main và ngày nạp mẫu. Dùng DB demo riêng, kiểm tra cấu hình theo [README](../README.md).
- [ ] Chạy lại bộ test và các luồng trên với dữ liệu tương ứng. Kiểm tra cả đăng nhập từ form, tải lại và đăng xuất. Đối chiếu theo mức thay đổi nếu dữ liệu mẫu khác.
- [ ] Xuân đồng bộ Postman với `data.token`, `data.user`, `/api/staff`, `/api/payroll`, `/api/packages`, `/api/subscriptions` và [mã lỗi kiosk](dto-member-kiosk.md). Dùng `maHD` khi tìm chính xác hóa đơn.
- [ ] Phân biệt số khách hiện tại với thống kê theo khung giờ. Chỉ số hiện tại dùng mọi lượt chưa quét ra. Nhóm cần quy định riêng nếu muốn xử lý lượt quên quét ra.
