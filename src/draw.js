import { processStroke } from './pipeline.js';
import { groupStrokes, recognize, fitShape, shapeToSvg, strokeCorners } from './contracts.js';
import { getDefaultTemplates, setRecognizerTemplates, selectTemplatesPerClass } from './recognizer.js';
import { exportDrawingToSvg, recolorObjectSvg } from './fit.js';
import { bezierPath } from './bezier.js';
import { beautifyShape } from './beautify.js';
import { strokeWidths } from './ink.js';
import { shapeBbox, resizeHandles, hitTestHandle, hitTestShape, translateShape, resizeShape, parseAbsolutePath, eraseFromPolyline, shapeToPolylines } from './editor.js';
import { fillCoordinates, CANVAS_COLORS } from './view.js';
import { serializeDrawing, parseDrawing } from './session.js';

const LABEL_VI = {
  circle: 'Hình tròn',
  triangle: 'Tam giác',
  square: 'Hình vuông / chữ nhật',
  diamond: 'Hình thoi',
  hexagon: 'Lục giác',
  octagon: 'Bát giác',
  line: 'Đoạn thẳng',
  zigzag: 'Zíc zắc',
  star: 'Ngôi sao',
  house: 'Ngôi nhà',
  cat: 'Con mèo',
  tree: 'Cái cây',
  fish: 'Con cá',
  crown: 'Vương miện',
  sun: 'Mặt trời',
  moon: 'Mặt trăng',
  cloud: 'Đám mây',
  flower: 'Bông hoa',
  car: 'Ô tô',
  bicycle: 'Xe đạp',
  umbrella: 'Cái ô',
  apple: 'Quả táo',
  airplane: 'Máy bay',
  sailboat: 'Thuyền buồm',
};

const displayLabel = label => LABEL_VI[label] ? `${LABEL_VI[label]} (${label})` : label;

export function initDrawMode() {
  const $ = id => document.getElementById(id);
  const canvas = $('draw-canvas');
  if (!canvas) return null;

  let strokes = []; // { id, raw, capture, m3 }
  let shapes = []; // { id, shape, label, sourceStrokes }
  let history = [];
  let tool = 'pen'; // 'pen' | 'select' | 'eraser'
  let selectedShapeId = null;
  let activeGroup = null; // { group, corners, candidates }
  let dismissedGroupKey = null;
  let previewShape = null;
  let draft = null;
  let startTime = 0;
  let captureMeta = null;
  let activePointer = null;
  let erasing = null; // { snap, changed, last } trong một lần kéo cục tẩy
  let eraserPos = null; // vị trí con trỏ cục tẩy, để vẽ vòng tròn
  let eraseSeq = 0;
  let dragState = null; // { mode: 'move'|'resize', shapeId, handleId, startPt, startBox, originalShape, snapshot }
  let theme = 'dark';
  const imageCache = new Map();
  // Màu nét đang chọn; chưa chọn thì theo màu mặc định của giao diện (đổi cùng giao diện).
  let penColor = CANVAS_COLORS[theme].processed;
  let colorTouched = false;
  const inkOf = item => item.color ?? CANVAS_COLORS[theme].processed;

  // Vật thể là tranh nhiều màu; vẽ lại thành nét một màu theo màu đã chọn.
  const objectTexts = new Map();
  function objectSvgText(label) {
    if (!objectTexts.has(label)) {
      objectTexts.set(label, fetch(`assets/objects/${label}.svg`).then(res => {
        if (!res.ok) throw new Error(`không tải được ảnh vật thể ${label}`);
        return res.text();
      }).catch(err => { objectTexts.delete(label); throw err; }));
    }
    return objectTexts.get(label);
  }
  const objectUri = (text, color) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(recolorObjectSvg(text, color))}`;

  const snapshot = () => ({
    strokes: structuredClone(strokes),
    shapes: structuredClone(shapes),
    selectedShapeId,
  });

  function pushHistory() {
    history.push(snapshot());
    if (history.length > 30) history.shift();
    updateButtons();
  }

  function setStatus(text) {
    $('draw-status').textContent = text;
  }

  function updateButtons() {
    $('draw-undo').disabled = !history.length;
    $('draw-clear').disabled = !strokes.length && !shapes.length;
    $('draw-delete').disabled = !selectedShapeId;
    $('draw-beautify').disabled = !selectedShapeId;
    $('draw-restore-original').disabled = !selectedShapeId || !shapes.find(s => s.id === selectedShapeId)?.sourceStrokes?.length;
    $('draw-export-svg').disabled = !strokes.length && !shapes.length;
    $('draw-save-json').disabled = !strokes.length && !shapes.length;
    $('draw-tool-pen').setAttribute('aria-pressed', String(tool === 'pen'));
    $('draw-tool-select').setAttribute('aria-pressed', String(tool === 'select'));
    $('draw-tool-eraser').setAttribute('aria-pressed', String(tool === 'eraser'));
    canvas.dataset.tool = tool;
  }

  function computeActiveSuggestions() {
    previewShape = null;
    if (!strokes.length) {
      activeGroup = null;
      renderSuggestions();
      return;
    }
    const groups = groupStrokes(strokes.map(s => ({ id: s.id, points: s.m3.output, capture: s.capture })));
    const lastGroup = groups.at(-1);
    const key = lastGroup.strokeIds.join('|');
    if (key === dismissedGroupKey) {
      activeGroup = null;
      renderSuggestions();
      return;
    }
    const groupStrokesList = lastGroup.strokeIds.map(id => strokes.find(s => s.id === id));
    const corners = groupStrokesList.flatMap((s, i) => strokeCorners(s.m3, lastGroup.starts[i]));
    const k = Number($('draw-k').value) || 5;
    const candidates = recognize(lastGroup.points, k);
    activeGroup = { group: lastGroup, corners, candidates, key };
    renderSuggestions();
  }

  function renderShapeElement(ctx, shape, { strokeColor, fillColor = 'transparent', dashed = false, lineWidth = 2.4 } = {}) {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = fillColor;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dashed ? [7, 6] : []);

    if (shape.type === 'polygon') {
      ctx.beginPath();
      shape.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
    } else if (shape.type === 'circle') {
      ctx.beginPath();
      ctx.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (shape.type === 'path') {
      const cmds = parseAbsolutePath(shape.d);
      ctx.beginPath();
      for (const c of cmds) {
        if (c.cmd === 'M') ctx.moveTo(c.coords[0].x, c.coords[0].y);
        else if (c.cmd === 'L') ctx.lineTo(c.coords[0].x, c.coords[0].y);
        else if (c.cmd === 'C') ctx.bezierCurveTo(c.coords[0].x, c.coords[0].y, c.coords[1].x, c.coords[1].y, c.coords[2].x, c.coords[2].y);
      }
      ctx.stroke();
    } else if (shape.type === 'object') {
      const key = `${shape.label}|${strokeColor}`;
      let img = imageCache.get(key);
      if (!img) {
        img = new Image();
        imageCache.set(key, img);
        img.onload = () => render();
        objectSvgText(shape.label).then(text => { img.src = objectUri(text, strokeColor); }).catch(() => {});
      }
      if (img.complete && img.naturalWidth) {
        if (dashed) ctx.globalAlpha = 0.6;
        ctx.drawImage(img, shape.x, shape.y, shape.width, shape.height);
        ctx.globalAlpha = 1;
      }
      if (dashed) {
        ctx.strokeRect(shape.x, shape.y, shape.width, shape.height);
      }
    }
    ctx.restore();
  }

  function render() {
    const colors = CANVAS_COLORS[theme];
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    // Vùng vẽ lấp đầy khung: 1 đơn vị tọa độ = 1 điểm ảnh CSS, gốc ở góc trên trái.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    $('canvas-size').textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)}`;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const showRaw = $('draw-show-raw').checked;
    const showCorners = $('draw-show-corners').checked;

    // Highlight active grouped strokes
    if (activeGroup?.group?.points?.length) {
      const pts = activeGroup.group.points;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) {
        minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
      }
      ctx.save();
      ctx.strokeStyle = theme === 'dark' ? '#4d7c70' : '#7ea89b';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(minX - 6, minY - 6, maxX - minX + 12, maxY - minY + 12);
      ctx.restore();
    }

    // Draw unreplaced M3 strokes
    for (const s of strokes) {
      if (showRaw && s.raw.length) {
        ctx.save();
        ctx.strokeStyle = colors.raw;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        s.raw.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
        ctx.restore();
      }

      const pts = s.m3.output;
      if (pts.length) {
        ctx.save();
        ctx.strokeStyle = inkOf(s);
        ctx.lineWidth = 2.4;
        const widths = $('draw-show-ink').checked ? strokeWidths(pts, s.raw) : null;
        if (widths) {
          for (let i = 1; i < pts.length; i++) {
            ctx.lineWidth = (widths[i - 1] + widths[i]) / 2;
            ctx.beginPath();
            ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
            ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.stroke();
        }
        if (pts.length === 1) {
          ctx.fillStyle = inkOf(s);
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (showCorners && s.m3.detected?.length) {
        ctx.save();
        ctx.strokeStyle = colors.corner;
        ctx.fillStyle = colors.fill;
        ctx.lineWidth = 2;
        for (const idx of s.m3.detected) {
          const p = s.raw[idx];
          if (p) {
            ctx.fillRect(p.x - 4.5, p.y - 4.5, 9, 9);
            ctx.strokeRect(p.x - 4.5, p.y - 4.5, 9, 9);
          }
        }
        ctx.restore();
      }
    }

    // Draw replaced clean shapes
    for (const item of shapes) {
      const isSelected = item.id === selectedShapeId;
      renderShapeElement(ctx, item.shape, {
        strokeColor: item.color ?? (theme === 'dark' ? '#eef5f4' : '#10251e'),
        lineWidth: isSelected ? 3 : 2.5,
      });
      if (isSelected) {
        const b = shapeBbox(item.shape);
        ctx.save();
        ctx.strokeStyle = '#66b2ff';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(b.minX - 4, b.minY - 4, b.width + 8, b.height + 8);
        ctx.setLineDash([]);
        for (const h of resizeHandles(item.shape)) {
          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = '#66b2ff';
          ctx.lineWidth = 1.6;
          ctx.fillRect(h.x - 4.5, h.y - 4.5, 9, 9);
          ctx.strokeRect(h.x - 4.5, h.y - 4.5, 9, 9);
        }
        ctx.restore();
      }
    }

    // Draw B7 hover preview shape (distinct from replaced shapes)
    if (previewShape) {
      renderShapeElement(ctx, previewShape, {
        strokeColor: penColor,
        dashed: true,
        lineWidth: 2.6,
      });
    }

    if (tool === 'eraser' && eraserPos) {
      ctx.save();
      ctx.strokeStyle = colors.raw;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(eraserPos.x, eraserPos.y, ERASER_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw live pointer draft
    if (draft?.length) {
      ctx.save();
      ctx.strokeStyle = penColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      draft.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }
  }

  function renderSuggestions() {
    const bar = $('suggestion-list');
    const info = $('suggestion-meta');
    bar.replaceChildren();
    if (!activeGroup) {
      info.textContent = strokes.length
        ? 'Đã bỏ qua gợi ý cho nhóm hiện tại · vẽ tiếp hoặc chọn hình để chỉnh.'
        : 'Vẽ nét bằng chuột (tự làm mượt M3) · gợi ý $P sẽ hiện ở đây.';
      $('draw-skip').disabled = true;
      return;
    }

    $('draw-skip').disabled = false;
    info.textContent = `Nhóm ${activeGroup.group.strokeIds.length} nét (${activeGroup.group.points.length} điểm) · chọn hình để thay thế, bấm Bỏ qua, hoặc vẽ tiếp để thêm nét vào nhóm`;

    for (const cand of activeGroup.candidates) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggestion-chip';
      btn.dataset.label = cand.label;

      const candidateShape = fitShape(activeGroup.group.points, activeGroup.corners, cand.label);
      const mini = document.createElement('span');
      mini.className = 'suggestion-icon';
      mini.style.color = penColor;
      if (candidateShape.type === 'object') {
        const img = document.createElement('img');
        const color = penColor;
        objectSvgText(cand.label).then(text => { img.src = objectUri(text, color); }).catch(() => {});
        img.alt = cand.label;
        mini.append(img);
      } else {
        const b = shapeBbox(candidateShape);
        const pad = 6;
        const vbW = Math.max(b.width + pad * 2, 20);
        const vbH = Math.max(b.height + pad * 2, 20);
        const el = shapeToSvg(candidateShape).replace(/stroke="black"/g, 'stroke="currentColor"').replace(/stroke-width="2"/g, `stroke-width="${Math.max(2, vbW / 18)}"`);
        mini.innerHTML = `<svg viewBox="${b.minX - pad} ${b.minY - pad} ${vbW} ${vbH}" aria-hidden="true">${el}</svg>`;
      }

      const text = document.createElement('span');
      text.className = 'suggestion-text';
      text.innerHTML = `<strong>${displayLabel(cand.label)}</strong><small>Điểm $P: ${cand.score.toFixed(3)}</small>`;

      btn.append(mini, text);
      btn.addEventListener('mouseenter', () => {
        previewShape = fitShape(activeGroup.group.points, activeGroup.corners, cand.label);
        render();
      });
      btn.addEventListener('mouseleave', () => {
        previewShape = null;
        render();
      });
      btn.addEventListener('focus', () => {
        previewShape = fitShape(activeGroup.group.points, activeGroup.corners, cand.label);
        render();
      });
      btn.addEventListener('blur', () => {
        previewShape = null;
        render();
      });
      btn.addEventListener('click', () => acceptCandidate(cand.label));
      bar.append(btn);
    }
  }

  function acceptCandidate(label) {
    if (!activeGroup) return;
    pushHistory();
    const { group, corners } = activeGroup;
    const shape = fitShape(group.points, corners, label);
    const ids = new Set(group.strokeIds);
    const sourceStrokes = strokes.filter(s => ids.has(s.id));
    strokes = strokes.filter(s => !ids.has(s.id));
    const entry = {
      id: `shape-${Date.now()}-${shapes.length}`,
      label,
      shape,
      color: penColor,
      sourceStrokes,
    };
    shapes.push(entry);
    selectedShapeId = entry.id;
    activeGroup = null;
    previewShape = null;
    dismissedGroupKey = null;
    renderSuggestions();
    updateButtons();
    render();
    setStatus(`Đã thay thế bằng ${displayLabel(label)}. Có thể kéo thả/co giãn, Hoàn tác hoặc Giữ nét gốc.`);
  }

  // Cục tẩy: cắt bỏ phần nét nằm trong vòng tẩy, phần còn lại thành các nét/đường mới.
  // Vật thể (ảnh) không tẩy từng phần được; muốn bỏ thì chọn rồi Xóa chọn.
  const ERASER_RADIUS = 12;
  const fmt = v => String(Number(v.toFixed(2)));
  function eraseAt(pt) {
    const nextStrokes = [];
    let changed = false;
    for (const s of strokes) {
      const pieces = eraseFromPolyline(s.raw, pt, ERASER_RADIUS);
      if (!pieces) { nextStrokes.push(s); continue; }
      changed = true;
      for (const piece of pieces) {
        nextStrokes.push({ id: `draw-${Date.now()}-e${eraseSeq++}`, raw: piece, capture: s.capture, color: s.color, provisional: true, m3: { output: piece, detected: [] } });
      }
    }
    const nextShapes = [];
    for (const e of shapes) {
      const lines = shapeToPolylines(e.shape);
      const cut = lines?.map(l => eraseFromPolyline(l, pt, ERASER_RADIUS));
      if (!cut || cut.every(c => c === null)) { nextShapes.push(e); continue; }
      changed = true;
      cut.flatMap((c, i) => c ?? [lines[i]]).forEach(piece => {
        nextShapes.push({ id: `shape-${Date.now()}-e${eraseSeq++}`, label: 'path', color: e.color, shape: { type: 'path', d: piece.map((p, i) => `${i ? 'L' : 'M'} ${fmt(p.x)} ${fmt(p.y)}`).join(' ') } });
      });
    }
    if (!changed) return;
    strokes = nextStrokes;
    shapes = nextShapes;
    erasing.changed = true;
    activeGroup = null;
    previewShape = null;
    if (!shapes.some(s => s.id === selectedShapeId)) selectedShapeId = null;
    render();
  }

  function getCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      ...fillCoordinates(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height),
      // Điểm đầu nét (chưa có draft) có t = 0; startTime chỉ được gán sau lần gọi này.
      t: draft ? Math.max(draft.at(-1).t ?? 0, event.timeStamp - startTime, 0) : 0,
      // Lực nhấn chỉ ghi cho bút cảm ứng (chuột luôn báo 0 hoặc 0,5); dùng để vẽ độ dày, không đi vào M3.
      ...(event.pointerType === 'pen' ? { p: event.pressure } : {}),
    };
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || activePointer !== null) return;
    const pt = getCoords(event);

    if (tool === 'eraser') {
      activePointer = event.pointerId;
      erasing = { snap: snapshot(), changed: false, last: pt };
      canvas.setPointerCapture(activePointer);
      eraseAt(pt);
      return;
    }

    // Tay nắm của hình đang chọn dùng được cả ở chế độ Bút, vì sau khi thay thế hình vẫn được chọn.
    const selected = shapes.find(s => s.id === selectedShapeId);
    const handle = selected && hitTestHandle(selected.shape, pt);
    if (handle) {
      activePointer = event.pointerId;
      dragState = {
        mode: 'resize',
        shapeId: selected.id,
        handleId: handle,
        startPt: pt,
        startBox: shapeBbox(selected.shape),
        originalShape: structuredClone(selected.shape),
        snapshot: snapshot(),
        moved: false,
      };
      canvas.setPointerCapture(activePointer);
      return;
    }

    if (tool === 'select') {
      const hit = [...shapes].reverse().find(s => hitTestShape(s.shape, pt));
      selectedShapeId = hit ? hit.id : null;
      if (hit) {
        activePointer = event.pointerId;
        dragState = {
          mode: 'move',
          shapeId: hit.id,
          startPt: pt,
          originalShape: structuredClone(hit.shape),
          snapshot: snapshot(),
          moved: false,
        };
        canvas.setPointerCapture(activePointer);
        setStatus(`Đang chọn ${displayLabel(hit.label)} · kéo để di chuyển hoặc kéo góc để co giãn.`);
      } else {
        setStatus('Chọn một hình sạch để di chuyển, co giãn hoặc giữ nét gốc.');
      }
      updateButtons();
      render();
      return;
    }

    // Bút: vẽ nét mới không phải Bỏ qua; gợi ý được tính lại khi nhả chuột (finishPointer).
    previewShape = null;
    selectedShapeId = null;
    activePointer = event.pointerId;
    startTime = event.timeStamp;
    draft = [pt];
    captureMeta = {
      pointerType: event.pointerType,
      timestampUnit: 'ms',
      timestampOrigin: 'stroke-start',
      startedAt: performance.timeOrigin + event.timeStamp,
    };
    canvas.setPointerCapture(activePointer);
    updateButtons();
    render();
  });

  canvas.addEventListener('pointermove', event => {
    if (tool === 'eraser' && event.pointerId !== activePointer) { eraserPos = getCoords(event); requestAnimationFrame(render); return; }
    if (event.pointerId !== activePointer) return;
    const pt = getCoords(event);

    if (erasing) {
      // Chuột di nhanh có thể nhảy qua nét: tẩy dọc đường từ vị trí trước đến vị trí này.
      const steps = Math.max(1, Math.ceil(Math.hypot(pt.x - erasing.last.x, pt.y - erasing.last.y) / (ERASER_RADIUS / 2)));
      for (let i = 1; i <= steps; i++) eraseAt({ x: erasing.last.x + (pt.x - erasing.last.x) * i / steps, y: erasing.last.y + (pt.y - erasing.last.y) * i / steps });
      erasing.last = pt;
      eraserPos = pt;
      render();
      return;
    }

    if (dragState) {
      const dx = pt.x - dragState.startPt.x;
      const dy = pt.y - dragState.startPt.y;
      if (Math.hypot(dx, dy) > 0.2) dragState.moved = true;
      const target = shapes.find(s => s.id === dragState.shapeId);
      if (!target) return;
      target.shape = dragState.mode === 'move'
        ? translateShape(dragState.originalShape, dx, dy)
        : resizeShape(dragState.originalShape, dragState.handleId, dragState.startBox, dx, dy);
      render();
      return;
    }

    if (draft) {
      const events = event.getCoalescedEvents?.() ?? [event];
      for (const e of events.length ? events : [event]) {
        if (draft.length >= 10000) break;
        draft.push(getCoords(e));
      }
      requestAnimationFrame(render);
    }
  });

  function finishPointer(event) {
    if (event.pointerId !== activePointer) return;
    try { if (canvas.hasPointerCapture(activePointer)) canvas.releasePointerCapture(activePointer); } catch { /* ignore */ }
    activePointer = null;

    if (erasing) {
      if (erasing.changed) {
        // Mảnh nét còn lại được làm mượt M3 lại như nét mới.
        for (const s of strokes) {
          if (!s.provisional) continue;
          delete s.provisional;
          s.m3 = processStroke({ id: s.id, points: s.raw, capture: s.capture, anchors: [] }, 'hybrid');
        }
        history.push(erasing.snap);
        if (history.length > 30) history.shift();
        dismissedGroupKey = null;
        computeActiveSuggestions();
        setStatus('Đã tẩy. Hoàn tác để lấy lại.');
      }
      erasing = null;
      updateButtons();
      render();
      return;
    }

    if (dragState) {
      if (dragState.moved) {
        history.push(dragState.snapshot);
        if (history.length > 30) history.shift();
        setStatus(dragState.mode === 'move' ? 'Đã di chuyển hình.' : 'Đã co giãn hình.');
      }
      dragState = null;
      updateButtons();
      render();
      return;
    }

    if (draft && draft.length) {
      if (event.type !== 'pointercancel') draft.push(getCoords(event));
      const raw = draft;
      draft = null;
      pushHistory();
      const id = `draw-${Date.now()}-${strokes.length}`;
      const stroke = { id, points: raw, capture: captureMeta, anchors: [] };
      const m3 = processStroke(stroke, 'hybrid');
      strokes.push({ id, raw, capture: captureMeta, m3, color: penColor });
      // Allow grouping when user continues drawing the same shape
      dismissedGroupKey = null;
      computeActiveSuggestions();
      const top = activeGroup?.candidates?.[0];
      setStatus(`Đã làm mượt M3 (${m3.detected.length} góc)${top ? ` · Gợi ý hàng đầu: ${displayLabel(top.label)}` : ''}.`);
      updateButtons();
      render();
    }
  }

  canvas.addEventListener('pointerleave', () => { if (eraserPos && activePointer === null) { eraserPos = null; render(); } });
  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  $('draw-tool-pen').onclick = () => { tool = 'pen'; updateButtons(); setStatus('Chế độ Bút (M3): vẽ tự do bằng chuột.'); };
  $('draw-tool-eraser').onclick = () => {
    tool = 'eraser';
    selectedShapeId = null;
    updateButtons();
    render();
    setStatus('Chế độ Gôm: kéo như cục tẩy để xóa từng phần nét hoặc đường viền của hình (ảnh vật thể thì chọn rồi Xóa chọn).');
  };
  $('draw-tool-select').onclick = () => { tool = 'select'; updateButtons(); setStatus('Chế độ Chọn / Sửa (V13): bấm vào hình để kéo thả hoặc co giãn.'); };
  $('draw-show-raw').onchange = render;
  $('draw-show-ink').onchange = render;
  $('draw-show-corners').onchange = render;
  const PALETTE = ['#eef5f4', '#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#85e7c5', '#4dabf7', '#b197fc', '#f783ac'];
  const swatches = PALETTE.map(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.setProperty('--sw', c);
    b.title = c;
    b.setAttribute('aria-label', `Màu ${c}`);
    b.onclick = () => {
      const input = $('draw-color');
      input.value = c;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    };
    return b;
  });
  $('draw-palette').append(...swatches);
  const syncPalette = () => swatches.forEach((b, i) => b.setAttribute('aria-pressed', String(PALETTE[i] === penColor.toLowerCase())));
  syncPalette();
  $('draw-color').oninput = event => {
    penColor = event.target.value;
    colorTouched = true;
    syncPalette();
    renderSuggestions();
    render();
  };
  // Chế độ Chọn / Sửa: đổi màu là đổi màu hình đang chọn (ở chế độ Bút chỉ đổi màu cho nét và gợi ý kế tiếp).
  $('draw-color').onchange = event => {
    const target = tool === 'select' ? shapes.find(s => s.id === selectedShapeId) : null;
    if (!target || target.color === event.target.value) return;
    pushHistory();
    target.color = event.target.value;
    render();
    setStatus('Đã đổi màu hình đang chọn.');
  };
  $('draw-k').onchange = () => { dismissedGroupKey = null; computeActiveSuggestions(); render(); };

  $('draw-skip').onclick = () => {
    if (!activeGroup) return;
    dismissedGroupKey = activeGroup.key;
    activeGroup = null;
    previewShape = null;
    renderSuggestions();
    render();
    setStatus('Đã bỏ qua gợi ý; nét M3 vẫn được giữ nguyên.');
  };

  $('draw-undo').onclick = () => {
    if (!history.length) return;
    const prev = history.pop();
    strokes = prev.strokes;
    shapes = prev.shapes;
    selectedShapeId = prev.selectedShapeId;
    dismissedGroupKey = null;
    computeActiveSuggestions();
    updateButtons();
    render();
    setStatus('Đã hoàn tác.');
  };

  $('draw-restore-original').onclick = () => {
    const idx = shapes.findIndex(s => s.id === selectedShapeId);
    if (idx < 0 || !shapes[idx].sourceStrokes?.length) return;
    pushHistory();
    const restored = shapes[idx].sourceStrokes.map(s => ({
      ...s,
      m3: s.m3 ?? processStroke({ id: s.id, points: s.raw, capture: s.capture, anchors: [] }, 'hybrid'),
    }));
    shapes.splice(idx, 1);
    strokes.push(...restored);
    selectedShapeId = null;
    dismissedGroupKey = null;
    computeActiveSuggestions();
    updateButtons();
    render();
    setStatus('Đã khôi phục nét gốc từ hình thay thế.');
  };

  $('draw-beautify').onclick = () => {
    const target = shapes.find(s => s.id === selectedShapeId);
    if (!target) return;
    const result = beautifyShape(target.shape);
    if (!result.changed) {
      setStatus('Hình này đã đều hoặc chưa đủ gần các ràng buộc (góc vuông, cạnh bằng nhau, nằm ngang/thẳng đứng) để làm đều.');
      return;
    }
    pushHistory();
    target.shape = result.shape;
    render();
    setStatus(`Đã làm đều: ${result.note}. Hoàn tác để quay lại hình trước.`);
  };

  $('draw-delete').onclick = () => {
    if (!selectedShapeId) return;
    pushHistory();
    shapes = shapes.filter(s => s.id !== selectedShapeId);
    selectedShapeId = null;
    updateButtons();
    render();
    setStatus('Đã xóa hình đang chọn.');
  };

  $('draw-clear').onclick = () => {
    if (!strokes.length && !shapes.length) return;
    pushHistory();
    strokes = [];
    shapes = [];
    selectedShapeId = null;
    activeGroup = null;
    previewShape = null;
    dismissedGroupKey = null;
    renderSuggestions();
    updateButtons();
    render();
    setStatus('Đã xóa toàn bộ bảng vẽ.');
  };

  function downloadBlob(filename, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const canvasSize = () => {
    const r = canvas.getBoundingClientRect();
    return { width: Math.round(r.width), height: Math.round(r.height) };
  };

  $('draw-export-svg').onclick = async () => {
    // Nét tự do xuất thành đường Bézier bậc ba (cắt tại các góc M3) thay cho chuỗi đoạn thẳng dày.
    let coords = 0;
    const strokePaths = strokes
      .filter(s => s.m3.output.length >= 2)
      .map(s => {
        const { d, segments } = bezierPath(s.m3.output, strokeCorners(s.m3, 0));
        coords += s.m3.output.length - (1 + 3 * segments); // 1 điểm M + 3 điểm mỗi cung C, so với số điểm của nét
        return { type: 'path', d, ...(s.color ? { color: s.color } : {}) };
      });
    const allShapes = [...shapes.map(s => (s.color ? { ...s.shape, color: s.color } : s.shape)), ...strokePaths];
    if (!allShapes.length) return;
    try {
      // Nhúng ảnh vật thể dưới dạng data URI để tệp SVG tự chứa, mở ở đâu cũng thấy.
      const uris = {};
      for (const s of allShapes.filter(x => x.type === 'object')) {
        const key = `${s.label}|${s.color ?? ''}`;
        if (!(key in uris)) uris[key] = objectUri(await objectSvgText(s.label), s.color);
      }
      const { width, height } = canvasSize();
      const svg = exportDrawingToSvg(allShapes, width, height, (label, color) => uris[`${label}|${color ?? ''}`]);
      downloadBlob('smartsketch-drawing.svg', svg, 'image/svg+xml');
      setStatus(`Đã xuất SVG (${shapes.length} hình sạch, ${strokePaths.length} nét M3 dạng Bézier${coords > 0 ? `, bớt ${coords} tọa độ` : coords < 0 ? `, thêm ${-coords} tọa độ` : ''}).`);
    } catch (err) {
      setStatus(`Không xuất được SVG: ${err.message}`);
    }
  };

  $('draw-save-json').onclick = () => {
    downloadBlob('smartsketch-draw.json', JSON.stringify(serializeDrawing(strokes, shapes, canvasSize()), null, 2), 'application/json');
  };

  $('draw-open-json').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      // Kiểm tra và xử lý xong toàn bộ trước khi thay trạng thái hiện tại.
      const data = JSON.parse(await file.text());
      const parsed = parseDrawing(data);
      const toStroke = s => ({ id: s.id, raw: s.points, capture: s.capture, m3: processStroke(s, 'hybrid'), ...(s.color ? { color: s.color } : {}) });
      const nextStrokes = parsed.strokes.map(toStroke);
      const nextShapes = parsed.shapes.map(({ sourceStrokes, ...rest }) => ({ ...rest, ...(sourceStrokes ? { sourceStrokes: sourceStrokes.map(toStroke) } : {}) }));
      pushHistory();
      shapes = nextShapes;
      strokes = nextStrokes;
      selectedShapeId = null;
      dismissedGroupKey = null;
      computeActiveSuggestions();
      updateButtons();
      render();
      const now = canvasSize();
      const larger = data.canvas && (data.canvas.width > now.width || data.canvas.height > now.height);
      setStatus(larger
        ? `Đã mở ${file.name}, nhưng bản vẽ rộng ${data.canvas.width} × ${data.canvas.height} lớn hơn vùng vẽ hiện tại (${now.width} × ${now.height}); phóng to cửa sổ để thấy đủ.`
        : `Đã mở ${file.name}.`);
    } catch (err) {
      setStatus(`Không mở được JSON: ${err.message}`);
    }
    event.target.value = '';
  };

  $('draw-theme').onclick = () => {
    theme = theme === 'dark' ? 'paper' : 'dark';
    document.body.dataset.drawTheme = theme;
    $('draw-theme').setAttribute('aria-pressed', String(theme === 'dark'));
    $('draw-theme').textContent = theme === 'dark' ? 'Dark Grid' : 'Paper Mode';
    if (!colorTouched) { penColor = CANVAS_COLORS[theme].processed; $('draw-color').value = penColor; syncPalette(); renderSuggestions(); }
    render();
  };

  document.addEventListener('keydown', event => {
    if (event.target.closest('input, select, textarea')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      $('draw-undo').click();
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedShapeId) {
      event.preventDefault();
      $('draw-delete').click();
    }
  });

  new ResizeObserver(() => render()).observe(canvas);
  updateButtons();
  renderSuggestions();
  render();

  // A8: nạp tập mẫu Quick, Draw! (tối đa 8 mẫu/lớp) kết hợp mẫu chuẩn để phản hồi mượt trong trình duyệt.
  (async () => {
    try {
      const res = await fetch('data/quickdraw/templates_ref.json', { cache: 'no-store' });
      if (!res.ok) return;
      const rawTemplates = await res.json();
      const subset = selectTemplatesPerClass(rawTemplates, 8);
      if (!subset.length) return;
      setRecognizerTemplates([...getDefaultTemplates(), ...subset]);
      if (strokes.length) {
        computeActiveSuggestions();
        render();
      } else {
        setStatus(`Sẵn sàng · Đã nạp ${subset.length} mẫu Quick, Draw! (8 mẫu/lớp) + 21 mẫu chuẩn.`);
      }
    } catch {
      /* Giữ nguyên bộ mẫu mặc định nếu chạy không kèm dữ liệu Quick, Draw! */
    }
  })();

  return { render };
}
