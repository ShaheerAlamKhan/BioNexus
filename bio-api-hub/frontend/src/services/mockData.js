/**
 * Mock data for BioNexus demo mode.
 *
 * When the app is built with `VITE_DEMO_MODE=true` (e.g. for a static GitHub
 * Pages deployment), the API service resolves these fixtures instead of calling
 * a live backend. This lets the full UI be explored — with realistic biomedical
 * data — without Postgres, Redis, or the BioThings Explorer service running.
 */

// Simulate network latency so loading states are visible in the demo.
export const demoResponse = (data, delay = 500) =>
  new Promise((resolve) => setTimeout(() => resolve({ data: { data } }), delay))

export const demoRaw = (data, delay = 400) =>
  new Promise((resolve) => setTimeout(() => resolve({ data }), delay))

export const mockStats = {
  total: 48213,
  recentCount: 1287,
  timeRange: '30d',
  generatedAt: new Date().toISOString(),
  bySourceDatabase: [
    { source_database: 'UniProt', count: 18420 },
    { source_database: 'NCBIGene', count: 12105 },
    { source_database: 'Ensembl', count: 8340 },
    { source_database: 'ChEMBL', count: 5127 },
    { source_database: 'HGNC', count: 2611 },
    { source_database: 'PubChem', count: 1610 },
  ],
  byTargetDatabase: [
    { target_database: 'NCBIGene', count: 14980 },
    { target_database: 'Ensembl', count: 11230 },
    { target_database: 'UniProt', count: 9870 },
    { target_database: 'HGNC', count: 6120 },
    { target_database: 'ChEMBL', count: 3890 },
    { target_database: 'KEGG', count: 2123 },
  ],
  byConfidenceRange: [
    { confidence_range: 'High (90-100%)', count: 33210 },
    { confidence_range: 'Medium (70-89%)', count: 11480 },
    { confidence_range: 'Low (<70%)', count: 3523 },
  ],
  byMappingSource: [
    { mapping_source: 'BioThings Explorer', count: 31240 },
    { mapping_source: 'Direct API', count: 12980 },
    { mapping_source: 'Cache', count: 3993 },
  ],
}

// Deterministic-ish mock mapping generator keyed off the request.
export function mockMapping({ sourceId = 'P04637', sourceDB = 'UniProt', targetDB = 'NCBIGene' } = {}) {
  const catalog = {
    NCBIGene: { id: '7157', label: 'TP53' },
    Ensembl: { id: 'ENSG00000141510', label: 'TP53' },
    UniProt: { id: 'P04637', label: 'Cellular tumor antigen p53' },
    HGNC: { id: 'HGNC:11998', label: 'TP53' },
    ChEMBL: { id: 'CHEMBL4096', label: 'Cellular tumor antigen p53' },
    KEGG: { id: 'hsa:7157', label: 'TP53' },
    PubChem: { id: 'CID:5291', label: 'Reference compound' },
    DrugBank: { id: 'DB00619', label: 'Reference drug' },
  }
  const primary = catalog[targetDB] || { id: `${targetDB}:0001`, label: 'Mapped entity' }

  return {
    request: { sourceId, sourceDB, targetDB },
    cached: false,
    mappings: [
      {
        targetId: primary.id,
        targetDB,
        confidence: 0.98,
        source: 'BioThings Explorer',
        validated: true,
        validatedAt: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
        metadata: {
          label: primary.label,
          organism: 'Homo sapiens (9606)',
          predicate: 'biolink:same_as',
          path: `${sourceDB} → BioThings → ${targetDB}`,
        },
      },
      {
        targetId: primary.id,
        targetDB,
        confidence: 0.82,
        source: 'Direct API',
        validated: false,
        metadata: {
          label: primary.label,
          predicate: 'biolink:close_match',
          note: 'Corroborated via direct connector lookup',
        },
      },
    ],
  }
}

export const mockDatabaseStatus = {
  checkedAt: new Date().toISOString(),
  databases: [
    { id: 'UniProt', name: 'UniProt', status: 'operational', latencyMs: 142, records: '250M+', category: 'Proteins' },
    { id: 'NCBIGene', name: 'NCBI Gene', status: 'operational', latencyMs: 96, records: '61M+', category: 'Genes' },
    { id: 'Ensembl', name: 'Ensembl', status: 'operational', latencyMs: 173, records: '3.2B+', category: 'Genomics' },
    { id: 'ChEMBL', name: 'ChEMBL', status: 'operational', latencyMs: 210, records: '2.4M+', category: 'Bioactivity' },
    { id: 'PubChem', name: 'PubChem', status: 'degraded', latencyMs: 640, records: '119M+', category: 'Compounds' },
    { id: 'HGNC', name: 'HGNC', status: 'operational', latencyMs: 88, records: '43K+', category: 'Nomenclature' },
    { id: 'KEGG', name: 'KEGG', status: 'operational', latencyMs: 305, records: '540K+', category: 'Pathways' },
    { id: 'DrugBank', name: 'DrugBank', status: 'maintenance', latencyMs: null, records: '15K+', category: 'Drugs' },
  ],
}
