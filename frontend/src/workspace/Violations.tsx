import ManualHandling,{type Handling} from './ManualHandling'
import type { ReasonAction } from './handlingDraft'
import { IssueDialog, issueLabels } from './IssueWorkflow'
import type { Workflow } from './IssueWorkflow'
import { runWorkflowMessage } from './demoUxState'
import CellValue from './CellValue'
import {runLabel} from './presentation'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, Eye, RefreshCw, X } from 'lucide-react'
import { fetchReport } from '../api/runs'
import type { Page, RunDetail, Violation } from '../api/runs'
import type { RowsPage } from '../api/datasets'
import { allPages, request } from './api'
import type { CatalogEntry } from './api'
import { csvBlob } from './csv'
import { errorCSVRows,mvpErrorCSVRows } from './errorExport'
import type { ErrorExportContext } from './errorExport'
import { Badge, Button, Empty, Field, LoadState, Notice, Pager, download, number, ruleLabels, useDebounced, useLoad } from './ui'

type DrawerFocus = 'detail' | 'history' | ReasonAction

export default function ViolationList({ dataset, run, userRole, userId, minimal=false }: { dataset: CatalogEntry; run: RunDetail;userRole?:string;userId?:number;minimal?:boolean }) {
  const handling=useLoad(signal=>minimal?request<{items:Handling[]}>(`/api/datasets/${dataset.id}/runs/${run.run_id}/handling`,signal):Promise.resolve({items:[] as Handling[]}),[dataset.id,run.run_id,minimal])
  const clean=run.status==='completed'&&run.violation_count===0
  const [type, setType] = useState('')
  const [column, setColumn] = useState('')
  const [rule, setRule] = useState('')
  const [row, setRow] = useState('')
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const [page, setPage] = useState(1)
  const [drawer, setDrawer] = useState<{ row: number; violationId: number; focus: DrawerFocus } | null>(null)
  const [highlightedViolationId, setHighlightedViolationId] = useState<number | null>(null)
  const [highlightedRow, setHighlightedRow] = useState<number | null>(null)
  const [issueId,setIssueId]=useState(0)
  const links=useLoad(signal=>minimal?Promise.resolve([]):request<{violation_id:number;row_number:number;issue_id:number;batch_id:number;status:string}[]>(`/api/datasets/${dataset.id}/runs/${run.run_id}/issue-links`,signal),[dataset.id,run.run_id,minimal])
  const workflow=useLoad(signal=>!minimal&&run.batch_id?request<Workflow>(`/api/datasets/${dataset.id}/batches/${run.batch_id}/workflow`,signal):Promise.resolve(null),[dataset.id,run.run_id,run.batch_id,minimal])
  const workflowMessage=run.status==='completed'&&run.violation_count!==null&&!links.loading&&!links.error&&links.data&&!workflow.loading&&!workflow.error&&workflow.data?runWorkflowMessage(run.run_id,run.violation_count,links.data.length,workflow.data):''
  const linkButtons=(violationId?:number,rowNumber?:number)=><>{links.data?.filter(link=>(violationId===undefined||link.violation_id===violationId)&&(rowNumber===undefined||link.row_number===rowNumber)).map(link=><Button key={`${link.violation_id}:${link.issue_id}`} tone="ghost" onClick={e=>{e.stopPropagation();setDrawer(null);setIssueId(link.issue_id)}}>Vấn đề #{link.issue_id} · {issueLabels[link.status]}</Button>)}</>
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [exportSuccess, setExportSuccess] = useState('')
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
  const serverPaged = !q && (!scoped || ids.length <= 1)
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
    return values.filter(item => !q || [item.rule_name, item.message, ...item.columns, ...item.values].join(' ').toLocaleLowerCase('vi').includes(q.toLocaleLowerCase('vi')))
  }
  const list = useLoad(async signal => {
    if (invalidRow || scoped && !ids.length) return { items: [], total: 0, page, page_size: 10 }
    if (serverPaged) return request<Page<Violation>>(`${url(scoped ? ids[0] : undefined)}&page=${page}&page_size=10`, signal)
    const items = await allFiltered(signal)
    return { items: items.slice((page - 1) * 10, page * 10), total: items.length, page, page_size: 10 }
  }, [dataset.id, run.run_id, page, type, column, rule, row, q, scopeKey, invalidRow, serverPaged])
  async function exportReport(format: 'csv' | 'json' | 'xlsx') {
    if (exportLock.current) return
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
  function reset() { setType(''); setColumn(''); setRule(''); setRow(''); setSearch(''); setPage(1) }
  function openDrawer(item: Violation, focus: DrawerFocus = 'detail') {
    setHighlightedViolationId(item.id)
    setHighlightedRow(item.row_number)
    setDrawer({ row: item.row_number, violationId: item.id, focus })
  }
  function closeDrawer() {
    setDrawer(null)
  }
  return <div className={`mvp-results-split ${drawer ? 'has-drawer' : ''}`}>
    <section className="panel violation-list mvp-results-table-pane" data-clean={clean}>
      <div className="panel-heading"><div><h2>{clean?'Không có vi phạm quy tắc':'Các lỗi cần kiểm tra lại'}</h2>{!clean&&<details><summary>Cách xác định số bản ghi</summary><p>Bản ghi 1 là bản ghi dữ liệu đầu tiên sau dòng tiêu đề, không phải số dòng vật lý của file.</p></details>}</div><div className="button-row">{!clean&&<Button disabled={list.loading || !!list.error || exporting || invalidRow || q !== search} onClick={() => void exportReport('csv')}><Download size={16} />Xuất CSV lỗi</Button>}{!minimal&&<select className="compact-select" aria-label="Tải báo cáo đầy đủ" disabled={exporting} value="" onChange={event => { if (event.target.value) void exportReport(event.target.value as 'json' | 'xlsx') }}><option value="">Báo cáo đầy đủ…</option><option value="xlsx">Tải Excel</option><option value="json">Tải JSON</option></select>}</div></div>
      {exportError && <Notice kind="error">{exportError}</Notice>}{exportSuccess && <Notice kind="success">{exportSuccess}</Notice>}
      {!clean&&<details className="violation-filters result-disclosure" open={!clean}><summary>Bộ lọc lỗi</summary><div className="filter-bar"><Field label="Loại kiểm tra"><select value={type} onChange={event => { setType(event.target.value); setPage(1) }}><option value="">Tất cả loại lỗi</option>{[...new Set(run.rule_snapshot.map(item => item.rule_type))].map(value => <option key={value} value={value}>{ruleLabels[value] ?? value}</option>)}</select></Field><Field label="Trường dữ liệu"><select value={column} onChange={event => { setColumn(event.target.value); setPage(1) }}><option value="">Tất cả trường</option>{dataset.columns.map(item => <option key={item.id}>{item.name}</option>)}</select></Field><Field label="Quy tắc đã áp dụng"><select value={rule} onChange={event => { setRule(event.target.value); setPage(1) }}><option value="">Tất cả quy tắc</option>{run.rule_snapshot.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field label="Số bản ghi"><input type="number" min="1" step="1" placeholder="Tất cả" value={row} onChange={event => { setRow(event.target.value); setPage(1) }} /></Field><Field label="Tìm nội dung lỗi"><input type="search" placeholder="Tìm nội dung…" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} /></Field><Button tone="ghost" onClick={reset}><RefreshCw size={15} />Đặt lại</Button></div></details>}
      {invalidRow && <Notice kind="error">Số bản ghi phải là số nguyên từ 1 trở lên.</Notice>}{!serverPaged && <p className="helper-text panel-pad">Bộ lọc loại, trường hoặc nội dung được áp dụng trên toàn bộ các vi phạm thuộc quy tắc/bản ghi đã chọn, không chỉ trang đang xem.</p>}
      {minimal&&handling.error&&<Notice kind="error" action={<Button onClick={handling.reload}>Tải lại trạng thái xử lý</Button>}>{handling.error}</Notice>}<LoadState loading={list.loading} error={list.error} retry={list.reload} />{list.data && (list.data.items.length ? <><div className="table-scroll"><table><thead><tr><th>Bản ghi</th><th>Trường / giá trị</th><th>Loại lỗi</th><th>Quy tắc và gợi ý</th>{minimal&&<th>Xử lý lỗi</th>}<th scope="col">Thao tác</th></tr></thead><tbody>{list.data.items.map(item => {
        const isActive = drawer?.violationId === item.id
        const isHighlighted = !isActive && (highlightedViolationId === item.id || highlightedRow === item.row_number)
        return <tr key={item.id} className={isActive ? 'mvp-row-active' : isHighlighted ? 'mvp-row-highlighted' : undefined} data-highlighted={isActive || isHighlighted ? 'true' : undefined} onClick={e => {
          const target = e.target as HTMLElement
          if (target.closest('button, a, input, select, textarea, details, summary')) return
          openDrawer(item, 'detail')
        }}><td data-label="Bản ghi"><span className="row-number">{item.row_number}</span></td><td data-label="Trường / giá trị">{item.columns.map((name, index) => <div key={name}><code>{name}</code><span className="cell-value"><CellValue value={item.values[index]} /></span></div>)}</td><td data-label="Loại lỗi"><Badge tone="warning">{ruleLabels[types.get(item.rule_id_snapshot) ?? ''] ?? item.error_code}</Badge></td><td data-label="Quy tắc và gợi ý" className="wrap-cell"><strong>{item.rule_name}</strong><small>{item.message}</small>{item.related_rows && <small>Các bản ghi cùng nhóm trùng trong phiên bản này: {item.related_rows.join(", ")}</small>}</td><>{minimal&&<td data-label="Xử lý lỗi"><ManualHandling datasetId={dataset.id} runId={run.run_id} violationId={item.id} state={handling.data?.items.find(h=>h.violation_id===item.id)} role={userRole} userId={userId} ownerId={dataset.owner_user_id} loading={handling.loading} error={handling.error} reload={handling.reload} onOpenDrawer={focus => openDrawer(item, focus)}/></td>}</><td data-label="Thao tác">{linkButtons(item.id)}<Button className="view-record" aria-label={`Xem bản ghi ${item.row_number}`} tone="ghost" onClick={() => openDrawer(item, 'detail')}><Eye size={17} aria-hidden="true" />Xem bản ghi</Button></td></tr>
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
      userId={userId}
      handling={handling}
      close={closeDrawer}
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

function RecordDrawer({ dataset, run, row, violationId, focus, minimal, userRole, userId, handling, close, issueLinks }: { dataset: CatalogEntry; run:RunDetail; row: number; violationId: number; focus: DrawerFocus; minimal: boolean; userRole?: string; userId?: number; handling: { data: { items: Handling[] } | null; loading: boolean; error: string; reload: () => void }; close: () => void; issueLinks:React.ReactNode }) {
  const record = useLoad(signal => request<RowsPage>(`/api/datasets/${dataset.id}/versions/${run.version_id}/rows?page=${row}&page_size=1`, signal), [dataset.id, run.version_id, row])
  // Deliberately independent of the table's active rule/type/search filters and page.
  const errors = useLoad(signal => allPages<Violation>(`/api/datasets/${dataset.id}/runs/${run.run_id}/violations?row_number=${row}`,signal), [dataset.id, run.run_id, row])
  const fields=new Set(errors.data?.flatMap(item=>item.columns)??[])
  const values=record.data?.items.find(item=>item.row_number===row)?.values
  const initialAction: ReasonAction | '' = focus === 'RESOLVED' || focus === 'IN_PROGRESS' ? focus : ''
  const initialHistory = focus === 'history'
  return <aside className="panel mvp-violation-drawer" aria-label={`Bản ghi ${row}`}>
    <div className="mvp-drawer-header">
      <Button tone="ghost" className="mvp-drawer-back" onClick={close}><ArrowLeft size={16} />← Quay lại danh sách</Button>
      <div className="mvp-drawer-title">
        <h2>Bản ghi {row}</h2>
        <p>{runLabel(run)} · Phiên bản {run.version_number}. Dữ liệu gốc được giữ nguyên.</p>
      </div>
      <Button tone="ghost" aria-label="Đóng" onClick={close}><X size={19} /></Button>
    </div>
    <div className="mvp-drawer-body record-inspection">
      {minimal && <section className="mvp-drawer-section" aria-label="Xử lý lỗi"><h3 className="mvp-drawer-section-title">Trạng thái & thao tác xử lý</h3><ManualHandling datasetId={dataset.id} runId={run.run_id} violationId={violationId} state={handling.data?.items.find(h=>h.violation_id===violationId)} role={userRole} userId={userId} ownerId={dataset.owner_user_id} loading={handling.loading} error={handling.error} reload={handling.reload} inDrawer initialAction={initialAction} initialHistory={initialHistory}/></section>}
      <section className="record-problems mvp-drawer-section" aria-label="Các lỗi của bản ghi"><h3>Lỗi của bản ghi{errors.data?` (${errors.data.length})`:''}</h3><p className="helper-text">Hiển thị tất cả lỗi trong lần kiểm tra này, không phụ thuộc bộ lọc của bảng bên ngoài.</p><LoadState loading={errors.loading} error={errors.error} retry={errors.reload}/>
      {errors.data&&(errors.data.length?<ol>{errors.data.map(item=>{const rule=run.rule_snapshot.find(r=>r.id===item.rule_id_snapshot),others=item.related_rows?.filter(n=>n!==row);return <li key={item.id} data-record-violation={item.id}><strong>{item.rule_name}</strong><p>Trường: {item.columns.join(' + ')}</p><p className="record-error-reason">{recordReason(item)}</p>{rule?.rule_type==='numeric_range'&&<p>Khoảng cho phép: {rule.config.min} đến {rule.config.max}.</p>}{!!others?.length&&<p>Trùng với bản ghi: {others.join(', ')}.</p>}<details className="result-disclosure"><summary>Thông báo đã lưu</summary><p>{item.message}</p></details></li>})}</ol>:<p>Không có lỗi được ghi nhận cho bản ghi này trong lần kiểm tra đã chọn.</p>)}
      </section>
      <section className="mvp-drawer-section" aria-label="Dữ liệu đầy đủ của bản ghi">
        <LoadState loading={record.loading} error={record.error} retry={record.reload}/>
        {record.data&&(values?<><h3>Dữ liệu đầy đủ của bản ghi</h3><dl className="record-values">{record.data.header.map((name,index)=><div key={name} className={fields.has(name)?'record-field-invalid':undefined} data-record-field={name}><dt><code>{name}</code>{fields.has(name)&&<strong className="record-field-marker">Trường vi phạm</strong>}</dt><dd><CellValue value={values[index]}/></dd></div>)}</dl></>:<Notice kind="error">Không tìm thấy bản ghi này trong phiên bản đã kiểm tra.</Notice>)}
      </section>
      <details className="result-disclosure"><summary>Thông tin truy vết</summary><p>Mã hệ thống lần kiểm tra: #{run.run_id} · Mã phiên bản: {run.version_id}</p></details>{issueLinks}
    </div>
  </aside>
}
