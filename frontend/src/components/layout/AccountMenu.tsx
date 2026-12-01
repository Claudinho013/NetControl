import { useEffect, useRef, useState } from 'react'
import { ChevronDown, LogOut, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSession } from '@/features/auth/session'

export function AccountMenu() {
  const { user, logout } = useSession()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLAnchorElement>(null)
  const last = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    first.current?.focus()
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  return (
    <div
      className="nc-account"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false)
          trigger.current?.focus()
        } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault()
          if (!open) setOpen(true)
          else if (
            e.key === 'Home' ||
            (e.key !== 'End' && document.activeElement === last.current)
          )
            first.current?.focus()
          else last.current?.focus()
        }
      }}
    >
      <button
        ref={trigger}
        className="nc-account-identity"
        aria-label={'Account menu for ' + user.username}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="nc-avatar">
          {user.username.slice(0, 2).toUpperCase()}
        </span>
        <span className="account-name">
          <strong>{user.username}</strong>
          <small>{user.role}</small>
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="account-options" role="menu" aria-label="Account">
          <div className="account-caption">
            {user.username}
            <small>{user.role}</small>
          </div>
          <Link
            role="menuitem"
            to="/account"
            ref={first}
            onClick={() => setOpen(false)}
          >
            <UserRound size={16} /> Account
          </Link>
          <button
            role="menuitem"
            ref={last}
            onClick={() => {
              setOpen(false)
              void logout()
            }}
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}
