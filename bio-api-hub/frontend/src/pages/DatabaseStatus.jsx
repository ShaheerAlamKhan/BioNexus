import { useQuery } from '@tanstack/react-query'
import { Database, RefreshCw, Circle } from 'lucide-react'
import { databaseAPI } from '../services/api.service'
import { PageHeader, FadeIn, Skeleton } from '../components/ui'

const STATUS_STYLES = {
  operational: { dot: 'text-bio-500 fill-bio-500', label: 'Operational', badge: 'bg-bio-50 text-bio-700' },
  degraded: { dot: 'text-amber-500 fill-amber-500', label: 'Degraded', badge: 'bg-amber-50 text-amber-700' },
  maintenance: { dot: 'text-secondary-400 fill-secondary-400', label: 'Maintenance', badge: 'bg-secondary-100 text-secondary-600' },
  down: { dot: 'text-red-500 fill-red-500', label: 'Down', badge: 'bg-red-50 text-red-700' },
}

function StatusCard({ db, index }) {
  const s = STATUS_STYLES[db.status] || STATUS_STYLES.operational
  return (
    <FadeIn delay={index * 0.05} className="card card-interactive">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-primary-50 to-accent-50 ring-1 ring-primary-100">
            <Database className="h-5 w-5 text-primary-600" />
          </div>
          <div>
            <p className="font-semibold text-secondary-900">{db.name}</p>
            <p className="text-xs text-secondary-400">{db.category}</p>
          </div>
        </div>
        <span className={`badge ${s.badge}`}>
          <Circle className={`h-2 w-2 ${s.dot}`} />
          {s.label}
        </span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-secondary-50 px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary-400">Latency</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-secondary-900">
            {db.latencyMs != null ? `${db.latencyMs} ms` : '—'}
          </p>
        </div>
        <div className="rounded-lg bg-secondary-50 px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary-400">Records</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-secondary-900">{db.records}</p>
        </div>
      </div>
    </FadeIn>
  )
}

export default function DatabaseStatus() {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['databaseStatus'],
    queryFn: () => databaseAPI.getStatus(),
    refetchInterval: 60000,
  })

  const status = data?.data?.data
  const databases = status?.databases || []
  const operational = databases.filter((d) => d.status === 'operational').length

  return (
    <div>
      <PageHeader
        eyebrow="Connectivity"
        title="Database Status"
        description="Live health of every biomedical source federated by BioNexus, including latency and coverage."
        actions={
          <button onClick={() => refetch()} className="btn btn-outline px-3.5 py-2">
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {!isLoading && databases.length > 0 && (
        <FadeIn className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-secondary-200/70 bg-white/60 px-5 py-3 text-sm backdrop-blur">
          <span className="font-medium text-secondary-700">
            <span className="font-mono font-bold text-bio-600">{operational}</span>/{databases.length} sources operational
          </span>
          <span className="text-xs text-secondary-400">
            Checked {new Date(status?.checkedAt || Date.now()).toLocaleTimeString()}
          </span>
        </FadeIn>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="card">
              <Skeleton className="h-10 w-32" />
              <Skeleton className="mt-5 h-12 w-full" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {databases.map((db, index) => (
            <StatusCard key={db.id} db={db} index={index} />
          ))}
        </div>
      )}
    </div>
  )
}
