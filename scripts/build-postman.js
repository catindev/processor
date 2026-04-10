import fs from 'node:fs';
import path from 'node:path';

const baseUrl = '{{baseUrl}}';
const fixturesDir = path.resolve('tests/fixtures');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(fixturesDir, name), 'utf8'));
}

function initBody(fixtureName, processId) {
  const sample = readJson(fixtureName);
  return {
    processId,
    application: {
      payload: sample.payload,
      context: {
        currentDate: sample.context.currentDate
      }
    }
  };
}

function request(method, urlPath, rawBody, testLines = [], preRequestLines = []) {
  const item = {
    request: {
      method,
      header: [{ key: 'Content-Type', value: 'application/json' }],
      url: { raw: `${baseUrl}${urlPath}`, host: [baseUrl], path: urlPath.replace(/^\//, '').split('/') }
    }
  };
  if (rawBody !== undefined) {
    item.request.body = { mode: 'raw', raw: rawBody, options: { raw: { language: 'json' } } };
  }
  if (testLines.length || preRequestLines.length) {
    item.event = [];
    if (preRequestLines.length) {
      item.event.push({ listen: 'prerequest', script: { type: 'text/javascript', exec: preRequestLines } });
    }
    if (testLines.length) {
      item.event.push({ listen: 'test', script: { type: 'text/javascript', exec: testLines } });
    }
  }
  return item;
}

function initReq(name, fixtureName, processId, extraTests = []) {
  return {
    name,
    ...request('POST', '/init', JSON.stringify(initBody(fixtureName, processId), null, 2), [
      'pm.test("init returns state", function () { pm.response.to.have.status(200); });',
      'pm.collectionVariables.set("processState", pm.response.text());',
      ...extraTests
    ])
  };
}

function stepReq(name, expectedSubtype = null, expectedType = 'PROCESS') {
  const tests = [
    'pm.test("step returns current step", function () { pm.response.to.have.status(200); });',
    'pm.collectionVariables.set("currentStep", pm.response.text());'
  ];
  if (expectedType) {
    tests.push(`pm.test("step type is ${expectedType}", function () { pm.expect(pm.response.json().type).to.eql("${expectedType}"); });`);
  }
  if (expectedSubtype) {
    tests.push(`pm.test("step subtype is ${expectedSubtype}", function () { pm.expect(pm.response.json().subtype).to.eql("${expectedSubtype}"); });`);
  }
  return { name, ...request('POST', '/step', '{{processState}}', tests) };
}

function executeReq(name, assertions = []) {
  return {
    name,
    ...request('POST', '/execute', '{{processState}}', [
      'pm.test("execute returns updated state", function () { pm.response.to.have.status(200); });',
      'pm.collectionVariables.set("processState", pm.response.text());',
      ...assertions
    ])
  };
}

function scenarioFolder(folderName, fixtureName, processId, finalStatus, finalOutcome, resolutionClass) {
  return {
    name: folderName,
    item: [
      initReq('Init', fixtureName, processId),
      stepReq('Step 1', 'RULES'),
      executeReq('Execute 1', [
        'pm.test("after execute 1 current step is MAPPINGS", function () { pm.expect(pm.response.json().currentStepSubtype).to.eql("MAPPINGS"); });'
      ]),
      stepReq('Step 2', 'MAPPINGS'),
      executeReq('Execute 2', [
        `pm.test("after execute 2 resolutionClass is ${resolutionClass}", function () { pm.expect(pm.response.json().context.facts.validation.resolutionClass).to.eql("${resolutionClass}"); });`,
        'pm.test("after execute 2 current step is DECISIONS", function () { pm.expect(pm.response.json().currentStepSubtype).to.eql("DECISIONS"); });'
      ]),
      stepReq('Step 3', 'DECISIONS'),
      executeReq('Execute 3', [
        `pm.test("after execute 3 decision outcome is ${finalOutcome}", function () { pm.expect(pm.response.json().context.decisions.validation_outcome.outcome).to.eql("${finalOutcome}"); });`,
        'pm.test("after execute 3 current step is SWITCH", function () { pm.expect(pm.response.json().currentStepSubtype).to.eql("SWITCH"); });'
      ]),
      stepReq('Step 4', 'SWITCH'),
      executeReq('Execute 4', [
        `pm.test("final status is ${finalStatus}", function () { pm.expect(pm.response.json().status).to.eql("${finalStatus}"); });`,
        `pm.test("final outcome is ${finalOutcome}", function () { pm.expect(pm.response.json().result.outcome).to.eql("${finalOutcome}"); });`
      ])
    ]
  };
}

function errorSingleRequestFolder(name, req) {
  return { name, item: [req] };
}

const collection = {
  info: {
    name: 'Beneficiary Processor v1',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
  },
  variable: [
    { key: 'processState', value: '' },
    { key: 'currentStep', value: '' },
    { key: 'modifiedState', value: '' }
  ],
  item: [
    {
      name: 'Health',
      ...request('GET', '/health', undefined, [
        'pm.test("health returns 200", function () { pm.response.to.have.status(200); });',
        'pm.test("artifact set version is v1", function () { pm.expect(pm.response.json().artifactSetVersion).to.eql("v1"); });'
      ])
    },
    scenarioFolder('01 Clean approve', 'init-approve.json', 'postman-clean-approve', 'COMPLETE', 'APPROVE', 'CONTINUE'),
    scenarioFolder('02 Approve with warnings', 'init-approve-with-warnings.json', 'postman-approve-with-warnings', 'COMPLETE', 'APPROVE', 'CONTINUE_WITH_WARNINGS'),
    scenarioFolder('03 Validation reject', 'init-validation-reject.json', 'postman-validation-reject', 'FAIL', 'REJECT', 'VALIDATION_REJECT'),
    scenarioFolder('04 Compliance reject', 'init-compliance-reject.json', 'postman-compliance-reject', 'FAIL', 'REJECT', 'COMPLIANCE_REJECT'),
    errorSingleRequestFolder('10 Error init missing application.context', {
      name: 'Init missing application.context',
      ...request('POST', '/init', JSON.stringify({ processId: 'postman-error-init-context', application: { payload: initBody('init-approve.json', 'x').application.payload } }, null, 2), [
        'pm.test("returns 400", function () { pm.response.to.have.status(400); });',
        'pm.test("error mentions application.context", function () { pm.expect(pm.response.json().error).to.include("application.context"); });'
      ])
    }),
    errorSingleRequestFolder('11 Error execute malformed state missing processId', {
      name: 'Execute malformed state missing processId',
      ...request('POST', '/execute', JSON.stringify({ id: 'beneficiary.fl_resident.validation.mvp' }, null, 2), [
        'pm.test("returns 400", function () { pm.response.to.have.status(400); });',
        'pm.test("error mentions processId", function () { pm.expect(pm.response.json().error).to.include("processId"); });'
      ])
    }),
    {
      name: '12 Error step on terminal state',
      item: [
        initReq('Init', 'init-validation-reject.json', 'postman-error-step-terminal'),
        executeReq('Execute 1'),
        executeReq('Execute 2'),
        executeReq('Execute 3'),
        executeReq('Execute 4', [
          'pm.test("state is terminal FAIL", function () { pm.expect(pm.response.json().status).to.eql("FAIL"); });'
        ]),
        {
          name: 'Step on terminal state',
          ...request('POST', '/step', '{{processState}}', [
            'pm.test("returns 409", function () { pm.response.to.have.status(409); });',
            'pm.test("error says terminal process", function () { pm.expect(pm.response.json().error).to.match(/terminal process/i); });',
            'pm.test("error detail is XRuntimeError", function () { pm.expect(pm.response.json().details.name).to.eql("XRuntimeError"); });'
          ])
        }
      ]
    },
    {
      name: '13 Error execute on terminal state',
      item: [
        initReq('Init', 'init-approve.json', 'postman-error-execute-terminal'),
        executeReq('Execute 1'),
        executeReq('Execute 2'),
        executeReq('Execute 3'),
        executeReq('Execute 4', [
          'pm.test("state is terminal COMPLETE", function () { pm.expect(pm.response.json().status).to.eql("COMPLETE"); });'
        ]),
        {
          name: 'Execute on terminal state',
          ...request('POST', '/execute', '{{processState}}', [
            'pm.test("returns 409", function () { pm.response.to.have.status(409); });',
            'pm.test("error detail is XRuntimeError", function () { pm.expect(pm.response.json().details.name).to.eql("XRuntimeError"); });'
          ])
        }
      ]
    },
    {
      name: '14 Error inconsistent currentStep metadata',
      item: [
        initReq('Init', 'init-approve.json', 'postman-error-bad-meta'),
        {
          name: 'Step with mutated currentStepSubtype',
          ...request('POST', '/step', '{{modifiedState}}', [
            'pm.test("returns 409", function () { pm.response.to.have.status(409); });',
            'pm.test("error mentions inconsistent metadata", function () { pm.expect(pm.response.json().error).to.match(/inconsistent/i); });',
            'pm.test("error detail is XRuntimeError", function () { pm.expect(pm.response.json().details.name).to.eql("XRuntimeError"); });'
          ], [
            'const state = JSON.parse(pm.collectionVariables.get("processState"));',
            'state.currentStepSubtype = "DECISIONS";',
            'pm.collectionVariables.set("modifiedState", JSON.stringify(state));'
          ])
        }
      ]
    },
    {
      name: '15 Error missing currentStepId in preparedFlow',
      item: [
        initReq('Init', 'init-approve.json', 'postman-error-missing-step'),
        {
          name: 'Step with missing currentStepId',
          ...request('POST', '/step', '{{modifiedState}}', [
            'pm.test("returns 409", function () { pm.response.to.have.status(409); });',
            'pm.test("error mentions missing step", function () { pm.expect(pm.response.json().error).to.match(/missing_step|not present in preparedFlow/i); });',
            'pm.test("error detail is XRuntimeError", function () { pm.expect(pm.response.json().details.name).to.eql("XRuntimeError"); });'
          ], [
            'const state = JSON.parse(pm.collectionVariables.get("processState"));',
            'state.currentStepId = "missing_step";',
            'pm.collectionVariables.set("modifiedState", JSON.stringify(state));'
          ])
        }
      ]
    },
    {
      name: '16 Error execute on non-PROCESS step',
      item: [
        initReq('Init', 'init-approve.json', 'postman-error-non-process'),
        executeReq('Execute 1'),
        executeReq('Execute 2'),
        executeReq('Execute 3'),
        executeReq('Execute 4'),
        {
          name: 'Execute with terminal current step',
          ...request('POST', '/execute', '{{modifiedState}}', [
            'pm.test("returns 409", function () { pm.response.to.have.status(409); });',
            'pm.test("error says only PROCESS steps", function () { pm.expect(pm.response.json().error).to.match(/Only PROCESS steps/i); });'
          ], [
            'const state = JSON.parse(pm.collectionVariables.get("processState"));',
            'state.status = "ACTIVE";',
            'state.result = null;',
            'state.currentStepId = "finish_approve";',
            'state.currentStepType = "TERMINAL";',
            'state.currentStepSubtype = "COMPLETE";',
            'pm.collectionVariables.set("modifiedState", JSON.stringify(state));'
          ])
        }
      ]
    },
    {
      name: '17 Error switch without decision outcome',
      item: [
        initReq('Init', 'init-approve.json', 'postman-error-switch-outcome'),
        executeReq('Execute 1'),
        executeReq('Execute 2'),
        executeReq('Execute 3', [
          'pm.test("state is on SWITCH", function () { pm.expect(pm.response.json().currentStepSubtype).to.eql("SWITCH"); });'
        ]),
        {
          name: 'Execute SWITCH without decision outcome',
          ...request('POST', '/execute', '{{modifiedState}}', [
            'pm.test("returns 409", function () { pm.response.to.have.status(409); });',
            'pm.test("error mentions unresolved decision set", function () { pm.expect(pm.response.json().error).to.match(/Decision set is not resolved|outcome/i); });',
            'pm.test("error detail is XRuntimeError", function () { pm.expect(pm.response.json().details.name).to.eql("XRuntimeError"); });'
          ], [
            'const state = JSON.parse(pm.collectionVariables.get("processState"));',
            'state.context.decisions = {};',
            'pm.collectionVariables.set("modifiedState", JSON.stringify(state));'
          ])
        }
      ]
    }
  ]
};

fs.writeFileSync('postman/beneficiary-processor.postman_collection.json', JSON.stringify(collection, null, 2));
console.log('postman collection rebuilt');
