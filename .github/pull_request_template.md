## 1. Thông tin Task
- **Mã Task (Google Sheets):** 
- **Chức năng / Màn hình (`F..`, `SCR-..`):** 

## 2. Những gì đã làm (Changes)
- 
- 

## 3. Cách kiểm tra (How to Test)
- Endpoint / Màn hình đã test: 
- Kết quả thực tế: 

## 4. Checklist tự kiểm tra trước khi nhờ Review
- [ ] API trả đúng chuẩn `{ success, data, message, latencyMs }`
- [ ] Đã thử đúng và sai quyền qua menu, URL trực tiếp và API liên quan. Ban Giám đốc chỉ xem tổng quan và báo cáo
- [ ] Hóa đơn/doanh thu dùng `HOA_DON.MaCN`, làm tròn sau giảm giá đến hai chữ số và chặn hủy sau thanh toán
- [ ] Lịch PT dùng `Đã hoàn thành`. Kiểm tra hủy đúng 24 giờ và muộn một giây nếu sửa luồng hủy
- [ ] Không chứa file `.env`, `node_modules/`, hoặc mật khẩu hardcode
- [ ] Không sửa nhầm file core hoặc thư mục phân hệ của người khác
- [ ] Đã tự chạy test thử trên máy (không crash server / không lỗi màn hình trắng)
