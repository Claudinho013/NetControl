import { useState } from 'react'
import {
  Activity,
  Cable,
  ChevronRight,
  Layers3,
  LayoutDashboard,
  Menu,
  Monitor,
  PanelLeftClose,
  Router,
  Settings2,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

const pages = [
  { to: '/', title: 'Dashboard', icon: LayoutDashboard },
  { to: '/devices', title: 'Dispositivos', icon: Router },
  { to: '/monitoring', title: 'Monitoramento', icon: Activity },
  { to: '/settings', title: 'Configurações', icon: Settings2 },
]

export function Shell() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const current = pages.find(
    (p) =>
      p.to === pathname || (p.to !== '/' && pathname.startsWith(p.to + '/')),
  )
  function group(start: number, end: number) {
    return pages.slice(start, end).map(({ to, title, icon: Icon }) => (
      <NavLink
        end={to === '/'}
        key={to}
        to={to}
        onClick={() => setOpen(false)}
        className={({ isActive }) =>
          isActive ? 'nav-item active' : 'nav-item'
        }
      >
        <Icon size={18} />
        {title}
      </NavLink>
    ))
  }
  return (
    <div
      className="shell"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
    >
      <a className="skip" href="#main">
        Ir para o conteúdo
      </a>
      {open && (
        <button
          className="scrim"
          aria-label="Fechar menu"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={'sidebar ' + (open ? 'opened' : '')} id="sidebar">
        <Link className="brand" to="/" onClick={() => setOpen(false)}>
          <span className="brand-icon">
            <Cable size={24} />
          </span>
          NetControl
        </Link>
        <button
          className="close-menu"
          onClick={() => setOpen(false)}
          aria-label="Fechar navegação"
        >
          <PanelLeftClose />
        </button>
        <nav aria-label="Principal">
          <h2>Workspace</h2>
          {group(0, 3)}
          <h2>Sistema</h2>
          {group(3, 4)}
        </nav>
        <div className="local">
          <Monitor size={17} />
          <div>
            Ambiente local<small>Loopback</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="menu-button"
            aria-label="Abrir navegação"
            aria-expanded={open}
            aria-controls="sidebar"
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </button>
          <Layers3 size={16} />
          <span>Workspace</span>
          <ChevronRight size={14} />
          <strong>{current?.title ?? 'Página não encontrada'}</strong>
        </header>
        <main id="main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
