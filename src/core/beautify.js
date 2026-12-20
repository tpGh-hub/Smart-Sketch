// "Làm đều": chỉnh hình sạch đang chọn theo ràng buộc hình học (vuông góc, song song, bằng nhau, nằm ngang/thẳng đứng).
// Chỉ chỉnh khi hình đã gần đúng ràng buộc (ngưỡng góc dưới); hình lệch nhiều thì giữ nguyên để không đổi ý người vẽ.
import { parseAbsolutePath } from './editor.js';

const DEG = Math.PI / 180;
const AXIS_TOL = 6 * DEG;     // cạnh lệch trục không quá 6° thì dựng thẳng
const RIGHT_TOL = 12 * DEG;   // góc trong lệch 90° không quá 12° thì coi là hình chữ nhật
const REGULAR_ANGLE_TOL = 15 * DEG;
const SIDE_CV = 0.2;          // hệ số biến thiên độ dài cạnh cho đa giác đều
const SQUARE_RATIO = 0.1;     // chênh lệch hai cạnh liền kề dưới 10% thì thành hình vuông

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const norm = v => Math.hypot(v.x, v.y);
const angleBetween = (u, v) => Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / (norm(u) * norm(v) || 1))));
const centroid = pts => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

/** Góc nhỏ nhất của vector so với trục gần nhất (radian, trong [-π/4, π/4]). */
const axisOffset = a => { const r = ((a % (Math.PI / 2)) + Math.PI / 2 + Math.PI / 4) % (Math.PI / 2) - Math.PI / 4; return r; };

function rectangle(pts) {
  const edges = pts.map((p, i) => sub(pts[(i + 1) % 4], p));
  const ok = edges.every((e, i) => Math.abs(angleBetween(e, edges[(i + 1) % 4]) - Math.PI / 2) < RIGHT_TOL);
  // hai góc liền kề trong đa giác lồi cho tích có hướng cùng dấu; từ chối hình tự cắt
  const cross = edges.map((e, i) => e.x * edges[(i + 1) % 4].y - e.y * edges[(i + 1) % 4].x);
  if (!ok || !(cross.every(c => c > 0) || cross.every(c => c < 0))) return null;
  // hướng chung của bốn cạnh: trung bình vòng của 4·góc (các cạnh vuông góc nhau trùng nhau modulo π/2)
  let sx = 0, sy = 0;
  edges.forEach(e => { const a = 4 * Math.atan2(e.y, e.x); sx += Math.cos(a); sy += Math.sin(a); });
  let theta = Math.atan2(sy, sx) / 4;
  if (Math.abs(axisOffset(theta)) < AXIS_TOL) theta -= axisOffset(theta);
  const c = centroid(pts), ux = { x: Math.cos(theta), y: Math.sin(theta) }, uy = { x: -ux.y, y: ux.x };
  // theta chỉ xác định đến bội 90°: cạnh nào gần song song với ux thì tính vào chiều a, còn lại vào chiều b (không theo thứ tự cạnh)
  const along = edges.filter(e => Math.abs(e.x * ux.x + e.y * ux.y) >= Math.abs(e.x * uy.x + e.y * uy.y)), across = edges.filter(e => !along.includes(e));
  if (!along.length || !across.length) return null;
  const mean = es => es.reduce((s, e) => s + norm(e), 0) / es.length;
  let a = mean(along), b = mean(across);
  if (Math.abs(a - b) / Math.max(a, b) < SQUARE_RATIO) a = b = (a + b) / 2;
  const corner = (sx2, sy2) => ({ x: c.x + sx2 * (a / 2) * ux.x + sy2 * (b / 2) * uy.x, y: c.y + sx2 * (a / 2) * ux.y + sy2 * (b / 2) * uy.y });
  const out = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  // giữ đỉnh đầu gần đỉnh đầu cũ nhất để hình không "xoay vòng" đỉnh
  let best = 0;
  for (let i = 1; i < 4; i++) if (norm(sub(out[i], pts[0])) < norm(sub(out[best], pts[0]))) best = i;
  return [...out.slice(best), ...out.slice(0, best)];
}

function regular(pts) {
  const n = pts.length, c = centroid(pts);
  const sides = pts.map((p, i) => norm(sub(pts[(i + 1) % n], p)));
  const mean = sides.reduce((s, v) => s + v, 0) / n;
  if (!(mean > 0) || Math.sqrt(sides.reduce((s, v) => s + (v - mean) ** 2, 0) / n) / mean > SIDE_CV) return null;
  const expected = Math.PI - (2 * Math.PI) / n;
  for (let i = 0; i < n; i++) {
    const a = angleBetween(sub(pts[(i + n - 1) % n], pts[i]), sub(pts[(i + 1) % n], pts[i]));
    if (Math.abs(a - expected) > REGULAR_ANGLE_TOL) return null;
  }
  const R = pts.reduce((s, p) => s + norm(sub(p, c)), 0) / n;
  // chiều quay (dấu diện tích) và pha: trung bình vòng của (góc đỉnh i − chiều · i · 2π/n)
  const s = pts.reduce((t, p, i) => t + (p.x - c.x) * (pts[(i + 1) % n].y - c.y) - (p.y - c.y) * (pts[(i + 1) % n].x - c.x), 0) >= 0 ? 1 : -1;
  let sx = 0, sy = 0;
  pts.forEach((p, i) => { const a = Math.atan2(p.y - c.y, p.x - c.x) - (s * i * 2 * Math.PI) / n; sx += Math.cos(a); sy += Math.sin(a); });
  const phase = Math.atan2(sy, sx);
  return pts.map((_, i) => { const a = phase + (s * i * 2 * Math.PI) / n; return { x: c.x + R * Math.cos(a), y: c.y + R * Math.sin(a) }; });
}

/** Dựng thẳng các cạnh gần nằm ngang hoặc thẳng đứng (chỉ đổi một tọa độ của hai đầu cạnh về trung bình). */
function snapEdges(pts, closed) {
  const out = pts.map(p => ({ ...p }));
  const last = closed ? out.length : out.length - 1, lockedX = new Set(), lockedY = new Set();
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % out.length, a = out[i], b = out[j], e = sub(b, a);
    if (!(norm(e) > 0)) continue;
    const off = axisOffset(Math.atan2(e.y, e.x));
    if (Math.abs(off) > AXIS_TOL) continue;
    // Đỉnh đã được cạnh trước dựng thẳng theo cùng trục thì giữ nguyên giá trị đó và kéo đỉnh kia theo, để không phá cạnh trước.
    const horizontal = Math.abs(e.x) >= Math.abs(e.y), key = horizontal ? 'y' : 'x', locked = horizontal ? lockedY : lockedX;
    if (locked.has(i) && locked.has(j)) continue;
    if (locked.has(i)) b[key] = a[key]; else if (locked.has(j)) a[key] = b[key]; else a[key] = b[key] = (a[key] + b[key]) / 2;
    locked.add(i); locked.add(j);
  }
  return out;
}

const moved = (a, b) => a.some((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) > 0.5);

/**
 * @param {object} shape hình sạch (polygon, circle, path M/L, object)
 * @returns {{shape: object, changed: boolean, note: string}} shape mới (không sửa shape cũ); note là việc đã làm
 */
export function beautifyShape(shape) {
  if (shape?.type === 'polygon' && shape.points.length >= 3) {
    const pts = shape.points;
    const candidates = [];
    if (pts.length === 4) candidates.push([rectangle(pts), 'thành hình chữ nhật/vuông chuẩn']);
    candidates.push([regular(pts), `thành ${pts.length === 3 ? 'tam giác đều' : 'đa giác đều'}`]);
    // ràng buộc đầu tiên mà hình gần đúng quyết định kết quả; nếu đã chuẩn thì giữ nguyên (không ép chữ nhật thành vuông)
    for (const [out, note] of candidates) {
      if (!out) continue;
      return moved(pts, out) ? { shape: { ...shape, points: out }, changed: true, note } : { shape, changed: false, note: '' };
    }
    const snapped = snapEdges(pts, true);
    return moved(pts, snapped)
      ? { shape: { ...shape, points: snapped }, changed: true, note: 'dựng thẳng các cạnh gần nằm ngang hoặc thẳng đứng' }
      : { shape, changed: false, note: '' };
  }
  if (shape?.type === 'path') {
    const cmds = parseAbsolutePath(shape.d);
    if (cmds.length === 2 && cmds[0].cmd === 'M' && cmds[1].cmd === 'L') {
      const pts = [cmds[0].coords[0], cmds[1].coords[0]], snapped = snapEdges(pts, false);
      if (moved(pts, snapped)) return { shape: { ...shape, d: `M ${snapped[0].x} ${snapped[0].y} L ${snapped[1].x} ${snapped[1].y}` }, changed: true, note: 'dựng thẳng đoạn gần nằm ngang hoặc thẳng đứng' };
    }
  }
  return { shape, changed: false, note: '' };
}
