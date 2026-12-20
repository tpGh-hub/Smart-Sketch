import { writeFile } from 'node:fs/promises';
import { createFixture, CASES } from '../src/lab/fixtures.js';
import { runExperiment } from '../src/lab/experiment.js';
import { DEFAULTS } from '../src/core/pipeline.js';

const cases = [];
for (const [name] of CASES) {
  const configurations = {};
  for (const windowSize of [5, 11, 21]) {
    const report = runExperiment(createFixture(name), { windowSize });
    configurations[windowSize] = { parameters: report.parameters, methods: Object.fromEntries(Object.entries(report.methods).map(([key, entry]) => [key,
      { metrics: entry.metrics, decisions: entry.results.map(r => ({ id: r.id, selection: r.selection, fallback: r.fallback,
        candidateCorners: r.cornerCandidates.length, acceptedCorners: r.detected.length })) }])) };
  }
  cases.push({ name, configurations });
}
const artifact = { measuredAt: new Date().toISOString(), node: process.version, defaults: DEFAULTS,
  note: 'Synthetic quality comparison. All windows use current corner verification and the same 6 px displacement budget; window 5 is not an exact reproduction of the historical pipeline. No human intent labels or real-mouse validation.', cases };
await writeFile(new URL('../results/cleaning-evaluation.json', import.meta.url), JSON.stringify(artifact, null, 2) + '\n');
for (const c of cases) console.log(c.name, JSON.stringify(Object.fromEntries(Object.entries(c.configurations).map(([size, config]) => [size,
  { autoGT: config.methods.auto.metrics.groundTruthRmse, rawGT: config.methods.auto.metrics.rawGroundTruthRmse, fallback: config.methods.auto.metrics.fallbackCount }]))));
