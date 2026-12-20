import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { recognize, getDefaultTemplates, createDollarPRecognizer, selectTemplatesPerClass } from '../src/core/recognizer.js';

test('A8 ($P): mọi mẫu tham chiếu mặc định đều nhận đúng chính nó ở vị trí top-1', () => {
  const templates = getDefaultTemplates();
  for (const tpl of templates) {
    const preds = recognize(tpl.points, 5);
    assert.ok(preds.length >= 1 && preds.length <= 5);
    assert.equal(preds[0].label, tpl.label, `Expected top-1 ${tpl.label}, got ${preds[0].label}`);
    assert.ok(preds[0].score > 0.98 && preds[0].score <= 1);
    for (let i = 1; i < preds.length; i++) {
      assert.ok(preds[i - 1].score >= preds[i].score);
      assert.ok(preds[i].score >= 0 && preds[i].score <= 1);
    }
  }
});

test('A8 ($P): nhận diện chính xác hình tròn và tam giác vẽ tay có dịch/co giãn và nhiễu nhẹ', () => {
  const circle = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * Math.PI * 2;
    return { x: 420 + 85 * Math.cos(a) + Math.sin(i) * 1.5, y: 260 + 80 * Math.sin(a) + Math.cos(i) * 1.5 };
  });
  assert.equal(recognize(circle, 3)[0].label, 'circle');

  const triangle = [
    { x: 300, y: 120 }, { x: 420, y: 310 }, { x: 180, y: 310 }, { x: 300, y: 120 },
  ];
  assert.equal(recognize(triangle, 3)[0].label, 'triangle');
});

test('A8 ($P): hỗ trợ nạp tập mẫu tùy biến qua createDollarPRecognizer và kiểm tra tham số', () => {
  const custom = createDollarPRecognizer([
    { label: 'alpha', points: [{ x: 0, y: 0 }, { x: 100, y: 100 }] },
    { label: 'beta', points: [{ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }] },
  ]);
  assert.equal(custom.recognize([{ x: 10, y: 10 }, { x: 200, y: 200 }], 2)[0].label, 'alpha');
  assert.throws(() => recognize([], 3));
  assert.throws(() => recognize([{ x: 0, y: 0 }], 0));
});

test('A8 ($P): selectTemplatesPerClass trích đúng số mẫu mỗi lớp và nạp cùng mẫu chuẩn Quick, Draw!', () => {
  const sample = [
    { label: 'circle', points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] },
    { label: 'circle', points: [{ x: 0, y: 0 }, { x: 12, y: 12 }] },
    { label: 'triangle', points: [{ x: 0, y: 0 }, { x: 5, y: 10 }, { x: 10, y: 0 }] },
  ];
  assert.equal(selectTemplatesPerClass(sample, 1).length, 2);

  const refPath = new URL('../data/quickdraw/templates_ref.json', import.meta.url);
  if (existsSync(refPath)) {
    const refs = JSON.parse(readFileSync(refPath, 'utf8'));
    const subset = selectTemplatesPerClass(refs, 8);
    assert.equal(subset.length, 24 * 8);
    const rec = createDollarPRecognizer([...getDefaultTemplates(), ...subset]);
    const tri = [{ x: 100, y: 100 }, { x: 240, y: 100 }, { x: 170, y: 220 }, { x: 100, y: 100 }];
    assert.equal(rec.recognize(tri, 5)[0].label, 'triangle');
  }
});

test('Hướng vật thể: nét nhà vẽ thẳng giữ 0 độ, vẽ ngược 180 độ hoặc nằm ngang 90 độ thì nhận ra góc quay; lớp đối xứng giữ 0', () => {
  const rec = createDollarPRecognizer(getDefaultTemplates());
  const house = getDefaultTemplates().find(t => t.label === 'house').points;
  const turn = (pts, deg) => { const a = deg * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return pts.map(p => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c })); };
  assert.equal(rec.rotation(house, 'house'), 0);
  assert.equal(rec.rotation(turn(house, 180), 'house'), 180);
  assert.equal(rec.rotation(turn(house, 90), 'house'), 90);
  assert.equal(rec.rotation(turn(house, 180), 'fish'), 0); // fish thuộc ROTATION_SKIP
  assert.equal(rec.rotation(house, 'không-có-mẫu'), 0);
});
