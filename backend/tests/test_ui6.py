"""Ma trận API thật UI-6, chỉ opt-in trên database QA5178 đã định danh."""
import os,sys
from pathlib import Path
import pytest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
pytestmark=pytest.mark.skipif(os.getenv('UI6_QA_API')!='1',reason='Chỉ chạy rõ ràng UI6_QA_API=1; không tạo fixture trong DB ứng dụng.')


@pytest.fixture(scope='module')
def verification():
    from verify_ui6 import matrix
    from qa_round2 import context
    engine,_=context()
    try:return matrix(engine)
    finally:engine.dispose()


@pytest.mark.parametrize('role',['admin','steward','owner','other_owner','viewer'])
@pytest.mark.parametrize('operation',['claim','report','resolve','return','upload','rule','batch'])
def test_api_permission_matrix(verification,role,operation):
    rows,_=verification
    actual=next(r['http_status'] for r in rows if r['role']==role and r['operation']==operation)
    allowed=role in {'admin','steward'} or role=='owner' and operation in {'claim','report','upload'}
    expected=(201 if operation in {'claim','upload','batch'} else 200) if allowed else 403
    assert actual==expected


def test_all_registered_dataset_mutations_reject_other_owner(verification):
    _,audit=verification
    assert len(audit)>=15
    assert all(r['http_status']==403 for r in audit)
