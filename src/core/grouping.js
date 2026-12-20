import { validatePoints } from './geometry.js';

export const GROUPING_DEFAULTS = Object.freeze({
  maxTimeGapMs: 2500,
  maxBboxGapPx: 65,
  scaleFactor: 0.35,
  maxScaledGapPx: 120,
});

function computeBbox(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function mergeBbox(a, b) {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

function bboxDiagonal(b) {
  return Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
}

export function bboxGap(a, b) {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
  return Math.hypot(dx, dy);
}

/**
 * Dựng Group từ các nét liền nhau theo thứ tự vẽ.
 * @param {{id: string, points: {x: number, y: number, t?: number}[]}[]} strokes
 */
export function makeGroup(strokes) {
  const starts = [];
  const points = [];
  for (const s of strokes) {
    starts.push(points.length);
    for (const p of s.points) points.push({ x: p.x, y: p.y });
  }
  return { strokeIds: strokes.map(s => s.id), starts, points };
}

/**
 * A9 · Hiển. Gom nét theo thời gian nghỉ và khoảng cách tới khung bao.
 * - Nét đầu tiên mở nhóm đầu tiên.
 * - Nét tiếp theo vào nhóm hiện có nếu:
 *   1. Thời gian nghỉ giữa cuối nét trước và đầu nét sau <= maxTimeGapMs (nếu có capture.startedAt), VÀ
 *   2. Khoảng cách tới khung bao nhóm <= ngưỡng khoảng cách.
 * - Nếu thiếu startedAt (dữ liệu cũ/fixture tĩnh), dùng ngưỡng khoảng cách chặt hơn để vẫn tách hai hình xa nhau.
 */
export function groupStrokes(strokes, options = {}) {
  if (!Array.isArray(strokes)) throw new Error('strokes phải là mảng.');
  if (!strokes.length) return [];

  const cfg = { ...GROUPING_DEFAULTS, ...options };
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (!s || typeof s.id !== 'string' || !s.id.length) throw new Error(`Stroke ${i}: id không hợp lệ.`);
    validatePoints(s.points);
    if (!s.points.length) throw new Error(`Stroke ${s.id}: cần ít nhất 1 điểm.`);
  }

  const groups = [];
  let current = [strokes[0]];
  let currentBox = computeBbox(strokes[0].points);

  for (let i = 1; i < strokes.length; i++) {
    const prev = strokes[i - 1];
    const next = strokes[i];
    const nextBox = computeBbox(next.points);
    const scale = Math.max(bboxDiagonal(currentBox), bboxDiagonal(nextBox), 1);
    const dist = bboxGap(currentBox, nextBox);

    const prevStart = prev.capture?.startedAt;
    const nextStart = next.capture?.startedAt;
    const prevEndT = prev.points.at(-1)?.t ?? 0;
    const hasTiming = Number.isFinite(prevStart) && Number.isFinite(nextStart);
    const timeGap = hasTiming ? nextStart - (prevStart + prevEndT) : null;

    const spatialLimit = hasTiming
      ? Math.min(cfg.maxScaledGapPx, Math.max(cfg.maxBboxGapPx, cfg.scaleFactor * scale))
      : Math.min(cfg.maxBboxGapPx, Math.max(32, 0.25 * scale));

    const withinTime = hasTiming ? timeGap <= cfg.maxTimeGapMs : true;
    const withinSpace = dist <= spatialLimit;

    if (withinTime && withinSpace) {
      current.push(next);
      currentBox = mergeBbox(currentBox, nextBox);
    } else {
      groups.push(makeGroup(current));
      current = [next];
      currentBox = nextBox;
    }
  }
  groups.push(makeGroup(current));
  return groups;
}
