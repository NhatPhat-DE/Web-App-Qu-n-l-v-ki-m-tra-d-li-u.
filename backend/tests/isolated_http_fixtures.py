"""Real HTTP integration fixture on a disposable PostgreSQL database only.

No QA5178 scripts, live env files, live accounts, or external services are used.
"""
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4
import json,os,re,socket,subprocess,sys,tempfile,time
import httpx
import pytest
from sqlalchemy import create_engine,insert,select,text,update,func
from sqlalchemy.engine import make_url
from app.models import User,Brand,Store,Session,DataIssue,IssueEvent,QualityViolation
from app.services.accounts import hash_password
from app.services.auth_sessions import create_session
from app.services.csrf import session_csrf_token

ROOT=Path(__file__).resolve().parents[2]
PASSWORD='Isolated HTTP fixture password'
CSV=b'code,amount\nA,-1\nB,-2\nC,-3\n'


def require_test_url(value):
    url=make_url(value)
    assert re.fullmatch(r'webb_import_test_[A-Za-z0-9_]+',url.database or '')
    assert url.host in ['127.0.0.1','localhost','::1'] and url.port not in [5432,55432,55433]
    return url


class HTTPFixture:
    def __init__(self,engine,url,port):
        self.engine=engine;self.url=url;self.base=f'http://127.0.0.1:{port}';self.counter=0;self.clients={};self.users={};self.proof=[]
        password_hash=hash_password(PASSWORD)
        with engine.begin() as c:
            for key,role in [('admin','admin'),('steward','data_steward'),('owner','data_owner'),('other_owner','data_owner'),('viewer','viewer')]:
                uid=c.execute(insert(User).values(username='http_'+key,password_hash=password_hash,role=role,is_active=True).returning(User.id)).scalar_one();self.users[key]=uid
                session=create_session(c,uid)
                client=httpx.Client(base_url=self.base,headers={'Origin':self.base,'X-CSRF-Token':session_csrf_token(session['token'])},timeout=30)
                client.cookies.set('datalens_session',session['token'],path='/api');self.clients[key]=client
            brand=c.execute(insert(Brand).values(code='HTTP',name='HTTP fixture brand').returning(Brand.id)).scalar_one()
            self.store=c.execute(insert(Store).values(brand_id=brand,code='HTTP',name='HTTP fixture store').returning(Store.id)).scalar_one()
        r=self.clients['steward'].post('/api/datasets',json={'name':'Isolated HTTP fixture','data_classification':'TEST','columns':[{'name':'code'},{'name':'amount','data_type':'decimal'}]});assert r.status_code==201,r.text;self.dataset=r.json()['id']

    def login(self,key):
        c=httpx.Client(base_url=self.base,headers={'Origin':self.base},timeout=30)
        challenge=c.get('/api/auth/me').json()['csrf_token']
        r=c.post('/api/auth/login',headers={'X-CSRF-Token':challenge},json={'username':'http_'+key,'password':PASSWORD});assert r.status_code==200,r.text
        c.headers['X-CSRF-Token']=r.json()['csrf_token'];return c

    def batch_body(self,label):
        self.counter+=1;return {'name':label,'store_id':self.store,'period_label':f'{2027+(self.counter-1)//12:04d}-{(self.counter-1)%12+1:02d}','assigned_owner_user_id':self.users['owner'],'copy_template_rules':False}

    def case(self,label):
        s=self.clients['steward'];owner=self.clients['owner'];ds=self.dataset
        r=s.post(f'/api/datasets/{ds}/batches',json=self.batch_body(label));assert r.status_code==201,r.text;b=r.json()['id']
        r=owner.post(f'/api/datasets/{ds}/batches/{b}/versions/import',files={'file':('fixture.csv',CSV,'text/csv')});assert r.status_code==201,r.text;v=r.json()['version_id']
        r=s.post(f'/api/datasets/{ds}/batches/{b}/rules',json={'name':'Nonnegative amount','rule_type':'numeric_range','columns':['amount'],'config':{'min':'0','max':'100'}});assert r.status_code==201,r.text;rule=r.json()['id']
        r=owner.post(f'/api/datasets/{ds}/versions/{v}/runs');assert r.status_code==201,r.text;run=r.json()['run_id'];assert r.json()['violation_count']==3
        r=owner.get(f'/api/datasets/{ds}/runs/{run}/violations');assert r.status_code==200;r=r.json()['items'];vi=r[0]['id']
        return {'dataset':ds,'batch':b,'version':v,'run':run,'rule':rule,'violation':vi,'handling':f'/api/datasets/{ds}/runs/{run}/violations/{vi}/handling'}

    def emit(self,name,body):
        if os.getenv('T11B_EVIDENCE'):
            p=Path(os.environ['T11B_EVIDENCE'])/'data'/f'{os.environ["T11B_LABEL"]}_{name}.json';p.write_text(json.dumps(body,indent=2),encoding='utf-8')

    def close(self):
        for c in self.clients.values():c.close()
        self.engine.dispose()


@contextmanager
def standalone_http():
    base=require_test_url(os.environ['DATABASE_URL']);name='webb_import_test_http_'+uuid4().hex;url=base.set(database=name);admin=create_engine(base,isolation_level='AUTOCOMMIT',hide_parameters=True);server=None;fixture=None;tmp=None;log=None
    with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{name}"'))
    try:
        with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
        env=os.environ.copy();env.update({'DATABASE_URL':url.render_as_string(hide_password=False),'AUTH_ALLOWED_ORIGINS':f'http://127.0.0.1:{port}','AUTH_COOKIE_SECURE':'false','GEMINI_API_KEY':'','PYTHONUTF8':'1','PYTHONIOENCODING':'utf-8'})
        migrate=subprocess.run([sys.executable,'-X','utf8','-B','-m','alembic','-c',str(ROOT/'backend/alembic.ini'),'upgrade','head'],cwd=ROOT/'backend',env=env,capture_output=True,text=True,encoding='utf-8');assert migrate.returncode==0,migrate.stderr
        tmp=tempfile.TemporaryDirectory(prefix='t11b_http_');log=open(Path(tmp.name)/'server.log','w',encoding='utf-8')
        server=subprocess.Popen([sys.executable,'-X','utf8','-B','-m','uvicorn','app.main:app','--host','127.0.0.1','--port',str(port),'--no-access-log'],cwd=ROOT/'backend',env=env,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
        for _ in range(100):
            try:
                if httpx.get(f'http://127.0.0.1:{port}/api/health',timeout=.5).status_code==200:break
            except httpx.HTTPError:pass
            assert server.poll() is None,'HTTP test server exited';time.sleep(.1)
        else:raise AssertionError('HTTP test server was not ready')
        fixture=HTTPFixture(create_engine(url,hide_parameters=True),url,port);yield fixture
    finally:
        if fixture:fixture.close()
        # Close child handles before deleting its log directory on Windows.
        if server and server.poll() is None:
            if os.name=='nt':subprocess.run(['taskkill','/PID',str(server.pid),'/T','/F'],capture_output=True)
            else:server.terminate()
            server.wait(timeout=10)
        if log:log.close()
        if tmp:tmp.cleanup()
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{name}"'))
        admin.dispose()


@pytest.fixture(scope='module')
def isolated_http():
    with standalone_http() as fixture:yield fixture


def permission_matrix(h):
    rows=[]
    for operation in ['claim','report','resolve','return','upload','rule','batch']:
        for role in ['admin','steward','owner','other_owner','viewer']:
            x=h.case(f'{operation}-{role}');c=h.clients[role];s=h.clients['steward'];o=h.clients['owner'];path=x['handling'];current=None
            if operation in ['report','resolve','return']:
                initial=o.post(path+'/claim');assert initial.status_code==201,initial.text;current=initial.json()
            if operation in ['resolve','return']:
                pending=o.patch(path+'/status',json={'status':'PENDING_RECHECK','expected_revision':current['revision']});assert pending.status_code==200,pending.text;current=pending.json()
            if operation=='claim':r=c.post(path+'/claim')
            elif operation=='report':r=c.patch(path+'/status',json={'status':'PENDING_RECHECK','expected_revision':current['revision']})
            elif operation in ['resolve','return']:r=c.patch(path+'/status',json={'status':'RESOLVED' if operation=='resolve' else 'IN_PROGRESS','expected_revision':current['revision'],'note':'Verified fixture evidence, permission test only'})
            elif operation=='upload':r=c.post(f'/api/datasets/{h.dataset}/batches/{x["batch"]}/versions/import',files={'file':('v2.csv',CSV,'text/csv')})
            elif operation=='rule':r=c.patch(f'/api/datasets/{h.dataset}/batches/{x["batch"]}/rules/{x["rule"]}',json={'name':'Updated fixture rule'})
            else:r=c.post(f'/api/datasets/{h.dataset}/batches',json=h.batch_body('Matrix new intake'))
            rows.append({'role':role,'operation':operation,'http_status':r.status_code})
    x=h.case('registered-route-inventory');ds=h.dataset;dataset=h.clients['steward'].get(f'/api/datasets/{ds}').json();column=dataset['columns'][0]['id'];values={'dataset_id':ds,'batch_id':x['batch'],'version_id':x['version'],'run_id':x['run'],'violation_id':x['violation'],'rule_id':x['rule'],'column_id':column};audit=[]
    from app.main import app
    for registered_path,operations in app.openapi()['paths'].items():
        if '/datasets/{dataset_id}' not in registered_path:continue
        for method in sorted({k.upper() for k in operations}&{'POST','PUT','PATCH','DELETE'}):
            url=registered_path
            for key,value in values.items():url=url.replace('{'+key+'}',str(value))
            assert '{' not in url,url
            kw={'files':{'file':('denied.csv',CSV,'text/csv')}} if method=='POST' and ('/import' in url or '/preview' in url) else {'json':{}}
            r=h.clients['other_owner'].request(method,url,**kw);audit.append({'method':method,'path':url,'http_status':r.status_code})
    h.emit('optin_ui6_matrix',{'test_database':h.url.database,'http_base':h.base,'rows':rows,'mutation_inventory':audit});return rows,audit


def revoke_account_sessions(database_url,username):
    url=require_test_url(database_url);assert url.database.startswith('webb_import_test_http_')
    engine=create_engine(url,hide_parameters=True)
    try:
        with engine.begin() as c:
            uid=c.execute(select(User.id).where(User.username==username)).scalar_one()
            count=c.execute(update(Session).where(Session.user_id==uid,Session.revoked_at.is_(None)).values(revoked_at=func.now())).rowcount
        return {'database':url.database,'sessions_revoked':count}
    finally:engine.dispose()


if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser();p.add_argument('--revoke',required=True);a=p.parse_args();print(json.dumps(revoke_account_sessions(os.environ['DATABASE_URL'],a.revoke)))