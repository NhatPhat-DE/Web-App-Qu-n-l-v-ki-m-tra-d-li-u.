from migration_steps import run_step
"""0020 preservation and round trip on a disposable DB, never operational QA."""
import hashlib
from pathlib import Path
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from test_reporting_period_scope import scope, create
from test_admin_users import setup, client_for
from test_sessions_csrf import settings


def fingerprint(engine):
    result={}
    with engine.connect() as c:
        for table in c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'alembic_version' ORDER BY tablename")).scalars():
            rows=c.execute(text(f"SELECT (to_jsonb(t)-'scope_status')::text AS row FROM {table} t ORDER BY row")).scalars()
            h=hashlib.sha256();n=0
            for row in rows:h.update(row.encode()+b'\n');n+=1
            result[table]=(n,h.hexdigest())
    return result


def test_preservation_legacy_quarantine_and_round_trip(scope):
    engine,client,ds,stores=scope
    batches=[create(client,ds,stores[0],period).json()['id'] for period in ['2026-12','2027-01','2027-Q1']]
    version=client.post(f'/api/datasets/{ds}/batches/{batches[0]}/versions/import',files={'file':('v1.csv',b'code,qty\nA,-1')}).json()['version_id']
    assert client.post(f'/api/datasets/{ds}/batches/{batches[0]}/rules',json={'name':'Range','rule_type':'numeric_range','columns':['qty'],'config':{'min':'0','max':'10000'},'is_active':True}).status_code==201
    run=client.post(f'/api/datasets/{ds}/versions/{version}/runs',json={}).json()['run_id']
    with engine.connect() as c:
        violation=c.execute(text('SELECT id FROM quality_violations WHERE run_id=:run'),{'run':run}).scalar_one()
    assert client.post(f'/api/datasets/{ds}/runs/{run}/violations/{violation}/handling/claim').status_code==201
    cfg=Config(str(Path(__file__).resolve().parents[1]/'alembic.ini'))
    run_step(engine,'0020','downgrade')
    with engine.begin() as c:
        c.execute(text("UPDATE data_batches SET period_label='Tháng 12/2026' WHERE id=:id"),{'id':batches[0]})
        c.execute(text("UPDATE data_batches SET period_label='12/2026' WHERE id=:id"),{'id':batches[1]})
        c.execute(text('UPDATE data_batches SET period_label=NULL WHERE id=:id'),{'id':batches[2]})
    before=fingerprint(engine)
    run_step(engine,'0020','upgrade')
    assert fingerprint(engine)==before
    with engine.connect() as c:
        assert set(c.execute(text('SELECT scope_status FROM data_batches')).scalars())=={'LEGACY_UNRECONCILED'}
        assert c.execute(text("SELECT count(*) FROM pg_trigger WHERE tgname='nv01_current_version'")).scalar_one()==1
        assert c.execute(text("SELECT count(*) FROM pg_indexes WHERE indexname='uq_dataset_versions_current'")).scalar_one()==1
    dashboard=client.get('/api/batch-dashboard?data_scope=TEST').json();assert dashboard['items']==[] and dashboard['total_rows']==0
    response=client.post(f'/api/datasets/{ds}/batches/{batches[0]}/versions/import',files={'file':('v2.csv',b'code,qty\nA,2')})
    assert response.status_code==409 and response.json()['error']['code']=='BATCH_RECONCILIATION_REQUIRED'
    assert client.get(f'/api/datasets/{ds}/versions/{version}/rows').status_code==200
    assert fingerprint(engine)==before
    run_step(engine,'0020','downgrade');assert fingerprint(engine)==before
    run_step(engine,'0020','upgrade');assert fingerprint(engine)==before
