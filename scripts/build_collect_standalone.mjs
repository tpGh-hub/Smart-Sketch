/**
 * Tạo bản collect_standalone.html tự chạy 1 file (mở trực tiếp bằng file:// không cần server.mjs)
 * từ collect.html, styles.css, src/view.js và src/collect.js.
 */
import { readFile, writeFile } from 'node:fs/promises';

const html = await readFile('collect.html', 'utf8');
const css = await readFile('styles.css', 'utf8');
const collectJs = await readFile('src/collect.js', 'utf8');

const viewHelpers = `
function canvasViewport(width, height, view = { zoom: 1, centerX: 500, centerY: 300 }) {
  const scale = Math.min(width / 1000, height / 600) * view.zoom;
  return { scale, x: width / 2 - view.centerX * scale, y: height / 2 - view.centerY * scale };
}
function canvasCoordinates(x, y, width, height, view) {
  const v = canvasViewport(width, height, view);
  return { x: Math.max(0, Math.min(1000, (x - v.x) / v.scale)), y: Math.max(0, Math.min(600, (y - v.y) / v.scale)) };
}
`.trim();

const inlinedJs = collectJs.replace(
  /^import\s+\{[^}]+\}\s+from\s+['"]\.\/view\.js['"];\s*/m,
  viewHelpers + '\n\n',
);

const standalone = html
  .replace('<link rel="stylesheet" href="styles.css">', `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="src/collect.js"></script>', '')
  .replace('      <a class="nav-link" href="index.html">← Về ứng dụng Vẽ</a>\n', '')
  .replace('</body>', `<script>\n(() => {\n${inlinedJs}\n})();\n</script>\n</body>`);

await writeFile('collect_standalone.html', standalone, 'utf8');
console.log('Generated collect_standalone.html');
