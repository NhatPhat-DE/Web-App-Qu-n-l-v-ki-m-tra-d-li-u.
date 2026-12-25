"""T07 immutable results and aggregate-only comparisons, no cross-version matching."""
import csv,io,json
from sqlalchemy import text
from test_t04_governance import scope,dataset,batch,FIELDS,COLUMNS
from test_sessions_csrf import settings


def csv_data(rows):
 out=io.StringIO(newline='');w=csv.writer(out,lineterminator='\r\n');w.writerow(FIELDS);w.writerows(rows);return ('\ufeff'+out.getvalue()).encode()

def graph(s):
 ds=dataset(s);bid=batch(s,ds).json()['id'];S=s['clients']['steward'];ids=[]
 for payload in [dict(name='Nonnegative quantity',rule_type='numeric_range',columns=['so_luong_ton'],config={'min':'0','max':'1000'}),dict(name='Allowed unit',rule_type='allowed_values',columns=['don_vi_tinh'],config={'values':['kg','lít']})]:
  r=S.post(f'/api/datasets/{ds}/batches/{bid}/rules',json=payload);assert r.status_code==201,r.text;ids.append(r.json()['id'])
 rows=[[f'NL{i:03}','Cà phê Robusta','kg','10','2027-01-31'] for i in range(1,13)];return ds,bid,ids,rows

def save_run(s,ds,bid,key,rows):
 A=s['clients']['a'];v=A.post(f'/api/datasets/{ds}/batches/{bid}/versions/import',files={'file':(key+'.csv',csv_data(rows))});assert v.status_code==201,v.text;r=A.post(f"/api/datasets/{ds}/versions/{v.json()['version_id']}/runs");assert r.status_code==201,r.text;return v.json()['version_id'],r.json()['run_id'],r.json()

def comparison(s,ds,a,b):return s['clients']['a'].get(f'/api/datasets/{ds}/run-comparison?a_run_id={a}&b_run_id={b}')


def test_partial_then_full_fix_preserves_original_run_and_rows(scope):
 s=scope;ds,bid,ids,base=graph(s);a=[r[:] for r in base];a[0][3]='-1';a[1][2]='cốc';b=[r[:] for r in a];b[0][3]='10'
 v1,r1,x1=save_run(s,ds,bid,'v1',a);old=s['clients']['a'].get(f'/api/datasets/{ds}/runs/{r1}/report').json();v2,r2,x2=save_run(s,ds,bid,'v2',b);v3,r3,x3=save_run(s,ds,bid,'v3',base);assert [x['violation_count'] for x in [x1,x2,x3]]==[2,1,0]
 result=comparison(s,ds,r1,r3);assert result.status_code==200 and result.json()['comparable'] and result.json()['delta']['violation_count']==-2
 after=s['clients']['a'].get(f'/api/datasets/{ds}/runs/{r1}/report').json();assert {k:v for k,v in old.items() if k!='exported_at'}=={k:v for k,v in after.items() if k!='exported_at'}
 with s['engine'].connect() as c:
  assert c.execute(text('SELECT values FROM dataset_rows WHERE version_id=:id ORDER BY row_number'),{'id':v1}).scalars().all()==a
  assert c.execute(text('SELECT count(*) FROM dataset_versions WHERE batch_id=:id AND is_current'),{'id':bid}).scalar_one()==1


def test_same_count_different_errors_and_row_reorder_do_not_infer_resolution(scope):
 s=scope;ds,bid,ids,base=graph(s);a=[r[:] for r in base];a[1][3]='-1';a[2][2]='cốc';b=[r[:] for r in base];b[4][3]='-1';b[5][2]='cốc'
 _,r1,_=save_run(s,ds,bid,'sameA',a);_,r2,_=save_run(s,ds,bid,'sameB',b);_,r3,_=save_run(s,ds,bid,'reordered',list(reversed(b)))
 for x,y in [(r1,r2),(r2,r3)]:
  response=comparison(s,ds,x,y);assert response.status_code==200;result=response.json();assert result['comparable'] and result['delta']['violation_count']==0
  assert not any(k in result for k in ['resolved_issues','fixed_records','matched_records'])
 errors=s['clients']['a'].get(f'/api/datasets/{ds}/runs/{r3}/violations').json()['items'];assert {(e['row_number'],tuple(e['columns'])) for e in errors}=={(8,('so_luong_ton',)),(7,('don_vi_tinh',))}


def test_rule_changes_reduce_counts_without_data_correction_and_block_delta(scope):
 s=scope;ds,bid,ids,base=graph(s);base[0][3]='-1';v,r1,first=save_run(s,ds,bid,'unchanged',base);assert first['violation_count']==1
 S=s['clients']['steward'];assert S.patch(f'/api/datasets/{ds}/batches/{bid}/rules/{ids[0]}',json={'is_active':False}).status_code==200
 r=S.post(f'/api/datasets/{ds}/versions/{v}/runs');assert r.status_code==201 and r.json()['violation_count']==0
 result=comparison(s,ds,r1,r.json()['run_id']).json();assert not result['comparable'] and result['delta'] is None and 'RULE_SET_FINGERPRINT_DIFFERENT' in result['non_comparable_reasons']
 before=S.get(f'/api/datasets/{ds}/runs/{r1}').json();assert before['violation_count']==1 and len(before['rule_snapshot'])==2
 assert S.patch(f'/api/datasets/{ds}/batches/{bid}/rules/{ids[0]}',json={'is_active':True,'config':{'min':'-10','max':'1000'}}).status_code==200
 changed=S.post(f'/api/datasets/{ds}/versions/{v}/runs');assert changed.status_code==201 and changed.json()['violation_count']==0
 assert not comparison(s,ds,r1,changed.json()['run_id']).json()['comparable']
 assert S.get(f'/api/datasets/{ds}/runs/{r1}').json()['rule_snapshot']==before['rule_snapshot']
