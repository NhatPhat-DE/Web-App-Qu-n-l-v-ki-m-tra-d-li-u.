# DataGuard SME — Hệ thống Quản lý & Kiểm soát Chất lượng Dữ liệu CSV

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React_19-TypeScript-61DAFB?logo=react&logoColor=black)
![Tests](https://img.shields.io/badge/Tests-1000_Backend_%7C_98_Frontend-10B981)
![License](https://img.shields.io/badge/License-MIT-blue)

**DataGuard SME** là ứng dụng web hỗ trợ doanh nghiệp vừa và nhỏ (đặc biệt là mô hình chuỗi nhiều chi nhánh như F&B, bán lẻ) chuẩn hóa quy trình tiếp nhận tệp CSV, tự động kiểm tra chất lượng dữ liệu theo bộ quy tắc cấu hình linh hoạt, phân công xử lý – thẩm định sự cố theo vai trò và theo dõi mức độ cải thiện chất lượng qua từng phiên bản.

---

## Ảnh giao diện thực tế

### Dashboard Tổng quan chất lượng theo chi nhánh
![Dashboard Tổng quan](docs/preview/dashboard.png)

### Kết quả kiểm tra chất lượng (Donut Chart, 4 chỉ số trọng tâm & luồng xử lý 4 trạng thái)
![Kết quả kiểm tra](docs/preview/results.png)

### So sánh chất lượng A/B giữa các phiên bản CSV (`v1 → v2`)
![So sánh phiên bản](docs/preview/compare.png)

---

## Tính năng chính & Điểm nhấn kỹ thuật

- **Quản lý danh mục & từ điển dữ liệu:** Phân cấp *Thương hiệu → Chi nhánh → Bộ dữ liệu → Đợt tiếp nhận → Phiên bản CSV*, hỗ trợ từ điển trường dữ liệu (`text`, `integer`, `decimal`, `date`, `boolean`), thống kê độ đầy đủ và phân loại phạm vi `BUSINESS` / `TEST`.
- **Bộ máy kiểm tra 7 loại quy tắc độc lập (`quality-v6`):**
  - `required` (không để trống), `unique` (không trùng lặp đơn/tổ hợp), `numeric_range` (khoảng số đóng), `data_type` (kiểu nguyên/thập phân/boolean), `date_format` (lịch Gregorian nghiêm ngặt), `allowed_values` (tập giá trị cho phép) và `pattern` (biểu thức chính quy thực thi trên nhân **RE2** nhằm chống tấn công ReDoS).
  - Lưu bất biến `rule_snapshot` và `schema_snapshot` theo từng lần chạy để bảo toàn lịch sử đối chiếu.
- **Quy trình xử lý & thẩm định sự cố (RBAC 4 vai trò):**
  - Phân quyền rõ ràng cho `Admin`, `Data Steward`, `Data Owner` (chỉ thao tác trên bộ dữ liệu được giao) và `Viewer` (chỉ xem & tải báo cáo).
  - Vòng đời sự cố 4 trạng thái (`Chưa xử lý → Đang xử lý → Chờ xác minh → Đã đóng`), lưu đầy đủ vết lịch sử (`issue_events`), ngăn Owner tự đóng lỗi và dùng khóa dòng `FOR SHARE` xử lý tranh chấp đồng thời.
- **So sánh A/B & Xuất báo cáo:** Đối chiếu chênh lệch giữa hai lần kiểm tra (`điểm %`, số dòng/lượt vi phạm theo từng quy tắc) và xuất báo cáo chuẩn hóa sang **Excel (`.xlsx`)**, **CSV lỗi** và **JSON**.
- **Bảo mật & Toàn vẹn CSDL:**
  - Băm mật khẩu bằng **Argon2id**, xác thực bằng **HttpOnly Session Cookie**, chống CSRF bằng kiểm tra `Origin` + `X-CSRF-Token`, ghi nhận nhật ký kiểm toán (`audit_logs`).
  - Lược đồ **16 bảng PostgreSQL chuẩn hóa**, quản lý đầy đủ bằng **18 phiên bản Alembic migration** (`0001 → 0018`).

---

## Công nghệ sử dụng

| Tầng | Công nghệ |
|---|---|
| **Backend** | Python 3.11+, FastAPI, SQLAlchemy 2, Alembic, Psycopg 3, Argon2id, Google RE2, OpenPyXL |
| **Database** | PostgreSQL 17 (Docker Compose) |
| **Frontend** | React 19, TypeScript, Vite, Lucide Icons, CSS Variables (3 chế độ: Sáng / Dịu mắt / Tối) |
| **Testing** | Pytest (Unit + PostgreSQL Integration), Node Test Runner (`node --test`), TypeScript `tsc` |

---

## Hướng dẫn cài đặt & khởi chạy

### Yêu cầu môi trường
- **Docker Desktop** (PostgreSQL 17)
- **Python 3.11+** và **Node.js 20+**

### Các bước chạy cục bộ

1. **Khởi tạo biến môi trường:**
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
   *(Cập nhật mật khẩu CSDL và các khóa bí mật cục bộ trong `backend\.env`; không đưa tệp `.env` lên Git.)*

2. **Khởi động PostgreSQL & áp dụng migration:**
   ```powershell
   docker compose up -d
   Set-Location backend
   .\.venv\Scripts\python.exe -m alembic upgrade head
   ```

3. **Khởi chạy ứng dụng (Backend + Frontend):**
   - Nhấp đúp **`start.cmd`** (hoặc chạy `powershell -ExecutionPolicy Bypass -File scripts\start.ps1`).
   - Giao diện Web: `http://127.0.0.1:5173/`
   - Backend API health: `http://127.0.0.1:8000/api/health`

4. **Nạp bộ dữ liệu demo chuỗi F&B (tùy chọn, tái lập được):**
   ```powershell
   Set-Location backend
   .\.venv\Scripts\python.exe -X utf8 scripts\seed_katinat_fnb_demo.py
   ```
   *(Khởi tạo 1 thương hiệu, 5 chi nhánh, 5 bộ dữ liệu, 18 đợt tiếp nhận với 1.850 bản ghi đã kiểm tra, phủ đủ kịch bản `v1 → v2` và 4 trạng thái xử lý sự cố.)*

---

## Kiểm thử & Bằng chứng đối chiếu

Toàn bộ kết quả đối chiếu kiểm thử và tệp CSV thực nghiệm được tổng hợp tại [docs/TESTING_EVIDENCE.md](docs/TESTING_EVIDENCE.md).

- **Backend (Unit Tests — không cần PostgreSQL):**
  ```powershell
  Set-Location backend
  .\.venv\Scripts\python.exe -m pytest -q
  ```
  *Kết quả kỳ vọng:* `639 passed, 399 skipped (PG), 0 failed, 0 errors`.

- **Backend (Đầy đủ tích hợp trên PostgreSQL thật — tự tạo & xóa DB tạm):**
  ```powershell
  Set-Location backend
  $env:RUN_POSTGRES_TESTS='1'
  .\.venv\Scripts\python.exe -m pytest -q
  ```
  *Kết quả kỳ vọng:* `1000 passed, 0 failed, 0 errors, 38 skipped (live server)`.

- **Frontend (TypeScript Typecheck, Build & Unit Tests):**
  ```powershell
  Set-Location frontend
  npm.cmd run typecheck
  npm.cmd run build
  npm.cmd test
  ```
  *Kết quả kỳ vọng:* `0 lỗi TypeScript`, build production thành công, `98/98 passed`.

---

## Cấu trúc dự án

```text
├── backend/
│   ├── app/                # FastAPI routers, services, ORM models, quality engine
│   ├── migrations/         # 18 phiên bản Alembic migration (0001 -> 0018)
│   ├── scripts/            # Script nạp dữ liệu demo F&B (seed_katinat_fnb_demo.py)
│   ├── samples/            # Dữ liệu CSV & kết quả mẫu kiểm chứng quy tắc
│   └── tests/              # 62 tệp kiểm thử tự động (Unit + PostgreSQL Integration)
├── frontend/
│   ├── src/                # React + TypeScript UI, API clients, ThemeContext
│   └── tests/              # 98 unit test kiểm thử logic hiển thị & trạng thái
├── docs/
│   ├── preview/            # Ảnh giao diện minh họa trên README
│   ├── evidence/           # Tệp CSV đầu vào thực nghiệm V1/V2
│   └── TESTING_EVIDENCE.md # Bảng đối chiếu bằng chứng kiểm thử & hướng dẫn khôi phục DB
├── scripts/                # Script khởi chạy local & tiện ích kiểm thử migration
├── qa_test_data/           # Fixture CSV dùng cho kiểm thử tự động
├── compose.yaml            # Cấu hình PostgreSQL 17 Docker
└── start.cmd               # Khởi chạy nhanh toàn hệ thống trên Windows
```

## Giấy phép

Phát hành theo giấy phép [MIT](LICENSE).
