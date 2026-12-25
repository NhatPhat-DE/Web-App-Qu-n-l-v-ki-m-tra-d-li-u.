from datetime import datetime, timezone
from sqlalchemy import create_engine, insert, select, func, update
from sqlalchemy.pool import NullPool

from app.config import get_database_url
from app.models import Dataset, DataBatch, DatasetColumn, DatasetRow, DatasetVersion
from app.services.csv_reader import ParsedCSV
from app.services.quality_rules import rule_connection
from app.services.dataset_catalog import CatalogNotFound
from app.services.csv_reader import CSVValidationError
from app.services.type_inference import infer_types


def import_version(dataset_id: int, parsed: ParsedCSV, filename: str, batch_id: int | None = None, actor=None) -> dict:
    inferred = infer_types(parsed.header, parsed.rows)
    with rule_connection() as connection:
        if connection.execute(select(Dataset.id).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first() is None:
            raise CatalogNotFound()

        if batch_id is None:
            from app.services.csv_scope import reject
            reject(422, 'BATCH_SCOPE_REQUIRED', 'Chọn đợt chính thức có chi nhánh và kỳ báo cáo trước khi nộp CSV.')
        from app.services.csv_scope import lock_batch, reject
        batch = lock_batch(connection, dataset_id, batch_id)
        from app.services.ownership import assert_batch_access
        assert_batch_access(connection,dataset_id,batch_id,actor)
        if batch['scope_status'] != 'OFFICIAL':
            reject(409, 'BATCH_RECONCILIATION_REQUIRED', 'Đợt lịch sử chưa đối soát; chỉ được xem lịch sử, chưa nhận phiên bản mới.')
        target_batch_id = batch_id

        # Schema verification
        existing_columns = connection.execute(
            select(DatasetColumn.name).where(DatasetColumn.dataset_id == dataset_id).order_by(DatasetColumn.position)
        ).scalars().all()

        if not existing_columns:
            from app.services.csv_scope import reject
            reject(409,'DICTIONARY_REQUIRED','Bộ dữ liệu chưa có cấu trúc trường. Vui lòng thiết lập từ điển dữ liệu trước khi nộp CSV.')
        if parsed.header != existing_columns:
            missing=[name for name in existing_columns if name not in parsed.header]
            extra=[name for name in parsed.header if name not in existing_columns]
            details=[]
            if missing:details.append('Thiếu trường '+', '.join(missing))
            if extra:details.append('Thừa trường '+', '.join(extra))
            if not missing and not extra:details.append('Sai thứ tự cột')
            raise CSVValidationError('CSV_SCHEMA_MISMATCH','Tệp CSV không khớp cấu trúc đã khai báo. '+'. '.join(details)+'. Vui lòng tải CSV mẫu để kiểm tra lại.')
        header = existing_columns

        # Number starts from 1 per batch
        number = (connection.execute(
            select(func.max(DatasetVersion.version_number)).where(DatasetVersion.batch_id == target_batch_id)
        ).scalar_one() or 0) + 1

        connection.execute(update(DatasetVersion).where(DatasetVersion.batch_id == target_batch_id,
            DatasetVersion.is_current.is_(True)).values(is_current=False))
        version_id = connection.execute(
            insert(DatasetVersion).values(
                dataset_id=dataset_id,
                batch_id=target_batch_id,
                version_number=number,
                is_current=True,
                original_filename=filename,
                file_size_bytes=parsed.file_size_bytes,
                row_count=parsed.row_count,
                inferred_types=inferred,
            ).returning(DatasetVersion.id)
        ).scalar_one()

        for start in range(0, parsed.row_count, 1000):
            connection.execute(insert(DatasetRow), [
                {'version_id': version_id, 'row_number': index + 1, 'values': parsed.rows[index]}
                for index in range(start, min(start + 1000, parsed.row_count))
            ])

        connection.execute(update(DataBatch).where(DataBatch.id == target_batch_id).values(updated_at=func.now()))
        connection.execute(update(Dataset).where(Dataset.id == dataset_id,Dataset.is_deleted.is_(False)).values(updated_at=func.now()))

        return {
            'dataset_id': dataset_id,
            'batch_id': target_batch_id,
            'version_id': version_id,
            'version_number': number,
            'column_count': len(header),
            'row_count': parsed.row_count,
        }


def import_dataset(parsed: ParsedCSV, filename: str, metadata: dict) -> dict:
    from app.services.csv_scope import reject
    reject(422, 'BATCH_SCOPE_REQUIRED', 'Tạo bộ dữ liệu và đợt có chi nhánh/kỳ báo cáo trước khi nộp CSV.')
