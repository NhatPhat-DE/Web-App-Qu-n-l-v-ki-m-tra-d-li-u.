from fastapi import Request, HTTPException
import re
from sqlalchemy.exc import SQLAlchemyError
from app.services.auth_sessions import find_session, SessionError
from app.services.quality_rules import rule_connection
from app.services.csrf import validate_session_csrf, CSRFError
from app.routers.auth import check_origin
from app.auth_config import AuthConfigurationError
from app.roles import VALID_ROLES


def require_business_access(request: Request):
    token=request.cookies.get('datalens_session')
    if not token: raise HTTPException(401,detail={'code':'UNAUTHENTICATED','message':'Vui lòng đăng nhập.'})
    try:
        with rule_connection() as connection: session=find_session(connection,token)
        if session['role'] not in VALID_ROLES:
            raise HTTPException(403,detail={'code':'FORBIDDEN','message':'Vai trò không hợp lệ.'})
        try:dataset_id=int(request.path_params.get('dataset_id',0))
        except (TypeError,ValueError):dataset_id=0
        dataset=None
        if dataset_id>0:
            from app.models import Dataset
            from sqlalchemy import select
            with rule_connection() as c:
                dataset=c.execute(select(Dataset.id,Dataset.owner_user_id).where(Dataset.id==int(dataset_id),Dataset.is_deleted.is_(False))).mappings().first()
                if dataset is None:
                    raise HTTPException(404,detail={'code':'NOT_FOUND','message':'Không tìm thấy bộ dữ liệu.'})
        if session['role']=='viewer':
            if request.method not in {'GET','HEAD','OPTIONS'}:
                raise HTTPException(403,detail={'code':'FORBIDDEN','message':'Viewer chỉ được xem dữ liệu.'})
            return session
        if session['role']=='data_owner':
            from app.services.ownership import dataset_predicate,assert_batch_access
            from app.models import DataBatch,DatasetVersion,QualityRun
            from sqlalchemy import select
            with rule_connection() as c:
                if dataset_id>0 and not c.execute(select(Dataset.id).where(Dataset.id==dataset_id,dataset_predicate(session))).first():
                    raise HTTPException(403,detail={'code':'BATCH_OWNER_REQUIRED','message':'Bạn chưa được phân công đợt nào trong bộ dữ liệu này.'})
                targets=[]
                for key in ('batch_id',):
                    raw=request.path_params.get(key)
                    if raw is not None:targets.append(int(raw))
                    targets.extend(int(v) for v in request.query_params.getlist(key) if v.isdigit())
                for key in ('version_id',):
                    values=[request.path_params.get(key),request.query_params.get(key)]
                    for value in values:
                        if value and str(value).isdigit():
                            row=c.execute(select(DatasetVersion.batch_id,DatasetVersion.dataset_id).where(DatasetVersion.id==int(value))).first()
                            if row is None or dataset_id and row.dataset_id!=dataset_id:raise HTTPException(404,detail={'code':'NOT_FOUND','message':'Không tìm thấy phiên bản phù hợp.'})
                            assert_batch_access(c,row.dataset_id,row.batch_id,session)
                for key in ('run_id','a_run_id','b_run_id'):
                    value=request.path_params.get(key) or request.query_params.get(key)
                    if value and str(value).isdigit():
                        row=c.execute(select(DatasetVersion.batch_id,DatasetVersion.dataset_id).join(QualityRun,QualityRun.dataset_version_id==DatasetVersion.id).where(QualityRun.id==int(value))).first()
                        if row is None or dataset_id and row.dataset_id!=dataset_id:raise HTTPException(404,detail={'code':'NOT_FOUND','message':'Không tìm thấy lần kiểm tra phù hợp.'})
                        assert_batch_access(c,row.dataset_id,row.batch_id,session)
                for bid in targets:
                    row=c.execute(select(DataBatch.dataset_id).where(DataBatch.id==bid)).first()
                    if row is None or dataset_id and row.dataset_id!=dataset_id:raise HTTPException(404,detail={'code':'NOT_FOUND','message':'Không tìm thấy đợt phù hợp.'})
                    assert_batch_access(c,row.dataset_id,bid,session)
            if dataset_id==0 and request.url.path not in {'/api/datasets','/api/batch-dashboard','/api/my-work','/api/suppliers'}:
                raise HTTPException(403,detail={'code':'FORBIDDEN','message':'Data Owner chỉ được truy cập công việc được phân công.'})
        if session['role']=='data_owner' and request.method not in {'GET','HEAD','OPTIONS'}:
            # Chỉ cho phép các route nghiệp vụ đã xác định; route mới mặc định bị chặn.
            base=rf'/api/datasets/{dataset_id}'
            allowed=any(request.method==method and re.fullmatch(pattern,request.url.path) for method,pattern in [
                ('POST',base+r'/runs/[1-9][0-9]*/violations/[1-9][0-9]*/handling/claim'),
                ('PATCH',base+r'/runs/[1-9][0-9]*/violations/[1-9][0-9]*/handling/status'),
                ('POST',base+r'/batches/[1-9][0-9]*/versions/import'),
                ('POST',base+r'/versions/import'),
                ('POST',base+r'/versions/[1-9][0-9]*/runs'),
            ])
            if not allowed:raise HTTPException(403,detail={'code':'FORBIDDEN','message':'Data Owner không được sửa cấu hình nghiệp vụ.'})
        if request.method not in {'GET','HEAD','OPTIONS'}:
            check_origin(request)
            validate_session_csrf(token,request.headers.get('x-csrf-token'))
        return session
    except SessionError: raise HTTPException(401,detail={'code':'UNAUTHENTICATED','message':'Phiên không còn hiệu lực.'}) from None
    except CSRFError: raise HTTPException(403,detail={'code':'CSRF_REJECTED','message':'CSRF không hợp lệ. Làm mới phiên rồi thử lại thủ công.'}) from None
    except AuthConfigurationError: raise HTTPException(503,detail={'code':'AUTH_CONFIGURATION_ERROR','message':'Cấu hình xác thực chưa sẵn sàng.'}) from None
    except (SQLAlchemyError,ConnectionError): raise HTTPException(503,detail={'code':'DATABASE_UNAVAILABLE','message':'Không thể kết nối cơ sở dữ liệu.'}) from None
