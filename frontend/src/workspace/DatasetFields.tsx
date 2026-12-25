import DictionaryEditor from './DictionaryEditor'
import {TemplateButton} from './assignment'
import { useMemo, useState } from 'react'
import { Database, Eye, Pencil, Table2 } from 'lucide-react'
import { businessFetch } from '../api/business'
import type { DataBatchItem, RowsPage } from '../api/datasets'
import type { CatalogEntry } from './api'
import { getRules, request } from './api'
import CellValue from './CellValue'
import { Badge, Button, Dialog, Field, LoadState, Notice, Pager, number, typeLabels, useFormGuard, useLoad } from './ui'

interface ColumnProfile {
  nonEmpty: number
  empty: number
  fillRate: number
  uniqueCount: number
  samples: string[]
  numericRange?: { min: number; max: number }
}

function computeProfiles(header: string[], rows: (string | null)[][]): Map<string, ColumnProfile> {
  const map = new Map<string, ColumnProfile>()
  const total = rows.length
  for (let colIdx = 0; colIdx < header.length; colIdx++) {
    const colName = header[colIdx]
    let nonEmpty = 0
    const uniques = new Set<string>()
    const samples: string[] = []
    let allNumeric = true
    let minVal = Infinity
    let maxVal = -Infinity

    for (const row of rows) {
      const raw = row[colIdx]
      const trimmed = raw == null ? '' : String(raw).trim()
      if (!trimmed) continue
      nonEmpty += 1
      uniques.add(trimmed)
      if (samples.length < 3 && !samples.includes(trimmed)) {
        samples.push(trimmed)
      }
      if (allNumeric) {
        const num = Number(trimmed)
        if (Number.isFinite(num)) {
          if (num < minVal) minVal = num
          if (num > maxVal) maxVal = num
        } else {
          allNumeric = false
        }
      }
    }

    const empty = total - nonEmpty
    const fillRate = total > 0 ? Math.round((nonEmpty / total) * 100) : 0
    map.set(colName, {
      nonEmpty,
      empty,
      fillRate,
      uniqueCount: uniques.size,
      samples,
      numericRange: allNumeric && nonEmpty > 0 && Number.isFinite(minVal) ? { min: minVal, max: maxVal } : undefined,
    })
  }
  return map
}

export default function DatasetFields({
  dataset,
  batches,
  manage,
  changed,
}: {
  dataset: CatalogEntry
  batches: DataBatchItem[]
  manage: boolean
  changed: () => void
}) {
  const [dictionaryMode,setDictionaryMode]=useState<'manual'|'sample'|null>(null)
  const [scope, setScope] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [previewPage, setPreviewPage] = useState(1)

  const versionOptions = useMemo(() => {
    const batchNameById = new Map(batches.map(b => [b.id, b.name]))
    return [...dataset.versions]
      .sort((a, b) => Number(b.is_current) - Number(a.is_current) || b.id - a.id)
      .map(v => ({
        id: v.id,
        label: `${v.batch_id ? `${batchNameById.get(v.batch_id) ?? `Đợt #${v.batch_id}`} · ` : ''}v${v.version_number}${v.is_current ? ' (Hiện hành)' : ''} · ${v.original_filename} (${number(v.row_count)} dòng)`,
      }))
  }, [dataset.versions, batches])

  const [selectedVersionId, setSelectedVersionId] = useState<number>(() => versionOptions[0]?.id ?? 0)
  const effectiveVersionId = versionOptions.some(v => v.id === selectedVersionId)
    ? selectedVersionId
    : (versionOptions[0]?.id ?? 0)

  const rules = useLoad(
    signal => getRules(dataset.id, signal, scope ? Number(scope) : undefined),
    [dataset.id, scope],
  )
  const sampleData = useLoad(
    signal =>
      effectiveVersionId
        ? request<RowsPage>(`/api/datasets/${dataset.id}/versions/${effectiveVersionId}/rows?page=1&page_size=100`, signal).catch(() => null)
        : Promise.resolve(null),
    [dataset.id, effectiveVersionId],
  )
  const previewData = useLoad(
    signal =>
      showPreview && effectiveVersionId
        ? request<RowsPage>(`/api/datasets/${dataset.id}/versions/${effectiveVersionId}/rows?page=${previewPage}&page_size=10`, signal)
        : Promise.resolve(null),
    [dataset.id, effectiveVersionId, showPreview, previewPage],
  )

  const profiles = useMemo(() => {
    if (!sampleData.data) return new Map<string, ColumnProfile>()
    return computeProfiles(
      sampleData.data.header,
      sampleData.data.items.map(item => item.values),
    )
  }, [sampleData.data])

  const sampleSize = sampleData.data?.items.length ?? 0
  const required = new Set(rules.data?.filter(r => r.is_active && r.rule_type === 'required').flatMap(r => r.columns))
  const field = dataset.columns.find(c => c.id === editing)

  return (
    <div className="form-stack">
      <section className="panel panel-pad">
        <div className="mvp-fields-header">
          <div>
            <h2>Từ điển trường & Thống kê cột</h2>
            <p className="helper-text">
              Cột bắt buộc suy ra từ quy tắc “Không được thiếu” đang bật; độ đầy đủ & giá trị mẫu được tính trên tối đa 100 bản ghi đầu của phiên bản đã chọn.
            </p>
          </div>
          <div className="button-row">{dataset.columns.length>0&&<TemplateButton datasetId={dataset.id}/>} {manage&&dataset.versions.length===0&&<><Button onClick={()=>setDictionaryMode('sample')}>Nhập cấu trúc từ CSV mẫu</Button><Button onClick={()=>setDictionaryMode('manual')}>{dataset.columns.length?'Chỉnh sửa cấu trúc':'Thêm trường thủ công'}</Button></>}</div>
          {effectiveVersionId > 0 && (
            <Button
              tone={showPreview ? 'primary' : 'secondary'}
              onClick={() => {
                setShowPreview(v => !v)
                setPreviewPage(1)
              }}
            >
              <Table2 size={16} />
              {showPreview ? 'Ẩn xem trước dữ liệu' : 'Xem trước dữ liệu CSV'}
            </Button>
          )}
        </div>

        <div className="filter-bar mvp-fields-controls">
          <Field label="Phạm vi quy tắc (bắt buộc)">
            <select value={scope} onChange={e => setScope(e.target.value)}>
              <option value="">Quy tắc mẫu của bộ dữ liệu</option>
              {batches.map(b => (
                <option value={b.id} key={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
          {versionOptions.length > 0 && (
            <Field label="Phiên bản dữ liệu để thống kê / xem trước">
              <select
                value={effectiveVersionId}
                onChange={e => {
                  setSelectedVersionId(Number(e.target.value))
                  setPreviewPage(1)
                }}
              >
                {versionOptions.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        <LoadState loading={rules.loading} error={rules.error} retry={rules.reload} />

        {!dataset.columns.length ? (
          <Notice>Bộ dữ liệu chưa có cấu trúc trường. {manage?'Hãy nhập cấu trúc từ CSV mẫu hoặc khai báo trường để thiết lập chuẩn dữ liệu trước khi tiếp nhận báo cáo.':'Vui lòng liên hệ chuyên viên quản trị dữ liệu.'}</Notice>
        ) : (
          <div className="table-scroll">
            <table className={`mvp-fields-table${manage?' t04-manage-fields':''}`}>
              <thead>
                <tr>
                  <th>Thứ tự</th><th>Tên cột</th>
                  <th>Kiểu dữ liệu</th>
                  <th>Bắt buộc</th>
                  {sampleSize > 0 && <th>Độ đầy đủ ({number(sampleSize)} dòng mẫu)</th>}
                  {sampleSize > 0 && <th>Duy nhất & Giá trị mẫu</th>}
                  <th>Đơn vị cố định</th><th>Quy tắc liên quan</th><th>Mô tả</th>
                  {manage && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {dataset.columns.map(c => {
                  const prof = profiles.get(c.name)
                  const isReq = required.has(c.name)
                  return (
                    <tr key={c.id}>
                      <td>{c.position}</td><td>
                        <code>{c.name}</code>
                      </td>
                      <td>
                        <Badge tone="neutral">{c.data_type ? (typeLabels[c.data_type] ?? c.data_type) : 'Chưa khai báo'}</Badge>
                      </td>
                      <td>
                        {rules.loading ? (
                          'Đang tải'
                        ) : rules.error ? (
                          'Chưa xác định'
                        ) : isReq ? (
                          <Badge tone="warning">Bắt buộc</Badge>
                        ) : (
                          <span className="helper-text">Tùy chọn</span>
                        )}
                      </td>
                      {sampleSize > 0 && (
                        <td>
                          {prof ? (
                            <div className="mvp-col-fill">
                              <div className="mvp-col-fill-meta">
                                <strong>{prof.fillRate}%</strong>
                                {prof.empty > 0 && <small>{number(prof.empty)} trống</small>}
                              </div>
                              <div className="mvp-col-fill-track" aria-hidden="true">
                                <span
                                  className={`mvp-col-fill-bar ${prof.fillRate === 100 ? 'is-full' : prof.fillRate >= 80 ? 'is-good' : 'is-low'}`}
                                  style={{ width: `${prof.fillRate}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      {sampleSize > 0 && (
                        <td className="wrap-cell">
                          {prof ? (
                            <div className="mvp-col-samples">
                              <span className="mvp-col-unique">
                                <Database size={12} aria-hidden="true" /> {number(prof.uniqueCount)} duy nhất
                                {prof.numericRange && ` · [${number(prof.numericRange.min)} → ${number(prof.numericRange.max)}]`}
                              </span>
                              {prof.samples.length > 0 && (
                                <small className="mvp-col-sample-list" title={prof.samples.join(', ')}>
                                  Mẫu: {prof.samples.join(' · ')}
                                </small>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      <td>{c.unit??'Theo dữ liệu từng dòng / không áp dụng'}</td><td>{rules.data?.filter(r=>r.columns.includes(c.name)).map(r=>r.name).join(', ')||'Chưa có'}</td>
                      <td className="wrap-cell">{c.description || <span className="helper-text">Chưa có mô tả</span>}</td>
                      {manage && (
                        <td>
                          <Button tone="ghost" onClick={() => setEditing(c.id)} aria-label={'Sửa mô tả ' + c.name}>
                            <Pencil size={15} />
                            Sửa mô tả
                          </Button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {dictionaryMode&&<DictionaryEditor dataset={dataset} sample={dictionaryMode==='sample'} close={()=>setDictionaryMode(null)} saved={changed}/>}
        {field && (
          <DescriptionEditor
            key={field.id}
            datasetId={dataset.id}
            field={field}
            close={() => setEditing(null)}
            saved={changed}
          />
        )}
      </section>

      {showPreview && effectiveVersionId > 0 && (
        <section className="panel panel-pad" aria-label="Xem trước dữ liệu CSV">
          <div className="mvp-fields-header">
            <div>
              <h3>
                <Eye size={16} aria-hidden="true" /> Xem trước dữ liệu gốc
              </h3>
              <p className="helper-text">
                {previewData.data
                  ? `Đang xem trang ${number(previewPage)} · Tổng ${number(previewData.data.total)} bản ghi`
                  : 'Đang tải dữ liệu bản ghi…'}
              </p>
            </div>
          </div>
          <LoadState loading={previewData.loading} error={previewData.error} retry={previewData.reload} />
          {previewData.data && (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Bản ghi</th>
                      {previewData.data.header.map(name => (
                        <th key={name}>
                          <code>{name}</code>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.data.items.map(row => (
                      <tr key={row.row_number}>
                        <td>
                          <span className="row-number">{row.row_number}</span>
                        </td>
                        {row.values.map((value, idx) => (
                          <td key={idx}>
                            <CellValue value={value} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={previewPage} total={previewData.data.total} change={setPreviewPage} />
            </>
          )}
        </section>
      )}
    </div>
  )
}

function DescriptionEditor({
  datasetId,
  field,
  close,
  saved,
}: {
  datasetId: number
  field: CatalogEntry['columns'][number]
  close: () => void
  saved: () => void
}) {
  const [value, setValue] = useState(field.description ?? '')
  const [unit,setUnit]=useState(field.unit??'')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const guard = useFormGuard(value !== (field.description ?? '')||unit!==(field.unit??''), busy, close)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await businessFetch(
        `/api/datasets/${datasetId}/columns/${field.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ description: value,unit:unit.trim()||null }),
        },
        async r => {
          const d = await r.json()
          if (!r.ok) throw Error(d.error?.message ?? 'Không lưu được mô tả.')
        },
      )
      guard.markSaved()
      close()
      saved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được mô tả.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={'Sửa mô tả trường ' + field.name} onClose={guard.close} busy={busy}>
      <form onSubmit={save} className="form-stack">
        {error && <Notice kind="error">{error}</Notice>}
        <Field label="Mô tả trường">
          <textarea rows={4} value={value} onChange={e => setValue(e.target.value)} />
        </Field>
        <Field label="Đơn vị cố định (nếu phù hợp)"><input maxLength={100} value={unit} onChange={e=>setUnit(e.target.value)}/></Field><p className="helper-text">Nếu mỗi bản ghi có đơn vị khác nhau, dùng cột don_vi_tinh trong CSV; không đặt đơn vị cố định chung.</p>
        <div className="dialog-footer">
          <Button onClick={guard.close}>Hủy</Button>
          <Button type="submit" tone="primary" disabled={busy}>
            Lưu mô tả
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
