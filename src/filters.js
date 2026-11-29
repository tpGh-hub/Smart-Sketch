// P03 local quadratic SG expressed as convolution; no geometric curve fitting.
export const SG5 = Object.freeze([-3 / 35, 12 / 35, 17 / 35, 12 / 35, -3 / 35]);
export const MA5 = Object.freeze([0.2, 0.2, 0.2, 0.2, 0.2]);

export function filterKernel(method, windowSize) {
  if (!['ma', 'sg', 'hybrid'].includes(method)) throw new Error('Phương pháp không hợp lệ.');
  if (!Number.isInteger(windowSize) || windowSize < 5 || windowSize > 21 || windowSize % 2 === 0) throw new Error('Cửa sổ lọc phải là số lẻ từ 5 đến 21.');
  const m = (windowSize - 1) / 2;
  return Array.from({ length: windowSize }, (_, i) => method === 'ma' ? 1 / windowSize
    : 3 * (3 * m * m + 3 * m - 1 - 5 * (i - m) ** 2) / ((2 * m + 3) * (2 * m + 1) * (2 * m - 1)));
}

export function smooth(points, method, strength = 1, windowSize = 5) {
  if (!['ma', 'sg', 'hybrid'].includes(method)) throw new Error('Phương pháp không hợp lệ.');
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new Error('Strength phải nằm trong [0,1].');
  const kernels = new Map([[windowSize, filterKernel(method, windowSize)]]), half = (windowSize - 1) / 2;
  const mask = points.map(() => false);
  const output = points.map((p, i) => {
    if (i < 2 || i >= points.length - 2 || strength === 0) return { ...p };
    // Shrink the window near anchors instead of leaving a wide unfiltered boundary.
    let radius = Math.min(half, i, points.length - 1 - i);
    if (p.s !== undefined) {
      // Do not apply a uniform kernel across the final fractional resampling interval.
      const step = points[i].s - points[i - 1].s;
      while (radius >= 2) {
        let uniform = true;
        for (let k = i - radius + 1; k <= i + radius; k++) if (Math.abs(points[k].s - points[k - 1].s - step) > 1e-7) { uniform = false; break; }
        if (uniform) break;
        radius--;
      }
      if (radius < 2) return { ...p };
    }
    const size = 2 * radius + 1;
    if (!kernels.has(size)) kernels.set(size, filterKernel(method, size));
    const kernel = kernels.get(size);
    let x = 0, y = 0;
    kernel.forEach((weight, k) => { x += weight * points[i + k - radius].x; y += weight * points[i + k - radius].y; });
    const q = { ...p, x: p.x + strength * (x - p.x), y: p.y + strength * (y - p.y) };
    mask[i] = Math.hypot(q.x - p.x, q.y - p.y) > 1e-8;
    return q;
  });
  return { output, mask };
}
