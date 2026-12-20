import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAutomatic } from '../src/lab/auto.js';
import { runExperiment, benchmark } from '../src/lab/experiment.js';
import { createFixture, CASES } from '../src/lab/fixtures.js';
import { METHODS } from '../src/core/pipeline.js';

const straight = { points: Array.from({ length: 10 }, (_, x) => ({ x, y: 0 })) };
const candidates = () => Object.fromEntries(Object.keys(METHODS).map(key => [key,
  { method: key, detected: [], fallback: null, timings: { total: 1 } }]));

test('Auto routes straight/curved/corner/anchor strokes without changing candidates', () => {
  const c = candidates(), before = structuredClone(c);
  assert.equal(selectAutomatic(straight, c).selection.selected, 'ma');
  assert.deepEqual(c, before);
  assert.equal(selectAutomatic({ points: [{ x: 0, y: 0 }, { x: 1, y: 3 }, { x: 2, y: 0 }, { x: 3, y: 3 }, { x: 4, y: 0 }] }, c).selection.selected, 'sg');
  assert.equal(selectAutomatic({ ...straight, anchors: [4] }, c).selection.selected, 'hybrid');
  c.hybrid.detected = [4];
  assert.equal(selectAutomatic(straight, c).selection.selected, 'hybrid');
});

test('Auto switches unsafe MA to safe SG, but never discards anchors or guesses after detector failure', () => {
  const c = candidates(); c.ma.fallback = 'budget';
  const result = selectAutomatic(straight, c);
  assert.equal(result.selection.selected, 'sg'); assert.ok(result.timings.total >= 3);
  c.hybrid.fallback = 'budget';
  assert.equal(selectAutomatic({ ...straight, anchors: [4] }, c).selection.outcome, 'raw');
  c.sg.detectorWarning = 'budget';
  assert.equal(selectAutomatic(straight, c).selection.outcome, 'raw');
});

test('Auto supports empty, tap and duplicate strokes', () => {
  for (const points of [[], [{ x: 0, y: 0 }], Array(6).fill({ x: 1, y: 1 })])
    assert.equal(selectAutomatic({ points }, candidates()).selection.selected, 'sg');
});

test('All fixtures: Auto uses existing outputs, preserves raw/endpoints and does not read evaluation labels', () => {
  for (const [name] of CASES) {
    const sketch = createFixture(name), before = structuredClone(sketch);
    const report = runExperiment(sketch);
    assert.deepEqual(sketch, before);
    assert.equal(report.methods.auto.metrics.endpointError, 0);
    report.methods.auto.results.forEach((r, i) => {
      assert.deepEqual(r.output, report.methods[r.selection.selected].results[i].output);
      assert.ok(r.output.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
      const { reference, cornerLabels, outlierLabels, detail, ...unlabeled } = sketch.strokes[i];
      const c = Object.fromEntries(Object.keys(METHODS).map(key => [key, report.methods[key].results[i]]));
      assert.deepEqual(selectAutomatic(unlabeled, c).selection, r.selection);
    });
  }
});

test('Auto benchmark includes candidate evaluation and retains manual benchmarks', () => {
  const result = benchmark(createFixture('line'), {}, 2);
  assert.deepEqual(Object.keys(result.methods), ['auto', 'ma', 'sg', 'hybrid']);
  for (const entry of Object.values(result.methods)) {
    assert.equal(entry.samples.length, 2); assert.ok(entry.p95 >= entry.p50);
  }
});
