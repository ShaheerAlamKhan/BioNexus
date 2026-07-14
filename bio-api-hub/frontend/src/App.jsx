import { Routes, Route, Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Mapping from './pages/Mapping'
import BatchMapping from './pages/BatchMapping'
import Validation from './pages/Validation'
import Pipeline from './pages/Pipeline'
import DatabaseStatus from './pages/DatabaseStatus'
import { useWebSocket } from './hooks/useWebSocket'

function App() {
  // Initialize WebSocket connection
  const { connect } = useWebSocket()
  
  useEffect(() => {
    connect()
  }, [connect])

  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="mapping" element={<Mapping />} />
        <Route path="batch-mapping" element={<BatchMapping />} />
        <Route path="validation" element={<Validation />} />
        <Route path="pipeline" element={<Pipeline />} />
        <Route path="database-status" element={<DatabaseStatus />} />
        <Route path="login" element={<Login />} />
      </Route>
    </Routes>
  )
}

export default App 