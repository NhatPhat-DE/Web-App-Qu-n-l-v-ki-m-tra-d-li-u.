import { useState } from 'react'
import { History, RefreshCw, Search } from 'lucide-react'
import { request } from './api'
import { Badge, Button, Empty, Field, LoadState, PageTitle, Pager, date, number, useDebounced, useLoad } from './ui'

interface AuditEntry {
  id: number
  user_id: number | null
  username: string | null
  action: string
  object_type: string
  object_id: number
  created_at: string
}

interface AuditPage {
  items: AuditEntry[]
  total: number
  page: number
  page_size: number
  actions: string[]
  object_types: string[]
}

const actionLabels: Record<string, string> = {
  CREATE: 'Tạo mới', UPDATE: 'Cập nhật', DELETE: 'Xóa',
  STATUS_CHANGE: 'Đổi trạng thái xử lý',
  ASSIGN_OWNER: 'Phân công người phụ trách báo cáo',
  TRANSFER_STEWARD: 'Chuyển giao Data Steward',
}

const objectTypeLabels: Record<string, string> = {
  data_issues: 'Hồ sơ lỗi',
  dataset_columns: 'Trường dữ liệu',
  quality_rules: 'Quy tắc kiểm tra',
  dataset: 'Bộ dữ liệu',
  datasets: 'Bộ dữ liệu',
  dataset_column: 'Trường dữ liệu',
  dataset_version: 'Phiên bản CSV',
  batch: 'Đợt dữ liệu',
  data_batch: 'Đợt dữ liệu',
  data_batches: 'Đợt tiếp nhận',
  rule: 'Quy tắc kiểm tra',
  quality_rule: 'Quy tắc kiểm tra',
  run: 'Lần kiểm tra',
  quality_run: 'Lần kiểm tra',
  issue: 'Xử lý lỗi',
  violation: 'Vi phạm',
  store: 'Chi nhánh',
  brand: 'Thương hiệu',
  user: 'Tài khoản',
}

function actionTone(action: string): 'success' | 'warning' | 'danger' | 'neutral' {
  const upper = action.toUpperCase()
  if (upper.includes('DELETE') || upper.includes('REMOVE') || upper.includes('DISABLE')) return 'danger'
  if (upper.includes('CREATE') || upper.includes('INSERT') || upper.includes('IMPORT') || upper.includes('UPLOAD')) return 'success'
  if (upper.includes('UPDATE') || upper.includes('PATCH') || upper.includes('EDIT') || upper.includes('CLAIM') || upper.includes('ASSIGN')) return 'warning'
  return 'neutral'
}

export default function AuditLogPage() {
  const [page, setPage] = useState(1)
  const [action, setAction] = useState('')
  const [objectType, setObjectType] = useState('')
  const [search, setSearch] = useState('')
  const q = useDebounced(search)

  const list = useLoad(
    signal => {
      const params = new URLSearchParams({ page: String(page), page_size: '25' })
      if (action) params.set('action', action)
      if (objectType) params.set('object_type', objectType)
      if (q.trim()) params.set('q', q.trim())
      return request<AuditPage>(`/api/audit-logs?${params}`, signal)
    },
    [page, action, objectType, q],
  )

  const hasFilter = !!(action || objectType || search.trim())
  function reset() {
    setAction('')
    setObjectType('')
    setSearch('')
    setPage(1)
  }

  return (
    <>
      <PageTitle
        eyebrow="QUẢN TRỊ HỆ THỐNG"
        title="Nhật ký hoạt động"
        description="Theo dõi lịch sử thao tác ghi dữ liệu, cấu hình quy tắc và xử lý lỗi trên hệ thống."
        action={
          <Button tone="ghost" disabled={list.loading} onClick={list.reload}>
            <RefreshCw size={16} />
            Làm mới
          </Button>
        }
      />

      <section className="panel">
        <div className="panel-heading">
          <h2>
            <History size={18} aria-hidden="true" /> Lịch sử kiểm toán
          </h2>
          {list.data && (
            <span className="mvp-filter-count">
              Tổng {number(list.data.total)} bản ghi nhật ký
            </span>
          )}
        </div>

        <div className="filter-bar mvp-catalog-filters">
          <Field label="Tìm nhanh">
            <div className="search-input">
              <Search size={16} />
              <input
                type="search"
                value={search}
                onChange={e => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Tìm người thực hiện, hành động…"
              />
            </div>
          </Field>
          <Field label="Hành động">
            <select
              value={action}
              onChange={e => {
                setAction(e.target.value)
                setPage(1)
              }}
            >
              <option value="">Tất cả hành động</option>
              {(list.data?.actions ?? []).map(a => (
                <option key={a} value={a}>
                  {actionLabels[a] ? `${actionLabels[a]} (${a})` : a}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Loại đối tượng">
            <select
              value={objectType}
              onChange={e => {
                setObjectType(e.target.value)
                setPage(1)
              }}
            >
              <option value="">Tất cả đối tượng</option>
              {(list.data?.object_types ?? []).map(t => (
                <option key={t} value={t}>
                  {objectTypeLabels[t] ? `${objectTypeLabels[t]} (${t})` : t}
                </option>
              ))}
            </select>
          </Field>
          {hasFilter && (
            <Button tone="ghost" onClick={reset}>
              <RefreshCw size={15} />
              Xóa bộ lọc
            </Button>
          )}
        </div>

        <LoadState loading={list.loading} error={list.error} retry={list.reload} />

        {list.data &&
          (list.data.items.length ? (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Người thực hiện</th>
                      <th>Hành động</th>
                      <th>Đối tượng</th>
                      <th>Mã đối tượng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map(item => (
                      <tr key={item.id}>
                        <td>
                          <time dateTime={item.created_at}>{date(item.created_at)}</time>
                        </td>
                        <td>
                          <strong>{item.username ?? (item.user_id ? `User #${item.user_id}` : 'Hệ thống')}</strong>
                        </td>
                        <td>
                          <Badge tone={actionTone(item.action)}><span title={item.action}>{actionLabels[item.action] ?? item.action}</span></Badge>
                        </td>
                        <td><span title={item.object_type}>{objectTypeLabels[item.object_type] ?? item.object_type}</span></td>
                        <td>
                          <code>#{item.object_id}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={page} total={list.data.total} size={25} change={setPage} />
            </>
          ) : (
            <Empty
              title={hasFilter ? 'Không có bản ghi nhật ký phù hợp' : 'Chưa có nhật ký hoạt động'}
              text={
                hasFilter
                  ? 'Thử thay đổi từ khóa hoặc xóa bộ lọc đang chọn.'
                  : 'Các thao tác tạo/sửa/xóa bộ dữ liệu, quy tắc và xử lý lỗi sẽ được ghi nhận tự động tại đây.'
              }
              action={hasFilter ? <Button onClick={reset}>Xóa bộ lọc</Button> : undefined}
            />
          ))}
      </section>
    </>
  )
}
