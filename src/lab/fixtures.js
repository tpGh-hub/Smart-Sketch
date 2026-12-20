const point = (x, y, t = 0) => ({ x, y, t });

function random(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

function polyline(vertices, steps = 45) {
  const points = [], labels = [];
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1], b = vertices[i];
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) points.push(point(a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps, points.length * 8));
    if (i < vertices.length - 1) labels.push(points.length - 1);
  }
  return { points, labels };
}

function noisy(reference, seed = 14, noise = 1.6) {
  const rng = random(seed);
  return reference.map((p, i) => i === 0 || i === reference.length - 1 ? { ...p } : { ...p, x: p.x + (rng() - 0.5) * noise * 2, y: p.y + (rng() - 0.5) * noise * 2 });
}

export const CASES = Object.freeze([
  ['corners', 'Góc nhọn / vuông / tù', 'Corner preservation · góc gần đầu nét và nhiều thang góc.'],
  ['line', 'Đường thẳng có jitter', 'Baseline · có ground truth, nhiễu xác định bằng seed.'],
  ['jagged', 'Răng cưa · thẳng & cong', 'Răng cưa synthetic biên độ 1.5 / 3.5 px trên đường thẳng và đường cong; có GT để kiểm chứng.'],
  ['curve', 'S-curve trơn', 'False corners · ShortStraw không được thiết kế cho mọi đường cong.'],
  ['detail', 'Sóng & móc nhỏ', 'Detail / intent · có chi tiết chủ ý, không phải tất cả biến thiên là nhiễu.'],
  ['sampling', 'Lấy mẫu không đều', 'Hai nét cùng hình học sạch: lịch đều và dày ở đầu, cùng endpoints.'],
  ['outlier', 'Spike & khoảng trống', 'Outlier · chỉ flag; mặc định giữ nguyên raw.'],
  ['endpoints', 'Tap, duplicate & nét ngắn', 'Endpoint · nét 0/1/2 điểm, toàn trùng và vòng kín.'],
  ['junction', 'Junction nhiều nét', 'Multi-stroke · T-junction có anchor thủ công để so ablation.'],
  ['stress', 'Stress · 10.000 điểm', 'Runtime · workload lớn, đo trong worker, không hứa đạt SLA.']
]);

export function createFixture(name) {
  if (!CASES.some(c => c[0] === name)) throw new Error('Fixture không tồn tại.');
  const sketch = { version: 1, canvas: { width: 1000, height: 600 }, title: CASES.find(c => c[0] === name)[1], challenge: name, strokes: [], junctions: [] };
  const add = (reference, { labels = [], noise = 0, detail, anchors = [] } = {}) => {
    const s = { id: `fixture-${name}-${sketch.strokes.length}`, points: noisy(reference, 14 + sketch.strokes.length, noise),
      reference, cornerLabels: labels, outlierLabels: [], anchors };
    if (detail) s.detail = detail;
    sketch.strokes.push(s); return s;
  };
  if (name === 'line') add(polyline([[100, 310], [900, 310]], 240).points, { noise: 2.2 });
  if (name === 'jagged') {
    for (const [row, amplitude] of [1.5, 3.5, 3.5].entries()) {
      const reference = Array.from({ length: 401 }, (_, i) => point(100 + i * 2,
        140 + row * 150 + (row === 2 ? 45 * Math.sin(i / 400 * 2 * Math.PI) : 0), i * 8));
      const s = add(reference);
      s.points = reference.map((p, i) => ({ ...p, y: p.y + (i && i < 400 ? (i % 2 ? amplitude : -amplitude) : 0) }));
    }
  }
  if (name === 'corners') {
    const p = polyline([[120, 150], [120, 440], [450, 440], [580, 160], [760, 440], [900, 350]]);
    add(p.points, { labels: p.labels, noise: 0.7 });
  }
  if (name === 'curve' || name === 'detail') {
    const points = Array.from({ length: 301 }, (_, i) => {
      const u = i / 300;
      return point(100 + 800 * u, 300 + (name === 'curve' ? 135 * Math.sin(u * Math.PI * 2) : 8 * Math.sin(u * Math.PI * 32)), i * 8);
    });
    add(points, { noise: name === 'curve' ? 0.6 : 0.3, detail: name === 'detail' ? 'wave' : undefined });
    if (name === 'detail') { const p = polyline([[150, 450], [350, 450], [350, 436], [360, 436], [360, 450]], 20); add(p.points, { labels: p.labels }); }
  }
  if (name === 'sampling') {
    for (const power of [1, 3]) {
      add(Array.from({ length: 151 }, (_, i) => {
        const u = (i / 150) ** power;
        return point(100 + 800 * u, 300 + 100 * Math.sin(u * Math.PI * 2), i * 8);
      }));
    }
  }
  if (name === 'outlier') {
    const s = add(polyline([[100, 220], [900, 220]], 200).points);
    s.points[100].y -= 130; s.outlierLabels = [100];
    const gap = polyline([[100, 430], [900, 430]], 200).points.filter((_, i) => i < 70 || i > 120);
    add(gap);
  }
  if (name === 'endpoints') {
    add([]); add([point(200, 160)]); add([point(350, 160), point(353, 162, 8)]);
    add(Array.from({ length: 5 }, (_, i) => point(500, 160, i * 8)));
    const closed = Array.from({ length: 121 }, (_, i) => point(500 + 100 * Math.cos(i / 120 * Math.PI * 2), 390 + 100 * Math.sin(i / 120 * Math.PI * 2), i * 8));
    closed[120] = { ...closed[0], t: 960 }; add(closed);
  }
  if (name === 'junction') {
    const top = polyline([[120, 220], [500, 220], [880, 220]], 70);
    add(top.points, { anchors: [70], noise: 0.8 });
    sketch.strokes[0].points[70] = { ...top.points[70] };
    add(polyline([[500, 220], [500, 500]], 70).points, { noise: 0.8 });
    sketch.junctions = [[[0, 70], [1, 0]]];
  }
  if (name === 'stress') add(Array.from({ length: 10000 }, (_, i) => point(80 + i / 9999 * 840, 300 + 120 * Math.sin(i / 9999 * 20) + 0.6 * Math.sin(i * 2), i)));
  return sketch;
}
