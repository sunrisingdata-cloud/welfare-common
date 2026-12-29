// 신고 사진 넣기·가리기(2026-12-29) — 두 앱 화면 코드의 _qaShot* 를 꺼내 가짜 캔버스로 돌려 본다. 사용: node tools/qna-shot.test.cjs
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..'), files = [path.join(root, 'index.html'), path.join(root, '..', 'hr', 'index.html')];
let n = 0;
(async () => {
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), a = src.indexOf('      _qaShotClear() {'), b = src.indexOf('      _renderQa() {', a), key = /const rp = this\._qaState\(\)\.(rp|rep);/.exec(src.slice(a, b))[1];
    const made = [], bmp = { width: 2560, height: 1440 };
    const mkCanvas = () => { const c = { ops: [], h: {}, attrs: {}, getContext: () => ({ set fillStyle(v) { c.fill = v; }, fillRect: (...r) => c.ops.push(['rect', c.fill, ...r]), drawImage: (s, ...r) => c.ops.push(['img', s, ...r]) }),
      toDataURL: (t, q) => { c.last = c.ops.slice(); assert.strictEqual(t, 'image/jpeg'); return 'data:image/jpeg;base64,/9j/' + 'A'.repeat(Math.floor(c.width * c.height * c.density)); }, density: mkCanvas.density,
      setAttribute: (k, v) => { c.attrs[k] = v; }, addEventListener: (k, f) => { c.h[k] = f; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: c.width / 2, height: c.height / 2 }), setPointerCapture() {} }; made.push(c); return c; };
    mkCanvas.density = 0.3;
    const ctx = vm.createContext({ document: { createElement: mkCanvas }, createImageBitmap: async f => { if (f.bad) throw 1; return f.bmp || bmp; }, html: (s, ...v) => ({ s, v }), console });
    const C = vm.runInContext('(class { ' + src.slice(a, b) + ' })', ctx), o = new C(), rp = { text: '글' };
    o._qaState = () => ({ [key]: rp }); o.requestUpdate = () => {};
    await o._qaShotLoad({ type: 'image/png' });
    const c = rp.photo.canvas; assert.ok(c.width * c.height <= 1000000 && c.width > 1300, '100만 화소 이하'); assert.ok(rp.img.startsWith('/9j/')); assert.ok(!rp.imgOk); n++;
    // 끌어서 가리면 그 자리에 검은 네모, 확인 체크는 풀린다
    rp.imgOk = true; const ev = (x, y) => ({ clientX: x, clientY: y, preventDefault() {}, pointerId: 1 });
    c.h.pointerdown(ev(10, 10)); c.h.pointermove(ev(50, 30)); c.h.pointerup(ev(60, 40));
    assert.strictEqual(rp.photo.rects.length, 1); assert.strictEqual(rp.imgOk, false); const q = c.last.filter(z => z[0] === 'rect' && z[1] === '#000').pop(); assert.strictEqual(JSON.stringify(q.slice(2)), '[20,20,101,61]'); n++;
    c.h.pointerdown(ev(5, 5)); c.h.pointerup(ev(5, 5)); assert.strictEqual(rp.photo.rects.length, 1, '눌렀다 떼기만 하면 안 칠함'); n++;
    // 큰 사진은 한도까지 더 줄인다
    mkCanvas.density = 2; await o._qaShotLoad({ type: 'image/jpeg' }); assert.ok(rp.img.length <= 1200000, String(rp.img.length)); assert.strictEqual(rp.photo.rects.length, 0); n++;
    // 작은 사진은 키우지 않는다, 아주 긴 화면도 됨
    mkCanvas.density = 0.3; await o._qaShotLoad({ type: 'image/png', bmp: { width: 300, height: 200 } }); assert.strictEqual(rp.photo.canvas.width, 300);
    await o._qaShotLoad({ type: 'image/png', bmp: { width: 1000, height: 12000 } }); assert.ok(rp.photo.canvas.width * rp.photo.canvas.height <= 1000000); n++;
    // 사진이 아니면 앞 사진을 두고 안내, 빼면 비움
    const old = rp.img; await o._qaShotLoad({ type: 'image/heic' }); assert.ok(/PNG 나 JPG/.test(rp.imgErr)); assert.strictEqual(rp.img, old); await o._qaShotLoad({ type: 'image/png', bad: true }); assert.ok(rp.imgErr);
    assert.ok(o._qaShotBox('.x', 'btn')); o._qaShotClear(); assert.strictEqual(rp.img, ''); assert.strictEqual(rp.photo, null); assert.ok(o._qaShotBox('.x', 'btn')); n++;
    // 붙여 넣기: 그림이면 사진으로, 글이면 그대로
    let got = null, stop = 0; o._qaShotLoad = f => { got = f; }; const paste = (kind, type) => o._qaShotPaste({ clipboardData: { items: [{ kind, type, getAsFile: () => 'F' }] }, preventDefault: () => stop++ });
    paste('string', 'text/plain'); assert.strictEqual(got, null); assert.strictEqual(stop, 0); paste('file', 'image/png'); assert.strictEqual(got, 'F'); assert.strictEqual(stop, 1); n++;
    // 화면 스크립트 전체가 문법에 맞는지
    [...src.matchAll(/<script(?![^>]*src=)([^>]*)>([\s\S]*?)<\/script>/g)].forEach(m => { if (/module/.test(m[1]) || /<\?/.test(m[2])) return; new vm.Script(m[2]); }); n++;
  }
  console.log('모두 통과 (' + n + '건)');
})().catch(e => { console.error('실패', e); process.exit(1); });
