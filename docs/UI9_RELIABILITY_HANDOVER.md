# UI-9 — phân tích độ tin cậy trước khi gộp

Ngày 15/11/2026 (Asia/Bangkok). Phạm vi mã được chạy: **c0dfb2371824733f08ed22e59e2ecc1877d49983**, nhánh `review/ui6-navigation-behavior`. Baseline trước 0017: **1dbde165db2203b506429174a39bc585282392b6**, cha trực tiếp của b71c5c0. Commit cha trước khi cắt tính năng/thêm trigger: **dd898fa**. Không sửa mã ứng dụng, migration hoặc test; không merge/push; không chạm môi trường chính 8000.

Đã tạo worktree riêng `.runtime/ui9/review` trực tiếp trên nhánh review, giữ nguyên working tree gốc đang bẩn ở `feat/ui7-reliability`. Tài liệu UI-7 được commit riêng tại **6567c9e**, chỉ đường dẫn `docs/`. Mã c0dfb23 không thay đổi trong khi chạy; commit UI-7 chỉ thêm tài liệu. Chưa đưa test mới UI-7 hay công cụ UI-7 vào nhánh này.

## 1. Nguyên nhân gốc 63 lỗi có trước 0017

### 42 AI: dispatch 34, preview 8

**Tính năng đã cắt có chủ đích**, không phải thiếu khóa AI/dịch vụ. Commit đầu tiên trong lịch sử nhánh làm route biến mất là **1dbde16**: xóa `app.include_router(ai_preview_router, ...)` và `app.include_router(ai_dispatch_router, ...)` trong `backend/app/main.py`. Các test gọi route không còn đăng ký nên nhận HTTP404, trước khi chạm adapter/provider hoặc kiểm tra khóa. Nhiều test tự monkeypatch backend AI; thêm khóa/dịch vụ không thể khôi phục route đã bỏ.

### 20 workflow: NV02 13, EXP01 4, UX04 3

**Tính năng đã cắt có chủ đích** ở cùng **1dbde16**: xóa import và `include_router(workflow_router, ...)`. Các test gọi identity/workflow/reconciliation/completion route cũ nhận404. README tại chính commit ấy ghi rõ “Không dùng workflow/issue/chốt đợt hoặc AI trong bản này”. Đây là bằng chứng phạm vi sản phẩm, không suy luận từ việc test đỏ. Xử lý lỗi thủ công UI-4 được thêm sau đó có router riêng, không khôi phục toàn bộ hợp đồng workflow cũ.

### 1 run scope

**Xung đột fixture/test với bất biến có chủ đích từ migration0016**, được thêm lần đầu trong **1dbde16**. Không phải lỗi môi trường. Chi tiết tái hiện và giới hạn bảo vệ kết quả ở mục2.

### Lệnh lịch sử và đối chứng trước lần thay đổi đầu tiên

Lệnh thật, đầu ra/diff đầy đủ trong [history.txt](ui9-evidence/history.txt):

```text
$ git log --first-parent --reverse --format="%h %s" dd898fa..review/ui6-navigation-behavior -- backend/app/main.py backend/migrations/versions/0016_batch_run_numbers.py
1dbde16 Checkpoint trạng thái dự án trước hạng mục1B
b71c5c0 Bổ sung schema MVP, xóa mềm và nhật ký backend (1B)
5224231 Hoàn thiện Owner, Trường và xử lý lỗi thủ công trên MVP (UI-4)
$ git show 1dbde16 -- backend/app/main.py backend/migrations/versions/0016_batch_run_numbers.py
```

Phần diff quyết định:

```diff
-from app.routers.workflow import router as workflow_router
-app.include_router(workflow_router,prefix='/api',dependencies=[Depends(require_business_access)])
-from app.routers.ai_preview import router as ai_preview_router
-app.include_router(ai_preview_router,prefix='/api')
-from app.routers.ai_dispatch import router as ai_dispatch_router
-app.include_router(ai_dispatch_router,prefix='/api')
```

Không cần bisect vì 1dbde16 là con trực tiếp của dd898fa trên chuỗi này và diff cho thấy chính xác cả hai thay đổi. Đã export **dd898fa** rồi chạy một test đại diện ở mỗi module AI dispatch, AI preview, NV02, EXP01, UX04 và quality comparison trong cùng môi trường dependencies/DB test:

```text
6 passed, 1 warning in 35.64s
```

[Toàn bộ argv thật](ui9-evidence/before-cut-command.txt), [đầu ra](ui9-evidence/before-cut.txt), [JUnit](ui9-evidence/before-cut.xml). Đây là 6 đối chứng đại diện trên commit cha, không tuyên bố đã chạy toàn bộ 63 hoặc cả suite tại dd898fa. Toàn bộ 63 được đối chiếu ở baseline 1dbde16 và review trong mục4.

### backend/tests/test_ai_dispatch.py::test_denied_and_unconfirmed_no_adapter

```text
backend\tests\test_ai_dispatch.py:76: in test_denied_and_unconfirmed_no_adapter
    with TestClient(app_for_test()) as client:check(post(client,dataset,version,preview),401)
                                              ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
backend\tests\test_ai_dispatch.py:41: in check
    assert response.status_code==status
E   assert 404 == 401
E    +  where 404 = <Response [404 Not Found]>.status_code
```

### backend/tests/test_ai_preview.py::test_503_and_preauth_rejection

```text
backend\tests\test_ai_preview.py:169: in test_503_and_preauth_rejection
    assert client.post(url(dataset),json=body(version)).status_code==403
E   AssertionError: assert 404 == 403
E    +  where 404 = <Response [404 Not Found]>.status_code
E    +    where <Response [404 Not Found]> = post('/api/datasets/1/ai-rule-suggestions/preview', json={'version_id': 1, 'columns': ['code', 'empty'], 'include_descriptions': True, 'include_statistics': True})
E    +      where post = <starlette.testclient.TestClient object at 0x0000012DDE63FED0>.post
E    +      and   '/api/datasets/1/ai-rule-suggestions/preview' = url(1)
E    +      and   {'version_id': 1, 'columns': ['code', 'empty'], 'include_descriptions': True, 'include_statistics': True} = body(1)
```

### backend/tests/test_nv02.py::test_completion_conflicts_serialize[rule]

```text
backend\tests\test_nv02.py:200: in test_completion_conflicts_serialize
    ds,batch,base,v1,rules=seed(c,CLEAN);run(c,ds,v1)
                           ^^^^^^^^^^^^^
backend\tests\test_nv02.py:37: in seed
    response=c.put(f'/api/datasets/{ds}/identity',json={'columns':keys or ['id','part']});assert response.status_code==200,response.text
                                                                                          ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E   AssertionError: {"detail":"Not Found"}
E   assert 404 == 200
E    +  where 404 = <Response [404 Not Found]>.status_code
```

### backend/tests/test_exp01.py::test_composite_snapshot_survives_identity_and_metadata_changes

```text
backend\tests\test_exp01.py:17: in test_composite_snapshot_survives_identity_and_metadata_changes
    ds,bid,base,version,_=seed(c);r=run(c,ds,version)['run_id']
                          ^^^^^^^
backend\tests\test_nv02.py:37: in seed
    response=c.put(f'/api/datasets/{ds}/identity',json={'columns':keys or ['id','part']});assert response.status_code==200,response.text
                                                                                          ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E   AssertionError: {"detail":"Not Found"}
E   assert 404 == 200
E    +  where 404 = <Response [404 Not Found]>.status_code
```

### backend/tests/test_ux04.py::test_failed_latest_run_blocks_completion_without_changing_quality_totals

```text
backend\tests\test_ux04.py:77: in test_failed_latest_run_blocks_completion_without_changing_quality_totals
    ds,bid,base,version,_=seed(c);run(c,ds,version)
                          ^^^^^^^
backend\tests\test_nv02.py:37: in seed
    response=c.put(f'/api/datasets/{ds}/identity',json={'columns':keys or ['id','part']});assert response.status_code==200,response.text
                                                                                          ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E   AssertionError: {"detail":"Not Found"}
E   assert 404 == 200
E    +  where 404 = <Response [404 Not Found]>.status_code
```

### backend/tests/test_quality_comparison.py::test_decimal_precision_and_same_version

```text
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:1946: in _exec_single_context
    self.dialect.do_execute(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\default.py:1192: in do_execute
    cursor.execute(statement, parameters)
..\..\..\backend\.venv\Lib\site-packages\psycopg\cursor.py:117: in execute
    raise ex.with_traceback(None)
E   psycopg.errors.CheckViolation: Run scope and number are immutable
E   CONTEXT:  PL/pgSQL function assign_batch_run_number() line 7 at RAISE

The above exception was the direct cause of the following exception:
backend\tests\test_quality_comparison.py:233: in test_decimal_precision_and_same_version
    c.execute(update(QualityRun).where(QualityRun.id==b).values(dataset_version_id=versions[0],total_rows=3,error_row_count=2,violation_count=2,error_row_rate=Decimal('66.6667')))
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:1451: in execute
    return meth(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\sql\elements.py:533: in _execute_on_connection
    return connection._execute_clauseelement(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:1671: in _execute_clauseelement
    ret = self._execute_context(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:1825: in _execute_context
    return self._exec_single_context(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:1965: in _exec_single_context
    self._handle_dbapi_exception(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:2335: in _handle_dbapi_exception
    raise sqlalchemy_exception.with_traceback(exc_info[2]) from e
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\base.py:1946: in _exec_single_context
    self.dialect.do_execute(
..\..\..\backend\.venv\Lib\site-packages\sqlalchemy\engine\default.py:1192: in do_execute
    cursor.execute(statement, parameters)
..\..\..\backend\.venv\Lib\site-packages\psycopg\cursor.py:117: in execute
    raise ex.with_traceback(None)
E   sqlalchemy.exc.IntegrityError: (psycopg.errors.CheckViolation) Run scope and number are immutable
E   CONTEXT:  PL/pgSQL function assign_batch_run_number() line 7 at RAISE
E   [SQL: UPDATE quality_runs SET dataset_version_id=%(dataset_version_id)s::INTEGER, total_rows=%(total_rows)s::INTEGER, error_row_count=%(error_row_count)s::INTEGER, violation_count=%(violation_count)s::INTEGER, error_row_rate=%(error_row_rate)s WHERE quality_runs.id = %(id_1)s::INTEGER]
E   [SQL parameters hidden due to hide_parameters=True]
E   (Background on this error at: https://sqlalche.me/e/21/gkpj)
```



## 2. Test run “bất biến”: chính xác điều gì bị cấm?

Test: `backend/tests/test_quality_comparison.py::test_decimal_precision_and_same_version`.

Migration0016, hàm trigger `assign_batch_run_number()` áp trước INSERT/UPDATE trên quality_runs, cấm đổi **dataset_version_id**, **batch_id**, **batch_run_number** sau khi đã tạo. Mục đích: mỗi lần kiểm tra luôn gắn với đúng phiên bản/đợt/số thứ tự; INSERT cấp số theo bộ đếm đơn điệu. Trigger không kiểm tra mọi cột kết quả.

Trong test, câu UPDATE thứ nhất sửa số liệu của run a; câu thứ hai vừa sửa số liệu run b vừa chuyển `dataset_version_id=versions[0]`. Câu thứ hai vi phạm bất biến **phạm vi phiên bản**, dẫn đến SQLSTATE23514 “Run scope and number are immutable”; cả transaction fixture rollback. Test chưa chạy tới phần assertion độ chính xác Decimal/same-version. Muốn kiểm tra same-version sau này cần tạo hai run trên cùng phiên bản ngay lúc INSERT; đây chỉ là đề xuất, chưa sửa test.

Lệnh thật (các env QA/PYTHONPATH như mục4; cwd worktree review):

```powershell
<repo-gốc>/backend/.venv/Scripts/python.exe -X utf8 -m pytest backend/tests/test_quality_comparison.py::test_decimal_precision_and_same_version -q --tb=long
```

```text
1 failed, 1 warning in 2.68s
```

[argv/cwd](ui9-evidence/immutable-repro-command.txt), [traceback dài đầy đủ](ui9-evidence/immutable-repro.txt).

### Kết quả đã lưu có sửa được không?

Đã thăm dò thật trên DB mới do `isolated_database` tạo, dùng dữ liệu của fixture comparison và xóa DB khi xong; không thêm/sửa test trong repo. [Script chẩn đoán đã chạy](ui9-evidence/probe_run.py.txt), [wrapper và môi trường](ui9-evidence/run_repro.py.txt), [đầu ra](ui9-evidence/run-mutation-probe.txt).

```text
completed run before: {"id": 1, "status": "completed", "dataset_version_id": 1, "batch_id": 1, "batch_run_number": 1, "total_rows": 4, "error_row_count": 2, "violation_count": 3, "error_row_rate": "50.0000"}
complete_run(completed,{}) rejected: Chỉ được hoàn tất một lần chạy đang running.
mark_failed(completed) changed: False
PATCH run detail HTTP 405
PUT run detail HTTP 405
direct SQL UPDATE completed metrics: COMMITTED {"status": "completed", "total_rows": 4, "error_row_count": 1, "violation_count": 1, "error_row_rate": "25.0000"}
GET comparison reflects SQL change HTTP 200: {"run_id": 1, "batch_run_number": 1, "version": {"id": 1, "version_number": 1, "original_filename": "before.csv", "batch_id": 1}, "status": "completed", "batch_rules_revision": null, "started_at": "2026-01-01T00:00:00+00:00", "finished_at": "2026-01-01T00:00:01+00:00", "engine_version": "quality-v1", "rule_set_fingerprint": "rules-v1:6e1d08c0ad0fd73a9ab69975b78f1dc010013bca4be5bb944d7eb139649cce87", "total_rows": 4, "error_row_count": 1, "violation_count": 1, "error_row_rate": "25.0000", "pass_rate": "75.0000", "rule_snapshot": [{"id": 2, "name": "Code required", "config": {}, "columns": ["code"], "rule_type": "required"}, {"id": 3, "name": "Amount 0 to 100", "config": {"max": "100", "min": "0"}, "columns": ["amount"], "rule_type": "numeric_range"}]}
direct SQL UPDATE dataset_version_id rejected: IntegrityError (psycopg.errors.CheckViolation) Run scope and number are immutable
PROBE COMPLETE: service/API reject rewrite; privileged SQL can change completed metrics; scope trigger protects 3 scope fields only.
```

**Kết luận:** lỗi của test cụ thể này không chứng minh một lỗi logic khi người dùng chạy/so sánh kết quả; nó cố sửa quan hệ phiên bản mà hệ thống chủ đích cấm. Qua public API đang có, không có PATCH/PUT run và `complete_run` khóa hàng, chỉ nhận status=running; `mark_failed` cũng chỉ UPDATE running. Chạy kiểm tra mới tạo run mới. Tuy nhiên **không được kết luận “toàn bộ kết quả đã lưu bất biến ở mức DB”**: cùng quyền kết nối DB ứng dụng có thể UPDATE trực tiếp các chỉ số của run completed; kết quả thay đổi được đọc lại qua API. Thăm dò đã commit thay đổi đó trong DB tạm, không chỉ thử câu SQL rồi rollback.

Đây là giới hạn bảo vệ ở tầng DB cần quyết định rõ nếu yêu cầu lịch sử bất biến bao gồm mọi đường SQL/service tương lai. Nếu yêu cầu đó bắt buộc, hiện chưa đáp ứng ở mức DB; không gắn nhãn đã đạt. Chưa có bằng chứng public endpoint hiện tại cho người dùng ghi đè run đã hoàn tất. Không sửa trigger hoặc test trong UI-9.

## 3. Bốn test kỳ vọng cũ — chờ duyệt, không sửa

| Test đầy đủ | Kỳ vọng cũ | Hành vi mới và lý do hợp lệ |
|---|---|---|
| `backend/tests/test_data_model_postgres.py::test_storage_and_constraints_rollback` | Hai dataset cùng tên demo được INSERT thành công | 0017 tạo partial unique index `uq_datasets_active_name` trên lower(name) khi is_deleted=false; INSERT thứ hai bị UniqueViolation. Yêu cầu1B quy định tên dataset đang hoạt động duy nhất, tên dataset đã xóa mềm được tái sử dụng. |
| `backend/tests/test_reform.py::test_ct02_explicit_classification_filters_both_numerator_and_denominator` | Fixture tạo 3 dataset cùng tên để kiểm bộ lọc BUSINESS/TEST/UNCLASSIFIED | Lần tạo dataset trùng tên trả409 DATASET_NAME_EXISTS, nên chưa tới assertion Dashboard. Cùng hợp đồng tên duy nhất1B. Sau khi được duyệt chỉ cần tên fixture riêng, giữ assertion tử số/mẫu số; chưa thực hiện. |
| `backend/tests/test_dataset_metadata.py::test_invalid_input_and_ownership` | Đổi name của trường luôn là payload không hỗ trợ, phải422 | 1B cho phép đổi tên trường; nếu trường đang được rule dùng thì409 COLUMN_USED_BY_RULE. Test nhận409 thay vì422; guard chống phá rule đúng hợp đồng mới. |
| `backend/tests/test_report_excel.py::test_forbidden_role_and_revoked_session` | Viewer GET report và report.xlsx phải403 | 1B bổ sung viewer chỉ đọc, GET báo cáo trả200. Lệnh ghi vẫn bị403. Test hiện dừng trước phần thu hồi phiên nên không coi đó là bằng chứng phần revoked-session đã chạy. |

Nguồn hợp đồng: commit **b71c5c0**, migration0017, thay đổi access/metadata cùng commit và test `test_item1b.py` trên nhánh review. Toàn bộ5 test_item1b đều PASS trong lượt full review, xác nhận các hợp đồng mới; không sửa skip/xfail hoặc hạ ràng buộc để làm xanh.

## 4. Toàn bộ suite và đối chứng baseline

**Đã chạy toàn bộ test được collect, gồm các test API opt-in; kết quả còn lỗi, chưa đủ cơ sở chấp thuận gộp.** Không kết luận đạt. Backend hai bên dùng cùng Python3.11.9/dependencies, frontend dùng Node22.22.3 và node_modules đã cài qua directory junction; mã/test nguyên bản của mỗi commit.

Lệnh thật: từ gốc workspace `backend/.venv/Scripts/python.exe -X utf8 .runtime/ui9/run_full.py`; script export baseline bằng `git archive`, chạy hai pytest đồng thời và hai suite Node. Sau khi xác định frontend thiếu dependency trong snapshot, tạo junction `frontend/node_modules` tới thư mục đã cài ở repo gốc, rồi chạy lại **npm.cmd test** ở cả hai frontend. Không sửa package/lock/test. [Script điều phối](ui9-evidence/run_full.py.txt), [lệnh chạy lại frontend](ui9-evidence/frontend.py.txt), [versions](ui9-evidence/versions.txt).

Backend: `python -X utf8 -m pytest backend/tests -q --tb=short --junitxml=<label>-backend.xml`, với `RUN_POSTGRES_TESTS=1 QA1_API=1 UI6_QA_API=1`, PYTHONPATH theo từng snapshot, env DB/CSRF lấy từ QA config. Test DB thông thường tạo/xóa `webb_import_test_<uuid>`; hai module opt-in QA1/UI6 gọi đúng QA5178/DB `webb_demo_ui4_try_233710`. Đã kiểm QA health200 trước chạy; không gọi8000. [argv baseline](ui9-evidence/baseline-backend-command.txt), [argv review](ui9-evidence/review-backend-command.txt).

| Suite | Baseline | Review |
|---|---|---|
| Backend | 987 test: 922 PASS, 65 FAIL, 0 SKIP, 0 ERROR | 1.058 test: 970 PASS, 88 FAIL, 0 SKIP, 0 ERROR |
| Frontend npm test | 89 PASS, 0 FAIL, 0 SKIP | 97 PASS, 0 FAIL, 0 SKIP |

```text
baseline: 65 failed, 922 passed, 1 warning in 865.55s (0:14:25)
```

```text
review: 88 failed, 970 passed, 1 warning in 1389.50s (0:23:09)
```

[Log backend baseline](ui9-evidence/baseline-backend.txt), [JUnit](ui9-evidence/baseline-backend.xml), [log backend review](ui9-evidence/review-backend.txt), [JUnit](ui9-evidence/review-backend.xml), [frontend baseline](ui9-evidence/baseline-frontend.txt), [frontend review](ui9-evidence/review-frontend.txt). Hai lượt collect-only độc lập đối chiếu nodeid với JUnit: phải bằng nhau, không mất test. [Baseline collection](ui9-evidence/baseline-collection.txt), [review collection](ui9-evidence/review-collection.txt).

Trong **987 test backend chung**, có **5 test đổi trạng thái**, không chỉ có4 ở mục3; có thêm1 khác biệt timing được giải thích bên dưới. Đồng thời review có **71 test backend mới** và frontend có **8 test mới**; các test ABSENT ở baseline cũng được liệt kê, không gán là PASS hoặc gọi chúng là hồi quy của test chung. Số test backend bị xóa: 0. [Bảng JSON đầy đủ](ui9-evidence/backend-diff.json).

### Chỉ các test khác nhau — backend

| Test | Baseline | Hiện tại | Giải thích từng ca |
|---|---|---|---|
| `backend/tests/test_data_model_postgres.py::test_storage_and_constraints_rollback` | PASS | FAIL | Một trong 4 kỳ vọng cũ ở mục3; baseline PASS → review FAIL. |
| `backend/tests/test_dataset_metadata.py::test_invalid_input_and_ownership` | PASS | FAIL | Một trong 4 kỳ vọng cũ ở mục3; baseline PASS → review FAIL. |
| `backend/tests/test_item1b.py::test_field_rule_crud_audit_and_status_history` | ABSENT | PASS | Test mới ở 1B, không có trong baseline; xác nhận hợp đồng schema/metadata/audit/soft-delete. |
| `backend/tests/test_item1b.py::test_migration_refuses_duplicate_names_without_modifying_rows` | ABSENT | PASS | Test mới ở 1B, không có trong baseline; xác nhận hợp đồng schema/metadata/audit/soft-delete. |
| `backend/tests/test_item1b.py::test_populated_downgrade_preserves_metadata_logs_and_viewer` | ABSENT | PASS | Test mới ở 1B, không có trong baseline; xác nhận hợp đồng schema/metadata/audit/soft-delete. |
| `backend/tests/test_item1b.py::test_real_viewer_owner_steward_permissions_and_audit_rollback` | ABSENT | PASS | Test mới ở 1B, không có trong baseline; xác nhận hợp đồng schema/metadata/audit/soft-delete. |
| `backend/tests/test_item1b.py::test_seed_twice_soft_delete_rules_fields_audit_and_viewer` | ABSENT | PASS | Test mới ở 1B, không có trong baseline; xác nhận hợp đồng schema/metadata/audit/soft-delete. |
| `backend/tests/test_pattern_engine.py::test_timeout_crash_cleanup_and_retry[crashing-PATTERN_WORKER_FAILED]` | FAIL | PASS | Baseline gặp PATTERN_TIMEOUT thay vì PATTERN_WORKER_FAILED ở worker crash; review PASS. Mã/test giống hệt (git diff exit0). Đây là khác biệt timing ngoài 4 hợp đồng; xem rerun tuần tự và phần điều tra deadline. |
| `backend/tests/test_qa1.py::test_revoke_qa_account_session_only` | ABSENT | PASS | Test API QA mới ở QA-1, không có trong baseline; hành vi session/concurrency được kiểm tra qua QA5178. |
| `backend/tests/test_qa1.py::test_two_sessions_claim_same_qa_error` | ABSENT | FAIL | Test QA-1 mới. Điều kiện/trace thật: AssertionError: Giữ ít nhất2 lỗi chưa nhận cho QA; không tạo thêm fixture khi hết lỗi thử. |
| `backend/tests/test_reform.py::test_ct02_explicit_classification_filters_both_numerator_and_denominator` | PASS | FAIL | Một trong 4 kỳ vọng cũ ở mục3; baseline PASS → review FAIL. |
| `backend/tests/test_report_excel.py::test_forbidden_role_and_revoked_session` | PASS | FAIL | Một trong 4 kỳ vọng cũ ở mục3; baseline PASS → review FAIL. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[IN_PROGRESS-admin-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[IN_PROGRESS-data_manager-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[IN_PROGRESS-data_owner-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[IN_PROGRESS-data_steward-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[IN_PROGRESS-viewer-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[RESOLVED-admin-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[RESOLVED-data_manager-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[RESOLVED-data_owner-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[RESOLVED-data_steward-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_close_return_require_reason[RESOLVED-viewer-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_owner_metadata_and_field_description[admin-200]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_owner_metadata_and_field_description[data_manager-403]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_owner_metadata_and_field_description[data_owner-403]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_owner_metadata_and_field_description[data_steward-200]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_owner_metadata_and_field_description[viewer-403]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_read_claim_and_lazy_registration[admin-200-201]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_read_claim_and_lazy_registration[data_manager-403-403]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_read_claim_and_lazy_registration[data_owner-200-201]` | ABSENT | FAIL | Dataset giao inventory_owner; matrix_data_owner không được giao nên claim403 thay vì201. Assertion đọc200 vẫn qua. Fixture UI-4 có từ trước Owner scope UI-6. |
| `backend/tests/test_ui4.py::test_matrix_read_claim_and_lazy_registration[data_steward-200-201]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_read_claim_and_lazy_registration[viewer-200-403]` | ABSENT | PASS | Test mới UI-4; ca quyền/metadata này phù hợp phạm vi hiện tại và đã chạy qua. |
| `backend/tests/test_ui4.py::test_matrix_report_assigned_error[admin-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_report_assigned_error[data_manager-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_report_assigned_error[data_owner-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_report_assigned_error[data_steward-200]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_report_assigned_error[other_owner-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_matrix_report_assigned_error[viewer-403]` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_old_run_stays_unchanged_after_new_version_and_manual_resolution` | ABSENT | FAIL | Setup claim bằng matrix_data_owner bị403 vì dataset giao inventory_owner; response không có revision, phát sinh KeyError revision trước khi kiểm tra hành vi chính. Fixture UI-4 chưa theo giới hạn Owner UI-6. |
| `backend/tests/test_ui4.py::test_two_owners_claim_one_error_and_other_owner_cannot_report` | ABSENT | FAIL | Fixture tạo matrix_data_owner và matrix_other_owner, nhưng dataset giao inventory_owner. Cả hai claim bị403; test cũ chờ [201,409]. Giới hạn Owner UI-6 là chủ đích, fixture UI-4 chưa cập nhật. |
| `backend/tests/test_ui6.py::test_all_registered_dataset_mutations_reject_other_owner` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[batch-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[batch-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[batch-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[batch-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[batch-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[claim-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[claim-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[claim-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[claim-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[claim-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[report-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[report-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[report-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[report-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[report-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[resolve-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[resolve-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[resolve-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[resolve-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[resolve-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[return-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[return-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[return-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[return-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[return-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[rule-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[rule-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[rule-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[rule-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[rule-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[upload-admin]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[upload-other_owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[upload-owner]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[upload-steward]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |
| `backend/tests/test_ui6.py::test_api_permission_matrix[upload-viewer]` | ABSENT | PASS | Test mới UI-6 opt-in: API QA5178 ma trận vai trò/route ghi; đã bật UI6_QA_API=1 và chạy qua. |

### Chỉ các test khác nhau — frontend

| Test | Baseline | Hiện tại | Giải thích |
|---|---|---|---|
| Bản nháp giữ nguyên Unicode, xuống dòng, khoảng trắng và đúng thao tác | ABSENT | PASS | Test mới kiểm tra lưu/khôi phục/xóa bản nháp theo lỗi và người dùng. |
| Dữ liệu hỏng, phạm vi sai hoặc sessionStorage bị chặn không làm trắng trang | ABSENT | PASS | Test mới kiểm tra lưu/khôi phục/xóa bản nháp theo lỗi và người dùng. |
| Không lẫn lỗi, run, dataset hoặc người dùng; chỉ tự mở bản nháp gần nhất | ABSENT | PASS | Test mới kiểm tra lưu/khôi phục/xóa bản nháp theo lỗi và người dùng. |
| UI4: cancel confirmation returns false and clears only the pending question | ABSENT | PASS | Test mới UI-4 kiểm confirmation theo hành vi. |
| UI4: explicit confirmation resolves true; repeated click does not replace question | ABSENT | PASS | Test mới UI-4 kiểm confirmation theo hành vi. |
| UI6: chỉ Owner được giao bộ dữ liệu có quyền thao tác; admin/Steward giữ quyền | ABSENT | PASS | Test mới UI-6 kiểm Owner scope hoặc xóa bản nháp khi logout. |
| UI6: đăng xuất chủ động chỉ xóa bản nháp xử lý lỗi, giữ dữ liệu ứng dụng khác | ABSENT | PASS | Test mới UI-6 kiểm Owner scope hoặc xóa bản nháp khi logout. |
| Xóa sau thành công/hủy chỉ xóa đúng lỗi; nhập rỗng cũng bỏ bản nháp | ABSENT | PASS | Test mới kiểm tra lưu/khôi phục/xóa bản nháp theo lỗi và người dùng. |

Lượt frontend đầu thiếu papaparse nên có3 module lỗi tải ở cả hai snapshot; đó là lỗi **môi trường snapshot**, đã khắc phục bằng liên kết dependency hiện có rồi chạy lại đủ npm test. Giữ log đầu: [baseline](ui9-evidence/baseline-frontend-initial-missing-deps.txt), [review](ui9-evidence/review-frontend-initial-missing-deps.txt). Không dùng lượt lỗi môi trường làm kết quả cuối.



### Điều tra mọi lỗi ngoài nhóm hợp đồng dự kiến

**Không khớp yêu cầu chỉ4 khác biệt nếu xét kết quả lượt full:** có5 test chung đổi trạng thái. Bốn test PASS→FAIL là đúng bốn hợp đồng ở mục3; test thứ5 là `test_timeout_crash_cleanup_and_retry[crashing-PATTERN_WORKER_FAILED]`, baseline FAIL→review PASS. Không có test chung nào khác đổi trạng thái. [63 lỗi gốc còn nguyên ở cả hai lượt](ui9-evidence/legacy-63-full-proof.json).

#### Hai lỗi pattern ngoài63 trên baseline, một lỗi trên review

`backend/tests/test_pattern_engine.py::test_timeout_crash_cleanup_and_retry[crashing-PATTERN_WORKER_FAILED]`

```text
backend\tests\test_pattern_engine.py:96: in test_timeout_crash_cleanup_and_retry
    assert exc.value.code==code
E   AssertionError: assert 'PATTERN_TIMEOUT' == 'PATTERN_WORKER_FAILED'
E     
E     - PATTERN_WORKER_FAILED
E     + PATTERN_TIMEOUT
```

`backend/tests/test_pattern_engine.py::test_large_ipc_and_adversarial`

```text
backend\tests\test_pattern_engine.py:107: in test_large_ipc_and_adversarial
    failures=worker.evaluate(['value'],rows,[rule(expression)])
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
backend\app\services\pattern_worker.py:131: in evaluate
    check_time()
backend\app\services\pattern_worker.py:111: in check_time
    raise PatternError('PATTERN_TIMEOUT', 'Phase pattern vượt deadline 5 giây; không lưu kết quả một phần.')
E   app.services.pattern_worker.PatternError: Phase pattern vượt deadline 5 giây; không lưu kết quả một phần.
```

Ca crash mong PATTERN_WORKER_FAILED nhưng khởi động/nhận diện crash vượt deadline nên nhận PATTERN_TIMEOUT. Ca `test_large_ipc_and_adversarial` xử lý 50MiB input, deadline5 giây bao gồm serialize/spawn/match/read; baseline và review đều PATTERN_TIMEOUT trong lượt full. Code lẫn test ở hai revision giống hệt: [git diff exit0](ui9-evidence/pattern-code-comparison.txt). Không phải thiếu khóa/dịch vụ AI, cũng không có thay đổi code pattern giữa hai revision.

Sau khi hai full suite đều kết thúc, đã chạy lại **tuần tự** hai nodeid này trên từng snapshot, giữ deadline/test nguyên trạng:

```text
baseline: 2 passed, 1 warning in 10.76s
```

```text
review: 2 passed, 1 warning in 10.85s
```

[Lệnh baseline](ui9-evidence/baseline-pattern-rerun-command.txt), [log](ui9-evidence/baseline-pattern-rerun.txt), [lệnh review](ui9-evidence/review-pattern-rerun-command.txt), [log](ui9-evidence/review-pattern-rerun.txt). Kết quả hỗ trợ nguyên nhân nhạy timing/tài nguyên khi full suite chạy đồng thời trên Windows; chưa đo profiler để khẳng định chính xác phần serialize/spawn nào chiếm thời gian. **Không thay kết quả full bằng kết quả rerun**, không tăng timeout, không đánh dấu xfail. Ràng buộc5 giây vẫn không đạt trong các lượt full đã ghi.

#### 19 test UI-4 mới còn lỗi

Các test này không tồn tại ở baseline. Fixture `data` seed dataset với Owner là `inventory_owner`, rồi tạo các User độc lập `matrix_data_owner`/`matrix_other_owner` mà không giao dataset cho họ. Sau commit Owner scope **edf69f4**, claim bằng các user đó bị403 đúng phạm vi. Các ca đóng/trả/báo sửa dùng response claim như thành công, đọc revision không tồn tại nên KeyError; ca tranh chấp chờ201/409 nhưng nhận403/403. Đây là nợ fixture/test khi đổi hợp đồng Owner, chưa chứng minh lỗi nghiệp vụ của các thao tác phía sau; **19 ca kiểm chứng dự định chưa được kiểm tra thành công**. Mỗi ca đã liệt kê ở bảng trên, không tự sửa. [Diff Owner scope và lịch sử test](ui9-evidence/owner-scope-history.txt).

```text
backend/tests/test_ui4.py::test_matrix_read_claim_and_lazy_registration[data_owner-200-201]
backend\tests\test_ui4.py:39: in test_matrix_read_claim_and_lazy_registration
    response=c.post(path(s,v)+'/claim');assert response.status_code==claim,response.text
                                        ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E   AssertionError: {"error":{"code":"DATASET_OWNER_REQUIRED","message":"Bạn chỉ được cập nhật bộ dữ liệu được giao cho mình làm Owner."}}
E   assert 403 == 201
E    +  where 403 = <Response [403 Forbidden]>.status_code
```

```text
backend/tests/test_ui4.py::test_two_owners_claim_one_error_and_other_owner_cannot_report
backend\tests\test_ui4.py:71: in test_two_owners_claim_one_error_and_other_owner_cannot_report
    assert sorted(r.status_code for _,r in results)==[201,409]
E   assert [403, 403] == [201, 409]
E     
E     At index 0 diff: 403 != 201
E     Use -v to get more diff
```

```text
backend/tests/test_ui4.py::test_matrix_close_return_require_reason[IN_PROGRESS-admin-200]
backend\tests\test_ui4.py:52: in test_matrix_close_return_require_reason
    report=c.patch(path(s,v)+'/status',json=dict(status='PENDING_RECHECK',note='',expected_revision=item['revision']));assert report.status_code==200
                                                                                                    ^^^^^^^^^^^^^^^^
E   KeyError: 'revision'
```

#### 1 test QA-1 mới: thiếu điều kiện fixture

```text
backend/tests/test_qa1.py::test_two_sessions_claim_same_qa_error
backend\tests\test_qa1.py:15: in test_two_sessions_claim_same_qa_error
    proof = race()
            ^^^^^^
scripts\qa_round2.py:231: in race
    assert len(available) >= 3, 'Giữ ít nhất2 lỗi chưa nhận cho QA; không tạo thêm fixture khi hết lỗi thử.'
           ^^^^^^^^^^^^^^^^^^^
E   AssertionError: Giữ ít nhất2 lỗi chưa nhận cho QA; không tạo thêm fixture khi hết lỗi thử.
```

Test cần ít nhất3 lỗi chưa nhận để sau cuộc đua còn ít nhất2. Fixture QA hiện không đủ điều kiện, nên assertion chặn trước cuộc đua HTTP; không thể kết luận đã kiểm chứng race trong UI-9. Không reset/seed thêm fixture để che lỗi. Ca thu hồi phiên QA-1 còn lại PASS. Tất cả36 ca UI-6 PASS (35 tổ hợp role/operation và1 route-audit); [35 request ma trận](ui9-evidence/ui6-matrix.json), [audit route](ui9-evidence/ui6-route-audit.json).

## 5. Đóng gói tài liệu và phần chưa kiểm tra

Đã commit UI-7 riêng tại `6567c9e` (chỉ docs). UI-9 được commit riêng kế tiếp, cũng chỉ các đường dẫn docs; SHA được báo cùng kết quả bàn giao. Không đưa mã ứng dụng/test vào hai commit này. `git diff c0dfb23 -- backend frontend scripts` trả exit0 trước khi commit. Nhánh review vẫn nối thẳng từ c0dfb23, chưa merge hoặc push.

- Chưa merge, push hoặc triển khai; không sao lưu/migrate/restart hay gọi môi trường chính8000. Kế hoạch triển khai chỉ là tài liệu UI-7.
- Không sửa mã, migration, fixture hoặc test. Không đưa `backend/tests/test_ui7.py`/`scripts/ui7_compare.py` từ working tree gốc vào nhánh review. Chưa thực hiện bảo trì bốn test kỳ vọng cũ; chờ duyệt.
- Không chạy browser E2E hay frontend build/typecheck trong UI-9; npm test là toàn bộ suite test frontend theo package.json. Các API QA opt-in gọi môi trường QA5178/DB QA riêng và có thể thay đổi fixture/session QA theo thiết kế test; không phải DB chính.
- Dependencies dùng cùng backend/.venv và node_modules đã cài cho hai snapshot; không tái dựng môi trường dependency lịch sử. Cấu hình bí mật nạp từ private-env, không ghi DATABASE_URL/token vào tài liệu công khai. Log lỗi có thể chứa đường dẫn máy và dữ liệu fixture.
- Phân tích run trực tiếp DB chứng minh giới hạn trigger; chưa đánh giá mọi đường SQL tùy chỉnh ngoài mã hiện có, quyền DB tối thiểu hoặc yêu cầu chống sửa bởi quản trị DB. Không suy ra toàn bộ lịch sử bất biến từ một trigger scope.
