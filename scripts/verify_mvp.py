"""Real CSV MVP browser flow in a disposable migrated database, never live fixtures."""
from pathlib import Path
from uuid import uuid4
import json,os,secrets,socket,subprocess,sys,time
from urllib.request import urlopen
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,text
from sqlalchemy.engine import make_url
from app.config import get_database_url
from nv01_migrate import snapshot

def port():
    with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]

def main():
    live_url=make_url(get_database_url());live=create_engine(live_url,hide_parameters=True);before=snapshot(live)
    name='webb_mvp_test_'+uuid4().hex;assert name!=live_url.database
    admin=create_engine(live_url,isolation_level='AUTOCOMMIT',hide_parameters=True)
    out=ROOT/'frontend/test-artifacts/mvp';out.mkdir(parents=True,exist_ok=True)
    process=None;test_engine=None
    try:
        with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{name}"'))
        test_url=live_url.set(database=name);backend_port,frontend_port=port(),port();assert backend_port!=frontend_port
        origin=f'http://127.0.0.1:{frontend_port}'
        os.environ.update(DATABASE_URL=test_url.render_as_string(hide_password=False),AUTH_ALLOWED_ORIGINS=origin,AUTH_CSRF_SECRET=secrets.token_hex(32),AUTH_COOKIE_SECURE='false')
        from alembic import command
        from alembic.config import Config
        command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
        from app.services.accounts import bootstrap_admin
        from app.services.auth_sessions import create_session
        from app.services.quality_rules import rule_connection
        identifier=bootstrap_admin('mvp_admin',secrets.token_urlsafe(24))
        with rule_connection() as c:token=create_session(c,identifier)['token']
        fixtures={n:(ROOT/f'qa_test_data/mvp/v{n}.csv').read_text(encoding='utf-8') for n in (1,2,3)}
        with (out/'backend.log').open('w',encoding='utf-8') as log:
            process=subprocess.Popen([sys.executable,'-m','uvicorn','app.main:app','--host','127.0.0.1','--port',str(backend_port)],cwd=ROOT/'backend',env=os.environ.copy(),stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
            for _ in range(100):
                try:
                    if urlopen(f'http://127.0.0.1:{backend_port}/api/health',timeout=1).status==200:break
                except Exception:time.sleep(.1)
            else:raise RuntimeError('Temporary backend not ready')
            source=(ROOT/'frontend/verify-bug03.mjs').read_text(encoding='utf-8')
            prefix=source[:source.index(' const dialogs=[];')].replace("path.resolve('test-artifacts/bug03')","path.resolve('test-artifacts/mvp')")
            start=prefix.index('async function click(');end=prefix.index('\n',start)
            prefix=prefix[:start]+'''async function click(text,scope='document'){await waitFor(`(()=>{const root=${scope};const e=root&&[...root.querySelectorAll('button,a')].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled);if(!e)return false;e.click();return true})()`);await pause(160)}'''+prefix[end:]
            suffix=source[source.rindex('}catch(error){'):].replace('fs.rmSync(profile,{recursive:true,force:true})',"assert.ok(path.resolve(profile).startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(profile).startsWith('bug03-browser-'));fs.rmSync(profile,{recursive:true,force:true})")
            result=subprocess.run(['node','--input-type=module','-e',prefix+(ROOT/'frontend/verify-mvp.body.js').read_text(encoding='utf-8')+suffix],cwd=ROOT/'frontend',input=json.dumps(dict(origin=origin,backendOrigin=f'http://127.0.0.1:{backend_port}',token=token,qa={'fixtures':fixtures})),text=True,encoding='utf-8')
            if result.returncode:raise RuntimeError('MVP browser failed; see test-artifacts/mvp')
        test_engine=create_engine(test_url,hide_parameters=True)
        with test_engine.connect() as c:
            proof=dict(runs=[dict(r) for r in c.execute(text('SELECT id,status,total_rows,error_row_count,violation_count FROM quality_runs ORDER BY id')).mappings()],versions=[dict(r) for r in c.execute(text('SELECT version_number,is_current,batch_id FROM dataset_versions ORDER BY id')).mappings()],retired={t:c.execute(text(f'SELECT count(*) FROM {t}')).scalar_one() for t in ['data_issues','workflow_reconciliations','dataset_identity_configs']})
        assert all(v==0 for v in proof['retired'].values())
        (out/'database-evidence.json').write_text(json.dumps(proof,indent=2),encoding='utf-8')
    finally:
        if process:process.terminate();process.wait(timeout=15)
        if test_engine:test_engine.dispose()
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{name}"'))
        after=snapshot(live)
        (out/'preservation.json').write_text(json.dumps(dict(application_database_unchanged=before==after,temporary_database_dropped=True),indent=2),encoding='utf-8')
        assert before==after,'Live DB changed'

if __name__=='__main__':main()
