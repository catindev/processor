import * as flows from '@processengine/flows';
import * as mappings from '@processengine/mappings';
import * as rules from '@processengine/rules';
import { createRequire } from 'node:module';
import { HttpError } from './errors.js';

const require = createRequire(import.meta.url);
const decisions = require('@processengine/decisions');

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function ensureObject(value, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, message);
  }
}

function assertStateShape(state) {
  ensureObject(state, 'Request body must be a ProcessState object.');
  for (const key of ['processId', 'id', 'version', 'status', 'traceMode', 'currentStepId', 'currentStepType', 'currentStepSubtype', 'context', 'history', 'result', 'meta']) {
    if (!(key in state)) {
      throw new HttpError(400, `ProcessState is missing required field: ${key}`);
    }
  }

  if (!['off', 'basic', 'verbose'].includes(state.traceMode)) {
    throw new HttpError(400, 'ProcessState.traceMode must be one of: off, basic, verbose.');
  }
}


function normalizeTraceMode(value) {
  if (value === false || value == null || value === '') return 'off';
  if (value === 'off' || value === 'basic' || value === 'verbose') return value;
  return 'off';
}

function normalizeStateForTransport(runtime, state) {
  const next = cloneJson(state);

  next.processId = String(next.processId ?? '');
  next.id = String(next.id ?? runtime.flowInfo?.id ?? runtime.ids?.flowId ?? '');
  next.version = String(next.version ?? runtime.flowInfo?.version ?? runtime.manifest?.artifactSetVersion ?? 'unknown');
  next.status = String(next.status ?? 'ACTIVE');
  next.traceMode = normalizeTraceMode(next.traceMode ?? runtime.config.traceMode);
  next.currentStepId = String(next.currentStepId ?? '');
  next.currentStepType = String(next.currentStepType ?? '');
  next.currentStepSubtype = String(next.currentStepSubtype ?? '');

  if (!next.context || typeof next.context !== 'object' || Array.isArray(next.context)) {
    next.context = {};
  }
  for (const zone of ['input', 'checks', 'facts', 'decisions', 'steps', 'effects']) {
    if (!next.context[zone] || typeof next.context[zone] !== 'object' || Array.isArray(next.context[zone])) {
      next.context[zone] = {};
    }
  }

  if (!Array.isArray(next.history)) {
    next.history = [];
  }
  if (!('result' in next)) {
    next.result = null;
  }
  if (!next.meta || typeof next.meta !== 'object' || Array.isArray(next.meta)) {
    next.meta = {};
  }
  return next;
}

function normalizeDecisionResult(raw) {
  return {
    outcome: raw.decision,
    reason: raw.reason,
    engineStatus: raw.status
  };
}

function mapRuntimeError(error) {
  if (error instanceof HttpError) return error;
  return new HttpError(409, error.message, { name: error.name });
}

export function createProcessor(runtime) {
  return {
    artifactInfo() {
      return {
        artifactSetId: runtime.manifest.artifactSetId,
        artifactSetVersion: runtime.manifest.artifactSetVersion,
        flowId: runtime.ids.flowId
      };
    },

    init(body) {
      ensureObject(body, 'Request body must be an object.');
      if (!body.processId) {
        throw new HttpError(400, 'processId is required.');
      }
      ensureObject(body.application, 'application is required and must be an object.');
      ensureObject(body.application.payload, 'application.payload is required and must be an object.');
      ensureObject(body.application.context, 'application.context is required and must be an object.');

      try {
        const createdState = flows.createProcessState({
          flow: runtime.prepared.flow,
          processId: String(body.processId),
          input: { application: cloneJson(body.application) },
          meta: {
            artifactSetId: runtime.manifest.artifactSetId,
            artifactSetVersion: runtime.manifest.artifactSetVersion
          },
          trace: runtime.config.traceMode
        });
        return normalizeStateForTransport(runtime, createdState);
      } catch (error) {
        throw mapRuntimeError(error);
      }
    },

    step(state) {
      assertStateShape(state);
      try {
        return flows.plan(runtime.prepared.flow, cloneJson(state));
      } catch (error) {
        throw mapRuntimeError(error);
      }
    },

    execute(state) {
      assertStateShape(state);
      const current = cloneJson(state);
      try {
        const step = flows.plan(runtime.prepared.flow, current);
        if (step.type !== 'PROCESS') {
          throw new HttpError(409, 'Only PROCESS steps can be advanced through /execute.');
        }

        // /execute is a host-facing convenience facade over current PROCESS-step advancement:
        // executable PROCESS steps execute runtime and then reduce; ROUTE/SWITCH reduce only.
        if (step.subtype === 'SWITCH' || step.subtype === 'ROUTE') {
          const reducedState = flows.reduce(step, current, null);
          return normalizeStateForTransport(runtime, reducedState);
        }

        let output;
        if (step.subtype === 'RULES') {
          output = rules.evaluateRules(runtime.prepared.rules, {
            pipelineId: step.artefactId,
            payload: step.input.payload,
            context: step.input.context
          });
        } else if (step.subtype === 'MAPPINGS') {
          output = mappings.executeMappings(runtime.prepared.mapping, { validation: step.input }).output;
        } else if (step.subtype === 'DECISIONS') {
          const raw = decisions.evaluate(runtime.prepared.decision, step.artefactId, step.input);
          output = normalizeDecisionResult(raw);
        } else {
          throw new HttpError(409, `Unsupported PROCESS subtype for MVP processor: ${step.subtype}`);
        }

        const reducedState = flows.reduce(step, current, output);
        return normalizeStateForTransport(runtime, reducedState);
      } catch (error) {
        throw mapRuntimeError(error);
      }
    }
  };
}
