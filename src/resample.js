import { interpolate } from './geometry.js';

export function resample(points, spacing = 2, maxPoints = 12000) {
  if (!Number.isFinite(spacing) || spacing <= 0) throw new Error('Spacing phải > 0.');
  if (points.length < 2) return points.map(p => ({ ...p }));
  const start = points[0].s, end = points.at(-1).s;
  if (Math.ceil((end - start) / spacing) + 1 > maxPoints) throw new Error('Vượt giới hạn điểm resample; giữ raw.');
  const out = [{ ...points[0] }];
  let j = 1;
  for (let step = 1; start + step * spacing < end - 1e-9; step++) {
    const s = start + step * spacing;
    while (j < points.length - 1 && points[j].s < s) j++;
    const a = points[j - 1], b = points[j];
    out.push(interpolate(a, b, (s - a.s) / (b.s - a.s)));
  }
  out.push({ ...points.at(-1) });
  return out;
}
