import test from 'node:test';
import assert from 'node:assert/strict';
import { fitShape, shapeToSvg, exportDrawingToSvg, countSvgShapes } from '../src/fit.js';

test('V7: dựng hình tròn từ trọng tâm và bán kính trung bình', () => {
  const cx = 300, cy = 220, r = 75;
  const pts = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
  const shape = fitShape(pts, [], 'circle');
  assert.equal(shape.type, 'circle');
  assert.ok(Math.abs(shape.cx - cx) < 1e-6);
  assert.ok(Math.abs(shape.cy - cy) < 1e-6);
  assert.ok(Math.abs(shape.r - r) < 1e-6);
});

test('V7: dựng tam giác ra đúng 3 đỉnh và hình vật thể ra type object', () => {
  const pts = [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 150, y: 200 }, { x: 100, y: 100 }];
  const tri = fitShape(pts, [0, 1, 2, 3], 'triangle');
  assert.equal(tri.type, 'polygon');
  assert.equal(tri.points.length, 3);

  const obj = fitShape(pts, [], 'house');
  assert.equal(obj.type, 'object');
  assert.equal(obj.label, 'house');
  assert.equal(obj.x, 100);
  assert.equal(obj.width, 100);
});

test('V8: xuất SVG nhiều hình và đọc đếm lại ra đúng số hình', () => {
  const shapes = [
    { type: 'polygon', points: [{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 35, y: 50 }] },
    { type: 'circle', cx: 150, cy: 150, r: 40 },
    { type: 'path', d: 'M 200 200 L 300 250' },
    { type: 'object', label: 'house', x: 350, y: 100, width: 80, height: 80 },
  ];
  const svg = exportDrawingToSvg(shapes, 1000, 600);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.equal(countSvgShapes(svg), shapes.length);
  for (const s of shapes) assert.ok(svg.includes(shapeToSvg(s)));
});
