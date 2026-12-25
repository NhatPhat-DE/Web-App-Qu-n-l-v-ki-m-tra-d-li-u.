"""T02C local, QA-only reconciliation. No HTTP endpoint or persistent guard exception."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone

import psycopg
from psycopg import sql
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import get_database_url

ORIGINAL_BUSINESS_IDS = list(range(75, 93))
GUARD_NAME = 'public.dg_guard_batch_scope()'


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def check_target(url, test_database=False):
    if not isinstance(url, str):
        raise ValueError("A dedicated QA DATABASE_URL is required.")
    target = make_url(url)
    valid_db = bool(re.fullmatch(r'webb_t02c_test_[0-9a-f]{32}', target.database or '')) if test_database else target.database == 'data_catalog_defense_qa'
    if target.drivername != 'postgresql+psycopg' or (target.host, target.port) != ('127.0.0.1', 55432) or not valid_db:
        raise ValueError('T02C refused: target must be the dedicated QA database, or an explicitly enabled disposable T02C database.')
    return target


def connect(url, test_database=False):
    u = check_target(url, test_database)
    return psycopg.connect(host=u.host, port=u.port, dbname=u.database, user=u.username, password=u.password, autocommit=True)


def guard_definition(c):
    return c.execute('SELECT pg_get_functiondef(%s::regprocedure)', (GUARD_NAME,)).fetchone()[0]


def guard_properties(c):
    return c.execute('SELECT oid,proowner,proacl,prosecdef,proconfig FROM pg_proc WHERE oid=%s::regprocedure', (GUARD_NAME,)).fetchone()


def payload_digest(c, ids):
    # Excludes only scope_status; any intervening CSV/rule/result/handling change blocks undo.
    queries = {
        'data_batches': "SELECT (to_jsonb(t)-'scope_status')::text FROM data_batches t WHERE id=ANY(%s) ORDER BY id",
        'dataset_versions': 'SELECT to_jsonb(t)::text FROM dataset_versions t WHERE batch_id=ANY(%s) ORDER BY id',
        'dataset_rows': 'SELECT to_jsonb(t)::text FROM dataset_rows t WHERE version_id IN (SELECT id FROM dataset_versions WHERE batch_id=ANY(%s)) ORDER BY id',
        'quality_rules': 'SELECT to_jsonb(t)::text FROM quality_rules t WHERE batch_id=ANY(%s) OR (batch_id IS NULL AND dataset_id IN (SELECT dataset_id FROM data_batches WHERE id=ANY(%s))) ORDER BY id',
        'quality_runs': 'SELECT to_jsonb(t)::text FROM quality_runs t WHERE batch_id=ANY(%s) ORDER BY id',
        'quality_violations': 'SELECT to_jsonb(t)::text FROM quality_violations t WHERE run_id IN (SELECT id FROM quality_runs WHERE batch_id=ANY(%s)) ORDER BY id',
        'data_issues': 'SELECT to_jsonb(t)::text FROM data_issues t WHERE batch_id=ANY(%s) ORDER BY id',
        'issue_events': 'SELECT to_jsonb(t)::text FROM issue_events t WHERE issue_id IN (SELECT id FROM data_issues WHERE batch_id=ANY(%s)) ORDER BY id',
    }
    result = {}
    for table, query in queries.items():
        rows = c.execute(query, (ids, ids) if table == 'quality_rules' else (ids,)).fetchall()
        result[table] = digest([r[0] for r in rows])
    return digest(result)


def validate(c, plan):
    if (c.info.host,c.info.port) != ('127.0.0.1',55432) or not (c.info.dbname=='data_catalog_defense_qa' or re.fullmatch(r'webb_t02c_test_[0-9a-f]{32}',c.info.dbname)):
        raise ValueError('Direct reconciliation connection is outside the authorized QA cluster.')
    if plan.get('task') != 'T02C' or plan.get('candidate_ids') != ORIGINAL_BUSINESS_IDS:
        raise ValueError('Only the previously identified 18 BUSINESS batches are permitted.')
    ids = plan.get('approved_ids', [])
    records = {r['batch_id']: r for r in plan.get('records', [])}
    if len(records) != 18 or sorted(records) != ORIGINAL_BUSINESS_IDS or not ids or len(ids) != len(set(ids)) or not set(ids) <= set(ORIGINAL_BUSINESS_IDS):
        raise ValueError('Invalid approved batch set.')
    if c.execute('SELECT version_num FROM alembic_version').fetchone()[0] != '0020':
        raise ValueError('T02C requires revision 0020; no migration is run by this command.')
    rows = c.execute("""SELECT b.id,b.dataset_id,b.store_id,b.period_label,b.scope_status,
        (to_jsonb(b)-'scope_status')::text,d.data_classification,d.is_deleted,
        s.is_active,br.is_active,dg_period_is_valid(b.period_label)
        FROM data_batches b JOIN datasets d ON d.id=b.dataset_id
        LEFT JOIN source_stores s ON s.id=b.store_id LEFT JOIN source_brands br ON br.id=s.brand_id
        WHERE b.id=ANY(%s) ORDER BY b.id""", (ids,)).fetchall()
    if len(rows) != len(ids):
        raise ValueError('Approved batch missing.')
    states = {}
    for bid, ds, store, period, state, row_text, classification, deleted, active, brand_active, period_ok in rows:
        expected = records[bid]
        if not expected.get('eligible') or not all(expected.get('checks', {}).values()):
            raise ValueError(f'Batch {bid} has no complete reconciliation approval.')
        if classification != 'BUSINESS' or deleted or not active or not brand_active or not period_ok:
            raise ValueError(f'Batch {bid} is no longer eligible.')
        if (ds, store, period) != (expected['dataset_id'], expected['store_id'], expected['period_label']):
            raise ValueError(f'Batch {bid} key differs from the reviewed plan.')
        if hashlib.sha256(row_text.encode()).hexdigest() != expected['original_row_sha256']:
            raise ValueError(f'Batch {bid} metadata drifted since review.')
        versions = c.execute('SELECT id,is_current FROM dataset_versions WHERE batch_id=%s ORDER BY id', (bid,)).fetchall()
        current = [v[0] for v in versions if v[1]]
        if len(versions) != expected['version_count'] or current != expected['current_ids'] or (len(current) != 1 if versions else bool(current)):
            raise ValueError(f'Batch {bid} version/current history drifted or is invalid.')
        states[bid] = state
    collisions = c.execute("""SELECT a.id,b.id FROM data_batches a JOIN data_batches b
        ON a.id<>b.id AND a.dataset_id=b.dataset_id AND a.store_id=b.store_id AND a.period_label=b.period_label
        WHERE a.id=ANY(%s) AND (b.scope_status='OFFICIAL' OR b.id=ANY(%s))""", (ids, ids)).fetchall()
    if collisions:
        raise ValueError('Business scope collision; nothing converted.')
    return sorted(ids), states


def _restore_guard(c, definition):
    c.execute(definition)


def reconcile(c, plan, action='apply', receipt=None, allow_changes=True):
    if not c.autocommit:
        raise ValueError('Use a dedicated autocommit connection so the command owns its entire transaction.')
    if action not in {'apply', 'undo'}:
        raise ValueError('Unknown reconciliation action.')
    with c.transaction():
        c.execute("SET LOCAL lock_timeout='5s'")
        c.execute("SET LOCAL statement_timeout='30s'")
        # Short DML locks; no DISABLE TRIGGER/constraint and no session-wide exception.
        c.execute('LOCK TABLE datasets,source_brands,source_stores IN SHARE MODE')
        c.execute('LOCK TABLE data_batches IN SHARE ROW EXCLUSIVE MODE')
        ids, states = validate(c, plan)
        before_payload = payload_digest(c, ids)
        if plan.get("expected_payload_sha256") != before_payload:
            raise ValueError("Business payload drifted from the reviewed backup; no conversion allowed.")
        if action == 'undo':
            if not receipt or receipt.get('action') != 'apply' or receipt.get('plan_sha256') != digest(plan):
                raise ValueError('Undo requires the original matching apply receipt.')
            targets = receipt['changed_ids']
            if len(targets) != len(set(targets)) or not set(targets) <= set(ids) or receipt['payload_sha256'] != before_payload:
                raise ValueError('Undo refused: receipt mismatch or intervening history changes.')
            old, new = 'OFFICIAL', 'LEGACY_UNRECONCILED'
        else:
            targets = ids
            old, new = 'LEGACY_UNRECONCILED', 'OFFICIAL'
        if any(states[i] not in {old, new} for i in targets):
            raise ValueError('Unexpected current scope status.')
        changed = [i for i in targets if states[i] == old]
        if changed and not allow_changes:
            raise ValueError('An existing receipt is immutable; use a new receipt for a separately reviewed operation.')
        definition, properties = guard_definition(c), guard_properties(c)
        if changed:
            marker = "IF NEW.scope_status IS DISTINCT FROM OLD.scope_status THEN"
            if definition.count(marker) != 1:
                raise ValueError('Guard definition changed; refuse to patch unknown protection.')
            id_sql = ','.join(str(i) for i in changed)
            # Only these unchanged BUSINESS rows may cross this exact status direction.
            # The original guard remains the rejection path for every other write.
            exception = f"""IF NEW.scope_status IS DISTINCT FROM OLD.scope_status AND NOT (
                NEW.id=ANY(ARRAY[{id_sql}]) AND OLD.scope_status='{old}' AND NEW.scope_status='{new}'
                AND (to_jsonb(NEW)-'scope_status') IS NOT DISTINCT FROM (to_jsonb(OLD)-'scope_status')
                AND EXISTS(SELECT 1 FROM datasets d WHERE d.id=NEW.dataset_id AND d.data_classification='BUSINESS' AND NOT d.is_deleted)
            ) THEN"""
            c.execute(definition.replace(marker, exception))
            updated = [r[0] for r in c.execute('UPDATE data_batches SET scope_status=%s WHERE id=ANY(%s) AND scope_status=%s RETURNING id', (new, changed, old))]
            if sorted(updated) != sorted(changed):
                raise ValueError('Unexpected affected ID set; transaction rolled back.')
            _restore_guard(c, definition)
        c.execute('SET CONSTRAINTS ALL IMMEDIATE')
        if guard_definition(c) != definition or guard_properties(c) != properties:
            raise ValueError('Original guard definition/properties were not restored.')
        if payload_digest(c, ids) != before_payload:
            raise ValueError('Business payload changed; transaction rolled back.')
        after = {r[0]: r[1] for r in c.execute('SELECT id,scope_status FROM data_batches WHERE id=ANY(%s) ORDER BY id', (ids,))}
        result = {'task':'T02C','action':action,'plan_sha256':digest(plan),'approved_ids':ids,'changed_ids':sorted(changed),
                  'unchanged_ids':sorted(set(ids)-set(changed)),'before_states':states,'after_states':after,
                  'payload_sha256':before_payload,'guard_sha256':hashlib.sha256(definition.encode()).hexdigest(),
                  'guard_restored':True,'revision':'0020','completed_at':datetime.now(timezone.utc).isoformat()}
    return result


def write_new(path, obj):
    path = Path(path)
    with path.open('x', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.flush()
        os.fsync(f.fileno())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['apply','undo'])
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--backup', type=Path, required=True)
    parser.add_argument('--receipt', type=Path, required=True)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--test-database', action='store_true')
    args = parser.parse_args()
    plan = json.loads(args.plan.read_text(encoding='utf-8-sig'))
    if hashlib.sha256(args.backup.read_bytes()).hexdigest() != plan['backup_sha256']:
        raise ValueError('Required before-image backup checksum does not match.')
    url = get_database_url()
    check_target(url, args.test_database)
    existing = json.loads(args.receipt.read_text(encoding='utf-8')) if args.receipt.exists() else None
    if args.action == 'undo' and (not existing or not args.output):
        raise ValueError('Undo requires an original apply receipt and a new --output file.')
    if existing and (existing.get('action') != 'apply' or existing.get('plan_sha256') != digest(plan)):
        raise ValueError('Existing receipt belongs to a different operation.')
    output = args.output or (args.receipt if not existing else None)
    if output and output.exists():
        raise ValueError('Refuse to overwrite an existing receipt/output.')
    if output:
        write_new(str(output)+'.prepared.json', {'action':args.action,'plan_sha256':digest(plan),'approved_ids':plan['approved_ids'],
            'backup_sha256':plan['backup_sha256'],'receipt_source':str(args.receipt),'note':'Written before SQL. On interrupted receipt finalization, inspect exact approved IDs and prepared plan; never restore tables.'})
    with connect(url, args.test_database) as c:
        result = reconcile(c, plan, args.action, existing if args.action=='undo' else None, allow_changes=not (existing and args.action=='apply'))
    if output:
        write_new(output, result)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (ValueError, psycopg.Error) as exc:
        print(f'T02C stopped: {type(exc).__name__}: {exc}', file=sys.stderr)
        raise SystemExit(1)