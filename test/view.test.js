import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasViewport, canvasCoordinates, fillCoordinates, zoomCanvas, differenceVectors, numericParameter, differenceProfile, magnifiedDifference } from '../src/app/view.js';
import { mapRaw } from '../src/core/geometry.js';

test('responsive canvas preserves aspect ratio and reverses pointer coordinates', () => {
  for (const [width, height] of [[500, 300], [600, 200], [300, 600], [1920, 1080]]) {
    const v = canvasViewport(width, height);
    for (const point of [{ x: 0, y: 0 }, { x: 1000, y: 600 }, { x: 213, y: 389 }]) {
      const mapped = canvasCoordinates(v.x + v.scale * point.x, v.y + v.scale * point.y, width, height);
      assert.ok(Math.abs(mapped.x - point.x) < 1e-8);
      assert.ok(Math.abs(mapped.y - point.y) < 1e-8);
    }
    assert.equal(canvasCoordinates(-100, -100, width, height).x, 0);
    assert.equal(canvasCoordinates(width + 100, height + 100, width, height).y, 600);
  }
});

test('Zoom/pan preserves capture inverse and shared logical center across canvas sizes', () => {
  const view = { zoom: 4, centerX: 310, centerY: 270 };
  for (const [w, h] of [[500, 300], [700, 210], [300, 600]]) {
    const v = canvasViewport(w, h, view);
    assert.deepEqual(canvasCoordinates(w / 2, h / 2, w, h, view), { x: 310, y: 270 });
    const point = canvasCoordinates(v.x + 321 * v.scale, v.y + 234 * v.scale, w, h, view);
    assert.ok(Math.abs(point.x - 321) < 1e-8); assert.ok(Math.abs(point.y - 234) < 1e-8);
  }
});

test('Wheel zoom keeps cursor point fixed, clamps zoom and resets framing at 100%', () => {
  const initial = { zoom: 1, centerX: 500, centerY: 300 }, before = { ...initial };
  const next = zoomCanvas(initial, 500, 300, 3, 150, 100);
  const a = canvasCoordinates(150, 100, 500, 300, initial), b = canvasCoordinates(150, 100, 500, 300, next);
  assert.ok(Math.abs(a.x - b.x) < 1e-8); assert.ok(Math.abs(a.y - b.y) < 1e-8);
  assert.deepEqual(initial, before);
  assert.equal(zoomCanvas(initial, 500, 300, 100).zoom, 8);
  assert.deepEqual(zoomCanvas(next, 500, 300, 0.2), initial);
  const edge = zoomCanvas(next, 500, 300, 4, -10000, -10000);
  assert.ok(edge.centerX >= 0 && edge.centerX <= 1000 && edge.centerY >= 0 && edge.centerY <= 600);
});

test('Diff vectors use raw arc correspondence, actual displacement and do not mutate input', () => {
  const raw = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
  const out = mapRaw(raw); out[1].y = 3;
  const before = JSON.stringify({ raw, out });
  const vectors = differenceVectors(raw, out);
  assert.equal(vectors.length, 1); assert.equal(vectors[0].delta, 3);
  assert.deepEqual(vectors[0].from, { x: 10, y: 0, source: 1, s: 10 });
  assert.equal(JSON.stringify({ raw, out }), before);
  assert.deepEqual(differenceVectors(raw, mapRaw(raw)), []);
  assert.deepEqual(differenceVectors([], []), []);
});

test('Diff caps visual vectors for a dense stroke', () => {
  const raw = Array.from({ length: 10000 }, (_, i) => ({ x: i, y: 0 }));
  const output = mapRaw(raw).map(p => ({ ...p, y: 1 }));
  assert.ok(differenceVectors(raw, output).length <= 160);
});

test('numeric parameter controls reject empty, out-of-range and non-finite values', () => {
  assert.equal(numericParameter('1.25', 0.5, 8), 1.25);
  assert.equal(numericParameter('35', 0, 100, 100), 0.35);
  for (const value of ['', '  ', 'Infinity', 'NaN', '-1', '101']) assert.equal(numericParameter(value, 0, 100), null);
});

test('Diff profile counts raw points, includes resampled knots, and finds true maximum', () => {
  const raw = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
  const output = [{ x: 0, y: 0, s: 0 }, { x: 5, y: 4, s: 5 }, { x: 10, y: 0.05, s: 10 }, { x: 20, y: 0, s: 20 }];
  const before = JSON.stringify({ raw, output });
  const p = differenceProfile(raw, output);
  assert.equal(p.changed, 0); assert.equal(p.total, 3);
  assert.equal(p.maximum.delta, 4); assert.equal(p.maximum.to.s, 5);
  assert.equal(p.pairs.length, 4);
  assert.deepEqual(magnifiedDifference(p.maximum, 5), { x: 5, y: 20 });
  assert.deepEqual(magnifiedDifference(p.maximum, 1), { x: 5, y: 4 });
  assert.equal(JSON.stringify({ raw, output }), before);
  assert.equal(differenceProfile(raw, mapRaw(raw)).changed, 0);
  assert.equal(differenceProfile([], []).maximum, null);
  output[2].y = 0.2;
  assert.equal(differenceProfile(raw, output).changed, 1);
});

test('vùng vẽ lấp đầy khung: tọa độ chuột giữ nguyên trong khung và bị kẹp ở mép', () => {
  assert.deepEqual(fillCoordinates(120.5, 40, 1564, 528), { x: 120.5, y: 40 });
  assert.deepEqual(fillCoordinates(-5, 9999, 1564, 528), { x: 0, y: 528 });
  assert.deepEqual(fillCoordinates(1600, -1, 1564, 528), { x: 1564, y: 0 });
});
