import { atArc, mapRaw } from './geometry.js';
import { canvasViewport, differenceVectors, magnifiedDifference, CANVAS_COLORS } from './view.js';

function line(ctx, points, color, width = 2, dashed = false) {
  if (!points.length) return;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.setLineDash(dashed ? [7, 7] : []);
  ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke(); ctx.setLineDash([]);
  if (points.length === 1) { ctx.beginPath(); ctx.arc(points[0].x, points[0].y, width * 1.5, 0, Math.PI * 2); ctx.fill(); }
}

export function renderCanvas(canvas, sketch, entry, { original = false, overlay = false, diff = false, diffScale = 1, differences = [], view, strokeWidth = 2, theme = 'dark', samples = false, corners = true, regions = true, reference = false, draft = [] } = {}) {
  const colors = CANVAS_COLORS[theme];
  const rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(rect.width * dpr)), height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, width, height);
  const v = canvasViewport(rect.width, rect.height, view);
  ctx.setTransform(v.scale * dpr, 0, 0, v.scale * dpr, v.x * dpr, v.y * dpr);
  ctx.strokeStyle = colors.frame; ctx.lineWidth = 1; ctx.strokeRect(0, 0, 1000, 600);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  sketch.strokes.forEach((stroke, index) => {
    const result = entry?.results[index];
    if (reference && stroke.reference) line(ctx, stroke.reference, colors.reference, 1.6, true);
    if (original || overlay) line(ctx, stroke.points, colors.raw, strokeWidth, overlay);
    if (!original && result) {
      if (regions && !diff && !result.fallback) {
        for (let i = 1; i < result.output.length; i++) if (result.mask[i] || result.mask[i - 1])
          line(ctx, [result.output[i - 1], result.output[i]], colors.region, Math.max(13, strokeWidth + 8));
      }
      const profile = diff ? differences[index] : null;
      if (profile) {
        ctx.strokeStyle = colors.diff; ctx.lineWidth = strokeWidth + 5; ctx.beginPath();
        for (let i = 1; i < profile.pairs.length; i++) {
          const a = profile.pairs[i - 1], b = profile.pairs[i];
          if (Math.max(a.delta, b.delta) >= 0.1) { ctx.moveTo(a.to.x, a.to.y); ctx.lineTo(b.to.x, b.to.y); }
        }
        ctx.stroke();
        if (diffScale > 1) line(ctx, profile.pairs.map(p => magnifiedDifference(p, diffScale)), colors.diff, 1.6, true);
      }
      if (theme === 'dark') { ctx.shadowColor = colors.processed; ctx.shadowBlur = 3; }
      line(ctx, result.output, colors.processed, strokeWidth); ctx.shadowBlur = 0;
      if (diff) for (const vector of differenceVectors(stroke.points, result.output)) {
        const tip = magnifiedDifference(vector, diffScale);
        line(ctx, [vector.from, tip], colors.diff, 1.7);
        ctx.fillStyle = colors.diff; ctx.beginPath(); ctx.arc(tip.x, tip.y, 2, 0, Math.PI * 2); ctx.fill();
      }
      if (profile?.maximum?.delta >= 0.1) {
        const { to, delta } = profile.maximum;
        ctx.strokeStyle = colors.diff; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(to.x, to.y, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.font = '12px monospace';
        const text = `Max ${delta.toFixed(3)} px`, x = Math.max(4, Math.min(850, to.x + 14)), y = Math.max(20, Math.min(580, to.y - 14));
        ctx.fillStyle = colors.fill; ctx.fillRect(x - 3, y - 13, ctx.measureText(text).width + 6, 18);
        ctx.fillStyle = colors.diff; ctx.fillText(text, x, y);
      }
      if (samples) for (const p of result.sampled) {
        ctx.beginPath(); ctx.fillStyle = colors.sample; ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (corners && result) {
      const mapped = mapRaw(stroke.points);
      ctx.lineWidth = 2; ctx.strokeStyle = colors.corner;
      for (const source of result.detected) {
        const p = original ? mapped[source] : atArc(result.output, mapped[source].s);
        if (p) { ctx.fillStyle = colors.fill; ctx.fillRect(p.x - 5, p.y - 5, 10, 10); ctx.strokeRect(p.x - 5, p.y - 5, 10, 10); }
      }
    }
    for (const source of stroke.anchors ?? []) {
      const p = stroke.points[source];
      ctx.strokeStyle = colors.anchor; ctx.fillStyle = colors.fill; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x + 7, p.y); ctx.lineTo(p.x, p.y + 7); ctx.lineTo(p.x - 7, p.y); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (result) for (const source of [...new Set([...result.flags.spikes, ...result.flags.gaps])]) {
      const p = stroke.points[source]; ctx.strokeStyle = colors.flag; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.stroke();
    }
  });
  line(ctx, draft, colors.raw, strokeWidth);
}
