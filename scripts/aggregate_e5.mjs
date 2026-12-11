/**
 * Gộp thống kê E5 của mọi người dùng thử.
 * Cách dùng:  node scripts/aggregate_e5.mjs [thư_mục_chứa_json]   (mặc định results/e5)
 * Mỗi tệp *.json là một phiên tải bằng nút "Thống kê E5" (tên tệp là mã người dùng thử, ví dụ U1.json, không dùng tên thật).
 * In bảng theo phiên và dòng tổng, ghi results/e5_summary.md (hoặc đường dẫn thứ hai) để dán vào Chương 4.
 * Tỷ lệ hoàn thành kịch bản không có trong tệp; người quan sát ghi tay rồi điền ở Chương 4.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { aggregateSessions } from '../src/session.js';

const dir = process.argv[2] ?? 'results/e5';
let files;
try { files = readdirSync(dir).filter(f => f.endsWith('.json')).sort(); } catch { files = []; }
if (!files.length) { console.error(`Không có tệp .json nào trong ${dir}. Đặt các tệp smartsketch-session-stats.json (đổi tên theo người dùng) vào đó.`); process.exit(1); }

const sessions = files.map(f => {
  const s = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  if (!['strokes', 'suggestionsShown', 'accepted', 'acceptedFirst', 'skipped', 'undone'].every(k => Number.isFinite(s[k])) || !Array.isArray(s.latenciesMs)) {
    console.error(`${f} không phải tệp thống kê E5 (smartsketch-session-stats.json). Bỏ tệp này ra khỏi ${dir}.`); process.exit(1);
  }
  return { name: basename(f, '.json'), ...s };
});
const { perSession, total } = aggregateSessions(sessions);
const pct = v => (v === null ? '—' : `${(v * 100).toFixed(1).replace('.', ',')}%`);
const ms = v => (v === null ? '—' : `${v.toFixed(1).replace('.', ',')}`);
const lines = [
  `# E5 · luồng sử dụng (${total.sessions} phiên)`, '',
  '| Phiên | Nét | Nét có gợi ý | Chọn | Chọn ngay gợi ý đầu | Bỏ qua | Hoàn tác | Độ trễ trung vị (ms) |', '|---|---:|---:|---:|---:|---:|---:|---:|',
  ...perSession.map(r => `| ${r.name} | ${r.strokes} | ${r.suggestionsShown} | ${r.accepted} | ${r.acceptedFirst} (${pct(r.firstRate)}) | ${r.skipped} (${pct(r.skipRate)}) | ${r.undone} | ${ms(r.medianLatencyMs)} |`),
  `| **Tổng** | ${total.strokes} | ${total.suggestionsShown} | ${total.accepted} | ${total.acceptedFirst} (${pct(total.firstRate)}) | ${total.skipped} (${pct(total.skipRate)}) | ${total.undone} | ${ms(total.medianLatencyMs)} |`, '',
  `Tỷ lệ chọn gợi ý trên số quyết định (chọn + Bỏ qua): ${pct(total.acceptRate)}; tỷ lệ Bỏ qua: ${pct(total.skipRate)}. Độ trễ: trung vị ${ms(total.medianLatencyMs)} ms, bách phân vị 95 là ${ms(total.p95LatencyMs)} ms, lớn nhất ${ms(total.maxLatencyMs)} ms (từ lúc nhả chuột đến lúc gợi ý được tính xong, chưa gồm vẽ lại màn hình).`, '',
];
console.log(lines.join('\n'));
writeFileSync(process.argv[3] ?? 'results/e5_summary.md', lines.join('\n'), 'utf8');
