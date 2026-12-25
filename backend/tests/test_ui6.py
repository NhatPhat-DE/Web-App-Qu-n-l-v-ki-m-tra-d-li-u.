"""Opt-in permission matrix, using a disposable DB and private real HTTP server."""
import os
import pytest
from isolated_http_fixtures import isolated_http,permission_matrix
pytestmark=pytest.mark.skipif(os.getenv('UI6_QA_API')!='1',reason='Enable UI6_QA_API=1 for disposable local HTTP integration')


@pytest.fixture(scope='module')
def verification(isolated_http):
    return permission_matrix(isolated_http)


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