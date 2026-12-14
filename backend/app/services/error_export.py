"""Immutable run export context from that exact version."""
from sqlalchemy import select, text
from app.models import Dataset, DatasetVersion, QualityRun
from app.services.quality_rules import rule_connection
from app.services.dataset_catalog import CatalogNotFound
from app.services.quality_execution import RunError


def snapshot_at_start(c, version, batch):
    from app.services.suppliers import supplier_map
    dataset = c.execute(select(Dataset).where(Dataset.id == version['dataset_id'])).mappings().one()
    return {
        'supplier': supplier_map(c).get(batch['store_id']),
        'dataset': {'id': dataset['id'], 'name': dataset['name']},
        'batch': {'id': batch['id'], 'name': batch['name'], 'period_label': batch['period_label']},
        'version': {'id': version['id'], 'number': version['version_number'], 'filename': version['original_filename']},
        'identity': None,
    }


def context(dataset_id, run_id):
    with rule_connection() as c:
        c.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'))
        if not c.execute(select(Dataset.id).where(Dataset.id == dataset_id, Dataset.is_deleted.is_(False))).first():
            raise CatalogNotFound()
        run = c.execute(select(QualityRun).where(QualityRun.id == run_id)).mappings().first()
        version = c.execute(select(DatasetVersion).where(DatasetVersion.id == run['dataset_version_id'], DatasetVersion.dataset_id == dataset_id)).mappings().first() if run else None
        if not version:
            raise CatalogNotFound()
        if run['status'] != 'completed':
            raise RunError(409, 'RUN_NOT_COMPLETED', 'Chỉ xuất lỗi của lần kiểm tra đã hoàn tất.')
        frozen = run['export_context_snapshot']
        if frozen:
            scope = {k: frozen[k] for k in ('dataset', 'batch', 'version')}
            scope_source = 'run_snapshot'
        else:
            scope = {
                'dataset': {'id': dataset_id, 'name': None},
                'batch': {'id': version['batch_id'], 'name': None, 'period_label': None},
                'version': {'id': version['id'], 'number': version['version_number'], 'filename': version['original_filename']},
            }
            scope_source = 'legacy_ids_only'
        return {
            **scope,
            'supplier': frozen.get('supplier') if frozen else None,
            'run_id': run_id,
            'batch_run_number': run['batch_run_number'],
            'scope_source': scope_source,
            'identity': None,
            'identity_status': 'not_configured',
            'identity_source': 'not_recorded',
            'key_values_available': False,
            'rows': [],
        }
