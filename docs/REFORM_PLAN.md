# Kế hoạch cải tổ Chất lượng dữ liệu

Căn cứ: yêu cầu CT-01…08 ngày 12/11/2026 và mã repository; không dùng tài liệu hạng mục đã xóa. Đã đọc README, kiểm tra hướng dẫn repo (không có AGENTS.md) và chuỗi migration thực tế trước sửa. Giữ kiến trúc hiện có, sửa aggregate/model dùng chung trước UI.

| Nhóm | Trạng thái | Thay đổi và bằng chứng |
|---|---|---|
| CT-01 | Đã triển khai, kiểm tra đạt | Lần hoàn tất gần nhất trên đúng bản hiện hành; kiểm tra revision/engine/schema/quy tắc. Cấu hình cũ loại cả tử và mẫu, đếm riêng cần kiểm tra lại. Test PostgreSQL và số liệu live đối chiếu backup. |
| CT-02 | Đã triển khai, kiểm tra đạt | BUSINESS/TEST/UNCLASSIFIED; KPI mặc định BUSINESS. 52–60 TEST theo manifest có căn cứ, 35/39/40/50/51 giữ chưa phân loại. Script QA ghi TEST rõ ràng; không xóa dữ liệu. |
| CT-03 | Đã triển khai, kiểm tra đạt luồng chính | Không chọn đợt ngầm; bảng lỗi/CSV ngay tab Kết quả. URL A/B, phạm vi, reload/Back; v1/v2/v3 đúng đợt trên database tạm. Giữ danh mục khi refresh để không tháo hộp xử lý vừa mở. |
| CT-04 | Đã triển khai, kiểm tra đạt | Ưu tiên theo file/quy tắc/kết quả/issue thực tế. Hướng dẫn khóa và bật theo dõi từng đợt; không tự bật cũ. Loại đợt đã chốt khỏi công việc mặc định; chưa thể đối soát là phần của chưa xử lý, ngoại lệ riêng. |
| CT-05 | Đã triển khai | Tên sản phẩm/thuật ngữ thống nhất, bỏ mã menu; vận hành chọn Chi nhánh. Thương hiệu/model/snapshot và API lịch sử giữ nguyên. Bộ lọc nguồn URL cũ có nhãn và cách bỏ lọc. |
| CT-06 | Đã triển khai, kiểm tra browser | Giữ phong cách demo, ưu tiên trước KPI; sửa padding kính lúp, wrap tên dài, bỏ giới hạn cuộn lồng bảng, nhóm điều hướng phụ. Browser đo không tràn trang ở 1366×768, 1920×1080, 768×900. |
| CT-07 | Đã triển khai, kiểm tra đạt | Gợi ý cặp hoàn tất khi chưa có URL; giữ URL hợp lệ. Delta có đơn vị và điều kiện; báo cáo có bảng chọn run và tải Excel/CSV thật. Không suy issue đã sửa từ delta. |
| CT-08 | Đã triển khai, kiểm tra đạt phạm vi đã chạy | Owner FK tài khoản, không ghép tên cũ. Manager chỉ aggregate API/UI. Vai trò thực Admin/Owner/Steward/Manager; Owner RESOLVED403, Manager raw403. React duy nhất19.3.0, runtime không Invalid hook call; bỏ theo dõi16 log, giữ file trên máy. |

## An toàn và migration

- Head ban đầu0013 →0014 phân loại →0015 Owner/Manager. Không lấy số từ tài liệu cũ; không backfill Owner hoặc snapshot.
- Backup trước mỗi migration: `.backups/reform-20261112-185123/` và `.backups/reform-20261112-185628/`. Mỗi thư mục có dump, manifest, hướng dẫn restore; pg_restore đã đọc kiểm tra dump.
- Manifest liệt kê căn cứ từng ID TEST. Đối chiếu hash các cột cũ trước/sau và sau browser: không đổi. Không reset/xóa dữ liệu.
- Browser/test ghi trên database tạm; đã hủy database sau kiểm tra. Live chỉ thêm phân loại được yêu cầu và cột Owner null cho dữ liệu cũ.

## Kiểm tra và giới hạn

Backend liên quan29 pass; chạy lại4 test reform trên mã cuối đạt. Frontend87 pass; typecheck/build đạt. Browser Chromium luồng nghiệp vụ, quyền, URL/Back/reload, theme popover và ba kích thước; bằng chứng trong `frontend/test-artifacts/core-ack-reform/`. Chi tiết và những bước chưa kiểm tra ghi tại [bàn giao](REFORM_HANDOVER.md).

## Bổ sung sáu điểm UI — đã triển khai và kiểm tra (12/11/2026)

Không đổi công thức KPI, API, quyền, schema hoặc dữ liệu QA. Đã đọc lại thành phần Dashboard/Kết quả dùng chung trước sửa, chụp ảnh trước/sau trên cùng dữ liệu chỉ đọc.

| Điểm | Trạng thái | Bằng chứng thực chạy |
|---|---|---|
| 1. Đơn vị biểu đồ | Đạt | “Tình trạng kiểm tra của các đợt”; số và bảng tương đương đều có đơn vị đợt, ảnh1366/768. |
| 2. Nhóm xử lý chồng lấp | Đạt | TEST:6 vấn đề còn mở, trong đó6 chưa thể đối soát;3 ngoại lệ riêng. Đối chiếu API, không cộng thành12/15. |
| 3. Ngôn ngữ nghiệp vụ | Đã sửa | Bỏ câu lấy tổng từ API; thay từ kỹ thuật trong nội dung vận hành, thu gọn giải thích số bản ghi. Giữ cảnh báo cấu hình/quy tắc, phạm vi KPI và bằng chứng đối soát. |
| 4. Chốt đợt | Đạt | Tab và nút thống nhất Chốt đợt/Xem điều kiện chốt đợt; URL `tab=acceptance` giữ nguyên, Back/reload đạt. |
| 5. Kết quả sạch/có lỗi | Đạt | Tóm tắt run/phiên bản/số liệu đứng trước lỗi. QA39/run84=3/0/0, bộ lọc gập, tải Excel thật. QA45/run95=12/1/1, lọc không khớp vẫn ghi lần kiểm tra có vi phạm. Đợt5 chưa kiểm tra không hiển thị sạch. |
| 6. Dashboard rỗng | Đạt | Nghiệp vụ rỗng và bộ lọc không khớp có thông điệp/hành động riêng; giữ bộ lọc, ẩn KPI/so sánh/bản đồ/biểu đồ rỗng. Xóa lọc giữ TEST, Back/reload đạt. |

Frontend87/87 test; typecheck/build đạt, còn cảnh báo bundle500kB. Chromium6 nhóm/14 ảnh sau sửa,1366×768 và768×768, không tràn ngang hoặc runtime exception; không gửi lệnh ghi nghiệp vụ, đối chiếu database không đổi. Tài khoản admin thực qua phiên thử riêng đã xóa. Không chạy lại backend/ma trận vai trò trong lượt chỉ sửa UI này; Firefox/Safari/screen reader: Chưa kiểm tra. Bằng chứng `frontend/test-artifacts/demo-ui-reform-polish-{before,after}/`; xem bước/ảnh tại [bàn giao](REFORM_HANDOVER.md).

## Kỳ tiếp nhận trong lọc nâng cao — đã triển khai và kiểm tra (12/11/2026)

- Sửa tại `ScopeFilters` dùng chung trong `OperationalScope.tsx`: chuyển kỳ khỏi hàng lọc chính vào `Lọc nâng cao` thu gọn mặc định. Không thêm cấp quản lý; kỳ vẫn thuộc đợt.
- Nhãn `Kỳ tiếp nhận`; chip bên ngoài vùng gập có nút bỏ riêng chỉ xóa `period`, giữ các bộ lọc khác. URL vẫn dùng `period`, gồm giá trị cũ/`__none__`; Xóa bộ lọc xóa cả kỳ. Thu gọn mặc định khi mở trang/reload hoặc chuyển trang; chọn kỳ không ép đóng vùng đang mở.
- Giữ trường kỳ trong form tạo/sửa, thông tin kỳ ở chi tiết đợt; chỉ thống nhất nhãn. Không đổi API/schema/dữ liệu/KPI.
- Đạt87/87 test frontend (gồm test phạm vi URL kỳ); typecheck/build đạt, còn cảnh báo bundle>500kB.
- Chromium3 nhóm đạt: cả1366×768/768×768 kiểm tra mở/đóng, chọn kỳ, chip khi gập, bỏ riêng, reset chung/reset khối rỗng, chuyển Dashboard→Nộp & Kiểm tra giữ phạm vi, native Back/reload, URL cũ và các trang dùng chung Dashboard/submit/rules/issues/reporting/work-intake. Mở rồi Hủy form tạo/sửa, không lưu.
- Bằng chứng `frontend/test-artifacts/demo-ui-period-filter-{before,after}/`; không runtime exception, không request ghi nghiệp vụ; hash database trước/sau không đổi, phiên thử được xóa. Chưa kiểm tra: lưu form trong lượt này, backend suite/ma trận vai trò, trình duyệt khác. Ảnh và bước thực chạy tại [bàn giao](REFORM_HANDOVER.md).
