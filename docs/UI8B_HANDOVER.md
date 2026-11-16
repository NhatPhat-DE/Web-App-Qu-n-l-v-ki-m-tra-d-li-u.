# UI-8 / UI-8b — bàn giao để nghiệm thu QA

Chốt ngày **16/11/2026**, múi giờ Asia/Bangkok. Worktree `D:\UserFile\DNCN\Webb\.runtime\ui8`, nhánh **feat/ui8-interface**. Preview đang chạy tại **http://localhost:5179/**; giữ QA5178 làm bản trước. Không dùng hoặc thay môi trường chính8000.

## 1. Quan hệ nhánh và commit

Đầu ra thật (chi tiết [git-proof.txt](ui8b-evidence/git-proof.txt)):

```text
$ git merge-base feat/ui8-interface review/ui6-navigation-behavior
819003ef6d31ab656fed374e456f6d9012d2ea92
$ git merge-base --is-ancestor review/ui6-navigation-behavior feat/ui8-interface
exit=0
```

Nhánh tách từ tip review **819003e**; mã đến UI-6 và hai commit tài liệu UI-7/UI-9 được giữ làm tổ tiên. Commit mã riêng: **dd752a011475c02d29af5d4387caa950aa82a884** — `Polish MVP UI and add isolated QA preview (UI-8/8b)`, gồm5 file trình bày frontend và runner `scripts/preview_ui8.mjs`, không lẫn tài liệu. Commit tài liệu riêng là commit liền sau commit mã; SHA ghi trong trả lời bàn giao, có thể kiểm bằng `git log -2 --oneline`. Chưa merge hoặc push.

## 2. Danh sách thay đổi 1–11

| Mục | Thực hiện |
|---|---|
|1. Tổng quan|Thêm số dòng vi phạm và thời điểm cập nhật, xếp số dòng vi phạm giảm dần; mỗi dòng một nút. Dòng có lỗi dùng Xem lỗi, bỏ nhãn ghép hai việc. Trạng thái thiếu file/quy tắc/kết quả giữ đúng bước cần làm. KPI Lượt vi phạm chỉ hiện khi khác Dòng vi phạm; chú thích còn một câu. Thời điểm lấy từ nhập CSV/lần kiểm tra đã có, không đổi API hay công thức.|
|2. Bộ dữ liệu|Có Owner, Số trường, Phiên bản hiện hành; tên là liên kết duy nhất mỗi dòng. Bỏ Mở các đợt. Dataset nhiều đợt hiển thị bản hiện hành theo từng đợt, không tạo phiên bản chung sai nghĩa. Ghi chú TEST ở cuối trang.|
|3. Trang đợt|Lịch sử lần kiểm tra chỉ ở Kết quả; bỏ CTA So sánh chất lượng trên đầu trang. Giữ tab và thuật toán so sánh.|
|4. Kết quả sạch|Ẩn CSV lỗi, bộ lọc lỗi và mô tả cách đánh số khi run completed có0 vi phạm; giữ đủ khi có lỗi.|
|5. Quy tắc|Tìm kiếm chỉ hiện trong MVP khi tổng quy tắc chưa lọc>10; vẫn hiện khi kết quả lọc còn ít. Loại/cấu hình gộp một cột, bỏ mô tả trùng tên loại, giữ cấu hình khác. Không đổi CRUD hay endpoint.|
|6. Thanh bên|Bỏ nhóm Cài đặt; Chi nhánh/Tài khoản đi trực tiếp tới trang đã có, giữ nguyên điều kiện role.|
|7. Việc chính/bố cục|Giảm CTA cạnh tranh theo tab, chữ nội dung tối thiểu14px, tiêu đề/nút được xuống dòng, bảng chứa cuộn riêng, Owner không tách ký tự. KPI768px2×2; menu có nút đóng rõ. Đã chụp trước/sau1366/1920/768 và kiểm dialog/hit-test.|
|8. Thuật ngữ|Tổng quan (KPI và cột bảng), Kết quả/lịch sử và So sánh dùng cùng thuật ngữ **Dòng vi phạm** cho error_row_count. resultText nhận nhãn tùy chọn; mặc định legacy vẫn giữ để không đổi hợp đồng helper/test cũ. MVP truyền “dòng vi phạm” rõ ràng. CSV lỗi không có chỉ số tổng error_row_count: cột Bản ghi là số thứ tự nguồn, giữ tên đó để không đánh đồng với số lượng dòng vi phạm. Tải CSV thật đã kiểm không có tiêu đề “dòng lỗi”.|
|9. Nút ở768px|Cột Thao tác có độ rộng tối thiểu, nút Xem bản ghi không xuống dòng/cắt nhãn; cột ghim bên phải trong bảng lỗi768px. Bảng tự cuộn ngang, trang không tràn. Đã hit-test cả4 nút ở mỗi1366/1920/768, kiểm mép phải khi cuộn trái/phải.|
|10. CTA so sánh|Điều kiện `tab!=='compare'` đã có từ UI-8; kiểm trực tiếp trên5179 cho cả3 độ rộng, số nút So sánh chất lượng trong đầu trang=0. Tiêu đề nội dung So sánh và tab vẫn còn.|
|11. Dữ liệu QA mới|Dataset **12**, đợt **28**, tiền tố **NT-UI8-A3**, phân loại TEST, Owner ui4_owner.6 bản ghi,4 dòng vi phạm,4 lỗi chưa nhận ở run hiện hành **29**. Hai run mới[28, 29] trên phiên bản39 để nghiệm thu So sánh. Không nhận/báo sửa/đóng lỗi nào. Hash các issue/event/violation/run cũ giữ nguyên.|

Chi tiết UI-8 ban đầu và94 ảnh: [UI8_HANDOVER.md](UI8_HANDOVER.md), [gallery trước/sau](ui8-evidence/index.html). Đây là bằng chứng lịch sử lượt UI-8 trước tinh chỉnh8–10. Ảnh UI-8b mới dùng dữ liệu QA thật, không mock: [gallery UI-8b](ui8b-evidence/index.html).

## 3. Test/build/typecheck — lệnh và đầu ra thật

Chạy từ `frontend` trong worktree:

```text
$ npm.cmd test
1..97
# tests 97
# pass 97
# fail 0
# skipped 0
$ npm.cmd run typecheck
> tsc --noEmit
exit=0
$ npm.cmd run build
> npm run typecheck && vite build
exit=0
```

Log đầy đủ: [test](ui8b-evidence/frontend-tests.txt), [typecheck](ui8b-evidence/frontend-typecheck.txt), [build](ui8b-evidence/frontend-build.txt). Không sửa test có sẵn. Backend/API client/ownership guard cũng không đổi, `git diff --exit-code` ở các đường dẫn bảo vệ trả0.

Kiểm qua Chromium headless trên preview thật, tài khoản QA Owner hiện có, **không mock API**:

```text
login_http=200, logout_http=204
widths=[1366,1920,768]
pages_checked=6, record_buttons_checked=12
record_labels_not_clipped=true
compare_top_button_hidden=true
pageerrors=0, business_mutating_requests=0
csv_downloaded=true, mocked_responses=false
```

[Lệnh/harness](ui8b-evidence/browser.py.txt), [đầu ra nguyên văn](ui8b-evidence/browser-console.txt), [các HTTP status và số đo](ui8b-evidence/browser.json), [CSV thật](ui8b-evidence/NT-UI8-A3-errors.csv). Chỉ POST đăng nhập/đăng xuất trong lượt browser; không POST/PATCH nghiệp vụ.

## 4. Bộ nghiệm thu mới và bảo toàn dữ liệu cũ

Tên: **NT-UI8-A3 — Nghiệm thu giao diện 20261115-222231**, tạo ngày15/11/2026, xác minh lại ngày16/11/2026. Database QA cố định **webb_demo_ui4_try_233710**, đã kiểm khác DB ứng dụng. Tạo dataset/đợt/version/rule và hai run mới bằng API QA5178 dưới admin QA; không seed/reset toàn DB. Tài khoản ui4_owner được giao đúng dataset để người nghiệm thu có thể nhận lỗi.

- Dataset=12, batch=28, version=39, rule=52, run=[28, 29].
- Run hiện hành29:6 bản ghi,4 dòng vi phạm,4 lượt vi phạm, handling.items rỗng,0 DataIssue của dataset mới. Cả4 lỗi vẫn chưa nhận, số lượng yêu cầu tối thiểu3 đã có.
- So sánh hash từng hàng có trước của data_issues, issue_events, quality_violations và quality_runs: **khớp trước/sau tạo fixture và sau browser**. Không đổi trạng thái lỗi có sẵn.

[Manifest](ui8b-evidence/fixture.json), [request/response tạo mới](ui8b-evidence/fixture-api.json), [trước](ui8b-evidence/existing-state-before.json), [sau tạo](ui8b-evidence/existing-state-after.json), [sau nghiệm thu](ui8b-evidence/existing-state-final.json), [tổng kiểm chứng](ui8b-evidence/verification.json). Mật khẩu/token/CSRF không lưu trong tài liệu hoặc log.

Mở để nghiệm thu:

- [Kết quả /4 lỗi chưa nhận](http://localhost:5179/#/datasets/12/batches/28?tab=results&run_id=29)
- [So sánh hai run mới](http://localhost:5179/#/datasets/12/batches/28?tab=compare&a=28&b=29)
- [Dataset NT-UI8-A3](http://localhost:5179/#/datasets/12/batches)

Đăng nhập bằng tài khoản QA hiện có; ui4_owner là Owner của bộ này. Không công bố mật khẩu trong bàn giao.

## 5. Preview5179, backend thật và cách chạy lại

Preview đang chạy nền (cửa sổ ẩn) và **được giữ chạy để nghiệm thu**:

```text
UI-8:     http://localhost:5179/
API chain:5179 -> QA proxy/frontend5178 -> QA backend8018
Database: webb_demo_ui4_try_233710
```

Lệnh tương đương từ PowerShell:

```powershell
Set-Location -LiteralPath 'D:\UserFile\DNCN\Webb\.runtime\ui8'
npm.cmd --prefix frontend run build
node scripts/preview_ui8.mjs
```

Nếu5179 đã chạy thì không khởi động thêm hay kill tiến trình khác; script strictPort sẽ báo bận. Lệnh nền đã dùng Python subprocess.Popen(['node', '<worktree>/scripts/preview_ui8.mjs']), cwd=<worktree>, CREATE_NO_WINDOW; thông tin PID/đường dẫn riêng tại `.runtime/ui8/.runtime/ui8b/preview.json`.

Runner chỉ bind127.0.0.1, phục vụ build dist, không đọc vite.config mặc định trỏ8000. API đi qua5178 có sẵn. Proxy chỉ nhận Origin localhost/127.0.0.1 của5179 cho request ghi, rồi chuyển sang Origin QA5178 đã được backend tin cậy; backend giữ nguyên cookie/session, CSRF và role checks. Origin ngoài danh sách bị403 ngay ở preview. Đây là cấu hình preview cục bộ, không dùng như cấu hình production.

[Log khởi động](ui8b-evidence/preview-5179.txt), [health/challenge/Origin](ui8b-evidence/preview-health.json). Health5178/5179/8018 đều200. Hash HTML và module MvpApp của5178 **không đổi** trước/sau, không restart QA5178 hoặc backend8018: [trước](ui8b-evidence/qa5178-before.json), [sau](ui8b-evidence/qa5178-after.json). Hai cổng5180/5181 của lượt UI-8 đã dừng;5179 là preview nghiệm thu hiện tại. Không gọi8000.

## 6. Phần chưa kiểm tra

- Chưa chạy lại toàn bộ backend suite; không đổi backend/API/quyền. Không coi frontend xanh là toàn hệ thống xanh; các lỗi backend UI-9 vẫn nằm trong báo cáo trước.
- Chưa thực hiện nhận/báo sửa/trả lại/đóng lỗi để giữ nguyên4 lỗi mới cho người nghiệm thu. Không thay quyền hoặc tài khoản.
- UI-8b live kiểm role ui4_owner, Chromium và3 độ rộng. Chưa kiểm đầy đủ mọi role/theme/trình duyệt/thiết bị. Bộ ảnh UI-8 lịch sử có kiểm admin/dialog bằng replay; không nhầm với kiểm live UI-8b.
- Chưa gộp/push hoặc triển khai môi trường chính. Preview chỉ nội bộ máy, chưa qua quy trình chấp thuận production.
