'use strict';

const ENTRYPOINT_ID = 'entrypoints.beneficiary.fl_resident.validation_outcome';

const decisionSnapshot = {
  artifacts: [
    {
      id: `${ENTRYPOINT_ID}.continue_approve`,
      type: 'decision-rule',
      description: 'Validation allows clean continuation -> approve.',
      when: { 'resolutionClass': 'CONTINUE' },
      then: {
        decision: 'APPROVE',
        reason: 'CONTINUE',
        metadata: { outcome: 'APPROVE', resolutionClass: 'CONTINUE' },
        tags: ['approve_path', 'clean_success']
      }
    },
    {
      id: `${ENTRYPOINT_ID}.continue_with_warnings_approve`,
      type: 'decision-rule',
      description: 'Validation allows continuation with warnings -> approve.',
      when: { 'resolutionClass': 'CONTINUE_WITH_WARNINGS' },
      then: {
        decision: 'APPROVE',
        reason: 'CONTINUE_WITH_WARNINGS',
        metadata: { outcome: 'APPROVE', resolutionClass: 'CONTINUE_WITH_WARNINGS' },
        tags: ['approve_path', 'warnings_success']
      }
    },
    {
      id: `${ENTRYPOINT_ID}.validation_reject`,
      type: 'decision-rule',
      description: 'Blocking validation errors -> reject.',
      when: { 'resolutionClass': 'VALIDATION_REJECT' },
      then: {
        decision: 'REJECT',
        reason: 'VALIDATION_REJECT',
        metadata: { outcome: 'REJECT', resolutionClass: 'VALIDATION_REJECT' },
        tags: ['reject_path', 'validation_reject']
      }
    },
    {
      id: `${ENTRYPOINT_ID}.compliance_reject`,
      type: 'decision-rule',
      description: 'Regulatory or compliance exception -> reject.',
      when: { 'resolutionClass': 'COMPLIANCE_REJECT' },
      then: {
        decision: 'REJECT',
        reason: 'COMPLIANCE_REJECT',
        metadata: { outcome: 'REJECT', resolutionClass: 'COMPLIANCE_REJECT' },
        tags: ['reject_path', 'compliance_reject']
      }
    },
    {
      id: ENTRYPOINT_ID,
      type: 'decision-set',
      description: 'Route validation facts to APPROVE or REJECT for MVP processor.',
      version: '1.0.0',
      mode: 'first_match_wins',
      missingFactPolicy: 'error',
      strict: false,
      requiredFacts: ['resolutionClass'],
      defaultDecision: { decision: 'REJECT', reason: 'REJECT_DEFAULT' },
      rules: [
        `${ENTRYPOINT_ID}.continue_approve`,
        `${ENTRYPOINT_ID}.continue_with_warnings_approve`,
        `${ENTRYPOINT_ID}.validation_reject`,
        `${ENTRYPOINT_ID}.compliance_reject`
      ]
    }
  ]
};

module.exports = { ENTRYPOINT_ID, decisionSnapshot };
