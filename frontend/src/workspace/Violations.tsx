import ManualHandling,{handlingLabels,type Handling} from './ManualHandling'
import { canOperateBatch } from './ownership'
import { businessFetch } from '../api/business'
import type { ReasonAction } from './handlingDraft'
import { IssueDialog, issueLabels } from './IssueWorkflow'
import type { Workflow } from './IssueWorkflow'
import { runWorkflowMessage } from './demoUxState'
import CellValue from './CellValue'
import {percent, runLabel} from './presentation'
import { handlingSnapshot, incompleteHistory, previousRuns } from './handlingState'
import PreviousPending from './PreviousPending'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Download, Eye, FileSpreadsheet, RefreshCw, X } from 'lucide-react'
import { fetchQualitySummary, fetchReport } from '../api/runs'
import type { Page, RunDetail, RunSummary, Violation } from '../api/runs'
import type { RowsPage } from '../api/datasets'
import { allPages, request } from './api'
import type { CatalogEntry } from './api'
import { csvBlob } from './csv'
import { errorCSVRows,mvpErrorCSVRows } from './errorExport'
import type { ErrorExportContext } from './errorExport'
import { Badge, Button, Empty, Field, LoadState, Notice, Pager, download, number, ruleLabels, useDebounced, useLoad } from './ui'

type DrawerFocus = 'detail' | 'history' | ReasonAction

export default function ViolationList({ dataset, run, userRole, userId, assignedOwnerId, minimal=false, currentVersionNumber, batchRuns=[], initialHandlingFilter='', onSelectRun, onViewLatest, onReloadRuns }: { dataset: CatalogEntry; run: RunDetail;userRole?:string;userId?:number;assignedOwnerId?:number|null;minimal?:boolean;currentVersionNumber?:number;batchRuns?:RunSummary[];initialHandlingFilter?:string;onSelectRun?:(runId:number, handlingStatus?:string)=>void;onViewLatest?:()=>void;onReloadRuns?:()=>void }) {
  const snapshot = useLoad(async signal => {
    const data = minimal
      ? await request<{ items: Handling[] }>(`/api/datasets/${dataset.id}/runs/${run.run_id}/handling`, signal)
      : { items: [] }
    return handlingSnapshot(data, minimal ? run.violation_count : 0)
  }, [dataset.id, run.run_id, minimal, run.violation_count])
  const handling = {
    ...snapshot,
    error: snapshot.error || (!snapshot.loading && !snapshot.data ? 'Không tải được trạng thái xử lý.' : ''),
  }
  const handlingMap = !handling.loading && !handling.error ? handling.data?.byViolation ?? null : null
  const handlingReady = handlingMap !== null
  const previous = previousRuns(batchRuns, run)
  const clean=run.status==='completed'&&run.violation_count===0
  const [type, setType] = useState('')
  const [column, setColumn] = useState('')
  const [rule, setRule] = useState('')
  const [row, setRow] = useState('')
  const [handlingStatus, setHandlingStatus] = useState(initialHandlingFilter)
  const [search, setSearch] = useState('')
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const q = useDebounced(search)
  const [page, setPage] = useState(1)
  const [drawer, setDrawer] = useState<{ row: number; violationId: number; focus: DrawerFocus } | null>(null)
  const [highlightedViolationId, setHighlightedViolationId] = useState<number | null>(null)
  const [highlightedRow, setHighlightedRow] = useState<number | null>(null)
  const [issueId,setIssueId]=useState(0)
  const ruleSummary = useLoad(
    signal => (!clean ? fetchQualitySummary(dataset.id, run.run_id, 1, 1, signal).catch(() => null) : Promise.resolve(null)),
    [dataset.id, run.run_id, clean],
  )
  const handlingStats = useMemo(() => {
    if (!handlingMap) return null
    const total = run.violation_count ?? 0
    let inProgress = 0
    let pendingRecheck = 0
    let resolved = 0
    for (const h of handlingMap.values()) {
      if (h.status === 'IN_PROGRESS') inProgress += 1
      else if (h.status === 'PENDING_RECHECK') pendingRecheck += 1
      else if (h.status === 'RESOLVED') resolved += 1
    }
    const open = Math.max(0, total - inProgress - pendingRecheck - resolved)
    const handled = inProgress + pendingRecheck + resolved
    return { total, open, inProgress, pendingRecheck, resolved, handled }
  }, [handlingMap, run.violation_count])
  const ruleBreakdown = useMemo(
    () =>
      (ruleSummary.data?.rules.items ?? [])
        .filter(r => r.violation_count > 0)
        .sort((a, b) => b.violation_count - a.violation_count || a.rule_order - b.rule_order),
    [ruleSummary.data],
  )
  const links=useLoad(signal=>minimal?Promise.resolve([]):request<{violation_id:number;row_number:number;issue_id:number;batch_id:number;status:string}[]>(`/api/datasets/${dataset.id}/runs/${run.run_id}/issue-links`,signal),[dataset.id,run.run_id,minimal])
  const workflow=useLoad(signal=>!minimal&&run.batch_id?request<Workflow>(`/api/datasets/${dataset.id}/batches/${run.batch_id}/workflow`,signal):Promise.resolve(null),[dataset.id,run.run_id,run.batch_id,minimal])
  const workflowMessage=run.status==='completed'&&run.violation_count!==null&&!links.loading&&!links.error&&links.data&&!workflow.loading&&!workflow.error&&workflow.data?runWorkflowMessage(run.run_id,run.violation_count,links.data.length,workflow.data):''
  const linkButtons=(violationId?:number,rowNumber?:number)=><>{links.data?.filter(link=>(violationId===undefined||link.violation_id===violationId)&&(rowNumber===undefined||link.row_number===rowNumber)).map(link=><Button key={`${link.violation_id}:${link.issue_id}`} tone="ghost" onClick={e=>{e.stopPropagation();setDrawer(null);setIssueId(link.issue_id)}}>Vấn đề #{link.issue_id} · {issueLabels[link.status]}</Button>)}</>
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [exportSuccess, setExportSuccess] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkFeedback, setBulkFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const exportController = useRef<AbortController | null>(null)
  const exportLock = useRef(false)
  useEffect(() => () => exportController.current?.abort(), [])
  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer])
  const types = new Map(run.rule_snapshot.map(item => [item.id, item.rule_type]))
  const scoped = !!type || !!column || !!rule
  const ids = run.rule_snapshot.filter(item => (!type || item.rule_type === type) && (!column || item.columns.includes(column)) && (!rule || String(item.id) === rule)).map(item => item.id)
  const scopeKey = ids.join(',')
  const invalidRow = !!row && (!Number.isSafeInteger(Number(row)) || Number(row) < 1)
  const filterBlocked = !!handlingStatus && !handlingReady
  const serverPaged = !q && !handlingStatus && (!scoped || ids.length <= 1)
  const url = (id?: number) => `/api/datasets/${dataset.id}/runs/${run.run_id}/violations?${new URLSearchParams({ ...(row ? { row_number: row } : {}), ...(id !== undefined ? { rule_id_snapshot: String(id) } : {}) })}`
  async function allFiltered(signal: AbortSignal) {
    if (invalidRow || scoped && !ids.length) return []
    let values: Violation[] = []
    if (!scoped) values = await allPages<Violation>(url(), signal)
    else {
      let cursor = 0
      await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => { while (cursor < ids.length) { const id = ids[cursor++]; values.push(...await allPages<Violation>(url(id), signal)) } }))
      values.sort((a, b) => a.row_number - b.row_number || a.id - b.id)
    }
    return values.filter(item => {
      if (handlingStatus) {
        if (!handlingMap) return false
        const st = handlingMap.get(item.id)?.status ?? 'OPEN'
        if (st !== handlingStatus) return false
      }
      if (!q) return true
      return [item.rule_name, item.message, ...item.columns, ...item.values].join(' ').toLocaleLowerCase('vi').includes(q.toLocaleLowerCase('vi'))
    })
  }
  const list = useLoad(async signal => {
    if (invalidRow || scoped && !ids.length) return { items: [], total: 0, page, page_size: 10 }
    if (filterBlocked) return null
    if (serverPaged) return request<Page<Violation>>(`${url(scoped ? ids[0] : undefined)}&page=${page}&page_size=10`, signal)
    const items = await allFiltered(signal)
    return { items: items.slice((page - 1) * 10, page * 10), total: items.length, page, page_size: 10 }
  }, [dataset.id, run.run_id, page, type, column, rule, row, q, handlingStatus, handlingMap, filterBlocked, scopeKey, invalidRow, serverPaged])
  async function exportReport(format: 'csv' | 'json' | 'xlsx') {
    if (exportLock.current || (format === 'csv' && filterBlocked)) return
    exportLock.current = true; setExporting(true); setExportError(''); setExportSuccess('')
    const controller = new AbortController(); exportController.current = controller
    try {
      if (format === 'csv') {
        const values = await allFiltered(controller.signal)
        const context=await request<ErrorExportContext>(`/api/datasets/${dataset.id}/runs/${run.run_id}/error-export-context`,controller.signal)
        if (!controller.signal.aborted) { download(csvBlob((minimal?mvpErrorCSVRows:errorCSVRows)(context,values,item=>ruleLabels[types.get(item.rule_id_snapshot)??'']??item.error_code)), `loi-kiem-tra-${run.batch_run_number??'chua-xac-dinh'}-id-${run.run_id}.csv`); setExportSuccess(minimal?`Đã xuất ${number(values.length)} lượt vi phạm theo bộ lọc. File giữ giá trị gốc và thông tin phiên bản/lần kiểm tra.`:`Đã xuất ${number(values.length)} lượt vi phạm theo bộ lọc hiện tại. Khóa lấy theo cấu hình đã lưu cùng lần kiểm tra; dữ liệu gốc được giữ trong phần chi tiết của file xuất.`) }
      } else { const report = await fetchReport(dataset.id, run.run_id, controller.signal, format); if (!controller.signal.aborted) { download(report.blob, report.filename); setExportSuccess('Đã tải báo cáo đầy đủ của lần kiểm tra.') } }
    } catch (cause) { if (!controller.signal.aborted) setExportError(cause instanceof Error ? cause.message : 'Không tải được báo cáo.') }
    finally { exportLock.current = false; if (!controller.signal.aborted) setExporting(false) }
  }
  function reset() { setType(''); setColumn(''); setRule(''); setRow(''); setHandlingStatus(''); setSearch(''); setPage(1) }
  function openDrawer(item: Violation, focus: DrawerFocus = 'detail') {
    setHighlightedViolationId(item.id)
    setHighlightedRow(item.row_number)
    setDrawer({ row: item.row_number, violationId: item.id, focus })
  }
  function closeDrawer() {
    setDrawer(null)
  }
  const pageItems = list.data?.items ?? []
  const drawerIndex = drawer ? pageItems.findIndex(item => item.id === drawer.violationId) : -1
  const supervisor = userRole === 'admin' || userRole === 'data_steward'
  const canBulkHandle = handlingReady && minimal && !clean && (supervisor || userRole === 'data_owner') && canOperateBatch(userRole ?? '', userId, assignedOwnerId)
  const pageIds = pageItems.map(i => i.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.includes(id))
  const claimableSelected = handlingMap ? selectedIds.filter(id => !handlingMap.has(id)) : []
  const reportableSelected = selectedIds.filter(id => {
    const h = handlingMap?.get(id)
    return h?.status === 'IN_PROGRESS' && (supervisor || h.assignee_id === userId)
  })
  function toggleSelect(id: number) {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }
  function toggleSelectPage() {
    if (allPageSelected) setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)))
    else setSelectedIds(prev => [...new Set([...prev, ...pageIds])])
  }
  async function runBulk(action: 'claim' | 'report_fixed') {
    const targets = action === 'claim' ? claimableSelected : reportableSelected
    if (!canBulkHandle || !handlingMap || !targets.length || bulkBusy) return
    setBulkBusy(true)
    setBulkFeedback(null)
    let okCount = 0
    let lastErr = ''
    for (const vid of targets) {
      try {
        const base = `/api/datasets/${dataset.id}/runs/${run.run_id}/violations/${vid}/handling`
        if (action === 'claim') {
          await businessFetch(`${base}/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, async r => {
            const d = await r.json().catch(() => null)
            if (!r.ok) throw Error(d?.error?.message ?? 'Không nhận xử lý được.')
          })
        } else {
          const st = handlingMap.get(vid)
          if (!st) continue
          await businessFetch(
            `${base}/status`,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'PENDING_RECHECK', note: '', expected_revision: st.revision }),
            },
            async r => {
              const d = await r.json().catch(() => null)
              if (!r.ok) throw Error(d?.error?.message ?? 'Không báo đã sửa được.')
            },
          )
        }
        okCount += 1
      } catch (cause) {
        lastErr = cause instanceof Error ? cause.message : 'Gặp lỗi khi cập nhật hàng loạt.'
      }
    }
    setBulkBusy(false)
    setSelectedIds([])
    handling.reload()
    const verb = action === 'claim' ? 'nhận xử lý' : 'báo đã sửa'
    if (lastErr && okCount < targets.length) {
      setBulkFeedback({ kind: 'error', text: `Đã ${verb} ${okCount}/${targets.length} lỗi. Lỗi gần nhất: ${lastErr}` })
    } else {
      setBulkFeedback({ kind: 'success', text: `Đã ${verb} thành công ${number(okCount)} lỗi.` })
    }
  }
  useEffect(() => {
    if (!exportMenuOpen) return
    const onOutside = (e: PointerEvent) => { if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) setExportMenuOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExportMenuOpen(false) }
    document.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onOutside, true); window.removeEventListener('keydown', onKey) }
  }, [exportMenuOpen])
  const fmtViPct = percent
  const totalRowsCount = run.total_rows ?? 0
  const errorRowCount = run.error_row_count ?? 0
  const cleanRowCount = Math.max(0, totalRowsCount - errorRowCount)
  const violationCount = run.violation_count ?? 0
  const errorRate = totalRowsCount > 0 ? (errorRowCount / totalRowsCount) * 100 : 0
  const passRate = totalRowsCount > 0 ? Math.max(0, 100 - errorRate) : 100
  const donutCirc = 2 * Math.PI * 31
  const passArc = (passRate / 100) * donutCirc
  const failArc = (errorRate / 100) * donutCirc
  const extraFilterCount = [type, column, rule, row, search.trim()].filter(Boolean).length
  const statusPillMeta = (st?: string) => {
    if (!handlingReady) return { tone: 'neutral', label: handling.loading ? 'Đang tải…' : 'Chưa xác định' }
    if (st === 'RESOLVED') return { tone: 'success', label: 'Đã đóng' }
    if (st === 'PENDING_RECHECK') return { tone: 'primary', label: 'Chờ xác minh' }
    if (st === 'IN_PROGRESS') return { tone: 'warning', label: 'Đang xử lý' }
    return { tone: 'neutral', label: 'Chưa xử lý' }
  }
  const exportDropdown = (
    <div ref={exportMenuRef} className="mvp-export-dropdown">
      <Button disabled={exporting} aria-haspopup="menu" aria-expanded={exportMenuOpen} onClick={() => setExportMenuOpen(v => !v)}>
        <Download size={15} />
        {exporting ? 'Đang xuất…' : 'Xuất báo cáo'}
        <ChevronDown size={14} />
      </Button>
      {exportMenuOpen && (
        <div className="mvp-export-menu" role="menu">
          <button type="button" role="menuitem" disabled={exporting} onClick={() => { setExportMenuOpen(false); void exportReport('xlsx') }}>
            <FileSpreadsheet size={15} /> Xuất Excel (.xlsx)
          </button>
          {!clean && (
            <button type="button" role="menuitem" disabled={filterBlocked || list.loading || !!list.error || exporting || invalidRow || q !== search} onClick={() => { setExportMenuOpen(false); void exportReport('csv') }}>
              <Download size={15} /> Xuất CSV lỗi (.csv)
            </button>
          )}
          <button type="button" role="menuitem" disabled={exporting} onClick={() => { setExportMenuOpen(false); void exportReport('json') }}>
            <Download size={15} /> Xuất JSON (.json)
          </button>
        </div>
      )}
    </div>
  )
  if (minimal) {
    return <div className="mvp-results-minimal form-stack">
      <section className="panel mvp-result-compact-bar" aria-label="Tóm tắt kết quả kiểm tra">
        <div className="mvp-result-summary-layout">
          <div className="mvp-result-donut-col">
            <div className="mvp-result-donut-box">
              <svg viewBox="0 0 80 80" width="76" height="76" className="mvp-result-donut-svg" role="img" aria-label={`Đạt chuẩn ${fmtViPct(passRate)}, Vi phạm ${fmtViPct(errorRate)}`}>
                <circle cx="40" cy="40" r="31" className="mvp-result-donut-track" />
                {passRate > 0 && (
                  <circle
                    cx="40" cy="40" r="31"
                    className="mvp-result-donut-arc is-pass"
                    strokeDasharray={`${passArc} ${donutCirc}`}
                    strokeDashoffset="0"
                  />
                )}
                {errorRate > 0 && (
                  <circle
                    cx="40" cy="40" r="31"
                    className="mvp-result-donut-arc is-fail"
                    strokeDasharray={`${failArc} ${donutCirc}`}
                    strokeDashoffset={-passArc}
                  />
                )}
              </svg>
              <span className={`mvp-result-donut-center ${clean ? 'is-ok' : ''}`}>{fmtViPct(passRate)}</span>
            </div>
            <div className="mvp-result-donut-info">
              <div className="mvp-result-compact-title">
                <h2>{runLabel(run)} · Phiên bản v{run.version_number}</h2>
                {batchRuns.length > 1 && onSelectRun && (
                  <select className="mvp-pf-run-select" aria-label="Chọn nhanh lần kiểm tra" value={run.run_id} onChange={e => onSelectRun(Number(e.target.value))}>
                    {batchRuns.map(r => (
                      <option key={r.run_id} value={r.run_id}>
                        {runLabel(r)} · v{r.version_number}{currentVersionNumber === r.version_number ? ' (Hiện hành)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="mvp-result-donut-legend">
                <span><i className="mvp-legend-dot is-pass" aria-hidden="true" />Đạt: <strong>{number(cleanRowCount)}</strong> dòng ({fmtViPct(passRate)})</span>
                <span><i className="mvp-legend-dot is-fail" aria-hidden="true" />Vi phạm: <strong>{number(errorRowCount)}</strong> dòng ({fmtViPct(errorRate)})</span>
              </div>
              {!run.is_current && currentVersionNumber != null && (
                <div className="mvp-result-hist-inline">
                  <span className="mvp-version-pill">Bản lịch sử v{run.version_number} (hiện hành: v{currentVersionNumber})</span>
                  {onViewLatest && <Button tone="ghost" onClick={onViewLatest}>Xem v{currentVersionNumber}</Button>}
                </div>
              )}
            </div>
          </div>

          <div className="mvp-result-kpi-grid" aria-label="Chỉ số kết quả kiểm tra">
            <div className="mvp-result-kpi-item">
              <small>Tổng bản ghi</small>
              <strong>{number(totalRowsCount)}</strong>
            </div>
            <div className="mvp-result-kpi-item">
              <small>Dòng vi phạm</small>
              <strong className={errorRowCount > 0 ? 'is-err' : 'is-ok'}>{number(errorRowCount)}</strong>
            </div>
            <div className="mvp-result-kpi-item">
              <small>Lượt vi phạm</small>
              <strong className={violationCount > 0 ? 'is-warn' : ''}>{number(violationCount)}</strong>
            </div>
            <div className="mvp-result-kpi-item">
              <small>Tỷ lệ đạt chuẩn</small>
              <strong className={passRate === 100 ? 'is-ok' : passRate >= 80 ? 'is-warn' : 'is-err'}>{fmtViPct(passRate)}</strong>
            </div>
          </div>

          <div className="mvp-result-export-col">
            {exportDropdown}
          </div>
        </div>
        {run.rules_changed && <Notice kind="warning">Kết quả dùng bộ quy tắc cũ; không đưa vào KPI hiện tại.</Notice>}
        {exportError && <Notice kind="error">{exportError}</Notice>}
        {exportSuccess && <Notice kind="success">{exportSuccess}</Notice>}
        {onReloadRuns && incompleteHistory(batchRuns, run) && (
          <Notice kind="warning" action={<Button onClick={onReloadRuns}>Tải lại lịch sử</Button>}>
            Lịch sử kiểm tra chưa đầy đủ. Chưa thể đối chiếu hết hồ sơ chờ xác minh.
          </Notice>
        )}
        {previous.length > 0 && onSelectRun && <PreviousPending
          key={`${dataset.id}:${run.run_id}:${previous.map(r => r.run_id).join(',')}`}
          datasetId={dataset.id} runs={previous} select={onSelectRun}
        />}
      </section>

      {!clean && ruleBreakdown.length > 0 && <section className="panel dg-rule-breakdown" aria-label="Quy tắc có nhiều vi phạm">
        <div className="dg-breakdown-heading"><h2>Quy tắc có nhiều vi phạm</h2><span>Chọn quy tắc để xem lỗi tương ứng</span></div>
        <div className="dg-breakdown-rules">{ruleBreakdown.slice(0,3).map(item => <button type="button" className={rule===String(item.rule_id_snapshot)?'is-active':''} key={item.rule_id_snapshot} aria-pressed={rule===String(item.rule_id_snapshot)} onClick={()=>{setRule(prev=>prev===String(item.rule_id_snapshot)?'':String(item.rule_id_snapshot));setMoreFiltersOpen(true);setPage(1)}}><span title={item.name}>{item.name}</span><strong>{number(item.violation_count)} <small>lượt</small></strong><i aria-hidden="true"><b style={{width:`${item.violation_count/Math.max(1,...ruleBreakdown.map(r=>r.violation_count))*100}%`}} /></i></button>)}</div>
      </section>}
      {clean ? (
        <section className="panel mvp-clean-result-bar" data-clean={clean}>
          <p className="mvp-clean-result-text">Không phát hiện vi phạm theo các quy tắc đã áp dụng.</p>
        </section>
      ) : (
        <section className="panel violation-list mvp-results-table-pane" data-clean={clean}>
          <div className="mvp-results-action-bar">
            <div className="mvp-status-pill-bar" role="group" aria-label="Lọc nhanh theo trạng thái xử lý">
              {!handlingStats ? <span role="status">{handling.loading ? 'Đang tải trạng thái xử lý…' : 'Trạng thái xử lý · Chưa xác định'}</span> : (
                [
                  { key: '', label: 'Tất cả', count: handlingStats.total },
                  { key: 'OPEN', label: 'Chưa xử lý', count: handlingStats.open },
                  { key: 'IN_PROGRESS', label: 'Đang xử lý', count: handlingStats.inProgress },
                  { key: 'PENDING_RECHECK', label: 'Chờ xác minh', count: handlingStats.pendingRecheck },
                  { key: 'RESOLVED', label: 'Đã đóng', count: handlingStats.resolved },
                ] as const
              ).map(st => (
                <button
                  key={st.key || 'ALL'}
                  type="button"
                  className={`mvp-handling-chip ${handlingStatus === st.key ? 'is-active' : ''}`}
                  aria-pressed={handlingStatus === st.key}
                  onClick={() => { setHandlingStatus(st.key); setPage(1) }}
                >
                  {st.label} <strong>{number(st.count)}</strong>
                </button>
              ))}
            </div>
            <div className="mvp-results-filter-inline">
              <Button tone="ghost" aria-expanded={moreFiltersOpen} onClick={() => setMoreFiltersOpen(v => !v)}>
                Lọc thêm{extraFilterCount > 0 ? ` (${extraFilterCount})` : ''}
              </Button>
              {(handlingStatus || extraFilterCount > 0) && (
                <Button tone="ghost" onClick={reset}><RefreshCw size={14} />Đặt lại</Button>
              )}
            </div>
          </div>
          {moreFiltersOpen && (
            <div className="mvp-more-filters-panel">
              <div className="filter-bar">
                <Field label="Loại kiểm tra"><select value={type} onChange={event => { setType(event.target.value); setPage(1) }}><option value="">Tất cả loại lỗi</option>{[...new Set(run.rule_snapshot.map(item => item.rule_type))].map(value => <option key={value} value={value}>{ruleLabels[value] ?? value}</option>)}</select></Field>
                <Field label="Trường dữ liệu"><select value={column} onChange={event => { setColumn(event.target.value); setPage(1) }}><option value="">Tất cả trường</option>{dataset.columns.map(item => <option key={item.id}>{item.name}</option>)}</select></Field>
                <Field label="Quy tắc đã áp dụng"><select value={rule} onChange={event => { setRule(event.target.value); setPage(1) }}><option value="">Tất cả quy tắc</option>{run.rule_snapshot.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
                <Field label="Số bản ghi"><input type="number" min="1" step="1" placeholder="Tất cả" value={row} onChange={event => { setRow(event.target.value); setPage(1) }} /></Field>
                <Field label="Tìm nội dung lỗi"><input type="search" placeholder="Tìm nội dung…" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></Field>
              </div>
            </div>
          )}
          {invalidRow && <Notice kind="error">Số bản ghi phải là số nguyên từ 1 trở lên.</Notice>}
          {handling.error && <Notice kind="error" action={<Button onClick={handling.reload}>Thử lại trạng thái</Button>}>{handling.error} {filterBlocked && "Chưa thể áp dụng bộ lọc trạng thái."}</Notice>}
          <LoadState loading={list.loading} error={list.error} retry={list.reload} />
          {!filterBlocked && list.data && (list.data.items.length ? (
            <>
              <div className="table-scroll">
                <table className="mvp-violations-compact-table">
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Trường / giá trị</th>
                      <th>Lỗi</th>
                      <th>Trạng thái</th>
                      <th scope="col">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map(item => {
                      const isActive = drawer?.violationId === item.id
                      const isHighlighted = !isActive && (highlightedViolationId === item.id || highlightedRow === item.row_number)
                      const hState = handlingMap?.get(item.id)
                      const pill = statusPillMeta(hState?.status)
                      return (
                        <tr
                          key={item.id}
                          className={isActive ? 'mvp-row-active' : isHighlighted ? 'mvp-row-highlighted' : undefined}
                          data-highlighted={isActive || isHighlighted ? 'true' : undefined}
                          onClick={e => {
                            const target = e.target as HTMLElement
                            if (target.closest('button, a, input, select, textarea, details, summary, label')) return
                            openDrawer(item, 'detail')
                          }}
                        >
                          <td data-label="Dòng"><span className="row-number">{item.row_number}</span></td>
                          <td data-label="Trường / giá trị">
                            {item.columns.map((name, index) => (
                              <div key={name} className="mvp-cell-pair">
                                <code>{name}</code>
                                <span className="cell-value"><CellValue value={item.values[index]} /></span>
                              </div>
                            ))}
                          </td>
                          <td data-label="Lỗi" className="wrap-cell">
                            <strong>{item.rule_name}</strong>
                            <small>{recordReason(item)}</small>
                          </td>
                          <td data-label="Trạng thái">
                            <div className="mvp-status-cell">
                              <span className={`mvp-status-pill mvp-status-pill-${pill.tone}`}>
                                <span className="mvp-status-dot" aria-hidden="true" />
                                {pill.label}
                              </span>
                              {hState?.assignee_name && <small>{hState.assignee_name}</small>}
                            </div>
                          </td>
                          <td data-label="Chi tiết">
                            <Button className="view-record" aria-label={`Chi tiết dòng ${item.row_number}`} tone="ghost" onClick={() => openDrawer(item, 'detail')}>
                              <Eye size={15} aria-hidden="true" />Chi tiết
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <Pager page={page} total={list.data.total} change={setPage} />
            </>
          ) : (
            <Empty title="Không tìm thấy lỗi phù hợp" text="Hãy thay đổi hoặc đặt lại bộ lọc đang chọn." />
          ))}
        </section>
      )}
      {drawer !== null && (
        <>
          <div className="mvp-drawer-backdrop" aria-hidden="true" onClick={closeDrawer} />
          <RecordDrawer
            key={`${run.run_id}:${drawer.row}:${drawer.violationId}`}
            dataset={dataset}
            run={run}
            row={drawer.row}
            violationId={drawer.violationId}
            focus={drawer.focus}
            minimal={minimal}
            userRole={userRole}
            userId={userId} assignedOwnerId={assignedOwnerId}
            handling={handling}
            close={closeDrawer}
            nav={drawerIndex >= 0 ? {
              index: drawerIndex,
              total: pageItems.length,
              onPrev: drawerIndex > 0 ? () => openDrawer(pageItems[drawerIndex - 1], 'detail') : undefined,
              onNext: drawerIndex < pageItems.length - 1 ? () => openDrawer(pageItems[drawerIndex + 1], 'detail') : undefined,
            } : undefined}
            issueLinks={undefined}
          />
        </>
      )}
    </div>
  }
  return <div className={`mvp-results-split ${drawer ? 'has-drawer' : ''}`}>
    <section className="panel violation-list mvp-results-table-pane" data-clean={clean}>
      <div className="panel-heading">
        <div>
          <h2>{clean?'Không có vi phạm quy tắc':'Các lỗi cần kiểm tra lại'}</h2>
          {!clean&&<details><summary>Cách xác định số bản ghi</summary><p>Bản ghi 1 là bản ghi dữ liệu đầu tiên sau dòng tiêu đề, không phải số dòng vật lý của file.</p></details>}
        </div>
        <div className="button-row">
          {!clean&&<Button disabled={filterBlocked || list.loading || !!list.error || exporting || invalidRow || q !== search} onClick={() => void exportReport('csv')}><Download size={16} />Xuất CSV lỗi</Button>}
          <Button disabled={exporting} onClick={() => void exportReport('xlsx')}><FileSpreadsheet size={16} />Xuất Excel</Button>
          <Button tone="ghost" disabled={exporting} onClick={() => void exportReport('json')}><Download size={15} />JSON</Button>
        </div>
      </div>
      {exportError && <Notice kind="error">{exportError}</Notice>}{exportSuccess && <Notice kind="success">{exportSuccess}</Notice>}
      {!clean && ruleSummary.data && ruleSummary.data.dimensions.some(d => d.assessment_status === 'configured') && (
        <div className="mvp-dimensions-strip" aria-label="Phân bổ lỗi theo chiều chất lượng">
          {ruleSummary.data.dimensions.map(dim => {
            const configured = dim.assessment_status === 'configured'
            const hasErr = dim.violation_count > 0
            return (
              <div
                key={dim.dimension}
                className={`mvp-dim-card ${!configured ? 'is-unconfigured' : hasErr ? 'is-error' : 'is-clean'}`}
              >
                <div className="mvp-dim-top">
                  <span className="mvp-dim-label">{dim.label}</span>
                  <small>{configured ? `${number(dim.rule_count)} quy tắc` : 'Chưa cấu hình'}</small>
                </div>
                <strong className="mvp-dim-val">
                  {!configured ? '—' : hasErr ? `${number(dim.violation_count)} lượt (${number(dim.violating_row_count)} dòng)` : 'Đạt 100%'}
                </strong>
              </div>
            )
          })}
        </div>
      )}
      {!clean && ruleBreakdown.length > 0 && (
        <div className="mvp-rule-pills-bar" aria-label="Lọc nhanh theo quy tắc vi phạm">
          <span className="mvp-rule-pills-label">Lọc nhanh theo quy tắc:</span>
          <div className="mvp-rule-pills">
            {ruleBreakdown.map(r => {
              const active = rule === String(r.rule_id_snapshot)
              return (
                <button
                  key={r.rule_id_snapshot}
                  type="button"
                  className={`mvp-rule-pill ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    setRule(prev => (prev === String(r.rule_id_snapshot) ? '' : String(r.rule_id_snapshot)))
                    setPage(1)
                  }}
                >
                  <span className="mvp-rule-pill-name">{r.name}</span>
                  <strong className="mvp-rule-pill-count">{number(r.violation_count)}</strong>
                </button>
              )
            })}
          </div>
        </div>
      )}
      {minimal && !clean && handlingStats && handlingStats.total > 0 && (
        <div className="mvp-handling-progress-bar" aria-label="Tiến độ xử lý lỗi thủ công">
          <div className="mvp-handling-progress-head">
            <strong>
              Tiến độ xử lý thủ công: {number(handlingStats.resolved)} / {number(handlingStats.total)} đã đóng (
              {Math.round((handlingStats.resolved / handlingStats.total) * 100)}%)
            </strong>
            <div className="mvp-handling-chips">
              {!handlingStats ? <span role="status">{handling.loading ? 'Đang tải trạng thái xử lý…' : 'Trạng thái xử lý · Chưa xác định'}</span> : (
                [
                  { key: 'OPEN', label: 'Chưa xử lý', count: handlingStats.open, cls: 'is-open' },
                  { key: 'IN_PROGRESS', label: 'Đang xử lý', count: handlingStats.inProgress, cls: 'is-progress' },
                  { key: 'PENDING_RECHECK', label: 'Chờ xác minh', count: handlingStats.pendingRecheck, cls: 'is-pending' },
                  { key: 'RESOLVED', label: 'Đã đóng', count: handlingStats.resolved, cls: 'is-resolved' },
                ] as const
              ).map(st => (
                <button
                  key={st.key}
                  type="button"
                  className={`mvp-handling-chip ${st.cls} ${handlingStatus === st.key ? 'is-active' : ''}`}
                  aria-pressed={handlingStatus === st.key}
                  onClick={() => {
                    setHandlingStatus(prev => (prev === st.key ? '' : st.key))
                    setPage(1)
                  }}
                >
                  <span className="mvp-handling-dot" aria-hidden="true" />
                  {st.label}: <strong>{number(st.count)}</strong>
                </button>
              ))}
            </div>
          </div>
          <div className="mvp-handling-track" aria-hidden="true">
            {handlingStats.resolved > 0 && <span className="is-resolved" style={{ width: `${(handlingStats.resolved / handlingStats.total) * 100}%` }} />}
            {handlingStats.pendingRecheck > 0 && <span className="is-pending" style={{ width: `${(handlingStats.pendingRecheck / handlingStats.total) * 100}%` }} />}
            {handlingStats.inProgress > 0 && <span className="is-progress" style={{ width: `${(handlingStats.inProgress / handlingStats.total) * 100}%` }} />}
          </div>
        </div>
      )}
      {!clean&&<details className="violation-filters result-disclosure" open={!clean}><summary>Bộ lọc lỗi</summary><div className="filter-bar"><Field label="Loại kiểm tra"><select value={type} onChange={event => { setType(event.target.value); setPage(1) }}><option value="">Tất cả loại lỗi</option>{[...new Set(run.rule_snapshot.map(item => item.rule_type))].map(value => <option key={value} value={value}>{ruleLabels[value] ?? value}</option>)}</select></Field><Field label="Trường dữ liệu"><select value={column} onChange={event => { setColumn(event.target.value); setPage(1) }}><option value="">Tất cả trường</option>{dataset.columns.map(item => <option key={item.id}>{item.name}</option>)}</select></Field><Field label="Quy tắc đã áp dụng"><select value={rule} onChange={event => { setRule(event.target.value); setPage(1) }}><option value="">Tất cả quy tắc</option>{run.rule_snapshot.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>{minimal&&<Field label="Trạng thái xử lý"><select disabled={!handlingReady} value={handlingStatus} onChange={event => { setHandlingStatus(event.target.value); setPage(1) }}><option value="">Tất cả trạng thái</option>{Object.entries(handlingLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>}<Field label="Số bản ghi"><input type="number" min="1" step="1" placeholder="Tất cả" value={row} onChange={event => { setRow(event.target.value); setPage(1) }} /></Field><Field label="Tìm nội dung lỗi"><input type="search" placeholder="Tìm nội dung…" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></Field><Button tone="ghost" onClick={reset}><RefreshCw size={15} />Đặt lại</Button></div></details>}
      {invalidRow && <Notice kind="error">Số bản ghi phải là số nguyên từ 1 trở lên.</Notice>}{!serverPaged && <p className="helper-text panel-pad">Bộ lọc loại, trường hoặc nội dung được áp dụng trên toàn bộ các vi phạm thuộc quy tắc/bản ghi đã chọn, không chỉ trang đang xem.</p>}
      {minimal&&handling.error&&<Notice kind="error" action={<Button onClick={handling.reload}>Tải lại trạng thái xử lý</Button>}>{handling.error}</Notice>}
      {bulkFeedback && <Notice kind={bulkFeedback.kind}>{bulkFeedback.text}</Notice>}
      {canBulkHandle && selectedIds.length > 0 && (
        <div className="mvp-bulk-bar" role="region" aria-label="Thao tác hàng loạt">
          <strong>Đã chọn {number(selectedIds.length)} lỗi</strong>
          <div className="button-row">
            {claimableSelected.length > 0 && (
              <Button tone="primary" disabled={bulkBusy} onClick={() => void runBulk('claim')}>
                {bulkBusy ? 'Đang xử lý…' : `Nhận xử lý (${number(claimableSelected.length)})`}
              </Button>
            )}
            {reportableSelected.length > 0 && (
              <Button tone="secondary" disabled={bulkBusy} onClick={() => void runBulk('report_fixed')}>
                {bulkBusy ? 'Đang xử lý…' : `Báo đã sửa (${number(reportableSelected.length)})`}
              </Button>
            )}
            <Button tone="ghost" disabled={bulkBusy} onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}
      <LoadState loading={list.loading} error={list.error} retry={list.reload} />{!filterBlocked && list.data && (list.data.items.length ? <><div className="table-scroll"><table><thead><tr>{canBulkHandle && <th className="mvp-check-col"><input type="checkbox" aria-label="Chọn tất cả lỗi trên trang này" checked={allPageSelected} onChange={toggleSelectPage} /></th>}<th>Bản ghi</th><th>Trường / giá trị</th><th>Loại lỗi</th><th>Quy tắc và gợi ý</th>{minimal&&<th>Xử lý lỗi</th>}<th scope="col">Thao tác</th></tr></thead><tbody>{list.data.items.map(item => {
        const isActive = drawer?.violationId === item.id
        const isHighlighted = !isActive && (highlightedViolationId === item.id || highlightedRow === item.row_number)
        const isChecked = selectedIds.includes(item.id)
        return <tr key={item.id} className={isActive ? 'mvp-row-active' : isHighlighted ? 'mvp-row-highlighted' : undefined} data-highlighted={isActive || isHighlighted ? 'true' : undefined} onClick={e => {
          const target = e.target as HTMLElement
          if (target.closest('button, a, input, select, textarea, details, summary, label')) return
          openDrawer(item, 'detail')
        }}>{canBulkHandle && <td className="mvp-check-col" data-label="Chọn"><input type="checkbox" aria-label={`Chọn lỗi bản ghi ${item.row_number}`} checked={isChecked} onChange={() => toggleSelect(item.id)} /></td>}<td data-label="Bản ghi"><span className="row-number">{item.row_number}</span></td><td data-label="Trường / giá trị">{item.columns.map((name, index) => <div key={name}><code>{name}</code><span className="cell-value"><CellValue value={item.values[index]} /></span></div>)}</td><td data-label="Loại lỗi"><Badge tone="warning">{ruleLabels[types.get(item.rule_id_snapshot) ?? ''] ?? item.error_code}</Badge></td><td data-label="Quy tắc và gợi ý" className="wrap-cell"><strong>{item.rule_name}</strong><small>{item.message}</small>{item.related_rows && <small>Các bản ghi cùng nhóm trùng trong phiên bản này: {item.related_rows.join(", ")}</small>}</td><>{minimal&&<td data-label="Xử lý lỗi"><ManualHandling datasetId={dataset.id} runId={run.run_id} violationId={item.id} state={handling.data?.items.find(h=>h.violation_id===item.id)} role={userRole} userId={userId} ownerId={assignedOwnerId} loading={handling.loading} error={handling.error} reload={handling.reload} onOpenDrawer={focus => openDrawer(item, focus)}/></td>}</><td data-label="Thao tác">{linkButtons(item.id)}<Button className="view-record" aria-label={`Xem bản ghi ${item.row_number}`} tone="ghost" onClick={() => openDrawer(item, 'detail')}><Eye size={17} aria-hidden="true" />Xem bản ghi</Button></td></tr>
      })}</tbody></table></div><Pager page={page} total={list.data.total} change={setPage} /></> : clean ? <p className="panel-pad">{minimal?'Lần kiểm tra này không phát hiện vi phạm theo bộ quy tắc đã áp dụng.':'Tất cả bản ghi đều đáp ứng các quy tắc đã áp dụng trong lần kiểm tra này. Có thể tải báo cáo đầy đủ ở trên.'}</p> : <Empty title="Không tìm thấy lỗi phù hợp" text="Lần kiểm tra vẫn có vi phạm. Hãy thay đổi hoặc đặt lại bộ lọc." />)}
      {links.error&&<Notice kind="warning">Chưa tải được liên kết tới vấn đề cần xử lý. <Button onClick={links.reload}>Tải lại liên kết</Button></Notice>}
      <LoadState loading={links.loading||workflow.loading} error={workflow.error} retry={workflow.reload}/>
      {workflowMessage&&<p className="panel-pad" data-run-workflow>{workflowMessage} <a href={`#/datasets/${dataset.id}/batches/${run.batch_id}?issues=1`}>Xem xử lý lỗi và bằng chứng đối soát của đợt</a>.</p>}
      {issueId>0&&run.batch_id&&<IssueDialog key={issueId} datasetId={dataset.id} batchId={run.batch_id} issueId={issueId} role={userRole} close={()=>setIssueId(0)} saved={links.reload}/>}
    </section>
    {drawer !== null && <RecordDrawer
      key={`${run.run_id}:${drawer.row}:${drawer.violationId}`}
      dataset={dataset}
      run={run}
      row={drawer.row}
      violationId={drawer.violationId}
      focus={drawer.focus}
      minimal={minimal}
      userRole={userRole}
      userId={userId} assignedOwnerId={assignedOwnerId}
      handling={handling}
      close={closeDrawer}
      nav={drawerIndex >= 0 ? {
        index: drawerIndex,
        total: pageItems.length,
        onPrev: drawerIndex > 0 ? () => openDrawer(pageItems[drawerIndex - 1], 'detail') : undefined,
        onNext: drawerIndex < pageItems.length - 1 ? () => openDrawer(pageItems[drawerIndex + 1], 'detail') : undefined,
      } : undefined}
      issueLinks={minimal?undefined:<>{linkButtons(undefined,drawer.row)}<a href={`#/datasets/${dataset.id}/batches/${run.batch_id}?issues=1`}>Xử lý lỗi của đợt</a></>}
    />}
  </div>
}
function recordReason(item:Violation) {
  const reasons:Record<string,string>={
    REQUIRED_MISSING:'Trường bắt buộc đang trống hoặc chỉ chứa khoảng trắng.',
    UNIQUE_DUPLICATE:'Giá trị hoặc tổ hợp giá trị bị trùng trong phiên bản này.',
    PATTERN_MISMATCH:'Giá trị không đúng mẫu định dạng của quy tắc đã áp dụng.',
    NUMERIC_INVALID:'Giá trị không phải là số hợp lệ.',
    NUMERIC_OUT_OF_RANGE:'Giá trị nằm ngoài khoảng cho phép của quy tắc.',
  }
  return reasons[item.error_code]??item.message
}

function RecordDrawer({ dataset, run, row, violationId, focus, minimal, userRole, userId, assignedOwnerId, handling, close, nav, issueLinks }: { dataset: CatalogEntry; run:RunDetail; row: number; violationId: number; focus: DrawerFocus; minimal: boolean; userRole?: string; userId?: number; assignedOwnerId?:number|null; handling: { data: { items: Handling[] } | null; loading: boolean; error: string; reload: () => void }; close: () => void; nav?: { index: number; total: number; onPrev?: () => void; onNext?: () => void }; issueLinks:React.ReactNode }) {
  const record = useLoad(signal => request<RowsPage>(`/api/datasets/${dataset.id}/versions/${run.version_id}/rows?page=${row}&page_size=1`, signal), [dataset.id, run.version_id, row])
  // Deliberately independent of the table's active rule/type/search filters and page.
  const errors = useLoad(signal => allPages<Violation>(`/api/datasets/${dataset.id}/runs/${run.run_id}/violations?row_number=${row}`,signal), [dataset.id, run.run_id, row])
  const fields=new Set(errors.data?.flatMap(item=>item.columns)??[])
  const values=record.data?.items.find(item=>item.row_number===row)?.values
  const initialAction: ReasonAction | '' = focus === 'RESOLVED' || focus === 'IN_PROGRESS' ? focus : ''
  const initialHistory = focus === 'history'
  const activeViolation = errors.data?.find(item => item.id === violationId)
  const otherViolations = (errors.data ?? []).filter(item => item.id !== violationId)
  const activeRule = activeViolation ? run.rule_snapshot.find(r => r.id === activeViolation.rule_id_snapshot) : undefined
  return <aside className="panel mvp-violation-drawer" aria-label={`Bản ghi ${row}`}>
    <div className="mvp-drawer-header">
      <Button tone="ghost" className="mvp-drawer-back" onClick={close}><ArrowLeft size={16} />← Quay lại danh sách</Button>
      <div className="mvp-drawer-title">
        <h2>Bản ghi {row}</h2>
        <p>{runLabel(run)} · Phiên bản v{run.version_number}. Dữ liệu gốc được giữ nguyên.</p>
      </div>
      <Button tone="ghost" aria-label="Đóng" onClick={close}><X size={19} /></Button>
    </div>
    {nav && nav.total > 1 && (
      <div className="mvp-drawer-nav" aria-label="Chuyển nhanh lỗi trên trang">
        <Button tone="ghost" disabled={!nav.onPrev} onClick={nav.onPrev} aria-label="Lỗi trước">
          <ChevronLeft size={16} />
          Lỗi trước
        </Button>
        <span className="mvp-drawer-nav-pos">
          Lỗi {nav.index + 1} / {nav.total}
        </span>
        <Button tone="ghost" disabled={!nav.onNext} onClick={nav.onNext} aria-label="Lỗi tiếp theo">
          Lỗi sau
          <ChevronRight size={16} />
        </Button>
      </div>
    )}
    <div className="mvp-drawer-body record-inspection">
      {activeViolation && (
        <section className="mvp-drawer-section mvp-drawer-active-violation" aria-label="Vi phạm đang thao tác">
          <span className="mvp-drawer-eyebrow">Vi phạm đang thao tác</span>
          <h3>{activeViolation.rule_name}</h3>
          <p>Trường: <code>{activeViolation.columns.join(' + ')}</code></p>
          <p className="record-error-reason">{recordReason(activeViolation)}</p>
          {activeRule?.rule_type === 'numeric_range' && <p>Khoảng cho phép: {activeRule.config.min} đến {activeRule.config.max}.</p>}
          {!!activeViolation.related_rows?.filter(n => n !== row).length && <p>Trùng với bản ghi: {activeViolation.related_rows.filter(n => n !== row).join(', ')}.</p>}
        </section>
      )}
      {minimal && <section className="mvp-drawer-section" aria-label="Xử lý lỗi"><h3 className="mvp-drawer-section-title">Trạng thái & thao tác xử lý</h3><ManualHandling datasetId={dataset.id} runId={run.run_id} violationId={violationId} state={handling.data?.items.find(h=>h.violation_id===violationId)} role={userRole} userId={userId} ownerId={assignedOwnerId} loading={handling.loading} error={handling.error} reload={handling.reload} inDrawer initialAction={initialAction} initialHistory={initialHistory}/></section>}
      <section className="mvp-drawer-section" aria-label="Dữ liệu đầy đủ của bản ghi">
        <LoadState loading={record.loading} error={record.error} retry={record.reload}/>
        {record.data&&(values?<><h3>Dữ liệu đầy đủ của bản ghi</h3><dl className="record-values">{record.data.header.map((name,index)=><div key={name} className={fields.has(name)?'record-field-invalid':undefined} data-record-field={name}><dt><code>{name}</code>{fields.has(name)&&<strong className="record-field-marker">Trường vi phạm</strong>}</dt><dd><CellValue value={values[index]}/></dd></div>)}</dl></>:<Notice kind="error">Không tìm thấy bản ghi này trong phiên bản đã kiểm tra.</Notice>)}
      </section>
      {otherViolations.length > 0 && (
        <section className="record-problems mvp-drawer-section" aria-label="Các vi phạm khác cùng bản ghi">
          <h3>Các vi phạm khác cùng bản ghi ({otherViolations.length})</h3>
          <ol>{otherViolations.map(item => (
            <li key={item.id} data-record-violation={item.id}>
              <strong>{item.rule_name}</strong>
              <p>Trường: {item.columns.join(' + ')}</p>
              <p className="record-error-reason">{recordReason(item)}</p>
            </li>
          ))}</ol>
        </section>
      )}
      <details className="result-disclosure">
        <summary>Chi tiết kỹ thuật</summary>
        <p>Mã lần kiểm tra: #{run.run_id} · Mã phiên bản: {run.version_id} · Engine: {run.engine_version}</p>
        {activeViolation && <p>Mã lỗi: <code>{activeViolation.error_code}</code> · Thông báo gốc: {activeViolation.message}</p>}
        {activeRule && activeRule.rule_type === 'pattern' && <p>Mẫu regex: <code>{String(activeRule.config.pattern ?? '')}</code> ({String(activeRule.config.dialect ?? '')})</p>}
      </details>{issueLinks}
    </div>
  </aside>
}
