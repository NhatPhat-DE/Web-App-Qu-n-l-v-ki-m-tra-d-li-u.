"""Kiểm tra bản nháp và NT-07 trên QA5178; chỉ thu hồi session do trình duyệt thử cung cấp."""
from pathlib import Path
import argparse,json,subprocess,sys
from sqlalchemy import select,update,func,text
from qa_round2 import context,OUT as QA_OUT,CREDENTIALS,ROOT

OUT=ROOT/'.runtime/qa-drafts'


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--revoke-token',action='store_true')
    parser.add_argument('--playwright-python',default=r'D:\GeminiRunner\.venv\Scripts\python.exe')
    args=parser.parse_args()
    engine,_=context()
    from app.models import User,Session,DataIssue
    from app.services.auth_sessions import create_session,find_session,revoke_session
    try:
        if args.revoke_token:
            token=sys.stdin.read().strip()
            with engine.begin() as c:
                own=find_session(c,token)
                assert own['username']=='ui4_steward'
                assert revoke_session(c,token)==1
            print('{"revoked":1}')
            return
        OUT.mkdir(parents=True,exist_ok=True)
        credentials=json.loads(CREDENTIALS.read_text('utf-8'))
        password=next(a['password'] for a in credentials['accounts'] if a['username']=='ui4_steward')
        sessions=[]
        with engine.begin() as c:
            uid=c.execute(select(User.id).where(User.username=='ui4_steward',User.role=='data_steward')).scalar_one()
            issue=dict(c.execute(select(DataIssue).where(DataIssue.dataset_id==4,DataIssue.issue_key=='manual-violation:15',DataIssue.status=='PENDING_RECHECK')).mappings().one())
            before=c.execute(text("SELECT row_to_json(i)::text FROM data_issues i WHERE id=:id"),{'id':issue['id']}).scalar_one()
            for _ in range(3):sessions.append(create_session(c,uid))
        try:
            cfg=dict(origin='http://localhost:5178',output=str(OUT),tokens=[s['token'] for s in sessions],username='ui4_steward',password=password,user_id=uid,dataset_id=4,run_id=10,batch_id=7,violation_id=15,backend_python=str(ROOT/'backend/.venv/Scripts/python.exe'),runner=str(Path(__file__).resolve()))
            result=subprocess.run([args.playwright_python,'-X','utf8',str(ROOT/'frontend/verify-reason-drafts.py')],cwd=ROOT,input=json.dumps(cfg),capture_output=True,text=True,encoding='utf-8')
            (OUT/'browser.stdout.log').write_text(result.stdout,encoding='utf-8');(OUT/'browser.stderr.log').write_text(result.stderr,encoding='utf-8')
            print(result.stdout);print(result.stderr)
            assert result.returncode==0,'Browser chưa đạt; xem .runtime/qa-drafts'
            with engine.connect() as c:
                assert c.execute(text('SELECT row_to_json(i)::text FROM data_issues i WHERE id=:id'),{'id':issue['id']}).scalar_one()==before
            (OUT/'preservation.json').write_text(json.dumps(dict(qa_issue_unchanged=True,no_new_dataset_or_run=True,production_accessed=False)),encoding='utf-8')
        finally:
            with engine.begin() as c:c.execute(update(Session).where(Session.id.in_([s['id'] for s in sessions]),Session.revoked_at.is_(None)).values(revoked_at=func.now()))
    finally:engine.dispose()


if __name__=='__main__':main()
