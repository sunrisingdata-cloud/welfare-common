// 서비스기록 91_pdf_reset.js 의 재생성_회원PDF — 가짜 시트로 규칙 시험
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path'), os = require('os');
const SR = process.env.SR_DIR || path.join(os.homedir(), 'service-record');
const trashed = [], made = [], set = [];
const rowsData = [
  { 일지ID: 'RA-1', 회원ID: 'M0108', 회원명: '옛이름', 결재상태: '결재완료', PDF_URL: 'https://drive.google.com/file/d/AAAAAAAAAAAAAAAAAAAAAAAAAAAA/view', _row: 2 },
  { 일지ID: 'RA-2', 회원ID: 'M0108', 회원명: '새이름', 결재상태: '완료', PDF_URL: '', _row: 3 },
  { 일지ID: 'RA-3', 회원ID: 'M0108', 회원명: '새이름', 결재상태: '작성', PDF_URL: '', _row: 4 },
  { 일지ID: 'RA-4', 회원ID: 'M0001', 회원명: '다른', 결재상태: '결재완료', PDF_URL: '', _row: 5 }
];
const ctx = { Logger: { log() {} }, Date, JSON, String, Array, Object,
  _requireSuperAdmin_() {}, _memberSheet_: () => 'MS', _ispSheet_: c => ({ c, getRange: (r, c2) => ({ setValue: v => set.push([r, c2, v]) }) }), _headerMap_: () => ({ 회원명: 3 }),
  _rows_: s => s === 'MS' ? [{ 회원ID: 'M0108', 이름: '새이름' }] : rowsData, _ispRef_: (c, id) => ({ c, id }),
  renderPdfForRef_: ref => { made.push(ref.id); return { url: 'https://drive.google.com/file/d/NEW' + ref.id + 'XXXXXXXXXXXXXXXXXXXXXXXX/view' }; },
  DriveApp: { getFileById: id => ({ setTrashed: () => trashed.push(id) }) } };
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(SR, '91_pdf_reset.js'), 'utf8'), ctx);
let out = ctx.재생성_회원PDF('M0108', '재사정', false);
assert.deepStrictEqual(made.slice(), ['RA-1', 'RA-2'], '결재 끝난 그 회원의 문서만'); assert.strictEqual(trashed.length, 0); assert.strictEqual(set.length, 1, '이름이 다른 줄(RA-1)만 회원명 맞춤'); assert.strictEqual(set[0][2], '새이름');
assert.ok(/만듦 2건/.test(out) && !/옛이름|새이름/.test(out), '로그에 이름을 찍지 않는다');
made.length = 0; set.length = 0; out = ctx.재생성_회원PDF('M0108', '재사정', true);
assert.strictEqual(trashed.length, 1, '옛 PDF(주소가 있던 RA-1)만 휴지통'); assert.strictEqual(trashed[0], 'AAAAAAAAAAAAAAAAAAAAAAAAAAAA');
assert.strictEqual(ctx.재생성_회원PDF('M9999', '재사정'), undefined); assert.strictEqual(ctx.재생성_회원PDF('M0108', '엉뚱'), undefined);
console.log('3개 통과');
