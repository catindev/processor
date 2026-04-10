'use strict';

/**
 * Flow snapshot v1 for MVP Processor flow.
 */

const FLOW_ID = 'beneficiary.fl_resident.validation.mvp';

const flowSnapshot = {
  id: FLOW_ID,
  version: '1.0.0',
  entryStepId: 'validate_input',
  steps: {
    validate_input: {
      id: 'validate_input',
      type: 'PROCESS',
      subtype: 'RULES',
      artefactId: 'entrypoints.fl_resident.full_validation',
      inputRef: '$.context.input.application',
      outputRef: '$.context.checks.entrypoints.fl_resident.full_validation',
      nextStepId: 'derive_validation_facts'
    },
    derive_validation_facts: {
      id: 'derive_validation_facts',
      type: 'PROCESS',
      subtype: 'MAPPINGS',
      artefactId: 'mappings.beneficiary.fl_resident.validation_facts.v1',
      inputRef: '$.context.checks.entrypoints.fl_resident.full_validation',
      outputRef: '$.context.facts.validation',
      nextStepId: 'choose_validation_outcome'
    },
    choose_validation_outcome: {
      id: 'choose_validation_outcome',
      type: 'PROCESS',
      subtype: 'DECISIONS',
      artefactId: 'entrypoints.beneficiary.fl_resident.validation_outcome',
      inputRef: '$.context.facts.validation',
      outputRef: '$.context.decisions.validation_outcome',
      nextStepId: 'switch_validation_outcome'
    },
    switch_validation_outcome: {
      id: 'switch_validation_outcome',
      type: 'PROCESS',
      subtype: 'SWITCH',
      decisionSetId: 'validation_outcome',
      cases: {
        APPROVE: 'finish_approve',
        REJECT: 'finish_reject'
      },
      defaultNextStepId: 'finish_reject'
    },
    finish_approve: {
      id: 'finish_approve',
      type: 'TERMINAL',
      subtype: 'COMPLETE',
      result: {
        status: 'COMPLETE',
        outcome: 'APPROVE'
      }
    },
    finish_reject: {
      id: 'finish_reject',
      type: 'TERMINAL',
      subtype: 'FAIL',
      result: {
        status: 'FAIL',
        outcome: 'REJECT'
      }
    }
  }
};

module.exports = {
  FLOW_ID,
  flowSnapshot
};
