"""Persistent, independently accessible acceptance environment. Never seeds app DB."""
from pathlib import Path
import json,os,secrets,socket,subprocess,sys,time
from urllib.request import urlopen
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,text
from sqlalchemy.engine import make_url
from app.config import get_database_url
from nv01_migrate import snapshot

def ensure_existing(folder,metadata):
    base=make_url(get_database_url());assert metadata['database']!=base.database and metadata['database'].startswith('webb_acceptance_')
    environment=os.environ.copy();environment.update(DATABASE_URL=base.set(database=metadata['database']).render_as_string(hide_password=False),AUTH_ALLOWED_ORIGINS=metadata['origin'],AUTH_CSRF_SECRET=secrets.token_hex(32),AUTH_COOKIE_SECURE='false',API_PROXY_TARGET=metadata['backend'])
    jobs=[('backend',8016,[str(ROOT/'backend/.venv/Scripts/python.exe'),'-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8016'],ROOT/'backend',metadata['backend']+'/api/health'),('frontend',5176,['node',str(ROOT/'frontend/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5176','--strictPort'],ROOT/'frontend',metadata['origin']+'/')]
    for key,port,args,cwd,url in jobs:
        try:
            if urlopen(url,timeout=1).status==200:continue
        except Exception:pass
        with socket.socket() as s:s.bind(('127.0.0.1',port))
        with (folder/(key+'.log')).open('a',encoding='utf-8') as log:
            child=subprocess.Popen(args,cwd=cwd,env=environment,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
        metadata[key+'_pid']=child.pid
        for _ in range(45):
            try:
                if urlopen(url,timeout=1).status==200:break
            except Exception:time.sleep(.2)
        else:raise RuntimeError('Acceptance server not ready: '+url)
    (folder/'manifest.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Acceptance ready: '+metadata['origin']+'; existing data preserved')

def main():
    folder=ROOT/'.runtime/run-number-qa';folder.mkdir(parents=True,exist_ok=True)
    if (folder/'manifest.json').exists():
        ensure_existing(folder,json.loads((folder/'manifest.json').read_text(encoding='utf-8')));return
    for port in [8016,5176]:
        with socket.socket() as s:s.bind(('127.0.0.1',port))
    live_url=make_url(get_database_url());live=create_engine(live_url,hide_parameters=True);before=snapshot(live)
    name='webb_acceptance_run_numbers_20261114';assert name!=live_url.database
    admin=create_engine(live_url,isolation_level='AUTOCOMMIT',hide_parameters=True)
    with admin.connect() as c:
        assert not c.execute(text('SELECT 1 FROM pg_database WHERE datname=:n'),{'n':name}).first(),'Acceptance DB exists; inspect before reuse'
        c.execute(text(f'CREATE DATABASE "{name}"'))
    os.environ.update(DATABASE_URL=live_url.set(database=name).render_as_string(hide_password=False),AUTH_ALLOWED_ORIGINS='http://localhost:5176',AUTH_CSRF_SECRET=secrets.token_hex(32),AUTH_COOKIE_SECURE='false',API_PROXY_TARGET='http://127.0.0.1:8016')
    from alembic import command
    from alembic.config import Config
    command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
    from app.services.accounts import bootstrap_admin
    from app.services import suppliers
    from app.services.dataset_metadata import create_dataset
    from app.services.data_batches import create_batch
    from app.services.dataset_import import import_version
    from app.services.csv_reader import parse_csv
    from app.services.quality_rules import create_rule
    from app.services.quality_execution import execute_run
    password=secrets.token_urlsafe(15);username='nghiem_thu'
    user=bootstrap_admin(username,password);actor=dict(user_id=user,username=username,role='admin')
    store=suppliers.create_branch(dict(code='NGUYEN_HUE',name='Chi nhánh Nguyễn Huệ'),actor)
    ds=create_dataset(dict(name='Hồ sơ khách hàng chi nhánh Nguyễn Huệ',description='Nghiệm thu tính đầy đủ và hợp lệ của thông tin khách hàng. Dữ liệu giả lập, chỉ dùng trong database kiểm thử riêng.',source=None,owner=None,data_classification='BUSINESS'))['id']
    rules=[('Họ tên khách hàng bắt buộc','required',['ho_ten'],{}),('Điểm hài lòng phải là số nguyên','pattern',['diem_hai_long'],{'dialect':'re2-v1','pattern':'[0-9]+'}),('Email khách hàng đúng định dạng','pattern',['email'],{'dialect':'re2-v1','pattern':r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'}),('Điểm hài lòng từ0 đến10','numeric_range',['diem_hai_long'],{'min':'0','max':'10'})]
    def batch(title):
        b=create_batch(ds,dict(name=title,description='Đối chiếu các lỗi độc lập trên từng trường trước khi nhận bản sửa từ chi nhánh.',store_id=store['id'],copy_template_rules=False),actor)['id']
        v=import_version(ds,parse_csv((ROOT/'qa_test_data/run_numbers/v1.csv').read_bytes()),'khach-hang-tiep-nhan.csv',b)
        for title,kind,columns,config in rules:create_rule(ds,dict(name=title,rule_type=kind,columns=columns,config=config,is_active=True),b)
        return b,v['version_id']
    batch_id,v1=batch('Tiếp nhận hồ sơ khách hàng tháng 11 năm 2026')
    r1=execute_run(ds,v1);assert [r1['total_rows'],r1['error_row_count'],r1['violation_count']]==[3,1,4]
    v2=import_version(ds,parse_csv((ROOT/'qa_test_data/run_numbers/v2.csv').read_bytes()),'khach-hang-da-bo-sung.csv',batch_id)['version_id']
    r2=execute_run(ds,v2);r3=execute_run(ds,v2)
    assert [r2['batch_run_number'],r3['batch_run_number']]==[2,3]
    other,other_version=batch('Rà soát thông tin liên hệ khách hàng')
    independent=execute_run(ds,other_version);assert independent['batch_run_number']==1
    assert snapshot(live,before)==before,'Application DB changed'
    backend_log=(folder/'backend.log').open('w',encoding='utf-8');frontend_log=(folder/'frontend.log').open('w',encoding='utf-8')
    backend=subprocess.Popen([str(ROOT/'backend/.venv/Scripts/python.exe'),'-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8016'],cwd=ROOT/'backend',env=os.environ.copy(),stdout=backend_log,stderr=backend_log,creationflags=subprocess.CREATE_NO_WINDOW)
    frontend=subprocess.Popen(['node',str(ROOT/'frontend/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5176','--strictPort'],cwd=ROOT/'frontend',env=os.environ.copy(),stdout=frontend_log,stderr=frontend_log,creationflags=subprocess.CREATE_NO_WINDOW)
    metadata=dict(database=name,origin='http://localhost:5176',backend='http://127.0.0.1:8016',backend_pid=backend.pid,frontend_pid=frontend.pid,dataset=ds,batch=batch_id,other_batch=other,runs=[r['run_id'] for r in [r1,r2,r3]],other_run=independent['run_id'],application_database_unchanged=True)
    (folder/'manifest.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
    (folder/'login.txt').write_text(f'Chỉ dùng cho môi trường nghiệm thu riêng {metadata["origin"]}\nTài khoản: {username}\nMật khẩu: {password}\n',encoding='utf-8')
    for url in ['http://127.0.0.1:8016/api/health','http://localhost:5176/','http://localhost:5176/api/health']:
        for _ in range(60):
            try:
                if urlopen(url,timeout=1).status==200:break
            except Exception:time.sleep(.2)
        else:raise RuntimeError('Acceptance server not ready: '+url)
    print(json.dumps(metadata))

if __name__=='__main__':main()
