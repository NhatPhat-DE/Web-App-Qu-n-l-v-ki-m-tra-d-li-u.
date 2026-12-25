from datetime import datetime, timezone
from contextlib import contextmanager
from sqlalchemy.exc import IntegrityError
from app.services.reporting_period import canonical_period, period_description
from sqlalchemy import select, func, or_, text, update, insert
from app.models import Dataset, DataBatch, DatasetVersion, DatasetColumn, QualityRun, QualityRule
from app.services.dataset_catalog import (
    catalog_connection,
    CatalogNotFound,
    prepare_search_query,
)
from app.services.quality_rules import rule_connection


def serialize_dt(obj):
    if isinstance(obj, dict):
        return {k: serialize_dt(v) for k, v in obj.items() if k!='next_run_number'}
    if isinstance(obj, list):
        return [serialize_dt(v) for v in obj]
    if isinstance(obj, datetime):
        return obj.isoformat()
    return obj


def validate_batch_name(name: str | None) -> str:
    if name is None or not name.strip():
        raise ValueError("Tên đợt dữ liệu không được để trống hoặc chỉ chứa khoảng trắng.")
    name = name.strip()
    if len(name) > 200:
        raise ValueError("Tên đợt dữ liệu tối đa 200 ký tự.")
    if "\x00" in name:
        raise ValueError("Tên đợt dữ liệu không được chứa ký tự NUL.")
    return name


def validate_batch_metadata(data: dict) -> dict:
    cleaned = {}
    if "name" in data:
        cleaned["name"] = validate_batch_name(data["name"])

    for field, max_len in [("description", 2000), ("period_label", 100)]:
        if field in data:
            val = data[field]
            if val is not None:
                if not isinstance(val, str):
                    raise ValueError(f"Trường {field} phải là chuỗi ký tự.")
                val = val.strip() or None
                if val is not None:
                    if len(val) > max_len:
                        raise ValueError(f"Trường {field} tối đa {max_len} ký tự.")
                    if "\x00" in val:
                        raise ValueError(f"Trường {field} không được chứa ký tự NUL.")
            cleaned[field] = val
    return cleaned


class BatchScopeConflict(Exception):
    def __init__(self, message, existing_batch=None):
        self.message, self.existing_batch = message, existing_batch


@contextmanager
def scope_conflicts(dataset_id, values, actor):
    try:
        yield
    except IntegrityError as error:
        if getattr(getattr(error.orig, 'diag', None), 'constraint_name', None) != 'uq_data_batches_official_scope':
            raise
        existing = None
        message = 'Chi nhánh đã có đợt trong kỳ báo cáo này. Vui lòng nộp phiên bản mới vào đợt hiện có.'
        # All four current roles may GET datasets under the existing RBAC. Creation/PATCH
        # still require their normal write permission; never disclose IDs without an actor.
        if actor and actor.get('role') in {'admin','data_steward','data_owner','viewer'}:
            with catalog_connection() as c:
                row = c.execute(select(DataBatch.id, DataBatch.dataset_id, Dataset.name.label('dataset_name'))
                    .join(Dataset, Dataset.id == DataBatch.dataset_id).where(
                        DataBatch.dataset_id == dataset_id, DataBatch.store_id == values['store_id'],
                        DataBatch.period_label == values['period_label'], DataBatch.scope_status == 'OFFICIAL',
                        Dataset.is_deleted.is_(False))).mappings().first()
                if row:
                    from app.models import Store
                    store = c.execute(select(Store.name).where(Store.id == values['store_id'])).scalar_one()
                    message = f"{store} đã có đợt tiếp nhận {row['dataset_name']} {period_description(values['period_label'])}. Vui lòng mở đợt hiện có để nộp phiên bản mới."
                    existing = {'dataset_id': dataset_id, 'batch_id': row['id']}
        raise BatchScopeConflict(message, existing) from None


def create_batch(dataset_id: int, data: dict, actor=None) -> dict:
    if data.get('store_id') is None:
        from app.services.suppliers import fail
        fail('STORE_REQUIRED','Chọn cửa hàng cung cấp cho đợt mới.')
    cleaned = validate_batch_metadata(data)
    if "name" not in cleaned:
        raise ValueError("Tên đợt dữ liệu là bắt buộc.")

    cleaned['assigned_owner_user_id']=data.get('assigned_owner_user_id')
    cleaned['period_label'] = canonical_period(data.get('period_label'))
    scope = {'store_id': data['store_id'], 'period_label': cleaned['period_label']}
    with scope_conflicts(dataset_id, scope, actor), rule_connection() as connection:
        ds = connection.execute(
            select(Dataset.id).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).with_for_update()
        ).first()
        if ds is None:
            raise CatalogNotFound()

        from app.services.ownership import validate_assignee
        validate_assignee(connection,cleaned['assigned_owner_user_id'])
        from app.services.suppliers import active_store,event
        if data.get('store_id') is not None:active_store(connection,data['store_id'])

        batch_id = connection.execute(
            insert(DataBatch).values(
                dataset_id=dataset_id,
                assigned_owner_user_id=cleaned['assigned_owner_user_id'],
                name=cleaned["name"],
                description=cleaned.get("description"),
                period_label=cleaned.get("period_label"),
                store_id=data.get('store_id'),
            ).returning(DataBatch.id)
        ).scalar_one()
        if data.get('store_id') is not None:event(connection,'batch',batch_id,None,{'store_id':data['store_id'],'assigned_owner_user_id':cleaned['assigned_owner_user_id']},actor)

        if data.get('copy_template_rules', True):
            templates = connection.execute(select(QualityRule).where(
                QualityRule.dataset_id == dataset_id, QualityRule.batch_id.is_(None))).mappings().all()
            for rule in templates:
                connection.execute(insert(QualityRule).values(dataset_id=dataset_id, batch_id=batch_id,
                    **{key: rule[key] for key in ('name','rule_type','columns','config','is_active')}))

        connection.execute(
            update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).values(updated_at=func.now())
        )

        row = connection.execute(
            select(DataBatch).where(DataBatch.id == batch_id)
        ).mappings().first()

        res = dict(row)
        from app.services.suppliers import supplier_map
        res['supplier']=supplier_map(connection).get(res['store_id'])
        res["version_count"] = 0
        res['active_rule_count']=connection.execute(select(func.count()).select_from(QualityRule).where(QualityRule.batch_id==batch_id,QualityRule.is_active)).scalar_one()
        res['has_schema']=connection.execute(select(DatasetColumn.id).where(DatasetColumn.dataset_id==dataset_id).limit(1)).first() is not None
        res["latest_version"] = None
        return serialize_dt(res)


def list_batches(dataset_id: int, page: int = 1, page_size: int = 20, q: str | None = None) -> dict:
    q = prepare_search_query(q)
    with catalog_connection() as connection:
        ds = connection.execute(select(Dataset.id).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False))).first()
        if ds is None:
            raise CatalogNotFound()

        from app.services.ownership import batch_predicate
        predicates = [DataBatch.dataset_id == dataset_id,batch_predicate()]
        if q is not None:
            literal = q.replace("!", "!!").replace("%", "!%").replace("_", "!_")
            predicates.append(
                or_(
                    func.normalize(DataBatch.name).ilike("%" + literal + "%", escape="!"),
                    func.normalize(DataBatch.description).ilike("%" + literal + "%", escape="!"),
                    func.normalize(DataBatch.period_label).ilike("%" + literal + "%", escape="!"),
                )
            )

        total = connection.execute(
            select(func.count()).select_from(DataBatch).where(*predicates)
        ).scalar_one()

        version_count_sub = (
            select(func.count())
            .select_from(DatasetVersion)
            .where(DatasetVersion.batch_id == DataBatch.id)
            .correlate(DataBatch)
            .scalar_subquery()
        )

        batches = connection.execute(
            select(
                DataBatch.id,
                DataBatch.dataset_id,
                DataBatch.name,
                DataBatch.description,
                DataBatch.period_label,
                DataBatch.scope_status,
                DataBatch.assigned_owner_user_id,
                DataBatch.store_id,
                DataBatch.rules_revision,
                DataBatch.business_state,
                DataBatch.created_at,
                DataBatch.updated_at,
                version_count_sub.label("version_count"),
            )
            .where(*predicates)
            .order_by(DataBatch.created_at.desc(), DataBatch.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).mappings().all()

        from app.services.suppliers import supplier_map
        sources=supplier_map(connection)
        items = []
        for b in batches:
            from app.services.ownership import assignment_info
            b_dict = assignment_info(connection,b)
            b_dict['supplier']=sources.get(b_dict['store_id'])
            # Find latest version for this batch
            latest_v = connection.execute(
                select(
                    DatasetVersion.id,
                    DatasetVersion.version_number,
                    DatasetVersion.original_filename,
                    DatasetVersion.file_size_bytes,
                    DatasetVersion.row_count,
                    DatasetVersion.imported_at,
                    DatasetVersion.is_current,
                )
                .where(DatasetVersion.batch_id == b_dict["id"], DatasetVersion.is_current.is_(True))
                .order_by(DatasetVersion.version_number.desc())
                .limit(1)
            ).mappings().first()

            if latest_v:
                v_dict = dict(latest_v)
                # Find latest run for this version
                latest_run = connection.execute(
                    select(
                        QualityRun.id.label("run_id"), QualityRun.batch_run_number,
                        QualityRun.status,
                        QualityRun.started_at,
                        QualityRun.error_row_count,
                        QualityRun.violation_count,
                        QualityRun.total_rows,
                        QualityRun.batch_rules_revision,
                        QualityRun.engine_version,
                    )
                    .where(QualityRun.dataset_version_id == v_dict["id"])
                    .order_by(QualityRun.id.desc())
                    .limit(1)
                ).mappings().first()
                v_dict["latest_run"] = dict(latest_run) if latest_run else None
                if latest_run: v_dict['latest_run']['rules_changed'] = latest_run['batch_rules_revision'] != b_dict['rules_revision']
                b_dict["latest_version"] = v_dict
            else:
                b_dict["latest_version"] = None

            items.append(b_dict)

        return serialize_dt({
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
        })


def get_batch(dataset_id: int, batch_id: int) -> dict:
    with catalog_connection() as connection:
        if connection.execute(select(Dataset.id).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False))).first() is None:raise CatalogNotFound()
        batch = connection.execute(
            select(DataBatch).where(
                DataBatch.id == batch_id,
                DataBatch.dataset_id == dataset_id,
            )
        ).mappings().first()

        if batch is None:
            raise CatalogNotFound()

        from app.services.ownership import assert_batch_access,assignment_info
        assert_batch_access(connection,dataset_id,batch_id)
        b_dict = assignment_info(connection,batch)
        from app.services.suppliers import supplier_map
        b_dict['supplier']=supplier_map(connection).get(b_dict['store_id'])

        # Versions in this batch
        versions = connection.execute(
            select(
                DatasetVersion.id,
                DatasetVersion.dataset_id,
                DatasetVersion.batch_id,
                DatasetVersion.version_number,
                DatasetVersion.original_filename,
                DatasetVersion.file_size_bytes,
                DatasetVersion.row_count,
                DatasetVersion.imported_at,
                DatasetVersion.inferred_types,
                DatasetVersion.is_current,
            )
            .where(DatasetVersion.batch_id == batch_id)
            .order_by(DatasetVersion.version_number.desc())
        ).mappings().all()

        v_items = []
        for v in versions:
            v_dict = dict(v)
            # Latest run for this version
            latest_run = connection.execute(
                select(
                    QualityRun.id.label("run_id"), QualityRun.batch_run_number,
                    QualityRun.status,
                    QualityRun.started_at,
                    QualityRun.error_row_count,
                    QualityRun.violation_count,
                    QualityRun.total_rows,
                    QualityRun.batch_rules_revision,
                    QualityRun.engine_version,
                )
                .where(QualityRun.dataset_version_id == v_dict["id"])
                .order_by(QualityRun.id.desc())
                .limit(1)
            ).mappings().first()
            v_dict["latest_run"] = dict(latest_run) if latest_run else None
            if latest_run: v_dict['latest_run']['rules_changed'] = latest_run['batch_rules_revision'] != b_dict['rules_revision']
            v_items.append(v_dict)

        b_dict["versions"] = v_items
        b_dict["version_count"] = len(v_items)
        return serialize_dt(b_dict)


def patch_batch(dataset_id: int, batch_id: int, changes: dict, actor=None) -> dict:
    if 'store_id' in changes and changes['store_id'] is None:
        from app.services.suppliers import fail
        fail('STORE_REQUIRED','Không được bỏ nguồn cung cấp; chọn cửa hàng hợp lệ.')
    cleaned = validate_batch_metadata(changes)
    if 'period_label' in changes:cleaned['period_label']=canonical_period(changes['period_label'])
    if 'store_id' in changes:cleaned['store_id']=changes['store_id']
    if 'assigned_owner_user_id' in changes:cleaned['assigned_owner_user_id']=changes['assigned_owner_user_id']
    if not cleaned:
        raise ValueError("Cần ít nhất một trường để cập nhật.")

    scope = {}
    with scope_conflicts(dataset_id, scope, actor), rule_connection() as connection:
        from app.services.csv_scope import lock_batch
        batch=lock_batch(connection,dataset_id,batch_id)
        scope.update(store_id=cleaned.get('store_id',batch['store_id']),period_label=cleaned.get('period_label',batch['period_label']))
        if 'assigned_owner_user_id' in cleaned:
            from app.services.ownership import validate_assignee
            validate_assignee(connection,cleaned['assigned_owner_user_id'])
            if cleaned['assigned_owner_user_id']!=batch['assigned_owner_user_id'] and batch['assigned_owner_user_id'] is not None:
                from app.models import DataIssue,IssueEvent
                if connection.execute(select(DataIssue.id).join(IssueEvent,IssueEvent.issue_id==DataIssue.id).where(DataIssue.batch_id==batch_id,DataIssue.status.in_(['IN_PROGRESS','PENDING_RECHECK']),IssueEvent.action=='MANUAL_CLAIM',IssueEvent.actor_id==batch['assigned_owner_user_id']).limit(1)).first():
                    from app.services.csv_scope import reject
                    reject(409,'OWNER_HAS_OPEN_WORK','Owner hiện tại còn lỗi đang xử lý/chờ xác minh. Hãy hoàn tất xác minh và đóng các lỗi này trước khi đổi người phụ trách; lịch sử xử lý được giữ nguyên.')
        key_changed = any(key in cleaned and cleaned[key] != batch[key] for key in ('store_id','period_label'))
        if key_changed and (batch['scope_status'] != 'OFFICIAL' or connection.execute(
                select(DatasetVersion.id).where(DatasetVersion.batch_id==batch_id).limit(1)).first()):
            from app.services.suppliers import fail
            fail('BATCH_SCOPE_LOCKED','Đợt lịch sử hoặc đã có phiên bản; không được thay đổi chi nhánh/kỳ báo cáo.',409)
        if 'store_id' in changes and changes['store_id']!=batch['store_id']:
            from app.services.suppliers import active_store,event,fail
            if connection.execute(select(DatasetVersion.id).where(DatasetVersion.batch_id==batch_id).limit(1)).first():
                fail('BATCH_SOURCE_LOCKED','Đợt đã có phiên bản; không được đổi cửa hàng cung cấp. Tạo đợt riêng cho nguồn khác.',409)
            if changes['store_id'] is not None:active_store(connection,changes['store_id'])
            event(connection,'batch',batch_id,{'store_id':batch['store_id']},{'store_id':changes['store_id']},actor)

        connection.execute(
            update(DataBatch)
            .where(DataBatch.id == batch_id)
            .values(**cleaned, updated_at=func.now())
        )

        connection.execute(
            update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).values(updated_at=func.now())
        )

        updated = connection.execute(
            select(DataBatch).where(DataBatch.id == batch_id)
        ).mappings().first()

        return serialize_dt(dict(updated))


def list_batch_versions(dataset_id: int, batch_id: int) -> dict:
    batch_detail = get_batch(dataset_id, batch_id)
    return serialize_dt({
        "items": batch_detail["versions"],
        "total": batch_detail["version_count"],
    })
