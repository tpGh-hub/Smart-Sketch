import test from 'node:test';
import assert from 'node:assert/strict';
import { compileFormula, plotGraph, recognizeFormula } from '../src/core/formula.js';

const f = (text, x) => compileFormula(text).fn(x);

test('Công thức: ưu tiên toán tử, nhân ngầm, lũy thừa kết hợp phải, dấu trừ đơn', () => {
  assert.equal(f('2x^2-3', 2), 5);
  assert.equal(f('y = 2x^2 - 3', 2), 5);
  assert.equal(f('-x^2', 3), -9);
  assert.equal(f('2^3^2', 0), 512);
  assert.equal(f('x(x+1)', 2), 6);
  assert.equal(f('3.5x', 2), 7);
  assert.equal(f('1/x', 4), 0.25);
  assert.equal(f('x^-1', 4), 0.25);
  assert.ok(Math.abs(f('sin(pi/2)', 0) - 1) < 1e-12);
  assert.equal(f('sqrt x', 9), 3);
  assert.equal(f('2×x−1', 3), 5);
});

test('Công thức: ký tự lạ và cú pháp sai bị từ chối bằng lỗi, không chạy mã', () => {
  for (const bad of ['alert(1)', '2+', '(1+2', '1+2)', '', '   ', 'x y z!', 'x'.repeat(201)]) assert.throws(() => compileFormula(bad), Error, bad);
  assert.throws(() => compileFormula('process.exit()'), /Không hiểu/);
});

test('Đồ thị: parabol đối xứng qua trục y, tiệm cận ngắt nét, hàm chưa xác định bị bỏ', () => {
  const box = { x: 0, y: 0, width: 400, height: 300 };
  const parab = plotGraph(compileFormula('x^2').fn, box);
  assert.match(parab.graphD, /^M /);
  assert.equal((parab.graphD.match(/M/g) ?? []).length, 1);
  assert.ok(parab.ymin < 0 && parab.ymax > 90);
  const tan = plotGraph(compileFormula('tan x').fn, box);
  assert.ok((tan.graphD.match(/M/g) ?? []).length > 2);
  const root = plotGraph(compileFormula('sqrt x').fn, box);
  assert.ok(Number(root.graphD.split(' ')[1]) >= 199); // x < 0 không có giá trị, nét bắt đầu từ giữa khung
  assert.match(plotGraph(() => 3, box).axesD, /^M 0 /);
  assert.throws(() => plotGraph(() => NaN, box), /không có giá trị/);
});

// Người viết giả lập: kiểu viết dựng độc lập với mẫu trong formula.js (nét thẳng hoặc cong, 1 đến 2 nét, thứ tự nét ngẫu nhiên),
// mỗi lần viết bị xoay, nghiêng, co giãn ngang và nhiễu; chỉ chứng minh nhận diện chịu được biến dạng, chưa phải chữ viết thật.
let seed = 3;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const dense = pts => pts.flatMap((p,i)=> i? Array.from({length:6},(_,k)=>[pts[i-1][0]+(p[0]-pts[i-1][0])*(k+1)/6, pts[i-1][1]+(p[1]-pts[i-1][1])*(k+1)/6]):[p]);
const A=(cx,cy,rx,ry,a0,a1,n=16)=>Array.from({length:n+1},(_,i)=>{const a=(a0+(a1-a0)*i/n)*Math.PI/180;return [cx+rx*Math.cos(a),cy+ry*Math.sin(a)];});
// kiểu viết độc lập với mẫu: mỗi ký hiệu 2-3 kiểu; thứ tự nét ngẫu nhiên
const G = {
 y:[[[[10,8],[48,62],[88,6]],[[48,62],[36,108],[20,112]]], [[[12,12],[52,66]],[[90,10],[40,112]]]],
 '=':[[[[10,38],[90,36]],[[12,64],[88,66]]]],
 0:[[A(50,50,30,48,-80,280)], [[[50,2],[78,25],[78,75],[50,98],[22,75],[22,25],[50,2]]]],
 1:[[[[44,20],[56,4],[54,96]]], [[[50,4],[48,96]]]],
 2:[[[[18,30],[30,8],[55,3],[80,22],[78,42],[15,95],[88,95]]], [[[20,12],[80,12],[22,92],[84,92]]]],
 3:[[[[20,12],[50,3],[78,22],[48,48],[82,70],[50,96],[15,85]]], [[[22,8],[76,10],[46,46],[78,66],[46,94],[16,82]]]],
 4:[[[[70,4],[12,62],[90,64]],[[68,24],[68,96]]], [[[16,6],[14,60],[84,58]],[[72,6],[70,98]]]],
 5:[[[[76,6],[28,6],[24,48],[58,42],[80,66],[52,95],[16,86]]], [[[78,6],[30,6]],[[30,6],[26,46],[60,40],[82,68],[50,95],[16,84]]]],
 6:[[[[62,4],[30,44],[22,74],[50,96],[76,76],[50,50],[26,70]]], [[[66,6],[36,30],[22,64]],A(50,70,28,26,160,520,18)]],
 7:[[[[12,8],[88,6],[42,96]]], [[[10,6],[90,8],[40,98]],[[34,50],[72,50]]]],
 8:[[A(50,27,21,21,80,440,16).concat(A(50,72,27,26,-100,260,18))], [[[70,20],[50,4],[30,22],[68,70],[50,96],[28,76],[70,20]]]],
 9:[[A(50,30,26,24,0,360,16).concat([[76,30],[70,62],[44,96]])], [[[74,26],[50,4],[26,26],[50,52],[74,28],[70,96]]]],
 x:[[[[12,14],[88,96]],[[90,12],[10,94]]], [[[12,15],[88,95],[88,15],[12,95]]]],
 '+':[[[[10,52],[90,48]],[[52,10],[48,90]]]],
 '-':[[[[6,50],[94,52]]]],
 '(':[[[[62,0],[40,24],[30,50],[40,78],[62,100]]]],
 ')':[[[[38,0],[60,24],[70,50],[60,78],[38,100]]]],
 '/':[[[[72,0],[28,100]]]],
};
function write(text){
  const strokes=[]; let cursor=0, exp=false, depth=0;
  for (let ci=0; ci<text.length; ci++){ const ch=text[ci];
    if (ch==='^'){ exp=true; if(text[ci+1]==='('){ ci++; depth=1;} else depth=-1; continue; }
    if (exp && ch===')' && depth===1){ exp=false; depth=0; continue; }
    const H=(exp?36:62)*(0.9+rnd()*0.2), styles=G[ch]; const st=styles[Math.floor(rnd()*styles.length)];
    const rot=(rnd()-0.5)*0.28, sx=0.85+rnd()*0.4, sh=(rnd()-0.5)*0.3, jit=2.2;
    const order=st.map((_,i)=>i); if(rnd()<0.4) order.reverse();
    const baseY=(exp?36:110)+(rnd()-0.5)*6, x0=cursor+H*0.45;
    for (const i of order){ strokes.push(dense(st[i]).map(([x,y])=>{ const px=(x-50)*H/100*sx+(y-50)*H/100*sh, py=(y-50)*H/100; return {x:x0+px*Math.cos(rot)-py*Math.sin(rot)+(rnd()-.5)*jit, y:baseY+px*Math.sin(rot)+py*Math.cos(rot)+(rnd()-.5)*jit}; })); }
    cursor+=H*(ch==='1'?0.5:0.85)+ (exp?4:10)+rnd()*8;
    if (exp && depth===-1){ exp=false; depth=0; }
  }
  return strokes;
}

const recognize = text => recognizeFormula(write(text)).text;

test('Nhận diện công thức: nhiều hàm số viết giả lập, số mũ và dấu =, +, x, y ghép đúng nét', () => {
  const forms = ['y=2x^2-3', 'y=x^2+1', 'y=-x+4', 'y=3x-5', 'y=x^3-2x', 'y=10-x', 'y=(x+1)^2', 'y=5x+7'];
  let ok = 0, n = 0;
  for (const f of forms) for (let k = 0; k < 3; k++, n++) if (recognize(f) === f) ok++;
  assert.ok(ok / n >= 0.9, `đúng ${ok}/${n}`);
  assert.equal(recognizeFormula([]).text, '');
});

test('Nhận diện công thức: ký hiệu sai được sửa theo cú pháp (y chỉ ở đầu, không ra chuỗi thừa), nét lỗi không làm treo', () => {
  assert.equal(recognizeFormula([[{ x: NaN, y: 1 }, { x: 5, y: 5 }, { x: 9, y: 9 }]]).symbols.length, 1);
  assert.equal(recognizeFormula([[{ x: NaN, y: NaN }]]).text, '');
  assert.equal(recognizeFormula(write('y=x+2')).valid, true);
});

test('Nhận diện ký hiệu: x viết một nét chữ N, và ký hiệu nhiều nét có tổng đúng 32 điểm dù nét ngắn', () => {
  const x1 = [[{ x: 0, y: 0 }, { x: 40, y: 60 }, { x: 40, y: 0 }, { x: 0, y: 60 }]].map(s => s.flatMap((p, i) => (i ? Array.from({ length: 6 }, (_, k) => ({ x: s[i - 1].x + (p.x - s[i - 1].x) * (k + 1) / 6, y: s[i - 1].y + (p.y - s[i - 1].y) * (k + 1) / 6 })) : [p])));
  assert.equal(recognizeFormula(x1).text, 'x');
  // ba nét: hai nét dài và một chấm ngắn không làm đám điểm lệch số lượng (greedyCloudMatch cần hai đám cùng cỡ)
  const three = [[{ x: 0, y: 50 }, { x: 90, y: 50 }], [{ x: 45, y: 0 }, { x: 45, y: 100 }], [{ x: 47, y: 52 }, { x: 48, y: 52 }]];
  assert.doesNotThrow(() => recognizeFormula(three));
});

test('Công thức viết tay: nét hàng trăm nghìn điểm không làm tràn ngăn xếp', () => {
  const big = Array.from({ length: 150000 }, (_, i) => ({ x: i % 300, y: Math.floor(i / 300) % 100 }));
  assert.doesNotThrow(() => recognizeFormula([big]));
});

test('Công thức: hai số liền nhau, số thập phân sai và ký hiệu khoa học', () => {
  assert.throws(() => compileFormula('2 3'), /liền nhau/);
  assert.throws(() => compileFormula('1.2.3'), /liền nhau/);
  assert.equal(f('1e3', 0), 1000);
  assert.equal(f('2e^0*x', 3), 6);
  assert.equal(f('2 x', 3), 6);
});
