"""Read-only browser checks of original QA and persistent independent acceptance DB."""
from pathlib import Path
import json,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,select,delete
from sqlalchemy.engine import make_url
from app.config import get_database_url
from app.models import User,Session
from app.services.auth_sessions import create_session
from nv01_migrate import snapshot

def main():
    mode=sys.argv[1];assert mode in ('existing','acceptance')
    app_url=make_url(get_database_url());live=create_engine(app_url,hide_parameters=True);before=snapshot(live)
    manifest=json.loads((ROOT/'.runtime/run-number-qa/manifest.json').read_text(encoding='utf-8'))
    target=create_engine(app_url if mode=='existing' else app_url.set(database=manifest['database']),hide_parameters=True)
    target_before=snapshot(target)
    origin='http://127.0.0.1:5173' if mode=='existing' else manifest['origin']
    with target.begin() as c:
        user=c.execute(select(User.id).where(User.username==('admin' if mode=='existing' else 'nghiem_thu'),User.is_active.is_(True))).scalar_one()
        session=create_session(c,user)
    out=ROOT/'frontend/test-artifacts'/('run-number-'+mode);out.mkdir(parents=True,exist_ok=True)
    try:
        source=(ROOT/'frontend/verify-demo-ui-local.mjs').read_text(encoding='utf-8')
        prefix=source[:source.index(" if(phase.startsWith('result-record-')){")]
        prefix=prefix.replace("assert.equal(origin,'http://127.0.0.1:5173','Read-only local QA verification')","assert.ok(['http://127.0.0.1:5173','http://localhost:5176'].includes(origin))")
        prefix=prefix.replace("path.resolve('test-artifacts/demo-ui-'+phase)","path.resolve('test-artifacts/run-number-'+phase)")
        suffix=source[source.rindex('}catch(error){'):]
        result=subprocess.run(['node','--input-type=module','-e',prefix+(ROOT/'frontend/verify-run-numbers.body.js').read_text(encoding='utf-8')+suffix],cwd=ROOT/'frontend',input=json.dumps(dict(origin=origin,backendOrigin='unused',token=session['token'],qa=manifest,phase=mode)),text=True,encoding='utf-8')
        if result.returncode:raise RuntimeError('Browser failed: '+str(out))
    finally:
        with target.begin() as c:c.execute(delete(Session).where(Session.id==session['id'],Session.user_id==user))
        proof=dict(application_database_unchanged=snapshot(live)==before,target_rows_unchanged=snapshot(target)==target_before,own_session_removed=True)
        (out/'preservation.json').write_text(json.dumps(proof,indent=2),encoding='utf-8')
        assert proof['application_database_unchanged'] and proof['target_rows_unchanged']

if __name__=='__main__':main()
