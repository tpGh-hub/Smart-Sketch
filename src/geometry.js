export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const median = values => {
  if (!values.length) return 0;
  const a = [...values].sort((x, y) => x - y), m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

export function validatePoints(points) {
  if (!Array.isArray(points) || points.length > 100000) throw new Error('Stroke phải là mảng, tối đa 100.000 điểm.');
  let lastTime = -Infinity;
  points.forEach((p, i) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 1e7 || Math.abs(p.y) > 1e7)
      throw new Error(`Điểm ${i}: x/y phải hữu hạn, |tọa độ| ≤ 10⁷.`);
    if (p.t !== undefined) {
      if (!Number.isFinite(p.t) || p.t < lastTime) throw new Error(`Điểm ${i}: timestamp không hợp lệ hoặc giảm.`);
      lastTime = p.t;
    }
  });
}

export function mapRaw(raw) {
  let s = 0;
  return raw.map((p, source) => {
    if (source) s += distance(p, raw[source - 1]);
    return { ...p, s, source };
  });
}

export function interpolate(a, b, ratio) {
  const p = { x: a.x + ratio * (b.x - a.x), y: a.y + ratio * (b.y - a.y),
    s: a.s + ratio * (b.s - a.s), source: a.source + ratio * (b.source - a.source) };
  if (a.t !== undefined && b.t !== undefined) p.t = a.t + ratio * (b.t - a.t);
  return p;
}

export function atSource(points, source) {
  if (!points.length) return null;
  let lo = 0, hi = points.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (points[mid].source < source) lo = mid + 1; else hi = mid;
  }
  const b = points[lo], a = points[Math.max(0, lo - 1)];
  return b.source === a.source ? { ...b } : interpolate(a, b, Math.max(0, Math.min(1, (source - a.source) / (b.source - a.source))));
}

export function atArc(points, s) {
  if (!points.length) return null;
  let lo = 0, hi = points.length - 1;
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (points[mid].s < s) lo = mid + 1; else hi = mid; }
  const b = points[lo], a = points[Math.max(0, lo - 1)];
  return b.s === a.s ? { ...b } : interpolate(a, b, Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))));
}

export function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}

export const pathLength = points => points.reduce((sum, p, i) => sum + (i ? distance(p, points[i - 1]) : 0), 0);

export function correspondenceErrors(a, b) {
  if (!a.length || !b.length) return { rms: 0, max: 0 };
  const positions = [...new Set([...a.map(p => p.s), ...b.map(p => p.s)])].sort((x, y) => x - y);
  let sum = 0, max = 0;
  for (const s of positions) {
    const d = distance(atArc(a, s), atArc(b, s));
    sum += d * d; max = Math.max(max, d);
  }
  return { rms: Math.sqrt(sum / positions.length), max };
}
