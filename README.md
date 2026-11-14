# Chất lượng dữ liệu — CSV MVP

Luồng duy nhất: nhận CSV từ chi nhánh → kiểm tra quy tắc → xuất lỗi/sửa bên ngoài → tải phiên bản mới → kiểm tra lại → so sánh chất lượng.

Menu Tổng quan/Bộ dữ liệu; Chi nhánh và Tài khoản trong Cài đặt. Bộ dữ liệu cần tên/mô tả; đợt cần tên/chi nhánh, không bắt nhập kỳ. Hỗ trợ NOT_NULL, UNIQUE, FORMAT, RANGE. Theo dõi từng lỗi thủ công khi người dùng nhận xử lý; không yêu cầu khóa nhận diện, không tự đối soát xuyên phiên bản, không dùng chốt đợt hoặc AI trong bản này.

Nhấp `start.cmd` khi Docker Desktop sẵn sàng. Web http://127.0.0.1:5173/; API health http://127.0.0.1:8000/api/health. Dùng cấu hình môi trường/tài khoản hiện có. Database ứng dụng đã được sao lưu và dọn theo yêu cầu MVP; không tự seed dữ liệu khi chạy.

[Bàn giao MVP: backup/khôi phục, phạm vi, kiểm thử, URL và ảnh](docs/MVP_RESET_HANDOVER.md). Tài liệu REFORM cũ là lịch sử, không dùng làm phạm vi bản hiện tại. Migration hiện tại **0017**: số thứ tự lần kiểm tra cố định theo từng đợt; giữ ID/URL và snapshot lịch sử. Backup trước migration và bằng chứng bảo toàn nằm trong tài liệu bàn giao.

Frontend: `npm --prefix frontend test` và `npm --prefix frontend run build`.

Browser E2E trên DB riêng: `backend/.venv/Scripts/python.exe scripts/verify_mvp.py`. Fixture và đáp án trong `qa_test_data/mvp/`; không tạo dữ liệu QA trong DB ứng dụng.

`scripts/mvp_reset.py --execute` là thao tác xóa dữ liệu có backup, không dùng để khởi động hằng ngày.

Nghiệm thu số thứ tự/nhiều lỗi trên DB riêng còn chạy: http://localhost:5176/. Chi tiết tài khoản cục bộ, dữ liệu và ảnh trong bàn giao MVP. `backend/.venv/Scripts/python.exe scripts/run_number_acceptance.py` khởi động lại nếu cần, giữ dữ liệu đã chuẩn bị. Browser kiểm tra: `scripts/verify_run_numbers.py existing` rồi `scripts/verify_run_numbers.py acceptance` bằng Python của backend.

Backend1B bổ sung kiểu trường, tên bộ dữ liệu duy nhất khi chưa xóa, xóa mềm, viewer và nhật ký. Seed độc lập: `backend/.venv/Scripts/python.exe -X utf8 scripts/seed_inventory.py --database webb_demo_inventory_1b`; script từ chối seed database ứng dụng. Quy trình downgrade giữ phần schema bổ sung khi có dữ liệu để bảo toàn nhật ký/metadata; chi tiết trong bàn giao MVP.

UI-4: chọn Owner, tab Trường, xử lý lỗi và lịch sử theo từng lần kiểm tra; xác nhận trong trang. Test UI độc lập: `backend/.venv/Scripts/python.exe -X utf8 scripts/verify_ui4.py` (Python Playwright cấu hình bằng --playwright-python). Ma trận quyền, ảnh trước/sau và một test frontend tĩnh còn lỗi được ghi trong bàn giao MVP.
