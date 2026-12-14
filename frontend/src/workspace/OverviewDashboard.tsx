import { useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  Filter,
  Layers,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { request } from './api'
import type { BatchDashboardData, BatchMetric } from './workModel'
import { qualityLabels, qualityOf, selectOverviewWork } from './workModel'
import { percent } from './presentation'
import { Button, Empty, Field, LoadState, PageTitle, date, number, useLoad } from './ui'

export type OverviewMetric = Omit<BatchMetric, 'run' | 'current_version'> & {
  run: (NonNullable<BatchMetric['run']> & { started_at?: string }) | null
  current_version: (NonNullable<BatchMetric['current_version']> & { imported_at?: string }) | null
}

type StatusGroup = '' | 'passed' | 'error' | 'pending'

const batchHref = (ds: number, b: number, tab = 'results') => `#/datasets/${ds}/batches/${b}?tab=${tab}`

function statusTone(state: string) {
  return state === 'PASSED'
    ? 'success'
    : state === 'HAS_ERRORS' || state === 'FAILED'
      ? 'danger'
      : state === 'STALE'
        ? 'warning'
        : state === 'RUNNING'
          ? 'primary'
          : 'neutral'
}

function StatusPill({ state, label }: { state: string; label: string }) {
  const tone = statusTone(state)
  return (
    <span className={`mvp-status-pill mvp-status-pill-${tone}`}>
      <span className="mvp-status-dot" aria-hidden="true" />
      {label}
    </span>
  )
}

function statusGroupOf(item: OverviewMetric): Exclude<StatusGroup, ''> {
  const q = qualityOf(item)
  if (q === 'PASSED') return 'passed'
  if (q === 'HAS_ERRORS' || item.status === 'FAILED') return 'error'
  return 'pending'
}

function updatedAt(item: OverviewMetric) {
  return [item.current_version?.imported_at, item.run?.started_at]
    .filter((v): v is string => !!v)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0]
}

function nextActionLabel(i: OverviewMetric) {
  if (!i.current_version) return 'Nộp CSV'
  if (!i.active_rule_count) return 'Cấu hình quy tắc'
  if (!i.run || i.rules_changed || i.status === 'FAILED') return 'Kiểm tra bản hiện hành'
  if (i.status === 'RUNNING') return 'Xem lần kiểm tra'
  if (qualityOf(i) === 'PASSED') return 'Xem kết quả'
  return 'Xem lỗi'
}

function nextActionTab(i: OverviewMetric) {
  if (!i.current_version) return 'intake'
  if (!i.active_rule_count) return 'rules'
  return 'results'
}

function cleanRateOf(item: OverviewMetric): number | null {
  if (!item.run || !item.run.total_rows || item.rules_changed || item.status === 'FAILED' || item.status === 'RUNNING') {
    return null
  }
  return Math.max(0, Math.min(100, ((item.run.total_rows - item.run.error_row_count) / item.run.total_rows) * 100))
}

function formatPct(value: number) {
  return `${value.toFixed(1).replace(/\.0$/, '')}%`
}

const statusGroupLabels: Record<Exclude<StatusGroup, ''>, string> = {
  passed: 'Đạt chuẩn',
  error: 'Có vi phạm',
  pending: 'Chưa / Cần kiểm tra lại',
}

type TimeRange = '' | 'today' | '7d' | '30d'
const timeRangeLabels: Record<Exclude<TimeRange, ''>, string> = {
  today: 'Hôm nay',
  '7d': '7 ngày qua',
  '30d': '30 ngày qua',
}

function matchesTimeRange(item: OverviewMetric, range: TimeRange): boolean {
  if (!range) return true
  const raw = updatedAt(item)
  if (!raw) return false
  const ts = Date.parse(raw)
  if (!Number.isFinite(ts)) return false
  const now = Date.now()
  if (range === 'today') {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    return ts >= start.getTime()
  }
  const days = range === '7d' ? 7 : 30
  return ts >= now - days * 24 * 60 * 60 * 1000
}

export default function OverviewDashboard({ create, manage }: { create: () => void; manage: boolean }) {
  const [dataScope, setDataScope] = useState<'BUSINESS' | 'TEST'>('BUSINESS')
  const summary = useLoad(
    signal => request<Omit<BatchDashboardData, 'items'> & { items: OverviewMetric[] }>(`/api/batch-dashboard?data_scope=${dataScope}`, signal),
    [dataScope],
  )
  const testProbe = useLoad(
    signal =>
      dataScope === 'BUSINESS' && summary.data && summary.data.items.length === 0
        ? request<Omit<BatchDashboardData, 'items'> & { items: OverviewMetric[] }>('/api/batch-dashboard?data_scope=TEST', signal).catch(() => null)
        : Promise.resolve(null),
    [dataScope, summary.data],
  )
  const d = summary.data

  const [storeFilter, setStoreFilter] = useState('')
  const [datasetFilter, setDatasetFilter] = useState('')
  const [statusGroup, setStatusGroup] = useState<StatusGroup>('')
  const [timeRange, setTimeRange] = useState<TimeRange>('')
  const [query, setQuery] = useState('')
  const [tableMode, setTableMode] = useState<'work' | 'all'>('work')

  const allItems = d?.items ?? []

  const storeOptions = useMemo(() => {
    const map = new Map<string, string>()
    let hasUnassigned = false
    for (const item of allItems) {
      if (item.supplier?.store_id != null) {
        map.set(String(item.supplier.store_id), item.supplier.store_name)
      } else {
        hasUnassigned = true
      }
    }
    const entries = [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'))
    return { entries, hasUnassigned }
  }, [allItems])

  const datasetOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of allItems) {
      map.set(String(item.dataset_id), item.dataset_name)
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'))
  }, [allItems])

  // Items filtered by store, dataset, and search (used for Donut & KPIs before statusGroup slice)
  const scopedItems = useMemo(() => {
    const qNorm = query.trim().toLocaleLowerCase('vi')
    return allItems.filter(item => {
      if (storeFilter) {
        if (storeFilter === '__none__') {
          if (item.supplier?.store_id != null) return false
        } else if (String(item.supplier?.store_id ?? '') !== storeFilter) {
          return false
        }
      }
      if (datasetFilter && String(item.dataset_id) !== datasetFilter) return false
      if (!matchesTimeRange(item, timeRange)) return false
      if (qNorm) {
        const hay = `${item.batch_name} ${item.dataset_name} ${item.supplier?.store_name ?? ''}`.toLocaleLowerCase('vi')
        if (!hay.includes(qNorm)) return false
      }
      return true
    })
  }, [allItems, storeFilter, datasetFilter, timeRange, query])

  const filteredItems = useMemo(() => {
    if (!statusGroup) return scopedItems
    return scopedItems.filter(item => statusGroupOf(item) === statusGroup)
  }, [scopedItems, statusGroup])

  const hasFilters = !!(storeFilter || datasetFilter || statusGroup || timeRange || query.trim())

  function resetFilters() {
    setStoreFilter('')
    setDatasetFilter('')
    setStatusGroup('')
    setTimeRange('')
    setQuery('')
    setTableMode('work')
  }

  function toggleStatusGroup(group: Exclude<StatusGroup, ''>) {
    setStatusGroup(prev => {
      const next = prev === group ? '' : group
      if (next === 'passed') setTableMode('all')
      return next
    })
  }

  function toggleStoreFilter(storeKey: string) {
    setStoreFilter(prev => (prev === storeKey ? '' : storeKey))
  }

  // Recompute KPIs over filteredItems (keeping strict eligible_for_kpi semantics)
  const kpiStats = useMemo(() => {
    if (!d) return null
    if (!hasFilters) {
      const totalRows = d.total_rows
      const violatedRows = d.violated_rows_count
      const totalViolations = d.total_violations_count
      const assessed = d.assessed_batches ?? d.items.filter(i => i.eligible_for_kpi).length
      const rawErrorRate = totalRows > 0 ? (violatedRows / totalRows) * 100 : 0
      return {
        totalBatches: d.items.length,
        assessedBatches: assessed,
        totalRows,
        violatedRows,
        totalViolations,
        violationRateText: d.violation_rate === null ? 'Chưa có' : percent(d.violation_rate),
        errorRateText: d.violation_rate === null ? '0%' : percent(d.violation_rate),
        cleanRateText: totalRows > 0 ? formatPct(100 - rawErrorRate) : '100%',
        rawErrorRate,
      }
    }
    let totalRows = 0
    let violatedRows = 0
    let totalViolations = 0
    let assessedBatches = 0
    for (const item of filteredItems) {
      if (item.eligible_for_kpi && item.run) {
        assessedBatches += 1
        totalRows += item.run.total_rows
        violatedRows += item.run.error_row_count
        totalViolations += item.run.violation_count
      }
    }
    const rawErrorRate = totalRows > 0 ? (violatedRows / totalRows) * 100 : 0
    const rateStr = totalRows > 0 ? formatPct(rawErrorRate) : 'Chưa có'
    return {
      totalBatches: filteredItems.length,
      assessedBatches,
      totalRows,
      violatedRows,
      totalViolations,
      violationRateText: rateStr,
      errorRateText: totalRows > 0 ? rateStr : '0%',
      cleanRateText: totalRows > 0 ? formatPct(100 - rawErrorRate) : '100%',
      rawErrorRate,
    }
  }, [d, filteredItems, hasFilters])

  // Donut breakdown is computed on scopedItems so clicking a slice highlights it without collapsing the other slices
  const donutTotal = scopedItems.length
  const passedCount = scopedItems.filter(i => statusGroupOf(i) === 'passed').length
  const errorCount = scopedItems.filter(i => statusGroupOf(i) === 'error').length
  const pendingCount = Math.max(0, donutTotal - passedCount - errorCount)
  const circ = 2 * Math.PI * 38
  const passedLen = donutTotal ? (passedCount / donutTotal) * circ : 0
  const errorLen = donutTotal ? (errorCount / donutTotal) * circ : 0
  const pendingLen = donutTotal ? (pendingCount / donutTotal) * circ : 0

  // Top 5 error batches within filteredItems
  const topErrorBatches = useMemo(
    () =>
      [...filteredItems]
        .sort((a, b) => (b.run?.error_row_count ?? -1) - (a.run?.error_row_count ?? -1) || a.batch_id - b.batch_id)
        .slice(0, 5),
    [filteredItems],
  )
  const maxErrors = Math.max(1, ...topErrorBatches.map(i => i.run?.error_row_count ?? 0))

  // Branch quality breakdown (computed across dataset/search/status filters, ignoring storeFilter so user can switch branches)
  const branchStats = useMemo(() => {
    const qNorm = query.trim().toLocaleLowerCase('vi')
    const base = allItems.filter(item => {
      if (datasetFilter && String(item.dataset_id) !== datasetFilter) return false
      if (statusGroup && statusGroupOf(item) !== statusGroup) return false
      if (!matchesTimeRange(item, timeRange)) return false
      if (qNorm) {
        const hay = `${item.batch_name} ${item.dataset_name} ${item.supplier?.store_name ?? ''}`.toLocaleLowerCase('vi')
        if (!hay.includes(qNorm)) return false
      }
      return true
    })
    const groups = new Map<
      string,
      {
        key: string
        name: string
        batches: number
        errorBatches: number
        passedBatches: number
        totalRows: number
        errorRows: number
      }
    >()
    for (const item of base) {
      const key = item.supplier?.store_id != null ? String(item.supplier.store_id) : '__none__'
      const name = item.supplier?.store_name ?? 'Chưa gán chi nhánh'
      const cur = groups.get(key) ?? {
        key,
        name,
        batches: 0,
        errorBatches: 0,
        passedBatches: 0,
        totalRows: 0,
        errorRows: 0,
      }
      cur.batches += 1
      const grp = statusGroupOf(item)
      if (grp === 'error') cur.errorBatches += 1
      if (grp === 'passed') cur.passedBatches += 1
      if (item.eligible_for_kpi && item.run) {
        cur.totalRows += item.run.total_rows
        cur.errorRows += item.run.error_row_count
      }
      groups.set(key, cur)
    }
    return [...groups.values()].sort((a, b) => b.errorRows - a.errorRows || b.batches - a.batches || a.name.localeCompare(b.name, 'vi'))
  }, [allItems, datasetFilter, statusGroup, query])

  const workItems = useMemo(() => selectOverviewWork(filteredItems), [filteredItems])
  const allSortedItems = useMemo(
    () =>
      [...filteredItems].sort((a, b) => {
        const ae = a.run?.error_row_count ?? -1
        const be = b.run?.error_row_count ?? -1
        if (be !== ae) return be - ae
        return a.batch_id - b.batch_id
      }),
    [filteredItems],
  )
  const effectiveTableMode = statusGroup === 'passed' ? 'all' : tableMode
  const tableItems = effectiveTableMode === 'work' ? workItems : allSortedItems

  const kpis = kpiStats
    ? [
        {
          label: 'Bản ghi đã kiểm tra',
          value: number(kpiStats.totalRows),
          tone: 'blue',
          icon: <FileSpreadsheet size={18} />,
          caption: `Theo dõi ${number(kpiStats.totalBatches)} đợt (${number(kpiStats.assessedBatches)} đợt có kết quả hợp lệ)`,
        },
        {
          label: 'Dòng vi phạm',
          value: number(kpiStats.violatedRows),
          tone: 'danger',
          icon: <AlertTriangle size={18} />,
          caption:
            kpiStats.totalRows > 0
              ? `${number(kpiStats.totalViolations)} lượt vi phạm · ${number(kpiStats.violatedRows)}/${number(kpiStats.totalRows)} bản ghi`
              : 'Chưa có bản ghi kiểm tra',
        },
        {
          label: 'Tỷ lệ dòng vi phạm',
          value: kpiStats.violationRateText,
          tone: 'teal',
          icon: <Activity size={18} />,
          caption: kpiStats.totalRows > 0 ? `Độ sạch dữ liệu tương ứng: ${kpiStats.cleanRateText}` : 'Chưa có dữ liệu đối chiếu',
        },
      ]
    : []

  return (
    <>
      <PageTitle
        title="Tổng quan"
        description={dataScope === 'TEST' ? 'Đang xem dữ liệu thử (TEST) — không tính vào chỉ số nghiệp vụ chính.' : ''}
        action={
          <div className="button-row">
            {dataScope === 'TEST' && (
              <Button tone="secondary" onClick={() => setDataScope('BUSINESS')}>
                Quay về dữ liệu nghiệp vụ
              </Button>
            )}
            <Button tone="ghost" onClick={summary.reload} disabled={summary.loading} aria-label="Làm mới tổng quan">
              <RefreshCw size={16} />
              Làm mới
            </Button>
            {manage && (
              <Button tone="primary" onClick={create}>
                Tạo bộ dữ liệu
              </Button>
            )}
          </div>
        }
      />

      <LoadState loading={summary.loading} error={summary.error} retry={summary.reload} />

      {d &&
        (!d.items.length ? (
          dataScope === 'BUSINESS' && (testProbe.data?.items.length ?? 0) > 0 ? (
            <section className="panel panel-pad">
              <h2>Chưa có dữ liệu nghiệp vụ trong phạm vi đang xem</h2>
              <p className="helper-text">
                Hiện có {number(testProbe.data!.items.length)} đợt dữ liệu thử (TEST) trên hệ thống. Bạn có thể chuyển sang xem dữ liệu thử hoặc tạo bộ dữ liệu nghiệp vụ mới.
              </p>
              <div className="button-row">
                <Button tone="primary" onClick={() => setDataScope('TEST')}>
                  Xem dữ liệu thử
                </Button>
                {manage && (
                  <Button tone="secondary" onClick={create}>
                    Tạo bộ dữ liệu
                  </Button>
                )}
              </div>
            </section>
          ) : (
            <section className="panel panel-pad">
              <h2>Bắt đầu với tệp CSV từ chi nhánh</h2>
              <ol>
                <li>Thêm chi nhánh cung cấp dữ liệu.</li>
                <li>Tạo bộ dữ liệu, tạo đợt với tên và chi nhánh.</li>
                <li>Nộp tệp CSV, cấu hình quy tắc rồi chạy kiểm tra.</li>
                <li>Xuất lỗi để sửa bên ngoài và nộp phiên bản mới vào cùng đợt.</li>
              </ol>
              {manage && (
                <a className="button button-secondary" href="#/settings/branches">
                  Thêm chi nhánh
                </a>
              )}
            </section>
          )
        ) : (
          <>
            {/* Thanh bộ lọc tương tác */}
            <section className="panel mvp-overview-filter-bar" aria-label="Bộ lọc tổng quan">
              <div className="mvp-overview-filters-row">
                <Field label="Tìm đợt / bộ dữ liệu">
                  <div className="search-input">
                    <Search size={16} />
                    <input
                      type="search"
                      value={query}
                      onChange={e => setQuery(e.target.value)}
                      placeholder="Tìm tên đợt, bộ dữ liệu, chi nhánh…"
                    />
                  </div>
                </Field>
                <Field label="Chi nhánh">
                  <select value={storeFilter} onChange={e => setStoreFilter(e.target.value)}>
                    <option value="">Tất cả chi nhánh ({number(storeOptions.entries.length)})</option>
                    {storeOptions.entries.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                    {storeOptions.hasUnassigned && <option value="__none__">Chưa gán chi nhánh</option>}
                  </select>
                </Field>
                <Field label="Bộ dữ liệu">
                  <select value={datasetFilter} onChange={e => setDatasetFilter(e.target.value)}>
                    <option value="">Tất cả bộ dữ liệu ({number(datasetOptions.length)})</option>
                    {datasetOptions.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Trạng thái">
                  <select
                    value={statusGroup}
                    onChange={e => {
                      const val = e.target.value as StatusGroup
                      setStatusGroup(val)
                      if (val === 'passed') setTableMode('all')
                    }}
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="error">Có vi phạm</option>
                    <option value="pending">Chưa / Cần kiểm tra lại</option>
                    <option value="passed">Đạt chuẩn</option>
                  </select>
                </Field>
                <Field label="Thời gian cập nhật">
                  <select value={timeRange} onChange={e => setTimeRange(e.target.value as TimeRange)}>
                    <option value="">Tất cả thời gian</option>
                    <option value="today">Hôm nay</option>
                    <option value="7d">7 ngày qua</option>
                    <option value="30d">30 ngày qua</option>
                  </select>
                </Field>
                {hasFilters && (
                  <Button tone="ghost" className="mvp-filter-reset" onClick={resetFilters}>
                    <X size={15} />
                    Xóa bộ lọc
                  </Button>
                )}
              </div>
              {hasFilters && (
                <div className="mvp-active-filter-chips" role="status">
                  <span className="mvp-chip-label">
                    <Filter size={13} aria-hidden="true" />
                    Đang lọc ({number(filteredItems.length)} / {number(allItems.length)} đợt):
                  </span>
                  {storeFilter && (
                    <button type="button" className="mvp-filter-chip" onClick={() => setStoreFilter('')}>
                      Chi nhánh: {storeFilter === '__none__' ? 'Chưa gán' : storeOptions.entries.find(([id]) => id === storeFilter)?.[1]}
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  {datasetFilter && (
                    <button type="button" className="mvp-filter-chip" onClick={() => setDatasetFilter('')}>
                      Bộ dữ liệu: {datasetOptions.find(([id]) => id === datasetFilter)?.[1]}
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  {statusGroup && (
                    <button type="button" className="mvp-filter-chip" onClick={() => setStatusGroup('')}>
                      Trạng thái: {statusGroupLabels[statusGroup]}
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  {timeRange && (
                    <button type="button" className="mvp-filter-chip" onClick={() => setTimeRange('')}>
                      Thời gian: {timeRangeLabels[timeRange]}
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  {query.trim() && (
                    <button type="button" className="mvp-filter-chip" onClick={() => setQuery('')}>
                      Từ khóa: “{query.trim()}”
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Thẻ KPI (3 thẻ gọn, bỏ thanh màu gây nhiễu) */}
            <div className="demo-kpis mvp-kpis-3">
              {kpis.map(k => (
                <section className={`panel demo-kpi mvp-kpi-card mvp-kpi-${k.tone}`} key={k.label}>
                  <div className="mvp-kpi-top">
                    <small>{k.label}</small>
                    <span className={`mvp-kpi-icon mvp-kpi-icon-${k.tone}`} aria-hidden="true">
                      {k.icon}
                    </span>
                  </div>
                  <strong>{k.value}</strong>
                  <span className="mvp-kpi-caption">{k.caption}</span>
                </section>
              ))}
            </div>
            <p className="helper-text mvp-kpi-note">
              KPI chỉ tính lần kiểm tra hợp lệ của bản hiện hành, loại các đợt cần kiểm tra lại khỏi cả số dòng và số lỗi.
              {hasFilters ? ' Đang tính theo phạm vi bộ lọc hiện tại.' : ''}
            </p>

            {/* Khu vực Biểu đồ tương tác */}
            <section className="mvp-charts-grid" aria-label="Trực quan hóa chất lượng">
              <article className="panel panel-pad mvp-chart-card">
                <div className="mvp-chart-header">
                  <h2>Phân bổ trạng thái các đợt</h2>
                  <span className="mvp-chart-sub">Bấm vào từng nhóm để lọc nhanh</span>
                </div>
                <div className="mvp-donut-layout">
                  <div className="mvp-donut-wrap">
                    <svg viewBox="0 0 96 96" className="mvp-donut-svg" role="img" aria-label="Biểu đồ tỷ lệ trạng thái đợt">
                      <circle cx="48" cy="48" r="38" className="mvp-donut-track" />
                      {passedCount > 0 && (
                        <circle
                          cx="48"
                          cy="48"
                          r="38"
                          className={`mvp-donut-seg mvp-donut-passed mvp-donut-clickable ${statusGroup && statusGroup !== 'passed' ? 'is-dimmed' : ''}`}
                          strokeDasharray={`${passedLen} ${circ}`}
                          strokeDashoffset="0"
                          onClick={() => toggleStatusGroup('passed')}
                        />
                      )}
                      {errorCount > 0 && (
                        <circle
                          cx="48"
                          cy="48"
                          r="38"
                          className={`mvp-donut-seg mvp-donut-error mvp-donut-clickable ${statusGroup && statusGroup !== 'error' ? 'is-dimmed' : ''}`}
                          strokeDasharray={`${errorLen} ${circ}`}
                          strokeDashoffset={-passedLen}
                          onClick={() => toggleStatusGroup('error')}
                        />
                      )}
                      {pendingCount > 0 && (
                        <circle
                          cx="48"
                          cy="48"
                          r="38"
                          className={`mvp-donut-seg mvp-donut-pending mvp-donut-clickable ${statusGroup && statusGroup !== 'pending' ? 'is-dimmed' : ''}`}
                          strokeDasharray={`${pendingLen} ${circ}`}
                          strokeDashoffset={-(passedLen + errorLen)}
                          onClick={() => toggleStatusGroup('pending')}
                        />
                      )}
                    </svg>
                    <div className="mvp-donut-center">
                      <strong>{donutTotal ? `${Math.round((passedCount / donutTotal) * 100)}%` : '0%'}</strong>
                      <small>Đạt chuẩn</small>
                    </div>
                  </div>
                  <div className="mvp-donut-legend">
                    <div className="mvp-stack-bar" aria-hidden="true">
                      {passedCount > 0 && <span className="mvp-stack-passed" style={{ width: `${(passedCount / donutTotal) * 100}%` }} />}
                      {errorCount > 0 && <span className="mvp-stack-error" style={{ width: `${(errorCount / donutTotal) * 100}%` }} />}
                      {pendingCount > 0 && <span className="mvp-stack-pending" style={{ width: `${(pendingCount / donutTotal) * 100}%` }} />}
                    </div>
                    <ul className="mvp-legend-list">
                      {(
                        [
                          { key: 'passed' as const, dot: 'mvp-dot-passed', label: 'Đạt chuẩn', count: passedCount },
                          { key: 'error' as const, dot: 'mvp-dot-error', label: 'Có vi phạm', count: errorCount },
                          { key: 'pending' as const, dot: 'mvp-dot-pending', label: 'Chưa / Cần kiểm tra lại', count: pendingCount },
                        ]
                      ).map(row => (
                        <li key={row.key}>
                          <button
                            type="button"
                            className={`mvp-legend-btn ${statusGroup === row.key ? 'is-active' : ''}`}
                            aria-pressed={statusGroup === row.key}
                            onClick={() => toggleStatusGroup(row.key)}
                          >
                            <span className={`mvp-legend-dot ${row.dot}`} />
                            <span>{row.label}</span>
                            <strong>
                              {number(row.count)} đợt ({donutTotal ? Math.round((row.count / donutTotal) * 100) : 0}%)
                            </strong>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                {kpiStats && (
                  <div className="mvp-donut-footer" aria-label="Tóm tắt phạm vi đợt">
                    <div className="mvp-donut-foot-item">
                      <span>Tổng đợt</span>
                      <strong>{number(donutTotal)} đợt</strong>
                    </div>
                    <div className="mvp-donut-foot-item">
                      <span>Đã kiểm tra</span>
                      <strong>{number(kpiStats.assessedBatches)} đợt</strong>
                    </div>
                    <div className="mvp-donut-foot-item">
                      <span>Độ sạch dữ liệu</span>
                      <strong className={kpiStats.rawErrorRate <= 5 ? 'is-good' : kpiStats.rawErrorRate <= 15 ? 'is-warn' : 'is-bad'}>
                        {kpiStats.cleanRateText}
                      </strong>
                    </div>
                  </div>
                )}
              </article>

              {branchStats.length > 0 && (
                <article className="panel panel-pad mvp-chart-card mvp-branch-overview" aria-label="Chất lượng theo chi nhánh">
                  <div className="mvp-chart-header">
                    <h2>
                      <Building2 size={16} aria-hidden="true" /> Chất lượng dữ liệu theo chi nhánh
                    </h2>
                    <span className="mvp-chart-sub">Bấm vào chi nhánh để lọc nhanh</span>
                  </div>
                  <div className="mvp-branch-grid mvp-branch-grid-2">
                    {branchStats.map(b => {
                      const cleanPct = b.totalRows > 0 ? Math.max(0, Math.min(100, ((b.totalRows - b.errorRows) / b.totalRows) * 100)) : null
                      const isSelected = storeFilter === b.key
                      return (
                        <button
                          key={b.key}
                          type="button"
                          className={`mvp-branch-card ${isSelected ? 'is-active' : ''}`}
                          aria-pressed={isSelected}
                          onClick={() => toggleStoreFilter(b.key)}
                        >
                          <div className="mvp-branch-card-top">
                            <strong className="mvp-branch-name">{b.name}</strong>
                            <span className={`mvp-branch-rate ${cleanPct === null ? 'is-neutral' : cleanPct >= 95 ? 'is-good' : cleanPct >= 80 ? 'is-warn' : 'is-bad'}`}>
                              {cleanPct === null ? 'Chưa đo' : `${formatPct(cleanPct)} sạch`}
                            </span>
                          </div>
                          <div className="mvp-branch-bar" aria-hidden="true">
                            {cleanPct !== null ? (
                              <>
                                <span className="mvp-branch-bar-clean" style={{ width: `${cleanPct}%` }} />
                                {100 - cleanPct > 0 && <span className="mvp-branch-bar-err" style={{ width: `${100 - cleanPct}%` }} />}
                              </>
                            ) : (
                              <span className="mvp-branch-bar-empty" style={{ width: '100%' }} />
                            )}
                          </div>
                          <div className="mvp-branch-meta">
                            <span>{number(b.batches)} đợt</span>
                            <span>
                              {b.errorRows > 0 ? (
                                <strong className="mvp-branch-err-text">{number(b.errorRows)} dòng lỗi</strong>
                              ) : b.passedBatches > 0 ? (
                                <span className="mvp-branch-ok-text">
                                  <CheckCircle2 size={12} aria-hidden="true" /> {number(b.passedBatches)} đạt chuẩn
                                </span>
                              ) : (
                                'Chờ kiểm tra'
                              )}
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </article>
              )}
            </section>

            {/* Bảng danh sách đợt với chuyển đổi Cần xử lý / Tất cả */}
            <section className="panel">
              <div className="panel-heading mvp-work-heading">
                <div className="mvp-work-title-group">
                  <h2>
                    {effectiveTableMode === 'work'
                      ? `Đợt cần xử lý (${number(workItems.length)} đợt)`
                      : `Tất cả đợt trong phạm vi (${number(allSortedItems.length)} đợt)`}
                  </h2>
                </div>
                <div className="mvp-segmented" role="tablist" aria-label="Chế độ xem danh sách đợt">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTableMode === 'work'}
                    className={effectiveTableMode === 'work' ? 'is-active' : ''}
                    disabled={statusGroup === 'passed'}
                    onClick={() => setTableMode('work')}
                  >
                    Cần xử lý ({number(workItems.length)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTableMode === 'all'}
                    className={effectiveTableMode === 'all' ? 'is-active' : ''}
                    onClick={() => setTableMode('all')}
                  >
                    Tất cả đợt ({number(allSortedItems.length)})
                  </button>
                </div>
              </div>
              {!tableItems.length ? (
                hasFilters ? (
                  <Empty
                    title="Không có đợt nào khớp bộ lọc"
                    text="Hãy thay đổi điều kiện lọc hoặc xóa bộ lọc để xem toàn bộ đợt."
                    action={<Button onClick={resetFilters}>Xóa bộ lọc</Button>}
                  />
                ) : (
                  <p className="panel-pad">Không có đợt cần xử lý. Xem lịch sử trong Bộ dữ liệu hoặc chuyển sang tab “Tất cả đợt”.</p>
                )
              ) : (
                <div className="table-scroll">
                  <table className="mvp-work-table">
                    <thead>
                      <tr>
                        <th>Đợt / bộ dữ liệu</th>
                        <th>Chi nhánh</th>
                        <th>Dòng vi phạm</th>
                        <th>Độ sạch</th>
                        <th>Tình trạng</th>
                        <th>Cập nhật</th>
                        <th>Tiếp theo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tableItems.map(i => {
                        const cleanRate = cleanRateOf(i)
                        return (
                          <tr key={i.batch_id}>
                            <td data-label="Đợt / bộ dữ liệu">
                              <a className="mvp-batch-link" href={batchHref(i.dataset_id, i.batch_id, nextActionTab(i))}>
                                {i.batch_name}
                              </a>
                              <small>{i.dataset_name}</small>
                            </td>
                            <td data-label="Chi nhánh">{i.supplier?.store_name ?? 'Chưa xác định'}</td>
                            <td data-label="Dòng vi phạm" className="mvp-error-count">
                              {i.run ? number(i.run.error_row_count) : '—'}
                            </td>
                            <td data-label="Độ sạch">
                              {cleanRate === null ? (
                                <span className="mvp-clean-rate is-na">—</span>
                              ) : (
                                <span
                                  className={`mvp-clean-rate ${cleanRate >= 95 ? 'is-good' : cleanRate >= 80 ? 'is-warn' : 'is-bad'}`}
                                >
                                  {formatPct(cleanRate)}
                                </span>
                              )}
                            </td>
                            <td data-label="Tình trạng">
                              <StatusPill state={qualityOf(i)} label={qualityLabels[qualityOf(i)]} />
                            </td>
                            <td data-label="Cập nhật">
                              <time title="Lần nhập CSV hoặc kiểm tra gần nhất" dateTime={updatedAt(i)}>
                                {date(updatedAt(i))}
                              </time>
                            </td>
                            <td data-label="Tiếp theo">
                              <a className="button button-secondary" href={batchHref(i.dataset_id, i.batch_id, nextActionTab(i))}>
                                {nextActionLabel(i)}
                              </a>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ))}
    </>
  )
}
