from historical_fixtures import historical_catalog
from governed_fixtures import governed_metadata
"""Nghiệm thu backend MVP trên PostgreSQL riêng, không sửa dữ liệu ứng dụng."""
import sys
from pathlib import Path
from sqlalchemy import text,inspect
from sqlalchemy.engine import make_url
from alembic import command
from alembic.config import Config
from authenticated_client import TestClient
from app.main import app
from app.config import get_database_url
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from seed_inventory import seed_inventory
from nv01_migrate import snapshot


def test_seed_twice_soft_delete_rules_fields_audit_and_viewer(isolated_database):
    name=make_url(get_database_url()).database
    first=seed_inventory(name);before=snapshot(isolated_database)
    assert seed_inventory(name)==first
    assert snapshot(isolated_database)==before
    ds=first['dataset_id'];batch=first['batch_ids'][0]
    with TestClient(app) as c:
        detail=c.get(f'/api/datasets/{ds}').json();field=detail['columns'][1]
        assert all(x['description'] and x['data_type'] for x in detail['columns'])
        assert c.get(f'/api/datasets/{ds}/rules').json()['total']==3
        rules=c.get(f'/api/datasets/{ds}/batches/{batch}/rules').json()['items']
        assert {r['rule_group'] for r in rules}=={'missing','duplicate','invalid_format'}
        assert c.patch(f'/api/datasets/{ds}/columns/{field["id"]}',json={'name':'ten_moi'}).status_code==409
        assert c.delete(f'/api/datasets/{ds}/columns/{field["id"]}').status_code==409
        unknown=dict(name='Không hợp lệ',rule_type='required',columns=['khong_co'],config={})
        assert c.post(f'/api/datasets/{ds}/rules',json=unknown).status_code==422
        assert c.patch(f'/api/datasets/{ds}/batches/{batch}/rules/{rules[0]["id"]}',json={'columns':['khong_co']}).status_code==422
        for label in ['Tồn kho','TỒN KHO']:
            assert c.post('/api/datasets',json=governed_metadata(c, {'name':label})).status_code==409
        with isolated_database.connect() as db:r0=db.execute(text('SELECT id FROM quality_runs WHERE batch_id=:b ORDER BY id LIMIT 1'),{'b':batch}).scalar_one()
        assert c.get(f'/api/datasets/{ds}/runs/{r0}/error-export-context').status_code==200
        dash=c.get('/api/batch-dashboard?data_scope=TEST').json()
        assert {k:dash[k] for k in first['expected_current']}==first['expected_current']
        with isolated_database.connect() as db:run=db.execute(text('SELECT id FROM quality_runs WHERE batch_id=:b ORDER BY id LIMIT 1'),{'b':batch}).scalar_one()
        # Viewer được xem nhưng không được ghi; vai trò cũ được kiểm tra từ chối riêng.
        from unittest.mock import patch
        import app.access as access
        with patch.object(access,'find_session',return_value={'role':'viewer','user_id':1}):
            assert c.get('/api/datasets').status_code==200
            assert c.delete(f'/api/datasets/{ds}').status_code==403
            assert c.patch(f'/api/datasets/{ds}/columns/{field["id"]}',json={'description':'Cấm'}).status_code==403
        assert c.delete(f'/api/datasets/{ds}').status_code==200
        assert c.get('/api/datasets').json()['total']==0
        assert c.get('/api/batch-dashboard?data_scope=ALL').json()['items']==[]
        for path in [f'/api/datasets/{ds}',f'/api/datasets/{ds}/batches',f'/api/datasets/{ds}/runs',f'/api/datasets/{ds}/runs/{run}/report',f'/api/datasets/{ds}/runs/{run}/report.xlsx',f'/api/datasets/{ds}/runs/{run}/error-export-context']:
            assert c.get(path).status_code==404,path
        # Tên của bản đã xóa được dùng lại, không phục hồi lịch sử ngầm.
        assert c.post('/api/datasets',json=governed_metadata(c, {'name':'TỒN KHO'})).status_code==201
        with isolated_database.connect() as db:
            logs=[dict(r) for r in db.execute(text("SELECT * FROM audit_logs WHERE object_type='datasets' AND object_id=:id"),{'id':ds}).mappings()]
            assert any(r['action']=='DELETE' and r['user_id'] is not None for r in logs)
            assert db.execute(text('SELECT count(*) FROM dataset_versions WHERE dataset_id=:id'),{'id':ds}).scalar_one()==7


def test_populated_downgrade_preserves_metadata_logs_and_viewer(isolated_database):
    cfg=Config(str(ROOT/'backend/alembic.ini'))
    command.downgrade(cfg,'0017')  # Empty schema: never erase T04 creator/history.
    historical_catalog(isolated_database,viewer=True)
    before=snapshot(isolated_database)
    command.downgrade(cfg,'0016')
    assert snapshot(isolated_database,before)==before
    with isolated_database.connect() as c:assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()=='0016'
    command.upgrade(cfg,'0017')
    assert snapshot(isolated_database)==before


def test_migration_refuses_duplicate_names_without_modifying_rows(isolated_database):
    import pytest
    cfg=Config(str(ROOT/'backend/alembic.ini'))
    command.downgrade(cfg,'0016')
    with isolated_database.begin() as c:c.execute(text("INSERT INTO datasets(name) VALUES('Inventory'),('INVENTORY')"))
    before=snapshot(isolated_database)
    with pytest.raises(RuntimeError,match='Inventory'):
        command.upgrade(cfg,'0017')
    assert snapshot(isolated_database)==before
    assert 'is_deleted' not in {x['name'] for x in inspect(isolated_database).get_columns('datasets')}
    with isolated_database.connect() as c:assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()=='0016'


def test_field_rule_crud_audit_and_status_history(isolated_database):
    with TestClient(app) as c:
        ds=c.post('/api/datasets',json=governed_metadata(c, {'name':'Danh mục kiểm tra nhật ký'})).json()['id']
        f=c.post(f'/api/datasets/{ds}/columns',json={'name':'ma_hang','data_type':'text','description':'Mã hàng'}).json()
        field_url=f'/api/datasets/{ds}/columns/{f["id"]}'
        assert c.patch(field_url,json={'name':'ma_san_pham'}).status_code==200
        r=c.post(f'/api/datasets/{ds}/rules',json=dict(name='Mã bắt buộc',rule_type='required',columns=['ma_san_pham'],config={})).json()
        assert c.patch(field_url,json={'name':'ma_moi'}).json()['error']['code']=='COLUMN_USED_BY_RULE'
        assert c.patch(f'/api/datasets/{ds}/rules/{r["id"]}',json={'columns':['khong_ton_tai']}).status_code==422
        assert c.patch(f'/api/datasets/{ds}/rules/{r["id"]}',json={'is_active':False}).status_code==200
        assert c.delete(field_url).status_code==409
        assert c.delete(f'/api/datasets/{ds}/rules/{r["id"]}').status_code==200
        assert c.delete(field_url).status_code==200
        assert c.patch(f'/api/datasets/{ds}',json={'description':'Đã bổ sung mô tả'}).status_code==200
        with isolated_database.connect() as db:
            rows=[dict(x) for x in db.execute(text('SELECT * FROM audit_logs')).mappings()]
            for table in ['dataset_columns','quality_rules']:
                assert {'CREATE','UPDATE','DELETE'}<={x['action'] for x in rows if x['object_type']==table}
            assert all(x['user_id'] is not None for x in rows)
        # Kiểm tra lịch sử trạng thái qua luồng xử lý sự cố thủ công hiện hành (manual_handling).
        seeded=seed_inventory(make_url(get_database_url()).database)
        from app.models import User,QualityViolation,QualityRun,IssueEvent
        from sqlalchemy import select
        with isolated_database.connect() as db:
            uid=db.execute(select(User.id).where(User.username=='test_admin')).scalar_one()
            v=db.execute(select(QualityViolation.id,QualityViolation.run_id).join(QualityRun).where(QualityRun.batch_id==seeded['batch_ids'][1]).order_by(QualityViolation.id)).first()
        sid=seeded['dataset_id']
        h_url=f'/api/datasets/{sid}/runs/{v.run_id}/violations/{v.id}/handling'
        claimed=c.post(h_url+'/claim')
        assert claimed.status_code==201,claimed.text
        item=claimed.json()
        reported=c.patch(h_url+'/status',json=dict(status='PENDING_RECHECK',note='Đã sửa nguồn',expected_revision=item['revision']))
        assert reported.status_code==200,reported.text
        resolved=c.patch(h_url+'/status',json=dict(status='RESOLVED',note='Đã thẩm định đóng sự cố',expected_revision=reported.json()['revision']))
        assert resolved.status_code==200,resolved.text
        with isolated_database.connect() as db:
            actions=set(db.execute(select(IssueEvent.action).where(IssueEvent.issue_id==item['id'],IssueEvent.actor_id==uid)).scalars().all())
            assert {'MANUAL_CLAIM','MANUAL_REPORTED','MANUAL_RESOLVED'}<=actions


def test_real_viewer_owner_steward_permissions_and_audit_rollback(isolated_database):
    from app.services.auth_sessions import create_session
    from sqlalchemy import select,func
    from app.models import AuditLog
    import pytest
    with TestClient(app) as admin:
        ds=admin.post('/api/datasets',json=governed_metadata(admin, {'name':'Danh mục phân quyền'})).json()['id']
        for role in ['viewer','data_owner','data_steward']:
            response=admin.post('/api/admin/users',json=dict(username='role_'+role,password='Acceptance password 123!',role=role))
            assert response.status_code==201,response.text
            with isolated_database.begin() as c:session=create_session(c,response.json()['id'])
            with TestClient(app) as other:
                other.cookies.set('datalens_session',session['token'],path='/api')
                assert other.get('/api/datasets').status_code==200
                assert other.get('/api/admin/users').status_code==403
                if role!='data_steward':assert other.delete(f'/api/datasets/{ds}').status_code==403
        assert admin.post('/api/admin/users',json=dict(username='rejected_legacy_role',password='Acceptance password 123!',role='data_manager')).status_code==422
        with isolated_database.connect() as db:before=db.execute(select(func.count()).select_from(AuditLog)).scalar_one()
        assert admin.post('/api/datasets',json=governed_metadata(admin, {'name':'DANH MỤC PHÂN QUYỀN'})).status_code==409
        with isolated_database.connect() as db:assert db.execute(select(func.count()).select_from(AuditLog)).scalar_one()==before
        assert admin.patch(f'/api/datasets/{ds}',json={'name':'Danh mục đổi tên'}).status_code==200
        assert admin.delete(f'/api/datasets/{ds}').status_code==200
