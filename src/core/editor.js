import { distance, segmentDistance } from './geometry.js';

/**
 * Parse absolute SVG path commands (M, L, C) into structured tokens.
 * Contracts A6 guarantees path.d uses only absolute M, L, C commands.
 */
export function parseAbsolutePath(d) {
  const tokens = d.trim().match(/[MLC]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi);
  if (!tokens) return [];
  const commands = [];
  let i = 0;
  let currentCmd = null;
  while (i < tokens.length) {
    if (/^[MLC]$/i.test(tokens[i])) {
      currentCmd = tokens[i].toUpperCase();
      i++;
    }
    if (currentCmd === 'M' || currentCmd === 'L') {
      const x = Number(tokens[i++]), y = Number(tokens[i++]);
      if (Number.isFinite(x) && Number.isFinite(y)) commands.push({ cmd: currentCmd, coords: [{ x, y }] });
    } else if (currentCmd === 'C') {
      const x1 = Number(tokens[i++]), y1 = Number(tokens[i++]);
      const x2 = Number(tokens[i++]), y2 = Number(tokens[i++]);
      const x = Number(tokens[i++]), y = Number(tokens[i++]);
      if ([x1, y1, x2, y2, x, y].every(Number.isFinite)) {
        commands.push({ cmd: 'C', coords: [{ x: x1, y: y1 }, { x: x2, y: y2 }, { x, y }] });
      }
    } else {
      i++;
    }
  }
  return commands;
}

export function serializePath(commands) {
  return commands
    .map(c => `${c.cmd} ${c.coords.map(p => `${Number(p.x.toFixed(3))} ${Number(p.y.toFixed(3))}`).join(' ')}`)
    .join(' ');
}

export function shapeBbox(shape) {
  switch (shape?.type) {
    case 'polygon': {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of shape.points) {
        minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
      }
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }
    case 'circle':
      return {
        minX: shape.cx - shape.r,
        minY: shape.cy - shape.r,
        maxX: shape.cx + shape.r,
        maxY: shape.cy + shape.r,
        width: shape.r * 2,
        height: shape.r * 2,
      };
    case 'path': {
      const cmds = parseAbsolutePath(shape.d);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const c of cmds) {
        for (const p of c.coords) {
          minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        }
      }
      if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }
    case 'object':
      return {
        minX: shape.x,
        minY: shape.y,
        maxX: shape.x + shape.width,
        maxY: shape.y + shape.height,
        width: shape.width,
        height: shape.height,
      };
    default:
      throw new Error('Shape không hợp lệ.');
  }
}

export function resizeHandles(shape) {
  const b = shapeBbox(shape);
  const mx = (b.minX + b.maxX) / 2;
  const my = (b.minY + b.maxY) / 2;
  return [
    { id: 'nw', x: b.minX, y: b.minY },
    { id: 'n', x: mx, y: b.minY },
    { id: 'ne', x: b.maxX, y: b.minY },
    { id: 'e', x: b.maxX, y: my },
    { id: 'se', x: b.maxX, y: b.maxY },
    { id: 's', x: mx, y: b.maxY },
    { id: 'sw', x: b.minX, y: b.maxY },
    { id: 'w', x: b.minX, y: my },
  ];
}

export function hitTestHandle(shape, pt, tolerance = 9) {
  for (const h of resizeHandles(shape)) {
    if (distance(pt, h) <= tolerance) return h.id;
  }
  return null;
}

/** Chèn điểm để hai điểm liền nhau cách nhau không quá `step` (để cục tẩy cắt được giữa một đoạn dài). */
function densify(points, step) {
  const out = [];
  points.forEach((p, i) => {
    out.push(p);
    const q = points[i + 1];
    if (!q) return;
    const n = Math.ceil(distance(p, q) / step);
    for (let k = 1; k < n; k++) {
      const u = k / n;
      out.push({ ...p, x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, ...(p.t !== undefined && q.t !== undefined ? { t: p.t + (q.t - p.t) * u } : {}) });
    }
  });
  return out;
}

/**
 * Cục tẩy: bỏ các phần của chuỗi điểm nằm trong bán kính r quanh pt.
 * Trả về null nếu không chạm; ngược lại là các mảnh còn lại (mỗi mảnh từ 2 điểm), có thể là mảng rỗng.
 */
export function eraseFromPolyline(points, pt, r) {
  const pts = densify(points, r / 2);
  const dead = pts.map(p => distance(pt, p) <= r);
  if (!dead.some(Boolean)) return null;
  const pieces = [];
  let cur = [];
  pts.forEach((p, i) => {
    if (!dead[i]) cur.push(p);
    if (dead[i] || i === pts.length - 1) { if (cur.length > 1) pieces.push(cur); cur = []; }
  });
  // Đường khép kín (điểm đầu trùng điểm cuối, như đa giác hay hình tròn) mà đầu và cuối còn sống: hai mảnh ở hai đầu là một, nối lại.
  // Chỉ nối khi mảnh đầu thật sự bắt đầu ở điểm đầu và mảnh cuối kết thúc ở điểm cuối (mảnh 1 điểm ở hai đầu bị bỏ nên phải so tham chiếu).
  if (pieces.length > 1 && !dead[0] && !dead.at(-1) && distance(pts[0], pts.at(-1)) < 1e-9 && pieces[0][0] === pts[0] && pieces.at(-1).at(-1) === pts.at(-1)) {
    const head = pieces.shift(), tail = pieces.pop();
    const merged = [...tail, ...head.slice(1)];
    // Mốc thời gian phải tăng dần (processStroke từ chối t giảm): đánh lại theo nhịp của mảnh cuối.
    if (merged.every(p => Number.isFinite(p.t))) {
      const t0 = tail[0].t, dt = (tail.at(-1).t - t0) / Math.max(1, tail.length - 1) || 1;
      pieces.push(merged.map((p, i) => ({ ...p, t: t0 + i * dt })));
    } else pieces.push(merged);
  }
  return pieces;
}

/** Hình sạch dạng đường (đa giác, hình tròn, path) thành các chuỗi điểm để tẩy; vật thể (ảnh) thì không tẩy từng phần được. */
export function shapeToPolylines(shape) {
  if (shape?.type === 'polygon') return [[...shape.points, shape.points[0]]];
  if (shape?.type === 'circle') return [Array.from({ length: 73 }, (_, i) => ({ x: shape.cx + shape.r * Math.cos(i * Math.PI / 36), y: shape.cy + shape.r * Math.sin(i * Math.PI / 36) }))];
  if (shape?.type !== 'path') return null;
  const lines = [];
  for (const c of parseAbsolutePath(shape.d)) {
    const end = c.coords.at(-1);
    if (c.cmd === 'M') lines.push([end]);
    else if (c.cmd === 'L') lines.at(-1)?.push(end);
    else if (c.cmd === 'C') {
      const cur = lines.at(-1);
      const a = cur?.at(-1);
      if (!a) continue;
      const [c1, c2] = c.coords;
      for (let s = 1; s <= 12; s++) {
        const t = s / 12, u = 1 - t;
        cur.push({ x: u ** 3 * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * end.x, y: u ** 3 * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * end.y });
      }
    }
  }
  return lines.filter(l => l.length > 1);
}

export function hitTestShape(shape, pt, tolerance = 10) {
  if (!shape) return false;
  if (shape.type === 'circle') {
    return distance(pt, { x: shape.cx, y: shape.cy }) <= shape.r + tolerance;
  }
  if (shape.type === 'object') {
    return pt.x >= shape.x - tolerance && pt.x <= shape.x + shape.width + tolerance
      && pt.y >= shape.y - tolerance && pt.y <= shape.y + shape.height + tolerance;
  }
  if (shape.type === 'polygon') {
    const pts = shape.points;
    for (let i = 0; i < pts.length; i++) {
      if (segmentDistance(pt, pts[i], pts[(i + 1) % pts.length]) <= tolerance) return true;
    }
    const b = shapeBbox(shape);
    return pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY;
  }
  if (shape.type === 'path') {
    const cmds = parseAbsolutePath(shape.d);
    let prev = null;
    for (const c of cmds) {
      const end = c.coords.at(-1);
      if (c.cmd !== 'M' && prev) {
        if (c.cmd === 'L' && segmentDistance(pt, prev, end) <= tolerance) return true;
        if (c.cmd === 'C') {
          for (let step = 1; step <= 12; step++) {
            const t = step / 12, u = 1 - t;
            const [c1, c2] = c.coords;
            const q = {
              x: u ** 3 * prev.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * end.x,
              y: u ** 3 * prev.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * end.y,
            };
            const tp = (step - 1) / 12, up = 1 - tp;
            const p0 = {
              x: up ** 3 * prev.x + 3 * up * up * tp * c1.x + 3 * up * tp * tp * c2.x + tp ** 3 * end.x,
              y: up ** 3 * prev.y + 3 * up * up * tp * c1.y + 3 * up * tp * tp * c2.y + tp ** 3 * end.y,
            };
            if (segmentDistance(pt, p0, q) <= tolerance) return true;
          }
        }
      }
      prev = end;
    }
    return false;
  }
  return false;
}

/**
 * V13 · Kéo thả: tịnh tiến hình sạch theo (dx, dy).
 */
export function translateShape(shape, dx, dy) {
  switch (shape?.type) {
    case 'polygon':
      return { ...shape, points: shape.points.map(p => ({ x: p.x + dx, y: p.y + dy })) };
    case 'circle':
      return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy };
    case 'path': {
      const cmds = parseAbsolutePath(shape.d).map(c => ({
        cmd: c.cmd,
        coords: c.coords.map(p => ({ x: p.x + dx, y: p.y + dy })),
      }));
      return { ...shape, d: serializePath(cmds) };
    }
    case 'object':
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    default:
      throw new Error('Shape không hợp lệ.');
  }
}

/**
 * V13 · Co giãn: tính khung mới từ startBox + handleId + (dx, dy) và biến đổi trực tiếp tham số shape.
 */
export function resizeShape(shape, handleId, startBox, dx, dy, minSize = 12) {
  let { minX, minY, maxX, maxY } = startBox;
  if (handleId.includes('w')) minX = Math.min(maxX - minSize, minX + dx);
  if (handleId.includes('e')) maxX = Math.max(minX + minSize, maxX + dx);
  if (handleId.includes('n')) minY = Math.min(maxY - minSize, minY + dy);
  if (handleId.includes('s')) maxY = Math.max(minY + minSize, maxY + dy);

  const oldW = Math.max(startBox.width, 1e-6);
  const oldH = Math.max(startBox.height, 1e-6);
  const newW = Math.max(minSize, maxX - minX);
  const newH = Math.max(minSize, maxY - minY);
  // Khung bao suy biến (đoạn nằm ngang hoặc dọc): chiều bằng 0 chỉ đổi khi người dùng kéo đúng chiều đó, không thì giữ nguyên tọa độ.
  const mapPoint = p => ({
    x: startBox.width > 1e-6 ? minX + ((p.x - startBox.minX) / oldW) * newW : (/[we]/.test(handleId) ? minX + newW / 2 : p.x),
    y: startBox.height > 1e-6 ? minY + ((p.y - startBox.minY) / oldH) * newH : (/[ns]/.test(handleId) ? minY + newH / 2 : p.y),
  });

  switch (shape?.type) {
    case 'polygon':
      return { ...shape, points: shape.points.map(mapPoint) };
    case 'circle': {
      // Tay nắm cạnh (n, s hoặc e, w) đổi đường kính theo đúng chiều được kéo; tay nắm góc giữ hình tròn trong khung.
      const radius = Math.max(minSize / 2, (/^[ns]$/.test(handleId) ? newH : /^[we]$/.test(handleId) ? newW : Math.min(newW, newH)) / 2);
      return { ...shape, cx: minX + newW / 2, cy: minY + newH / 2, r: radius };
    }
    case 'path': {
      const cmds = parseAbsolutePath(shape.d).map(c => ({
        cmd: c.cmd,
        coords: c.coords.map(mapPoint),
      }));
      return { ...shape, d: serializePath(cmds) };
    }
    case 'object':
      return { ...shape, x: minX, y: minY, width: newW, height: newH };
    default:
      throw new Error('Shape không hợp lệ.');
  }
}
