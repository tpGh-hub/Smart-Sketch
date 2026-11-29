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
      return { type: 'polygon', points: shape.points.map(p => ({ x: p.x + dx, y: p.y + dy })) };
    case 'circle':
      return { type: 'circle', cx: shape.cx + dx, cy: shape.cy + dy, r: shape.r };
    case 'path': {
      const cmds = parseAbsolutePath(shape.d).map(c => ({
        cmd: c.cmd,
        coords: c.coords.map(p => ({ x: p.x + dx, y: p.y + dy })),
      }));
      return { type: 'path', d: serializePath(cmds) };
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
  const mapPoint = p => ({
    x: startBox.width > 1e-6 ? minX + ((p.x - startBox.minX) / oldW) * newW : minX + newW / 2,
    y: startBox.height > 1e-6 ? minY + ((p.y - startBox.minY) / oldH) * newH : minY + newH / 2,
  });

  switch (shape?.type) {
    case 'polygon':
      return { type: 'polygon', points: shape.points.map(mapPoint) };
    case 'circle': {
      const radius = Math.max(minSize / 2, Math.min(newW, newH) / 2);
      return { type: 'circle', cx: minX + newW / 2, cy: minY + newH / 2, r: radius };
    }
    case 'path': {
      const cmds = parseAbsolutePath(shape.d).map(c => ({
        cmd: c.cmd,
        coords: c.coords.map(mapPoint),
      }));
      return { type: 'path', d: serializePath(cmds) };
    }
    case 'object':
      return { type: 'object', label: shape.label, x: minX, y: minY, width: newW, height: newH };
    default:
      throw new Error('Shape không hợp lệ.');
  }
}
