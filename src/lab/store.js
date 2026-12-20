import { validatePoints } from '../core/geometry.js';

export function validateSketch(sketch) {
  if (!sketch || sketch.version !== 1 || !Array.isArray(sketch.strokes) || sketch.strokes.length > 1000)
    throw new Error('JSON cần version=1 và tối đa 1.000 strokes.');
  if (sketch.canvas?.width !== 1000 || sketch.canvas?.height !== 600) throw new Error('Canvas chuẩn phải là 1000 × 600 đơn vị.');
  let count = 0;
  const ids = new Set();
  for (const stroke of sketch.strokes) {
    if (typeof stroke.id !== 'string' || !stroke.id.length || ids.has(stroke.id)) throw new Error('Stroke id phải là chuỗi duy nhất.');
    ids.add(stroke.id); validatePoints(stroke.points); count += stroke.points.length;
    if (count > 100000) throw new Error('Sketch vượt 100.000 điểm.');
    for (const key of ['anchors', 'cornerLabels', 'outlierLabels']) {
      if (stroke[key] !== undefined && (!Array.isArray(stroke[key]) || stroke[key].some(i => !Number.isInteger(i) || i < 0 || i >= stroke.points.length)))
        throw new Error(`${stroke.id}: ${key} phải là raw indices hợp lệ.`);
    }
    if (stroke.reference !== undefined) {
      validatePoints(stroke.reference);
      if (stroke.reference.length !== stroke.points.length) throw new Error('Reference cần cùng số điểm và correspondence với raw.');
    }
  }
  if (sketch.junctions !== undefined) {
    if (!Array.isArray(sketch.junctions)) throw new Error('junctions phải là mảng.');
    for (const pair of sketch.junctions) {
      if (!Array.isArray(pair) || pair.length !== 2 || pair.some(p => !Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0])
        || !Number.isInteger(p[1]) || !sketch.strokes[p[0]] || !sketch.strokes[p[0]].points[p[1]])) throw new Error('Junction index không hợp lệ.');
    }
  }
  return sketch;
}

function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}

export const snapshot = sketch => freeze(structuredClone(validateSketch(sketch)));
export const emptySketch = () => snapshot({ version: 1, canvas: { width: 1000, height: 600 }, title: 'Nét chuột', strokes: [], junctions: [] });

export function addStroke(sketch, points, capture) {
  const next = structuredClone(sketch);
  next.title = 'Nét chuột';
  delete next.challenge;
  const stroke = { id: `stroke-${Date.now()}-${sketch.strokes.length}`, points: structuredClone(points), anchors: [] };
  if (capture) stroke.capture = structuredClone(capture);
  next.strokes.push(stroke);
  return snapshot(next);
}

export function toggleAnchor(sketch, strokeIndex, rawIndex) {
  const next = structuredClone(sketch), stroke = next.strokes[strokeIndex];
  if (!stroke || !stroke.points[rawIndex]) throw new Error('Anchor không tồn tại.');
  const anchors = new Set(stroke.anchors ?? []);
  if (anchors.has(rawIndex)) anchors.delete(rawIndex); else anchors.add(rawIndex);
  stroke.anchors = [...anchors].sort((a, b) => a - b);
  return snapshot(next);
}
