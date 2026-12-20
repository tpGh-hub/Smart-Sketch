import { distance, median, segmentDistance } from './geometry.js';

// SmartSketch heuristic from the plan: flag only, never delete or replace raw points.
export function flagSuspicious(points, sigma = 6) {
  const lengths = points.slice(1).map((p, i) => distance(p, points[i]));
  const spikes = [], gaps = [];
  for (let i = 1; i < points.length; i++) {
    const neighbors = lengths.slice(Math.max(0, i - 7), i + 6).filter((_, k) => {
      const edge = Math.max(0, i - 7) + k;
      return edge !== i - 1 && edge !== i;
    });
    if (neighbors.length < 4) continue;
    const typical = median(neighbors), mad = median(neighbors.map(x => Math.abs(x - typical)));
    const limit = typical + sigma * Math.max(mad, 0.5);
    if (i < points.length - 1 && lengths[i - 1] > limit && lengths[i] > limit
      && distance(points[i - 1], points[i + 1]) < 3 * Math.max(typical, 0.5)
      && segmentDistance(points[i], points[i - 1], points[i + 1]) > limit) spikes.push(i);
    if (lengths[i - 1] > Math.max(limit * 3, 20)) gaps.push(i);
  }
  return { spikes, gaps };
}
