import type { RunSummary } from '../api/runs'
import type { Handling } from './ManualHandling'

// A missing entry only means OPEN after a complete, valid response.
export function handlingSnapshot(data: { items: Handling[] }, total: number | null) {
  const invalid = new Error('Dữ liệu trạng thái xử lý chưa đầy đủ.')
  if (!Array.isArray(data?.items) || total == null) throw invalid
  const byViolation = new Map<number, Handling>()
  const ids = new Set<number>()
  for (const h of data.items) {
    if (!Number.isSafeInteger(h?.id) || !Number.isSafeInteger(h.violation_id) ||
        !Number.isSafeInteger(h.revision) || !Array.isArray(h.events) ||
        !['IN_PROGRESS', 'PENDING_RECHECK', 'RESOLVED'].includes(h.status)) throw invalid
    const prior = byViolation.get(h.violation_id)
    if (prior && prior.id === h.id && prior.status === h.status && prior.revision === h.revision) continue
    if (prior || ids.has(h.id)) throw invalid
    ids.add(h.id)
    byViolation.set(h.violation_id, h)
  }
  if (byViolation.size > total) throw invalid
  return { items: [...byViolation.values()], byViolation }
}

// Migration 0016 assigns a sequence within the batch. Global IDs can be
// allocated in a different order during concurrent checks.
function earlierInBatch(r: RunSummary, current: RunSummary) {
  if (current.batch_id == null || r.batch_id !== current.batch_id || r.run_id === current.run_id) return false
  return r.batch_run_number != null && current.batch_run_number != null
    ? r.batch_run_number < current.batch_run_number : r.run_id < current.run_id
}

export function incompleteHistory(runs: RunSummary[], current: RunSummary) {
  if (!current.batch_id || !current.batch_run_number) return true
  const numbers = runs.filter(r => earlierInBatch(r, current)).map(r => r.batch_run_number)
  return new Set(numbers.filter(n => n != null && n > 0)).size !== current.batch_run_number - 1
}

export function previousRuns(runs: RunSummary[], current: RunSummary) {
  const earlier = runs.filter(r => earlierInBatch(r, current) && r.status === 'completed' && r.violation_count !== 0)
  return [...new Map(earlier.map(r => [r.run_id, r])).values()]
    .sort((a, b) => (b.batch_run_number ?? b.run_id) - (a.batch_run_number ?? a.run_id))
}

export const scanSize = 12
export async function scanPending(runs: RunSummary[], signal: AbortSignal,
  load: (run: RunSummary, signal: AbortSignal) => Promise<{ items: Handling[] }>) {
  let cursor = 0
  const pending = new Map<number, number[]>()
  const failed: RunSummary[] = []
  async function worker() {
    while (cursor < Math.min(scanSize, runs.length)) {
      signal.throwIfAborted()
      const run = runs[cursor++]
      try {
        const snapshot = handlingSnapshot(await load(run, signal), run.violation_count)
        pending.set(run.run_id, snapshot.items.filter(h => h.status === 'PENDING_RECHECK').map(h => h.id))
      } catch {
        signal.throwIfAborted()
        failed.push(run)
      }
    }
  }
  await Promise.all([worker(), worker()])
  return { pending, failed }
}

export function pendingGroups(runs: RunSummary[], pending: Map<number, number[]>) {
  const seen = new Set<number>()
  return runs.flatMap(run => {
    const before = seen.size
    pending.get(run.run_id)?.forEach(id => seen.add(id))
    return seen.size > before ? [{ run, count: seen.size - before }] : []
  })
}
