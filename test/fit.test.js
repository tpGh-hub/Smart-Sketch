import test from 'node:test';
import assert from 'node:assert/strict';
import { fitShape, shapeToSvg, exportDrawingToSvg, countSvgShapes, recolorObjectSvg } from '../src/core/fit.js';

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

test('V7: nhãn đa giác cho hình riêng; đủ đỉnh thì giữ dáng, thiếu hoặc thừa đỉnh thì dùng hình mẫu của nhãn', () => {
  const circle = Array.from({ length: 60 }, (_, i) => ({ x: 300 + 80 * Math.cos((i / 60) * 2 * Math.PI), y: 200 + 60 * Math.sin((i / 60) * 2 * Math.PI) }));
  const sides = { triangle: 3, square: 4, diamond: 4, hexagon: 6, octagon: 8, star: 10 };
  const shapes = {};
  for (const [label, n] of Object.entries(sides)) {
    shapes[label] = fitShape(circle, [0, 7, 21], label);
    assert.equal(shapes[label].points.length, n, label);
    for (const p of shapes[label].points) assert.ok(p.x >= 220 - 1e-6 && p.x <= 380 + 1e-6 && p.y >= 140 - 1e-6 && p.y <= 260 + 1e-6, label);
  }
  assert.notDeepEqual(shapes.hexagon, shapes.octagon);
  assert.notDeepEqual(shapes.square, shapes.diamond);
  // tam giác lệch có đúng 3 đỉnh thì giữ nguyên các đỉnh người vẽ
  const tri = [{ x: 10, y: 10 }, { x: 200, y: 40 }, { x: 60, y: 150 }, { x: 10, y: 10 }];
  assert.deepEqual(fitShape(tri, [0, 1, 2, 3], 'triangle').points, tri.slice(0, 3));
  // khung bao suy biến (nét thẳng gắn nhãn đa giác) thì không sinh hình dẹt trùng đỉnh
  const flat = [{ x: 0, y: 5 }, { x: 50, y: 5 }, { x: 100, y: 5 }];
  assert.equal(fitShape(flat, [0, 1, 2], 'square').points.length, 3);
});

test('màu nét: hình xuất SVG theo màu đã chọn, mặc định vẫn đen, màu lạ bị bỏ để không chèn được thuộc tính', () => {
  const sq = { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }] };
  assert.match(shapeToSvg({ ...sq, color: '#ff8800' }), /stroke="#ff8800"/);
  assert.match(shapeToSvg(sq), /stroke="black"/);
  assert.match(shapeToSvg({ ...sq, color: '"onload="x' }), /stroke="black"/);
  const obj = { type: 'object', label: 'cat', x: 0, y: 0, width: 5, height: 5, color: '#112233' };
  assert.match(shapeToSvg(obj, (label, color) => `u:${label}:${color}`), /href="u:cat:#112233"/);
});

test('màu nét: vật thể đổi thành nét một màu, mắt và bánh xe tô cùng màu, mảng tô sẵn bỏ đi', () => {
  const svg = '<svg><circle fill="#fbbf24" stroke="#1e293b"/><circle fill="#1e293b"/><line stroke="#f6c453"/><path fill="none" stroke="#38bdf8"/></svg>';
  const out = recolorObjectSvg(svg, '#ff0000');
  assert.equal(out, '<svg><circle fill="none" stroke="#ff0000"/><circle fill="#ff0000"/><line stroke="#ff0000"/><path fill="none" stroke="#ff0000"/></svg>');
  assert.equal(recolorObjectSvg(svg, 'red'), svg);
});

test('Hướng vật thể: fitShape giữ rot, xuất SVG quay quanh tâm khung và hoán đổi rộng/cao khi quay 90', () => {
  const pts = [{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 60 }, { x: 10, y: 60 }];
  assert.equal(fitShape(pts, [], 'house').rot, undefined);
  const obj = fitShape(pts, [], 'house', 180);
  assert.equal(obj.rot, 180);
  assert.match(shapeToSvg(obj), /<image href="assets\/objects\/house\.svg" x="10" y="20" width="100" height="40" preserveAspectRatio="none" transform="rotate\(180 60 40\)"\/>/);
  assert.match(shapeToSvg({ ...obj, rot: 90 }), /x="40" y="-10" width="40" height="100" .*transform="rotate\(90 60 40\)"/);
  assert.doesNotMatch(shapeToSvg({ ...obj, rot: undefined }), /transform/);
});

test('màu nét: mũi mèo (tô, không viền) không biến mất, thân thuyền (path tô xám có viền) chỉ còn viền, bánh xe tô đặc; cả 15 vật thể vẫn thấy được', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const red = recolorObjectSvg('<polygon fill="#ef4444"/><path fill="#475569" stroke="#1e293b"/><circle fill="#475569" stroke="#1e293b"/>', '#ff0000');
  assert.equal(red, '<polygon fill="#ff0000"/><path fill="none" stroke="#ff0000"/><circle fill="#ff0000" stroke="#ff0000"/>');
  for (const f of readdirSync('assets/objects').filter(n => n.endsWith('.svg'))) {
    const out = recolorObjectSvg(readFileSync(`assets/objects/${f}`, 'utf8'), '#00ff00');
    for (const tag of out.match(/<(circle|path|polygon|rect|ellipse|line|polyline)\b[^>]*>/g)) {
      assert.match(tag, /(stroke|fill)="#00ff00"/, `${f}: ${tag} không còn nét nào`);
      assert.doesNotMatch(tag, /#(?!00ff00)[0-9a-f]{6}/i, `${f}: còn màu cũ trong ${tag}`);
    }
  }
});
