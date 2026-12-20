import test from 'node:test';
import assert from 'node:assert/strict';
import { fitCubic, bezierPath } from '../src/core/bezier.js';
import { parseAbsolutePath } from '../src/core/editor.js';

const curveDistance = (pt, cubics) => {
  let best = Infinity;
  for (const { c } of cubics) {
    for (let i = 0; i <= 200; i++) {
      const t = i / 200, v = 1 - t;
      const x = v ** 3 * c[0].x + 3 * v * v * t * c[1].x + 3 * v * t * t * c[2].x + t ** 3 * c[3].x;
      const y = v ** 3 * c[0].y + 3 * v * v * t * c[1].y + 3 * v * t * t * c[2].y + t ** 3 * c[3].y;
      best = Math.min(best, Math.hypot(x - pt.x, y - pt.y));
    }
  }
  return best;
};

test('Bézier: nét cong 300 điểm khớp bằng ít cung và mọi điểm cách đường cong không quá eps', () => {
  const pts = Array.from({ length: 300 }, (_, i) => ({ x: i * 2, y: 80 * Math.sin(i / 25) + 0.6 * Math.sin(i * 1.7) }));
  const eps = 2, cubics = fitCubic(pts, eps);
  assert.ok(cubics.length >= 1 && cubics.length < 40, `số cung ${cubics.length}`);
  for (const p of pts) assert.ok(curveDistance(p, cubics) <= eps + 1e-6);
  // các cung nối liền nhau
  cubics.forEach((s, i) => i && assert.deepEqual(s.c[0], cubics[i - 1].c[3]));
});

test('Bézier: góc được giữ vì mỗi đoạn giữa hai góc khớp riêng', () => {
  const pts = [];
  for (let i = 0; i <= 50; i++) pts.push({ x: i * 4, y: 0 });
  for (let i = 1; i <= 50; i++) pts.push({ x: 200, y: i * 4 });
  const { d, segments } = bezierPath(pts, [50], 2);
  const cmds = parseAbsolutePath(d);
  assert.equal(cmds[0].cmd, 'M');
  assert.equal(segments, 2);
  assert.deepEqual(cmds[1].coords.at(-1), { x: 200, y: 0 });
  assert.deepEqual(cmds.at(-1).coords.at(-1), { x: 200, y: 200 });
  assert.equal(cmds.length, 1 + segments);
});

test('Bézier: đầu vào không hợp lệ', () => {
  assert.deepEqual(bezierPath([{ x: 0, y: 0 }]), { d: '', segments: 0 });
  assert.deepEqual(fitCubic([], 2), []);
  assert.throws(() => fitCubic([{ x: 0, y: 0 }, { x: 1, y: 1 }], 0));
  // điểm trùng không làm hỏng khớp
  const { segments } = bezierPath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }], [], 2);
  assert.equal(segments, 1);
});
