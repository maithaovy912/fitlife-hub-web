# AUTH-01 — Đăng nhập và phân quyền (F01)

## Chuẩn bị SQL Server

Dùng database `FitLifeHub`. Nếu đã có dữ liệu, kiểm tra trước khi cài. **create_tables.sql có DROP TABLE** và chỉ nên chạy khi khởi tạo mới. Với database trống, chạy các file trong `database/` theo thứ tự sau.

1. `create_tables.sql`
2. `insert_data.sql` với bộ seed đầy đủ
3. `create_triggers.sql`
4. `create_sp.sql`

Chọn đúng database FitLifeHub cho từng file. Tạo trigger sau seed để tránh ghi lịch sử hạng hai lần. Không cài `mock_sp_helpers.sql` vào DB này.

## Cấu hình local

Làm việc trong thư mục `backend`. Cài dependencies bằng `npm ci` nếu chưa có. Sao chép `.env.example` thành `.env` nếu chưa có cấu hình riêng. Đặt `DB_NAME=FitLifeHub` và thông tin SQL Authentication dùng cho máy của bạn. Tài khoản kết nối cần quyền đọc tài khoản, nhân viên, HLV, chi nhánh, lịch sử công tác và cập nhật `TAI_KHOAN.LanDangNhapCuoi`.

Tạo khóa riêng bằng lệnh sau và lưu kết quả vào `JWT_SECRET` của `backend/.env`. Backend yêu cầu có khóa khi khởi động. Đổi khóa sẽ làm mất hiệu lực các JWT cũ.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Để bật Ban Giám đốc, đặt `BGD_USERNAME` riêng, ví dụ `bgd_demo`, và `BGD_PASSWORD_HASH` là hash bcrypt. Không trùng tên đăng nhập nhân viên. Nếu tên trùng, backend ưu tiên tài khoản SQL. Để trống hai biến nếu chưa dùng. Có thể tạo hash bằng PowerShell trong thư mục backend.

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

Chỉ lưu hash trong backend. Giữ khóa ký, mật khẩu và cấu hình riêng ngoài Git và các biến `VITE_*`. Khởi động lại backend sau khi đổi cấu hình.

Chạy `npm run dev` trong backend và frontend ở hai terminal. Frontend dùng `VITE_API_URL=http://localhost:5000/api` theo mặc định. Kiểm tra `GET /api/health` trả HTTP 200, `data.dbName` khớp `DB_NAME` và `data.ok = 1`. API trả 503 nếu kết nối thất bại hoặc database đã cấu hình thiếu bảng `dbo.TAI_KHOAN`.

## API

Gửi `POST /api/auth/login` với JSON camelCase. Tên đăng nhập tối đa 50 ký tự. Mật khẩu tối đa 72 byte UTF-8.

```json
{ "tenDangNhap": "ql_nv0001", "matKhau": "<mật khẩu demo>" }
```

Ví dụ phản hồi thành công

```json
{
  "success": true,
  "data": {
    "token": "<JWT>",
    "user": {
      "maNV": "NV0001", "hoTen": "Trần Minh Tuấn",
      "chucVu": "Quản lý chi nhánh", "maCN": "CN01",
      "laHLV": false, "laQuanLy": true
    }
  },
  "message": "Đăng nhập thành công",
  "latencyMs": 200
}
```

Gửi `Authorization: Bearer <JWT>` khi gọi `GET /api/auth/me` hoặc API nghiệp vụ. `/me` trả `data.user`. Các lỗi dùng cùng cấu trúc `success, data, message, latencyMs`.

| HTTP | Ý nghĩa |
|---|---|
| 400 | Thiếu hoặc sai định dạng dữ liệu đăng nhập |
| 401 | Sai thông tin, thiếu token, phiên hết hạn hoặc không còn khớp dữ liệu |
| 403 | Tài khoản bị khóa, phân công không hợp lệ khi đăng nhập hoặc không có quyền |
| 503 | Dịch vụ xác thực hoặc database chưa sẵn sàng |

JWT HS256 có hạn 8 giờ, mang `maNV, chucVu, maCN, laHLV, laQuanLy`. Khi tải lại trang, React gọi `/me` trước khi mở các màn hình bảo vệ. Đăng xuất xóa phiên khỏi trình duyệt. Bản sao JWT đã cấp vẫn có thể dùng đến hạn nếu quyền chưa thay đổi.

## Tích hợp phân hệ

- Router gọi `verifyToken` rồi `requireRoles(...)`. Backend tra lại tài khoản và kỳ công tác tại ngày hiện tại theo giờ SQL Server. Kỳ có hiệu lực từ NgayBatDau đến hết NgayKetThuc, hoặc chưa có ngày kết thúc. Khi tài khoản bị khóa, đổi chức vụ hoặc đổi chi nhánh, phiên cũ bị từ chối.
- Đọc người thao tác và chi nhánh từ `req.user`. Controller cần kiểm tra phạm vi bản ghi, ví dụ quản lý CN01 không được duyệt lương CN02. Với HLV, đối chiếu `req.user.maNV` với HLV phụ trách.
- Ban Giám đốc mang chức vụ `Quản lý cấp cao`, hai mã đều null, cả hai cờ đều false. Middleware chỉ cho GET thông tin phiên, dashboard và các báo cáo dưới `/api/reports`. F31 chỉ cho Ban Giám đốc. `laQuanLy` chỉ biểu thị người quản lý chi nhánh.
- Backend gắn trực tiếp `routes/member.routes.js` vào `/api/members` và `routes/pt.routes.js` vào `/api/pt`. Dùng `GET /api/members/search?q=HV_TESTPT` để thử tra cứu hội viên. #7 chỉ bổ sung API hội viên.
- SCR-41 ở `/pt-bookings` và SCR-42 ở `/pt-sessions` dùng chung quyền PT của CORE-02. Lễ tân, HLV và quản lý chi nhánh có thể mở hai trang này. Router kiểm tra quyền riêng cho từng hành động.
- Collection Postman cũ dùng TenDangNhap/MatKhau và dữ liệu phẳng. Khi kiểm thử F01 hãy dùng request ở trên, lấy `data.token` và đọc `data.user.maCN`, `data.user.chucVu`.

## Kiểm thử

| Tài khoản seed | Kết quả dự kiến |
|---|---|
| ql_nv0001 | Quản lý chi nhánh CN01 |
| hlv_nv0013 | HLV CN02 |
| lt_nv0253 | Lễ tân CN02 |
| bh_nv0373 | Nhân viên bán hàng CN02 |
| lt_nv0262 | Tài khoản ngừng hoạt động, 403 |

Dùng mật khẩu demo của bộ seed. Kiểm tra F5, đăng xuất, URL trực tiếp và lối tắt từng vai trò. Ban Giám đốc chỉ thấy Tổng quan và hai trang báo cáo. Mở `/pt-bookings` bằng tài khoản này phải thấy 403.

Chạy `node --test test/auth.integration.test.js` từ backend với biến môi trường cục bộ `AUTH_TEST_PASSWORD` cho nhân viên và `AUTH_TEST_BGD_PASSWORD` cho Ban Giám đốc. Chỉ đặt hai biến này trong phiên terminal kiểm thử. Test khởi động cổng tạm, đăng nhập thật và cập nhật thời điểm đăng nhập của nhân viên. Thiếu mật khẩu kiểm thử thì ca tương ứng được đánh dấu SKIP. Cả hai router đều bắt buộc. Không dùng trên dữ liệu vận hành.

Ngày 16/12/2026, nhánh `feat/auth-01` đã cập nhật từ `main` tại `b619213` (gồm #7, #11 và #18). Cả 9 kiểm tra tích hợp với SQL Server đều đạt. Trên trình duyệt, tài khoản HLV đăng nhập thành công, tải được lịch HLV (SCR-41) và danh sách buổi PT (SCR-42), sau đó đăng xuất về trang đăng nhập.
