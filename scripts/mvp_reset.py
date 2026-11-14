"""Explicitly authorized MVP reset. Backup/restore verification precedes DELETE."""
from pathlib import Path
from datetime import datetime
from uuid import uuid4
import hashlib,json,subprocess,sys,zipfile
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,inspect,MetaData,text
from sqlalchemy.engine import make_url
from app.config import get_database_url
from nv01_migrate import snapshot

def main():
    assert sys.argv[1:]==['--execute'], 'Explicit --execute required'
    url=make_url(get_database_url());engine=create_engine(url,hide_parameters=True)
    protected={'users','user_sessions','alembic_version'}
    business={'datasets','dataset_columns','data_batches','dataset_versions','dataset_rows','quality_rules','quality_runs','quality_violations','dataset_identity_configs','workflow_reconciliations','data_issues','issue_events','issue_observations','reconciliation_items','batch_events','source_brands','source_stores','source_events'}
    metadata=MetaData();metadata.reflect(engine)
    assert set(metadata.tables)==protected|business,'Unknown tables: audit before reset'
    before=snapshot(engine)
    with engine.connect() as c:
        head=c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()
        datasets=[dict(r) for r in c.execute(text('SELECT id,name FROM datasets ORDER BY id')).mappings()]
    folder=ROOT/'.backups'/('mvp-reset-'+datetime.now().strftime('%Y%m%d-%H%M%S'));folder.mkdir(parents=True)
    dump=folder/'database.dump'
    with dump.open('wb') as f:
        r=subprocess.run(['docker','exec','webb-postgres-1','sh','-c','pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'],stdout=f,stderr=subprocess.PIPE)
    assert r.returncode==0 and dump.stat().st_size>100,'Backup failed: nothing deleted'
    restore_name='webb_mvp_restore_'+uuid4().hex
    admin=create_engine(url,isolation_level='AUTOCOMMIT',hide_parameters=True)
    try:
        with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{restore_name}"'))
        with dump.open('rb') as f:r=subprocess.run(['docker','exec','-i','webb-postgres-1','sh','-c','pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1"','restore',restore_name],stdin=f,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        assert r.returncode==0,'Restore verification failed: nothing deleted'
        restored=create_engine(url.set(database=restore_name),hide_parameters=True)
        try:assert snapshot(restored)==before,'Restored content mismatch'
        finally:restored.dispose()
    finally:
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{restore_name}"'))
        admin.dispose()
    # Current application stores source content in dataset_rows, not disk paths.
    # Only explicit upload roots are considered; fixtures/source/backups are excluded.
    upload_roots=[ROOT/'uploads',ROOT/'backend/uploads',ROOT/'backend/storage/uploads']
    files=[]
    for root in upload_roots:
        if root.exists():
            for p in root.rglob('*'):
                if p.is_file():
                    assert p.resolve().is_relative_to(root.resolve()) and root.resolve().is_relative_to(ROOT)
                    files.append(p)
    with zipfile.ZipFile(folder/'uploads.zip','w',zipfile.ZIP_DEFLATED) as z:
        for p in files:z.write(p,p.relative_to(ROOT).as_posix())
    with zipfile.ZipFile(folder/'uploads.zip') as z:assert z.testzip() is None
    manifest=dict(migration=head,before=before,datasets=datasets,delete_tables=sorted(business),foreign_keys={t:inspect(engine).get_foreign_keys(t) for t in business},files=[dict(path=p.relative_to(ROOT).as_posix(),sha256=hashlib.sha256(p.read_bytes()).hexdigest()) for p in files],storage='CSV source values persisted in dataset_rows; no filesystem path columns',restore_verified=True)
    (folder/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2,default=str),encoding='utf-8')
    # Save concrete restoration instructions before opening the destructive transaction.
    (folder/'RESTORE.md').write_text('''# Restore into a separate database first
Stop the local backend. Keep the current database for comparison. Create a new database using the same PostgreSQL account; do not overwrite a running database.
From Python, run subprocess.run(["docker","exec","-i","webb-postgres-1","sh","-c",'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1"',"restore",NEW_DATABASE], stdin=open(DUMP_PATH,"rb"), check=True).
Verify restored table counts/hashes against manifest.json (scripts/nv01_migrate.snapshot). The dump includes users, sessions, migrations and all CSV source rows/results.
Read uploads.zip and verify hashes before restoring individual listed files within the workspace; never extract over source/fixtures/environment files. If empty, source content is entirely in the database.
Only after verification, switch backend DATABASE_URL locally to the restored database, preserve credentials securely, and restart backend. To use the historical workflow UI, also check out the matching historical source; this backup contains data, not a source-code rollback.
''',encoding='utf-8')
    with engine.begin() as c:
        c.execute(text('LOCK TABLE '+','.join('"'+t+'"' for t in sorted(metadata.tables))+' IN EXCLUSIVE MODE'))
        # Backend is stopped by the caller; reject any intervening data changes.
        for t,proof in before.items():
            cols=','.join('"'+n+'"' for n in proof['columns'])
            rows=c.execute(text(f'SELECT row_to_json(t)::text FROM (SELECT {cols} FROM "{t}" ORDER BY id) t')).scalars().all()
            assert len(rows)==proof['count'] and hashlib.sha256('\n'.join(rows).encode()).hexdigest()==proof['sha256'],'Data changed since backup'
        for table in reversed(metadata.sorted_tables):
            if table.name in business:c.execute(table.delete())
        assert all(c.execute(text(f'SELECT count(*) FROM "{t}"')).scalar_one()==0 for t in business)
    # No persisted upload paths are referenced after all business rows are gone.
    for p in files:p.unlink()
    after=snapshot(engine)
    assert all(after[t]==before[t] for t in ['users','user_sessions'])
    with engine.connect() as c:assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()==head
    result=dict(backup=str(folder),deleted={t:before[t]['count'] for t in sorted(business)},protected_unchanged=True,files_removed=len(files),after=after)
    (folder/'result.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    (ROOT/'.runtime/mvp-reset.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k!='after'}))

if __name__=='__main__':main()
