import test from 'node:test';
import assert from 'node:assert/strict';
import { mapRaw, correspondenceErrors } from '../src/core/geometry.js';
import { resample } from '../src/core/resample.js';
import { SG5, MA5, smooth } from '../src/core/filters.js';
import { shortStraw, minimumIndex } from '../src/core/corners.js';
import { processStroke } from '../src/core/pipeline.js';
import { createFixture, CASES } from '../src/lab/fixtures.js';
import { evaluateStroke } from '../src/lab/metrics.js';
import { snapshot, addStroke, emptySketch, toggleAnchor, validateSketch } from '../src/lab/store.js';
import { runExperiment } from '../src/lab/experiment.js';

const stroke = points => ({ id: 's', points });
const line = Array.from({ length: 7 }, (_, x) => ({ x, y: 0 }));

test('MA/SG kernels normalize; quadratic SG moments and polynomial reproduction', () => {
  for (const c of [SG5, MA5]) assert.ok(Math.abs(c.reduce((a, b) => a + b) - 1) < 1e-12);
  for (const power of [1, 2]) assert.ok(Math.abs(SG5.reduce((s, v, i) => s + v * (i - 2) ** power, 0)) < 1e-12);
  const points = Array.from({ length: 15 }, (_, x) => ({ x, y: 3 * x * x - 2 * x + 9 }));
  const result = smooth(points, 'sg');
  result.output.forEach((p, i) => assert.ok(Math.abs(p.y - points[i].y) < 1e-10));
});

test('resampling accumulates short segments, preserves remainder endpoint and mapping', () => {
  const result = resample(mapRaw(line), 2.5);
  assert.deepEqual(result.map(p => p.x), [0, 2.5, 5, 6]);
  assert.deepEqual(result.map(p => p.source), [0, 2.5, 5, 6]);
  assert.throws(() => resample(mapRaw(line), 0));
  assert.throws(() => resample(mapRaw(line), 0.01, 10));
});

test('duplicate coordinates do not delete distinct coordinates sharing a timestamp', () => {
  const points = [{ x: 0, y: 0, t: 1 }, { x: 0, y: 0, t: 1 }, { x: 2, y: 0, t: 1 }];
  const result = resample(mapRaw(points), 1);
  assert.deepEqual(result.map(p => p.x), [0, 1, 2]); assert.equal(result.at(-1).source, 2);
});

test('ShortStraw fixes local-minimum bug and finds the single right-angle corner', () => {
  assert.equal(minimumIndex([9, 9, 1, 4, 8, 3, 9, 9], 2, 5), 2);
  const points = Array.from({ length: 101 }, (_, i) => i <= 50 ? { x: i * 2, y: 0 } : { x: 100, y: (i - 50) * 2 });
  const detected = shortStraw(mapRaw(points));
  assert.equal(detected.sources.length, 1);
  assert.ok(Math.abs(detected.sources[0] - 50) < 2);
});

test('M3 manual anchors are exact and filter windows never span anchors', () => {
  const points = Array.from({ length: 81 }, (_, i) => ({ x: i * 2, y: i === 40 ? 30 : Math.sin(i) }));
  const input = { ...stroke(points), anchors: [40] };
  const r = processStroke(input, 'hybrid', { allowFlagged: true, maxDisplacement: 100 });
  assert.equal(r.fallback, null);
  const anchor = r.output.findIndex(p => p.source === 40);
  assert.ok(anchor > 0); assert.equal(r.output[anchor].y, 30);
  assert.equal(r.mask[anchor], false); assert.equal(r.mask[anchor - 1], false); assert.equal(r.mask[anchor + 1], false);
});

test('raw snapshot is immutable across every method and parameter changes', () => {
  const data = snapshot(createFixture('corners')), before = JSON.stringify(data);
  runExperiment(data, { maxDisplacement: 100 }); runExperiment(data, { spacing: 4, strength: 0.3 });
  assert.equal(JSON.stringify(data), before); assert.ok(Object.isFrozen(data.strokes[0].points[0]));
  assert.throws(() => { data.strokes[0].points[0].x = 50; });
});

test('all selected cases preserve stroke count, finite geometry and exact raw endpoints', () => {
  for (const [name] of CASES) {
    const sketch = createFixture(name); validateSketch(sketch);
    const report = runExperiment(sketch, {});
    for (const entry of Object.values(report.methods)) {
      assert.equal(entry.results.length, sketch.strokes.length);
      entry.results.forEach((r, i) => {
        const points = sketch.strokes[i].points;
        assert.ok(r.output.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
        if (points.length) {
          assert.equal(r.output[0].x, points[0].x); assert.equal(r.output[0].y, points[0].y);
          assert.equal(r.output.at(-1).x, points.at(-1).x); assert.equal(r.output.at(-1).y, points.at(-1).y);
        }
      });
    }
  }
});

test('spike/gap flags cause explicit raw fallback, never automatic deletion', () => {
  const data = createFixture('outlier');
  for (const s of data.strokes) {
    const r = processStroke(s, 'sg'); assert.ok(r.fallback);
    assert.deepEqual(r.output.map(({ x, y, t }) => ({ x, y, t })), s.points);
  }
  assert.ok(processStroke(data.strokes[0], 'sg').flags.spikes.includes(100));
});

test('strict displacement budget rolls back output; checks raw knots as well as sampled knots', () => {
  const s = createFixture('line').strokes[0], r = processStroke(s, 'ma', { maxDisplacement: 0 });
  assert.ok(r.fallback); assert.equal(evaluateStroke(s, r).deviationMax, 0);
  const a = mapRaw([{ x: 0, y: 0 }, { x: 1, y: 10 }, { x: 2, y: 0 }]);
  const b = [a[0], a[2]];
  assert.equal(correspondenceErrors(a, b).max, 10);
});

test('SG improves synthetic line ground-truth RMSE with permissive budget', () => {
  const s = createFixture('line').strokes[0], r = processStroke(s, 'sg', { maxDisplacement: 100 });
  assert.equal(r.fallback, null);
  const m = evaluateStroke(s, r); assert.ok(m.groundTruthRmse < m.rawGroundTruthRmse);
});

test('sampling schedules give consistent smooth clean curve; closed loops/backtracking terminate', () => {
  const s = createFixture('sampling');
  const results = s.strokes.map(p => processStroke(p, 'sg', { maxDisplacement: 100 }));
  results.forEach((r, i) => { assert.equal(r.fallback, null); assert.ok(evaluateStroke(s.strokes[i], r).groundTruthRmse < 1); });
  const p = [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 0 }];
  assert.equal(processStroke(stroke(p), 'hybrid', { maxDisplacement: 100 }).output.at(-1).y, 0);
});

test('annotated T-junction pinned in M3; measurements remain separate from intent', () => {
  const report = runExperiment(createFixture('junction'), { maxDisplacement: 100 });
  assert.equal(report.methods.hybrid.metrics.junctionGap, 0);
  assert.ok(!('intentAccuracy' in report.methods.hybrid.metrics));
});

test('validation rejects invalid points, timestamps, parameters, anchors and imports atomically', () => {
  for (const points of [[{ x: NaN, y: 1 }], [{ x: 1, y: Infinity }], [{ x: 0, y: 0, t: 2 }, { x: 1, y: 1, t: 1 }]])
    assert.throws(() => processStroke(stroke(points)));
  assert.throws(() => processStroke(stroke(line), 'sg', { spacing: 0 }));
  assert.throws(() => processStroke({ ...stroke(line), anchors: [999] }));
  assert.throws(() => snapshot({ version: 0, strokes: [] }));
  const initial = emptySketch(), added = addStroke(initial, line), anchored = toggleAnchor(added, 0, 3);
  assert.equal(initial.strokes.length, 0); assert.deepEqual(anchored.strokes[0].anchors, [3]);
});

test('missing ground truth stays null; no classifier proxy invented', () => {
  const s = stroke(line), r = processStroke(s, 'ma'), m = evaluateStroke(s, r);
  assert.equal(m.groundTruthRmse, null); assert.equal(m.corner, null);
});

test('duplicate runs preserve exact source mapping and manually selected raw anchor', () => {
  const points = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
  const r = resample(mapRaw(points), 5);
  assert.deepEqual(r.map(p => p.x), [0, 5, 10, 15, 20]);
  assert.deepEqual(r.map(p => p.source), [0, 1.5, 2, 3.5, 4]);
  const output = processStroke({ ...stroke(points), anchors: [1] }, 'hybrid', { maxDisplacement: 100 });
  assert.equal(output.output.find(p => p.source === 1).x, 0);
});

test('diagnostic detector work cap does not disable baseline smoothing', () => {
  const points = Array.from({ length: 2000 }, (_, i) => ({ x: i % 2, y: 0 }));
  const r = processStroke(stroke(points), 'sg', { maxDisplacement: 100, allowFlagged: true });
  assert.ok(r.detectorWarning); assert.equal(r.fallback, null);
  assert.ok(processStroke(stroke(points), 'hybrid', { maxDisplacement: 100, allowFlagged: true }).fallback);
});

test('sampling challenge exposes inter-schedule comparison', () => {
  const result = runExperiment(createFixture('sampling'), {});
  assert.ok(result.methods.sg.metrics.samplingRmse < 1);
});

test('nonuniform straight sampling and duplicate runs have zero geometric deviation', () => {
  const points = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 30, y: 0 }];
  const r = processStroke(stroke(points), 'sg', { spacing: 2, maxDisplacement: 0 });
  assert.equal(r.fallback, null);
  assert.ok(correspondenceErrors(mapRaw(points), r.output).max < 1e-9);
});

test('uniform convolution does not cross a fractional final interval', () => {
  const points = Array.from({ length: 10 }, (_, i) => ({ x: i, y: i * i, source: i, s: i === 9 ? 8.25 : i }));
  const r = smooth(points, 'ma');
  assert.equal(r.mask[7], false); assert.equal(r.output[7].y, points[7].y);
});
