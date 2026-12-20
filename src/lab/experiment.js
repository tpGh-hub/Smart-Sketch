import { METHODS, validateOptions, processStroke } from '../core/pipeline.js';
import { evaluateSketch, percentile, samplingDifference } from './metrics.js';
import { validateSketch } from './store.js';
import { selectAutomatic } from './auto.js';

export const EXPERIMENT_METHODS = Object.freeze({ auto: 'AUTO · Tự động', ...METHODS });

function automaticResults(sketch, methods) {
  return sketch.strokes.map((stroke, i) => selectAutomatic(stroke,
    Object.fromEntries(Object.keys(METHODS).map(key => [key, methods[key].results[i]]))));
}

export function runExperiment(sketch, options) {
  validateSketch(sketch); const parameters = validateOptions(options), started = performance.now();
  const methods = {};
  for (const method of Object.keys(METHODS)) {
    const results = sketch.strokes.map(stroke => processStroke(stroke, method, parameters));
    const metrics = evaluateSketch(sketch, results);
    if (sketch.challenge === 'sampling' && results.length === 2) metrics.samplingRmse = samplingDifference(results[0].output, results[1].output);
    methods[method] = { results, metrics };
  }
  const results = automaticResults(sketch, methods);
  const metrics = evaluateSketch(sketch, results);
  if (sketch.challenge === 'sampling' && results.length === 2) metrics.samplingRmse = samplingDifference(results[0].output, results[1].output);
  methods.auto = { results, metrics };
  return { parameters, methods, totalMs: performance.now() - started, measuredAt: new Date().toISOString() };
}

export function benchmark(sketch, options, iterations = 20) {
  validateSketch(sketch); validateOptions(options);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 100) throw new Error('Iterations phải từ 1 đến 100.');
  const methods = {};
  for (const method of Object.keys(EXPERIMENT_METHODS)) {
    const run = () => sketch.strokes.forEach(s => {
      if (method === 'auto') selectAutomatic(s, Object.fromEntries(Object.keys(METHODS).map(key => [key, processStroke(s, key, options)])));
      else processStroke(s, method, options);
    });
    for (let i = 0; i < 3; i++) run();
    const samples = [];
    for (let i = 0; i < iterations; i++) {
      const start = performance.now();
      run();
      samples.push(performance.now() - start);
    }
    methods[method] = { iterations, p50: percentile(samples, 0.5), p95: percentile(samples, 0.95), max: Math.max(...samples), samples };
  }
  return { methods, excludes: 'metrics, render, worker transfer; pipeline includes diagnostic ShortStraw for all methods', parameters: validateOptions(options) };
}
