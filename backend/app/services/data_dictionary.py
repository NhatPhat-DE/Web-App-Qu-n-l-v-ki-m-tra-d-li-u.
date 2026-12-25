"""Dataset schema setup; sample rows are parsed transiently, never imported."""
import csv,io,re,unicodedata
from sqlalchemy import select,insert,update,delete
from app.models import Dataset,DatasetColumn,DatasetVersion
from app.services.quality_rules import rule_connection
from app.services.dataset_metadata import guard_column,validate_field
from app.services.csv_scope import reject
from app.services.csv_reader import parse_csv,CSVValidationError
from app.services.type_inference import infer_types


def preview(content):
    parsed=parse_csv(content,allow_header_only=True)
    if len(parsed.header)>1000:raise CSVValidationError('TOO_MANY_COLUMNS','Cấu trúc tối đa 1.000 trường.')
    hints=infer_types(parsed.header,parsed.rows)
    fields=[]
    for i,name in enumerate(parsed.header):
        validate_field({'name':name})
        proposed=hints[i]['inferred_type']
        fields.append(dict(name=name,description=None,unit=None,data_type=proposed if proposed!='unknown' else None))
    return dict(columns=fields,sample_row_count=parsed.row_count,sample_rows=parsed.rows[:5],suggestions_only=True,no_business_data_created=True)


def save(dataset_id,columns):
    if not columns or len(columns)>1000:reject(422,'INVALID_DICTIONARY','Khai báo từ 1 đến 1.000 trường.')
    for field in columns:validate_field(field)
    names=[f['name'] for f in columns]
    if len(set(names))!=len(names):reject(422,'DUPLICATE_HEADER','Tên trường không được trùng nhau.')
    with rule_connection() as c:
        if not c.execute(select(Dataset.id).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False)).with_for_update()).first():reject(404,'NOT_FOUND','Không tìm thấy bộ dữ liệu.')
        old=[dict(r) for r in c.execute(select(DatasetColumn).where(DatasetColumn.dataset_id==dataset_id).order_by(DatasetColumn.position)).mappings()]
        old_by={f['name']:f for f in old}
        old_shape=[(f['name'],f['data_type']) for f in old];shape=[(f['name'],f.get('data_type')) for f in columns]
        if shape!=old_shape:
            if c.execute(select(DatasetVersion.id).where(DatasetVersion.dataset_id==dataset_id).limit(1)).first():reject(409,'COLUMN_HAS_HISTORY','Đã có phiên bản nghiệp vụ; không thêm/xóa/đổi tên/thứ tự/kiểu trường. Chỉ cập nhật metadata mô tả an toàn.')
            for index,field in enumerate(old):
                if field['name'] not in names or index>=len(shape) or shape[index]!=old_shape[index]:guard_column(c,dataset_id,field['name'])
        # Positive temporary positions avoid immediate unique conflicts during a reorder.
        if old:c.execute(update(DatasetColumn).where(DatasetColumn.dataset_id==dataset_id).values(position=DatasetColumn.position+10000))
        for field in old:
            if field['name'] not in names:c.execute(delete(DatasetColumn).where(DatasetColumn.id==field['id']))
        for position,field in enumerate(columns,1):
            values=dict(position=position,**field)
            if field['name'] in old_by:c.execute(update(DatasetColumn).where(DatasetColumn.id==old_by[field['name']]['id']).values(**values))
            else:c.execute(insert(DatasetColumn).values(dataset_id=dataset_id,**values))
        return {'columns':[dict(r) for r in c.execute(select(DatasetColumn).where(DatasetColumn.dataset_id==dataset_id).order_by(DatasetColumn.position)).mappings()],'business_versions_created':0}


def template(dataset_id):
    from app.services.dataset_catalog import catalog_connection
    from app.services.ownership import dataset_predicate
    with catalog_connection() as c:
        ds=c.execute(select(Dataset.name).where(Dataset.id==dataset_id,Dataset.is_deleted.is_(False),dataset_predicate())).first()
        if not ds:reject(404,'NOT_FOUND','Không tìm thấy bộ dữ liệu trong phạm vi được giao.')
        header=list(c.execute(select(DatasetColumn.name).where(DatasetColumn.dataset_id==dataset_id).order_by(DatasetColumn.position)).scalars())
        if not header:reject(409,'DICTIONARY_REQUIRED','Bộ dữ liệu chưa có cấu trúc trường. Vui lòng thiết lập từ điển dữ liệu trước khi tải mẫu.')
        stream=io.StringIO(newline='');csv.writer(stream,lineterminator='\r\n').writerow(header)
        slug=re.sub('[^a-z0-9]+','_',unicodedata.normalize('NFKD',ds.name).encode('ascii','ignore').decode().lower()).strip('_')
        return ('\ufeff'+stream.getvalue()).encode('utf-8'),'mau_'+(slug[:100] or 'cau_truc_du_lieu')+'.csv'
