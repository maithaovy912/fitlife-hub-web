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
- [ ] Đã dùng `HOA_DON_CN` (nếu liên quan hóa đơn/doanh thu) và Enum `'Hoàn thành'` (nếu liên quan lịch PT)
- [ ] Không chứa file `.env`, `node_modules/`, hoặc mật khẩu hardcode
- [ ] Không sửa nhầm file core hoặc thư mục phân hệ của người khác
- [ ] Đã tự chạy test thử trên máy (không crash server / không lỗi màn hình trắng)