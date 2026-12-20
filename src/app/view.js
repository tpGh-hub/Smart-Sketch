import { mapRaw, atArc, distance } from '../core/geometry.js';

export function canvasViewport(width, height, view = { zoom: 1, centerX: 500, centerY: 300 }) {
  const scale = Math.min(width / 1000, height / 600) * view.zoom;
  return { scale, x: width / 2 - view.centerX * scale, y: height / 2 - view.centerY * scale };
}

export function canvasCoordinates(x, y, width, height, view) {
  const v = canvasViewport(width, height, view);
  return { x: Math.max(0, Math.min(1000, (x - v.x) / v.scale)), y: Math.max(0, Math.min(600, (y - v.y) / v.scale)) };
}

/** Vùng vẽ lấp đầy khung (1 đơn vị = 1 điểm ảnh CSS): tọa độ chuột trong khung, kẹp vào mép. */
export function fillCoordinates(x, y, width, height) {
  return { x: Math.max(0, Math.min(width, x)), y: Math.max(0, Math.min(height, y)) };
}

export function zoomCanvas(view, width, height, zoom, x = width / 2, y = height / 2) {
  const before = canvasViewport(width, height, view);
  const next = { ...view, zoom: Math.max(1, Math.min(8, zoom)) };
  if (next.zoom === 1) return { zoom: 1, centerX: 500, centerY: 300 };
  const scale = canvasViewport(width, height, next).scale;
  return { zoom: next.zoom,
    centerX: Math.max(0, Math.min(1000, (x - before.x) / before.scale - (x - width / 2) / scale)),
    centerY: Math.max(0, Math.min(600, (y - before.y) / before.scale - (y - height / 2) / scale)) };
}

export function differenceVectors(raw, output, limit = 160) {
  if (!raw.length || !output.length) return [];
  const mapped = mapRaw(raw);
  const positions = [...new Set([...mapped.map(p => p.s), ...output.map(p => p.s)])].sort((a, b) => a - b);
  const vectors = [];
  for (let i = 0; i < positions.length; i += Math.ceil(positions.length / limit)) {
    const from = atArc(mapped, positions[i]), to = atArc(output, positions[i]), delta = distance(from, to);
    if (delta > 1e-7) vectors.push({ from, to, delta });
  }
  return vectors;
}

export function differenceProfile(raw, output, threshold = 0.1) {
  if (!raw.length || !output.length) return { pairs: [], changed: 0, total: raw.length, maximum: null };
  const mapped = mapRaw(raw);
  const positions = [...new Set([...mapped.map(p => p.s), ...output.map(p => p.s)])].sort((a, b) => a - b);
  const pairs = positions.map(s => {
    const from = atArc(mapped, s), to = atArc(output, s);
    return { from, to, delta: distance(from, to) };
  });
  const maximum = pairs.reduce((best, p) => !best || p.delta > best.delta ? p : best, null);
  const changed = mapped.filter(p => distance(p, atArc(output, p.s)) >= threshold).length;
  return { pairs, maximum, changed, total: mapped.length };
}

export function magnifiedDifference(pair, factor) {
  return { x: pair.from.x + (pair.to.x - pair.from.x) * factor,
    y: pair.from.y + (pair.to.y - pair.from.y) * factor };
}

export function numericParameter(text, min, max, scale = 1) {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= min && value <= max ? value / scale : null;
}

export const CANVAS_COLORS = Object.freeze({
  dark: { background: '#1a1f24', raw: '#dce6ea', processed: '#85e7c5', corner: '#ffc178', sample: '#88caff', anchor: '#cfadff',
    reference: '#d4b5ff', region: '#284e47', fill: '#1a1f24', flag: '#ff8d8d', diff: '#ffb766', frame: '#34404a' },
  paper: { background: '#f3f5f0', raw: '#536b67', processed: '#087e66', corner: '#b55c08', sample: '#1a70b4', anchor: '#7649bd',
    reference: '#8556ba', region: '#aad7c2', fill: '#f3f5f0', flag: '#bc4040', diff: '#b55800', frame: '#bac9c2' }
});
