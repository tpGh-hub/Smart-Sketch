import { validatePoints } from './geometry.js';

export const LABEL_PATTERN = /^[a-z0-9_-]+$/;
const PATH_PATTERN = /^[MLC0-9eE+\-., \t]+$/;
const num = v => Number.isFinite(v);
const isPoint = p => p && num(p.x) && num(p.y);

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
      if (typeof shape.d !== 'string' || shape.d.length > 200000 || !PATH_PATTERN.test(shape.d)) bad('đường chỉ gồm lệnh M, L, C và số');
      break;
    case 'object':
      if (typeof shape.label !== 'string' || !LABEL_PATTERN.test(shape.label)) bad('nhãn vật thể chỉ gồm a-z, 0-9, _ và -');
      if (![shape.x, shape.y, shape.width, shape.height].every(num)) bad('vật thể cần vị trí và kích thước hữu hạn');
      break;
    default: bad('loại hình lạ');
  }
  return shape;
}

const strokeOut = s => ({ id: s.id, points: s.raw, anchors: [], ...(s.capture ? { capture: s.capture } : {}) });

/** Dựng nội dung tệp JSON; nét gốc của hình đã thay thế đi kèm hình (sourceStrokes) để mở lại vẫn khôi phục được. */
export function serializeDrawing(strokes, shapes, canvas = { width: 1000, height: 600 }) {
  return {
    version: 1,
    canvas: { width: canvas.width, height: canvas.height },
    title: 'Bản vẽ Smart Sketch',
    strokes: strokes.map(strokeOut),
    shapes: shapes.map(({ id, label, shape, sourceStrokes }) => ({
      id, label, shape,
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
    return { id: typeof s.id === 'string' && s.id ? s.id : `imp-${where}-${i}`, points: s.points, capture: s.capture, anchors: s.anchors ?? [] };
  });
}

/** Đọc và kiểm tra toàn bộ tệp JSON trước khi thay đổi trạng thái; lỗi thì ném, không để lại trạng thái nửa vời. */
export function parseDrawing(data) {
  if (data?.version !== 1 || !Array.isArray(data.strokes)) throw new Error('JSON bản vẽ không hợp lệ.');
  const strokes = parseStrokes(data.strokes, 'strokes');
  const ids = new Set(strokes.map(s => s.id));
  const shapes = (Array.isArray(data.shapes) ? data.shapes : []).map((e, i) => {
    if (!e || typeof e.id !== 'string' || !e.id || ids.has(e.id)) throw new Error(`shapes[${i}] thiếu hoặc trùng mã.`);
    ids.add(e.id);
    if (typeof e.label !== 'string' || !LABEL_PATTERN.test(e.label)) throw new Error(`shapes[${i}] có nhãn không hợp lệ.`);
    const sourceStrokes = e.sourceStrokes === undefined ? undefined : parseStrokes(e.sourceStrokes, `shapes[${i}].sourceStrokes`);
    for (const s of sourceStrokes ?? []) {
      if (ids.has(s.id)) throw new Error(`shapes[${i}].sourceStrokes có mã trùng: ${s.id}.`);
      ids.add(s.id);
    }
    return { id: e.id, label: e.label, shape: validateShape(e.shape), ...(sourceStrokes ? { sourceStrokes } : {}) };
  });
  return { strokes, shapes };
}

const median = a => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const rate = (a, b) => (b ? a / b : null);
const percentile = (a, p) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
};

/** Gộp thống kê của nhiều phiên E5 thành từng dòng theo phiên và một dòng tổng. Tỷ lệ chọn và Bỏ qua tính trên số quyết định (chọn + Bỏ qua), vì một nhóm nhiều nét có thể hiện gợi ý sau mỗi nét. */
export function aggregateSessions(sessions) {
  const row = s => ({
    name: s.name ?? '',
    strokes: s.strokes, suggestionsShown: s.suggestionsShown, accepted: s.accepted, acceptedFirst: s.acceptedFirst,
    skipped: s.skipped, undone: s.undone,
    firstRate: rate(s.acceptedFirst, s.accepted), skipRate: rate(s.skipped, s.accepted + s.skipped),
    medianLatencyMs: median(s.latenciesMs),
  });
  const sum = k => sessions.reduce((t, s) => t + s[k], 0);
  const lat = sessions.flatMap(s => s.latenciesMs);
  const total = {
    sessions: sessions.length, strokes: sum('strokes'), suggestionsShown: sum('suggestionsShown'), accepted: sum('accepted'),
    acceptedFirst: sum('acceptedFirst'), skipped: sum('skipped'), undone: sum('undone'),
    acceptRate: rate(sum('accepted'), sum('accepted') + sum('skipped')), firstRate: rate(sum('acceptedFirst'), sum('accepted')),
    skipRate: rate(sum('skipped'), sum('accepted') + sum('skipped')),
    medianLatencyMs: median(lat), p95LatencyMs: percentile(lat, 0.95), maxLatencyMs: lat.length ? Math.max(...lat) : null,
  };
  return { perSession: sessions.map(row), total };
}

/** Bộ đếm cho thử nghiệm E5: chọn ngay gợi ý đầu, số lần Bỏ qua, hoàn tác, thời gian từ lúc nhả chuột đến lúc có gợi ý. */
export function createSessionStats(now = () => new Date().toISOString()) {
  const s = { startedAt: now(), strokes: 0, suggestionsShown: 0, accepted: 0, acceptedFirst: 0, acceptedRanks: [], skipped: 0, undone: 0, latenciesMs: [] };
  return {
    stroke(latencyMs, shown) { s.strokes++; if (Number.isFinite(latencyMs)) s.latenciesMs.push(latencyMs); if (shown) s.suggestionsShown++; },
    accept(rank) { s.accepted++; if (rank === 0) s.acceptedFirst++; s.acceptedRanks.push(rank); },
    skip() { s.skipped++; },
    undo() { s.undone++; },
    summary() {
      return { ...s, acceptedRanks: [...s.acceptedRanks], latenciesMs: [...s.latenciesMs], medianLatencyMs: median(s.latenciesMs), exportedAt: now() };
    },
  };
}
