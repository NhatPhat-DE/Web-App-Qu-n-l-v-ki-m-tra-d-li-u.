"""NV-01 current-version dashboard. One completed run per selected batch."""
from decimal import Decimal
from sqlalchemy import select, func
from app.models import DataBatch, Dataset, DatasetVersion, QualityRun, QualityRule, DatasetColumn
from app.services.dataset_catalog import catalog_connection, CatalogNotFound
from app.services.quality_engine import ENGINE_VERSION,engine_version_for


def dashboard(batch_ids=None,brand_id=None,store_id=None,data_scope='BUSINESS'):
    with catalog_connection() as c:
        from app.services.ownership import batch_predicate,assignment_info
        query = select(DataBatch, Dataset.name.label('dataset_name'),Dataset.data_classification).join(Dataset, Dataset.id == DataBatch.dataset_id).where(Dataset.is_deleted.is_(False),batch_predicate())
        if batch_ids:
            query = query.where(DataBatch.id.in_(batch_ids))
        known=c.execute(query).mappings().all()
        if batch_ids and {b['id'] for b in known} != set(batch_ids):
            raise CatalogNotFound()
        query=query.where(DataBatch.scope_status=='OFFICIAL')
        if data_scope!='ALL':query=query.where(Dataset.data_classification==data_scope)
        from app.models import Store
        if brand_id is not None:query=query.where(DataBatch.store_id.in_(select(Store.id).where(Store.brand_id==brand_id)))
        if store_id is not None:query=query.where(DataBatch.store_id==store_id if store_id else DataBatch.store_id.is_(None))
        batches = c.execute(query.order_by(DataBatch.id)).mappings().all()
        from app.services.suppliers import supplier_map
        sources=supplier_map(c)
        schema_datasets=set(c.execute(select(DatasetColumn.dataset_id).distinct()).scalars())
        items = []
        latest_runs = {}
        totals = dict(total_rows=0, violated_rows_count=0, total_violations_count=0)
        for batch in batches:
            latest_runs[batch['id']] = None
            version = c.execute(select(DatasetVersion).where(DatasetVersion.batch_id == batch['id'],
                DatasetVersion.is_current.is_(True))).mappings().first()
            active = c.execute(select(func.count()).select_from(QualityRule).where(QualityRule.batch_id == batch['id'],
                QualityRule.is_active.is_(True))).scalar_one()
            item = dict(batch_id=batch['id'], dataset_id=batch['dataset_id'], dataset_name=batch['dataset_name'],
                data_classification=batch['data_classification'],scope_status=batch['scope_status'],eligible_for_kpi=False,
                assigned_owner_user_id=batch['assigned_owner_user_id'],
                has_schema=batch['dataset_id'] in schema_datasets,
                supplier=sources.get(batch['store_id']),store_id=batch['store_id'],
                business_state=batch['business_state'], batch_name=batch['name'], period_label=batch['period_label'], rules_revision=batch['rules_revision'],
                active_rule_count=active, current_version=dict(version) if version else None, run=None,
                rules_changed=False, status='NO_FILE')
            if version:
                latest = c.execute(select(QualityRun).where(QualityRun.dataset_version_id == version['id'])
                    .order_by(QualityRun.started_at.desc(), QualityRun.id.desc()).limit(1)).mappings().first()
                latest_runs[batch['id']] = latest
                completed = c.execute(select(QualityRun).where(QualityRun.dataset_version_id == version['id'],
                    QualityRun.status == 'completed').order_by(QualityRun.started_at.desc(), QualityRun.id.desc()).limit(1)).mappings().first()
                item['status'] = 'NEEDS_RULES' if not active else 'UNCHECKED'
                if completed:
                    item['run'] = {key: completed[key] for key in ('id','batch_run_number','total_rows','error_row_count','violation_count','started_at','batch_rules_revision','engine_version')}
                    current_rules=[{k:r[k] for k in ('id','name','rule_type','columns','config')} for r in c.execute(select(QualityRule).where(QualityRule.batch_id==batch['id'],QualityRule.is_active).order_by(QualityRule.id)).mappings()]
                    current_schema=[dict(r) for r in c.execute(select(DatasetColumn.name,DatasetColumn.position,DatasetColumn.description).where(DatasetColumn.dataset_id==batch['dataset_id']).order_by(DatasetColumn.position)).mappings()]
                    item['rules_changed'] = completed['batch_rules_revision'] != batch['rules_revision'] or completed['engine_version'] != engine_version_for(current_rules) or completed['rule_snapshot']!=current_rules or completed['schema_snapshot']!=current_schema
                    item['status'] = 'STALE' if item['rules_changed'] else 'HAS_ERRORS' if completed['error_row_count'] else 'PASSED'
                    if not item['rules_changed']:
                        item['eligible_for_kpi']=True
                        totals['total_rows'] += completed['total_rows']
                        totals['violated_rows_count'] += completed['error_row_count']
                        totals['total_violations_count'] += completed['violation_count']
                if latest and latest['status'] in ('running', 'failed'):
                    item['status'] = latest['status'].upper()
            items.append(item)
        from app.services.workflow_dashboard import summaries
        workflow = summaries(c, batches, items, latest_runs)
        for item in items:
            item['workflow'] = workflow[item['batch_id']]
        return dict(items=items, scope='Phiên bản hiện hành của từng đợt đã chọn; mỗi đợt lấy một lượt hoàn tất gần nhất. Tổng dòng qua các kỳ, không phải số đối tượng duy nhất.',
            selected_batch_ids=[b['id'] for b in batches], assessed_batches=sum(i['eligible_for_kpi'] for i in items),
            data_scope=data_scope,recheck_batches=sum(i['rules_changed'] for i in items),
            **totals, violation_rate=(format(Decimal(totals['violated_rows_count'])*100/Decimal(totals['total_rows']), '.4f') if totals['total_rows'] else None))
