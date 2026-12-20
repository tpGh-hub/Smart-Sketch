import test from 'node:test';
import assert from 'node:assert/strict';
import { strokeWidths } from '../src/core/ink.js';

const line = (n, dt) => Array.from({ length: n }, (_, i) => ({ x: i * 2, y: 0, t: i * dt, source: i }));

test('ink: vẽ chậm đậm hơn vẽ nhanh, độ dày nằm trong [min, max]', () => {
  const slow = strokeWidths(line(60, 20)), fast = strokeWidths(line(60, 0.5));
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  assert.ok(mean(slow) > mean(fast) + 1);
  for (const v of [...slow, ...fast]) assert.ok(v >= 1.4 - 1e-9 && v <= 4.6 + 1e-9);
  assert.equal(slow.length, 60);
});

test('ink: có lực nhấn thì dùng lực nhấn, độ dày tăng theo lực', () => {
  const raw = Array.from({ length: 40 }, (_, i) => ({ x: i, y: 0, t: i, p: i / 39 }));
  const out = raw.map((p, i) => ({ ...p, source: i }));
  const w = strokeWidths(out, raw);
  assert.ok(w.at(-1) > w[0] + 2);
  // lực nhấn không đổi (chuột báo 0.5) thì quay về tốc độ, không cho nét đều giả
  const flat = raw.map(p => ({ ...p, p: 0.5 }));
  assert.equal(strokeWidths(out, flat).length, 40);
});

test('ink: thiếu thời gian hoặc quá ngắn thì trả null để vẽ nét đều', () => {
  assert.equal(strokeWidths(line(2, 5)), null);
  assert.equal(strokeWidths(line(10, 5).map(({ t, ...p }) => p)), null);
  assert.equal(strokeWidths(null), null);
});
