# FitLife Hub – Nhật ký sử dụng AI

**Môn học** · Cơ sở dữ liệu nâng cao  
**Nhóm** · 4  
**Thời gian ghi nhận** · Từ 16/12/2026 đến

## Nhật ký của nhóm

Mỗi thành viên ghi một dòng cho mỗi công việc có sử dụng AI. Có thể gộp các lượt hỏi liên tiếp nếu cùng phục vụ một mục tiêu.

| Ngày | Thành viên | Hạng mục | Công cụ AI | Mục đích và yêu cầu gửi AI | Kết quả AI trả về | Phần thành viên sử dụng, sửa hoặc loại bỏ | Cách kiểm chứng và kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16/12/2026 | Mai Thảo Vy | Đăng nhập và quản lý phiên | OpenAI Codex | Thay token demo bằng đăng nhập qua SQL Server trên khung React hiện có. | Codex viết API xác thực bằng bcrypt, cấp JWT và cập nhật giao diện đăng nhập, đăng xuất. | Đã xây dựng khung React, menu và các tuyến truy cập theo vai trò ở CORE-02. Khi triển khai đăng nhập, đã xác định các thành phần cần dùng lại và các thông tin cần có trong JWT gồm mã nhân viên, chức vụ và mã chi nhánh. | Codex thử đăng nhập với 5 vai trò và đối chiếu thông tin phiên với kết quả đăng nhập. Các thông tin đều khớp. Tài khoản HLV đăng xuất thành công trên trình duyệt. |
| 16/12/2026 | Mai Thảo Vy | Kiểm tra quyền truy cập theo vai trò | OpenAI Codex | Kiểm tra quyền tại backend, đặc biệt với tài khoản Ban Giám đốc và quản lý chi nhánh. | Codex viết mã kiểm tra quyền trên API và các ca thử truy cập đúng, sai quyền. | Đã nêu quy tắc giới hạn quyền quản lý theo chi nhánh và yêu cầu kiểm tra phương án đăng nhập Ban Giám đốc trên cấu trúc CSDL hiện có, giữ nguyên các bảng. | Codex kiểm tra trên SQL Server. HLV xem được lịch của chi nhánh mình. Quản lý CN01 bị từ chối khi xem lịch CN02. Ban Giám đốc bị từ chối khi truy cập API đặt lịch PT. |
| 17/12/2026 | Mai Thảo Vy | Phân quyền quản lý chi nhánh | OpenAI Codex | Đối chiếu quyền trong tài liệu F02 với quy định hiện tại của nhóm. | Codex chỉ ra sự khác nhau về người được cập nhật chi nhánh, sau đó triển khai kiểm tra quyền trên giao diện và API. | Đã quyết định giữ phân quyền mới của nhóm. Chỉ quản lý được xem và cập nhật chi nhánh mình phụ trách. Ban Giám đốc giữ quyền xem tổng quan và báo cáo. | Codex kiểm tra menu và URL trực tiếp. Ban Giám đốc và lễ tân nhận 403 khi mở trang chi nhánh. API từ chối quản lý CN02 truy cập CN01. |
| 17/12/2026 | Mai Thảo Vy | Cập nhật chi nhánh, tiện ích và cửa kiểm soát | OpenAI Codex | Xác định nguồn yêu cầu sửa trạng thái và đánh giá ảnh hưởng đến check-in trước khi triển khai. | Codex đối chiếu F02 với thủ tục check-in, viết biểu mẫu, API cập nhật theo giao dịch và kiểm thử SQL Server. | Đã cân nhắc tác động của việc ngừng hoạt động đến quyền vào phòng tập và chốt trạng thái chỉ đọc. Giữ các thao tác sửa thông tin vận hành, tiện ích, thêm cửa và đổi tên thiết bị. | Codex kiểm tra API từ chối sửa trạng thái, đọc lại dữ liệu trong giao dịch rồi hoàn tác thay đổi thử. Trên giao diện, quản lý lưu thành công với giá trị gốc. |
| 18/12/2026 | Mai Thảo Vy | Quản lý hồ sơ nhân viên và HLV | OpenAI Codex | Xác định phạm vi truy cập hồ sơ và cách tạo nhân viên cùng tài khoản, kỳ công tác đầu tiên. | Codex xây dựng giao diện, API phân quyền và giao dịch thêm dữ liệu vào các bảng liên quan. | Đã chọn cho nhân viên xem hồ sơ và lịch sử của mình, giao quản lý quyền thêm và sửa trong chi nhánh phụ trách. Chưa đưa chức năng khóa tài khoản vào phạm vi này. | Codex kiểm tra truy cập chéo, đối chiếu hồ sơ HLV và tài khoản mới trong giao dịch. Khi trùng tên đăng nhập, số nhân viên không tăng. |
| 18/12/2026 | Mai Thảo Vy | Lương cơ bản và đơn giá hoa hồng | OpenAI Codex | Kiểm tra tác động của thay đổi mức lương đến bảng lương đã lập trước khi quyết định quyền chỉnh sửa. | Codex đối chiếu thủ tục tính hoa hồng, lập và duyệt bảng lương, rồi bổ sung hộp thoại so sánh mức cũ và mới. | Đã chọn cho quản lý sửa mức lương của nhân viên thuộc chi nhánh, chặn tự sửa lương và yêu cầu xác nhận thay đổi. Giữ việc lập lại bảng lương chưa duyệt ở phân hệ lương. | Codex thay đổi thử cả hai mức trong giao dịch và so sánh các dòng bảng lương của HLV trước và sau. Dữ liệu bảng lương giữ nguyên. |
| 18/12/2026 | Mai Thảo Vy | Điều chuyển và lịch sử công tác | OpenAI Codex | Kết nối thủ tục điều chuyển, kiểm tra kỳ hiệu lực và trường hợp HLV còn lịch PT. | Codex gọi thủ tục của nhóm, xử lý mã lỗi và hiển thị các lịch cần giải quyết. | Đã chọn cho quản lý nơi đi xác nhận chuyển từ hôm nay, không cần duyệt ở nơi nhận. Không cho hồi tố hoặc xếp hai kỳ tương lai cùng lúc. | Codex kiểm tra ngày đóng và mở kỳ trước khi hoàn tác. Ca HLV vướng lịch trả 50043 kèm danh sách lịch và không làm thay đổi lịch sử. |
| 21/12/2026 | Mai Thảo Vy | Đối chiếu bảng lương và hoa hồng HLV | OpenAI Codex | Tiếp tục phần lương từ hồ sơ nhân sự, kiểm tra tác động khi thay đổi đơn giá và phạm vi duyệt của quản lý. | Codex nối màn hình với ba thủ tục của nhóm và bổ sung cảnh báo khi dữ liệu cần tính hoặc lập lại. | Giữ quy định Ban Giám đốc chỉ xem báo cáo. Dùng quyết định ở phần hồ sơ nhân sự về việc giữ nguyên lương đã duyệt để xác định các trường hợp cần đối chiếu. | Codex thử quản lý CN01 duyệt đúng chi nhánh, chặn yêu cầu sang CN02 và kiểm tra lại sau rollback. Dòng đã duyệt giữ nguyên khi lập lại. |
| 24/12/2026 | Mai Thảo Vy | Tích hợp các phân hệ và đối chiếu khách hiện tại | OpenAI Codex | Kiểm tra luồng từ đăng ký gói đến thanh toán, qua cổng và báo cáo. Đánh giá tác động của cách đếm lượt qua ngày. | Codex phát hiện kiosk đếm 16 trong khi báo cáo đếm 1, giải thích nguyên nhân, sửa API đọc và bổ sung kiểm thử theo phương án đã chọn. | Chốt phạm vi tích hợp và mức chỉnh giao diện. Chọn dùng chung hàm đếm của kiosk, thêm chú thích về lượt từ ngày trước và giữ nguyên dữ liệu quét cổng. | Codex đối chiếu trên SQL Server và thử giao diện bằng Chrome. Sau thay đổi hai nơi cùng đếm 15 → 16 → 15. Bộ test backend đạt 51/51. |

## Cách ghi

- **Ngày và thành viên** — Ghi ngày sử dụng theo dạng ngày/tháng/năm và tên người trực tiếp dùng AI.
- **Hạng mục** — Mô tả ngắn công việc, ví dụ “Thiết kế ERD”, “Viết trigger cập nhật hạng hội viên” hoặc “Tối ưu truy vấn doanh thu”.
- **Công cụ AI** — Ghi tên công cụ và phiên bản mô hình nếu biết.
- **Yêu cầu và kết quả** — Tóm tắt câu hỏi hoặc chỉ dẫn đã gửi. Nêu rõ AI đã giải thích, đề xuất, viết mã hay trực tiếp chạy thử phần nào.
- **Đóng góp của thành viên** — Ghi rõ phần giữ nguyên, phần tự sửa hoặc lý do bác bỏ đề xuất. Nếu chưa áp dụng, ghi “Chỉ tham khảo”.
- **Kiểm chứng** — Nêu ai đã kiểm tra, dữ liệu hoặc trường hợp thử và kết quả thực tế. Nếu chưa kiểm tra, ghi “Chưa kiểm chứng”.

Không đưa mật khẩu, token hay dữ liệu cá nhân của hội viên vào nhật ký.

## Ví dụ minh họa

Dòng dưới đây là tình huống giả định để hướng dẫn cách ghi. Xóa phần này trước khi nộp.

| Ngày | Thành viên | Hạng mục | Công cụ AI | Mục đích và yêu cầu gửi AI | Kết quả AI trả về | Phần thành viên sử dụng, sửa hoặc loại bỏ | Cách kiểm chứng và kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- |
| …/…/2026 | Thành viên A | Đếm hội viên theo chi nhánh | ChatGPT | Gợi ý truy vấn đếm hội viên theo chi nhánh, kể cả chi nhánh chưa có hội viên. | Đề xuất dùng LEFT JOIN và COUNT(*). | Giữ LEFT JOIN, đổi sang COUNT(hv.MaHV) vì COUNT(*) tính cả dòng không có hội viên khớp. | Thành viên A chạy trên SQL Server với hai chi nhánh có 0 và 2 hội viên. Sau khi sửa, truy vấn trả về 0 và 2, đúng với dữ liệu mẫu. |
