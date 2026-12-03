# DTO & SQL mẫu — Hội viên, Gói, Kiosk (PREP-01)

- **Người viết:** Nguyễn Thảo Minh · **Reviewer:** Lê Văn Quốc · **Nhánh:** `feat/prep-01`
- **Phạm vi:** F07, F08, F09, F10, F12, F13, F14, F15, F21, F22, F25 (+ ghi chú F11, F23, F24)
- **Căn cứ:** List Tables, List Foreign Keys, Derived Attributes, Stored Procedures .
- Tên bảng/cột lấy nguyên văn từ List Tables. Tham số SQL viết dạng `@Biến`.

---

## 0. Quy ước chung

### 0.1 Response (mọi endpoint)
```json
{ "success": true, "data": {}, "message": "", "latencyMs": 12 }
```
`latencyMs` do middleware gắn tự động; controller không tự đo.

### 0.2 Mã lỗi HTTP

| Tình huống | HTTP | `success` |
|---|---|---|
| Thành công | 200 / 201 (POST tạo mới) | true |
| Thiếu/sai dữ liệu đầu vào (validate backend) | 400 | false |
| Chưa đăng nhập / token sai | 401 | false |
| Sai quyền | 403 | false |
| Không tìm thấy | 404 | false |
| Vi phạm UNIQUE (mssql `2627`, `2601`) | 409 | false |
| Vi phạm CHECK/FK (mssql `547`) | 400 | false |
| SP báo lỗi nghiệp vụ (`THROW`/`RAISERROR`, mssql `50000`) | 400, `message` = nội dung SP | false |
| Lỗi hệ thống khác | 500 | false |
| **Kiosk bị chặn theo nghiệp vụ** (hết hạn, anti-passback...) | **200**, `success:false` | false |

### 0.3 Map lỗi trùng dữ liệu hội viên
Đọc `err.message`/`err.originalError.info.message` tìm tên constraint:

| Constraint | Thông báo trả về |
|---|---|
| `UQ_HV_CCCD` | "CCCD đã tồn tại" |
| `UQ_HV_SDT` | "Số điện thoại đã tồn tại" |
| `UX_HV_Email` | "Email đã tồn tại" |
| `UQ_GOI_TenGoi` | "Tên gói đã tồn tại" |

### 0.4 Vai trò (RBAC)
Dùng mã theo JWT của Lead (CORE-01). Tạm quy ước: `LT` (Lễ tân), `BH` (NV bán hàng), `HLV`, `QLCN`, `QLCC` (Ban Giám đốc / quản lý cấp cao).


