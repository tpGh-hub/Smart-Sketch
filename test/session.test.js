import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeDrawing, parseDrawing, validateShape, createSessionStats, aggregateSessions } from '../src/session.js';
import { exportDrawingToSvg, shapeToSvg } from '../src/fit.js';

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

test('thống kê E5: chọn gợi ý đầu, Bỏ qua, hoàn tác, độ trễ', () => {
  const st = createSessionStats(() => 'T');
  st.stroke(10, true); st.stroke(30, true); st.stroke(20, false);
  st.accept(0); st.accept(2); st.skip(); st.undo(); st.undo();
  const s = st.summary();
  assert.equal(s.strokes, 3);
  assert.equal(s.suggestionsShown, 2);
  assert.equal(s.accepted, 2);
  assert.equal(s.acceptedFirst, 1);
  assert.deepEqual(s.acceptedRanks, [0, 2]);
  assert.equal(s.skipped, 1);
  assert.equal(s.undone, 2);
  assert.equal(s.medianLatencyMs, 20);
  assert.equal(createSessionStats().summary().medianLatencyMs, null);
});

test('gộp thống kê E5 của nhiều người dùng: tổng, tỷ lệ, bách phân vị và phiên rỗng', () => {
  const mk = (name, f) => { const st = createSessionStats(() => 'T'); f(st); return { name, ...st.summary() }; };
  const a = mk('an', st => { st.stroke(10, true); st.stroke(20, true); st.accept(0); st.accept(1); st.skip(); });
  const b = mk('binh', st => { st.stroke(30, true); st.stroke(40, false); st.accept(0); st.undo(); });
  const empty = mk('trong', () => {});
  const { perSession, total } = aggregateSessions([a, b, empty]);
  assert.equal(total.sessions, 3);
  assert.equal(total.strokes, 4);
  assert.equal(total.suggestionsShown, 3);
  assert.equal(total.accepted, 3);
  assert.equal(total.acceptedFirst, 2);
  assert.equal(total.skipped, 1);
  assert.equal(total.undone, 1);
  assert.equal(total.firstRate, 2 / 3);
  assert.equal(total.acceptRate, 3 / 4);
  assert.equal(total.skipRate, 1 / 4);
  assert.equal(total.medianLatencyMs, 25);
  assert.equal(total.p95LatencyMs, 40);
  assert.equal(total.maxLatencyMs, 40);
  assert.equal(perSession[2].firstRate, null);
  assert.equal(perSession[2].medianLatencyMs, null);
  assert.equal(aggregateSessions([]).total.medianLatencyMs, null);
});

test('lưu bản vẽ ghi đúng kích thước vùng vẽ, mặc định 1000 × 600', () => {
  assert.deepEqual(serializeDrawing([], [], { width: 1564, height: 528 }).canvas, { width: 1564, height: 528 });
  assert.deepEqual(serializeDrawing([], []).canvas, { width: 1000, height: 600 });
});
