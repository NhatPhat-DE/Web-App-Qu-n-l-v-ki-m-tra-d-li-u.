"""T02C: actual BUSINESS scope copied into disposable databases; never upload to QA originals."""
from pathlib import Path
import copy
import csv
import io
import json
import os
from uuid import uuid4

import psycopg
from psycopg import sql
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from app.config import get_database_url
from app.services.csv_reader import parse_csv
from app.services.dataset_import import import_version
from scripts import t02c_reconcile_business as tool


def trace(event, **data):
    filename=os.getenv('T02C_TEST_TRACE')
    if filename:
        with open(filename,'a',encoding='utf-8') as f:f.write(json.dumps({'event':event,**data})+'\n')


@pytest.fixture
def business_copy(monkeypatch,request):
    if os.getenv('RUN_POSTGRES_TESTS')!='1' or not os.getenv('T02C_TEST_BUNDLE'):
        pytest.skip('Enable dedicated PostgreSQL T02C fixture bundle.')
    original=get_database_url();tool.check_target(original)
    bundle=json.loads(Path(os.environ['T02C_TEST_BUNDLE']).read_text(encoding='utf-8'))
    plan=json.loads(Path(os.environ['T02C_TEST_PLAN']).read_text(encoding='utf-8'))
    name='webb_t02c_test_'+uuid4().hex
    admin=create_engine(original,isolation_level='AUTOCOMMIT',hide_parameters=True)
    target=make_url(original).set(database=name).render_as_string(hide_password=False)
    conn=None
    try:
        with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{name}"'))
        trace('created',database=name,test=request.node.name)
        monkeypatch.setenv('DATABASE_URL',target)
        cfg=Config(str(Path(__file__).resolve().parents[1]/'alembic.ini'))
        command.upgrade(cfg,'0019')
        conn=tool.connect(target,True)
        with conn.transaction():
            # Only public account references are copied; credentials/sessions are never exported.
            for row in bundle['public_user_references']:
                conn.execute('INSERT INTO users(id,username,role,is_active,password_hash,created_at,updated_at) VALUES (%s,%s,%s,false,%s,%s,%s)',
                    (row['id'],row['username'],row['role'],'disabled test reference',row['created_at'],row['updated_at']))
            for table,rows in bundle['tables'].items():
                if not rows:continue
                if table=='quality_runs':
                    for row in sorted(rows,key=lambda x:(x['batch_id'],x['batch_run_number'])):
                        conn.execute('UPDATE data_batches SET next_run_number=%s WHERE id=%s',(row['batch_run_number'],row['batch_id']))
                        conn.execute('INSERT INTO quality_runs SELECT * FROM json_populate_record(NULL::quality_runs,%s::json)',(json.dumps(row),))
                    continue
                material=copy.deepcopy(rows)
                if table=='data_batches':
                    for row in material:row.pop('scope_status',None);row['next_run_number']=1
                query=sql.SQL('INSERT INTO {} SELECT * FROM json_populate_record(NULL::{},%s::json)').format(sql.Identifier(table),sql.Identifier(table))
                with conn.cursor() as cur:cur.executemany(query,[(json.dumps(row),) for row in material])
            for row in bundle['tables']['data_batches']:
                conn.execute('UPDATE data_batches SET next_run_number=%s WHERE id=%s',(row['next_run_number'],row['id']))
            for table in ['users',*bundle['tables']]:
                seq=conn.execute('SELECT pg_get_serial_sequence(%s,\'id\')',(table,)).fetchone()[0]
                if seq:
                    maximum=conn.execute(sql.SQL('SELECT coalesce(max(id),0) FROM {}').format(sql.Identifier(table))).fetchone()[0]
                    conn.execute('SELECT setval(%s,%s,false)',(seq,maximum+1))
        command.upgrade(cfg,'0020')
        assert tool.payload_digest(conn,plan['approved_ids'])==plan['expected_payload_sha256'],'Test copy differs from reviewed business payload'
        trace('scope_copied',database=name,batches=18,versions=len(bundle['tables']['dataset_versions']),rows=len(bundle['tables']['dataset_rows']),issues=len(bundle['tables']['data_issues']),events=len(bundle['tables']['issue_events']))
        yield conn,plan,target
    finally:
        if conn:conn.close()
        assert name.startswith('webb_t02c_test_') and len(name)==47
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        admin.dispose();trace('dropped',database=name,test=request.node.name)


def guards(c):
    return {
      'functions':c.execute("SELECT proname,pg_get_functiondef(oid) FROM pg_proc WHERE proname IN ('dg_guard_batch_scope','dg_guard_version_scope','dg_period_is_valid','nv01_check_current') ORDER BY proname").fetchall(),
      'triggers':c.execute("SELECT tgname,pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid IN ('data_batches'::regclass,'dataset_versions'::regclass) AND NOT tgisinternal ORDER BY tgname").fetchall(),
      'indexes':c.execute("SELECT indexname,indexdef FROM pg_indexes WHERE tablename IN ('data_batches','dataset_versions') ORDER BY indexname").fetchall()}


def test_apply_rerun_and_precise_undo(business_copy):
    c,p,_=business_copy;before=guards(c);payload=tool.payload_digest(c,p['approved_ids'])
    receipt=tool.reconcile(c,p)
    assert receipt['changed_ids']==p['approved_ids'] and receipt['guard_restored']
    assert guards(c)==before and tool.payload_digest(c,p['approved_ids'])==payload
    again=tool.reconcile(c,p);assert again['changed_ids']==[]
    undo=tool.reconcile(c,p,'undo',json.loads(json.dumps(receipt)))
    assert undo['changed_ids']==p['approved_ids'] and guards(c)==before
    assert all(state=='LEGACY_UNRECONCILED' for state in undo['after_states'].values())
    assert tool.reconcile(c,p,'undo',receipt)['changed_ids']==[]
    assert tool.payload_digest(c,p['approved_ids'])==payload
    trace('roundtrip_passed',database=c.info.dbname,changed_ids=receipt['changed_ids'],guards_identical=True,payload_identical=True)


def test_copy_accepts_new_csv_and_blocks_unsafe_undo(business_copy):
    c,p,_=business_copy;receipt=tool.reconcile(c,p);bid=75
    batch=c.execute('SELECT dataset_id FROM data_batches WHERE id=%s',(bid,)).fetchone()[0]
    old=c.execute('SELECT id FROM dataset_versions WHERE batch_id=%s ORDER BY id',(bid,)).fetchall()
    current=c.execute('SELECT id FROM dataset_versions WHERE batch_id=%s AND is_current',(bid,)).fetchone()[0]
    header=[r[0] for r in c.execute('SELECT name FROM dataset_columns WHERE dataset_id=%s ORDER BY position',(batch,))]
    rows=[r[0] for r in c.execute('SELECT values FROM dataset_rows WHERE version_id=%s ORDER BY row_number',(current,))]
    s=io.StringIO(newline='');writer=csv.writer(s);writer.writerow(header);writer.writerows(rows)
    command.upgrade(Config(str(Path(__file__).resolve().parents[1]/'alembic.ini')),'0021')
    result=import_version(batch,parse_csv(s.getvalue().encode('utf-8-sig')),'T02C-copy-only.csv',batch_id=bid)
    assert result['version_number']==3 and result['row_count']==len(rows)
    assert c.execute('SELECT id FROM dataset_versions WHERE batch_id=%s AND is_current',(bid,)).fetchall()==[(result['version_id'],)]
    assert c.execute('SELECT count(*) FROM dataset_versions WHERE id=ANY(%s)',([x[0] for x in old],)).fetchone()[0]==len(old)
    # An old0020 receipt must not bypass the0021 revision guard. The separate
    # history-drift test below still verifies the original0020 fingerprint refusal.
    assert tool.payload_digest(c,p['approved_ids'])!=receipt['payload_sha256']
    with pytest.raises(ValueError,match='revision 0020'):tool.reconcile(c,p,'undo',receipt)
    trace('copy_upload_passed',database=c.info.dbname,source_batch=bid,new_version_id=result['version_id'],new_version_number=3,original_qa_uploaded=False)


def test_no_persistent_promotion_bypass(business_copy):
    c,p,_=business_copy;tool.reconcile(c,p)
    held=next(i for i in p['candidate_ids'] if i not in p['approved_ids'])
    for statement,args in [('UPDATE data_batches SET scope_status=\'OFFICIAL\' WHERE id=%s',(held,)),
                           ('UPDATE data_batches SET scope_status=\'LEGACY_UNRECONCILED\' WHERE id=%s',(75,))]:
        with pytest.raises(psycopg.errors.CheckViolation):
            with c.transaction():c.execute(statement,args)
    with pytest.raises(psycopg.errors.UniqueViolation) as exc:
        with c.transaction():c.execute("INSERT INTO data_batches(dataset_id,store_id,period_label,name) SELECT dataset_id,store_id,period_label,'T02C duplicate must fail' FROM data_batches WHERE id=75")
    assert exc.value.diag.constraint_name=='uq_data_batches_official_scope'
    with pytest.raises(psycopg.errors.CheckViolation):
        with c.transaction():c.execute("UPDATE data_batches SET period_label='2027-01' WHERE id=75")


def test_conflict_refuses_atomic_conversion(business_copy):
    c,p,_=business_copy;original=guards(c)
    with c.transaction():c.execute("INSERT INTO data_batches(dataset_id,store_id,period_label,name) SELECT dataset_id,store_id,period_label,'T02C independent conflict fixture' FROM data_batches WHERE id=75")
    with pytest.raises(ValueError,match='collision'):tool.reconcile(c,p)
    assert guards(c)==original
    assert c.execute("SELECT count(*) FROM data_batches WHERE id=ANY(%s) AND scope_status='OFFICIAL'",(p['approved_ids'],)).fetchone()[0]==0


def test_failure_rolls_back_data_and_temporary_guard(business_copy,monkeypatch):
    c,p,_=business_copy;original=guards(c)
    def fail(*args):raise RuntimeError('Test-only conversion finalization failure')
    monkeypatch.setattr(tool,'_restore_guard',fail)
    with pytest.raises(RuntimeError):tool.reconcile(c,p)
    assert guards(c)==original
    assert c.execute("SELECT count(*) FROM data_batches WHERE id=ANY(%s) AND scope_status='OFFICIAL'",(p['approved_ids'],)).fetchone()[0]==0


def test_undo_does_not_demote_preexisting_official_ids(business_copy):
    c,p,_=business_copy;single=copy.deepcopy(p);single['approved_ids']=[p['approved_ids'][0]]
    single['expected_payload_sha256']=tool.payload_digest(c,single['approved_ids'])
    first=tool.reconcile(c,single);second=tool.reconcile(c,p)
    assert second['changed_ids']==p['approved_ids'][1:]
    tool.reconcile(c,p,'undo',second)
    assert c.execute('SELECT scope_status FROM data_batches WHERE id=%s',(single['approved_ids'][0],)).fetchone()[0]=='OFFICIAL'
    assert first['changed_ids']==single['approved_ids']


def test_unapproved_ids_and_history_drift_rejected(business_copy):
    c,p,_=business_copy;forged=copy.deepcopy(p);forged['approved_ids']=[102]
    with pytest.raises(ValueError):tool.reconcile(c,forged)
    with c.transaction():c.execute("UPDATE dataset_rows SET values=jsonb_set(values,'{0}',to_jsonb('TEST COPY DRIFT'::text)) WHERE id=(SELECT min(r.id) FROM dataset_rows r JOIN dataset_versions v ON v.id=r.version_id WHERE v.batch_id=75)")
    with pytest.raises(ValueError,match='drift'):tool.reconcile(c,p)


def test_connection_guards_refuse_other_projects():
    for url in ['postgresql+psycopg://x:x@127.0.0.1:5432/data_catalog','postgresql+psycopg://x:x@127.0.0.1:55432/data_catalog','postgresql+psycopg://x:x@127.0.0.1:55432/another_qa']:
        with pytest.raises(ValueError):tool.check_target(url)