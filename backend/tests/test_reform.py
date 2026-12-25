from governed_fixtures import governed_metadata
import pytest
from sqlalchemy.exc import IntegrityError
"""CT01/02 formula acceptance in isolated PostgreSQL."""
from authenticated_client import TestClient
from test_dataset_import import isolated_database
from test_nv01 import post,upload
from app.main import app


def setup(c,classification='BUSINESS'):
    ds=post(c,'/api/datasets',json={'name':f'Reform fixture {classification}','data_classification':classification})['id']
    batch=post(c,f'/api/datasets/{ds}/batches',json={'name':'Fixture batch'})['id']
    v=upload(c,ds,batch,b'code,amount\nA,1\nA,-1\nB,2')
    rule=post(c,f'/api/datasets/{ds}/batches/{batch}/rules',json=dict(name='Unique',rule_type='unique',columns=['code'],config={},is_active=True))
    run=post(c,f'/api/datasets/{ds}/versions/{v["version_id"]}/runs')
    return ds,batch,rule,run


def test_ct01_current_completed_current_configuration_only(isolated_database):
    with TestClient(app) as c:
        ds,b,rule,run=setup(c)
        saved=c.get(f'/api/datasets/{ds}/runs/{run["run_id"]}').json()
        def totals():return c.get('/api/batch-dashboard').json()
        assert [totals()[k] for k in ['total_rows','violated_rows_count','total_violations_count']]==[3,2,2]
        c.patch(f'/api/datasets/{ds}/batches/{b}/rules/{rule["id"]}',json={'name':'Revised'})
        stale=totals();assert stale['total_rows']==0 and stale['violated_rows_count']==0 and stale['violation_rate'] is None and stale['recheck_batches']==1 and stale['assessed_batches']==0
        assert stale['items'][0]['run']['id']==run['run_id']
        post(c,f'/api/datasets/{ds}/versions/{run["version_id"]}/runs')
        assert totals()['total_rows']==3
        new=upload(c,ds,b,b'code,amount\nC,1\nD,2')
        assert totals()['total_rows']==0 and totals()['items'][0]['run'] is None
        post(c,f'/api/datasets/{ds}/versions/{new["version_id"]}/runs')
        assert totals()['total_rows']==2 and totals()['violated_rows_count']==0
        old=c.get(f'/api/datasets/{ds}/runs/{run["run_id"]}').json()
        for field in ['rule_snapshot','schema_snapshot','total_rows','error_row_count','violation_count']:assert old[field]==saved[field]


def test_ct02_explicit_classification_filters_both_numerator_and_denominator(isolated_database):
    with TestClient(app) as c:
        business=setup(c,'BUSINESS');trial=setup(c,'TEST');unknown=setup(c,'UNCLASSIFIED')
        default=c.get('/api/batch-dashboard').json()
        assert default['selected_batch_ids']==[business[1]] and default['total_rows']==3
        assert c.get('/api/batch-dashboard?data_scope=TEST').json()['selected_batch_ids']==[trial[1]]
        assert len(c.get('/api/batch-dashboard?data_scope=ALL').json()['items'])==3
        assert c.get('/api/batch-dashboard?data_scope=bad').status_code==422
        c.patch(f'/api/datasets/{business[0]}',json={'data_classification':'TEST'})
        empty=c.get('/api/batch-dashboard').json()
        assert not empty['items'] and empty['total_rows']==0 and empty['violation_rate'] is None


def test_ct08_legacy_role_rejected_and_owner_relation(isolated_database):
    from sqlalchemy import text
    with TestClient(app) as c:
        ds,b,rule,run=setup(c)
        accounts=c.get('/api/owners').json();owner=accounts[0]['id']
        assert c.patch(f'/api/datasets/{ds}/batches/{b}',json={'assigned_owner_user_id':owner}).status_code==200
        assert c.get(f'/api/datasets/{ds}/batches/{b}').json()['assigned_owner_user_id']==owner
        assert c.patch(f'/api/datasets/{ds}/batches/{b}',json={'assigned_owner_user_id':999999}).status_code==422
        with pytest.raises(IntegrityError):
            with isolated_database.begin() as db:db.execute(text("UPDATE users SET role='data_manager' WHERE username='test_admin'"))
        assert c.get('/api/batch-dashboard').status_code==200
        assert c.get(f'/api/datasets/{ds}').status_code==200
        with isolated_database.connect() as db:
            assert db.execute(text("SELECT role FROM users WHERE username='test_admin'")).scalar_one()=='admin'


def test_ct03_declared_schema_allows_rules_before_v1_and_rejects_mismatch(isolated_database):
    with TestClient(app) as c:
        ds=post(c,'/api/datasets',json={'name':'Schema first','data_classification':'TEST','columns':[{'name':'code'},{'name':'amount'}]})['id']
        batch=post(c,f'/api/datasets/{ds}/batches',json={'name':'Schema first batch'})['id']
        post(c,f'/api/datasets/{ds}/batches/{batch}/rules',json=dict(name='Required',rule_type='required',columns=['code'],config={},is_active=True))
        bad=c.post(f'/api/datasets/{ds}/batches/{batch}/versions/import',files={'file':('bad.csv',b'wrong,header\nA,1')})
        assert bad.status_code==422
        assert c.get(f'/api/datasets/{ds}/batches/{batch}').json()['version_count']==0
        v=upload(c,ds,batch,b'code,amount\nA,1')
        r=post(c,f'/api/datasets/{ds}/versions/{v["version_id"]}/runs')
        assert r['error_row_count']==0
        assert c.post('/api/datasets',json=governed_metadata(c, {'name':'Bad columns','columns':[{'name':'x'},{'name':'x'}]})).status_code==422
