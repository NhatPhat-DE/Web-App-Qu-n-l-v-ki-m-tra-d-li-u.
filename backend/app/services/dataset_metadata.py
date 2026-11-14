from datetime import datetime, timezone
from sqlalchemy import select, update, insert, delete, func
from app.models import Dataset, DatasetColumn, DataBatch, User, QualityRule, DatasetVersion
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
        check_name(connection,metadata["name"])
        created=dict(connection.execute(
            insert(Dataset).values(**metadata).returning(*Dataset.__table__.columns)
        ).mappings().one())
        if columns:connection.execute(insert(DatasetColumn),[dict(dataset_id=created['id'],position=i,**col) for i,col in enumerate(columns,1)])
        return created


def patch_dataset(dataset_id, changes):
    with rule_connection() as connection:
        validate_owner(connection,changes)
        if connection.execute(select(Dataset.id).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first() is None:
            raise CatalogNotFound()
        if "name" in changes:check_name(connection,changes["name"],dataset_id)
        return dict(connection.execute(update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False))
            .values(**changes, updated_at=datetime.now(timezone.utc))
            .returning(*Dataset.__table__.columns)).mappings().one())


def patch_column(dataset_id, column_id, changes):
    with rule_connection() as connection:
        if connection.execute(select(Dataset.id).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first() is None:
            raise CatalogNotFound()
        if connection.execute(select(DataBatch.id).where(DataBatch.dataset_id==dataset_id,DataBatch.business_state=='COMPLETED')).first():
            from app.services.issue_workflow import reject
            reject(409,'BATCH_COMPLETED','Cần mở lại đợt hoàn tất trước khi đổi mô tả cấu trúc được dùng trong kiểm tra.')
        column = connection.execute(select(DatasetColumn).where(DatasetColumn.id == column_id,
                                     DatasetColumn.dataset_id == dataset_id)).mappings().first()
        if column is None:
            raise CatalogNotFound()
        if "name" in changes and changes["name"]!=column["name"]:
            guard_column(connection,dataset_id,column["name"])
        result = connection.execute(update(DatasetColumn).where(DatasetColumn.id == column_id)
                                    .values(**changes).returning(*DatasetColumn.__table__.columns)).mappings().one()
        connection.execute(update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).values(updated_at=datetime.now(timezone.utc)))
        return dict(result)


def validate_owner(c,values):
    if values.get("owner_user_id") is not None and not c.execute(select(User.id).where(User.id==values["owner_user_id"],User.is_active,User.role.in_(["admin","data_steward","data_owner"]))).first():raise ValueError("Tài khoản Owner phải đang hoạt động và có vai trò phụ trách dữ liệu.")


def check_name(c,name,exclude_id=None):
    from app.services.quality_execution import RunError
    query=select(Dataset.id).where(func.lower(Dataset.name)==func.lower(name),Dataset.is_deleted.is_(False))
    if exclude_id is not None:query=query.where(Dataset.id!=exclude_id)
    if c.execute(query).first():raise RunError(409,'DATASET_NAME_EXISTS','Tên bộ dữ liệu đã tồn tại (không phân biệt hoa thường).')


def soft_delete_dataset(dataset_id):
    with rule_connection() as c:
        row=c.execute(update(Dataset).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False)).values(is_deleted=True,updated_at=func.now()).returning(Dataset.id)).first()
        if row is None:raise CatalogNotFound()
        return {'id':dataset_id,'is_deleted':True}


def guard_column(c,dataset_id,name):
    from app.services.quality_execution import RunError
    rule=c.execute(select(QualityRule.name).where(QualityRule.dataset_id==dataset_id,QualityRule.columns.contains([name])).limit(1)).first()
    if rule:raise RunError(409,'COLUMN_USED_BY_RULE',f'Trường "{name}" đang được quy tắc "{rule.name}" sử dụng. Hãy sửa hoặc gỡ quy tắc trước.')


def delete_column(dataset_id,column_id):
    from app.services.quality_execution import RunError
    with rule_connection() as c:
        if not c.execute(select(Dataset.id).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first():raise CatalogNotFound()
        field=c.execute(select(DatasetColumn).where(DatasetColumn.dataset_id==dataset_id,DatasetColumn.id==column_id)).mappings().first()
        if field is None:raise CatalogNotFound()
        guard_column(c,dataset_id,field['name'])
        if c.execute(select(DatasetVersion.id).where(DatasetVersion.dataset_id==dataset_id).limit(1)).first():
            raise RunError(409,'COLUMN_HAS_HISTORY','Không thể xóa trường của bộ dữ liệu đã có phiên bản; cần giữ cấu trúc để đọc lịch sử.')
        c.execute(delete(DatasetColumn).where(DatasetColumn.id==column_id))
        return {'id':column_id,'deleted':True}


def create_column(dataset_id,data):
    from app.services.quality_execution import RunError
    with rule_connection() as c:
        if not c.execute(select(Dataset.id).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first():raise CatalogNotFound()
        if not data['name'].strip() or '\x00' in data['name']:raise ValueError('Tên trường phải có nội dung và không chứa NUL.')
        if c.execute(select(DatasetVersion.id).where(DatasetVersion.dataset_id==dataset_id).limit(1)).first():raise RunError(409,'COLUMN_HAS_HISTORY','Không thể thêm trường vào cấu trúc đã có phiên bản.')
        position=(c.execute(select(func.max(DatasetColumn.position)).where(DatasetColumn.dataset_id==dataset_id)).scalar_one() or 0)+1
        return dict(c.execute(insert(DatasetColumn).values(dataset_id=dataset_id,position=position,**data).returning(*DatasetColumn.__table__.columns)).mappings().one())
