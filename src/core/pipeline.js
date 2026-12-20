import { validatePoints, mapRaw, correspondenceErrors, atSource } from './geometry.js';
import { resample } from './resample.js';
import { smooth } from './filters.js';
import { shortStraw, stableCorner } from './corners.js';
import { flagSuspicious } from './flags.js';

export const DEFAULTS = Object.freeze({ spacing: 2, strength: 1, windowSize: 7, maxDisplacement: 6, strawThreshold: 0.95,
  lineThreshold: 0.95, outlierSigma: 6, allowFlagged: false });
export const METHODS = Object.freeze({ ma: 'M1 · Moving average', sg: 'M2 · Savitzky–Golay', hybrid: 'M3 · ShortStraw + SG' });

export function validateOptions(options) {
  const o = { ...DEFAULTS, ...options };
  for (const [key, min, max] of [['spacing', 0.25, 20], ['strength', 0, 1], ['maxDisplacement', 0, 100],
    ['strawThreshold', 0.5, 1], ['lineThreshold', 0.8, 0.9999], ['outlierSigma', 2, 20]]) {
    if (!Number.isFinite(o[key]) || o[key] < min || o[key] > max) throw new Error(`Tham số ${key} ngoài [${min}, ${max}].`);
  }
  if (typeof o.allowFlagged !== 'boolean') throw new Error('allowFlagged phải là boolean.');
  if (!Number.isInteger(o.windowSize) || o.windowSize < 5 || o.windowSize > 21 || o.windowSize % 2 === 0) throw new Error('Cửa sổ lọc phải là số lẻ từ 5 đến 21.');
  return o;
}

export function processStroke(stroke, method = 'hybrid', options = {}) {
  if (!METHODS[method]) throw new Error('Phương pháp không hợp lệ.');
  const o = validateOptions(options), started = performance.now(), timings = {};
  validatePoints(stroke.points);
  // Retain duplicate source knots for exact anchors; resampling skips zero-length edges.
  const raw = stroke.points, prepared = mapRaw(raw);
  const anchors = stroke.anchors ?? [];
  if (!Array.isArray(anchors) || anchors.some(i => !Number.isInteger(i) || i < 0 || i >= raw.length)) throw new Error('Anchor phải là raw index hợp lệ.');
  const flags = flagSuspicious(prepared, o.outlierSigma);
  flags.spikes = flags.spikes.map(i => prepared[i].source);
  flags.gaps = flags.gaps.map(i => prepared[i].source);
  timings.preprocess = performance.now() - started;
  let sampled = prepared.map(p => ({ ...p })), candidate = sampled, mask = sampled.map(() => false), detected = [], cornerCandidates = [], protectedSources = [], reason = null, detectorWarning = null;
  const fallback = message => { reason = message; };
  if (raw.length > 10000) fallback('Nét >10.000 điểm: giữ raw (work budget).');
  else if ((flags.spikes.length || flags.gaps.length) && !o.allowFlagged) fallback('Nghi spike/gap: giữ raw; bật chế độ thí nghiệm để khảo sát.');
  else if (prepared.length > 2) {
    try {
      let at = performance.now();
      let detector;
      try { detector = shortStraw(prepared, o); }
      catch (error) {
        if (method === 'hybrid') throw error;
        detector = { sources: [] }; detectorWarning = `Detector không chạy: ${error.message}`;
      }
      detected = [...new Set(detector.sources.map(source => {
        let lo = 0, hi = prepared.length - 1;
        while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (prepared[mid].source < source) lo = mid + 1; else hi = mid; }
        const a = prepared[Math.max(0, lo - 1)], b = prepared[lo];
        const targetS = atSource(prepared, source).s;
        return Math.abs(a.s - targetS) <= Math.abs(b.s - targetS) ? a.source : b.source;
      }))].filter(i => i > 0 && i < raw.length - 1).sort((a, b) => a - b);
      cornerCandidates = detected;
      const span = Math.max(24, 4 * o.spacing * (o.windowSize - 1));
      detected = detected.filter(source => stableCorner(prepared, source, span));
      timings.detector = performance.now() - at;
      // All methods expose the same detector for inspection; only M3 uses its anchors.
      protectedSources = method === 'hybrid' ? [...new Set([...detected, ...anchors])].sort((a, b) => a - b) : [];
      const splits = [prepared[0], ...protectedSources.map(i => atSource(prepared, i)), prepared.at(-1)]
        .filter((p, i, all) => i === 0 || p.source > all[i - 1].source);
      sampled = []; candidate = []; mask = [];
      let resampleTime = 0, filterTime = 0;
      for (let k = 1; k < splits.length; k++) {
        const a = splits[k - 1], b = splits[k];
        const segment = [a, ...prepared.filter(p => p.source > a.source && p.source < b.source), b];
        at = performance.now();
        const r = resample(segment, o.spacing, 12000 - sampled.length);
        resampleTime += performance.now() - at;
        at = performance.now();
        const filtered = smooth(r, method, o.strength, o.windowSize);
        filterTime += performance.now() - at;
        const offset = sampled.length ? 1 : 0;
        sampled.push(...r.slice(offset)); candidate.push(...filtered.output.slice(offset)); mask.push(...filtered.mask.slice(offset));
      }
      timings.resample = resampleTime; timings.filter = filterTime;
      if (candidate.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))
        || correspondenceErrors(mapRaw(raw), candidate).max > o.maxDisplacement + 1e-9)
        fallback('Vượt displacement budget: giữ raw.');
    } catch (error) { fallback(error.message); }
  }
  const output = reason ? mapRaw(raw) : candidate;
  const result = { id: stroke.id, method, options: o, output, sampled, candidate, mask: reason ? sampled.map(() => false) : mask,
    detected, cornerCandidates, protectedSources, flags, fallback: reason, detectorWarning, timings };
  timings.total = performance.now() - started;
  return result;
}
