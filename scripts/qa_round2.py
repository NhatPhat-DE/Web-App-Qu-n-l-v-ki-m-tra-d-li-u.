"""Chuẩn bị và dọn vòng nghiệm thu QA-1; chỉ database QA cố định, không dùng DB ứng dụng."""
from pathlib import Path
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import argparse
import hashlib
import json
import os
import secrets
import socket
import subprocess
import sys
import time

import httpx
from dotenv import dotenv_values
from sqlalchemy import MetaData, create_engine, delete, func, insert, or_, select, text, update
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
OUT = ROOT / '.runtime/qa1'
CREDENTIALS = OUT / 'UI-5-credentials.txt'
MANIFEST = OUT / 'manifest.json'
DATABASE = 'webb_demo_ui4_try_233710'
ORIGIN = 'http://localhost:5178'
ROLES = {'ui4_owner': 'data_owner', 'ui4_steward': 'data_steward', 'ui4_viewer': 'viewer'}
NAMES = ['NT-Phân quyền A', 'NT-Phân quyền B']


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, default=str), encoding='utf-8')


def context():
    # Không nhận URL tùy ý, không kết nối database được cấu hình cho môi trường chính.
    source = ROOT / '.runtime/ui4'
    env = json.loads((source / 'private-env.json').read_text('utf-8'))
    prior = json.loads((source / 'manifest.json').read_text('utf-8'))
    url = make_url(env['DATABASE_URL'])
    main = make_url(dotenv_values(ROOT / 'backend/.env')['DATABASE_URL'])
    assert url.database == prior['database'] == DATABASE and url.database != main.database
    assert url.host in {'localhost', '127.0.0.1'}
    assert prior['origin'] == ORIGIN and prior['backend'] == 'http://127.0.0.1:8018'
    assert env['AUTH_ALLOWED_ORIGINS'] == ORIGIN
    assert env['AUTH_COOKIE_SECURE'] == 'false'
    os.environ.update(env)
    engine = create_engine(url, hide_parameters=True)
    with engine.connect() as c:
        assert c.execute(text('SELECT current_database()')).scalar_one() == DATABASE
        assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one() == '0017'
    return engine, env


def load_manifest():
    m = json.loads(MANIFEST.read_text('utf-8'))
    assert m['database'] == DATABASE and m['origin'] == ORIGIN
    assert [d['name'] for d in m['datasets']] == NAMES
    return m


def listening(port):
    try:
        with socket.create_connection(('127.0.0.1', port), timeout=.5):
            return True
    except OSError:
        return False


def start(env):
    OUT.mkdir(parents=True, exist_ok=True)
    state_path = OUT / 'servers.json'
    if listening(5178) or listening(8018):
        assert state_path.exists(), 'Cổng QA đang do tiến trình khác giữ; không dừng hoặc dùng nhầm.'
        state = json.loads(state_path.read_text('utf-8'))
        assert state['database'] == DATABASE
        assert listening(5178) and listening(8018), 'QA chỉ chạy một phần; kiểm tra log, không tự giết tiến trình.'
        assert httpx.get(ORIGIN + '/api/health', timeout=5).status_code == 200
        return
    config = OUT / 'vite.config.mjs'
    config.write_text('import base from "../../frontend/vite.config.ts";export default {...base,cacheDir:"../.runtime/qa1/vite-cache",server:{...base.server,host:"127.0.0.1",port:5178,strictPort:true,proxy:{"/api":"http://127.0.0.1:8018"}}};', encoding='utf-8')
    jobs = [
        ('backend', [str(ROOT / 'backend/.venv/Scripts/python.exe'), '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8018'], ROOT / 'backend', 'http://127.0.0.1:8018/api/health'),
        ('frontend', ['node', str(ROOT / 'frontend/node_modules/vite/bin/vite.js'), '--config', str(config)], ROOT / 'frontend', ORIGIN + '/'),
    ]
    state = {'database': DATABASE, 'origin': ORIGIN, 'processes': {}}
    for label, argv, cwd, url in jobs:
        with (OUT / (label + '.log')).open('a', encoding='utf-8') as log:
            process = subprocess.Popen(argv, cwd=cwd, env={**os.environ, **env}, stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW)
        state['processes'][label] = process.pid
        save(state_path, state)
        for _ in range(60):
            try:
                if httpx.get(url, timeout=1).status_code == 200:
                    break
            except httpx.HTTPError:
                time.sleep(.2)
        else:
            raise RuntimeError('Không khởi động được QA; xem .runtime/qa1/' + label + '.log')
    assert httpx.get(ORIGIN + '/api/health', timeout=5).status_code == 200


def backup():
    # Chỉ pg_dump tên QA đã cố định; không dùng POSTGRES_DB của container.
    folder = ROOT / '.backups' / ('qa1-' + datetime.now().strftime('%Y%m%d-%H%M%S'))
    folder.mkdir(parents=True)
    dump = folder / 'qa.dump'
    with dump.open('wb') as stream:
        subprocess.run(['docker', 'exec', 'webb-postgres-1', 'sh', '-c', 'pg_dump -U "$POSTGRES_USER" -d "$1" -Fc', 'qa-backup', DATABASE], stdout=stream, stderr=subprocess.PIPE, check=True)
    with dump.open('rb') as stream:
        listing = subprocess.run(['docker', 'exec', '-i', 'webb-postgres-1', 'pg_restore', '--list'], stdin=stream, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True).stdout
    assert b'TABLE DATA public users' in listing and b'TABLE DATA public datasets' in listing
    (folder / 'contents.txt').write_bytes(listing)
    (folder / 'RESTORE.md').write_text('Backup chỉ của QA ' + DATABASE + '. Dừng backend QA8018 trước khi khôi phục; không dùng với DB ứng dụng. Dùng Python subprocess.run(["docker","exec","-i","webb-postgres-1","sh","-c",\'pg_restore --clean --if-exists --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1"\',"qa-restore","' + DATABASE + '"],stdin=open(DUMP_PATH,"rb"),check=True). Chỉ khôi phục vào đúng QA này sau khi sao lưu trạng thái QA hiện tại. Database chứa nội dung CSV trong dataset_rows; tác vụ không tạo file upload vật lý. Mật khẩu mới trong tệp cấp vòng 2 không khớp backup trước cấp lại; cần chuẩn bị lại tài khoản sau restore.', encoding='utf-8')
    save(folder / 'manifest.json', {'database': DATABASE, 'sha256': hashlib.sha256(dump.read_bytes()).hexdigest(), 'archive_list_readable': True})
    return str(folder.relative_to(ROOT))


def request(client, method, path, expected=200, **kwargs):
    response = client.request(method, path, **kwargs)
    assert response.status_code == expected, (method, path, response.status_code, response.text)
    return response.json()


def login(username):
    credentials = json.loads(CREDENTIALS.read_text('utf-8'))
    assert credentials['origin'] == ORIGIN
    assert len({u['password'] for u in credentials['accounts']}) == len(ROLES)
    assert all(len(u['password']) >= 16 for u in credentials['accounts'])
    entry = next(u for u in credentials['accounts'] if u['username'] == username)
    client = httpx.Client(base_url=ORIGIN, headers={'Origin': ORIGIN}, timeout=20)
    challenge = client.get('/api/auth/me')
    assert challenge.status_code == 401
    response = client.post('/api/auth/login', headers={'X-CSRF-Token': challenge.json()['csrf_token']}, json={'username': username, 'password': entry['password']})
    assert response.status_code == 200, (username, response.status_code)
    body = response.json()
    assert body['user']['username'] == username and body['user']['role'] == ROLES[username]
    client.headers['X-CSRF-Token'] = body['csrf_token']
    return client


def prepare(engine, env):
    assert not MANIFEST.exists() and not CREDENTIALS.exists(), 'Đã chuẩn bị; dùng status. Không tự cấp lại mật khẩu hoặc nhân fixture.'
    ignored = subprocess.run(['git', 'check-ignore', '--quiet', str(CREDENTIALS.relative_to(ROOT))], cwd=ROOT)
    assert ignored.returncode == 0, 'Tệp mật khẩu chưa bị ignore; dừng trước khi ghi.'
    from app.models import User, Session, Dataset, Store, Brand
    from app.services.accounts import hash_password
    from app.services.auth_sessions import create_session, revoke_session
    with engine.connect() as c:
        assert not c.execute(select(Dataset.id).where(Dataset.name.in_(NAMES))).first(), 'Tên NT đã có; không ghi đè.'
        store = c.execute(select(Store.id).join(Brand).where(Store.is_active, Brand.is_active).order_by(Store.id)).scalars().first()
        assert store, 'QA cần có chi nhánh; không tự thêm ngoài phạm vi.'
        other = c.execute(select(User.id).where(User.username == 'ui4_other_owner', User.is_active)).scalar_one()
        admin = c.execute(select(User.id).where(User.username == 'ui4_admin', User.role == 'admin', User.is_active)).scalar_one()
    saved_backup = backup()
    accounts = []
    m = dict(database=DATABASE, origin=ORIGIN, phase='preparing', backup=saved_backup, users=[], datasets=[])
    with engine.begin() as c:
        for username, role in ROLES.items():
            user = c.execute(select(User).where(User.username == username).with_for_update()).mappings().first()
            assert user is None or user['role'] == role, 'Sai vai trò có sẵn; không đổi nhầm tài khoản.'
            password = secrets.token_urlsafe(24)
            if user:
                uid = user['id']
                c.execute(update(User).where(User.id == uid).values(password_hash=hash_password(password), is_active=True, updated_at=func.now()))
            else:
                uid = c.execute(insert(User).values(username=username, role=role, password_hash=hash_password(password)).returning(User.id)).scalar_one()
            c.execute(update(Session).where(Session.user_id == uid, Session.revoked_at.is_(None)).values(revoked_at=func.now()))
            accounts.append(dict(username=username, role=role, password=password))
            m['users'].append(dict(id=uid, username=username, role=role, reused=bool(user)))
        # Thông tin đăng nhập chỉ có đúng một tệp bị ignore, không in ra console.
        save(CREDENTIALS, dict(origin=ORIGIN, accounts=accounts))
    save(MANIFEST, m)
    start(env)
    with engine.begin() as c:
        session = create_session(c, admin)
    try:
        with httpx.Client(base_url=ORIGIN, headers={'Origin': ORIGIN}, cookies={'datalens_session': session['token']}, timeout=20) as client:
            client.headers['X-CSRF-Token'] = request(client, 'GET', '/api/auth/me')['csrf_token']
            owner = next(u['id'] for u in m['users'] if u['username'] == 'ui4_owner')
            for index, name in enumerate(NAMES):
                ds = request(client, 'POST', '/api/datasets', expected=201, json=dict(name=name, description='Nghiệm thu vòng 2: quyền nhận, báo sửa, xác minh lỗi và phiên đăng nhập; dữ liệu thử riêng.', owner_user_id=owner if index == 0 else other, data_classification='TEST', columns=[dict(name='ma_khach_hang', data_type='text', description='Mã khách hàng do chi nhánh cung cấp.'), dict(name='ho_ten', data_type='text', description='Họ tên khách hàng trong tệp tiếp nhận.')]))
                item = dict(dataset_id=ds['id'], name=name, owner_user_id=ds['owner_user_id'])
                m['datasets'].append(item); save(MANIFEST, m)
                base = f'/api/datasets/{ds["id"]}/batches'
                batch = request(client, 'POST', base, expected=201, json=dict(name='Tiếp nhận thông tin khách hàng — nghiệm thu phân quyền ' + ('A' if index == 0 else 'B'), store_id=store, copy_template_rules=False))
                item['batch_id'] = batch['id']; save(MANIFEST, m)
                base += '/' + str(batch['id'])
                content = 'ma_khach_hang,ho_ten\nKH001,\nKH001,   \nKH003,Khách hàng đối chiếu\n'.encode('utf-8')
                version = request(client, 'POST', base + '/versions/import', expected=201, files={'file': ('khach-hang-phan-quyen-v1.csv', content, 'text/csv')})
                item['version_id'] = version['version_id']; save(MANIFEST, m)
                for rule in [dict(name='Họ tên không được thiếu', rule_type='required', columns=['ho_ten']), dict(name='Mã khách hàng không trùng', rule_type='unique', columns=['ma_khach_hang'])]:
                    request(client, 'POST', base + '/rules', expected=201, json={**rule, 'config': {}, 'is_active': True})
                run = request(client, 'POST', f'/api/datasets/{ds["id"]}/versions/{item["version_id"]}/runs', expected=201)
                item['run_id'] = run['run_id']; save(MANIFEST, m)
        m['phase'] = 'ready'; save(MANIFEST, m)
    finally:
        with engine.begin() as c:
            revoke_session(c, session['token'])
    result = status(engine)
    assert all(d['open_unclaimed'] == 4 for d in result['datasets'])
    print(json.dumps(result, ensure_ascii=False, indent=2))
    print('Credentials file only: ' + str(CREDENTIALS))


def status(engine):
    m = load_manifest()
    from app.models import Dataset, QualityViolation, QualityRun, DataIssue
    result = dict(database=DATABASE, origin=ORIGIN, phase=m['phase'], datasets=[])
    with engine.connect() as c:
        for item in m['datasets']:
            ds = c.execute(select(Dataset).where(Dataset.id == item['dataset_id'])).mappings().one()
            assert ds['name'] == item['name'] and ds['data_classification'] == 'TEST'
            assert ds['owner_user_id'] == item['owner_user_id']
            run = c.execute(select(QualityRun).where(QualityRun.id == item['run_id'])).mappings().one()
            violations = []
            for v in c.execute(select(QualityViolation).where(QualityViolation.run_id == item['run_id']).order_by(QualityViolation.id)).mappings():
                issue = c.execute(select(DataIssue.status).where(DataIssue.batch_id == item['batch_id'], DataIssue.issue_key == 'manual-violation:' + str(v['id']))).scalar_one_or_none()
                violations.append(dict(id=v['id'], row_number=v['row_number'], columns=v['columns'], rule_type=v['rule_type'], status=issue or 'OPEN', unclaimed=issue is None))
            result['datasets'].append(dict(**item, total_rows=run['total_rows'], error_rows=run['error_row_count'], violations=violations, open_unclaimed=sum(v['unclaimed'] for v in violations)))
    return result


def race():
    engine, _ = context()
    try:
        current = status(engine)['datasets'][0]
        available = [v for v in current['violations'] if v['unclaimed']]
        assert len(available) >= 3, 'Giữ ít nhất2 lỗi chưa nhận cho QA; không tạo thêm fixture khi hết lỗi thử.'
        vid = available[-1]['id']
        path = f'/api/datasets/{current["dataset_id"]}/runs/{current["run_id"]}/violations/{vid}/handling/claim'
        barrier = Barrier(2)
        token_hashes = []
        def claim(username):
            client = login(username)
            try:
                token_hashes.append(hashlib.sha256(client.cookies.get('datalens_session').encode()).hexdigest())
                barrier.wait(timeout=10)
                sent = time.monotonic_ns()
                response = client.post(path)
                return dict(username=username, method='POST', path=path, sent_ns=sent, http_status=response.status_code, response=response.json())
            finally:
                client.close()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(claim, ['ui4_owner', 'ui4_steward']))
        assert len(token_hashes) == 2 and len(set(token_hashes)) == 2
        assert sorted(r['http_status'] for r in results) == [201, 409], results
        loser = next(r for r in results if r['http_status'] == 409)
        assert loser['response']['error']['code'] == 'ALREADY_CLAIMED'
        from app.models import DataIssue, IssueEvent
        with engine.connect() as c:
            issues = c.execute(select(DataIssue.id).where(DataIssue.issue_key == 'manual-violation:' + str(vid))).scalars().all()
            assert len(issues) == 1
            assert c.execute(select(func.count()).select_from(IssueEvent).where(IssueEvent.issue_id == issues[0], IssueEvent.action == 'MANUAL_CLAIM')).scalar_one() == 1
        after = status(engine)
        assert all(d['open_unclaimed'] >= 2 for d in after['datasets'])
        proof = dict(database=DATABASE, two_distinct_sessions=len(set(token_hashes)) == 2, sent_gap_ms=abs(results[0]['sent_ns'] - results[1]['sent_ns']) / 1_000_000, requests=results, one_issue=True, one_claim_event=True, remaining_open=[d['open_unclaimed'] for d in after['datasets']])
        save(OUT / 'T14-api.json', proof)
        return proof
    finally:
        engine.dispose()


def revoke(engine, username):
    m = load_manifest()
    user = next(u for u in m['users'] if u['username'] == username)
    from app.models import User, Session
    with engine.begin() as c:
        assert c.execute(select(User.username).where(User.id == user['id'])).scalar_one() == username
        count = c.execute(update(Session).where(Session.user_id == user['id'], Session.revoked_at.is_(None)).values(revoked_at=func.now())).rowcount
    print(json.dumps(dict(database=DATABASE, username=username, sessions_revoked=count)))


def fingerprint(c, tables):
    result = {}
    for t in tables.values():
        order = ','.join('"' + col.name + '"' for col in t.primary_key)
        rows = c.execute(text('SELECT row_to_json(x)::text FROM (SELECT * FROM "' + t.name + '" ORDER BY ' + order + ') x')).scalars().all()
        result[t.name] = hashlib.sha256('\n'.join(rows).encode()).hexdigest()
    return result


def cleanup(engine, execute=False, verify_rollback=False, delete_accounts=False):
    m = load_manifest()
    metadata = MetaData(); metadata.reflect(engine)
    with engine.connect() as c:
        tx = c.begin()
        try:
            c.execute(text('LOCK TABLE ' + ','.join('"' + t.name + '"' for t in metadata.sorted_tables) + ' IN EXCLUSIVE MODE'))
            before = fingerprint(c, metadata.tables)
            datasets = metadata.tables['datasets']
            ids = {'datasets': set(d['dataset_id'] for d in m['datasets'])}
            found = c.execute(select(datasets.c.id, datasets.c.name, datasets.c.data_classification).where(datasets.c.id.in_(ids['datasets']))).mappings().all()
            assert {r['id'] for r in found} == ids['datasets']
            assert {r['name'] for r in found} == set(NAMES) and all(r['data_classification'] == 'TEST' for r in found)
            # Lan truyền theo FK, không suy từ tiền tố NT hoặc tên gần giống.
            for _ in range(len(metadata.tables)):
                changed = False
                for table in metadata.tables.values():
                    predicates = [fk.parent.in_(ids[fk.column.table.name]) for fk in table.foreign_keys if fk.column.table.name in ids and fk.column.name == 'id']
                    if not predicates:
                        continue
                    values = set(c.execute(select(table.c.id).where(or_(*predicates))).scalars())
                    old = ids.setdefault(table.name, set()); extra = values - old
                    if extra:
                        old.update(extra); changed = True
                if not changed:
                    break
            users = metadata.tables['users']; uids = [u['id'] for u in m['users']]
            actual = list(c.execute(select(users.c.id, users.c.username, users.c.role).where(users.c.id.in_(uids))).mappings())
            assert {(r['id'], r['username'], r['role']) for r in actual} == {(u['id'], u['username'], u['role']) for u in m['users']}
            plan = dict(database=DATABASE, delete_rows={t: len(values) for t, values in ids.items()}, delete_accounts=delete_accounts, accounts=[u['username'] for u in m['users']] if delete_accounts else [])
            if not execute and not verify_rollback:
                tx.rollback(); return plan
            for table in reversed(metadata.sorted_tables):
                if table.name in ids:
                    c.execute(delete(table).where(table.c.id.in_(ids[table.name])))
            audit = metadata.tables['audit_logs']
            predicates = [((audit.c.object_type == table) & audit.c.object_id.in_(values)) for table, values in ids.items() if values]
            c.execute(delete(audit).where(or_(*predicates)))
            detached = {}
            if delete_accounts:
                for table in metadata.tables.values():
                    for fk in table.foreign_keys:
                        if fk.column.table.name != 'users':
                            continue
                        if table.name == 'user_sessions':
                            detached['user_sessions_deleted'] = c.execute(delete(table).where(fk.parent.in_(uids))).rowcount
                        else:
                            assert fk.parent.nullable, 'FK tài khoản mới chưa được audit; dừng và rollback.'
                            count = c.execute(update(table).where(fk.parent.in_(uids)).values({fk.parent.name: None})).rowcount
                            if count:
                                detached[table.name + '.' + fk.parent.name] = count
                c.execute(delete(users).where(users.c.id.in_(uids)))
            assert c.execute(select(func.count()).select_from(datasets).where(datasets.c.id.in_(ids['datasets']))).scalar_one() == 0
            if delete_accounts:
                assert c.execute(select(func.count()).select_from(users).where(users.c.id.in_(uids))).scalar_one() == 0
            plan['detached_qa_references'] = detached
            if verify_rollback:
                tx.rollback()
                assert fingerprint(c, metadata.tables) == before
                plan['deletion_executed_then_rolled_back'] = True
                save(OUT / 'cleanup-rollback.json', plan)
            else:
                tx.commit()
                m['phase'] = 'cleaned'; save(MANIFEST, m)
                if delete_accounts and CREDENTIALS.exists():
                    CREDENTIALS.unlink()
                save(OUT / 'cleanup-result.json', plan)
            return plan
        finally:
            if tx.is_active:
                tx.rollback()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['prepare', 'start', 'status', 'revoke', 'race', 'cleanup'])
    parser.add_argument('--username', choices=list(ROLES))
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--verify-rollback', action='store_true')
    parser.add_argument('--delete-accounts', action='store_true')
    args = parser.parse_args()
    assert not (args.execute and args.verify_rollback)
    if args.action == 'race':
        print(json.dumps(race(), ensure_ascii=False, indent=2)); return
    engine, env = context()
    try:
        if args.action == 'prepare':
            prepare(engine, env)
        elif args.action == 'start':
            start(env); print('QA ready: ' + ORIGIN)
        elif args.action == 'status':
            print(json.dumps(status(engine), ensure_ascii=False, indent=2))
        elif args.action == 'revoke':
            assert args.username, 'Chọn rõ tài khoản QA cần thu hồi phiên.'
            revoke(engine, args.username)
        else:
            print(json.dumps(cleanup(engine, args.execute, args.verify_rollback, args.delete_accounts), ensure_ascii=False, indent=2))
    finally:
        engine.dispose()


if __name__ == '__main__':
    main()
