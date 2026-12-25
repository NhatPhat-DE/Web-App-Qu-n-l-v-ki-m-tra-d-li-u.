"""T05B inclusive calendar oracle, full API/persistence/export and migration safety."""
from pathlib import Path
import io,json,zipfile
import pytest
from sqlalchemy import text
from alembic import command
from alembic.config import Config
from app.services.reporting_period import period_bounds
from app.services.quality_engine import check_quality,QualityInputError,ENGINE_VERSION,engine_version_for
from test_t04_governance import scope,dataset,batch,upload,content,fingerprint
from test_sessions_csrf import settings


def rule(fmt='YYYY-MM-DD'):return {'rule_id':1,'rule_type':'date_in_period','columns':['d'],'config':{'format':fmt}}

@pytest.mark.parametrize('period,start,end',[
 ('2028-02','2028-02-01','2028-02-29'),('2027-02','2027-02-01','2027-02-28'),
 ('2000-02','2000-02-01','2000-02-29'),('1900-02','1900-02-01','1900-02-28'),
 ('2026-W53','2026-12-28','2027-01-03'),('2020-W53','2020-12-28','2021-01-03'),
 ('2027-W01','2027-01-04','2027-01-10'),('2028-Q1','2028-01-01','2028-03-31'),
 ('2028-Q4','2028-10-01','2028-12-31'),('9999-12','9999-12-01','9999-12-31')])
def test_independent_calendar_endpoints(period,start,end):
 a,b=period_bounds(period);assert (a.isoformat(),b.isoformat())==(start,end)
 assert check_quality(['d'],[[start],[end]],[rule()],period_label=period)['errors']==[]

@pytest.mark.parametrize('period,inside,outside',[
 ('2028-02',['2028-02-01','2028-02-29'],['2028-01-31','2028-03-01']),
 ('2026-W53',['2026-12-28','2027-01-03'],['2026-12-27','2027-01-04']),
 ('2028-Q1',['2028-01-01','2028-03-31'],['2027-12-31','2028-04-01']),
 ('2028-Q4',['2028-10-01','2028-12-31'],['2028-09-30','2029-01-01'])])
def test_both_boundaries_and_neighbors(period,inside,outside):
 result=check_quality(['d'],[[v] for v in inside+outside],[rule()],period_label=period)
 assert [(e['row_number'],e['code']) for e in result['errors']]==[(3,'DATE_OUTSIDE_REPORTING_PERIOD'),(4,'DATE_OUTSIDE_REPORTING_PERIOD')]
 assert all(period in e['message'] for e in result['errors'])


def test_format_invalid_date_and_outside_are_different():
 rows=[['2028-02-29'],['2028-03-01'],['2028-02-30'],['29/02/2028'],[''],[' 	']]
 result=check_quality(['d'],rows,[rule()],period_label='2028-02')
 assert [(e['row_number'],e['code']) for e in result['errors']]==[(2,'DATE_OUTSIDE_REPORTING_PERIOD'),(3,'DATE_VALUE_INVALID'),(4,'DATE_FORMAT_MISMATCH')]

@pytest.mark.parametrize('fmt,value',[('DD/MM/YYYY','29/02/2028'),('MM/DD/YYYY','02/29/2028')])
def test_explicit_format_selection(fmt,value):assert check_quality(['d'],[[value]],[rule(fmt)],period_label='2028-02')['errors']==[]

@pytest.mark.parametrize('period',[None,'','2028','2026-W54','2025-W53','2028-13','9999-W52'])
def test_bad_or_unrepresentable_context_rejected(period):
 with pytest.raises(QualityInputError) as exc:check_quality(['d'],[['2028-02-29']],[rule()],period_label=period)
 assert exc.value.code=='INVALID_REPORTING_PERIOD'

@pytest.mark.parametrize('config',[{}, {'format':'iso'},{'format':'YYYY-MM-DD','min':'2000-01-01','max':'2100-01-01'}])
def test_no_manual_bounds_or_implicit_format(config):
 r=rule();r['config']=config
 with pytest.raises(QualityInputError):check_quality(['d'],[['2028-02-29']],[r],period_label='2028-02')


def test_opt_in_only_and_old_version_compatibility():
 old={'rule_id':1,'rule_type':'date_format','columns':['d'],'config':{'format':'YYYY-MM-DD'}}
 assert check_quality(['d'],[['2000-01-01']],[old],period_label='2028-02')['errors']==[]
 assert engine_version_for([old])==ENGINE_VERSION=='quality-v6'
 assert engine_version_for([rule()])=='quality-v6+period-v1'


def test_api_snapshot_export_permissions_and_guarded_migration(scope):
 s=scope;S,A=s['clients']['steward'],s['clients']['a'];ds=dataset(s);bid=batch(s,ds,period='2027-01').json()['id']
 cfg=Config(str(Path(__file__).resolve().parents[1]/'alembic.ini'))
 old=fingerprint(s['engine']);command.downgrade(cfg,'0022');command.upgrade(cfg,'0023');assert fingerprint(s['engine'])==old
 payload={'name':'Ngày kiểm kê thuộc kỳ','rule_type':'date_in_period','columns':['ngay_kiem_ke'],'config':{'format':'YYYY-MM-DD'}}
 assert A.post(f'/api/datasets/{ds}/batches/{bid}/rules',json=payload).status_code==403
 r=S.post(f'/api/datasets/{ds}/batches/{bid}/rules',json=payload);assert r.status_code==201,r.text
 v=upload(A,ds,bid,content().replace(b'2027-01-31',b'2027-02-01',1));assert v.status_code==201,v.text
 run=A.post(f"/api/datasets/{ds}/versions/{v.json()['version_id']}/runs");assert run.status_code==201,run.text;rid=run.json()['run_id'];assert run.json()['violation_count']==1
 detail=A.get(f'/api/datasets/{ds}/runs/{rid}').json();assert not detail['rules_changed'];assert detail['export_context_snapshot']['rule_context']=={'period_label':'2027-01','start':'2027-01-01','end':'2027-01-31','source':'batch_at_run_start'}
 violations=A.get(f'/api/datasets/{ds}/runs/{rid}/violations').json()['items'];assert violations[0]['error_code']=='DATE_OUTSIDE_REPORTING_PERIOD'
 report=A.get(f'/api/datasets/{ds}/runs/{rid}/report');assert report.status_code==200 and report.json()['rule_context']['period_label']=='2027-01'
 excel=A.get(f'/api/datasets/{ds}/runs/{rid}/report.xlsx');assert excel.status_code==200,excel.text[:200]
 with zipfile.ZipFile(io.BytesIO(excel.content)) as z:assert z.testzip() is None
 assert A.get(f'/api/datasets/{ds}/quality-trend').status_code==200
 compare=A.get(f'/api/datasets/{ds}/run-comparison?a_run_id={rid}&b_run_id={rid}');assert compare.status_code==200 and compare.json()['comparable']
 stable=fingerprint(s['engine'])
 with pytest.raises(RuntimeError,match='0023 blocked'):command.downgrade(cfg,'0022')
 assert fingerprint(s['engine'])==stable
