"""Four supported roles; retired/unknown roles must never gain a session or business access."""
import pytest
from alembic import command
from alembic.config import Config
from pathlib import Path
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import text
from app.main import app
from app import access
from app.roles import VALID_ROLES
from app.services import accounts, admin_users
from app.services.auth_sessions import create_session, find_session, SessionError
from app.services.login_limit import LoginLimiter
from app.routers import auth
from test_admin_users import setup, client_for, snapshot, PASSWORD, BASE, ORIGIN
from test_dataset_import import isolated_database
from test_sessions_csrf import settings

ROLES = {'admin', 'data_steward', 'data_owner', 'viewer'}


def test_public_schema_and_role_set():
    assert VALID_ROLES == ROLES
    schema = app.openapi()['components']['schemas']
    assert set(schema['UserCreate']['properties']['role']['enum']) == ROLES
    patch = schema['UserPatch']['properties']['role']
    assert set(next(x['enum'] for x in patch['anyOf'] if 'enum' in x)) == ROLES


@pytest.mark.parametrize('role', ['data_manager', 'unknown_role'])
def test_api_rejects_role_without_changing_users_or_sessions(setup, role):
    engine, root, token = setup
    before = snapshot(engine)
    with client_for(token) as client:
        created = client.post(BASE, json={'username': 'rejected_role', 'password': PASSWORD, 'role': role})
        patched = client.patch(f'{BASE}/{root}', json={'role': role, 'is_active': False})
    assert created.status_code == patched.status_code == 422
    assert snapshot(engine) == before
    assert PASSWORD not in created.text and PASSWORD not in patched.text


@pytest.mark.parametrize('role', ['data_manager', 'unknown_role'])
def test_service_rejects_role_before_writing(setup, role):
    engine, root, _ = setup
    before = snapshot(engine)
    with engine.begin() as c:
        with pytest.raises(HTTPException) as exc:
            admin_users.create_user(c, {'username': 'rejected_service', 'password': PASSWORD, 'role': role})
        assert exc.value.status_code == 422
        with pytest.raises(HTTPException) as exc:
            admin_users.patch_user(c, -1, root, {'role': role, 'is_active': False})
        assert exc.value.status_code == 422
    assert snapshot(engine) == before


@pytest.mark.parametrize('role', ['data_manager', 'unknown_role', '', None])
def test_invalid_role_has_no_business_access(isolated_database, monkeypatch, role):
    monkeypatch.setattr(access, 'find_session', lambda *args, **kwargs: {'role': role, 'user_id': 1})
    with TestClient(app) as client:
        client.cookies.set('datalens_session', 'a' * 43, path='/api')
        for path in ['/api/batch-dashboard', '/api/datasets', '/api/owners', '/api/suppliers', '/api/admin/users', '/api/audit-logs']:
            assert client.get(path).status_code == 403, path
        assert client.post('/api/datasets', json={'name': 'must not exist'}).status_code == 403
    with isolated_database.connect() as c:
        assert c.execute(text('SELECT count(*) FROM datasets')).scalar_one() == 0


def test_legacy_role_cannot_login_or_use_an_existing_session(isolated_database, settings, monkeypatch):
    # Only this disposable database returns to 0018 so legacy rows can be represented.
    cfg = Config(str(Path(__file__).resolve().parents[1] / 'alembic.ini'))
    from migration_steps import run_step
    run_step(isolated_database,'0019','downgrade')
    root = accounts.bootstrap_admin('legacy_login_probe', PASSWORD)
    with isolated_database.begin() as c:
        session = create_session(c, root)
        c.execute(text("UPDATE users SET role='data_manager' WHERE id=:id"), {'id': root})
    before = snapshot(isolated_database)
    with isolated_database.begin() as c:
        with pytest.raises(SessionError):
            create_session(c, root)
        with pytest.raises(SessionError):
            find_session(c, session['token'])
    monkeypatch.setattr(auth, 'login_limiter', LoginLimiter())
    with TestClient(app) as client:
        challenge = client.get('/api/auth/me').json()['csrf_token']
        response = client.post('/api/auth/login', json={'username': 'legacy_login_probe', 'password': PASSWORD},
                               headers={'Origin': ORIGIN, 'X-CSRF-Token': challenge})
        assert response.status_code == 401
        assert 'user' not in response.json()
        client.cookies.set('datalens_session', session['token'], path='/api')
        assert client.get('/api/auth/me').status_code == 401
    assert snapshot(isolated_database) == before
