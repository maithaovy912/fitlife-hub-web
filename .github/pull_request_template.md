## Mô tả ngắn
- Mã Task (trên Google Sheets): 
- Chức năng / Màn hình liên quan (`F..`, `SCR-..`): 

## Checklist tự kiểm tra trước khi nhờ Review
- [ ] API trả đúng chuẩn `{ success, data, message, latencyMs }`
- [ ] Đã dùng `HOA_DON_CN` (nếu liên quan hóa đơn/doanh thu) và Enum `'Hoàn thành'` (nếu liên quan lịch PT)
- [ ] Không chứa file `.env`, `node_modules/`, hoặc mật khẩu hardcode
- [ ] Không sửa nhầm file core hoặc thư mục phân hệ của người khác
- [ ] Đã tự chạy test thử trên máy (không crash server / không lỗi màn hình trắng)
