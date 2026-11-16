> Lịch sử UI-8 ban đầu. UI-8/8b đã được chốt mã và đưa lên QA5179; xem [bàn giao mới](UI8B_HANDOVER.md) cho commit, dữ liệu NT-UI8-A3 và các mục8–11. Các ghi chú chưa commit/preview đã dừng dưới đây phản ánh thời điểm UI-8 ban đầu.

# UI-8 — tinh chỉnh giao diện

Ngày 15/11/2026. Nhánh **feat/ui8-interface**, worktree `.runtime/ui8`, tách từ `review/ui6-navigation-behavior` tại **819003e** (gồm mã đến UI-6 và hai commit tài liệu UI-7/UI-9). Chưa commit, merge, push hoặc triển khai UI-8.

Chỉ thay bốn file trình bày: `MvpApp.tsx`, `RuleList.tsx`, `Violations.tsx`, `mvp.css`. Backend, hợp đồng API, hàm quyền/Owner và toàn bộ test hiện có giữ nguyên: [lệnh Git và đầu ra thật](ui8-evidence/git-proof.txt). Không chạy migration/seed/reset hay dùng môi trường chính8000.

## Thay đổi theo mục 1–7

1. **Tổng quan:** thêm cột **Số lỗi** (số dòng vi phạm trong kết quả đang lưu) và **Cập nhật**; xếp số lỗi giảm dần, hòa thì theo ID đợt. Chưa có kết quả hiển thị “—”. Cập nhật là mốc mới nhất giữa nhập CSV và lần kiểm tra có trong phản hồi hiện tại; không bổ sung endpoint hay giả định có timestamp xử lý lỗi. Mỗi dòng đúng một liên kết dạng nút; dòng có lỗi ghi **Xem lỗi**, bỏ nhãn gộp “Xem lỗi / tải bản sửa”. Các trạng thái chưa có file/quy tắc/kết quả giữ nhãn bước cần làm như Tải CSV/Cấu hình quy tắc/Kiểm tra bản hiện hành để giữ luồng cũ. Thao tác **Tải bản đã sửa** vẫn ở tab Phiên bản. Ô **Lượt vi phạm** ẩn khi giá trị bằng **Dòng vi phạm**, vẫn hiện khi khác vì một dòng có thể vi phạm nhiều quy tắc. Chú thích KPI còn một câu; không thay công thức.
2. **Bộ dữ liệu:** bảng có Owner, Số trường, Phiên bản hiện hành. Tên là liên kết duy nhất của mỗi dòng vào chi tiết; bỏ “Mở các đợt”. Mỗi đợt có phiên bản hiện hành riêng: nếu dataset có nhiều đợt, hiển thị số đợt và disclosure liệt kê tên đợt/vN, không tạo một số phiên bản chung sai nghĩa. Ghi chú dữ liệu TEST nằm cuối trang, chỉ hiện khi có dataset được phân loại TEST; không suy luận từ tên. Nới cột Owner để không tách ký tự tên tài khoản.
3. **Trang đợt:** “Lịch sử lần kiểm tra” chỉ render trong tab Kết quả. Bỏ CTA **So sánh chất lượng** ở góc trên; tab So sánh vẫn giữ nguyên. Tab Quy tắc dùng CTA Thêm quy tắc; tab Phiên bản dùng CTA tải bản sửa, tránh CTA khác cạnh tranh. Giữ nguyên handler và điều kiện canOperate/manage.
4. **Kết quả sạch:** ẩn hẳn Xuất CSV lỗi, Bộ lọc lỗi và Cách xác định số bản ghi khi run completed có violation_count=0. Kết quả có lỗi vẫn đủ các điều khiển; không đổi dữ liệu/export handler. Rút placeholder tìm lỗi để không bị cắt.
5. **Quy tắc:** trong bản MVP, chỉ hiện tìm kiếm khi tổng quy tắc chưa lọc >10; ô không biến mất khi lọc còn ít kết quả. Với URL lọc cũ trên tập ≤10 có nút xóa bộ lọc để không mắc kẹt. Gộp loại/cấu hình trong một cột, bỏ mô tả lặp đúng tên loại; cấu hình khác vẫn hiển thị bên dưới. Không sửa API/phân trang/CRUD; giữ dữ liệu cũ trong lúc tải ở chế độ minimal để ô tìm kiếm ổn định.
6. **Thanh bên:** bỏ mục nhóm **Cài đặt**. Chi nhánh/Tài khoản là liên kết trực tiếp tới các trang đã có, giữ nguyên điều kiện vai trò; không cắt đường quản trị đang dùng. Menu di động vẫn mở/đóng bằng nút, Escape và nền che.
7. **Một việc chính/bố cục:** giảm CTA lệch việc theo tab; tab Trường không đặt nút tạo đợt làm việc chính. Chữ nội dung, bảng, phân trang, giá trị ô và dialog tối thiểu14px. Tiêu đề/nút cho xuống dòng, Owner không bẻ ký tự, vùng bảng chứa cuộn riêng. KPI768px là2×2; khi chỉ3 KPI, ô cuối rộng cả hàng. Đã đo/chụp ở1366,1920,768px, cao900px.

## Lệnh và đầu ra thật

Lệnh từ `frontend` của worktree UI-8:

```text
$ npm.cmd test
1..97
# tests 97
# pass 97
# fail 0
# skipped 0
```

[Toàn bộ log npm test](ui8-evidence/frontend-tests.txt). Không sửa, bỏ hoặc xfail test cũ.

```text
$ npm.cmd run build
> npm run typecheck && vite build
```

TypeScript `tsc --noEmit` và Vite build đều exit0; [đầu ra build đầy đủ](ui8-evidence/frontend-build.txt).

Lệnh nghiệm thu bổ sung từ repo gốc (harness bên ngoài source/test hiện có):

```powershell
backend/.venv/Scripts/python.exe -X utf8 .runtime/ui8-qa/final_acceptance.py
backend/.venv/Scripts/python.exe -X utf8 .runtime/ui8-qa/capture_live.py live
```

Nội dung [điều phối cuối](ui8-evidence/final_acceptance.py.txt), [harness ảnh](ui8-evidence/browser.py.txt), [hit-test/dialog](ui8-evidence/interaction.py.txt) và [harness live](ui8-evidence/live.py.txt) được lưu dạng văn bản. Chúng không thuộc thư mục test dự án và không thay test có sẵn.

## Ảnh trước/sau và kiểm chứng

Mở [trang đối chiếu ảnh](ui8-evidence/index.html) để chọn trang/độ rộng và mở ảnh gốc. **40 ảnh trước +40 ảnh sau**, gồm13 trang/trạng thái ×3 độ rộng và menu768px. Bổ sung12 ảnh dialog (4 dialog ×3 độ rộng),2 ảnh đọc API QA thật; tổng94 ảnh.

Các bộ ảnh đối chiếu dùng cùng snapshot phản hồi QA chỉ đọc. Dashboard được phát lại dữ liệu scope ALL để có các đợt TEST trong ảnh; không đổi scope mặc định của ứng dụng. Ba trường hợp KPI bằng nhau/không lỗi/11 quy tắc được dựng trong browser, không ghi DB. Đây là kiểm tra trình bày có fixture, không phải kết quả engine mới hoặc bằng chứng thao tác ghi end-to-end. Session QA được tạo và thu hồi riêng cho các lượt; không lưu cookie/CSRF vào bằng chứng.

[Kiểm kê đầu vào/bố cục](ui8-evidence/verification.json) xác nhận mọi phản hồi nghiệp vụ chung giữa hai bộ giống nhau. Không có pageerror/console error hoặc request ghi trong các lượt cuối. Dữ liệu QA chỉ phục vụ kiểm thử, không dùng làm số liệu nghiệp vụ.

| Trang/trạng thái | 1366px | 1920px | 768px |
|---|---|---|---|
| Tổng quan | [Trước](ui8-evidence/before/overview-1366.png) / [Sau](ui8-evidence/after/overview-1366.png) | [Trước](ui8-evidence/before/overview-1920.png) / [Sau](ui8-evidence/after/overview-1920.png) | [Trước](ui8-evidence/before/overview-768.png) / [Sau](ui8-evidence/after/overview-768.png) |
| Tổng quan — KPI bằng nhau | [Trước](ui8-evidence/before/overview-equal-1366.png) / [Sau](ui8-evidence/after/overview-equal-1366.png) | [Trước](ui8-evidence/before/overview-equal-1920.png) / [Sau](ui8-evidence/after/overview-equal-1920.png) | [Trước](ui8-evidence/before/overview-equal-768.png) / [Sau](ui8-evidence/after/overview-equal-768.png) |
| Bộ dữ liệu | [Trước](ui8-evidence/before/datasets-1366.png) / [Sau](ui8-evidence/after/datasets-1366.png) | [Trước](ui8-evidence/before/datasets-1920.png) / [Sau](ui8-evidence/after/datasets-1920.png) | [Trước](ui8-evidence/before/datasets-768.png) / [Sau](ui8-evidence/after/datasets-768.png) |
| Chi tiết bộ dữ liệu | [Trước](ui8-evidence/before/dataset-detail-1366.png) / [Sau](ui8-evidence/after/dataset-detail-1366.png) | [Trước](ui8-evidence/before/dataset-detail-1920.png) / [Sau](ui8-evidence/after/dataset-detail-1920.png) | [Trước](ui8-evidence/before/dataset-detail-768.png) / [Sau](ui8-evidence/after/dataset-detail-768.png) |
| Trường | [Trước](ui8-evidence/before/dataset-fields-1366.png) / [Sau](ui8-evidence/after/dataset-fields-1366.png) | [Trước](ui8-evidence/before/dataset-fields-1920.png) / [Sau](ui8-evidence/after/dataset-fields-1920.png) | [Trước](ui8-evidence/before/dataset-fields-768.png) / [Sau](ui8-evidence/after/dataset-fields-768.png) |
| Đợt / Phiên bản | [Trước](ui8-evidence/before/batch-versions-1366.png) / [Sau](ui8-evidence/after/batch-versions-1366.png) | [Trước](ui8-evidence/before/batch-versions-1920.png) / [Sau](ui8-evidence/after/batch-versions-1920.png) | [Trước](ui8-evidence/before/batch-versions-768.png) / [Sau](ui8-evidence/after/batch-versions-768.png) |
| Đợt / 2 quy tắc | [Trước](ui8-evidence/before/batch-rules-1366.png) / [Sau](ui8-evidence/after/batch-rules-1366.png) | [Trước](ui8-evidence/before/batch-rules-1920.png) / [Sau](ui8-evidence/after/batch-rules-1920.png) | [Trước](ui8-evidence/before/batch-rules-768.png) / [Sau](ui8-evidence/after/batch-rules-768.png) |
| Đợt / 11 quy tắc | [Trước](ui8-evidence/before/batch-rules-many-1366.png) / [Sau](ui8-evidence/after/batch-rules-many-1366.png) | [Trước](ui8-evidence/before/batch-rules-many-1920.png) / [Sau](ui8-evidence/after/batch-rules-many-1920.png) | [Trước](ui8-evidence/before/batch-rules-many-768.png) / [Sau](ui8-evidence/after/batch-rules-many-768.png) |
| Kết quả có lỗi | [Trước](ui8-evidence/before/batch-results-errors-1366.png) / [Sau](ui8-evidence/after/batch-results-errors-1366.png) | [Trước](ui8-evidence/before/batch-results-errors-1920.png) / [Sau](ui8-evidence/after/batch-results-errors-1920.png) | [Trước](ui8-evidence/before/batch-results-errors-768.png) / [Sau](ui8-evidence/after/batch-results-errors-768.png) |
| Kết quả không lỗi | [Trước](ui8-evidence/before/batch-results-clean-1366.png) / [Sau](ui8-evidence/after/batch-results-clean-1366.png) | [Trước](ui8-evidence/before/batch-results-clean-1920.png) / [Sau](ui8-evidence/after/batch-results-clean-1920.png) | [Trước](ui8-evidence/before/batch-results-clean-768.png) / [Sau](ui8-evidence/after/batch-results-clean-768.png) |
| So sánh | [Trước](ui8-evidence/before/batch-compare-1366.png) / [Sau](ui8-evidence/after/batch-compare-1366.png) | [Trước](ui8-evidence/before/batch-compare-1920.png) / [Sau](ui8-evidence/after/batch-compare-1920.png) | [Trước](ui8-evidence/before/batch-compare-768.png) / [Sau](ui8-evidence/after/batch-compare-768.png) |
| Chi nhánh | [Trước](ui8-evidence/before/branches-1366.png) / [Sau](ui8-evidence/after/branches-1366.png) | [Trước](ui8-evidence/before/branches-1920.png) / [Sau](ui8-evidence/after/branches-1920.png) | [Trước](ui8-evidence/before/branches-768.png) / [Sau](ui8-evidence/after/branches-768.png) |
| Tài khoản | [Trước](ui8-evidence/before/accounts-1366.png) / [Sau](ui8-evidence/after/accounts-1366.png) | [Trước](ui8-evidence/before/accounts-1920.png) / [Sau](ui8-evidence/after/accounts-1920.png) | [Trước](ui8-evidence/before/accounts-768.png) / [Sau](ui8-evidence/after/accounts-768.png) |

[Menu trước768](ui8-evidence/before/sidebar-768.png) / [menu sau768](ui8-evidence/after/sidebar-768.png).

### Kết quả bố cục và tương tác

- 39 trạng thái trang after: không tràn ngang toàn trang, không phần tử ngoài bảng vượt viewport, không chữ nội dung hiển thị dưới14px. [Đo trước](ui8-evidence/before-layout.json), [đo sau](ui8-evidence/after-layout.json).
- 51 lượt trang/dialog ở3 độ rộng; **516 nút/liên kết** được scroll vào vùng nhìn và hit-test đúng phần tử, không bị lớp khác che. Kiểm tra thêm cắt chữ, tìm kiếm11 quy tắc→1 kết quả vẫn giữ ô tìm, trang2 còn1 dòng, mỗi dòng Dashboard đúng1 nút, mỗi dòng catalog đúng1 liên kết; menu mobile mở/đóng. [Kết quả](ui8-evidence/extra-interactions.json), [log](ui8-evidence/extra-browser.txt).
- 4 dialog: tạo bộ dữ liệu, tạo đợt, tải bản sửa, thêm quy tắc. Chỉ mở/đọc, không gửi form hoặc chọn file. Ảnh bổ sung trong gallery.
- Live smoke qua Vite→QA8018, không mock phản hồi nghiệp vụ:2 trang Bộ dữ liệu/Kết quả, **47 API GET đều200**,0 pageerror,0 request ghi. [Bằng chứng](ui8-evidence/live-smoke.json), [log](ui8-evidence/live-browser.txt). Không gọi8000.

## Phần chưa kiểm tra / giới hạn

- Chưa chạy lại backend suite vì không thay backend/API; không suy từ97 test frontend sang toàn hệ thống xanh. Các lỗi backend UI-9 vẫn thuộc báo cáo UI-9, UI-8 không sửa chúng.
- Chưa chạy thao tác ghi nghiệp vụ thật: lưu form, nhập CSV, chạy engine, claim/report/resolve, thay quyền hoặc migration. Không đổi các handler/guard đó.
- Chưa chụp đủ mọi role/theme, mọi dữ liệu dài tùy ý, mọi trạng thái lỗi mạng hoặc trình duyệt khác; nghiệm thu ảnh dùng admin QA, Chromium headless và dữ liệu/kịch bản đã nêu.
- Không chỉnh thiết kế đăng nhập hoặc các trang legacy ngoài phạm vi MVP. Hộp thoại được kiểm ở bước mở ban đầu; chưa chụp bước xem trước CSV/success sau gửi thật.
- Chưa commit/merge/push/triển khai. Bản thay đổi nằm trong worktree `.runtime/ui8`; working tree gốc và nhánh review UI-9 được giữ nguyên.

Hai preview riêng5180/5181 đã được dừng sau nghiệm thu; QA8018/5178 và môi trường chính được giữ nguyên. Menu768px chụp theo viewport để không kích hoạt handler resize đóng menu; [bằng chứng trước](ui8-evidence/before-sidebar.json), [sau](ui8-evidence/after-sidebar.json).
