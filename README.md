# FitLife Hub — Operations Portal (Web & REST API)

Hệ thống Web nội bộ & REST API quản lý chuỗi 12 phòng tập **FitLife Hub**, kết nối trực tiếp với **Microsoft SQL Server 2019+**.

## 1. Tech Stack
- **Backend:** Node.js, Express, `mssql`, `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`
- **Frontend:** React (Vite), React Router, Ant Design, Axios
- **Database:** Microsoft SQL Server 2019+

## 2. Cấu trúc thư mục
```text
fitlife-hub-web/
├── docs/
│   └── AI Usage Log.md            # Nhật ký sử dụng AI
├── database/                      # Script tạo bảng, dữ liệu mẫu, trigger và thủ tục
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

## 3. Hướng dẫn cài đặt và chạy trên máy cá nhân

Chuẩn bị Git, Node.js kèm npm, SQL Server 2019+ và SQL Server Management Studio (SSMS). Các lệnh bên dưới dùng PowerShell trên Windows.

### Bước 1. Clone repository

```powershell
git clone https://github.com/maithaovy912/fitlife-hub-web.git
cd fitlife-hub-web
```

Nếu đã có mã nguồn, mở PowerShell tại thư mục `fitlife-hub-web` và tiếp tục từ bước 2.

### Bước 2. Cấu hình SQL Server

1. Mở **SQL Server Configuration Manager → SQL Server Services**. Kiểm tra dịch vụ SQL Server của instance cần dùng đang ở trạng thái **Running**.
2. Trong SSMS, kết nối tới instance đó bằng tài khoản có quyền quản trị. Nhấp phải tên server → **Properties → Security** và chọn **SQL Server and Windows Authentication mode** (Mixed Mode) để backend đăng nhập bằng tài khoản SQL.
3. Trong **Security → Logins**, kiểm tra tài khoản SQL dùng cho backend đã được bật và có mật khẩu. Ưu tiên tài khoản riêng có quyền đọc, ghi và thực thi các thủ tục cần thiết trên `FitLifeHub`. Nếu vừa tạo database ở bước 3, cấp quyền sau khi tạo. File mẫu dùng `sa`, hãy thay bằng tài khoản thực tế trên máy.
4. Trong **SQL Server Configuration Manager → SQL Server Network Configuration → Protocols for <instance>**, bật **TCP/IP**. Mở **TCP/IP → Properties → IP Addresses → IPAll**. Nếu dùng cổng cố định, để trống **TCP Dynamic Ports** và đặt **TCP Port** là `1433` hoặc cổng riêng của instance.
5. Sau khi đổi chế độ xác thực hoặc TCP/IP, khởi động lại dịch vụ SQL Server của instance đó. Có thể kiểm tra kết nối trong SSMS bằng tên server `localhost,1433` và **SQL Server Authentication**. Thay `1433` nếu dùng cổng khác.

### Bước 3. Khởi tạo database trong SSMS

**Chỉ thực hiện khi khởi tạo mới.** Nếu máy đã có `FitLifeHub` với dữ liệu cần giữ, bỏ qua phần chạy script và kiểm tra database bên dưới. **`create_tables.sql` có lệnh `DROP TABLE` sẽ xóa các bảng hiện có cùng dữ liệu.** Sao lưu trước khi chủ động tạo lại.

Trong SSMS, dùng tài khoản có quyền tạo database và các đối tượng SQL. Mở từng file bằng **File → Open → File**, chạy toàn bộ file bằng **F5** và kiểm tra tab **Messages**. Nếu có lỗi, xử lý trước khi chạy file tiếp theo. Các script chạy trực tiếp trong SSMS, chưa cần tạo `.env`.

| Thứ tự | File trong `database/` | Cách chạy |
| --- | --- | --- |
| 1 | [create_tables.sql](database/create_tables.sql) | Chọn `master`. Script tự tạo `FitLifeHub` nếu chưa có, chuyển sang database này và tạo bảng, khóa, ràng buộc. |
| 2 | [insert_data.sql](database/insert_data.sql) | Chọn **FitLifeHub** trên thanh công cụ của tab vừa mở. Giữ `@Scale = 1.00` để nạp đầy đủ dữ liệu mẫu. Chờ nạp xong. |
| 3 | [create_triggers.sql](database/create_triggers.sql) | Chọn **FitLifeHub**. Tạo trigger sau khi nạp dữ liệu để tránh ghi lịch sử hạng hội viên hai lần. |
| 4 | [create_sp.sql](database/create_sp.sql) | Chọn **FitLifeHub**. Tạo các hàm và stored procedure phục vụ API. |
| 5 | [create_f21_indexes.sql](database/create_f21_indexes.sql) | Chọn database FitLife Hub cần dùng. Tạo chỉ mục theo mã hội viên cho lượt vào và hóa đơn để tối ưu check-in F21. |

Kiểm tra lại database đang chọn **ở từng tab**, vì dòng `USE FitLifeHub` trong file nạp dữ liệu đang được chú thích. Không chạy `mock_sp_helpers.sql` trên database này.

Với database đã khởi tạo, có thể chạy riêng create_f21_indexes.sql để bổ sung hai chỉ mục F21. Script kiểm tra chỉ mục đã tồn tại trước khi tạo.

Mở **New Query** và chạy truy vấn chỉ đọc sau để kiểm tra.

```sql
USE FitLifeHub;
GO
SELECT DB_NAME() AS TenDB,
       (SELECT COUNT(*) FROM dbo.CHI_NHANH) AS SoChiNhanh,
       (SELECT COUNT(*) FROM dbo.HOI_VIEN) AS SoHoiVien,
       (SELECT COUNT(*) FROM sys.triggers WHERE parent_class = 1) AS SoTrigger,
       (SELECT COUNT(*) FROM sys.procedures WHERE is_ms_shipped = 0) AS SoThuTuc;
```

Với bộ dữ liệu mẫu đầy đủ, kết quả cần có `FitLifeHub`, 12 chi nhánh, khoảng 100.000 hội viên và số trigger, thủ tục đều lớn hơn 0.

### Bước 4. Cấu hình `.env` cho từng thành viên

Từ thư mục gốc của repo, tạo hai file cấu hình nếu chưa có. Các lệnh này giữ nguyên cấu hình đã có trên máy.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (-not (Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

**Backend** — Mở `backend/.env` và điền theo [file mẫu](backend/.env.example).

| Biến | Giá trị trên máy cá nhân |
| --- | --- |
| `PORT` | `5000` là cổng HTTP của backend. |
| `DB_HOST` | `localhost` nếu SQL Server chạy trên cùng máy. |
| `DB_PORT` | `1433` hoặc cổng TCP đã đặt ở bước 2. |
| `DB_USER` | Tên đăng nhập SQL Server đã kiểm tra ở bước 2. |
| `DB_PASSWORD` | Mật khẩu của tài khoản SQL trên máy. Đặt trong dấu nháy kép nếu có ký tự `#`. |
| `DB_NAME` | `FitLifeHub` |
| `JWT_SECRET` | Bắt buộc. Tạo khóa riêng bằng lệnh bên dưới và dán kết quả sau dấu `=`. |
| `BGD_USERNAME`, `BGD_PASSWORD_HASH` | Để trống cả hai nếu chưa cần đăng nhập Ban Giám đốc. Khi cần, dùng tên riêng (không trùng tài khoản nhân viên) và tạo hash bcrypt bằng lệnh PowerShell bên dưới (chạy trong `backend/` sau `npm ci`). |

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Tạo `BGD_PASSWORD_HASH` (chạy trong thư mục `backend/`):

```powershell
$secret = Read-Host 'Nhập mật khẩu demo Ban Giám đốc' -AsSecureString
try {
  $env:BGD_INPUT = [System.Net.NetworkCredential]::new('', $secret).Password
  node -e "const s=process.env.BGD_INPUT; if(!s || Buffer.byteLength(s)>72) throw Error('1–72 bytes'); console.log(require('bcryptjs').hashSync(s,10))"
} finally {
  Remove-Item Env:BGD_INPUT -ErrorAction SilentlyContinue
  Remove-Variable secret
}
```

**Frontend** — Mở `frontend/.env` và kiểm tra [địa chỉ API](frontend/.env.example).

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Nếu đổi `PORT` của backend, đổi `5000` trong URL cho khớp và giữ đuôi `/api`. Chỉ lưu thông tin kết nối SQL và khóa bí mật trong `backend/.env`. Mỗi thành viên giữ hai file `.env` trên máy riêng, chỉ commit các file `.env.example` chứa giá trị mẫu. Sau khi sửa `.env`, khởi động lại ứng dụng tương ứng.

### Bước 5. Cài đặt và chạy backend

Trong terminal thứ nhất, từ thư mục gốc của repo.

```powershell
cd backend
npm ci
npm run dev
```

Giữ terminal này mở. Truy cập [http://localhost:5000/api/health](http://localhost:5000/api/health) và kiểm tra `success: true`. Backend vẫn có thể mở cổng khi kết nối SQL thất bại. Nếu gặp lỗi, kiểm tra dịch vụ và cổng ở bước 2, tên database ở bước 3 và thông tin đăng nhập trong `backend/.env`.

### Bước 6. Cài đặt và chạy frontend

Mở **terminal thứ hai** tại thư mục gốc của repo.

```powershell
cd frontend
npm ci
npm run dev
```

Mở [http://localhost:5173/login](http://localhost:5173/login) hoặc dùng địa chỉ Vite in trong terminal nếu cổng đã thay đổi. Đăng nhập bằng tài khoản nhân viên trong dữ liệu mẫu hoặc tài khoản Ban Giám đốc đã cấu hình.

**Những lần chạy sau**, nếu database và cấu hình vẫn còn, chỉ cần bảo đảm SQL Server đang chạy và chạy `npm run dev` trong từng thư mục `backend`, `frontend`. Chạy lại `npm ci` khi có thay đổi thư viện.

## 4. Phân quyền và quy ước tích hợp

AUTH-01 xác thực nhân viên qua SQL Server và tài khoản Ban Giám đốc riêng qua `BGD_USERNAME`, `BGD_PASSWORD_HASH` (bcrypt) trong môi trường backend. Đăng nhập tại `/login` (`POST /api/auth/login`), kiểm tra phiên qua `GET /api/auth/me` (JWT HS256 hạn 8 giờ), chọn Đăng xuất để đổi tài khoản.

Tài khoản mẫu trong bộ seed để kiểm thử nhanh: `ql_nv0001` (Quản lý CN01), `hlv_nv0013` (HLV CN02), `lt_nv0253` (Lễ tân CN02), `bh_nv0373` (Bán hàng CN02), `lt_nv0262` (ngừng hoạt động, 403). Chạy bộ test tích hợp backend bằng:

```powershell
cd backend
node --test --test-concurrency=1
```

Menu và route dùng chung [bảng quyền](frontend/src/constants/roles.js). Backend phải kiểm tra lại quyền và phạm vi dữ liệu từ phiên đã xác thực.

- Ban Giám đốc (`Quản lý cấp cao`) có `maNV = null`, `maCN = null`. Chỉ mở Tổng quan và hai màn hình báo cáo SCR-71, SCR-72. API chỉ cho phép đọc báo cáo, gồm so sánh toàn chuỗi (F31).
- Quản lý chi nhánh xem báo cáo trong chi nhánh phụ trách. Khi duyệt lương, lấy người duyệt từ phiên và từ chối yêu cầu khác chi nhánh.
- Bốn chức vụ nhân viên được tìm và xem hồ sơ hội viên. Lễ tân và quản lý chi nhánh được tạo, sửa hồ sơ và dùng kiosk. Gói GroupX còn hiệu lực được vào cổng như Gym và Yoga.
- Lễ tân và quản lý chi nhánh dùng `/packages` và `/subscriptions`. Chọn hóa đơn chờ thanh toán cùng chi nhánh bằng mã hóa đơn. Gia hạn phải đúng hội viên. Thêm dòng gói xong cần thanh toán hóa đơn để kích hoạt.
- Kiosk và ô **Khách hiện tại** trên báo cáo vận hành dùng chung `FN_CHECKIN_DemKhachHienTai`. Mọi lượt chưa quét ra đều được tính, kể cả từ ngày trước. Bộ lọc thời gian áp dụng cho thống kê theo khung giờ.
- Hóa đơn và doanh thu dùng `HOA_DON.MaCN`. Làm tròn tổng sau giảm giá đến hai chữ số thập phân. Chặn hủy hóa đơn đã thanh toán. SCR-63 chỉ tra cứu và in lại.
- Lịch PT dùng `Đã đặt`, `Đã hoàn thành`, `Hủy`. Còn ít nhất 24 giờ được hủy và hoàn một buổi. Muộn một giây phải trả lỗi, giữ lịch và số buổi.
- API trả `{ success, data, message, latencyMs }`.
