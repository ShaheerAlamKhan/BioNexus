import { useCallback, useEffect, useRef } from 'react'
import { io } from 'socket.io-client'
import { create } from 'zustand'
import toast from 'react-hot-toast'
import { IS_DEMO } from '../services/api.service'

const SOCKET_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:3000'

// WebSocket store using Zustand
const useWebSocketStore = create((set, get) => ({
  socket: null,
  isConnected: false,
  listeners: new Map(),
  
  setSocket: (socket) => set({ socket }),
  setConnected: (isConnected) => set({ isConnected }),
  
  addListener: (event, callback) => {
    set(state => {
      const listeners = new Map(state.listeners)
      if (!listeners.has(event)) {
        listeners.set(event, new Set())
      }
      const eventListeners = new Set(listeners.get(event))
      eventListeners.add(callback)
      listeners.set(event, eventListeners)
      return { listeners }
    })
  },
  
  removeListener: (event, callback) => {
    set(state => {
      const listeners = new Map(state.listeners)
      if (listeners.has(event)) {
        const eventListeners = new Set(listeners.get(event))
        eventListeners.delete(callback)
        if (eventListeners.size === 0) {
          listeners.delete(event)
        } else {
          listeners.set(event, eventListeners)
        }
        return { listeners }
      }
      return state
    })
  },
  
  emit: (event, data) => {
    const socket = get().socket
    if (socket && socket.connected) {
      socket.emit(event, data)
    }
  },
}))

// Singleton WebSocket manager
let socketInstance = null

export const useWebSocket = () => {
  const { 
    socket, 
    isConnected, 
    setSocket, 
    setConnected, 
    addListener, 
    removeListener, 
    emit 
  } = useWebSocketStore()
  
  const connect = useCallback(() => {
    // In demo mode there is no backend to connect to; report a healthy
    // "live" state so the UI reads cleanly without a real socket.
    if (IS_DEMO) {
      setConnected(true)
      return
    }

    if (socketInstance?.connected) return

    if (!socketInstance) {
      socketInstance = io(SOCKET_URL, {
        transports: ['websocket'],
        reconnection: true,
        reconnectionAttempts: 5,
        reconnectionDelay: 1000,
      })
      
      socketInstance.on('connect', () => {
        console.log('WebSocket connected')
        setConnected(true)
        toast.success('Real-time updates connected')
      })
      
      socketInstance.on('disconnect', () => {
        console.log('WebSocket disconnected')
        setConnected(false)
      })
      
      socketInstance.on('error', (error) => {
        console.error('WebSocket error:', error)
        toast.error('WebSocket connection error')
      })
      
      // Set up global event listeners
      socketInstance.onAny((event, ...args) => {
        const listeners = useWebSocketStore.getState().listeners
        if (listeners.has(event)) {
          listeners.get(event).forEach(callback => {
            try {
              callback(...args)
            } catch (error) {
              console.error(`Error in ${event} listener:`, error)
            }
          })
        }
      })
      
      setSocket(socketInstance)
    }
  }, [setSocket, setConnected])
  
  const disconnect = useCallback(() => {
    if (socketInstance) {
      socketInstance.disconnect()
      socketInstance = null
      setSocket(null)
      setConnected(false)
    }
  }, [setSocket, setConnected])
  
  const subscribe = useCallback((event, callback) => {
    addListener(event, callback)
    
    // Return unsubscribe function
    return () => {
      removeListener(event, callback)
    }
  }, [addListener, removeListener])
  
  return {
    socket,
    isConnected,
    connect,
    disconnect,
    subscribe,
    emit,
  }
}

// Specific hooks for different features
export const useMappingUpdates = (onUpdate) => {
  const { subscribe } = useWebSocket()
  
  useEffect(() => {
    if (!onUpdate) return
    
    const unsubscribe = subscribe('mapping:update', onUpdate)
    return unsubscribe
  }, [subscribe, onUpdate])
}

export const useBatchProgress = (sessionId, onProgress) => {
  const { subscribe, emit } = useWebSocket()
  
  useEffect(() => {
    if (!sessionId || !onProgress) return
    
    // Create a stable callback
    const handleProgress = (data) => {
      if (data.sessionId === sessionId) {
        onProgress(data)
      }
    }
    
    // Subscribe to batch progress
    const unsubscribe = subscribe('batch:progress', handleProgress)
    
    // Join batch room
    emit('subscribe:batch', sessionId)
    
    return () => {
      unsubscribe()
      emit('unsubscribe:batch', sessionId)
    }
  }, [sessionId, subscribe, emit, onProgress])
}

export const useValidationUpdates = (validationId, onUpdate) => {
  const { subscribe, emit } = useWebSocket()
  
  useEffect(() => {
    if (!validationId || !onUpdate) return
    
    const handleUpdate = (data) => {
      if (data.validationId === validationId) {
        onUpdate(data)
      }
    }
    
    const unsubscribe = subscribe('validation:update', handleUpdate)
    
    emit('subscribe:validation', validationId)
    
    return () => {
      unsubscribe()
      emit('unsubscribe:validation', validationId)
    }
  }, [validationId, subscribe, emit, onUpdate])
}

export const usePipelineUpdates = (pipelineId, onUpdate) => {
  const { subscribe, emit } = useWebSocket()
  
  useEffect(() => {
    if (!pipelineId || !onUpdate) return
    
    const handleUpdate = (data) => {
      if (data.pipelineId === pipelineId) {
        onUpdate(data)
      }
    }
    
    const unsubscribe = subscribe('pipeline:update', handleUpdate)
    
    emit('subscribe:pipeline', pipelineId)
    
    return () => {
      unsubscribe()
      emit('unsubscribe:pipeline', pipelineId)
    }
  }, [pipelineId, subscribe, emit, onUpdate])
} 