import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import request from 'supertest';
import { bootstrapProcessorRuntime } from '../src/bootstrap.js';
import { createProcessor } from '../src/processor.js';
import { createApp } from '../src/app.js';

const artifactDir = path.resolve('artifacts/beneficiary-validation-v1');
const runtime = await bootstrapProcessorRuntime({
  artifactDir,
  artifactSetFile: 'artifact-set.v1.json',
  traceMode: 'off',
  port: 0
});
const app = createApp(createProcessor(runtime));

function loadFixture(name) {
  return JSON.parse(fs.readFileSync(path.resolve('tests/fixtures', name), 'utf8'));
}

function toInitBody(sample, processId) {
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

async function runToSwitch(initBody) {
  let state = (await request(app).post('/init').send(initBody).expect(200)).body;
  for (let i = 0; i < 3; i += 1) {
    state = (await request(app).post('/execute').send(state).expect(200)).body;
  }
  return state;
}

async function runToTerminal(initBody) {
  let state = await runToSwitch(initBody);
  state = (await request(app).post('/execute').send(state).expect(200)).body;
  return state;
}

test('health endpoint exposes artifact info', async () => {
  const response = await request(app).get('/health').expect(200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.artifactSetVersion, 'v1');
});

test('init returns canonical state fields including version and traceMode', async () => {
  const sample = loadFixture('init-approve.json');
  const state = (await request(app).post('/init').send(toInitBody(sample, 'tc-init-shape')).expect(200)).body;
  assert.equal(typeof state.version, 'string');
  assert.equal(state.traceMode, 'off');
  assert.ok(Array.isArray(state.history));
  assert.ok('meta' in state);
});

test('state without version returns 400', async () => {
  const sample = loadFixture('init-approve.json');
  const state = (await request(app).post('/init').send(toInitBody(sample, 'tc-missing-version')).expect(200)).body;
  delete state.version;
  const response = await request(app).post('/step').send(state).expect(400);
  assert.match(response.body.error, /version/i);
});

test('state with boolean traceMode returns 400', async () => {
  const sample = loadFixture('init-approve.json');
  const state = (await request(app).post('/init').send(toInitBody(sample, 'tc-bool-trace')).expect(200)).body;
  state.traceMode = false;
  const response = await request(app).post('/step').send(state).expect(400);
  assert.match(response.body.error, /traceMode/i);
});

test('clean approval scenario reaches COMPLETE/APPROVE', async () => {
  const sample = loadFixture('init-approve.json');
  const state = await runToTerminal(toInitBody(sample, 'tc-approve'));
  assert.equal(state.status, 'COMPLETE');
  assert.equal(state.result.outcome, 'APPROVE');
  assert.equal(state.context.facts.validation.resolutionClass, 'CONTINUE');
});

test('warning scenario reaches COMPLETE/APPROVE', async () => {
  const sample = loadFixture('init-approve-with-warnings.json');
  const state = await runToTerminal(toInitBody(sample, 'tc-warning'));
  assert.equal(state.status, 'COMPLETE');
  assert.equal(state.result.outcome, 'APPROVE');
  assert.equal(state.context.facts.validation.resolutionClass, 'CONTINUE_WITH_WARNINGS');
});

test('validation reject scenario reaches FAIL/REJECT', async () => {
  const sample = loadFixture('init-validation-reject.json');
  const state = await runToTerminal(toInitBody(sample, 'tc-validation-reject'));
  assert.equal(state.status, 'FAIL');
  assert.equal(state.result.outcome, 'REJECT');
  assert.equal(state.context.facts.validation.resolutionClass, 'VALIDATION_REJECT');
});

test('compliance reject scenario reaches FAIL/REJECT', async () => {
  const sample = loadFixture('init-compliance-reject.json');
  const state = await runToTerminal(toInitBody(sample, 'tc-compliance-reject'));
  assert.equal(state.status, 'FAIL');
  assert.equal(state.result.outcome, 'REJECT');
  assert.equal(state.context.facts.validation.resolutionClass, 'COMPLIANCE_REJECT');
});

test('/step is idempotent for same state', async () => {
  const sample = loadFixture('init-approve.json');
  const initState = (await request(app).post('/init').send(toInitBody(sample, 'tc-step')).expect(200)).body;
  const step1 = (await request(app).post('/step').send(initState).expect(200)).body;
  const step2 = (await request(app).post('/step').send(initState).expect(200)).body;
  assert.deepEqual(step1, step2);
});

test('invalid init body without application.context returns 400', async () => {
  const sample = loadFixture('init-approve.json');
  const response = await request(app)
    .post('/init')
    .send({
      processId: 'tc-init-missing-context',
      application: { payload: sample.payload }
    })
    .expect(400);
  assert.match(response.body.error, /application.context/i);
});

test('invalid state shape without processId returns 400', async () => {
  const response = await request(app)
    .post('/execute')
    .send({ id: 'beneficiary.fl_resident.validation.mvp' })
    .expect(400);
  assert.match(response.body.error, /processId/i);
});

test('/step on terminal state returns 409 runtime error', async () => {
  const sample = loadFixture('init-validation-reject.json');
  const terminalState = await runToTerminal(toInitBody(sample, 'tc-terminal-step'));
  const response = await request(app).post('/step').send(terminalState).expect(409);
  assert.match(response.body.error, /terminal process/i);
  assert.equal(response.body.details.name, 'XRuntimeError');
});

test('/execute on terminal state returns 409 runtime error', async () => {
  const sample = loadFixture('init-approve.json');
  const terminalState = await runToTerminal(toInitBody(sample, 'tc-terminal-execute'));
  const response = await request(app).post('/execute').send(terminalState).expect(409);
  assert.match(response.body.error, /terminal|current step|process/i);
  assert.equal(response.body.details.name, 'XRuntimeError');
});

test('state with inconsistent current step metadata returns 409', async () => {
  const sample = loadFixture('init-approve.json');
  const state = (await request(app).post('/init').send(toInitBody(sample, 'tc-bad-meta')).expect(200)).body;
  state.currentStepSubtype = 'DECISIONS';
  const response = await request(app).post('/step').send(state).expect(409);
  assert.match(response.body.error, /inconsistent/i);
  assert.equal(response.body.details.name, 'XRuntimeError');
});

test('state with missing currentStepId in preparedFlow returns 409', async () => {
  const sample = loadFixture('init-approve.json');
  const state = (await request(app).post('/init').send(toInitBody(sample, 'tc-missing-step')).expect(200)).body;
  state.currentStepId = 'missing_step';
  const response = await request(app).post('/step').send(state).expect(409);
  assert.match(response.body.error, /missing_step|not present in preparedFlow/i);
  assert.equal(response.body.details.name, 'XRuntimeError');
});

test('execute on non-PROCESS current step returns 409', async () => {
  const sample = loadFixture('init-approve.json');
  const terminalState = await runToTerminal(toInitBody(sample, 'tc-non-process'));
  terminalState.status = 'ACTIVE';
  terminalState.result = null;
  terminalState.currentStepId = 'finish_approve';
  terminalState.currentStepType = 'TERMINAL';
  terminalState.currentStepSubtype = 'COMPLETE';
  const response = await request(app).post('/execute').send(terminalState).expect(409);
  assert.match(response.body.error, /only process steps can be advanced/i);
});

test('switch step without resolved decision outcome returns 409', async () => {
  const sample = loadFixture('init-approve.json');
  const switchState = await runToSwitch(toInitBody(sample, 'tc-switch-missing-outcome'));
  switchState.context.decisions = {};
  const response = await request(app).post('/execute').send(switchState).expect(409);
  assert.match(response.body.error, /decision set is not resolved|outcome/i);
  assert.equal(response.body.details.name, 'XRuntimeError');
});
