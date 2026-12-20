import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeDrawing, parseDrawing, validateShape } from '../src/core/session.js';
import { exportDrawingToSvg, shapeToSvg } from '../src/core/fit.js';
import { compileFormula, plotGraph } from '../src/core/formula.js';

const pts = [{ x: 0, y: 0, t: 0 }, { x: 10, y: 5, t: 5 }, { x: 20, y: 0, t: 9 }];
const stroke = (id, extra = {}) => ({ id, raw: pts, capture: { startedAt: 1000 }, m3: { output: pts }, ...extra });
const triangle = { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 9 }] };

test('lưu rồi mở lại giữ nét gốc của hình đã thay thế và không nhân đôi nét', () => {
  const doc = serializeDrawing([stroke('free')], [{ id: 'shape-1', label: 'triangle', shape: triangle, sourceStrokes: [stroke('a'), stroke('b')] }]);
  assert.deepEqual(doc.strokes.map(s => s.id), ['free']);
  const back = parseDrawing(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(back.strokes.map(s => s.id), ['free']);
  assert.deepEqual(back.shapes[0].sourceStrokes.map(s => s.id), ['a', 'b']);
  assert.equal(back.shapes[0].label, 'triangle');
});

test('tệp JSON cũ (hình không có sourceStrokes) vẫn mở được', () => {
  const back = parseDrawing({ version: 1, strokes: [{ id: 's', points: pts }], shapes: [{ id: 'x', label: 'triangle', shape: triangle }] });
  assert.equal(back.shapes[0].sourceStrokes, undefined);
  assert.equal(back.strokes.length, 1);
});

test('tệp JSON sai bị từ chối trước khi đổi trạng thái', () => {
  const ok = { version: 1, strokes: [{ id: 's', points: pts }], shapes: [] };
  const withShape = (shape, label = 'x', id = 'sh') => ({ ...ok, shapes: [{ id, label, shape }] });
  assert.throws(() => parseDrawing({ ...ok, version: 2 }), /không hợp lệ/);
  assert.throws(() => parseDrawing({ ...ok, strokes: [{ id: 's', points: [{ x: NaN, y: 0 }] }] }));
  assert.throws(() => parseDrawing(withShape(triangle, 'Bad Label')), /nhãn/);
  assert.throws(() => parseDrawing(withShape(triangle, 'a" onload="x')), /nhãn/);
  assert.throws(() => parseDrawing(withShape(triangle, 'x', 's')), /trùng/);
  const dupSource = { ...ok, shapes: [{ id: 'sh', label: 'x', shape: triangle, sourceStrokes: [{ id: 's', points: pts }] }] };
  assert.throws(() => parseDrawing(dupSource), /trùng/);
  assert.throws(() => parseDrawing(withShape({ type: 'path', d: 'M 0 0" onload="x' })), /đường/);
  assert.throws(() => parseDrawing(withShape({ type: 'circle', cx: 1, cy: 1, r: 0 })), /tròn/);
  assert.throws(() => parseDrawing(withShape({ type: 'polygon', points: triangle.points.slice(0, 2) })), /đa giác/);
  assert.throws(() => parseDrawing(withShape({ type: 'object', label: 'a b', x: 0, y: 0, width: 1, height: 1 })), /nhãn/);
  assert.throws(() => validateShape({ type: 'lạ' }), /loại hình/);
  assert.doesNotThrow(() => validateShape({ type: 'path', d: 'M 0 0 L 1.5 -2 C 1 2 3 4 5e-1 6' }));
});

test('xuất SVG dùng được đường dẫn gốc tuỳ chọn cho vật thể', () => {
  const house = { type: 'object', label: 'house', x: 1, y: 2, width: 3, height: 4 };
  assert.match(exportDrawingToSvg([house]), /href="assets\/objects\/house\.svg"/);
  assert.match(exportDrawingToSvg([house, triangle], 1000, 600, l => `data:image/svg+xml,${l}`), /href="data:image\/svg\+xml,house"/);
  assert.throws(() => shapeToSvg({ ...house, label: 'a b' }), /Nhãn/);
});

test('lưu bản vẽ ghi đúng kích thước vùng vẽ, mặc định 1000 × 600', () => {
  assert.deepEqual(serializeDrawing([], [], { width: 1564, height: 528 }).canvas, { width: 1564, height: 528 });
  assert.deepEqual(serializeDrawing([], []).canvas, { width: 1000, height: 600 });
});

test('màu nét được lưu và mở lại cho nét và hình; màu sai thì từ chối cả tệp', () => {
  const doc = serializeDrawing([stroke('free', { color: '#ff0000' })], [{ id: 'shape-1', label: 'triangle', shape: triangle, color: '#00ff88', sourceStrokes: [stroke('a', { color: '#123456' })] }]);
  const back = parseDrawing(JSON.parse(JSON.stringify(doc)));
  assert.equal(back.strokes[0].color, '#ff0000');
  assert.equal(back.shapes[0].color, '#00ff88');
  assert.equal(back.shapes[0].sourceStrokes[0].color, '#123456');
  assert.equal('color' in parseDrawing(JSON.parse(JSON.stringify(serializeDrawing([stroke('x')], [])))).strokes[0], false);
  doc.shapes[0].color = 'red';
  assert.throws(() => parseDrawing(JSON.parse(JSON.stringify(doc))), /màu/);
});

test('Hướng vật thể: góc quay hợp lệ được giữ khi lưu và mở lại, góc lạ bị từ chối', () => {
  const obj = { type: 'object', label: 'cat', x: 1, y: 2, width: 30, height: 40, rot: 270 };
  const back = parseDrawing(JSON.parse(JSON.stringify(serializeDrawing([], [{ id: 'a', label: 'cat', shape: obj }]))));
  assert.equal(back.shapes[0].shape.rot, 270);
  assert.throws(() => validateShape({ ...obj, rot: 45 }), /góc quay/);
});

test('Đồ thị hàm số lưu rồi mở lại được (path nhiều đoạn M, nhãn axes và graph)', () => {
  const g = plotGraph(compileFormula('tan x').fn, { x: 10, y: 20, width: 440, height: 320 });
  const shapes = [{ id: 'a', label: 'axes', color: '#85e7c5', shape: { type: 'path', d: g.axesD } }, { id: 'b', label: 'graph', color: '#85e7c5', shape: { type: 'path', d: g.graphD } }];
  const back = parseDrawing(JSON.parse(JSON.stringify(serializeDrawing([], shapes))));
  assert.equal(back.shapes.length, 2);
  assert.ok((back.shapes[1].shape.d.match(/M/g) ?? []).length > 2);
});

test('Nét công thức: cờ formula được lưu và mở lại, nét thường không bị gắn cờ', () => {
  const s = [stroke('a', { formula: true }), stroke('b')];
  const back = parseDrawing(JSON.parse(JSON.stringify(serializeDrawing(s, []))));
  assert.equal(back.strokes[0].formula, true);
  assert.equal(back.strokes[1].formula, undefined);
});

test('Mở JSON: hai nét cùng mã bị từ chối, không để lại trạng thái lẫn lộn', () => {
  const data = serializeDrawing([stroke('a'), stroke('a')], []);
  assert.throws(() => parseDrawing(JSON.parse(JSON.stringify(data))), /mã trùng/);
});
