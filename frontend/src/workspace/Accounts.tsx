import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Eye, EyeOff, KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react'
import { createUser, fetchUsers, patchUser, roleLabel, userChanges, validateCreate } from '../api/admin'
import type { AdminUser, UserRole } from '../api/admin'
import type { AuthUser } from '../api/auth'
import { Badge, Button, Dialog, Empty, Field, LoadState, Notice, PageTitle, Pager, date, number, useFormGuard, useLoad } from './ui'

const roleDescriptions: Record<UserRole, string> = {
  admin: 'Toàn quyền hệ thống: quản lý tài khoản, chi nhánh, bộ dữ liệu, quy tắc, kiểm tra và xác minh đóng lỗi.',
  data_steward: 'Quản lý chi nhánh, bộ dữ liệu, đợt, quy tắc kiểm tra và xác minh đóng/trả lỗi.',
  data_owner: 'Nộp CSV, chạy kiểm tra và nhận/báo sửa lỗi trên các bộ dữ liệu được giao làm Owner.',
  viewer: 'Chỉ xem tổng quan, danh mục, kết quả kiểm tra và tải báo cáo; không chỉnh sửa dữ liệu.',
  data_manager: 'Chỉ xem màn hình Tổng quan tổng hợp chất lượng dữ liệu cấp quản lý.',
}

const roleTone: Record<UserRole, string> = {
  admin: 'admin',
  data_steward: 'steward',
  data_owner: 'owner',
  viewer: 'viewer',
  data_manager: 'manager',
}

function generateStrongPassword(length = 16) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*'
  const buf = new Uint32Array(length)
  crypto.getRandomValues(buf)
  return Array.from(buf, n => chars[n % chars.length]).join('')
}

function passwordScore(pw: string): { label: string; tone: 'bad' | 'warn' | 'good'; pct: number } {
  if (!pw) return { label: 'Chưa nhập', tone: 'bad', pct: 0 }
  let score = 0
  if (pw.length >= 12) score += 2
  else if (pw.length >= 8) score += 1
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1
  if (/[0-9]/.test(pw)) score += 1
  if (/[^A-Za-z0-9]/.test(pw)) score += 1
  if (pw.length < 12) return { label: `Thiếu độ dài (${pw.length}/12 ký tự)`, tone: 'bad', pct: Math.min(45, Math.round((pw.length / 12) * 45)) }
  if (score <= 3) return { label: 'Trung bình · Đạt tối thiểu', tone: 'warn', pct: 70 }
  return { label: 'Mạnh', tone: 'good', pct: 100 }
}

export default function Accounts({ user }: { user: AuthUser }) {
  if (user.role !== 'admin') {
    return (
      <Notice kind="error">
        Bạn không đủ quyền quản lý tài khoản. Chỉ quản trị viên được truy cập chức năng này.{' '}
        <a href="#/dashboard">Về tổng quan</a>
      </Notice>
    )
  }
  return <AccountList user={user} />
}

function AccountList({ user }: { user: AuthUser }) {
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState<AdminUser | 'create' | null>(null)
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const q = search.trim().toLocaleLowerCase('vi')
  const hasFilter = !!q || !!roleFilter || !!statusFilter

  const list = useLoad(
    async signal => {
      const first = await fetchUsers(1, signal)
      const items = [...first.items]
      const totalPages = Math.ceil(first.total / (first.page_size || 20))
      for (let p = 2; p <= totalPages; p++) {
        const next = await fetchUsers(p, signal)
        items.push(...next.items)
      }
      return { items, total: first.total, page: 1, page_size: first.page_size || 20 }
    },
    [],
  )

  const items = list.data?.items ?? []

  const summary = useMemo(() => {
    const active = items.filter(i => i.is_active).length
    const byRole: Record<UserRole, number> = {
      admin: 0,
      data_steward: 0,
      data_owner: 0,
      viewer: 0,
      data_manager: 0,
    }
    for (const item of items) {
      if (item.role in byRole) byRole[item.role] += 1
    }
    return { total: items.length, active, inactive: items.length - active, byRole }
  }, [items])

  const filtered = items.filter(
    item =>
      (!q || item.username.toLocaleLowerCase('vi').includes(q)) &&
      (!roleFilter || item.role === roleFilter) &&
      (!statusFilter || (statusFilter === 'active' ? item.is_active : !item.is_active)),
  )
  const pageSize = 20
  const effectiveTotal = filtered.length
  const maxPage = Math.max(1, Math.ceil(effectiveTotal / pageSize))
  const safePage = Math.min(page, maxPage)
  const displayed = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  function resetFilters() {
    setSearch('')
    setRoleFilter('')
    setStatusFilter('')
    setPage(1)
  }

  return (
    <>
      <PageTitle
        eyebrow="QUẢN TRỊ HỆ THỐNG"
        title="Quản lý tài khoản"
        description="Cấp tài khoản, phân vai trò và kiểm soát trạng thái truy cập hệ thống."
        action={
          <Button tone="primary" onClick={() => setDialog('create')}>
            <Plus size={17} />
            Tạo tài khoản
          </Button>
        }
      />

      {message && <Notice kind="success">{message}</Notice>}
      <Notice>
        Thay đổi vai trò hoặc vô hiệu hóa tài khoản sẽ thu hồi các phiên đăng nhập hiện có của tài khoản đó. Không thể tự hạ quyền hoặc tự vô hiệu hóa.
      </Notice>

      {list.data && (
        <section className="panel mvp-account-summary" aria-label="Tổng hợp tài khoản">
          <div className="mvp-account-kpis">
            <button
              type="button"
              className={`mvp-account-stat ${!statusFilter && !roleFilter ? 'is-active' : ''}`}
              onClick={resetFilters}
            >
              <small>Tổng tài khoản</small>
              <strong>{number(summary.total)}</strong>
            </button>
            <button
              type="button"
              className={`mvp-account-stat ${statusFilter === 'active' ? 'is-active' : ''}`}
              onClick={() => {
                setStatusFilter(prev => (prev === 'active' ? '' : 'active'))
                setPage(1)
              }}
            >
              <small>Đang hoạt động</small>
              <strong className="is-good">{number(summary.active)}</strong>
            </button>
            <button
              type="button"
              className={`mvp-account-stat ${statusFilter === 'inactive' ? 'is-active' : ''}`}
              onClick={() => {
                setStatusFilter(prev => (prev === 'inactive' ? '' : 'inactive'))
                setPage(1)
              }}
            >
              <small>Đã vô hiệu hóa</small>
              <strong className="is-muted">{number(summary.inactive)}</strong>
            </button>
          </div>
          <div className="mvp-role-chips" aria-label="Lọc nhanh theo vai trò">
            {(Object.keys(summary.byRole) as UserRole[]).map(r => (
              <button
                key={r}
                type="button"
                className={`mvp-role-chip mvp-role-pill-${roleTone[r]} ${roleFilter === r ? 'is-active' : ''}`}
                aria-pressed={roleFilter === r}
                onClick={() => {
                  setRoleFilter(prev => (prev === r ? '' : r))
                  setPage(1)
                }}
              >
                <span>{roleLabel(r)}</span>
                <strong>{number(summary.byRole[r])}</strong>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-heading">
          <h2>
            <Users size={18} />
            Danh sách tài khoản
          </h2>
          {list.data && (
            <span className="mvp-filter-count">
              Hiển thị {number(displayed.length)} / {number(effectiveTotal)} tài khoản
            </span>
          )}
        </div>
        <div className="filter-bar mvp-catalog-filters">
          <Field label="Tìm tài khoản">
            <div className="search-input">
              <Search size={17} />
              <input
                type="search"
                value={search}
                onChange={e => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Tìm theo tên đăng nhập…"
              />
            </div>
          </Field>
          <Field label="Vai trò">
            <select
              value={roleFilter}
              onChange={e => {
                setRoleFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="">Tất cả vai trò</option>
              <option value="admin">Quản trị viên</option>
              <option value="data_steward">Người phụ trách dữ liệu</option>
              <option value="data_owner">Data Owner</option>
              <option value="viewer">Viewer · chỉ xem</option>
              <option value="data_manager">Data Manager · chỉ tổng hợp</option>
            </select>
          </Field>
          <Field label="Trạng thái">
            <select
              value={statusFilter}
              onChange={e => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="inactive">Đã vô hiệu hóa</option>
            </select>
          </Field>
          {hasFilter && (
            <Button tone="ghost" onClick={resetFilters}>
              <RefreshCw size={15} />
              Xóa bộ lọc
            </Button>
          )}
        </div>
        <LoadState loading={list.loading} error={list.error} retry={list.reload} />
        {list.data &&
          (displayed.length ? (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Tên đăng nhập</th>
                      <th>Vai trò</th>
                      <th>Trạng thái</th>
                      <th>Ngày tạo</th>
                      <th>Cập nhật</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayed.map(item => (
                      <tr key={item.id}>
                        <td>
                          <div className="mvp-user-cell">
                            <span className={`mvp-account-avatar mvp-role-pill-${roleTone[item.role]}`} aria-hidden="true">
                              {(item.username[0] ?? 'U').toUpperCase()}
                            </span>
                            <div>
                              <strong>{item.username}</strong>
                              {item.id === user.id && <small>Tài khoản của bạn</small>}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`mvp-role-badge mvp-role-pill-${roleTone[item.role]}`}>
                            {roleLabel(item.role)}
                          </span>
                        </td>
                        <td>
                          <Badge tone={item.is_active ? 'success' : 'neutral'}>
                            {item.is_active ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}
                          </Badge>
                        </td>
                        <td>{date(item.created_at)}</td>
                        <td>{date(item.updated_at)}</td>
                        <td>
                          <Button
                            tone="ghost"
                            disabled={item.id === user.id}
                            title={item.id === user.id ? 'Không thể tự đổi vai trò hoặc trạng thái.' : undefined}
                            aria-label={`Sửa tài khoản ${item.username}`}
                            onClick={() => setDialog(item)}
                          >
                            <Pencil size={16} />
                            Chỉnh sửa
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={safePage} total={effectiveTotal} size={pageSize} change={setPage} />
            </>
          ) : (
            <Empty
              text={hasFilter ? 'Không có tài khoản khớp điều kiện lọc.' : 'Không có tài khoản trong trang này.'}
              action={
                hasFilter ? (
                  <Button onClick={resetFilters}>Xóa bộ lọc</Button>
                ) : (
                  page > 1 && <Button onClick={() => setPage(1)}>Về trang đầu</Button>
                )
              }
            />
          ))}
      </section>
      {dialog && (
        <AccountDialog
          item={dialog === 'create' ? undefined : dialog}
          close={() => setDialog(null)}
          saved={() => {
            setDialog(null)
            setMessage(
              dialog === 'create'
                ? 'Đã tạo tài khoản.'
                : 'Đã cập nhật tài khoản. Các phiên bị ảnh hưởng đã được thu hồi.',
            )
            list.reload()
          }}
        />
      )}
    </>
  )
}

function AccountDialog({ item, close, saved }: { item?: AdminUser; close: () => void; saved: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [role, setRole] = useState<UserRole>(item?.role ?? 'data_steward')
  const [active, setActive] = useState(item?.is_active ?? true)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState<Record<string, string>>({})
  const controller = useRef<AbortController | null>(null)
  const lock = useRef(false)
  useEffect(() => () => controller.current?.abort(), [])

  const changes = item ? userChanges(item, role, active) : {}
  const dirty = item ? Object.keys(changes).length > 0 : !!username || !!password || !!confirmation || role !== 'data_steward'
  const guard = useFormGuard(dirty, busy, close)
  const pwStrength = passwordScore(password)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (lock.current) return
    setError('')
    setFieldError({})
    if (!item) {
      const failure = validateCreate({ username, password, role }, confirmation)
      if (failure) {
        setFieldError({
          [failure.includes('Tên đăng nhập') ? 'username' : failure.includes('Xác nhận') ? 'confirmation' : 'password']: failure,
        })
        return
      }
    } else if (!dirty || !confirmed) {
      return
    }
    lock.current = true
    setBusy(true)
    const req = new AbortController()
    controller.current = req
    try {
      if (item) await patchUser(item.id, changes, req.signal)
      else await createUser({ username, password, role }, confirmation, req.signal)
      if (!req.signal.aborted) {
        guard.markSaved()
        setPassword('')
        setConfirmation('')
        saved()
      }
    } catch (cause) {
      if (!req.signal.aborted) {
        const msg = cause instanceof Error ? cause.message : 'Không thể lưu tài khoản.'
        setError(msg)
        if (msg.includes('Tên đăng nhập đã tồn tại')) setFieldError({ username: msg })
      }
    } finally {
      lock.current = false
      if (!req.signal.aborted) setBusy(false)
    }
  }

  return (
    <Dialog title={item ? `Chỉnh sửa: ${item.username}` : 'Tạo tài khoản'} onClose={guard.close} busy={busy}>
      <form onSubmit={save} className="form-stack">
        {error && <Notice kind="error">{error}</Notice>}
        <fieldset disabled={busy} className="form-stack">
          {!item && (
            <>
              <Field label="Tên đăng nhập" required hint="3–64 ký tự: chữ Latin, số, dấu chấm, gạch dưới hoặc gạch ngang.">
                <input
                  required
                  autoComplete="off"
                  value={username}
                  onChange={event => setUsername(event.target.value)}
                  aria-invalid={!!fieldError.username}
                />
                {fieldError.username && (
                  <small className="field-validation" role="alert">
                    {fieldError.username}
                  </small>
                )}
              </Field>
              <Field label="Mật khẩu" required hint="12–128 ký tự. Không tự bỏ khoảng trắng trong mật khẩu.">
                <div className="mvp-pw-row">
                  <div className="password-field mvp-pw-input-wrap">
                    <input
                      required
                      type={showPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={event => setPassword(event.target.value)}
                      aria-invalid={!!fieldError.password}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      onClick={() => setShowPw(v => !v)}
                    >
                      {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  <Button
                    tone="ghost"
                    title="Tạo ngẫu nhiên mật khẩu 16 ký tự an toàn"
                    onClick={() => {
                      const pw = generateStrongPassword(16)
                      setPassword(pw)
                      setConfirmation(pw)
                      setShowPw(true)
                    }}
                  >
                    <KeyRound size={15} />
                    Tạo mật khẩu
                  </Button>
                </div>
                {password && (
                  <div className="mvp-pw-strength">
                    <div className="mvp-pw-bar" aria-hidden="true">
                      <span className={`is-${pwStrength.tone}`} style={{ width: `${pwStrength.pct}%` }} />
                    </div>
                    <small className={`is-${pwStrength.tone}`}>{pwStrength.label}</small>
                  </div>
                )}
                {fieldError.password && (
                  <small className="field-validation" role="alert">
                    {fieldError.password}
                  </small>
                )}
              </Field>
              <Field label="Xác nhận mật khẩu" required>
                <input
                  required
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={event => setConfirmation(event.target.value)}
                  aria-invalid={!!fieldError.confirmation}
                />
                {confirmation && password && confirmation !== password && (
                  <small className="field-validation" role="alert">
                    Mật khẩu xác nhận chưa khớp.
                  </small>
                )}
                {fieldError.confirmation && (
                  <small className="field-validation" role="alert">
                    {fieldError.confirmation}
                  </small>
                )}
              </Field>
            </>
          )}
          <Field label="Vai trò">
            <select
              value={role}
              onChange={event => {
                setRole(event.target.value as UserRole)
                setConfirmed(false)
              }}
            >
              <option value="data_steward">Người phụ trách dữ liệu</option>
              <option value="data_owner">Data Owner</option>
              <option value="viewer">Viewer · chỉ xem</option>
              <option value="data_manager">Data Manager · chỉ tổng hợp</option>
              <option value="admin">Quản trị viên</option>
            </select>
          </Field>
          <div className="mvp-role-guide" role="note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{roleDescriptions[role]}</span>
          </div>
          {item && (
            <>
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={event => {
                    setActive(event.target.checked)
                    setConfirmed(false)
                  }}
                />
                Tài khoản đang hoạt động
              </label>
              <Notice kind="warning">
                Sau khi lưu, tài khoản này cần đăng nhập lại nếu vai trò hoặc trạng thái thay đổi.
                {!active && ' Tài khoản vô hiệu hóa sẽ không thể đăng nhập.'}
              </Notice>
              <label className="check-line">
                <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
                Tôi xác nhận thay đổi và thu hồi các phiên bị ảnh hưởng.
              </label>
            </>
          )}
          <div className="dialog-footer">
            <Button onClick={guard.close}>Hủy</Button>
            <Button tone="primary" type="submit" disabled={busy || (item ? !dirty || !confirmed : false)}>
              <Check size={17} />
              {busy ? 'Đang lưu…' : item ? 'Lưu thay đổi' : 'Xác nhận tạo'}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  )
}
