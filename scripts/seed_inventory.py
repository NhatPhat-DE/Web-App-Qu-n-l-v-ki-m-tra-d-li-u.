"""Seed Tồn kho chạy lặp an toàn, chỉ dùng database demo riêng."""
from pathlib import Path
from contextlib import contextmanager
from uuid import uuid4
import argparse,os,sys,secrets,json
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,select,insert,text
from sqlalchemy.engine import make_url
import re
from app.config import get_database_url
from app.models import User,Dataset,DatasetColumn,Store,DataBatch,QualityRule,DatasetVersion,QualityRun
from app.services import suppliers,data_batches
from app.services.dataset_metadata import create_dataset
from app.services.dataset_import import import_version
from app.services.csv_reader import parse_csv
from app.services.quality_rules import create_rule
from app.services.quality_execution import execute_run
from app.services.accounts import hash_password
from app.services.audit_context import actor_id

RAW='ma_hang,ten_hang,ngay_kiem_ke,so_luong\nHH001,,2026-02-30,10\nHH001,Cà phê hạt,2026-11-01,20\nHH003,Sữa tươi,2026-11-01,30\n'.encode()
CLEAN='ma_hang,ten_hang,ngay_kiem_ke,so_luong\nHH001,Trà xanh,2026-11-01,10\nHH002,Cà phê hạt,2026-11-01,20\nHH003,Sữa tươi,2026-11-01,30\n'.encode()
FIELDS=[('ma_hang','text','Mã hàng do chi nhánh cung cấp.'),('ten_hang','text','Tên hàng trong tệp kiểm kê.'),('ngay_kiem_ke','date','Ngày kiểm kê theo ISO YYYY-MM-DD.'),('so_luong','integer','Số lượng ghi nhận trong tệp nguồn.')]
STORES=[('INV_NH','Nguyễn Huệ'),('INV_ND','Nguyễn Du'),('INV_LD','Lê Duẩn'),('INV_HBT','Hai Bà Trưng'),('INV_NTMK','Nguyễn Thị Minh Khai')]
RULES=[dict(name='Tên hàng bắt buộc',rule_type='required',columns=['ten_hang'],config={}),dict(name='Mã hàng duy nhất',rule_type='unique',columns=['ma_hang'],config={}),dict(name='Ngày kiểm kê đúng ISO',rule_type='date_format',columns=['ngay_kiem_ke'],config={'format':'YYYY-MM-DD'})]


def seed_inventory(expected_database,owner_username='inventory_owner',database_url=None):
    configured=make_url(get_database_url())
    url=make_url(database_url) if database_url is not None else configured
    if url!=configured:
        raise RuntimeError('TEST_CONFIGURATION_MISMATCH: explicit URL must match isolated DATABASE_URL used by services.')
    # Test/demo allowlist is independent of any live environment credentials.
    if url.database!=expected_database or not re.fullmatch(r'webb_(?:import_test_|demo_|t11b_)[A-Za-z0-9_]+',expected_database or ''):
        raise RuntimeError('Seed chỉ chạy trên database demo/thử riêng được chỉ định rõ; không dùng database ứng dụng.')
    engine=create_engine(url,hide_parameters=True)
    try:
        with engine.connect() as lock:
            lock.execute(text('SELECT pg_advisory_lock(170017)'));lock.commit()
            try:
                with engine.begin() as c:
                    user=c.execute(select(User).where(User.username==owner_username)).mappings().first()
                    if user is None:
                        uid=c.execute(insert(User).values(username=owner_username,password_hash=hash_password(secrets.token_urlsafe(24)),role='data_owner').returning(User.id)).scalar_one()
                    else:uid=user['id']
                    steward_name=owner_username+'_steward'
                    steward=c.execute(select(User.id).where(User.username==steward_name)).scalar_one_or_none()
                    if steward is None:steward=c.execute(insert(User).values(username=steward_name,password_hash=hash_password(secrets.token_urlsafe(24)),role='data_steward').returning(User.id)).scalar_one()
                    existing=c.execute(select(Dataset).where(Dataset.name=='Tồn kho',Dataset.is_deleted.is_(False))).mappings().first()
                    if existing and (existing['data_classification']!='TEST' or existing['catalog_manager_user_id']!=steward):
                        raise RuntimeError('Bộ dữ liệu Tồn kho không thuộc seed này; không ghi đè.')
                actor=dict(user_id=steward,username=steward_name,role='data_steward');token=actor_id.set(steward)
                from app.services.ownership import request_actor
                scope_token=request_actor.set(actor)
                try:
                    ds=existing['id'] if existing else create_dataset(dict(name='Tồn kho',description='Dữ liệu minh họa kiểm tra tệp kiểm kê từ năm chi nhánh; không dùng cho báo cáo nghiệp vụ.',catalog_manager_user_id=steward,data_classification='TEST',columns=[dict(name=n,data_type=t,description=d) for n,t,d in FIELDS]))['id']
                    for r in RULES:
                        with engine.connect() as c:found=c.execute(select(QualityRule.id).where(QualityRule.dataset_id==ds,QualityRule.batch_id.is_(None),QualityRule.name==r['name'])).first()
                        if not found:create_rule(ds,{**r,'is_active':True})
                    batches=[]
                    for index,(code,label) in enumerate(STORES):
                        with engine.connect() as c:store=c.execute(select(Store.id).where(Store.code==code)).scalar_one_or_none()
                        if store is None:store=suppliers.create_branch(dict(code=code,name='Chi nhánh '+label),actor)['id']
                        name='Kiểm kê tháng 11/2026 — '+label
                        with engine.connect() as c:b=c.execute(select(DataBatch.id).where(DataBatch.dataset_id==ds,DataBatch.name==name)).scalar_one_or_none()
                        if b is None:b=data_batches.create_batch(ds,dict(name=name,store_id=store,period_label='2026-11',assigned_owner_user_id=uid,copy_template_rules=True),actor)['id']
                        stages=[(CLEAN if index==2 else RAW,index!=3)]
                        if index in (0,4):stages.append((CLEAN,index==0))
                        for number,(content,check) in enumerate(stages,1):
                            with engine.connect() as c:v=c.execute(select(DatasetVersion.id).where(DatasetVersion.batch_id==b,DatasetVersion.version_number==number)).scalar_one_or_none()
                            if v is None:v=import_version(ds,parse_csv(content),f'kiem-ke-v{number}.csv',b)['version_id']
                            with engine.connect() as c:done=c.execute(select(QualityRun.id).where(QualityRun.dataset_version_id==v,QualityRun.status=='completed')).first()
                            if check and not done:execute_run(ds,v)
                        batches.append(b)
                    return dict(dataset_id=ds,batch_ids=batches,classification='TEST',versions=7,runs=5,expected_current=dict(total_rows=9,violated_rows_count=2,total_violations_count=4))
                finally:request_actor.reset(scope_token);actor_id.reset(token)
            finally:lock.execute(text('SELECT pg_advisory_unlock(170017)'));lock.commit()
    finally:engine.dispose()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--database',required=True);parser.add_argument('--owner-username',default='inventory_owner');args=parser.parse_args()
    if not args.database.startswith('webb_demo_') or not args.database.replace('_','').isalnum():raise SystemExit('Tên database demo phải bắt đầu webb_demo_ và chỉ dùng chữ/số/gạch dưới.')
    base=make_url(get_database_url());assert args.database!=base.database
    admin=create_engine(base,isolation_level='AUTOCOMMIT',hide_parameters=True)
    with admin.connect() as c:
        if not c.execute(text('SELECT 1 FROM pg_database WHERE datname=:n'),{'n':args.database}).first():c.execute(text(f'CREATE DATABASE "{args.database}"'))
    admin.dispose();os.environ['DATABASE_URL']=base.set(database=args.database).render_as_string(hide_password=False)
    from alembic import command
    from alembic.config import Config
    command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'head')
    print(json.dumps(seed_inventory(args.database,args.owner_username),ensure_ascii=False,indent=2))

if __name__=='__main__':main()
