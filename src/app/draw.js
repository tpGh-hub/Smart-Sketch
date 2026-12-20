import { processStroke } from '../core/pipeline.js';
import { groupStrokes, recognize, fitShape, shapeToSvg, strokeCorners } from '../core/contracts.js';
import { getDefaultTemplates, setRecognizerTemplates, selectTemplatesPerClass, objectRotation } from '../core/recognizer.js';
import { exportDrawingToSvg, recolorObjectSvg, GEOMETRY_LABELS } from '../core/fit.js';
import { bezierPath } from '../core/bezier.js';
import { beautifyShape } from '../core/beautify.js';
import { strokeWidths } from '../core/ink.js';
import { shapeBbox, resizeHandles, hitTestHandle, hitTestShape, translateShape, resizeShape, parseAbsolutePath, eraseFromPolyline, shapeToPolylines } from '../core/editor.js';
import { fillCoordinates, CANVAS_COLORS } from './view.js';
import { serializeDrawing, parseDrawing } from '../core/session.js';
import { compileFormula, plotGraph, recognizeFormula } from '../core/formula.js';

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

// Tính khoảng cách màu cảm nhận (redmean RGB) để tự chọn màu nét gốc luôn tương phản với màu bút.
const parseHexRgb = hex => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

const colorDistance = (a, b) => {
  const rMean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
};

export function initDrawMode() {
  const $ = id => document.getElementById(id);
  const canvas = $('draw-canvas');
  if (!canvas) return null;

  let strokes = []; // { id, raw, capture, m3 }
  let shapes = []; // { id, shape, label, sourceStrokes }
  let history = [];
  let tool = 'pen'; // 'pen' | 'select' | 'eraser' | 'formula'
  let formulaKey = ''; // các id nét công thức lần nhận diện trước
  let formulaEdited = false; // người dùng đã sửa ô công thức; nét mới sẽ ghi đè lại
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

  // Chọn màu phủ cho lớp "Nét gốc": ưu tiên màu đỏ nổi bật, nhưng nếu màu bút đang gần đỏ/cam/hồng thì tự đổi sang màu tương phản nhất (vd xanh cyan trên nền tối, xanh lam đậm trên nền giấy).
  function rawOverlayColorFor(inkHex) {
    const candidates = theme === 'dark'
      ? ['#ff5c5c', '#38d9ff', '#ffd43b', '#ff77e9']
      : ['#e03131', '#1c7ed6', '#9c36b5', '#0ca678'];
    const ink = parseHexRgb(inkHex);
    if (!ink) return candidates[0];
    const preferred = parseHexRgb(candidates[0]);
    if (colorDistance(ink, preferred) >= 260) return candidates[0];
    let best = candidates[0];
    let bestDist = -1;
    for (const c of candidates) {
      const d = colorDistance(ink, parseHexRgb(c));
      if (d > bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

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

  // Ảnh chụp lịch sử nhẹ: nét và đầu ra M3 không bị sửa tại chỗ (chỉ được thay mới) nên dùng chung mảng, bỏ các trường chẩn đoán lớn của processStroke.
  const slimM3 = m => (m ? { id: m.id, method: m.method, output: m.output, detected: m.detected, protectedSources: m.protectedSources, fallback: m.fallback } : m);
  const cloneStroke = s => ({ ...s, m3: slimM3(s.m3) });
  const cloneEntry = e => ({ ...e, shape: structuredClone(e.shape), ...(e.sourceStrokes ? { sourceStrokes: e.sourceStrokes.map(cloneStroke) } : {}) });
  const snapshot = () => ({
    strokes: strokes.map(cloneStroke),
    shapes: shapes.map(cloneEntry),
    selectedShapeId,
    formulaText: $('formula-text').value,
    formulaEdited,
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
    $('draw-clear').disabled = !strokes.length && !shapes.length && !$('formula-text').value.trim();
    $('draw-delete').disabled = !selectedShapeId;
    $('draw-beautify').disabled = !selectedShapeId;
    $('draw-restore-original').disabled = !selectedShapeId || !shapes.find(s => s.id === selectedShapeId)?.sourceStrokes?.length;
    $('draw-export-svg').disabled = !strokes.length && !shapes.length;
    $('draw-save-json').disabled = !strokes.length && !shapes.length;
    $('draw-tool-pen').setAttribute('aria-pressed', String(tool === 'pen'));
    $('draw-tool-select').setAttribute('aria-pressed', String(tool === 'select'));
    $('draw-tool-eraser').setAttribute('aria-pressed', String(tool === 'eraser'));
    $('draw-tool-formula').setAttribute('aria-pressed', String(tool === 'formula'));
    $('suggestion-panel').hidden = tool === 'formula';
    $('formula-panel').hidden = tool !== 'formula';
    $('graph-pane').hidden = tool !== 'formula';
    $('draw-controls').hidden = tool !== 'pen'; // màu, Góc M3, Nét gốc, Nét ngòi, Gợi ý chỉ thuộc chế độ Bút
    canvas.parentElement.classList.toggle('formula', tool === 'formula');
    requestAnimationFrame(render); // khung vẽ đổi cỡ khi vào hoặc ra chế độ Công thức
    canvas.dataset.tool = tool;
  }

  // Chế độ Công thức: nét viết (formula === true) được nhận diện cả một lượt thành chuỗi hàm số khi người viết dừng tay.
  const FORMULA_PAUSE = 900; // ms không viết thêm thì mới nhận diện
  let formulaTimer = null;
  let formulaCache = { sig: null, res: null };
  function updateFormula(overwrite) {
    clearTimeout(formulaTimer);
    const live = strokes.filter(s => s.formula === true);
    const key = live.map(s => s.id).join('|');
    const sig = live.map(s => `${s.id}:${s.raw.length}`).join('|'); // đổi khi nét được thêm, cắt tẩy hoặc thay
    if (formulaCache.sig !== sig) formulaCache = { sig, res: recognizeFormula(live.map(s => s.raw)) };
    const { text, symbols, valid } = formulaCache.res;
    if (overwrite && key !== formulaKey) formulaEdited = false; // chỉ ghi đè chữ người dùng sửa khi tập nét viết đổi
    if (!formulaEdited) $('formula-text').value = text;
    formulaKey = key;
    $('formula-meta').textContent = !symbols.length
      ? 'Viết hàm số bằng chuột ở khung trái, ví dụ y = 2x^2 - 3 (số mũ viết nhỏ và cao hơn). Dừng tay một chút là app nhận diện cả công thức và vẽ đồ thị ở khung phải.'
      : valid ? `Nhận diện ${symbols.length} ký hiệu. Sai ký hiệu nào thì sửa trực tiếp trong ô (số mũ gõ bằng ^), đồ thị đổi ngay.`
        : `Nhận diện ${symbols.length} ký hiệu nhưng chưa thành công thức hợp lệ: sửa trong ô (số mũ gõ bằng ^).`;
    $('formula-clear').disabled = !live.length;
    renderGraph();
  }

  // Khung đồ thị (bên phải ở chế độ Công thức): vẽ lại theo chuỗi trong ô công thức, mỗi lần chuỗi đổi.
  function renderGraph() {
    if ($('graph-pane').hidden) return;
    const gc = $('graph-canvas'), rect = gc.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    gc.width = Math.round(rect.width * dpr);
    gc.height = Math.round(rect.height * dpr);
    const ctx = gc.getContext('2d'), colors = CANVAS_COLORS[theme];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const text = $('formula-text').value;
    const note = msg => { ctx.fillStyle = colors.raw; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(msg, rect.width / 2, rect.height / 2); };
    if (!text.trim()) { note('Đồ thị hàm số sẽ hiện ở đây.'); return; }
    let compiled, g;
    const box = { x: 40, y: 34, width: rect.width - 56, height: rect.height - 62 };
    try { compiled = compileFormula(text); g = plotGraph(compiled.fn, box); } catch (err) { note(`Chưa vẽ được: ${err.message}`); return; }
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.frame;
    ctx.beginPath();
    for (const t of g.xTicks) { ctx.moveTo(t.at, box.y); ctx.lineTo(t.at, box.y + box.height); }
    for (const t of g.yTicks) { ctx.moveTo(box.x, t.at); ctx.lineTo(box.x + box.width, t.at); }
    ctx.stroke();
    ctx.strokeStyle = colors.raw;
    ctx.stroke(new Path2D(g.axesD));
    ctx.fillStyle = colors.raw;
    ctx.font = '10px ui-monospace, Consolas, monospace';
    const label = v => String(Number(v.toFixed(2)));
    ctx.textAlign = 'center';
    for (const t of g.xTicks) ctx.fillText(label(t.v), t.at, Math.min(g.origin.y + 14, box.y + box.height + 12));
    ctx.textAlign = 'right';
    for (const t of g.yTicks) ctx.fillText(label(t.v), Math.max(g.origin.x - 6, box.x - 4), t.at + 3);
    ctx.textAlign = 'left';
    ctx.font = '13px ui-monospace, Consolas, monospace';
    ctx.fillText(`y = ${compiled.expr}`, 12, 20);
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = penColor;
    ctx.stroke(new Path2D(g.graphD));
  }

  // Độ dày nét ngòi chỉ phụ thuộc nét đã làm mượt: tính một lần cho mỗi nét thay vì mỗi khung hình khi đang vẽ.
  // Khóa theo s.m3 (đổi khi nét được làm mượt lại); mảnh tạm sau khi tẩy chưa có nguồn điểm nên chưa tính độ dày.
  const widthCache = new WeakMap();
  const widthsOf = s => {
    if (s.provisional) return null;
    if (!widthCache.has(s.m3)) widthCache.set(s.m3, strokeWidths(s.m3.output, s.raw));
    return widthCache.get(s.m3);
  };

  function computeActiveSuggestions() {
    previewShape = null;
    updateFormula(true);
    const penStrokes = strokes.filter(s => !s.formula);
    if (!penStrokes.length) {
      activeGroup = null;
      renderSuggestions();
      return;
    }
    const groups = groupStrokes(penStrokes.map(s => ({ id: s.id, points: s.m3.output, capture: s.capture })));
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
    const candidates = recognize(lastGroup.points, k).map(c => (GEOMETRY_LABELS.includes(c.label) ? c : { ...c, rot: objectRotation(lastGroup.points, c.label) }));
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
        objectSvgText(shape.label).then(text => { img.src = objectUri(text, strokeColor); }).catch(err => setStatus(`Không hiện được vật thể: ${err.message}`));
      }
      if (img.complete && img.naturalWidth) {
        if (dashed) ctx.globalAlpha = 0.6;
        const rot = shape.rot ?? 0, turned = rot === 90 || rot === 270;
        const w = turned ? shape.height : shape.width, h = turned ? shape.width : shape.height;
        ctx.save();
        ctx.translate(shape.x + shape.width / 2, shape.y + shape.height / 2);
        ctx.rotate(rot * Math.PI / 180);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      if (dashed) {
        ctx.strokeRect(shape.x, shape.y, shape.width, shape.height);
      }
    }
    ctx.restore();
  }

  // Bảng viết công thức tách khỏi bản vẽ: chế độ Công thức chỉ thấy nét công thức, các chế độ khác chỉ thấy nét và hình thường.
  const onBoard = s => (tool === 'formula') === (s.formula === true);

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
    const showCorners = $('draw-show-corners').checked && tool !== 'formula'; // ở chế độ Công thức bỏ ô vuông góc cho đỡ rối chữ viết

    // Highlight active grouped strokes
    if (tool !== 'formula' && activeGroup?.group?.points?.length) {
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
      if (!onBoard(s)) continue;
      const strokeColor = inkOf(s);
      const pts = s.m3.output;
      if (pts.length) {
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = showRaw ? 2.8 : 2.4;
        // Khi bật "Nét gốc": hạ độ đậm nét mượt thành lớp nền trong suốt (một đường liền, không đè đoạn) để đối chiếu rõ với nét tay gốc.
        if (showRaw) ctx.globalAlpha = 0.42;
        const widths = !showRaw && $('draw-show-ink').checked ? widthsOf(s) : null;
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
          ctx.fillStyle = strokeColor;
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Chồng lớp nét gốc ĐÈ LÊN TRÊN nét mượt với màu tự động tương phản.
      if (showRaw && s.raw.length) {
        ctx.save();
        ctx.strokeStyle = rawOverlayColorFor(strokeColor);
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        s.raw.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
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
    for (const item of tool === 'formula' ? [] : shapes) {
      const isSelected = item.id === selectedShapeId;
      const shapeColor = item.color ?? (theme === 'dark' ? '#eef5f4' : '#10251e');
      renderShapeElement(ctx, item.shape, {
        strokeColor: shapeColor,
        lineWidth: isSelected ? 3 : 2.5,
      });

      // Khi bật "Nét gốc", chồng luôn nét tay gốc lên hình sạch đã thay thế để so sánh trực tiếp.
      if (showRaw && item.sourceStrokes?.length) {
        ctx.save();
        ctx.strokeStyle = rawOverlayColorFor(shapeColor);
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        for (const src of item.sourceStrokes) {
          if (!src.raw?.length) continue;
          ctx.beginPath();
          src.raw.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.stroke();
        }
        ctx.restore();
      }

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

  const isDarkColor = hex => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) return false;
    return (parseInt(m[1], 16) * 299 + parseInt(m[2], 16) * 587 + parseInt(m[3], 16) * 114) / 1000 < 140;
  };

  function renderSuggestions() {
    const bar = $('suggestion-list');
    const info = $('suggestion-meta');
    bar.replaceChildren();
    if (!activeGroup) {
      info.textContent = strokes.length
        ? 'Đã bỏ qua gợi ý cho nhóm hiện tại · vẽ tiếp hoặc chọn hình để chỉnh.'
        : 'Vẽ tự do bằng chuột · các hình gợi ý sẽ hiện ở đây.';
      $('draw-skip').disabled = true;
      return;
    }

    $('draw-skip').disabled = false;
    info.textContent = `Nhóm ${activeGroup.group.strokeIds.length} nét (${activeGroup.group.points.length} điểm) · chọn hình để thay thế, bấm Bỏ qua, hoặc vẽ tiếp để thêm nét vào nhóm`;

    activeGroup.candidates.forEach((cand, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggestion-chip';
      btn.dataset.label = cand.label;

      const candidateShape = fitShape(activeGroup.group.points, activeGroup.corners, cand.label, cand.rot);
      const mini = document.createElement('span');
      mini.className = `suggestion-icon ${isDarkColor(penColor) ? 'on-light' : 'on-dark'}`;
      mini.style.color = penColor;
      if (candidateShape.type === 'object') {
        const img = document.createElement('img');
        const color = penColor;
        objectSvgText(cand.label).then(text => { img.src = objectUri(text, color); }).catch(() => {});
        img.alt = cand.label;
        if (cand.rot) img.style.transform = `rotate(${cand.rot}deg)`;
        mini.append(img);
      } else {
        const b = shapeBbox(candidateShape);
        const pad = 6;
        const vbW = Math.max(b.width + pad * 2, 20);
        const vbH = Math.max(b.height + pad * 2, 20);
        const el = shapeToSvg(candidateShape).replace(/stroke="black"/g, 'stroke="currentColor"').replace(/stroke-width="2"/g, `stroke-width="${Math.max(2.5, vbW / 14)}"`);
        mini.innerHTML = `<svg viewBox="${b.minX - pad} ${b.minY - pad} ${vbW} ${vbH}" aria-hidden="true">${el}</svg>`;
      }

      const text = document.createElement('span');
      text.className = 'suggestion-text';
      const name = document.createElement('strong'), rank = document.createElement('small');
      name.textContent = displayLabel(cand.label);
      rank.textContent = `Top ${idx + 1}`;
      text.append(name, rank);

      btn.append(mini, text);
      btn.addEventListener('mouseenter', () => {
        previewShape = fitShape(activeGroup.group.points, activeGroup.corners, cand.label, cand.rot);
        render();
      });
      btn.addEventListener('mouseleave', () => {
        previewShape = null;
        render();
      });
      btn.addEventListener('focus', () => {
        previewShape = fitShape(activeGroup.group.points, activeGroup.corners, cand.label, cand.rot);
        render();
      });
      btn.addEventListener('blur', () => {
        previewShape = null;
        render();
      });
      btn.addEventListener('click', () => acceptCandidate(cand.label));
      bar.append(btn);
    });
  }

  function acceptCandidate(label) {
    if (!activeGroup) return;
    pushHistory();
    const { group, corners, candidates } = activeGroup;
    const shape = fitShape(group.points, corners, label, candidates.find(c => c.label === label)?.rot);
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
      const pieces = onBoard(s) ? eraseFromPolyline(s.raw, pt, ERASER_RADIUS) : null;
      if (!pieces) { nextStrokes.push(s); continue; }
      changed = true;
      for (const piece of pieces) {
        nextStrokes.push({ id: `draw-${Date.now()}-e${eraseSeq++}`, raw: piece, capture: s.capture, color: s.color, provisional: true, m3: { output: piece, detected: [] }, ...(s.formula ? { formula: s.formula } : {}) });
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
        snapshot: null, // chụp ở lần di chuyển đầu tiên: bấm mà không kéo thì không tốn bản chụp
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
          snapshot: null,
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
    clearTimeout(formulaTimer); // đang viết tiếp công thức: hoãn nhận diện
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
      if (dragState.moved && !dragState.snapshot) dragState.snapshot = snapshot();
      target.shape = dragState.mode === 'move'
        ? translateShape(dragState.originalShape, dx, dy)
        : resizeShape(dragState.originalShape, dragState.handleId, dragState.startBox, dx, dy);
      render();
      return;
    }

    if (draft) {
      const events = event.getCoalescedEvents?.() ?? [event];
      for (const e of events.length ? events : [event]) {
        if (draft.length >= 9999) break; // chừa chỗ cho điểm nhả chuột: nét không vượt 10.000 điểm (giới hạn của processStroke)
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
      try {
        if (erasing.changed) {
          // Mảnh nét còn lại được làm mượt M3 lại như nét mới.
          for (const s of strokes) {
            if (!s.provisional) continue;
            delete s.provisional;
            try { s.m3 = processStroke({ id: s.id, points: s.raw, capture: s.capture, anchors: [] }, 'hybrid'); } catch {
              // Mốc thời gian hỏng sau khi cắt: đánh lại theo thứ tự điểm để mảnh vẫn dùng được.
              s.raw = s.raw.map((p, i) => ({ ...p, t: i }));
              s.m3 = processStroke({ id: s.id, points: s.raw, capture: s.capture, anchors: [] }, 'hybrid');
            }
          }
          history.push(erasing.snap);
          if (history.length > 30) history.shift();
          dismissedGroupKey = null;
          computeActiveSuggestions();
          setStatus('Đã tẩy. Hoàn tác để lấy lại.');
        }
      } finally {
        erasing = null; // luôn thoát trạng thái tẩy, kể cả khi xử lý lại nét báo lỗi
        updateButtons();
        render();
      }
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
      // Bấm chuột không kéo: mọi điểm trùng nhau thì chỉ giữ một điểm (chấm), nếu không nét hai điểm trùng sẽ vô hình.
      const raw = draft.length > 1 && draft.every(q => Math.hypot(q.x - draft[0].x, q.y - draft[0].y) < 0.5) ? [draft[0]] : draft;
      draft = null;
      pushHistory();
      const id = `draw-${Date.now()}-${strokes.length}`;
      const stroke = { id, points: raw, capture: captureMeta, anchors: [] };
      const m3 = processStroke(stroke, 'hybrid');
      strokes.push({ id, raw, capture: captureMeta, m3, color: penColor, ...(tool === 'formula' ? { formula: true } : {}) });
      // Allow grouping when user continues drawing the same shape
      dismissedGroupKey = null;
      if (tool === 'formula') {
        // Chưa nhận diện từng nét: chờ người viết dừng tay rồi nhận diện cả công thức một lượt.
        clearTimeout(formulaTimer);
        formulaTimer = setTimeout(() => { updateFormula(true); if (tool === 'formula') setStatus(`Đã nhận diện: ${$('formula-text').value || '(chưa có ký hiệu)'}`); }, FORMULA_PAUSE);
        setStatus('Viết tiếp hoặc dừng tay để app nhận diện cả công thức…');
      } else {
        computeActiveSuggestions();
        const top = activeGroup?.candidates?.[0];
        setStatus(`${m3.fallback ? 'Giữ nguyên nét gốc' : 'Đã làm mượt nét'}${top ? ` · Gợi ý hàng đầu: ${displayLabel(top.label)}` : ''}.`);
      }
      updateButtons();
      render();
    }
  }

  canvas.addEventListener('pointerleave', () => { if (eraserPos && activePointer === null) { eraserPos = null; render(); } });
  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  $('draw-tool-pen').onclick = () => { tool = 'pen'; updateButtons(); setStatus('Chế độ Bút vẽ: vẽ tự do bằng chuột.'); };
  $('draw-tool-eraser').onclick = () => {
    tool = 'eraser';
    selectedShapeId = null;
    updateButtons();
    render();
    setStatus('Chế độ Gôm: kéo như cục tẩy để xóa từng phần nét hoặc đường viền của hình (ảnh vật thể thì chọn rồi Xóa chọn).');
  };
  $('draw-tool-formula').onclick = () => {
    tool = 'formula';
    selectedShapeId = null;
    updateFormula(false);
    updateButtons();
    render();
    setStatus('Chế độ Công thức: viết hàm số (vd y = 2x^2 - 3), dừng tay là app nhận diện và vẽ đồ thị bên phải.');
  };
  $('formula-text').oninput = () => { formulaEdited = true; renderGraph(); updateButtons(); };
  $('formula-clear').onclick = () => {
    pushHistory();
    strokes = strokes.filter(s => s.formula !== true);
    formulaEdited = false;
    computeActiveSuggestions();
    updateButtons();
    render();
    setStatus('Đã xóa bảng viết công thức.');
  };
  $('draw-tool-select').onclick = () => { tool = 'select'; updateButtons(); setStatus('Chế độ Chọn / Sửa: bấm vào hình để di chuyển hoặc đổi kích thước.'); };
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
  $('draw-k').onchange = () => { dismissedGroupKey = null; computeActiveSuggestions(); render(); };

  $('draw-skip').onclick = () => {
    if (!activeGroup) return;
    dismissedGroupKey = activeGroup.key;
    activeGroup = null;
    previewShape = null;
    renderSuggestions();
    render();
    setStatus('Đã bỏ qua gợi ý; nét vẽ của bạn vẫn được giữ nguyên.');
  };

  $('draw-undo').onclick = () => {
    if (!history.length) return;
    const prev = history.pop();
    strokes = prev.strokes;
    shapes = prev.shapes;
    selectedShapeId = prev.selectedShapeId;
    dismissedGroupKey = null;
    // Khôi phục cả chữ trong ô công thức (kể cả chữ gõ tay) rồi mới tính lại gợi ý.
    $('formula-text').value = prev.formulaText ?? '';
    formulaEdited = prev.formulaEdited ?? false;
    formulaKey = strokes.filter(s => s.formula === true).map(s => s.id).join('|');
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
    if (!strokes.length && !shapes.length && !$('formula-text').value.trim()) return;
    pushHistory();
    strokes = [];
    shapes = [];
    selectedShapeId = null;
    activeGroup = null;
    previewShape = null;
    dismissedGroupKey = null;
    formulaEdited = false; // xóa cả chữ gõ tay trong ô công thức và đồ thị
    formulaKey = '';
    updateFormula(true);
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
    const r = canvas.parentElement.getBoundingClientRect(); // khung chứa luôn đủ rộng; canvas chỉ chiếm 60% ở chế độ Công thức
    return { width: Math.round(r.width), height: Math.round(r.height) };
  };

  $('draw-export-svg').onclick = async () => {
    // Nét tự do xuất thành đường Bézier bậc ba (cắt tại các góc M3) thay cho chuỗi đoạn thẳng dày.
    let coords = 0;
    const inkStrokes = strokes.filter(s => !s.formula); // nét viết công thức không phải một phần của bản vẽ
    const strokePaths = inkStrokes
      .filter(s => s.m3.output.length >= 2)
      .map(s => {
        const { d, segments } = bezierPath(s.m3.output, strokeCorners(s.m3, 0));
        coords += s.m3.output.length - (1 + 3 * segments); // 1 điểm M + 3 điểm mỗi cung C, so với số điểm của nét
        return { type: 'path', d, ...(s.color ? { color: s.color } : {}) };
      });
    // Nét một điểm (chấm) vẽ trên canvas thì cũng xuất ra, thành vòng tròn nhỏ.
    const dots = inkStrokes.filter(s => s.m3.output.length === 1).map(s => ({ type: 'circle', cx: s.m3.output[0].x, cy: s.m3.output[0].y, r: 1.5, ...(s.color ? { color: s.color } : {}) }));
    const allShapes = [...shapes.map(s => (s.color ? { ...s.shape, color: s.color } : s.shape)), ...strokePaths, ...dots];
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
      setStatus(`Đã xuất ảnh SVG (${shapes.length} hình sạch, ${strokePaths.length} nét tự do).`);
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
      const toStroke = s => ({ id: s.id, raw: s.points, capture: s.capture, m3: processStroke(s, 'hybrid'), ...(s.color ? { color: s.color } : {}), ...(s.formula === true ? { formula: true } : {}) });
      const nextStrokes = parsed.strokes.map(toStroke);
      const nextShapes = parsed.shapes.map(({ sourceStrokes, ...rest }) => ({ ...rest, ...(sourceStrokes ? { sourceStrokes: sourceStrokes.map(toStroke) } : {}) }));
      pushHistory();
      const before = { shapes, strokes, selectedShapeId, dismissedGroupKey, tool, formulaEdited, formulaKey };
      shapes = nextShapes;
      strokes = nextStrokes;
      selectedShapeId = null;
      dismissedGroupKey = null;
      // Bản vẽ có nét công thức thì mở ở chế độ Công thức, không thì rời chế độ này để khung đồ thị không che vùng vẽ.
      if (nextStrokes.some(s => s.formula === true)) tool = 'formula'; else if (tool === 'formula') tool = 'pen';
      formulaEdited = false;
      formulaKey = '';
      try {
        computeActiveSuggestions();
      } catch (err) {
        // Tính gợi ý lỗi thì trả lại đúng bản vẽ cũ, không để trạng thái nửa vời.
        ({ shapes, strokes, selectedShapeId, dismissedGroupKey, tool, formulaEdited, formulaKey } = before);
        history.pop();
        computeActiveSuggestions();
        throw err;
      }
      updateButtons();
      render();
      const now = canvasSize();
      const larger = data.canvas && (data.canvas.width > now.width || data.canvas.height > now.height);
      setStatus(larger
        ? `Đã mở ${file.name}, nhưng bản vẽ rộng ${data.canvas.width} × ${data.canvas.height} lớn hơn vùng vẽ hiện tại (${now.width} × ${now.height}); phóng to cửa sổ để thấy đủ.`
        : `Đã mở ${file.name}.`);
    } catch (err) {
      setStatus(`Không mở được bản vẽ: ${err.message}`);
    }
    event.target.value = '';
  };

  $('draw-theme').onclick = () => {
    theme = theme === 'dark' ? 'paper' : 'dark';
    document.body.dataset.drawTheme = theme;
    $('draw-theme').setAttribute('aria-pressed', String(theme === 'dark'));
    $('draw-theme').textContent = theme === 'dark' ? 'Dark Grid' : 'Paper Mode';
    if (!colorTouched) {
      // Màu mặc định đổi theo giao diện: nét và hình đã vẽ bằng màu mặc định cũ cũng đổi theo để không biến mất trên nền mới.
      const old = penColor, next = CANVAS_COLORS[theme].processed;
      const recolor = list => { for (const s of list) if (s.color === old) s.color = next; };
      recolor(strokes);
      recolor(shapes);
      for (const e of shapes) recolor(e.sourceStrokes ?? []);
      penColor = next; $('draw-color').value = penColor; syncPalette(); renderSuggestions();
    }
    render();
    renderGraph();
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
  new ResizeObserver(() => renderGraph()).observe($('graph-canvas'));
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
        setStatus('Sẵn sàng · Đã tải xong bộ nhận diện 24 loại hình (hình học & vật thể).');
      }
    } catch {
      /* Giữ nguyên bộ mẫu mặc định nếu chạy không kèm dữ liệu Quick, Draw! */
    }
  })();

  return { render };
}
