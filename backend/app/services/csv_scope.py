"""CSV MVP write locks and shared HTTP rejection helper."""
from fastapi import HTTPException
from sqlalchemy import select
from app.models import Dataset, DataBatch
from app.services.dataset_catalog import CatalogNotFound


def reject(status, code, message):
    raise HTTPException(status, detail={'code': code, 'message': message})


def lock_batch(c, dataset_id, batch_id, **_):
    if not c.execute(select(Dataset.id).where(Dataset.id == dataset_id, Dataset.is_deleted.is_(False)).with_for_update()).first():
        raise CatalogNotFound()
    row = c.execute(select(DataBatch).where(DataBatch.id == batch_id, DataBatch.dataset_id == dataset_id).with_for_update()).mappings().first()
    if not row:
        raise CatalogNotFound()
    return dict(row)


def assert_batch_open(c, batch_id):
    row = c.execute(select(DataBatch).where(DataBatch.id == batch_id).with_for_update()).mappings().first()
    if not row:
        raise CatalogNotFound()
    return dict(row)
