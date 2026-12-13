import { useMemo } from 'react'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  Minus,
} from 'lucide-react'
import { fetchQualitySummary, fetchRunComparison } from '../api/runs'
import type { QualitySummary, RunSummary } from '../api/runs'
import { allPages } from './api'
import type { CatalogEntry } from './api'
import { percent, runLabel } from './presentation'
import { Badge, Button, Field, LoadState, date, number, ruleLabels, useLoad } from './ui'

const nonComparableLabels: Record<string, string> = {
  BATCH_DIFFERENT: 'Hai lần kiểm tra thuộc hai đợt khác nhau.',
  RULE_REVISION_DIFFERENT: 'Phiên bản bộ quy tắc giữa hai lần kiểm tra đã thay đổi.',
  RULE_SET_FINGERPRINT_DIFFERENT: 'Danh sách hoặc cấu hình quy tắc áp dụng khác nhau.',
  ENGINE_VERSION_DIFFERENT: 'Phiên bản bộ máy kiểm tra chất lượng khác nhau.',
}

function formatSignedInt(val: number) {
  if (val > 0) return `+${number(val)}`
  if (val < 0) return `−${number(Math.abs(val))}`
  return '0'
}

function formatSignedPts(valStr: string) {
  const n = Number(valStr)
  if (!Number.isFinite(n)) return valStr
  const abs = Math.abs(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
  if (n > 0) return `+${abs} điểm %`
  if (n < 0) return `−${abs} điểm %`
  return '0 điểm %'
}

function DeltaPill({
  comparable,
  delta,
  invertGood = false,
  formatted,
}: {
  comparable: boolean
  delta: number
  invertGood?: boolean
  formatted: string
}) {
  if (!comparable) {
    return <span className="mvp-delta-pill is-neutral">Không áp dụng</span>
  }
  if (delta === 0) {
    return (
      <span className="mvp-delta-pill is-neutral">
        <Minus size={13} aria-hidden="true" />
        Không đổi
      </span>
    )
  }
  const improved = invertGood ? delta > 0 : delta < 0
  return (
    <span className={`mvp-delta-pill ${improved ? 'is-good' : 'is-bad'}`}>
      {delta > 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}
      {formatted}
    </span>
  )
}

export default function BatchComparePanel({
  dataset,
  batchId,
  onOpenRun,
  onGoIntake,
  hasFile = true,
  hasRules = true,
}: {
  dataset: CatalogEntry
  batchId: number
  onOpenRun?: (runId: number) => void
  onGoIntake?: () => void
  hasFile?: boolean
  hasRules?: boolean
}) {
  const runs = useLoad(
    signal => allPages<RunSummary>(`/api/datasets/${dataset.id}/runs?batch_id=${batchId}`, signal),
    [dataset.id, batchId],
  )
  const completed = (runs.data ?? [])
    .filter(r => r.batch_id === batchId && r.status === 'completed')
    .sort((a, b) => b.run_id - a.run_id)

  const q = new URLSearchParams(location.hash.split('?')[1])
  const a = Number(q.get('a')) || (q.has('a') ? 0 : completed[1]?.run_id ?? 0)
  const b = Number(q.get('b')) || (q.has('b') ? 0 : completed[0]?.run_id ?? 0)
  const valid = completed.some(r => r.run_id === a) && completed.some(r => r.run_id === b)

  const comparison = useLoad(
    signal => (valid ? fetchRunComparison(dataset.id, a, b, signal) : Promise.resolve(null)),
    [dataset.id, a, b, valid],
  )
  const result = comparison.data

  // Load per-rule quality summaries for A and B in parallel (non-blocking if unavailable)
  const ruleSummaries = useLoad(
    async signal => {
      if (!valid) return null
      const [sumA, sumB] = await Promise.all([
        fetchQualitySummary(dataset.id, a, 1, 1, signal).catch(() => null),
        a === b
          ? Promise.resolve<QualitySummary | null>(null)
          : fetchQualitySummary(dataset.id, b, 1, 1, signal).catch(() => null),
      ])
      return { a: sumA, b: a === b ? sumA : sumB }
    },
    [dataset.id, a, b, valid],
  )

  function updatePair(nextA: number, nextB: number) {
    const next = new URLSearchParams({ tab: 'compare', a: String(nextA), b: String(nextB) })
    location.hash = `#/datasets/${dataset.id}/batches/${batchId}?${next}`
  }

  function choose(side: 'a' | 'b', value: string) {
    const num = Number(value)
    updatePair(side === 'a' ? num : a, side === 'b' ? num : b)
  }

  const ruleRows = useMemo(() => {
    const sumA = ruleSummaries.data?.a
    const sumB = ruleSummaries.data?.b
    if (!sumA && !sumB) return []
    const map = new Map<
      string,
      {
        key: string
        name: string
        ruleType: string
        columns: string[]
        aViolations: number | null
        bViolations: number | null
        aRows: number | null
        bRows: number | null
      }
    >()
    for (const r of sumA?.rules.items ?? []) {
      const key = `${r.rule_id_snapshot}:${r.name}`
      map.set(key, {
        key,
        name: r.name,
        ruleType: r.rule_type,
        columns: r.columns,
        aViolations: r.violation_count,
        bViolations: null,
        aRows: r.violating_row_count,
        bRows: null,
      })
    }
    for (const r of sumB?.rules.items ?? []) {
      const key = `${r.rule_id_snapshot}:${r.name}`
      const existing = map.get(key)
      if (existing) {
        existing.bViolations = r.violation_count
        existing.bRows = r.violating_row_count
      } else {
        map.set(key, {
          key,
          name: r.name,
          ruleType: r.rule_type,
          columns: r.columns,
          aViolations: null,
          bViolations: r.violation_count,
          aRows: null,
          bRows: r.violating_row_count,
        })
      }
    }
    return [...map.values()].sort((x, y) => {
      const maxX = Math.max(x.aViolations ?? 0, x.bViolations ?? 0)
      const maxY = Math.max(y.aViolations ?? 0, y.bViolations ?? 0)
      return maxY - maxX || x.name.localeCompare(y.name, 'vi')
    })
  }, [ruleSummaries.data])

  const maxRuleViolations = Math.max(
    1,
    ...ruleRows.map(r => Math.max(r.aViolations ?? 0, r.bViolations ?? 0)),
  )

  return (
    <div className="form-stack">
      <section className="panel panel-pad">
        <div className="mvp-compare-header">
          <div>
            <h2>So sánh chất lượng giữa hai lần kiểm tra</h2>
            <p className="helper-text">
              Chênh lệch tổng phản ánh mức thay đổi số lượng vi phạm, không chứng minh từng bản ghi lỗi cụ thể đã được sửa.
            </p>
          </div>
        </div>

        <LoadState loading={runs.loading} error={runs.error} retry={runs.reload} />

        {!runs.loading && completed.length < 2 ? (
          <div className="mvp-compare-empty-state">
            <p className="helper-text">
              <strong>Cần ít nhất 2 lần kiểm tra hoàn tất để so sánh.</strong>{' '}
              Hiện đợt này có {number(completed.length)} lần kiểm tra hoàn tất.
            </p>
            {onGoIntake && (
              <Button tone="primary" onClick={onGoIntake}>
                {!hasFile ? 'Nộp tệp CSV đầu tiên' : !hasRules ? 'Mở đợt thiết lập quy tắc' : 'Nộp bản sửa hoặc chạy thêm lần kiểm tra'}
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="mvp-compare-selector-row">
              <Field label="A · Mốc tham chiếu">
                <select value={a} onChange={e => choose('a', e.target.value)}>
                  <option value={0}>Chọn lần kiểm tra</option>
                  {completed.map(r => (
                    <option key={r.run_id} value={r.run_id}>
                      {runLabel(r)} · v{r.version_number} ({number(r.error_row_count ?? 0)} dòng lỗi · {date(r.started_at)})
                    </option>
                  ))}
                </select>
              </Field>

              <Button
                tone="ghost"
                className="mvp-compare-swap"
                disabled={!valid || a === b}
                title="Đổi chiều A và B"
                aria-label="Đổi chiều mốc tham chiếu A và mốc đối chiếu B"
                onClick={() => updatePair(b, a)}
              >
                <ArrowLeftRight size={16} />
                Đổi chiều
              </Button>

              <Field label="B · Mốc đối chiếu">
                <select value={b} onChange={e => choose('b', e.target.value)}>
                  <option value={0}>Chọn lần kiểm tra</option>
                  {completed.map(r => (
                    <option key={r.run_id} value={r.run_id}>
                      {runLabel(r)} · v{r.version_number} ({number(r.error_row_count ?? 0)} dòng lỗi · {date(r.started_at)})
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <LoadState loading={comparison.loading} error={comparison.error} retry={comparison.reload} />

            {result && (
              <div className="mvp-compare-body">
                <div className="mvp-compare-status-bar">
                  {result.comparable ? (
                    <div className="mvp-comparable-ok" role="status">
                      <CheckCircle2 size={17} aria-hidden="true" />
                      <span>
                        Cùng điều kiện kiểm tra ({number(result.a.rule_snapshot.length)} quy tắc)
                      </span>
                    </div>
                  ) : (
                    <div className="mvp-warning-callout" role="status">
                      <AlertTriangle size={19} aria-hidden="true" />
                      <div>
                        <strong>Khác điều kiện kiểm tra</strong>
                        <p>Khác quy tắc, cấu trúc hoặc điều kiện kiểm tra; không kết luận cải thiện.</p>
                        {result.non_comparable_reasons.length > 0 && (
                          <ul className="mvp-compare-reasons">
                            {result.non_comparable_reasons.map(reason => (
                              <li key={reason}>{nonComparableLabels[reason] ?? reason}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                  {onOpenRun && (
                    <div className="button-row">
                      <Button tone="secondary" onClick={() => onOpenRun(result.a.run_id)}>Xem kết quả A</Button>
                      <Button tone="secondary" onClick={() => onOpenRun(result.b.run_id)}>Xem kết quả B</Button>
                    </div>
                  )}
                </div>

                {/* 1 bảng đối chiếu tổng hợp */}
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Chỉ số</th>
                        <th>A · {runLabel(result.a)} (v{result.a.version.version_number})</th>
                        <th>B · {runLabel(result.b)} (v{result.b.version.version_number})</th>
                        <th>Chênh lệch B − A</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: 'Bản ghi', left: number(result.a.total_rows), right: number(result.b.total_rows), delta: result.delta ? formatSignedInt(result.delta.total_rows) : '—', num: result.delta?.total_rows ?? 0, neutral: true },
                        { label: 'Dòng vi phạm', left: number(result.a.error_row_count), right: number(result.b.error_row_count), delta: result.delta ? `${formatSignedInt(result.delta.error_row_count)} dòng` : '—', num: result.delta?.error_row_count ?? 0, invertGood: false },
                        { label: 'Lượt vi phạm', left: number(result.a.violation_count), right: number(result.b.violation_count), delta: result.delta ? `${formatSignedInt(result.delta.violation_count)} lượt` : '—', num: result.delta?.violation_count ?? 0, invertGood: false },
                        { label: 'Tỷ lệ đạt chuẩn', left: percent(result.a.pass_rate), right: percent(result.b.pass_rate), delta: result.delta ? formatSignedPts(result.delta.pass_rate) : '—', num: result.delta ? Number(result.delta.pass_rate) : 0, invertGood: true },
                      ].map(row => (
                        <tr key={row.label}>
                          <td><strong>{row.label}</strong></td>
                          <td>{row.left}</td>
                          <td>{row.right}</td>
                          <td>
                            {row.neutral ? (
                              <span className="mvp-delta-pill is-neutral">{result.comparable ? row.delta : 'Không áp dụng'}</span>
                            ) : (
                              <DeltaPill comparable={result.comparable} delta={row.num} invertGood={row.invertGood} formatted={row.delta} />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <details className="result-disclosure">
                  <summary>Chi tiết kỹ thuật</summary>
                  <p>
                    A: #{result.a.run_id} ({result.a.version.original_filename}) · B: #{result.b.run_id} ({result.b.version.original_filename}) · Engine: {result.a.engine_version}
                  </p>
                </details>
              </div>
            )}
          </>
        )}
      </section>

      {/* Phân rã chênh lệch theo từng quy tắc */}
      {result && ruleRows.length > 0 && (
        <section className="panel panel-pad">
          <div className="mvp-compare-chart-head">
            <h3>Phân rã lượt vi phạm theo từng quy tắc</h3>
            <span className="mvp-chart-sub">{number(ruleRows.length)} quy tắc áp dụng</span>
          </div>
          <div className="table-scroll">
            <table className="mvp-rule-compare-table">
              <thead>
                <tr>
                  <th>Quy tắc</th>
                  <th>Trường</th>
                  <th>A (lượt)</th>
                  <th>B (lượt)</th>
                  <th>Chênh lệch</th>
                </tr>
              </thead>
              <tbody>
                {ruleRows.map(r => {
                  const aVal = r.aViolations ?? 0
                  const bVal = r.bViolations ?? 0
                  const diff = bVal - aVal
                  const canDiff = result.comparable && r.aViolations !== null && r.bViolations !== null
                  const aW = aVal > 0 ? Math.max(4, Math.round((aVal / maxRuleViolations) * 100)) : 0
                  const bW = bVal > 0 ? Math.max(4, Math.round((bVal / maxRuleViolations) * 100)) : 0
                  return (
                    <tr key={r.key}>
                      <td>
                        <strong>{r.name}</strong>
                        <div className="mvp-rule-compare-sub">
                          <Badge tone="neutral">{ruleLabels[r.ruleType] ?? r.ruleType}</Badge>
                          <div className="mvp-mini-dual-bar" aria-hidden="true">
                            <span className="is-a" style={{ width: `${aW}%` }} />
                            <span className="is-b" style={{ width: `${bW}%` }} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <code>{r.columns.join(' + ')}</code>
                      </td>
                      <td className="mvp-num-cell">{r.aViolations === null ? '—' : number(r.aViolations)}</td>
                      <td className="mvp-num-cell">{r.bViolations === null ? '—' : number(r.bViolations)}</td>
                      <td>
                        <DeltaPill
                          comparable={canDiff}
                          delta={diff}
                          formatted={formatSignedInt(diff)}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
