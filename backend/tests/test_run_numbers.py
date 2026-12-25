from historical_fixtures import historical_catalog
from governed_fixtures import lifecycle_request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
import sys
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from authenticated_client import TestClient
from app.main import app
from app.services.quality_execution import execute_run,RunError
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from nv01_migrate import snapshot

def post(c,url,**kw):
    url,kw=lifecycle_request(c,url,kw)
    r=c.post(url,**kw);assert r.status_code in (200,201),r.text
    return r.json()

def setup(c):
    store=post(c,'/api/branches',json={'code':'TEST','name':'Chi nhánh kiểm thử'})
    ds=post(c,'/api/datasets',json={'name':'Số lần kiểm tra','data_classification':'TEST'})['id']
    def batch(name):
        b=post(c,f'/api/datasets/{ds}/batches',json={'name':name,'store_id':store['id'],'copy_template_rules':False})['id']
        v=post(c,f'/api/datasets/{ds}/batches/{b}/versions/import',files={'file':('records.csv',b'code\nA\nB')})['version_id']
        post(c,f'/api/datasets/{ds}/batches/{b}/rules',json=dict(name='Mã bắt buộc',rule_type='required',columns=['code'],config={},is_active=True))
        return b,v
    return ds,batch('Tiếp nhận A'),batch('Tiếp nhận B')

def test_numbers_survive_delete_failed_run_and_concurrent_requests(isolated_database):
    with TestClient(app) as c:
        ds,(b,v),(other,ov)=setup(c)
        r1=execute_run(ds,v);r2=execute_run(ds,v)
        assert [r1['batch_run_number'],r2['batch_run_number']]==[1,2]
        assert execute_run(ds,ov)['batch_run_number']==1
        with patch('app.services.quality_execution.check_quality',side_effect=RuntimeError('forced')):
            with pytest.raises(RunError) as failed:execute_run(ds,v)
        failed_id=failed.value.run_id
        with isolated_database.begin() as db:
            assert db.execute(text('SELECT batch_run_number FROM quality_runs WHERE id=:id'),{'id':failed_id}).scalar_one()==3
            db.execute(text('DELETE FROM quality_runs WHERE id=:id'),{'id':failed_id})
        # Highest allocated number is gone; it must never be reused.
        assert execute_run(ds,v)['batch_run_number']==4
        with ThreadPoolExecutor(max_workers=6) as pool:
            numbers=sorted(r['batch_run_number'] for r in pool.map(lambda _:execute_run(ds,v),range(6)))
        assert numbers==list(range(5,11))
        with pytest.raises(IntegrityError),isolated_database.begin() as db:
            db.execute(text('UPDATE quality_runs SET batch_run_number=50 WHERE id=:id'),{'id':r1['run_id']})
        with pytest.raises(IntegrityError),isolated_database.begin() as db:
            db.execute(text('UPDATE data_batches SET next_run_number=1 WHERE id=:id'),{'id':b})
        # Version numbers and run ordinals are independent.
        second=post(c,f'/api/datasets/{ds}/batches/{b}/versions/import',files={'file':('second.csv',b'code\nC\nD')})['version_id']
        result=execute_run(ds,second);assert result['batch_run_number']==11
        again=execute_run(ds,second);assert again['batch_run_number']==12
        detail=c.get(f'/api/datasets/{ds}/runs/{again["run_id"]}').json()
        assert detail['version_number']==2 and detail['batch_run_number']==12
        listed=c.get(f'/api/datasets/{ds}/runs?batch_id={b}&page_size=100').json()['items']
        assert sorted(r['batch_run_number'] for r in listed)==[1,2,*range(4,13)]
        for suffix in ['error-export-context','report']:
            data=c.get(f'/api/datasets/{ds}/runs/{again["run_id"]}/{suffix}').json()
            assert (data['batch_run_number'] if suffix=='error-export-context' else data['run']['batch_run_number'])==12
        from xlsx_reader import read_xlsx
        xlsx=c.get(f'/api/datasets/{ds}/runs/{again["run_id"]}/report.xlsx');assert xlsx.status_code==200,xlsx.text
        rows=[row for sheet in read_xlsx(xlsx.content).values() for row in sheet['rows']]
        assert ['Lần kiểm tra','12'] in rows
        assert ['Mã hệ thống lần kiểm tra',str(again['run_id'])] in rows
        filtered=c.get(f'/api/datasets/{ds}/runs?version_id={second}&page_size=100').json()['items']
        assert [r['batch_run_number'] for r in filtered]==[12,11]
        comparison=c.get(f'/api/datasets/{ds}/run-comparison?a_run_id={r1["run_id"]}&b_run_id={again["run_id"]}').json()
        assert [comparison['a']['batch_run_number'],comparison['b']['batch_run_number']]==[1,12]
        with isolated_database.begin() as db:db.execute(text('DELETE FROM quality_runs WHERE id=:id'),{'id':again['run_id']})
        assert execute_run(ds,second)['batch_run_number']==13
        remaining=c.get(f'/api/datasets/{ds}/runs?version_id={second}&page_size=100').json()['items']
        assert [r['batch_run_number'] for r in remaining]==[13,11]

def test_migration_backfills_by_creation_time_then_id_without_changing_old_cells(isolated_database):
    cfg=Config(str(ROOT/'backend/alembic.ini'))
    command.downgrade(cfg,'0015')  # Build rows before run-number/governance migrations.
    ds,scopes=historical_catalog(isolated_database,batches=2,populated_runs=False)
    (b,v),(other,ov)=scopes
    with isolated_database.begin() as db:
        for identifier,version,created in [(500,v,'2026-01-02'),(300,v,'2026-01-02'),(200,v,'2026-01-01'),(600,ov,'2026-01-02')]:
            db.execute(text("INSERT INTO quality_runs(id,dataset_version_id,status,engine_version,rule_snapshot,started_at) VALUES(:id,:version,'running','backfill','[]',CAST(:date AS timestamptz))"),{'id':identifier,'version':version,'date':created})
    before=snapshot(isolated_database)
    command.upgrade(cfg,'0016')
    assert snapshot(isolated_database,before)==before
    with isolated_database.connect() as db:
        assigned=dict(db.execute(text('SELECT id,batch_run_number FROM quality_runs')).all())
        assert assigned=={200:1,300:2,500:3,600:1}
        assert db.execute(text('SELECT next_run_number FROM data_batches WHERE id=:id'),{'id':b}).scalar_one()==4
