const axios = require('axios');
const NodeCache = require('node-cache');
const logger = require('../../utils/logger');
const { ExternalAPIError } = require('../../middleware/error.middleware');

class PubChemConnector {
  constructor() {
    this.baseURL = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
    this.pugViewURL = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug_view';
    this.cache = new NodeCache({ stdTTL: 3600 }); // 1 hour cache
    
    this.axiosInstance = axios.create({
      timeout: 30000,
      headers: {
        'Accept': 'application/json'
      }
    });
  }

  async request(url, params = {}) {
    try {
      const response = await this.axiosInstance.get(url, { params });
      
      // Handle PubChem's waiting mechanism
      if (response.data?.Waiting) {
        const listKey = response.data.Waiting.ListKey;
        await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second
        return this.request(`${this.baseURL}/compound/listkey/${listKey}/JSON`);
      }
      
      return response.data;
    } catch (error) {
      logger.error('PubChem API error', { error: error.message, url, params });
      
      if (error.response?.status === 404) {
        throw new ExternalAPIError('Resource not found in PubChem', 'PubChem');
      }
      
      if (error.response?.status === 400) {
        throw new ExternalAPIError('Invalid request to PubChem', 'PubChem');
      }
      
      throw new ExternalAPIError(
        `PubChem API error: ${error.message}`,
        'PubChem'
      );
    }
  }

  async getCompoundInfo(identifier, namespace = 'cid') {
    const cacheKey = `compound:${namespace}:${identifier}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseURL}/compound/${namespace}/${identifier}/property/MolecularFormula,MolecularWeight,CanonicalSMILES,IsomericSMILES,InChI,InChIKey,IUPACName,Title,XLogP,TPSA,Complexity,Charge,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,HeavyAtomCount,AtomStereoCount,DefinedAtomStereoCount,UndefinedAtomStereoCount,BondStereoCount,CovalentUnitCount/JSON`;
    
    const result = await this.request(url);
    
    if (!result.PropertyTable?.Properties?.[0]) {
      throw new ExternalAPIError(`Compound ${identifier} not found`, 'PubChem');
    }

    const props = result.PropertyTable.Properties[0];
    const normalized = {
      id: props.CID,
      name: props.Title || props.IUPACName,
      iupacName: props.IUPACName,
      molecularFormula: props.MolecularFormula,
      molecularWeight: props.MolecularWeight,
      smiles: {
        canonical: props.CanonicalSMILES,
        isomeric: props.IsomericSMILES
      },
      inchi: props.InChI,
      inchiKey: props.InChIKey,
      properties: {
        xlogp: props.XLogP,
        tpsa: props.TPSA,
        complexity: props.Complexity,
        charge: props.Charge,
        hBondDonorCount: props.HBondDonorCount,
        hBondAcceptorCount: props.HBondAcceptorCount,
        rotatableBondCount: props.RotatableBondCount,
        heavyAtomCount: props.HeavyAtomCount,
        atomStereoCount: props.AtomStereoCount,
        definedAtomStereoCount: props.DefinedAtomStereoCount,
        undefinedAtomStereoCount: props.UndefinedAtomStereoCount,
        bondStereoCount: props.BondStereoCount,
        covalentUnitCount: props.CovalentUnitCount
      }
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async getSynonyms(cid) {
    const cacheKey = `synonyms:${cid}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseURL}/compound/cid/${cid}/synonyms/JSON`;
    const result = await this.request(url);
    
    const synonyms = result.InformationList?.Information?.[0]?.Synonym || [];
    
    this.cache.set(cacheKey, synonyms);
    return synonyms;
  }

  async searchByName(name) {
    const cacheKey = `search:name:${name}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseURL}/compound/name/${encodeURIComponent(name)}/cids/JSON`;
    
    try {
      const result = await this.request(url);
      const cids = result.IdentifierList?.CID || [];
      
      // Get details for top 10 results
      const compounds = [];
      for (const cid of cids.slice(0, 10)) {
        try {
          const info = await this.getCompoundInfo(cid);
          const synonyms = await this.getSynonyms(cid);
          compounds.push({
            ...info,
            synonyms: synonyms.slice(0, 5),
            score: synonyms[0]?.toLowerCase() === name.toLowerCase() ? 1 : 0.8
          });
        } catch (error) {
          logger.warn(`Failed to get compound info for CID ${cid}`, error);
        }
      }
      
      compounds.sort((a, b) => b.score - a.score);
      
      this.cache.set(cacheKey, compounds);
      return compounds;
    } catch (error) {
      if (error.message.includes('not found')) {
        return [];
      }
      throw error;
    }
  }

  async searchByStructure(smiles, threshold = 0.8) {
    const cacheKey = `search:structure:${smiles}:${threshold}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseURL}/compound/fastsimilarity_2d/smiles/${encodeURIComponent(smiles)}/cids/JSON`;
    const params = {
      Threshold: Math.floor(threshold * 100),
      MaxRecords: 50
    };
    
    try {
      const result = await this.request(url, params);
      const cids = result.IdentifierList?.CID || [];
      
      // Get details for results
      const compounds = [];
      for (const cid of cids) {
        try {
          const info = await this.getCompoundInfo(cid);
          compounds.push({
            ...info,
            similarity: threshold // Approximate, PubChem doesn't return exact scores
          });
        } catch (error) {
          logger.warn(`Failed to get compound info for CID ${cid}`, error);
        }
      }
      
      this.cache.set(cacheKey, compounds);
      return compounds;
    } catch (error) {
      if (error.message.includes('not found')) {
        return [];
      }
      throw error;
    }
  }

  async searchByInChIKey(inchiKey) {
    const cacheKey = `search:inchikey:${inchiKey}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseURL}/compound/inchikey/${inchiKey}/cids/JSON`;
    
    try {
      const result = await this.request(url);
      const cids = result.IdentifierList?.CID || [];
      
      if (cids.length === 0) {
        return null;
      }
      
      const info = await this.getCompoundInfo(cids[0]);
      
      this.cache.set(cacheKey, info);
      return info;
    } catch (error) {
      if (error.message.includes('not found')) {
        return null;
      }
      throw error;
    }
  }

  async getBioAssayData(cid) {
    const cacheKey = `bioassay:${cid}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseURL}/compound/cid/${cid}/assaysummary/JSON`;
    
    try {
      const result = await this.request(url);
      const summary = result.Table?.Row?.[0]?.Cell || [];
      
      const bioAssayData = {
        allCount: summary[0] || 0,
        activeCount: summary[1] || 0,
        inactiveCount: summary[2] || 0,
        inconclusiveCount: summary[3] || 0,
        unspecifiedCount: summary[4] || 0,
        probeCount: summary[5] || 0
      };
      
      this.cache.set(cacheKey, bioAssayData);
      return bioAssayData;
    } catch (error) {
      logger.warn(`Failed to get bioassay data for CID ${cid}`, error);
      return null;
    }
  }

  async getCrossReferences(cid) {
    const cacheKey = `xrefs:${cid}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.pugViewURL}/data/compound/${cid}/JSON`;
    
    try {
      const result = await this.request(url);
      const sections = result.Record?.Section || [];
      
      const xrefs = {
        pubchem: [cid.toString()],
        chembl: [],
        drugbank: [],
        kegg: [],
        chebi: [],
        chemspider: [],
        cas: [],
        unii: [],
        wikipedia: []
      };
      
      // Extract cross-references from different sections
      const findInSections = (sections, path) => {
        for (const section of sections) {
          if (section.TOCHeading === 'Names and Identifiers') {
            const subSections = section.Section || [];
            for (const subSection of subSections) {
              if (subSection.TOCHeading === 'Other Identifiers') {
                const infoList = subSection.Information || [];
                for (const info of infoList) {
                  const name = info.ReferenceNumber?.toString() || '';
                  const value = info.Value?.StringWithMarkup?.[0]?.String || '';
                  
                  if (name.includes('ChEMBL')) xrefs.chembl.push(value);
                  else if (name.includes('DrugBank')) xrefs.drugbank.push(value);
                  else if (name.includes('KEGG')) xrefs.kegg.push(value);
                  else if (name.includes('ChEBI')) xrefs.chebi.push(value);
                  else if (name.includes('ChemSpider')) xrefs.chemspider.push(value);
                  else if (name.includes('CAS')) xrefs.cas.push(value);
                  else if (name.includes('UNII')) xrefs.unii.push(value);
                }
              }
            }
          }
        }
      };
      
      findInSections(sections);
      
      this.cache.set(cacheKey, xrefs);
      return xrefs;
    } catch (error) {
      logger.warn(`Failed to get cross-references for CID ${cid}`, error);
      return {
        pubchem: [cid.toString()],
        chembl: [],
        drugbank: [],
        kegg: [],
        chebi: [],
        chemspider: [],
        cas: [],
        unii: [],
        wikipedia: []
      };
    }
  }

  async mapIdentifier(identifier, fromDb, toDb) {
    const mappingStrategies = {
      'smiles_to_pubchem': async (smiles) => {
        const results = await this.searchByStructure(smiles, 1.0); // Exact match
        return results.map(r => r.id.toString());
      },
      'inchikey_to_pubchem': async (inchiKey) => {
        const result = await this.searchByInChIKey(inchiKey);
        return result ? [result.id.toString()] : [];
      },
      'name_to_pubchem': async (name) => {
        const results = await this.searchByName(name);
        return results.map(r => r.id.toString());
      },
      'pubchem_to_chembl': async (cid) => {
        const xrefs = await this.getCrossReferences(cid);
        return xrefs.chembl;
      },
      'pubchem_to_drugbank': async (cid) => {
        const xrefs = await this.getCrossReferences(cid);
        return xrefs.drugbank;
      },
      'pubchem_to_kegg': async (cid) => {
        const xrefs = await this.getCrossReferences(cid);
        return xrefs.kegg;
      }
    };

    const strategyKey = `${fromDb}_to_${toDb}`;
    const strategy = mappingStrategies[strategyKey];
    
    if (strategy) {
      return await strategy(identifier);
    }

    return [];
  }

  async validateIdentifier(identifier, namespace = 'cid') {
    try {
      const info = await this.getCompoundInfo(identifier, namespace);
      return { valid: true, info };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  async getBatchInfo(identifiers, namespace = 'cid') {
    const results = {};
    const batchSize = 100; // PubChem allows batch queries
    
    for (let i = 0; i < identifiers.length; i += batchSize) {
      const batch = identifiers.slice(i, i + batchSize);
      const idList = batch.join(',');
      
      try {
        const url = `${this.baseURL}/compound/${namespace}/${idList}/property/MolecularFormula,MolecularWeight,CanonicalSMILES,InChIKey,IUPACName/JSON`;
        const result = await this.request(url);
        
        if (result.PropertyTable?.Properties) {
          for (const prop of result.PropertyTable.Properties) {
            results[prop.CID] = {
              id: prop.CID,
              name: prop.IUPACName,
              molecularFormula: prop.MolecularFormula,
              molecularWeight: prop.MolecularWeight,
              smiles: prop.CanonicalSMILES,
              inchiKey: prop.InChIKey
            };
          }
        }
      } catch (error) {
        logger.error(`Failed to get batch info for ${batch.length} compounds`, error);
      }
    }
    
    return results;
  }

  async getRelatedCompounds(cid, relationship = 'similar') {
    const cacheKey = `related:${cid}:${relationship}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    let url;
    switch (relationship) {
      case 'similar':
        url = `${this.baseURL}/compound/fastsimilarity_2d/cid/${cid}/cids/JSON`;
        break;
      case 'parent':
        url = `${this.baseURL}/compound/cid/${cid}/cids/JSON?cids_type=parent`;
        break;
      case 'same_connectivity':
        url = `${this.baseURL}/compound/cid/${cid}/cids/JSON?cids_type=same_connectivity`;
        break;
      default:
        throw new Error(`Unknown relationship type: ${relationship}`);
    }
    
    try {
      const result = await this.request(url);
      const cids = result.IdentifierList?.CID || [];
      
      this.cache.set(cacheKey, cids);
      return cids;
    } catch (error) {
      logger.warn(`Failed to get related compounds for CID ${cid}`, error);
      return [];
    }
  }

  clearCache() {
    this.cache.flushAll();
    logger.info('PubChem connector cache cleared');
  }
}

module.exports = new PubChemConnector(); 