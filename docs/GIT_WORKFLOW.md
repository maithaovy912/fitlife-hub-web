# Quy trình làm việc GitHub & Review chéo (FitLife Hub)

## 1. Nguyên tắc nhánh (Branching)
- **`main`**: Nhánh chính luôn chạy ổn định. **Tuyệt đối không push trực tiếp lên `main`.**
- Mỗi thành viên làm việc trên nhánh phân hệ của mình:
  - TV1 (Lead): `feat/core-hr`
  - TV2 (Hội viên & Kiosk): `feat/member-kiosk`
  - TV3 (Lịch PT & POS): `feat/pt-pos`
  - TV4 (Báo cáo & QA): `feat/reports-qa`
- Khi sửa bug sau khi ghép nhánh: tạo nhánh `fix/<mo-ta-ngan>`.

## 2. Quy tắc "Vùng an toàn" (Chống Conflict)
- Chỉ code trong thư mục phân hệ của mình (`routes/`, `controllers/`, `pages/`).
- Các file dùng chung (`package.json`, `app.js`, `db.js`, `AppLayout.jsx`, `App.jsx`) **chỉ Lead sửa** hoặc phải nhắn nhóm trước khi đụng vào.
- Tuyệt đối không commit `node_modules/` và `.env`.

## 3. Quy ước Commit
Format: `<type>(<phạm-vi>): <mô tả ngắn>`
- `feat(pos): thêm API thanh toán F28`
- `fix(kiosk): sửa lỗi trả thiếu latencyMs`
- `docs(readme): cập nhật hướng dẫn chạy`

## 4. Quy trình Review cuốn chiếu hằng ngày (QUAN TRỌNG)
**Không đợi cuối tuần mới review.** Task nào xong là mở Pull Request (PR) ngay trong ngày để các task phụ thuộc không bị tắc.

### Ma trận Review chéo
| Người tạo PR | Người Review chéo (Approve) | Người Merge cuối |
| :--- | :--- | :--- |
| TV1 (Lead) | TV4 | TV1 |
| TV4 (Báo cáo/QA) | TV1 (Lead) | TV1 |
| TV2 (Hội viên/Kiosk) | TV3 | TV1 (Lead) |
| TV3 (PT/POS) | TV2 | TV1 (Lead) |

### Thời hạn Review theo Deadline (SLA)
- **Deadline trên Google Sheets** là hạn chót mở PR và đổi trạng thái sang `Chờ Review`.
- **Task nền (`CORE-01`, `CORE-02`, `HR-01`):** Review & Merge hỏa tốc trong **15–30 phút** ngay khi có PR.
- **PR mở ban ngày (trước 17:00):** Người Review phản hồi trong vòng **tối đa 2 tiếng** kể từ lúc mở PR.
- **PR mở buổi tối (17:00 – 20:00):** Người Review phản hồi **trước 22:00 cùng ngày** (nếu mở sau 20:30 thì chốt trước **09:00 sáng hôm sau**).
- **Sửa sau Review:** Dev sửa các lỗi nhỏ trong **1 tiếng** (hoặc trước **10:00 sáng hôm sau** với ca tối) để Merge ngay vào `main`; lỗi tích hợp lớn dồn xử lý vào **2 ngày Buffer (07–08/12)**.

### Xử lý khi Task phụ thuộc chưa kịp Merge
Nếu Task B cần code của Task A (đang `Chờ Review`):
```bash
git checkout -b feat/ten-nhanh-moi origin/feat/nhanh-task-A
```
Khi Task A đã merge vào `main`, chạy `git pull origin main` để đồng bộ lại.

## 5. Quy trình mỗi ngày cho thành viên
```bash
# 1. Đầu ngày / Trước khi code: kéo code mới nhất từ main về nhánh mình
git checkout feat/nhanh-cua-ban
git pull origin main

# 2. Code xong 1 task -> Kiểm tra không lỗi -> Commit & Push
git add .
git commit -m "feat(scope): mô tả task vừa làm"
git push origin feat/nhanh-cua-ban

# 3. Lên GitHub mở Pull Request vào main, tag Người Review & cập nhật Google Sheets sang "Chờ Review"
```
