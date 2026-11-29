import { runExperiment, benchmark } from './experiment.js';

self.onmessage = ({ data }) => {
  try {
    const result = data.kind === 'benchmark' ? benchmark(data.sketch, data.options, 20) : runExperiment(data.sketch, data.options);
    self.postMessage({ id: data.id, kind: data.kind, result });
  } catch (error) { self.postMessage({ id: data.id, kind: data.kind, error: error.message }); }
};
