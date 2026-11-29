import { CASES, createFixture } from './fixtures.js';
import { exportSketch } from './export.js';
import { DEFAULTS, METHODS } from './pipeline.js';
import { EXPERIMENT_METHODS } from './experiment.js';
import { snapshot, emptySketch, addStroke, toggleAnchor } from './store.js';
import { renderCanvas } from './renderer.js';
import { canvasCoordinates, canvasViewport, zoomCanvas, numericParameter, differenceProfile } from './view.js';
import { initDrawMode } from './draw.js';

const $ = id => document.getElementById(id);
const STORAGE = 'smartsketch.raw.v1';
const differenceCache = new WeakMap();
let sketch, report = null, benchmarkReport = null, worker = null, busy = false, serial = 0, timer;
let method = 'auto', overlay = false, diff = false, canvasTheme = 'dark', draft = [], pointer = null, startTime = 0, activeCanvas = null;
let history = [], requestStarted = 0, savedError = null, captureMetadata = null;
let view = { zoom: 1, centerX: 500, centerY: 300 }, pan = null;
const number = (value, digits = 3) => value === null || value === undefined ? '—' : value.toFixed(digits);

function status(text) { $('status').textContent = text; }
function options() {
  const result = {};
  for (const key of Object.keys(DEFAULTS)) result[key] = key === 'allowFlagged' ? $(key).checked : Number($(key).value);
  return result;
}
function updateOutputs(force = false) {
  const o = options();
  for (const key of Object.keys(DEFAULTS).filter(key => key !== 'allowFlagged')) {
    const input = $(key + '-value');
    if (force || document.activeElement !== input) input.value = Number((o[key] * (key === 'strength' ? 100 : 1)).toFixed(3));
  }
}

function persist() {
  if (savedError) { $('save-status').textContent = 'Autosave bị chặn: hãy xuất raw JSON'; return; }
  try { localStorage.setItem(STORAGE, JSON.stringify(sketch)); $('save-status').textContent = 'Raw đã lưu riêng · localStorage'; }
  catch { $('save-status').textContent = 'Không lưu được trình duyệt · hãy xuất raw JSON'; }
}

function setSketch(next, description = 'Nét chuột · không có ground truth hoặc nhãn góc mặc định.') {
  const validated = snapshot(next);
  history.push(sketch); if (history.length > 20) history.shift();
  sketch = validated; persist();
  $('case-description').textContent = description;
  refreshSketchControls(); schedule();
}

function refreshSketchControls() {
  $('undo').disabled = !history.length;
  const select = $('anchor-stroke'); select.replaceChildren();
  sketch.strokes.forEach((s, i) => {
    const option = document.createElement('option'); option.value = i; option.textContent = `${i + 1} · ${s.id} (${s.points.length} điểm)`; select.append(option);
  });
  $('toggle-anchor').disabled = !sketch.strokes.length;
  $('anchor-index').max = Math.max(0, (sketch.strokes[Number(select.value)]?.points.length ?? 1) - 1);
  $('raw-count').textContent = `${sketch.strokes.reduce((n, s) => n + s.points.length, 0).toLocaleString()} points`;
  $('raw-preview').textContent = JSON.stringify(sketch.strokes.map(s => ({ id: s.id, anchors: s.anchors, count: s.points.length, points: s.points.slice(0, 12) })), null, 2);
}

function draw() {
  const entry = report?.methods[method];
  const diffScale = Number($('diff-scale').value);
  const differences = diff && entry ? entry.results.map((r, i) => {
    if (!differenceCache.has(r)) differenceCache.set(r, differenceProfile(sketch.strokes[i].points, r.output));
    return differenceCache.get(r);
  }) : [];
  $('zoom-level').textContent = `${Math.round(view.zoom * 100)}%`;
  $('zoom-out').disabled = view.zoom <= 1; $('zoom-in').disabled = view.zoom >= 8;
  const flags = { corners: $('show-corners').checked, samples: $('show-samples').checked, regions: $('show-smooth').checked, reference: $('show-reference').checked, theme: canvasTheme, view, strokeWidth: Number($('stroke-width').value) };
  if (!overlay) renderCanvas($('original'), sketch, entry, { ...flags, original: true, draft });
  renderCanvas($('processed'), sketch, entry, { ...flags, overlay, diff, diffScale, differences, draft: overlay ? draft : [] });
  $('diff-legend').textContent = `Cam: vùng lệch ≥0.1 px · nét đứt/vector ×${diffScale}${diffScale > 1 ? ' (minh họa)' : ' (đúng tỷ lệ)'} · xanh: output thật`;
  const changed = differences.reduce((sum, p) => sum + p.changed, 0), total = differences.reduce((sum, p) => sum + p.total, 0);
  $('diff-summary').textContent = !entry ? 'Đang xử lý…' : entry.metrics.deviationMax <= 1e-7 ? 'Raw và output trùng nhau; xem cảnh báo giữ raw nếu có.'
    : `${changed}/${total} điểm raw lệch ≥0.1 px · Max thật ${number(entry.metrics.deviationMax)} px`;
  $('processed-count').textContent = `${entry?.metrics.outputPoints.toLocaleString() ?? '—'} points`;
  $('method-code').textContent = method === 'auto' ? 'AUTO / PER-STROKE SELECTION' : method === 'ma' ? 'M1 / MOVING AVERAGE' : method === 'sg' ? 'M2 / SAVITZKY–GOLAY' : 'M3 / CORNER-PROTECTED SG';
  $('auto-decisions').hidden = method !== 'auto';
  $('auto-decisions').textContent = entry && method === 'auto' ? entry.results.slice(0, 8).map((r, i) =>
    `Nét ${i + 1}: ${r.selection.outcome === 'raw' ? 'Giữ raw' : METHODS[r.selection.selected]} — ${r.selection.reason}${r.fallback ? ' ' + r.fallback : ''}`).join(' · ')
    + (entry.results.length > 8 ? ' · Xem đầy đủ trong Chi tiết phép đo.' : '') : 'Auto: đang đánh giá từng nét…';
}

function row(values, selected = false) {
  const tr = document.createElement('tr'); if (selected) tr.className = 'selected';
  values.forEach(value => { const td = document.createElement('td'); td.textContent = value; tr.append(td); });
  return tr;
}

function showMeasurements() {
  const entry = report?.methods[method], metrics = entry?.metrics;
  $('export-report').disabled = !report;
  $('comparison-body').replaceChildren(...Object.entries(EXPERIMENT_METHODS).map(([key, title]) => {
    const m = report?.methods[key].metrics;
    return row([title, number(m?.pipelineMs), number(m?.deviationRms), number(m?.deviationMax), number(m?.groundTruthRmse),
      number(m?.cornerF1), m ? `${m.fallbackCount}/${sketch.strokes.length}` : '—', number(benchmarkReport?.methods[key].p95)], key === method);
  }));
  for (const [id, key] of [['metric-time', 'pipelineMs'], ['metric-deviation', 'deviationMax'], ['metric-endpoint', 'endpointError'], ['metric-gt', 'groundTruthRmse']])
    $(id).textContent = number(metrics?.[key]);
  $('strokes-body').replaceChildren(...sketch.strokes.map((s, i) => {
    const r = entry?.results[i];
    return row([`${i + 1} · ${s.id}`, s.points.length, r?.sampled.length ?? '—', r?.output.length ?? '—', r?.detected.length ?? '—', r ? r.fallback ?? (r.selection ? METHODS[r.selection.selected] : 'Processed') : 'Đang xử lý']);
  }));
  const fallbacks = entry?.results.filter(r => r.fallback) ?? [];
  $('fallbacks').hidden = !fallbacks.length;
  $('fallbacks').textContent = fallbacks.map(r => `${r.id}: ${r.fallback}`).join(' · ');
  const stages = entry?.results.reduce((sum, r) => {
    for (const key of ['preprocess', 'detector', 'resample', 'filter']) sum[key] = (sum[key] ?? 0) + (r.timings[key] ?? 0);
    return sum;
  }, {});
  $('diagnostic-metrics').textContent = metrics ? [
    `Preprocess ${number(stages.preprocess)} ms · detector ${number(stages.detector)} ms · resample ${number(stages.resample)} ms · filter ${number(stages.filter)} ms`,
    `Metrics ${number(metrics.metricsMs)} ms · render/transfer đo riêng khi trả kết quả; không nằm trong pipeline.`,
    ...(method === 'auto' ? ['Auto Pipeline = cả 3 candidate pipelines + chọn; stage timings dưới đây thuộc candidate đã chọn.',
      ...entry.results.map((r, i) => `${i + 1}. ${METHODS[r.selection.selected]} · ${r.selection.reason} · chord/path ${number(r.selection.straightness)} · ${r.fallback ?? 'Processed'}`)] : []),
    `Raw GT RMSE ${number(metrics.rawGroundTruthRmse)} px · output roughness ${number(metrics.roughness, 6)} rad/px (không là intent score).`,
    `Corner drift ${number(metrics.cornerDrift)} px · junction gap ${number(metrics.junctionGap)} px · wave amplitude / GT ${number(metrics.amplitudeRatio)}`,
    `Sampling RMSE (hai lịch lấy mẫu, 201 normalized arc positions): ${number(metrics.samplingRmse)} px.`,
    `Corner labels: TP ${metrics.cornerCounts.tp}, FP ${metrics.cornerCounts.fp}, FN ${metrics.cornerCounts.fn}. Flags ${metrics.flags}; chỉ đánh dấu.`,
    ...entry.results.map((r, i) => `${i + 1}. ShortStraw ${r.cornerCandidates.length} → ${r.detected.length} góc qua kiểm tra hai thang · anchors [${r.protectedSources.join(', ')}] · spike [${r.flags.spikes.join(', ')}] · gap [${r.flags.gaps.join(', ')}]${r.detectorWarning ? ' · ' + r.detectorWarning : ''}`),
    ...(benchmarkReport ? Object.entries(benchmarkReport.methods).map(([key, r]) => `${key}: p50 ${number(r.p50)} · p95 ${number(r.p95)} · max ${number(r.max)} ms; 3 warmups + ${r.iterations} runs`) : [])
  ].join('\n') : 'Chưa có phép đo.';
  $('processed-caption').textContent = metrics ? `${EXPERIMENT_METHODS[method]} · ${metrics.corners} góc ứng viên · ${metrics.fallbackCount} nét giữ raw` : 'Đang xử lý trong worker…';
}

function request(kind = 'process') {
  if (busy && worker) { worker.terminate(); worker = null; }
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.id !== serial) return;
      busy = false; $('benchmark').disabled = false;
      if (data.error) { status(`Không xử lý được: ${data.error}. Raw vẫn giữ nguyên.`); return; }
      if (data.kind === 'benchmark') { benchmarkReport = data.result; showMeasurements(); status('Đã đo 20 lần sau 3 warmups cho mỗi method. Pipeline không gồm metrics/render.'); }
      else {
        report = data.result;
        const at = performance.now(); draw(); const renderMs = performance.now() - at;
        showMeasurements();
        const elapsed = performance.now() - requestStarted;
        status(`Đã xử lý ${sketch.strokes.length} nét · 3 methods + Auto + metrics ${number(report.totalMs, 1)} ms · render ${number(renderMs, 1)} ms · round-trip ${number(elapsed, 1)} ms.`);
      }
    };
    worker.onerror = () => { busy = false; $('benchmark').disabled = false; status('Worker lỗi. Raw được giữ nguyên; kiểm tra console hoặc tải lại trang.'); worker?.terminate(); worker = null; };
  }
  busy = true; requestStarted = performance.now(); $('benchmark').disabled = true;
  status(kind === 'benchmark' ? 'Đang đo lặp trong worker…' : 'Đang xử lý trong worker · raw không thay đổi…');
  worker.postMessage({ id: serial, kind, sketch, options: options() });
}

function schedule() {
  clearTimeout(timer); serial++; report = null; benchmarkReport = null; showMeasurements(); draw();
  $('benchmark').disabled = true; status('Đang chờ xử lý tham số mới · raw không thay đổi…');
  timer = setTimeout(() => request(), 100);
}

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const [value, title] of CASES) { const option = document.createElement('option'); option.value = value; option.textContent = title; $('fixture').append(option); }
$('load-fixture').onclick = () => {
  const name = $('fixture').value; setSketch(createFixture(name), CASES.find(c => c[0] === name)[2]);
};
$('new-sketch').onclick = () => setSketch(emptySketch(), 'Bản vẽ trống · kéo chuột trong Original; nét gốc tự lưu trong trình duyệt. Hoàn tác để phục hồi dữ liệu vừa thay.');
$('undo').onclick = () => { if (!history.length) return; sketch = history.pop(); persist(); refreshSketchControls(); schedule(); status('Đã hoàn tác; đang tính lại kết quả.'); };
$('export-raw').onclick = () => download('smartsketch-raw.json', sketch);
$('export-sketch').onclick = () => {
  try { download('smartsketch.json', exportSketch(sketch, report, method)); }
  catch (error) { status(error.message); }
};
$('export-report').onclick = () => { if (report) download('smartsketch-experiment.json', { raw: sketch, report, benchmark: benchmarkReport,
  environment: { userAgent: navigator.userAgent, devicePixelRatio, canvas: sketch.canvas, hardwareConcurrency: navigator.hardwareConcurrency },
  note: 'Synthetic correspondence metrics do not prove intent preservation.' }); };
$('import-file').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 15 * 1024 * 1024) throw new Error('JSON tối đa 15 MB.');
    const data = JSON.parse(await file.text()); setSketch(data, `Dữ liệu nhập: ${file.name}. Tọa độ giữ nguyên theo canvas 1000 × 600.`);
  } catch (error) { status(`Không nhập được: ${error.message}. Dữ liệu hiện tại vẫn giữ nguyên.`); }
  event.target.value = '';
};

for (const key of Object.keys(DEFAULTS)) {
  $(key).addEventListener(key === 'allowFlagged' ? 'change' : 'input', () => { updateOutputs(); schedule(); });
  if (key === 'allowFlagged') continue;
  const input = $(key + '-value');
  input.addEventListener('input', () => {
    input.setCustomValidity('');
    const value = numericParameter(input.value, Number(input.min), Number(input.max), key === 'strength' ? 100 : 1);
    if (value === null || !input.checkValidity()) {
      input.setCustomValidity(`Nhập giá trị hợp lệ trong [${input.min}, ${input.max}].`);
      status(`Giá trị ${key} chưa hợp lệ; chưa áp dụng thay đổi.`); return;
    }
    $(key).value = value; updateOutputs(); schedule();
  });
  input.addEventListener('change', () => input.reportValidity());
}
$('reset-params').onclick = () => {
  for (const [key, value] of Object.entries(DEFAULTS)) { if (key === 'allowFlagged') $(key).checked = value; else $(key).value = value; }
  document.querySelectorAll('.number-field input').forEach(input => input.setCustomValidity(''));
  updateOutputs(true); schedule();
};
document.querySelectorAll('input[name=method]').forEach(input => input.onchange = () => {
  method = input.value;
  document.body.dataset.method = method;
  if (method !== 'hybrid' && method !== 'auto') { $('anchor-mode').checked = false; $('original').classList.remove('anchor-mode'); $('processed').classList.remove('anchor-mode'); }
  $('method-note').textContent = method === 'auto' ? 'Tự chọn M1/M2/M3 theo hình học raw, không dùng nhãn GT. Chưa xác nhận tối ưu; Pipeline gồm chi phí thử cả ba.' : method === 'hybrid' ? 'Detector P01 + filter P03 + anchor policy của SmartSketch. Không phải IStraw đầy đủ.'
    : method === 'sg' ? 'SG bậc 2 từ P03, cửa sổ 5–21 điểm, áp dụng x(s), y(s). Boundary policy là adaptation.'
      : 'Baseline trung bình với cửa sổ 5–21 điểm. Không có bảo vệ góc ngoài endpoint.';
  draw(); showMeasurements();
});
for (const id of ['show-corners', 'show-samples', 'show-smooth', 'show-reference']) $(id).onchange = draw;
function setView(value) {
  overlay = value !== 'split'; diff = value === 'diff'; document.body.dataset.view = value;
  $('canvas-grid').classList.toggle('overlay', overlay);
  for (const name of ['split', 'overlay', 'diff']) $(name + '-view').setAttribute('aria-pressed', String(name === value));
  $('processed-title').textContent = diff ? 'Diff · Raw → Output' : overlay ? 'Original + Processed' : 'Processed Stroke'; draw();
}
$('split-view').onclick = () => setView('split'); $('overlay-view').onclick = () => setView('overlay'); $('diff-view').onclick = () => setView('diff');
$('diff-scale').onchange = draw;
$('stroke-width').oninput = () => { $('stroke-width-value').value = $('stroke-width').value; draw(); };
$('stroke-width-value').oninput = () => {
  const input = $('stroke-width-value');
  if (numericParameter(input.value, 0.5, 8) === null || !input.checkValidity()) return;
  $('stroke-width').value = input.value; draw();
};
$('stroke-width-value').onchange = () => $('stroke-width-value').reportValidity();
function expandCanvas(enabled) {
  if (pointer !== null || pan) return;
  document.body.classList.toggle('canvas-expanded', enabled);
  $('expand-canvas').setAttribute('aria-pressed', String(enabled));
  $('expand-canvas').textContent = enabled ? '⛶ Thu gọn · Esc' : '⛶ Mở rộng canvas';
  $('expand-canvas').focus();
}
$('expand-canvas').onclick = () => expandCanvas(!document.body.classList.contains('canvas-expanded'));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.body.classList.contains('canvas-expanded')) expandCanvas(false);
});
$('canvas-theme').onclick = () => {
  canvasTheme = canvasTheme === 'dark' ? 'paper' : 'dark';
  document.body.dataset.canvasTheme = canvasTheme;
  $('canvas-theme').setAttribute('aria-pressed', String(canvasTheme === 'dark'));
  $('canvas-theme').querySelector('span').textContent = canvasTheme === 'dark' ? 'Dark Grid' : 'Paper Mode';
  $('canvas-theme').title = canvasTheme === 'dark' ? 'Chuyển sang Paper Mode' : 'Chuyển sang Dark Grid'; draw();
};
$('anchor-mode').onchange = () => { for (const id of ['original', 'processed']) $(id).classList.toggle('anchor-mode', $('anchor-mode').checked); };
$('anchor-stroke').onchange = () => { $('anchor-index').max = Math.max(0, (sketch.strokes[Number($('anchor-stroke').value)]?.points.length ?? 1) - 1); };
$('toggle-anchor').onclick = () => {
  try { setSketch(toggleAnchor(sketch, Number($('anchor-stroke').value), Number($('anchor-index').value)), 'Anchor thủ công được cập nhật; chỉ dùng trong M3.'); }
  catch (error) { status(error.message); }
};
$('benchmark').onclick = () => { clearTimeout(timer); serial++; request('benchmark'); };

function coordinates(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return { ...canvasCoordinates(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height, view),
    t: Math.max(draft.at(-1)?.t ?? 0, event.timeStamp - startTime, 0) };
}
function changeZoom(factor, canvas = overlay ? $('processed') : $('original'), event) {
  if (pointer !== null || pan) return;
  const r = canvas.getBoundingClientRect();
  view = zoomCanvas(view, r.width, r.height, view.zoom * factor, event ? event.clientX - r.left : r.width / 2, event ? event.clientY - r.top : r.height / 2);
  draw();
}
$('zoom-in').onclick = () => changeZoom(1.25);
$('zoom-out').onclick = () => changeZoom(1 / 1.25);
$('zoom-fit').onclick = () => { if (pointer === null && !pan) { view = { zoom: 1, centerX: 500, centerY: 300 }; draw(); } };
$('pan-mode').onclick = () => {
  if (pointer !== null || pan) return;
  const enabled = $('pan-mode').getAttribute('aria-pressed') !== 'true';
  $('pan-mode').setAttribute('aria-pressed', String(enabled)); document.body.classList.toggle('pan-mode', enabled);
};
function moveView(dx, dy) {
  if (pointer !== null || pan) return;
  view.centerX = Math.max(0, Math.min(1000, view.centerX + dx * 40 / view.zoom));
  view.centerY = Math.max(0, Math.min(600, view.centerY + dy * 40 / view.zoom)); draw();
}
document.querySelectorAll('[data-pan]').forEach(button => { button.onclick = () => moveView(...button.dataset.pan.split(',').map(Number)); });
$('workspace').addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.target.closest('input, select, textarea, [contenteditable]')) return;
  if ((view.zoom <= 1 && $('pan-mode').getAttribute('aria-pressed') !== 'true') || pointer !== null || pan) return;
  const directions = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  const direction = directions[event.key.toLowerCase()]; if (!direction) return;
  event.preventDefault(); moveView(...direction);
});
function finish(event) {
  if (pan?.pointerId === event.pointerId) {
    const canvas = pan.canvas; pan = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    document.body.classList.remove('panning'); return;
  }
  if (pointer !== event.pointerId || !activeCanvas) return;
  if (event.type !== 'pointercancel') draft.push(coordinates(event, activeCanvas));
  const points = draft;
  try { if (activeCanvas.hasPointerCapture(pointer)) activeCanvas.releasePointerCapture(pointer); } catch { /* Capture may already be released by the browser. */ }
  pointer = null; draft = []; activeCanvas = null;
  if (points.length) {
    try { setSketch(addStroke(sketch, points, { ...captureMetadata, cancelled: event.type === 'pointercancel' })); }
    catch (error) { status(`${error.message} · nét đang vẽ không được thêm; dữ liệu cũ còn nguyên.`); draw(); }
  }
}
for (const canvas of [$('original'), $('processed')]) {
  canvas.tabIndex = 0;
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (event.deltaY) changeZoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, canvas, event);
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointer !== null || pan) return;
    if ($('pan-mode').getAttribute('aria-pressed') === 'true') {
      pan = { pointerId: event.pointerId, canvas, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId); canvas.focus(); document.body.classList.add('panning'); event.preventDefault(); return;
    }
    if (canvas.id === 'processed' && !overlay) return;
    if ($('anchor-mode').checked) {
      const q = coordinates(event, canvas), rect = canvas.getBoundingClientRect();
      let best = null, min = 18 / canvasViewport(rect.width, rect.height, view).scale;
      sketch.strokes.forEach((s, si) => s.points.forEach((p, pi) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < min) { min = d; best = [si, pi]; } }));
      if (best) setSketch(toggleAnchor(sketch, ...best), 'Đã bật/tắt manual anchor; raw tọa độ không đổi.'); else status('Không có raw point gần vị trí chọn.');
      return;
    }
    pointer = event.pointerId; activeCanvas = canvas; startTime = event.timeStamp; draft = [coordinates(event, canvas)];
    // startedAt (ms epoch) cho gom nét A9: t của điểm chỉ tính từ đầu nét nên không suy ra được thời gian nghỉ giữa hai nét.
    captureMetadata = { pointerType: event.pointerType, timestampUnit: 'ms', timestampOrigin: 'stroke-start', startedAt: performance.timeOrigin + event.timeStamp, devicePixelRatio,
      displayedCanvasWidth: canvas.getBoundingClientRect().width, clipping: 'clamp-to-canvas', dpi: 'unknown' };
    captureMetadata.viewport = canvasViewport(canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height, view);
    canvas.setPointerCapture(pointer); event.preventDefault(); draw();
  });
  canvas.addEventListener('pointermove', event => {
    if (pan?.pointerId === event.pointerId && pan.canvas === canvas) {
      const r = canvas.getBoundingClientRect(), scale = canvasViewport(r.width, r.height, view).scale;
      view.centerX = Math.max(0, Math.min(1000, view.centerX - (event.clientX - pan.x) / scale));
      view.centerY = Math.max(0, Math.min(600, view.centerY - (event.clientY - pan.y) / scale));
      pan.x = event.clientX; pan.y = event.clientY; draw(); return;
    }
    if (event.pointerId !== pointer || canvas !== activeCanvas) return;
    const events = event.getCoalescedEvents?.() ?? [event];
    for (const e of events.length ? events : [event]) {
      if (draft.length >= 100000) { status('Đạt giới hạn 100.000 điểm; hãy kết thúc nét và xuất raw.'); break; }
      draft.push(coordinates(e, canvas));
    }
    requestAnimationFrame(draw);
  });
  canvas.addEventListener('pointerup', finish); canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', event => { if (pointer === event.pointerId || pan?.pointerId === event.pointerId) finish({ pointerId: event.pointerId, type: 'pointercancel' }); });
}
new ResizeObserver(() => draw()).observe($('canvas-grid'));

try { const saved = localStorage.getItem(STORAGE); sketch = saved ? snapshot(JSON.parse(saved)) : snapshot(createFixture('corners')); }
catch (error) { savedError = error.message; sketch = snapshot(createFixture('corners')); }
$('case-description').textContent = savedError ? `Không đọc được autosave: ${savedError}. Bản lưu cũ không bị ghi đè.`
  : 'Bộ góc synthetic có seed · có thể vẽ thêm nét, hoặc nạp test case khác. Hoàn tác phục hồi dữ liệu bị thay.';
refreshSketchControls(); updateOutputs();
if (savedError) $('save-status').textContent = 'Autosave cũ chưa đọc được · không ghi đè';
schedule();

function setAppMode(nextMode) {
  document.body.dataset.appMode = nextMode;
  $('mode-draw')?.setAttribute('aria-pressed', String(nextMode === 'draw'));
  $('mode-lab')?.setAttribute('aria-pressed', String(nextMode === 'lab'));
  if (nextMode === 'lab') draw();
  else drawController?.render();
}

const drawController = initDrawMode({
  onSendToLab(nextSketch) {
    setSketch(nextSketch, 'Nét nạp từ Chế độ Vẽ · kiểm nghiệm M1/M2/M3 và Auto.');
    setAppMode('lab');
  },
});

$('mode-draw')?.addEventListener('click', () => setAppMode('draw'));
$('mode-lab')?.addEventListener('click', () => setAppMode('lab'));
