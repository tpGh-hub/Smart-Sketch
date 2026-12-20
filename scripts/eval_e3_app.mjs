/**
 * E3 (cấu hình của ứng dụng): đo top-k của $P trên nét chuột thật với đúng tập mẫu mà ứng dụng nạp
 * (25 mẫu mặc định, hoặc cộng tối đa 8 mẫu Quick, Draw! mỗi lớp, như draw.js) và đúng đầu vào mà
 * ứng dụng đưa cho bộ nhận diện: mỗi nét qua M3 (processStroke 'hybrid'), rồi gộp các nét của mẫu.
 * Đơn giản hóa: coi mọi nét của một mẫu là một nhóm, không chạy lại gom nét.
 * Chạy: node scripts/eval_e3_app.mjs [data/mouse_drawings_dataset.json]
 */
import { readFile } from 'node:fs/promises';
import { createDollarPRecognizer, getDefaultTemplates, selectTemplatesPerClass } from '../src/core/recognizer.js';
import { processStroke } from '../src/core/pipeline.js';

const mousePath = process.argv[2] ?? 'data/mouse_drawings_dataset.json';
const dataset = JSON.parse(await readFile(mousePath, 'utf8')).samples ?? [];
const samples = dataset.filter(s => Array.isArray(s.strokes) && s.strokes.length).map(s => ({
  label: s.label,
  points: s.strokes.flatMap(st => processStroke({ id: st.id, points: st.points, capture: st.capture, anchors: [] }, 'hybrid').output.map(({ x, y }) => ({ x, y }))),
}));
const refs = JSON.parse(await readFile('data/quickdraw/templates_ref.json', 'utf8'));
const configs = {
  'chỉ 25 mẫu mặc định': getDefaultTemplates(),
  '25 mặc định + 8 Quick, Draw!/lớp (ứng dụng)': [...getDefaultTemplates(), ...selectTemplatesPerClass(refs, 8)],
};

for (const [name, templates] of Object.entries(configs)) {
  const rec = createDollarPRecognizer(templates);
  const hit = { 1: 0, 3: 0, 5: 0 };
  const t0 = performance.now();
  for (const s of samples) {
    const ranked = rec.recognize(s.points, 5).map(r => r.label);
    for (const k of [1, 3, 5]) if (ranked.slice(0, k).includes(s.label)) hit[k]++;
  }
  const ms = (performance.now() - t0) / samples.length;
  console.log(`${name}: ${templates.length} mẫu, ${samples.length} mẫu vẽ; top-1 ${(100 * hit[1] / samples.length).toFixed(2)}%, top-3 ${(100 * hit[3] / samples.length).toFixed(2)}%, top-5 ${(100 * hit[5] / samples.length).toFixed(2)}%, ${ms.toFixed(1)} ms/lượt`);
}
