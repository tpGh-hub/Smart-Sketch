import { makeGroup, groupStrokes } from './grouping.js';
import { recognize } from './recognizer.js';
import { GEOMETRY_LABELS, fitShape, shapeToSvg } from './fit.js';

// Hợp đồng module (A6, chốt 22/11/2026). UI (B7, A10) và script Node (E3, E4) chỉ import từ file này.
// Đã nối với các module thật: grouping.js (A9), recognizer.js (A8) và fit.js (V7, V8).

export { GEOMETRY_LABELS, makeGroup, groupStrokes, recognize, fitShape, shapeToSvg };

/**
 * A10. Góc của một nét, tính theo chỉ số trong Group.points: góc M3 (protectedSources là chỉ số raw) đổi sang chỉ số
 * trong nét đã làm mượt qua trường source, cộng điểm đầu và cuối nét, rồi cộng start = Group.starts[i].
 * Chỉ nhận kết quả 'hybrid' (M3): chỉ M3 cắt nét tại góc nên mới có điểm mượt trùng đúng góc raw.
 * @param {{method: string, output: {source: number}[], protectedSources: number[]}} result @param {number} start @returns {number[]}
 */
export function strokeCorners(result, start) {
  if (result?.method !== 'hybrid') throw new Error('strokeCorners chỉ nhận kết quả processStroke(..., "hybrid").');
  const inner = result.protectedSources.map(c => {
    const j = result.output.findIndex(p => p.source === c);
    if (j < 0) throw new Error(`Không thấy góc raw ${c} trong nét đã làm mượt.`);
    return j;
  });
  return [...new Set([0, ...inner, result.output.length - 1])].sort((a, b) => a - b).map(j => j + start);
}
