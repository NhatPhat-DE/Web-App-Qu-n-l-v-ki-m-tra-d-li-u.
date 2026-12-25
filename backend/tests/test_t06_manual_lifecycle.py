"""T06 manual transitions and concurrent claims on disposable PostgreSQL only."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import pytest
from sqlalchemy import text
from test_t04_governance import scope,dataset,batch,upload,rules,content
from test_sessions_csrf import settings


def setup_issue(s):
 ds=dataset(s);bid=batch(s,ds).json()['id'];rules(s,ds,bid);v=upload(s['clients']['a'],ds,bid,content('-1')).json()['version_id'];rid=s['clients']['a'].post(f'/api/datasets/{ds}/versions/{v}/runs').json()['run_id']
 with s['engine'].connect() as c:violation=c.execute(text('SELECT id FROM quality_violations WHERE run_id=:run ORDER BY id LIMIT 1'),{'run':rid}).scalar_one()
 return ds,bid,rid,violation

@pytest.mark.parametrize('replacement',['-2','10'])
def test_pending_not_automatically_resolved_by_new_version(scope,replacement):
 s=scope;ds,bid,rid,vid=setup_issue(s);A,S=s['clients']['a'],s['clients']['steward'];path=f'/api/datasets/{ds}/runs/{rid}/violations/{vid}/handling';assert A.get(f'/api/datasets/{ds}/runs/{rid}/handling').json()['items']==[]
 claim=A.post(path+'/claim');assert claim.status_code==201;assert claim.json()['status']=='IN_PROGRESS'
 for key in ['b','viewer']:assert s['clients'][key].post(path+'/claim').status_code==403
 assert A.patch(path+'/status',json={'status':'RESOLVED','expected_revision':1,'note':'Owner tries closing'}).status_code==403
 assert A.patch(path+'/status',json={'status':'IN_PROGRESS','expected_revision':1,'note':'Owner tries returning'}).status_code==403
 pending=A.patch(path+'/status',json={'status':'PENDING_RECHECK','expected_revision':1});assert pending.status_code==200
 second=upload(A,ds,bid,content(replacement)).json()['version_id'];run=A.post(f'/api/datasets/{ds}/versions/{second}/runs');assert run.status_code==201
 assert run.json()['violation_count']==(12 if replacement=='-2' else 0)
 state=A.get(f'/api/datasets/{ds}/runs/{rid}/handling').json()['items'][0];assert state['status']=='PENDING_RECHECK' and state['assignee_id']==s['users']['a']
 assert S.patch(f'/api/datasets/{ds}/batches/{bid}',json={'assigned_owner_user_id':s['users']['b']}).status_code==409
 assert S.patch(path+'/status',json={'status':'RESOLVED','expected_revision':2,'note':''}).status_code==422
 returned=S.patch(path+'/status',json={'status':'IN_PROGRESS','expected_revision':2,'note':'Data checked; request correction'});assert returned.status_code==200
 assert A.patch(path+'/status',json={'status':'PENDING_RECHECK','expected_revision':2}).status_code==409
 again=A.patch(path+'/status',json={'status':'PENDING_RECHECK','expected_revision':3});assert again.status_code==200
 resolved=S.patch(path+'/status',json={'status':'RESOLVED','expected_revision':4,'note':'Manual verification completed with an explicit reason'});assert resolved.status_code==200
 events=resolved.json()['events'];assert [e['to_status'] for e in events]==['IN_PROGRESS','PENDING_RECHECK','IN_PROGRESS','PENDING_RECHECK','RESOLVED'];assert events[0]['from_status']=='OPEN'
 assert [e['actor_id'] for e in events]==[s['users']['a'],s['users']['a'],s['users']['steward'],s['users']['a'],s['users']['steward']]
 assert A.patch(path+'/status',json={'status':'PENDING_RECHECK','expected_revision':5}).status_code==409
 # This test validates the existing manual-verification policy; it does not add an automatic clean-run gate.


def test_two_authorized_accounts_claim_exactly_once(scope):
 s=scope;ds,bid,rid,vid=setup_issue(s);path=f'/api/datasets/{ds}/runs/{rid}/violations/{vid}/handling/claim';barrier=Barrier(2)
 def send(key):barrier.wait(timeout=5);return s['clients'][key].post(path)
 with ThreadPoolExecutor(2) as pool:
  a=pool.submit(send,'a');b=pool.submit(send,'steward');responses=[a.result(timeout=20),b.result(timeout=20)]
 assert sorted(r.status_code for r in responses)==[201,409]
 rejected=next(r for r in responses if r.status_code==409);assert rejected.json()['error']['code']=='ALREADY_CLAIMED'
 with s['engine'].connect() as c:
  assert c.execute(text('SELECT count(*) FROM data_issues WHERE origin_run_id=:run'),{'run':rid}).scalar_one()==1
  assert c.execute(text("SELECT count(*) FROM issue_events WHERE action='MANUAL_CLAIM'")).scalar_one()==1
