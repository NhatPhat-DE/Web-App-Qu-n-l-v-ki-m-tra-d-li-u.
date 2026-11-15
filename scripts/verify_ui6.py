"""UI-6: HTTP thật và fixture riêng trong QA5178, không truy cập database ứng dụng."""
from pathlib import Path
from contextlib import contextmanager
import argparse,json,os,subprocess,sys,time
import httpx
from sqlalchemy import select,insert,update,delete,text,func
from qa_round2 import context,backup,save,ROOT,ORIGIN

OUT=ROOT/'.runtime/ui6'
ROLES={'admin':'ui4_admin','steward':'ui4_steward','owner':'ui4_owner','other_owner':'ui4_other_owner','viewer':'ui4_viewer'}


@contextmanager
def clients(engine):
    from app.models import User
    from app.services.auth_sessions import create_session,revoke_session
    sessions={};result={}
    try:
        with engine.begin() as c:
            for role,name in ROLES.items():
                uid=c.execute(select(User.id).where(User.username==name,User.is_active)).scalar_one()
                sessions[role]=create_session(c,uid)
        identities=[]
        for role,s in sessions.items():
            client=httpx.Client(base_url=ORIGIN,cookies={'datalens_session':s['token']},headers={'Origin':ORIGIN},timeout=30)
            auth=client.get('/api/auth/me');assert auth.status_code==200
            assert auth.json()['user']['username']==ROLES[role]
            expected='data_steward' if role=='steward' else 'data_owner' if role in {'owner','other_owner'} else role
            assert auth.json()['user']['role']==expected
            identities.append(dict(case=role,user=auth.json()['user'],http_status=auth.status_code))
            client.headers['X-CSRF-Token']=auth.json()['csrf_token'];result[role]=client
        save(OUT/'authenticated-identities.json',identities)
        yield result
    finally:
        for client in result.values():client.close()
        with engine.begin() as c:
            for s in sessions.values():revoke_session(c,s['token'])


def reset18(engine):
    from app.models import DataIssue,IssueEvent,IssueObservation,ReconciliationItem,AuditLog,QualityViolation
    with engine.begin() as c:
        assert c.execute(select(QualityViolation.run_id).where(QualityViolation.id==18)).scalar_one()==11
        rows=c.execute(select(DataIssue).where(DataIssue.dataset_id==5,DataIssue.origin_run_id==11,DataIssue.issue_key=='manual-violation:18').with_for_update()).mappings().all()
        archive=[]
        for row in rows:
            events=[dict(e) for e in c.execute(select(IssueEvent).where(IssueEvent.issue_id==row['id'])).mappings()]
            archive.append(dict(issue=dict(row),events=events))
            c.execute(delete(ReconciliationItem).where(ReconciliationItem.issue_id==row['id']))
            c.execute(delete(IssueObservation).where(IssueObservation.issue_id==row['id']))
            c.execute(delete(IssueEvent).where(IssueEvent.issue_id==row['id']))
            c.execute(delete(AuditLog).where(AuditLog.object_type=='data_issues',AuditLog.object_id==row['id']))
            c.execute(delete(DataIssue).where(DataIssue.id==row['id']))
    if archive:save(OUT/('reset18-'+str(time.time_ns())+'.json'),archive)
    return len(rows)


def reproduce(engine):
    assert not (OUT/'before-api.json').exists(),'Đã tái hiện; không lặp lại thay đổi QA.'
    save(OUT/'backup.json',dict(path=backup()))
    reset18(engine)
    path='/api/datasets/5/runs/11/violations/18/handling/claim'
    with clients(engine) as c:
        auth=c['owner'].get('/api/auth/me').json()['user']
        dataset=c['owner'].get('/api/datasets/5').json()
        r=c['owner'].post(path)
        proof=dict(method='POST',path=path,user=auth,dataset_owner_id=dataset['owner_user_id'],http_status=r.status_code,response=r.json())
        save(OUT/'before-api.json',proof)
        assert r.status_code==201,r.text
        print(json.dumps(proof,ensure_ascii=False,indent=2))


def restart(env):
    # Chỉ PID backend QA đã ghi nhận và tiến trình con; không đụng frontend hoặc server chính.
    state_path=ROOT/'.runtime/qa1/servers.json';state=json.loads(state_path.read_text('utf-8'))
    assert state['database']=='webb_demo_ui4_try_233710'
    pid=state['processes']['backend']
    inspect=subprocess.run(['powershell','-NoProfile','-Command',f"Get-CimInstance Win32_Process -Filter 'ParentProcessId={pid}' | Select-Object ProcessId,CommandLine | ConvertTo-Json"],capture_output=True,text=True)
    children=json.loads(inspect.stdout);children=children if isinstance(children,list) else [children]
    assert any('uvicorn' in p['CommandLine'] and '--port 8018' in p['CommandLine'] for p in children)
    subprocess.run(['taskkill','/PID',str(pid),'/T','/F'],check=True,stdout=subprocess.DEVNULL)
    with (OUT/'backend.log').open('a',encoding='utf-8') as log:
        child=subprocess.Popen([str(ROOT/'backend/.venv/Scripts/python.exe'),'-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8018'],cwd=ROOT/'backend',env={**os.environ,**env},stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
    state['processes']['backend']=child.pid;save(state_path,state)
    for _ in range(70):
        try:
            if httpx.get(ORIGIN+'/api/health',timeout=1).status_code==200:return
        except httpx.HTTPError:time.sleep(.2)
    raise RuntimeError('QA backend chưa khởi động; xem .runtime/ui6/backend.log')


def browser(engine,mode):
    with clients(engine) as c:
        cfg=dict(origin=ORIGIN,output=str(OUT/'browser'),mode=mode,owner_token=c['owner'].cookies.get('datalens_session'),steward_token=c['steward'].cookies.get('datalens_session'))
        if (OUT/'fixtures.json').exists():cfg.update(json.loads((OUT/'fixtures.json').read_text('utf-8')))
        if mode=='after':
            created=[r['response']['id'] for r in json.loads((OUT/'matrix.json').read_text('utf-8')) if r['operation']=='batch' and r['http_status']==201]
            available=[b for b in created if c['admin'].get(f'/api/datasets/{cfg["dataset_id"]}/batches/{b}').json()['version_count']==0]
            assert available,'NT08 đã dùng hết hai đợt thử; dùng behavior để chỉ chạy guard, không tạo thêm phiên bản.'
            cfg['nt08_batch_id']=available[0];save(OUT/'nt08-target.json',dict(dataset_id=cfg['dataset_id'],batch_id=available[0]))
        result=subprocess.run([r'D:\GeminiRunner\.venv\Scripts\python.exe','-X','utf8',str(ROOT/'frontend/verify-ui6.py')],input=json.dumps(cfg),capture_output=True,text=True,encoding='utf-8')
        (OUT/f'browser-{mode}-details.log').write_text(result.stdout+'\n'+result.stderr,encoding='utf-8')
        print(result.stdout);assert result.returncode==0,result.stderr


def matrix(engine):
    from app.models import User,Store,Brand,DataIssue,DatasetColumn
    from app.main import app
    raw='ma_khach_hang,ho_ten\nKH001,\nKH001,   \nKH003,Khách hàng ba\nKH004,Khách hàng bốn\nKH005,Khách hàng năm\nKH006,Khách hàng sáu\n'.encode('utf-8')
    with engine.connect() as db:
        uid=db.execute(select(User.id).where(User.username=='ui4_owner')).scalar_one()
        store=db.execute(select(Store.id).join(Brand).where(Store.is_active,Brand.is_active).order_by(Store.id)).scalars().first()
    rows=[];audit=[];fixtures=[];created_batches=[]
    with clients(engine) as c:
        def call(role,method,path,expected=None,**kwargs):
            response=c[role].request(method,path,**kwargs)
            if expected is not None:assert response.status_code==expected,(role,method,path,response.status_code,response.text)
            return response
        ds=call('admin','POST','/api/datasets',201,json=dict(name='NT-UI6 — Ma trận quyền '+str(time.time_ns()),owner_user_id=uid,data_classification='TEST',columns=[dict(name='ma_khach_hang',data_type='text'),dict(name='ho_ten',data_type='text')])).json()['id']
        for role in ROLES:
            batch=call('admin','POST',f'/api/datasets/{ds}/batches',201,json=dict(name='Đối chiếu quyền '+role,store_id=store,copy_template_rules=False)).json()['id']
            base=f'/api/datasets/{ds}/batches/{batch}'
            version=call('admin','POST',base+'/versions/import',201,files={'file':('phan-quyen-v1.csv',raw,'text/csv')}).json()['version_id']
            rules=[]
            for body in [dict(name='Tên không được thiếu',rule_type='required',columns=['ho_ten']),dict(name='Mã không trùng',rule_type='unique',columns=['ma_khach_hang'])]:
                rules.append(call('admin','POST',base+'/rules',201,json={**body,'config':{},'is_active':True}).json()['id'])
            run=call('admin','POST',f'/api/datasets/{ds}/versions/{version}/runs',201).json()['run_id']
            vs=call('admin','GET',f'/api/datasets/{ds}/runs/{run}/violations?page=1&page_size=100',200).json()['items'];assert len(vs)==4
            for operation,v in zip(['claim','report','resolve','return'],vs):
                path=f'/api/datasets/{ds}/runs/{run}/violations/{v["id"]}/handling'
                item=None
                if operation!='claim':
                    item=call('owner','POST',path+'/claim',201).json()
                    if operation in {'resolve','return'}:item=call('owner','PATCH',path+'/status',200,json=dict(status='PENDING_RECHECK',expected_revision=item['revision'])).json()
                method='POST' if operation=='claim' else 'PATCH';endpoint=path+('/claim' if operation=='claim' else '/status')
                body=None if operation=='claim' else dict(status={'report':'PENDING_RECHECK','resolve':'RESOLVED','return':'IN_PROGRESS'}[operation],note='Đã đối chiếu bằng chứng trong bộ kiểm tra quyền UI-6.',expected_revision=item['revision'])
                expected=403 if role in {'other_owner','viewer'} or role=='owner' and operation in {'resolve','return'} else 201 if operation=='claim' else 200
                response=call(role,method,endpoint,expected,**({'json':body} if body else {}))
                rows.append(dict(role=role,operation=operation,method=method,path=endpoint,request_body=body,http_status=response.status_code,response=response.json()))
                if expected==403:
                    with engine.connect() as db:
                        state=db.execute(select(DataIssue.status).where(DataIssue.issue_key=='manual-violation:'+str(v['id']))).scalar_one_or_none()
                    assert state==(None if operation=='claim' else 'IN_PROGRESS' if operation=='report' else 'PENDING_RECHECK')
            for operation,method,path,kwargs in [
                ('upload','POST',base+'/versions/import',dict(files={'file':('phan-quyen-v2.csv',raw,'text/csv')})),
                ('rule','PATCH',base+f'/rules/{rules[0]}',dict(json={'name':'Tên khách hàng không được thiếu'})),
                ('batch','POST',f'/api/datasets/{ds}/batches',dict(json=dict(name='NT-08 — Đợt tiếp nhận '+role,store_id=store,copy_template_rules=False))),
            ]:
                allowed=role in {'admin','steward'} or role=='owner' and operation=='upload'
                expected=(201 if operation!='rule' else 200) if allowed else 403
                response=call(role,method,path,expected,**kwargs)
                rows.append(dict(role=role,operation=operation,method=method,path=path,http_status=response.status_code,response=response.json()))
                if operation=='batch' and response.status_code==201:created_batches.append(response.json()['id'])
            fixtures.append(dict(role=role,dataset_id=ds,batch_id=batch,run_id=run,version_id=version,rule_id=rules[0]))
        reference=fixtures[0]
        with engine.connect() as db:column=db.execute(select(DatasetColumn.id).where(DatasetColumn.dataset_id==ds).order_by(DatasetColumn.id)).scalars().first()
        replacements={**reference,'column_id':column,'violation_id':vs[0]['id']}
        # Rà từng route ghi đã đăng ký; payload tối thiểu vẫn phải bị 403 trước validation.
        for route,operations in app.openapi()['paths'].items():
            if '{dataset_id}' not in route:continue
            for method in sorted(set(m.upper() for m in operations)-{'GET','HEAD','OPTIONS','PARAMETERS'}):
                path=route
                for key,value in replacements.items():path=path.replace('{'+key+'}',str(value))
                assert '{' not in path,path
                response=call('other_owner',method,path,403,json={})
                audit.append(dict(method=method,path=path,route=route,http_status=response.status_code,response=response.json()))
        # Không thể mượn dataset của mình rồi trỏ ID con sang bộ B.
        for path,kwargs in [(f'/api/datasets/{ds}/batches/8/versions/import',dict(files={'file':('x.csv',raw,'text/csv')})),(f'/api/datasets/{ds}/runs/11/violations/18/handling/claim',{})]:
            call('owner','POST',path,404,**kwargs)
        reset18(engine)
        blocked=call('owner','POST','/api/datasets/5/runs/11/violations/18/handling/claim',403)
        save(OUT/'after-api.json',dict(method='POST',path='/api/datasets/5/runs/11/violations/18/handling/claim',http_status=blocked.status_code,response=blocked.json(),B18_unclaimed=True))
    save(OUT/'matrix.json',rows);save(OUT/'route-audit.json',audit)
    save(OUT/'fixtures.json',dict(dataset_id=ds,fixtures=fixtures,nt08_batch_id=created_batches[0],raw_csv=raw.decode('utf-8')))
    assert len(rows)==35
    for role in ROLES:print(role+' | '+' | '.join(str(r['http_status']) for r in rows if r['role']==role))
    print('Registered mutation routes audited:',len(audit))
    return rows,audit


def main():
    parser=argparse.ArgumentParser();parser.add_argument('action',choices=['reproduce','restart','reset18','before','after','behavior','matrix']);args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True);engine,env=context()
    try:
        if args.action=='reproduce':reproduce(engine)
        elif args.action=='restart':restart(env);print('QA8018 restarted;5178 health200')
        elif args.action in {'before','after','behavior'}:browser(engine,args.action)
        elif args.action=='matrix':matrix(engine)
        else:print('Reset B18 to implicit OPEN:',reset18(engine))
    finally:engine.dispose()


if __name__=='__main__':main()
