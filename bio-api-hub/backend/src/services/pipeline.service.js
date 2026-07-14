const winston = require('winston');
const Bull = require('bull');
const { getDB } = require('../utils/database');
const { getIO } = require('../utils/socket');
const mappingService = require('./mapping.service');
const validationService = require('./validation.service');
const { cacheService } = require('./cache.service');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'pipeline-service' }
});

// Pipeline types and configurations
const PIPELINE_TYPES = {
  MAPPING: 'mapping',
  VALIDATION: 'validation',
  ENRICHMENT: 'enrichment',
  QUALITY_CHECK: 'quality_check',
  CROSS_REFERENCE: 'cross_reference',
  CUSTOM: 'custom'
};

const PIPELINE_STATUS = {
  PENDING: 'pending',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  PAUSED: 'paused'
};

class PipelineService {
  constructor() {
    this.pipelines = new Map();
    this.queues = new Map();
    this.initializeQueues();
  }

  initializeQueues() {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: process.env.REDIS_PORT || 6379,
      password: process.env.REDIS_PASSWORD
    };

    // Create queues for different pipeline types
    Object.values(PIPELINE_TYPES).forEach(type => {
      const queue = new Bull(`pipeline-${type}`, { redis: redisConfig });
      
      // Set up queue processors
      queue.process(5, async (job) => {
        return this.processPipelineJob(job);
      });

      // Queue event handlers
      queue.on('completed', (job, result) => {
        logger.info(`Pipeline job completed: ${job.id}`, { result });
        this.emitPipelineUpdate(job.data.pipelineId, 'job_completed', {
          jobId: job.id,
          result
        });
      });

      queue.on('failed', (job, err) => {
        logger.error(`Pipeline job failed: ${job.id}`, { error: err.message });
        this.emitPipelineUpdate(job.data.pipelineId, 'job_failed', {
          jobId: job.id,
          error: err.message
        });
      });

      queue.on('progress', (job, progress) => {
        this.emitPipelineUpdate(job.data.pipelineId, 'job_progress', {
          jobId: job.id,
          progress
        });
      });

      this.queues.set(type, queue);
    });

    logger.info('Pipeline queues initialized');
  }

  async createPipeline(config) {
    const pipelineId = `pipeline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const pipeline = {
      id: pipelineId,
      name: config.name || `Pipeline ${pipelineId}`,
      type: config.type || PIPELINE_TYPES.CUSTOM,
      status: PIPELINE_STATUS.PENDING,
      config: {
        ...config,
        steps: this.normalizePipelineSteps(config.steps || [])
      },
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        createdBy: config.userId || 'system',
        priority: config.priority || 'normal',
        retryPolicy: config.retryPolicy || { attempts: 3, backoff: 'exponential' }
      },
      stats: {
        totalItems: 0,
        processedItems: 0,
        failedItems: 0,
        startTime: null,
        endTime: null,
        duration: null
      },
      results: [],
      errors: []
    };

    // Save to database
    await this.savePipeline(pipeline);
    
    // Store in memory
    this.pipelines.set(pipelineId, pipeline);
    
    // Emit creation event
    this.emitPipelineUpdate(pipelineId, 'created', pipeline);
    
    return pipeline;
  }

  normalizePipelineSteps(steps) {
    return steps.map((step, index) => ({
      id: step.id || `step_${index}`,
      name: step.name || `Step ${index + 1}`,
      type: step.type || 'custom',
      config: step.config || {},
      dependencies: step.dependencies || [],
      retryOnFailure: step.retryOnFailure !== false,
      continueOnError: step.continueOnError || false,
      timeout: step.timeout || 300000, // 5 minutes default
      status: PIPELINE_STATUS.PENDING,
      result: null,
      error: null
    }));
  }

  async executePipeline(pipelineId, data) {
    const pipeline = await this.getPipeline(pipelineId);
    
    if (!pipeline) {
      throw new Error(`Pipeline ${pipelineId} not found`);
    }

    if (pipeline.status === PIPELINE_STATUS.RUNNING) {
      throw new Error(`Pipeline ${pipelineId} is already running`);
    }

    // Update pipeline status
    pipeline.status = PIPELINE_STATUS.RUNNING;
    pipeline.stats.startTime = new Date();
    pipeline.stats.totalItems = Array.isArray(data) ? data.length : 1;
    
    await this.updatePipeline(pipeline);
    
    // Emit start event
    this.emitPipelineUpdate(pipelineId, 'started', {
      totalItems: pipeline.stats.totalItems
    });

    try {
      // Execute pipeline based on type
      let result;
      switch (pipeline.type) {
        case PIPELINE_TYPES.MAPPING:
          result = await this.executeMappingPipeline(pipeline, data);
          break;
        case PIPELINE_TYPES.VALIDATION:
          result = await this.executeValidationPipeline(pipeline, data);
          break;
        case PIPELINE_TYPES.ENRICHMENT:
          result = await this.executeEnrichmentPipeline(pipeline, data);
          break;
        case PIPELINE_TYPES.QUALITY_CHECK:
          result = await this.executeQualityCheckPipeline(pipeline, data);
          break;
        case PIPELINE_TYPES.CROSS_REFERENCE:
          result = await this.executeCrossReferencePipeline(pipeline, data);
          break;
        default:
          result = await this.executeCustomPipeline(pipeline, data);
      }

      // Update pipeline with results
      pipeline.status = PIPELINE_STATUS.COMPLETED;
      pipeline.stats.endTime = new Date();
      pipeline.stats.duration = pipeline.stats.endTime - pipeline.stats.startTime;
      pipeline.results = result;
      
      await this.updatePipeline(pipeline);
      
      // Emit completion event
      this.emitPipelineUpdate(pipelineId, 'completed', {
        results: result,
        stats: pipeline.stats
      });
      
      return pipeline;
    } catch (error) {
      // Handle pipeline failure
      pipeline.status = PIPELINE_STATUS.FAILED;
      pipeline.stats.endTime = new Date();
      pipeline.stats.duration = pipeline.stats.endTime - pipeline.stats.startTime;
      pipeline.errors.push({
        timestamp: new Date(),
        message: error.message,
        stack: error.stack
      });
      
      await this.updatePipeline(pipeline);
      
      // Emit failure event
      this.emitPipelineUpdate(pipelineId, 'failed', {
        error: error.message,
        stats: pipeline.stats
      });
      
      throw error;
    }
  }

  async executeMappingPipeline(pipeline, data) {
    const results = [];
    const batchSize = pipeline.config.batchSize || 10;
    const items = Array.isArray(data) ? data : [data];
    
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (item) => {
          try {
            const mapping = await mappingService.mapIdentifier(
              item.identifier,
              item.sourceDatabase,
              item.targetDatabase,
              item.options || {}
            );
            
            pipeline.stats.processedItems++;
            this.updatePipelineProgress(pipeline);
            
            return {
              success: true,
              input: item,
              mapping
            };
          } catch (error) {
            pipeline.stats.failedItems++;
            this.updatePipelineProgress(pipeline);
            
            return {
              success: false,
              input: item,
              error: error.message
            };
          }
        })
      );
      
      results.push(...batchResults);
    }
    
    return results;
  }

  async executeValidationPipeline(pipeline, data) {
    const results = [];
    const items = Array.isArray(data) ? data : [data];
    
    for (const item of items) {
      try {
        const validation = await validationService.validateIdentifier(
          item.identifier,
          item.database,
          item.options || {}
        );
        
        pipeline.stats.processedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: true,
          input: item,
          validation
        });
      } catch (error) {
        pipeline.stats.failedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: false,
          input: item,
          error: error.message
        });
      }
    }
    
    return results;
  }

  async executeEnrichmentPipeline(pipeline, data) {
    const results = [];
    const items = Array.isArray(data) ? data : [data];
    
    for (const item of items) {
      try {
        // Get all possible mappings
        const mappings = await mappingService.findAllMappings(
          item.identifier,
          item.sourceDatabase
        );
        
        // Get validation data
        const validation = await validationService.validateIdentifier(
          item.identifier,
          item.sourceDatabase
        );
        
        // Get metadata from source database
        const connector = mappingService.connectors[item.sourceDatabase];
        let metadata = {};
        
        if (connector && connector.getInfo) {
          metadata = await connector.getInfo(item.identifier);
        }
        
        const enrichedData = {
          identifier: item.identifier,
          database: item.sourceDatabase,
          mappings,
          validation,
          metadata,
          enrichmentDate: new Date()
        };
        
        pipeline.stats.processedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: true,
          input: item,
          enriched: enrichedData
        });
      } catch (error) {
        pipeline.stats.failedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: false,
          input: item,
          error: error.message
        });
      }
    }
    
    return results;
  }

  async executeQualityCheckPipeline(pipeline, data) {
    const results = [];
    const items = Array.isArray(data) ? data : [data];
    const qualityThreshold = pipeline.config.qualityThreshold || 0.7;
    
    for (const item of items) {
      try {
        const checks = {
          format: await this.checkFormat(item),
          completeness: await this.checkCompleteness(item),
          consistency: await this.checkConsistency(item),
          accuracy: await this.checkAccuracy(item)
        };
        
        const overallScore = Object.values(checks).reduce((sum, check) => sum + check.score, 0) / 4;
        const passed = overallScore >= qualityThreshold;
        
        pipeline.stats.processedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: true,
          input: item,
          qualityCheck: {
            passed,
            score: overallScore,
            threshold: qualityThreshold,
            checks
          }
        });
      } catch (error) {
        pipeline.stats.failedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: false,
          input: item,
          error: error.message
        });
      }
    }
    
    return results;
  }

  async executeCrossReferencePipeline(pipeline, data) {
    const results = [];
    const items = Array.isArray(data) ? data : [data];
    const targetDatabases = pipeline.config.targetDatabases || ['UniProt', 'NCBI', 'ChEMBL', 'PubChem'];
    
    for (const item of items) {
      try {
        const crossReferences = {};
        
        for (const targetDb of targetDatabases) {
          try {
            const mappings = await mappingService.mapIdentifier(
              item.identifier,
              item.sourceDatabase,
              targetDb
            );
            
            if (mappings && mappings.length > 0) {
              crossReferences[targetDb] = mappings;
            }
          } catch (error) {
            logger.warn(`Failed to get cross-reference for ${targetDb}`, error);
          }
        }
        
        pipeline.stats.processedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: true,
          input: item,
          crossReferences
        });
      } catch (error) {
        pipeline.stats.failedItems++;
        this.updatePipelineProgress(pipeline);
        
        results.push({
          success: false,
          input: item,
          error: error.message
        });
      }
    }
    
    return results;
  }

  async executeCustomPipeline(pipeline, data) {
    const results = [];
    const steps = pipeline.config.steps || [];
    
    for (const step of steps) {
      try {
        const stepResult = await this.executeStep(step, data, results);
        step.status = PIPELINE_STATUS.COMPLETED;
        step.result = stepResult;
        
        // Use step result as input for next step if configured
        if (step.config.passResultToNext) {
          data = stepResult;
        }
      } catch (error) {
        step.status = PIPELINE_STATUS.FAILED;
        step.error = error.message;
        
        if (!step.continueOnError) {
          throw error;
        }
      }
      
      await this.updatePipeline(pipeline);
    }
    
    return results;
  }

  async executeStep(step, data, previousResults) {
    // Execute step based on type
    switch (step.type) {
      case 'map':
        return this.executeMapStep(step, data);
      case 'filter':
        return this.executeFilterStep(step, data);
      case 'transform':
        return this.executeTransformStep(step, data);
      case 'aggregate':
        return this.executeAggregateStep(step, data);
      case 'custom':
        return this.executeCustomStep(step, data);
      default:
        throw new Error(`Unknown step type: ${step.type}`);
    }
  }

  async processPipelineJob(job) {
    const { pipelineId, data } = job.data;
    
    try {
      const result = await this.executePipeline(pipelineId, data);
      return result;
    } catch (error) {
      logger.error(`Pipeline job processing failed`, { pipelineId, error: error.message });
      throw error;
    }
  }

  async queuePipeline(pipelineId, data, options = {}) {
    const pipeline = await this.getPipeline(pipelineId);
    
    if (!pipeline) {
      throw new Error(`Pipeline ${pipelineId} not found`);
    }

    const queue = this.queues.get(pipeline.type);
    const job = await queue.add(
      {
        pipelineId,
        data
      },
      {
        priority: options.priority || 0,
        delay: options.delay || 0,
        attempts: options.attempts || 3,
        backoff: options.backoff || { type: 'exponential', delay: 2000 },
        removeOnComplete: options.removeOnComplete !== false,
        removeOnFail: options.removeOnFail !== false
      }
    );

    return {
      jobId: job.id,
      pipelineId,
      status: 'queued'
    };
  }

  async pausePipeline(pipelineId) {
    const pipeline = await this.getPipeline(pipelineId);
    
    if (!pipeline) {
      throw new Error(`Pipeline ${pipelineId} not found`);
    }

    pipeline.status = PIPELINE_STATUS.PAUSED;
    await this.updatePipeline(pipeline);
    
    // Pause associated queue
    const queue = this.queues.get(pipeline.type);
    await queue.pause();
    
    this.emitPipelineUpdate(pipelineId, 'paused', {});
    
    return pipeline;
  }

  async resumePipeline(pipelineId) {
    const pipeline = await this.getPipeline(pipelineId);
    
    if (!pipeline) {
      throw new Error(`Pipeline ${pipelineId} not found`);
    }

    pipeline.status = PIPELINE_STATUS.RUNNING;
    await this.updatePipeline(pipeline);
    
    // Resume associated queue
    const queue = this.queues.get(pipeline.type);
    await queue.resume();
    
    this.emitPipelineUpdate(pipelineId, 'resumed', {});
    
    return pipeline;
  }

  async cancelPipeline(pipelineId) {
    const pipeline = await this.getPipeline(pipelineId);
    
    if (!pipeline) {
      throw new Error(`Pipeline ${pipelineId} not found`);
    }

    pipeline.status = PIPELINE_STATUS.CANCELLED;
    pipeline.stats.endTime = new Date();
    await this.updatePipeline(pipeline);
    
    // Remove associated jobs from queue
    const queue = this.queues.get(pipeline.type);
    const jobs = await queue.getJobs(['waiting', 'active', 'delayed']);
    
    for (const job of jobs) {
      if (job.data.pipelineId === pipelineId) {
        await job.remove();
      }
    }
    
    this.emitPipelineUpdate(pipelineId, 'cancelled', {});
    
    return pipeline;
  }

  async getPipeline(pipelineId) {
    // Check memory cache first
    if (this.pipelines.has(pipelineId)) {
      return this.pipelines.get(pipelineId);
    }

    // Load from database
    try {
      const db = getDB();
      const result = await db('pipeline_runs')
        .where('pipeline_id', pipelineId)
        .first();
      
      if (result) {
        const pipeline = {
          id: result.pipeline_id,
          name: result.name,
          type: result.type,
          status: result.status,
          config: JSON.parse(result.config || '{}'),
          metadata: JSON.parse(result.metadata || '{}'),
          stats: JSON.parse(result.stats || '{}'),
          results: JSON.parse(result.results || '[]'),
          errors: JSON.parse(result.errors || '[]')
        };
        
        this.pipelines.set(pipelineId, pipeline);
        return pipeline;
      }
    } catch (error) {
      logger.error('Failed to load pipeline from database', error);
    }
    
    return null;
  }

  async savePipeline(pipeline) {
    try {
      const db = getDB();
      
      await db('pipeline_runs').insert({
        pipeline_id: pipeline.id,
        name: pipeline.name,
        type: pipeline.type,
        status: pipeline.status,
        config: JSON.stringify(pipeline.config),
        metadata: JSON.stringify(pipeline.metadata),
        stats: JSON.stringify(pipeline.stats),
        results: JSON.stringify(pipeline.results),
        errors: JSON.stringify(pipeline.errors),
        created_at: pipeline.metadata.createdAt,
        updated_at: new Date()
      }).onConflict('pipeline_id').merge();
      
    } catch (error) {
      logger.error('Failed to save pipeline', error);
      throw error;
    }
  }

  async updatePipeline(pipeline) {
    pipeline.metadata.updatedAt = new Date();
    await this.savePipeline(pipeline);
  }

  updatePipelineProgress(pipeline) {
    const progress = (pipeline.stats.processedItems / pipeline.stats.totalItems) * 100;
    
    this.emitPipelineUpdate(pipeline.id, 'progress', {
      processedItems: pipeline.stats.processedItems,
      totalItems: pipeline.stats.totalItems,
      failedItems: pipeline.stats.failedItems,
      progress: Math.round(progress)
    });
  }

  async getPipelineHistory(filters = {}) {
    try {
      const db = getDB();
      let query = db('pipeline_runs').select('*');
      
      if (filters.type) {
        query = query.where('type', filters.type);
      }
      
      if (filters.status) {
        query = query.where('status', filters.status);
      }
      
      if (filters.userId) {
        query = query.whereRaw("metadata->>'createdBy' = ?", [filters.userId]);
      }
      
      if (filters.startDate) {
        query = query.where('created_at', '>=', filters.startDate);
      }
      
      if (filters.endDate) {
        query = query.where('created_at', '<=', filters.endDate);
      }
      
      const results = await query
        .orderBy('created_at', 'desc')
        .limit(filters.limit || 100);
      
      return results.map(r => ({
        id: r.pipeline_id,
        name: r.name,
        type: r.type,
        status: r.status,
        stats: JSON.parse(r.stats || '{}'),
        createdAt: r.created_at,
        updatedAt: r.updated_at
      }));
    } catch (error) {
      logger.error('Failed to get pipeline history', error);
      return [];
    }
  }

  async getQueueStats() {
    const stats = {};
    
    for (const [type, queue] of this.queues) {
      const counts = await queue.getJobCounts();
      stats[type] = {
        waiting: counts.waiting,
        active: counts.active,
        completed: counts.completed,
        failed: counts.failed,
        delayed: counts.delayed,
        paused: await queue.isPaused()
      };
    }
    
    return stats;
  }

  // Helper methods for quality checks
  async checkFormat(item) {
    const validation = await validationService.validateFormat(
      item.identifier,
      item.database
    );
    
    return {
      score: validation.confidence,
      message: validation.message,
      valid: validation.valid
    };
  }

  async checkCompleteness(item) {
    const requiredFields = ['identifier', 'database'];
    const missingFields = requiredFields.filter(field => !item[field]);
    
    return {
      score: 1 - (missingFields.length / requiredFields.length),
      message: missingFields.length === 0 ? 'All required fields present' : `Missing: ${missingFields.join(', ')}`,
      missingFields
    };
  }

  async checkConsistency(item) {
    // Check if identifier format matches expected pattern for database
    const formatCheck = await this.checkFormat(item);
    
    return {
      score: formatCheck.score,
      message: formatCheck.message,
      consistent: formatCheck.valid
    };
  }

  async checkAccuracy(item) {
    // Verify identifier exists in database
    const validation = await validationService.validateExistence(
      item.identifier,
      item.database
    );
    
    return {
      score: validation.confidence,
      message: validation.message,
      exists: validation.valid
    };
  }

  emitPipelineUpdate(pipelineId, event, data) {
    const io = getIO();
    if (io) {
      io.emit('pipeline:update', {
        pipelineId,
        event,
        data,
        timestamp: new Date()
      });
    }
  }
}

module.exports = new PipelineService(); 