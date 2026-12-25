"""T02B focused scope/API/database/history tests; disposable PostgreSQL only."""
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from test_admin_users import setup, client_for, add
from test_sessions_csrf import settings


@pytest.fixture
def scope(setup):
    engine, root, token = setup
    with engine.begin() as c:
        c.execute(text("INSERT INTO users(username,password_hash,role) VALUES('t02b_owner','disabled-test-password','data_owner')"))
        c.execute(text("INSERT INTO users(username,password_hash,role) VALUES('t02b_steward','disabled-test-password','data_steward')"))
        brand=c.execute(text("INSERT INTO source_brands(code,name) VALUES ('T02B','TEST') RETURNING id")).scalar_one()
        stores=[c.execute(text("INSERT INTO source_stores(brand_id,code,name) VALUES (:brand,:code,:name) RETURNING id"),
                  {'brand':brand,'code':code,'name':name}).scalar_one() for code,name in [('ONE','Chi nhánh Quận 1'),('TWO','Chi nhánh Thủ Đức')]]
    with client_for(token) as client:
        ds=client.post('/api/datasets',json={'name':'NT-T02B Scope','catalog_manager_user_id':client.get('/api/owners?kind=catalog_manager').json()[0]['id'],'data_classification':'TEST','columns':[{'name':'code'},{'name':'qty'}]}).json()['id']
        yield engine, client, ds, stores


def owner_id(client):
    return client.get('/api/owners').json()[0]['id']


def create(client,ds,store,period='2026-12',name='NT-T02B Intake'):
    return client.post(f'/api/datasets/{ds}/batches',json={'name':name,'store_id':store,'period_label':period,'assigned_owner_user_id':owner_id(client)})


@pytest.mark.parametrize('period',['2026-12','2026-W53','2026-W49','2027-Q1',' 2026-12 '])
def test_valid_periods(scope,period):
    engine,client,ds,stores=scope
    response=create(client,ds,stores[0],period)
    assert response.status_code==201,response.text
    assert response.json()['period_label']==period.strip() and response.json()['scope_status']=='OFFICIAL'


@pytest.mark.parametrize('period',[None,'',' ','2026-13','2027-Q5','2025-W53','2026-W00','2026-W54','2026-W1','12/2026','Tháng 12/2026','2026-2','0000-12'])
def test_invalid_periods_rejected(scope,period):
    engine,client,ds,stores=scope
    assert create(client,ds,stores[0],period).status_code==422
    with engine.connect() as c:assert c.execute(text('SELECT count(*) FROM data_batches')).scalar_one()==0


def test_missing_period_and_forged_status(scope):
    engine,client,ds,stores=scope
    for extra in [{},{'scope_status':'LEGACY_UNRECONCILED'}]:
        assert client.post(f'/api/datasets/{ds}/batches',json={'name':'x','store_id':stores[0],**extra}).status_code==422


def test_duplicate_and_independent_axes(scope):
    engine,client,ds,stores=scope
    first=create(client,ds,stores[0]).json()
    r=create(client,ds,stores[0],name='Completely different name')
    assert r.status_code==409 and r.json()['error']['code']=='BATCH_SCOPE_EXISTS'
    assert r.json()['error']['existing_batch']=={'dataset_id':ds,'batch_id':first['id']}
    assert 'tháng 12/2026' in r.json()['error']['message']
    assert create(client,ds,stores[0],' 2026-12 ').status_code==409
    assert create(client,ds,stores[0],'12/2026').status_code==422
    assert create(client,ds,stores[1]).status_code==201
    assert create(client,ds,stores[0],'2027-01').status_code==201
    ds2=client.post('/api/datasets',json={'name':'NT-T02B Other dataset','catalog_manager_user_id':client.get('/api/owners?kind=catalog_manager').json()[0]['id'],'data_classification':'TEST'}).json()['id']
    assert create(client,ds2,stores[0]).status_code==201
    assert client.get(f'/api/datasets/{ds}/batches/{first["id"]}').status_code==200


def test_postgres_guards_and_empty_scope_patch(scope):
    engine,client,ds,stores=scope
    a=create(client,ds,stores[0]).json()['id'];b=create(client,ds,stores[0],'2027-01').json()['id']
    checks=[("INSERT INTO data_batches(dataset_id,store_id,period_label,name,assigned_owner_user_id) VALUES (:ds,:store,'2026-12','Duplicate',:owner)",'uq_data_batches_official_scope'),
            ("INSERT INTO data_batches(dataset_id,store_id,period_label,name,assigned_owner_user_id) VALUES (:ds,:store,'2025-W53','Invalid',:owner)",'ck_batch_official_period'),
            ("INSERT INTO data_batches(dataset_id,store_id,period_label,name,assigned_owner_user_id) VALUES (:ds,:store,NULL,'Missing',:owner)",'ck_batch_official_period'),
            ("INSERT INTO data_batches(dataset_id,period_label,name,assigned_owner_user_id) VALUES (:ds,'2027-02','Missing store',:owner)",'ck_batch_official_period')]
    for statement,constraint in checks:
        with pytest.raises(IntegrityError) as exc:
            with engine.begin() as c:c.execute(text(statement),{'ds':ds,'store':stores[0],'owner':owner_id(client)})
        assert exc.value.orig.diag.constraint_name==constraint
    with pytest.raises(IntegrityError):
        with engine.begin() as c:c.execute(text("INSERT INTO data_batches(dataset_id,name,scope_status) VALUES (:ds,'Bypass','LEGACY_UNRECONCILED')"),{'ds':ds})
    assert client.patch(f'/api/datasets/{ds}/batches/{b}',json={'period_label':'2026-12'}).status_code==409
    assert client.patch(f'/api/datasets/{ds}/batches/{b}',json={'period_label':'2027-02'}).status_code==200
    with pytest.raises(IntegrityError):
        with engine.begin() as c:c.execute(text("UPDATE data_batches SET scope_status='LEGACY_UNRECONCILED' WHERE id=:id"),{'id':a})


def test_versions_history_lock_and_current_constraints(scope):
    engine,client,ds,stores=scope
    batch=create(client,ds,stores[0]).json()['id'];versions=[];snapshots=[]
    for i,qty in enumerate([-1,2,3],1):
        r=client.post(f'/api/datasets/{ds}/batches/{batch}/versions/import',files={'file':(f'v{i}.csv',f'code,qty\nA,{qty}\nB,4'.encode())})
        assert r.status_code==201,r.text
        version=r.json()['version_id'];versions.append(version)
        if i==1:
            assert client.post(f'/api/datasets/{ds}/batches/{batch}/rules',json={'name':'Nonnegative qty','rule_type':'numeric_range','columns':['qty'],'config':{'min':'0','max':'10000'},'is_active':True}).status_code==201
        rr=client.post(f'/api/datasets/{ds}/versions/{version}/runs',json={});assert rr.status_code==201,rr.text
        run=rr.json()['run_id']
        body=client.get(f'/api/datasets/{ds}/runs/{run}').json()
        stable={k:v for k,v in body.items() if k not in {'is_current','current_rules_revision','rules_changed'}}
        rows=client.get(f'/api/datasets/{ds}/versions/{version}/rows').json()
        snapshots.append((version,run,stable,rows))
    detail=client.get(f'/api/datasets/{ds}/batches/{batch}').json()
    assert [(v['id'],v['is_current']) for v in detail['versions']]==[(versions[2],True),(versions[1],False),(versions[0],False)]
    for version,run,result,rows in snapshots:
        body=client.get(f'/api/datasets/{ds}/runs/{run}').json()
        assert {k:v for k,v in body.items() if k not in {'is_current','current_rules_revision','rules_changed'}}==result
        assert client.get(f'/api/datasets/{ds}/versions/{version}/rows').json()==rows
    for patch in [{'period_label':'2027-01'},{'store_id':stores[1]}]:
        assert client.patch(f'/api/datasets/{ds}/batches/{batch}',json=patch).status_code==409
    assert client.patch(f'/api/datasets/{ds}/batches/{batch}',json={'dataset_id':ds+1}).status_code==422
    for statement in ["UPDATE data_batches SET period_label='2027-01' WHERE id=:id", "UPDATE data_batches SET store_id=:store WHERE id=:id"]:
        with pytest.raises(IntegrityError):
            with engine.begin() as c:c.execute(text(statement),{'id':batch,'store':stores[1]})
    with pytest.raises(IntegrityError) as exc:
        with engine.begin() as c:c.execute(text('UPDATE dataset_versions SET is_current=true WHERE id=:id'),{'id':versions[0]})
    assert exc.value.orig.diag.constraint_name=='uq_dataset_versions_current'
    with pytest.raises(IntegrityError) as exc:
        with engine.begin() as c:
            c.execute(text('UPDATE dataset_versions SET is_current=false WHERE id=:id'),{'id':versions[2]})
            c.execute(text('SET CONSTRAINTS nv01_current_version IMMEDIATE'))
    assert exc.value.orig.sqlstate=='23514'


def test_legacy_apis_never_select_latest_or_create_incomplete_batch(scope):
    engine,client,ds,stores=scope
    create(client,ds,stores[0]);create(client,ds,stores[1])
    with engine.connect() as c:before=c.execute(text('SELECT count(*) FROM dataset_versions')).scalar_one()
    for path,data in [(f'/api/datasets/{ds}/versions/import',{}),('/api/datasets/import',{'name':'Should not be created'})]:
        response=client.post(path,data=data,files={'file':('a.csv',b'a\n1')})
        assert response.status_code==422 and response.json()['error']['code']=='BATCH_SCOPE_REQUIRED'
    with engine.connect() as c:
        assert c.execute(text('SELECT count(*) FROM dataset_versions')).scalar_one()==before
        assert c.execute(text('SELECT count(*) FROM datasets')).scalar_one()==1


def test_no_duplicate_link_for_forbidden_actor(scope):
    engine,client,ds,stores=scope
    create(client,ds,stores[0])
    uid=add(client,'viewer_scope','viewer')
    from app.services.auth_sessions import create_session
    with engine.begin() as c:token=create_session(c,uid)['token']
    with client_for(token) as viewer:
        response=create(viewer,ds,stores[0])
        assert response.status_code==403 and 'existing_batch' not in response.text


def test_official_uniqueness_applies_to_business_and_test(scope):
    engine,client,_,stores=scope
    for classification in ['BUSINESS','TEST']:
        ds=client.post('/api/datasets',json={'name':'NT-T02B '+classification,'catalog_manager_user_id':client.get('/api/owners?kind=catalog_manager').json()[0]['id'],'data_classification':classification}).json()['id']
        first=create(client,ds,stores[0]);assert first.status_code==201
        assert create(client,ds,stores[0],name='Another name').status_code==409
        with pytest.raises(IntegrityError) as exc:
            with engine.begin() as c:
                c.execute(text("INSERT INTO data_batches(dataset_id,store_id,period_label,name,assigned_owner_user_id) VALUES (:ds,:store,'2026-12','Bypass',:owner)"),{'ds':ds,'store':stores[0],'owner':owner_id(client)})
        assert exc.value.orig.diag.constraint_name=='uq_data_batches_official_scope'
