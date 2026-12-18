// node tools/birth_required.test.cjs — 자원봉사자·이음벗 등록 때 생년월일 필수 시험
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { Utilities: { formatDate: () => '' }, _rows_: () => [], _ensureSheet_: () => ({}), _ss_: () => ({}), _addMissingCols_: () => {} }; vm.createContext(ctx);
['78_volunteer.js', '78_peer.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx));
let fail = 0;
const eq = (a, b, m) => { if (a !== b) { fail++; console.log('FAIL', m, a, '!=', b); } };
const MSG = '생년월일을 입력해 주세요.';
[['vol', (d) => ctx._volCheckInput_(d)], ['peer', (d) => ctx._peerCheck_(d, '')]].forEach(([n, chk]) => {
  eq(chk({ 이름: '가' }).message, MSG, n + ' 빈 생년월일 거부');
  eq(chk({ 이름: '가', 생년월일: '  ' }).message, MSG, n + ' 공백 거부');
  eq(chk({ 이름: '가', 생년월일: '1990' }).ok, false, n + ' 8자리 아님 거부');
  const r = chk({ 이름: '가', 생년월일: '19900102' });
  eq(r.ok && r.v.생년월일, '1990-01-02', n + ' 정상 저장 형식');
});
console.log(fail ? fail + ' 실패' : '통과'); process.exit(fail ? 1 : 0);
