const { getDB } = require('../utils/database');
const winston = require('winston');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'mapping-model' }
});

class MappingModel {
  constructor() {
    this.tableName = 'identifier_mappings';
  }

  /**
   * Create or update a mapping
   */
  async createOrUpdateMapping(mappingData) {
    const db = getDB();
    
    try {
      // Check if mapping already exists
      const existing = await db(this.tableName)
        .where({
          source_database: mappingData.source_database,
          source_id: mappingData.source_id,
          target_database: mappingData.target_database,
          target_id: mappingData.target_id
        })
        .first();

      if (existing) {
        // Update existing mapping
        const updated = await db(this.tableName)
          .where({ id: existing.id })
          .update({
            confidence_score: mappingData.confidence_score,
            mapping_source: mappingData.mapping_source,
            metadata: JSON.stringify(mappingData.metadata),
            last_validated: mappingData.last_validated || new Date()
          })
          .returning('*');
        
        return updated[0];
      } else {
        // Create new mapping
        const created = await db(this.tableName)
          .insert({
            ...mappingData,
            metadata: JSON.stringify(mappingData.metadata),
            created_at: new Date()
          })
          .returning('*');
        
        return created[0];
      }
    } catch (error) {
      logger.error('Error creating/updating mapping', { mappingData, error: error.message });
      throw error;
    }
  }

  /**
   * Find a specific mapping
   */
  async findMapping(sourceId, sourceDB, targetDB) {
    const db = getDB();
    
    try {
      const mapping = await db(this.tableName)
        .where({
          source_database: sourceDB,
          source_id: sourceId,
          target_database: targetDB
        })
        .orderBy('confidence_score', 'desc')
        .first();

      if (mapping && mapping.metadata) {
        mapping.metadata = JSON.parse(mapping.metadata);
      }

      return mapping;
    } catch (error) {
      logger.error('Error finding mapping', { sourceId, sourceDB, targetDB, error: error.message });
      throw error;
    }
  }

  /**
   * Find all mappings for a source identifier
   */
  async findAllMappingsForSource(sourceId, sourceDB) {
    const db = getDB();
    
    try {
      const mappings = await db(this.tableName)
        .where({
          source_database: sourceDB,
          source_id: sourceId
        })
        .orderBy('target_database', 'asc')
        .orderBy('confidence_score', 'desc');

      return mappings.map(mapping => {
        if (mapping.metadata) {
          mapping.metadata = JSON.parse(mapping.metadata);
        }
        return mapping;
      });
    } catch (error) {
      logger.error('Error finding all mappings', { sourceId, sourceDB, error: error.message });
      throw error;
    }
  }

  /**
   * Get mapping history for an identifier
   */
  async getMappingHistory(sourceId, sourceDB, limit = 50) {
    const db = getDB();
    
    try {
      const history = await db(this.tableName)
        .where({
          source_database: sourceDB,
          source_id: sourceId
        })
        .orderBy('created_at', 'desc')
        .limit(limit);

      return history.map(record => {
        if (record.metadata) {
          record.metadata = JSON.parse(record.metadata);
        }
        return record;
      });
    } catch (error) {
      logger.error('Error getting mapping history', { sourceId, sourceDB, error: error.message });
      throw error;
    }
  }

  /**
   * Get mapping statistics
   */
  async getMappingStatistics(timeRange = '30d') {
    const db = getDB();
    
    try {
      // Calculate date range
      const dateLimit = new Date();
      const rangeMatch = timeRange.match(/(\d+)([dhm])/);
      if (rangeMatch) {
        const [, value, unit] = rangeMatch;
        switch (unit) {
          case 'd':
            dateLimit.setDate(dateLimit.getDate() - parseInt(value));
            break;
          case 'h':
            dateLimit.setHours(dateLimit.getHours() - parseInt(value));
            break;
          case 'm':
            dateLimit.setMinutes(dateLimit.getMinutes() - parseInt(value));
            break;
        }
      }

      // Get total mappings
      const totalMappings = await db(this.tableName).count('* as count').first();

      // Get mappings by source database
      const bySourceDB = await db(this.tableName)
        .select('source_database')
        .count('* as count')
        .groupBy('source_database')
        .orderBy('count', 'desc');

      // Get mappings by target database
      const byTargetDB = await db(this.tableName)
        .select('target_database')
        .count('* as count')
        .groupBy('target_database')
        .orderBy('count', 'desc');

      // Get recent mappings
      const recentMappings = await db(this.tableName)
        .where('created_at', '>=', dateLimit)
        .count('* as count')
        .first();

      // Get mappings by confidence score ranges
      const byConfidence = await db(this.tableName)
        .select(
          db.raw('CASE ' +
            'WHEN confidence_score >= 0.9 THEN \'high\' ' +
            'WHEN confidence_score >= 0.7 THEN \'medium\' ' +
            'ELSE \'low\' END as confidence_range')
        )
        .count('* as count')
        .groupBy('confidence_range');

      // Get mappings by source
      const byMappingSource = await db(this.tableName)
        .select('mapping_source')
        .count('* as count')
        .groupBy('mapping_source')
        .orderBy('count', 'desc');

      return {
        total: parseInt(totalMappings.count),
        recentCount: parseInt(recentMappings.count),
        bySourceDatabase: bySourceDB,
        byTargetDatabase: byTargetDB,
        byConfidenceRange: byConfidence,
        byMappingSource: byMappingSource,
        timeRange,
        generatedAt: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error getting mapping statistics', { error: error.message });
      throw error;
    }
  }

  /**
   * Bulk insert mappings
   */
  async bulkInsertMappings(mappings) {
    const db = getDB();
    
    try {
      const formattedMappings = mappings.map(mapping => ({
        ...mapping,
        metadata: JSON.stringify(mapping.metadata || {}),
        created_at: new Date()
      }));

      const inserted = await db(this.tableName)
        .insert(formattedMappings)
        .returning('id');

      logger.info(`Bulk inserted ${inserted.length} mappings`);
      return inserted;
    } catch (error) {
      logger.error('Error bulk inserting mappings', { error: error.message });
      throw error;
    }
  }

  /**
   * Delete old mappings
   */
  async deleteOldMappings(daysOld = 90) {
    const db = getDB();
    
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysOld);

      const deleted = await db(this.tableName)
        .where('last_validated', '<', cutoffDate)
        .delete();

      logger.info(`Deleted ${deleted} old mappings`);
      return deleted;
    } catch (error) {
      logger.error('Error deleting old mappings', { error: error.message });
      throw error;
    }
  }

  /**
   * Search mappings
   */
  async searchMappings(query, options = {}) {
    const db = getDB();
    const { limit = 50, offset = 0, sortBy = 'created_at', sortOrder = 'desc' } = options;
    
    try {
      let queryBuilder = db(this.tableName);

      // Add search conditions
      if (query.sourceId) {
        queryBuilder = queryBuilder.where('source_id', 'ILIKE', `%${query.sourceId}%`);
      }
      if (query.targetId) {
        queryBuilder = queryBuilder.where('target_id', 'ILIKE', `%${query.targetId}%`);
      }
      if (query.sourceDatabase) {
        queryBuilder = queryBuilder.where('source_database', query.sourceDatabase);
      }
      if (query.targetDatabase) {
        queryBuilder = queryBuilder.where('target_database', query.targetDatabase);
      }
      if (query.minConfidence) {
        queryBuilder = queryBuilder.where('confidence_score', '>=', query.minConfidence);
      }

      const total = await queryBuilder.clone().count('* as count').first();
      
      const results = await queryBuilder
        .orderBy(sortBy, sortOrder)
        .limit(limit)
        .offset(offset);

      return {
        results: results.map(record => {
          if (record.metadata) {
            record.metadata = JSON.parse(record.metadata);
          }
          return record;
        }),
        pagination: {
          total: parseInt(total.count),
          limit,
          offset,
          pages: Math.ceil(parseInt(total.count) / limit)
        }
      };
    } catch (error) {
      logger.error('Error searching mappings', { query, error: error.message });
      throw error;
    }
  }
}

module.exports = new MappingModel(); 