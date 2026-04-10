import { readConfig } from './config.js';
import { bootstrapProcessorRuntime } from './bootstrap.js';
import { createProcessor } from './processor.js';
import { createApp } from './app.js';

const config = readConfig(process.env);
const runtime = await bootstrapProcessorRuntime(config);
const processor = createProcessor(runtime);
const app = createApp(processor);

app.listen(config.port, () => {
  console.log(`beneficiary-processor-v1 listening on ${config.port}`);
  console.log(`artifactSetId=${runtime.manifest.artifactSetId} artifactSetVersion=${runtime.manifest.artifactSetVersion}`);
});
