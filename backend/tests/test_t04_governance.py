"""T04: batch-level authorization, governed dictionaries, import integrity and owner work.
Every test uses a disposable database. No QA/main business rows are edited.
"""
import csv,io,json,os,hashlib,datetime
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import pytest
from sqlalchemy import text,create_engine,event
from sqlalchemy.exc import IntegrityError
from psycopg.errors import CheckViolation
from app.models import User
from app.main import app
from app.services.auth_sessions import create_session
from app.services import quality_rules
from test_dataset_import import isolated_database
from test_sessions_csrf import settings
from test_admin_users import client_for

FIELDS=['ma_nguyen_lieu','ten_nguyen_lieu','don_vi_tinh','so_luong_ton','ngay_kiem_ke']
COLUMNS=[{'name':name,'data_type':'decimal' if name=='so_luong_ton' else 'date' if name=='ngay_kiem_ke' else 'text'} for name in FIELDS]

def content(amount='12',header=None):
 stream=io.StringIO(newline='');w=csv.writer(stream,lineterminator='\r\n');w.writerow(header or FIELDS)
 for i in range(12):
  values=[f'NL{i+1:03}','Cà phê hạt Robusta' if i==0 else 'Sữa tươi không đường','kg' if i==0 else 'lít',str(amount),'2027-01-31'];mapping=dict(zip(FIELDS,values));w.writerow([mapping.get(name,'ghi_chu') for name in (header or FIELDS)])
 return ('\ufeff'+stream.getvalue()).encode('utf-8')

def mark(*ids):
 if not os.getenv('T04_TEST_TRACE'):return
 with open(os.environ['T04_TEST_TRACE'],'a',encoding='utf-8') as f:
  for value in ids:f.write(json.dumps({'case':f'T04-{value:02}','status':'ĐẠT','at':datetime.datetime.now().astimezone().isoformat(),'layer':'isolated PostgreSQL + actual FastAPI TestClient'})+'\n')

@pytest.fixture
def scope(isolated_database,settings):
 engine=isolated_database;assert engine.url.database.startswith('webb_import_test_')
 users={};clients={}
 with engine.begin() as c:
  for key,role in [('admin','admin'),('steward','data_steward'),('a','data_owner'),('b','data_owner'),('viewer','viewer'),('locked','data_owner')]:
   uid=c.execute(text('INSERT INTO users(username,password_hash,role,is_active,display_name) VALUES(:name,:password,:role,:active,:label) RETURNING id'),{'name':'t04_'+key,'password':'disabled fixture password hash','role':role,'active':key!='locked','label':'Tài khoản TEST '+key}).scalar_one();users[key]=uid
   if key!='locked':clients[key]=client_for(create_session(c,uid)['token'])
  brand=c.execute(text("INSERT INTO source_brands(code,name) VALUES('T04','Thương hiệu TEST T04') RETURNING id")).scalar_one()
  stores=[c.execute(text('INSERT INTO source_stores(brand_id,code,name) VALUES(:brand,:code,:name) RETURNING id'),{'brand':brand,'code':code,'name':name}).scalar_one() for code,name in [('T04_LD','Chi nhánh Lê Duẩn'),('T04_TD','Chi nhánh Thủ Đức')]]
 yield {'engine':engine,'users':users,'clients':clients,'stores':stores}
 for client in clients.values():client.close()

def dataset(s,schema=True,name='NT-T04 — Kiểm kê nguyên vật liệu theo chi nhánh'):
 r=s['clients']['steward'].post('/api/datasets',json={'name':name,'description':'Cấu trúc tồn kho chuẩn dùng chung','data_classification':'TEST',**({'columns':COLUMNS} if schema else {})});assert r.status_code==201,r.text
 return r.json()['id']

def batch(s,ds,owner='a',store=0,period='2027-01',**extra):
 return s['clients']['steward'].post(f'/api/datasets/{ds}/batches',json={'name':'NT-T04 — Kiểm kê '+period,'store_id':s['stores'][store],'period_label':period,'assigned_owner_user_id':s['users'][owner],**extra})

def upload(client,ds,bid,payload=None):return client.post(f'/api/datasets/{ds}/batches/{bid}/versions/import',files={'file':('kiem_ke.csv',payload or content(),'text/csv')})

def rules(s,ds,bid):
 r=s['clients']['steward'].post(f'/api/datasets/{ds}/batches/{bid}/rules',json={'name':'Số lượng không âm','rule_type':'numeric_range','columns':['so_luong_ton'],'config':{'min':'0','max':'100000'}});assert r.status_code==201,r.text

def fingerprint(engine):
 out={}
 with engine.connect() as c:
  for name in c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).scalars():
   h=hashlib.sha256();n=0
   for row in c.execute(text(f'SELECT to_jsonb(t)::text AS r FROM "{name}" t ORDER BY r')).scalars():h.update(row.encode()+b'\n');n+=1
   out[name]=(n,h.hexdigest())
 return out

def test_assignments_are_explicit_and_unique(scope):
 s=scope;ds=dataset(s);a=batch(s,ds);assert a.status_code==201,a.text;b=batch(s,ds,'b',1);assert b.status_code==201,b.text
 assert batch(s,ds,'b').status_code==409
 root=s['clients']['admin'];missing={'name':'No owner','store_id':s['stores'][0],'period_label':'2027-02'}
 assert root.post(f'/api/datasets/{ds}/batches',json=missing).status_code==422
 for key in ['admin','steward','viewer','locked']:
  r=root.post(f'/api/datasets/{ds}/batches',json={**missing,'assigned_owner_user_id':s['users'][key]});assert r.status_code==422,r.text
 assert root.post('/api/datasets',json={'name':'Invalid catalog manager','catalog_manager_user_id':s['users']['a']}).status_code==422
 assert root.get(f'/api/datasets/{ds}').json()['catalog_manager_user_id']==s['users']['steward']
 with s['engine'].connect() as c:assert c.execute(text('SELECT owner_user_id FROM datasets WHERE id=:id'),{'id':ds}).scalar_one() is None
 mark(1,2,3,4,5,6)

def test_owner_workspace_and_cross_scope_reads_writes(scope):
 s=scope;A,B,V=[s['clients'][k] for k in ['a','b','viewer']]
 assert A.get('/api/my-work').json()['summary']['total_assigned']==0;assert A.get('/api/datasets').json()['items']==[];mark(11)
 ds=dataset(s);a=batch(s,ds).json()['id'];b=batch(s,ds,'b',1).json()['id'];a2=batch(s,ds,period='2027-02').json()['id'];rules(s,ds,b)
 v=upload(B,ds,b,content('-1'));assert v.status_code==201,v.text;vid=v.json()['version_id'];run=B.post(f'/api/datasets/{ds}/versions/{vid}/runs');assert run.status_code==201,run.text;rid=run.json()['run_id']
 with s['engine'].connect() as q:violation=q.execute(text('SELECT id FROM quality_violations WHERE run_id=:id LIMIT 1'),{'id':rid}).scalar_one()
 before=fingerprint(s['engine'])
 for path in [f'/api/datasets/{ds}/batches/{b}',f'/api/datasets/{ds}/versions/{vid}/rows',f'/api/datasets/{ds}/runs/{rid}',f'/api/datasets/{ds}/runs/{rid}/violations',f'/api/datasets/{ds}/runs/{rid}/handling',f'/api/datasets/{ds}/runs/{rid}/report',f'/api/datasets/{ds}/runs/{rid}/report.xlsx',f'/api/datasets/{ds}/runs/{rid}/error-export-context',f'/api/datasets/{ds}/run-comparison?a_run_id={rid}&b_run_id={rid}',f'/api/batch-dashboard?batch_id={b}']:
  assert A.get(path).status_code==403,path
 assert upload(A,ds,b).status_code==403
 assert A.post(f'/api/datasets/{ds}/versions/{vid}/runs').status_code==403
 assert A.post(f'/api/datasets/{ds}/runs/{rid}/violations/{violation}/handling/claim').status_code==403
 assert fingerprint(s['engine'])==before
 assert {x['id'] for x in A.get(f'/api/datasets/{ds}/batches').json()['items']}=={a,a2}
 assert A.get(f'/api/datasets/{ds}').json()['versions']==[]
 assert A.get(f'/api/datasets/{ds}/runs').json()['total']==0
 assert A.get(f'/api/datasets/{ds}/quality-trend').json()['total_completed']==0
 assert {x['batch_id'] for x in B.get('/api/my-work').json()['items']}=={b}
 work=A.get('/api/my-work').json();assert work['summary']['total_assigned']==2 and work['summary']['not_submitted']==2
 assert {x['batch_id'] for x in A.get('/api/batch-dashboard?data_scope=ALL').json()['items']}=={a,a2}
 assert V.get(f'/api/datasets/{ds}/versions/{vid}/rows').status_code==200
 assert V.post(f'/api/datasets/{ds}/batches/{b}/versions/import',files={'file':('x.csv',content())}).status_code==403
 with s['engine'].connect() as q:assert q.execute(text('SELECT count(*) FROM data_batches WHERE assigned_owner_user_id=:id'),{'id':s['users']['a']}).scalar_one()==work['summary']['total_assigned']
 mark(9,10,12,13,14,15,37)

def test_reassignment_live_sessions_and_open_work_guard(scope):
 s=scope;A,B,S=[s['clients'][k] for k in ['a','b','steward']];ds=dataset(s);bid=batch(s,ds).json()['id'];rules(s,ds,bid)
 v=upload(A,ds,bid,content('-1')).json()['version_id'];rid=A.post(f'/api/datasets/{ds}/versions/{v}/runs').json()['run_id']
 with s['engine'].connect() as q:violation=q.execute(text('SELECT id FROM quality_violations WHERE run_id=:id ORDER BY id LIMIT 1'),{'id':rid}).scalar_one()
 claimed=A.post(f'/api/datasets/{ds}/runs/{rid}/violations/{violation}/handling/claim');assert claimed.status_code==201,claimed.text
 path=f'/api/datasets/{ds}/batches/{bid}'
 assert S.patch(path,json={'assigned_owner_user_id':s['users']['b']}).status_code==409
 state=claimed.json();r=A.patch(f'/api/datasets/{ds}/runs/{rid}/violations/{violation}/handling/status',json={'status':'PENDING_RECHECK','expected_revision':state['revision']});assert r.status_code==200,r.text
 r=S.patch(f'/api/datasets/{ds}/runs/{rid}/violations/{violation}/handling/status',json={'status':'RESOLVED','note':'Đã đối chiếu bản sửa trong fixture','expected_revision':r.json()['revision']});assert r.status_code==200,r.text
 before= fingerprint(s['engine']);assert S.patch(path,json={'assigned_owner_user_id':s['users']['b']}).status_code==200
 assert A.get(path).status_code==403 and upload(A,ds,bid).status_code==403 and B.get(path).status_code==200
 assert B.get(f'/api/datasets/{ds}/runs/{rid}/handling').json()['items'][0]['assignee_id']==s['users']['a']
 after=fingerprint(s['engine']);assert all(after[k]==before[k] for k in ['dataset_versions','dataset_rows','quality_runs','quality_violations','data_issues','issue_events'])
 with s['engine'].connect() as q:
  event=q.execute(text("SELECT actor_id,before,after FROM source_events WHERE batch_id=:id AND before ? 'assigned_owner_user_id' ORDER BY id DESC LIMIT 1"),{'id':bid}).one();assert event[0]==s['users']['steward'] and event[1]['assigned_owner_user_id']==s['users']['a'] and event[2]['assigned_owner_user_id']==s['users']['b']
 mark(7,16)

def test_database_and_account_assignment_guards(scope):
 s=scope;ds=dataset(s);bid=batch(s,ds).json()['id']
 for change in [{'is_active':False},{'role':'viewer'}]:assert s['clients']['admin'].patch(f'/api/admin/users/{s["users"]["a"]}',json=change).status_code==409
 for statement in ["UPDATE users SET is_active=false WHERE id=:a","UPDATE users SET role='viewer' WHERE id=:a","UPDATE data_batches SET assigned_owner_user_id=:viewer WHERE id=:bid","INSERT INTO data_batches(dataset_id,store_id,period_label,name) VALUES(:ds,:store,'2027-03','Missing Owner')"]:
  with pytest.raises(IntegrityError):
   with s['engine'].begin() as q:q.execute(text(statement),{'a':s['users']['a'],'viewer':s['users']['viewer'],'bid':bid,'ds':ds,'store':s['stores'][0]})
 mark(6)

@pytest.mark.parametrize('payload',[b'a,b\r\n',b'\xef\xbb\xbfa,b\r\n',b'a,b\n001,12\n002,13\n'])
def test_sample_preview_save_creates_only_dictionary(scope,payload):
 s=scope;ds=dataset(s,False);S=s['clients']['steward'];before=fingerprint(s['engine'])
 r=S.post(f'/api/datasets/{ds}/dictionary/preview',files={'file':('mau.csv',payload)});assert r.status_code==200,r.text;assert fingerprint(s['engine'])==before;mark(19)
 columns=r.json()['columns'];assert [f['name'] for f in columns]==['a','b']
 if r.json()['sample_row_count']:assert columns[0]['data_type']=='text' and columns[1]['data_type']=='integer';mark(18)
 else:mark(17)
 assert S.put(f'/api/datasets/{ds}/dictionary',json={'columns':columns}).status_code==200
 after=fingerprint(s['engine']);assert all(before[k]==after[k] for k in ['data_batches','dataset_versions','dataset_rows','quality_runs','quality_violations'])
 template=S.get(f'/api/datasets/{ds}/template.csv');assert template.status_code==200 and template.content==b'\xef\xbb\xbfa,b\r\n';mark(22)

@pytest.mark.parametrize('payload',[b'',b'a,a\n1,2',b'a,\n1,2',b'a\n"bad',b'x'*(5*1024*1024+1)],ids=['empty','duplicate','blank-name','bad-quotes','over-5MiB'])
def test_invalid_structure_samples_are_rejected_without_writes(scope,payload):
 s=scope;ds=dataset(s,False);before=fingerprint(s['engine']);r=s['clients']['steward'].post(f'/api/datasets/{ds}/dictionary/preview',files={'file':('mau.csv',payload)});assert r.status_code in [413,422];assert fingerprint(s['engine'])==before;mark(20)

def test_manual_dictionary_permissions_history_and_business_uploads(scope):
 s=scope;ds=dataset(s,False);a=batch(s,ds).json()['id'];b=batch(s,ds,'b',1).json()['id'];A,B,S=[s['clients'][k] for k in ['a','b','steward']]
 before=fingerprint(s['engine'])
 for key in ['a','b','steward','admin']:assert upload(s['clients'][key],ds,a if key!='b' else b).status_code==409
 assert fingerprint(s['engine'])==before;mark(26)
 for key in ['a','viewer']:
  assert s['clients'][key].put(f'/api/datasets/{ds}/dictionary',json={'columns':COLUMNS}).status_code==403
  assert s['clients'][key].post(f'/api/datasets/{ds}/columns',json=COLUMNS[0]).status_code==403
 mark(23)
 for col in COLUMNS:assert S.post(f'/api/datasets/{ds}/columns',json=col).status_code==201
 mark(21)
 assert A.get(f'/api/datasets/{ds}/template.csv').content==('\ufeff'+','.join(FIELDS)+'\r\n').encode();mark(25)
 bad=[content(header=FIELDS[:-1]),content(header=FIELDS+['extra']),content(header=list(reversed(FIELDS))),content(header=[FIELDS[0]]*5)]
 for payload in bad:assert upload(A,ds,a,payload).status_code==422
 with s['engine'].connect() as q:assert q.execute(text('SELECT count(*) FROM dataset_versions')).scalar_one()==0
 mark(27,28)
 one=upload(A,ds,a,content('-1'));assert one.status_code==201 and one.json()['version_number']==1 and one.json()['row_count']==12
 two=upload(B,ds,b,content('25'));assert two.status_code==201 and two.json()['version_number']==1;mark(29,30,31)
 before=fingerprint(s['engine']);columns=S.get(f'/api/datasets/{ds}').json()['columns'];col=columns[0]
 for method,path,body in [('PATCH',f'/api/datasets/{ds}/columns/{col["id"]}',{'name':'new_name'}),('PATCH',f'/api/datasets/{ds}/columns/{col["id"]}',{'data_type':'integer'}),('POST',f'/api/datasets/{ds}/columns',{'name':'extra'}),('PUT',f'/api/datasets/{ds}/dictionary',{'columns':list(reversed(COLUMNS))})]:assert S.request(method,path,json=body).status_code==409
 assert S.delete(f'/api/datasets/{ds}/columns/{col["id"]}').status_code==409
 assert fingerprint(s['engine'])==before
 assert S.patch(f'/api/datasets/{ds}/columns/{col["id"]}',json={'description':'Mã nguyên liệu chuẩn','unit':None}).status_code==200;mark(24)
 fixed=upload(A,ds,a,content('15'));assert fixed.status_code==201 and fixed.json()['version_number']==2
 with s['engine'].connect() as q:
  assert q.execute(text('SELECT count(*) FROM dataset_versions WHERE batch_id=:id AND is_current'),{'id':a}).scalar_one()==1
  assert q.execute(text('SELECT count(*) FROM dataset_rows WHERE version_id=:id'),{'id':one.json()['version_id']}).scalar_one()==12
 mark(32)

def test_concurrent_imports_still_serialize(scope):
 s=scope;ds=dataset(s);bid=batch(s,ds).json()['id'];assert upload(s['clients']['a'],ds,bid).status_code==201
 for turn in range(5):
  barrier=Barrier(2)
  def send(key,amount):barrier.wait(timeout=5);return upload(s['clients'][key],ds,bid,content(amount))
  with ThreadPoolExecutor(2) as pool:
   a=pool.submit(send,'a','26');b=pool.submit(send,'steward','35');responses=[a.result(timeout=20),b.result(timeout=20)]
  assert [r.status_code for r in responses]==[201,201]
  with s['engine'].connect() as q:
   versions=q.execute(text('SELECT id,version_number,is_current,row_count FROM dataset_versions WHERE batch_id=:id ORDER BY version_number'),{'id':bid}).all();assert len(versions)==3+turn*2 and len({v.version_number for v in versions})==len(versions) and sum(v.is_current for v in versions)==1
   for r in responses:
    data=q.execute(text('SELECT values FROM dataset_rows WHERE version_id=:id ORDER BY row_number'),{'id':r.json()['version_id']}).scalars().all();assert len(data)==12 and len({row[3] for row in data})==1
 mark(36)

@pytest.mark.parametrize('stage',['after_demote','after_partial'])
def test_actual_transaction_rollback_under_new_assignment(scope,monkeypatch,stage):
 s=scope;ds=dataset(s);bid=batch(s,ds).json()['id'];rules(s,ds,bid);A=s['clients']['a'];old=upload(A,ds,bid,content('-1')).json()['version_id'];rid=A.post(f'/api/datasets/{ds}/versions/{old}/runs').json()['run_id']
 with s['engine'].connect() as q:violation=q.execute(text('SELECT id FROM quality_violations WHERE run_id=:id LIMIT 1'),{'id':rid}).scalar_one()
 assert A.post(f'/api/datasets/{ds}/runs/{rid}/violations/{violation}/handling/claim').status_code==201
 before=fingerprint(s['engine']);observed=[];fired=False
 def factory(*args,**kwargs):
  e=create_engine(*args,**kwargs)
  @event.listens_for(e,'after_cursor_execute')
  def after(c,cursor,statement,parameters,ctx,many):
   nonlocal fired
   if stage=='after_demote' and not fired and statement.startswith('UPDATE dataset_versions'):
    fired=True;cursor.execute('SELECT count(*) FROM dataset_versions WHERE batch_id=%s AND is_current',(bid,));observed.append(cursor.fetchone()[0]);assert observed[-1]==0;raise IntegrityError('controlled T04 fault',{},CheckViolation('after demotion'))
  @event.listens_for(e,'before_cursor_execute')
  def partial(c,cursor,statement,parameters,ctx,many):
   nonlocal fired
   if stage=='after_partial' and not fired and statement.startswith('INSERT INTO dataset_rows'):
    fired=True;assert many and len(parameters)==12;cursor.executemany(statement,parameters[:7]);cursor.execute('SELECT count(*) FROM dataset_rows WHERE version_id<>%s',(old,));observed.append(cursor.fetchone()[0]);assert observed[-1]==7;raise IntegrityError('controlled T04 fault',{},CheckViolation('after seven actual rows'))
  return e
 with monkeypatch.context() as m:m.setattr(quality_rules,'create_engine',factory);failed=upload(A,ds,bid,content('26'))
 assert fired and observed and failed.status_code==500 and fingerprint(s['engine'])==before
 good=upload(A,ds,bid,content('26'));assert good.status_code==201 and good.json()['version_number']==2
 mark(36)
