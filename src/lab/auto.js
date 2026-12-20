import { distance, pathLength } from '../core/geometry.js';

// Heuristic for this prototype; thresholds require validation on real mouse strokes.
export function selectAutomatic(stroke, candidates) {
  const started = performance.now(), points = stroke.points;
  const length = pathLength(points);
  const straightness = length ? distance(points[0], points.at(-1)) / length : 0;
  let selected, reason;
  if (candidates.sg.detectorWarning) {
    selected = 'hybrid'; reason = 'Detector không đủ dữ liệu/budget: giữ raw thay vì đoán loại nét.';
  } else if (stroke.anchors?.length || candidates.hybrid.detected.length) {
    selected = 'hybrid'; reason = 'Có anchor hoặc góc qua kiểm tra hai thang: ưu tiên ghim mốc bằng M3.';
  } else if (points.length < 5 || !length) {
    selected = 'sg'; reason = 'Nét ngắn hoặc suy biến: không đủ cửa sổ lọc, giữ cấu trúc đầu/cuối.';
  } else if (length && straightness >= 0.995) {
    selected = 'ma'; reason = 'Chord/path ≥ 0.995, gần thẳng: thử baseline M1.';
    if (candidates.ma.fallback && !candidates.sg.fallback) {
      selected = 'sg'; reason = 'M1 không đạt kiểm tra an toàn; M2 đạt: chọn M2.';
    }
  } else {
    selected = 'sg'; reason = 'Không có góc ứng viên, chưa gần thẳng: chọn M2.';
  }
  const result = candidates[selected];
  const selection = { selected, reason, straightness, candidateCorners: candidates.hybrid.cornerCandidates?.length ?? candidates.hybrid.detected.length,
    acceptedCorners: candidates.hybrid.detected.length,
    outcome: result.fallback ? 'raw' : 'processed' };
  // Charge all three candidate pipelines, not just the selected candidate.
  const total = Object.values(candidates).reduce((sum, r) => sum + r.timings.total, 0) + performance.now() - started;
  return { ...result, method: 'auto', selection, timings: { ...result.timings, total } };
}
