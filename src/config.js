import path from 'node:path';

export function readConfig(env = process.env) {
  const artifactDir = env.PROCESSOR_ARTIFACT_DIR || path.resolve(process.cwd(), 'artifacts/beneficiary-validation-v1');
  const artifactSetFile = env.PROCESSOR_ARTIFACT_SET || 'artifact-set.v1.json';
  const traceMode = env.PROCESSOR_TRACE_MODE || 'off';
  const port = Number(env.PORT || 3000);
  return { artifactDir, artifactSetFile, traceMode, port };
}
