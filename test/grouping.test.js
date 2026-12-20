import test from 'node:test';
import assert from 'node:assert/strict';
import { groupStrokes } from '../src/core/grouping.js';

const lineStroke = (id, a, b, startedAt) => ({
  id,
  ...(startedAt !== undefined ? { capture: { startedAt } } : {}),
  points: [0, 0.5, 1].map((r, i) => ({
    x: a.x + r * (b.x - a.x),
    y: a.y + r * (b.y - a.y),
    t: i * 50,
  })),
});

test('A9: 3 nét tam giác gần nhau và vẽ liên tiếp được gom vào 1 nhóm', () => {
  const A = { x: 100, y: 100 }, B = { x: 250, y: 100 }, C = { x: 175, y: 230 };
  const strokes = [
    lineStroke('s1', A, B, 1000),
    lineStroke('s2', B, C, 1500),
    lineStroke('s3', C, A, 2000),
  ];
  const groups = groupStrokes(strokes);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].strokeIds, ['s1', 's2', 's3']);
  assert.deepEqual(groups[0].starts, [0, 3, 6]);
  assert.equal(groups[0].points.length, 9);
});

test('A9: hai hình xa nhau hoặc nghỉ lâu giữa hai hình được tách thành 2 nhóm', () => {
  const strokes = [
    lineStroke('t1', { x: 50, y: 100 }, { x: 150, y: 100 }, 1000),
    lineStroke('t2', { x: 150, y: 100 }, { x: 100, y: 200 }, 1400),
    lineStroke('t3', { x: 100, y: 200 }, { x: 50, y: 100 }, 1800),
    lineStroke('q1', { x: 500, y: 100 }, { x: 600, y: 100 }, 2200),
    lineStroke('q2', { x: 600, y: 100 }, { x: 600, y: 200 }, 2600),
  ];
  const groups = groupStrokes(strokes);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].strokeIds, ['t1', 't2', 't3']);
  assert.deepEqual(groups[1].strokeIds, ['q1', 'q2']);

  // Nghỉ lâu (> 2500ms) dù vẽ gần nhau vẫn tách nhóm
  const delayed = [
    lineStroke('a1', { x: 100, y: 100 }, { x: 200, y: 100 }, 1000),
    lineStroke('b1', { x: 110, y: 110 }, { x: 210, y: 110 }, 5000),
  ];
  const groupsDelayed = groupStrokes(delayed);
  assert.equal(groupsDelayed.length, 2);
});

test('A9: xử lý trường hợp thiếu capture.startedAt mà không lỗi', () => {
  const strokes = [
    lineStroke('s1', { x: 10, y: 10 }, { x: 90, y: 10 }),
    lineStroke('s2', { x: 90, y: 10 }, { x: 50, y: 80 }),
    lineStroke('far', { x: 500, y: 400 }, { x: 600, y: 400 }),
  ];
  const groups = groupStrokes(strokes);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].strokeIds, ['s1', 's2']);
  assert.deepEqual(groups[1].strokeIds, ['far']);
});
