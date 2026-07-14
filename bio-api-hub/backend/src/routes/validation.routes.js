const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const validationService = require('../services/validation.service');
const authMiddleware = require('../middleware/auth.middleware');
const rateLimitMiddleware = require('../middleware/rateLimit.middleware');
const { asyncHandler } = require('../middleware/error.middleware');

const router = express.Router();

// Validate single identifier
router.post('/validate',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    body('identifier').notEmpty().withMessage('Identifier is required'),
    body('database').notEmpty().withMessage('Database is required'),
    body('options').optional().isObject()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { identifier, database, options } = req.body;
    
    const result = await validationService.validateIdentifier(
      identifier,
      database,
      options
    );
    
    res.json({
      success: true,
      validation: result
    });
  })
);

// Batch validate identifiers
router.post('/batch-validate',
  authMiddleware.optional,
  rateLimitMiddleware.batch,
  [
    body('identifiers').isArray().withMessage('Identifiers must be an array'),
    body('identifiers.*').notEmpty().withMessage('Invalid identifier in array'),
    body('database').notEmpty().withMessage('Database is required'),
    body('options').optional().isObject()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { identifiers, database, options } = req.body;
    
    if (identifiers.length > 1000) {
      return res.status(400).json({ 
        error: 'Too many identifiers. Maximum 1000 allowed per batch.' 
      });
    }
    
    const result = await validationService.batchValidate(
      identifiers,
      database,
      options
    );
    
    res.json({
      success: true,
      batchValidation: result
    });
  })
);

// Get validation history for an identifier
router.get('/history/:identifier',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    param('identifier').notEmpty(),
    query('database').optional()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { identifier } = req.params;
    const { database } = req.query;
    
    const history = await validationService.getValidationHistory(
      identifier,
      database
    );
    
    res.json({
      success: true,
      identifier,
      database,
      history
    });
  })
);

// Validate identifier format only
router.post('/validate-format',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    body('identifier').notEmpty().withMessage('Identifier is required'),
    body('database').notEmpty().withMessage('Database is required')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { identifier, database } = req.body;
    
    const result = await validationService.validateFormat(identifier, database);
    
    res.json({
      success: true,
      formatValidation: result
    });
  })
);

// Check data quality
router.post('/check-quality',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    body('data').isObject().withMessage('Data must be an object')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { data } = req.body;
    
    const result = await validationService.validateDataQuality(data);
    
    res.json({
      success: true,
      qualityCheck: result
    });
  })
);

// Create custom validation rule
router.post('/rules',
  authMiddleware.required,
  authMiddleware.requireRole('admin'),
  [
    body('ruleName').notEmpty().withMessage('Rule name is required'),
    body('ruleConfig').isObject().withMessage('Rule config must be an object')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { ruleName, ruleConfig } = req.body;
    
    const result = await validationService.createCustomRule(ruleName, ruleConfig);
    
    res.json({
      success: true,
      rule: result
    });
  })
);

// Get validation rules
router.get('/rules',
  authMiddleware.optional,
  rateLimitMiddleware,
  asyncHandler(async (req, res) => {
    const rules = await validationService.getRules();
    
    res.json({
      success: true,
      rules
    });
  })
);

// Get supported identifier schemas
router.get('/schemas',
  authMiddleware.optional,
  rateLimitMiddleware,
  asyncHandler(async (req, res) => {
    const schemas = {
      uniprot: {
        pattern: '^[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$',
        example: 'P12345',
        description: 'UniProt accession number'
      },
      ncbi_gene: {
        pattern: '^[0-9]+$',
        example: '7157',
        description: 'NCBI Gene ID (numeric)'
      },
      ncbi_protein: {
        pattern: '^[A-Z]{2,}_[0-9]+(\\.[0-9]+)?$',
        example: 'NP_000001.1',
        description: 'NCBI Protein accession'
      },
      pubmed: {
        pattern: '^[0-9]+$',
        example: '12345678',
        description: 'PubMed ID (numeric)'
      },
      chembl: {
        pattern: '^CHEMBL[0-9]+$',
        example: 'CHEMBL25',
        description: 'ChEMBL compound ID'
      },
      pubchem: {
        pattern: '^[0-9]+$',
        example: '2244',
        description: 'PubChem compound ID (numeric)'
      },
      ensembl: {
        pattern: '^ENS[A-Z]+[0-9]+$',
        example: 'ENSG00000141510',
        description: 'Ensembl gene ID'
      },
      refseq: {
        pattern: '^[NX][MRP]_[0-9]+(\\.[0-9]+)?$',
        example: 'NM_000546.5',
        description: 'RefSeq accession'
      },
      smiles: {
        pattern: 'Complex pattern - see documentation',
        example: 'CC(=O)Oc1ccccc1C(=O)O',
        description: 'SMILES chemical structure notation'
      },
      inchikey: {
        pattern: '^[A-Z]{14}-[A-Z]{10}-[A-Z]$',
        example: 'BSYNRYMUTXBXSQ-UHFFFAOYSA-N',
        description: 'InChI Key for chemical compounds'
      }
    };
    
    res.json({
      success: true,
      schemas
    });
  })
);

// Get validation statistics
router.get('/stats',
  authMiddleware.optional,
  rateLimitMiddleware,
  [
    query('database').optional(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601()
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { database, startDate, endDate } = req.query;
    
    const stats = await validationService.getValidationStats({
      database,
      startDate,
      endDate
    });
    
    res.json({
      success: true,
      stats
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
        'validation:update',
        'validation:started',
        'validation:completed',
        'validation:error',
        'validation:batch_started',
        'validation:batch_progress',
        'validation:batch_completed'
      ],
      description: 'Connect to WebSocket for real-time validation updates'
    });
  })
);

module.exports = router; 