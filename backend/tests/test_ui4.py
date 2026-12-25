from governed_fixtures import governed_metadata
"""Ma trận quyền và tranh chấp nhận từng lỗi; không bật workflow hoặc đổi kết quả cũ."""
import sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import pytest
from sqlalchemy import select,insert,text
from sqlalchemy.engine import make_url
from authenticated_client import TestClient
from app.main import app
from app.models import User,QualityViolation,QualityRun,DataIssue,IssueEvent,DataBatch,Dataset
from app.config import get_database_url
from app.services.auth_sessions import create_session
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'scripts'))
from seed_inventory import seed_inventory

@pytest.fixture
def data(isolated_database):
    seeded=seed_inventory(make_url(get_database_url()).database)
    with isolated_database.begin() as c:
        v=c.execute(select(QualityViolation.id,QualityViolation.run_id).join(QualityRun).where(QualityRun.batch_id==seeded['batch_ids'][1]).order_by(QualityViolation.id)).first()
        sessions={}
        owner_uid=None
        for role in ['admin','data_steward','data_owner','viewer','other_owner']:
            uid=c.execute(insert(User).values(username='matrix_'+role,password_hash='not-a-login',role='data_owner' if role=='other_owner' else role).returning(User.id)).scalar_one()
            if role=='data_owner':owner_uid=uid
            sessions[role]=create_session(c,uid)
        c.execute(text('UPDATE data_batches SET assigned_owner_user_id=:uid WHERE dataset_id=:ds'),{'uid':owner_uid,'ds':seeded['dataset_id']})
    return isolated_database,seeded,v,sessions

def client(sessions,role):
    c=TestClient(app);c.__enter__();c.cookies.set('datalens_session',sessions[role]['token'],path='/api');c.headers['X-CSRF-Token']=c.get('/api/auth/me').json()['csrf_token'];return c

def path(seeded,v):return f'/api/datasets/{seeded["dataset_id"]}/runs/{v.run_id}/violations/{v.id}/handling'

@pytest.mark.parametrize('role,read,claim',[('admin',200,201),('data_steward',200,201),('data_owner',200,201),('viewer',200,403)])
def test_matrix_read_claim_and_lazy_registration(data,role,read,claim):
    db,s,v,sessions=data
    with db.connect() as conn:assert conn.execute(select(DataIssue.id)).first() is None
    c=client(sessions,role)
    try:
        assert c.get(f'/api/datasets/{s["dataset_id"]}/runs/{v.run_id}/handling').status_code==read
        response=c.post(path(s,v)+'/claim');assert response.status_code==claim,response.text
        if claim==201:
            body=response.json();assert body['status']=='IN_PROGRESS' and body['assignee_name']=='matrix_'+role and body['claimed_at']
            assert c.post(path(s,v)+'/claim').status_code==409
        with db.connect() as conn:
            expected_issues=1 if claim==201 else 0
            assert conn.execute(text("SELECT count(*) FROM data_issues WHERE issue_key LIKE 'manual-violation:%'")).scalar_one()==expected_issues
    finally:c.__exit__(None,None,None)

@pytest.mark.parametrize('role,code',[('admin',200),('data_steward',200),('data_owner',403),('viewer',403)])
@pytest.mark.parametrize('target',['RESOLVED','IN_PROGRESS'])
def test_matrix_close_return_require_reason(data,role,code,target):
    db,s,v,sessions=data;c=client(sessions,'data_owner');item=c.post(path(s,v)+'/claim').json()
    report=c.patch(path(s,v)+'/status',json=dict(status='PENDING_RECHECK',note='',expected_revision=item['revision']));assert report.status_code==200
    current=report.json();c.__exit__(None,None,None);c=client(sessions,role)
    try:
        assert c.patch(path(s,v)+'/status',json=dict(status=target,note='',expected_revision=current['revision'])).status_code==(422 if code==200 else 403)
        response=c.patch(path(s,v)+'/status',json=dict(status=target,note='Đã kiểm tra tệp nguồn và đối chiếu bằng chứng sửa lỗi.',expected_revision=current['revision']))
        assert response.status_code==code,response.text
        if code==200:
            assert response.json()['status']==target
            assert response.json()['events'][-1]['actor_label']=='matrix_'+role
            assert c.patch(path(s,v)+'/status',json=dict(status=target,note='Ghi chú',expected_revision=current['revision'])).status_code==409
    finally:c.__exit__(None,None,None)

def test_two_owners_claim_one_error_and_other_owner_cannot_report(data):
    db,s,v,sessions=data
    def claim(role):
        c=client(sessions,role)
        try:return role,c.post(path(s,v)+'/claim')
        finally:c.__exit__(None,None,None)
    with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(claim,['data_owner','data_steward']))
    assert sorted(r.status_code for _,r in results)==[201,409]
    winner=next(role for role,r in results if r.status_code==201);item=next(r.json() for _,r in results if r.status_code==201)
    c=client(sessions,'other_owner')
    try:
        assert c.post(path(s,v)+'/claim').status_code==403
        assert c.patch(path(s,v)+'/status',json=dict(status='PENDING_RECHECK',expected_revision=item['revision'])).status_code==403
    finally:c.__exit__(None,None,None)
    with db.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM data_issues WHERE issue_key LIKE 'manual-violation:%'")).scalar_one()==1
        assert conn.execute(select(IssueEvent.actor_label).where(IssueEvent.action=='MANUAL_CLAIM')).scalar_one()=='matrix_'+winner

def test_old_run_stays_unchanged_after_new_version_and_manual_resolution(data):
    db,s,v,sessions=data
    from app.services.dataset_import import import_version
    from app.services.csv_reader import parse_csv
    from app.services.quality_execution import execute_run
    from seed_inventory import CLEAN
    c=client(sessions,'data_owner');item=c.post(path(s,v)+'/claim').json();body=c.patch(path(s,v)+'/status',json=dict(status='PENDING_RECHECK',expected_revision=item['revision'])).json()
    with db.connect() as conn:before=dict(conn.execute(select(QualityRun).where(QualityRun.id==v.run_id)).mappings().one())
    new=import_version(s['dataset_id'],parse_csv(CLEAN),'kiem-ke-bo-sung.csv',s['batch_ids'][1]);new_run=execute_run(s['dataset_id'],new['version_id'])
    rows=c.get(f'/api/datasets/{s["dataset_id"]}/runs/{v.run_id}/handling').json()['items'];assert rows[0]['status']=='PENDING_RECHECK'
    assert c.get(f'/api/datasets/{s["dataset_id"]}/runs/{new_run["run_id"]}/handling').json()['items']==[]
    with db.connect() as conn:
        assert dict(conn.execute(select(QualityRun).where(QualityRun.id==v.run_id)).mappings().one())==before
        assert conn.execute(select(DataIssue.origin_run_id)).scalar_one()==v.run_id
    c.__exit__(None,None,None)


@pytest.mark.parametrize('role,write_code',[('admin',200),('data_steward',200),('data_owner',403),('viewer',403)])
def test_matrix_owner_metadata_and_field_description(data,role,write_code):
    db,s,v,sessions=data;c=client(sessions,role)
    try:
        owners=c.get('/api/owners');assert owners.status_code==(403 if role=='data_owner' else 200)
        with db.connect() as conn:
            owner_id=conn.execute(select(User.id).where(User.username=='inventory_owner')).scalar_one()
            column_id=conn.execute(text('SELECT id FROM dataset_columns WHERE dataset_id=:id ORDER BY id LIMIT 1'),{'id':s['dataset_id']}).scalar_one()
        create=c.post('/api/datasets',json=governed_metadata(c,dict(name='Danh mục phân quyền '+role,data_classification='TEST')))
        assert create.status_code==(201 if write_code==200 else write_code)
        if write_code==200:
            created=c.get(f'/api/datasets/{create.json()["id"]}').json();assert created['catalog_manager_user_id'] is not None and created['created_by_user_id'] is not None
        assert c.patch(f'/api/datasets/{s["dataset_id"]}/batches/{s["batch_ids"][1]}',json={'assigned_owner_user_id':owner_id}).status_code==write_code
        response=c.patch(f'/api/datasets/{s["dataset_id"]}/columns/{column_id}',json={'description':'Mã đối chiếu do chi nhánh cung cấp.'});assert response.status_code==write_code
    finally:c.__exit__(None,None,None)


@pytest.mark.parametrize('role,code',[('admin',200),('data_steward',200),('data_owner',200),('other_owner',403),('viewer',403)])
def test_matrix_report_assigned_error(data,role,code):
    db,s,v,sessions=data;c=client(sessions,'data_owner')
    item=c.post(path(s,v)+'/claim').json();c.__exit__(None,None,None);c=client(sessions,role)
    try:
        response=c.patch(path(s,v)+'/status',json=dict(status='PENDING_RECHECK',expected_revision=item['revision']))
        assert response.status_code==code,response.text
        with db.connect() as conn:assert conn.execute(select(DataIssue.status)).scalar_one()==('PENDING_RECHECK' if code==200 else 'IN_PROGRESS')
    finally:c.__exit__(None,None,None)
