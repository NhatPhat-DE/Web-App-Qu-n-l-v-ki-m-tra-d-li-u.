from governed_fixtures import lifecycle_request
import pytest
from sqlalchemy.exc import IntegrityError
import json
from pathlib import Path
from sqlalchemy import text
from authenticated_client import TestClient
from app.main import app

FIXTURE=Path(__file__).resolve().parents[2]/'qa_test_data/mvp'

def post(c,url,**kw):
    url,kw=lifecycle_request(c,url,kw)
    r=c.post(url,**kw);assert r.status_code in (200,201),r.text
    return r.json()

def test_csv_loop_without_workflow_and_current_kpi(isolated_database):
    with TestClient(app) as c:
        store=post(c,'/api/branches',json={'code':'MVP_A','name':'Chi nhánh A'})
        assert c.post('/api/branches',json={'code':'mvp_a','name':'Duplicate'}).status_code==409
        ds=post(c,'/api/datasets',json={'name':'CSV test','data_classification':'BUSINESS'})['id']
        batch=post(c,f'/api/datasets/{ds}/batches',json={'name':'Lần nhận CSV','store_id':store['id'],'copy_template_rules':False})['id']
        def upload(n):return post(c,f'/api/datasets/{ds}/batches/{batch}/versions/import',files={'file':(f'v{n}.csv',(FIXTURE/f'v{n}.csv').read_bytes(),'text/csv')})['version_id']
        v1=upload(1)
        rules=[('NOT_NULL','required',['name'],{}),('UNIQUE','unique',['id'],{}),('FORMAT','pattern',['email'],{'dialect':'re2-v1','pattern':r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'}),('RANGE','numeric_range',['score'],{'min':'0','max':'10'})]
        saved=[]
        for name,kind,columns,config in rules:saved.append(post(c,f'/api/datasets/{ds}/batches/{batch}/rules',json=dict(name=name,rule_type=kind,columns=columns,config=config,is_active=True)))
        def run(v):return post(c,f'/api/datasets/{ds}/versions/{v}/runs')
        r1=run(v1);assert [r1[k] for k in ['total_rows','error_row_count','violation_count']]==[4,3,6]
        original=c.get(f'/api/datasets/{ds}/runs/{r1["run_id"]}').json()
        v2=upload(2);assert c.get('/api/batch-dashboard').json()['total_rows']==0
        r2=run(v2);assert [r2['error_row_count'],r2['violation_count']]==[1,1]
        r3=run(upload(3));assert r3['error_row_count']==0
        compare=c.get(f'/api/datasets/{ds}/run-comparison?a_run_id={r1["run_id"]}&b_run_id={r2["run_id"]}').json()
        assert compare['comparable'] and compare['delta']['error_row_count']==-2
        assert c.patch(f'/api/datasets/{ds}/batches/{batch}/rules/{saved[-1]["id"]}',json={'config':{'min':'0','max':'20'}}).status_code==200
        stale=c.get('/api/batch-dashboard').json();assert stale['total_rows']==0 and stale['recheck_batches']==1
        assert c.get(f'/api/datasets/{ds}/runs/{r1["run_id"]}').json()['rule_snapshot']==original['rule_snapshot']
        with isolated_database.connect() as db:
            assert db.execute(text('SELECT count(*) FROM data_issues')).scalar_one()==0
            dropped=db.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('workflow_reconciliations','dataset_identity_configs','issue_observations','reconciliation_items','batch_events')")).scalars().all()
            assert dropped==[]
        # Retired business flags cannot lock the CSV path; this is a temp DB only.
        with isolated_database.begin() as db:db.execute(text("UPDATE data_batches SET business_state='COMPLETED' WHERE id=:id"),{'id':batch})
        upload(3)
        assert c.post(f'/api/datasets/{ds}/batches/{batch}/workflow/complete',json={'confirm':True}).status_code==404
        # Raw data/export stays authenticated and Owner cannot edit rules.
        with isolated_database.begin() as db:
            uid=db.execute(text("UPDATE users SET role='data_owner' WHERE username='test_admin' RETURNING id")).scalar_one()
            db.execute(text('UPDATE data_batches SET assigned_owner_user_id=:uid WHERE id=:batch'),{'uid':uid,'batch':batch})
        assert c.post(f'/api/datasets/{ds}/batches/{batch}/rules',json=dict(name='Forbidden',rule_type='required',columns=['name'],config={})).status_code==403
        with pytest.raises(IntegrityError):
            with isolated_database.begin() as db:db.execute(text("UPDATE users SET role='data_manager' WHERE username='test_admin'"))
        assert c.get('/api/batch-dashboard').status_code==200
        assert c.get(f'/api/datasets/{ds}').status_code==200
    with __import__('fastapi.testclient',fromlist=['TestClient']).TestClient(app) as anonymous:
        assert anonymous.get(f'/api/datasets/{ds}/runs/{r1["run_id"]}/error-export-context').status_code==401
