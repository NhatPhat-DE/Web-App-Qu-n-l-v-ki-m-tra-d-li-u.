from datetime import datetime, timezone
from sqlalchemy import select, update, insert, delete, func
from app.models import Dataset, DatasetColumn, DataBatch, User, QualityRule, DatasetVersion
from app.services.quality_rules import rule_connection
from app.services.dataset_catalog import CatalogNotFound


def create_dataset(metadata: dict) -> dict:
    metadata=dict(metadata)
    if 'owner_user_id' in metadata:raise ValueError('Owner nộp báo cáo được phân công tại đợt, không gán cho toàn bộ bộ dữ liệu.')
    columns=metadata.pop('columns',None)
    if columns is not None:
        for col in columns:validate_field(col)
        names=[col['name'] for col in columns]
        if not names or any(not n.strip() or '\x00' in n for n in names) or len(set(names))!=len(names):raise ValueError('Tên cột phải có nội dung, không trùng và không chứa NUL.')
    with rule_connection() as connection:
        from app.services.dataset_governance import creation_values
        metadata=creation_values(connection,metadata)
        check_name(connection,metadata["name"])
        created=dict(connection.execute(
            insert(Dataset).values(**metadata).returning(*Dataset.__table__.columns)
        ).mappings().one())
        if columns:connection.execute(insert(DatasetColumn),[dict(dataset_id=created['id'],position=i,**col) for i,col in enumerate(columns,1)])
        return created


def patch_dataset(dataset_id, changes):
    with rule_connection() as connection:
        row=connection.execute(select(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).mappings().first()
        if row is None:raise CatalogNotFound()
        from app.services.dataset_governance import validate_transfer
        validate_transfer(connection,row,changes)
        if "name" in changes:check_name(connection,changes["name"],dataset_id)
        return dict(connection.execute(update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False))
            .values(**changes, updated_at=datetime.now(timezone.utc))
            .returning(*Dataset.__table__.columns)).mappings().one())


def patch_column(dataset_id, column_id, changes):
    with rule_connection() as connection:
        if connection.execute(select(Dataset.id).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first() is None:
            raise CatalogNotFound()
        if connection.execute(select(DataBatch.id).where(DataBatch.dataset_id==dataset_id,DataBatch.business_state=='COMPLETED')).first():
            from app.services.csv_scope import reject
            reject(409,'BATCH_COMPLETED','Cần mở lại đợt hoàn tất trước khi đổi mô tả cấu trúc được dùng trong kiểm tra.')
        column = connection.execute(select(DatasetColumn).where(DatasetColumn.id == column_id,
                                     DatasetColumn.dataset_id == dataset_id)).mappings().first()
        if column is None:
            raise CatalogNotFound()
        validate_field(changes)
        if any(k in changes and changes[k]!=column[k] for k in ('name','data_type')):
            guard_column(connection,dataset_id,column['name'])
            if connection.execute(select(DatasetVersion.id).where(DatasetVersion.dataset_id==dataset_id).limit(1)).first():
                from app.services.csv_scope import reject
                reject(409,'COLUMN_HAS_HISTORY','Không đổi tên hoặc kiểu trường đã có phiên bản. Lịch sử phải giữ nguyên cấu trúc.')
        result = connection.execute(update(DatasetColumn).where(DatasetColumn.id == column_id)
                                    .values(**changes).returning(*DatasetColumn.__table__.columns)).mappings().one()
        connection.execute(update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).values(updated_at=datetime.now(timezone.utc)))
        return dict(result)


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
        for row in c.execute(select(DatasetColumn.id,DatasetColumn.position).where(DatasetColumn.dataset_id==dataset_id,DatasetColumn.position>field['position']).order_by(DatasetColumn.position)).all():
            c.execute(update(DatasetColumn).where(DatasetColumn.id==row.id).values(position=row.position-1))
        return {'id':column_id,'deleted':True}


def create_column(dataset_id,data):
    from app.services.quality_execution import RunError
    with rule_connection() as c:
        if not c.execute(select(Dataset.id).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first():raise CatalogNotFound()
        validate_field(data)
        if c.execute(select(DatasetVersion.id).where(DatasetVersion.dataset_id==dataset_id).limit(1)).first():raise RunError(409,'COLUMN_HAS_HISTORY','Không thể thêm trường vào cấu trúc đã có phiên bản.')
        position=(c.execute(select(func.max(DatasetColumn.position)).where(DatasetColumn.dataset_id==dataset_id)).scalar_one() or 0)+1
        return dict(c.execute(insert(DatasetColumn).values(dataset_id=dataset_id,position=position,**data).returning(*DatasetColumn.__table__.columns)).mappings().one())


def validate_field(values):
    if 'name' in values and (not isinstance(values['name'],str) or not values['name'].strip() or len(values['name'])>200 or '\x00' in values['name']):raise ValueError('Tên trường phải có nội dung, tối đa 200 ký tự và không chứa NUL.')
    if values.get('unit') is not None and (not values['unit'].strip() or len(values['unit'])>100 or '\x00' in values['unit']):raise ValueError('Đơn vị cố định phải có 1–100 ký tự hoặc để trống.')
