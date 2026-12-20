import { distance, mapRaw, atSource, atArc, pathLength, correspondenceErrors } from '../core/geometry.js';

export function roughness(points) {
  let turning = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    if (distance(a, b) && distance(b, c)) turning += Math.abs(Math.atan2(
      (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x),
      (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)));
  }
  return pathLength(points) ? turning / pathLength(points) : 0;
}

export function matchCorners(points, detected, labels, tolerance = 8) {
  const mapped = mapRaw(points), available = new Set(labels);
  let tp = 0;
  for (const source of detected) {
    const at = atSource(mapped, source);
    let best = null, error = Infinity;
    for (const label of available) {
      const d = Math.abs(mapped[label].s - at.s);
      if (d <= tolerance && d < error) { best = label; error = d; }
    }
    if (best !== null) { tp++; available.delete(best); }
  }
  const fp = detected.length - tp, fn = labels.length - tp;
  return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null, f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null };
}

export function evaluateStroke(stroke, result) {
  const raw = mapRaw(stroke.points), output = result.output;
  const deviation = correspondenceErrors(raw, output);
  const reference = stroke.reference ? stroke.reference.map((p, i) => ({ ...p, s: raw[i].s, source: i })) : null;
  let endpoint = 0;
  if (raw.length && output.length) endpoint = Math.max(distance(raw[0], output[0]), distance(raw.at(-1), output.at(-1)));
  const corner = stroke.cornerLabels ? matchCorners(stroke.points, result.detected, stroke.cornerLabels) : null;
  const drift = stroke.cornerLabels?.length ? Math.max(...stroke.cornerLabels.map(i => distance(raw[i], atArc(output, raw[i].s)))) : null;
  const detailAmplitude = points => {
    let min = Infinity, max = -Infinity;
    for (const p of points) { min = Math.min(min, p.y); max = Math.max(max, p.y); }
    return max - min;
  };
  const amplitudeRatio = stroke.detail === 'wave' && reference && detailAmplitude(reference) > 0
    ? detailAmplitude(output) / detailAmplitude(reference) : null;
  return { deviationRms: deviation.rms, deviationMax: deviation.max, endpointError: endpoint,
    groundTruthRmse: reference ? correspondenceErrors(reference, output).rms : null,
    rawGroundTruthRmse: reference ? correspondenceErrors(reference, raw).rms : null,
    roughness: roughness(output), length: pathLength(output), rawLength: pathLength(raw), corner,
    cornerDrift: drift, amplitudeRatio,
    closedGap: raw.length > 1 && distance(raw[0], raw.at(-1)) === 0 ? distance(output[0], output.at(-1)) : null,
    outlier: stroke.outlierLabels ? {
      tp: result.flags.spikes.filter(i => stroke.outlierLabels.includes(i)).length,
      fp: result.flags.spikes.filter(i => !stroke.outlierLabels.includes(i)).length,
      fn: stroke.outlierLabels.filter(i => !result.flags.spikes.includes(i)).length
    } : null };
}

export function evaluateSketch(sketch, results) {
  const started = performance.now();
  const perStroke = sketch.strokes.map((s, i) => evaluateStroke(s, results[i]));
  const mean = key => {
    const values = perStroke.map(m => m[key]).filter(v => v !== null);
    return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
  };
  const maximum = key => perStroke.reduce((m, row) => Math.max(m, row[key] ?? 0), 0);
  const counts = perStroke.reduce((s, r) => {
    if (r.corner) { s.tp += r.corner.tp; s.fp += r.corner.fp; s.fn += r.corner.fn; s.labeled++; }
    return s;
  }, { tp: 0, fp: 0, fn: 0, labeled: 0 });
  const junctions = (sketch.junctions ?? []).map(pair => {
    const endpoints = pair.map(([stroke, source]) => atArc(results[stroke].output, mapRaw(sketch.strokes[stroke].points)[source].s));
    return distance(...endpoints);
  });
  return { perStroke, deviationRms: mean('deviationRms'), deviationMax: maximum('deviationMax'),
    endpointError: maximum('endpointError'), groundTruthRmse: mean('groundTruthRmse'), rawGroundTruthRmse: mean('rawGroundTruthRmse'),
    roughness: mean('roughness'), cornerDrift: perStroke.some(m => m.cornerDrift !== null) ? maximum('cornerDrift') : null,
    cornerF1: counts.labeled && 2 * counts.tp + counts.fp + counts.fn ? 2 * counts.tp / (2 * counts.tp + counts.fp + counts.fn) : null,
    cornerCounts: counts, junctionGap: junctions.length ? Math.max(...junctions) : null,
    amplitudeRatio: mean('amplitudeRatio'), rawPoints: sketch.strokes.reduce((sum, s) => sum + s.points.length, 0),
    sampledPoints: results.reduce((sum, r) => sum + r.sampled.length, 0), outputPoints: results.reduce((sum, r) => sum + r.output.length, 0),
    corners: results.reduce((sum, r) => sum + r.detected.length, 0),
    fallbackCount: results.filter(r => r.fallback).length,
    flags: results.reduce((sum, r) => sum + r.flags.spikes.length + r.flags.gaps.length, 0),
    pipelineMs: results.reduce((sum, r) => sum + r.timings.total, 0), metricsMs: performance.now() - started };
}

export function percentile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)] ?? 0;
}

export function samplingDifference(first, second) {
  if (!first.length || !second.length) return null;
  const parameterize = points => {
    const mapped = mapRaw(points), length = mapped.at(-1).s;
    return mapped.map(p => ({ ...p, source: length ? p.s / length : 0 }));
  };
  const a = parameterize(first), b = parameterize(second);
  let sum = 0;
  for (let i = 0; i <= 200; i++) sum += distance(atSource(a, i / 200), atSource(b, i / 200)) ** 2;
  return Math.sqrt(sum / 201);
}
