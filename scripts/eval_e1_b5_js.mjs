/**
 * E1 (đối chiếu B5): chạy M1/M2/M3 của ứng dụng JavaScript trên nét chữ V của B5.
 * Cần results/b5_cases.json do experiments/dump_b5_cases.py tạo (cùng hạt giống với bảng Python).
 *
 * Lệch góc đỉnh theo đúng công thức của eval_e1_python.py: |turning_angle(out, mid, w=5) - turning_angle(clean, mid, w=5)|,
 * mid = N/2 (N = số điểm thô). Đầu ra của pipeline được lấy mẫu lại, nên điểm thứ mid, mid ± 5 của "out"
 * được nội suy theo chỉ số điểm thô (trường `source`) thay vì theo chỉ số trong mảng đầu ra.
 */
import { readFileSync } from 'node:fs';
import { processStroke } from '../src/core/pipeline.js';

const V = JSON.parse(readFileSync('results/b5_cases.json', 'utf8'))['Góc chữ V'];
const N = V.raw.length, MID = N >> 1, W = 5;

const angle = (a, b, c) => {
  const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
};
const turn = f => angle(f(MID - W), f(MID), f(MID + W));
// Điểm của đường gấp khúc "pts" tại chỉ số thô s (pts[i].source tăng dần).
function atSource(pts, s) {
  let i = 1;
  while (i < pts.length - 1 && pts[i].source < s) i++;
  const a = pts[i - 1], b = pts[i], r = b.source === a.source ? 0 : Math.max(0, Math.min(1, (s - a.source) / (b.source - a.source)));
  return [a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r];
}
const asSource = arr => arr.map(([x, y], i) => ({ x, y, source: i }));
const at = (clean, s) => atSource(clean, s);

const clean = asSource(V.clean), raw = asSource(V.raw);
const ref = turn(s => at(clean, s));
console.log(`Góc đỉnh chuẩn: ${ref.toFixed(2)}°`);
console.log(`raw      lệch góc ${Math.abs(turn(s => at(raw, s)) - ref).toFixed(2)}°`);
const stroke = { points: V.raw.map(([x, y]) => ({ x, y })) };
for (const method of ['ma', 'sg', 'hybrid']) {
  const r = processStroke(stroke, method);
  const rmse = Math.sqrt(r.output.reduce((s, p) => { const q = at(clean, p.source); return s + (p.x - q[0]) ** 2 + (p.y - q[1]) ** 2; }, 0) / r.output.length);
  const err = Math.abs(turn(s => atSource(r.output, s)) - ref);
  console.log(`${method.padEnd(8)} RMSE ${rmse.toFixed(3)}  lệch góc ${err.toFixed(2)}°  góc phát hiện ${r.detected.length}  lùi về thô: ${r.fallback ?? 'không'}`);
}
