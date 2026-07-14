import { motion } from 'framer-motion'

/** Consistent page header used across routes. */
export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-primary-600">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-bold text-secondary-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-secondary-500">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Animated entrance wrapper. */
export function FadeIn({ children, delay = 0, className = '' }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: 'easeOut' }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/** Loading skeleton block. */
export function Skeleton({ className = '' }) {
  return <div className={`skeleton ${className}`} />
}

/** Polished placeholder for routes still under construction. */
export function ComingSoon({ icon: Icon, title, description, roadmap = [] }) {
  return (
    <FadeIn className="card overflow-hidden">
      <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <span className="badge bg-accent-50 text-accent-700">On the roadmap</span>
          <h3 className="mt-3 text-xl font-semibold text-secondary-900">{title}</h3>
          <p className="mt-2 text-sm text-secondary-500">{description}</p>
          {roadmap.length > 0 && (
            <ul className="mt-5 space-y-2.5">
              {roadmap.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-secondary-600">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-primary-500 to-accent-500" />
                  {item}
                </li>
              ))}
            </ul>
          )}
        </div>
        {Icon && (
          <div className="grid h-28 w-28 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary-50 to-accent-50 ring-1 ring-primary-100">
            <Icon className="h-12 w-12 text-primary-500" strokeWidth={1.4} />
          </div>
        )}
      </div>
    </FadeIn>
  )
}
