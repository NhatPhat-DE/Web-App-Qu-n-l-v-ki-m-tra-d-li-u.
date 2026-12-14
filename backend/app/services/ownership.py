"""Kiểm tra lại Owner trong transaction, tránh dùng quyền đã cũ sau khi đổi người phụ trách."""
from fastapi import HTTPException
from sqlalchemy import select
from app.models import Dataset


def assert_dataset_owner(connection,dataset_id,actor):
    if not actor or actor['role']!='data_owner':
        return
    owner=connection.execute(select(Dataset.owner_user_id).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False)).with_for_update(read=True)).first()
    if owner is None:
        raise HTTPException(404,detail={'code':'NOT_FOUND','message':'Không tìm thấy bộ dữ liệu.'})
    if owner.owner_user_id!=actor['user_id']:
        raise HTTPException(403,detail={'code':'DATASET_OWNER_REQUIRED','message':'Bạn chỉ được cập nhật bộ dữ liệu được giao cho mình làm Owner.'})
