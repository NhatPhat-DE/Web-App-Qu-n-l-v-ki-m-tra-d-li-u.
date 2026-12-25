"""Catalogue stewardship is distinct from immutable creation and batch reporting rights."""
from sqlalchemy import select,func
from app.models import User,AuditLog
from app.services.ownership import request_actor
from app.services.csv_scope import reject


def validate_manager(c,uid):
    row=c.execute(select(User.id,User.role,User.is_active).where(User.id==uid).with_for_update(read=True)).first() if uid else None
    if row is None or row.role!='data_steward' or not row.is_active:
        reject(422,'INVALID_CATALOG_STEWARD','Chọn một Data Steward đang hoạt động làm Người quản trị bộ dữ liệu.')


def creation_values(c,metadata):
    actor=request_actor.get();values=dict(metadata);uid=values.get('catalog_manager_user_id')
    if actor:
        if actor['role']=='data_steward':
            if uid is not None and uid!=actor['user_id']:reject(403,'STEWARD_CREATES_FOR_SELF','Data Steward tạo bộ dữ liệu mặc định phụ trách chính bộ dữ liệu đó; sử dụng chuyển giao khi cần đổi trách nhiệm.')
            uid=actor['user_id']
        elif actor['role']=='admin':
            if uid is None:reject(422,'CATALOG_STEWARD_REQUIRED','Admin tạo thay cần chọn Data Steward đang hoạt động để quản trị bộ dữ liệu.')
        else:reject(403,'FORBIDDEN','Chỉ Admin hoặc Data Steward được tạo bộ dữ liệu.')
        values['created_by_user_id']=actor['user_id']
    if uid is not None:validate_manager(c,uid)
    values['catalog_manager_user_id']=uid
    return values


def validate_transfer(c,dataset,changes):
    if 'catalog_manager_user_id' not in changes:return
    uid=changes['catalog_manager_user_id'];validate_manager(c,uid)
    actor=request_actor.get()
    if actor and actor['role']=='data_steward' and dataset['catalog_manager_user_id']!=actor['user_id'] and not(dataset['catalog_manager_user_id'] is None and uid==actor['user_id']):
        reject(403,'CATALOG_MANAGER_REQUIRED','Chỉ Data Steward đang phụ trách hoặc Admin được chuyển giao trách nhiệm quản trị; liên hệ Admin nếu người cũ đã nghỉ việc/bị khóa.')
    if actor and actor['role'] not in {'admin','data_steward'}:reject(403,'FORBIDDEN','Không có quyền chuyển giao quản trị bộ dữ liệu.')


def public_person(c,uid):
    row=c.execute(select(User.id,User.username,User.display_name,User.is_active,User.role).where(User.id==uid)).mappings().first() if uid else None
    return dict(row) if row else None


def fields(c,dataset):
    creator_id=dataset.get('created_by_user_id');source='recorded' if creator_id else 'not_recorded'
    if creator_id is None:
        audits=c.execute(select(AuditLog.user_id).where(AuditLog.object_type=='datasets',AuditLog.object_id==dataset['id'],AuditLog.action=='CREATE')).scalars().all()
        if len(audits)==1 and audits[0] is not None:creator_id=audits[0];source='audit_create'
    creator=public_person(c,creator_id);manager=public_person(c,dataset['catalog_manager_user_id'])
    return {'created_by_user_id':creator_id,'created_by_username':creator['username'] if creator else None,'creator_source':source,'creator':creator,'catalog_manager_username':manager['username'] if manager else None,'catalog_manager':manager}
