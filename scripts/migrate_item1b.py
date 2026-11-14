"""Sao lưu/restore kiểm chứng trước khi nâng database ứng dụng lên0017."""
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
    with engine.connect() as c:
        assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()=='0016'
        duplicates=c.execute(text('SELECT lower(name),array_agg(id ORDER BY id),array_agg(name ORDER BY id) FROM datasets GROUP BY lower(name) HAVING count(*)>1')).all()
        if duplicates:raise RuntimeError('Tên trùng; dừng trước migration: '+repr(duplicates))
    before=snapshot(engine);folder=ROOT/'.backups'/('item1b-'+datetime.now().strftime('%Y%m%d-%H%M%S'));folder.mkdir(parents=True)
    dump=folder/'database.dump'
    with dump.open('wb') as output:r=subprocess.run(['docker','exec','webb-postgres-1','sh','-c','pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'],stdout=output,stderr=subprocess.PIPE)
    assert r.returncode==0 and dump.stat().st_size>100
    admin=create_engine(url,isolation_level='AUTOCOMMIT',hide_parameters=True);name='webb_item1b_restore_'+uuid4().hex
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
    (folder/'RESTORE.md').write_text('Restore database.dump into a separate database using binary stdin to docker exec -i pg_restore. Compare hashes with scripts/nv01_migrate.snapshot. Dump is at0016. Do not overwrite the running database. Switch DATABASE_URL only after checking, with matching code or upgrade0017. Downgrade0017 on populated DB retains additive schema and audit evidence; it is a compatibility rollback, not destructive schema removal. CSV values are inside PostgreSQL; no source files removed.\n',encoding='utf-8')
    assert snapshot(engine)==before,'Dữ liệu thay đổi trong lúc backup; chưa migration'
    command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
    assert snapshot(engine,before)==before
    result=dict(backup=str(folder),restore_verified=True,original_rows_unchanged=True,migration='0017')
    (folder/'result.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    (ROOT/'.runtime/item1b-migration.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result))

if __name__=='__main__':main()
