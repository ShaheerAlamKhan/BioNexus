require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const { createServer } = require('http');
const { Server } = require('socket.io');
const winston = require('winston');

// Import middleware
const rateLimitMiddleware = require('./middleware/rateLimit.middleware');
const { errorHandler } = require('./middleware/error.middleware');
const authMiddleware = require('./middleware/auth.middleware');

// Import routes
const mappingRoutes = require('./routes/mapping.routes');
const validationRoutes = require('./routes/validation.routes');
const pipelineRoutes = require('./routes/pipeline.routes');
const databaseRoutes = require('./routes/database.routes');
const authRoutes = require('./routes/auth.routes');

// Import services
const { initializeRedis } = require('./services/cache.service');
const { initializeDatabase } = require('./utils/database');
const { setIO } = require('./utils/socket');

// Initialize Express app
const app = express();
const server = createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true
  }
});

// Set Socket.io instance globally
setIO(io);

// Configure Winston logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'bio-api-hub' },
  transports: [
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' }),
    new winston.transports.Console({
      format: winston.format.simple()
    })
  ]
});

// Middleware
app.use(helmet());
app.use(compression());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(rateLimitMiddleware);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    services: {
      database: 'connected',
      redis: 'connected'
    }
  });
});

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/mapping', authMiddleware.optional, mappingRoutes);
app.use('/api/v1/validation', authMiddleware.optional, validationRoutes);
app.use('/api/v1/pipeline', authMiddleware.required, pipelineRoutes);
app.use('/api/v1/database', authMiddleware.optional, databaseRoutes);

// WebSocket connection handling
io.on('connection', (socket) => {
  logger.info('New WebSocket connection', { socketId: socket.id });

  socket.on('subscribe:pipeline', (pipelineId) => {
    socket.join(`pipeline:${pipelineId}`);
    logger.info(`Socket ${socket.id} subscribed to pipeline ${pipelineId}`);
  });

  socket.on('subscribe:validation', (validationId) => {
    socket.join(`validation:${validationId}`);
    logger.info(`Socket ${socket.id} subscribed to validation ${validationId}`);
  });

  socket.on('disconnect', () => {
    logger.info('Socket disconnected', { socketId: socket.id });
  });
});

// Make io accessible to other modules
app.set('io', io);

// Error handling middleware (must be last)
app.use(errorHandler);

// Initialize services and start server
const startServer = async () => {
  try {
    // Initialize database
    await initializeDatabase();
    logger.info('Database initialized');

    // Initialize Redis
    await initializeRedis();
    logger.info('Redis initialized');

    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Failed to start server', error);
    process.exit(1);
  }
};

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
  });
});

// Only start the server when running this file directly
if (require.main === module) {
  startServer();
}

module.exports = { app, io }; 