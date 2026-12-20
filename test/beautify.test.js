import test from 'node:test';
import assert from 'node:assert/strict';
import { beautifyShape } from '../src/core/beautify.js';

const deg = (a, b, c) => { // góc tại b giữa ba và bc, độ
  const u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y };
  return Math.acos((u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y))) * 180 / Math.PI;
};
const rot = (pts, deg0, c = { x: 0, y: 0 }) => pts.map(p => { const a = deg0 * Math.PI / 180, x = p.x - c.x, y = p.y - c.y; return { x: c.x + x * Math.cos(a) - y * Math.sin(a), y: c.y + x * Math.sin(a) + y * Math.cos(a) }; });
const sides = pts => pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length].x - p.x, pts[(i + 1) % pts.length].y - p.y));

test('làm đều: hình chữ nhật vẽ tay lệch nhẹ thành hình chữ nhật chuẩn nằm ngang', () => {
  const sloppy = [{ x: 100, y: 102 }, { x: 304, y: 95 }, { x: 299, y: 215 }, { x: 96, y: 210 }];
  const r = beautifyShape({ type: 'polygon', points: sloppy });
  assert.ok(r.changed);
  const p = r.shape.points;
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(deg(p[(i + 3) % 4], p[i], p[(i + 1) % 4]) - 90) < 1e-6);
  assert.ok(Math.abs(p[0].y - p[1].y) < 1e-9 && Math.abs(p[0].x - p[3].x) < 1e-9, 'cạnh phải nằm ngang/thẳng đứng');
  assert.equal(JSON.stringify(sloppy[0]), JSON.stringify({ x: 100, y: 102 }), 'không sửa hình gốc');
});

test('làm đều: chữ nhật xoay 30° giữ hướng xoay; chữ nhật 100×85 không bị ép thành hình vuông', () => {
  const base = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }];
  const tilted = rot(base, 30).map((p, i) => ({ x: p.x + (i % 2 ? 2 : -2), y: p.y + (i % 2 ? -3 : 2) }));
  const r = beautifyShape({ type: 'polygon', points: tilted });
  assert.ok(r.changed);
  const p = r.shape.points;
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(deg(p[(i + 3) % 4], p[i], p[(i + 1) % 4]) - 90) < 1e-6);
  assert.ok(Math.abs(Math.abs(Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180 / Math.PI) - 30) < 3);
  const clean = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 85 }, { x: 0, y: 85 }];
  const c = beautifyShape({ type: 'polygon', points: clean });
  assert.equal(c.changed, false);
  assert.deepEqual(c.shape, { type: 'polygon', points: clean });
});

test('làm đều: gần vuông (hai cạnh chênh dưới 10%) thành hình vuông', () => {
  const r = beautifyShape({ type: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 2 }, { x: 98, y: 96 }, { x: -1, y: 94 }] });
  const s = sides(r.shape.points);
  assert.ok(r.changed && Math.max(...s) - Math.min(...s) < 1e-9);
});

test('làm đều: lục giác lệch nhẹ thành lục giác đều; tam giác đều; tam giác nhọn lệch được giữ nguyên', () => {
  const hex = rot(Array.from({ length: 6 }, (_, i) => ({ x: 80 * Math.cos(i * Math.PI / 3), y: 80 * Math.sin(i * Math.PI / 3) })), 10)
    .map((p, i) => ({ x: p.x + 200 + (i % 3) * 3, y: p.y + 150 - (i % 2) * 4 }));
  const r = beautifyShape({ type: 'polygon', points: hex });
  const s = sides(r.shape.points);
  assert.ok(r.changed && Math.max(...s) - Math.min(...s) < 1e-9);
  const tri = [{ x: 0, y: 0 }, { x: 100, y: 3 }, { x: 52, y: 88 }];
  const t = beautifyShape({ type: 'polygon', points: tri });
  assert.ok(t.changed && Math.max(...sides(t.shape.points)) - Math.min(...sides(t.shape.points)) < 1e-9);
  const scalene = [{ x: 0, y: 0 }, { x: 200, y: 40 }, { x: 40, y: 90 }];
  assert.equal(beautifyShape({ type: 'polygon', points: scalene }).changed, false);
  // đảo chiều quay vẫn ra đa giác đều
  assert.ok(beautifyShape({ type: 'polygon', points: [...hex].reverse() }).changed);
});

test('làm đều: đoạn thẳng gần ngang/dọc được dựng thẳng, đoạn xiên thật thì giữ', () => {
  const h = beautifyShape({ type: 'path', d: 'M 10 100 L 210 108' });
  assert.ok(h.changed && h.shape.d === 'M 10 104 L 210 104');
  assert.equal(beautifyShape({ type: 'path', d: 'M 0 0 L 100 90' }).changed, false);
  assert.equal(beautifyShape({ type: 'path', d: 'M 0 0 L 10 5 L 20 0' }).changed, false);
});

test('làm đều: hình tròn, vật thể, đầu vào lạ không đổi và không lỗi', () => {
  for (const s of [{ type: 'circle', cx: 1, cy: 2, r: 3 }, { type: 'object', label: 'cat', x: 0, y: 0, width: 5, height: 5 }, null, { type: 'polygon', points: [] }]) {
    const r = beautifyShape(s);
    assert.equal(r.changed, false);
    assert.equal(r.shape, s);
  }
});

test('làm đều: hình chữ nhật vẽ đi xuống trước (cạnh đầu thẳng đứng) giữ đúng rộng 300 cao 100', () => {
  const down = [{ x: 2, y: 0 }, { x: 0, y: 100 }, { x: 298, y: 103 }, { x: 301, y: 1 }];
  const r = beautifyShape({ type: 'polygon', points: down });
  const xs = r.shape.points.map(p => p.x), ys = r.shape.points.map(p => p.y);
  assert.ok(r.changed);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 300) < 3, 'rộng ≈ 300');
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 100) < 3, 'cao ≈ 100');
  // và khi xoay 90° so với bản trên (đi ngược chiều kim đồng hồ)
  const up = beautifyShape({ type: 'polygon', points: [...down].reverse() });
  const w = Math.max(...up.shape.points.map(p => p.x)) - Math.min(...up.shape.points.map(p => p.x));
  assert.ok(Math.abs(w - 300) < 3);
});

test('Làm đều: hai cạnh liên tiếp đều gần ngang giữ cùng một y, không phá cạnh trước; màu của hình được giữ', () => {
  const poly = { type: 'polygon', color: '#ff0000', points: [{ x: 0, y: 0 }, { x: 50, y: 3 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] };
  const out = beautifyShape(poly);
  assert.equal(out.changed, true);
  assert.equal(out.shape.color, '#ff0000');
  assert.equal(out.shape.points[0].y, out.shape.points[1].y);
  assert.equal(out.shape.points[1].y, out.shape.points[2].y);
});
