# FitLife Hub — Operations Portal (Web & REST API)

Hệ thống Web nội bộ & REST API quản lý chuỗi 12 phòng tập **FitLife Hub**, kết nối trực tiếp với **Microsoft SQL Server 2019+**.

## 1. Tech Stack
- **Backend:** Node.js, Express, `mssql`, `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`
- **Frontend:** React (Vite), TailwindCSS, Ant Design, Axios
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

## 4. Quy ước kỹ thuật bắt buộc
1. **Format API Response:** Mọi API đều trả về `{ success, data, message, latencyMs }`.
2. **Bảng `HOA_DON_CN`:** `HOA_DON` không có `MaCN`. Mọi thao tác lập hóa đơn (`F27`), trừ kho (`F28`), hủy hóa đơn (`UC-HD-05`), tra cứu (`F29`) và báo cáo doanh thu (`F30`, `F31`) bắt buộc `INSERT`/`JOIN` qua `HOA_DON_CN(MaHD, MaCN)`.
3. **Enum `LICH_HEN_PT.TrangThai`:** Chỉ dùng 3 giá trị: `'Đã đặt'`, `'Hoàn thành'`, `'Hủy'`.
4. **Quy trình làm việc:** Đọc kỹ [`docs/GIT_WORKFLOW.md`](docs/GIT_WORKFLOW.md) trước khi code.

## 5. Lưu ý cấu hình SQL Server để chạy Backend
Trước khi chạy `backend`, đảm bảo SQL Server trên máy bạn đã bật:
1. **Mixed Mode & user `sa`:** Trong SSMS, chuột phải Server → *Properties → Security* → chọn **SQL Server and Windows Authentication mode** → bật user `sa` trong *Security → Logins* và đặt mật khẩu → **Restart** Server.
2. **Mở Port `1433`:** Mở *SQL Server Configuration Manager* → *SQL Server Network Configuration* → bật **TCP/IP (Enable)** → tab *IP Addresses* mục *IPAll* đặt **TCP Port = `1433`** → **Restart** dịch vụ SQL Server.
3. Điền đúng `DB_USER=sa` và `DB_PASSWORD=...` vào file `backend/.env`.
