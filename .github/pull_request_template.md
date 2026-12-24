## 1. Thông tin Task
- **Mã Task (Google Sheets):** 
- **Chức năng / Màn hình (`F..`, `SCR-..`):** 

- Người phụ trách và người review
- PR phụ thuộc, tình trạng merge và file dùng chung đã sửa (nếu có)

## 2. Những gì đã làm (Changes)
- 
- 

## 3. Cách kiểm tra (How to Test)
- Endpoint / Màn hình đã test: 
- Kết quả thực tế: 

Ghi commit đã thử, tên DB demo hoặc mock, vai trò và chi nhánh. Với thao tác ghi, mô tả cách đối chiếu trước và sau, dữ liệu đã rollback hoặc cần khôi phục. Không dán thông tin đăng nhập hay token.

| Ca kiểm thử | Kết quả mong đợi | Kết quả thực tế | Còn chờ |
| --- | --- | --- | --- |
| | | | |

## 4. Checklist tự kiểm tra trước khi nhờ Review
Chỉ đánh dấu mục đã kiểm tra. Ghi rõ mục không áp dụng hoặc đang chờ tích hợp.

- [ ] Frontend build thành công nếu có thay đổi giao diện
- [ ] Đã kiểm tra route hiện có sau khi đồng bộ main và ghi rõ thay đổi API để QA cập nhật Postman
- [ ] Nếu sửa lương, đã thử duyệt đúng chi nhánh, chặn duyệt chéo và kiểm tra dòng đã duyệt giữ nguyên
- [ ] Đã ghi phần cần kiểm tra lại trên main theo [checklist INT-01](https://github.com/maithaovy912/fitlife-hub-web/blob/main/docs/int-01.md)
- [ ] API trả đúng chuẩn `{ success, data, message, latencyMs }`
- [ ] Đã thử đúng và sai quyền qua menu, URL trực tiếp và API liên quan. Ban Giám đốc chỉ xem tổng quan và báo cáo
- [ ] Hóa đơn/doanh thu dùng `HOA_DON.MaCN`, làm tròn sau giảm giá đến hai chữ số và chặn hủy sau thanh toán
- [ ] Lịch PT dùng `Đã hoàn thành`. Kiểm tra hủy đúng 24 giờ và muộn một giây nếu sửa luồng hủy
- [ ] Không chứa file `.env`, `node_modules/`, hoặc mật khẩu hardcode
- [ ] Không sửa nhầm file core hoặc thư mục phân hệ của người khác
- [ ] Đã tự chạy test thử trên máy (không crash server / không lỗi màn hình trắng)
