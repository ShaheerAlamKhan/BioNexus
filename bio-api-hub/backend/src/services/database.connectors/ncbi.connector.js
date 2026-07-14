const axios = require('axios');
const NodeCache = require('node-cache');
const logger = require('../../utils/logger');
const { ExternalAPIError } = require('../../middleware/error.middleware');

class NCBIConnector {
  constructor() {
    this.baseURL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
    this.apiKey = process.env.NCBI_API_KEY;
    this.cache = new NodeCache({ stdTTL: 3600 }); // 1 hour cache
    this.rateLimitDelay = this.apiKey ? 100 : 350; // milliseconds between requests
    this.lastRequestTime = 0;
    
    this.axiosInstance = axios.create({
      baseURL: this.baseURL,
      timeout: 30000,
      params: {
        api_key: this.apiKey,
        retmode: 'json'
      }
    });
  }

  async enforceRateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.rateLimitDelay) {
      await new Promise(resolve => 
        setTimeout(resolve, this.rateLimitDelay - timeSinceLastRequest)
      );
    }
    
    this.lastRequestTime = Date.now();
  }

  async request(endpoint, params = {}) {
    await this.enforceRateLimit();
    
    try {
      const response = await this.axiosInstance.get(endpoint, { params });
      return response.data;
    } catch (error) {
      logger.error('NCBI API error', { error: error.message, endpoint, params });
      
      if (error.response?.status === 429) {
        throw new ExternalAPIError('NCBI rate limit exceeded', 'NCBI');
      }
      
      throw new ExternalAPIError(
        `NCBI API error: ${error.message}`,
        'NCBI'
      );
    }
  }

  async search(database, query, retmax = 20) {
    const cacheKey = `search:${database}:${query}:${retmax}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const searchResult = await this.request('/esearch.fcgi', {
      db: database,
      term: query,
      retmax,
      usehistory: 'y'
    });

    if (!searchResult.esearchresult) {
      throw new ExternalAPIError('Invalid NCBI search response', 'NCBI');
    }

    const result = {
      count: parseInt(searchResult.esearchresult.count),
      ids: searchResult.esearchresult.idlist || [],
      webenv: searchResult.esearchresult.webenv,
      query_key: searchResult.esearchresult.querykey
    };

    this.cache.set(cacheKey, result);
    return result;
  }

  async fetch(database, ids, rettype = 'docsum') {
    const idList = Array.isArray(ids) ? ids.join(',') : ids;
    const cacheKey = `fetch:${database}:${idList}:${rettype}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.request('/esummary.fcgi', {
      db: database,
      id: idList,
      rettype
    });

    this.cache.set(cacheKey, result);
    return result;
  }

  async getGeneInfo(geneId) {
    const cacheKey = `gene:${geneId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.fetch('gene', geneId);
    
    if (!result.result || !result.result[geneId]) {
      throw new ExternalAPIError(`Gene ${geneId} not found`, 'NCBI');
    }

    const geneData = result.result[geneId];
    const normalized = {
      id: geneId,
      symbol: geneData.name,
      description: geneData.description,
      organism: {
        taxId: geneData.organism?.taxid,
        scientificName: geneData.organism?.scientificname,
        commonName: geneData.organism?.commonname
      },
      chromosome: geneData.chromosome,
      location: geneData.maplocation,
      aliases: geneData.otheraliases?.split(', ') || [],
      summary: geneData.summary,
      type: geneData.geneticsource
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async getProteinInfo(proteinId) {
    const cacheKey = `protein:${proteinId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.fetch('protein', proteinId);
    
    if (!result.result || !result.result[proteinId]) {
      throw new ExternalAPIError(`Protein ${proteinId} not found`, 'NCBI');
    }

    const proteinData = result.result[proteinId];
    const normalized = {
      id: proteinId,
      accession: proteinData.accessionversion,
      title: proteinData.title,
      organism: proteinData.organism,
      taxId: proteinData.taxid,
      length: proteinData.slen,
      gi: proteinData.gi,
      createDate: proteinData.createdate,
      updateDate: proteinData.updatedate
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async searchGeneBySymbol(symbol, organism = 'Homo sapiens') {
    const query = `${symbol}[Gene Name] AND ${organism}[Organism]`;
    const results = await this.search('gene', query, 10);
    
    if (results.ids.length === 0) {
      return null;
    }

    // Get detailed info for all results
    const detailedResults = await this.fetch('gene', results.ids);
    const genes = Object.values(detailedResults.result || {})
      .filter(gene => gene.uid) // Filter out metadata
      .map(gene => ({
        id: gene.uid,
        symbol: gene.name,
        description: gene.description,
        organism: gene.organism,
        score: gene.name.toLowerCase() === symbol.toLowerCase() ? 1 : 0.8
      }));

    // Sort by exact match first
    genes.sort((a, b) => b.score - a.score);
    
    return genes;
  }

  async getPubMedInfo(pmid) {
    const cacheKey = `pubmed:${pmid}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.fetch('pubmed', pmid);
    
    if (!result.result || !result.result[pmid]) {
      throw new ExternalAPIError(`PubMed article ${pmid} not found`, 'NCBI');
    }

    const article = result.result[pmid];
    const normalized = {
      id: pmid,
      title: article.title,
      authors: article.authors?.map(a => ({ name: a.name, authtype: a.authtype })) || [],
      journal: article.fulljournalname,
      pubDate: article.pubdate,
      doi: article.elocationid,
      abstract: article.abstract,
      keywords: article.keywords || []
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async mapIdentifier(identifier, fromDb, toDb) {
    // NCBI-specific identifier mapping
    const mappingStrategies = {
      'gene_to_protein': async (geneId) => {
        const geneInfo = await this.getGeneInfo(geneId);
        // Search for associated proteins
        const query = `${geneInfo.symbol}[Gene Name] AND ${geneInfo.organism.scientificName}[Organism]`;
        const proteinResults = await this.search('protein', query, 20);
        return proteinResults.ids;
      },
      'protein_to_gene': async (proteinId) => {
        const proteinInfo = await this.getProteinInfo(proteinId);
        // Extract gene symbol from protein title if available
        const geneSymbolMatch = proteinInfo.title.match(/\[gene=([\w\d]+)\]/);
        if (geneSymbolMatch) {
          const geneResults = await this.searchGeneBySymbol(geneSymbolMatch[1], proteinInfo.organism);
          return geneResults?.map(g => g.id) || [];
        }
        return [];
      },
      'symbol_to_gene': async (symbol) => {
        const results = await this.searchGeneBySymbol(symbol);
        return results?.map(g => g.id) || [];
      }
    };

    const strategyKey = `${fromDb}_to_${toDb}`;
    const strategy = mappingStrategies[strategyKey];
    
    if (strategy) {
      return await strategy(identifier);
    }

    return [];
  }

  async validateIdentifier(identifier, database) {
    try {
      switch (database) {
        case 'gene':
          const geneInfo = await this.getGeneInfo(identifier);
          return { valid: true, info: geneInfo };
        
        case 'protein':
          const proteinInfo = await this.getProteinInfo(identifier);
          return { valid: true, info: proteinInfo };
        
        case 'pubmed':
          const pubmedInfo = await this.getPubMedInfo(identifier);
          return { valid: true, info: pubmedInfo };
        
        default:
          return { valid: false, error: `Unsupported database: ${database}` };
      }
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  async getBatchInfo(identifiers, database) {
    const batchSize = 200; // NCBI allows up to 200 IDs per request
    const results = {};
    
    for (let i = 0; i < identifiers.length; i += batchSize) {
      const batch = identifiers.slice(i, i + batchSize);
      const batchResult = await this.fetch(database, batch);
      
      Object.assign(results, batchResult.result || {});
    }
    
    return results;
  }

  async getCrossReferences(identifier, database) {
    const cacheKey = `xrefs:${database}:${identifier}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    // Get full record with cross-references
    const result = await this.request('/efetch.fcgi', {
      db: database,
      id: identifier,
      rettype: 'gb',
      retmode: 'xml'
    });

    // Parse XML response for cross-references
    // This is simplified - in production, use an XML parser
    const xrefs = {
      ncbi_gene: [],
      ncbi_protein: [],
      uniprot: [],
      ensembl: [],
      refseq: []
    };

    // Extract cross-references from the XML
    // Implementation depends on the specific database and record type

    this.cache.set(cacheKey, xrefs);
    return xrefs;
  }

  clearCache() {
    this.cache.flushAll();
    logger.info('NCBI connector cache cleared');
  }
}

module.exports = new NCBIConnector(); 