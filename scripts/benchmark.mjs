import { writeFile } from 'node:fs/promises';
import { cpus, platform, arch, release } from 'node:os';
import { createFixture, CASES } from '../src/lab/fixtures.js';
import { runExperiment, benchmark } from '../src/lab/experiment.js';
import { DEFAULTS } from '../src/core/pipeline.js';

const artifact = { measuredAt: new Date().toISOString(), node: process.version,
  environment: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length },
  notes: '3 warmups + 20 runs. Pipeline only, including diagnostic detector for all methods; excludes metrics/render/transfer. Synthetic fixtures, no human pilot. Memory is process heap, not per-method peak.',
  cases: [] };
for (const [name] of CASES) {
  const sketch = createFixture(name);
  const evaluation = runExperiment(sketch, DEFAULTS), timing = benchmark(sketch, DEFAULTS, 20);
  artifact.cases.push({ name, parameters: DEFAULTS, timing, methods: Object.fromEntries(Object.entries(evaluation.methods).map(([m, entry]) => [m, entry.metrics])) });
}
for (const size of [100, 500, 2000, 100000]) {
  const sketch = { version: 1, canvas: { width: 1000, height: 600 }, strokes: [{ id: `stress-${size}`, points: Array.from({ length: size }, (_, i) => ({ x: 100 + i / (size - 1) * 800, y: 300 + 80 * Math.sin(i / (size - 1) * 6), t: i })) }] };
  artifact.cases.push({ name: `runtime-${size}`, timing: benchmark(sketch, DEFAULTS, 20),
    methods: Object.fromEntries(Object.entries(runExperiment(sketch, DEFAULTS).methods).map(([m, entry]) => [m, entry.metrics])) });
}
artifact.heapUsedBytesAfter = process.memoryUsage().heapUsed;
const output = new URL('../results/benchmark-results.json', import.meta.url);
await writeFile(output, JSON.stringify(artifact, null, 2) + '\n');
console.table(artifact.cases.flatMap(c => Object.entries(c.timing.methods).map(([method, timing]) => ({ case: c.name, method,
  p95Ms: timing.p95.toFixed(3), maxMs: timing.max.toFixed(3), fallback: c.methods[method].fallbackCount,
  gtRmse: c.methods[method].groundTruthRmse?.toFixed(3) ?? 'n/a' }))));
console.log('Saved results/benchmark-results.json');
