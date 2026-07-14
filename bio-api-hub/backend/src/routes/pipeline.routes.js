const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const pipelineService = require('../services/pipeline.service');
const authMiddleware = require('../middleware/auth.middleware');
const rateLimitMiddleware = require('../middleware/rateLimit.middleware');
const { asyncHandler } = require('../middleware/error.middleware');

const router = express.Router();

// Create a new pipeline
router.post('/create',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    body('name').optional().isString(),
    body('type').notEmpty().withMessage('Pipeline type is required'),
    body('config').isObject().withMessage('Pipeline config must be an object')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const pipelineConfig = {
      ...req.body,
      userId: req.user?.id || 'anonymous'
    };
    
    const pipeline = await pipelineService.createPipeline(pipelineConfig);
    
    res.json({
      success: true,
      pipeline
    });
  })
);

// Execute a pipeline
router.post('/:pipelineId/execute',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    param('pipelineId').notEmpty(),
    body('data').notEmpty().withMessage('Pipeline data is required')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { pipelineId } = req.params;
    const { data } = req.body;
    
    const result = await pipelineService.executePipeline(pipelineId, data);
    
    res.json({
      success: true,
      pipeline: result
    });
  })
);

// Queue a pipeline for execution
router.post('/:pipelineId/queue',
  authMiddleware.optional,
  rateLimitMiddleware.batch,
  [
    param('pipelineId').notEmpty(),
    body('data').notEmpty().withMessage('Pipeline data is required'),
    body('options').optional().isObject()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { pipelineId } = req.params;
    const { data, options } = req.body;
    
    const result = await pipelineService.queuePipeline(pipelineId, data, options);
    
    res.json({
      success: true,
      queue: result
    });
  })
);

// Get pipeline status
router.get('/:pipelineId',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    param('pipelineId').notEmpty()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { pipelineId } = req.params;
    
    const pipeline = await pipelineService.getPipeline(pipelineId);
    
    if (!pipeline) {
      return res.status(404).json({
        success: false,
        error: 'Pipeline not found'
      });
    }
    
    res.json({
      success: true,
      pipeline
    });
  })
);

// Pause a running pipeline
router.post('/:pipelineId/pause',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    param('pipelineId').notEmpty()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { pipelineId } = req.params;
    
    const result = await pipelineService.pausePipeline(pipelineId);
    
    res.json({
      success: true,
      pipeline: result
    });
  })
);

// Resume a paused pipeline
router.post('/:pipelineId/resume',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    param('pipelineId').notEmpty()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { pipelineId } = req.params;
    
    const result = await pipelineService.resumePipeline(pipelineId);
    
    res.json({
      success: true,
      pipeline: result
    });
  })
);

// Cancel a pipeline
router.post('/:pipelineId/cancel',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    param('pipelineId').notEmpty()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { pipelineId } = req.params;
    
    const result = await pipelineService.cancelPipeline(pipelineId);
    
    res.json({
      success: true,
      pipeline: result
    });
  })
);

// Get pipeline history
router.get('/history',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    query('type').optional(),
    query('status').optional(),
    query('userId').optional(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('limit').optional().isInt({ min: 1, max: 1000 })
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const filters = req.query;
    
    const history = await pipelineService.getPipelineHistory(filters);
    
    res.json({
      success: true,
      history
    });
  })
);

// Get queue statistics
router.get('/queues/stats',
  authMiddleware.optional,
  rateLimitMiddleware,
  asyncHandler(async (req, res) => {
    const stats = await pipelineService.getQueueStats();
    
    res.json({
      success: true,
      stats
    });
  })
);

// Get available pipeline types
router.get('/types',
  authMiddleware.optional,
  rateLimitMiddleware,
  asyncHandler(async (req, res) => {
    const types = {
      mapping: {
        name: 'Mapping Pipeline',
        description: 'Maps identifiers between databases',
        requiredFields: ['identifier', 'sourceDatabase', 'targetDatabase'],
        optionalFields: ['options']
      },
      validation: {
        name: 'Validation Pipeline',
        description: 'Validates identifiers and data quality',
        requiredFields: ['identifier', 'database'],
        optionalFields: ['options']
      },
      enrichment: {
        name: 'Enrichment Pipeline',
        description: 'Enriches identifiers with metadata and cross-references',
        requiredFields: ['identifier', 'sourceDatabase'],
        optionalFields: ['targetDatabases']
      },
      quality_check: {
        name: 'Quality Check Pipeline',
        description: 'Performs comprehensive quality checks on data',
        requiredFields: ['identifier', 'database'],
        optionalFields: ['qualityThreshold']
      },
      cross_reference: {
        name: 'Cross-Reference Pipeline',
        description: 'Finds all cross-references for identifiers',
        requiredFields: ['identifier', 'sourceDatabase'],
        optionalFields: ['targetDatabases']
      },
      custom: {
        name: 'Custom Pipeline',
        description: 'Custom pipeline with user-defined steps',
        requiredFields: ['steps'],
        optionalFields: ['config']
      }
    };
    
    res.json({
      success: true,
      types
    });
  })
);

// Create a mapping pipeline preset
router.post('/presets/mapping',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    body('name').optional().isString(),
    body('sourceDatabase').notEmpty().withMessage('Source database is required'),
    body('targetDatabases').isArray().withMessage('Target databases must be an array'),
    body('batchSize').optional().isInt({ min: 1, max: 1000 })
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, sourceDatabase, targetDatabases, batchSize } = req.body;
    
    const pipelineConfig = {
      name: name || `Mapping from ${sourceDatabase}`,
      type: 'mapping',
      config: {
        sourceDatabase,
        targetDatabases,
        batchSize: batchSize || 10
      }
    };
    
    const pipeline = await pipelineService.createPipeline(pipelineConfig);
    
    res.json({
      success: true,
      pipeline
    });
  })
);

// Create an enrichment pipeline preset
router.post('/presets/enrichment',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    body('name').optional().isString(),
    body('databases').isArray().withMessage('Databases must be an array')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, databases } = req.body;
    
    const pipelineConfig = {
      name: name || 'Data Enrichment Pipeline',
      type: 'enrichment',
      config: {
        databases
      }
    };
    
    const pipeline = await pipelineService.createPipeline(pipelineConfig);
    
    res.json({
      success: true,
      pipeline
    });
  })
);

// WebSocket info endpoint
router.get('/ws-info',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      wsEndpoint: '/ws',
      events: [
        'pipeline:update',
        'pipeline:created',
        'pipeline:started',
        'pipeline:completed',
        'pipeline:failed',
        'pipeline:progress',
        'pipeline:paused',
        'pipeline:resumed',
        'pipeline:cancelled',
        'pipeline:job_completed',
        'pipeline:job_failed',
        'pipeline:job_progress'
      ],
      description: 'Connect to WebSocket for real-time pipeline updates'
    });
  })
);

module.exports = router; 