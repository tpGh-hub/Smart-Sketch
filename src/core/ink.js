// Độ dày nét theo lực nhấn (bút cảm ứng) hoặc theo tốc độ vẽ (chuột): chậm thì đậm, nhanh thì thanh. Chỉ ảnh hưởng hiển thị.
const SPEED_MAX = 2.5; // px/ms: từ tốc độ này trở lên nét mảnh nhất

const smoothValues = (v, half) => v.map((_, i) => {
  let s = 0, n = 0;
  for (let j = Math.max(0, i - half); j <= Math.min(v.length - 1, i + half); j++) { s += v[j]; n++; }
  return s / n;
});

/**
 * @param {{x:number,y:number,t?:number,source:number}[]} output nét đã làm mượt (có source là chỉ số raw, có thể lẻ)
 * @param {{p?:number}[]} raw điểm gốc; có p (event.pressure) khi là bút cảm ứng
 * @returns {number[]|null} độ dày từng điểm của output, hoặc null nếu không đủ dữ liệu (dùng nét đều)
 */
export function strokeWidths(output, raw = [], { min = 1.4, max = 4.6 } = {}) {
  if (!Array.isArray(output) || output.length < 3) return null;
  const hasPressure = raw.length > 1 && raw.every(p => Number.isFinite(p.p)) && new Set(raw.map(p => p.p)).size > 1;
  let w;
  if (hasPressure) {
    w = output.map(o => {
      const i = Math.min(raw.length - 1, Math.max(0, Math.floor(o.source))), j = Math.min(raw.length - 1, i + 1), f = o.source - i;
      return min + (max - min) * Math.min(1, Math.max(0, raw[i].p * (1 - f) + raw[j].p * f));
    });
  } else {
    if (!output.every(p => Number.isFinite(p.t))) return null;
    let v = output.map((p, i) => (i ? Math.hypot(p.x - output[i - 1].x, p.y - output[i - 1].y) / Math.max(p.t - output[i - 1].t, 1) : 0));
    v[0] = v[1];
    v = smoothValues(v, 5);
    w = v.map(s => max - (max - min) * Math.min(1, s / SPEED_MAX));
  }
  return smoothValues(w, 2);
}
