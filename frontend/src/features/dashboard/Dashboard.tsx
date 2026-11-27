import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  ChevronRight,
  CircuitBoard,
  Clock3,
  DatabaseZap,
  Link2,
  LoaderCircle,
  RefreshCw,
  Router,
  Server,
  Settings2,
  Terminal,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { fetchHealth } from '@/services/health'

const modules = [
  {
    to: '/devices',
    title: 'Dispositivos',
    description: 'Inventário de equipamentos de rede.',
    icon: Router,
  },
  {
    to: '/monitoring',
    title: 'Monitoramento',
    description: 'Verificações e histórico ICMP.',
    icon: Activity,
  },
  {
    to: '/settings',
    title: 'Configurações',
    description: 'Preferências do ambiente local.',
    icon: Settings2,
  },
]

function ConnectionArt() {
  return (
    <div className="art" aria-hidden="true">
      <div className="trace t1" />
      <div className="trace t2" />
      <div className="trace t3" />
      <div className="stack">
        <i />
        <i />
        <i />
        <b>
          <CircuitBoard size={44} />
        </b>
      </div>
    </div>
  )
}

export function Dashboard() {
  const health = useQuery({
    queryKey: ['api', 'health'],
    queryFn: ({ signal }) => fetchHealth(signal),
    refetchInterval: 15_000,
  })
  const pending = health.isPending
  const online = health.isSuccess
  const state = pending ? 'pending' : online ? 'online' : 'offline'
  const checked = Math.max(health.dataUpdatedAt, health.errorUpdatedAt)
  return (
    <>
      <div className="page-intro">
        <div>
          <h1>Dashboard</h1>
          <p>Visão geral do seu ambiente de rede.</p>
        </div>
        <button
          className="refresh"
          disabled={health.isFetching}
          onClick={() => void health.refetch()}
        >
          <RefreshCw size={16} className={health.isFetching ? 'spin' : ''} />
          {health.isFetching ? 'Verificando' : 'Atualizar'}
        </button>
      </div>
      <section
        className={'panel health ' + state}
        aria-labelledby="health-title"
      >
        <div className="panel-head">
          <h2 id="health-title">
            <Link2 size={18} />
            Conectividade
          </h2>
          <code>GET /health</code>
        </div>
        <div className="hero">
          <div className="status-copy" role="status">
            <span className="status-chip">
              {pending ? <LoaderCircle size={13} className="spin" /> : <i />}
              {pending ? 'Consultando' : online ? 'Online' : 'Indisponível'}
            </span>
            <h3>
              {pending
                ? 'Verificando conexão'
                : online
                  ? 'API conectada'
                  : 'API indisponível'}
            </h3>
            <p>
              {pending
                ? 'Aguardando a resposta do backend local.'
                : online
                  ? 'O backend está respondendo às requisições.'
                  : (health.error?.message ??
                    'A comunicação com o backend falhou.')}
            </p>
          </div>
          <ConnectionArt />
        </div>
        <dl className="details">
          <div>
            <dt>
              <Server />
              Serviço
            </dt>
            <dd>{online ? health.data.service : '—'}</dd>
          </div>
          <div>
            <dt>
              <Terminal />
              Protocolo
            </dt>
            <dd>HTTP REST</dd>
          </div>
          <div>
            <dt>
              <Clock3 />
              Última verificação
            </dt>
            <dd>
              {checked ? new Date(checked).toLocaleTimeString('pt-BR') : '—'}
            </dd>
          </div>
        </dl>
      </section>
      <section className="modules">
        <h2>Módulos do workspace</h2>
        <div className="module-grid">
          {modules.map(({ to, title, description, icon: Icon }) => (
            <Link key={to} to={to} className="module">
              <div className="module-top">
                <span className="module-icon">
                  <Icon size={22} />
                </span>
                <ChevronRight size={16} />
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </Link>
          ))}
        </div>
      </section>
      <p className="health-note">
        <DatabaseZap size={15} />O status de conexão indica a disponibilidade da
        API. A saúde do banco é verificada separadamente.
      </p>
    </>
  )
}
