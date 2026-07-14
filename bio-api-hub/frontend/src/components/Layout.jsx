import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  GitBranch,
  FileStack,
  ShieldCheck,
  Workflow,
  Database,
  Github,
  Wifi,
  WifiOff,
  LogOut,
  LogIn,
  Sparkles,
} from 'lucide-react'
import { useWebSocket } from '../hooks/useWebSocket'
import { IS_DEMO } from '../services/api.service'

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Identifier Mapping', href: '/mapping', icon: GitBranch },
  { name: 'Batch Mapping', href: '/batch-mapping', icon: FileStack },
  { name: 'Validation', href: '/validation', icon: ShieldCheck },
  { name: 'Pipeline', href: '/pipeline', icon: Workflow },
  { name: 'Database Status', href: '/database-status', icon: Database },
]

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-10 w-10 place-items-center rounded-xl bg-secondary-900 shadow-glow">
        <img src="/bio-icon.svg" alt="" className="h-6 w-6" />
      </div>
      <div className="leading-tight">
        <div className="font-display text-lg font-bold text-secondary-900">BioNexus</div>
        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-secondary-400">
          Knowledge Graph API
        </div>
      </div>
    </div>
  )
}

function ConnectionPill({ isConnected }) {
  if (IS_DEMO) {
    return (
      <span className="chip border-accent-200 bg-accent-50 text-accent-700">
        <Sparkles className="h-3.5 w-3.5" />
        Live Demo
      </span>
    )
  }
  return (
    <span
      className={`chip ${
        isConnected
          ? 'border-bio-100 bg-bio-50 text-bio-700'
          : 'border-red-100 bg-red-50 text-red-600'
      }`}
    >
      {isConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
      {isConnected ? 'Realtime connected' : 'Offline'}
    </span>
  )
}

export default function Layout() {
  const { isConnected } = useWebSocket()
  const navigate = useNavigate()
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null

  const logout = () => {
    localStorage.removeItem('token')
    navigate('/login')
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-secondary-200/70 bg-white/80 backdrop-blur-md">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandMark />
          <div className="flex items-center gap-3">
            <ConnectionPill isConnected={isConnected} />
            <a
              href="https://github.com/shaheeralamkhan/bio-api-hub"
              target="_blank"
              rel="noopener noreferrer"
              className="grid h-9 w-9 place-items-center rounded-lg border border-secondary-200 bg-white text-secondary-500 transition-colors hover:border-secondary-300 hover:text-secondary-900"
              title="View source on GitHub"
            >
              <Github className="h-[18px] w-[18px]" />
            </a>
          </div>
        </div>
      </header>

      <div className="flex h-[calc(100vh-4rem)]">
        {/* Sidebar */}
        <nav className="hidden w-64 shrink-0 flex-col justify-between border-r border-secondary-200/70 bg-white/60 backdrop-blur md:flex">
          <div className="space-y-1 p-4">
            <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-secondary-400">
              Workspace
            </p>
            {navigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-primary-50 to-accent-50 text-primary-700 shadow-sm ring-1 ring-primary-100'
                      : 'text-secondary-600 hover:bg-secondary-50 hover:text-secondary-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon
                      className={`h-[18px] w-[18px] transition-colors ${
                        isActive ? 'text-primary-600' : 'text-secondary-400 group-hover:text-secondary-600'
                      }`}
                    />
                    {item.name}
                  </>
                )}
              </NavLink>
            ))}
          </div>

          <div className="space-y-3 p-4">
            <div className="rounded-xl border border-secondary-200/70 bg-gradient-to-br from-secondary-900 to-secondary-800 p-4 text-white">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary-300">Powered by</p>
              <p className="mt-1 text-sm font-medium">BioThings Explorer</p>
              <p className="mt-1 text-xs text-secondary-300">
                Federated queries across the biomedical knowledge graph.
              </p>
            </div>
            {!token ? (
              <NavLink
                to="/login"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-secondary-600 hover:bg-secondary-50 hover:text-secondary-900"
              >
                <LogIn className="h-4 w-4" /> Login
              </NavLink>
            ) : (
              <button
                onClick={logout}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-secondary-600 hover:bg-secondary-50 hover:text-secondary-900"
              >
                <LogOut className="h-4 w-4" /> Logout
              </button>
            )}
          </div>
        </nav>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="mx-auto max-w-7xl p-6 lg:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
