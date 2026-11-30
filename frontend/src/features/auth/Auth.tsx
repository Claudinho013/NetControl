import { useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity,
  ArrowRight,
  Blocks,
  Eye,
  EyeOff,
  LockKeyhole,
  Server,
  ShieldCheck,
  Network,
  Monitor,
  LoaderCircle,
} from 'lucide-react'
import './auth.css'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { RoleContext } from './permissions'
import { request, ApiError } from '@/lib/http'
import { createQueryClient, queryClient } from '@/app/query'

type User = { username: string; role: string; active?: boolean }
const api = <T,>(path: string, method = 'GET', body?: unknown) =>
  request<T>('/api/v1/auth/' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    decode: (value) => value as T,
  })

function Workspace({ role, children }: { role: string; children: ReactNode }) {
  const [client] = useState(createQueryClient)
  return (
    <QueryClientProvider client={client}>
      <RoleContext.Provider value={role}>{children}</RoleContext.Provider>
    </QueryClientProvider>
  )
}

export function Auth({ children }: { children: ReactNode }) {
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => api<User>('me'),
    retry: false,
    refetchInterval: 15000,
  })
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [manage, setManage] = useState(false)
  async function login(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      await api('login', 'POST', { username, password })
      setManage(false)
      setPassword('')
      setVisible(false)
      await session.refetch()
    } catch (error) {
      setMessage(String(error))
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    try {
      await api('logout', 'POST')
      await queryClient.cancelQueries()
      queryClient.clear()
      window.location.reload()
    } catch (error) {
      setMessage(String(error))
    }
  }
  if (session.isPending || session.isError || !session.data) {
    const unavailable =
      session.isError &&
      !(session.error instanceof ApiError && session.error.status === 401)
    return (
      <main className="nc-login">
        <section className="nc-login-brand">
          <div className="nc-login-logo">
            <Blocks aria-hidden="true" /> NetControl
          </div>
          <div className="nc-login-story">
            <p className="nc-login-kicker">NETWORK MANAGEMENT PLATFORM</p>
            <h1>
              Your network.
              <br />
              <span>Under control.</span>
            </h1>
            <p>
              Monitor, manage and understand your infrastructure from one
              workspace.
            </p>
            <div className="nc-login-map" aria-hidden="true">
              <svg viewBox="0 0 400 220" preserveAspectRatio="none">
                <path d="M200 110 L65 45 M200 110 L335 45 M200 110 L65 175 M200 110 L335 175" />
                <circle cx="200" cy="110" r="58" />
              </svg>
              <div className="nc-node nc-node-center">
                <Activity />
              </div>
              <div className="nc-node nc-node-a">
                <Server />
              </div>
              <div className="nc-node nc-node-b">
                <Network />
              </div>
              <div className="nc-node nc-node-c">
                <Monitor />
              </div>
              <div className="nc-node nc-node-d">
                <ShieldCheck />
              </div>
            </div>
          </div>
          <p className="nc-login-foot">NetControl · Local workspace</p>
        </section>
        <section className="nc-login-side" aria-label="Authentication">
          <div className="nc-login-card">
            <div className="nc-login-lock">
              <LockKeyhole aria-hidden="true" />
            </div>
            {session.isPending ? (
              <p role="status" className="nc-login-muted">
                Checking session…
              </p>
            ) : unavailable ? (
              <>
                <h2>Connection unavailable</h2>
                <p role="alert" className="nc-login-muted">
                  Unable to verify session.
                </p>
                <button
                  className="nc-login-submit"
                  type="button"
                  onClick={() => void session.refetch()}
                >
                  Retry
                </button>
              </>
            ) : (
              <>
                <h2>Welcome back</h2>
                <p className="nc-login-muted">
                  Sign in to your NetControl workspace.
                </p>
                <form onSubmit={(e) => void login(e)} aria-busy={busy}>
                  <label htmlFor="nc-username">Username</label>
                  <input
                    id="nc-username"
                    required
                    autoComplete="username"
                    placeholder="Enter your username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={busy}
                  />
                  <label htmlFor="nc-password">Password</label>
                  <div className="nc-login-password">
                    <input
                      id="nc-password"
                      required
                      type={visible ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={busy}
                    />
                    <button
                      type="button"
                      aria-label={visible ? 'Hide password' : 'Show password'}
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                  {message && (
                    <p className="nc-login-error" role="alert">
                      {message}
                    </p>
                  )}
                  <button
                    className="nc-login-submit"
                    disabled={busy}
                    type="submit"
                  >
                    {busy ? 'Signing in…' : 'Sign in'}{' '}
                    {busy ? (
                      <LoaderCircle
                        className="nc-login-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <ArrowRight aria-hidden="true" />
                    )}
                  </button>
                </form>
              </>
            )}
          </div>
          <p className="nc-login-notice">
            <ShieldCheck aria-hidden="true" /> Authorized access only
          </p>
        </section>
      </main>
    )
  }
  return (
    <>
      <div className="nc-account-bar">
        <div className="nc-account-identity">
          <span className="nc-avatar" aria-hidden="true">
            {session.data.username.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong>{session.data.username}</strong>
            <small>{session.data.role}</small>
          </div>
        </div>
        <button className="button" onClick={() => setManage(!manage)}>
          {manage ? 'Back to workspace' : 'Account'}
        </button>
        <button className="button nc-signout" onClick={() => void logout()}>
          Sign out
        </button>
        {message && <span role="alert">{message}</span>}
      </div>
      <Workspace
        key={session.data.username + ':' + session.data.role}
        role={session.data.role}
      >
        {manage ? <Account user={session.data} logout={logout} /> : children}
      </Workspace>
    </>
  )
}

function Account({
  user,
  logout,
}: {
  user: User
  logout: () => Promise<void>
}) {
  const users = useQuery({
    queryKey: ['auth-users'],
    queryFn: () => api<User[]>('users'),
    enabled: user.role === 'administrator',
  })
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [role, setRole] = useState('viewer')
  const [old, setOld] = useState('')
  const [next, setNext] = useState('')
  const [message, setMessage] = useState('')
  async function run(action: () => Promise<unknown>) {
    try {
      setMessage('')
      await action()
      setMessage('Saved')
      if (user.role === 'administrator') await users.refetch()
    } catch (error) {
      setMessage(String(error))
    }
  }
  return (
    <main className="nc-account-page">
      <header className="nc-account-heading">
        <p>WORKSPACE / SETTINGS</p>
        <h1>Account settings</h1>
        <span>Manage your credentials and workspace access.</span>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            await api('password', 'POST', {
              old_password: old,
              new_password: next,
            })
            await logout()
          })
        }}
      >
        <h2>Change password</h2>
        <label>
          Current password
          <input
            required
            type="password"
            value={old}
            onChange={(e) => setOld(e.target.value)}
          />
        </label>
        <label>
          New password
          <input
            required
            minLength={12}
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <button>Change password</button>
      </form>
      {user.role === 'administrator' && (
        <>
          <h2 className="nc-users-heading">User management</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                await api('users', 'POST', {
                  username: name,
                  password: secret,
                  role,
                })
                setSecret('')
              })
            }}
          >
            <label>
              Username
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                required
                minLength={12}
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            </label>
            <select
              aria-label="Role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {['viewer', 'operator', 'administrator'].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <button>Create user</button>
          </form>
          {users.data?.map((u) => (
            <div className="nc-user-row" key={u.username}>
              {u.username} · {u.role} · {u.active ? 'Active' : 'Disabled'}{' '}
              {u.username !== user.username && (
                <>
                  <button
                    onClick={() =>
                      void run(() =>
                        api(
                          'users/' + encodeURIComponent(u.username),
                          'PATCH',
                          { role: u.role, active: !u.active },
                        ),
                      )
                    }
                  >
                    {u.active ? 'Disable' : 'Enable'}
                  </button>
                  <select
                    aria-label={'Role for ' + u.username}
                    value={u.role}
                    onChange={(e) =>
                      void run(() =>
                        api(
                          'users/' + encodeURIComponent(u.username),
                          'PATCH',
                          { role: e.target.value, active: u.active },
                        ),
                      )
                    }
                  >
                    {['viewer', 'operator', 'administrator'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
          ))}
        </>
      )}
      <p role="alert">{message}</p>
    </main>
  )
}
