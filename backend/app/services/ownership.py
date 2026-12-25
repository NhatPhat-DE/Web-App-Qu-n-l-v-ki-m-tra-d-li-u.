"""Explicit, request-scoped batch authorization; legacy dataset owners grant no access."""
from contextvars import ContextVar
from fastapi import HTTPException
from sqlalchemy import select,true
from app.models import Dataset,DataBatch,User

request_actor=ContextVar('t04_request_actor',default=None)

def actor_or_current(actor=None):
    return actor if actor is not None else request_actor.get()

def batch_predicate(actor=None):
    actor=actor_or_current(actor)
    return DataBatch.assigned_owner_user_id==actor['user_id'] if actor and actor['role']=='data_owner' else true()

def visible_batch_ids(actor=None):
    return select(DataBatch.id).where(batch_predicate(actor)).correlate(None)

def dataset_predicate(actor=None):
    actor=actor_or_current(actor)
    return Dataset.id.in_(select(DataBatch.dataset_id).where(batch_predicate(actor))) if actor and actor['role']=='data_owner' else true()

def assert_batch_access(c,dataset_id,batch_id,actor=None,lock=False):
    actor=actor_or_current(actor)
    query=select(DataBatch.id,DataBatch.assigned_owner_user_id).where(DataBatch.id==batch_id,DataBatch.dataset_id==dataset_id)
    if lock:query=query.with_for_update(read=True)
    row=c.execute(query).first()
    if row is None:raise HTTPException(404,detail={'code':'NOT_FOUND','message':'Không tìm thấy đợt phù hợp.'})
    if actor and actor['role']=='data_owner' and row.assigned_owner_user_id!=actor['user_id']:
        raise HTTPException(403,detail={'code':'BATCH_OWNER_REQUIRED','message':'Bạn chỉ được truy cập và thao tác trên đợt được phân công.'})
    return row

def validate_assignee(c,user_id):
    row=c.execute(select(User.id,User.role,User.is_active).where(User.id==user_id).with_for_update(read=True)).first() if user_id else None
    if row is None or row.role!='data_owner' or not row.is_active:
        raise HTTPException(422,detail={'code':'INVALID_BATCH_OWNER','message':'Chọn một tài khoản Data Owner đang hoạt động để phụ trách đợt.'})

def assignment_info(c,row):
    result=dict(row);uid=result.get('assigned_owner_user_id')
    owner=c.execute(select(User.username,User.display_name).where(User.id==uid)).first() if uid else None
    result['assigned_owner_username']=owner.username if owner else None
    result['assigned_owner_display_name']=owner.display_name if owner else None
    return result
