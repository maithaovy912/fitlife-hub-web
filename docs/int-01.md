# INT-01 · Kiểm tra tích hợp FitLife Hub

Phụ trách Mai Thảo Vy · Review Xuân · Nhánh `chore/int-01`

## Kết quả sơ bộ ngày 21/12/2026

Đã kiểm tra một bản xuất riêng từ `origin/main` tại `87abaf2` sau PR #24, dùng thư viện có sẵn trên máy và SQL Server local `FitLifeHub`. Đây là mốc trước khi ghép HR-02 và HR-03.

| Nội dung | Kết quả |
| --- | --- |
| Frontend · `npm run build` | PASS, Vite cảnh báo chunk JS lớn hơn 500 kB |
| `GET /api/health` | 200, kết nối được FitLifeHub |
| `POST /api/auth/login`, `GET /api/auth/me` | 200, quản lý CN01 |
| `GET /api/branches/CN01`, `GET /api/inventory/stock` | 200 |
| `GET /api/members/search?q=HV00000001` | 200 |

Các kiểm tra HTTP trên chỉ xác nhận phản hồi thành công. Cần kiểm tra lại dữ liệu nghiệp vụ trên commit cuối trước khi bàn giao QA-02.

## Trước khi chốt

- [ ] Ghi SHA của `origin/main` sau khi ghép các PR tính năng đã được duyệt. Kiểm tra `git status --short` trước khi đổi nhánh.
- [ ] Theo [README](../README.md), dùng hai terminal riêng cho backend và frontend. Kiểm tra lại bản hướng dẫn 6 bước sau khi ghép HR-02. Dùng DB demo riêng và lưu bản sao trước khi thử dữ liệu ghi.
- [ ] Chạy `npm ci` trong từng thư mục và `npm run build` trong frontend. Khởi động hai ứng dụng, kiểm tra health, menu, URL trực tiếp và API trên cùng commit.
- [ ] Đối chiếu các router trong `backend/src/app.js`, màn hình trong `frontend/src/App.jsx`, sidebar và `ACCESS`. Khi giải quyết conflict, kiểm tra cả API doanh thu, mật độ, bán chạy, tồn thấp và hiệu suất HLV.

## Các luồng phải chạy lại trên main sau tích hợp

| Xong | Luồng | Dữ liệu cần đối chiếu |
| --- | --- | --- |
| [ ] | Đăng nhập, tải lại trang, đăng xuất | Khớp vai trò, chi nhánh. Từ chối URL và API ngoài quyền. Ban Giám đốc chỉ xem tổng quan và báo cáo. |
| [ ] | Hội viên → mua gói → thanh toán → kiosk | Gói kích hoạt đúng hội viên, GroupX còn hạn vào được, chỉ có một lượt vào mở. Khi ra cổng, số khách giảm tương ứng. |
| [ ] | POS → kho → báo cáo | Trừ đúng tồn của chi nhánh lập hóa đơn. Không trừ lần hai. So sánh tổng tiền đã giảm giá và doanh thu theo ngày thanh toán. |
| [ ] | Hẹn PT → hoàn thành → hoa hồng | Đúng HLV, buổi hoàn thành tính một lần. Kiểm tra hủy đúng 24 giờ và thiếu một giây. |
| [ ] | Nhân sự → điều chuyển → bảng lương | Chặn sai chi nhánh, đối chiếu nơi công tác cuối tháng. Duyệt CN01 không làm đổi lương CN02. |
| [ ] | Báo cáo SCR-71 và SCR-72 | Đối chiếu doanh thu, check-in, hiệu suất và tồn với SQL. Quản lý chỉ xem chi nhánh của mình. |

## Thông tin bàn giao QA-02

Ghi commit, DB và ngày nạp mẫu, vai trò, kỳ kiểm tra, mã bản ghi thử, kết quả mong đợi và thực tế, lỗi còn lại và người xử lý. Không lưu mật khẩu hoặc token. Đồng bộ Postman với các route đã ghép, đặc biệt `/api/staff`, `/api/payroll`, và định dạng `data.token`, `data.user` khi đăng nhập. Chỉ đánh dấu hoàn thành sau khi các luồng trên chạy thành công trên bản tích hợp.
