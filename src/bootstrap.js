import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as flows from '@processengine/flows';
import * as mappings from '@processengine/mappings';
import * as rules from '@processengine/rules';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const decisions = require('@processengine/decisions');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

async function loadModule(modulePath) {
  const mod = await import(pathToFileURL(modulePath).href);
  return mod.default ?? mod;
}

export async function bootstrapProcessorRuntime(config) {
  const manifestPath = path.join(config.artifactDir, config.artifactSetFile);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Artifact manifest not found: ${manifestPath}`);
  }
  const manifest = readJson(manifestPath);
  const required = ['artifactSetId', 'artifactSetVersion', 'flow', 'rules', 'mapping', 'decision', 'customOperators'];
  for (const key of required) {
    if (!manifest[key]) {
      throw new Error(`Artifact manifest is missing required field: ${key}`);
    }
  }

  const resolve = (name) => path.join(config.artifactDir, name);
  const flowFile = resolve(manifest.flow);
  const rulesFile = resolve(manifest.rules);
  const mappingFile = resolve(manifest.mapping);
  const decisionFile = resolve(manifest.decision);
  const customOperatorsFile = resolve(manifest.customOperators);

  for (const file of [flowFile, rulesFile, mappingFile, decisionFile, customOperatorsFile]) {
    if (!fs.existsSync(file)) {
      throw new Error(`Artifact file not found: ${file}`);
    }
  }

  const flowModule = await loadModule(flowFile);
  const mappingModule = await loadModule(mappingFile);
  const decisionModule = await loadModule(decisionFile);
  const customOperators = require(customOperatorsFile);
  const rulesSnapshot = readJson(rulesFile);

  const flowSnapshot = flowModule.flowSnapshot;
  const mappingSnapshot = mappingModule.mappingSnapshot;
  const decisionSnapshot = decisionModule.decisionSnapshot;

  if (!flowSnapshot || !mappingSnapshot || !decisionSnapshot) {
    throw new Error('One of artifacts does not export expected snapshot object.');
  }

  const preparedFlow = flows.prepareFlow(flowSnapshot);
  const preparedMapping = mappings.prepareMappings(mappingSnapshot);
  const preparedRules = rules.prepareRules(rulesSnapshot, { operators: customOperators });
  const compiledDecision = decisions.compile(decisionSnapshot);

  return {
    manifest,
    flowInfo: {
      id: flowSnapshot.id,
      version: flowSnapshot.version
    },
    prepared: {
      flow: preparedFlow,
      mapping: preparedMapping,
      rules: preparedRules,
      decision: compiledDecision
    },
    ids: {
      flowId: flowModule.FLOW_ID,
      mappingId: mappingModule.MAPPING_ID,
      decisionEntrypointId: decisionModule.ENTRYPOINT_ID
    },
    config
  };
}
