# DataGuard SME — Hệ thống Quản lý Danh mục và Kiểm tra Chất lượng Dữ liệu cho chuỗi F&B

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.143.0-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17.11-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React-19.3.0-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0.2-3178C6?logo=typescript&logoColor=white)

**DataGuard SME** là ứng dụng web quản lý danh mục dữ liệu và kiểm tra chất lượng dữ liệu CSV dành cho doanh nghiệp vừa và nhỏ, đặc biệt là chuỗi F&B. Hệ thống tổ chức dữ liệu theo mô hình ba cấp:

```text
Dataset (bộ dữ liệu) → Batch (đợt nghiệp vụ) → Version (phiên bản tệp)
```

Mỗi Dataset có cấu trúc cột, từ điển dữ liệu và quy tắc chất lượng. Mỗi Batch gắn với một đợt nghiệp vụ, chi nhánh và kỳ báo cáo. Mỗi Version đại diện cho một lần nộp tệp CSV hoặc XLSX và có thể được kiểm tra, lưu kết quả, so sánh với phiên bản khác và xuất báo cáo.

## Phân quyền

Hệ thống có 4 vai trò được kiểm tra trong mã nguồn:

| Vai trò | Quyền chính |
|---|---|
| `Admin` | Quản lý tài khoản, kích hoạt/vô hiệu hóa người dùng, đặt lại mật khẩu và đổi vai trò |
| `Data Steward` | Quản trị cấu trúc Dataset, từ điển dữ liệu, quy tắc chất lượng, xác minh và xử lý sự cố |
| `Data Owner` | Nộp tệp theo Batch được giao, theo dõi kết quả và cập nhật xử lý sự cố thuộc phạm vi |
| `Viewer` | Xem dữ liệu và báo cáo trong phạm vi được phép |

## Chức năng chính trong mã nguồn

- Quản lý Dataset, cột dữ liệu, mô tả, phân loại dữ liệu và Data Steward phụ trách.
- Quản lý chi nhánh/đơn vị cung ứng, Batch, kỳ báo cáo và phân công Data Owner.
- Nạp tệp CSV/XLSX, suy luận cấu trúc và tạo Version mới; hỗ trợ nạp nhiều phiên bản của cùng một Batch.
- Kiểm tra dữ liệu bằng các quy tắc: `required`, `unique`, `numeric_range`, `data_type`, `date_format`, `allowed_values`, `pattern` và `date_in_period`.
- Lưu schema snapshot và rule snapshot cho mỗi lần chạy để bảo toàn ngữ cảnh kiểm tra.
- Hiển thị tổng quan, kết quả từng dòng/cột, biểu đồ xu hướng và đối chiếu A/B giữa các phiên bản.
- Quy trình xử lý sự cố với các trạng thái `OPEN`, `IN_PROGRESS`, `PENDING_RECHECK`, `RESOLVED` và lịch sử thay đổi.
- Xuất báo cáo Excel `.xlsx`, CSV lỗi và JSON; xem nhật ký kiểm toán.
- Xác thực bằng phiên đăng nhập qua HttpOnly cookie, kiểm tra CSRF và phân quyền theo vai trò.
- Giao diện React hỗ trợ chuyển chế độ giao diện, điều hướng theo phạm vi vai trò và các trang quản trị/tài khoản.

## Kiến trúc

Hệ thống gồm Backend FastAPI, Frontend React/TypeScript và PostgreSQL.

```text
Trình duyệt
   ├─ Frontend React/Vite (127.0.0.1:5173)
   │    └─ proxy /api → Backend
   └─ Backend FastAPI/Uvicorn (127.0.0.1:8000)
        ├─ SQLAlchemy ORM
        ├─ Alembic migration
        └─ PostgreSQL (127.0.0.1:5432 mặc định)
```

## Công nghệ sử dụng

### Backend

Thông tin dưới đây được lấy từ `backend/requirements.txt`.

| Thành phần | Phiên bản |
|---|---|
| Python | 3.11 |
| FastAPI | 0.143.0 |
| Starlette | 1.8.0 |
| Uvicorn | 0.54.0 |
| Pydantic | 2.14.1 |
| SQLAlchemy | 2.1.4 |
| Alembic | 1.20.0 |
| Psycopg / Psycopg-binary | 3.3.6 |
| python-dotenv | 1.2.4 |
| python-multipart | 0.0.32 |
| Argon2-cffi / Argon2-cffi-bindings | 25.1.0 / 26.1.0 |
| google-re2 | 1.1.20251105 |
| XlsxWriter | 3.2.9 |
| Pytest | 9.1.1 |

Backend còn sử dụng Google Auth/Google Gen AI và các thư viện HTTP/TZ được liệt kê trong `backend/requirements.txt`; cấu hình AI preview có trong `.env.example` nhưng không phải là phần bắt buộc để khởi chạy hệ thống nghiệp vụ.

### Frontend

Thông tin dưới đây được lấy từ `frontend/package.json`.

| Thành phần | Phiên bản |
|---|---|
| React / React DOM | 19.3.0 |
| TypeScript | 7.0.2 |
| Vite | 8.3.4 |
| @vitejs/plugin-react | 6.1.2 |
| lucide-react | 1.57.0 |
| PapaParse | 5.7.0 |
| @types/react / @types/react-dom | 19.x |

`package.json` yêu cầu Node.js `^20.19.0 || >=22.12.0`.

### Cơ sở dữ liệu và triển khai

- PostgreSQL: image Docker `postgres:17.11-bookworm`.
- ORM: SQLAlchemy 2.1.4.
- Migration: Alembic 1.20.0.
- Docker Compose: file `compose.yaml` khởi động PostgreSQL và volume `postgres_data`.
- Phần Backend chưa có Dockerfile; Backend và Frontend được chạy trực tiếp bằng Uvicorn và Vite trong hướng dẫn cục bộ.

## Cấu trúc thư mục

```text
├── backend/
│   ├── app/
│   │   ├── cli/             # Lệnh tạo tài khoản Admin
│   │   ├── routers/         # API FastAPI theo miền nghiệp vụ
│   │   ├── services/        # Quy tắc, chạy kiểm tra, import, auth, báo cáo
│   │   ├── main.py          # Khởi tạo ứng dụng FastAPI
│   │   ├── models.py        # ORM SQLAlchemy
│   │   └── config.py        # Đọc backend/.env
│   ├── migrations/
│   │   ├── env.py           # Cấu hình Alembic
│   │   └── versions/        # Revision 0001 → 0023
│   ├── scripts/
│   │   └── seed_katinat_fnb_demo.py
│   ├── tests/               # Pytest unit/integration
│   ├── samples/             # CSV/XLSX và kết quả mẫu
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/             # Client gọi API
│   │   ├── theme/           # Theme và biến giao diện
│   │   └── workspace/       # Trang, dialog và logic giao diện
│   ├── tests/               # Node test cho logic giao diện
│   ├── package.json
│   └── vite.config.ts
├── scripts/
│   ├── seed_inventory.py    # Seed tồn kho thử nghiệm trên DB demo riêng
│   └── start.ps1            # Khởi chạy Docker, Backend và Frontend
├── docs/
│   ├── presentation/        # Tài liệu trình bày
│   └── evidence/            # Dữ liệu bằng chứng
├── qa_test_data/            # Fixture CSV dùng kiểm thử
├── compose.yaml             # PostgreSQL 17.11
├── start.cmd                # Điểm khởi chạy nhanh trên Windows
└── README.md
```

## Yêu cầu môi trường

- Python 3.11.
- Node.js `^20.19.0` hoặc `>=22.12.0`; khuyến nghị Node.js 22.12 trở lên.
- npm đi kèm Node.js.
- PostgreSQL 17 nếu cài trực tiếp; hoặc Docker Desktop hỗ trợ Docker Compose.
- Windows PowerShell được dùng bởi `scripts/start.ps1` và `start.cmd`.

## Cài đặt và chạy cục bộ

Các bước dưới đây giả định terminal đang ở thư mục gốc repository.

### 1. Tạo môi trường Backend

```powershell
Set-Location backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Set-Location ..
```

### 2. Cấu hình biến môi trường

Tạo `backend/.env` từ mẫu:

```powershell
Copy-Item backend\.env.example backend\.env
```

Các biến mẫu có trong `backend/.env.example`:

```dotenv
DATABASE_URL=postgresql+psycopg://demo_user:change_me@127.0.0.1:5432/data_catalog
POSTGRES_USER=demo_user
POSTGRES_PASSWORD=change_me
POSTGRES_DB=data_catalog
POSTGRES_PORT=5432

AUTH_CSRF_SECRET=
AUTH_ALLOWED_ORIGINS=http://127.0.0.1:5173
AUTH_COOKIE_SECURE=false

AI_PREVIEW_SECRET=
GEMINI_API_KEY=
GEMINI_MODEL=
```

Chỉ dùng giá trị mẫu để phát triển cục bộ. Hãy thay `demo_user`, `change_me`, database và secret bằng giá trị do bạn tự chọn; không commit `backend/.env`, không đưa secret thật vào tài liệu hoặc mã nguồn.

`AUTH_CSRF_SECRET` là secret bí mật dành cho cơ chế CSRF. `AUTH_ALLOWED_ORIGINS` phải khớp origin của Frontend (mặc định `http://127.0.0.1:5173`). Nếu dùng HTTPS khi triển khai, đặt `AUTH_COOKIE_SECURE=true`.

### 3. Khởi động PostgreSQL

#### Cách A: Docker Compose

```powershell
docker compose --env-file backend/.env up -d --wait
docker compose ps
```

Compose sử dụng host `127.0.0.1`, cổng PostgreSQL mặc định `5432`, database `data_catalog` và các thông tin từ `backend/.env`.

#### Cách B: PostgreSQL cài trực tiếp

Tạo database và tài khoản PostgreSQL tương ứng, sau đó đặt `DATABASE_URL` trong `backend/.env` đúng với thông tin cục bộ. Ví dụ cấu trúc URL (không phải secret thật):

```dotenv
DATABASE_URL=postgresql+psycopg://<user>:<password>@127.0.0.1:5432/<database>
```

### 4. Chạy migration Alembic

Revision mới nhất hiện có trong repository là `0023`.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
Set-Location ..
```

Kết quả `alembic current` phải có revision `0023`. Nếu migration báo lỗi kết nối, kiểm tra PostgreSQL đã chạy, `DATABASE_URL` đúng và database tồn tại.

### 5. Tạo tài khoản Admin đầu tiên

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m app.cli.create_admin
Set-Location ..
```

Lệnh hỏi tương tác tên đăng nhập, mật khẩu và xác nhận mật khẩu. Không có tài khoản Admin mặc định được hard-code trong repository.

Sau khi đăng nhập bằng Admin, tài khoản Data Steward, Data Owner và Viewer có thể được tạo/chỉnh sửa bằng giao diện quản trị tài khoản hoặc API Admin.

### 6. Cài Frontend

```powershell
Set-Location frontend
npm ci
Set-Location ..
```

### 7. Chạy Backend và Frontend

#### Cách A: Chạy thủ công

Terminal 1 — Backend:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
Set-Location ..
```

Terminal 2 — Frontend:

```powershell
Set-Location frontend
npm run dev
Set-Location ..
```

#### Cách B: Script khởi chạy Windows

```powershell
.\start.cmd
```

Script `start.cmd` gọi `scripts/start.ps1`, kiểm tra Docker Desktop, khởi động PostgreSQL, chạy migration nếu cần, khởi động Backend và Frontend rồi mở trình duyệt.

URL mặc định:

- Frontend: `http://127.0.0.1:5173/`
- Backend API: `http://127.0.0.1:8000`
- API health: `http://127.0.0.1:8000/api/health`
- API health database: `http://127.0.0.1:8000/api/health/db`
- Swagger/ReDoc của FastAPI: `http://127.0.0.1:8000/docs` và `http://127.0.0.1:8000/redoc`

## Dữ liệu mẫu và seed

Repository có hai script seed khác nhau:

1. `backend/scripts/seed_katinat_fnb_demo.py`: nạp dữ liệu F&B mẫu (Katinat), 1 brand, 5 chi nhánh, 5 Dataset, 18 Batch và dữ liệu kiểm tra. Script này **không tạo tài khoản hoặc mật khẩu**; nó yêu cầu tài khoản `admin`, `demo_steward` và `demo_owner` đã tồn tại.

2. `scripts/seed_inventory.py`: seed tồn kho thử nghiệm an toàn, chỉ chạy với database tên bắt đầu `webb_demo_` và tự tạo database/migration riêng. Đây không phải seed tài khoản demo.

Ví dụ chạy seed F&B sau khi đã tạo các tài khoản cần thiết:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe scripts\seed_katinat_fnb_demo.py
Set-Location ..
```

Ví dụ chạy seed tồn kho trên database demo riêng:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe ..\scripts\seed_inventory.py --database webb_demo_inventory
Set-Location ..
```

Seed F&B có thể cập nhật dữ liệu/metadata BUSINESS hiện có để chuyển các Dataset không thuộc bộ demo sang phân loại `TEST`. Chỉ chạy trên database cho phép thử nghiệm hoặc demo.

## Tài khoản Demo và phân quyền

Repository không cung cấp một bộ tài khoản demo có mật khẩu cố định. Cách đăng nhập hiện tại là dùng tài khoản do Admin tạo; mật khẩu được người quản trị nhập khi tạo/tái thiết lập, không được ghi trong script seed.

| Vai trò | Cách cấp tài khoản |
|---|---|
| `Admin` | Tạo bằng `python -m app.cli.create_admin` cho Admin đầu tiên |
| `Data Steward` | Admin tạo tài khoản/chọn vai trò trong giao diện quản trị |
| `Data Owner` | Admin tạo tài khoản/chọn vai trò trong giao diện quản trị |
| `Viewer` | Admin tạo tài khoản/chọn vai trò trong giao diện quản trị |

Nếu dùng seed F&B, các tên tài khoản mà script mong đợi là `admin`, `demo_steward`, `demo_owner`; mật khẩu phải được thiết lập riêng trong database. Không có mật khẩu mặc định được công bố trong repo.

## Kiểm thử

### Backend

Chạy Pytest trong môi trường Backend:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pytest -q
Set-Location ..
```

Một số test PostgreSQL cần biến cấu hình test hoặc database PostgreSQL riêng. Không chạy test ghi dữ liệu trên database đang phục vụ. Các fixture/test có tên `*_postgres*`, `*_migration*` hoặc integration có thể cần cấu hình môi trường test theo `backend/tests/conftest.py`.

### Frontend

Các lệnh hiện có trong `frontend/package.json`:

```powershell
Set-Location frontend
npm run typecheck
npm test
npm run build
Set-Location ..
```

- `npm run typecheck`: chạy `tsc --noEmit`.
- `npm test`: chạy `node --test tests/*.test.mjs`.
- `npm run build`: chạy typecheck rồi Vite build.
- Frontend hiện không định nghĩa script `lint`.

## Xử lý sự cố thường gặp

### Cổng 5173 hoặc 8000 bị trùng

Vite dùng cổng `5173` với `strictPort: true`; Uvicorn trong hướng dẫn dùng `8000`. Hãy dừng tiến trình đang chiếm cổng hoặc thay đổi cấu hình đồng nhất cả lệnh chạy và proxy trong `frontend/vite.config.ts`.

### PostgreSQL chưa sẵn sàng hoặc chưa chạy migration

Kiểm tra:

```powershell
docker compose ps
docker compose logs postgres
```

Sau đó chạy lại `alembic upgrade head` trong thư mục `backend`. Nếu database mới trống, migration phải tạo schema từ revision `0001` đến `0023`.

### Lỗi CORS hoặc Cookie/CSRF

Đảm bảo `AUTH_ALLOWED_ORIGINS` trong `backend/.env` khớp chính xác origin Frontend, ví dụ `http://127.0.0.1:5173`. Khi dùng `127.0.0.1` ở frontend, không đổi một phần sang `localhost` nếu chính sách origin không cho phép. Khi dùng HTTPS, đặt `AUTH_COOKIE_SECURE=true`; khi chạy HTTP cục bộ, giữ `false`.

### Thiếu `backend/.env` hoặc sai `DATABASE_URL`

Tạo `.env` từ `.env.example`, kiểm tra `DATABASE_URL` dùng PostgreSQL và psycopg:

```dotenv
DATABASE_URL=postgresql+psycopg://<user>:<password>@127.0.0.1:5432/<database>
```

Nếu dùng Docker Compose, `POSTGRES_USER`, `POSTGRES_PASSWORD` và `POSTGRES_DB` trong `.env` phải phù hợp với database URL.

## Giấy phép

Phát hành theo giấy phép [MIT](LICENSE).
