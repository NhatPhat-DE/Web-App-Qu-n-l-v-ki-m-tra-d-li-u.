"""Round-trip and precondition tests run only in disposable PostgreSQL databases."""
from pathlib import Path
import hashlib
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from test_admin_users import setup, client_for
from test_sessions_csrf import settings
from migration_steps import run_step
from test_admin_users import add
from app.models import QualityViolation


def config():
    return Config(str(Path(__file__).resolve().parents[1] / 'alembic.ini'))


def fingerprint(engine):
    result = {}
    with engine.connect() as c:
        tables = c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'alembic_version' ORDER BY tablename")).scalars().all()
        for table in tables:
            rows = c.execute(text(f'SELECT to_jsonb(t)::text AS row_text FROM public."{table}" t ORDER BY row_text')).scalars()
            digest = hashlib.sha256()
            count = 0
            for row in rows:
                digest.update(row.encode('utf-8') + b'\n')
                count += 1
            result[table] = (count, digest.hexdigest())
    return result


def revision_and_constraint(engine):
    with engine.connect() as c:
        revision = c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()
        constraint = c.execute(text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='users'::regclass AND conname='ck_users_role'")).scalar_one()
    return revision, constraint


@pytest.mark.parametrize('role', ['data_manager', 'unknown_role'])
def test_constraint_rejects_role_and_rolls_back(setup, role):
    engine, root, _ = setup
    before = fingerprint(engine)
    with pytest.raises(IntegrityError) as exc:
        with engine.begin() as c:
            c.execute(text('UPDATE users SET role=:role WHERE id=:id'), {'role': role, 'id': root})
    assert exc.value.orig.diag.constraint_name == 'ck_users_role'
    assert fingerprint(engine) == before
    assert revision_and_constraint(engine)[0] == '0023'


def test_upgrade_downgrade_preserves_populated_history(setup):
    engine, _, token = setup
    with client_for(token) as client:
        owner=add(client,'role_history_owner','data_owner')
        steward=add(client,'role_history_steward','data_steward')
        with engine.begin() as c:
            brand=c.execute(text("INSERT INTO source_brands(code,name) VALUES('ROLE_HIST','Role history') RETURNING id")).scalar_one()
            store=c.execute(text("INSERT INTO source_stores(brand_id,code,name) VALUES(:brand,'ROLE_HIST','Role history') RETURNING id"),{'brand':brand}).scalar_one()
        ds=client.post('/api/datasets',json={'name':'Role migration history','catalog_manager_user_id':steward,'columns':[{'name':'code'},{'name':'amount'}]}).json()['id']
        batch=client.post(f'/api/datasets/{ds}/batches',json={'name':'Role history','store_id':store,'period_label':'2027-01','assigned_owner_user_id':owner}).json()['id']
        version=client.post(f'/api/datasets/{ds}/batches/{batch}/versions/import',files={'file':('history.csv',b'code,amount\nA,1\nA,-1')}).json()['version_id']
        assert client.post(f'/api/datasets/{ds}/batches/{batch}/rules',json={'name':'Unique code','rule_type':'unique','columns':['code'],'config':{}}).status_code==201
        run=client.post(f'/api/datasets/{ds}/versions/{version}/runs').json()
        with engine.connect() as c:
            violation = c.execute(text('SELECT id FROM quality_violations WHERE run_id=:run ORDER BY id LIMIT 1'), {'run': run['run_id']}).scalar_one()
        assert client.post(f'/api/datasets/{ds}/runs/{run["run_id"]}/violations/{violation}/handling/claim').status_code == 201
    before = fingerprint(engine)
    assert all(before[table][0] > 0 for table in ['users', 'user_sessions', 'datasets', 'dataset_versions', 'dataset_rows', 'quality_rules', 'quality_runs', 'quality_violations', 'data_issues', 'issue_events'])
    run_step(engine,'0019','downgrade')
    revision, constraint = revision_and_constraint(engine)
    assert revision == '0023' and 'data_manager' in constraint
    assert fingerprint(engine) == before
    run_step(engine,'0019','upgrade')
    revision, constraint = revision_and_constraint(engine)
    assert revision == '0023' and 'data_manager' not in constraint
    assert fingerprint(engine) == before


def test_upgrade_stops_with_legacy_account_without_rewriting_it(setup):
    engine, root, _ = setup
    run_step(engine,'0019','downgrade')
    with engine.begin() as c:
        c.execute(text("UPDATE users SET role='data_manager' WHERE id=:id"), {'id': root})
    before = fingerprint(engine)
    with pytest.raises(RuntimeError, match='0019 blocked: 1 data_manager'):
        run_step(engine,'0019','upgrade')
    assert fingerprint(engine) == before
    revision, constraint = revision_and_constraint(engine)
    assert revision == '0023' and 'data_manager' in constraint
    with engine.connect() as c:
        assert c.execute(text('SELECT role FROM users WHERE id=:id'), {'id': root}).scalar_one() == 'data_manager'
