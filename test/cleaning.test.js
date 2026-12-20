import test from 'node:test';
import assert from 'node:assert/strict';
import { filterKernel, smooth, SG5, MA5 } from '../src/core/filters.js';
import { stableCorner } from '../src/core/corners.js';
import { mapRaw } from '../src/core/geometry.js';
import { processStroke, validateOptions } from '../src/core/pipeline.js';
import { createFixture } from '../src/lab/fixtures.js';
import { runExperiment } from '../src/lab/experiment.js';

test('All wider SG kernels reproduce quadratics, preserve mass and match SG5', () => {
  filterKernel('sg', 5).forEach((v, i) => assert.ok(Math.abs(v - SG5[i]) < 1e-14));
  assert.deepEqual(filterKernel('ma', 5), MA5);
  for (let size = 5; size <= 21; size += 2) {
    const c = filterKernel('sg', size), m = (size - 1) / 2;
    for (const power of [0, 1, 2]) assert.ok(Math.abs(c.reduce((s, v, i) => s + v * (i - m) ** power, 0) - (power === 0 ? 1 : 0)) < 1e-10);
    const p = Array.from({ length: 51 }, (_, x) => ({ x, y: x * x + x + 3 }));
    smooth(p, 'sg', 1, size).output.forEach((q, i) => assert.ok(Math.abs(q.y - p[i].y) < 1e-8));
  }
  for (const size of [0, 4, 6, 22, 11.5, NaN]) {
    assert.throws(() => filterKernel('sg', size)); assert.throws(() => validateOptions({ windowSize: size }));
  }
});

test('Wider-window Auto reduces jagged GT error without fallback or endpoint movement', () => {
  const sketch = createFixture('jagged'), before = structuredClone(sketch);
  const narrow = runExperiment(sketch, { windowSize: 5, maxDisplacement: 6 }).methods.auto;
  const wide = runExperiment(sketch, { windowSize: 11 }).methods.auto;
  assert.equal(wide.metrics.fallbackCount, 0); assert.equal(wide.metrics.endpointError, 0);
  assert.ok(wide.metrics.groundTruthRmse < narrow.metrics.groundTruthRmse * 0.5);
  assert.ok(wide.metrics.groundTruthRmse < wide.metrics.rawGroundTruthRmse * 0.25);
  assert.ok(wide.metrics.deviationMax <= 6 + 1e-9);
  assert.ok(wide.results.reduce((sum, r) => sum + r.detected.length, 0) < wide.results.reduce((sum, r) => sum + r.cornerCandidates.length, 0) / 4);
  assert.deepEqual(sketch, before);
});

test('Corner verification retains a right angle and wider M3 pins manual anchors', () => {
  const p = Array.from({ length: 101 }, (_, i) => i <= 50 ? { x: i * 2, y: 0 } : { x: 100, y: (i - 50) * 2 });
  assert.equal(stableCorner(mapRaw(p), 50, 80), true);
  const s = { id: 'right-angle', points: p, anchors: [50] };
  const r = processStroke(s, 'hybrid', { windowSize: 21 });
  assert.equal(r.fallback, null); assert.ok(r.detected.some(i => Math.abs(i - 50) <= 2));
  assert.ok(r.protectedSources.includes(50));
  const anchor = r.output.find(q => q.source === 50);
  assert.equal(anchor.x, 100); assert.equal(anchor.y, 0);
  assert.equal(runExperiment(createFixture('junction'), { windowSize: 21 }).methods.auto.metrics.junctionGap, 0);
});

test('Strict displacement, suspicious spikes and short strokes stay safe with wider windows', () => {
  const r = processStroke(createFixture('jagged').strokes[1], 'sg', { maxDisplacement: 0, windowSize: 21 });
  assert.ok(r.fallback); assert.deepEqual(r.output, mapRaw(createFixture('jagged').strokes[1].points));
  for (const s of createFixture('outlier').strokes) assert.ok(processStroke(s, 'hybrid', { windowSize: 21 }).fallback);
  for (const s of createFixture('endpoints').strokes) {
    const result = processStroke(s, 'sg', { windowSize: 21 });
    assert.ok(result.output.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  }
});

test('A wide window shrinks before the fractional final interval instead of spreading its error', () => {
  const points = Array.from({ length: 20 }, (_, i) => ({ x: i, y: i * i, s: i === 19 ? 18.25 : i }));
  const result = smooth(points, 'ma', 1, 21);
  const expected = points.slice(12, 19).reduce((sum, p) => sum + p.y / 7, 0);
  assert.ok(Math.abs(result.output[15].y - expected) < 1e-10);
  assert.equal(result.output[17].y, points[17].y);
});
