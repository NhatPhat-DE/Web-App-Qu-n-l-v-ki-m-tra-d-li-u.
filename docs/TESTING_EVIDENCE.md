# Hướng dẫn đối chiếu bằng chứng kiểm thử — DataGuard SME

- **Mốc mã nguồn (Git HEAD trước khi dọn):** `ee12d53` (PostgreSQL `17.11`, Alembic `0018`, **16 bảng nghiệp vụ**).
- **Bản sao lưu CSDL ngoài repository:** `D:\UserFile\DNCN\Webb_DB_Backup\data_catalog_final_20261214.dump` (`164.950` bytes, SHA-256 `B3AB52701E5F7BC73791281FA293B9E0C2FB54A00BE071ABB3F02EB0AE5CE12A`, đã xác minh `pg_restore --list` thoát mã `0` với đủ `alembic_version` + 16 bảng dữ liệu).

## 1. Bảng đối chiếu Nội dung báo cáo → Test / Script → Fixture → Kết quả kỳ vọng

| Nội dung báo cáo | Test / Script tái lập | Fixture / Dữ liệu đầu vào | Kết quả kỳ vọng | Commit / Phiên bản |
|---|---|---|---|---|
| **Kiểm thử đơn vị Backend (không cần PG)** | `Set-Location backend; .\.venv\Scripts\python.exe -m pytest -q` | 62 tệp trong `backend/tests/`, `qa_test_data/mvp/`, `scripts/nv01_migrate.py`, `scripts/seed_inventory.py` | **639 passed**, 399 skipped (PG), **0 failed**, **0 errors** | `ee12d53` (`alembic 0018`) |
| **Kiểm thử tích hợp toàn bộ trên PostgreSQL thật** | `Set-Location backend; $env:RUN_POSTGRES_TESTS='1'; .\.venv\Scripts\python.exe -m pytest -q` | 62 tệp trong `backend/tests/` (tự tạo & xóa DB tạm, không sửa `data_catalog`) | **1000 passed**, **0 failed**, **0 errors**, 38 skipped (`test_qa1`: 2, `test_ui6`: 36 live server) | `ee12d53` (`alembic 0018`) |
| **Kiểm thử Frontend (Unit Test, Typecheck, Build)** | `Set-Location frontend; npm.cmd run typecheck; npm.cmd run build; npm.cmd test` | `frontend/tests/*.test.mjs` | **0 lỗi TS**, build thành công, **98/98 passed**, **0 failed** | `ee12d53` |
| **Thực nghiệm kiểm kê NVL V1 → V2 (10 dòng, 5 quy tắc)** | Quy trình qua API (`POST /versions/import`, `POST /rules`, `POST /runs`, `POST /handling/claim`, `PATCH /handling/status`, `GET /run-comparison`, `GET /report`, `GET /report.xlsx`) | `docs/evidence/kiem_ke_nvl_q1_v1.csv`, `docs/evidence/kiem_ke_nvl_q1_v2_da_sua.csv` | **V1:** `8/10` dòng lỗi (`9` lượt, `80%`); Owner tự đóng bị chặn `403 STEWARD_REQUIRED`; Steward đóng `RESOLVED` & trả lại `IN_PROGRESS`; **V2:** `0/10` lỗi; So sánh `delta`: `-8 dòng`, `-9 lượt`, `+80 điểm %` | `ee12d53` (`quality-v6`) |
| **Bộ dữ liệu demo F&B quy mô thực tế (Katinat Coffee & Tea House)** | `Set-Location backend; .\.venv\Scripts\python.exe -X utf8 scripts\seed_katinat_fnb_demo.py` | Sinh dữ liệu tổng hợp xác định (`RNG seed 20261213`) trên 1 thương hiệu, 5 chi nhánh, 5 bộ dữ liệu, 18 đợt | Dashboard `BUSINESS`: **1.850** dòng đã kiểm, **152** dòng lỗi (**8,22%**), **177** lượt, đạt chuẩn **91,78%**; 5 chi nhánh từ **84,74%** đến **99,46%**; đợt CN Đồng Khởi tuần 49 (`v1→v2`) tăng **+12,86 điểm %** | `ee12d53` (`alembic 0018`) |
| **7 loại quy tắc chất lượng & xuất báo cáo** | `backend/tests/test_quality_engine.py`, `test_quality_rules.py`, `test_quality_comparison.py`, `test_quality_report.py`, `test_report_excel.py` | Fixture nội bộ + `backend/samples/` | Đạt 100% (`required`, `unique`, `numeric_range`, `data_type`, `date_format`, `allowed_values`, `pattern` RE2, JSON/CSV/XLSX) | `ee12d53` |

## 2. Khôi phục bản sao lưu CSDL ngoài repository

```powershell
# Khôi phục vào PostgreSQL Docker container (webb-postgres-1)
docker cp "D:\UserFile\DNCN\Webb_DB_Backup\data_catalog_final_20261214.dump" webb-postgres-1:/tmp/restore.dump
docker exec webb-postgres-1 pg_restore -U demo_user -d data_catalog --clean --if-exists /tmp/restore.dump
docker exec webb-postgres-1 rm -f /tmp/restore.dump
```
