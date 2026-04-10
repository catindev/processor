import path from 'node:path';
import fs from 'node:fs';
import { bootstrapProcessorRuntime } from '../src/bootstrap.js';
import { createProcessor } from '../src/processor.js';

const runtime = await bootstrapProcessorRuntime({
  artifactDir: path.resolve('artifacts/beneficiary-validation-v1'),
  artifactSetFile: 'artifact-set.v1.json',
  traceMode: 'off',
  port: 0
});
const processor = createProcessor(runtime);
const sampleDir = path.resolve('tests/fixtures/rules-samples');
const sampleIndex = JSON.parse(fs.readFileSync(path.join(sampleDir, 'index.json'), 'utf8'));

const rows = [];
for (const sampleDef of sampleIndex) {
  const sample = JSON.parse(fs.readFileSync(path.join(sampleDir, sampleDef.file), 'utf8'));
  let state = processor.init({
    processId: sampleDef.code,
    application: {
      payload: sample.payload,
      context: { currentDate: sample.context.currentDate }
    }
  });
  for (let i = 0; i < 4; i += 1) {
    state = processor.execute(state);
  }
  rows.push({
    code: sampleDef.code,
    finalStatus: state.status,
    finalOutcome: state.result?.outcome,
    resolutionClass: state.context.facts.validation.resolutionClass
  });
}
console.log(JSON.stringify(rows, null, 2));
