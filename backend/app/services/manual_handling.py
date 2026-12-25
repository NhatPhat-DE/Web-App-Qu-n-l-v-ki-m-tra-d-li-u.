"""Xử lý thủ công từng vi phạm của đúng lần kiểm tra; không đối soát xuyên phiên bản."""
from sqlalchemy import select,insert,update,func
from app.models import DataIssue,IssueEvent,QualityViolation,QualityRun,DatasetVersion
from app.services.quality_rules import rule_connection
from app.services.quality_history import find_run
from app.services.csv_scope import reject
from app.services.ownership import assert_batch_access

PREFIX='manual-violation:'
WRITERS={'admin','data_steward','data_owner'}


def issue_event(c, issue_id, action, old, new, note, actor=None, run_id=None):
    c.execute(insert(IssueEvent).values(
        issue_id=issue_id, action=action, from_status=old, to_status=new, note=note, run_id=run_id,
        actor_id=actor['user_id'] if actor else None, actor_label=actor['username'] if actor else 'SYSTEM',
    ))


def permission(actor):
    if not actor or actor['role'] not in WRITERS:reject(403,'FORBIDDEN','Bạn chỉ có quyền xem trạng thái xử lý lỗi.')


def source(c,dataset_id,run_id,violation_id,lock=False):
    run=find_run(c,dataset_id,run_id)
    if run['status']!='completed':reject(409,'RUN_NOT_COMPLETED','Chỉ nhận xử lý lỗi của lần kiểm tra đã hoàn tất.')
    q=select(QualityViolation).where(QualityViolation.id==violation_id,QualityViolation.run_id==run_id)
    if lock:q=q.with_for_update()
    v=c.execute(q).mappings().first()
    if v is None:reject(404,'NOT_FOUND','Không tìm thấy lỗi trong lần kiểm tra này.')
    return run,v


def serialize(c,item):
    events=[dict(e) for e in c.execute(select(IssueEvent).where(IssueEvent.issue_id==item['id']).order_by(IssueEvent.id)).mappings()]
    first=next(e for e in events if e['action']=='MANUAL_CLAIM')
    return dict(id=item['id'],violation_id=int(item['issue_key'][len(PREFIX):]),status=item['status'],revision=item['status_revision'],assignee_id=first['actor_id'],assignee_name=first['actor_label'],claimed_at=first['created_at'],events=events)


def listing(dataset_id,run_id):
    with rule_connection() as c:
        find_run(c,dataset_id,run_id)
        rows=c.execute(select(DataIssue).where(DataIssue.dataset_id==dataset_id,DataIssue.origin_run_id==run_id,DataIssue.issue_key.startswith(PREFIX)).order_by(DataIssue.id)).mappings()
        return {'items':[serialize(c,r) for r in rows]}


def claim(dataset_id,run_id,violation_id,actor):
    permission(actor)
    with rule_connection() as c:
        run=find_run(c,dataset_id,run_id)
        from app.services.csv_scope import lock_batch
        lock_batch(c,dataset_id,run['batch_id'])
        assert_batch_access(c,dataset_id,run['batch_id'],actor)
        run,v=source(c,dataset_id,run_id,violation_id,True)
        key=PREFIX+str(violation_id)
        old=c.execute(select(DataIssue).where(DataIssue.batch_id==run['batch_id'],DataIssue.issue_key==key)).mappings().first()
        if old:
            owner=serialize(c,old)['assignee_name']
            reject(409,'ALREADY_CLAIMED',f'Lỗi đã được {owner} nhận xử lý. Tải lại trạng thái để xem thông tin mới nhất.')
        rule=next(r for r in run['rule_snapshot'] if r['id']==v['rule_id_snapshot'])
        item=c.execute(insert(DataIssue).values(dataset_id=dataset_id,batch_id=run['batch_id'],issue_key=key,context_key='MANUAL_ONLY',rule_id_snapshot=v['rule_id_snapshot'],rule_snapshot=rule,origin_run_id=run_id,origin_version_id=run['dataset_version_id'],last_run_id=run_id,status='IN_PROGRESS').returning(*DataIssue.__table__.columns)).mappings().one()
        issue_event(c,item['id'],'MANUAL_CLAIM','OPEN','IN_PROGRESS','Nhận xử lý lỗi của lần kiểm tra này.',actor,run_id)
        return serialize(c,item)


def change(dataset_id,run_id,violation_id,status,note,revision,actor):
    permission(actor)
    supervisory=actor['role'] in {'admin','data_steward'}
    if status in {'RESOLVED','IN_PROGRESS'} and not supervisory:reject(403,'STEWARD_REQUIRED','Chỉ Data Steward hoặc admin được xác minh, đóng hoặc trả lại lỗi.')
    if status not in {'PENDING_RECHECK','IN_PROGRESS','RESOLVED'}:reject(422,'INVALID_STATUS','Trạng thái yêu cầu không hợp lệ.')
    if status in {'RESOLVED','IN_PROGRESS'} and not note.strip():reject(422,'NOTE_REQUIRED','Ghi lý do và bằng chứng/ghi chú xác minh trước khi đóng hoặc trả lại lỗi.')
    with rule_connection() as c:
        run=find_run(c,dataset_id,run_id)
        from app.services.csv_scope import lock_batch
        lock_batch(c,dataset_id,run['batch_id'])
        assert_batch_access(c,dataset_id,run['batch_id'],actor)
        run,v=source(c,dataset_id,run_id,violation_id,True)
        item=c.execute(select(DataIssue).where(DataIssue.batch_id==run['batch_id'],DataIssue.issue_key==PREFIX+str(violation_id)).with_for_update()).mappings().first()
        if item is None:reject(409,'NOT_CLAIMED','Lỗi chưa được nhận xử lý.')
        detail=serialize(c,item)
        if not supervisory and detail['assignee_id']!=actor['user_id']:reject(403,'NOT_ASSIGNEE','Chỉ người đã nhận lỗi được báo đã sửa.')
        if item['status_revision']!=revision:reject(409,'ISSUE_CHANGED','Trạng thái đã thay đổi. Tải lại trước khi thao tác.')
        allowed={'IN_PROGRESS':{'PENDING_RECHECK'},'PENDING_RECHECK':{'RESOLVED','IN_PROGRESS'},'RESOLVED':set()}
        if status not in allowed.get(item['status'],set()):reject(409,'INVALID_TRANSITION','Không thể chuyển trạng thái theo yêu cầu.')
        c.execute(update(DataIssue).where(DataIssue.id==item['id']).values(status=status,status_revision=DataIssue.status_revision+1,updated_at=func.now()))
        issue_event(c,item['id'],'MANUAL_RESOLVED' if status=='RESOLVED' else 'MANUAL_RETURNED' if status=='IN_PROGRESS' else 'MANUAL_REPORTED',item['status'],status,note.strip(),actor,run_id)
        item=dict(item,status=status,status_revision=item['status_revision']+1)
        return serialize(c,item)
