import { validatePoints, distance, pathLength } from './geometry.js';

export const CLOUD_SIZE = 32;
export const GREEDY_EPSILON = 0.5;
export const ROTATION_GAIN = 0.8;
// shortcut: fish, moon, sun gần như đối xứng nên đo hướng sai nhiều (25%, 35%, 8% nét thẳng bị xoay); giữ thẳng đứng, bỏ khi có cách đo tốt hơn.
const ROTATION_SKIP = new Set(['fish', 'moon', 'sun']);

function resampleCloud(rawPoints, n = CLOUD_SIZE) {
  const pts = rawPoints.map(p => ({ x: p.x, y: p.y }));
  if (pts.length === 1) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const total = pathLength(pts);
  if (total < 1e-9) return Array.from({ length: n }, () => ({ ...pts[0] }));

  const interval = total / (n - 1);
  let D = 0;
  const out = [{ ...pts[0] }];
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let d = distance(a, b);
    while (D + d >= interval && out.length < n) {
      const ratio = (interval - D) / d;
      const q = { x: a.x + ratio * (b.x - a.x), y: a.y + ratio * (b.y - a.y) };
      out.push(q);
      a = q;
      d = distance(a, b);
      D = 0;
    }
    D += d;
  }
  while (out.length < n) out.push({ ...pts.at(-1) });
  return out.slice(0, n);
}

function scaleToUnit(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const size = Math.max(maxX - minX, maxY - minY, 1e-6);
  return points.map(p => ({ x: (p.x - minX) / size, y: (p.y - minY) / size }));
}

function centroid(points) {
  let sx = 0, sy = 0;
  for (const p of points) { sx += p.x; sy += p.y; }
  return { x: sx / points.length, y: sy / points.length };
}

function translateToOrigin(points) {
  const c = centroid(points);
  return points.map(p => ({ x: p.x - c.x, y: p.y - c.y }));
}

export function normalizeCloud(points, n = CLOUD_SIZE) {
  return translateToOrigin(scaleToUnit(resampleCloud(points, n)));
}

/**
 * Khoảng cách Greedy từ pts1 -> pts2 bắt đầu tại chỉ số `start` (Vatavu et al., ICMI 2012).
 */
export function cloudDistance(pts1, pts2, start) {
  const n = pts1.length;
  const matched = new Uint8Array(n);
  let sum = 0;
  let i = start;
  for (let stepIdx = 0; stepIdx < n; stepIdx++) {
    let bestJ = -1;
    let minDist = Infinity;
    for (let j = 0; j < n; j++) {
      if (matched[j]) continue;
      const d = distance(pts1[i], pts2[j]);
      if (d < minDist) {
        minDist = d;
        bestJ = j;
      }
    }
    if (bestJ >= 0) matched[bestJ] = 1;
    const weight = 1 - stepIdx / n;
    sum += weight * minDist;
    i = (i + 1) % n;
  }
  return sum;
}

/**
 * Greedy-5 bidirectional point-cloud matching ($P, e = 0.50).
 */
export function greedyCloudMatch(pts1, pts2) {
  const n = pts1.length;
  const step = Math.max(1, Math.floor(Math.pow(n, 1 - GREEDY_EPSILON)));
  let min = Infinity;
  for (let i = 0; i < n; i += step) {
    const d1 = cloudDistance(pts1, pts2, i);
    const d2 = cloudDistance(pts2, pts1, i);
    if (d1 < min) min = d1;
    if (d2 < min) min = d2;
  }
  return min;
}

const polyPts = (coords) => coords.map(([x, y]) => ({ x, y }));
const regularPoly = (sides, startAngle = -Math.PI / 2, rx = 50, ry = 50) =>
  Array.from({ length: sides + 1 }, (_, i) => {
    const a = startAngle + (i / sides) * Math.PI * 2;
    return { x: 50 + rx * Math.cos(a), y: 50 + ry * Math.sin(a) };
  });

function buildDefaultRawTemplates() {
  const starPts = Array.from({ length: 11 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    const r = i % 2 === 0 ? 50 : 21;
    return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) };
  });
  return [
    // 9 lớp hình học chuẩn
    { label: 'circle', points: regularPoly(36, 0, 50, 50) },
    { label: 'circle', points: regularPoly(36, Math.PI, 50, 42) },
    { label: 'triangle', points: polyPts([[50, 5], [95, 90], [5, 90], [50, 5]]) },
    { label: 'triangle', points: polyPts([[5, 10], [95, 10], [50, 90], [5, 10]]) },
    // tam giác cao hẹp, rộng thấp và vuông góc: mẫu đều cạnh không khớp các dáng này (nét cao hẹp bị xếp thành mặt trăng, xe)
    { label: 'triangle', points: polyPts([[50, 5], [78, 90], [22, 90], [50, 5]]) },
    { label: 'triangle', points: polyPts([[50, 25], [98, 80], [2, 80], [50, 25]]) },
    { label: 'triangle', points: polyPts([[10, 10], [10, 90], [90, 90], [10, 10]]) },
    { label: 'triangle', points: polyPts([[90, 10], [90, 90], [10, 90], [90, 10]]) },
    { label: 'square', points: polyPts([[10, 10], [90, 10], [90, 90], [10, 90], [10, 10]]) },
    { label: 'square', points: polyPts([[10, 20], [95, 20], [95, 80], [10, 80], [10, 20]]) },
    { label: 'diamond', points: polyPts([[50, 5], [95, 50], [50, 95], [5, 50], [50, 5]]) },
    { label: 'hexagon', points: regularPoly(6, 0) },
    { label: 'hexagon', points: regularPoly(6, Math.PI / 6) },
    { label: 'octagon', points: regularPoly(8, Math.PI / 8) },
    { label: 'line', points: polyPts([[5, 50], [95, 50]]) },
    { label: 'line', points: polyPts([[50, 5], [50, 95]]) },
    { label: 'line', points: polyPts([[10, 85], [90, 15]]) },
    { label: 'zigzag', points: polyPts([[5, 75], [25, 25], [45, 75], [65, 25], [85, 75]]) },
    { label: 'zigzag', points: polyPts([[10, 30], [35, 75], [60, 30], [85, 75]]) },
    { label: 'star', points: starPts },
    // 5 lớp vật thể ít nét (tương ứng assets/objects/<label>.svg)
    { label: 'house', points: polyPts([[15, 45], [50, 10], [85, 45], [85, 90], [15, 90], [15, 45], [85, 45]]) },
    { label: 'cat', points: polyPts([[20, 35], [25, 10], [40, 28], [60, 28], [75, 10], [80, 35], [85, 65], [68, 88], [32, 88], [15, 65], [20, 35]]) },
    { label: 'tree', points: polyPts([[50, 92], [50, 62], [20, 62], [38, 38], [26, 38], [50, 10], [74, 38], [62, 38], [80, 62], [50, 62]]) },
    { label: 'fish', points: polyPts([[88, 30], [70, 50], [88, 70], [88, 30], [70, 50], [45, 25], [15, 50], [45, 75], [70, 50]]) },
    { label: 'crown', points: polyPts([[10, 80], [10, 30], [32, 55], [50, 20], [68, 55], [90, 30], [90, 80], [10, 80]]) },
  ];
}

export function createDollarPRecognizer(templates = buildDefaultRawTemplates(), n = CLOUD_SIZE) {
  if (!Array.isArray(templates) || !templates.length) {
    throw new Error('Cần ít nhất một mẫu tham chiếu cho $P.');
  }
  const normalized = templates.map(t => {
    if (!t || typeof t.label !== 'string' || !t.label) throw new Error('Mẫu $P phải có label hợp lệ.');
    validatePoints(t.points);
    return { label: t.label, cloud: normalizeCloud(t.points, n) };
  });

  return {
    size: normalized.length,
    numPoints: n,
    recognize(points, k = 3) {
      validatePoints(points);
      if (!points.length) throw new Error('Cần ít nhất một điểm.');
      if (!Number.isInteger(k) || k < 1) throw new Error('k phải là số nguyên ≥ 1.');

      const candidate = normalizeCloud(points, n);
      const bestByLabel = new Map();
      for (const tpl of normalized) {
        const d = greedyCloudMatch(candidate, tpl.cloud);
        const prev = bestByLabel.get(tpl.label);
        if (prev === undefined || d < prev) bestByLabel.set(tpl.label, d);
      }

      const scaleFactor = Math.max(1, n / 8);
      return [...bestByLabel.entries()]
        .map(([label, dist]) => ({
          label,
          score: Number(Math.max(0, Math.min(1, 1 / (1 + dist / scaleFactor))).toFixed(6)),
          distance: dist,
        }))
        .sort((a, b) => b.score - a.score || a.distance - b.distance)
        .slice(0, k)
        .map(({ label, score }) => ({ label, score }));
    },
    /**
     * Hướng vẽ của một vật thể: số độ (0, 90, 180, 270, quay thuận chiều kim đồng hồ trên màn hình) cần quay
     * ảnh mẫu thẳng đứng để khớp nét. Thử quay nét ngược lại 4 lần và giữ góc có khoảng cách nhỏ nhất tới mẫu
     * của lớp; chỉ đổi khỏi 0 khi khoảng cách giảm xuống dưới `gain` lần so với 0 (nét lệch nhẹ vẫn thẳng đứng).
     */
    rotation(points, label, gain = ROTATION_GAIN) {
      validatePoints(points);
      const own = normalized.filter(t => t.label === label);
      if (!own.length || !points.length || ROTATION_SKIP.has(label)) return 0;
      const cloud = normalizeCloud(points, n);
      const dist = [0, 90, 180, 270].map(deg => {
        const a = -deg * Math.PI / 180, c = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
        const turned = cloud.map(p => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c }));
        return Math.min(...own.map(t => greedyCloudMatch(turned, t.cloud)));
      });
      let best = 0;
      for (let i = 1; i < 4; i++) if (dist[i] < dist[best]) best = i;
      return best && dist[best] < gain * dist[0] ? best * 90 : 0;
    },
  };
}

let activeRecognizer = createDollarPRecognizer();

export function setRecognizerTemplates(templates, n = CLOUD_SIZE) {
  activeRecognizer = createDollarPRecognizer(templates, n);
}

export function resetRecognizerTemplates() {
  activeRecognizer = createDollarPRecognizer();
}

export function getDefaultTemplates() {
  return buildDefaultRawTemplates();
}

/**
 * Trích tối đa `perClass` mẫu tham chiếu cho mỗi lớp từ tập mẫu lớn (vd Quick, Draw!).
 */
export function selectTemplatesPerClass(templates, perClass = 8) {
  if (!Array.isArray(templates) || !Number.isInteger(perClass) || perClass < 1) return [];
  const counts = new Map();
  const selected = [];
  for (const tpl of templates) {
    if (!tpl || typeof tpl.label !== 'string' || !tpl.label || !Array.isArray(tpl.points) || !tpl.points.length) continue;
    const seen = counts.get(tpl.label) ?? 0;
    if (seen >= perClass) continue;
    counts.set(tpl.label, seen + 1);
    selected.push(tpl);
  }
  return selected;
}

/**
 * A8 · Dũng. Nhận diện $P (Vatavu 2012), trả tối đa k ứng viên với score trong [0, 1], sắp giảm dần.
 * Không lọc theo ngưỡng để panel gợi ý (B7) luôn hiển thị đủ k lựa chọn.
 */
export function recognize(points, k = 3) {
  return activeRecognizer.recognize(points, k);
}

/** Hướng (0, 90, 180, 270 độ) để vẽ ảnh vật thể `label` theo hướng người dùng vẽ nét. */
export function objectRotation(points, label, gain) {
  return activeRecognizer.rotation(points, label, gain);
}
