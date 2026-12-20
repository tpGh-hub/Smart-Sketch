/**
 * V11 (E2): Xuất các nét đã làm mượt bằng M3 (ShortStraw + SG) thành JSON
 * để chạy experiment.py (RDP vs Adaptive Cubic Bezier) trên dữ liệu sau làm mượt.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createFixture, CASES } from '../src/lab/fixtures.js';
import { processStroke } from '../src/core/pipeline.js';

const selectedCases = ['corners', 'line', 'jagged', 'curve', 'detail', 'sampling', 'endpoints', 'junction'];
const strokes = [];

for (const name of selectedCases) {
  if (!CASES.some(([c]) => c === name)) continue;
  const fixture = createFixture(name);
  for (const s of fixture.strokes) {
    const res = processStroke(s, 'hybrid');
    const pts = res.output.map(({ x, y }) => ({ x, y }));
    const distinct = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 1e-6);
    if (distinct.length >= 4) {
      strokes.push({
        id: `${name}:${s.id}`,
        points: distinct,
      });
    }
  }
}

await mkdir('results', { recursive: true });
await writeFile('results/m3_smoothed_fixtures.json', JSON.stringify({ version: 1, strokes }, null, 2) + '\n', 'utf8');
console.log(`Exported ${strokes.length} M3-smoothed strokes to results/m3_smoothed_fixtures.json`);
