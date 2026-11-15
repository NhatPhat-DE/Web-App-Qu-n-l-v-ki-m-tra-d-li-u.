# UI-7 — độ tin cậy trước khi gộp (15/11/2026)

Đã chạy đối chứng đúng 67 test backend từng lỗi ở 1B; **63 lỗi có từ trước, 4 kỳ vọng cũ cần cập nhật có lý do, 0 hồi quy ngoài thay đổi hợp đồng đã giải thích trong tập 67**. Đây không phải kết luận toàn bộ suite xanh. Không sửa test cũ, skip hoặc xfail. Chỉ thêm `backend/tests/test_ui7.py` và công cụ/bằng chứng/tài liệu UI-7. Các thay đổi conftest/test_dataset_catalog đã có sẵn khi bắt đầu, được giữ nguyên.

## 1. Baseline và lệnh thật

Baseline là `1dbde165db2203b506429174a39bc585282392b6` (`checkpoint/pre-item1b`), cha trực tiếp của `b71c5c0` thêm migration 0017; snapshot baseline chỉ có migration đến 0016. Xuất bằng `git archive --format=zip 1dbde16` vào `.runtime/ui7/baseline`, không checkout/reset working tree. Mã hiện tại là working tree; 551 file của review tip được đối chiếu nội dung thực (kể cả file hiện untracked), không có file thiếu/khác trước bổ sung UI-7. [Đối chiếu](ui7-evidence/working-tree-vs-review-tip.json).

Lệnh đã chạy từ thư mục gốc:

```powershell
backend/.venv/Scripts/python.exe -X utf8 scripts/ui7_compare.py
```

Script lấy chính xác 67 nodeid lỗi từ hai JUnit lịch sử `.runtime/item1b-final-{1,2}.xml`, ghi [danh sách](ui7-evidence/selected-67.json), rồi chạy song song hai tiến trình pytest độc lập, cwd lần lượt là snapshot baseline và repo hiện tại:

```text
python -X utf8 -m pytest <toàn bộ 67 nodeid trong selected-67.json> -q --tb=short --junitxml=<baseline-67 hoặc current-67>.xml
```

Hai tiến trình dùng Python/dependencies trong backend/.venv hiện tại, `RUN_POSTGRES_TESTS=1`, PYTHONPATH riêng theo cwd, DATABASE_URL lấy từ cấu hình QA `.runtime/ui4/private-env.json` (không in bí mật). Fixture tạo rồi xóa từng DB `webb_import_test_<uuid>`; migration baseline đến 0016, hiện tại đến 0017. DB QA chỉ dùng làm điểm kết nối để tạo DB test; không seed vào DB QA có sẵn hoặc DB chính. Không gọi 8000. Đây là đối chứng code/schema trong cùng môi trường dependencies hiện tại, không tái dựng môi trường lịch sử.

Đầu ra thật:

```text
baseline: 63 failed, 4 passed, 1 warning in 180.35s (0:03:00)
current:  67 failed, 1 warning in 188.91s (0:03:08)
exit baseline=1, current=1
```

[Log baseline đầy đủ](ui7-evidence/baseline-67.txt), [log hiện tại đầy đủ](ui7-evidence/current-67.txt), [JUnit baseline](ui7-evidence/baseline-67.xml), [JUnit hiện tại](ui7-evidence/current-67.xml), [console](ui7-evidence/comparison-console.txt). Một warning là deprecation Starlette/httpx.

| Nhóm | Số test | Baseline | Hiện tại | Phân loại |
|---|---:|---|---|---|
| AI dispatch / preview | 34 + 8 | FAIL | FAIL | Có từ trước: router AI đã tắt |
| NV02 / EXP01 / UX04 | 13 + 4 + 3 | FAIL | FAIL | Có từ trước: workflow/identity/đối soát cũ |
| Quality comparison | 1 | FAIL | FAIL | Có từ trước: trigger 0016 giữ bất biến run |
| Unique name: storage / classification fixture | 2 | PASS | FAIL | Kỳ vọng/fixture cũ, trái tên duy nhất 0017 |
| Rename column | 1 | PASS | FAIL | Kỳ vọng cũ, hợp đồng đổi tên trường 1B |
| Viewer report | 1 | PASS | FAIL | Kỳ vọng cũ, viewer được đọc theo 1B |
| **Tổng** | **67** | **63 FAIL / 4 PASS** | **67 FAIL** | **63 trước / 4 cũ / 0 hồi quy chưa giải thích** |

### Bảng từng test (không sửa)

| # | Nodeid | Baseline | Hiện tại | Phân loại / lý do |
|---:|---|---|---|---|
| 1 | `backend/tests/test_ai_dispatch.py::test_valid_no_transaction_no_writes[required-admin]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 2 | `backend/tests/test_ai_dispatch.py::test_valid_no_transaction_no_writes[required-data_steward]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 3 | `backend/tests/test_ai_dispatch.py::test_valid_no_transaction_no_writes[unique-admin]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 4 | `backend/tests/test_ai_dispatch.py::test_valid_no_transaction_no_writes[unique-data_steward]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 5 | `backend/tests/test_ai_dispatch.py::test_valid_no_transaction_no_writes[numeric_range-admin]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 6 | `backend/tests/test_ai_dispatch.py::test_valid_no_transaction_no_writes[numeric_range-data_steward]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 7 | `backend/tests/test_ai_dispatch.py::test_denied_and_unconfirmed_no_adapter` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 8 | `backend/tests/test_ai_dispatch.py::test_output[{"suggestions":[]}-200]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 9 | `backend/tests/test_ai_dispatch.py::test_output[{}-502]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 10 | `backend/tests/test_ai_dispatch.py::test_output[xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx-502]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 11 | `backend/tests/test_ai_dispatch.py::test_output[{"suggestions":[],"extra":0}-502]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 12 | `backend/tests/test_ai_dispatch.py::test_output[not JSON-502]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 13 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-data_type]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 14 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-date_format]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 15 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-allowed_values]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 16 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-pattern]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 17 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[alone-unknown_rule]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 18 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-data_type]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 19 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-date_format]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 20 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-allowed_values]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 21 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-pattern]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 22 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[first-unknown_rule]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 23 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-data_type]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 24 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-date_format]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 25 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-allowed_values]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 26 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-pattern]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 27 | `backend/tests/test_ai_dispatch.py::test_out_of_scope_response_rejected_without_drafts_or_writes[last-unknown_rule]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 28 | `backend/tests/test_ai_dispatch.py::test_failures_counted_no_retry[timeout]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 29 | `backend/tests/test_ai_dispatch.py::test_failures_counted_no_retry[provider]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 30 | `backend/tests/test_ai_dispatch.py::test_runtime_not_configured` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 31 | `backend/tests/test_ai_dispatch.py::test_revoked_during_adapter` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 32 | `backend/tests/test_ai_dispatch.py::test_two_requests_one_inflight` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 33 | `backend/tests/test_ai_dispatch.py::test_user_quota_counts_errors` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 34 | `backend/tests/test_ai_dispatch.py::test_provider_error_mapping_survives_orchestration` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 35 | `backend/tests/test_quality_comparison.py::test_decimal_precision_and_same_version` | FAIL | FAIL | **Lỗi có từ trước** — Test cập nhật dataset_version_id của run đã lưu; trigger bất biến từ 0016 từ chối ở cả baseline và hiện tại. Không nới trigger để làm xanh. |
| 36 | `backend/tests/test_report_excel.py::test_forbidden_role_and_revoked_session` | PASS | FAIL | **Kỳ vọng cũ cần cập nhật** — Test mock viewer và đòi GET report/report.xlsx trả 403. 1B cho viewer đọc 200. Assertion revoked-session nằm sau assertion cũ nên chưa được chạy trong test này; không suy ra kiểm chứng 401 từ lượt này. |
| 37 | `backend/tests/test_reform.py::test_ct02_explicit_classification_filters_both_numerator_and_denominator` | PASS | FAIL | **Kỳ vọng cũ cần cập nhật** — Fixture setup tạo ba dataset cùng tên; bị unique-name 0017 chặn trước assertion Dashboard. Sau này cần đổi tên fixture riêng và giữ nguyên assertion phân loại/tử số/mẫu số; chưa sửa. |
| 38 | `backend/tests/test_ux04.py::test_quality_totals_separate_from_issues_and_completion` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 39 | `backend/tests/test_ux04.py::test_summary_uses_fixed_batch_queries_and_unenabled_is_explicit` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 40 | `backend/tests/test_ux04.py::test_failed_latest_run_blocks_completion_without_changing_quality_totals` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 41 | `backend/tests/test_ai_preview.py::test_preview_and_confirmation[True-True-admin]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 42 | `backend/tests/test_ai_preview.py::test_preview_and_confirmation[True-True-data_steward]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 43 | `backend/tests/test_ai_preview.py::test_preview_and_confirmation[False-False-admin]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 44 | `backend/tests/test_ai_preview.py::test_preview_and_confirmation[False-False-data_steward]` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 45 | `backend/tests/test_ai_preview.py::test_denied_before_payload` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 46 | `backend/tests/test_ai_preview.py::test_configuration_input_limits_and_rate` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 47 | `backend/tests/test_ai_preview.py::test_payload_limits_revoked_session_and_secret_rotation` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 48 | `backend/tests/test_ai_preview.py::test_503_and_preauth_rejection` | FAIL | FAIL | **Lỗi có từ trước** — Router AI đã bị tắt ở CSV MVP trước 0017; cùng test lỗi trên baseline và hiện tại. Xem traceback hai lượt. |
| 49 | `backend/tests/test_nv02.py::test_lifecycle_reorder_rechecks_failure_and_completion` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 50 | `backend/tests/test_nv02.py::test_same_run_idempotency_and_key_zero` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 51 | `backend/tests/test_nv02.py::test_same_file_config_edit_does_not_duplicate_or_resolve` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 52 | `backend/tests/test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\n,X,2,Able\nB,X,3,Bee\nC,X,8,Cee\n-IDENTITY_MISSING]` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 53 | `backend/tests/test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\nA,X,2,Able\nA,X,3,Bee\nC,X,8,Cee\n-IDENTITY_DUPLICATE]` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 54 | `backend/tests/test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\nB,X,3,Bee\nC,X,8,Cee\n-RECORD_MISSING_OR_KEY_CHANGED]` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 55 | `backend/tests/test_nv02.py::test_invalid_or_disappeared_identity_never_resolves[id,part,amount,name\nZ,X,2,Able\nB,X,3,Bee\nC,X,8,Cee\n-RECORD_MISSING_OR_KEY_CHANGED]` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 56 | `backend/tests/test_nv02.py::test_identity_and_rule_changes_preserve_evidence` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 57 | `backend/tests/test_nv02.py::test_unbound_old_rows_never_auto_acquire_identity` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 58 | `backend/tests/test_nv02.py::test_roles_transitions_ignore_and_exception_completion` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 59 | `backend/tests/test_nv02.py::test_completion_conflicts_serialize[upload]` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 60 | `backend/tests/test_nv02.py::test_completion_conflicts_serialize[rule]` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 61 | `backend/tests/test_nv02.py::test_running_run_blocks_completion` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 62 | `backend/tests/test_exp01.py::test_composite_snapshot_survives_identity_and_metadata_changes` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 63 | `backend/tests/test_exp01.py::test_reordered_rows_and_formula_like_keys_are_exact_source_cells` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 64 | `backend/tests/test_exp01.py::test_no_identity_does_not_borrow_configuration_created_later` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 65 | `backend/tests/test_exp01.py::test_unfinished_run_and_additive_snapshot_persistence` | FAIL | FAIL | **Lỗi có từ trước** — Test hợp đồng workflow/identity/đối soát cũ, router bị tắt trong CSV MVP trước 0017; lỗi tái hiện cả hai lượt. Không mở lại router để làm xanh. |
| 66 | `backend/tests/test_dataset_metadata.py::test_invalid_input_and_ownership` | PASS | FAIL | **Kỳ vọng cũ cần cập nhật** — Test cũ đưa name=rename vào nhóm payload luôn phải 422. 1B hỗ trợ đổi tên trường và trả 409 COLUMN_USED_BY_RULE nếu trường đang được quy tắc dùng; không còn hợp đồng từ chối mọi rename. |
| 67 | `backend/tests/test_data_model_postgres.py::test_storage_and_constraints_rollback` | PASS | FAIL | **Kỳ vọng cũ cần cập nhật** — 0017 cấm trùng lower(name) với dataset chưa xóa; test cũ chủ động INSERT hai tên demo. Baseline cho phép, hiện tại IntegrityError uq_datasets_active_name. Yêu cầu 1B và test_item1b xác nhận tên duy nhất/xóa mềm. |

## 2. Kế hoạch nhánh — chưa gộp

Đã chạy `git merge-base --is-ancestor` cả hai chiều cho từng cặp liền kề. [Lệnh và exit code thật](ui7-evidence/branches.txt): chiều xuôi **0**, chiều ngược **1** ở cả tám cặp. Git dùng exit code làm đầu ra; không có stdout là bình thường. `git rev-parse b71c5c0^` trả `1dbde165db2203b506429174a39bc585282392b6`. `git merge-base --is-ancestor main review/ui6-navigation-behavior` trả **0**.

```text
1dbde16 checkpoint/pre-item1b
  -> b71c5c0 review/item1b-mvp-schema
  -> e6887b8 checkpoint/pre-ui4
  -> 5224231 review/ui4-mvp
  -> 7d0a6e7 review/ui5-api-audit
  -> 98483f9 review/qa1-round2
  -> d8c8465 review/qa-drafts-nt07
  -> edf69f4 review/ui6-owner-scope
  -> c0dfb23 review/ui6-navigation-behavior
```

**Đây là một chuỗi thẳng. `review/ui6-navigation-behavior` chứa toàn bộ các thay đổi đã commit đến UI-6**, gồm cả hai checkpoint; không chỉ chứa phần UI-6. Tất cả `feat/*`, `main`, `origin/main` đang trỏ `dd898fa`; `feat/ui7-reliability` hiện chỉ là tên nhánh làm việc, chưa chứa các thay đổi trong lịch sử commit. UI-7 vừa bổ sung vẫn chưa commit, chưa nhánh nào chứa phần đó trong lịch sử.

`git diff --stat <review-tip>` coi các file hiện untracked như bị thiếu nên log có 61 file xóa giả theo góc nhìn index. Không dùng thống kê ấy kết luận thiếu mã: đã đọc archive tip và so nội dung **551 file**, chuẩn hóa CRLF/LF, kết quả `missing=[]`, `different=[]`; bao gồm file đang untracked. [Bằng chứng](ui7-evidence/working-tree-vs-review-tip.json). Đây là so sánh nội dung, không khẳng định working tree/index sạch hoặc executable bits giống nhau.

Thứ tự review theo chuỗi trên: baseline/checkpoint → 1B → checkpoint trước UI4 → UI4 → UI5 → QA1 → NT07 → Owner scope → navigation → UI7. Cách gộp đề xuất sau khi review chấp thuận: dùng checkout/worktree **sạch**, cập nhật main rồi `git merge --ff-only review/ui6-navigation-behavior`; chỉ cần gộp tip vì tổ tiên đã có đủ. Nếu quy trình yêu cầu gộp từng hạng mục, fast-forward từng review ref theo đúng thứ tự, giữ các checkpoint và xem cả phạm vi MVP trước 1B vì main mới chỉ là initial commit. Trước đó cần đóng gói UI-7 thành commit nối từ c0dfb23 trên nhánh review riêng, rồi gộp tip UI-7 khi được duyệt. Không cherry-pick lại cả chuỗi; không checkout/reset/merge trên working tree đang bẩn. Kiểm tra ancestry lại với main đã fetch tại thời điểm gộp; bằng chứng ở đây chỉ phản ánh refs local hiện tại, chưa xác minh remote mới nhất.

## 3. Dataset không có Owner — test mới đã chạy

Trong phiên UI-7 đã thêm `backend/tests/test_ui7.py` ở working tree gốc, ba ca tham số hóa trên PostgreSQL tạm mới qua fixture `isolated_database`, migration head=0017. Mỗi ca seed dữ liệu kiểm thử, đặt `datasets.owner_user_id=NULL`, tạo User/Session thật, xác nhận vai trò qua `/api/auth/me`, lấy CSRF rồi gọi API. Không mock `find_session` hoặc quyền. Không sửa test có sẵn hay mã nghiệp vụ.

Thiết lập để chạy lại (không in cấu hình bí mật; từ PowerShell ở gốc repo):

```powershell
$ui7Qa = Get-Content .runtime/ui4/private-env.json -Raw | ConvertFrom-Json
$ui7Qa.PSObject.Properties | ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name, [string]$_.Value, 'Process') }
$env:RUN_POSTGRES_TESTS = '1'
$env:PYTHONPATH = "$PWD\backend;$PWD\backend\tests;$PWD\scripts"
backend/.venv/Scripts/python.exe -X utf8 -m pytest backend/tests/test_ui7.py -q -s --tb=short --junitxml=docs/ui7-evidence/unassigned-owner.xml
backend/.venv/Scripts/python.exe -X utf8 -m pytest backend/tests/test_item1b.py -q --tb=short --junitxml=docs/ui7-evidence/item1b-contracts.xml
```

Hai lệnh pytest trên đã được chạy qua Python subprocess với env tương đương, argv ghi đầu mỗi log. Dùng shell QA riêng; đóng shell sau kiểm thử để không mang DATABASE_URL QA sang vận hành.

| Thao tác trên dataset NULL Owner | Owner | Steward | admin |
|---|---:|---:|---:|
| GET dataset | 200 | 200 | 200 |
| Nhận lỗi | 403 | 201 | 201 |
| Báo đã sửa | 403 | 200 | 200 |
| Trả lại | 403 | 200 | 200 |
| Đóng lỗi | 403 | 200 | 200 |
| Upload phiên bản | 403 | 201 | 201 |
| Chạy kiểm tra | 403 | 201 | 201 |
| Tạo quy tắc | 403 | 201 | 201 |
| Tạo đợt | 403 | 201 | 201 |

Owner nhận mã `DATASET_OWNER_REQUIRED` ở cả 8 request ghi. Hash/nội dung của tất cả bảng public (trừ alembic_version) trước/sau các yêu cầu bị từ chối giống nhau. Steward/admin đi qua chuyển trạng thái hợp lệ, có note và revision thật: nhận → báo sửa → trả lại → báo sửa → đóng; mỗi thao tác thành công được kiểm tra response. Dataset vẫn NULL Owner sau mỗi ca. `test_item1b.py` hiện có xác nhận unique-name/soft-delete, guard trường, audit, viewer thật và bảo toàn dữ liệu khi downgrade/upgrade.

Đầu ra thật:

```text
3 passed, 1 warning in 33.23s
5 passed, 1 warning in 28.44s
```

[Log 3 ca + từng HTTP status](ui7-evidence/unassigned-owner.txt), [JUnit](ui7-evidence/unassigned-owner.xml), [log 5 ca hợp đồng 1B](ui7-evidence/item1b-contracts.txt), [JUnit 1B](ui7-evidence/item1b-contracts.xml). Kết quả API trong tiến trình ASGI/TestClient, PostgreSQL thật; không phải browser E2E hoặc HTTP qua cổng QA.

## 4. Kế hoạch đưa lên môi trường chính 8000 — CHƯA THỰC HIỆN

Mọi lệnh trong phần này là **dự kiến**, không có đầu ra được gán là đã chạy. Không dùng shell đã nạp env QA. Chưa đọc trạng thái DB chính hiện tại; tài liệu cũ nói đã lên 0017 nhưng không coi đó là xác minh hiện thời. Không tự chạy script reset/seed.

### A. Chốt bản phát hành và preflight

1. Sau quyết định về 67 lỗi, chọn commit đã review gồm UI-7, ghi SHA, lock dependency, cấu hình vận hành và cấu hình frontend. Build frontend (`npm --prefix frontend run build`) trên bản phát hành; không đổi tùy tiện dependency để chữa warning.
2. Dùng shell vận hành sạch; xác nhận DATABASE_URL đến đúng DB chính và khác QA, không ghi URL/password vào log. Ghi tên DB, Alembic revision và SHA mã hiện đang chạy; kiểm tra backup đủ dung lượng. Tạm chặn ghi từ UI/API trong cửa sổ bảo trì, chờ job/run/import đang xử lý hoàn tất, dừng backend 8000 đúng PID sau xác minh command line để giữ dữ liệu không đổi khi so snapshot.
3. Trong backend, lệnh dự kiến `..\backend\.venv\Scripts\python.exe -m alembic current` cần dùng đúng đường dẫn; cách rõ ràng từ gốc repo:

```powershell
Push-Location backend
.venv/Scripts/python.exe -m alembic current
Pop-Location
```

Nếu revision=0016: preflight tên trùng không phân biệt hoa thường trước khi migration:

```sql
SELECT lower(name), array_agg(id ORDER BY id)
FROM datasets GROUP BY lower(name) HAVING count(*) > 1;
```

Phải không có dòng. Nếu đã có is_deleted, chỉ xét `WHERE is_deleted=false`. Nếu có trùng tên, dừng và lập phương án dữ liệu được duyệt, không tự đổi tên/xóa. Nếu revision đã=0017: không ép downgrade để chạy lại; vẫn backup, kiểm tra schema và triển khai code. Nếu revision khác: dừng đánh giá đường nâng cấp.

### B. Sao lưu và phục hồi thử trước migration

4. Tạo `.backups/ui7-<timestamp>/`, lưu manifest gồm thời gian, SHA code cũ/mới, revision, count/max-id/SHA256 từng bảng/cột gốc, số dataset/đợt/version/run, ID và run_number cùng snapshot lịch sử. Có thể dùng `scripts/nv01_migrate.snapshot(engine)` để so dữ liệu gốc; ghi thêm snapshot Dashboard trước bảo trì. Sao lưu cấu hình riêng ở nơi kiểm soát truy cập, không đưa .env vào bằng chứng công khai.
5. Dump PostgreSQL định dạng custom bằng `pg_dump -Fc`. Mẫu lệnh subprocess của `scripts/migrate_item1b.py` dùng `docker exec webb-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'`; trước khi dùng phải đối chiếu DB container với DATABASE_URL đích. Ghi stdout **nhị phân** vào database.dump bằng Python `open(...,'wb')`, kiểm tra exit=0, file không rỗng, SHA256. Không chuyển dump qua pipeline text PowerShell 5.1.
6. Tạo DB restore tạm có tên riêng, khôi phục từ dump bằng `docker exec -i ... pg_restore --exit-on-error --no-owner ... -d <restore_db>` với binary stdin. So snapshot DB phục hồi với manifest; kiểm chứng đọc các run/snapshot. Nếu restore/hash sai, dừng trước migration. Chỉ dọn đúng DB restore tạm đã kiểm tra tên; giữ backup/manifest/hash/kết quả kiểm chứng theo chính sách lưu trữ.

`scripts/migrate_item1b.py` đang gộp backup+restore+upgrade head trong một lần chạy, không hỗ trợ backup-only và đòi revision=0016. **Không chạy nó để “chỉ sao lưu”**. Khi vận hành cần tách bước backup/restore được review, áp đúng 0017 sau khi backup đã đạt.

### C. Áp migration 0017 và kiểm chứng dữ liệu

7. Khi DB đang 0016, backup/restore đã đạt và ứng dụng vẫn dừng ghi, chạy ở release đã chọn:

```powershell
Push-Location backend
.venv/Scripts/python.exe -m alembic upgrade 0017
if ($LASTEXITCODE -ne 0) { throw 'Migration failed; keep maintenance mode' }
.venv/Scripts/python.exe -m alembic current
Pop-Location
```

Yêu cầu revision=0017; xác nhận partial unique index `uq_datasets_active_name`, is_deleted, dataset_columns.data_type, role viewer và audit_logs/triggers. So snapshot với **bộ cột gốc trước migration** để tránh coi cột mới là thay đổi dữ liệu. IDs, CSV values, version/run_number, kết quả và rule snapshots lịch sử phải giữ nguyên. Migration lỗi hoặc hash khác: giữ bảo trì, không khởi động mã mới.

### D. Khởi động lại đúng dịch vụ 8000

8. Xác định lại PID của listener 8000 bằng `Get-NetTCPConnection -LocalPort 8000 -State Listen` và đối chiếu `Get-CimInstance Win32_Process` với backend release/câu lệnh uvicorn. Không kill theo tên python hoặc đụng QA 8018. Nếu chưa dừng ở A thì dừng đúng PID, khởi động backend từ release, env chính. Mẫu lệnh dự kiến từ gốc release:

```powershell
Start-Process -FilePath "$PWD\backend\.venv\Scripts\python.exe" -ArgumentList '-m uvicorn app.main:app --host 127.0.0.1 --port 8000' -WorkingDirectory "$PWD\backend" -WindowStyle Hidden -RedirectStandardOutput "$PWD\.runtime\backend.stdout.log" -RedirectStandardError "$PWD\.runtime\backend.stderr.log"
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health/db
```

Cả hai health phải 200. Không dựa vào `start.cmd` để restart: script đó chỉ khởi động/migrate nếu health chưa tốt, backend 8000 cũ đang khỏe sẽ không được thay thế. Phục vụ frontend build đồng bộ code API; nếu dev frontend 5173 thì kiểm tra lại đúng proxy 8000.

### E. Kiểm tra Dashboard và mở lại ghi

9. Đăng nhập admin/Steward qua UI 5173, tải Dashboard với cùng data_scope/brand/store/batch filters như trước. API `/api/batch-dashboard` trả 200, không 500; số đợt/total_rows/violated_rows_count/total_violations_count và tỷ lệ phải khớp baseline theo cùng bộ lọc, không bị lẫn TEST vào BUSINESS. Chuyển BUSINESS/TEST/ALL và reload giữ số liệu đúng; kiểm tra console/network. Mở dataset/đợt có lịch sử: URL/ID/run_number và snapshot cũ không đổi; viewer xem báo cáo được. Kiểm tra dataset hiện hữu NULL Owner hiển thị hợp lý, Owner bị khóa thao tác; không tạo QA fixture trong DB chính.
10. Chỉ mở ghi khi health/schema/hash/Dashboard đều đạt, ghi lại SHA/revision/backup/thời gian/người vận hành và bằng chứng đã bỏ token/CSRF. Nếu cần smoke ghi trên môi trường chính, cần phạm vi dữ liệu vận hành được chỉ định riêng; chưa thực hiện trong UI-7 này.

### F. Quay lui

Nếu thất bại trước migration: giữ DB/code cũ, xử lý nguyên nhân rồi kiểm tra lại. Nếu migration thành công nhưng code/Dashboard lỗi: duy trì bảo trì, lưu log, dùng code đã kiểm chứng tương thích schema 0017. Khi cần quay lui DB: restore dump vào **DB khác**, kiểm hash, chuyển DATABASE_URL sang DB restore với code tương ứng 0016, khởi động lại và kiểm health/Dashboard trước khi mở ghi; giữ DB lỗi để điều tra. Không ghi đè DB chính và không dùng `alembic downgrade` như biện pháp khôi phục đầy đủ: downgrade 0017 giữ schema bổ sung/audit khi có dữ liệu. Nếu đã mở ghi, đánh giá dữ liệu mới cần bảo toàn trước khi chuyển sang backup.

## 5. Phần chưa kiểm tra / điều kiện trước khi gộp

- Chưa chạy lại toàn bộ backend suite; 925 pass/67 fail lịch sử không phải kết quả toàn bộ trên mã hiện tại. Chưa khẳng định không có hồi quy ngoài tập 67. Chưa chạy frontend test/build trong UI-7.
- Chưa kiểm tra browser E2E cho dataset NULL Owner, chưa thử HTTP qua uvicorn/proxy cho test mới. Test Owner bị chặn ở tầng quyền ngay cả payload trạng thái; không chứng minh toàn bộ edge cases giao dịch/concurrency.
- Chưa sửa 4 test cũ; 63 test cũ còn đỏ. Cần quyết định bảo trì test hợp đồng cũ trong hạng mục tiếp theo hoặc chấp nhận ngoại lệ rõ ràng trước gộp; không coi suite hiện tại xanh.
- Chưa fetch remote/merge/commit/push. UI-7 và mã làm việc vẫn cần được đóng gói trên đúng review ancestry. Chưa thực thi kế hoạch triển khai, backup/restore/migration/restart/health/Dashboard trên môi trường 8000.
- Các bằng chứng lưu raw traceback/JUnit cho môi trường local, không chứa DATABASE_URL được chủ động in; trước chia sẻ ngoài nhóm vẫn kiểm lại dữ liệu fixture/đường dẫn máy.


## Ghi chú đóng gói tài liệu khi làm UI-9

Bản ghi này là kết quả lịch sử của phiên UI-7 trên working tree gốc. `test_ui7.py` và `scripts/ui7_compare.py` chưa được đưa vào nhánh review/ui6-navigation-behavior; commit tài liệu chỉ lưu báo cáo và bằng chứng, không mang theo mã/test. UI-9 chạy lại toàn bộ suite trên nhánh review chính xác, thay thế giới hạn kiểm tra một phần của UI-7; xem `UI9_RELIABILITY_HANDOVER.md`.
