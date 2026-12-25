"""One task per assigned batch; mutually exclusive workflow states, no cross-owner aggregates."""
from sqlalchemy import select,func
from app.models import DataBatch,Dataset,DataIssue
from app.services.ownership import request_actor,batch_predicate,assignment_info
from app.services.dataset_catalog import catalog_connection
from app.services.batch_dashboard import dashboard
from app.services.csv_scope import reject

LABELS={'NO_FILE':'Chưa nộp dữ liệu','UNCHECKED':'Chưa kiểm tra','NEEDS_RULES':'Chờ thiết lập quy tắc','HAS_ERRORS':'Có lỗi cần hiệu chỉnh','IN_PROGRESS':'Đang xử lý','PENDING_RECHECK':'Chờ xác minh','PASSED':'Đạt quy tắc','VERIFIED':'Đã xác minh lỗi','RUNNING':'Đang kiểm tra','LEGACY':'Lịch sử chưa đối soát'}

def my_work():
    actor=request_actor.get()
    if not actor or actor['role']!='data_owner':reject(403,'OWNER_REQUIRED','Không gian này dành cho Data Owner hiện tại.')
    data=dashboard(data_scope='ALL');items=[]
    with catalog_connection() as c:
        for original in data['items']:
            item=dict(original);state=item['status'];run=item['run']
            if state in {'FAILED','STALE'}:state='UNCHECKED'
            if state=='HAS_ERRORS' and run:
                counts={status:n for status,n in c.execute(select(DataIssue.status,func.count()).where(DataIssue.batch_id==item['batch_id'],DataIssue.origin_run_id==run['id']).group_by(DataIssue.status))}
                unresolved=max(0,run['violation_count']-sum(counts.values()))
                if counts.get('IN_PROGRESS',0):state='IN_PROGRESS'
                elif unresolved:state='HAS_ERRORS'
                elif counts.get('PENDING_RECHECK',0):state='PENDING_RECHECK'
                elif counts.get('RESOLVED',0)>=run['violation_count']:state='VERIFIED'
            item['work_state']=state;item['work_label']=LABELS.get(state,'Cần xem lại')
            item['action_label']='Nộp CSV' if state=='NO_FILE' else 'Chạy kiểm tra' if state=='UNCHECKED' else 'Xem lỗi' if state=='HAS_ERRORS' else 'Tiếp tục xử lý' if state=='IN_PROGRESS' else 'Xem đợt' if state=='NEEDS_RULES' else 'Xem kết quả'
            item['action_tab']='intake' if state in {'NO_FILE','UNCHECKED'} else 'rules' if state=='NEEDS_RULES' else 'results'
            items.append(item)
        legacy=c.execute(select(DataBatch,Dataset.name.label('dataset_name'),Dataset.data_classification).join(Dataset,Dataset.id==DataBatch.dataset_id).where(Dataset.is_deleted.is_(False),batch_predicate(),DataBatch.scope_status=='LEGACY_UNRECONCILED')).mappings()
        for b in legacy:
            items.append(dict(batch_id=b['id'],dataset_id=b['dataset_id'],dataset_name=b['dataset_name'],batch_name=b['name'],store_id=b['store_id'],period_label=b['period_label'],data_classification=b['data_classification'],scope_status=b['scope_status'],current_version=None,work_state='LEGACY',work_label=LABELS['LEGACY'],action_label='Xem lịch sử',action_tab='intake'))
    priority={state:i for i,state in enumerate(['NO_FILE','UNCHECKED','HAS_ERRORS','IN_PROGRESS','NEEDS_RULES','PENDING_RECHECK','RUNNING','PASSED','VERIFIED','LEGACY'])}
    items.sort(key=lambda item:(priority.get(item['work_state'],99),item['batch_id']))
    states=[item['work_state'] for item in items]
    return {'items':items,'summary':{'total_assigned':len(items),'not_submitted':states.count('NO_FILE'),'needs_attention':sum(v in {'UNCHECKED','HAS_ERRORS','IN_PROGRESS','NEEDS_RULES'} for v in states),'pending_verification':states.count('PENDING_RECHECK'),'running':states.count('RUNNING'),'completed':sum(v in {'PASSED','VERIFIED'} for v in states),'history_only':states.count('LEGACY')},'counting_policy':'Mỗi đợt chỉ thuộc một trạng thái. Ưu tiên chưa nộp; chưa kiểm tra/cấu hình; lỗi đang xử lý hoặc chưa nhận; chờ xác minh; đạt/đã xác minh. KPI Tổng gồm cả đợt đạt, đang chạy và lịch sử; các KPI công việc không cộng trùng. Phạm vi chỉ các đợt được giao, gồm cả TEST được gắn nhãn.'}
