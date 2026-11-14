"""Backup, restore-verify, then add stable numbers without altering original cells."""
from pathlib import Path
from datetime import datetime
from uuid import uuid4
import json,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,text
from sqlalchemy.engine import make_url
from app.config import get_database_url
from nv01_migrate import snapshot
from alembic import command
from alembic.config import Config

def main():
    url=make_url(get_database_url());engine=create_engine(url,hide_parameters=True)
    with engine.connect() as c:assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()=='0015'
    before=snapshot(engine);folder=ROOT/'.backups'/('run-numbers-'+datetime.now().strftime('%Y%m%d-%H%M%S'));folder.mkdir(parents=True)
    dump=folder/'database.dump'
    with dump.open('wb') as output:r=subprocess.run(['docker','exec','webb-postgres-1','sh','-c','pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'],stdout=output,stderr=subprocess.PIPE)
    assert r.returncode==0 and dump.stat().st_size>100
    admin=create_engine(url,isolation_level='AUTOCOMMIT',hide_parameters=True);name='webb_number_restore_'+uuid4().hex
    try:
        with admin.connect() as c:c.execute(text(f'CREATE DATABASE "{name}"'))
        with dump.open('rb') as source:r=subprocess.run(['docker','exec','-i','webb-postgres-1','sh','-c','pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1"','restore',name],stdin=source,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        assert r.returncode==0
        restored=create_engine(url.set(database=name),hide_parameters=True)
        try:assert snapshot(restored)==before
        finally:restored.dispose()
    finally:
        with admin.connect() as c:c.execute(text(f'DROP DATABASE IF EXISTS "{name}"'))
        admin.dispose()
    (folder/'manifest.json').write_text(json.dumps(dict(before=before,restore_verified=True),indent=2),encoding='utf-8')
    (folder/'RESTORE.md').write_text('Restore database.dump with docker exec -i pg_restore into a separate database using binary stdin (see MVP_RESET_HANDOVER.md). Verify hashes with scripts/nv01_migrate.snapshot. Never overwrite the running database. This dump includes all original data, users, migration0015 and CSV rows; uploaded content is stored in PostgreSQL. No files removed. Switch local DATABASE_URL only after verification, together with matching pre0016 code if rolling back.\n',encoding='utf-8')
    assert snapshot(engine)==before,'Data changed during backup; migration cancelled'
    command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'0016')
    assert snapshot(engine,before)==before,'An original cell changed'
    with engine.connect() as c:
        assignment=[dict(r) for r in c.execute(text('SELECT id,batch_id,batch_run_number FROM quality_runs ORDER BY batch_id,batch_run_number')).mappings()]
    result=dict(backup=str(folder),original_cells_unchanged=True,migration='0016',assignment=assignment)
    (folder/'result.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    (ROOT/'.runtime/run-number-migration.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result))

if __name__=='__main__':main()
