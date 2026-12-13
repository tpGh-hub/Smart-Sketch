import { greedyCloudMatch } from './recognizer.js';

/*
 * Chế độ Công thức: nét viết tay -> ký hiệu (khớp mẫu kiểu $P) -> chuỗi hàm số -> đồ thị.
 * Ba phần độc lập: (1) compileFormula: phân tích chuỗi thành hàm (không dùng eval), (2) plotGraph: đồ thị thành
 * đường path, (3) recognizeFormula: gom nét thành ký hiệu, nhận diện từng ký hiệu và ghép theo vị trí (số mũ ở trên cao).
 */

// ---------- 1. Phân tích công thức ----------

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp,
};
const NAMES = [...Object.keys(FUNCS), 'pi', 'x', 'e'].sort((a, b) => b.length - a.length);
const MAX_LENGTH = 200;

function tokenize(text) {
  const out = [];
  const s = text.replace(/[−–—]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^').toLowerCase();
  for (let i = 0; i < s.length;) {
    if (/\s/.test(s[i])) { i++; continue; } // khoảng trắng chỉ ngăn cách token, không dính hai số lại thành một
    const rest = s.slice(i);
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(rest);
    if (num) {
      if (out.at(-1)?.t === 'num') throw new Error('Hai số đứng liền nhau.');
      out.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue;
    }
    if ('+-*/^()'.includes(s[i])) { out.push({ t: s[i] }); i++; continue; }
    const name = NAMES.find(n => rest.startsWith(n));
    if (!name) throw new Error(`Không hiểu ký hiệu "${s[i]}".`);
    out.push({ t: 'name', v: name }); i += name.length;
  }
  return out;
}

/** Chuỗi như "y = 2x^2 - 3" hoặc "sin x" thành { fn(x), expr }; ném lỗi tiếng Việt nếu sai cú pháp. */
export function compileFormula(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Chưa có công thức.');
  if (text.length > MAX_LENGTH) throw new Error(`Công thức dài quá ${MAX_LENGTH} ký tự.`);
  const expr = text.replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/i, '').trim();
  const tokens = tokenize(expr);
  let pos = 0;
  const peek = () => tokens[pos]?.t;
  const eat = t => { if (peek() !== t) throw new Error(t === ')' ? 'Thiếu dấu ).' : `Thiếu ${t}.`); pos++; };
  const startsAtom = () => ['num', 'name', '('].includes(peek());

  function sum() {
    let f = product();
    while (peek() === '+' || peek() === '-') {
      const minus = tokens[pos++].t === '-', a = f, b = product();
      f = minus ? x => a(x) - b(x) : x => a(x) + b(x);
    }
    return f;
  }
  function product() {
    let f = unary();
    for (;;) {
      if (peek() === '*' || peek() === '/') {
        const div = tokens[pos++].t === '/', a = f, b = unary();
        f = div ? x => a(x) / b(x) : x => a(x) * b(x);
      } else if (startsAtom()) { // nhân ngầm: 2x, x(x+1)
        const a = f, b = power();
        f = x => a(x) * b(x);
      } else return f;
    }
  }
  function unary() {
    if (peek() === '-') { pos++; const a = unary(); return x => -a(x); }
    if (peek() === '+') { pos++; return unary(); }
    return power();
  }
  function power() {
    const base = atom();
    if (peek() !== '^') return base;
    pos++;
    const e = unary();
    return x => Math.pow(base(x), e(x));
  }
  function atom() {
    const tok = tokens[pos++];
    if (!tok) throw new Error('Công thức chưa đủ.');
    if (tok.t === 'num') return () => tok.v;
    if (tok.t === '(') { const f = sum(); eat(')'); return f; }
    if (tok.t === 'name') {
      if (tok.v === 'x') return x => x;
      if (tok.v === 'pi') return () => Math.PI;
      if (tok.v === 'e') return () => Math.E;
      const g = FUNCS[tok.v];
      const arg = peek() === '(' ? (pos++, (() => { const f = sum(); eat(')'); return f; })()) : power();
      return x => g(arg(x));
    }
    throw new Error(`Không mong đợi "${tok.t}".`);
  }

  const fn = sum();
  if (pos < tokens.length) throw new Error(`Thừa ký hiệu "${tokens[pos].t === 'name' ? tokens[pos].v : tokens[pos].t === 'num' ? tokens[pos].v : tokens[pos].t}".`);
  return { fn, expr };
}

// ---------- 2. Đồ thị ----------

const num1 = v => String(Number(v.toFixed(1)));

/** Bước chia trục dễ đọc (1, 2, 5 nhân lũy thừa 10) cho khoảng `span` với khoảng 8 vạch. */
function niceStep(span) {
  const raw = span / 8, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

/**
 * Đồ thị của fn trên [xmin, xmax] vẽ vào khung box = { x, y, width, height } (điểm ảnh, y hướng xuống).
 * Trả { graphD, axesD, ymin, ymax }: hai chuỗi lệnh path M/L; chỗ hàm không xác định, nhảy vọt (tiệm cận) hoặc
 * vượt khung thì ngắt nét. Miền y lấy từ các phân vị 2%–98% của giá trị hữu hạn, luôn gồm 0.
 */
export function plotGraph(fn, box, { xmin = -10, xmax = 10, samples = 600 } = {}) {
  if (!(xmax > xmin)) throw new Error('Khoảng x không hợp lệ.');
  const xs = Array.from({ length: samples + 1 }, (_, i) => xmin + (xmax - xmin) * i / samples);
  const ys = xs.map(x => { const y = fn(x); return Number.isFinite(y) ? y : NaN; });
  const finite = ys.filter(Number.isFinite).sort((a, b) => a - b);
  if (!finite.length) throw new Error('Hàm không có giá trị thực trên khoảng đã chọn.');
  let lo = Math.min(finite[Math.floor(0.02 * (finite.length - 1))], 0);
  let hi = Math.max(finite[Math.ceil(0.98 * (finite.length - 1))], 0);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = 0.08 * (hi - lo);
  const ymin = lo - pad, ymax = hi + pad;
  const px = x => box.x + (x - xmin) / (xmax - xmin) * box.width;
  const py = y => box.y + (ymax - y) / (ymax - ymin) * box.height;

  let graphD = '', pen = false, prevY = 0;
  xs.forEach((x, i) => {
    const y = ys[i], inside = Number.isFinite(y) && y >= ymin && y <= ymax;
    const jump = pen && inside && Math.abs(py(y) - py(prevY)) > 0.6 * box.height;
    if (!inside || jump) pen = false;
    if (!inside) return;
    graphD += `${pen ? 'L' : 'M'} ${num1(px(x))} ${num1(py(y))} `;
    pen = true; prevY = y;
  });

  const xAxisY = py(0), yAxisX = px(0), tick = 4;
  let axesD = `M ${num1(box.x)} ${num1(xAxisY)} L ${num1(box.x + box.width)} ${num1(xAxisY)} M ${num1(yAxisX)} ${num1(box.y)} L ${num1(yAxisX)} ${num1(box.y + box.height)}`;
  const sx = niceStep(xmax - xmin), sy = niceStep(ymax - ymin);
  for (let v = Math.ceil(xmin / sx) * sx; v <= xmax; v += sx) if (Math.abs(v) > 1e-9) axesD += ` M ${num1(px(v))} ${num1(xAxisY - tick)} L ${num1(px(v))} ${num1(xAxisY + tick)}`;
  for (let v = Math.ceil(ymin / sy) * sy; v <= ymax; v += sy) if (Math.abs(v) > 1e-9) axesD += ` M ${num1(yAxisX - tick)} ${num1(py(v))} L ${num1(yAxisX + tick)} ${num1(py(v))}`;
  const ticks = (lo, hi, step, map) => { const t = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) if (Math.abs(v) > 1e-9) t.push({ v: Number(v.toFixed(10)), at: map(v) }); return t; };
  return { graphD: graphD.trim(), axesD, ymin, ymax, xTicks: ticks(xmin, xmax, sx, px), yTicks: ticks(ymin, ymax, sy, py), origin: { x: yAxisX, y: xAxisY } };
}

// ---------- 3. Nhận diện công thức viết tay ----------

const arc = (cx, cy, rx, ry, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
  return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
});

// Mẫu ký hiệu dựng tay (hộp 0..100, y hướng xuống); mỗi ký hiệu có vài kiểu viết (một nét, nhiều nét, nét thẳng, nét cong).
// shortcut: mẫu dựng tay, chưa đo trên chữ viết thật; nhận sai thì sửa trong ô công thức, nâng cấp bằng cách thu mẫu viết tay.
const SYMBOLS = {
  0: [[arc(50, 50, 28, 48, -90, 270, 24)], [arc(50, 50, 20, 48, -90, 270, 24)]],
  1: [[[[50, 5], [50, 95]]], [[[30, 28], [52, 5], [52, 95]]], [[[30, 28], [52, 5], [52, 95]], [[28, 95], [76, 95]]]],
  2: [[[...arc(50, 30, 32, 25, 180, 380), [15, 95], [88, 95]]], [[[18, 10], [82, 10], [18, 90], [86, 90]]], [[...arc(50, 30, 32, 25, 180, 380), [20, 90]]]],
  3: [[[...arc(45, 27, 32, 22, -150, 90), ...arc(45, 72, 36, 25, -90, 150)]], [[[18, 8], [78, 8], [45, 45], [80, 68], [48, 95], [14, 84]]]],
  4: [[[[68, 5], [10, 66], [92, 66]], [[70, 28], [70, 96]]], [[[22, 5], [15, 62], [85, 62]], [[70, 5], [70, 96]]], [[[68, 5], [10, 66], [92, 66]]]],
  5: [[[[78, 5], [28, 5], [22, 46], ...arc(48, 68, 34, 28, -150, 140, 14)]], [[[75, 5], [30, 5], [28, 50], [60, 45], [80, 68], [55, 95], [20, 85]]], [[[78, 5], [28, 5], [22, 46]], [[22, 46], [60, 40], [82, 68], [50, 95], [16, 84]]]],
  6: [[[[68, 5], [38, 28], [21, 62], ...arc(50, 70, 29, 28, 180, 540, 20)]], [[[65, 5], [30, 50], [25, 75], [50, 95], [75, 75], [50, 50], [27, 70]]]],
  7: [[[[10, 6], [90, 6], [40, 96]]], [[[10, 6], [90, 6], [40, 96]], [[30, 52], [70, 52]]]],
  8: [[[...arc(50, 27, 22, 22, 90, 450, 16), ...arc(50, 72, 26, 26, -90, 270, 18)]], [arc(50, 27, 22, 22, -90, 270, 16), arc(50, 72, 26, 26, -90, 270, 18)]],
  9: [[[...arc(50, 30, 27, 25, 0, 360, 18), [77, 30], [72, 60], [45, 96]]], [[[75, 25], [50, 5], [25, 25], [50, 50], [75, 25], [72, 95]]]],
  x: [[[[12, 15], [88, 95]], [[88, 15], [12, 95]]], [[[12, 15], [88, 95], [88, 15], [12, 95]]]],
  y: [[[[12, 10], [50, 65]], [[88, 10], [50, 65], [30, 110]]], [[[10, 10], [50, 70], [90, 10]], [[50, 70], [30, 110]]]],
  '+': [[[[10, 50], [90, 50]], [[50, 10], [50, 90]]]],
  '-': [[[[5, 50], [95, 50]]]],
  '=': [[[[8, 35], [92, 35]], [[8, 65], [92, 65]]], [[[8, 40], [92, 40]], [[8, 60], [92, 60]]], [[[10, 45], [90, 45]], [[10, 55], [90, 55]]]],
  '(': [[[[65, 0], [40, 20], [28, 50], [40, 80], [65, 100]]]],
  ')': [[[[35, 0], [60, 20], [72, 50], [60, 80], [35, 100]]]],
  '/': [[[[75, 0], [25, 100]]]],
};
const CLOUD = 32;
const LAMBDA = 0.6; // phạt mỗi ký hiệu khi chia nét: chia vụn (hai nét của dấu + thành - và 1) phải rẻ hơn rõ rệt mới được chọn
const MAX_CHUNK = 3; // số nét tối đa của một ký hiệu

const lengthOf = pts => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

function resamplePath(pts, k) {
  const L = lengthOf(pts);
  if (L < 1e-9 || k < 2) return Array.from({ length: k }, () => ({ x: pts[0].x, y: pts[0].y }));
  const step = L / (k - 1), out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0, i = 1, a = pts[0];
  while (out.length < k - 1 && i < pts.length) {
    const b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + d >= step) { const r = (step - acc) / d; a = { x: a.x + r * (b.x - a.x), y: a.y + r * (b.y - a.y) }; out.push(a); acc = 0; } else { acc += d; a = b; i++; }
  }
  while (out.length < k) out.push({ x: pts.at(-1).x, y: pts.at(-1).y });
  return out;
}

/** Đám 32 điểm của một ký hiệu nhiều nét: mỗi nét lấy mẫu riêng (không nối các nét), rồi co về hộp đơn vị và dời tâm về 0. */
function cloudOf(strokes) {
  const list = strokes.filter(s => s.length);
  const lens = list.map(lengthOf), total = lens.reduce((a, b) => a + b, 0) || 1;
  const counts = lens.map(l => Math.max(2, Math.round(CLOUD * l / total)));
  // Tổng điểm phải đúng 32: phần thừa hoặc thiếu do làm tròn dồn vào nét dài nhất (không nối các nét bằng đoạn nhấc bút).
  const longest = lens.indexOf(Math.max(...lens));
  counts[longest] = Math.max(2, counts[longest] + CLOUD - counts.reduce((a, b) => a + b, 0));
  let pts = list.flatMap((s, i) => resamplePath(s, counts[i]));
  if (pts.length > CLOUD) pts = Array.from({ length: CLOUD }, (_, i) => pts[Math.floor(i * pts.length / CLOUD)]); // shortcut: quá 16 nét thì bỏ bớt điểm đều đặn, hiếm với một ký hiệu
  while (pts.length < CLOUD) pts.push(pts.at(-1));
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), minY = Math.min(...ys), size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 1e-6);
  const u = pts.map(p => ({ x: (p.x - minX) / size, y: (p.y - minY) / size }));
  const cx = u.reduce((s, p) => s + p.x, 0) / u.length, cy = u.reduce((s, p) => s + p.y, 0) / u.length;
  return u.map(p => ({ x: p.x - cx, y: p.y - cy }));
}

const TEMPLATES = Object.entries(SYMBOLS).flatMap(([label, variants]) => variants.map(v => ({ label, cloud: cloudOf(v.map(s => s.map(([x, y]) => ({ x, y })))) })));

/** Ba ký hiệu gần nhất (mỗi nhãn một lần, khoảng cách tăng dần) cho một nhóm nét (mảng các nét, mỗi nét là mảng {x, y}). */
export function rankSymbol(strokes) {
  const cloud = cloudOf(strokes), best = new Map();
  for (const t of TEMPLATES) { const d = greedyCloudMatch(cloud, t.cloud); if (!(best.get(t.label) <= d)) best.set(t.label, d); }
  return [...best.entries()].sort((a, b) => a[1] - b[1]).slice(0, 3).map(([label, distance]) => ({ label, distance }));
}

export function recognizeSymbol(strokes) {
  const r = rankSymbol(strokes);
  return { label: r[0].label, distance: r[0].distance, alts: r.slice(1).map(c => c.label) };
}

const boxOf = strokes => {
  // Vòng lặp thay cho Math.min(...mảng): nét hàng chục nghìn điểm làm tràn ngăn xếp.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of strokes) for (const p of s) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};

/** Hai nét có thể thuộc cùng một ký hiệu: hộp bao của chúng chạm hoặc cách nhau dưới 25% cỡ chữ cả ngang lẫn dọc, và tâm ngang không lệch quá một cỡ chữ. */
function linked(a, b, ref) {
  const gapX = Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1)), gapY = Math.max(0, Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));
  return gapX <= 0.25 * ref && gapY <= 0.5 * ref && Math.abs(a.cx - b.cx) <= ref;
}

const connected = (boxes, ref) => {
  const seen = new Set([0]), stack = [0];
  while (stack.length) { const i = stack.pop(); boxes.forEach((b, j) => { if (!seen.has(j) && linked(boxes[i], b, ref)) { seen.add(j); stack.push(j); } }); }
  return seen.size === boxes.length;
};

/** Ghép ký hiệu theo vị trí: ký hiệu nằm cao hơn ký hiệu nền (tâm lệch lên trên quá 35% cỡ chữ) là số mũ, ghép thành ^(...). */
function layoutText(symbols, ref) {
  let text = '', base = null, inExp = false;
  for (const s of symbols) {
    const raised = base && s.box.cy < base.box.cy - (inExp ? 0.2 : 0.35) * ref;
    if (raised && !inExp) { text += '^('; inExp = true; } else if (!raised && inExp) { text += ')'; inExp = false; }
    text += s.label;
    if (!inExp) base = s;
  }
  if (inExp) text += ')';
  return text.replace(/\^\((.)\)/g, '^$1');
}

const compiles = text => { try { compileFormula(text); return true; } catch { return false; } };

/**
 * Nhận diện cả công thức một lượt (gọi khi người viết đã dừng tay). strokes: mảng các nét, mỗi nét là mảng {x, y}.
 * 1) Sắp các nét từ trái sang phải, rồi quy hoạch động chia chúng thành các ký hiệu (mỗi ký hiệu 1 đến 3 nét liên quan nhau)
 *    sao cho tổng khoảng cách tới mẫu cộng phạt mỗi ký hiệu là nhỏ nhất; nhờ vậy dấu =, +, x, y, 4, 5 ghép đúng nét.
 * 2) Với ba ứng viên mỗi ký hiệu, tìm tổ hợp ít lệch nhất mà cả chuỗi là công thức hợp lệ (vd y chỉ đứng đầu, không có ký hiệu thừa).
 * Trả { text, symbols: [{ label, box, alts }], valid }; valid=false nghĩa là không tổ hợp nào hợp lệ, text là kết quả tốt nhất theo mẫu.
 */
export function recognizeFormula(strokes) {
  const items = strokes.map(s => s.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))).filter(s => s.length).map(pts => ({ pts, box: boxOf([pts]) })).sort((a, b) => a.box.cx - b.box.cx || a.box.cy - b.box.cy);
  if (!items.length) return { text: '', symbols: [], valid: false };
  const heights = items.map(i => i.box.h).sort((a, b) => a - b);
  const ref = heights[Math.floor(0.75 * (heights.length - 1))] || 1; // cỡ chữ: phân vị 75% chiều cao nét
  const n = items.length, cache = new Map();
  const chunk = (i, j) => {
    const key = i * 1000 + j;
    if (cache.has(key)) return cache.get(key);
    const part = items.slice(i, j);
    let res = null;
    if (j - i === 1 || connected(part.map(p => p.box), ref)) {
      const box = boxOf(part.map(p => p.pts));
      const candidates = j - i === 1 && box.w < 0.2 * ref && box.h < 0.2 * ref ? [{ label: '.', distance: 0.3 }] : rankSymbol(part.map(p => p.pts));
      res = { candidates, box, cost: candidates[0].distance + LAMBDA };
    }
    cache.set(key, res);
    return res;
  };
  const best = Array(n + 1).fill(Infinity), from = Array(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) for (let L = 1; L <= Math.min(MAX_CHUNK, j); L++) {
    const c = chunk(j - L, j);
    if (c && best[j - L] + c.cost < best[j]) { best[j] = best[j - L] + c.cost; from[j] = L; }
  }
  for (let j = 1; j <= n; j++) if (!from[j]) from[j] = 1; // chi phí không hữu hạn (dữ liệu hỏng): coi mỗi nét là một ký hiệu để vòng lặp lùi luôn kết thúc
  const symbols = [];
  for (let j = n; j > 0; j -= from[j]) symbols.unshift(chunk(j - from[j], j));

  // Tìm tổ hợp ít lệch nhất (cộng dồn chênh khoảng cách so với ứng viên đầu) mà chuỗi hợp lệ, tối đa 400 thử.
  const textOf = idx => layoutText(symbols.map((s, k) => ({ label: s.candidates[idx[k]].label, box: s.box })), ref);
  const frontier = [{ idx: symbols.map(() => 0), delta: 0 }], seen = new Set([symbols.map(() => 0).join()]);
  for (let tries = 0; frontier.length && tries < 400; tries++) {
    frontier.sort((a, b) => a.delta - b.delta);
    const { idx, delta } = frontier.shift(), text = textOf(idx);
    if (compiles(text)) return { text, symbols: symbols.map((s, k) => ({ label: s.candidates[idx[k]].label, box: s.box, alts: s.candidates.filter((_, m) => m !== idx[k]).map(c => c.label) })), valid: true };
    idx.forEach((v, k) => {
      if (v + 1 >= symbols[k].candidates.length) return;
      const next = idx.slice(); next[k] = v + 1;
      if (!seen.has(next.join())) { seen.add(next.join()); frontier.push({ idx: next, delta: delta + symbols[k].candidates[v + 1].distance - symbols[k].candidates[v].distance }); }
    });
  }
  const zero = symbols.map(() => 0);
  return { text: textOf(zero), symbols: symbols.map(s => ({ label: s.candidates[0].label, box: s.box, alts: s.candidates.slice(1).map(c => c.label) })), valid: false };
}
