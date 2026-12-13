/**
 * V9 · Kiệt: Gộp các file JSON thu từ collect_standalone.html thành data/mouse_drawings_dataset.json
 * để chạy trực tiếp cho E1 (nét thật), E3 (eval_e3.mjs) và E4 (eval_e4.mjs).
 *
 * Chạy: node scripts/merge_mouse_dataset.mjs [thư_mục_chứa_json]
 * Mặc định đọc từ data/mouse_raw/*.json -> ghi ra data/mouse_drawings_dataset.json
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';

async function main() {
  const inDir = resolve(process.argv[2] ?? 'data/mouse_raw');
  const outPath = resolve('data/mouse_drawings_dataset.json');

  if (!existsSync(inDir)) {
    await mkdir(inDir, { recursive: true });
    console.log(`Đã tạo thư mục ${inDir}. Đặt các file mouse_drawings_*.json vào đây rồi chạy lại lệnh.`);
    return;
  }

  const files = (await readdir(inDir)).filter(f => f.endsWith('.json')).sort();
  if (!files.length) {
    console.log(`Không thấy file .json nào trong ${inDir}.`);
    return;
  }

  const writers = new Set();
  const samples = [];
  const twoShapeScenarios = [];
  const classCounts = {};

  for (const file of files) {
    const raw = JSON.parse(await readFile(join(inDir, file), 'utf8'));
    if (raw.writerId) writers.add(raw.writerId);
    for (const s of raw.samples ?? []) {
      if (s.writerId) writers.add(s.writerId);
      samples.push(s);
      classCounts[s.label] = (classCounts[s.label] ?? 0) + 1;
    }
    for (const sc of raw.twoShapeScenarios ?? []) {
      if (sc.writerId) writers.add(sc.writerId);
      twoShapeScenarios.push(sc);
    }
  }

  const merged = {
    version: 1,
    mergedAt: new Date().toISOString(),
    writers: [...writers].sort(),
    totalSamples: samples.length,
    totalTwoShapeScenarios: twoShapeScenarios.length,
    classCounts,
    samples,
    twoShapeScenarios,
  };

  await writeFile(outPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  console.log(`Đã gộp ${files.length} file (${merged.writers.length} người vẽ, ${samples.length} mẫu đơn, ${twoShapeScenarios.length} kịch bản E4) -> ${outPath}`);
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
