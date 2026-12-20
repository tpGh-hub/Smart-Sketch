/**
 * A11 (E3): Đánh giá nhận diện $P (Vatavu 2012): Top-1, Top-3, Top-5, ma trận nhầm lẫn
 * và thời gian phản hồi theo số lượng mẫu tham chiếu mỗi lớp (10, 50, 200).
 * Chạy: node scripts/eval_e3.mjs [--per-class-test 15]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createDollarPRecognizer, getDefaultTemplates } from '../src/core/recognizer.js';

function parseArgs(argv) {
  const out = { perClassTest: 15 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--per-class-test') out.perClassTest = Number(argv[++i]);
  }
  return out;
}

function selectBalancedTests(tests, perClassTest) {
  if (!perClassTest || perClassTest <= 0) return tests;
  const counts = new Map();
  const out = [];
  for (const t of tests) {
    const c = counts.get(t.label) ?? 0;
    if (c >= perClassTest) continue;
    counts.set(t.label, c + 1);
    out.push(t);
  }
  return out;
}

function addJitter(points, sigma = 1.5, seed = 1) {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
  return points.map(p => ({ x: p.x + gauss() * sigma, y: p.y + gauss() * sigma }));
}

function evaluateRecognizer(recognizer, testSet) {
  let top1 = 0, top3 = 0, top5 = 0;
  const confusion = new Map();
  const started = performance.now();

  for (const sample of testSet) {
    const preds = recognizer.recognize(sample.points, 5);
    const labels = preds.map(p => p.label);
    if (labels[0] === sample.label) top1++;
    if (labels.slice(0, 3).includes(sample.label)) top3++;
    if (labels.slice(0, 5).includes(sample.label)) top5++;

    if (!confusion.has(sample.label)) confusion.set(sample.label, new Map());
    const row = confusion.get(sample.label);
    row.set(labels[0], (row.get(labels[0]) ?? 0) + 1);
  }

  const totalMs = performance.now() - started;
  const n = testSet.length;
  return {
    samples: n,
    top1: Number((top1 / n).toFixed(4)),
    top3: Number((top3 / n).toFixed(4)),
    top5: Number((top5 / n).toFixed(4)),
    avgMsPerQuery: Number((totalMs / n).toFixed(3)),
    confusion: Object.fromEntries([...confusion.entries()].map(([k, v]) => [k, Object.fromEntries(v)])),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const refPath = 'data/quickdraw/templates_ref.json';
  const testPath = 'data/quickdraw/test_samples.json';

  if (existsSync(refPath) && existsSync(testPath)) {
    const refs = JSON.parse(await readFile(refPath, 'utf8'));
    const allTests = JSON.parse(await readFile(testPath, 'utf8'));
    const testSet = selectBalancedTests(allTests, args.perClassTest);
    const byClass = new Map();
    for (const r of refs) {
      if (!byClass.has(r.label)) byClass.set(r.label, []);
      byClass.get(r.label).push(r);
    }

    const tiers = [];
    for (const perClass of [10, 50, 200]) {
      const subset = [...byClass.values()].flatMap(list => list.slice(0, perClass));
      if (!subset.length) continue;
      const rec = createDollarPRecognizer(subset);
      const res = evaluateRecognizer(rec, testSet);
      tiers.push({ perClass, templateCount: subset.length, ...res });
      console.log(`QuickDraw (${perClass}/class, ${subset.length} templates):`, { ...res, confusion: undefined });
    }

    let mouseResult = null;
    const mousePath = 'data/mouse_drawings_dataset.json';
    if (existsSync(mousePath)) {
      const mouseData = JSON.parse(await readFile(mousePath, 'utf8'));
      const mouseSamples = (mouseData.samples ?? []).filter(s => Array.isArray(s.points) && s.points.length > 0);
      if (mouseSamples.length) {
        const subset50 = [...byClass.values()].flatMap(list => list.slice(0, 50));
        const recMouse = createDollarPRecognizer([...getDefaultTemplates(), ...subset50]);
        mouseResult = evaluateRecognizer(recMouse, mouseSamples);
        console.log('Mouse Drawings Evaluation (50/class + default):', { ...mouseResult, confusion: undefined });
      }
    }

    await mkdir('results', { recursive: true });
    await writeFile(
      'results/e3_quickdraw_metrics.json',
      JSON.stringify({ measuredAt: new Date().toISOString(), perClassTest: args.perClassTest, tiers, mouseResult }, null, 2) + '\n',
      'utf8',
    );
    console.log('Saved results/e3_quickdraw_metrics.json');
    return;
  }

  const defaults = getDefaultTemplates();
  const syntheticTests = [];
  let seed = 42;
  for (const tpl of defaults) {
    for (let rep = 0; rep < 5; rep++) {
      syntheticTests.push({ label: tpl.label, points: addJitter(tpl.points, 2.2, seed++) });
    }
  }
  const rec = createDollarPRecognizer(defaults);
  const res = evaluateRecognizer(rec, syntheticTests);
  console.log('E3 Synthetic Jitter Evaluation (no QuickDraw download found; run npm run download:quickdraw for full dataset):');
  console.log({ top1: res.top1, top3: res.top3, top5: res.top5, avgMsPerQuery: res.avgMsPerQuery, samples: res.samples });
}

main();
