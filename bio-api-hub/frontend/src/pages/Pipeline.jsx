import { Workflow } from 'lucide-react'
import { PageHeader, ComingSoon } from '../components/ui'

export default function Pipeline() {
  return (
    <div>
      <PageHeader
        eyebrow="Automation"
        title="Pipeline"
        description="Compose mapping, validation, and enrichment steps into scheduled, observable data-quality pipelines."
      />
      <ComingSoon
        icon={Workflow}
        title="Scheduled data-quality pipelines"
        description="Chain resolution and validation into repeatable runs, schedule them, and watch execution history. The backend pipeline service manages run state and emits pipeline:update events."
        roadmap={[
          'Visual step composer (map → validate → resolve conflicts → export)',
          'Cron-style scheduling with run history and audit trail',
          'Live pipeline status via WebSocket streaming',
          'Retry, backoff, and partial-failure handling per step',
        ]}
      />
    </div>
  )
}
