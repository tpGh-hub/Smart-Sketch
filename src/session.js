import { validatePoints } from './geometry.js';

export const LABEL_PATTERN = /^[a-z0-9_-]+$/;
const PATH_PATTERN = /^[MLC0-9eE+\-., \t]+$/;
const num = v => Number.isFinite(v) && Math.abs(v) <= 1e7; // cùng giới hạn tọa độ như điểm nét (geometry.js)
const isPoint = p => p && num(p.x) && num(p.y);
const isColor = c => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

/** Kiểm tra một hình sạch (từ tệp JSON người dùng mở) trước khi đưa vào bảng vẽ hoặc xuất SVG. */
export function validateShape(shape) {
  const bad = why => { throw new Error(`Hình không hợp lệ: ${why}.`); };
  switch (shape?.type) {
    case 'polygon':
      if (!Array.isArray(shape.points) || shape.points.length < 3 || !shape.points.every(isPoint)) bad('đa giác cần từ 3 đỉnh hữu hạn');
      break;
    case 'circle':
      if (![shape.cx, shape.cy, shape.r].every(num) || shape.r <= 0) bad('hình tròn cần tâm và bán kính > 0');
      break;
    case 'path':
      if (typeof shape.d !== 'string' || shape.d.length > 200000 || !PATH_PATTERN.test(shape.d) || !/^\s*M/.test(shape.d)) bad('đường phải bắt đầu bằng M và chỉ gồm lệnh M, L, C và số');
      break;
    case 'object':
      if (typeof shape.label !== 'string' || !LABEL_PATTERN.test(shape.label)) bad('nhãn vật thể chỉ gồm a-z, 0-9, _ và -');
      if (![shape.x, shape.y, shape.width, shape.height].every(num)) bad('vật thể cần vị trí và kích thước hữu hạn');
      if (shape.width < 0 || shape.height < 0) bad('kích thước vật thể không âm');
      if (shape.rot !== undefined && ![90, 180, 270].includes(shape.rot)) bad('góc quay vật thể chỉ là 90, 180 hoặc 270');
      break;
    default: bad('loại hình lạ');
  }
  return shape;
}

const strokeOut = s => ({ id: s.id, points: s.raw, anchors: [], ...(s.capture ? { capture: s.capture } : {}), ...(s.color ? { color: s.color } : {}), ...(s.formula === true ? { formula: true } : {}) });

/** Dựng nội dung tệp JSON; nét gốc của hình đã thay thế đi kèm hình (sourceStrokes) để mở lại vẫn khôi phục được. */
export function serializeDrawing(strokes, shapes, canvas = { width: 1000, height: 600 }) {
  return {
    version: 1,
    canvas: { width: canvas.width, height: canvas.height },
    title: 'Bản vẽ Smart Sketch',
    strokes: strokes.map(strokeOut),
    shapes: shapes.map(({ id, label, shape, sourceStrokes, color }) => ({
      id, label, shape, ...(color ? { color } : {}),
      ...(sourceStrokes?.length ? { sourceStrokes: sourceStrokes.map(strokeOut) } : {}),
    })),
  };
}

function parseStrokes(list, where) {
  if (!Array.isArray(list)) throw new Error(`${where} phải là mảng.`);
  return list.map((s, i) => {
    if (!s || typeof s !== 'object') throw new Error(`${where}[${i}] không hợp lệ.`);
    validatePoints(s.points);
    if (!s.points.length) throw new Error(`${where}[${i}] không có điểm.`);
    if (s.color !== undefined && !isColor(s.color)) throw new Error(`${where}[${i}] có màu không hợp lệ.`);
    return { id: typeof s.id === 'string' && s.id ? s.id : `imp-${where}-${i}`, points: s.points, capture: s.capture, anchors: s.anchors ?? [], ...(s.color ? { color: s.color } : {}), ...(s.formula === true ? { formula: true } : {}) };
  });
}

/** Đọc và kiểm tra toàn bộ tệp JSON trước khi thay đổi trạng thái; lỗi thì ném, không để lại trạng thái nửa vời. */
export function parseDrawing(data) {
  if (data?.version !== 1 || !Array.isArray(data.strokes)) throw new Error('JSON bản vẽ không hợp lệ.');
  const strokes = parseStrokes(data.strokes, 'strokes');
  const ids = new Set();
  for (const s of strokes) {
    if (ids.has(s.id)) throw new Error(`strokes có mã trùng: ${s.id}.`);
    ids.add(s.id);
  }
  const shapes = (Array.isArray(data.shapes) ? data.shapes : []).map((e, i) => {
    if (!e || typeof e.id !== 'string' || !e.id || ids.has(e.id)) throw new Error(`shapes[${i}] thiếu hoặc trùng mã.`);
    ids.add(e.id);
    if (typeof e.label !== 'string' || !LABEL_PATTERN.test(e.label)) throw new Error(`shapes[${i}] có nhãn không hợp lệ.`);
    const sourceStrokes = e.sourceStrokes === undefined ? undefined : parseStrokes(e.sourceStrokes, `shapes[${i}].sourceStrokes`);
    for (const s of sourceStrokes ?? []) {
      if (ids.has(s.id)) throw new Error(`shapes[${i}].sourceStrokes có mã trùng: ${s.id}.`);
      ids.add(s.id);
    }
    if (e.color !== undefined && !isColor(e.color)) throw new Error(`shapes[${i}] có màu không hợp lệ.`);
    return { id: e.id, label: e.label, shape: validateShape(e.shape), ...(e.color ? { color: e.color } : {}), ...(sourceStrokes ? { sourceStrokes } : {}) };
  });
  return { strokes, shapes };
}
