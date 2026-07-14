import { useState, useCallback } from 'react'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import SearchInterface from '../components/SearchInterface'
import MappingResults from '../components/MappingResults'
import { mappingAPI } from '../services/api.service'
import { useMappingUpdates } from '../hooks/useWebSocket'
import { PageHeader } from '../components/ui'

export default function Mapping() {
  const [results, setResults] = useState(null)

  // Mapping mutation
  const mappingMutation = useMutation({
    mutationFn: mappingAPI.mapIdentifier,
    onSuccess: (response) => {
      setResults(response.data.data)
      toast.success('Mapping completed successfully')
    },
    onError: (error) => {
      const message = error.response?.data?.error?.message || 'Mapping failed'
      toast.error(message)
    },
  })

  // Real-time updates
  const handleMappingUpdate = useCallback((data) => {
    if (data.sourceId === results?.request?.sourceId) {
      setResults(data.result)
      toast.success('Mapping updated with real-time data')
    }
  }, [results?.request?.sourceId])
  
  useMappingUpdates(handleMappingUpdate)

  const handleSearch = (searchData) => {
    setResults(null)
    mappingMutation.mutate(searchData)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resolve"
        title="Identifier Mapping"
        description="Translate a biological identifier from one database namespace to another via BioThings Explorer, with confidence scoring and provenance."
      />

      <SearchInterface
        onSearch={handleSearch} 
        isLoading={mappingMutation.isLoading} 
      />

      {results && (
        <MappingResults 
          results={results} 
          isLoading={mappingMutation.isLoading}
        />
      )}
    </div>
  )
} 