"""T14: opt-in HTTP thật trên QA5178, không dùng database của ứng dụng hoặc pytest khác."""
import os
import json
import subprocess
import sys
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))


@pytest.mark.skipif(os.environ.get('QA1_API') != '1', reason='Chỉ chạy rõ ràng bằng QA1_API=1 trên fixture QA vòng 2.')
def test_two_sessions_claim_same_qa_error():
    from qa_round2 import race
    proof = race()
    assert sorted(r['http_status'] for r in proof['requests']) == [201, 409]
    assert proof['one_issue'] and proof['one_claim_event']
    assert proof['two_distinct_sessions']
    assert all(n >= 2 for n in proof['remaining_open'])


@pytest.mark.skipif(os.environ.get('QA1_API') != '1', reason='Chỉ thu hồi phiên của tài khoản thử trên QA5178.')
def test_revoke_qa_account_session_only():
    from qa_round2 import context, login, ROOT, OUT, save, DATABASE
    engine, _ = context()
    owner, viewer = login('ui4_owner'), login('ui4_viewer')
    try:
        assert owner.get('/api/datasets').status_code == 200
        assert viewer.get('/api/datasets').status_code == 200
        cookie = next(c for c in owner.cookies.jar if c.name == 'datalens_session')
        assert cookie.has_nonstandard_attr('HttpOnly') and cookie.path == '/api'
        command = [sys.executable, '-X', 'utf8', str(ROOT / 'scripts/qa_round2.py'), 'revoke', '--username', 'ui4_owner']
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
        assert result.returncode == 0, result.stderr
        revoked = json.loads(result.stdout)
        assert revoked['database'] == DATABASE and revoked['sessions_revoked'] >= 1
        denied, unaffected = owner.get('/api/datasets'), viewer.get('/api/datasets')
        assert denied.status_code == 401 and unaffected.status_code == 200
        renewed = login('ui4_owner')
        try:
            assert renewed.get('/api/datasets').status_code == 200
        finally:
            renewed.close()
        save(OUT / 'T15-api.json', dict(database=DATABASE, revoked=revoked, owner_after_revoke=denied.status_code, viewer_after_owner_revoke=unaffected.status_code, owner_login_again=200, cookie=dict(name=cookie.name, path=cookie.path, httponly=True, same_site=cookie.get_nonstandard_attr('SameSite')), response=denied.json()))
    finally:
        owner.close(); viewer.close(); engine.dispose()
