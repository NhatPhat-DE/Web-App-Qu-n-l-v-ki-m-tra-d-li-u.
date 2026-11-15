# Bàn giao bản CSV tối giản và reset dữ liệu — 12/11/2026

## UI-6 — giới hạn Owner theo bộ dữ liệu và phần còn lại, 15/11/2026

### 1–2. T11-B và ma trận API — đã sửa/đã kiểm tra

Tái hiện trên **QA http://localhost:5178/**, database `webb_demo_ui4_try_233710`; không gọi5173/8000 hoặc kết nối DB chính. Đã backup QA trước khi reset lỗi18 để tái hiện; vị trí tại [backup.json](../.runtime/ui6/backup.json). Tài khoản ui4_owner/id3 là Owner bộ A, bộ B thuộc ui4_other_owner/id4. API cũ vẫn trả201 khi Owner A nhận lỗi18 của B. [Yêu cầu/phản hồi trước](../.runtime/ui6/before-api.json), [sau sửa](../.runtime/ui6/after-api.json); token/CSRF không ghi vào bằng chứng.

```text
POST /api/datasets/5/runs/11/violations/18/handling/claim
User: ui4_owner (id3), dataset Owner:id4
HTTP 201
{
  "id": 7,
  "violation_id": 18,
  "status": "IN_PROGRESS",
  "revision": 1,
  "assignee_id": 3,
  "assignee_name": "ui4_owner",
  "claimed_at": "2026-11-15T05:38:55.831867+00:00",
  "events": [
    {
      "id": 20,
      "issue_id": 7,
      "action": "MANUAL_CLAIM",
      "from_status": "OPEN",
      "to_status": "IN_PROGRESS",
      "note": "Nhận xử lý lỗi của lần kiểm tra này.",
      "actor_id": 3,
      "actor_label": "ui4_owner",
      "run_id": 11,
      "created_at": "2026-11-15T05:38:55.831867+00:00"
    }
  ]
}
```

```text
POST /api/datasets/5/runs/11/violations/18/handling/claim
User: ui4_owner (id3), dataset Owner:id4
HTTP 403
{
  "error": {
    "code": "DATASET_OWNER_REQUIRED",
    "message": "Bạn chỉ được cập nhật bộ dữ liệu được giao cho mình làm Owner."
  }
}
```


Nguyên nhân: `require_business_access` chỉ kiểm vai trò và nhận diện đường dẫn theo chuỗi, chưa kiểm `datasets.owner_user_id`. Nay **mọi yêu cầu ghi có dataset_id** phải khớp Owner tài khoản trước khi xét thao tác; bộ chưa gán Owner cũng bị403 với data_owner. Owner chỉ được nhận/báo sửa, upload và chạy kiểm tra trên bộ mình; chỉ cho các endpoint/method cụ thể, không mở quyền bằng substring `/workflow/` hoặc `/handling/`. Đóng/trả lỗi vẫn cần Steward/admin, ghi chú và revision hợp lệ. Quy tắc/trường/metadata/tạo-sửa đợt vẫn thuộc Steward/admin. GET chỉ xem giữ nguyên.

Nhận/báo sửa/upload còn kiểm lại Owner và khóa dataset trong transaction ghi, tránh quyền cũ nếu đổi Owner giữa kiểm quyền và thao tác. Hai upload endpoint cũ/mới đều truyền actor; seed/nội bộ không thay API công khai. ID con khác dataset vẫn404; đã thử mượn dataset của mình rồi trỏ batch/run của B, không ghi dữ liệu.

**HTTP thật qua uvicorn và proxy QA, không mock quyền:** mỗi ca có trạng thái đầu vào hợp lệ, ghi chú không rỗng/revision đúng khi đóng/trả; Owner báo sửa lỗi chính mình đã nhận. Denied không đổi trạng thái. Danh tính5 trường hợp được kiểm qua `/api/auth/me`, không chỉ đặt header vai trò. [Danh tính](../.runtime/ui6/authenticated-identities.json), [35 request/response](../.runtime/ui6/matrix.json).

| Vai trò | Nhận | Báo sửa | Đóng | Trả lại | Nộp bản sửa | Sửa quy tắc | Tạo đợt |
|---|---:|---:|---:|---:|---:|---:|---:|
| admin | 201 | 200 | 200 | 200 | 201 | 200 | 201 |
| data_steward | 201 | 200 | 200 | 200 | 201 | 200 | 201 |
| data_owner của bộ | 201 | 200 | 403 | 403 | 201 | 403 | 403 |
| data_owner bộ khác | 403 | 403 | 403 | 403 | 403 | 403 | 403 |
| viewer | 403 | 403 | 403 | 403 | 403 | 403 | 403 |

Audit **tất cả18 route ghi theo dataset đang đăng ký** từ OpenAPI, gồm xóa mềm, trường, hai phạm vi quy tắc, đợt, hai đường upload, chạy kiểm tra và xử lý lỗi. Với Owner bộ khác, tất cả403 kể cả payload tối thiểu; không đợi validation lỗi để vô tình chặn. Route AI/workflow cũ không đăng ký, không tự bật lại. [Bằng chứng từng route](../.runtime/ui6/route-audit.json).

| Method | Route ghi d? li?u | Owner b? kh?c |
|---|---|---:|
| DELETE | `/api/datasets/{dataset_id}` | 403 |
| PATCH | `/api/datasets/{dataset_id}` | 403 |
| DELETE | `/api/datasets/{dataset_id}/columns/{column_id}` | 403 |
| PATCH | `/api/datasets/{dataset_id}/columns/{column_id}` | 403 |
| POST | `/api/datasets/{dataset_id}/versions/import` | 403 |
| POST | `/api/datasets/{dataset_id}/batches` | 403 |
| PATCH | `/api/datasets/{dataset_id}/batches/{batch_id}` | 403 |
| POST | `/api/datasets/{dataset_id}/batches/{batch_id}/versions/import` | 403 |
| POST | `/api/datasets/{dataset_id}/columns` | 403 |
| POST | `/api/datasets/{dataset_id}/rules` | 403 |
| DELETE | `/api/datasets/{dataset_id}/rules/{rule_id}` | 403 |
| PATCH | `/api/datasets/{dataset_id}/rules/{rule_id}` | 403 |
| POST | `/api/datasets/{dataset_id}/batches/{batch_id}/rules` | 403 |
| DELETE | `/api/datasets/{dataset_id}/batches/{batch_id}/rules/{rule_id}` | 403 |
| PATCH | `/api/datasets/{dataset_id}/batches/{batch_id}/rules/{rule_id}` | 403 |
| POST | `/api/datasets/{dataset_id}/versions/{version_id}/runs` | 403 |
| POST | `/api/datasets/{dataset_id}/runs/{run_id}/violations/{violation_id}/handling/claim` | 403 |
| PATCH | `/api/datasets/{dataset_id}/runs/{run_id}/violations/{violation_id}/handling/status` | 403 |


### 3–5,7. Giao diện, NT-08, reset QA và đăng xuất

- Owner xem bộ khác: giữ quyền xem nhưng khóa Nhận xử lý/Báo đã sửa/Tải bản đã sửa/Chạy kiểm tra, kèm giải thích rõ. Kiểm tra ở1366 và768px; Owner A vẫn có nút upload hoạt động trong A. API kiểm độc lập kể cả gọi bỏ qua UI.
- NT-08: trước sửa, lấy phiên bản đã lưu chỉ gán ID/số phiên bản; số dòng lấy từ preview đã mất sau reload, tiêu đề vẫn dựa số phiên bản tiếp theo. Nay `result` chứa số dòng từ phản hồi server hoặc bản đã lưu; tiêu đề/nội dung đều theo chính result. Browser gây mất phản hồi **sau commit thật**, reload xóa preview rồi chọn dùng v1: tiêu đề **Phiên bản v1 đã sẵn sàng**, nội dung **v1/6 bản ghi**, chỉ1 phiên bản, không tạo v2. Dùng hai đợt trống sẵn từ ma trận cho hai lượt browser; không tạo fixture bổ sung chỉ để thử lại locator.
- Lỗi18 B đã trở lại **OPEN ngầm, chưa ai nhận**: chỉ xóa đăng ký xử lý sai của đúng vi phạm18/run11/dataset5 trong transaction; giữ nguyên violation/run/snapshot. Lịch sử trước reset và lần tái hiện được lưu riêng `.runtime/ui6/reset18-*.json` cùng backup QA; không sửa lỗi khác. Owner A POST nhận18 hiện403. Lượt setup ma trận đầu tạo dở dataset7 do allowlist chưa tương thích router đã được lưu đầy đủ và dọn đúng ID; không xóa QA khác.
- Đăng xuất chủ động: chỉ sau logout API thành công mới xóa toàn bộ khóa nháp xử lý lỗi trong sessionStorage của tab; giữ storage khác và dấu chờ xác nhận upload. Hủy cảnh báo giữ form/URL/nháp; hết phiên401 vẫn giữ nháp để khôi phục như bản trước.

Fixture ma trận chính: **dataset8**, TEST, Owner ui4_owner,5 đợt theo vai trò/5 lần kiểm tra và2 đợt được tạo bởi admin/Steward; CSV6 bản ghi,2 dòng vi phạm,4 lượt vi phạm. [ID/CSV](../.runtime/ui6/fixtures.json), [đợt NT08 cuối](../.runtime/ui6/nt08-target.json). Không đổi dữ liệu nghiệp vụ hoặc công thức/snapshot.

Browser đã chạy: hai chiều rộng khóa Owner B/cho Owner A; NT08 commit mất ACK/reload/v1/6; Cancel/Accept điều hướng và logout; xóa nháp sau logout. **4 nhóm đạt,0 pageerror**. Điều hướng/logout dùng handler thật; click logout trong ca form modal được phát bằng DOM click để kiểm tra guard của handler (modal chặn pointer ngoài), không gọi trực tiếp API thay UI. [Kết quả](../.runtime/ui6/browser/after-verification.json), [log](../.runtime/ui6/browser-after-final.log).

Ảnh: [trước nhận lỗi B](../.runtime/ui6/browser/before-owner-B-results-1366.png), [sau khóa B](../.runtime/ui6/browser/after-owner-B-results-1366.png), [trước upload B](../.runtime/ui6/browser/before-owner-B-intake-768.png), [sau khóa upload B/768](../.runtime/ui6/browser/after-owner-B-intake-768.png), [NT08 v1/6](../.runtime/ui6/browser/after-NT08-v1-six-records.png), [Cancel giữ biểu mẫu](../.runtime/ui6/browser/after-navigation-cancel.png), [đăng xuất/xóa nháp](../.runtime/ui6/browser/after-logout-cleared.png).

### 6. Test confirmLeave — đã thay bằng hành vi, commit riêng

Nguyên nhân test cũ: tìm chuỗi đồng bộ trong DataCheckApp cũ, còn hộp xác nhận hiện là promise nên mã đúng dùng await. Commit quyền `edf69f4` giữ nguyên test và ghi nhận97 test/96 đạt/1 lỗi. Commit riêng trên `review/ui6-navigation-behavior` **giữ nguyên tên test**, thay tìm chuỗi bằng thực thi `confirmLeave` dùng thật trong UI: form sạch không hỏi; dirty chờ trả lời; Cancel không gọi hành động; Accept mới cho phép; đóng/lưu một form không bỏ bảo vệ form khác; khi mọi form sạch không hỏi thừa. Registry dirty được tách thành `navigationGuard.ts`, `useDirty` dùng cùng registry này; không thay chính sách cảnh báo, không chèn chuỗi giả hoặc bỏ assertion để xanh.

Sau thay test: **97/97 test đạt,0 fail,0 skipped**. Browser chạy lại trên MvpApp thật: thay hash khi form dirty, Cancel giữ URL/nội dung; Accept mới chuyển; Cancel logout giữ form/nháp; Accept logout về đăng nhập và xóa nháp. **1 nhóm browser đạt,0 pageerror**, không upload lại hoặc tạo dữ liệu. [Log frontend cuối](../.runtime/ui6/frontend-final.log), [browser cuối](../.runtime/ui6/browser/behavior-verification.json), [log](../.runtime/ui6/browser-behavior-final.log). Browser là kiểm tra hành vi entry hiện hành, bổ sung cho test registry/confirmation thật ở Node; không coi việc tìm chuỗi mã là kiểm thử điều hướng.

### Lệnh và đầu ra đã chạy

```powershell
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui6.py reproduce
# Exit0; POST bộ B/lỗi18 bởi Owner A ->201 trước sửa.
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui6.py restart
# Chỉ khởi động lại QA8018;5178 health200.
$env:PYTHONPATH=(Resolve-Path backend).Path
$env:UI6_QA_API='1'
backend/.venv/Scripts/python.exe -X utf8 -m pytest backend/tests/test_ui6.py -q --tb=short --junitxml=.runtime/ui6/api.xml
# Exit0:36 passed,1 warning in251.63s (0:04:11).
Remove-Item Env:UI6_QA_API
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui6.py after
# Exit0: {"checks":4,"mode":"after"}.
npm --prefix frontend test
# Exit1:97 tests,96 pass,1 fail (test chuỗi confirmLeave cũ).
npm --prefix frontend run build
# Exit0: tsc --noEmit;1963 modules; JS412.21kB; built in701ms.
# Sau commit riêng test hành vi:
npm --prefix frontend test
# Exit0:97 tests,97 pass,0 fail,0 skipped;1233.50ms.
npm --prefix frontend run build
# Exit0: tsc --noEmit;1964 modules; JS412.25kB; built in772ms.
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui6.py behavior
# Exit0: {"checks":1,"mode":"behavior"}.
```

[API log](../.runtime/ui6/api-final.log), [JUnit](../.runtime/ui6/api.xml), [frontend trước commit test riêng](../.runtime/ui6/frontend-before-behavior.log), [build](../.runtime/ui6/build.log). Cảnh báo API hiện hữu Starlette/httpx deprecation. Lượt setup đầu phát hiện route object không mang prefix như giả định, Owner đúng bộ bị403; đã sửa allowlist khớp URL đầy đủ và chạy lại nguyên ma trận, không đổi expected status. Lượt browser trước dừng ở locator nhãn có dấu bắt buộc; đã sửa locator giữ nguyên assertion, dùng đợt trống còn lại, chạy đạt.

### 8. Nhánh và CSS demo

Nhánh bàn giao quyền `review/ui6-owner-scope` / **edf69f4** dựng trên `review/qa-drafts-nt07` /d8c8465; nhánh test hành vi `review/ui6-navigation-behavior` dựng trên edf69f4. [Bảng nhánh/commit/parent/nội dung/test sau commit cuối](../.runtime/ui6/branches.md), [JSON](../.runtime/ui6/branches.json). Các nhánh `feat/*` là nhánh workspace kế thừa index/thay đổi cũ (HEAD vẫn Initial commit); **không dùng chúng làm bản dựng sạch**. Các bản bàn giao đầy đủ nằm trên chuỗi `review/*`, tạo bằng index riêng để không gộp/xóa thay đổi cũ hoặc commit credential. Chưa merge vào main.

CSS có “demo” trong tên dưới frontend/src:

| Tệp | Phụ thuộc hiện tại | Đề xuất |
|---|---|---|
| workspace/demoReference.css | main.tsx import trực tiếp; layout/demo-shell và component MVP còn dùng | Giữ; chỉ có thể dọn selector trang cũ như demo-top-level/map sau khi kiểm tra cả entry cũ và browser coverage. Không xóa cả file. |
| workspace/demoFonts.css | demoReference.css import; font Inter cục bộ đang dùng | Giữ; chưa có bằng chứng font/subset nào không dùng. |

design.css/reform.css/mvp.css còn selector `.demo-*` dùng chung; không phải file demo bỏ đi được chỉ dựa tên class. Tác vụ này chỉ báo cáo/đề xuất, chưa xóa CSS.

Chưa chạy toàn bộ backend pytest, Firefox/Safari, audit bảo mật ngoài các route hiện có hoặc kiểm thử tranh chấp đổi Owner trong lúc chạy engine. Không sửa test API UI-4 cũ để hợp thức hóa phạm vi Owner mới; ma trận UI-6 xác minh hợp đồng mới bằng HTTP thật. Chỉ backend QA8018 đã restart/kiểm tra; chưa restart hoặc nghiệm thu backend chính8000. Không đánh dấu bản đang chạy ở môi trường chính đã cập nhật. Mục1–8 đã có kết quả/bằng chứng trong phạm vi QA này.

---

## Bổ sung bản nháp lý do/bằng chứng và NT-07 — 15/11/2026

Đã sửa frontend, kiểm tra trên **http://localhost:5178/** với dữ liệu QA có sẵn. Không migration, không đổi quyền hoặc trạng thái lỗi nghiệm thu, không tạo dataset/run mới. Nhánh làm việc `feat/qa-drafts-nt07`, nhánh bàn giao một commit `review/qa-drafts-nt07` nối tiếp QA-1.

### Bản nháp hộp Đóng lỗi / Trả lại

- Lưu ngay từng thay đổi vào **sessionStorage**, giữ nguyên Unicode, xuống dòng và khoảng trắng. Khóa dạng `quality-handling-draft:v1:<user_id>:<dataset_id>:<run_id>:<violation_id>`; bản nháp chứa thao tác và nội dung, không lưu token/mật khẩu. Không lẫn tài khoản, lỗi, lần kiểm tra hoặc bộ dữ liệu.
- Sau401 và đăng nhập lại cùng tài khoản, tự mở hộp và khôi phục bản nháp vừa dùng **khi lỗi vẫn chờ xác minh, người dùng vẫn có quyền**. Có thông báo nội dung chưa gửi, không tự gửi lại yêu cầu. Chỉ một bản nháp gần nhất tự mở để không chồng nhiều hộp; bản nháp lỗi khác vẫn được giữ và nạp khi mở đúng thao tác của lỗi đó.
- Gửi thành công xóa nháp. Hủy/đóng hộp có thay đổi vẫn dùng xác nhận hiện có: “Tiếp tục chỉnh sửa” giữ nội dung/nháp; xác nhận bỏ thay đổi mới xóa. Gửi thất bại không xóa. Nhập rỗng bỏ nháp. Nếu sessionStorage bị chặn, không làm trắng trang; hiển thị hướng dẫn sao chép nội dung khi không lưu được.
- sessionStorage chỉ sống trong tab/phiên trình duyệt: không hứa giữ khi đóng tab, mở tab khác hoặc đóng trình duyệt. Không lưu vào localStorage hay server.

Browser dùng **vi phạm15, bộ A dataset4/đợt7/run10**, đang PENDING_RECHECK. Hai ca riêng cho Đóng lỗi và Trả lại: tạo session thử riêng → nhập lý do có xuống dòng/khoảng trắng → thu hồi **đúng session thử đó**, không thu hồi toàn bộ tài khoản → gửi nhận401 thật → đăng nhập lại qua form thật → tự mở lại đúng hộp, nội dung khớp nguyên văn → thử tiếp tục chỉnh sửa/hủy bỏ → thử xóa sau200. Không đổi các session QA của người dùng đang làm việc.

**Nhánh200 được mô phỏng tại browser để kiểm tra xóa nháp mà không đóng/trả lỗi QA**; hai401 và đăng nhập lại là HTTP thật. Không gọi đây là thử đóng lỗi thành công trên server trong lượt này. Sau browser, so toàn bộ dữ liệu hàng `data_issues` của lỗi15 trước/sau bằng nhau; trạng thái vẫn PENDING_RECHECK. Phân quyền/chuyển trạng thái server không thay đổi và không kiểm lại ở tác vụ này.

### NT-07 — đủ ba chế độ, cả hệ điều hành tối

Ảnh kiểm tra phát hiện lỗi thực: CSS demo khai báo `:root,[data-theme="light"]` được nạp sau CSS tối, nên ghi đè token màu dù lựa chọn là Tối/Hệ thống tối. Đã giới hạn lớp màu demo cho root chưa có theme hoặc theme sáng. Giữ bố cục/demo sáng; dùng lại palette tối có sẵn, không thêm theme hay thư viện.

| Chế độ hệ điều hành mô phỏng | Chọn Sáng | Chọn Tối | Chọn Hệ thống |
|---|---|---|---|
| Sáng | Nền sáng | Nền tối | Nền sáng |
| Tối | Nền sáng | Nền tối | Nền tối |

Đã chạy **cả6 tổ hợp ở1366×768 và768×768 =12 ca**. Chọn qua bàn phím, kiểm tra focus trở về nút Giao diện, aria-expanded đóng, lựa chọn lưu đúng sau reload. Chế độ Hệ thống phản ứng khi đổi OS sáng↔tối mà không reload. Ngoài data-theme/color-scheme, kiểm tra **màu tính toán thực của vùng nội dung, hộp thoại và textarea**, nền đúng sáng/tối và tương phản chữ chính/nền ≥4,5; kiểm tra trang không tràn ngang. Đây không phải audit tương phản toàn bộ phần tử của toàn ứng dụng. OS được mô phỏng bằng Chromium `color_scheme`; chưa chạy chuyển theme Windows vật lý.

Nền nội dung sáng `rgb(244,246,249)`, tối `rgb(11,15,25)`; nền hộp sáng `rgb(255,255,255)`, tối `rgb(17,24,39)`. **Sáng vẫn sáng khi OS tối**, Tối vẫn tối khi OS sáng; Hệ thống theo đúng OS.

### Kết quả thực chạy, ảnh và tự kiểm tra

```powershell
npm --prefix frontend test
# Exit1:95 tests,94 pass,1 fail,0 skipped.
# Bốn test bản nháp mới đều đạt.
npm --prefix frontend run build
# Exit0: tsc --noEmit;1962 modules; CSS91.92kB; JS410.93kB; built in660ms.
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_reason_drafts.py
# Exit0: {"draft_cases":2,"theme_cases":12,"screenshots":17}
backend/.venv/Scripts/python.exe -m py_compile scripts/verify_reason_drafts.py frontend/verify-reason-drafts.py
# Exit0, không có đầu ra lỗi.
```

Test cũ còn lỗi nguyên trạng: `HM-02D.1: Unsaved form dirty check preservation`, tìm chuỗi confirmLeave đồng bộ trong DataCheckApp cũ; không sửa/bỏ test để làm xanh. Vì vậy chưa báo toàn suite frontend đạt. Không chạy toàn bộ backend pytest do không đổi backend sản phẩm.

Browser cuối: **2 ca nháp +12 ca NT-07 đạt;0 pageerror;0 console error/warning bất ngờ**. Hai401 chủ động được phân biệt khỏi lỗi bất ngờ. Có16 ảnh ca kiểm tra và1 ảnh trước sửa theme. Lượt browser đầu dừng vì cookie test tạo sai Path, gây cookie trùng tên khi đăng nhập lại; đã sửa harness dùng Path=/api đúng backend, không sửa auth sản phẩm. Kiểm tra ban đầu chỉ dựa thuộc tính theme chưa đủ; ảnh/màu thực giúp xác minh lỗi CSS và bổ sung assertion hồi quy. [Kết quả/assertion/network](../.runtime/qa-drafts/verification.json), [log browser cuối](../.runtime/qa-drafts/browser-final.log), [bảo toàn QA](../.runtime/qa-drafts/preservation.json), [suite frontend](../.runtime/qa-drafts/frontend-final.log), [build](../.runtime/qa-drafts/build-final.log).

Ảnh: [nháp Đóng lỗi sau đăng nhập](../.runtime/qa-drafts/draft-after-login-RESOLVED.png), [nháp Trả lại sau đăng nhập/768px](../.runtime/qa-drafts/draft-after-login-IN_PROGRESS.png), [Tối trước sửa](../.runtime/qa-drafts/before-NT07-dark-1366.png), [Tối sau sửa/OS tối/768px](../.runtime/qa-drafts/NT07-os-dark-dark-768.png), [Sáng khi OS tối](../.runtime/qa-drafts/NT07-os-dark-light-1366.png), [Hệ thống khi OS tối](../.runtime/qa-drafts/NT07-os-dark-system-1366.png). Đủ12 ảnh NT07 trong cùng thư mục.

QA độc lập: tải lại tab5178, đăng nhập Steward → [lỗi15 của bộ A](http://localhost:5178/#/datasets/4/batches/7?tab=results&run_id=10) → Đóng lỗi hoặc Trả lại → nhập lý do → thu hồi phiên bằng lệnh QA-1 → bấm gửi → đăng nhập lại **trong cùng tab** → hộp tự mở lại, giữ nguyên lý do. Chỉ dùng lệnh thu hồi toàn tài khoản cho lượt QA chủ động; browser tự động chỉ thu hồi session riêng. Hủy rồi chọn Tiếp tục chỉnh sửa phải còn nháp; Hủy và xác nhận bỏ thì mở lại phải trống. Nếu QA đã đổi trạng thái lỗi15, chọn một lỗi PENDING_RECHECK khác của mình; harness hiện cố định15 và sẽ dừng rõ ràng nếu không còn điều kiện, không tự tạo fixture hay sửa dữ liệu để chạy.

File sửa: `ManualHandling.tsx`, thêm `handlingDraft.ts`, `demoReference.css`; thêm `frontend/tests/handling_draft.test.mjs`, `frontend/verify-reason-drafts.py`, `scripts/verify_reason_drafts.py`; tài liệu này. Chưa thử Firefox/Safari, browser chặn storage trên UI thật, thành công đóng/trả qua backend trong lượt này hoặc toàn bộ ứng dụng ở ba theme; các nhánh tương ứng được ghi đúng giới hạn ở trên. Chế độ Dịu mắt hiện có vẫn được giữ; không thuộc ba lựa chọn yêu cầu của NT-07 lần này.

---

## QA-1 — môi trường nghiệm thu vòng 2, 15/11/2026

**Chỉ QA:** web **http://localhost:5178/**, backend8018, database `webb_demo_ui4_try_233710`, migration0017 giữ nguyên. Công cụ mới `scripts/qa_round2.py` đối chiếu manifest/env QA, kiểm tra tên database thực và từ chối database ứng dụng; không nhận URL tùy ý. Không gọi cổng5173/8000, không kết nối database chính, không sửa mã ứng dụng hay thời hạn phiên.

### Tài khoản và dữ liệu sẵn sàng

Ba tài khoản được yêu cầu đã tồn tại trong QA: tái sử dụng đúng ID/vai trò, cấp lại ba mật khẩu ngẫu nhiên riêng32 ký tự và thu hồi phiên cũ. **Thông tin đăng nhập chỉ tại `.runtime/qa1/UI-5-credentials.txt`**, không chép nội dung vào tài liệu/log/commit. `git check-ignore` xác nhận bị bỏ qua bởi `.runtime/`; `git ls-files` không có tệp này. Không đổi tài khoản ở môi trường chính. Tài khoản Owner khác của bộ B đã tồn tại trong QA, giữ nguyên mật khẩu/vai trò.

| Bộ NT mới | Dataset | Đợt | Phiên bản | Run | Owner | Lỗi OPEN chưa ai nhận sau kiểm thử |
|---|---:|---:|---:|---:|---|---|
| NT-Phân quyền A | 4 | 7 | 11 (v1) | 10 (lần1) | ui4_owner | 14,15,16 — 3 lỗi |
| NT-Phân quyền B | 5 | 8 | 12 (v1) | 11 (lần1) | ui4_other_owner | 18,19,20,21 — 4 lỗi |

Mỗi bộ có đúng1 đợt/1 phiên bản/1 lần kiểm tra hoàn tất: **3 bản ghi,2 dòng vi phạm,4 lượt vi phạm**. Quy tắc: Họ tên không được thiếu; Mã khách hàng không trùng. Dòng1 họ tên rỗng, dòng2 họ tên ba dấu cách; mã KH001 lặp ở dòng1/2; dòng3 hợp lệ. Dùng lại chi nhánh sẵn có của QA, không thêm danh mục ngoài yêu cầu. Phân loại TEST; không bật workflow hoặc cấu hình khóa.

ID lỗi trong bảng là `quality_violations.id`. OPEN là trạng thái ngầm “Chưa xử lý”, chưa tạo `data_issues` trước khi bấm Nhận xử lý, đúng UI-4. Lỗi17 của A được dùng cho T14, hiện IN_PROGRESS do ui4_owner nhận; chỉ có1 bản ghi xử lý/1 sự kiện nhận. Giữ lịch sử thử thật này; các lỗi còn lại đủ cho QA thao tác độc lập.

URL: [A / lỗi run10](http://localhost:5178/#/datasets/4/batches/7?tab=results&run_id=10), [B / lỗi run11](http://localhost:5178/#/datasets/5/batches/8?tab=results&run_id=11), [danh sách bộ dữ liệu](http://localhost:5178/#/datasets). A/B chỉ được gán Owner như trên; QA-1 không sửa chính sách quyền. Đọc mã hiện tại cho thấy nhận lỗi kiểm theo vai trò, báo sửa kiểm theo người đã nhận, chưa có chặn theo `datasets.owner_user_id`; không đánh dấu kiểm soát phạm vi Owner A/B đã đạt.

### T14 — hai người cùng nhận một lỗi

Token đăng nhập **không nằm trong localStorage**: backend đặt cookie `datalens_session`, `HttpOnly`, `SameSite=Lax`, `Path=/api`; frontend fetch với `credentials: same-origin`. Đã xác minh thuộc tính cookie từ đăng nhập HTTP thật. Hai tab cùng profile vẫn dùng chung đăng nhập. Mở cửa sổ thường đăng nhập Owner và cửa sổ ẩn danh đăng nhập Steward, hoặc dùng hai profile trình duyệt riêng. Hai cửa sổ ẩn danh của cùng phiên có thể vẫn dùng chung cookie.

Chỉ dùng **localhost:5178** cho QA. Cookie phân theo hostname/path, không phân theo cổng; tránh mở QA bằng hostname đang dùng cho môi trường chính. Nên dùng profile QA riêng để không lẫn đăng nhập.

Chọn cùng một lỗi OPEN của A hoặc B trên hai cửa sổ; cùng bấm Nhận xử lý. Một người nhận thành công, người còn lại phải thấy thông báo lỗi đã được người khác nhận. Tải lại để kiểm tra người nhận và lịch sử.

Test API mới `backend/tests/test_qa1.py::test_two_sessions_claim_same_qa_error`: đăng nhập thật hai tài khoản, assert token khác nhau (không ghi token/hash vào log), dùng Barrier để gửi hai POST cùng endpoint. Kết quả đã chạy:

```text
POST /api/datasets/4/runs/10/violations/17/handling/claim
ui4_owner   -> 201 IN_PROGRESS
ui4_steward -> 409 ALREADY_CLAIMED
Chỉ1 data_issue và1 MANUAL_CLAIM; còn3/4 lỗi chưa nhận ở A/B.
1 passed,1 warning in7.03s
```

Khoảng gửi đo được0ms ở độ phân giải clock Windows; không suy đây là hai transaction bắt đầu tuyệt đối đồng thời. Hai yêu cầu dùng hai HTTP client/session thật và chỉ một lần nhận được ghi. [Request/response và assertion DB](../.runtime/qa1/T14-api.json), [pytest](../.runtime/qa1/T14-pytest-final.log), [JUnit](../.runtime/qa1/T14-api.xml).

### T15 — ép phiên không còn hiệu lực

Không đổi TTL8 giờ của ứng dụng. Trong cửa sổ QA, đăng nhập rồi mở tab Kết quả. Từ root repo chạy:

```powershell
backend/.venv/Scripts/python.exe -X utf8 scripts/qa_round2.py revoke --username ui4_owner
```

Lệnh chỉ thu hồi các session chưa thu hồi của tài khoản được chọn trong **DB QA cố định**, không vô hiệu hóa tài khoản/mật khẩu. Có thể thay username bằng một trong ba tài khoản thử đã cấp. Quay lại QA bấm hành động hoặc tải lại: API trả401; UI phải về đăng nhập/báo phiên hết hiệu lực. Đăng nhập lại bằng tệp riêng để tiếp tục.

Test API mới `test_revoke_qa_account_session_only` đã gọi đúng lệnh trên: trước thu hồi Owner/Viewer đều200; thu hồi3 session Owner; sau đó Owner401 `UNAUTHENTICATED`, Viewer200, Owner đăng nhập lại200. Cookie HttpOnly/path được assert trong test. **1 passed,1 deselected,1 warning in25.16s**. [Bằng chứng](../.runtime/qa1/T15-api.json), [log](../.runtime/qa1/T15-pytest.log), [JUnit](../.runtime/qa1/T15-api.xml). QA-1 chưa chạy browser riêng cho T15; hành vi UI khi401 đã có test Chromium UI-5, không tính lại thành lượt browser QA-1.

### Chạy lại và dọn sau nghiệm thu

```powershell
# Kiểm tra trạng thái hoặc khởi động lại đúng QA khi cả hai cổng đã dừng.
backend/.venv/Scripts/python.exe -X utf8 scripts/qa_round2.py status
backend/.venv/Scripts/python.exe -X utf8 scripts/qa_round2.py start

# Test HTTP thật, opt-in để suite khác không tự nhận lỗi trong QA.
$env:PYTHONPATH=(Resolve-Path backend).Path
$env:QA1_API='1'
backend/.venv/Scripts/python.exe -X utf8 -m pytest backend/tests/test_qa1.py -q --tb=short
Remove-Item Env:QA1_API
```

T14 nhận một lỗi thử thật và giữ lịch sử; chỉ chạy khi A còn ít nhất3 lỗi chưa nhận để bàn giao vẫn còn tối thiểu2. Hiện đã chạy1 lượt, có thể chạy lại thêm1 lượt; khi không đủ lỗi, test dừng rõ ràng, không tạo thêm fixture. T15 chỉ thu hồi phiên, không đổi lỗi. Cảnh báo pytest hiện hữu: Starlette/httpx deprecation. Lượt đầu thiếu PYTHONPATH dừng tại import; lượt kế tiếp phát hiện lỗi đóng/mở HTTP client trong script mới, đã sửa rồi chạy đạt; không sửa assertion test cũ để làm xanh.

**Chỉ sau nghiệm thu**, xem phạm vi rồi dọn trọn bộ hai NT vòng này và ba tài khoản thử:

```powershell
# Chỉ xem kế hoạch, không xóa.
backend/.venv/Scripts/python.exe -X utf8 scripts/qa_round2.py cleanup --delete-accounts

# Thực hiện trong transaction trên DB QA; không xóa database hoặc thư mục upload.
backend/.venv/Scripts/python.exe -X utf8 scripts/qa_round2.py cleanup --delete-accounts --execute
```

Lệnh xác thực ID/tên/phân loại từ manifest, lần FK để xóa phiên bản/dòng nguồn/quy tắc/run/vi phạm/lịch sử phụ thuộc và audit của đúng hai bộ; không suy từ tiền tố NT, không xóa QA khác hoặc chi nhánh dùng chung. Ba tài khoản đã tồn tại trước vòng này nên còn tham chiếu trong QA cũ: khi xóa tài khoản, lệnh bỏ các FK nullable Owner/người thao tác tới ba tài khoản đó, giữ bản ghi QA cũ và nhãn người trong lịch sử, xóa các session của chúng. Giữ tài khoản admin và Owner khác của B. Tệp mật khẩu vòng2 được xóa sau commit thành công.

Đã thử **`cleanup --delete-accounts --verify-rollback`**: thực sự xóa trong transaction, kiểm tra không còn hai bộ/ba tài khoản, rollback, rồi so hash **toàn bộ bảng QA trước/sau bằng nhau**. [Kết quả](../.runtime/qa1/cleanup-rollback.json), [log](../.runtime/qa1/cleanup-check.log). **Chưa commit xóa; dữ liệu/tài khoản vẫn sẵn sàng nghiệm thu.**

Backup trước cấp lại mật khẩu/tạo NT: `.backups/qa1-20261115-105010/qa.dump`, có SHA256, `pg_restore --list` đọc được và chứa users/datasets. Hướng dẫn khôi phục chỉ QA tại `.backups/qa1-20261115-105010/RESTORE.md`. Nội dung CSV ở database, không tạo file upload vật lý. Chưa thử restore bản dump vào database khác vì tác vụ giới hạn đúng database QA hiện có.

File sửa: `scripts/qa_round2.py`, `backend/tests/test_qa1.py`, tài liệu này. Nhánh làm việc `feat/qa1-round2`, nhánh bàn giao một commit `review/qa1-round2` nối tiếp UI-5; giữ index/thay đổi cũ của workspace bằng index riêng. Script kiểm tra cú pháp đạt. Không thay frontend/schema nên không chạy lại build/typecheck hoặc toàn bộ pytest ở QA-1. Mật khẩu32 ký tự là mật khẩu tạm cấp riêng vòng này, không tái sử dụng mật khẩu cũ; cơ chế hiện có **không cưỡng chế vô hiệu hóa mật khẩu sau lần đăng nhập đầu** (không bổ sung OTP trong tác vụ chuẩn bị QA). [Manifest không có mật khẩu](../.runtime/qa1/manifest.json); [kiểm tra sẵn sàng, mật khẩu không lọt vào source/tài liệu/log](../.runtime/qa1/ready.json). Mật khẩu chỉ nằm trong tệp riêng được nêu đường dẫn ở trên.

---

## UI-5 — ma trận API, phiên hết hạn và kiểm kê test, 15/11/2026

Chỉ thêm bộ kiểm tra và báo cáo; không đổi mã sản phẩm, schema, quyền hay dữ liệu nghiệp vụ. Nhánh làm việc `feat/ui5-api-audit`, nhánh bàn giao một commit `review/ui5-api-audit` (nối tiếp `review/ui4-mvp`). Dùng index riêng để giữ nguyên các thay đổi/chỉ mục đang có của workspace. Ma trận quyền được gọi bằng **HTTP thật qua httpx tới uvicorn**, không dùng UI hoặc mock quyền. Chỉ kiểm tra phản hồi hết phiên bằng Playwright/Chromium. PostgreSQL riêng từ migration sạch 0017; database/server thử được gỡ sau chạy. So sánh dữ liệu ứng dụng trước/sau giữ nguyên.

### 1. HTTP thật — vai trò × thao tác

Mỗi vai trò có user và session riêng. `GET /api/auth/me` trả 200 và được assert đúng role/user_id trước khi đo. Từng thao tác dùng vi phạm riêng và trạng thái đầu vào hợp lệ: nhận từ OPEN ngầm, báo sửa từ IN_PROGRESS, đóng/trả từ PENDING_RECHECK. Đóng/trả có ghi chú không rỗng và revision đúng; kiểm tra DB sau yêu cầu bị từ chối không đổi trạng thái.

| Vai trò | Nhận xử lý | Báo đã sửa | Đóng RESOLVED | Trả về IN_PROGRESS |
|---|---:|---:|---:|---:|
| admin | 201 | 200 | 200 | 200 |
| data_steward | 201 | 200 | 200 | 200 |
| data_owner | 201 | 200 | **403** | **403** |
| viewer | **403** | **403** | **403** | **403** |

Endpoint nhận: `POST /api/datasets/{dataset_id}/runs/{run_id}/violations/{violation_id}/handling/claim`. Ba thao tác còn lại: `PATCH .../handling/status`, body `status`, `note`, `expected_revision`.

Yêu cầu Owner thực tế: `PATCH /api/datasets/1/runs/8/violations/23/handling/status`, body `{"status":"RESOLVED","note":"Xác minh thủ công: đã đối chiếu tệp nguồn và ghi nhận bằng chứng kiểm tra.","expected_revision":2}`. Đầu vào PENDING_RECHECK, trả HTTP 403:

```json
{"error":{"code":"STEWARD_REQUIRED","message":"Chỉ Data Steward hoặc admin được xác minh, đóng hoặc trả lại lỗi."}}
```

Sau yêu cầu vẫn PENDING_RECHECK. Kiểm quyền phía server: `backend/app/services/manual_handling.py:57`, không phụ thuộc nút UI. Báo sửa Owner được thử trên lỗi chính Owner nhận; Steward/admin được thử trên lỗi Owner nhận. Không suy rộng quyền Owner đối với lỗi của người khác từ ma trận này.

### 2. Session hết hạn thật và test UI

Session hợp lệ về cấu trúc được tạo trong database thử với thời điểm tạo lùi 9 giờ; thời hạn 8 giờ giữ nguyên. Phiên hết hạn lúc **2026-11-15 02:37:04 UTC**, đo lúc **03:37:16 UTC**. Không dùng token ngẫu nhiên sai định dạng, không mock HTTP 401 hoặc đổi đồng hồ trình duyệt.

| Yêu cầu trực tiếp bằng cookie hết hạn | HTTP thật |
|---|---:|
| GET /api/auth/me | 401 |
| GET /api/datasets | 401 |
| POST .../handling/claim | 401 |
| PATCH .../handling/status → PENDING_RECHECK | 401 |
| PATCH .../handling/status → RESOLVED | 401 |
| PATCH .../handling/status → IN_PROGRESS | 401 |

Test mới `frontend/verify-ui5.py` chạy ba trường hợp: mở URL bằng phiên hết hạn tại1366 và768px đều về form đăng nhập; mở bảng lỗi bằng phiên còn hạn rồi thay cookie bằng phiên hết hạn thật, bấm Nhận xử lý → POST401, bỏ màn hình nghiệp vụ và hiện **“Phiên không còn hiệu lực. Vui lòng đăng nhập lại.”**. Chỉ một POST, không tự gửi lại, không đăng ký lỗi mới. **3 trường hợp đạt,4 ảnh,0 pageerror**. Các 401 dự kiến xuất hiện trong mạng; không gọi đây là “không có mọi console error”. Không phát hiện lỗi sản phẩm cần sửa trong tình huống này.

### 3. Một test frontend đang lỗi

`frontend/tests/hm02d1_navigation.test.mjs:107`, tên **HM-02D.1: Unsaved form dirty check preservation**. Đầu ra thực tế:

```text
not ok 53 - HM-02D.1: Unsaved form dirty check preservation
error: 'Hashchange checks confirmLeave before routing'
code: 'ERR_ASSERTION'
expected: true
actual: false
# tests 91
# pass 90
# fail 1
```

Nguyên nhân: test tĩnh tại dòng111 tìm đúng chuỗi `if (!confirmLeave())` và dòng112 tìm `if (confirmLeave()) onLogout()` trong DataCheckApp cũ. UI-4 chuyển hộp xác nhận trong trang sang bất đồng bộ; mã thực tại `DataCheckApp.tsx:105/477` dùng `if (!await confirmLeave())` và `if (await confirmLeave()) onLogout()`. Test thất bại ngay phép tìm chuỗi thứ nhất, chưa tới assertion thứ hai. Entry đang chạy là MvpApp qua SessionApp; test này cũng không kiểm tra hành vi bằng trình duyệt. Không chỉnh test, bỏ qua hay xfail để làm xanh. Hành vi Cancel/Accept/rời trang đã được thử ở UI-4; UI-5 chỉ chạy thêm trình duyệt cho hết phiên. **Toàn bộ suite frontend chưa đạt.**

### 4. Bảng phân loại đủ 67 test backend từ Bước 4

Nguồn cố định: `.runtime/item1b-final-1.xml` (40 thất bại/456 đạt) và `item1b-final-2.xml` (27 thất bại/469 đạt), lần kiểm tra 1B ngày14/11 trước UI-4. Tổng **992 =925 đạt +67 thất bại,0 bỏ qua**. Đây là kiểm kê kết quả cũ theo yêu cầu, **không phải kết quả chạy lại toàn bộ pytest trên mã hiện tại**. Đối chiếu traceback JUnit với `app/main.py`, fixture `test_nv02.seed`, test EXP01/UX04 và các ràng buộc0016/0017. Không sửa test cũ trong UI-5.

| Nhóm | Số | Phân loại | Hướng xử lý, chưa thực hiện ở UI-5 |
|---|---:|---|---|
| A | 42 | AI ngoài phạm vi MVP | Giữ route AI tắt; tách kiểm thử tính năng cũ khỏi nghiệm thu MVP sau khi xác nhận phạm vi, không mở route chỉ để test xanh. |
| B | 13 | Hợp đồng đối soát tự động/chốt đợt cũ | Không khôi phục ghép lỗi tự động/chốt đợt. Kiểm thử quyền/chuyển trạng thái còn phù hợp phải dùng API thủ công mới; không bỏ các bảo đảm quyền. |
| C | 7 | Chức năng còn liên quan, bị chặn bởi fixture/route cũ | Cần thay cách dựng dữ liệu riêng, giữ assertion xuất lỗi/lịch sử/KPI còn phù hợp. Chưa chạy tới assertion chính; chưa kết luận chức năng đạt hay hỏng. |
| D | 3 | Kỳ vọng cũ khác hợp đồng đã thay đổi rõ ràng | Đối chiếu yêu cầu 1B trước khi cập nhật test trong hạng mục riêng; giữ các kiểm tra quyền, ràng buộc và thu hồi phiên còn lại. |
| E | 2 | Dữ liệu chuẩn bị vi phạm ràng buộc hiện hành | Dựng fixture hợp lệ từ đầu; không tắt constraint/trigger. Giữ assertion chính và chạy lại sau khi sửa fixture trong hạng mục riêng. |

**Không gộp 7 test nhóm C thành “ngoài phạm vi”.** Chúng chưa kiểm tra đến phần xuất lỗi/KPI cần giữ. Riêng EXP01 không khóa đã kiểm tra được dữ liệu trước thay cấu hình nhưng bị chặn trước phần giữ nguyên lịch sử. Một số test có nhiều mục tiêu; bảng ghi điểm thất bại đầu tiên, không suy các mục tiêu còn lại đã đạt. Trường hợp AI chờ event khác lỗi HTTP trực tiếp được ghi riêng. Param dài hàng chục nghìn ký tự được rút gọn có ghi số ký tự trong bảng, nodeid đầy đủ và message nguyên văn nằm trong JSON đối chiếu.

| # | Test (module trong backend/tests) | Nhóm | Lỗi thật ngắn | Nguyên nhân đã đối chiếu |
|---:|---|:---:|---|---|
| 1 | `test_ai_dispatch.py::test_valid_no_transaction_no_writes[required-admin]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 2 | `test_ai_dispatch.py::test_valid_no_transaction_no_writes[required-data_steward]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 3 | `test_ai_dispatch.py::test_valid_no_transaction_no_writes[unique-admin]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 4 | `test_ai_dispatch.py::test_valid_no_transaction_no_writes[unique-data_steward]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 5 | `test_ai_dispatch.py::test_valid_no_transaction_no_writes[numeric_range-admin]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 6 | `test_ai_dispatch.py::test_valid_no_transaction_no_writes[numeric_range-data_steward]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 7 | `test_ai_dispatch.py::test_denied_and_unconfirmed_no_adapter` | A | assert 404 == 401 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 8 | `test_ai_dispatch.py::test_output[{"suggestions":[]}-200]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 9 | `test_ai_dispatch.py::test_output[{}-502]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 10 | `test_ai_dispatch.py::test_output[<x lặp 16385 ký tự>-502]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 11 | `test_ai_dispatch.py::test_output[{"suggestions":[],"extra":0}-502]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 12 | `test_ai_dispatch.py::test_output[not JSON-502]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 13 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-data_type]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 14 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-date_format]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 15 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-allowed_values]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 16 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-pattern]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 17 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-unknown_rule]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 18 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-data_type]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 19 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-date_format]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 20 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-allowed_values]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 21 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-pattern]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 22 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-unknown_rule]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 23 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-data_type]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 24 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-date_format]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 25 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-allowed_values]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 26 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-pattern]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 27 | `test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-unknown_rule]` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 28 | `test_ai_dispatch.py::test_failures_counted_no_retry[timeout]` | A | assert 404 == 504 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 29 | `test_ai_dispatch.py::test_failures_counted_no_retry[provider]` | A | assert 404 == 503 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 30 | `test_ai_dispatch.py::test_runtime_not_configured` | A | assert 404 == 503 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 31 | `test_ai_dispatch.py::test_revoked_during_adapter` | A | assert 404 == 401 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 32 | `test_ai_dispatch.py::test_two_requests_one_inflight` | A | assert False | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. Case này chờ threading.Event 5 giây nhưng adapter không được gọi; lỗi trực tiếp là wait(5)=False. |
| 33 | `test_ai_dispatch.py::test_user_quota_counts_errors` | A | assert 404 == 502 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 34 | `test_ai_dispatch.py::test_provider_error_mapping_survives_orchestration` | A | assert 404 == 429 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 35 | `test_quality_comparison.py::test_decimal_precision_and_same_version` | E | sqlalchemy.exc.IntegrityError: (psycopg.errors.CheckViolation) Run scope and number are immutable | Test UPDATE dataset_version_id của lần kiểm tra đã có; trigger 0016 chặn Run scope and number are immutable. Cần tạo hai run đúng phiên bản ngay từ đầu. |
| 36 | `test_report_excel.py::test_forbidden_role_and_revoked_session` | D | AssertionError: assert 200 == 403 | Test đòi Viewer đọc báo cáo phải 403; Viewer chỉ xem được cấp đọc theo 1B, thực nhận 200. Nhánh session bị thu hồi phía sau chưa chạy trong test này. |
| 37 | `test_reform.py::test_ct02_explicit_classification_filters_both_numerator_and_denominator` | E | assert 409 == 201 | make() tạo ba dataset cùng tên Reform fixture; bản sau trả 409 theo unique index 0017 trước khi kiểm tra tử số/mẫu số. |
| 38 | `test_ux04.py::test_quality_totals_separate_from_issues_and_completion` | C | assert 404 == 200 | Fixture seed() từ test_nv02 gọi /identity đã tắt, trả 404 trước các assertion xuất lỗi/KPI. Một số assertion chốt đợt/đối soát tự động trong cùng test cũng thuộc phạm vi cũ; cần tách khỏi kiểm tra công thức còn dùng. |
| 39 | `test_ux04.py::test_summary_uses_fixed_batch_queries_and_unenabled_is_explicit` | C | assert 404 == 200 | Fixture seed() từ test_nv02 gọi /identity đã tắt, trả 404 trước các assertion xuất lỗi/KPI. Một số assertion chốt đợt/đối soát tự động trong cùng test cũng thuộc phạm vi cũ; cần tách khỏi kiểm tra công thức còn dùng. |
| 40 | `test_ux04.py::test_failed_latest_run_blocks_completion_without_changing_quality_totals` | C | assert 404 == 200 | Fixture seed() từ test_nv02 gọi /identity đã tắt, trả 404 trước các assertion xuất lỗi/KPI. Một số assertion chốt đợt/đối soát tự động trong cùng test cũng thuộc phạm vi cũ; cần tách khỏi kiểm tra công thức còn dùng. |
| 41 | `test_ai_preview.py::test_preview_and_confirmation[True-True-admin]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 42 | `test_ai_preview.py::test_preview_and_confirmation[True-True-data_steward]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 43 | `test_ai_preview.py::test_preview_and_confirmation[False-False-admin]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 44 | `test_ai_preview.py::test_preview_and_confirmation[False-False-data_steward]` | A | assert 404 == 200 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 45 | `test_ai_preview.py::test_denied_before_payload` | A | AssertionError: assert 404 == 401 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 46 | `test_ai_preview.py::test_configuration_input_limits_and_rate` | A | assert 404 == 503 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 47 | `test_ai_preview.py::test_payload_limits_revoked_session_and_secret_rotation` | A | assert (404 == 422) | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 48 | `test_ai_preview.py::test_503_and_preauth_rejection` | A | AssertionError: assert 404 == 403 | Router AI không được đăng ký trong app MVP: yêu cầu HTTP gặp 404 trước adapter. |
| 49 | `test_nv02.py::test_lifecycle_reorder_rechecks_failure_and_completion` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 50 | `test_nv02.py::test_same_run_idempotency_and_key_zero` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 51 | `test_nv02.py::test_same_file_config_edit_does_not_duplicate_or_resolve` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 52 | `test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\n,X,2,Able\nB,X,3,Bee\nC,X,8,Cee\n-IDENTITY_MISSING]` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 53 | `test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\nA,X,2,Able\nA,X,3,Bee\nC,X,8,Cee\n-IDENTITY_DUPLICATE]` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 54 | `test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\nB,X,3,Bee\nC,X,8,Cee\n-RECORD_MISSING_OR_KEY_CHANGED]` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 55 | `test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\nZ,X,2,Able\nB,X,3,Bee\nC,X,8,Cee\n-RECORD_MISSING_OR_KEY_CHANGED]` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 56 | `test_nv02.py::test_identity_and_rule_changes_preserve_evidence` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 57 | `test_nv02.py::test_unbound_old_rows_never_auto_acquire_identity` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 58 | `test_nv02.py::test_roles_transitions_ignore_and_exception_completion` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 59 | `test_nv02.py::test_completion_conflicts_serialize[upload]` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 60 | `test_nv02.py::test_completion_conflicts_serialize[rule]` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 61 | `test_nv02.py::test_running_run_blocks_completion` | B | assert 404 == 200 | seed() gọi PUT /api/datasets/{id}/identity trả 404; kiểm tra hợp đồng workflow tự động cũ chưa tới phần chính. |
| 62 | `test_exp01.py::test_composite_snapshot_survives_identity_and_metadata_changes` | C | assert 404 == 200 | Fixture seed() từ test_nv02 gọi /identity đã tắt, trả 404 trước các assertion xuất lỗi/KPI. |
| 63 | `test_exp01.py::test_reordered_rows_and_formula_like_keys_are_exact_source_cells` | C | assert 404 == 200 | Fixture seed() từ test_nv02 gọi /identity đã tắt, trả 404 trước các assertion xuất lỗi/KPI. |
| 64 | `test_exp01.py::test_no_identity_does_not_borrow_configuration_created_later` | C | AssertionError: assert 404 == 200 | Đã kiểm tra xuất không có khóa trước đó; thất bại khi PUT /identity trả 404, nên các assertion giữ nguyên lịch sử sau đổi khóa chưa được chạy. |
| 65 | `test_exp01.py::test_unfinished_run_and_additive_snapshot_persistence` | C | assert 404 == 200 | Fixture seed() từ test_nv02 gọi /identity đã tắt, trả 404 trước các assertion xuất lỗi/KPI. |
| 66 | `test_dataset_metadata.py::test_invalid_input_and_ownership` | D | AssertionError: assert 409 == 422 | Test đòi 422 khi đổi tên; 1B cho sửa tên nhưng trường đang có quy tắc phải trả 409. Thực nhận 409 đúng nhánh bảo vệ trường. |
| 67 | `test_data_model_postgres.py::test_storage_and_constraints_rollback` | D | sqlalchemy.exc.IntegrityError: (psycopg.errors.UniqueViolation) duplicate key value violates unique constraint "uq_datasets_active_name" | Fixture chèn hai dataset tên demo; unique index lower(name) của 0017 chặn bản thứ hai. Test cũ chưa dự liệu IntegrityError; phần kiểm tra khác phía sau chưa chạy. |

### 5. Lệnh và đầu ra chạy thật của UI-5

```powershell
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui5.py
```

```text
role | claim | report | resolve | return
admin | 201 | 200 | 200 | 200
data_steward | 201 | 200 | 200 | 200
data_owner | 201 | 200 | 403 | 403
viewer | 403 | 403 | 403 | 403
Expired token:6/6 direct requests returned401
{"passed": 3, "screenshots": 4}
Application unchanged; temporary database removed
UI5_VERIFY_EXIT=0
```

```powershell
npm --prefix frontend test
# Exit 1: 91 tests,90 pass,1 fail,0 skipped
npm --prefix frontend run build
# Exit 0: tsc --noEmit; vite:1961 modules; JS409.27kB; built in839ms
backend/.venv/Scripts/python.exe -m py_compile scripts/verify_ui5.py frontend/verify-ui5.py
# Exit 0, không có đầu ra lỗi
```

Script dùng Python Playwright đã cài tại `D:/GeminiRunner/.venv/Scripts/python.exe`; máy khác truyền `--playwright-python <đường dẫn>`. Runner tạo server, user/session và dữ liệu thử riêng, không cần mở giao diện để đo ma trận quyền. Cần PostgreSQL có quyền tạo database thử, dependency backend/frontend đã cài. Không ghi cookie/token hoặc mật khẩu vào bằng chứng. Chạy lại tạo cổng/ID riêng; URL thử chỉ tồn tại trong lượt chạy và được lưu trong server log/network, không hứa URL tạm còn hoạt động sau bàn giao.

Bằng chứng: [log API/browser](../.runtime/ui5/verification-final.log), [toàn bộ16 request/response](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/api-matrix.json), [danh tính bốn vai trò](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/authenticated-roles.json), [yêu cầu chuẩn bị trạng thái riêng](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/preparation.json), [6 phản hồi hết hạn/thời gian](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/expired-api.json), [browser/network/assertion](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/browser/verification.json), [bảo toàn DB](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/preservation.json), [test frontend](../.runtime/ui5/frontend-tests.log), [build](../.runtime/ui5/build.log), [67 nodeid/message đầy đủ và SHA256 JUnit](../.runtime/ui5/classification-67.json). JUnit gốc: [phần1](../.runtime/item1b-final-1.xml), [phần2](../.runtime/item1b-final-2.xml).

Ảnh: [trước hết phiên1366](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/browser/before-expiry-1366.png), [sau hết phiên/cảnh báo1366](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/browser/expired-during-action-1366.png), [mở bằng phiên hết hạn1366](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/browser/expired-on-entry-1366.png), [768px](../.runtime/webb_ui5_test_e7e9023403d9497289d7e5cc7cf108b2/browser/expired-on-entry-768.png).

File thay đổi UI-5: `scripts/verify_ui5.py`, `frontend/verify-ui5.py`, tài liệu này. Không migration hay sửa mã ứng dụng. Chưa chạy lại toàn bộ backend pytest, chưa sửa67 test cũ hoặc test frontend còn lỗi, chưa kiểm tra Firefox/Safari/đa tab hết phiên đồng thời. Chỉ đóng/trả ở ma trận với trạng thái và ghi chú hợp lệ; các nhánh thiếu ghi chú, tranh chấp đã có test UI-4 nhưng không tính vào16 yêu cầu đo ở đây.

---

## UI-4 — giao diện MVP A–D, 14/11/2026

Đã triển khai đúng A–D trên nhánh làm việc feat/ui4-mvp. Không migration, không bật workflow/khóa hay thay dữ liệu sẵn có. Web ứng dụng **http://127.0.0.1:5173/**; backend8000 đã khởi động với API xử lý lỗi mới. [Bảo toàn ứng dụng](../.runtime/ui4/application-proof.json): mọi ô gốc giữ nguyên,12 đợt/0 bật theo dõi,0 cấu hình định danh,0 lỗi tự đăng ký; run97=6 bản ghi/4 dòng lỗi/4 lượt vi phạm, run98=6/0/0.

### Thay đổi

- **A:** thay toàn bộ5 confirm() bằng hộp xác nhận trong trang. Mặc định focus ở “Tiếp tục chỉnh sửa”, có focus ring, Tab/Shift+Tab giữ trong hộp, Escape tương đương hủy. Hủy giữ form; xác nhận bỏ thay đổi mới đóng/rời trang. Form sạch hoặc lưu thành công không hỏi thừa. Hủy điều hướng khôi phục URL và nội dung; chấp nhận rời trang đóng form đúng. Giữ cảnh báo gửi lại upload có phản hồi chưa xác định; không xóa cơ chế kiểm tra phiên bản đã lưu/chặn gửi lặp. `beforeunload` cho đóng/reload tab có thay đổi chưa lưu vẫn do trình duyệt xử lý; không hứa thay hộp hệ thống này bằng nội dung trong trang.
- **B:** form tạo/sửa dataset chọn Owner từ `/api/owners`; hiển thị username Owner ở danh sách/chi tiết. Chỉ gắn tài khoản được chọn; không đoán từ văn bản Owner cũ. Tab Trường hiển thị tên, kiểu cấu hình, mô tả và Bắt buộc. Bắt buộc tính từ required đang bật trong **phạm vi quy tắc được chọn** (quy tắc mẫu hoặc một đợt), không lưu is_required hoặc suy từ toàn bộ các đợt. Kiểu chưa khai báo hiển thị rõ. Admin/Steward sửa mô tả; hủy giữ nội dung. Nhãn Field có liên kết truy cập ổn định, không lấy giá trị textarea/select làm tên điều khiển.
- **C:** lỗi chưa đăng ký hiển thị “Chưa xử lý”. GET chỉ đọc. Chỉ khi nhận lỗi mới tạo data_issues và IssueEvent MANUAL_CLAIM chứa người nhận/thời điểm. Tận dụng bảng cũ, khóa QualityViolation bằng FOR UPDATE và khóa duy nhất hiện có, lần nhận sau trả409 kèm người nhận. Khóa nội bộ manual-violation:<violation_id> gắn đúng một vi phạm của đúng lần kiểm tra. Không bật workflow, không yêu cầu định danh, không đối soát/ghép lỗi qua phiên bản. Người nhận báo đã sửa chuyển PENDING_RECHECK; đây chưa phải xác minh. Steward/admin đóng/trả lại từ PENDING_RECHECK, bắt buộc ghi lý do và ghi chú/bằng chứng khi đóng. Các thay đổi trạng thái và người/thời điểm/lý do lưu vào lịch sử/audit. Lần kiểm tra/vi phạm gốc không bị chỉnh sửa; nhận file mới hoặc chạy lại không tự đóng/mở/đổi lỗi cũ.
- **D:** nhãn required thống nhất “Không được thiếu”, gỡ NOT_NULL khỏi nhãn nguồn frontend. “Tải bản đã sửa” chỉ xuất hiện một lần tại tab Phiên bản; hành động đầu trang kết quả dẫn tới xem lỗi. So sánh lấy lại danh sách completed khi mở, giữ lựa chọn A/B hợp lệ trong URL. Menu hẹp đóng mặc định, có overlay mờ và Escape. Bảng cuộn trong vùng riêng; chữ ở các thành phần bổ sung tối thiểu14px.

API mới: `GET /api/datasets/{dataset_id}/runs/{run_id}/handling`; `POST .../violations/{violation_id}/handling/claim`; `PATCH .../violations/{violation_id}/handling/status` với status/note/expected_revision. Không đăng ký lại router workflow cũ, không thêm chốt/mở lại/ngoại lệ.

### Ma trận quyền đã kiểm tra ở server

Các ô là HTTP khi tài nguyên tồn tại và trạng thái đầu vào hợp lệ; đóng/trả lại có lý do, revision đúng.

| Thao tác | admin | data_steward | data_owner | viewer | data_manager |
|---|---:|---:|---:|---:|---:|
| Xem lỗi/trạng thái/lịch sử |200|200|200|200|403|
| Nhận lỗi chưa đăng ký |201|201|201|403|403|
| Báo đã sửa lỗi mình nhận |200|200|200|403|403|
| Báo đã sửa lỗi người khác nhận |200|200|403|403|403|
| Trả PENDING_RECHECK về IN_PROGRESS |200|200|403|403|403|
| Đóng PENDING_RECHECK thành RESOLVED |200|200|403|403|403|
| Tạo dataset có Owner |201|201|403|403|403|
| Sửa Owner/mô tả trường |200|200|403|403|403|

Steward/admin gửi đóng/trả lại thiếu lý do:422. Revision cũ hoặc chuyển không hợp lệ:409. Hai Owner nhận cùng một lỗi: chính xác một201 và một409, một bản ghi và một sự kiện nhận. Server chặn Owner khác báo đã sửa; GUI cũng ẩn thao tác này. UI kiểm tra riêng viewer chỉ xem. Ma trận nhận/đóng/trả lại, quyền Owner/field được tham số hóa trong `backend/tests/test_ui4.py`; quyền supervisor báo đã sửa thay người nhận dùng cùng nhánh server, được kiểm tra bằng6 ca API bổ sung cho mọi vai trò và Owner khác; không coi đó là một lượt nhận việc mới.

### Kiểm thử thực chạy và lệnh

```powershell
$env:PYTHONPATH='backend;backend/tests;scripts'
$env:RUN_POSTGRES_TESTS='1'
backend/.venv/Scripts/python.exe -X utf8 -m pytest backend/tests/test_ui4.py backend/tests/test_item1b.py backend/tests/test_mvp.py backend/tests/test_quality_rules.py -q --tb=short --junitxml=.runtime/ui4/api-final.xml
```

Đầu ra: **42 passed,1 warning in119.15s**; gồm22 test UI4 và20 test hồi quy. Sau đó chạy thêm `python -m pytest backend/tests/test_ui4.py -k test_matrix_report_assigned_error -q --tb=short`: **6 passed,22 deselected,1 warning in17.66s** ([log](../.runtime/ui4/api-report-matrix.log)). Tổng48 test khác nhau đã đạt; không cộng hai lần các case. Toàn bộ28 case UI4 đã được chạy qua hai lượt này. PostgreSQL riêng từng fixture, quyền dùng session thật, không mock role. Cảnh báo hiện hữu Starlette/httpx deprecation. [Log](../.runtime/ui4/api-final.log), [JUnit](../.runtime/ui4/api-final.xml).

```powershell
npm --prefix frontend test
npm --prefix frontend run build
```

Frontend **91 test:90 passed,1 failed,0 skipped**. Test cũ `HM-02D.1: Unsaved form dirty check preservation` kiểm tra nguyên chuỗi `if (!confirmLeave())` và `if (confirmLeave()) onLogout()` trong DataCheckApp cũ; triển khai mới bắt buộc await để chờ hộp xác nhận trong trang. Giữ nguyên test cũ, không bỏ/xfail hay thêm chuỗi giả để chuyển xanh. Hai test mới kiểm tra promise xác nhận/hủy và chống câu hỏi lặp đều đạt; browser kiểm tra hành vi thực. Vì vậy **chưa thể gọi toàn bộ test frontend đạt**. [Log đầy đủ](../.runtime/ui4/frontend-final.log). TypeScript và production build đạt; JS409.27kB, không thêm thư viện. [Build](../.runtime/ui4/build-final.log).

```powershell
backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui4.py
```

Script tạo PostgreSQL/server/cookie QA riêng, seed từ script Tồn kho riêng, chạy `frontend/verify-ui4.py`, gỡ server và database thử sau cùng; so hash database ứng dụng. Dùng Playwright Python có sẵn tại D:/GeminiRunner/.venv; máy khác truyền `--playwright-python <python-đã-cài-playwright>`. Không cài dependency vào ứng dụng. Cache Vite thử riêng, không dùng chung cache server ứng dụng. **Kết quả cuối: 7 nhóm đạt/11 ảnh, có Tab/Shift+Tab/focus/Enter/Escape, database ứng dụng giữ nguyên và database thử đã gỡ**. [Log chạy lại độc lập](../.runtime/ui4/reproducible-browser-final.log), [verification cuối](../.runtime/webb_ui4_test_73607eaceced4eb09f88766a77bbcc70/artifacts/after/verification.json), [preservation cuối](../.runtime/webb_ui4_test_73607eaceced4eb09f88766a77bbcc70/preservation.json).

Lượt QA còn giữ server để nghiệm thu: **7 nhóm đạt**,11 ảnh; thêm2 ảnh smoke/focus cuối. Chromium headless1366×768 và768×768. Đã chạy: Owner tạo/sửa/list/detail; field kiểu/mô tả/bắt buộc theo scope; form sạch, form dirty, hủy/tiếp tục/đóng, lỗi409 giữ nội dung; rời trang Cancel/Accept, Back/reload; tranh chấp hai tab, Owner báo sửa, Steward trả lại/đóng bắt buộc ghi chú, lịch sử; viewer; POST upload bị mất phản hồi trước khi gửi và sau commit thật, dùng v2 đã lưu không tạo v3; chạy bản mới và giữ lỗi cũ; So sánh nhận lượt mới/giữ A; menu/overlay/Escape và không tràn ngang trang. Native dialog **0**, JS/React error/warning bất ngờ **0**. Có2 console409 chủ động kiểm tra tên trùng/tranh chấp và2 net::ERR_FAILED do tiêm mất phản hồi; không gọi đây là không có mọi console error. [Verification](../.runtime/ui4/artifacts/after/verification.json), [log](../.runtime/ui4/after.log), [smoke](../.runtime/ui4/smoke.log).

### URL và bước QA độc lập

Web QA **http://localhost:5178/**, API8018, database hiện tại trong [manifest](../.runtime/ui4/manifest.json). Đăng nhập ui4_admin hoặc ui4_owner/ui4_steward/ui4_viewer; mật khẩu trong [login.txt](../.runtime/ui4/login.txt), không đưa vào log. Đây là DB riêng; không đổi DATABASE_URL ứng dụng.

- [Dataset1 / Owner](http://localhost:5178/#/datasets/1/batches) và [tab Trường](http://localhost:5178/#/datasets/1/batches?tab=fields). Mở Sửa bộ dữ liệu, sửa bản nháp rồi Hủy: chọn tiếp tục phải giữ nguyên; xác nhận bỏ mới đóng. Dataset2 **Đối chiếu dữ liệu chi nhánh** do test tạo có Owner ui4_steward, dùng để kiểm tra Owner/list/edit.
- [Lỗi run3](http://localhost:5178/#/datasets/1/batches/2?tab=results&run_id=3): nguồn3 bản ghi/2 dòng lỗi/4 vi phạm. Vi phạm5 đã được ui4_owner nhận/báo sửa, ui4_steward trả lại rồi đóng kèm ghi chú; lịch sử còn đủ. Các lỗi khác chưa đăng ký, có thể nhận để QA độc lập. Chọn viewer không có nút thao tác. File/lượt kiểm tra cũ vẫn giữ4 vi phạm dù một lỗi đã đóng thủ công.
- [Phiên bản](http://localhost:5178/#/datasets/1/batches/2?tab=intake): cóv2 sạch sau thử mất phản hồi; một nút Tải bản đã sửa. [So sánh](http://localhost:5178/#/datasets/1/batches/1?tab=compare&a=1&b=2) giữ lựa chọn và có lần3 cùng phiên bản2 trong danh sách sau test.

Ảnh đối chiếu: [trước dataset1366](../.runtime/ui4/artifacts/before/dataset-1366.png), [sau Owner1366](../.runtime/ui4/artifacts/after/owner-detail-1366.png); [trước lỗi1366](../.runtime/ui4/artifacts/before/errors-1366.png), [sau lỗi/admin1366](../.runtime/ui4/artifacts/after/errors-admin-1366.png); [xác nhận trong trang](../.runtime/ui4/artifacts/after/inline-confirmation-1366.png), [lịch sử Steward](../.runtime/ui4/artifacts/after/steward-history-1366.png), [tranh chấp](../.runtime/ui4/artifacts/after/claim-conflict-1366.png), [Trường768](../.runtime/ui4/artifacts/after/fields-768.png), [lỗi768](../.runtime/ui4/artifacts/after/errors-768.png), [menu768/overlay](../.runtime/ui4/artifacts/after/menu-open-768.png).

### File và giới hạn

Backend: thêm routers/services manual_handling.py; main.py, access.py; issue_workflow.py loại lỗi thủ công khỏi đối soát cũ. Không schema mới; tận dụng DataIssue/IssueEvent và audit0017. Frontend: confirmationState.ts, ConfirmationHost.tsx, ui.tsx, main.tsx; DatasetFields.tsx, ManualHandling.tsx, MvpApp.tsx, Violations.tsx; UploadDialog.tsx, Results.tsx, DataCheckApp.tsx chuyển các chỗ confirm cũ sang await; EditDialogs.tsx nhãn quy tắc; mvp.css; API auth.ts/datasets.ts. Test: test_ui4.py, conftest.py, ui4.test.mjs, verify-ui4.py, scripts/verify_ui4.py; tài liệu này. Không sửa assertion test cũ.

Chưa kiểm tra Firefox/Safari, screen reader, tải lớn, toàn bộ backend pytest; không lặp toàn bộ chuỗi đóng/trả lại ở768 (đã kiểm tra bố cục/scroll/menu/Trường/lỗi tại768; hành động đầy đủ tại1366). Test frontend còn1 lỗi tĩnh nói trên. Không xóa NT-Tồn kho hoặc thay dữ liệu ứng dụng để nghiệm thu; chỉ A–D theo phạm vi mới. Chưa xác nhận lỗi tab/công cụ QA của UI3 đã hết; UI4 kiểm tra bằng Playwright độc lập và đã thay các confirm gốc. Các database thử chuẩn bị/attempt chỉ nằm ngoài database ứng dụng; server QA5178 còn để QA đọc/thao tác riêng, script chạy độc lập tự xóa DB thử của nó.

---

## Hạng mục1B — schema và dịch vụ backend, 14/11/2026

Bản này chỉ sửa backend, không thay giao diện/engine, tên bảng/cột hoặc dữ liệu QA. Dựa trên0016: quy tắc mẫu có batch_id=NULL; dữ liệu ứng dụng trước sửa có28 quy tắc thuộc đợt,0 quy tắc mẫu; chưa có API xóa; tên dataset chưa duy nhất. Đã kiểm tra tên trùng bằng lower(name), kết quả0 nhóm, không đổi tên dữ liệu cũ.

### Schema/API đã bổ sung

- Migration **0017_mvp_schema.py**: `dataset_columns.data_type` nullable với5 giá trị text/integer/decimal/date/boolean; giữ description đã có; **không thêm is_required**. Tính bắt buộc tiếp tục dựa vào quy tắc required đang bật của phạm vi đang xem.
- `datasets.is_deleted` NOT NULL DEFAULT false, unique index `lower(name) WHERE is_deleted=false`. Migration khóa bảng trước kiểm tra tên trùng; nếu có thì raise kèm danh sách ID/tên, rollback toàn bộ, không tự sửa. Unique index bảo vệ cả giao dịch đồng thời. Tạo/sửa trùng tên trả409 `DATASET_NAME_EXISTS`. Tên của bản đã xóa có thể dùng cho bản ghi mới; không ghép lịch sử hai bản ghi.
- Thêm viewer trong model, constraint, API quản trị tài khoản và kiểm tra quyền: chỉ GET/HEAD/OPTIONS. Giữ data_manager chỉ xem tổng hợp và quyền Owner hiện tại.
- `audit_logs(user_id,action,object_type,object_id,created_at)` có id/FK/index; trigger cùng transaction ghi CREATE/UPDATE/DELETE cho datasets, dataset_columns, quality_rules; ghi STATUS_CHANGE từ issue_events. Xóa mềm ghi DELETE. Request có user_id thực; tác vụ hệ thống không có người thực hiện lưu NULL. Bản sao quy tắc và trường tạo từ CSV cũng có audit. Không ghi audit giả cho dữ liệu lịch sử, không lưu giá trị CSV/mật khẩu trong audit. Rollback không để lại log; timestamp-only cập nhật dataset khi nhận phiên bản không bị ghi thành sửa metadata.
- Index `datasets.owner_user_id`, `issue_events.issue_id`.
- `DELETE /api/datasets/{dataset_id}`: xóa mềm, admin/steward; Owner/viewer/Manager bị403. Danh sách/tổng hợp không lấy dataset đã xóa; URL chi tiết, phiên bản, lần kiểm tra và xuất JSON/Excel/CSV lỗi trả404 cho dataset đã xóa. Lịch sử vẫn nằm nguyên trong DB.
- Quy tắc kiểm tra mọi tên trong JSON columns thuộc đúng dataset_columns qua bộ kiểm tra sẵn có; API create/patch/list thêm `rule_group`: required→missing, unique→duplicate,5 loại còn lại→invalid_format. Không thêm rule_type format, không đổi7 loại/quy tắc hiện có.
- `POST /datasets/{id}/columns`, `PATCH/DELETE /datasets/{id}/columns/{column_id}` và DELETE quy tắc cấp mẫu/đợt: trường đang được bất kỳ quy tắc nào tham chiếu, kể cả mẫu hoặc tắt, bị409 `COLUMN_USED_BY_RULE` kèm tên quy tắc. Khóa dataset thống nhất với ghi quy tắc để không lọt tham chiếu do thao tác đồng thời. Việc thêm/xóa trường khi đã có phiên bản bị chặn để giữ cách đọc dữ liệu gốc; sửa mô tả/kiểu vẫn được theo quyền hiện tại. Snapshot engine không thêm data_type và không bị viết lại.

**Downgrade có dữ liệu:** đây là rollback tương thích: `alembic downgrade -1` hạ mốc0017→0016 và **giữ các cột/bảng/index/trigger mới**, không bỏ metadata, viewer, cờ xóa mềm hoặc nhật ký. Nâng lại0017 chạy lặp an toàn. DB rỗng mới gỡ các phần bổ sung. Không coi thao tác này là khôi phục schema0016 nguyên dạng khi có dữ liệu. Đã chạy down/up thật trên DB demo có7 phiên bản và audit, hash mọi bảng không đổi.

### File sửa của riêng hạng mục

`backend/migrations/versions/0017_mvp_schema.py`; `models.py`, `main.py`, `access.py`; routers `datasets.py`, `rules.py`, `admin_users.py`; services `audit_context.py`, `dataset_metadata.py`, `dataset_catalog.py`, `dataset_import.py`, `data_batches.py`, `batch_dashboard.py`, `quality_rules.py`, `quality_history.py`, `quality_summary.py`, `quality_comparison.py`, `quality_trend.py`, `error_export.py`, `csv_scope.py`, `issue_workflow.py`; `backend/tests/test_item1b.py`, `conftest.py`; `scripts/seed_inventory.py`, `migrate_item1b.py`; README và tài liệu này. Các thay đổi frontend/seed QA cũ đã có trước hạng mục không thuộc commit1B.

### Backup và triển khai

Backup **`.backups/item1b-20261114-181507/`**: database.dump đã restore thật vào DB tạm và so hash; manifest/RESTORE ghi trước khi nâng schema, result xác nhận các ô gốc không đổi. CSV nằm trong dataset_rows, không có file upload vật lý phải chuyển/xóa. Khôi phục dump vào DB khác bằng pg_restore qua stdin nhị phân, so manifest bằng nv01_migrate.snapshot rồi mới đổi DATABASE_URL; dump ở0016, dùng code tương ứng hoặc nâng0017. Không ghi đè DB ứng dụng.

Đã áp dụng0017 và khởi động backend8000, web5173 giữ nguyên cấu hình. Không seed vào DB ứng dụng. Dữ liệu61/đợt46/run97–98 giữ nguyên; số thứ tự và snapshot không đổi. [Kết quả migration](../.runtime/item1b-migration.json).

### Seed Tồn kho độc lập

Lệnh thực chạy hai lần:

```powershell
backend/.venv/Scripts/python.exe -X utf8 scripts/seed_inventory.py --database webb_demo_inventory_1b
```

Database **webb_demo_inventory_1b** riêng, không thay DATABASE_URL của server. Seed dùng khóa advisory để tránh hai tiến trình seed cùng lúc, từ chối DB ứng dụng, không ghi đè dataset trùng tên khác chủ/phân loại. Tài khoản Owner riêng inventory_owner với mật khẩu ngẫu nhiên; không thay tài khoản hiện có, không xuất mật khẩu. Nhãn TEST loại khỏi báo cáo nghiệp vụ mặc định.

Kết quả:1 dataset **Tồn kho**,4 trường có mô tả/data_type,5 chi nhánh;3 quy tắc mẫu required/unique/date_format ISO, sao chép qua create_batch(copy_template_rules=True) thành15 quy tắc riêng.5 đợt có7 phiên bản,5 lần kiểm tra,12 lượt vi phạm lưu trong lịch sử. Có đợt sạch, đợt còn lỗi và đợt bản hiện hành chưa kiểm tra. Kết quả hiện hành đủ điều kiện:9 bản ghi,2 dòng vi phạm,4 lượt vi phạm. Bản sửa chưa kiểm tra không dùng kết quả cũ. Không sinh số liệu UI giả.

CLI hai lần và snapshot mọi bảng giống hệt: [lần1](../.runtime/item1b-seed-1.log), [lần2](../.runtime/item1b-seed-2.log), [proof](../.runtime/item1b-seed-proof.json). Không mở thêm server/UI demo; muốn dùng API trên DB này phải khởi động backend riêng với DATABASE_URL riêng, không đổi kết nối server ứng dụng.

### Kiểm thử thực chạy

- `RUN_POSTGRES_TESTS=1`, `PYTHONPATH=backend;backend/tests;scripts` trong PowerShell; database tạm riêng theo fixture, không skip PostgreSQL.
- `python -m pytest backend/tests/test_item1b.py -q`: **5 passed**,1 warning,15.76s (sau đó có thay đổi nhỏ kiểm tra đúng scope quy tắc, được bao phủ lại trong lượt toàn bộ cuối). Test gồm seed lặp so hash, partial-unique/soft-delete/report404, guard trường/quy tắc, audit CRUD/rollback và trạng thái lỗi, tài khoản viewer/Owner/Manager thật, downgrade DB có metadata/viewer/log; preflight trùng tên dừng không thay dữ liệu.
- `python -m pytest backend/tests/test_item1b.py backend/tests/test_auth_api.py backend/tests/test_quality_rules.py backend/tests/test_quality_report.py -q`:30 passed,1 warning,67.49s. [Log](../.runtime/item1b-regression.log).
- `python -m pytest -q`: lượt đầu **914 passed,77 failed**,1 warning,577.38s; không sửa/bỏ test cũ để chuyển xanh. Đã sửa hồi quy kiểm tra URL không hợp lệ và truy vấn lặp; [7 test xác minh](../.runtime/item1b-path-regression.log) đều đạt. Sửa thêm ngữ cảnh audit cho GET để giữ báo cáo read-only và thứ tự SET TRANSACTION của CSV.
- **Kết quả toàn bộ trên mã cuối: **925 passed,67 failed,0 skipped** (992 test), cả5 test1B đạt.** Thu thập toàn bộ992 test; chia theo module thành2 tiến trình pytest độc lập trên DB tạm để chạy hết, không loại test nào. Danh sách/tổng kiểm chứng trong [partition](../.runtime/item1b-all-partition.json); [log nhóm1](../.runtime/item1b-final-1.log), [log nhóm2](../.runtime/item1b-final-2.log). [Tổng hợp JUnit](../.runtime/item1b-all-tests-summary.json) kiểm chứng đủ992 test. Nhóm1:40 failed,456 passed,433.14s; nhóm2:27 failed,469 passed,379.74s. Mỗi nhóm có1 warning deprecation Starlette/httpx.
- Thực chạy Alembic CLI trên DB demo có dữ liệu: [downgrade -1](../.runtime/item1b-populated-down.log), [upgrade head](../.runtime/item1b-populated-up.log), đều exit0; [hash proof](../.runtime/item1b-populated-proof.json).
- Đối chứng5 test trên nguồn trước hạng mục và migration0016:3 đạt;2 đã lỗi trước (AI route bị tắt, sửa version_id của run bị trigger0016 cấm). Không nới lỏng snapshot/trigger hoặc mở lại AI/workflow để chữa test ngoài phạm vi. [Log đối chứng](../.runtime/item1b-before-comparison.log).

**Phân loại67 test chưa đạt:**42 AI (34 dispatch,8 preview) và20 workflow/identity/đối soát (13 NV02,4 EXP01,3 UX04) gọi router đã bị tắt ở bản CSV MVP trước hạng mục;1 test so sánh cố đổi dataset_version_id của run bị trigger0016 cấm (đối chứng trước sửa cũng lỗi).4 test có kỳ vọng cũ mâu thuẫn yêu cầu1B: test_storage_and_constraints_rollback cho tạo hai dataset cùng tên; test_ct02 dùng cùng tên cho3 dataset; test_invalid_input_and_ownership cho rằng API chưa hỗ trợ đổi tên trường nên chờ422 thay vì409 khi bị quy tắc dùng; test_forbidden_role_and_revoked_session chờ viewer bị403 khi xem báo cáo nhưng yêu cầu mới cho phép xem200. Không sửa, skip hay xfail các test cũ này. Quyền viewer thật, tên duy nhất và guard trường được xác nhận riêng bằng test1B. Cần bảo trì các test hợp đồng cũ như một hạng mục riêng nếu muốn full suite xanh; không mở lại AI/workflow hoặc nới lịch sử để làm xanh trong1B.

[Đối chiếu cuối dữ liệu ứng dụng và health](../.runtime/item1b-final-proof.json): mọi ô gốc khớp backup; run97=6/4/4, run98=6/0/0; API8000 và proxy5173 HTTP200.

**Chưa kiểm tra/giới hạn:** không sửa hoặc nghiệm thu UI viewer/data_type/xóa mềm, không chạy browser/typecheck/build frontend trong tác vụ backend này; không kiểm thử tải lớn. Full suite chưa xanh; không coi hạng mục đã đạt nghiệm thu toàn bộ test. Các bảng/workflow cũ còn nguyên nhưng router bị tắt trong MVP trước đó. Phiên bản cũ của code không hiểu viewer mới; downgrade dữ liệu là tương thích bảo toàn, cần bản code phù hợp để dùng viewer.

---

## Bổ sung số thứ tự lần kiểm tra và nghiệm thu nhiều lỗi — 14/11/2026

Phần này là bàn giao mới nhất, thay thế cách ghi nhãn `#97/#98` trong phần UI cũ bên dưới. Không reset/xóa dữ liệu trong tác vụ này.

### Đã triển khai

- Lần kiểm tra có số thứ tự **cố định theo đợt**, độc lập phiên bản. Đợt46: mã97 → **Lần kiểm tra 1 · Phiên bản 1**; mã98 → **Lần kiểm tra 2 · Phiên bản 2**. URL vẫn dùng ID cũ. Mã hệ thống nằm trong thông tin truy vết thu gọn; tệp xuất có cột truy vết riêng.
- Migration thực tế **0015 → 0016** bổ sung `quality_runs.batch_id/batch_run_number` và bộ đếm `data_batches.next_run_number`. Backfill theo thời điểm tạo rồi ID. Trigger cấp số trong transaction, khóa bộ đếm từng đợt; unique constraint chặn trùng; không cho sửa số/phạm vi hoặc giảm bộ đếm. Xóa một lượt không đánh lại số và không tái dùng số cuối. Transaction bị rollback không tạo lần kiểm tra đã lưu. Downgrade bị chặn khi đã có số để tránh mất lịch sử.
- Truyền số thứ tự qua API kết quả/lịch sử/so sánh/tổng hợp/export, UI MVP, modal bản ghi, CSV/JSON/Excel. Không dùng số dòng, vị trí danh sách, số phiên bản hay ID hệ thống để suy ra số. Snapshot xuất cũ giữ nguyên, số lấy từ bản ghi lần kiểm tra bất biến.
- Modal tiếp tục đọc đủ lỗi theo bản ghi/lần kiểm tra, độc lập bộ lọc ngoài. Đã xác minh riêng trường hợp nhiều trường lỗi và một trường vi phạm nhiều quy tắc; không đổi engine hay kết quả cũ.

**File chính:** `backend/migrations/versions/0016_batch_run_numbers.py`, `backend/app/models.py`; các service `quality_execution.py`, `quality_history.py`, `quality_comparison.py`, `quality_summary.py`, `batch_dashboard.py`, `data_batches.py`, `error_export.py`, `report_excel.py`; frontend `api/runs.ts`, `workspace/{presentation,MvpApp,Violations,Results,errorExport}.tsx/ts`, `vite.config.ts` (proxy môi trường thử, mặc định vẫn8000). Kiểm thử: `backend/tests/test_run_numbers.py`, `conftest.py`, `frontend/tests/{run_numbers,exp01_csv}.test.mjs`; công cụ `scripts/{run_number_migrate,run_number_acceptance,verify_run_numbers}.py`, `frontend/verify-run-numbers.body.js`; fixture `qa_test_data/run_numbers/`. Không sửa chức năng ngoài phạm vi.

### Backup và bảo toàn

Backup trước migration: **`.backups/run-numbers-20261114-170442/`**. `database.dump` đã restore thật vào database riêng và đối chiếu hash mọi bảng; `manifest.json` và `RESTORE.md` được ghi trước migration; `result.json` ghi kết quả. Nội dung CSV lưu trong PostgreSQL, không có file upload vật lý cần xóa.

Khôi phục theo `RESTORE.md`: restore dump vào database khác bằng `pg_restore` với stdin nhị phân như ví dụ ở phần backup MVP bên dưới, kiểm tra hash bằng `scripts/nv01_migrate.snapshot`, rồi mới đổi kết nối cục bộ. Dump này ở0015; dùng mã tương ứng nếu rollback hoàn toàn, hoặc nâng lên0016 nếu dùng mã mới. Không ghi đè DB đang chạy và không hạ migration0016 để bỏ số đã cấp.

Đối chiếu sau cùng mọi ô/cột gốc trong manifest **không đổi**. Dataset61/đợt46 vẫn6 bản ghi; run97=4 dòng lỗi/4 lượt vi phạm, run98=0/0. Chỉ thêm cột/số mới. [Bằng chứng cuối](../.runtime/run-number-final-proof.json), [migration/backup](../.runtime/run-number-migration.json).

### Môi trường nghiệm thu độc lập còn chạy

- Database **`webb_acceptance_run_numbers_20261114`**, web **http://localhost:5176/**, API8016. Tách hoàn toàn database ứng dụng5173; dùng hostname `localhost` cho QA để không ghi đè cookie đăng nhập của `127.0.0.1`.
- Tài khoản **nghiem_thu**, mật khẩu trong [tệp đăng nhập cục bộ](../.runtime/run-number-qa/login.txt). Không đưa mật khẩu vào tài liệu/log. Khởi động lại môi trường này nếu cần: `backend/.venv/Scripts/python.exe scripts/run_number_acceptance.py` (có manifest thì giữ dữ liệu, không seed lại).
- Chi nhánh Nguyễn Huệ; bộ dữ liệu **Hồ sơ khách hàng chi nhánh Nguyễn Huệ** (dataset1); đợt **Tiếp nhận hồ sơ khách hàng tháng 11 năm 2026** (đợt1). Mô tả ghi rõ dữ liệu giả lập dùng riêng cho nghiệm thu.
- `qa_test_data/run_numbers/v1.csv`:3 bản ghi; **1 dòng lỗi,4 lượt vi phạm**. KH2026001 có họ tên ba dấu cách (bắt buộc), email sai mẫu, điểm15.5 vừa không phải số nguyên vừa ngoài khoảng0–10. **3 trường được đánh dấu,4 nguyên nhân**. `v2.csv` sửa ba trường, kết quả3 bản ghi/0/0. [Đáp án máy đọc](../qa_test_data/run_numbers/expected.json).
- Đợt1: run1=lần1/v1; run2=lần2/v2; run3=lần3/v2 (chạy lại). Đợt2 **Rà soát thông tin liên hệ khách hàng**, run4 nhưng nhãn **Lần kiểm tra 1 · Phiên bản 1**.

**Bước QA độc lập:**

1. Đăng nhập web5176, mở [v1 nhiều lỗi](http://localhost:5176/#/datasets/1/batches/1?tab=results&run_id=1). Mở bộ lọc, chọn loại kiểm tra bắt buộc: bảng chỉ còn1 lỗi. Dùng Tab đến **Xem bản ghi**, Enter mở; vẫn phải có đủ4 lỗi/3 trường đỏ, điểm có2 nguyên nhân. Cuộn danh sách để đọc tất cả. Tab/Space mở thông báo chi tiết; Escape đóng và trả focus về nút ban đầu.
2. Mở **Lịch sử lần kiểm tra** bằng chuột ở mép hàng hoặc Tab/Enter. Chọn lần2/v2 sạch rồi [lần3/v2](http://localhost:5176/#/datasets/1/batches/1?tab=results&run_id=3); kiểm tra số tăng dù cùng phiên bản. [So sánh lần1 với lần3](http://localhost:5176/#/datasets/1/batches/1?tab=compare&a=1&b=3), reload giữ lựa chọn.
3. Mở [đợt2/run4](http://localhost:5176/#/datasets/1/batches/2?tab=results&run_id=4): số bắt đầu1. Xuất CSV lỗi ở v1: cột Lần kiểm tra=1, mã hệ thống=1, đủ4 lỗi và giữ dữ liệu nguồn. Trên QA cũ, [run97](http://127.0.0.1:5173/#/datasets/61/batches/46?tab=results&run_id=97) hiển thị lần1 và CSV có mã97; [run98](http://127.0.0.1:5173/#/datasets/61/batches/46?tab=results&run_id=98) hiển thị lần2 sạch.

### Kiểm tra thực chạy

- Backend PostgreSQL riêng: **11 passed** (`test_run_numbers.py`, `test_mvp.py`, `test_quality_history.py`, `test_quality_report.py`); **27 passed** (`test_run_numbers.py`, `test_quality_execution.py`, `test_report_excel.py`). Hai nhóm có2 test trùng, không cộng thành38 test độc lập. Sau bổ sung tình huống xóa lượt hoàn tất cuối, chạy lại **2/2 test số thứ tự** đạt. Bao gồm backfill thời điểm trùng, hash cũ, độc lập hai đợt, chạy lại cùng phiên bản, chạy thất bại,6 insert đồng thời, xóa lượt cuối/không tái dùng số, không cho sửa số/bộ đếm, danh sách lọc và xuất JSON/Excel. Có1 cảnh báo deprecation Starlette/httpx hiện hữu.
- Frontend **89/89 passed**, TypeScript và production build đạt. Log [backend](../.runtime/run-number-backend-tests.log), [hồi quy](../.runtime/run-number-regression.log), [allocation cuối](../.runtime/run-number-allocation-final.log), [frontend](../.runtime/run-number-frontend-final.log), [build](../.runtime/run-number-build-final.log).
- Chromium thật: QA cũ **3 nhóm/12 ảnh**, database nghiệm thu riêng **3 nhóm/15 ảnh**; cả1366×768 và768×768. Đã chạy nhãn kết quả/lịch sử/so sánh/modal, URL cũ, reload giữ lựa chọn, bàn phím Enter/Tab/Space/Escape và focus phục hồi, bản ghi4 lỗi khi bảng ngoài chỉ lọc REQUIRED, tải CSV thật, đợt khác bắt đầu1. Không có runtime exception, ghi dữ liệu từ browser hoặc tràn ngang toàn trang. Các phiên auth kiểm thử riêng được gỡ sau kiểm tra.
- [Verification QA cũ](../frontend/test-artifacts/run-number-existing/verification.json), [hash bảo toàn](../frontend/test-artifacts/run-number-existing/preservation.json); [verification nhiều lỗi](../frontend/test-artifacts/run-number-acceptance/verification.json), [hash bảo toàn](../frontend/test-artifacts/run-number-acceptance/preservation.json). Backend8000/8016 và proxy5173/5176 đều HTTP200.

**Ảnh bằng chứng:** [lịch sử QA cũ768](../frontend/test-artifacts/run-number-existing/history-768.png), [mã truy vết1366](../frontend/test-artifacts/run-number-existing/trace-id-1366.png), [3 trường lỗi và tổng4 lỗi1366](../frontend/test-artifacts/run-number-acceptance/record-full-1366.png), [bản ghi768](../frontend/test-artifacts/run-number-acceptance/record-full-768.png), [nguyên nhân cuối/điểm có2 lỗi1366](../frontend/test-artifacts/run-number-acceptance/all-reasons-1366.png), [nguyên nhân cuối768](../frontend/test-artifacts/run-number-acceptance/all-reasons-768.png), [lần3 vẫn phiên bản2](../frontend/test-artifacts/run-number-acceptance/rerun-version2-1366.png), [đợt khác bắt đầu1](../frontend/test-artifacts/run-number-acceptance/second-batch-starts-at1.png).

Tái chạy browser tuần tự: `backend/.venv/Scripts/python.exe scripts/verify_run_numbers.py existing`, rồi `... scripts/verify_run_numbers.py acceptance`. Không chạy chồng với kiểm tra hash có tạo phiên auth. **Chưa kiểm tra:** toàn bộ backend suite, Firefox/Safari, screen reader, xóa/ẩn bằng UI (không có chức năng này; việc không tái dùng số được kiểm tra trực tiếp DB/API), tải vô hạn/số nguyên tràn. Luồng nhiều lỗi được tạo qua service trong DB riêng, browser xác minh đọc/lọc/modal/xuất; không tuyên bố đã tạo tình huống này bằng form trên browser.

---

## Bổ sung UI kết quả — 14/11/2026

Không đổi dữ liệu, engine, snapshot, quyền hoặc API. Nghiệm thu dùng lại dataset61/đợt46 **“Tiếp nhận dữ liệu khách hàng tháng11 năm2026”**: run97/v1=6 bản ghi,4 dòng lỗi/4 lượt vi phạm; run98/v2=6 bản ghi,0/0.

- `Violations.tsx`: nút **biểu tượng + Xem bản ghi**, cột **Thao tác**; modal đọc toàn bộ giá trị đúng phiên bản và **tất cả lỗi của đúng run/bản ghi**, không kế thừa bộ lọc bảng. Trường lỗi được tô nền/viền và ghi **Trường vi phạm**, danh sách nêu nguyên nhân, quy tắc, trường liên quan, khoảng cho phép hoặc bản ghi trùng khi có. Thông báo đã lưu nằm trong phần thu gọn; không trim/sửa nguồn.
- `MvpApp.tsx`: lịch sử dùng liên kết **Xem lần kiểm tra #97/#98** theo ID thực; hàng tiêu đề lịch sử mở/đóng trên toàn bề rộng.
- `mvp.css`: mũi tên đổi hướng theo trạng thái native details, focus ring rõ, nội dung bản ghi xuống hàng ở màn hẹp; áp dụng cùng cách thu gọn cho bộ lọc lỗi/thông báo chi tiết.
- `ui.tsx`: bổ sung summary vào focus trap của Dialog để Tab đi tới các mục thu gọn; Enter/Space kích hoạt, Escape đóng và trả focus về nút nguồn.
- Browser checks: bổ sung `result-record-*` trong `verify-demo-ui-local.mjs` và trường hợp nhiều lỗi trong `verify-mvp.body.js`; không thêm fixture vào DB ứng dụng.

**Thực chạy:**88/88 test frontend; typecheck/build đạt. Chromium QA chỉ đọc đạt2 nhóm/12 ảnh ở1366×768 và768×768: kiểm tra mọi bản ghi lỗi2/3/4/5 so với API dữ liệu gốc, trường highlight/nguyên nhân, Enter mở bản ghi, Tab/Space trong modal, Escape trả focus, click phần mép phải hàng lịch sử để mở/đóng, mũi tên đổi trạng thái, focus nhìn rõ và liên kết97/98 mở đúng kết quả. Không tràn ngang toàn trang/runtime exception. Hash mọi hàng ứng dụng trước/sau không đổi; phiên thử riêng được xóa. [Verification QA](../frontend/test-artifacts/demo-ui-result-record-after/verification.json), [bảo toàn dữ liệu](../frontend/test-artifacts/demo-ui-result-record-after/preservation.json).

DB riêng: chạy lại browser toàn luồng MVP,5 nhóm đạt; fixture cũ có bản ghi1 vi phạm4 quy tắc. Dù bảng lọc FORMAT, modal vẫn tải đủ4 lỗi/4 trường và giữ giá trị gốc, kiểm tra1366/768. DB thử đã xóa, DB ứng dụng không đổi: [verification DB riêng](../frontend/test-artifacts/mvp/verification.json), [preservation](../frontend/test-artifacts/mvp/preservation.json). Các kiểm thử backend của lần bàn giao cũ bên dưới không tính là vừa chạy lại trong lượt chỉ sửa UI này.

**URL/bước QA:** [Kết quả v1/run97](http://127.0.0.1:5173/#/datasets/61/batches/46?tab=results&run_id=97) → chọn **Xem bản ghi** ở từng dòng → đọc trường đánh dấu và danh sách lỗi → thử Tab/Space/Escape. Cuộn đến lịch sử, bấm mép phải hàng tiêu đề hoặc dùng Tab/Enter; chọn **Xem lần kiểm tra #98** để xem v2 sạch rồi **#97** để về lịch sử v1. [Kết quả v2/run98](http://127.0.0.1:5173/#/datasets/61/batches/46?tab=results&run_id=98).

Ảnh trước/sau: [bản ghi trước1366](../frontend/test-artifacts/demo-ui-result-record-before/record-2-1366.png), [sau1366](../frontend/test-artifacts/demo-ui-result-record-after/record-2-1366.png), [bản ghi sau768](../frontend/test-artifacts/demo-ui-result-record-after/record-2-768.png), [lịch sử và focus768](../frontend/test-artifacts/demo-ui-result-record-after/history-keyboard-focus-768.png), [bản ghi nhiều lỗi trên DB riêng](../frontend/test-artifacts/mvp/record-multiple-errors-1366.png).

Tái chạy QA chỉ đọc: `backend/.venv/Scripts/python.exe frontend/verify-demo-ui-local.py result-record-after`. Kiểm tra nhiều lỗi trên DB riêng: `backend/.venv/Scripts/python.exe scripts/verify_mvp.py` (chạy tuần tự để phép đối chiếu không trùng lúc tạo phiên auth thử). **Chưa kiểm tra:** Firefox/Safari, screen reader, toàn bộ backend suite và thiết bị thực dưới768px.

---

Yêu cầu MVP mới thay thế kế hoạch cải tổ trước. Đã khởi động bản mới ở **http://127.0.0.1:5173/** với database ứng dụng sạch; API8000, proxy5173/api/health đều hoạt động. Không tạo dữ liệu nghiệp vụ/QA mới trong database ứng dụng.

## Phạm vi giữ / bỏ

Giữ: xác thực, phân quyền cơ bản, danh sách bộ dữ liệu (tên/mô tả), đợt (tên/chi nhánh), CSV preview/kiểm tra cấu trúc, phiên bản trong cùng đợt, NOT_NULL/UNIQUE/FORMAT/RANGE, chạy kiểm tra, bảng lỗi/CSV lỗi, so sánh số liệu và lịch sử thu gọn. Không bắt nhập kỳ. Các phiên bản kế thừa chi nhánh của đợt.

Menu chỉ **Tổng quan, Bộ dữ liệu**; Chi nhánh/Tài khoản trong Cài đặt phụ. Admin/Steward cấu hình; Owner vẫn chỉ có quyền tác nghiệp được cấp; Manager chỉ tổng hợp. Tổng quan lấy lần hoàn tất gần nhất trên bản hiện hành, cùng cấu hình; phân biệt dòng vi phạm/lượt vi phạm, không lấy kết quả bản trước cho bản mới chưa kiểm tra. Khi rỗng chỉ hiện hướng dẫn bắt đầu.

Gỡ khỏi luồng/menu: AI, issue riêng, phân công/SLA, chốt/mở lại, ngoại lệ, báo cáo/từ điển riêng, bản đồ và cấu hình kỹ thuật nâng cao. Router AI/workflow không được đăng ký trong bản này. Khóa giao dịch cho CSV/quy tắc/kết quả dùng `csv_scope.py`, không kiểm tra điều kiện khóa nhận diện/workflow/chốt đợt. Hoàn tất kiểm tra không sinh issue/đối soát. Không xóa hàng loạt model/schema/migration hoặc component cũ: phần không còn dùng được giữ tách khỏi entry point MVP.

Danh mục vẫn có bảng thương hiệu; `POST /api/branches` tạo container thương hiệu một lần cùng lúc người dùng thực sự thêm chi nhánh đầu tiên. Không seed thương hiệu/chi nhánh vào database ứng dụng rỗng. UI chỉ nhập mã/tên chi nhánh.

## Backup, dữ liệu đã xóa và khôi phục

Backup trước xóa: **`.backups/mvp-reset-20261112-220430/`**.

- `database.dump`: pg_dump đầy đủ, đã **restore thật vào DB riêng và đối chiếu hash mọi bảng** trước khi xóa; DB restore thử đã được xóa.
- `uploads.zip`: archive đã kiểm tra đọc/testzip. Audit xác nhận ứng dụng lưu nội dung CSV trong `dataset_rows`, không có cột đường dẫn hay kho upload vật lý. Archive không có file nguồn vật lý; không xóa file source/fixture/env/backup. Dump giữ các dòng/cột và metadata đã lưu; không có bản byte nguyên gốc của CSV mà ứng dụng trước đây chưa lưu.
- `manifest.json`: danh sách dataset, số hàng từng bảng, hash, quan hệ FK và phạm vi file. `RESTORE.md` đã ghi **trước transaction xóa**. `result.json` ghi kết quả sau xóa.
- SHA256 dump: `02a204cef012020accc91d1a5c9ee2aeeaa90ce684ebf43e7f8f13dd88321265`.

| Dữ liệu đã xóa | Số lượng |
|---|---:|
| Bộ dữ liệu / đợt |14 /25|
| Phiên bản / dòng CSV |46 /470|
| Cột / quy tắc |87 /125|
| Lần kiểm tra / lượt vi phạm |47 /158|
| Issue / sự kiện issue / liên kết vi phạm |23 /75 /29|
| Lượt đối soát / mục đối soát / cấu hình định danh |19 /56 /2|
| Sự kiện đợt / sự kiện nguồn |13 /22|
| Thương hiệu / chi nhánh thử cũ |2 /2|

Đã khóa bảng, kiểm tra dữ liệu không đổi kể từ backup, DELETE theo thứ tự ngược FK trong **một transaction**; chỉ xem xét dọn file sau commit (thực tế0 file nguồn vật lý). Không truncate/reset sequence, không sửa schema. **5 tài khoản,88 phiên đăng nhập cũ, cấu hình môi trường/kết nối và migration0015 giữ nguyên**; hash bảng users/user_sessions cuối cùng khớp trước reset. Mọi bảng nghiệp vụ và nguồn hiện đều0 hàng. Bằng chứng cuối: `.runtime/mvp-final-state.json`.

Khôi phục: dừng backend; tạo database khác trước, không đè database đang chạy. Dùng Python để truyền dump nhị phân an toàn:

```python
import subprocess
from pathlib import Path
folder = Path(r"D:\UserFile\DNCN\Webb\.backups\mvp-reset-20261112-220430")
new_database = "webb_restore_review"  # tạo database này trước bằng tài khoản PostgreSQL hiện có
with (folder / "database.dump").open("rb") as source:
    subprocess.run(["docker", "exec", "-i", "webb-postgres-1", "sh", "-c",
        'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1"',
        "restore", new_database], stdin=source, check=True)
```

Sau đó so số hàng/hash với manifest (hàm `snapshot` trong `scripts/nv01_migrate.py`). Chỉ đổi `DATABASE_URL` cục bộ và khởi động lại sau khi xác minh. Không đưa mật khẩu vào tài liệu/lệnh log. Nếu quay lại cả nghiệp vụ workflow cũ cần checkout mã tương ứng; backup này không tự rollback source. Hướng dẫn đầy đủ trong `RESTORE.md` của backup.

## Mã triển khai

- Entry/UI gọn: `SessionApp.tsx`, `main.tsx`, `workspace/MvpApp.tsx`, `mvp.css`. Tái sử dụng API và UploadDialog/RunDialog/RuleList/RuleEditorDialog/RuleDialog/Violations qua prop minimal, không viết lại engine.
- CSV: `errorExport.ts` thêm bản gọn theo context của run (bộ dữ liệu/đợt/chi nhánh/phiên bản/lần kiểm tra, giá trị gốc JSON), dùng escaping/injection protection hiện có. Không đòi cấu hình khóa.
- Backend: `services/csv_scope.py`, `dataset_import.py`, `quality_rules.py`, `quality_execution.py`, `quality_results.py`, `suppliers.py`, `routers/suppliers.py`, `main.py`. Giữ atomic current-version và snapshot.
- Reset: `scripts/mvp_reset.py` có kiểm tra bảng lạ, backup/restore/hash/FK trước xóa. **Không chạy lại để khởi động hằng ngày.**
- Test: `backend/tests/test_mvp.py`, test CSV bổ sung trong `frontend/tests/exp01_csv.test.mjs`, `scripts/verify_mvp.py`, `frontend/verify-mvp.body.js`; fixture chỉ ở `qa_test_data/mvp/v1.csv`,v2,v3.
- Không thêm migration. Chuỗi0001→0015 đã chạy từ DB sạch trong kiểm thử.

Browser đã phát hiện và sửa lỗi mới trong vòng đời UI: danh mục refresh khiến vùng đợt bị tháo, hộp upload mất preview hoặc mở lại marker chờ dù POST201 đã commit. Giữ batch đã tải trong lúc refresh để component không bị tháo; vẫn giữ cơ chế chặn gửi lặp khi mất phản hồi thật. Lượt nghiệm thu cuối dùng fetch nguyên bản, không sửa/chặn phản hồi mạng.

## Kiểm thử thực chạy và đáp án

**77 backend pass:**44 (`test_mvp.py`, `test_quality_engine.py`) và33 hồi quy (`test_quality_results.py`, `test_quality_rules.py`, `test_version_import.py`), PostgreSQL tạm. Bao gồm API/engine, chưa kiểm tra không lấy bản cũ, đổi quy tắc giữ lịch sử, CSV path không bị cờ COMPLETED cũ khóa, mã chi nhánh trùng bị chặn, Owner không được sửa quy tắc403, Manager chỉ aggregate200/raw403, export context chưa đăng nhập401.

**88 frontend pass**, typecheck/build đạt. Bundle JS khoảng394kB; không có cảnh báo vượt500kB trong build cuối. Log `.runtime/mvp-{backend,regression,frontend-final,build-final}.log`.

**Chromium thật,4 nhóm E2E/13 ảnh:** database riêng, đi bằng UI tạo chi nhánh → bộ dữ liệu → đợt → preview/tải v1 →4 nhóm quy tắc → chạy/xuất CSV → tải v2 → kiểm tra → tải v3 → kiểm tra → so sánh → Tổng quan. Fixture có ba dấu cách, trùng mã, email sai/giá trị `=1+1`, số ngoài khoảng0–10.

| Lần kiểm tra trên DB thử | Bản ghi | Dòng vi phạm | Lượt vi phạm |
|---|---:|---:|---:|
| v1/run1 |4|3|6|
| v2/run2 (đảo dòng, sửa phần lớn) |4|1|1|
| v3/run3 (đảo dòng, sạch) |4|0|0|
| Chạy lại v3/run4 sau RANGE0–20 |4|0|0|

CSV thật có6 dòng vi phạm, giữ khoảng trắng/JSON gốc, bảo vệ giá trị công thức bằng prefix; nguồn/phiên bản theo run. V2 trước khi chạy: mẫu số KPI0, không dùng run1. Đổi RANGE: KPI loại bản cũ/cần kiểm tra lại1, snapshot run1 không đổi. So run1→run3 cùng điều kiện:−3 dòng/−6 lượt; so run1→run4 khác quy tắc: **Không áp dụng**, không kết luận cải thiện. Không có cấu hình khóa/issue/đối soát phát sinh.

A/B giữ qua direct URL/reload/Back. Tổng quan và đợt sạch/lịch sử có lỗi kiểm tra1366×768/768×768, không tràn toàn trang hoặc runtime exception. DB thử đã xóa, DB ứng dụng đối chiếu không đổi: [verification](../frontend/test-artifacts/mvp/verification.json), [DB evidence](../frontend/test-artifacts/mvp/database-evidence.json), [preservation](../frontend/test-artifacts/mvp/preservation.json).

**Browser ứng dụng thật chỉ đọc:**4 ảnh ở1366/768, xác nhận không dataset/đợt/chi nhánh/thương hiệu và có hướng dẫn bắt đầu; không sinh fixture. Phiên thử admin riêng đã xóa, hash các hàng cũ không đổi: [live verification](../frontend/test-artifacts/demo-ui-mvp-live/verification.json).

## URL, ảnh và chạy lại

- [Tổng quan local](http://127.0.0.1:5173/#/dashboard), [Bộ dữ liệu](http://127.0.0.1:5173/#/datasets), [Cài đặt chi nhánh](http://127.0.0.1:5173/#/settings/branches), [Tài khoản admin](http://127.0.0.1:5173/#/settings/accounts).
- Trong đợt: `/#/datasets/{dataset}/batches/{batch}?tab=intake|rules|results|compare`; kết quả lịch sử thêm `run_id=...`, so sánh thêm `a=...&b=...`.
- Các ID1/1/run1–4 trong ảnh thuộc **DB tạm đã xóa**, không phải dữ liệu trên5173. Chạy `backend/.venv/Scripts/python.exe scripts/verify_mvp.py` từ repo để tái nghiệm thu, tạo/xóa DB riêng và xuất ảnh/CSV; cần Docker/PostgreSQL và Chromium sẵn có.
- Lần sau nhấp `start.cmd` khi Docker Desktop sẵn sàng. Script start vẫn dùng alembic upgrade head thực tế, không tự seed hay reset dữ liệu.

Ảnh: [Ứng dụng sạch1366](../frontend/test-artifacts/demo-ui-mvp-live/clean-live-1366.png), [sạch768](../frontend/test-artifacts/demo-ui-mvp-live/clean-live-768.png), [preview khoảng trắng](../frontend/test-artifacts/mvp/v1-preview-whitespace.png), [v1 có lỗi](../frontend/test-artifacts/mvp/v1-results.png), [v2 chưa kiểm tra](../frontend/test-artifacts/mvp/v2-unchecked-dashboard.png), [so v1/v3](../frontend/test-artifacts/mvp/compare-v1-v3.png), [khác quy tắc](../frontend/test-artifacts/mvp/different-rules-no-improvement-claim.png), [đợt sạch768](../frontend/test-artifacts/mvp/batch-clean-768.png).

## Giới hạn / Chưa kiểm tra

Chưa chạy toàn bộ backend suite cũ (một số mô tả workflow đã bị thay thế có chủ đích); chưa browser Firefox/Safari, screen reader, nhập mật khẩu login/ma trận vai trò qua UI hoặc tải đồng thời quy mô lớn. Quyền cơ bản đã kiểm tra qua API có xác thực; browser dùng tài khoản admin thật trên DB tạm. Không cam kết nghiệp vụ ngoài CSV tối giản. Các component/model cũ được giữ để tránh xóa phụ thuộc mù; không còn là luồng sử dụng bản này.
