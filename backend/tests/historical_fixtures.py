"""Populate historical schemas at their actual revision, never bypass newer guards."""
from datetime import datetime,timedelta,timezone
from sqlalchemy import MetaData,Table,insert,text


def historical_catalog(engine,*,batches=5,populated_runs=True,viewer=False):
    with engine.begin() as c:
        revision=c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()
        assert revision in ['0015','0017'], 'Historical rows must be created at their historical schema'
        meta=MetaData();tables={name:Table(name,meta,autoload_with=c) for name in ['users','datasets','dataset_columns','source_brands','source_stores','data_batches','dataset_versions','dataset_rows','quality_rules','quality_runs','quality_violations']}
        def add(table,**values):
            t=tables[table];return c.execute(insert(t).values(**values).returning(t.c.id)).scalar_one()
        owner=add('users',username='historical_owner',password_hash='not-a-login',role='data_owner')
        if viewer:add('users',username='retained_viewer',password_hash='not-a-login',role='viewer')
        if revision=='0017':c.execute(text("SELECT set_config('app.audit_user_id',:uid,true)"),{'uid':str(owner)})
        ds=add('datasets',name='Historical inventory',description='Preserved historical fixture',data_classification='TEST',owner_user_id=owner)
        field={'dataset_id':ds,'name':'code','position':1,'description':'Original historical field'}
        if 'data_type' in tables['dataset_columns'].c:field['data_type']='text'
        add('dataset_columns',**field)
        brand=add('source_brands',code='HISTORY',name='Historical brand');scopes=[]
        for i in range(batches):
            store=add('source_stores',brand_id=brand,code='HISTORY_'+str(i),name='Historical store '+str(i))
            bid=add('data_batches',dataset_id=ds,name='Historical intake '+str(i),store_id=store,period_label='2026-11')
            rule=add('quality_rules',dataset_id=ds,batch_id=bid,name='Historical code required',rule_type='required',columns=['code'],config={},is_active=True)
            versions=[];number=2 if batches==5 and i in [0,4] else 1
            for n in range(1,number+1):
                vid=add('dataset_versions',dataset_id=ds,batch_id=bid,version_number=n,is_current=n==number,original_filename=f'history-{i}-{n}.csv',file_size_bytes=15,row_count=3,inferred_types=[]);versions.append(vid)
                for row,value in enumerate(['A','','C'],1):add('dataset_rows',version_id=vid,row_number=row,values=[value])
            if populated_runs:
                start=datetime(2026,11,1,tzinfo=timezone.utc)+timedelta(seconds=i)
                payload={'dataset_version_id':versions[0],'status':'completed','engine_version':'historical-fixture','rule_snapshot':[{'id':rule,'name':'Historical code required','rule_type':'required','columns':['code'],'config':{}}],'started_at':start,'finished_at':start+timedelta(seconds=1),'total_rows':3,'error_row_count':1,'violation_count':1,'error_row_rate':'33.3333'}
                if 'batch_id' in tables['quality_runs'].c:payload['batch_id']=bid
                rid=add('quality_runs',**payload)
                add('quality_violations',run_id=rid,rule_id_snapshot=rule,rule_type='required',rule_order=1,row_number=2,columns=['code'],values=[''],error_code='REQUIRED_MISSING',message='Historical missing code')
            scopes.append((bid,versions[0]))
        return ds,scopes

def migrated_unassigned_scope(engine):
    """Create pre-0020 history, then migrate normally; no guard replacement."""
    from pathlib import Path
    from alembic import command
    from alembic.config import Config
    assert engine.url.database.startswith('webb_import_test_')
    with engine.connect() as c:assert c.execute(text('SELECT count(*) FROM datasets')).scalar_one()==0
    cfg=Config(str(Path(__file__).resolve().parents[1]/'alembic.ini'))
    command.downgrade(cfg,'0019')
    with engine.begin() as c:
        ds=c.execute(text("INSERT INTO datasets(name,data_classification) VALUES('Migrated unassigned history','BUSINESS') RETURNING id")).scalar_one()
        batch=c.execute(text("INSERT INTO data_batches(dataset_id,name) VALUES(:ds,'Legacy unknown') RETURNING id"),{'ds':ds}).scalar_one()
    command.upgrade(cfg,'0023')
    return ds,batch
