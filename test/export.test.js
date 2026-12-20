import test from 'node:test';
import assert from 'node:assert/strict';
import { emptySketch, addStroke } from '../src/lab/store.js';
import { runExperiment } from '../src/lab/experiment.js';
import { exportSketch } from '../src/lab/export.js';

test('document export preserves raw and separates SVG and configuration', () => {
  const raw = addStroke(emptySketch(), [{ x: 1, y: 2, t: 0 }, { x: 3, y: 4, t: 10 }]);
  const before = JSON.stringify(raw);
  const document = exportSketch(raw, runExperiment(raw, {}), 'auto');
  assert.deepEqual(document.original, raw);
  assert.equal(document.processed.strokes[0].sourceStrokeId, raw.strokes[0].id);
  assert.equal(document.processed.strokes[0].d, 'M 1 2 L 3 4');
  document.original.strokes[0].points[0].x = 999;
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(document.configuration.recognitionLabels, []);
  assert.throws(() => exportSketch(raw, null, 'auto'));
});
