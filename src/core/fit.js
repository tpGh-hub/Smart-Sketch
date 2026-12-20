import { validatePoints, distance, segmentDistance } from './geometry.js';

export const GEOMETRY_LABELS = ['circle', 'triangle', 'square', 'hexagon', 'octagon', 'line', 'zigzag', 'star', 'diamond'];

// Số đỉnh mong đợi của từng nhãn đa giác.
const SIDES = { triangle: 3, square: 4, diamond: 4, hexagon: 6, octagon: 8, star: 10 };

/** Hình mẫu của nhãn nội tiếp khung bao b (dùng khi các góc tìm được không cho đúng số đỉnh). */
function regularPolygon(label, b) {
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, rx = (b.maxX - b.minX) / 2, ry = (b.maxY - b.minY) / 2;
  if (label === 'square') return [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]].map(([x, y]) => ({ x, y }));
  if (label === 'triangle') return [{ x: cx, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }];
  const n = SIDES[label];
  // Đỉnh đầu ở trên cùng (lục giác, thoi, sao); bát giác xoay nửa bước để có cạnh phẳng ở trên.
  const start = -Math.PI / 2 + (label === 'octagon' ? Math.PI / n : 0);
  return Array.from({ length: n }, (_, i) => {
    const k = label === 'star' && i % 2 ? 0.4 : 1, a = start + (i * 2 * Math.PI) / n;
    return { x: cx + k * rx * Math.cos(a), y: cy + k * ry * Math.sin(a) };
  });
}

function requirePoints(points) {
  validatePoints(points);
  if (!points.length) throw new Error('Cần ít nhất một điểm.');
}

function bbox(points) {
  return points.reduce((b, p) => ({
    minX: Math.min(b.minX, p.x),
    minY: Math.min(b.minY, p.y),
    maxX: Math.max(b.maxX, p.x),
    maxY: Math.max(b.maxY, p.y),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

export function rdpSimplify(points, eps = 3) {
  if (points.length < 3) return points.map(p => ({ x: p.x, y: p.y }));
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    let best = -1, bestDist = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(points[i], points[a], points[b]);
      if (d > bestDist) { bestDist = d; best = i; }
    }
    if (bestDist > eps && best > a) {
      keep.add(best);
      stack.push([a, best], [best, b]);
    }
  }
  return [...keep].sort((a, b) => a - b).map(i => ({ x: points[i].x, y: points[i].y }));
}

function mergeCornerVertices(points, corners, tol) {
  const v = [];
  for (const i of corners) {
    if (!v.length || distance(points[i], v.at(-1)) > tol) {
      v.push({ x: points[i].x, y: points[i].y });
    }
  }
  if (v.length > 2 && distance(v[0], v.at(-1)) <= tol) v.pop();
  return v;
}

/**
 * V7 · Kiệt. Dựng hình sạch từ chuỗi điểm đã làm mượt (M3), các góc ShortStraw và nhãn lớp.
 * - Vật thể (ngoài GEOMETRY_LABELS): khung bao { type: 'object', label, x, y, width, height, rot? }; rot (90, 180, 270) là góc quay ảnh mẫu theo hướng nét, khung vẫn là khung bao trên màn hình.
 * - Hình tròn: trọng tâm (mean x, y) và bán kính trung bình tới các điểm.
 * - Đường thẳng: đoạn thẳng nối đầu/cuối.
 * - Đa giác: lấy từ corners (gộp đỉnh trùng <= max(10, 5% đường chéo khung bao)), fallback RDP nếu thiếu góc.
 * - Đường tự do / zigzag: path dùng lệnh tuyệt đối M, L (để V13 kéo thả/co giãn biến đổi được).
 */
export function fitShape(points, corners, label, rot = 0) {
  requirePoints(points);
  if (!Array.isArray(corners) || corners.some(i => !Number.isInteger(i) || !points[i])) {
    throw new Error('corners phải là chỉ số hợp lệ vào points.');
  }
  if (typeof label !== 'string' || !label) throw new Error('label phải là chuỗi khác rỗng.');

  const b = bbox(points);
  const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY);

  if (!GEOMETRY_LABELS.includes(label)) {
    return { type: 'object', label, x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY, ...(rot ? { rot } : {}) };
  }

  if (label === 'circle') {
    let cx = 0, cy = 0;
    for (const p of points) { cx += p.x; cy += p.y; }
    cx /= points.length;
    cy /= points.length;
    const meanR = points.reduce((sum, p) => sum + Math.hypot(p.x - cx, p.y - cy), 0) / points.length;
    return { type: 'circle', cx, cy, r: Math.max(meanR, 1) };
  }

  if (label === 'line') {
    const a = points[0], z = points.at(-1);
    return { type: 'path', d: `M ${a.x} ${a.y} L ${z.x} ${z.y}` };
  }

  if (label !== 'zigzag') {
    const tol = Math.max(10, 0.05 * diag);
    let vertices = corners.length >= 3 ? mergeCornerVertices(points, corners, tol) : [];
    if (vertices.length < 3 && points.length >= 3) {
      const simplified = rdpSimplify(points, Math.max(4, 0.04 * diag));
      if (simplified.length > 2 && distance(simplified[0], simplified.at(-1)) <= tol) simplified.pop();
      if (simplified.length >= 3) vertices = simplified;
    }
    // Đủ đỉnh đúng số cạnh của nhãn thì giữ dáng người vẽ; không thì dùng hình mẫu của nhãn (trừ khi khung bao suy biến).
    if (Math.min(b.maxX - b.minX, b.maxY - b.minY) >= 1 && vertices.length !== SIDES[label]) return { type: 'polygon', points: regularPolygon(label, b) };
    if (vertices.length >= 3) return { type: 'polygon', points: vertices };
  }

  const simplified = points.length > 3 ? rdpSimplify(points, Math.max(2, 0.015 * diag)) : points;
  return { type: 'path', d: simplified.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ') };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const styleOf = shape => `fill="none" stroke="${HEX.test(shape.color) ? shape.color : 'black'}" stroke-width="2"`;

/**
 * Vật thể là tranh nhiều màu; muốn nét một màu thì: mọi viền theo `color`, mảng tô màu bỏ đi,
 * chi tiết đậm (mắt, bánh xe) tô `color`. `color` không phải #rrggbb thì giữ nguyên tranh.
 */
export function recolorObjectSvg(svg, color) {
  if (!HEX.test(color)) return svg;
  // Xử lý từng phần tử: có viền thì bỏ ô tô màu, trừ bánh xe (hình tròn có viền, tô xám đậm) tô đặc; không có viền (mắt, mũi) thì tô đặc bằng màu.
  return svg.replace(/<(circle|path|polygon|rect|ellipse|line|polyline)\b[^>]*>/g, tag => {
    const stroked = /\sstroke="#[0-9a-fA-F]{6}"/.test(tag);
    const wheel = stroked && tag.startsWith('<circle') && /fill="#(1e293b|475569)"/i.test(tag);
    return tag
      .replace(/stroke="#[0-9a-fA-F]{6}"/g, `stroke="${color}"`)
      .replace(/fill="#[0-9a-fA-F]{6}"/g, stroked && !wheel ? 'fill="none"' : `fill="${color}"`);
  });
}

/**
 * V8 · Kiệt. Xuất đúng một phần tử SVG cho một hình sạch (không bọc <svg>).
 */
export function shapeToSvg(shape, hrefBase = 'assets/objects/') {
  switch (shape?.type) {
    case 'polygon': return `<polygon points="${shape.points.map(p => `${p.x},${p.y}`).join(' ')}" ${styleOf(shape)}/>`;
    case 'circle': return `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" ${styleOf(shape)}/>`;
    case 'path': return `<path d="${shape.d}" ${styleOf(shape)}/>`;
    case 'object':
      if (!/^[a-z0-9_-]+$/.test(shape.label)) throw new Error('Nhãn vật thể chỉ gồm a-z, 0-9, _ và -.');
    { // ảnh quay: x, y, width, height của ảnh chưa quay (đổi chỗ chiều rộng và cao khi quay 90 hoặc 270) rồi quay quanh tâm khung
      const rot = shape.rot ?? 0, turned = rot === 90 || rot === 270;
      const w = turned ? shape.height : shape.width, h = turned ? shape.width : shape.height;
      const cx = shape.x + shape.width / 2, cy = shape.y + shape.height / 2;
      const href = typeof hrefBase === 'function' ? hrefBase(shape.label, shape.color) : `${hrefBase}${shape.label}.svg`;
      return `<image href="${href}" x="${turned ? cx - w / 2 : shape.x}" y="${turned ? cy - h / 2 : shape.y}" width="${w}" height="${h}" preserveAspectRatio="none"${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ''}/>`;
    }
    default: throw new Error('Shape không hợp lệ.');
  }
}

/**
 * Xuất toàn bộ danh sách hình sạch (và nét chưa thay thế) thành tài liệu SVG hoàn chỉnh.
 */
export function exportDrawingToSvg(shapes, width = 1000, height = 600, hrefBase = 'assets/objects/') {
  if (!Array.isArray(shapes)) throw new Error('shapes phải là mảng.');
  const elements = shapes.map(s => shapeToSvg(s, hrefBase)).join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">\n  ${elements}\n</svg>`;
}

/**
 * Đếm số phần tử hình học trong chuỗi SVG (phục vụ kiểm tra V8: xuất rồi đọc lại ra đúng số hình).
 */
export function countSvgShapes(svgText) {
  if (typeof svgText !== 'string') return 0;
  const matches = svgText.match(/<(polygon|circle|path|image)\b[^>]*\/?>/g);
  return matches ? matches.length : 0;
}
