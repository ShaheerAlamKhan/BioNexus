const axios = require('axios');
const winston = require('winston');
const { cacheService } = require('../cache.service');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'uniprot-connector' }
});

class UniProtConnector {
  constructor() {
    this.baseUrl = 'https://rest.uniprot.org/uniprotkb';
    this.apiKey = process.env.UNIPROT_API_KEY;
    this.timeout = 30000;
    this.maxRetries = 3;
    this.retryDelay = 1000;
  }

  /**
   * Create axios instance with configuration
   */
  createAxiosInstance() {
    const config = {
      baseURL: this.baseUrl,
      timeout: this.timeout,
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'BioAPIHub/1.0'
      }
    };

    if (this.apiKey) {
      config.headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    return axios.create(config);
  }

  /**
   * Get protein information by UniProt ID
   */
  async getProteinInfo(uniprotId) {
    const cacheKey = `uniprot:info:${uniprotId}`;
    const cached = await cacheService.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    const axiosInstance = this.createAxiosInstance();
    
    try {
      const response = await this.retryRequest(async () => {
        return await axiosInstance.get(`/${uniprotId}`);
      });

      const proteinInfo = this.formatProteinInfo(response.data);
      
      // Cache for 24 hours
      await cacheService.set(cacheKey, proteinInfo, 86400);
      
      return proteinInfo;
    } catch (error) {
      logger.error('Error fetching protein info', { uniprotId, error: error.message });
      throw new Error(`Failed to fetch protein info for ${uniprotId}: ${error.message}`);
    }
  }

  /**
   * Search proteins by gene name
   */
  async searchByGeneName(geneName, limit = 25) {
    const cacheKey = `uniprot:search:gene:${geneName}:${limit}`;
    const cached = await cacheService.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    const axiosInstance = this.createAxiosInstance();
    
    try {
      const response = await this.retryRequest(async () => {
        return await axiosInstance.get('/search', {
          params: {
            query: `gene:${geneName}`,
            format: 'json',
            size: limit,
            fields: 'accession,id,gene_names,organism_name,protein_name,length,sequence'
          }
        });
      });

      const results = response.data.results.map(this.formatSearchResult);
      
      // Cache for 1 hour
      await cacheService.set(cacheKey, results, 3600);
      
      return results;
    } catch (error) {
      logger.error('Error searching by gene name', { geneName, error: error.message });
      throw new Error(`Failed to search for gene ${geneName}: ${error.message}`);
    }
  }

  /**
   * Validate UniProt identifier format
   */
  validateIdentifier(id) {
    // UniProt ID pattern: [OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}
    const uniprotPattern = /^[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$/;
    return uniprotPattern.test(id);
  }

  /**
   * Get batch protein information
   */
  async getBatchInfo(idList, chunkSize = 100) {
    const results = {};
    const errors = {};

    // Process in chunks to avoid overwhelming the API
    for (let i = 0; i < idList.length; i += chunkSize) {
      const chunk = idList.slice(i, i + chunkSize);
      const promises = chunk.map(id => 
        this.getProteinInfo(id)
          .then(info => { results[id] = info; })
          .catch(error => { errors[id] = error.message; })
      );

      await Promise.all(promises);
      
      // Add delay between chunks
      if (i + chunkSize < idList.length) {
        await this.delay(500);
      }
    }

    return { results, errors };
  }

  /**
   * Get protein sequence
   */
  async getSequence(uniprotId) {
    const cacheKey = `uniprot:sequence:${uniprotId}`;
    const cached = await cacheService.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    const axiosInstance = this.createAxiosInstance();
    
    try {
      const response = await this.retryRequest(async () => {
        return await axiosInstance.get(`/${uniprotId}.fasta`);
      });

      const sequence = this.parseFasta(response.data);
      
      // Cache for 24 hours
      await cacheService.set(cacheKey, sequence, 86400);
      
      return sequence;
    } catch (error) {
      logger.error('Error fetching sequence', { uniprotId, error: error.message });
      throw new Error(`Failed to fetch sequence for ${uniprotId}: ${error.message}`);
    }
  }

  /**
   * Get cross-references for a protein
   */
  async getCrossReferences(uniprotId, databases = null) {
    const cacheKey = `uniprot:xrefs:${uniprotId}:${databases?.join(',') || 'all'}`;
    const cached = await cacheService.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    try {
      const proteinInfo = await this.getProteinInfo(uniprotId);
      let xrefs = proteinInfo.crossReferences || [];

      // Filter by specific databases if provided
      if (databases && databases.length > 0) {
        xrefs = xrefs.filter(xref => databases.includes(xref.database));
      }

      // Cache for 24 hours
      await cacheService.set(cacheKey, xrefs, 86400);
      
      return xrefs;
    } catch (error) {
      logger.error('Error fetching cross-references', { uniprotId, error: error.message });
      throw error;
    }
  }

  /**
   * Format protein information from API response
   */
  formatProteinInfo(data) {
    return {
      accession: data.primaryAccession,
      id: data.uniProtkbId,
      proteinName: data.proteinDescription?.recommendedName?.fullName?.value || 'Unknown',
      geneName: data.genes?.[0]?.geneName?.value || null,
      organism: {
        name: data.organism?.scientificName,
        taxId: data.organism?.taxonId
      },
      sequence: {
        length: data.sequence?.length,
        mass: data.sequence?.molWeight,
        checksum: data.sequence?.crc64,
        sequence: data.sequence?.value
      },
      features: data.features || [],
      keywords: data.keywords?.map(kw => kw.value) || [],
      crossReferences: this.formatCrossReferences(data.uniProtKBCrossReferences || []),
      lastModified: data.entryAudit?.lastAnnotationUpdateDate
    };
  }

  /**
   * Format cross-references
   */
  formatCrossReferences(xrefs) {
    return xrefs.map(xref => ({
      database: xref.database,
      id: xref.id,
      properties: xref.properties || {}
    }));
  }

  /**
   * Format search result
   */
  formatSearchResult(result) {
    return {
      accession: result.primaryAccession,
      id: result.uniProtkbId,
      proteinName: result.proteinDescription?.recommendedName?.fullName?.value,
      geneName: result.genes?.[0]?.geneName?.value,
      organism: result.organism?.scientificName,
      length: result.sequence?.length
    };
  }

  /**
   * Parse FASTA format
   */
  parseFasta(fastaText) {
    const lines = fastaText.split('\n');
    const header = lines[0];
    const sequence = lines.slice(1).join('').replace(/\s/g, '');
    
    return {
      header: header.substring(1), // Remove '>' character
      sequence: sequence,
      length: sequence.length
    };
  }

  /**
   * Retry request with exponential backoff
   */
  async retryRequest(requestFn, retries = this.maxRetries) {
    for (let i = 0; i < retries; i++) {
      try {
        return await requestFn();
      } catch (error) {
        if (i === retries - 1) throw error;
        
        const delay = this.retryDelay * Math.pow(2, i);
        logger.warn(`Request failed, retrying in ${delay}ms...`, { 
          attempt: i + 1, 
          error: error.message 
        });
        
        await this.delay(delay);
      }
    }
  }

  /**
   * Delay helper
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = new UniProtConnector(); 