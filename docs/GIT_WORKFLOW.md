# FitLife Hub · Quy trình Git và review chéo (14–24/12/2026)

Mỗi mã việc trong `PhanCong_Web` có một nhánh và một PR vào `main`. Người phụ trách tính năng làm cả giao diện, API, kết nối SQL Server và tự kiểm thử. Vy ghép các PR đã được duyệt. Nhóm chỉ đánh dấu **Hoàn thành** sau khi kiểm tra trên `main`.

## 1. Phân công và review chéo

Các ngày trong bảng thuộc tháng 12/2026, tính theo giờ Việt Nam. Hạn bàn giao là **20:30 ngày cuối** của từng việc. Xem cột **Phối hợp** và **Tiêu chí hoàn thành** trong `PhanCong_Web` trước khi bắt đầu.

| Phụ trách | Người review | Mã việc và thời gian thực hiện |
|---|---|---|
| Vy | Xuân | `AUTH-01` (14–15), `HR-01` (16), `HR-02` (17–18), `HR-03` (19–20), `INT-01` (21) |
| Minh | Quốc | `MEM-02` (14–15), `PKG-01` (16–17), `KIOSK-01` (18–19), `KIOSK-02` (20) |
| Quốc | Minh | `PT-02` (14–15), `PT-03` (16), `INV-01` (17), `POS-01` (18–20) |
| Xuân | Vy | `RPT-01` (14–15), `RPT-02` (16), `RPT-03` (17–18), `QA-02` (19–22) |

## 2. Tạo nhánh và phối hợp

- Với PR đang mở, tiếp tục sửa và push trên nhánh hiện tại. Với việc mới, lấy `origin/main` mới nhất và dùng tên trong cột **Nhánh Git**. Tên nhánh là `feat/<mã-việc-viết-thường>`, riêng `INT-01` dùng `chore/int-01`.
- Không push trực tiếp lên `main`. Nếu tên nhánh đã có trên máy, kiểm tra các commit cũ trước khi tiếp tục. Đặc biệt, `feat/hr-01` cũ có hai file khung đăng nhập, còn `HR-01` đợt này phụ trách chi nhánh, tiện ích và cửa kiểm soát. Phần đăng nhập thuộc `AUTH-01`.
- Vy phụ trách các file dùng chung như `app.js`, `db.js`, `App.jsx`, `AppLayout.jsx`, `roles.js` và `package.json`. Nếu cần sửa các file này, trao đổi với Vy trước để tránh xung đột.
- Minh dùng lại API hội viên từ PR #7, Quốc dùng lại API PT từ PR #6. Vy gắn hai router trong `AUTH-01`. Nếu PR phụ thuộc chưa được ghép, ghi rõ PR đang chờ, báo người phụ trách và tiếp tục phần có thể kiểm tra độc lập.
- Minh và Quốc thống nhất `MaHD`, `STT` giữa gói và POS. Xuân đối soát lại doanh thu sau khi tích hợp POS.

Ví dụ tạo nhánh mới cho `MEM-02` khi thư mục làm việc đã sạch và chưa có nhánh cùng tên.

```bash
git status
git fetch origin
git switch --no-track -c feat/mem-02 origin/main
```

## 3. Bàn giao và review hằng ngày

1. Khi bắt đầu, chuyển việc từ `Chưa làm` sang `Đang làm` trong `PhanCong_Web`. Nếu bị chặn, chọn `Đang vướng`, ghi nguyên nhân và người cần hỗ trợ.
2. Tự kiểm tra theo [mẫu PR](../.github/pull_request_template.md). Với PR tính năng, ghi cách chạy, kết quả trên SQL Server và phần còn chờ kiểm tra. Chỉ đưa vào commit các file liên quan. Không commit `.env`, mật khẩu hoặc `node_modules/`.
3. Mở PR ngay khi sẵn sàng, muộn nhất **20:30 ngày bàn giao**. Ghi mã việc, chọn người review theo bảng trên, dán link PR vào `PhanCong_Web` và chuyển sang `Chờ Review`.
4. **20:30 hằng ngày**, mỗi người cập nhật `BaoCao_HangNgay` với kết quả test, việc tiếp theo, vướng mắc, hướng xử lý và link PR hoặc video.
5. **21:00–22:00**, người review kiểm tra thay đổi và kết quả chạy. Nếu cần sửa, tác giả push lên cùng nhánh và báo review lại. Vy ghép các PR đạt yêu cầu vào `main`.
6. Sau khi ghép, người phụ trách kiểm tra lại chức năng trên `main` rồi mới chọn `Hoàn thành`. Nếu phát hiện lỗi sau merge, ghi vào báo cáo trong ngày và tạo nhánh `fix/<mo-ta-ngan>` từ `origin/main`.

Commit theo mẫu `<type>(<phạm-vi>): <mô tả ngắn>`. Ví dụ sau dùng cho lần push đầu tiên của `MEM-02`.

```bash
git add -p
git diff --cached
git commit -m "feat(mem-02): kết nối màn hình tra cứu hội viên với API"
git push -u origin feat/mem-02
```

Với file mới, dùng `git add <đường-dẫn-file>` trước bước kiểm tra `git diff --cached`.

## 4. Mốc tích hợp và bàn giao

| Ngày | Kết quả cần đạt |
|---|---|
| 14/12, 14:00 | Bắt đầu đợt mới từ `main`. Kiểm tra tình trạng các PR cũ mà công việc phụ thuộc. Các việc bắt đầu từ 15/12 trở đi tính từ 08:00 ngày bắt đầu. |
| 15/12 | Thử đăng nhập thật và gọi API từ giao diện. |
| 20/12 | Nộp các PR tính năng còn lại kèm kết quả chạy với SQL Server. |
| 21/12 | Vy chốt tính năng, build từ `main` và cập nhật hướng dẫn chạy. Cả nhóm thử các luồng liên phân hệ trên `FitLifeHub`. |
| 22/12 | Xuân chạy lại bộ kiểm thử trên `main` sau `INT-01`, ghi commit, DB và kết quả. Từng người sửa lỗi phần mình trong ngày. Cả nhóm tập demo. |
| 23/12 | Chốt bản web và quay video 5 phút, tập trung vào giao dịch, dữ liệu trong DB và số đo đã kiểm chứng. |
| 24/12 | Dự phòng sửa lỗi, quay lại nếu cần và đóng gói bản nộp. |
