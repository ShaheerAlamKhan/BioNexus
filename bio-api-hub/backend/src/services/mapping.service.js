const winston = require('winston');
const biothingsExplorer = require('./biothingsExplorer.service');
const uniprotConnector = require('./database.connectors/uniprot.connector');
const ncbiConnector = require('./database.connectors/ncbi.connector');
const chemblConnector = require('./database.connectors/chembl.connector');
const pubchemConnector = require('./database.connectors/pubchem.connector');
const { cacheService } = require('./cache.service');
const MappingModel = require('../models/mapping.model');
const { getIO } = require('../utils/socket');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'mapping-service' }
});

class MappingService {
  constructor() {
    this.connectors = {
      UniProt: uniprotConnector,
      NCBI: ncbiConnector,
      ChEMBL: chemblConnector,
      PubChem: pubchemConnector
    };
  }

  /**
   * Main mapping function that coordinates between different sources
   */
  async mapIdentifier(sourceId, sourceDB, targetDB, options = {}) {
    const { 
      useCache = true, 
      saveToDB = true, 
      priority = 'biothings' // 'biothings', 'direct', 'both'
    } = options;

    try {
      // Step 1: Check cache if enabled
      if (useCache) {
        const cached = await this.getCachedMapping(sourceId, sourceDB, targetDB);
        if (cached) {
          logger.info('Returning cached mapping', { sourceId, sourceDB, targetDB });
          return cached;
        }
      }

      // Step 2: Check database for existing mapping
      const existingMapping = await MappingModel.findMapping(sourceId, sourceDB, targetDB);
      if (existingMapping && this.isMappingRecent(existingMapping)) {
        logger.info('Returning existing database mapping', { sourceId, sourceDB, targetDB });
        return this.formatMappingResponse(existingMapping);
      }

      // Step 3: Perform new mapping based on priority
      let mappingResult = null;

      if (priority === 'biothings' || priority === 'both') {
        try {
          mappingResult = await biothingsExplorer.mapIdentifier(sourceId, sourceDB, targetDB);
        } catch (error) {
          logger.error('BioThings Explorer mapping failed', { error: error.message });
          if (priority === 'biothings') throw error;
        }
      }

      if ((priority === 'direct' || priority === 'both') && (!mappingResult || mappingResult.mappings.length === 0)) {
        mappingResult = await this.directApiMapping(sourceId, sourceDB, targetDB);
      }

      // Step 4: Validate and save mapping
      if (mappingResult && mappingResult.mappings.length > 0) {
        // Validate the mappings
        const validatedMappings = await this.validateMappings(mappingResult.mappings);
        mappingResult.mappings = validatedMappings;

        // Save to database if enabled
        if (saveToDB) {
          await this.saveMappings(sourceId, sourceDB, mappingResult.mappings);
        }

        // Cache the result
        if (useCache) {
          await this.cacheMapping(sourceId, sourceDB, targetDB, mappingResult);
        }

        // Emit real-time update
        this.emitMappingUpdate(sourceId, sourceDB, targetDB, mappingResult);
      }

      return mappingResult || { mappings: [], cached: false };

    } catch (error) {
      logger.error('Mapping error', {
        sourceId,
        sourceDB,
        targetDB,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Batch mapping with progress tracking
   */
  async batchMapIdentifiers(identifierList, sourceDB, targetDBs, options = {}) {
    const { 
      chunkSize = 50,
      emitProgress = true,
      sessionId = null
    } = options;

    const results = {};
    const errors = {};
    let processed = 0;

    // Process in chunks
    for (let i = 0; i < identifierList.length; i += chunkSize) {
      const chunk = identifierList.slice(i, i + chunkSize);
      
      // Process chunk in parallel
      const chunkPromises = chunk.map(async (identifier) => {
        const identifierResults = {};
        
        for (const targetDB of targetDBs) {
          try {
            const result = await this.mapIdentifier(identifier, sourceDB, targetDB, options);
            identifierResults[targetDB] = result.mappings;
          } catch (error) {
            identifierResults[targetDB] = { error: error.message };
          }
        }
        
        results[identifier] = identifierResults;
        processed++;
        
        // Emit progress if enabled
        if (emitProgress && sessionId) {
          this.emitBatchProgress(sessionId, {
            total: identifierList.length,
            processed,
            percentage: Math.round((processed / identifierList.length) * 100)
          });
        }
      });

      await Promise.all(chunkPromises);
    }

    return {
      results,
      errors,
      summary: {
        total: identifierList.length,
        successful: Object.keys(results).length,
        failed: Object.keys(errors).length
      }
    };
  }

  /**
   * Direct API mapping using database-specific connectors
   */
  async directApiMapping(sourceId, sourceDB, targetDB) {
    const sourceConnector = this.connectors[sourceDB];
    
    if (!sourceConnector) {
      logger.warn(`No direct connector available for ${sourceDB}`);
      return { mappings: [], cached: false };
    }

    try {
      // Get cross-references from source database
      const xrefs = await sourceConnector.getCrossReferences(sourceId, [targetDB]);
      
      const mappings = xrefs
        .filter(xref => xref.database === targetDB)
        .map(xref => ({
          targetId: xref.id,
          targetDB: targetDB,
          confidence: 0.8, // Default confidence for direct API mappings
          source: 'direct_api',
          metadata: {
            properties: xref.properties || {}
          }
        }));

      return { mappings, cached: false };
    } catch (error) {
      logger.error('Direct API mapping failed', { 
        sourceId, 
        sourceDB, 
        targetDB, 
        error: error.message 
      });
      return { mappings: [], cached: false };
    }
  }

  /**
   * Validate mappings by checking if target IDs exist
   */
  async validateMappings(mappings) {
    const validatedMappings = [];

    for (const mapping of mappings) {
      try {
        const targetConnector = this.connectors[mapping.targetDB];
        
        if (targetConnector && targetConnector.validateIdentifier) {
          const isValid = await targetConnector.validateIdentifier(mapping.targetId);
          
          if (isValid) {
            mapping.validated = true;
            mapping.validatedAt = new Date().toISOString();
            validatedMappings.push(mapping);
          }
        } else {
          // If no validator available, include the mapping but mark as unvalidated
          mapping.validated = false;
          validatedMappings.push(mapping);
        }
      } catch (error) {
        logger.warn('Validation failed for mapping', { 
          mapping, 
          error: error.message 
        });
        mapping.validated = false;
        mapping.validationError = error.message;
        validatedMappings.push(mapping);
      }
    }

    return validatedMappings;
  }

  /**
   * Save mappings to database
   */
  async saveMappings(sourceId, sourceDB, mappings) {
    const savePromises = mappings.map(mapping =>
      MappingModel.createOrUpdateMapping({
        source_database: sourceDB,
        source_id: sourceId,
        target_database: mapping.targetDB,
        target_id: mapping.targetId,
        confidence_score: mapping.confidence,
        mapping_source: mapping.source,
        metadata: mapping.metadata || {},
        last_validated: mapping.validatedAt || new Date()
      })
    );

    try {
      await Promise.all(savePromises);
      logger.info(`Saved ${mappings.length} mappings to database`);
    } catch (error) {
      logger.error('Error saving mappings to database', { error: error.message });
    }
  }

  /**
   * Get cached mapping
   */
  async getCachedMapping(sourceId, sourceDB, targetDB) {
    const cacheKey = `mapping:${sourceDB}:${targetDB}:${sourceId}`;
    return await cacheService.get(cacheKey);
  }

  /**
   * Cache mapping result
   */
  async cacheMapping(sourceId, sourceDB, targetDB, result) {
    const cacheKey = `mapping:${sourceDB}:${targetDB}:${sourceId}`;
    await cacheService.set(cacheKey, result, 3600); // 1 hour TTL
  }

  /**
   * Check if mapping is recent (less than 30 days old)
   */
  isMappingRecent(mapping) {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    return new Date(mapping.last_validated) > thirtyDaysAgo;
  }

  /**
   * Format mapping response
   */
  formatMappingResponse(dbMapping) {
    return {
      mappings: [{
        targetId: dbMapping.target_id,
        targetDB: dbMapping.target_database,
        confidence: dbMapping.confidence_score,
        source: dbMapping.mapping_source,
        metadata: dbMapping.metadata || {},
        validated: true,
        validatedAt: dbMapping.last_validated
      }],
      cached: false,
      fromDatabase: true
    };
  }

  /**
   * Emit real-time mapping update
   */
  emitMappingUpdate(sourceId, sourceDB, targetDB, result) {
    const io = getIO();
    if (io) {
      io.to('mapping:updates').emit('mapping:complete', {
        sourceId,
        sourceDB,
        targetDB,
        result,
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Emit batch processing progress
   */
  emitBatchProgress(sessionId, progress) {
    const io = getIO();
    if (io) {
      io.to(`batch:${sessionId}`).emit('batch:progress', progress);
    }
  }

  /**
   * Get mapping statistics
   */
  async getMappingStats(timeRange = '30d') {
    try {
      const stats = await MappingModel.getMappingStatistics(timeRange);
      return stats;
    } catch (error) {
      logger.error('Error getting mapping statistics', { error: error.message });
      throw error;
    }
  }

  /**
   * Get mapping history
   */
  async getMappingHistory(sourceId, sourceDB, limit) {
    try {
      return await MappingModel.getMappingHistory(sourceId, sourceDB, limit);
    } catch (error) {
      logger.error('Error getting mapping history', { error: error.message });
      throw error;
    }
  }

  /**
   * Validate a specific mapping
   */
  async validateMapping(sourceId, sourceDB, targetId, targetDB) {
    try {
      return await biothingsExplorer.validateMapping(sourceId, sourceDB, targetId, targetDB);
    } catch (error) {
      logger.error('Error validating mapping', { error: error.message });
      throw error;
    }
  }

  /**
   * Search mappings
   */
  async searchMappings(query, options) {
    try {
      return await MappingModel.searchMappings(query, options);
    } catch (error) {
      logger.error('Error searching mappings', { error: error.message });
      throw error;
    }
  }

  /**
   * Find all mappings for an identifier
   */
  async findAllMappings(identifier, options = {}) {
    try {
      // Try to detect the database type
      const detectedDB = biothingsExplorer.detectDatabase(identifier);
      
      if (!detectedDB) {
        throw new Error('Unable to detect database type for identifier');
      }

      // Use BioThings Explorer to find all mappings
      const result = await biothingsExplorer.findAllMappings(identifier);
      
      // Optionally save to database
      if (options.saveToDB) {
        const savePromises = [];
        
        for (const [targetDB, mappings] of Object.entries(result.mappings)) {
          if (Array.isArray(mappings) && mappings.length > 0) {
            savePromises.push(...mappings.map(mapping =>
              this.saveMappings(identifier, detectedDB, [mapping])
            ));
          }
        }
        
        await Promise.all(savePromises);
      }

      return result;
    } catch (error) {
      logger.error('Error finding all mappings', { identifier, error: error.message });
      throw error;
    }
  }

  /**
   * Resolve conflicts when multiple mapping sources disagree
   */
  async resolveConflicts(mappings) {
    // Sort by confidence score and source priority
    const sourcePriority = {
      'biothings': 3,
      'direct_api': 2,
      'manual': 1
    };

    return mappings.sort((a, b) => {
      // First sort by confidence
      if (a.confidence !== b.confidence) {
        return b.confidence - a.confidence;
      }
      
      // Then by source priority
      const aPriority = sourcePriority[a.source] || 0;
      const bPriority = sourcePriority[b.source] || 0;
      return bPriority - aPriority;
    });
  }
}

module.exports = new MappingService(); 