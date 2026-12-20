import { distance, median, atArc } from './geometry.js';
import { resample } from './resample.js';

// SmartSketch heuristic: reject tiny zigzag peaks whose turn vanishes at a wider scale.
export function stableCorner(points, source, span) {
  const p = points[source], end = points.at(-1).s;
  const radius = Math.min(span, p.s, end - p.s);
  if (radius <= 0) return false;
  const turns = [radius, Math.min(radius * 2, p.s, end - p.s)].map(r => {
    const a = atArc(points, p.s - r), b = atArc(points, p.s + r);
    const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
    if (Math.hypot(ux, uy) < 1e-8 || Math.hypot(vx, vy) < 1e-8) return 0;
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  });
  return turns[0] * turns[1] > 0 && turns.every(angle => Math.abs(angle) >= Math.PI * 35 / 180);
}

export function minimumIndex(values, a, b) {
  let best = a;
  for (let i = a + 1; i <= b; i++) if (values[i] < values[best]) best = i;
  return best;
}

// P01 pp.3–4. Correct Appendix typos: use localMinIndex and middle half /4.
export function shortStraw(points, { strawThreshold = 0.95, lineThreshold = 0.95 } = {}) {
  if (points.length < 3) return { sampled: points.map(p => ({ ...p })), indices: [], sources: [] };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const spacing = Math.hypot(maxX - minX, maxY - minY) / 40;
  if (!spacing) return { sampled: [], indices: [], sources: [] };
  const sampled = resample(points, spacing, 1500), n = sampled.length, w = 3;
  const straws = Array(n).fill(Infinity);
  for (let i = w; i < n - w; i++) straws[i] = distance(sampled[i - w], sampled[i + w]);
  const threshold = median(straws.filter(Number.isFinite)) * strawThreshold;
  const corners = [0];
  for (let i = w; i < n - w; i++) {
    if (straws[i] >= threshold) continue;
    const first = i;
    while (i + 1 < n - w && straws[i + 1] < threshold) i++;
    corners.push(minimumIndex(straws, first, i));
  }
  corners.push(n - 1);
  const cumulative = [0];
  for (let i = 1; i < n; i++) cumulative[i] = cumulative[i - 1] + distance(sampled[i - 1], sampled[i]);
  const isLine = (a, b) => {
    const length = cumulative[b] - cumulative[a];
    return length === 0 || distance(sampled[a], sampled[b]) / length > lineThreshold;
  };
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i];
    if (b - a < 2 || isLine(a, b)) continue;
    const lower = Math.max(a + 1, Math.ceil(a + (b - a) / 4));
    const upper = Math.min(b - 1, Math.floor(b - (b - a) / 4));
    const c = minimumIndex(straws, lower, upper);
    corners.splice(i, 0, c);
    i--;
  }
  for (let i = 1; i < corners.length - 1; i++) {
    if (isLine(corners[i - 1], corners[i + 1])) { corners.splice(i, 1); i--; }
  }
  const indices = corners.slice(1, -1);
  return { sampled, indices, sources: indices.map(i => sampled[i].source) };
}
