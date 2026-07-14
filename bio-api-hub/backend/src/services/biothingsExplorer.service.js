// Note: BioThings Explorer import - may need to be adjusted based on actual package API
// For now, let's create a mock that can be replaced with the actual implementation
const QueryGraphHandler = null; // Will be implemented with proper BioThings integration
const winston = require('winston');
const { cacheService } = require('./cache.service');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'biothings-explorer' }
});

class BioThingsExplorerService {
  constructor() {
    this.queryHandler = null;
    this.supportedDatabases = [
      'UniProt', 'NCBIGene', 'ChEMBL', 'PubChem', 'ENSEMBL', 
      'HGNC', 'KEGG', 'DrugBank', 'RefSeq', 'GO'
    ];
    this.initializeQueryHandler();
  }

  async initializeQueryHandler() {
    try {
      if (QueryGraphHandler) {
        this.queryHandler = new QueryGraphHandler();
        logger.info('BioThings Explorer QueryGraphHandler initialized');
      } else {
        logger.warn('BioThings Explorer QueryGraphHandler not available - using mock implementation');
        this.queryHandler = {
          setQueryGraph: () => Promise.resolve(),
          query: () => Promise.resolve(),
          getResults: () => []
        };
      }
    } catch (error) {
      logger.error('Failed to initialize QueryGraphHandler', error);
    }
  }

  /**
   * Map a single identifier from source database to target database
   */
  async mapIdentifier(sourceId, sourceDB, targetDB) {
    const cacheKey = `mapping:${sourceDB}:${targetDB}:${sourceId}`;
    
    // Check cache first
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      logger.info(`Cache hit for ${cacheKey}`);
      return { mappings: cached, cached: true };
    }

    try {
      // Construct query graph for identifier mapping
      const queryGraph = {
        nodes: {
          n0: {
            id: `${sourceDB}:${sourceId}`,
            categories: ['NamedThing']
          },
          n1: {
            categories: ['NamedThing']
          }
        },
        edges: {
          e0: {
            subject: 'n0',
            object: 'n1',
            predicates: ['biolink:equivalent_to', 'biolink:same_as']
          }
        }
      };

      // Execute query
      await this.queryHandler.setQueryGraph(queryGraph);
      await this.queryHandler.query();
      const results = this.queryHandler.getResults();

      // Process results
      const mappings = results
        .filter(result => {
          const targetNode = result.node_bindings.n1[0];
          return targetNode.id.startsWith(`${targetDB}:`);
        })
        .map(result => {
          const targetNode = result.node_bindings.n1[0];
          const edgeBinding = result.edge_bindings.e0[0];
          
          return {
            targetId: targetNode.id.split(':')[1],
            targetDB: targetDB,
            confidence: this.calculateConfidence(edgeBinding),
            source: 'biothings',
            metadata: {
              edgeId: edgeBinding.id,
              attributes: edgeBinding.attributes || []
            }
          };
        });

      // Cache results
      if (mappings.length > 0) {
        await cacheService.set(cacheKey, mappings, 3600); // Cache for 1 hour
      }

      return { mappings, cached: false };

    } catch (error) {
      logger.error('Error mapping identifier', {
        sourceId,
        sourceDB,
        targetDB,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Batch map multiple identifiers
   */
  async batchMapIdentifiers(identifierList, sourceDB, targetDBs) {
    const results = {};
    const promises = [];

    for (const identifier of identifierList) {
      for (const targetDB of targetDBs) {
        promises.push(
          this.mapIdentifier(identifier, sourceDB, targetDB)
            .then(result => {
              if (!results[identifier]) {
                results[identifier] = {};
              }
              results[identifier][targetDB] = result.mappings;
            })
            .catch(error => {
              logger.error(`Failed to map ${identifier}`, error);
              if (!results[identifier]) {
                results[identifier] = {};
              }
              results[identifier][targetDB] = { error: error.message };
            })
        );
      }
    }

    // Execute with concurrency limit
    const batchSize = 10;
    for (let i = 0; i < promises.length; i += batchSize) {
      await Promise.all(promises.slice(i, i + batchSize));
    }

    return results;
  }

  /**
   * Find all possible mappings for an identifier
   */
  async findAllMappings(identifier) {
    const results = {};
    const detectedDB = this.detectDatabase(identifier);
    
    if (!detectedDB) {
      throw new Error('Unable to detect database type for identifier');
    }

    // Get mappings to all other databases
    const targetDatabases = this.supportedDatabases.filter(db => db !== detectedDB);
    const mappingPromises = targetDatabases.map(targetDB =>
      this.mapIdentifier(identifier, detectedDB, targetDB)
        .then(result => {
          results[targetDB] = result.mappings;
        })
        .catch(error => {
          results[targetDB] = { error: error.message };
        })
    );

    await Promise.all(mappingPromises);
    
    return {
      sourceDatabase: detectedDB,
      sourceId: identifier,
      mappings: results
    };
  }

  /**
   * Calculate confidence score for a mapping
   */
  calculateConfidence(edgeBinding) {
    let confidence = 0.5; // Base confidence

    if (edgeBinding.attributes) {
      // Check for evidence count
      const evidenceAttr = edgeBinding.attributes.find(
        attr => attr.attribute_type_id === 'biolink:evidence_count'
      );
      if (evidenceAttr && evidenceAttr.value > 0) {
        confidence += Math.min(0.3, evidenceAttr.value * 0.05);
      }

      // Check for publication count
      const pubAttr = edgeBinding.attributes.find(
        attr => attr.attribute_type_id === 'biolink:publication_count'
      );
      if (pubAttr && pubAttr.value > 0) {
        confidence += Math.min(0.2, pubAttr.value * 0.02);
      }
    }

    return Math.min(confidence, 1.0);
  }

  /**
   * Detect database type from identifier format
   */
  detectDatabase(identifier) {
    const patterns = {
      UniProt: /^[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$/,
      NCBIGene: /^\d+$/,
      ChEMBL: /^CHEMBL\d+$/i,
      PubChem: /^CID\d+$/i,
      ENSEMBL: /^ENS[A-Z]+\d+$/,
      HGNC: /^HGNC:\d+$/,
      KEGG: /^[A-Z]{2,4}:\w+$/,
      DrugBank: /^DB\d{5}$/,
      RefSeq: /^[NX][MPR]_\d+/,
      GO: /^GO:\d{7}$/
    };

    for (const [db, pattern] of Object.entries(patterns)) {
      if (pattern.test(identifier)) {
        return db;
      }
    }

    return null;
  }

  /**
   * Get detailed information about an identifier
   */
  async getIdentifierInfo(identifier, database) {
    const cacheKey = `info:${database}:${identifier}`;
    const cached = await cacheService.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    try {
      const queryGraph = {
        nodes: {
          n0: {
            id: `${database}:${identifier}`,
            categories: ['NamedThing']
          }
        }
      };

      await this.queryHandler.setQueryGraph(queryGraph);
      await this.queryHandler.query();
      const results = this.queryHandler.getResults();

      if (results.length > 0) {
        const info = {
          id: identifier,
          database: database,
          attributes: results[0].node_bindings.n0[0].attributes || [],
          lastUpdated: new Date().toISOString()
        };

        await cacheService.set(cacheKey, info, 86400); // Cache for 24 hours
        return info;
      }

      return null;
    } catch (error) {
      logger.error('Error getting identifier info', { identifier, database, error });
      throw error;
    }
  }

  /**
   * Validate if mapping exists
   */
  async validateMapping(sourceId, sourceDB, targetId, targetDB) {
    try {
      const result = await this.mapIdentifier(sourceId, sourceDB, targetDB);
      return result.mappings.some(mapping => mapping.targetId === targetId);
    } catch (error) {
      logger.error('Error validating mapping', { sourceId, sourceDB, targetId, targetDB, error });
      return false;
    }
  }
}

module.exports = new BioThingsExplorerService(); 