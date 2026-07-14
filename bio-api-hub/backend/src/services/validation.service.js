const winston = require('winston');
const Joi = require('joi');
const { getDB } = require('../utils/database');
const { getIO } = require('../utils/socket');
const { ValidationError } = require('../middleware/error.middleware');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'validation-service' }
});

// Validation schemas for different identifier types
const identifierSchemas = {
  uniprot: Joi.string().regex(/^[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$/),
  ncbi_gene: Joi.number().integer().positive(),
  ncbi_protein: Joi.string().regex(/^[A-Z]{2,}_\d+(\.\d+)?$/),
  pubmed: Joi.number().integer().positive(),
  chembl: Joi.string().regex(/^CHEMBL\d+$/),
  pubchem: Joi.number().integer().positive(),
  ensembl: Joi.string().regex(/^ENS[A-Z]+\d+$/),
  refseq: Joi.string().regex(/^[NX][MRP]_\d+(\.\d+)?$/),
  smiles: Joi.string().custom((value, helpers) => {
    // Basic SMILES validation - check for valid characters
    const validChars = /^[A-Za-z0-9@+\-\[\]()=#$:/.\\%]+$/;
    if (!validChars.test(value)) {
      return helpers.error('Invalid SMILES characters');
    }
    // Check balanced brackets
    const brackets = value.match(/[\[\]()]/g) || [];
    let balance = 0;
    for (const char of brackets) {
      if (char === '[' || char === '(') balance++;
      else if (char === ']' || char === ')') balance--;
      if (balance < 0) return helpers.error('Unbalanced brackets in SMILES');
    }
    if (balance !== 0) return helpers.error('Unbalanced brackets in SMILES');
    return value;
  }),
  inchikey: Joi.string().regex(/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/)
};

// Data quality rules
const qualityRules = {
  completeness: {
    required_fields: ['id', 'source_database', 'target_database'],
    optional_fields: ['name', 'description', 'metadata']
  },
  consistency: {
    date_format: 'ISO8601',
    numeric_precision: 6,
    string_case: 'preserve'
  },
  accuracy: {
    confidence_threshold: 0.7,
    source_reliability: {
      UniProt: 0.95,
      NCBI: 0.93,
      ChEMBL: 0.90,
      PubChem: 0.88,
      BioThings: 0.85
    }
  }
};

class ValidationService {
  constructor() {
    this.validationCache = new Map();
    this.rulesCache = new Map();
    this.loadValidationRules();
  }

  async loadValidationRules() {
    try {
      const db = getDB();
      const rules = await db('validation_rules').select('*').where('active', true);
      
      for (const rule of rules) {
        this.rulesCache.set(rule.rule_name, {
          ...rule,
          config: JSON.parse(rule.config || '{}')
        });
      }
      
      logger.info(`Loaded ${rules.length} validation rules`);
    } catch (error) {
      logger.error('Failed to load validation rules', error);
    }
  }

  async validateIdentifier(identifier, database, options = {}) {
    const startTime = Date.now();
    const validationId = `${database}:${identifier}:${Date.now()}`;
    
    try {
      // Emit validation start
      this.emitValidationUpdate(validationId, 'started', { identifier, database });
      
      // Step 1: Format validation
      const formatValidation = await this.validateFormat(identifier, database);
      
      // Step 2: Existence validation (if connector available)
      const existenceValidation = await this.validateExistence(identifier, database);
      
      // Step 3: Cross-reference validation
      const crossRefValidation = await this.validateCrossReferences(identifier, database);
      
      // Step 4: Data quality validation
      const qualityValidation = await this.validateDataQuality({
        identifier,
        database,
        format: formatValidation,
        existence: existenceValidation,
        crossRefs: crossRefValidation
      });
      
      // Calculate overall validation score
      const validationScore = this.calculateValidationScore({
        format: formatValidation,
        existence: existenceValidation,
        crossRefs: crossRefValidation,
        quality: qualityValidation
      });
      
      // Store validation result
      const result = {
        id: validationId,
        identifier,
        database,
        valid: validationScore.overall >= 0.7,
        score: validationScore,
        details: {
          format: formatValidation,
          existence: existenceValidation,
          crossReferences: crossRefValidation,
          quality: qualityValidation
        },
        timestamp: new Date(),
        duration: Date.now() - startTime
      };
      
      await this.saveValidationResult(result);
      
      // Emit validation complete
      this.emitValidationUpdate(validationId, 'completed', result);
      
      return result;
    } catch (error) {
      logger.error('Validation error', { identifier, database, error: error.message });
      
      const errorResult = {
        id: validationId,
        identifier,
        database,
        valid: false,
        error: error.message,
        timestamp: new Date(),
        duration: Date.now() - startTime
      };
      
      // Emit validation error
      this.emitValidationUpdate(validationId, 'error', errorResult);
      
      throw error;
    }
  }

  async validateFormat(identifier, database) {
    const schema = identifierSchemas[database.toLowerCase()];
    
    if (!schema) {
      return {
        valid: true,
        message: 'No format validation available for this database',
        confidence: 0.5
      };
    }
    
    const validation = schema.validate(identifier);
    
    return {
      valid: !validation.error,
      message: validation.error ? validation.error.message : 'Format is valid',
      confidence: validation.error ? 0 : 1
    };
  }

  async validateExistence(identifier, database) {
    try {
      const mappingService = require('./mapping.service');
      const connector = mappingService.connectors[database];
      
      if (!connector || !connector.validateIdentifier) {
        return {
          valid: true,
          message: 'Existence validation not available',
          confidence: 0.5
        };
      }
      
      const validation = await connector.validateIdentifier(identifier);
      
      return {
        valid: validation.valid,
        message: validation.error || 'Identifier exists in database',
        confidence: validation.valid ? 1 : 0,
        metadata: validation.info
      };
    } catch (error) {
      logger.warn('Existence validation failed', { identifier, database, error: error.message });
      
      return {
        valid: false,
        message: `Existence check failed: ${error.message}`,
        confidence: 0
      };
    }
  }

  async validateCrossReferences(identifier, database) {
    try {
      const mappingService = require('./mapping.service');
      const mappings = await mappingService.findAllMappings(identifier, database);
      
      const crossRefs = {
        count: mappings.length,
        databases: mappings.map(m => m.target_database),
        confidence: Math.min(1, mappings.length / 3) // More cross-refs = higher confidence
      };
      
      return {
        valid: true,
        crossReferences: crossRefs,
        message: `Found ${crossRefs.count} cross-references`,
        confidence: crossRefs.confidence
      };
    } catch (error) {
      logger.warn('Cross-reference validation failed', { identifier, database, error: error.message });
      
      return {
        valid: true,
        crossReferences: { count: 0, databases: [] },
        message: 'Cross-reference check unavailable',
        confidence: 0.5
      };
    }
  }

  async validateDataQuality(data) {
    const qualityChecks = {
      completeness: this.checkCompleteness(data),
      consistency: this.checkConsistency(data),
      accuracy: this.checkAccuracy(data),
      timeliness: this.checkTimeliness(data)
    };
    
    const overallQuality = Object.values(qualityChecks).reduce((sum, check) => sum + check.score, 0) / 4;
    
    return {
      overall: overallQuality,
      checks: qualityChecks,
      recommendations: this.generateQualityRecommendations(qualityChecks)
    };
  }

  checkCompleteness(data) {
    const required = qualityRules.completeness.required_fields;
    const optional = qualityRules.completeness.optional_fields;
    
    const missingRequired = required.filter(field => !data[field]);
    const presentOptional = optional.filter(field => data[field]);
    
    const score = (required.length - missingRequired.length) / required.length * 0.8 +
                  presentOptional.length / optional.length * 0.2;
    
    return {
      score,
      missing: missingRequired,
      optional: presentOptional,
      message: missingRequired.length === 0 ? 'All required fields present' : `Missing fields: ${missingRequired.join(', ')}`
    };
  }

  checkConsistency(data) {
    const issues = [];
    let score = 1.0;
    
    // Check date formats
    if (data.timestamp && !this.isValidISO8601(data.timestamp)) {
      issues.push('Invalid date format');
      score -= 0.2;
    }
    
    // Check identifier consistency
    if (data.format && !data.format.valid) {
      issues.push('Identifier format inconsistent');
      score -= 0.3;
    }
    
    return {
      score: Math.max(0, score),
      issues,
      message: issues.length === 0 ? 'Data is consistent' : `Consistency issues: ${issues.join(', ')}`
    };
  }

  checkAccuracy(data) {
    const sourceReliability = qualityRules.accuracy.source_reliability[data.database] || 0.8;
    const existenceConfidence = data.existence?.confidence || 0.5;
    const crossRefConfidence = data.crossRefs?.confidence || 0.5;
    
    const score = sourceReliability * 0.5 + existenceConfidence * 0.3 + crossRefConfidence * 0.2;
    
    return {
      score,
      sourceReliability,
      factors: {
        source: sourceReliability,
        existence: existenceConfidence,
        crossRefs: crossRefConfidence
      },
      message: score >= 0.8 ? 'High accuracy confidence' : 'Moderate accuracy confidence'
    };
  }

  checkTimeliness(data) {
    if (!data.timestamp) {
      return {
        score: 0.5,
        message: 'No timestamp available'
      };
    }
    
    const age = Date.now() - new Date(data.timestamp).getTime();
    const daysSinceUpdate = age / (1000 * 60 * 60 * 24);
    
    let score = 1.0;
    let message = 'Data is current';
    
    if (daysSinceUpdate > 365) {
      score = 0.3;
      message = 'Data is over 1 year old';
    } else if (daysSinceUpdate > 180) {
      score = 0.6;
      message = 'Data is 6-12 months old';
    } else if (daysSinceUpdate > 90) {
      score = 0.8;
      message = 'Data is 3-6 months old';
    }
    
    return {
      score,
      age: daysSinceUpdate,
      message
    };
  }

  generateQualityRecommendations(qualityChecks) {
    const recommendations = [];
    
    if (qualityChecks.completeness.score < 0.8) {
      recommendations.push({
        type: 'completeness',
        priority: 'high',
        action: `Add missing required fields: ${qualityChecks.completeness.missing.join(', ')}`
      });
    }
    
    if (qualityChecks.consistency.score < 0.8) {
      recommendations.push({
        type: 'consistency',
        priority: 'medium',
        action: 'Fix data consistency issues'
      });
    }
    
    if (qualityChecks.accuracy.score < 0.7) {
      recommendations.push({
        type: 'accuracy',
        priority: 'high',
        action: 'Verify identifier with additional sources'
      });
    }
    
    if (qualityChecks.timeliness.score < 0.6) {
      recommendations.push({
        type: 'timeliness',
        priority: 'medium',
        action: 'Update to latest data version'
      });
    }
    
    return recommendations;
  }

  calculateValidationScore(validations) {
    const weights = {
      format: 0.25,
      existence: 0.35,
      crossRefs: 0.20,
      quality: 0.20
    };
    
    const scores = {
      format: validations.format.confidence || 0,
      existence: validations.existence.confidence || 0,
      crossRefs: validations.crossRefs.confidence || 0,
      quality: validations.quality.overall || 0
    };
    
    const overall = Object.keys(weights).reduce((sum, key) => {
      return sum + (scores[key] * weights[key]);
    }, 0);
    
    return {
      overall,
      components: scores,
      weights
    };
  }

  async saveValidationResult(result) {
    try {
      const db = getDB();
      
      await db('validation_results').insert({
        validation_id: result.id,
        identifier: result.identifier,
        database: result.database,
        is_valid: result.valid,
        score: result.score.overall,
        details: JSON.stringify(result.details),
        error_message: result.error,
        duration_ms: result.duration,
        created_at: result.timestamp
      });
      
      logger.info('Validation result saved', { id: result.id });
    } catch (error) {
      logger.error('Failed to save validation result', error);
    }
  }

  async batchValidate(identifiers, database, options = {}) {
    const results = [];
    const batchId = `batch_${Date.now()}`;
    
    this.emitValidationUpdate(batchId, 'batch_started', {
      total: identifiers.length,
      database
    });
    
    for (let i = 0; i < identifiers.length; i++) {
      try {
        const result = await this.validateIdentifier(identifiers[i], database, options);
        results.push(result);
        
        this.emitValidationUpdate(batchId, 'batch_progress', {
          current: i + 1,
          total: identifiers.length,
          percentage: ((i + 1) / identifiers.length) * 100
        });
      } catch (error) {
        results.push({
          identifier: identifiers[i],
          database,
          valid: false,
          error: error.message
        });
      }
    }
    
    const summary = {
      batchId,
      total: results.length,
      valid: results.filter(r => r.valid).length,
      invalid: results.filter(r => !r.valid).length,
      averageScore: results.reduce((sum, r) => sum + (r.score?.overall || 0), 0) / results.length
    };
    
    this.emitValidationUpdate(batchId, 'batch_completed', {
      summary,
      results
    });
    
    return {
      summary,
      results
    };
  }

  async getValidationHistory(identifier, database = null) {
    try {
      const db = getDB();
      let query = db('validation_results')
        .select('*')
        .where('identifier', identifier)
        .orderBy('created_at', 'desc')
        .limit(50);
      
      if (database) {
        query = query.where('database', database);
      }
      
      const results = await query;
      
      return results.map(r => ({
        ...r,
        details: JSON.parse(r.details || '{}')
      }));
    } catch (error) {
      logger.error('Failed to get validation history', error);
      return [];
    }
  }

  isValidISO8601(dateString) {
    const iso8601Regex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/;
    return iso8601Regex.test(dateString);
  }

  emitValidationUpdate(validationId, status, data) {
    const io = getIO();
    if (io) {
      io.emit('validation:update', {
        validationId,
        status,
        data,
        timestamp: new Date()
      });
    }
  }

  async createCustomRule(ruleName, ruleConfig) {
    try {
      const db = getDB();
      
      const [id] = await db('validation_rules').insert({
        rule_name: ruleName,
        rule_type: ruleConfig.type || 'custom',
        config: JSON.stringify(ruleConfig),
        active: true,
        created_at: new Date()
      }).returning('id');
      
      // Reload rules
      await this.loadValidationRules();
      
      return { id, ruleName, created: true };
    } catch (error) {
      logger.error('Failed to create custom rule', error);
      throw new ValidationError('Failed to create validation rule');
    }
  }
}

module.exports = new ValidationService(); 