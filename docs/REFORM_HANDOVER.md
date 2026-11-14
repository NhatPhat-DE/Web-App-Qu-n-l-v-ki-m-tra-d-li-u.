# Bàn giao cải tổ CT-01…08 — 12/11/2026

## Bổ sung mới nhất — Kỳ tiếp nhận trong Lọc nâng cao (12/11/2026)

Đã sửa component `ScopeFilters` dùng chung, không sửa riêng từng trang: **Kỳ tiếp nhận** nằm trong **Lọc nâng cao**, gập mặc định; khi có lọc vẫn hiện chip bên ngoài với nút bỏ riêng. Giữ khóa URL `period`, giá trị kỳ cũ và `__none__`; không thêm cấp quản lý, không đổi schema/API/KPI/dữ liệu. Nút Xóa bộ lọc chung và nút xóa lọc tại khối rỗng đều xóa cả kỳ.

File sửa: `frontend/src/workspace/OperationalScope.tsx`, `reform.css`; nhãn form sẵn có trong `CreateBatchDialog.tsx`, `BatchDetailPage.tsx`; cập nhật nhãn tương ứng trong browser `verify-bug03.mjs`, bổ sung nhánh kiểm tra `period-filter-*` vào `verify-demo-ui-local.mjs`. Thông tin kỳ của đợt và giá trị form vẫn giữ nguyên. Chỉ cập nhật hai tài liệu REFORM hiện có.

**Thực chạy:**87/87 test frontend (`npm --prefix frontend test`); typecheck/build (`npm --prefix frontend run build`) đạt, còn cảnh báo bundle>500kB. Chromium thật3 nhóm đạt ở1366×768/768×768, không tràn trang hoặc runtime exception. Dùng QA sẵn có, không tạo fixture; chỉ tạo phiên thử admin rồi xóa. [verification.json](../frontend/test-artifacts/demo-ui-period-filter-after/verification.json) ghi các kiểm tra; [preservation.json](../frontend/test-artifacts/demo-ui-period-filter-after/preservation.json) xác nhận database trước/sau không đổi và không yêu cầu ghi nghiệp vụ từ browser.

**Bước QA đã chạy trên cả hai kích thước:**

1. Mở [Dashboard TEST/dataset58](http://127.0.0.1:5173/#/dashboard?data_scope=TEST&dataset_id=58): kỳ không còn ở hàng lọc chính; Lọc nâng cao mặc định gập. Mở, chọn11/2026, gập lại: chip **Kỳ tiếp nhận:11/2026** vẫn hiện.
2. Bỏ chip: chỉ `period` bị xóa, `dataset_id=58` và `data_scope=TEST` còn nguyên. Back rồi reload: kỳ/chip phục hồi, vùng nâng cao gập mặc định. Bấm Xóa bộ lọc chung: kỳ và chip đều bị xóa.
3. Từ Dashboard đang lọc kỳ, bấm **Nộp & Kiểm tra** trong hàng thao tác: URL/phạm vi kỳ được giữ; Back về Dashboard vẫn đúng kỳ. Mở trực tiếp các URL cùng tham số ở `/submit`, `/rules`, `/issues`, `/reporting`, `/work/intake`: đều dùng một vùng lọc nâng cao/chip giống nhau. Không thay hành vi menu chính ngoài phạm vi tác vụ này.
4. Mở URL có kỳ không khớp: chip và lựa chọn vẫn ghi đúng giá trị cũ; xóa lọc tại khối rỗng xóa kỳ và giữ TEST. URL `period=__none__` hiện **Chưa có kỳ tiếp nhận**, bỏ chip hoạt động.
5. Mở form tiếp nhận đợt mới và form sửa đợt45: trường Kỳ tiếp nhận còn nguyên, form sửa có giá trị hiện có; bấm Hủy, không lưu. Chi tiết đợt vẫn hiển thị kỳ hiện có.

[URL kỳ cũ để mở trực tiếp](http://127.0.0.1:5173/#/dashboard?data_scope=TEST&dataset_id=58&period=11%2F2026).

| Ảnh |1366px|768px|
|---|---|---|
| Trước: kỳ ở hàng chính |[Trước1366](../frontend/test-artifacts/demo-ui-period-filter-before/period-main-before-1366.png)|[Trước768](../frontend/test-artifacts/demo-ui-period-filter-before/period-main-before-768.png)|
| Lọc nâng cao mở |[Mở1366](../frontend/test-artifacts/demo-ui-period-filter-after/advanced-open-1366.png)|[Mở768](../frontend/test-artifacts/demo-ui-period-filter-after/advanced-open-768.png)|
| Gập và chip đang lọc |[Chip1366](../frontend/test-artifacts/demo-ui-period-filter-after/active-period-collapsed-1366.png)|[Chip768](../frontend/test-artifacts/demo-ui-period-filter-after/active-period-collapsed-768.png)|
| Trang khác dùng chung |[Báo cáo1366](../frontend/test-artifacts/demo-ui-period-filter-after/reporting-period-1366.png)|[Quy tắc768](../frontend/test-artifacts/demo-ui-period-filter-after/rules-period-768.png)|

Tái chạy: `backend/.venv/Scripts/python.exe frontend/verify-demo-ui-local.py period-filter-after` từ repo với web/API local sẵn sàng. **Chưa kiểm tra trong lượt này:** lưu form tạo/sửa, bộ backend/ma trận vai trò, Firefox/Safari/screen reader. Không tính các kết quả cải tổ cũ bên dưới là vừa chạy lại.

---

## Bổ sung mới nhất — sáu điểm UI còn sót (12/11/2026)

Đã sửa trực tiếp, giữ layout và công thức KPI. Không thay backend/quyền/schema; không migration, không tạo fixture, không sửa dữ liệu lịch sử.

- Dashboard đổi tiêu đề biểu đồ và đơn vị thành **đợt**; thay ba thanh độc lập bằng câu **6 vấn đề còn mở, trong đó6 chưa thể đối soát**, tách **3 ngoại lệ được chấp nhận** (số thực trong phạm vi TEST). Không cộng các nhóm chồng lấp.
- Bỏ câu “Tổng lấy nguyên từ API…”; thay issue/workflow/snapshot bằng từ nghiệp vụ trong các nhãn/thông báo vận hành. Giải thích cách tính số bản ghi thu gọn; giữ cảnh báo thay đổi cấu hình và phạm vi số liệu.
- Nhãn **Chốt đợt / Xem điều kiện chốt đợt** thống nhất; giữ ID URL `acceptance` để deep link cũ hoạt động.
- Tab Kết quả đặt tóm tắt lần kiểm tra, phiên bản, số liệu trước bảng lỗi. Run sạch có tiêu đề **Không có vi phạm quy tắc**, bộ lọc gập nhưng vẫn tải báo cáo; lần có lỗi mà lọc rỗng có nhãn khác. Bản chưa kiểm tra không được ghi sạch.
- Dashboard rỗng chỉ giữ bộ lọc và một khối thông báo/hành động; ẩn các vùng KPI/so sánh/bản đồ/biểu đồ. Phân biệt chưa có dữ liệu nghiệp vụ với bộ lọc không khớp; xóa lọc giữ phạm vi dữ liệu.

**File sửa trong lượt bổ sung:** `BatchDashboard.tsx`, `BatchDetailPage.tsx`, `Violations.tsx`, `Results.tsx`, `IssueWorkflow.tsx`, `OperationalScreens.tsx`, `workModel.ts`, `workflowSummary.ts`, `reform.css`; test nhãn `frontend/tests/ui05_work.test.mjs`, browser `frontend/verify-demo-ui-local.mjs`; cập nhật đúng hai tài liệu REFORM này.

**Kiểm tra thực chạy:**87/87 test frontend; `npm --prefix frontend run build` gồm typecheck đạt (còn cảnh báo bundle>500kB). Chromium6 nhóm kiểm tra đạt;14 ảnh sau sửa tại1366×768/768×768, không tràn ngang toàn trang, không runtime exception. Tải được file Excel thật của run84. Không tạo fixture: dùng admin có sẵn với phiên thử riêng và xóa phiên sau kiểm tra. `writes=[]`, hash các hàng ứng dụng trước/sau không đổi trong [preservation.json](../frontend/test-artifacts/demo-ui-reform-polish-after/preservation.json); [verification.json](../frontend/test-artifacts/demo-ui-reform-polish-after/verification.json) ghi số liệu/assertion và kích thước.

| Phạm vi chỉ đọc | Bản ghi / dòng lỗi / lượt vi phạm | Kết quả UI |
|---|---|---|
| Dashboard TEST |87 /18 /19;20,69%|Công thức giữ nguyên;6 mở,6 trong số đó chưa thể đối soát,3 ngoại lệ riêng|
| Đợt39/run84 |3 /0 /0|Sạch, bộ lọc gập, tải Excel thành công; run84 thực tế là phiên bản v2, tên file `v3-clean.csv` không dùng để suy số phiên bản|
| Đợt45/run95 (dataset60)|12 /1 /1|Có lỗi; tìm chuỗi không khớp chỉ làm rỗng danh sách, giữ nguyên tóm tắt và cảnh báo có vi phạm|
| Đợt5 chưa kiểm tra|Không gán số từ bản trước|Thông báo chưa có lần kiểm tra; không hiển thị danh sách sạch|

**URL và bước đã chạy:**

1. [Dashboard nghiệp vụ](http://127.0.0.1:5173/#/dashboard): chỉ bộ lọc và “Chưa có dữ liệu nghiệp vụ”; bấm **Xem dữ liệu thử** mở đúng phạm vi TEST.
2. [Dashboard TEST](http://127.0.0.1:5173/#/dashboard?data_scope=TEST): kiểm tra biểu đồ đơn vị đợt, câu vấn đề mở và ngoại lệ. [Bộ lọc không khớp](http://127.0.0.1:5173/#/dashboard?data_scope=TEST&period=__reform_no_matching_period__): thông báo riêng, bấm Xóa bộ lọc → TEST; Back và reload giữ bộ lọc rỗng.
3. [Đợt39/Kết quả](http://127.0.0.1:5173/#/datasets/58/batches/39?tab=results): tóm tắt #84/v2/3–0–0 đứng trước phần sạch; bộ lọc gập; chọn **Báo cáo đầy đủ → Tải Excel** đã tải thật. [URL run84](http://127.0.0.1:5173/#/datasets/58/runs/84) cũng dùng phân biệt sạch này.
4. [Đợt45/Kết quả](http://127.0.0.1:5173/#/datasets/60/batches/45?tab=results): #95/12–1–1; nhập chuỗi không có trong lỗi → “Không tìm thấy lỗi phù hợp”, không ghi sạch; Đặt lại phục hồi lỗi. [URL run95](http://127.0.0.1:5173/#/datasets/60/runs/95) đã mở kiểm tra.
5. Đợt39: Chốt đợt → Kết quả → Back → reload vẫn đúng đợt và tab Chốt đợt; URL `tab=acceptance` được giữ.

**Ảnh cùng dữ liệu trước/sau:**

| Vùng | Trước | Sau |
|---|---|---|
| Dashboard nghiệp vụ1366 |[Trước](../frontend/test-artifacts/demo-ui-reform-polish-before/business-1366.png)|[Sau](../frontend/test-artifacts/demo-ui-reform-polish-after/business-1366.png)|
| Kết quả sạch1366 |[Trước](../frontend/test-artifacts/demo-ui-reform-polish-before/clean-1366.png)|[Sau](../frontend/test-artifacts/demo-ui-reform-polish-after/clean-1366.png)|
| Kết quả có lỗi768 |[Trước](../frontend/test-artifacts/demo-ui-reform-polish-before/errors-768.png)|[Sau](../frontend/test-artifacts/demo-ui-reform-polish-after/errors-768.png)|

Ảnh bổ sung: [biểu đồ/vấn đề1366](../frontend/test-artifacts/demo-ui-reform-polish-after/trial-status-1366.png), [biểu đồ/vấn đề768](../frontend/test-artifacts/demo-ui-reform-polish-after/trial-status-768.png), [lọc lỗi không khớp](../frontend/test-artifacts/demo-ui-reform-polish-after/errors-filter-no-matches-768.png), [Dashboard không khớp](../frontend/test-artifacts/demo-ui-reform-polish-after/unmatched-768.png).

Tái chạy browser chỉ đọc: `backend/.venv/Scripts/python.exe frontend/verify-demo-ui-local.py reform-polish-after` từ repo khi server local sẵn sàng. **Chưa kiểm tra trong lượt bổ sung:** chạy lại backend suite/ma trận vai trò, Firefox/Safari, screen reader,1920px và mọi màn khác. Các kiểm tra cải tổ trước đó bên dưới là kết quả của lượt trước, không tính là vừa chạy lại.

---

Đã sửa trực tiếp hệ thống hiện có; giữ layout demo, dữ liệu QA và snapshot. Server local đã nạp mã cuối.

## Thay đổi chính / file

- Số liệu và phân loại: `backend/app/services/batch_dashboard.py`, `routers/runs.py`, `models.py`; migration mới `0014_dataset_classification.py`, `0015_dataset_owner_manager.py`. KPI chỉ dùng hoàn tất mới nhất trên bản hiện hành và cấu hình hiện tại; dữ liệu thử mặc định bị loại.
- Owner/Manager: `access.py`, `routers/datasets.py`, `routers/admin_users.py`, `services/dataset_metadata.py`, `dataset_catalog.py`, `dataset_import.py`; frontend `ManagerSummary.tsx`, `Accounts.tsx`, API types, CreateDatasetDialog/EditDialogs. Owner tài khoản là quan hệ riêng; văn bản cũ còn trong chi tiết đối chiếu.
- Luồng chung: `OperationalScope.tsx`, `operationalModel.ts`, `workModel.ts`, `DataCheckApp.tsx`, `ui.tsx`, `BatchDetailPage.tsx`, `OperationalScreens.tsx`, `IssueWorkflow.tsx`, `QualityInsights.tsx`, `Results.tsx`. Giữ trang khi danh mục refresh, lỗi/CSV trực tiếp trong đợt, bộ lọc và URL rõ phạm vi.
- Giao diện: `BatchDashboard.tsx`, `CatalogPages.tsx`, `CatalogDictionary.tsx`, `Suppliers.tsx`, `reform.css`, SessionApp/theme/nhãn phụ. Chi nhánh là lựa chọn vận hành; giữ thương hiệu trong quản trị và snapshot. Menu bỏ mã, tên dài xuống dòng; Giao diện vẫn popover có bàn phím.
- Có thể khai báo cột ngay trong form tạo bộ dữ liệu (tùy chọn) để cấu hình quy tắc trước v1; không thêm trang. Nếu bỏ trống vẫn nhận cột từ CSV như trước. `data_batches.py`, BatchIntakeDialog hướng đến quy tắc khi schema có sẵn nhưng chưa có quy tắc.
- QA: `backend/tests/test_reform.py`, cập nhật contract catalog và test vai trò frontend; `frontend/tests/reform.test.mjs`, `verify-reform.body.js`, `scripts/verify_core_ack.py`, seed QA và `reform_migrate.py`. `.gitignore` bỏ theo dõi16 log, file vẫn còn trên máy.

## Dữ liệu và sao lưu

9 dataset TEST:52–60 (căn cứ từng ID trong manifest). 35/39/40/50/51 giữ UNCLASSIFIED; không tự kết luận nghiệp vụ theo tên. Không xóa hoặc tạo fixture trong database ứng dụng. Phân loại ở cấp bộ dữ liệu, các đợt kế thừa; chưa hỗ trợ trộn nghiệp vụ/thử trong cùng bộ dữ liệu.

Backup trước0014: `.backups/reform-20261112-185123/`; trước0015: `.backups/reform-20261112-185628/`. Có `database.dump`, `manifest.json`, `RESTORE.md`; dump đã kiểm tra đọc bằng pg_restore. Khôi phục vào database riêng trước, so manifest và thay đổi mới rồi mới chuyển kết nối; không ghi đè DB đang chạy.

| Phạm vi | Bản ghi | Dòng vi phạm | Lượt vi phạm | Tỷ lệ dòng vi phạm |
|---|---:|---:|---:|---:|
| Công thức cũ, tất cả phân loại |129|35|45|27,13%|
| Công thức mới, tất cả phân loại |87|18|19|20,69%|
| Mặc định nghiệp vụ |0|0|0|Không có dữ liệu|

Chênh lệch do loại kết quả cấu hình cũ khỏi cả tử/mẫu, không phải dữ liệu được sửa:4 đợt cần kiểm tra lại;14 đợt đủ điều kiện KPI trong25 đợt. Bằng chứng `.runtime/reform-final-preservation.json` và `.runtime/reform-final-live.json`: hash tất cả ô cũ không đổi; Owner cũ null, snapshot/history giữ nguyên. Run59/60/61,66/67,83/84 đối chiếu trực tiếp; đợt39 vẫn COMPLETED.

## Kiểm thử thực chạy

- PostgreSQL database cô lập:29 pass (`test_reform`, `test_nv02`, `test_dataset_metadata`, `test_dataset_catalog`); sau chỉnh cuối chạy lại4 reform pass. Không tuyên bố toàn bộ backend suite đạt.
- Frontend87/87 pass; `npm --prefix frontend run build` gồm TypeScript đạt. Còn cảnh báo bundle lớn hơn500kB, không lỗi build. Một React19.3.0/ReactDOM19.3.0, không bản React trùng trong cây npm.
- Chromium thật/database tạm,11 nhóm kiểm tra đạt: tạo TEST dataset có Owner account/schema → tạo đợt/chi nhánh → quy tắc required trước v1 → v1 lỗi2 → xuất CSV → khóa nhận diện, bật theo dõi riêng → IN_PROGRESS/PENDING_RECHECK → v2 đảo dòng còn1 → v3 đảo dòng sạch → đối soát RESOLVED2 → chốt. Tải CSV/Excel thật; chọn báo cáo theo run.
- Tài khoản thực Admin/Owner/Steward/Manager trên DB tạm: Owner gửi RESOLVED403; Steward đọc báo cáo/tải Excel; Manager chỉ aggregate200, chi tiết/raw/export403. Session thử được tạo qua service, chưa thao tác nhập mật khẩu từng vai trò qua màn login.
- URL A/B rõ ràng giữ nguyên khi mở trực tiếp/reload/native Back; có gợi ý khi chưa chọn. Theme mở/đóng, Escape trả focus, click ngoài. Browser không runtime exception/Invalid hook call. Dashboard tại1366×768,1920×1080,768×900 không tràn ngang toàn trang (bảng cuộn trong vùng riêng).
- Bằng chứng: `frontend/test-artifacts/core-ack-reform/verification.json`, `database-evidence.json`, `preservation.json` (DB live không đổi; DB tạm đã xóa), CSV/XLSX và ảnh. Tái chạy: `backend/.venv/Scripts/python.exe scripts/verify_core_ack.py reform` từ repo, yêu cầu PostgreSQL/Docker và browser sẵn có.

## URL / bước QA chỉ đọc trên dữ liệu cũ

1. [Dashboard nghiệp vụ](http://127.0.0.1:5173/#/dashboard): “Chưa có dữ liệu nghiệp vụ”; chuyển “Dữ liệu thử” để xem QA. [Dashboard QA](http://127.0.0.1:5173/#/dashboard?data_scope=TEST), [Chưa phân loại](http://127.0.0.1:5173/#/dashboard?data_scope=UNCLASSIFIED).
2. [Đợt39/Kết quả](http://127.0.0.1:5173/#/datasets/58/batches/39?tab=results): bảng lỗi và xuất trực tiếp; [run83 lịch sử](http://127.0.0.1:5173/#/datasets/58/runs/83) vẫn3 bản ghi/2 dòng lỗi/3 vi phạm; run84 sạch. Không tải thêm file vào đợt QA này.
3. [So sánh83/84](http://127.0.0.1:5173/#/compare?data_scope=TEST&dataset_id=58&batch_id=39&a=83&b=84): tải lại/Back giữ cặp và phạm vi; cảnh báo khác cấu hình vẫn được giữ khi có.
4. [Báo cáo đợt39](http://127.0.0.1:5173/#/reporting?data_scope=TEST&dataset_id=58&batch_id=39&run_id=84): chọn lần kiểm tra trong bảng, tải Excel/CSV bằng nút riêng.
5. Lần sau nhấp `start.cmd`; Docker Desktop phải chạy trước. Không chạy lại script migration đã áp dụng như script seed.

## Ảnh đối chiếu

Ảnh trước từ kiểm thử bản trước cải tổ, cũng DB tạm, không cùng fixture để suy diễn chênh lệch KPI: [trước](../frontend/test-artifacts/core-ack-before/engine-failed-dashboard.png).
Ảnh sau: [1366×768](../frontend/test-artifacts/core-ack-reform/dashboard-1366x768.png), [1920×1080](../frontend/test-artifacts/core-ack-reform/dashboard-1920x1080.png), [768px](../frontend/test-artifacts/core-ack-reform/dashboard-768x900.png), [Kết quả/CSV trực tiếp](../frontend/test-artifacts/core-ack-reform/inline-errors-and-export.png), [không dữ liệu nghiệp vụ](../frontend/test-artifacts/core-ack-reform/default-no-business.png), [Manager](../frontend/test-artifacts/core-ack-reform/manager-readonly.png).

## Giới hạn / Chưa kiểm tra

Chưa kiểm tra: toàn bộ backend suite, Firefox/Safari, screen reader, tải đồng thời quy mô lớn, mọi màn ở cả ba kích thước. Các kích thước đã nghiệm thu ở Dashboard và ảnh đại diện, không coi toàn website đã đạt mọi breakpoint. Không tự phân loại5 bộ dữ liệu chưa rõ, không tự gắn Owner cũ, không tự bật workflow cũ. URL nguồn/thương hiệu lịch sử còn được hiểu để giữ tương thích, có nhãn và liên kết bỏ lọc; không hiện bộ chọn này trong vận hành. Không có KPI xu hướng nhiều ngày khi thiếu API. Theme persistence giữ cơ chế cũ; không kiểm thử lại mọi theme trên mọi màn.
