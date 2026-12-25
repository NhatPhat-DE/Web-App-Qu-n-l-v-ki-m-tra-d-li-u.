from contextvars import ContextVar
from fastapi import Depends,Request
from app.access import require_business_access

actor_id = ContextVar('audit_actor_id',default=None)

async def audited_business_access(request:Request,actor=Depends(require_business_access)):
    token=actor_id.set(actor['user_id'] if request.method not in {'GET','HEAD','OPTIONS'} else None)
    from app.services.ownership import request_actor
    scope_token=request_actor.set(actor)
    try:
        yield actor
    finally:
        request_actor.reset(scope_token)
        actor_id.reset(token)
