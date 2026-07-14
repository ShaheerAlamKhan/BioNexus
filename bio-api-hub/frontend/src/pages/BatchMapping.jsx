import { FileStack } from 'lucide-react'
import { PageHeader, ComingSoon } from '../components/ui'

export default function BatchMapping() {
  return (
    <div>
      <PageHeader
        eyebrow="Throughput"
        title="Batch Mapping"
        description="Resolve thousands of identifiers in a single job with chunked processing and live progress over WebSockets."
      />
      <ComingSoon
        icon={FileStack}
        title="High-throughput batch resolver"
        description="Upload a list of identifiers, pick your target namespaces, and stream results as they complete. The backend already exposes /api/v1/mapping/batch-map with chunked processing and Bull-queue progress events."
        roadmap={[
          'Drag-and-drop CSV / newline-delimited identifier upload',
          'Per-chunk progress bars driven by batch:progress WebSocket events',
          'Downloadable results as JSON, CSV, or TSV',
          'Automatic conflict resolution across target databases',
        ]}
      />
    </div>
  )
}
