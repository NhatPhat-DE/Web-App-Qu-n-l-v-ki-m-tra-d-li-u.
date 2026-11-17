# UI-8c — Sửa lỗi còn lại của UI-8 (18/11/2026)

Worktree: `D:\UserFile\DNCN\Webb\.runtime\ui8` · Nhánh: `feat/ui8-interface` · Base commit: `be42848`.
Preview: `http://localhost:5179/` (proxy qua QA `5178` → backend `8018`; không đụng cổng `8000`).

## 1. UI8b-01 — Sửa đè cột bảng lỗi ở 768 px và 1024 px

- **Nguyên nhân**: Ở `<= 768px`, `mvp.css` ghim `position: sticky; right: 0` cho cột `Thao tác` làm đè lên cột `Xử lý lỗi`. Ở `1024px`, bảng 6 cột bị ép bề rộng khiến cột `Xử lý lỗi` bóp chữ từng ký tự và nút `Xem bản ghi` bị cắt mép phải.
- **Cách sửa**:
  - `frontend/src/workspace/Violations.tsx`: bổ sung `data-label` cho từng `<td>` trong bảng lỗi.
  - `frontend/src/workspace/mvp.css`: bỏ `position: sticky` và `min-width: 980px`; giữ bảng 6 cột từ `1025px` trở lên, còn ở `@media (max-width: 1024px)` chuyển mỗi dòng lỗi thành thẻ xếp dọc có nhãn `data-label` và đặt nút `Xem bản ghi` bên dưới `Xử lý lỗi`.
- **Kiểm tra trên `http://127.0.0.1:5179/#/datasets/12/batches/28?tab=results&run_id=29` (NT-UI8-A3)**:
  - `1024 px`, `768 px`, `1366 px`: `docOverflow: false`, `rowCount: 4`, `overlaps: []`.
  - Ảnh trước: `docs/ui8c-evidence/before/results-768.png`, `docs/ui8c-evidence/before/results-1024.png`.
  - Ảnh sau: `docs/ui8c-evidence/after/results-768.png`, `docs/ui8c-evidence/after/results-1024.png`.

## 2. Xác minh mục "Chi nhánh" trên thanh bên (`MvpApp.tsx`)

- **Route đích**: `#/settings/branches` (`MvpApp.tsx` dòng 38).
- **Nội dung trang `<Branches/>` (`MvpApp.tsx` dòng 69)**: tiêu đề `"Chi nhánh"` (`"Đơn vị cung cấp CSV."`), nút `"Thêm chi nhánh"` (mở hộp thoại tạo chi nhánh gửi `POST /api/branches`), bảng từ `GET /api/suppliers` gồm 3 cột `Mã`, `Chi nhánh`, `Trạng thái` (kiểm tra thực tế với `ui4_admin` trên 5179: hiển thị 5 chi nhánh hoạt động).
- **Ma trận 4 vai trò** (`manage = user.role === 'admin' || user.role === 'data_steward'`, `MvpApp.tsx` dòng 34, 38, 40):
  - `admin`: nhìn thấy trên thanh bên; truy cập `#/settings/branches` xem và thêm chi nhánh.
  - `data_steward`: nhìn thấy trên thanh bên; truy cập `#/settings/branches` xem và thêm chi nhánh.
  - `data_owner`: không nhìn thấy trên thanh bên; mở trực tiếp URL nhận thông báo `"Không có quyền quản lý chi nhánh."`.
  - `viewer`: không nhìn thấy trên thanh bên; mở trực tiếp URL nhận thông báo `"Không có quyền quản lý chi nhánh."`.

## 3. Xác minh sắp xếp bảng "Đợt cần xử lý" trên Tổng quan

- **Dữ liệu `/api/batch-dashboard` thực tế trên QA** (10 đợt; `NT-UI8-A3` dataset 12/batch 28 mang nhãn `TEST` nên API tổng hợp loại khỏi `items` theo thiết kế):
  1. `Kiểm kê tháng 11/2026 — Lê Duẩn` (`Tồn kho`) | `Chi nhánh Lê Duẩn` | `0` | `Cấu hình đã đổi — cần kiểm tra lại`
  2. `Kiểm kê tháng 11/2026 — Hai Bà Trưng` (`Tồn kho`) | `Chi nhánh Hai Bà Trưng` | `—` | `Chưa kiểm tra`
  3. `Kiểm kê tháng 11/2026 — Nguyễn Thị Minh Khai` (`Tồn kho`) | `Chi nhánh Nguyễn Thị Minh Khai` | `—` | `Chưa kiểm tra`
  4. `NT-Tiếp nhận tồn kho tháng 11 năm 2026` (`NT-Nghiệm thu quản lý tồn kho UI-4`) | `Chi nhánh Nguyễn Huệ` | `0` | `Cấu hình đã đổi — cần kiểm tra lại`
  5. `NT-Nộp tồn kho rồi đóng tab` (`NT-Tính liên tục khi nộp tồn kho`) | `Chi nhánh Nguyễn Huệ` | `—` | `Chưa kiểm tra`
- **Cập nhật & unit test**: tách hàm `selectOverviewWork` vào `frontend/src/workspace/workModel.ts` (xếp giảm dần theo `run?.error_row_count ?? -1` rồi `batch_id` tăng dần, để đợt có `0` lỗi đứng trước đợt chưa kiểm tra `—`), dùng trong `MvpApp.tsx`, và bổ sung unit test `frontend/tests/ui8c_overview_sort.test.mjs`.

## 4. Kiểm tra tự động (chạy một lần trong `frontend`)

- `npm.cmd test`: `98/98` đạt (`0` lỗi, `0` bỏ qua).
- `npm.cmd run typecheck`: `tsc --noEmit` đạt (`exit 0`).
- `npm.cmd run build`: `tsc --noEmit && vite build` đạt (`1964 modules`, `exit 0`).

## 5. Phần chưa kiểm tra

- Chưa đăng nhập bằng `ui4_steward`, `ui4_owner`, `ui4_viewer` trên trình duyệt trong lượt UI-8c để tránh đụng tệp `.runtime/qa1/UI-5-credentials.txt`; ma trận vai trò mục 2 đối chiếu trực tiếp từ `MvpApp.tsx` và xác nhận thực tế với `ui4_admin` trên `5179`.
- Chưa chạy lại toàn bộ luồng E2E A1–A3 hoặc backend pytest trong lượt UI-8c.
