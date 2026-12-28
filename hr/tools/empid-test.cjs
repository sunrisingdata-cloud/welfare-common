// 직원ID 바꿔 저장 막기 시험 — node tools/empid-test.cjs (hr 폴더에서). 직원 이름은 모두 가짜.
//   ① 서버 10_hobong.js 의 updateEmployeeFull 을 시트 대역에서 돌려, 다른 직원 줄을 덮어쓰지 않는지 ② 화면 index.html 의 직원ID 칸이 잠겨 있는지, 서버가 거절하면 '저장되었습니다'가 안 뜨는지 확인.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.log('실패: ' + name + '\n   ' + String(e.message).split('\n').join('\n   ')); } }

const emp = (id, name, phone, auth, email, position, extra) => Object.assign([id, name, phone, '', '', '', '', '1990-01-01', '1팀', position, auth, email, '', '4급', '3호봉', '2027년 3월', '', '', '', '', '', '2020-01-01', '', 'Y', '여'], extra || {});
function makeEnv(opts) {
  opts = opts || {};
  const sheets = {
    '직원명부': [Array(25).fill('머리글'), emp('EMP01', '가나다', '010-1', '마스터 관리자', 'a@example.org', '원장'), emp('EMP02', '라마바', '010-2', '일반', 'b@example.org', '사원'), emp('EMP03', '사아자', '010-3', '일반', 'c@example.org', '사원', { 22: '2026-01-31', 23: 'N' })],
    '호봉관리': [Array(9).fill('머리글'), ['EMP01', '가나다', '4급', '3호봉', '2027년 3월', '', '', '', '원장'], ['EMP02', '라마바', '4급', '3호봉', '2027년 3월', '', '', '', '사원']],
    '경력상세': [['직원ID', '근무처', '입사일', '퇴사일', '환산율']]
  };
  const Sheet = rows => ({
    getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }), getLastRow: () => rows.length,
    appendRow: r => rows.push(r.slice()), deleteRow: n => rows.splice(n - 1, 1),
    getRange: (r, c, nr, nc) => ({ setValue: v => { rows[r - 1][c - 1] = v; }, setValues: vs => vs.forEach((row, i) => row.forEach((v, j) => { rows[r - 1 + i][c - 1 + j] = v; })), getValues: () => rows.slice(r - 1, r - 1 + (nr || 1)).map(x => x.slice(c - 1, c - 1 + (nc || 1))) })
  });
  const ctx = vm.createContext({ console: { log() {}, error() {} }, SS_ID: 'ss', Logger: { log() {} }, SpreadsheetApp: { openById: () => ({ getSheetByName: n => (sheets[n] ? Sheet(sheets[n]) : null) }) } });
  vm.runInContext(fs.readFileSync(path.join(root, '10_hobong.js'), 'utf8').replace(/\r\n/g, '\n'), ctx);
  Object.assign(ctx, { requireHrWrite_() {}, requireStaff_() {}, isMaster_: () => !opts.staff, _roleSwitched_: () => true, _requireOrgNameForLeave_() {}, _orgName_: () => '시험기관' });
  return { ctx, sheets, open: id => JSON.parse(JSON.stringify(ctx.getEmployeeDetail(id))), all: () => JSON.stringify(sheets) };
}
const refused = (e, data, re) => { const before = e.all(); assert.throws(() => e.ctx.updateEmployeeFull(data), re); assert.strictEqual(e.all(), before, '거절했으면 어느 시트도 바뀌지 않아야 함'); };

// ── ① 서버 ──
[['마스터 관리자', false], ['행정담당자', true]].forEach(([who, staff]) => {
  t(who + ': EMP02 화면에서 직원ID 를 EMP01 로 바꿔 저장하면 거절, EMP01 그대로', () => { const e = makeEnv({ staff }); refused(e, Object.assign(e.open('EMP02'), { id: 'EMP01' }), /직원ID는 바꿀 수 없습니다/); assert.strictEqual(e.sheets['직원명부'][1][1], '가나다'); });
  t(who + ': 없는 번호로 바꿔 저장하면 거절(조용히 넘어가지 않음)', () => { const e = makeEnv({ staff }); refused(e, Object.assign(e.open('EMP02'), { id: 'EMP99' }), /찾지 못해 저장하지 않았습니다/); });
});
t('퇴사 직원 화면에서 재직 직원 번호로 바꿔도 거절(호봉관리·경력상세도 그대로)', () => { const e = makeEnv(); refused(e, Object.assign(e.open('EMP03'), { id: 'EMP02' }), /직원ID는 바꿀 수 없습니다/); });
t('직원ID 가 비었거나 없으면 거절', () => { const e = makeEnv(); ['', null, undefined].forEach(id => refused(e, Object.assign(e.open('EMP02'), { id }), /저장하지 않았습니다/)); });
t('평소 저장: 자기 줄만 바뀌고 호봉·성별은 그대로, 호봉관리 직급도 맞춤', () => {
  const e = makeEnv(), other = JSON.stringify(e.sheets['직원명부'][1]);
  const r = e.ctx.updateEmployeeFull(Object.assign(e.open('EMP02'), { phone: '010-9', position: '팀장' }));
  assert.strictEqual(r.phone, '010-9'); const row = e.sheets['직원명부'][2];
  assert.deepStrictEqual([row[0], row[1], row[2], row[9], row[14], row[24]], ['EMP02', '라마바', '010-9', '팀장', '3호봉', '여']);
  assert.strictEqual(JSON.stringify(e.sheets['직원명부'][1]), other); assert.strictEqual(e.sheets['호봉관리'][2][8], '팀장');
});
t('행정담당자의 평소 저장: 권한·이메일은 못 바꾸고 나머지는 저장', () => { const e = makeEnv({ staff: true }); e.ctx.updateEmployeeFull(Object.assign(e.open('EMP02'), { phone: '010-9', authority: '마스터관리자', email: 'z@example.org' })); const r = e.sheets['직원명부'][2]; assert.deepStrictEqual([r[2], r[10], r[11]], ['010-9', '일반', 'b@example.org']); });
t('퇴사 저장과 다시 재직 저장도 그대로 됨', () => {
  const e = makeEnv(); e.ctx.updateEmployeeFull(Object.assign(e.open('EMP02'), { leaveDate: '2026-12-31' }));
  assert.strictEqual(e.sheets['직원명부'][2][23], 'N'); assert.ok(!e.sheets['호봉관리'].some(r => r[0] === 'EMP02')); assert.strictEqual(e.sheets['경력상세'].length, 2);
  e.ctx.updateEmployeeFull(Object.assign(e.open('EMP02'), { leaveDate: '' })); assert.strictEqual(e.sheets['직원명부'][2][23], 'Y'); assert.ok(e.sheets['호봉관리'].some(r => r[0] === 'EMP02'));
});
t('시트의 이름 앞뒤 빈칸이나 숫자로 된 직원ID 때문에 평소 저장이 막히지 않음', () => { const e = makeEnv(); e.sheets['직원명부'][2][1] = ' 라마바 '; e.sheets['직원명부'][3][0] = 7; ['EMP02', '7'].forEach(id => { const d = e.open(id); d.name = d.name.trim(); e.ctx.updateEmployeeFull(d); }); });

// ── ② 화면 ──
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
t('직원ID 칸은 상세정보에서도 신입 등록에서도 늘 잠김', () => {
  const at = html.indexOf('<label>직원ID ${this.employmentMode'); assert.ok(at > 0, '직원ID 칸을 찾지 못함');
  const input = html.slice(at, html.indexOf('</div>', at)).match(/<input[^\n]*/)[0];
  assert.ok(/ disabled>/.test(input), input); assert.ok(!/\?disabled|@change/.test(input), input);
});
t('서버가 거절하면 까닭을 보여 주고 "저장되었습니다"는 안 뜸', () => {
  const grab = n => { const a = html.search(new RegExp('^      ' + n + '\\(', 'm')); return html.slice(a, html.indexOf('\n      }\n', a) + 9); };
  const alerts = [], e = makeEnv();
  const srRun = () => { let ok, ng; const r = { withSuccessHandler: f => (ok = f, r), withFailureHandler: f => (ng = f, r), updateEmployeeFull: d => { let v; try { v = e.ctx.updateEmployeeFull(d); } catch (x) { return ng(x); } ok(v); } }; return r; };
  const C = new Function('alert', 'srRun', 'return class {' + grab('_handleError') + grab('_handleSaveForm') + '_fetchAllEmployees(){} _fetchData(){} }')(x => alerts.push(x), srRun), c = new C();
  c.employmentMode = 'detail'; c.formData = Object.assign(e.open('EMP02'), { id: 'EMP01' }); c._handleSaveForm();
  assert.strictEqual(alerts.length, 1); assert.ok(/직원ID는 바꿀 수 없습니다/.test(alerts[0]), alerts[0]); assert.strictEqual(c.isLoading, false);
  c.formData = e.open('EMP02'); c._handleSaveForm(); assert.strictEqual(alerts[1], '저장되었습니다.');
});

console.log('직원ID 막기 시험: 통과 ' + pass + '건, 실패 ' + fail + '건');
process.exit(fail ? 1 : 0);
