"""T04 supplement: responsibility, immutable creator and audited transfer on disposable PostgreSQL."""
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from test_sessions_csrf import settings
from test_t04_governance import scope,dataset,batch,upload,rules,fingerprint


def second(s,active=True):
 with s['engine'].begin() as c:return c.execute(text("INSERT INTO users(username,password_hash,role,is_active) VALUES('t04_transfer_steward','disabled fixture','data_steward',:active) RETURNING id"),{'active':active}).scalar_one()


def test_creator_default_admin_selection_and_rejections(scope):
 s=scope;S,A=s['clients']['steward'],s['clients']['admin'];target=second(s)
 ds=dataset(s);value=S.get(f'/api/datasets/{ds}').json()
 assert value['created_by_user_id']==s['users']['steward']==value['catalog_manager_user_id'] and value['creator_source']=='recorded'
 assert A.post('/api/datasets',json={'name':'Admin no manager'}).status_code==422
 r=A.post('/api/datasets',json={'name':'Admin creates on behalf','catalog_manager_user_id':target,'data_classification':'TEST'});assert r.status_code==201,r.text
 detail=A.get(f"/api/datasets/{r.json()['id']}").json();assert detail['created_by_user_id']==s['users']['admin'] and detail['catalog_manager_user_id']==target
 assert S.post('/api/datasets',json={'name':'Steward cannot create for another','catalog_manager_user_id':target}).status_code==403
 for key in ['a','admin','viewer','locked']:
  assert A.post('/api/datasets',json={'name':'Invalid '+key,'catalog_manager_user_id':s['users'][key]}).status_code==422
 assert {p['id'] for p in A.get('/api/owners?kind=catalog_manager').json()}=={s['users']['steward'],target}
 assert A.patch(f'/api/datasets/{ds}',json={'created_by_user_id':s['users']['admin']}).status_code==422


def test_transfer_audit_preserves_dictionary_rules_batches_and_actual_actors(scope):
 s=scope;S,A=s['clients']['steward'],s['clients']['admin'];target=second(s);ds=dataset(s);bid=batch(s,ds).json()['id'];rules(s,ds,bid)
 v=upload(s['clients']['a'],ds,bid).json()['version_id'];assert S.post(f'/api/datasets/{ds}/versions/{v}/runs').status_code==201
 before=fingerprint(s['engine']);r=S.patch(f'/api/datasets/{ds}',json={'catalog_manager_user_id':target});assert r.status_code==200,r.text
 after=fingerprint(s['engine']);assert all(before[k]==after[k] for k in ['dataset_columns','quality_rules','data_batches','dataset_versions','dataset_rows','quality_runs','quality_violations','data_issues','issue_events','source_events','users'])
 detail=S.get(f'/api/datasets/{ds}').json();assert detail['created_by_user_id']==s['users']['steward'] and detail['catalog_manager_user_id']==target
 audit=S.get(f'/api/datasets/{ds}/governance-history').json()['items'];assert len(audit)==1 and audit[0]['user_id']==s['users']['steward'] and audit[0]['before_data']['catalog_manager_user_id']==s['users']['steward'] and audit[0]['after_data']['catalog_manager_user_id']==target and audit[0]['created_at']
 # A Steward who no longer manages the dataset cannot transfer it again.
 assert S.patch(f'/api/datasets/{ds}',json={'catalog_manager_user_id':s['users']['steward']}).status_code==403
 for key in ['a','viewer']:
  assert s['clients'][key].patch(f'/api/datasets/{ds}',json={'catalog_manager_user_id':s['users']['steward']}).status_code==403
 # Locking a departed Steward is allowed; Admin can transfer responsibility afterwards.
 assert A.patch(f'/api/admin/users/{target}',json={'is_active':False}).status_code==200
 assert A.patch(f'/api/datasets/{ds}',json={'catalog_manager_user_id':s['users']['steward']}).status_code==200
 assert A.patch(f'/api/datasets/{ds}',json={'catalog_manager_user_id':target}).status_code==422
 audit=A.get(f'/api/datasets/{ds}/governance-history').json()['items'];assert len(audit)==2 and audit[0]['user_id']==s['users']['admin'] and audit[0]['before_data']['catalog_manager_user_id']==target
 assert A.get(f'/api/datasets/{ds}').json()['created_by_user_id']==s['users']['steward']


def test_database_guards_and_legacy_owner_never_backfilled(scope):
 s=scope;ds=dataset(s)
 for sql,params,constraint in [
  ('UPDATE datasets SET created_by_user_id=:who WHERE id=:ds',{'who':s['users']['admin']},'ck_dataset_creator_immutable'),
  ('UPDATE datasets SET catalog_manager_user_id=:who WHERE id=:ds',{'who':s['users']['a']},'ck_dataset_manager_steward'),
  ('UPDATE datasets SET catalog_manager_user_id=NULL WHERE id=:ds',{},'ck_dataset_manager_steward')]:
  with pytest.raises(IntegrityError) as exc:
   with s['engine'].begin() as c:c.execute(text(sql),{'ds':ds,**params})
  assert exc.value.orig.diag.constraint_name==constraint
 with s['engine'].begin() as c:
  old=c.execute(text("INSERT INTO datasets(name,owner_user_id,data_classification) VALUES('Legacy unknown creator',:owner,'TEST') RETURNING id"),{'owner':s['users']['a']}).scalar_one()
 detail=s['clients']['admin'].get(f'/api/datasets/{old}').json();assert detail['created_by_user_id'] is None and detail['catalog_manager_user_id'] is None and detail['creator_source']=='not_recorded'
 assert s['clients']['a'].get(f'/api/datasets/{old}').status_code==403
 with s['engine'].connect() as c:assert c.execute(text('SELECT role FROM users WHERE id=:id'),{'id':s['users']['a']}).scalar_one()=='data_owner'
