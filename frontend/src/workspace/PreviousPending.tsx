import { useState } from 'react'
import type { RunSummary } from '../api/runs'
import type { Handling } from './ManualHandling'
import { request } from './api'
import { pendingGroups, scanPending, scanSize } from './handlingState'
import { runLabel } from './presentation'
import { Button, Notice, number, useLoad } from './ui'

export default function PreviousPending({ datasetId, runs, select }: {
  datasetId: number
  runs: RunSummary[]
  select: (id: number, status: string) => void
}) {
  // Parent keys this scan by dataset, selected run and candidate IDs.
  const [progress, setProgress] = useState(() => ({
    done: new Map<number, number[]>(),
    queue: runs,
  }))
  const scan = useLoad(signal => scanPending(progress.queue, signal, (r, abort) =>
    request<{ items: Handling[] }>(`/api/datasets/${datasetId}/runs/${r.run_id}/handling`, abort)
  ), [progress, datasetId])
  const known = new Map([...progress.done, ...(scan.data?.pending ?? [])])
  // Failed requests must not prevent reaching older runs.
  const unread = scan.data ? progress.queue.slice(scanSize) : progress.queue
  const retry = scan.data?.failed ?? []
  const queue = [...unread, ...retry]
  const groups = pendingGroups(runs, known)
  const missing = runs.length - known.size
  const failed = !!scan.error || retry.length > 0
  if (!missing && !groups.length) return null
  return <Notice kind={failed || groups.length ? 'warning' : 'info'}>
    {groups.length > 0 && <div className="button-row">
      <strong>Hồ sơ chờ xác minh trong cùng đợt</strong>
      {groups.map(({run, count}) => <Button key={run.run_id}
        onClick={() => select(run.run_id, 'PENDING_RECHECK')}>
        {runLabel(run)} · v{run.version_number} · {number(count)} chờ xác minh
      </Button>)}
    </div>}
    {missing > 0 && <div className="button-row">
      <span>{scan.loading ? 'Đang đối chiếu' : 'Đối chiếu chưa đầy đủ'} · Đã đọc {known.size}/{runs.length} lần kiểm tra trước có vi phạm.</span>
      {!!retry.length && <span>Không tải được {retry.length} lần trong nhóm vừa đọc.</span>}
      {!scan.loading && <Button onClick={() => setProgress({ done: known, queue })}>
        {failed && !unread.length ? 'Thử lại đối chiếu' : `Đọc tiếp ${Math.min(missing, scanSize)} lần`}
      </Button>}
    </div>}
  </Notice>
}
