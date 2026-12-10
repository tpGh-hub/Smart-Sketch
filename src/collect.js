import { canvasViewport, canvasCoordinates } from './view.js';

const GEOMETRY_TASKS = [
  ['circle', 'Hình tròn'],
  ['triangle', 'Tam giác'],
  ['square', 'Hình vuông / chữ nhật'],
  ['hexagon', 'Lục giác'],
  ['octagon', 'Bát giác'],
  ['line', 'Đoạn thẳng'],
  ['zigzag', 'Zíc zắc'],
  ['star', 'Ngôi sao'],
  ['diamond', 'Hình thoi'],
];

const OBJECT_TASKS = [
  ['house', 'Ngôi nhà'],
  ['cat', 'Con mèo'],
  ['tree', 'Cái cây'],
  ['fish', 'Con cá'],
  ['crown', 'Vương miện'],
];

const TWO_SHAPE_SCENARIOS = [
  {
    name: 'two_shape_far_triangle_square',
    title: '2 hình cách xa: Tam giác (trái) + Hình vuông (phải)',
    hint: 'Vẽ Tam giác bên trái (có thể nhiều nét) → bấm "Sang Hình 2" → vẽ Hình vuông bên phải.',
  },
  {
    name: 'two_shape_delayed_circle_cross',
    title: '2 hình nghỉ > 3 giây: Hình tròn → nghỉ 3s → Đường thẳng / X',
    hint: 'Vẽ Hình tròn → bấm "Sang Hình 2", chờ ~3 giây → vẽ tiếp hình thứ 2 gần đó.',
  },
  {
    name: 'two_shape_house_tree',
    title: '2 hình vật thể: Ngôi nhà + Cái cây',
    hint: 'Vẽ Ngôi nhà → bấm "Sang Hình 2" → vẽ Cái cây bên cạnh.',
  },
];

function buildQueue(mode) {
  const reps = mode === 'full' ? 3 : 1;
  const queue = [];
  for (let rep = 1; rep <= reps; rep++) {
    for (const [label, vi] of [...GEOMETRY_TASKS, ...OBJECT_TASKS]) {
      queue.push({
        kind: 'single',
        label,
        rep,
        title: `Vẽ: ${vi} (${label})${reps > 1 ? ` · Lần ${rep}/${reps}` : ''}`,
        hint: 'Vẽ tự nhiên bằng chuột (có thể vẽ 1 nét hoặc nhiều nét rời), xong bấm "Lưu & Tiếp".',
      });
    }
  }
  for (const sc of TWO_SHAPE_SCENARIOS) {
    queue.push({
      kind: 'twoShape',
      scenarioName: sc.name,
      title: `Kịch bản E4 · ${sc.title}`,
      hint: sc.hint,
    });
  }
  return queue;
}

function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function initCollector() {
  const $ = id => document.getElementById(id);
  const canvas = $('collect-canvas');
  if (!canvas) return;

  let mode = $('collect-mode').value;
  let queue = buildQueue(mode);
  let index = 0;
  let currentStrokes = []; // { id, points, capture, shapeIdx }
  let activeShapeIdx = 0;
  let draft = null;
  let startTime = 0;
  let captureMeta = null;
  let activePointer = null;

  const savedByIndex = new Map(); // queueIndex -> { kind: 'single'|'twoShape', data }

  const getCollectedArrays = () => {
    const samples = [];
    const twoShapeScenarios = [];
    for (let i = 0; i < queue.length; i++) {
      const entry = savedByIndex.get(i);
      if (!entry) continue;
      if (entry.kind === 'single') samples.push(entry.data);
      else twoShapeScenarios.push(entry.data);
    }
    return { samples, twoShapeScenarios };
  };

  const setStatus = text => { $('collect-status').textContent = text; };

  function currentTask() {
    return queue[index] ?? null;
  }

  function renderJumpOptions() {
    const sel = $('collect-jump');
    if (!sel) return;
    sel.innerHTML = '';
    queue.forEach((q, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      const mark = savedByIndex.has(i) ? '✓ ' : '';
      const shortTitle = q.title.replace(/^Vẽ:\s*|^Kịch bản E4 ·\s*/, '');
      opt.textContent = `${mark}${i + 1}. ${shortTitle}`;
      sel.appendChild(opt);
    });
    if (index < queue.length) sel.value = String(index);
  }

  function updateUI() {
    const task = currentTask();
    const total = queue.length;
    const doneCount = savedByIndex.size;
    $('collect-download').disabled = doneCount === 0;
    $('collect-download').textContent = `Tải JSON (${doneCount} mẫu)`;
    renderJumpOptions();

    if (!task) {
      $('collect-progress').textContent = `Hoàn tất ${total}/${total}`;
      $('collect-prompt-title').textContent = 'Đã hoàn thành toàn bộ lượt vẽ!';
      $('collect-prompt-hint').textContent = 'Bấm "Tải JSON" để lưu file dữ liệu của bạn, hoặc chọn lượt ở "Chuyển tới".';
      $('collect-switch-shape').hidden = true;
      $('collect-undo-stroke').disabled = true;
      $('collect-clear-task').disabled = true;
      $('collect-skip').disabled = true;
      $('collect-next').disabled = true;
      return;
    }

    $('collect-progress').textContent = `Lượt ${index + 1} / ${total}`;
    $('collect-prompt-title').textContent = task.title;
    $('collect-prompt-hint').textContent = task.hint;
    $('collect-skip').disabled = index >= total - 1;

    const isTwo = task.kind === 'twoShape';
    $('collect-switch-shape').hidden = !isTwo;
    const hasShape0 = currentStrokes.some(s => s.shapeIdx === 0);
    const hasShape1 = currentStrokes.some(s => s.shapeIdx === 1);
    $('collect-switch-shape').disabled = activeShapeIdx === 1 || !hasShape0;
    $('collect-switch-shape').textContent = activeShapeIdx === 0
      ? 'Đang vẽ Hình 1 → Sang Hình 2'
      : '✓ Đang vẽ Hình 2';

    $('collect-undo-stroke').disabled = !currentStrokes.length;
    $('collect-clear-task').disabled = !currentStrokes.length;
    const consentOk = $('collect-consent').checked;
    const readyToSave = consentOk && (isTwo ? (hasShape0 && hasShape1) : currentStrokes.length > 0);
    $('collect-next').disabled = !readyToSave;
  }

  function render() {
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
    const v = canvasViewport(rect.width, rect.height, { zoom: 1, centerX: 500, centerY: 300 });
    ctx.setTransform(v.scale * dpr, 0, 0, v.scale * dpr, v.x * dpr, v.y * dpr);

    ctx.strokeStyle = '#34404a';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, 1000, 600);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawPolyline = (pts, color, width = 2.6) => {
      if (!pts.length) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (pts.length === 1) ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
      ctx.stroke();
    };

    for (const s of currentStrokes) {
      const color = s.shapeIdx === 1 ? '#f5b971' : '#85e7c5';
      drawPolyline(s.points, color, 2.8);
    }
    if (draft?.length) {
      drawPolyline(draft, activeShapeIdx === 1 ? '#ffd8a8' : '#b7f5de', 2.4);
    }
  }

  function getCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      ...canvasCoordinates(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height, { zoom: 1, centerX: 500, centerY: 300 }),
      t: draft ? Math.max(draft.at(-1).t ?? 0, event.timeStamp - startTime, 0) : 0,
    };
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || activePointer !== null || !currentTask()) return;
    if (!$('collect-consent').checked) {
      setStatus('Vui lòng tick ô đồng ý lưu tọa độ ẩn danh trước khi vẽ.');
      return;
    }
    const pt = getCoords(event);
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
    render();
  });

  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== activePointer || !draft) return;
    const events = event.getCoalescedEvents?.() ?? [event];
    for (const e of events.length ? events : [event]) {
      if (draft.length >= 10000) break;
      draft.push(getCoords(e));
    }
    requestAnimationFrame(render);
  });

  function finishPointer(event) {
    if (event.pointerId !== activePointer) return;
    try { if (canvas.hasPointerCapture(activePointer)) canvas.releasePointerCapture(activePointer); } catch { /* ignore */ }
    activePointer = null;
    if (!draft || !draft.length) return;
    if (event.type !== 'pointercancel') draft.push(getCoords(event));

    const task = currentTask();
    const writerId = ($('collect-writer').value || 'w01').trim();
    const id = `${writerId}-${index}-${currentStrokes.length}-${Date.now()}`;
    currentStrokes.push({
      id,
      points: draft,
      capture: captureMeta,
      shapeIdx: activeShapeIdx,
    });
    draft = null;
    setStatus(
      task.kind === 'twoShape' && activeShapeIdx === 0
        ? 'Đã ghi nét cho Hình 1 · Vẽ tiếp Hình 1 hoặc bấm "Sang Hình 2".'
        : `Đã ghi ${currentStrokes.length} nét cho lượt hiện tại.`,
    );
    updateUI();
    render();
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  $('collect-switch-shape').onclick = () => {
    activeShapeIdx = 1;
    setStatus('Đang ghi Hình 2 (vẽ tiếp hình thứ 2 vào khung).');
    updateUI();
  };

  $('collect-undo-stroke').onclick = () => {
    if (!currentStrokes.length) return;
    const removed = currentStrokes.pop();
    if (!currentStrokes.some(s => s.shapeIdx === 1) && removed.shapeIdx === 1) {
      activeShapeIdx = currentStrokes.some(s => s.shapeIdx === 0) ? 1 : 0;
    }
    updateUI();
    render();
  };

  $('collect-clear-task').onclick = () => {
    currentStrokes = [];
    activeShapeIdx = 0;
    updateUI();
    render();
    setStatus('Đã xóa lượt hiện tại để vẽ lại.');
  };

  function buildExportPayload() {
    const writerId = ($('collect-writer').value || 'w01').trim();
    const { samples, twoShapeScenarios } = getCollectedArrays();
    return {
      version: 1,
      source: 'SmartSketch V9 Mouse Collector',
      writerId,
      mode,
      exportedAt: new Date().toISOString(),
      canvas: { width: 1000, height: 600 },
      samples,
      twoShapeScenarios,
    };
  }

  $('collect-next').onclick = () => {
    const task = currentTask();
    if (!task) return;
    const writerId = ($('collect-writer').value || 'w01').trim();
    const cleanStrokes = currentStrokes.map(({ id, points, capture }) => ({ id, points, capture }));

    if (task.kind === 'single') {
      savedByIndex.set(index, {
        kind: 'single',
        data: {
          id: `${writerId}-${task.label}-${task.rep}`,
          writerId,
          label: task.label,
          rep: task.rep,
          strokes: cleanStrokes,
          points: cleanStrokes.flatMap(s => s.points.map(({ x, y }) => ({ x, y }))),
          strokeToShape: cleanStrokes.map(() => 0),
        },
      });
    } else {
      const g0 = currentStrokes.filter(s => s.shapeIdx === 0).map(s => s.id);
      const g1 = currentStrokes.filter(s => s.shapeIdx === 1).map(s => s.id);
      savedByIndex.set(index, {
        kind: 'twoShape',
        data: {
          name: `${writerId}_${task.scenarioName}`,
          writerId,
          strokes: cleanStrokes,
          strokeToShape: currentStrokes.map(s => s.shapeIdx),
          expectedGroups: [g0, g1],
        },
      });
    }

    currentStrokes = [];
    activeShapeIdx = 0;
    index++;
    if (index >= queue.length) {
      const payload = buildExportPayload();
      downloadJson(`mouse_drawings_${writerId}.json`, payload);
      setStatus(`Hoàn tất! Đã tải file mouse_drawings_${writerId}.json.`);
    } else {
      setStatus(`Đã lưu mẫu · Tiếp tục lượt ${index + 1}/${queue.length}.`);
    }
    updateUI();
    render();
  };

  $('collect-skip').onclick = () => {
    if (index >= queue.length - 1) return;
    currentStrokes = [];
    activeShapeIdx = 0;
    index++;
    updateUI();
    render();
    setStatus(`Đã chuyển tới lượt ${index + 1}/${queue.length}.`);
  };

  $('collect-jump').onchange = event => {
    const targetIdx = Number(event.target.value);
    if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= queue.length) return;
    currentStrokes = [];
    activeShapeIdx = 0;
    index = targetIdx;
    updateUI();
    render();
    setStatus(`Đã nhảy tới lượt ${index + 1}/${queue.length}.`);
  };

  $('collect-download').onclick = () => {
    const writerId = ($('collect-writer').value || 'w01').trim();
    downloadJson(`mouse_drawings_${writerId}.json`, buildExportPayload());
    setStatus(`Đã tải mouse_drawings_${writerId}.json.`);
  };

  $('collect-restart').onclick = () => {
    mode = $('collect-mode').value;
    queue = buildQueue(mode);
    index = 0;
    currentStrokes = [];
    activeShapeIdx = 0;
    savedByIndex.clear();
    updateUI();
    render();
    setStatus('Đã đặt lại phiên thu thập mới.');
  };

  $('collect-mode').onchange = () => {
    if (savedByIndex.size) {
      $('collect-mode').value = mode;
      setStatus('Đã lưu mẫu hiện tại — bấm "Bắt đầu lại" nếu muốn đổi gói thu từ đầu.');
      return;
    }
    mode = $('collect-mode').value;
    queue = buildQueue(mode);
    index = 0;
    updateUI();
    render();
  };

  $('collect-consent').onchange = updateUI;
  new ResizeObserver(() => render()).observe(canvas);
  updateUI();
  render();
}

initCollector();
