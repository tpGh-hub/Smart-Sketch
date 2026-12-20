/**
 * Ví dụ minh họa Mục 3.5 và 3.7 của báo cáo: tam giác tổng hợp ba nét (mỗi nét 21 điểm, nhiễu ~1 đơn vị)
 * qua recognize() rồi fitShape(). Không phải kết quả đo. Chạy: node scripts/demo_triangle.mjs
 */
import { recognize } from '../src/core/recognizer.js';
import { fitShape } from '../src/core/fit.js';

const line = (a, b, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({
  x: a[0] + (b[0] - a[0]) * i / n + Math.sin(i * 7) * 0.8,
  y: a[1] + (b[1] - a[1]) * i / n + Math.cos(i * 5) * 0.8,
}));
const A = [100, 300], B = [300, 300], C = [200, 130];
const strokes = [line(A, B), line(B, C), line(C, A)];
const points = strokes.flat();
console.log(recognize(points, 5));

let offset = 0;
const corners = strokes.flatMap(s => { const c = [offset, offset + s.length - 1]; offset += s.length; return c; });
console.log(fitShape(points, corners, 'triangle'));
