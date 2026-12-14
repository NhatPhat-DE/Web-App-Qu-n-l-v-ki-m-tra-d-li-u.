import { useMemo, useRef, useState } from 'react'
import { Building2, Pencil, Plus, Power, RefreshCw, Search, Store } from 'lucide-react'
import { businessFetch } from '../api/business'
import { request } from './api'
import { confirmAction } from './confirmationState'
import { Badge, Button, Dialog, Empty, Field, LoadState, Notice, PageTitle, date, number, useFormGuard, useLoad } from './ui'

interface BrandRow {
  id: number
  code: string
  name: string
  is_active: boolean
}

interface StoreRow {
  store_id: number
  store_code: string
  store_name: string
  store_active: boolean
  brand_id: number
  brand_code: string
  brand_name: string
  brand_active: boolean
}

interface SupplierHistoryItem {
  id: number
  brand_id?: number | null
  store_id?: number | null
  batch_id?: number | null
  actor_id?: number | null
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  created_at: string
}

async function writeJson(url: string, body: unknown, method: 'POST' | 'PATCH') {
  return businessFetch(
    url,
    { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    async r => {
      const data = await r.json().catch(() => null)
      if (!r.ok) throw Error(data?.error?.message ?? data?.detail?.message ?? 'Không lưu được dữ liệu.')
      return data
    },
  )
}

export default function BranchesPage() {
  const load = useLoad(signal => request<{ brands: BrandRow[]; stores: StoreRow[] }>('/api/suppliers', signal), [])
  const history = useLoad(
    signal => request<SupplierHistoryItem[]>('/api/suppliers/history', signal).catch(() => []),
    [],
  )
  const [query, setQuery] = useState('')
  const [brandFilter, setBrandFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'inactive'>('')
  const [creatingBrand, setCreatingBrand] = useState(false)
  const [editingBrand, setEditingBrand] = useState<BrandRow | null>(null)
  const [creatingStore, setCreatingStore] = useState(false)
  const [editingStore, setEditingStore] = useState<StoreRow | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const brands = load.data?.brands ?? []
  const stores = load.data?.stores ?? []
  const activeBrands = brands.filter(b => b.is_active)
  const activeStores = stores.filter(s => s.store_active && s.brand_active).length

  const storeCountByBrand = useMemo(() => {
    const map = new Map<number, number>()
    for (const s of stores) map.set(s.brand_id, (map.get(s.brand_id) ?? 0) + 1)
    return map
  }, [stores])

  const filteredStores = useMemo(() => {
    const qNorm = query.trim().toLocaleLowerCase('vi')
    return stores.filter(s => {
      if (brandFilter && String(s.brand_id) !== brandFilter) return false
      if (statusFilter === 'active' && !s.store_active) return false
      if (statusFilter === 'inactive' && s.store_active) return false
      if (qNorm && !`${s.store_code} ${s.store_name} ${s.brand_name}`.toLocaleLowerCase('vi').includes(qNorm)) return false
      return true
    })
  }, [stores, query, brandFilter, statusFilter])

  function reloadAll() {
    load.reload()
    history.reload()
  }

  async function toggleBrandStatus(brand: BrandRow) {
    if (busyKey !== null) return
    const nextActive = !brand.is_active
    if (!nextActive) {
      const ok = await confirmAction({
        title: `Ngưng hoạt động thương hiệu ${brand.name}?`,
        message: 'Các chi nhánh thuộc thương hiệu ngưng hoạt động sẽ không thể chọn khi tạo đợt dữ liệu mới. Dữ liệu lịch sử vẫn được giữ nguyên.',
        confirmLabel: 'Ngưng hoạt động',
        cancelLabel: 'Hủy',
      })
      if (!ok) return
    }
    setBusyKey(`brand:${brand.id}`)
    setFeedback(null)
    try {
      await writeJson(`/api/suppliers/brands/${brand.id}`, { is_active: nextActive }, 'PATCH')
      setFeedback({
        kind: 'success',
        text: nextActive
          ? `Đã kích hoạt lại thương hiệu ${brand.name}.`
          : `Đã chuyển thương hiệu ${brand.name} sang ngưng hoạt động.`,
      })
      reloadAll()
    } catch (cause) {
      setFeedback({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái thương hiệu.',
      })
    } finally {
      setBusyKey(null)
    }
  }

  async function toggleStoreStatus(store: StoreRow) {
    if (busyKey !== null) return
    const nextActive = !store.store_active
    if (!nextActive) {
      const ok = await confirmAction({
        title: `Ngưng hoạt động chi nhánh ${store.store_name}?`,
        message: 'Chi nhánh ngưng hoạt động sẽ không thể chọn khi tạo đợt dữ liệu mới. Các đợt lịch sử vẫn được giữ nguyên.',
        confirmLabel: 'Ngưng hoạt động',
        cancelLabel: 'Hủy',
      })
      if (!ok) return
    }
    setBusyKey(`store:${store.store_id}`)
    setFeedback(null)
    try {
      await writeJson(`/api/suppliers/stores/${store.store_id}`, { is_active: nextActive }, 'PATCH')
      setFeedback({
        kind: 'success',
        text: nextActive
          ? `Đã kích hoạt lại chi nhánh ${store.store_name}.`
          : `Đã chuyển chi nhánh ${store.store_name} sang ngưng hoạt động.`,
      })
      reloadAll()
    } catch (cause) {
      setFeedback({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái chi nhánh.',
      })
    } finally {
      setBusyKey(null)
    }
  }

  const sourceHistory = (history.data ?? []).filter(h => h.brand_id || h.store_id).slice(0, 15)

  return (
    <>
      <PageTitle
        eyebrow="QUẢN TRỊ NGUỒN DỮ LIỆU"
        title="Thương hiệu và Chi nhánh"
        description="Quản lý danh mục thương hiệu chuỗi F&B và các chi nhánh cung cấp tệp CSV."
        action={
          <div className="button-row">
            <Button tone="secondary" onClick={() => setCreatingBrand(true)}>
              <Plus size={16} />
              Thêm thương hiệu
            </Button>
            <Button tone="primary" onClick={() => setCreatingStore(true)}>
              <Plus size={16} />
              Thêm chi nhánh
            </Button>
          </div>
        }
      />

      {feedback && <Notice kind={feedback.kind}>{feedback.text}</Notice>}
      <LoadState loading={load.loading} error={load.error} retry={load.reload} />

      {load.data && (
        <>
          {/* Khu vực 1: Danh mục Thương hiệu */}
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  <Store size={17} aria-hidden="true" /> Thương hiệu ({number(brands.length)})
                </h2>
                <p>
                  Đang hoạt động: <strong>{number(activeBrands.length)}</strong> · Ngưng hoạt động:{' '}
                  <strong>{number(brands.length - activeBrands.length)}</strong>
                </p>
              </div>
            </div>
            {!brands.length ? (
              <Empty
                title="Chưa có thương hiệu"
                text="Thêm thương hiệu trước khi phân nhóm các chi nhánh cung cấp CSV."
                action={<Button onClick={() => setCreatingBrand(true)}>Thêm thương hiệu</Button>}
              />
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Mã thương hiệu</th>
                      <th>Tên thương hiệu</th>
                      <th>Số chi nhánh</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {brands.map(b => (
                      <tr key={b.id}>
                        <td>
                          <code>{b.code}</code>
                        </td>
                        <td>
                          <strong>{b.name}</strong>
                        </td>
                        <td>{number(storeCountByBrand.get(b.id) ?? 0)} chi nhánh</td>
                        <td>
                          <span className={`mvp-status-pill mvp-status-pill-${b.is_active ? 'success' : 'neutral'}`}>
                            <span className="mvp-status-dot" aria-hidden="true" />
                            {b.is_active ? 'Hoạt động' : 'Ngưng hoạt động'}
                          </span>
                        </td>
                        <td>
                          <div className="button-row">
                            <Button
                              tone="ghost"
                              disabled={busyKey === `brand:${b.id}`}
                              onClick={() => setEditingBrand(b)}
                            >
                              <Pencil size={15} />
                              Sửa tên
                            </Button>
                            <Button
                              tone="ghost"
                              disabled={busyKey === `brand:${b.id}`}
                              onClick={() => void toggleBrandStatus(b)}
                            >
                              <Power size={15} />
                              {b.is_active ? 'Ngưng hoạt động' : 'Kích hoạt lại'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Khu vực 2: Danh sách Chi nhánh */}
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>
                  <Building2 size={17} aria-hidden="true" /> Danh sách chi nhánh ({number(stores.length)})
                </h2>
                <p>
                  Sẵn sàng tiếp nhận: <strong>{number(activeStores)}</strong> · Ngưng hoạt động:{' '}
                  <strong>{number(stores.length - activeStores)}</strong>
                </p>
              </div>
              <span className="mvp-filter-count">
                Hiển thị {number(filteredStores.length)} / {number(stores.length)} chi nhánh
              </span>
            </div>

            <div className="filter-bar mvp-catalog-filters">
              <Field label="Tìm chi nhánh">
                <div className="search-input">
                  <Search size={16} />
                  <input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Tìm theo mã, tên chi nhánh hoặc thương hiệu…"
                  />
                </div>
              </Field>
              <Field label="Thương hiệu">
                <select value={brandFilter} onChange={e => setBrandFilter(e.target.value)}>
                  <option value="">Tất cả thương hiệu</option>
                  {brands.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Trạng thái">
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as '' | 'active' | 'inactive')}>
                  <option value="">Tất cả trạng thái</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="inactive">Ngưng hoạt động</option>
                </select>
              </Field>
              {(query || brandFilter || statusFilter) && (
                <Button
                  tone="ghost"
                  onClick={() => {
                    setQuery('')
                    setBrandFilter('')
                    setStatusFilter('')
                  }}
                >
                  <RefreshCw size={15} />
                  Xóa bộ lọc
                </Button>
              )}
            </div>

            {!filteredStores.length ? (
              <Empty
                title={stores.length ? 'Không tìm thấy chi nhánh phù hợp' : 'Chưa có chi nhánh'}
                text={stores.length ? 'Thử từ khóa khác hoặc xóa bộ lọc.' : 'Thêm chi nhánh đầu tiên để bắt đầu tiếp nhận CSV.'}
              />
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Mã chi nhánh</th>
                      <th>Tên chi nhánh</th>
                      <th>Thương hiệu</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStores.map(s => (
                      <tr key={s.store_id}>
                        <td>
                          <code>{s.store_code}</code>
                        </td>
                        <td>
                          <strong>{s.store_name}</strong>
                        </td>
                        <td>
                          <Badge tone="neutral">{s.brand_name}</Badge>
                        </td>
                        <td>
                          <span className={`mvp-status-pill mvp-status-pill-${s.store_active && s.brand_active ? 'success' : 'neutral'}`}>
                            <span className="mvp-status-dot" aria-hidden="true" />
                            {!s.brand_active ? 'Thương hiệu tạm ngưng' : s.store_active ? 'Hoạt động' : 'Ngưng hoạt động'}
                          </span>
                        </td>
                        <td>
                          <div className="button-row">
                            <Button
                              tone="ghost"
                              disabled={busyKey === `store:${s.store_id}`}
                              onClick={() => setEditingStore(s)}
                            >
                              <Pencil size={15} />
                              Sửa tên
                            </Button>
                            <Button
                              tone="ghost"
                              disabled={busyKey === `store:${s.store_id}`}
                              onClick={() => void toggleStoreStatus(s)}
                            >
                              <Power size={15} />
                              {s.store_active ? 'Ngưng hoạt động' : 'Kích hoạt lại'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {sourceHistory.length > 0 && (
        <details className="panel result-disclosure">
          <summary>Lịch sử cập nhật thương hiệu & chi nhánh gần đây ({number(sourceHistory.length)})</summary>
          <div className="table-scroll mvp-branch-history-wrap">
            <table>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Loại nguồn</th>
                  <th>Mã đối tượng</th>
                  <th>Giá trị sau cập nhật</th>
                </tr>
              </thead>
              <tbody>
                {sourceHistory.map(h => (
                  <tr key={h.id}>
                    <td>
                      <time dateTime={h.created_at}>{date(h.created_at)}</time>
                    </td>
                    <td>{h.brand_id ? 'Thương hiệu' : 'Chi nhánh'}</td>
                    <td>#{h.brand_id ?? h.store_id}</td>
                    <td className="wrap-cell">
                      <code>{JSON.stringify(h.after ?? {})}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {creatingBrand && (
        <BrandDialog
          close={() => setCreatingBrand(false)}
          saved={() => {
            setFeedback({ kind: 'success', text: 'Đã thêm thương hiệu mới.' })
            reloadAll()
          }}
        />
      )}
      {editingBrand && (
        <BrandDialog
          initial={editingBrand}
          close={() => setEditingBrand(null)}
          saved={() => {
            setFeedback({ kind: 'success', text: 'Đã cập nhật tên thương hiệu.' })
            reloadAll()
          }}
        />
      )}
      {creatingStore && (
        <StoreDialog
          brands={activeBrands}
          close={() => setCreatingStore(false)}
          saved={() => {
            setFeedback({ kind: 'success', text: 'Đã thêm chi nhánh mới.' })
            reloadAll()
          }}
        />
      )}
      {editingStore && (
        <StoreDialog
          brands={activeBrands}
          initial={editingStore}
          close={() => setEditingStore(null)}
          saved={() => {
            setFeedback({ kind: 'success', text: 'Đã cập nhật tên chi nhánh.' })
            reloadAll()
          }}
        />
      )}
    </>
  )
}

function BrandDialog({
  initial,
  close,
  saved,
}: {
  initial?: BrandRow
  close: () => void
  saved: () => void
}) {
  const [code, setCode] = useState(initial?.code ?? '')
  const [name, setName] = useState(initial?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const dirty = initial ? name !== initial.name : !!(code || name)
  const guard = useFormGuard(dirty, busy, close)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (initial) {
        await writeJson(`/api/suppliers/brands/${initial.id}`, { name: name.trim() }, 'PATCH')
      } else {
        await writeJson('/api/suppliers/brands', { code: code.trim(), name: name.trim(), is_active: true }, 'POST')
      }
      guard.markSaved()
      close()
      saved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa lưu được thương hiệu.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog title={initial ? `Sửa thương hiệu ${initial.code}` : 'Thêm thương hiệu'} onClose={guard.close} busy={busy}>
      <form className="form-stack" onSubmit={save}>
        {error && <Notice kind="error">{error}</Notice>}
        <fieldset className="form-stack" disabled={busy}>
          {!initial && (
            <Field label="Mã thương hiệu" required hint="1–50 ký tự chữ Latin, số, gạch dưới hoặc gạch nối (VD: FNB_MAIN).">
              <input required maxLength={50} value={code} onChange={e => setCode(e.target.value)} placeholder="VD: FNB_MAIN" />
            </Field>
          )}
          <Field label="Tên thương hiệu" required>
            <input required maxLength={200} value={name} onChange={e => setName(e.target.value)} placeholder="VD: Chuỗi Cà Phê & Trà F&B" />
          </Field>
          <div className="dialog-footer">
            <Button onClick={guard.close}>Hủy</Button>
            <Button tone="primary" type="submit" disabled={busy || !name.trim() || (!initial && !code.trim())}>
              {initial ? 'Lưu thay đổi' : 'Lưu thương hiệu'}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  )
}

function StoreDialog({
  brands,
  initial,
  close,
  saved,
}: {
  brands: BrandRow[]
  initial?: StoreRow
  close: () => void
  saved: () => void
}) {
  const [brandId, setBrandId] = useState(String(initial?.brand_id ?? brands[0]?.id ?? ''))
  const [code, setCode] = useState(initial?.store_code ?? '')
  const [name, setName] = useState(initial?.store_name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const dirty = initial ? name !== initial.store_name : !!(code || name)
  const guard = useFormGuard(dirty, busy, close)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (initial) {
        await writeJson(`/api/suppliers/stores/${initial.store_id}`, { name: name.trim() }, 'PATCH')
      } else if (brandId) {
        await writeJson(
          '/api/suppliers/stores',
          { brand_id: Number(brandId), code: code.trim(), name: name.trim(), is_active: true },
          'POST',
        )
      } else {
        await writeJson('/api/branches', { code: code.trim(), name: name.trim() }, 'POST')
      }
      guard.markSaved()
      close()
      saved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa lưu được chi nhánh.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog title={initial ? `Sửa chi nhánh ${initial.store_code}` : 'Thêm chi nhánh'} onClose={guard.close} busy={busy}>
      <form className="form-stack" onSubmit={save}>
        {error && <Notice kind="error">{error}</Notice>}
        <fieldset className="form-stack" disabled={busy}>
          {!initial && brands.length > 0 && (
            <Field label="Thương hiệu trực thuộc" required>
              <select required value={brandId} onChange={e => setBrandId(e.target.value)}>
                {brands.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!initial && (
            <Field label="Mã chi nhánh" required>
              <input required maxLength={50} value={code} onChange={e => setCode(e.target.value)} placeholder="VD: CN_HN01" />
            </Field>
          )}
          <Field label="Tên chi nhánh" required>
            <input required maxLength={200} value={name} onChange={e => setName(e.target.value)} placeholder="VD: Chi nhánh Hà Nội 1" />
          </Field>
          <div className="dialog-footer">
            <Button onClick={guard.close}>Hủy</Button>
            <Button tone="primary" type="submit" disabled={busy || !name.trim() || (!initial && !code.trim())}>
              {initial ? 'Lưu thay đổi' : 'Lưu chi nhánh'}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  )
}
