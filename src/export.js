import { validateSketch } from './store.js';

export function exportSketch(raw, report, method) {
  validateSketch(raw);
  const entry = report?.methods[method];
  if (!entry || entry.results.length !== raw.strokes.length) throw new Error('Chờ xử lý xong trước khi xuất bản phác.');
  return {
    schemaVersion: 1,
    original: structuredClone(raw),
    processed: {
      format: 'svg-path',
      strokes: entry.results.map((result, i) => ({
        sourceStrokeId: raw.strokes[i].id,
        d: result.output.map((p, j) => `${j ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ')
      }))
    },
    configuration: { method, parameters: structuredClone(report.parameters), recognitionLabels: [] }
  };
}
