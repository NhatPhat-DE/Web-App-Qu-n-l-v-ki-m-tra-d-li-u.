"""Ma trận HTTP thật và session hết hạn trên database/server kiểm thử riêng."""
from pathlib import Path
from uuid import uuid4
from datetime import datetime,timedelta,timezone
import os,sys,json,subprocess,time,argparse
from urllib.request import urlopen
import httpx
ROOT=Path(__file__).resolve().parents[1];sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,insert,select,text
from sqlalchemy.engine import make_url
from app.config import get_database_url
from nv01_migrate import snapshot
from verify_ui4 import free_port


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--playwright-python',default=r'D:\GeminiRunner\.venv\Scripts\python.exe');args=parser.parse_args()
    assert Path(args.playwright_python).is_file(),'Cần Python Playwright qua --playwright-python'
    base=make_url(get_database_url());live=create_engine(base,hide_parameters=True);before=snapshot(live);name='webb_ui5_test_'+uuid4().hex;assert name!=base.database
    out=ROOT/'.runtime'/name;out.mkdir(parents=True);admin=create_engine(base,isolation_level='AUTOCOMMIT',hide_parameters=True);qa=None;processes=[];clients=[]
    try:
        with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{name}"'))
        bp,fp=free_port(),free_port();assert bp!=fp;origin=f'http://localhost:{fp}';backend=f'http://127.0.0.1:{bp}'
        os.environ.update(DATABASE_URL=base.set(database=name).render_as_string(hide_password=False),AUTH_CSRF_SECRET=uuid4().hex*2,AUTH_ALLOWED_ORIGINS=origin,AUTH_COOKIE_SECURE='false')
        from alembic import command
        from alembic.config import Config
        command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
        from app.models import User,Session,QualityViolation,QualityRun,DataIssue
        from app.services.accounts import hash_password
        from app.services.auth_sessions import create_session
        from app.services.quality_execution import execute_run
        from seed_inventory import seed_inventory
        roles=['admin','data_steward','data_owner','viewer'];qa=create_engine(base.set(database=name),hide_parameters=True);sessions={};uids={}
        with qa.begin() as c:
            for role in roles:
                uid=c.execute(insert(User).values(username='ui5_'+role,password_hash=hash_password(uuid4().hex),role=role).returning(User.id)).scalar_one();uids[role]=uid;sessions[role]=create_session(c,uid)
            expired=create_session(c,uids['data_owner'],now=datetime.now(timezone.utc)-timedelta(hours=9))
        seed=seed_inventory(name,'ui5_data_owner');ds=seed['dataset_id'];batch=seed['batch_ids'][1]
        with qa.connect() as c:version=c.execute(text('SELECT id FROM dataset_versions WHERE batch_id=:b AND is_current'),{'b':batch}).scalar_one()
        config=out/'vite.config.mjs';config.write_text('import base from '+json.dumps((ROOT/'frontend/vite.config.ts').as_posix())+';export default {...base,cacheDir:'+json.dumps((out/'vite-cache').as_posix())+',server:{...base.server,port:'+str(fp)+',proxy:{"/api":'+json.dumps(backend)+'}}};',encoding='utf-8')
        jobs=[([str(ROOT/'backend/.venv/Scripts/python.exe'),'-m','uvicorn','app.main:app','--host','127.0.0.1','--port',str(bp)],ROOT/'backend',backend+'/api/health'),(['node',str(ROOT/'frontend/node_modules/vite/bin/vite.js'),'--config',str(config)],ROOT/'frontend',origin+'/')]
        for index,(argv,cwd,url) in enumerate(jobs):
            with (out/f'server-{index}.log').open('w',encoding='utf-8') as log:processes.append(subprocess.Popen(argv,cwd=cwd,env=os.environ.copy(),stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW))
            for _ in range(70):
                try:
                    if urlopen(url,timeout=1).status==200:break
                except Exception:time.sleep(.2)
            else:raise RuntimeError('Server thử không sẵn sàng')
        by_role={};authenticated_roles=[]
        for role in roles:
            client=httpx.Client(base_url=backend,cookies={'datalens_session':sessions[role]['token']},headers={'Origin':origin},timeout=10);clients.append(client);auth=client.get('/api/auth/me');assert auth.status_code==200
            identity=auth.json()['user'];assert identity['role']==role and identity['id']==uids[role],identity
            authenticated_roles.append(dict(expected_role=role,http_status=auth.status_code,user=identity))
            client.headers['X-CSRF-Token']=auth.json()['csrf_token'];by_role[role]=client
        (out/'authenticated-roles.json').write_text(json.dumps(authenticated_roles,indent=2),encoding='utf-8')
        matrix=[];prep=[]
        def call(client,method,path,body=None):return client.request(method,path,**({'json':body} if body is not None else {}))
        def prepare(client,path,pending=False):
            r=client.post(path+'/claim');assert r.status_code==201,r.text;prep.append(dict(method='POST',path=path+'/claim',status=r.status_code));item=r.json()
            if pending:
                r=client.patch(path+'/status',json=dict(status='PENDING_RECHECK',expected_revision=item['revision']));assert r.status_code==200,r.text;prep.append(dict(method='PATCH',path=path+'/status',status=r.status_code));item=r.json()
            return item
        operations=['claim','report','resolve','return']
        for role in roles:
            run=execute_run(ds,version)
            with qa.connect() as c:violations=c.execute(select(QualityViolation.id).where(QualityViolation.run_id==run['run_id']).order_by(QualityViolation.id)).scalars().all()
            assert len(violations)==4
            for op,vid in zip(operations,violations):
                path=f'/api/datasets/{ds}/runs/{run["run_id"]}/violations/{vid}/handling';item=None;before_status='OPEN (implicit)'
                if op=='report':item=prepare(by_role[role] if role!='viewer' else by_role['data_owner'],path);before_status='IN_PROGRESS'
                elif op in {'resolve','return'}:item=prepare(by_role['data_owner'],path,True);before_status='PENDING_RECHECK'
                method='POST' if op=='claim' else 'PATCH';body=None if op=='claim' else dict(status={'report':'PENDING_RECHECK','resolve':'RESOLVED','return':'IN_PROGRESS'}[op],note='Xác minh thủ công: đã đối chiếu tệp nguồn và ghi nhận bằng chứng kiểm tra.',expected_revision=item['revision'])
                endpoint=path+('/claim' if op=='claim' else '/status');r=call(by_role[role],method,endpoint,body)
                expected=403 if role=='viewer' or role=='data_owner' and op in {'resolve','return'} else 201 if op=='claim' else 200
                assert r.status_code==expected,(role,op,r.status_code,r.text)
                with qa.connect() as c:state=c.execute(select(DataIssue.status).where(DataIssue.issue_key=='manual-violation:'+str(vid))).scalar_one_or_none()
                assert state==(before_status if expected==403 and op!='claim' else None if expected==403 else 'IN_PROGRESS' if op in {'claim','return'} else 'PENDING_RECHECK' if op=='report' else 'RESOLVED')
                matrix.append(dict(role=role,operation=op,method=method,path=endpoint,request_body=body,before_status=before_status,http_status=r.status_code,response=r.json(),after_status=state or 'OPEN (implicit)'))
        (out/'api-matrix.json').write_text(json.dumps(matrix,ensure_ascii=False,indent=2,default=str),encoding='utf-8');(out/'preparation.json').write_text(json.dumps(prep,indent=2),encoding='utf-8')
        print('role | claim | report | resolve | return')
        for role in roles:print(role+' | '+' | '.join(str(next(x['http_status'] for x in matrix if x['role']==role and x['operation']==op)) for op in operations))
        exp=httpx.Client(base_url=backend,headers={'Origin':origin,'Cookie':'datalens_session='+expired['token'],'X-CSRF-Token':'expired-session-not-authorized'},timeout=10);clients.append(exp);expired_results=[]
        paths=[('GET','/api/auth/me',None),('GET','/api/datasets',None),('POST',f'/api/datasets/{ds}/runs/3/violations/5/handling/claim',None)]
        for target in ['PENDING_RECHECK','RESOLVED','IN_PROGRESS']:paths.append(('PATCH',f'/api/datasets/{ds}/runs/3/violations/5/handling/status',dict(status=target,note='Đủ dữ liệu yêu cầu, nhưng phiên đã hết hạn.',expected_revision=1)))
        for method,path,body in paths:
            r=call(exp,method,path,body);assert r.status_code==401,(path,r.status_code,r.text);response=r.json();response.pop('csrf_token',None);expired_results.append(dict(method=method,path=path,http_status=r.status_code,response=response))
        with qa.connect() as c:expired_row=dict(c.execute(select(Session.created_at,Session.expires_at).where(Session.id==expired['id'])).mappings().one())
        assert expired['expires_at']<datetime.now(timezone.utc)
        (out/'expired-api.json').write_text(json.dumps(dict(session=expired_row,observed_at=datetime.now(timezone.utc),requests=expired_results),ensure_ascii=False,indent=2,default=str),encoding='utf-8');print('Expired token:6/6 direct requests returned401')
        with qa.connect() as c:issue_count=c.execute(text('SELECT count(*) FROM data_issues')).scalar_one()
        cfg=dict(origin=origin,valid_token=sessions['data_owner']['token'],expired_token=expired['token'],output=str(out/'browser'))
        result=subprocess.run([args.playwright_python,'-X','utf8',str(ROOT/'frontend/verify-ui5.py')],cwd=ROOT,input=json.dumps(cfg),capture_output=True,text=True,encoding='utf-8');(out/'browser.stdout.log').write_text(result.stdout,encoding='utf-8');(out/'browser.stderr.log').write_text(result.stderr,encoding='utf-8');print(result.stdout);print(result.stderr);assert result.returncode==0,'UI hết phiên chưa đạt'
        with qa.connect() as c:assert c.execute(text('SELECT count(*) FROM data_issues')).scalar_one()==issue_count
        (out/'summary.json').write_text(json.dumps(dict(matrix_requests=16,matrix_passed=16,expired_requests=6,expired_passed=6,browser_passed=True),indent=2),encoding='utf-8')
    finally:
        for client in clients:client.close()
        for process in reversed(processes):
            if process.poll() is None:subprocess.run(['taskkill','/PID',str(process.pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            try:process.wait(timeout=10)
            except subprocess.TimeoutExpired:process.kill();process.wait()
        if qa:qa.dispose()
        assert name.startswith('webb_ui5_test_') and name!=base.database
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        unchanged=snapshot(live,before)==before;(out/'preservation.json').write_text(json.dumps(dict(application_database_unchanged=unchanged,temporary_database_removed=True),indent=2),encoding='utf-8');assert unchanged
        print('Artifacts: '+str(out));print('Application unchanged; temporary database removed')

if __name__=='__main__':main()
