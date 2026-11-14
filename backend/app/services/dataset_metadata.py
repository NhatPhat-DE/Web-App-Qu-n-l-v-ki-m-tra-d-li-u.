from datetime import datetime, timezone
from sqlalchemy import select, update, insert
from app.models import Dataset, DatasetColumn, DataBatch, User
from app.services.quality_rules import rule_connection
from app.services.dataset_catalog import CatalogNotFound


def create_dataset(metadata: dict) -> dict:
    metadata=dict(metadata)
    columns=metadata.pop('columns',None)
    if columns is not None:
        names=[col['name'] for col in columns]
        if not names or any(not n.strip() or '\x00' in n for n in names) or len(set(names))!=len(names):raise ValueError('Tên cột phải có nội dung, không trùng và không chứa NUL.')
    with rule_connection() as connection:
        validate_owner(connection,metadata)
        created=dict(connection.execute(
            insert(Dataset).values(**metadata).returning(*Dataset.__table__.columns)
        ).mappings().one())
        if columns:connection.execute(insert(DatasetColumn),[dict(dataset_id=created['id'],position=i,**col) for i,col in enumerate(columns,1)])
        return created


def patch_dataset(dataset_id, changes):
    with rule_connection() as connection:
        validate_owner(connection,changes)
        if connection.execute(select(Dataset.id).where(Dataset.id == dataset_id).with_for_update()).first() is None:
            raise CatalogNotFound()
        return dict(connection.execute(update(Dataset).where(Dataset.id == dataset_id)
            .values(**changes, updated_at=datetime.now(timezone.utc))
            .returning(*Dataset.__table__.columns)).mappings().one())


def patch_column(dataset_id, column_id, changes):
    with rule_connection() as connection:
        if connection.execute(select(Dataset.id).where(Dataset.id == dataset_id).with_for_update()).first() is None:
            raise CatalogNotFound()
        if connection.execute(select(DataBatch.id).where(DataBatch.dataset_id==dataset_id,DataBatch.business_state=='COMPLETED')).first():
            from app.services.issue_workflow import reject
            reject(409,'BATCH_COMPLETED','Cần mở lại đợt hoàn tất trước khi đổi mô tả cấu trúc được dùng trong kiểm tra.')
        column = connection.execute(select(DatasetColumn.id).where(DatasetColumn.id == column_id,
                                     DatasetColumn.dataset_id == dataset_id)).first()
        if column is None:
            raise CatalogNotFound()
        result = connection.execute(update(DatasetColumn).where(DatasetColumn.id == column_id)
                                    .values(**changes).returning(*DatasetColumn.__table__.columns)).mappings().one()
        connection.execute(update(Dataset).where(Dataset.id == dataset_id).values(updated_at=datetime.now(timezone.utc)))
        return dict(result)


def validate_owner(c,values):
    if values.get("owner_user_id") is not None and not c.execute(select(User.id).where(User.id==values["owner_user_id"],User.is_active,User.role.in_(["admin","data_steward","data_owner"]))).first():raise ValueError("Tài khoản Owner phải đang hoạt động và có vai trò phụ trách dữ liệu.")
