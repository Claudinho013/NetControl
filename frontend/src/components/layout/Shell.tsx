import { useEffect, useRef, useState } from 'react'
import {
  ChevronRight,
  Clock3,
  Menu,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { fetchHealth } from '@/services/health'
import { BrandIcon, groups, modules } from '@/app/navigation'
import { IconButton } from '@/components/ui/controls'
import { StatusBadge } from '@/components/ui/display'

import { AccountMenu } from './AccountMenu'

function useHealth() {
  return useQuery({
    queryKey: ['api', 'health'],
    queryFn: ({ signal }) => fetchHealth(signal),
    refetchInterval: 15000,
  })
}
export function Shell() {
  const [compact, setCompact] = useState(false)
  const mobile = useRef<HTMLDialogElement>(null)
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const detail = /^\/devices\/[^/]+\/?$/.test(pathname)
  const current = modules.find(
    (m) =>
      m.to === pathname.replace(/\/$/, '') ||
      (m.to === '/' && pathname === '/') ||
      (detail && m.to === '/devices'),
  )
  const title =
    pathname === '/account'
      ? 'Account'
      : detail
        ? 'Device details'
        : (current?.title ?? 'Page not found')
  const health = useHealth()
  const previous = useRef(pathname)
  useEffect(() => {
    document.title = title + ' · NetControl'
    mobile.current?.close()
    if (previous.current !== pathname) {
      main.current?.focus()
      previous.current = pathname
    }
  }, [pathname, title])
  useEffect(() => {
    const media = matchMedia('(min-width: 901px)')
    const close = () => {
      if (media.matches) mobile.current?.close()
    }
    media.addEventListener('change', close)
    return () => media.removeEventListener('change', close)
  }, [])
  function sidebar(drawer: boolean) {
    return (
      <>
        <div className="brand-row">
          <Link
            className="brand"
            aria-label="NetControl overview"
            to="/"
            onClick={() => mobile.current?.close()}
          >
            <BrandIcon size={29} />
            <span>NetControl</span>
          </Link>
          {drawer && (
            <IconButton
              label="Close navigation"
              onClick={() => mobile.current?.close()}
            >
              <X size={18} />
            </IconButton>
          )}
        </div>
        <nav className="side-nav" aria-label="Primary">
          {groups.map((group) => (
            <div key={group}>
              <h2>{group}</h2>
              {modules
                .filter((m) => m.group === group)
                .map(({ to, title, icon: Icon }) => {
                  const label =
                    title +
                    (to === '/' || to === '/devices' || to === '/discovery'
                      ? ''
                      : ' — Coming Soon')
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      end={to === '/'}
                      aria-label={label}
                      title={label}
                      onClick={() => mobile.current?.close()}
                      className={({ isActive }) =>
                        'nav-item ' + (isActive ? 'active' : '')
                      }
                    >
                      <Icon size={17} />
                      <span>{title}</span>
                      {to !== '/' &&
                        to !== '/devices' &&
                        to !== '/discovery' && (
                          <Clock3
                            size={12}
                            className="soon-icon"
                            aria-hidden="true"
                          />
                        )}
                    </NavLink>
                  )
                })}
            </div>
          ))}
        </nav>
        <div className="side-footer">
          <div className="legend">
            <Clock3 size={13} />
            Coming Soon
          </div>
          <div className="local">
            <Monitor size={17} />
            <span>Local workspace</span>
          </div>
        </div>
      </>
    )
  }
  return (
    <div className={'shell ' + (compact ? 'compact' : '')}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside className="sidebar" id="desktop-nav">
        {sidebar(false)}
      </aside>
      <dialog
        className="drawer"
        ref={mobile}
        aria-label="Navigation"
        onClick={(e) => {
          if (
            e.target === mobile.current &&
            e.clientX > mobile.current.getBoundingClientRect().right
          )
            mobile.current.close()
        }}
      >
        {sidebar(true)}
      </dialog>
      <div className="workspace">
        <header className="topbar">
          <IconButton
            className="toggle desktop-toggle"
            label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!compact}
            aria-controls="desktop-nav"
            onClick={() => setCompact(!compact)}
          >
            {compact ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </IconButton>
          <IconButton
            className="toggle mobile-toggle"
            label="Open navigation"
            aria-haspopup="dialog"
            onClick={() => mobile.current?.showModal()}
          >
            <Menu size={19} />
          </IconButton>
          <nav className="crumb" aria-label="Breadcrumb">
            <span>{current?.group ?? 'Workspace'}</span>
            <ChevronRight size={13} />
            {detail && (
              <>
                <Link to="/devices">Devices</Link>
                <ChevronRight size={13} />
              </>
            )}
            <strong aria-current="page">{title}</strong>
          </nav>
          <div className="api-pill">
            <StatusBadge
              status={
                health.isPending
                  ? 'unknown'
                  : health.isSuccess
                    ? 'online'
                    : 'offline'
              }
            >
              {health.isPending
                ? 'Checking API'
                : health.isSuccess
                  ? 'API online'
                  : 'API offline'}
            </StatusBadge>
          </div>
          <AccountMenu key={pathname} />
        </header>
        <main ref={main} id="main" tabIndex={-1}>
          <Outlet context={health} />
        </main>
      </div>
    </div>
  )
}
