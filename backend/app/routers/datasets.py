from fastapi import APIRouter, File, Form, UploadFile, Query, Request, Depends
from app.access import require_business_access
from fastapi.responses import JSONResponse,Response
from pydantic import BaseModel, ConfigDict, StrictStr, StrictBool, Field
from typing import Literal
from sqlalchemy.exc import DBAPIError, SQLAlchemyError

from app.services.csv_reader import CSVValidationError, MAX_FILE_BYTES, parse_csv
from app.services.dataset_import import import_dataset, import_version
from app.services import dataset_catalog
from app.services import dataset_metadata
from app.services import data_batches

router = APIRouter(tags=["datasets"])


class ColumnDefinition(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:StrictStr
    description:StrictStr|None=None
    data_type:Literal['text','integer','decimal','date','boolean']|None=None
    unit:StrictStr|None=Field(None,max_length=100)


class DatasetCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: StrictStr
    description: StrictStr | None = None
    data_classification:Literal['BUSINESS','TEST','UNCLASSIFIED']='BUSINESS'
    catalog_manager_user_id:int|None=Field(None,gt=0,strict=True)
    columns:list[ColumnDefinition]|None=Field(None,max_length=1000)


class DatasetPatch(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: StrictStr | None = None
    description: StrictStr | None = None
    data_classification:Literal['BUSINESS','TEST','UNCLASSIFIED']|None=None
    catalog_manager_user_id:int|None=Field(None,gt=0,strict=True)


class ColumnPatch(BaseModel):
    model_config = ConfigDict(extra='forbid')
    description: StrictStr | None = None
    name: StrictStr | None = None
    data_type:Literal['text','integer','decimal','date','boolean']|None=None
    unit:StrictStr|None=Field(None,max_length=100)


class BatchCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: StrictStr
    description: StrictStr | None = None
    period_label: StrictStr
    copy_template_rules: StrictBool = True
    store_id: int = Field(gt=0,strict=True)
    assigned_owner_user_id:int=Field(gt=0,strict=True)


class BatchPatch(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: StrictStr | None = None
    description: StrictStr | None = None
    period_label: StrictStr | None = None
    store_id: int | None = Field(None,gt=0,strict=True)
    assigned_owner_user_id:int|None=Field(None,gt=0,strict=True)


def metadata_changes(body):
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        return None, error_response(422, 'EMPTY_PATCH', 'Cần gửi ít nhất một trường metadata để sửa.')
    if 'data_classification' in changes and changes['data_classification'] is None:
        return None, error_response(422, 'INVALID_CLASSIFICATION', 'Chọn dữ liệu nghiệp vụ, dữ liệu thử hoặc chưa phân loại.')
    if 'name' in changes and (changes['name'] is None or not changes['name'].strip()):
        return None, error_response(422, 'INVALID_NAME', 'Tên bộ dữ liệu không được null, rỗng hoặc chỉ có khoảng trắng.')
    if any(isinstance(value, str) and '\x00' in value for value in changes.values()):
        return None, error_response(422, 'INVALID_METADATA', 'Metadata không được chứa ký tự NUL.')
    return changes, None


def validate_dataset_create(body: DatasetCreate):
    data = body.model_dump()
    name = data.get('name')
    if name is None or not name.strip():
        return None, error_response(422, 'INVALID_NAME', 'Tên bộ dữ liệu không được null, rỗng hoặc chỉ có khoảng trắng.')
    if len(name) > 200:
        return None, error_response(422, 'INVALID_NAME', 'Tên bộ dữ liệu tối đa 200 ký tự.')
    if '\x00' in name:
        return None, error_response(422, 'INVALID_METADATA', 'Metadata không được chứa ký tự NUL.')
    for field in ('description', 'source', 'owner'):
        val = data.get(field)
        if val is not None:
            if len(val) > 200:
                return None, error_response(422, 'INVALID_METADATA', f'Trường {field} tối đa 200 ký tự.')
            if '\x00' in val:
                return None, error_response(422, 'INVALID_METADATA', 'Metadata không được chứa ký tự NUL.')
    return data, None


@router.get('/owners')
def owners(kind:Literal['data_owner','catalog_manager']='data_owner'):
    from app.models import User
    from sqlalchemy import select
    from app.services.quality_rules import rule_connection
    roles=['data_owner'] if kind=='data_owner' else ['data_steward']
    with rule_connection() as c:return [dict(r) for r in c.execute(select(User.id,User.username,User.display_name,User.role).where(User.is_active,User.role.in_(roles)).order_by(User.username)).mappings()]


@router.post('/datasets', status_code=201)
def create_dataset(body: DatasetCreate):
    data, error = validate_dataset_create(body)
    return error if error is not None else catalog_response(dataset_metadata.create_dataset, data)


@router.patch('/datasets/{dataset_id}')
def update_dataset(dataset_id: int, body: DatasetPatch):
    changes, error = metadata_changes(body)
    return error if error is not None else catalog_response(dataset_metadata.patch_dataset, dataset_id, changes)


@router.patch('/datasets/{dataset_id}/columns/{column_id}')
def update_column(dataset_id: int, column_id: int, body: ColumnPatch):
    changes, error = metadata_changes(body)
    return error if error is not None else catalog_response(dataset_metadata.patch_column, dataset_id, column_id, changes)


def error_response(status: int, code: str, message: str, row_number=None):
    return JSONResponse(status_code=status, content={"error": {
        "code": code, "message": message, "row_number": row_number,
    }})


@router.post("/datasets/import", status_code=201)
def upload_dataset(
    file: UploadFile = File(...), name: str = Form(...),
    description: str | None = Form(None),
):
    try:
        return error_response(422, 'BATCH_SCOPE_REQUIRED', 'Tạo bộ dữ liệu và đợt có chi nhánh/kỳ báo cáo, rồi nộp CSV vào đợt đã chọn.')
    finally:
        file.file.close()


def catalog_response(operation, *args):
    from app.services.quality_execution import RunError
    try:
        return operation(*args)
    except data_batches.BatchScopeConflict as error:
        body = {'error': {'code': 'BATCH_SCOPE_EXISTS', 'message': error.message}}
        if error.existing_batch is not None:
            body['error']['existing_batch'] = error.existing_batch
        return JSONResponse(status_code=409, content=body)
    except RunError as error:
        return error_response(error.status,error.code,error.message)
    except dataset_catalog.InvalidSearchQuery:
        return error_response(422, 'INVALID_SEARCH_QUERY', 'Chuỗi tìm kiếm phải hợp lệ, không chứa NUL và tối đa 200 ký tự Unicode.')
    except dataset_catalog.CatalogNotFound:
        return error_response(404, "NOT_FOUND", "Không tìm thấy bộ dữ liệu hoặc phiên bản phù hợp.")
    except ConnectionError:
        return error_response(503, "DATABASE_UNAVAILABLE", "Không thể kết nối cơ sở dữ liệu.")
    except DBAPIError as error:
        sqlstate = getattr(error.orig, "sqlstate", None)
        unavailable = error.connection_invalidated or sqlstate is None or sqlstate.startswith("08") or sqlstate in {"57P01", "57P02", "57P03"}
        if getattr(getattr(error.orig,"diag",None),"constraint_name",None)=="uq_datasets_active_name":
            return error_response(409,"DATASET_NAME_EXISTS","Tên bộ dữ liệu đã tồn tại (không phân biệt hoa thường).")
        return error_response(503 if unavailable else 500,
                              "DATABASE_UNAVAILABLE" if unavailable else "DATABASE_ERROR",
                              "Không thể kết nối cơ sở dữ liệu." if unavailable else "Không thể đọc dữ liệu.")
    except ValueError as error:
        return error_response(422, "INVALID_METADATA", str(error))
    except SQLAlchemyError:
        return error_response(500, "DATABASE_ERROR", "Không thể đọc dữ liệu.")


@router.post('/datasets/{dataset_id}/versions/import', status_code=201)
def upload_version(dataset_id: int, file: UploadFile = File(...), actor=Depends(require_business_access)):
    try:
        filename = (file.filename or '').replace('\\', '/').rsplit('/', 1)[-1]
        if not filename.lower().endswith('.csv') or '\x00' in filename:
            return error_response(422, 'INVALID_FILENAME', 'Tên file phải có phần mở rộng .csv và không chứa NUL.')
        try:
            parsed = parse_csv(file.file.read(MAX_FILE_BYTES + 1))
        except CSVValidationError as error:
            return error_response(413 if error.code == 'FILE_TOO_LARGE' else 422, error.code, error.message, error.row_number)
        def save():
            try:
                return import_version(dataset_id, parsed, filename, actor=actor)
            except CSVValidationError as error:
                return error_response(422, error.code, error.message, error.row_number)
        result = catalog_response(save)
        return result if isinstance(result, JSONResponse) else JSONResponse(status_code=201, content=result)
    finally:
        file.file.close()


@router.get("/datasets")
def get_datasets(request: Request, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                 q: str | None = Query(None)):
    if len(request.query_params.getlist('q')) > 1:
        return error_response(422, 'INVALID_SEARCH_QUERY', 'Chỉ được gửi một tham số q.')
    return catalog_response(dataset_catalog.list_datasets, page, page_size, q)


@router.get("/datasets/{dataset_id}")
def get_dataset(dataset_id: int):
    return catalog_response(dataset_catalog.dataset_detail, dataset_id)


@router.get("/datasets/{dataset_id}/versions/{version_id}/rows")
def get_version_rows(dataset_id: int, version_id: int,
                     page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    return catalog_response(dataset_catalog.version_rows, dataset_id, version_id, page, page_size)


@router.post('/datasets/{dataset_id}/batches', status_code=201)
def create_batch_endpoint(dataset_id: int, body: BatchCreate, actor=Depends(require_business_access)):
    data = body.model_dump()
    def save():
        res = data_batches.create_batch(dataset_id, data, actor)
        return JSONResponse(status_code=201, content=res)
    return catalog_response(save)


@router.get('/datasets/{dataset_id}/batches')
def list_batches_endpoint(dataset_id: int, request: Request, page: int = Query(1, ge=1),
                          page_size: int = Query(20, ge=1, le=100), q: str | None = Query(None)):
    if len(request.query_params.getlist('q')) > 1:
        return error_response(422, 'INVALID_SEARCH_QUERY', 'Chỉ được gửi một tham số q.')
    return catalog_response(data_batches.list_batches, dataset_id, page, page_size, q)


@router.get('/datasets/{dataset_id}/batches/{batch_id}')
def get_batch_endpoint(dataset_id: int, batch_id: int):
    return catalog_response(data_batches.get_batch, dataset_id, batch_id)


@router.patch('/datasets/{dataset_id}/batches/{batch_id}')
def update_batch_endpoint(dataset_id: int, batch_id: int, body: BatchPatch, actor=Depends(require_business_access)):
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        return error_response(422, 'EMPTY_PATCH', 'Cần gửi ít nhất một trường để sửa.')
    return catalog_response(data_batches.patch_batch, dataset_id, batch_id, changes, actor)


@router.get('/datasets/{dataset_id}/batches/{batch_id}/versions')
def get_batch_versions_endpoint(dataset_id: int, batch_id: int):
    return catalog_response(data_batches.list_batch_versions, dataset_id, batch_id)


@router.post('/datasets/{dataset_id}/batches/{batch_id}/versions/import', status_code=201)
def upload_batch_version_endpoint(dataset_id: int, batch_id: int, file: UploadFile = File(...), actor=Depends(require_business_access)):
    try:
        filename = (file.filename or '').replace('\\', '/').rsplit('/', 1)[-1]
        if not filename.lower().endswith('.csv') or '\x00' in filename:
            return error_response(422, 'INVALID_FILENAME', 'Tên file phải có phần mở rộng .csv và không chứa NUL.')
        try:
            parsed = parse_csv(file.file.read(MAX_FILE_BYTES + 1))
        except CSVValidationError as error:
            return error_response(413 if error.code == 'FILE_TOO_LARGE' else 422, error.code, error.message, error.row_number)
        def save():
            try:
                return import_version(dataset_id, parsed, filename, batch_id=batch_id, actor=actor)
            except CSVValidationError as error:
                return error_response(422, error.code, error.message, error.row_number)
        result = catalog_response(save)
        return result if isinstance(result, JSONResponse) else JSONResponse(status_code=201, content=result)
    finally:
        file.file.close()


@router.delete('/datasets/{dataset_id}')
def delete_dataset_endpoint(dataset_id:int,actor=Depends(require_business_access)):
    return catalog_response(dataset_metadata.soft_delete_dataset,dataset_id)


@router.delete('/datasets/{dataset_id}/columns/{column_id}')
def delete_column_endpoint(dataset_id:int,column_id:int):
    return catalog_response(dataset_metadata.delete_column,dataset_id,column_id)


@router.post('/datasets/{dataset_id}/columns',status_code=201)
def create_column_endpoint(dataset_id:int,body:ColumnDefinition):
    return catalog_response(dataset_metadata.create_column,dataset_id,body.model_dump())


class DictionarySave(BaseModel):
    model_config=ConfigDict(extra='forbid')
    columns:list[ColumnDefinition]=Field(min_length=1,max_length=1000)


@router.post('/datasets/{dataset_id}/dictionary/preview')
def dictionary_preview(dataset_id:int,file:UploadFile=File(...)):
    from app.services import data_dictionary
    try:
        if not(file.filename or '').lower().endswith('.csv'):return error_response(422,'INVALID_FILENAME','Chọn tệp CSV mẫu.')
        def preview():
            try:return data_dictionary.preview(file.file.read(MAX_FILE_BYTES+1))
            except CSVValidationError as e:return error_response(413 if e.code=='FILE_TOO_LARGE' else 422,e.code,e.message,e.row_number)
        return catalog_response(preview)
    finally:file.file.close()


@router.put('/datasets/{dataset_id}/dictionary')
def save_dictionary(dataset_id:int,body:DictionarySave):
    from app.services import data_dictionary
    return catalog_response(data_dictionary.save,dataset_id,[f.model_dump() for f in body.columns])


@router.get('/datasets/{dataset_id}/template.csv')
def download_template(dataset_id:int):
    from app.services import data_dictionary
    def download():
        content,filename=data_dictionary.template(dataset_id)
        return Response(content=content,media_type='text/csv; charset=utf-8',headers={'Content-Disposition':f'attachment; filename="{filename}"','Cache-Control':'no-store'})
    return catalog_response(download)


@router.get('/datasets/{dataset_id}/governance-history')
def governance_history(dataset_id:int,actor=Depends(require_business_access)):
    from app.services.csv_scope import reject
    if actor['role'] not in {'admin','data_steward'}:reject(403,'FORBIDDEN','Lịch sử chuyển giao quản trị dành cho Admin và Data Steward.')
    from app.models import AuditLog,User
    from sqlalchemy import select
    from app.services.dataset_catalog import catalog_connection
    def read():
        with catalog_connection() as c:
            rows=c.execute(select(AuditLog,User.username.label('actor_username')).outerjoin(User,User.id==AuditLog.user_id).where(AuditLog.object_type=='datasets',AuditLog.object_id==dataset_id,AuditLog.action=='TRANSFER_STEWARD').order_by(AuditLog.id.desc())).mappings()
            return {'items':[dict(row) for row in rows]}
    return catalog_response(read)
