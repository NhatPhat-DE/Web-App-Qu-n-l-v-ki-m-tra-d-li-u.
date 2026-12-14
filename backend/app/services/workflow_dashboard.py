"""Read-only manual issue summaries for the batch dashboard."""
from sqlalchemy import select, func
from app.models import DataIssue


def summaries(c, batches, items, latest_runs):
    if not batches:
        return {}
    ids = [b['id'] for b in batches]
    counts = {bid: dict(unprocessed_count=0, uncertain_count=0, ignored_count=0) for bid in ids}
    for bid, status, count in c.execute(
        select(DataIssue.batch_id, DataIssue.status, func.count())
        .where(DataIssue.batch_id.in_(ids))
        .group_by(DataIssue.batch_id, DataIssue.status)
    ):
        if status in ('OPEN', 'IN_PROGRESS', 'PENDING_RECHECK'):
            counts[bid]['unprocessed_count'] += count
    return {
        bid: {'enabled': False, **counts[bid], 'completion_blockers': []}
        for bid in ids
    }
