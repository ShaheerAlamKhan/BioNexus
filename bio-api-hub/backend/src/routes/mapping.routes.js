const express = require('express');
const { body, query, param, validationResult } = require('express-validator');
const mappingService = require('../services/mapping.service');
const { asyncHandler, ValidationError } = require('../middleware/error.middleware');
const rateLimitMiddleware = require('../middleware/rateLimit.middleware');
const winston = require('winston');

const router = express.Router();

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'mapping-routes' }
});

/**
 * Validation middleware
 */
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Validation failed', errors.array());
  }
  next();
};

/**
 * POST /api/v1/mapping/map
 * Map a single identifier
 */
router.post('/map',
  [
    body('sourceId').notEmpty().withMessage('Source ID is required'),
    body('sourceDB').notEmpty().withMessage('Source database is required'),
    body('targetDB').notEmpty().withMessage('Target database is required'),
    body('priority').optional().isIn(['biothings', 'direct', 'both']),
    body('useCache').optional().isBoolean(),
    body('saveToDB').optional().isBoolean()
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { sourceId, sourceDB, targetDB, ...options } = req.body;
    
    logger.info('Mapping request', { 
      sourceId, 
      sourceDB, 
      targetDB,
      userId: req.user?.id 
    });

    const result = await mappingService.mapIdentifier(
      sourceId,
      sourceDB,
      targetDB,
      options
    );

    res.json({
      success: true,
      data: result,
      request: {
        sourceId,
        sourceDB,
        targetDB
      }
    });
  })
);

/**
 * POST /api/v1/mapping/batch-map
 * Map multiple identifiers
 */
router.post('/batch-map',
  rateLimitMiddleware.batch,
  [
    body('identifierList').isArray().withMessage('Identifier list must be an array'),
    body('identifierList').custom(val => val.length <= 1000)
      .withMessage('Maximum 1000 identifiers per batch'),
    body('sourceDB').notEmpty().withMessage('Source database is required'),
    body('targetDBs').isArray().withMessage('Target databases must be an array'),
    body('chunkSize').optional().isInt({ min: 1, max: 100 }),
    body('sessionId').optional().isString()
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { identifierList, sourceDB, targetDBs, ...options } = req.body;
    
    logger.info('Batch mapping request', { 
      count: identifierList.length,
      sourceDB,
      targetDBs,
      userId: req.user?.id
    });

    // Generate session ID if not provided
    const sessionId = options.sessionId || `batch-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    options.sessionId = sessionId;

    // Start batch processing
    const result = await mappingService.batchMapIdentifiers(
      identifierList,
      sourceDB,
      targetDBs,
      options
    );

    res.json({
      success: true,
      data: result,
      sessionId,
      request: {
        count: identifierList.length,
        sourceDB,
        targetDBs
      }
    });
  })
);

/**
 * GET /api/v1/mapping/history/:sourceId
 * Get mapping history for an identifier
 */
router.get('/history/:sourceId',
  [
    param('sourceId').notEmpty(),
    query('sourceDB').notEmpty().withMessage('Source database is required'),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { sourceId } = req.params;
    const { sourceDB, limit = 50 } = req.query;

    const history = await mappingService.getMappingHistory(sourceId, sourceDB, limit);

    res.json({
      success: true,
      data: history,
      request: {
        sourceId,
        sourceDB,
        limit
      }
    });
  })
);

/**
 * POST /api/v1/mapping/validate-mapping
 * Validate an existing mapping
 */
router.post('/validate-mapping',
  [
    body('sourceId').notEmpty(),
    body('sourceDB').notEmpty(),
    body('targetId').notEmpty(),
    body('targetDB').notEmpty()
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { sourceId, sourceDB, targetId, targetDB } = req.body;

    const isValid = await mappingService.validateMapping(
      sourceId,
      sourceDB,
      targetId,
      targetDB
    );

    res.json({
      success: true,
      data: {
        isValid,
        mapping: {
          sourceId,
          sourceDB,
          targetId,
          targetDB
        }
      }
    });
  })
);

/**
 * POST /api/v1/mapping/find-all
 * Find all possible mappings for an identifier
 */
router.post('/find-all',
  [
    body('identifier').notEmpty().withMessage('Identifier is required'),
    body('saveToDB').optional().isBoolean()
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { identifier, saveToDB = false } = req.body;

    logger.info('Find all mappings request', { 
      identifier,
      userId: req.user?.id
    });

    const result = await mappingService.findAllMappings(identifier, { saveToDB });

    res.json({
      success: true,
      data: result
    });
  })
);

/**
 * GET /api/v1/mapping/stats
 * Get mapping statistics
 */
router.get('/stats',
  [
    query('timeRange').optional().matches(/^\d+[dhm]$/)
      .withMessage('Time range format: 30d, 24h, 60m')
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { timeRange = '30d' } = req.query;

    const stats = await mappingService.getMappingStats(timeRange);

    res.json({
      success: true,
      data: stats
    });
  })
);

/**
 * GET /api/v1/mapping/search
 * Search mappings
 */
router.get('/search',
  [
    query('sourceId').optional(),
    query('targetId').optional(),
    query('sourceDatabase').optional(),
    query('targetDatabase').optional(),
    query('minConfidence').optional().isFloat({ min: 0, max: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
    query('sortBy').optional().isIn(['created_at', 'confidence_score', 'source_id']),
    query('sortOrder').optional().isIn(['asc', 'desc'])
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const searchQuery = {
      sourceId: req.query.sourceId,
      targetId: req.query.targetId,
      sourceDatabase: req.query.sourceDatabase,
      targetDatabase: req.query.targetDatabase,
      minConfidence: req.query.minConfidence
    };

    const options = {
      limit: parseInt(req.query.limit) || 50,
      offset: parseInt(req.query.offset) || 0,
      sortBy: req.query.sortBy || 'created_at',
      sortOrder: req.query.sortOrder || 'desc'
    };

    const result = await mappingService.searchMappings(searchQuery, options);

    res.json({
      success: true,
      data: result.results,
      pagination: result.pagination
    });
  })
);

/**
 * POST /api/v1/mapping/resolve-conflicts
 * Resolve conflicts between multiple mapping sources
 */
router.post('/resolve-conflicts',
  [
    body('mappings').isArray().withMessage('Mappings must be an array'),
    body('strategy').optional().isIn(['confidence', 'source', 'manual'])
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { mappings, strategy = 'confidence' } = req.body;

    const resolved = await mappingService.resolveConflicts(mappings, strategy);

    res.json({
      success: true,
      data: {
        resolved,
        strategy,
        originalCount: mappings.length,
        resolvedCount: resolved.length
      }
    });
  })
);

/**
 * WebSocket endpoint for real-time updates
 */
router.get('/ws-info', (req, res) => {
  res.json({
    success: true,
    data: {
      websocket: {
        url: process.env.FRONTEND_URL || 'http://localhost:5173',
        events: [
          'mapping:complete',
          'batch:progress',
          'validation:complete'
        ]
      }
    }
  });
});

module.exports = router; 