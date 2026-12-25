# DataGuard SME — Hệ thống Quản lý & Kiểm soát Chất lượng Dữ liệu CSV

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React_19-TypeScript-61DAFB?logo=react&logoColor=black)
![Tests](https://img.shields.io/badge/T11B-1138_backend_%7C_119_frontend-10B981)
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

- **Danh mục và từ điển dữ liệu**. Data Steward khai báo cột hoặc nhập cấu trúc từ CSV mẫu. Mỗi đợt gắn với một bộ dữ liệu, chi nhánh, kỳ báo cáo và Data Owner. Tải mẫu chỉ xuất hàng tiêu đề. Tệp nghiệp vụ đầu tiên tạo v1.
- **Tám loại quy tắc kiểm tra**
  - `required` (không để trống), `unique` (không trùng lặp đơn/tổ hợp), `numeric_range` (khoảng số đóng), `data_type` (kiểu nguyên/thập phân/boolean), `date_format` (lịch Gregorian nghiêm ngặt), `allowed_values` (tập giá trị cho phép) và `pattern` (biểu thức chính quy thực thi trên nhân **RE2** nhằm chống tấn công ReDoS). Quy tắc `date_in_period` đối chiếu ngày nghiệp vụ với tháng, tuần ISO hoặc quý đã khai báo khi được bật.
  - Lưu bất biến `rule_snapshot` và `schema_snapshot` theo từng lần chạy để bảo toàn lịch sử đối chiếu.
- **Quy trình xử lý & thẩm định sự cố (RBAC 4 vai trò):**
  - Admin quản lý tài khoản. Data Steward quản trị cấu trúc và xác minh lỗi. Data Owner nộp báo cáo và sửa lỗi theo đợt được giao. Viewer xem số liệu trong phạm vi quyền.
  - Vòng đời sự cố 4 trạng thái (`Chưa xử lý → Đang xử lý → Chờ xác minh → Đã đóng`), lưu đầy đủ vết lịch sử (`issue_events`), ngăn Owner tự đóng lỗi và dùng khóa dòng `FOR SHARE` xử lý tranh chấp đồng thời.
- **So sánh A/B & Xuất báo cáo:** Đối chiếu chênh lệch giữa hai lần kiểm tra (`điểm %`, số dòng/lượt vi phạm theo từng quy tắc) và xuất báo cáo chuẩn hóa sang **Excel (`.xlsx`)**, **CSV lỗi** và **JSON**.
- **Bảo mật & Toàn vẹn CSDL:**
  - Băm mật khẩu bằng **Argon2id**, xác thực bằng **HttpOnly Session Cookie**, chống CSRF bằng kiểm tra `Origin` + `X-CSRF-Token`, ghi nhận nhật ký kiểm toán (`audit_logs`).
  - PostgreSQL có 16 bảng ứng dụng và bảng phiên bản Alembic. Migration hiện tại là `0023`.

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
- **Python 3.11** và **Node.js 22.12+**

### Các bước chạy cục bộ

1. **Khởi tạo biến môi trường:**
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
   *(Cập nhật mật khẩu CSDL và các khóa bí mật cục bộ trong `backend\.env`; không đưa tệp `.env` lên Git.)*

2. **Khởi động PostgreSQL & áp dụng migration:**
   ```powershell
   docker compose --env-file backend/.env up -d --wait
   Set-Location backend
   py -3.11 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m alembic upgrade head
   # Chỉ chạy khi khởi tạo cơ sở dữ liệu mới
   .\.venv\Scripts\python.exe -m app.cli.create_admin
   Set-Location ../frontend
   npm ci
   Set-Location ..
   ```

3. **Khởi chạy ứng dụng (Backend + Frontend):**
   - Nhấp đúp **`start.cmd`** (hoặc chạy `powershell -ExecutionPolicy Bypass -File scripts\start.ps1`).
   - Giao diện Web: `http://127.0.0.1:5173/`
   - Backend API health: `http://127.0.0.1:8000/api/health`

4. **Chuẩn bị thực hành**. Đăng nhập bằng Admin vừa tạo. Tạo chi nhánh và tài khoản cho ba vai trò còn lại. Steward tạo bộ dữ liệu, từ điển, quy tắc và đợt. Owner tải mẫu rồi nộp CSV. Dữ liệu trình diễn và mật khẩu được quản lý riêng.

> Khi triển khai Internet, dùng cơ sở dữ liệu riêng, đặt biến môi trường trên máy chủ, bật HTTPS và AUTH_COOKIE_SECURE=true, khai báo đúng AUTH_ALLOWED_ORIGINS. Phục vụ frontend/dist sau npm run build và chuyển tiếp /api đến FastAPI. Không mở công khai Vite hoặc PostgreSQL.





---

## Kiểm thử & Bằng chứng đối chiếu

Kết quả T11B trên PostgreSQL cách ly gồm 1.145 ca backend, trong đó 1.138 đạt và 7 ca chuyển đổi dữ liệu lịch sử tạm hoãn. Bộ thử có cấu hình riêng. Không chạy kiểm thử ghi dữ liệu trên hệ thống đang phục vụ. Tài liệu và ảnh của bản 0018 được giữ để đối chiếu lịch sử.

- **Backend (Unit Tests — không cần PostgreSQL):**
  ```powershell
  Set-Location backend
  .\.venv\Scripts\python.exe -m pytest -q
  ```


- **Backend (Đầy đủ tích hợp trên PostgreSQL thật — tự tạo & xóa DB tạm):**
  ```powershell
  Set-Location backend
  $env:RUN_POSTGRES_TESTS='1'
  .\.venv\Scripts\python.exe -m pytest -q
  ```


- **Frontend (TypeScript Typecheck, Build & Unit Tests):**
  ```powershell
  Set-Location frontend
  npm.cmd run typecheck
  npm.cmd run build
  npm.cmd test
  ```
  Giao diện đã chạy 119/119 ca đạt, kiểm tra TypeScript và build thành công.

---

## Cấu trúc dự án

```text
├── backend/
│   ├── app/                # FastAPI routers, services, ORM models, quality engine
│   ├── migrations/         # Alembic 0001 đến 0023
│   ├── scripts/            # Tiện ích lịch sử, không tự chạy khi cài mới
│   ├── samples/            # Dữ liệu CSV & kết quả mẫu kiểm chứng quy tắc
│   └── tests/              # 62 tệp kiểm thử tự động (Unit + PostgreSQL Integration)
├── frontend/
│   ├── src/                # React + TypeScript UI, API clients, ThemeContext
│   └── tests/              # Kiểm thử giao diện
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
