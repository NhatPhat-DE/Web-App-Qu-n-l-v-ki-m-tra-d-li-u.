"""Two-session race and account-session revocation over isolated real HTTP."""
import os,json,subprocess,sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import pytest
from sqlalchemy import select,func
from app.models import DataIssue,IssueEvent,QualityViolation
from isolated_http_fixtures import isolated_http


@pytest.mark.skipif(os.environ.get('QA1_API')!='1',reason='Enable QA1_API=1 for disposable local HTTP integration')
def test_two_sessions_claim_same_qa_error(isolated_http):
    h=isolated_http;x=h.case('two-independent-owner-sessions');a=h.login('owner');b=h.login('owner');barrier=Barrier(2)
    try:
        assert a.cookies.get('datalens_session')!=b.cookies.get('datalens_session')
        def claim(client):barrier.wait(timeout=10);return client.post(x['handling']+'/claim')
        with ThreadPoolExecutor(max_workers=2) as pool:responses=list(pool.map(claim,[a,b]))
        assert sorted(r.status_code for r in responses)==[201,409]
        with h.engine.connect() as c:
            issues=c.execute(select(DataIssue.id).where(DataIssue.origin_run_id==x['run'])).scalars().all();assert len(issues)==1
            claims=c.execute(select(func.count()).select_from(IssueEvent).where(IssueEvent.issue_id==issues[0],IssueEvent.action=='MANUAL_CLAIM')).scalar_one();assert claims==1
            total=c.execute(select(func.count()).select_from(QualityViolation).where(QualityViolation.run_id==x['run'])).scalar_one()
        for client in [a,b]:
            rows=client.get(f'/api/datasets/{h.dataset}/runs/{x["run"]}/handling').json()['items'];assert len(rows)==1;assert total-len(rows)>=2
        h.emit('optin_qa1_race',{'statuses':sorted(r.status_code for r in responses),'one_issue':True,'one_claim_event':True,'two_distinct_sessions':True,'remaining_open':total-len(issues),'database':h.url.database})
    finally:a.close();b.close()


@pytest.mark.skipif(os.environ.get('QA1_API')!='1',reason='Enable QA1_API=1 for disposable local HTTP integration')
def test_revoke_qa_account_session_only(isolated_http):
    h=isolated_http;owner=h.login('owner');viewer=h.login('viewer')
    try:
        assert owner.get('/api/datasets').status_code==viewer.get('/api/datasets').status_code==200
        cookie=next(c for c in owner.cookies.jar if c.name=='datalens_session');assert cookie.has_nonstandard_attr('HttpOnly') and cookie.path=='/api'
        env=os.environ.copy();env['DATABASE_URL']=h.url.render_as_string(hide_password=False)
        cmd=[sys.executable,'-X','utf8','-B',str(Path(__file__).with_name('isolated_http_fixtures.py')),'--revoke','http_owner'];r=subprocess.run(cmd,cwd=Path(__file__).parents[1],env=env,capture_output=True,text=True,encoding='utf-8');assert r.returncode==0,r.stderr;revoked=json.loads(r.stdout);assert revoked['database']==h.url.database and revoked['sessions_revoked']>=1
        assert owner.get('/api/datasets').status_code==401
        assert viewer.get('/api/datasets').status_code==200
        renewed=h.login('owner')
        try:assert renewed.get('/api/datasets').status_code==200
        finally:renewed.close()
        h.emit('optin_qa1_revoke',{'database':h.url.database,'sessions_revoked':revoked['sessions_revoked'],'owner_old_session':401,'viewer_unaffected':200,'owner_login_again':200,'httponly':True,'cookie_path':'/api'})
    finally:owner.close();viewer.close()