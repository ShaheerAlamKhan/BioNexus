import { ShieldCheck } from 'lucide-react'
import { PageHeader, ComingSoon } from '../components/ui'

export default function Validation() {
  return (
    <div>
      <PageHeader
        eyebrow="Data Quality"
        title="Validation"
        description="Rule-based quality control over resolved mappings — confidence thresholds, cross-source agreement, and conflict flags."
      />
      <ComingSoon
        icon={ShieldCheck}
        title="Quality-control rule engine"
        description="Define validation rules and run them over your mapping corpus. The backend validation service supports custom rules, per-mapping reports, and confidence scoring."
        roadmap={[
          'Configurable rules (min confidence, required corroboration, organism match)',
          'Per-mapping validation reports with pass / warn / fail states',
          'Conflict detection when sources disagree on a target ID',
          'Real-time validation:update events for long-running runs',
        ]}
      />
    </div>
  )
}
