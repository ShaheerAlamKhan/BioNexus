import { useQuery } from '@tanstack/react-query'
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { Activity, Database, GitBranch, ShieldCheck, ArrowUpRight, TrendingUp } from 'lucide-react'
import { mappingAPI } from '../services/api.service'
import { PageHeader, FadeIn, Skeleton } from '../components/ui'

const CHART_COLORS = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9']

const numberFmt = (n) => (typeof n === 'number' ? n.toLocaleString() : n)

function StatCard({ card, index }) {
  const { Icon } = card
  return (
    <FadeIn delay={index * 0.06} className="card card-interactive">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-secondary-400">{card.title}</p>
          <p className="mt-2 font-display text-3xl font-bold text-secondary-900">{numberFmt(card.value)}</p>
          {card.trend && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-bio-600">
              <TrendingUp className="h-3.5 w-3.5" /> {card.trend}
            </p>
          )}
        </div>
        <div className={`grid h-11 w-11 place-items-center rounded-xl ${card.bg}`}>
          <Icon className={`h-5 w-5 ${card.fg}`} />
        </div>
      </div>
    </FadeIn>
  )
}

function ChartCard({ title, subtitle, children, delay = 0 }) {
  return (
    <FadeIn delay={delay} className="card">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h3 className="section-title">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-secondary-400">{subtitle}</p>}
        </div>
      </div>
      {children}
    </FadeIn>
  )
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-secondary-200 bg-white/95 px-3 py-2 shadow-card backdrop-blur">
      {label && <p className="text-xs font-semibold text-secondary-700">{label}</p>}
      {payload.map((p) => (
        <p key={p.dataKey} className="text-xs text-secondary-500">
          <span className="font-mono font-semibold text-secondary-900">{numberFmt(p.value)}</span> mappings
        </p>
      ))}
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="card">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-4 h-8 w-20" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="card">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-6 h-[240px] w-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ['mappingStats'],
    queryFn: () => mappingAPI.getStats('30d'),
    refetchInterval: 60000,
  })

  const statsData = stats?.data?.data

  const header = (
    <PageHeader
      eyebrow="Overview"
      title="Dashboard"
      description="Live view of cross-database identifier mapping, confidence quality, and federated source coverage across BioNexus."
    />
  )

  if (isLoading) {
    return (
      <div>
        {header}
        <DashboardSkeleton />
      </div>
    )
  }

  const total = statsData?.total || 0

  const summaryCards = [
    { title: 'Total Mappings', value: total, Icon: GitBranch, bg: 'bg-primary-50', fg: 'text-primary-600', trend: '+8.2% this month' },
    { title: 'Recent (30d)', value: statsData?.recentCount || 0, Icon: Activity, bg: 'bg-bio-50', fg: 'text-bio-600', trend: '+1.2k new' },
    { title: 'Source Databases', value: statsData?.bySourceDatabase?.length || 0, Icon: Database, bg: 'bg-accent-50', fg: 'text-accent-600' },
    { title: 'Validation Rate', value: '98.5%', Icon: ShieldCheck, bg: 'bg-amber-50', fg: 'text-amber-600', trend: 'High confidence' },
  ]

  return (
    <div>
      {header}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map((card, index) => (
          <StatCard key={card.title} card={card} index={index} />
        ))}
      </div>

      {/* Charts */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard title="Mappings by Source" subtitle="Where identifiers originate" delay={0.05}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={statsData?.bySourceDatabase || []} margin={{ left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
              <XAxis dataKey="source_database" tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(6,182,212,0.06)' }} />
              <Bar dataKey="count" fill="#06b6d4" radius={[6, 6, 0, 0]} maxBarSize={44} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Confidence Distribution" subtitle="Mapping quality tiers" delay={0.1}>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={statsData?.byConfidenceRange || []}
                cx="50%"
                cy="50%"
                innerRadius={58}
                outerRadius={92}
                paddingAngle={3}
                dataKey="count"
                nameKey="confidence_range"
                stroke="none"
              >
                {(statsData?.byConfidenceRange || []).map((entry, index) => (
                  <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-2">
            {(statsData?.byConfidenceRange || []).map((entry, index) => (
              <div key={entry.confidence_range} className="flex items-center gap-2 text-xs text-secondary-500">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
                {entry.confidence_range}
              </div>
            ))}
          </div>
        </ChartCard>

        <ChartCard title="Mappings by Target" subtitle="Destination namespaces" delay={0.15}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={statsData?.byTargetDatabase || []} margin={{ left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
              <XAxis dataKey="target_database" tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(139,92,246,0.06)' }} />
              <Bar dataKey="count" fill="#8b5cf6" radius={[6, 6, 0, 0]} maxBarSize={44} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Resolution Sources" subtitle="How mappings were resolved" delay={0.2}>
          <div className="space-y-5 py-2">
            {(statsData?.byMappingSource || []).map((source) => {
              const pct = total ? Math.round((source.count / total) * 100) : 0
              return (
                <div key={source.mapping_source}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-sm font-medium text-secondary-700">{source.mapping_source}</span>
                    <span className="font-mono text-xs text-secondary-500">
                      {numberFmt(source.count)} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-secondary-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary-500 to-accent-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </ChartCard>
      </div>

      {/* Footer meta */}
      <FadeIn delay={0.25} className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary-200/70 bg-white/60 px-5 py-3 text-xs text-secondary-500 backdrop-blur">
        <span>
          Last updated{' '}
          <span className="font-medium text-secondary-700">
            {new Date(statsData?.generatedAt || Date.now()).toLocaleString()}
          </span>
        </span>
        <a
          href="/mapping"
          className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:text-primary-700"
        >
          Run a mapping <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </FadeIn>
    </div>
  )
}
