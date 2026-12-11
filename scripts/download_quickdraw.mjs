/**
 * A7 · Kiệt: Tải tập mẫu Quick, Draw! simplified (NDJSON) cho 9 lớp hình học và 5 lớp vật thể.
 * Giấy phép dữ liệu: CC BY 4.0 (Google Quick, Draw! Dataset).
 * Chạy: node scripts/download_quickdraw.mjs [--per-class 250] [--ref 50] [--append]
 * --append: giữ nguyên dữ liệu đã tải, chỉ tải các lớp chưa có trong manifest.json rồi nối vào.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const QUICKDRAW_GEOMETRY = ['circle', 'triangle', 'square', 'hexagon', 'octagon', 'line', 'zigzag', 'star', 'diamond'];
export const QUICKDRAW_OBJECTS = ['house', 'cat', 'tree', 'fish', 'crown'];
// Thêm ngày 11/12/2026: 10 vật thể phức tạp hơn (cùng cách tải; dùng --append để chỉ tải lớp còn thiếu).
export const QUICKDRAW_EXTRA = ['sun', 'moon', 'cloud', 'flower', 'car', 'bicycle', 'umbrella', 'apple', 'airplane', 'sailboat'];
export const ALL_CLASSES = [...QUICKDRAW_GEOMETRY, ...QUICKDRAW_OBJECTS, ...QUICKDRAW_EXTRA];

const BASE_URL = 'https://storage.googleapis.com/quickdraw_dataset/full/simplified';

function parseArgs(argv) {
  const out = { perClass: 250, ref: 50, outDir: 'data/quickdraw', append: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--per-class') out.perClass = Number(argv[++i]);
    else if (argv[i] === '--ref') out.ref = Number(argv[++i]);
    else if (argv[i] === '--out-dir') out.outDir = argv[++i];
    else if (argv[i] === '--append') out.append = true;
  }
  return out;
}

function normalizeLabel(name) {
  return name.toLowerCase().replace(/\s+/g, '_');
}

function drawingToStrokes(drawing) {
  return drawing.map(([xs, ys]) => xs.map((x, i) => ({ x, y: ys[i] })));
}

async function fetchClassLines(cls, limit) {
  const url = `${BASE_URL}/${encodeURIComponent(cls)}.ndjson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} khi tải ${url}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const items = [];
  while (items.length < limit) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const obj = JSON.parse(line);
      if (obj.recognized) {
        items.push({
          key_id: obj.key_id,
          label: normalizeLabel(obj.word),
          countrycode: obj.countrycode,
          strokes: drawingToStrokes(obj.drawing),
        });
        if (items.length >= limit) {
          await reader.cancel();
          break;
        }
      }
    }
  }
  return items;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outDir = resolve(args.outDir);
  await mkdir(outDir, { recursive: true });

  const readJson = async name => JSON.parse(await readFile(resolve(outDir, name), 'utf8'));
  const old = args.append ? await readJson('manifest.json') : null;
  const manifest = old ?? {
    source: 'Google Quick, Draw! simplified dataset',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    downloadedAt: new Date().toISOString(),
    geometryClasses: QUICKDRAW_GEOMETRY,
    classes: {},
  };
  manifest.objectClasses = [...QUICKDRAW_OBJECTS, ...QUICKDRAW_EXTRA];
  if (old) manifest.extraDownloadedAt = new Date().toISOString();

  const refTemplates = old ? await readJson('templates_ref.json') : [];
  const testSamples = old ? await readJson('test_samples.json') : [];

  for (const cls of ALL_CLASSES) {
    if (old && manifest.classes[normalizeLabel(cls)]) continue;
    const label = normalizeLabel(cls);
    console.log(`Downloading ${cls}...`);
    const items = await fetchClassLines(cls, args.perClass);
    await writeFile(resolve(outDir, `${label}.json`), JSON.stringify(items, null, 2));
    const refs = items.slice(0, args.ref);
    const tests = items.slice(args.ref);
    manifest.classes[label] = { total: items.length, referenceCount: refs.length, testCount: tests.length };

    for (const r of refs) refTemplates.push({ label, points: r.strokes.flat() });
    for (const t of tests) testSamples.push({ label, points: t.strokes.flat(), strokes: t.strokes });
  }

  await writeFile(resolve(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await writeFile(resolve(outDir, 'templates_ref.json'), JSON.stringify(refTemplates));
  await writeFile(resolve(outDir, 'test_samples.json'), JSON.stringify(testSamples));
  console.log('Done:', manifest.classes);
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
