# FitLife Hub — Operations Portal (Web & REST API)

Hệ thống Web nội bộ & REST API quản lý chuỗi 12 phòng tập **FitLife Hub**, kết nối trực tiếp với **Microsoft SQL Server 2019+**.

Xem [checklist tích hợp và kết quả chạy thử trên main](docs/int-01.md) trước khi bàn giao QA-02.

## 1. Tech Stack
- **Backend:** Node.js, Express, `mssql`, `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`
- **Frontend:** React (Vite), React Router, Ant Design, Axios
- **Database:** Microsoft SQL Server 2019+

## 2. Cấu trúc thư mục
```text
fitlife-hub-web/
├── .github/
│   └── pull_request_template.md   # Mẫu checklist khi mở Pull Request
├── docs/
│   └── GIT_WORKFLOW.md            # Quy tắc Git, Review chéo & SLA
├── database/                      # Script hỗ trợ / mock SP (nếu cần)
├── tests/                         # Postman Collection test toàn bộ API
├── backend/
│   └── src/
│       ├── config/                # Kết nối DB (db.js)
│       ├── middlewares/           # auth.js, latency.js, errorHandler.js
│       ├── routes/                # Tách riêng theo phân hệ
│       └── controllers/           # Tách riêng theo phân hệ
└── frontend/
    └── src/
        ├── layouts/               # AppLayout (Sidebar động theo Role)
        ├── services/              # Cấu hình Axios & gọi API
        └── pages/                 # Tách thư mục theo từng màn hình SCR-00..72
```

## 3. Hướng dẫn cài đặt & chạy local

### Bước 1: Clone repo & tạo file `.env`
```bash
git clone <URL_REPO_CUA_BAN>
cd fitlife-hub-web
```
- Copy `backend/.env.example` thành `backend/.env` và điền thông tin SQL Server của bạn.
- Khởi tạo `FitLifeHub` và đặt `JWT_SECRET` theo [hướng dẫn AUTH-01](docs/auth-01.md). Nạp dữ liệu mẫu trước khi tạo trigger.
- Copy `frontend/.env.example` thành `frontend/.env`.

### Bước 2: Chạy Backend
```bash
cd backend
npm install
npm run dev
```

### Bước 3: Chạy Frontend
```bash
cd frontend
npm install
npm run dev
```

## 4. Phân quyền và quy ước tích hợp

AUTH-01 xác thực nhân viên qua SQL Server và tài khoản Ban Giám đốc riêng qua `BGD_USERNAME`, `BGD_PASSWORD_HASH` (bcrypt) trong môi trường backend. Đăng nhập tại `/login`, chọn Đăng xuất để đổi tài khoản. Xem [API và cách kiểm thử](docs/auth-01.md).

Menu và route dùng chung [bảng quyền](frontend/src/constants/roles.js). Backend phải kiểm tra lại quyền và phạm vi dữ liệu từ phiên đã xác thực.

- Ban Giám đốc (`Quản lý cấp cao`) có `maNV = null`, `maCN = null`. Chỉ mở Tổng quan và hai màn hình báo cáo SCR-71, SCR-72. API chỉ cho phép đọc báo cáo, gồm so sánh toàn chuỗi (F31).
- Quản lý chi nhánh xem báo cáo trong chi nhánh phụ trách. Khi duyệt lương, lấy người duyệt từ phiên và từ chối yêu cầu khác chi nhánh.
- Bốn chức vụ nhân viên được tìm và xem hồ sơ hội viên. Lễ tân và quản lý chi nhánh được tạo, sửa hồ sơ và dùng kiosk. Gói GroupX còn hiệu lực được vào cổng như Gym và Yoga.
- Hóa đơn và doanh thu dùng `HOA_DON.MaCN`. Làm tròn tổng sau giảm giá đến hai chữ số thập phân. Chặn hủy hóa đơn đã thanh toán. SCR-63 chỉ tra cứu và in lại.
- Lịch PT dùng `Đã đặt`, `Đã hoàn thành`, `Hủy`. Còn ít nhất 24 giờ được hủy và hoàn một buổi. Muộn một giây phải trả lỗi, giữ lịch và số buổi.
- API trả `{ success, data, message, latencyMs }`. Xem [quy trình review](docs/GIT_WORKFLOW.md) khi mở PR.

## 5. Lưu ý cấu hình SQL Server để chạy Backend
Trước khi chạy `backend`, đảm bảo SQL Server trên máy bạn đã bật:
1. **Mixed Mode & user `sa`:** Trong SSMS, chuột phải Server → *Properties → Security* → chọn **SQL Server and Windows Authentication mode** → bật user `sa` trong *Security → Logins* và đặt mật khẩu → **Restart** Server.
2. **Mở Port `1433`:** Mở *SQL Server Configuration Manager* → *SQL Server Network Configuration* → bật **TCP/IP (Enable)** → tab *IP Addresses* mục *IPAll* đặt **TCP Port = `1433`** → **Restart** dịch vụ SQL Server.
3. Điền đúng `DB_USER=sa` và `DB_PASSWORD=...` vào file `backend/.env`.
