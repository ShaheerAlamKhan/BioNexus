const axios = require('axios');
const NodeCache = require('node-cache');
const logger = require('../../utils/logger');
const { ExternalAPIError } = require('../../middleware/error.middleware');

class ChEMBLConnector {
  constructor() {
    this.baseURL = 'https://www.ebi.ac.uk/chembl/api/data';
    this.cache = new NodeCache({ stdTTL: 3600 }); // 1 hour cache
    
    this.axiosInstance = axios.create({
      baseURL: this.baseURL,
      timeout: 30000,
      headers: {
        'Accept': 'application/json'
      }
    });
  }

  async request(endpoint, params = {}) {
    try {
      const response = await this.axiosInstance.get(endpoint, { params });
      return response.data;
    } catch (error) {
      logger.error('ChEMBL API error', { error: error.message, endpoint, params });
      
      if (error.response?.status === 404) {
        throw new ExternalAPIError('Resource not found in ChEMBL', 'ChEMBL');
      }
      
      if (error.response?.status === 429) {
        throw new ExternalAPIError('ChEMBL rate limit exceeded', 'ChEMBL');
      }
      
      throw new ExternalAPIError(
        `ChEMBL API error: ${error.message}`,
        'ChEMBL'
      );
    }
  }

  async getMoleculeInfo(chemblId) {
    const cacheKey = `molecule:${chemblId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.request(`/molecule/${chemblId}.json`);
    
    if (!result) {
      throw new ExternalAPIError(`Molecule ${chemblId} not found`, 'ChEMBL');
    }

    const normalized = {
      id: chemblId,
      name: result.pref_name || result.molecule_chembl_id,
      smiles: result.molecule_structures?.canonical_smiles,
      inchi: result.molecule_structures?.standard_inchi,
      inchiKey: result.molecule_structures?.standard_inchi_key,
      molecularFormula: result.molecule_properties?.full_molformula,
      molecularWeight: result.molecule_properties?.mw_freebase,
      synonyms: result.molecule_synonyms?.map(s => s.molecule_synonym) || [],
      type: result.molecule_type,
      maxPhase: result.max_phase,
      firstApproval: result.first_approval,
      therapeuticFlags: result.therapeutic_flag,
      naturalProduct: result.natural_product,
      structure: {
        smiles: result.molecule_structures?.canonical_smiles,
        molfile: result.molecule_structures?.molfile
      },
      properties: {
        alogp: result.molecule_properties?.alogp,
        hba: result.molecule_properties?.hba,
        hbd: result.molecule_properties?.hbd,
        psa: result.molecule_properties?.psa,
        rotatable_bonds: result.molecule_properties?.rtb,
        aromatic_rings: result.molecule_properties?.aromatic_rings,
        heavy_atoms: result.molecule_properties?.heavy_atoms
      },
      hierarchy: {
        parent: result.molecule_hierarchy?.parent_chembl_id,
        children: result.molecule_hierarchy?.molecule_chembl_id
      }
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async getTargetInfo(chemblId) {
    const cacheKey = `target:${chemblId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.request(`/target/${chemblId}.json`);
    
    if (!result) {
      throw new ExternalAPIError(`Target ${chemblId} not found`, 'ChEMBL');
    }

    const normalized = {
      id: chemblId,
      name: result.pref_name,
      organism: result.organism,
      taxId: result.tax_id,
      type: result.target_type,
      components: result.target_components?.map(c => ({
        description: c.component_description,
        type: c.component_type,
        accession: c.accession,
        sequence: c.sequence
      })) || [],
      crossReferences: {
        uniprot: result.target_components?.map(c => c.accession).filter(Boolean) || [],
        ensembl: result.cross_references?.filter(x => x.xref_src === 'ensembl').map(x => x.xref_id) || []
      }
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async getAssayInfo(chemblId) {
    const cacheKey = `assay:${chemblId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.request(`/assay/${chemblId}.json`);
    
    if (!result) {
      throw new ExternalAPIError(`Assay ${chemblId} not found`, 'ChEMBL');
    }

    const normalized = {
      id: chemblId,
      description: result.description,
      type: result.assay_type,
      organism: result.assay_organism,
      strain: result.assay_strain,
      tissue: result.assay_tissue,
      cell: result.assay_cell_type,
      subcellular: result.assay_subcellular_fraction,
      target: result.target_chembl_id,
      document: result.document_chembl_id,
      confidence: result.confidence_score,
      parameters: result.assay_parameters
    };

    this.cache.set(cacheKey, normalized);
    return normalized;
  }

  async searchMoleculeByName(name) {
    const cacheKey = `search:molecule:${name}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.request('/molecule/search.json', {
      q: name,
      limit: 20
    });

    if (!result.molecules || result.molecules.length === 0) {
      return [];
    }

    const molecules = result.molecules.map(mol => ({
      id: mol.molecule_chembl_id,
      name: mol.pref_name || mol.molecule_chembl_id,
      synonyms: mol.molecule_synonyms?.map(s => s.molecule_synonym) || [],
      type: mol.molecule_type,
      maxPhase: mol.max_phase,
      score: mol.score || (mol.pref_name?.toLowerCase() === name.toLowerCase() ? 1 : 0.8)
    }));

    molecules.sort((a, b) => b.score - a.score);

    this.cache.set(cacheKey, molecules);
    return molecules;
  }

  async searchByStructure(smiles, similarity = 0.7) {
    const cacheKey = `search:structure:${smiles}:${similarity}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const result = await this.request('/molecule/similarity.json', {
      smiles: smiles,
      similarity: similarity * 100, // ChEMBL expects percentage
      limit: 50
    });

    if (!result.molecules || result.molecules.length === 0) {
      return [];
    }

    const molecules = result.molecules.map(mol => ({
      id: mol.molecule_chembl_id,
      name: mol.pref_name,
      smiles: mol.molecule_structures?.canonical_smiles,
      similarity: mol.similarity,
      type: mol.molecule_type
    }));

    this.cache.set(cacheKey, molecules);
    return molecules;
  }

  async getActivityData(moleculeId, targetId = null) {
    const cacheKey = `activity:${moleculeId}:${targetId || 'all'}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const params = {
      molecule_chembl_id: moleculeId,
      limit: 100
    };

    if (targetId) {
      params.target_chembl_id = targetId;
    }

    const result = await this.request('/activity.json', params);

    if (!result.activities || result.activities.length === 0) {
      return [];
    }

    const activities = result.activities.map(act => ({
      id: act.activity_id,
      assay: {
        id: act.assay_chembl_id,
        description: act.assay_description,
        type: act.assay_type
      },
      target: {
        id: act.target_chembl_id,
        name: act.target_pref_name,
        organism: act.target_organism
      },
      molecule: {
        id: act.molecule_chembl_id,
        name: act.molecule_pref_name
      },
      value: act.standard_value,
      units: act.standard_units,
      type: act.standard_type,
      relation: act.standard_relation,
      document: act.document_chembl_id,
      year: act.document_year
    }));

    this.cache.set(cacheKey, activities);
    return activities;
  }

  async mapIdentifier(identifier, fromDb, toDb) {
    const mappingStrategies = {
      'smiles_to_chembl': async (smiles) => {
        const results = await this.searchByStructure(smiles, 1.0); // Exact match
        return results.filter(r => r.similarity === 100).map(r => r.id);
      },
      'inchikey_to_chembl': async (inchiKey) => {
        const result = await this.request('/molecule/search.json', {
          q: inchiKey,
          limit: 10
        });
        return result.molecules?.map(m => m.molecule_chembl_id) || [];
      },
      'chembl_to_uniprot': async (chemblId) => {
        // Get targets associated with the molecule
        const activities = await this.getActivityData(chemblId);
        const targetIds = [...new Set(activities.map(a => a.target.id))];
        
        const uniprotIds = [];
        for (const targetId of targetIds) {
          const target = await this.getTargetInfo(targetId);
          uniprotIds.push(...target.crossReferences.uniprot);
        }
        
        return [...new Set(uniprotIds)];
      },
      'name_to_chembl': async (name) => {
        const results = await this.searchMoleculeByName(name);
        return results.map(r => r.id);
      }
    };

    const strategyKey = `${fromDb}_to_${toDb}`;
    const strategy = mappingStrategies[strategyKey];
    
    if (strategy) {
      return await strategy(identifier);
    }

    return [];
  }

  async validateIdentifier(identifier, type = 'molecule') {
    try {
      switch (type) {
        case 'molecule':
          const moleculeInfo = await this.getMoleculeInfo(identifier);
          return { valid: true, info: moleculeInfo };
        
        case 'target':
          const targetInfo = await this.getTargetInfo(identifier);
          return { valid: true, info: targetInfo };
        
        case 'assay':
          const assayInfo = await this.getAssayInfo(identifier);
          return { valid: true, info: assayInfo };
        
        default:
          return { valid: false, error: `Unsupported ChEMBL type: ${type}` };
      }
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  async getBatchInfo(identifiers, type = 'molecule') {
    const results = {};
    
    // ChEMBL doesn't have a batch endpoint, so we need to query individually
    // But we can do it in parallel
    const promises = identifiers.map(async (id) => {
      try {
        let info;
        switch (type) {
          case 'molecule':
            info = await this.getMoleculeInfo(id);
            break;
          case 'target':
            info = await this.getTargetInfo(id);
            break;
          case 'assay':
            info = await this.getAssayInfo(id);
            break;
          default:
            throw new Error(`Unsupported type: ${type}`);
        }
        results[id] = info;
      } catch (error) {
        results[id] = { error: error.message };
      }
    });

    await Promise.all(promises);
    return results;
  }

  async getCrossReferences(identifier, type = 'molecule') {
    const cacheKey = `xrefs:${type}:${identifier}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    let xrefs = {
      chembl: [identifier],
      pubchem: [],
      drugbank: [],
      uniprot: [],
      pdb: [],
      wikipedia: [],
      kegg: []
    };

    try {
      if (type === 'molecule') {
        const molecule = await this.getMoleculeInfo(identifier);
        
        // Get cross-references from the API
        const xrefResult = await this.request(`/molecule/${identifier}/xrefs.json`);
        
        if (xrefResult && xrefResult.cross_references) {
          xrefResult.cross_references.forEach(xref => {
            const src = xref.xref_src?.toLowerCase();
            if (src && xrefs[src]) {
              xrefs[src].push(xref.xref_id);
            }
          });
        }
      } else if (type === 'target') {
        const target = await this.getTargetInfo(identifier);
        xrefs.uniprot = target.crossReferences.uniprot;
        xrefs.ensembl = target.crossReferences.ensembl;
      }
    } catch (error) {
      logger.error('Failed to get cross-references', { identifier, type, error: error.message });
    }

    this.cache.set(cacheKey, xrefs);
    return xrefs;
  }

  clearCache() {
    this.cache.flushAll();
    logger.info('ChEMBL connector cache cleared');
  }
}

module.exports = new ChEMBLConnector(); 