'use strict';

const MAPPING_ID = 'mappings.beneficiary.fl_resident.validation_facts.v1';

const mappingSnapshot = {
  mappingId: MAPPING_ID,
  sources: {
    validation: 'object'
  },
  output: {
    'status': { from: 'sources.validation.status' },
    'control': { from: 'sources.validation.control' },
    'hasWarnings': { equals: ['sources.validation.status', 'OK_WITH_WARNINGS'] },
    'hasErrors': { equals: ['sources.validation.status', 'ERROR'] },
    'hasExceptions': { equals: ['sources.validation.status', 'EXCEPTION'] },
    'onlyWarnings': { equals: ['sources.validation.status', 'OK_WITH_WARNINGS'] },
    'hasBlockingValidationErrors': { equals: ['sources.validation.status', 'ERROR'] },
    'hasRegulatoryException': { equals: ['sources.validation.status', 'EXCEPTION'] },
    'canContinue': { equals: ['sources.validation.control', 'CONTINUE'] },
    'resolutionClass': {
      mapValue: {
        from: 'sources.validation.status',
        map: {
          OK: 'CONTINUE',
          OK_WITH_WARNINGS: 'CONTINUE_WITH_WARNINGS',
          ERROR: 'VALIDATION_REJECT',
          EXCEPTION: 'COMPLIANCE_REJECT',
          ABORT: 'COMPLIANCE_REJECT'
        },
        fallback: 'COMPLIANCE_REJECT'
      }
    }
  }
};

module.exports = { MAPPING_ID, mappingSnapshot };
