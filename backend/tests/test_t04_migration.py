"""T04 full Alembic round trips, plus a lossless refusal with assignment metadata."""
from pathlib import Path
import hashlib
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from test_dataset_import import isolated_database


def fp(engine,exclude_new=False):
    out={}
    with engine.connect() as c:
        for name in ['users','datasets','data_batches','dataset_columns','dataset_versions','dataset_rows']:
            removed={'users':['display_name'],'datasets':['catalog_manager_user_id'],'data_batches':['assigned_owner_user_id'],'dataset_columns':['unit']}.get(name,[]) if exclude_new else []
            minus=''.join("-'"+key+"'" for key in removed)
            rows=list(c.execute(text(f'SELECT (to_jsonb(t){minus})::text AS r FROM {name} t ORDER BY r')).scalars())
            out[name]=(len(rows),hashlib.sha256(('\n'.join(rows)+'\n').encode()).hexdigest())
    return out


def test_0021_roundtrip_and_guarded_downgrade(isolated_database):
    e=isolated_database;assert e.url.database.startswith('webb_import_test_');cfg=Config(str(Path(__file__).resolve().parents[1]/'alembic.ini'))
    command.downgrade(cfg,'0020')
    with e.begin() as c:
        owner=c.execute(text("INSERT INTO users(username,password_hash,role) VALUES('t04_historical_owner','disabled fixture','data_owner') RETURNING id")).scalar_one()
        brand=c.execute(text("INSERT INTO source_brands(code,name) VALUES('MIG21','Migration TEST') RETURNING id")).scalar_one()
        store=c.execute(text("INSERT INTO source_stores(brand_id,code,name) VALUES(:brand,'MIG21','Migration TEST') RETURNING id"),{'brand':brand}).scalar_one()
        ds=c.execute(text("INSERT INTO datasets(name,data_classification,owner_user_id) VALUES('NT-T04 migration legacy','TEST',:owner) RETURNING id"),{'owner':owner}).scalar_one()
        bid=c.execute(text("INSERT INTO data_batches(dataset_id,store_id,period_label,name) VALUES(:ds,:store,'2027-01','Historical unassigned') RETURNING id"),{'ds':ds,'store':store}).scalar_one()
        c.execute(text("INSERT INTO dataset_columns(dataset_id,name,position) VALUES(:ds,'code',1)"),{'ds':ds})
        v=c.execute(text("INSERT INTO dataset_versions(dataset_id,batch_id,version_number,is_current,original_filename,file_size_bytes,row_count,inferred_types) VALUES(:ds,:bid,1,true,'history.csv',9,1,'[]') RETURNING id"),{'ds':ds,'bid':bid}).scalar_one()
        c.execute(text("INSERT INTO dataset_rows(version_id,row_number,values) VALUES(:v,1,'[\"NL001\"]')"),{'v':v})
    old=fp(e)
    command.upgrade(cfg,'0021');assert fp(e,True)==old
    with e.connect() as c:assert c.execute(text('SELECT assigned_owner_user_id FROM data_batches WHERE id=:bid'),{'bid':bid}).scalar_one() is None
    command.downgrade(cfg,'0020');assert fp(e)==old
    command.upgrade(cfg,'0021')
    with e.begin() as c:c.execute(text('UPDATE data_batches SET assigned_owner_user_id=:owner WHERE id=:bid'),{'owner':owner,'bid':bid})
    assigned=fp(e)
    with pytest.raises(RuntimeError,match='T04_DOWNGRADE_HAS_METADATA'):command.downgrade(cfg,'0020')
    assert fp(e)==assigned
    with e.connect() as c:
        assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()=='0021'
        assert c.execute(text('SELECT assigned_owner_user_id FROM data_batches WHERE id=:bid'),{'bid':bid}).scalar_one()==owner
