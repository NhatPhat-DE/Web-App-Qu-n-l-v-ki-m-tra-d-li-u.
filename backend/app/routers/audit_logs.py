from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from app.access import require_business_access
from app.models import AuditLog, User
from app.routers.datasets import catalog_response, error_response
from app.services.dataset_catalog import catalog_connection

router = APIRouter(tags=['audit logs'])


@router.get('/audit-logs')
def list_audit_logs(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    action: str | None = Query(None),
    object_type: str | None = Query(None),
    q: str | None = Query(None),
    actor=Depends(require_business_access),
):
    if actor['role'] not in ('admin', 'data_steward'):
        return error_response(403, 'FORBIDDEN', 'Chỉ quản trị viên hoặc Data Steward được xem nhật ký hoạt động.')

    def fetch():
        with catalog_connection() as c:
            base = select(
                AuditLog.id,
                AuditLog.user_id,
                User.username.label('username'),
                AuditLog.action,
                AuditLog.object_type,
                AuditLog.object_id,
                AuditLog.before_data,AuditLog.after_data,
                AuditLog.created_at,
            ).select_from(AuditLog).outerjoin(User, User.id == AuditLog.user_id)

            count_q = select(func.count()).select_from(AuditLog).outerjoin(User, User.id == AuditLog.user_id)

            if action and action.strip():
                act = action.strip()
                base = base.where(AuditLog.action == act)
                count_q = count_q.where(AuditLog.action == act)
            if object_type and object_type.strip():
                obj = object_type.strip()
                base = base.where(AuditLog.object_type == obj)
                count_q = count_q.where(AuditLog.object_type == obj)
            if q and q.strip():
                pattern = f"%{q.strip()}%"
                cond = (
                    User.username.ilike(pattern)
                    | AuditLog.action.ilike(pattern)
                    | AuditLog.object_type.ilike(pattern)
                )
                base = base.where(cond)
                count_q = count_q.where(cond)

            total = c.execute(count_q).scalar_one()
            rows = (
                c.execute(
                    base.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                    .limit(page_size)
                    .offset((page - 1) * page_size)
                )
                .mappings()
                .all()
            )
            actions = list(c.execute(select(AuditLog.action).distinct().order_by(AuditLog.action)).scalars())
            object_types = list(c.execute(select(AuditLog.object_type).distinct().order_by(AuditLog.object_type)).scalars())
            return {
                'items': [dict(r) for r in rows],
                'total': total,
                'page': page,
                'page_size': page_size,
                'actions': actions,
                'object_types': object_types,
            }

    return catalog_response(fetch)
