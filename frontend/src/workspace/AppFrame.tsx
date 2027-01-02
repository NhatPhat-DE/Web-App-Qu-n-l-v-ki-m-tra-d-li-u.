import { roleLabel } from '../api/admin'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Building2, ChevronRight, Database, History, LayoutDashboard, ListChecks, LogOut, Menu, PanelLeftClose, PanelLeftOpen, TableProperties, Users, X } from 'lucide-react'
import type { AuthUser } from '../api/auth'
import Brand from './Brand'
import SidebarDataFlow from './SidebarDataFlow'
import { ThemeSwitcher } from './ThemeSwitcher'
import { Button, confirmLeave } from './ui'

type Props = { user: AuthUser; logoutBusy: boolean; onLogout: () => void; section: string; dataset?: { id: number; name: string }; children: ReactNode }
export default function AppFrame({ user, logoutBusy, onLogout, section, dataset, children }: Props) {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('dataguard-sidebar') === 'collapsed' } catch { return false } })
  const manage = user.role === 'admin' || user.role === 'data_steward'
  const hash = location.hash
  const home = !hash || /^#\/(dashboard|home)?$/.test(hash)
  const tab = new URLSearchParams(hash.split('?')[1]).get('tab')
  useEffect(() => {
    const close = () => setOpen(false)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('hashchange', close); window.addEventListener('keydown', key); window.addEventListener('resize', close)
    return () => { window.removeEventListener('hashchange', close); window.removeEventListener('keydown', key); window.removeEventListener('resize', close) }
  }, [])
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    const sidebar = document.getElementById('dg-sidebar')
    document.body.style.overflow = 'hidden'
    sidebar?.querySelector<HTMLElement>('a[href]')?.focus()
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = [...(sidebar?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)') ?? [])].filter(item => item.getClientRects().length > 0)
      const first = items[0], last = items.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    sidebar?.addEventListener('keydown', trap)
    return () => { document.body.style.overflow = overflow; sidebar?.removeEventListener('keydown', trap); previous?.focus() }
  }, [open])
  const nav = (href: string, label: string, Icon: typeof Database, active: boolean) => <a href={href} className={'dg-nav-link' + (active ? ' is-active' : '')} aria-current={active ? 'page' : undefined} aria-label={label} title={collapsed ? label : undefined}><Icon size={19} aria-hidden="true" /><span>{label}</span>{active && <span className="dg-nav-active-dot" />}</a>
  function toggle() { setCollapsed(v => { try { localStorage.setItem('dataguard-sidebar', v ? 'expanded' : 'collapsed') } catch { /* Keep the session preference. */ } return !v }) }
  return <div className={`workspace-app demo-shell mvp-shell dg-shell ${collapsed ? 'dg-collapsed' : ''}`}>
    <a className="dg-skip" href="#main" onClick={e => { e.preventDefault(); const main = document.getElementById('main'); main?.focus(); main?.scrollIntoView({ block: 'start' }) }}>Chuyển đến nội dung</a>
    {open && <button className="dg-nav-backdrop" aria-label="Đóng menu điều hướng" onClick={() => setOpen(false)} />}
    <aside id="dg-sidebar" className={'dg-sidebar' + (open ? ' is-open' : '')} aria-label="Điều hướng ứng dụng">
      <a href="#/dashboard" className="dg-brand-link" title="DataGuard SME · Tổng quan"><Brand /></a>
      <div className="dg-workspace-label"><span className="dg-workspace-symbol"><Building2 size={17} /></span><span>Không gian làm việc<small>Quản trị dữ liệu chuỗi F&B</small></span></div>
      <nav className="dg-navigation" aria-label="Menu chính">
        <span className="dg-nav-label">KHÔNG GIAN DỮ LIỆU</span>
        {nav('#/dashboard', 'Tổng quan', LayoutDashboard, home)}
        {nav('#/datasets', 'Bộ dữ liệu', Database, hash.startsWith('#/datasets'))}
        {dataset && <div className="dg-context-nav"><span className="dg-nav-label" title={dataset.name}>{dataset.name}</span>
          {nav(`#/datasets/${dataset.id}/batches`, 'Các đợt dữ liệu', TableProperties, !tab && !/batches\/\d/.test(hash) && !hash.includes('/runs/'))}
          {nav(`#/datasets/${dataset.id}/batches?tab=rules`, 'Mẫu quy tắc', ListChecks, tab === 'rules' && !/batches\/\d/.test(hash))}
          {nav(`#/datasets/${dataset.id}/batches?tab=fields`, 'Từ điển dữ liệu', TableProperties, tab === 'fields')}
        </div>}
        {manage && <><span className="dg-nav-label dg-nav-label-admin">QUẢN TRỊ</span>
          {nav('#/settings/branches', 'Thương hiệu & Chi nhánh', Building2, hash.includes('/settings/branches'))}
          {user.role === 'admin' && nav('#/settings/accounts', 'Tài khoản', Users, hash.includes('/settings/accounts') || hash.startsWith('#/accounts'))}
          {nav('#/settings/audit', 'Nhật ký hoạt động', History, hash.includes('/settings/audit'))}
        </>}
      </nav>
      <SidebarDataFlow />
      <div className="dg-sidebar-bottom">
        <div className="dg-sidebar-caption"><span className="dg-caption-line" />Dữ liệu rõ ràng.<br />Quyết định vững vàng.</div>
        <div className="dg-user"><span className="dg-avatar" aria-hidden="true">{(user.username?.[0] ?? 'U').toUpperCase()}</span><span className="dg-user-info"><strong title={user.username} tabIndex={0}>{user.username}</strong><small>{roleLabel(user.role)}</small></span><Button tone="ghost" aria-label="Đăng xuất" title="Đăng xuất" disabled={logoutBusy} onClick={async () => { if (await confirmLeave()) onLogout() }}><LogOut size={17} /></Button></div>
      </div>
    </aside>
    <div className="workspace-main dg-main" inert={open || undefined}>
      <header className="dg-topbar">
        <div className="dg-topbar-start"><Button className="dg-mobile-toggle" tone="ghost" aria-controls="dg-sidebar" aria-expanded={open} aria-label={open ? 'Đóng menu' : 'Mở menu'} onClick={() => setOpen(v => !v)}>{open ? <X size={20} /> : <Menu size={20} />}</Button><Button className="dg-collapse-toggle" tone="ghost" onClick={toggle} aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'} aria-expanded={!collapsed}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</Button>
        <nav className="dg-top-breadcrumb" aria-label="Vị trí hiện tại"><a href="#/dashboard">Không gian làm việc</a><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{section}</span></nav></div>
        <ThemeSwitcher />
      </header>
      {children}
    </div>
  </div>
}
