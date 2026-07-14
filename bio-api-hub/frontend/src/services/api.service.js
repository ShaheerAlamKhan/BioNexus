import axios from 'axios'
import toast from 'react-hot-toast'
import { demoResponse, demoRaw, mockStats, mockMapping, mockDatabaseStatus } from './mockData'

// Demo mode: when built with VITE_DEMO_MODE=true the app serves realistic
// mocked data and never contacts a backend. Enables a fully browsable static
// deploy (e.g. GitHub Pages) without Postgres / Redis / BioThings Explorer.
export const IS_DEMO = import.meta.env.VITE_DEMO_MODE === 'true'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

// Create axios instance
const api = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor
api.interceptors.request.use(
  (config) => {
    // Add auth token if available
    const token = localStorage.getItem('token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.error?.message || 'An error occurred'
    
    if (error.response?.status === 401) {
      // Handle unauthorized
      localStorage.removeItem('token')
      window.location.href = '/login'
    } else if (error.response?.status === 429) {
      // Handle rate limiting
      toast.error('Rate limit exceeded. Please try again later.')
    } else if (!error.response) {
      // Network error
      toast.error('Network error. Please check your connection.')
    }
    
    return Promise.reject(error)
  }
)

// Mapping endpoints
export const mappingAPI = {
  // Single mapping
  mapIdentifier: (data) => api.post('/mapping/map', data),
  
  // Batch mapping
  batchMap: (data) => api.post('/mapping/batch-map', data),
  
  // Get mapping history
  getHistory: (sourceId, sourceDB, limit = 50) => 
    api.get(`/mapping/history/${sourceId}`, { params: { sourceDB, limit } }),
  
  // Validate mapping
  validateMapping: (data) => api.post('/mapping/validate-mapping', data),
  
  // Find all mappings
  findAllMappings: (identifier, saveToDB = false) => 
    api.post('/mapping/find-all', { identifier, saveToDB }),
  
  // Get statistics
  getStats: (timeRange = '30d') => 
    api.get('/mapping/stats', { params: { timeRange } }),
  
  // Search mappings
  searchMappings: (params) => api.get('/mapping/search', { params }),
  
  // Resolve conflicts
  resolveConflicts: (mappings, strategy = 'confidence') =>
    api.post('/mapping/resolve-conflicts', { mappings, strategy }),
}

// Validation endpoints
export const validationAPI = {
  // Run validation
  validate: (data) => api.post('/validation/validate', data),
  
  // Get validation rules
  getRules: () => api.get('/validation/rules'),
  
  // Create validation rule
  createRule: (data) => api.post('/validation/rules', data),
  
  // Get validation report
  getReport: (mappingId) => api.get(`/validation/report/${mappingId}`),
}

// Pipeline endpoints
export const pipelineAPI = {
  // Run pipeline
  runPipeline: (data) => api.post('/pipeline/run', data),
  
  // Get pipeline status
  getStatus: (runId) => api.get(`/pipeline/status/${runId}`),
  
  // Get pipeline history
  getHistory: () => api.get('/pipeline/history'),
  
  // Schedule pipeline
  schedulePipeline: (data) => api.post('/pipeline/schedule', data),
}

// Database endpoints
export const databaseAPI = {
  // Get database status
  getStatus: () => api.get('/database/status'),
  
  // Search in specific database
  searchDatabase: (database, query) => 
    api.get(`/database/${database}/search`, { params: { query } }),
  
  // Get database info
  getDatabaseInfo: (database) => api.get(`/database/${database}/info`),
}

// Health check
export const healthCheck = () => api.get('/health')

// Auth endpoints
export const authAPI = {
  login: (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  me: () => api.get('/auth/me')
}

// ---------------------------------------------------------------------------
// Demo-mode overrides. When VITE_DEMO_MODE=true, replace the network-bound
// implementations with in-memory fixtures so the UI is fully explorable
// without a running backend.
// ---------------------------------------------------------------------------
if (IS_DEMO) {
  mappingAPI.getStats = () => demoResponse(mockStats)
  mappingAPI.mapIdentifier = (data) => demoResponse(mockMapping(data), 900)
  mappingAPI.batchMap = (data) =>
    demoResponse({ sessionId: `demo-${Date.now()}`, accepted: (data?.identifierList || []).length })
  mappingAPI.getStats = () => demoResponse(mockStats)
  databaseAPI.getStatus = () => demoResponse(mockDatabaseStatus)
  authAPI.login = () => demoRaw({ token: 'demo-token', user: { email: 'demo@bionexus.dev' } }, 600)
  authAPI.me = () => demoRaw({ email: 'demo@bionexus.dev' })
}

// Export the api instance for custom requests
export default api 