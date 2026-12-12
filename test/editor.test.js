import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeBbox, translateShape, resizeShape, hitTestShape, hitTestHandle, parseAbsolutePath, eraseFromPolyline, shapeToPolylines } from '../src/editor.js';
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

test('cục tẩy: cắt nét thành các mảnh, không chạm thì trả null, đoạn thẳng dài vẫn cắt được ở giữa', () => {
  const line = [{ x: 0, y: 0, t: 0 }, { x: 100, y: 0, t: 100 }];
  const pieces = eraseFromPolyline(line, { x: 50, y: 3 }, 10);
  assert.equal(pieces.length, 2);
  assert.ok(pieces[0].at(-1).x < 42 && pieces[0].at(-1).x > 30, 'mảnh trái dừng sát vòng tẩy');
  assert.ok(pieces[1][0].x > 58 && pieces[1][0].x < 70, 'mảnh phải bắt đầu sau vòng tẩy');
  assert.equal(pieces[1].at(-1).t, 100, 'giữ mốc thời gian');
  assert.equal(eraseFromPolyline(line, { x: 50, y: 40 }, 10), null);
  assert.deepEqual(eraseFromPolyline(line, { x: 0, y: 0 }, 150), [], 'tẩy trùm cả nét thì không còn mảnh nào');
  assert.equal(eraseFromPolyline([{ x: 5, y: 5 }], { x: 9, y: 5 }, 10).length, 0);
});

test('cục tẩy: đa giác, hình tròn, path thành chuỗi điểm; vật thể thì không', () => {
  const sq = { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] };
  assert.equal(shapeToPolylines(sq)[0].length, 5);
  assert.equal(shapeToPolylines({ type: 'circle', cx: 0, cy: 0, r: 50 })[0].length, 73);
  assert.equal(shapeToPolylines({ type: 'path', d: 'M 0 0 L 10 0 M 20 20 L 30 30' }).length, 2);
  assert.equal(shapeToPolylines({ type: 'path', d: 'M 0 0 C 10 0 20 10 30 30' })[0].length, 13);
  assert.equal(shapeToPolylines({ type: 'object', label: 'cat', x: 0, y: 0, width: 5, height: 5 }), null);
  // lướt qua giữa hình tròn (không chạm viền) thì không cắt gì
  assert.equal(eraseFromPolyline(shapeToPolylines({ type: 'circle', cx: 0, cy: 0, r: 50 })[0], { x: 0, y: 0 }, 10), null);
});

test('Hướng vật thể: co giãn và tịnh tiến giữ góc quay', () => {
  const obj = { type: 'object', label: 'cat', x: 0, y: 0, width: 40, height: 40, rot: 90 };
  assert.equal(translateShape(obj, 5, 5).rot, 90);
  assert.equal(resizeShape(obj, 'se', shapeBbox(obj), 20, 10).rot, 90);
});
