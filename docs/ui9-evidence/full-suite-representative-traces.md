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

