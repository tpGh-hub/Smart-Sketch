import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeBbox, translateShape, resizeShape, hitTestShape, hitTestHandle, parseAbsolutePath } from '../src/editor.js';
import { shapeToSvg } from '../src/fit.js';

test('V13: kéo thả (translateShape) và co giãn (resizeShape) cho polygon, circle, path (M/L/C), object', () => {
  const poly = { type: 'polygon', points: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 150, y: 200 }] };
  const movedPoly = translateShape(poly, 30, -20);
  assert.deepEqual(movedPoly.points[0], { x: 130, y: 80 });
  assert.equal(poly.points[0].x, 100); // bất biến

  const resizedPoly = resizeShape(poly, 'se', shapeBbox(poly), 100, 100);
  assert.deepEqual(resizedPoly.points[0], { x: 100, y: 100 });
  assert.deepEqual(resizedPoly.points[1], { x: 300, y: 100 });
  assert.deepEqual(resizedPoly.points[2], { x: 200, y: 300 });

  const circle = { type: 'circle', cx: 200, cy: 200, r: 50 };
  const movedCircle = translateShape(circle, 15, 25);
  assert.deepEqual(movedCircle, { type: 'circle', cx: 215, cy: 225, r: 50 });
  const resizedCircle = resizeShape(circle, 'se', shapeBbox(circle), 40, 40);
  assert.equal(resizedCircle.r, 70);

  const cubicPath = { type: 'path', d: 'M 100 100 C 120 80 180 80 200 100 L 200 200' };
  const resizedPath = resizeShape(cubicPath, 'se', shapeBbox(cubicPath), 100, 100);
  const cmds = parseAbsolutePath(resizedPath.d);
  assert.equal(cmds[1].cmd, 'C');
  assert.deepEqual(cmds[2].coords[0], { x: 300, y: 300 });

  const obj = { type: 'object', label: 'cat', x: 50, y: 60, width: 80, height: 80 };
  const resizedObj = resizeShape(obj, 'nw', shapeBbox(obj), -20, -20);
  assert.deepEqual(resizedObj, { type: 'object', label: 'cat', x: 30, y: 40, width: 100, height: 100 });
  assert.match(shapeToSvg(resizedObj), /x="30" y="40" width="100" height="100"/);
});

test('V13: hitTestShape và hitTestHandle nhận diện đúng vùng chọn và tay nắm', () => {
  const circle = { type: 'circle', cx: 300, cy: 300, r: 60 };
  assert.equal(hitTestShape(circle, { x: 310, y: 310 }), true);
  assert.equal(hitTestShape(circle, { x: 500, y: 500 }), false);
  assert.equal(hitTestHandle(circle, { x: 360, y: 360 }), 'se');
  assert.equal(hitTestHandle(circle, { x: 300, y: 300 }), null);
});
