/**
 * A13 (E4): Đánh giá thuật toán gom nét `groupStrokes` trên kịch bản vẽ hai hình liên tiếp.
 * Chạy: node scripts/eval_e4.mjs [--dataset data/mouse_drawings_dataset.json]
 */
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { groupStrokes } from '../src/core/contracts.js';

function buildSyntheticTwoShapeScenarios() {
  const edge = (id, a, b, startedAt) => ({
    id,
    capture: { startedAt },
    points: Array.from({ length: 12 }, (_, i) => ({
      x: a.x + (i / 11) * (b.x - a.x),
      y: a.y + (i / 11) * (b.y - a.y),
      t: i * 25,
    })),
  });

  // Kịch bản 1: Tam giác 3 nét (nghỉ 300ms) + Hình vuông 4 nét cách xa 350px (nghỉ 3200ms)
  const s1 = [
    edge('t1', { x: 80, y: 100 }, { x: 220, y: 100 }, 1000),
    edge('t2', { x: 220, y: 100 }, { x: 150, y: 220 }, 1600),
    edge('t3', { x: 150, y: 220 }, { x: 80, y: 100 }, 2200),
    edge('q1', { x: 520, y: 100 }, { x: 660, y: 100 }, 6000),
    edge('q2', { x: 660, y: 100 }, { x: 660, y: 240 }, 6500),
    edge('q3', { x: 660, y: 240 }, { x: 520, y: 240 }, 7000),
    edge('q4', { x: 520, y: 240 }, { x: 520, y: 100 }, 7500),
  ];

  // Kịch bản 2: Hai hình gần nhau hơn nhưng nghỉ lâu (> 3000ms) giữa hai hình
  const s2 = [
    edge('a1', { x: 100, y: 300 }, { x: 200, y: 300 }, 1000),
    edge('a2', { x: 200, y: 300 }, { x: 150, y: 400 }, 1500),
    edge('a3', { x: 150, y: 400 }, { x: 100, y: 300 }, 2000),
    edge('b1', { x: 260, y: 300 }, { x: 360, y: 400 }, 5600),
    edge('b2', { x: 360, y: 300 }, { x: 260, y: 400 }, 6100),
  ];

  return [
    { name: 'triangle_then_far_square', strokes: s1, expectedGroups: [['t1', 't2', 't3'], ['q1', 'q2', 'q3', 'q4']] },
    { name: 'triangle_then_delayed_cross', strokes: s2, expectedGroups: [['a1', 'a2', 'a3'], ['b1', 'b2']] },
  ];
}

async function main() {
  const datasetPath = 'data/mouse_drawings_dataset.json';
  const scenarios = existsSync(datasetPath)
    ? JSON.parse(await readFile(datasetPath, 'utf8')).twoShapeScenarios || buildSyntheticTwoShapeScenarios()
    : buildSyntheticTwoShapeScenarios();

  let exact = 0;
  const rows = [];
  for (const sc of scenarios) {
    const t0 = performance.now();
    const groups = groupStrokes(sc.strokes);
    const ms = performance.now() - t0;
    const got = groups.map(g => g.strokeIds);
    const ok = JSON.stringify(got) === JSON.stringify(sc.expectedGroups);
    if (ok) exact++;
    rows.push({
      scenario: sc.name,
      expectedCount: sc.expectedGroups.length,
      predictedCount: got.length,
      exactMatch: ok,
      ms: Number(ms.toFixed(3)),
    });
  }
  console.table(rows);
  console.log(`E4 Grouping Exact Match: ${exact}/${scenarios.length} (${((exact / scenarios.length) * 100).toFixed(1)}%)`);
}

main();
