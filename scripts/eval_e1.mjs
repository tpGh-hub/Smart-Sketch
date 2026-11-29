/**
 * B9 (E1 JS): Đánh giá M1, M2, M3 và Auto trên các bộ thách thức tổng hợp.
 * Chạy: node scripts/eval_e1.mjs
 */
import { createFixture, CASES } from '../src/fixtures.js';
import { runExperiment } from '../src/experiment.js';

const rows = [];
for (const [name] of CASES) {
  const report = runExperiment(createFixture(name));
  for (const [method, entry] of Object.entries(report.methods)) {
    const m = entry.metrics;
    rows.push({
      case: name,
      method,
      pipelineMs: Number(m.pipelineMs.toFixed(3)),
      rawGtRmse: m.rawGroundTruthRmse !== null ? Number(m.rawGroundTruthRmse.toFixed(3)) : null,
      gtRmse: m.groundTruthRmse !== null ? Number(m.groundTruthRmse.toFixed(3)) : null,
      cornerF1: m.cornerF1 !== null ? Number(m.cornerF1.toFixed(3)) : null,
      endpointError: Number(m.endpointError.toFixed(3)),
      fallbackCount: m.fallbackCount,
    });
  }
}

console.table(rows);
