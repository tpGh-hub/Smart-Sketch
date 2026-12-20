/**
 * Dữ liệu cho hình minh họa M3 (báo cáo Mục 3.3): chạy M1, M3 trên hai nét của bộ thử nghiệm E1
 * (nét có góc ở `corners` và móc nhỏ ở `detail`) và ghi nét thô, kết quả làm mượt và góc ra results/m3_illustration.json.
 * Chạy: node scripts/m3_illustration.mjs, rồi python experiments/plot_m3_illustration.py
 */
import { writeFile } from 'node:fs/promises';
import { createFixture } from '../src/lab/fixtures.js';
import { processStroke } from '../src/core/pipeline.js';

const xy = pts => pts.map(p => [Number(p.x.toFixed(2)), Number(p.y.toFixed(2))]);
const out = {};
for (const [name, index, label] of [['corners', 0, 'corner'], ['detail', 1, 'hook']]) {
  const stroke = createFixture(name).strokes[index];
  const ma = processStroke({ id: 's', points: stroke.points, anchors: [] }, 'ma');
  const m3 = processStroke({ id: 's', points: stroke.points, anchors: [] }, 'hybrid');
  out[label] = {
    raw: xy(stroke.points), reference: xy(stroke.reference), ma: xy(ma.output), m3: xy(m3.output),
    corners: m3.detected.map(i => xy([stroke.points[i]])[0]),
  };
}
await writeFile('results/m3_illustration.json', JSON.stringify(out) + '\n', 'utf8');
console.log('corner: raw', out.corner.raw.length, 'góc', out.corner.corners.length, '| hook: raw', out.hook.raw.length, 'góc', out.hook.corners.length);
