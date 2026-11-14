"""Chạy UI4 trên PostgreSQL/server riêng; không thay database ứng dụng."""
from pathlib import Path
from uuid import uuid4
import argparse,json,os,socket,subprocess,sys,time
from urllib.request import urlopen
ROOT=Path(__file__).resolve().parents[1];sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,select,insert,text,delete
from sqlalchemy.engine import make_url
from app.config import get_database_url
from nv01_migrate import snapshot

def free_port():
    with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--playwright-python',default=r'D:\GeminiRunner\.venv\Scripts\python.exe');args=parser.parse_args()
    if not Path(args.playwright_python).is_file():raise SystemExit('Cần Python đã cài Playwright; truyền --playwright-python. Không tự cài vào dự án.')
    base=make_url(get_database_url());live=create_engine(base,hide_parameters=True);before=snapshot(live)
    name='webb_ui4_test_'+uuid4().hex;assert name!=base.database
    out=ROOT/'.runtime'/name;out.mkdir(parents=True);admin=create_engine(base,isolation_level='AUTOCOMMIT',hide_parameters=True);processes=[];qa=None
    try:
        with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{name}"'))
        backend_port,frontend_port=free_port(),free_port();assert backend_port!=frontend_port
        os.environ.update(DATABASE_URL=base.set(database=name).render_as_string(hide_password=False),AUTH_CSRF_SECRET=uuid4().hex*2,AUTH_ALLOWED_ORIGINS=f'http://localhost:{frontend_port}',AUTH_COOKIE_SECURE='false')
        from alembic import command
        from alembic.config import Config
        command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
        from app.models import User,Session
        from app.services.accounts import hash_password
        from app.services.auth_sessions import create_session
        from seed_inventory import seed_inventory
        qa=create_engine(base.set(database=name),hide_parameters=True);sessions={}
        with qa.begin() as c:
            for username,role in [('ui4_admin','admin'),('ui4_steward','data_steward'),('ui4_owner','data_owner'),('ui4_other_owner','data_owner'),('ui4_viewer','viewer'),('ui4_manager','data_manager')]:
                uid=c.execute(insert(User).values(username=username,password_hash=hash_password(uuid4().hex),role=role).returning(User.id)).scalar_one();sessions[username]=create_session(c,uid)
        seeded=seed_inventory(name,'ui4_owner')
        config=out/'vite.config.mjs';config.write_text('import base from '+json.dumps((ROOT/'frontend/vite.config.ts').as_posix())+'; export default {...base,cacheDir:'+json.dumps((out/'vite-cache').as_posix())+',server:{...base.server,port:'+str(frontend_port)+',proxy:{"/api":"http://127.0.0.1:'+str(backend_port)+'"}}};',encoding='utf-8')
        jobs=[([str(ROOT/'backend/.venv/Scripts/python.exe'),'-m','uvicorn','app.main:app','--host','127.0.0.1','--port',str(backend_port)],ROOT/'backend',f'http://127.0.0.1:{backend_port}/api/health'),(['node',str(ROOT/'frontend/node_modules/vite/bin/vite.js'),'--config',str(config)],ROOT/'frontend',f'http://localhost:{frontend_port}/')]
        for index,(argv,cwd,url) in enumerate(jobs):
            with (out/f'server-{index}.log').open('w',encoding='utf-8') as f:processes.append(subprocess.Popen(argv,cwd=cwd,env=os.environ.copy(),stdout=f,stderr=f,creationflags=subprocess.CREATE_NO_WINDOW))
            for _ in range(70):
                try:
                    if urlopen(url,timeout=1).status==200:break
                except Exception:time.sleep(.2)
            else:raise RuntimeError('Server QA không khởi động được: '+url)
        cfg=dict(**seeded,origin=f'http://localhost:{frontend_port}',tokens={n:s['token'] for n,s in sessions.items()},output=str(out/'artifacts'))
        result=subprocess.run([args.playwright_python,'-X','utf8',str(ROOT/'frontend/verify-ui4.py'),'after'],cwd=ROOT,input=json.dumps(cfg),capture_output=True,text=True,encoding='utf-8')
        (out/'browser.stdout.log').write_text(result.stdout,encoding='utf-8');(out/'browser.stderr.log').write_text(result.stderr,encoding='utf-8');print(result.stdout);print(result.stderr);assert result.returncode==0,'Browser thất bại; xem '+str(out)
    finally:
        for process in reversed(processes):
            if process.poll() is None:
                subprocess.run(['taskkill','/PID',str(process.pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            try:process.wait(timeout=10)
            except subprocess.TimeoutExpired:process.kill();process.wait()
        if qa:qa.dispose()
        # Chỉ xóa database ngẫu nhiên do chính lần kiểm thử này tạo.
        assert name.startswith('webb_ui4_test_') and name!=base.database
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        unchanged=snapshot(live,before)==before
        (out/'preservation.json').write_text(json.dumps(dict(application_database_unchanged=unchanged,temporary_database_removed=True),indent=2),encoding='utf-8');assert unchanged
        print('Artifacts: '+str(out));print('Application unchanged; test database removed')

if __name__=='__main__':main()
