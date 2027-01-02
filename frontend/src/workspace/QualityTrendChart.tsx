import { useState } from 'react'
import { AlertTriangle, ArrowUpRight, TrendingUp } from 'lucide-react'
import { request } from './api'
import { percent } from './presentation'
import { date, number, useLoad } from './ui'

interface TrendPoint {
  run_id: number
  version_id: number
  version_number: number
  started_at: string
  finished_at: string
  engine_version: string
  total_rows: number
  error_row_count: number
  violation_count: number
  error_row_rate: string
  pass_rate: string
  rule_count: number
  rule_set_fingerprint: string
}

interface TrendResponse {
  dataset_id: number
  total_completed: number
  truncated: boolean
  points: TrendPoint[]
}

export default function QualityTrendChart({ datasetId }: { datasetId: number }) {
  const trend = useLoad(
    signal => request<TrendResponse>(`/api/datasets/${datasetId}/quality-trend?limit=20`, signal).catch(() => null),
    [datasetId],
  )
  const [metric, setMetric] = useState<'pass_rate' | 'error_rows'>('pass_rate')
  const [activeIdx, setActiveIdx] = useState<number | null>(null)

  const points = trend.data?.points ?? []
  if (points.length < 2) return null

  const width = 760
  const height = 190
  const padL = 48
  const padR = 34
  const padT = 16
  const padB = 30
  const plotW = width - padL - padR
  const plotH = height - padT - padB

  const values = points.map(p => (metric === 'pass_rate' ? Number(p.pass_rate) : p.error_row_count))
  const maxVal = metric === 'pass_rate' ? 100 : Math.max(1, ...values)

  const coords = points.map((p, idx) => {
    const x = padL + (points.length === 1 ? plotW / 2 : (idx / (points.length - 1)) * plotW)
    const val = values[idx]
    const y = padT + plotH - (val / maxVal) * plotH
    return { x, y, val, point: p }
  })

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`

  const yTicks =
    metric === 'pass_rate'
      ? [0, 25, 50, 75, 100]
      : [0, Math.round(maxVal / 2), maxVal]

  const focusedIdx = activeIdx !== null && activeIdx < points.length ? activeIdx : points.length - 1
  const focused = points[focusedIdx]
  const prevFocused = focusedIdx > 0 ? points[focusedIdx - 1] : null
  const ruleChanged = !!prevFocused && prevFocused.rule_set_fingerprint !== focused.rule_set_fingerprint
  const isPassMetric = metric === 'pass_rate'

  return (
    <details className="panel dg-trend">
      <summary><TrendingUp size={17} aria-hidden="true" /> Xu hướng chất lượng · {number(points.length)} lần kiểm tra gần nhất</summary>
      <div className="mvp-trend-card">
       <div className="mvp-trend-header">
        <p className="helper-text">Trục ngang hiển thị mã lần kiểm tra. Chọn một điểm để mở kết quả.</p>
        <div className="mvp-segmented" role="tablist" aria-label="Chỉ số xu hướng">
          <button
            type="button"
            role="tab"
            aria-selected={isPassMetric}
            className={isPassMetric ? 'is-active' : ''}
            onClick={() => setMetric('pass_rate')}
          >
            Tỷ lệ đạt chuẩn (%)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isPassMetric}
            className={!isPassMetric ? 'is-active' : ''}
            onClick={() => setMetric('error_rows')}
          >
            Dòng vi phạm
          </button>
        </div>
      </div>

      <div className="mvp-trend-svg-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} className="mvp-trend-svg" role="img" aria-label="Biểu đồ xu hướng chất lượng dữ liệu">
          <defs>
            <linearGradient id={`trendGrad-${datasetId}-${metric}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isPassMetric ? 'var(--chart-success)' : 'var(--chart-danger)'} stopOpacity="0.26" />
              <stop offset="100%" stopColor={isPassMetric ? 'var(--chart-success)' : 'var(--chart-danger)'} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map(tick => {
            const y = padT + plotH - (tick / maxVal) * plotH
            return (
              <g key={tick}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} className="mvp-trend-grid" />
                <text x={padL - 8} y={y + 4} textAnchor="end" className="mvp-trend-axis-label">
                  {isPassMetric ? `${tick}%` : number(tick)}
                </text>
              </g>
            )
          })}

          <path d={areaPath} fill={`url(#trendGrad-${datasetId}-${metric})`} />
          <path
            d={linePath}
            fill="none"
            className={`mvp-trend-line ${isPassMetric ? 'is-pass' : 'is-error'}`}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {coords.map((c, idx) => {
            const isSelected = idx === focusedIdx
            const showLabel =
              points.length <= 8 || idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 6) === 0
            return (
              <g key={c.point.run_id}>
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isSelected ? 6 : 4.2}
                  className={`mvp-trend-dot ${isPassMetric ? 'is-pass' : 'is-error'} ${isSelected ? 'is-active' : ''}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`Lần #${c.point.run_id}, ${date(c.point.started_at)}, phiên bản v${c.point.version_number}, đạt chuẩn ${percent(c.point.pass_rate)}, ${c.point.error_row_count} dòng lỗi`}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      location.hash = `#/datasets/${datasetId}/runs/${c.point.run_id}`
                    }
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onFocus={() => setActiveIdx(idx)}
                  onClick={() => {
                    location.hash = `#/datasets/${datasetId}/runs/${c.point.run_id}`
                  }}
                />
                {showLabel && (
                  <text x={c.x} y={height - 8} textAnchor="middle" className="mvp-trend-axis-label">
                    #{c.point.run_id}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      <div className="mvp-trend-inspector">
        <div className="mvp-trend-inspector-main">
          <strong>
            Phiên bản v{focused.version_number} · Lần chạy #{focused.run_id}
          </strong>
          <span className="mvp-trend-sep">·</span>
          <span>{date(focused.started_at)}</span>
          <span className="mvp-trend-sep">·</span>
          <span className="mvp-trend-stat is-pass">Đạt chuẩn: {percent(focused.pass_rate)}</span>
          <span className="mvp-trend-sep">·</span>
          <span className={`mvp-trend-stat ${focused.error_row_count > 0 ? 'is-err' : ''}`}>
            {number(focused.error_row_count)} / {number(focused.total_rows)} dòng lỗi
          </span>
          <span className="mvp-trend-sep">·</span>
          <span>{number(focused.rule_count)} quy tắc</span>
          {ruleChanged && (
            <span className="mvp-trend-rule-note" title="Bộ quy tắc của lần này khác với lần kiểm tra ngay trước đó">
              <AlertTriangle size={13} aria-hidden="true" /> Bộ quy tắc đã thay đổi
            </span>
          )}
        </div>
        <a className="button button-ghost mvp-trend-open" href={`#/datasets/${datasetId}/runs/${focused.run_id}`}>
          Xem kết quả
          <ArrowUpRight size={14} />
        </a>
      </div>
      </div>
    </details>
  )
}
