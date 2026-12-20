/**
 * E1 (B5 nhiều hạt giống): M1/M2/M3 của ứng dụng trên nét chữ V với 50 mẫu nhiễu khác nhau.
 * Cần results/b5_seeds.json do experiments/dump_b5_seeds.py tạo. Công thức đo giống scripts/eval_e1_b5_js.mjs.
 * In trung bình ± độ lệch chuẩn, trung vị, RMSE, số lần M3 tệ nhất và số góc phát hiện; ghi results/e1_b5_seeds.txt.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { processStroke } from '../src/core/pipeline.js';

const seeds = JSON.parse(readFileSync('results/b5_seeds.json', 'utf8'));
const W = 5;
const angle = (a, b, c) => {
  const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
};
function atSource(pts, s) {
  let i = 1;
  while (i < pts.length - 1 && pts[i].source < s) i++;
  const a = pts[i - 1], b = pts[i], r = b.source === a.source ? 0 : Math.max(0, Math.min(1, (s - a.source) / (b.source - a.source)));
  return [a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r];
}
const asSource = arr => arr.map(([x, y], i) => ({ x, y, source: i }));
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

const methods = ['raw', 'ma', 'sg', 'hybrid'];
const res = Object.fromEntries(methods.map(m => [m, { err: [], rmse: [], corners: [], fallback: 0, fallbackSeeds: [] }]));
for (const s of seeds) {
  const N = s.raw.length, MID = N >> 1;
  const clean = asSource(s.clean), raw = asSource(s.raw);
  const turn = f => angle(f(MID - W), f(MID), f(MID + W));
  const ref = turn(t => atSource(clean, t));
  const rawErr = Math.abs(turn(t => atSource(raw, t)) - ref);
  res.raw.err.push(rawErr);
  res.raw.rmse.push(Math.sqrt(raw.reduce((a, p, i) => a + (p.x - clean[i].x) ** 2 + (p.y - clean[i].y) ** 2, 0) / N));
  const stroke = { points: s.raw.map(([x, y]) => ({ x, y })) };
  for (const m of methods.slice(1)) {
    const r = processStroke(stroke, m);
    res[m].err.push(Math.abs(turn(t => atSource(r.output, t)) - ref));
    res[m].rmse.push(Math.sqrt(r.output.reduce((a, p) => { const q = atSource(clean, p.source); return a + (p.x - q[0]) ** 2 + (p.y - q[1]) ** 2; }, 0) / r.output.length));
    res[m].corners.push(r.detected.length);
    if (r.fallback) { res[m].fallback++; res[m].fallbackSeeds.push(s.seed - seeds[0].seed); }
  }
}
const lines = [`B5 nhiều hạt giống: ${seeds.length} mẫu nhiễu (seed ${seeds[0].seed}..${seeds.at(-1).seed}), nét chữ V, w = ${W}`,
  'phương pháp | lệch góc đỉnh TB ± SD (độ) | trung vị | min–max | RMSE TB (px) | số góc phát hiện (trung vị)'];
for (const m of methods) {
  const { err, rmse, corners } = res[m];
  lines.push(`${m.padEnd(7)} | ${mean(err).toFixed(2)} ± ${sd(err).toFixed(2)} | ${median(err).toFixed(2)} | ${Math.min(...err).toFixed(2)}–${Math.max(...err).toFixed(2)} | ${mean(rmse).toFixed(3)} | ${corners.length ? median(corners) : '-'}`);
}
const worse = (a, b) => res[a].err.filter((v, i) => v > res[b].err[i]).length;
lines.push(`M3 lệch góc lớn hơn raw: ${worse('hybrid', 'raw')}/${seeds.length}; M3 lớn hơn M1: ${worse('hybrid', 'ma')}/${seeds.length}; M3 lớn hơn M2: ${worse('hybrid', 'sg')}/${seeds.length}`);
lines.push(`M3 có đúng 1 góc phát hiện: ${res.hybrid.corners.filter(c => c === 1).length}/${seeds.length}`);
for (const m of methods.slice(1)) {
  const d = res[m].err.map((v, i) => v - res.raw.err[i]);
  const better = d.filter(v => v < -1e-9).length, tie = d.filter(v => Math.abs(v) <= 1e-9).length;
  lines.push(`${m.padEnd(7)} so với raw: tốt hơn ${better}, bằng ${tie}, tệ hơn ${d.length - better - tie}; hạt giống lùi về thô: ${res[m].fallbackSeeds.join(',') || 'không'}`);
  lines.push(`${m.padEnd(7)} so với raw (cặp theo hạt giống): hiệu TB ${mean(d).toFixed(2)}° ± sai số chuẩn ${(sd(d) / Math.sqrt(d.length)).toFixed(2)}°; lùi về thô ${res[m].fallback}/${seeds.length}`);
}
console.log(lines.join('\n'));
writeFileSync('results/e1_b5_seeds.txt', lines.join('\n') + '\n', 'utf8');
