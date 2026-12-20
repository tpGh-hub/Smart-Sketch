// Khớp Bézier bậc ba kiểu Schneider (1990) cho nét tự do khi xuất SVG; cài lại từ experiments/algorithms/curves.py.
// Mỗi đoạn giữa hai góc M3 được khớp riêng, nên góc nhọn được giữ (G0); trong một đoạn, các cung nối G1.

const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (a, b) => { const n = len(a, b); return n > 1e-12 ? { x: (b.x - a.x) / n, y: (b.y - a.y) / n } : { x: 1, y: 0 }; };
const bez = (c, u) => {
  const v = 1 - u, a = v * v * v, b = 3 * v * v * u, d = 3 * v * u * u, e = u * u * u;
  return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
};

function dropDuplicates(points) {
  return points.filter((p, i) => i === 0 || len(p, points[i - 1]) > 1e-10).map(p => ({ x: p.x, y: p.y }));
}

/**
 * Khớp một chuỗi điểm bằng các cung Bézier bậc ba sao cho sai số (khoảng cách, đơn vị tọa độ) không quá eps.
 * Dùng ngăn xếp thay cho đệ quy. @returns {{c: {x:number,y:number}[], error: number}[]} mỗi cung có 4 điểm điều khiển.
 */
export function fitCubic(points, eps = 2) {
  if (!(eps > 0)) throw new Error('eps phải dương.');
  const p = dropDuplicates(points);
  if (p.length < 2) return [];
  const out = [];
  const stack = [{ q: p, tl: unit(p[0], p[1]), tr: unit(p.at(-1), p.at(-2)) }];
  while (stack.length) {
    const { q, tl, tr } = stack.pop();
    const n = q.length, first = q[0], last = q[n - 1];
    if (n === 2) {
      const d = len(first, last) / 3;
      out.push({ c: [first, { x: first.x + d * tl.x, y: first.y + d * tl.y }, { x: last.x + d * tr.x, y: last.y + d * tr.y }, last], error: 0 });
      continue;
    }
    // tham số hóa theo độ dài cung
    let u = [0];
    for (let i = 1; i < n; i++) u.push(u[i - 1] + len(q[i], q[i - 1]));
    u = u.map(v => v / u[n - 1]);
    const chord = len(first, last);
    let best = null, done = false;
    for (let iter = 0; iter < 5 && !done; iter++) {
      // bình phương tối thiểu cho độ dài hai tay điều khiển (hệ 2 × 2)
      let c11 = 0, c12 = 0, c22 = 0, x1 = 0, x2 = 0;
      for (let i = 0; i < n; i++) {
        const v = 1 - u[i], b1 = 3 * v * v * u[i], b2 = 3 * v * u[i] * u[i];
        const a1 = { x: b1 * tl.x, y: b1 * tl.y }, a2 = { x: b2 * tr.x, y: b2 * tr.y };
        const base = bez([first, first, last, last], u[i]);
        const rx = q[i].x - base.x, ry = q[i].y - base.y;
        c11 += a1.x * a1.x + a1.y * a1.y; c12 += a1.x * a2.x + a1.y * a2.y; c22 += a2.x * a2.x + a2.y * a2.y;
        x1 += a1.x * rx + a1.y * ry; x2 += a2.x * rx + a2.y * ry;
      }
      const det = c11 * c22 - c12 * c12;
      let al = chord / 3, ar = chord / 3;
      if (Math.abs(det) > 1e-12) {
        const a = (x1 * c22 - x2 * c12) / det, b = (c11 * x2 - c12 * x1) / det;
        if (a > Math.max(1e-6 * chord, 1e-12) && b > Math.max(1e-6 * chord, 1e-12)) { al = a; ar = b; }
      }
      const c = [first, { x: first.x + al * tl.x, y: first.y + al * tl.y }, { x: last.x + ar * tr.x, y: last.y + ar * tr.y }, last];
      const res = q.map((pt, i) => len(bez(c, u[i]), pt));
      const error = Math.max(...res);
      if (!best || error < best.error) best = { c, error, res };
      if (error <= eps) { out.push({ c, error }); done = true; break; }
      if (error > 2 * eps || iter === 4) break;
      // bước Newton cho tham số từng điểm, có kiểm tra đơn điệu
      const d1 = [0, 1, 2].map(i => ({ x: 3 * (c[i + 1].x - c[i].x), y: 3 * (c[i + 1].y - c[i].y) }));
      const d2 = [0, 1].map(i => ({ x: 2 * (d1[i + 1].x - d1[i].x), y: 2 * (d1[i + 1].y - d1[i].y) }));
      const next = u.map((t, i) => {
        if (i === 0 || i === n - 1) return t;
        const v = 1 - t, b = bez(c, t);
        const fx = v * v * d1[0].x + 2 * v * t * d1[1].x + t * t * d1[2].x, fy = v * v * d1[0].y + 2 * v * t * d1[1].y + t * t * d1[2].y;
        const sx = v * d2[0].x + t * d2[1].x, sy = v * d2[0].y + t * d2[1].y;
        const dx = b.x - q[i].x, dy = b.y - q[i].y;
        const den = fx * fx + fy * fy + dx * sx + dy * sy;
        return Math.abs(den) > 1e-12 ? Math.min(1, Math.max(0, t - (dx * fx + dy * fy) / den)) : t;
      });
      if (next.some((t, i) => i && t - next[i - 1] <= 0)) break;
      u = next;
    }
    if (done) continue;
    // chia tại điểm sai nhiều nhất (không tính hai đầu), tiếp tuyến chung hai phía
    let k = 1;
    for (let i = 2; i < n - 1; i++) if (best.res[i] > best.res[k]) k = i;
    const tc = unit(q[k + 1], q[k - 1]);
    stack.push({ q: q.slice(k), tl: { x: -tc.x, y: -tc.y }, tr });
    stack.push({ q: q.slice(0, k + 1), tl, tr: tc });
  }
  return out;
}

const fmt = v => String(Number(v.toFixed(2)));

/**
 * Đường SVG tuyệt đối M/C cho một nét: cắt tại các chỉ số góc, khớp từng đoạn bằng fitCubic.
 * @param {{x:number,y:number}[]} points nét đã làm mượt @param {number[]} corners chỉ số góc trong points
 * @returns {{d: string, segments: number}}
 */
export function bezierPath(points, corners = [], eps = 2) {
  if (!Array.isArray(points) || points.length < 2) return { d: '', segments: 0 };
  const cuts = [...new Set([0, ...corners.filter(i => Number.isInteger(i) && i > 0 && i < points.length - 1), points.length - 1])].sort((a, b) => a - b);
  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`, segments = 0;
  for (let k = 1; k < cuts.length; k++) {
    for (const { c } of fitCubic(points.slice(cuts[k - 1], cuts[k] + 1), eps)) {
      d += ` C ${fmt(c[1].x)} ${fmt(c[1].y)} ${fmt(c[2].x)} ${fmt(c[2].y)} ${fmt(c[3].x)} ${fmt(c[3].y)}`;
      segments++;
    }
  }
  return { d, segments };
}
