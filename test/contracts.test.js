import test from 'node:test';
import assert from 'node:assert/strict';
import { GEOMETRY_LABELS, makeGroup, strokeCorners, groupStrokes, recognize, fitShape, shapeToSvg } from '../src/core/contracts.js';
import { processStroke } from '../src/core/pipeline.js';

// Kiểm hợp đồng, không kiểm giá trị giả của stub: bản thật thay vào vẫn phải qua.
const tri = [{ x: 0, y: 0, t: 0 }, { x: 50, y: 0, t: 10 }, { x: 25, y: 40, t: 20 }, { x: 0, y: 0, t: 30 }];
const strokes = [
  { id: 'a', points: tri, capture: { startedAt: 1000 } },
  { id: 'b', points: tri.map(p => ({ ...p, x: p.x + 500 })), capture: { startedAt: 5000 } }
];

test('groupStrokes: mỗi nét thuộc đúng một nhóm, giữ thứ tự vẽ', () => {
  const groups = groupStrokes(strokes);
  assert.deepEqual(groups.flatMap(g => g.strokeIds), ['a', 'b']);
  for (const g of groups) assert.ok(Array.isArray(g.points) && g.points.length > 0);
  assert.deepEqual(groupStrokes([]), []);
});

test('recognize: tối đa k ứng viên, score trong [0, 1], sắp giảm dần', () => {
  for (const k of [1, 3, 5]) {
    const out = recognize(tri, k);
    assert.ok(out.length >= 1 && out.length <= k);
    out.forEach((c, i) => {
      assert.equal(typeof c.label, 'string');
      assert.ok(c.score >= 0 && c.score <= 1);
      if (i) assert.ok(out[i - 1].score >= c.score);
    });
  }
  assert.throws(() => recognize(tri, 0));
  assert.throws(() => recognize([], 3));
});

test('fitShape + shapeToSvg: mọi nhãn ra đúng một phần tử SVG', () => {
  const tags = { polygon: 'polygon', circle: 'circle', path: 'path', object: 'image' };
  for (const label of [...GEOMETRY_LABELS, 'cat']) {
    const shape = fitShape(tri, [1, 2], label);
    assert.ok(shape.type in tags, label);
    assert.match(shapeToSvg(shape), new RegExp(`^<${tags[shape.type]}\\s[^<>]*/>$`), label);
  }
  assert.equal(fitShape(tri, [], 'cat').type, 'object');
  assert.throws(() => fitShape(tri, [99], 'triangle'));
  assert.throws(() => fitShape(tri, [], ''));
  assert.throws(() => shapeToSvg({ type: 'object', label: '"/><script>', x: 0, y: 0, width: 1, height: 1 }));
  assert.throws(() => shapeToSvg(null));
});

test('strokeCorners: góc M3 đổi sang chỉ số trong nét đã làm mượt, cộng đầu/cuối nét và offset; từ chối kết quả không phải M3', () => {
  const raw = [];
  for (let i = 0; i <= 40; i++) raw.push({ x: 100 + i * 5, y: 100, t: i * 10 });
  for (let i = 1; i <= 40; i++) raw.push({ x: 300, y: 100 + i * 5, t: 400 + i * 10 });
  const stroke = { id: 'L', points: raw };
  const r = processStroke(stroke, 'hybrid');
  assert.equal(r.fallback, null);
  assert.ok(r.output.every((p, i) => p.t !== undefined && (!i || p.t >= r.output[i - 1].t)));
  const corners = strokeCorners(r, 10);
  assert.equal(corners[0], 10);
  assert.equal(corners.at(-1), 10 + r.output.length - 1);
  assert.equal(corners.length, 2 + r.protectedSources.length);
  const elbow = r.output[corners[1] - 10];
  assert.ok(Math.hypot(elbow.x - 300, elbow.y - 100) < 1, 'góc chữ L nằm ở (300, 100)');
  assert.throws(() => strokeCorners(processStroke(stroke, 'sg'), 0));
});

test('luồng A10 đầy đủ: 3 nét thẳng → M3 → makeGroup → strokeCorners → fitShape gộp đỉnh trùng → tam giác 3 đỉnh', () => {
  const edge = (id, a, b) => {
    const n = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 5);
    return { id, points: Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + i / n * (b.x - a.x), y: a.y + i / n * (b.y - a.y), t: i * 10 })) };
  };
  const A = { x: 100, y: 100 }, B = { x: 300, y: 100 }, C = { x: 200, y: 270 };
  const strokes = [edge('s1', A, B), edge('s2', B, C), edge('s3', C, A)];
  const results = strokes.map(s => processStroke(s, 'hybrid'));
  const group = makeGroup(strokes.map((s, i) => ({ ...s, points: results[i].output })));
  const corners = results.flatMap((r, i) => strokeCorners(r, group.starts[i]));
  const shape = fitShape(group.points, corners, 'triangle');
  assert.equal(shape.type, 'polygon');
  assert.equal(shape.points.length, 3);
  shape.points.forEach((p, i) => assert.ok(Math.hypot(p.x - [A, B, C][i].x, p.y - [A, B, C][i].y) < 2, `đỉnh ${i}`));
});

test('luồng A10: tam giác 3 nét → makeGroup → recognize → fitShape (góc = đầu/cuối nét) → <polygon>', () => {
  // t mỗi nét bắt đầu lại từ 0; nối thô sẽ làm t giảm và validatePoints báo lỗi.
  const edge = (id, a, b, startedAt) => ({ id, capture: { startedAt },
    points: [0, 0.5, 1].map((r, i) => ({ x: a.x + r * (b.x - a.x), y: a.y + r * (b.y - a.y), t: i * 10 })) });
  const A = { x: 100, y: 100 }, B = { x: 200, y: 100 }, C = { x: 150, y: 180 };
  const group = makeGroup([edge('s1', A, B, 0), edge('s2', B, C, 300), edge('s3', C, A, 600)]);
  assert.deepEqual(group.strokeIds, ['s1', 's2', 's3']);
  assert.deepEqual(group.starts, [0, 3, 6]);
  assert.ok(group.points.every(p => p.t === undefined));
  assert.ok(recognize(group.points, 3).length >= 1);
  const corners = group.starts; // điểm đầu mỗi nét; nét thẳng không có góc ShortStraw
  const shape = fitShape(group.points, corners, 'triangle');
  assert.equal(shape.type, 'polygon');
  assert.equal(shape.points.length, 3);
  assert.match(shapeToSvg(shape), /^<polygon points="[^"]+" [^<>]*\/>$/);
});
