# FitLife Hub — Operations Portal (Web & REST API)

Hệ thống Web nội bộ & REST API quản lý chuỗi 12 phòng tập **FitLife Hub**, kết nối trực tiếp với **Microsoft SQL Server 2019+**.

## 1. Yêu cầu

- Node.js 22 trở lên và npm. Các lệnh dưới đây đã được thử với Node.js 24 và npm 11.
- SQL Server 2019+ và SSMS để tạo cơ sở dữ liệu. Dùng một instance riêng cho dữ liệu mẫu.
- Git nếu lấy mã từ kho. Nếu nhận file ZIP, giải nén trước và mở PowerShell tại thư mục chứa README.

Ứng dụng dùng React, Vite, Ant Design và Axios. API chạy trên Express, kết nối SQL Server qua `mssql` và xác thực bằng bcrypt và JWT.

## 2. Cấu trúc thư mục

```text
fitlife-hub-web/
├── backend/
│   ├── src/
│   │   ├── app.js, server.js      # Cấu hình Express và khởi động HTTP
│   │   ├── config/, middlewares/  # Kết nối SQL, phân quyền và xử lý lỗi
│   │   ├── routes/, controllers/  # Endpoint theo phân hệ
│   │   └── services/, utils/      # Nghiệp vụ và hàm dùng chung
│   ├── test/                      # Kiểm thử API, hàm tiện ích và tích hợp SQL
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── assets/, components/, layouts/
│   │   ├── constants/, contexts/, services/, utils/
│   │   └── pages/                 # Màn hình theo phân hệ
│   ├── test/                      # Kiểm thử giỏ hàng
│   └── .env.example
├── database/                      # Tạo bảng, dữ liệu mẫu, trigger, thủ tục và chỉ mục
├── tests/                         # Postman, kịch bản demo và SQL đối soát
└── README.md
```

Mỗi ứng dụng có `package.json` và `package-lock.json` riêng. Chạy npm trong đúng thư mục.

## 3. Hướng dẫn cài đặt và chạy trên máy cá nhân

Các lệnh dùng PowerShell trên Windows. Nếu PowerShell chặn `npm.ps1`, dùng `npm.cmd` thay cho `npm` trong các lệnh bên dưới.

### Bước 1. Clone repository

```powershell
git clone https://github.com/maithaovy912/fitlife-hub-web.git
cd fitlife-hub-web
```

Nếu đã có mã nguồn, mở PowerShell tại thư mục `fitlife-hub-web` và tiếp tục từ bước 2.

### Bước 2. Cấu hình SQL Server

1. Mở **SQL Server Configuration Manager → SQL Server Services**. Kiểm tra dịch vụ SQL Server của instance cần dùng đang ở trạng thái **Running**.
2. Trong SSMS, kết nối tới instance đó bằng tài khoản có quyền quản trị. Nhấp phải tên server → **Properties → Security** và chọn **SQL Server and Windows Authentication mode** (Mixed Mode) để backend đăng nhập bằng tài khoản SQL.
3. Trong **Security → Logins**, kiểm tra tài khoản SQL dùng cho backend đã được bật và có mật khẩu. Ưu tiên tài khoản riêng có quyền đọc, ghi và thực thi các thủ tục cần thiết trên `FitLifeHub`. Sau bước 3, ánh xạ login với user trong database và cấp quyền đọc, ghi, thực thi trên schema `dbo`. Điền tên tài khoản đã cấp quyền vào `DB_USER` ở bước 4. Tránh dùng tài khoản quản trị cho ứng dụng.
4. Trong **SQL Server Configuration Manager → SQL Server Network Configuration → Protocols for <instance>**, bật **TCP/IP**. Mở **TCP/IP → Properties → IP Addresses → IPAll**. Nếu dùng cổng cố định, để trống **TCP Dynamic Ports** và đặt **TCP Port** là `1433` hoặc cổng riêng của instance.
5. Sau khi đổi chế độ xác thực hoặc TCP/IP, khởi động lại dịch vụ SQL Server của instance đó. Có thể kiểm tra kết nối trong SSMS bằng tên server `localhost,1433` và **SQL Server Authentication**. Thay `1433` nếu dùng cổng khác.

### Bước 3. Khởi tạo database trong SSMS

**Chỉ thực hiện khi khởi tạo mới.** Nếu máy đã có `FitLifeHub` với dữ liệu cần giữ, bỏ qua phần chạy script và kiểm tra database bên dưới. **`create_tables.sql` có lệnh `DROP TABLE` sẽ xóa các bảng hiện có cùng dữ liệu.** Sao lưu trước khi chủ động tạo lại.

**Nếu cần cài song song trên cùng instance**, tạo một bản sao của `create_tables.sql` và thay tên `FitLifeHub` trong cả `DB_ID`, `CREATE DATABASE` và `USE` bằng một tên mới chưa tồn tại, chẳng hạn `FitLifeHub_Demo`. Chỉ chạy bản sao ở bước 1 của bảng dưới đây. Dùng cùng tên mới cho các tab SSMS, truy vấn kiểm tra, `DB_NAME` và các lệnh `USE` khi chạy kịch bản thử. Chỉ đổi database trên thanh công cụ sẽ không thay được đích của lệnh `USE`.

Trong SSMS, dùng tài khoản có quyền tạo database và các đối tượng SQL. Mở từng file bằng **File → Open → File**, chạy toàn bộ file bằng **F5** và kiểm tra tab **Messages**. Nếu có lỗi, xử lý trước khi chạy file tiếp theo. Các script chạy trực tiếp trong SSMS, chưa cần tạo `.env`.

| Thứ tự | File trong `database/` | Cách chạy |
| --- | --- | --- |
| 1 | [create_tables.sql](database/create_tables.sql) | Chọn `master`. Script tự tạo `FitLifeHub` nếu chưa có, chuyển sang database này và tạo bảng, khóa, ràng buộc. |
| 2 | [insert_data.sql](database/insert_data.sql) | Chọn **FitLifeHub** trên thanh công cụ của tab vừa mở. Giữ `@Scale = 1.00` để nạp đầy đủ dữ liệu mẫu. Chờ nạp xong. |
| 3 | [create_triggers.sql](database/create_triggers.sql) | Chọn **FitLifeHub**. Tạo trigger sau khi nạp dữ liệu để tránh ghi lịch sử hạng hội viên hai lần. |
| 4 | [create_sp.sql](database/create_sp.sql) | Chọn **FitLifeHub**. Tạo các hàm và stored procedure phục vụ API. |
| 5 | [create_f21_indexes.sql](database/create_f21_indexes.sql) | Chọn database FitLife Hub cần dùng. Tạo chỉ mục theo mã hội viên cho lượt vào và hóa đơn để tối ưu check-in F21. |

Kiểm tra lại database đang chọn **ở từng tab**, vì script nạp dữ liệu dùng database đang chọn. Không chạy `mock_sp_helpers.sql` trên database này.

Với database đã khởi tạo, có thể chạy riêng `create_f21_indexes.sql` để bổ sung hai chỉ mục F21. Script kiểm tra chỉ mục đã tồn tại trước khi tạo.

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

Trên database mới với `@Scale = 1.00`, kết quả dự kiến là 12 chi nhánh, 100.005 hội viên (gồm 5 hội viên kiểm thử), 2 trigger và 17 thủ tục. Kiểm tra thêm bảng `KiemTra` ở cuối kết quả của `insert_data.sql`. Cả 13 dòng phải có `SoLoi = 0`.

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
| `DB_USER` | Điền tên đăng nhập SQL Server đã kiểm tra ở bước 2. Nếu bỏ trống, mã hiện tại mặc định dùng `sa`. |
| `DB_PASSWORD` | Mật khẩu của tài khoản SQL trên máy. Đặt trong dấu nháy kép nếu có ký tự `#`. |
| `DB_NAME` | `FitLifeHub` |
| `JWT_SECRET` | Bắt buộc. Tạo khóa riêng bằng lệnh bên dưới và dán kết quả sau dấu `=`. |
| `BGD_USERNAME`, `BGD_PASSWORD_HASH` | Để trống cả hai nếu chưa cần đăng nhập Ban Giám đốc. Khi cần, dùng tên riêng (không trùng tài khoản nhân viên) và tạo hash bcrypt bằng lệnh PowerShell bên dưới (chạy trong `backend/` sau `npm ci`). |

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Nếu dùng tài khoản Ban Giám đốc, chạy lệnh sau trong `backend/` sau khi cài thư viện rồi dán kết quả vào `BGD_PASSWORD_HASH`.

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

**Nếu cổng mặc định đã có ứng dụng khác sử dụng**, giữ nguyên tiến trình cũ và chọn cổng trống. Ví dụ, đặt `PORT=5088` trong `backend/.env`, đặt `VITE_API_URL=http://localhost:5088/api` trong `frontend/.env` rồi khởi động lại backend. Kiểm tra [API health](http://localhost:5088/api/health) trả `success: true` và `data.dbName` đúng tên database. Trong thư mục `frontend/`, chạy `npm run dev -- --port 5198 --strictPort`, sau đó mở [trang đăng nhập](http://localhost:5198/login). Nếu chỉ cổng frontend bị chiếm, có thể dùng luôn địa chỉ mới mà Vite in ra.

**Những lần chạy sau**, nếu database và cấu hình vẫn còn, chỉ cần bảo đảm SQL Server đang chạy và chạy `npm run dev` trong từng thư mục `backend`, `frontend`. Chạy lại `npm ci` khi có thay đổi thư viện.

## 4. Đăng nhập và phân quyền

Hệ thống xác thực nhân viên qua SQL Server và tài khoản Ban Giám đốc riêng qua `BGD_USERNAME`, `BGD_PASSWORD_HASH` (bcrypt) trong môi trường backend. Đăng nhập tại `/login` (`POST /api/auth/login`), kiểm tra phiên qua `GET /api/auth/me` (JWT HS256 hạn 8 giờ), chọn Đăng xuất để đổi tài khoản.

Tài khoản dùng với dữ liệu mẫu đầy đủ

| Tên đăng nhập | Vai trò | Kết quả dự kiến |
| --- | --- | --- |
| `ql_nv0001` | Quản lý CN01 | Vào trang quản lý |
| `hlv_nv0013` | HLV CN02 | Xem lịch PT |
| `lt_nv0253` | Lễ tân CN02 | Truy cập kiosk |
| `bh_nv0373` | Bán hàng CN02 | Truy cập POS |
| `lt_nv0262` | Ngừng hoạt động | HTTP 403 |

Mật khẩu nhân viên mẫu nằm ở biến `password` trong [collection Postman](tests/FitLifeHub.postman_collection.json). Đây là dữ liệu công khai dành riêng cho demo. Không dùng tài khoản mẫu, mật khẩu này hay dữ liệu mẫu trên hệ thống thật.

Để xem mật khẩu demo mà không cần cài Postman, chạy lệnh này từ thư mục gốc.

```powershell
node -p "require('./tests/FitLifeHub.postman_collection.json').variable.find(v => v.key === 'password').value"
```

**Kiểm tra nhanh sau cài đặt**

1. Đăng nhập bằng `ql_nv0001` và xác nhận màn hình Tổng quan hiển thị chi nhánh `CN01`.
2. Vào **Hội viên**, tìm `HV_TESTPT` và kiểm tra có dòng đúng mã.
3. Mở **Báo cáo Vận hành**, xem hai tab **Doanh thu** và **Lấp đầy**. Số liệu phụ thuộc thời điểm nạp dữ liệu và khoảng ngày được chọn.
4. Đăng xuất và kiểm tra ứng dụng quay về `/login`.

Menu và route dùng chung [bảng quyền](frontend/src/constants/roles.js). Backend phải kiểm tra lại quyền và phạm vi dữ liệu từ phiên đã xác thực.

- Ban Giám đốc (`Quản lý cấp cao`) có `maNV = null`, `maCN = null`. Chỉ mở Tổng quan và hai màn hình báo cáo SCR-71, SCR-72. API chỉ cho phép đọc báo cáo, gồm so sánh toàn chuỗi (F31).
- Quản lý chi nhánh xem báo cáo trong chi nhánh phụ trách. Khi duyệt lương, lấy người duyệt từ phiên và từ chối yêu cầu khác chi nhánh.
- Bốn chức vụ nhân viên được tìm và xem hồ sơ hội viên. Lễ tân và quản lý chi nhánh được tạo, sửa hồ sơ và dùng kiosk. Gói GroupX còn hiệu lực được vào cổng như Gym và Yoga.
- Lễ tân và quản lý chi nhánh dùng `/packages` và `/subscriptions`. Chọn hóa đơn chờ thanh toán cùng chi nhánh bằng mã hóa đơn. Gia hạn phải đúng hội viên. Thêm dòng gói xong cần thanh toán hóa đơn để kích hoạt.
- Kiosk và ô **Khách hiện tại** trên báo cáo vận hành dùng chung `FN_CHECKIN_DemKhachHienTai`. Mọi lượt chưa quét ra đều được tính, kể cả từ ngày trước. Bộ lọc thời gian áp dụng cho thống kê theo khung giờ.
- Hóa đơn và doanh thu dùng `HOA_DON.MaCN`. Làm tròn tổng sau giảm giá đến hai chữ số thập phân. Chặn hủy hóa đơn đã thanh toán. SCR-63 chỉ tra cứu và in lại.
- Lịch PT dùng `Đã đặt`, `Đã hoàn thành`, `Hủy`. Còn ít nhất 24 giờ được hủy và hoàn một buổi. Muộn một giây phải trả lỗi, giữ lịch và số buổi.
- API trả `{ success, data, message, latencyMs }`.

## 5. Kiểm thử và build

Từ thư mục gốc, sau khi đã chạy `npm ci` cho hai ứng dụng, kiểm tra các chức năng không cần SQL Server.

```powershell
Push-Location backend
npm run test:unit
Pop-Location
Push-Location frontend
npm test
npm run build
Pop-Location
```

Vite ghi bản build vào `frontend/dist/`. Dùng `npm run preview` trong `frontend/` để xem thử với API đang chạy. Khi triển khai, cần cấu hình máy chủ web chuyển đường dẫn React Router về `index.html` và đặt `VITE_API_URL` đúng trước khi build.

### Kiểm thử tích hợp

Chỉ chạy trên database demo đã nạp đầy đủ. Đăng nhập cập nhật `LanDangNhapCuoi` của tài khoản mẫu. Test nhân sự, chi nhánh và lương dùng rollback cho thay đổi nghiệp vụ. Các ca kiểm thử phụ thuộc vào kỳ lương chưa duyệt, lịch PT và hóa đơn đang chờ thanh toán.

1. `npm test` nạp ứng dụng trước khi xét điều kiện bỏ qua test, nên luôn cần `JWT_SECRET`. Trong `backend/.env`, điền `JWT_SECRET`, cấu hình SQL và `AUTH_TEST_PASSWORD` bằng mật khẩu nhân viên demo. Nếu thiếu mật khẩu này, bốn nhóm test tích hợp sẽ bị bỏ qua.
2. Để kiểm tra quyền Ban Giám đốc, đặt `BGD_USERNAME`, `BGD_PASSWORD_HASH` và cấp `AUTH_TEST_BGD_PASSWORD` tương ứng cho tiến trình test. Không lưu mật khẩu thật trong mã nguồn.
3. Trong `backend/`, chạy `npm test`. Khi cấu hình đủ cả hai loại tài khoản, bộ kiểm thử hiện có 54 ca backend (đã gồm 13 ca của `test:unit`) và 2 ca frontend chạy riêng. Kiểm tra cả số ca thất bại và số ca bị bỏ qua.

### Postman và đối soát

- Nhập [collection](tests/FitLifeHub.postman_collection.json), đặt `baseUrl` và `expectedDbName` khớp API, sau đó chạy các yêu cầu đăng nhập để lấy token. Cấu hình `bgdUsername` và `bgdPassword` cục bộ nếu thử vai trò Ban Giám đốc.
- [Kịch bản demo](tests/qa-demo.md) dùng bảng thật trên bản sao thử nghiệm. Một số yêu cầu Postman tạo, sửa hoặc xóa dữ liệu. Đọc cảnh báo trước khi chạy.
- [Hướng dẫn mock](tests/mock-sp.md) dành cho database giả lập riêng. Đối chiếu báo cáo bằng [F30–31](tests/rpt-01-doi-soat.sql), [F32](tests/rpt-02-doi-soat.sql) và [F33–35](tests/rpt-03-doi-soat.sql). Chỉnh ngày và chi nhánh cho trùng bộ lọc trên giao diện.

## 6. Quy ước mã và đóng gói

Dùng PascalCase cho component React, camelCase cho hàm và biến, UPPER_SNAKE_CASE cho hằng số dùng chung. Giữ tên trường API và tên cột SQL theo hợp đồng hiện có. Mỗi phân hệ backend dùng `*.routes.js` và `*.controller.js`. Cấu hình Prettier tại thư mục gốc áp dụng cho JS, JSX, CSS và HTML.

Bản nộp cần có hai lockfile, hai `.env.example`, mã nguồn, font kèm giấy phép, SQL, kiểm thử và tài liệu. Loại `.git/`, `.env` cá nhân, `node_modules/`, `dist/`, log và bản sao lưu database. Nếu dùng Git, kiểm tra thay đổi với `git status --short` trước khi đóng gói. `git archive HEAD` chỉ chứa nội dung đã commit.

Cấu hình mặc định phục vụ demo cục bộ. Trước khi mở dịch vụ ra mạng, giới hạn origin CORS, dùng HTTPS, cấu hình mã hóa kết nối SQL với chứng chỉ được xác thực và kiểm tra nội dung lỗi trả về từ API.
