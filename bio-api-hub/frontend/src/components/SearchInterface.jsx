import { useState, useCallback, useRef, useEffect } from 'react'
import { Search, X, ArrowRight, Loader2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import clsx from 'clsx'

const databases = [
  { id: 'UniProt', name: 'UniProt', color: 'bg-blue-500' },
  { id: 'NCBIGene', name: 'NCBI Gene', color: 'bg-green-500' },
  { id: 'ChEMBL', name: 'ChEMBL', color: 'bg-purple-500' },
  { id: 'PubChem', name: 'PubChem', color: 'bg-orange-500' },
  { id: 'ENSEMBL', name: 'Ensembl', color: 'bg-pink-500' },
  { id: 'HGNC', name: 'HGNC', color: 'bg-indigo-500' },
  { id: 'KEGG', name: 'KEGG', color: 'bg-red-500' },
  { id: 'DrugBank', name: 'DrugBank', color: 'bg-yellow-500' },
]

export default function SearchInterface({ onSearch, isLoading = false }) {
  const [query, setQuery] = useState('')
  const [sourceDB, setSourceDB] = useState('')
  const [targetDB, setTargetDB] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [options, setOptions] = useState({
    useCache: true,
    saveToDB: true,
    priority: 'biothings',
  })
  const [searchHistory, setSearchHistory] = useState([])
  const [showHistory, setShowHistory] = useState(false)
  const inputRef = useRef(null)

  // Load search history from localStorage
  useEffect(() => {
    const history = localStorage.getItem('searchHistory')
    if (history) {
      setSearchHistory(JSON.parse(history))
    }
  }, [])

  const handleSearch = useCallback(() => {
    if (!query.trim() || !sourceDB || !targetDB) return

    const searchData = {
      sourceId: query.trim(),
      sourceDB,
      targetDB,
      ...options,
    }

    // Add to search history
    const newHistory = [
      { ...searchData, timestamp: new Date().toISOString() },
      ...searchHistory.filter(h => h.sourceId !== query.trim()).slice(0, 9),
    ]
    setSearchHistory(newHistory)
    localStorage.setItem('searchHistory', JSON.stringify(newHistory))

    onSearch(searchData)
  }, [query, sourceDB, targetDB, options, searchHistory, onSearch])

  const handleHistoryClick = (item) => {
    setQuery(item.sourceId)
    setSourceDB(item.sourceDB)
    setTargetDB(item.targetDB)
    setShowHistory(false)
  }

  const clearHistory = () => {
    setSearchHistory([])
    localStorage.removeItem('searchHistory')
  }

  return (
    <div className="w-full max-w-4xl mx-auto">
      <div className="card">
        <div className="space-y-4">
          {/* Search Input */}
          <div className="relative">
            <label className="label">Identifier</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setShowHistory(true)}
                onBlur={() => setTimeout(() => setShowHistory(false), 200)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="Enter identifier (e.g., P12345, CHEMBL25, 9606)"
                className="input pl-10 pr-10"
                disabled={isLoading}
              />
              {query && (
                <button
                  onClick={() => setQuery('')}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Search History Dropdown */}
            <AnimatePresence>
              {showHistory && searchHistory.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="absolute z-10 w-full mt-1 bg-white rounded-md shadow-lg border border-gray-200"
                >
                  <div className="p-2">
                    <div className="flex justify-between items-center mb-2 px-2">
                      <span className="text-xs text-gray-500">Recent searches</span>
                      <button
                        onClick={clearHistory}
                        className="text-xs text-primary-600 hover:text-primary-700"
                      >
                        Clear
                      </button>
                    </div>
                    {searchHistory.slice(0, 5).map((item, index) => (
                      <button
                        key={index}
                        onClick={() => handleHistoryClick(item)}
                        className="w-full text-left px-2 py-1.5 hover:bg-gray-50 rounded text-sm"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{item.sourceId}</span>
                          <span className="text-xs text-gray-500">
                            {item.sourceDB} → {item.targetDB}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Database Selection */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Source Database</label>
              <select
                value={sourceDB}
                onChange={(e) => setSourceDB(e.target.value)}
                className="input"
                disabled={isLoading}
              >
                <option value="">Select source database</option>
                {databases.map((db) => (
                  <option key={db.id} value={db.id}>
                    {db.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">Target Database</label>
              <select
                value={targetDB}
                onChange={(e) => setTargetDB(e.target.value)}
                className="input"
                disabled={isLoading}
              >
                <option value="">Select target database</option>
                {databases
                  .filter((db) => db.id !== sourceDB)
                  .map((db) => (
                    <option key={db.id} value={db.id}>
                      {db.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Advanced Options */}
          <div>
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-sm text-primary-600 hover:text-primary-700 font-medium"
            >
              {showAdvanced ? 'Hide' : 'Show'} advanced options
            </button>

            <AnimatePresence>
              {showAdvanced && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mt-4 space-y-3 overflow-hidden"
                >
                  <div className="flex items-center space-x-6">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={options.useCache}
                        onChange={(e) => setOptions({ ...options, useCache: e.target.checked })}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="ml-2 text-sm text-gray-700">Use cache</span>
                    </label>

                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={options.saveToDB}
                        onChange={(e) => setOptions({ ...options, saveToDB: e.target.checked })}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="ml-2 text-sm text-gray-700">Save to database</span>
                    </label>
                  </div>

                  <div>
                    <label className="label">Priority</label>
                    <select
                      value={options.priority}
                      onChange={(e) => setOptions({ ...options, priority: e.target.value })}
                      className="input"
                    >
                      <option value="biothings">BioThings Explorer</option>
                      <option value="direct">Direct API</option>
                      <option value="both">Both (fallback)</option>
                    </select>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Search Button */}
          <button
            onClick={handleSearch}
            disabled={!query.trim() || !sourceDB || !targetDB || isLoading}
            className={clsx(
              'w-full btn px-6 py-3 text-base font-medium',
              'btn-primary flex items-center justify-center space-x-2',
              'disabled:opacity-50 disabled:cursor-not-allowed'
            )}
          >
            {isLoading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <span>Search</span>
                <ArrowRight className="h-5 w-5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Visual Database Flow */}
      {sourceDB && targetDB && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-6 flex items-center justify-center space-x-4"
        >
          <div className="flex items-center space-x-2">
            <div className={clsx(
              'w-3 h-3 rounded-full',
              databases.find(db => db.id === sourceDB)?.color
            )} />
            <span className="text-sm font-medium text-gray-700">
              {databases.find(db => db.id === sourceDB)?.name}
            </span>
          </div>
          <ArrowRight className="h-5 w-5 text-gray-400" />
          <div className="flex items-center space-x-2">
            <div className={clsx(
              'w-3 h-3 rounded-full',
              databases.find(db => db.id === targetDB)?.color
            )} />
            <span className="text-sm font-medium text-gray-700">
              {databases.find(db => db.id === targetDB)?.name}
            </span>
          </div>
        </motion.div>
      )}
    </div>
  )
} 