/**
 * Đo khớp Bézier của ứng dụng (src/core/bezier.js) trên 4 nét tổng hợp của bộ B5 sau khi qua M3, và một nét lượn sóng trơn:
 * số điểm M3 (kèm việc M3 có lùi về nét thô không), số cung, số tọa độ lưu (1 + 3 × cung, so với số điểm), sai số lớn nhất
 * từ điểm M3 đến đường cong (phải ≤ eps) và thời gian.
 * Cần results/b5_cases.json (experiments/dump_b5_cases.py). Chạy: node scripts/eval_bezier_js.mjs [eps=2]
 */
import { readFileSync } from 'node:fs';
import { processStroke } from '../src/core/pipeline.js';
import { strokeCorners } from '../src/core/contracts.js';
import { fitCubic } from '../src/core/bezier.js';

const eps = Number(process.argv[2] ?? 2);
const cases = JSON.parse(readFileSync('results/b5_cases.json', 'utf8'));
const distToCubics = (pt, cubics) => {
  let best = Infinity;
  for (const { c } of cubics) for (let i = 0; i <= 100; i++) {
    const t = i / 100, v = 1 - t;
    best = Math.min(best, Math.hypot(v ** 3 * c[0].x + 3 * v * v * t * c[1].x + 3 * v * t * t * c[2].x + t ** 3 * c[3].x - pt.x,
      v ** 3 * c[0].y + 3 * v * v * t * c[1].y + 3 * v * t * t * c[2].y + t ** 3 * c[3].y - pt.y));
  }
  return best;
};
console.log(`eps = ${eps}`);
console.log('nét | điểm thô | điểm M3 | M3 lùi về thô | cung Bézier | tọa độ Bézier (1+3×cung) | sai số lớn nhất | ms');
// nét trơn có nhiễu nhỏ hơn eps, để xem Bézier khi nét không nhiễu mạnh
const smooth = { raw: Array.from({ length: 300 }, (_, i) => [i * 2 + Math.sin(i * 7) * 0.8, 80 * Math.sin(i / 25) + Math.cos(i * 5) * 0.8]) };
for (const [name, v] of [...Object.entries(cases), ['Nét lượn sóng trơn (nhiễu 0,8)', smooth]]) {
  const r = processStroke({ points: v.raw.map(([x, y], i) => ({ x, y, t: i * 8 })) }, 'hybrid');
  const corners = strokeCorners(r, 0), out = r.output;
  const t0 = performance.now(), cubics = [];
  for (let k = 1; k < corners.length; k++) cubics.push(...fitCubic(out.slice(corners[k - 1], corners[k] + 1), eps));
  const ms = performance.now() - t0;
  const err = Math.max(...out.map(p => distToCubics(p, cubics)));
  console.log(`${name} | ${v.raw.length} | ${out.length} | ${r.fallback ? 'có' : 'không'} | ${cubics.length} | ${1 + 3 * cubics.length} | ${err.toFixed(2)} | ${ms.toFixed(2)}`);
}
