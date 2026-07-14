import { CheckCircle, XCircle, AlertCircle, Copy, ExternalLink, Download } from 'lucide-react'
import { motion } from 'framer-motion'
import toast from 'react-hot-toast'
import clsx from 'clsx'

export default function MappingResults({ results, isLoading }) {
  const { mappings = [], cached = false } = results || {}

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    toast.success('Copied to clipboard')
  }

  const exportResults = () => {
    const data = {
      mappings,
      cached,
      timestamp: new Date().toISOString(),
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `mapping-results-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Results exported')
  }

  const getConfidenceBadge = (confidence) => {
    if (confidence >= 0.9) {
      return { color: 'bg-green-100 text-green-800', icon: CheckCircle }
    } else if (confidence >= 0.7) {
      return { color: 'bg-yellow-100 text-yellow-800', icon: AlertCircle }
    } else {
      return { color: 'bg-red-100 text-red-800', icon: XCircle }
    }
  }

  if (isLoading) {
    return (
      <div className="card">
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
        </div>
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Results Header */}
      <div className="card">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Mapping Results</h2>
            <p className="text-sm text-gray-600 mt-1">
              Found {mappings.length} mapping{mappings.length !== 1 ? 's' : ''}
              {cached && (
                <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                  Cached
                </span>
              )}
            </p>
          </div>
          <button
            onClick={exportResults}
            className="btn btn-outline px-4 py-2 flex items-center space-x-2"
          >
            <Download className="h-4 w-4" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Mapping Cards */}
      {mappings.length > 0 ? (
        <div className="space-y-3">
          {mappings.map((mapping, index) => {
            const { color, icon: Icon } = getConfidenceBadge(mapping.confidence)

            return (
              <motion.div
                key={index}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.1 }}
                className="card"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center space-x-3">
                      <Icon className={clsx('h-5 w-5', color.split(' ')[1])} />
                      <div>
                        <p className="font-semibold text-gray-900">
                          {mapping.targetId}
                        </p>
                        <p className="text-sm text-gray-600">
                          {mapping.targetDB}
                        </p>
                      </div>
                    </div>

                    {/* Mapping Details */}
                    <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-gray-500">Confidence:</span>
                        <span className={clsx('ml-2 px-2 py-0.5 rounded-full text-xs font-medium', color)}>
                          {(mapping.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500">Source:</span>
                        <span className="ml-2 font-medium">{mapping.source}</span>
                      </div>
                      {mapping.validated && (
                        <div>
                          <span className="text-gray-500">Validated:</span>
                          <span className="ml-2 text-green-600 font-medium">Yes</span>
                        </div>
                      )}
                      {mapping.validatedAt && (
                        <div>
                          <span className="text-gray-500">Validated at:</span>
                          <span className="ml-2">
                            {new Date(mapping.validatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Metadata */}
                    {mapping.metadata && Object.keys(mapping.metadata).length > 0 && (
                      <div className="mt-3">
                        <details className="group">
                          <summary className="cursor-pointer text-sm text-gray-600 hover:text-gray-900">
                            View metadata
                          </summary>
                          <pre className="mt-2 p-3 bg-gray-50 rounded text-xs overflow-x-auto">
                            {JSON.stringify(mapping.metadata, null, 2)}
                          </pre>
                        </details>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center space-x-2 ml-4">
                    <button
                      onClick={() => copyToClipboard(mapping.targetId)}
                      className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded"
                      title="Copy ID"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <a
                      href={`#`} // Replace with actual database URL
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded"
                      title="View in database"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </motion.div>
            )
          })}
        </div>
      ) : (
        <div className="card">
          <div className="text-center py-8">
            <XCircle className="h-12 w-12 text-gray-400 mx-auto mb-3" />
            <p className="text-gray-600">No mappings found</p>
            <p className="text-sm text-gray-500 mt-1">
              Try a different database combination or identifier
            </p>
          </div>
        </div>
      )}
    </motion.div>
  )
} 