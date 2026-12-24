// node tools/emp_align.test.cjs — 인사·회계 연결 확인 + 직원ID 맞추기(13_emp_align.js) 시험. 구글 시트는 가짜로 바꾼다(가짜 직원만).
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
let fail = 0, n = 0;
const eq = (a, b, m) => { n++; const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { fail++; console.log('FAIL', m, '\n   ', x, '\n  !=', y); } };
const has = (s, re, m) => { n++; if (!re.test(String(s))) { fail++; console.log('FAIL', m, String(s).slice(0, 300)); } };
const throws = (fn, re, m) => { n++; try { fn(); fail++; console.log('FAIL(안 던짐)', m); } catch (e) { if (!re.test(String(e.message))) { fail++; console.log('FAIL(문구)', m, e.message); } } };

const files = {}, W = { writes: 0, dieAt: 0, now: Date.parse('2026-12-24T09:00:00+09:00'), tick: 0, sleepHook: null };
class Kill extends Error {}
const write = () => { W.writes++; if (W.dieAt && W.writes >= W.dieAt) throw new Kill('끊김'); };          // 실행이 강제로 끝나는 것을 흉내 — 그 뒤로는 뒷정리(catch)의 쓰기도 되지 않는다
class Sheet {
  constructor(ss, name, rows) { this.ss = ss; this.name = name; this.d = rows || []; this.f = {}; }
  getName() { return this.name; } setName(x) { write(); this.name = x; return this; } getParent() { return this.ss; } getSheetId() { return this.name; }
  getLastRow() { return this.d.length; } getLastColumn() { return Math.max(0, ...this.d.map((r) => r.length)); } getMaxColumns() { return 50; }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.d.length), Math.max(1, this.getLastColumn())); }
  clear() { write(); this.d = []; } setFrozenRows() {}
  getRange(r, c, h = 1, w = 1) {
    const S = this; if (r < 1 || c < 1 || h < 1 || w < 1) throw new Error('범위 밖');
    const g = { getValues: () => { W.now += W.tick; return Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => { const v = (S.d[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; })); },
      getValue: () => g.getValues()[0][0], getFormulas: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => S.f[(r + i) + ',' + (c + j)] || '')),
      setValues: (v) => { write(); if (v.length !== h || v.some((x) => x.length !== w)) throw new Error('크기 다름'); v.forEach((row, i) => { while (S.d.length < r + i) S.d.push([]); row.forEach((x, j) => { const R = S.d[r - 1 + i]; while (R.length < c + j) R.push(''); R[c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; }); }); return g; },
      setValue: (v) => g.setValues([[v]]) };
    ['setFontWeight', 'setBackground', 'setFontColor', 'setBackgrounds'].forEach((k) => { g[k] = () => g; }); return g;
  }
}
class SS {
  constructor(id, name, tabs) { this.id = id; this.name = name; this.sheets = Object.keys(tabs).map((k) => new Sheet(this, k, tabs[k].map((r) => r.slice()))); files[id] = this; }
  getId() { return this.id; } getName() { return this.name; } getUrl() { return 'https://sheet/' + this.id; } getSheets() { return this.sheets.slice(); }
  getSheetByName(x) { return this.sheets.find((s) => s.name === x) || null; } insertSheet(x) { write(); const s = new Sheet(this, x, []); this.sheets.push(s); return s; }
  copy(name) { write(); const t = {}; this.sheets.forEach((s) => { t[s.name] = s.d; }); return new SS('BK' + Object.keys(files).length, name, t); }
}
const props = {}, cache = {};
const ctx = {
  console: { log() {}, warn() {} }, Logger: { log() {} }, Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(W.now); } static now() { return W.now; } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), getProperties: () => Object.assign({}, props), getKeys: () => Object.keys(props),
    setProperty: (k, v) => { write(); if (Buffer.byteLength(String(v)) > 9216) throw new Error('속성 9KB 초과'); props[k] = String(v); }, setProperties: (o) => { write(); Object.keys(o).forEach((k) => { props[k] = String(o[k]); }); }, deleteProperty: (k) => { write(); delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; }, removeAll() {}, putAll() {}, getAll: () => ({}) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => !W.locked, waitLock() { if (W.locked) throw new Error('잠김'); }, releaseLock() {} }) },
  Utilities: { sleep: (ms) => { W.now += ms; if (W.sleepHook) W.sleepHook(); }, getUuid: () => crypto.randomUUID(), formatDate: (d, z, f) => { const s = new Date(d.getTime() + 9 * 3600e3).toISOString(); return f === 'yyyy-MM-dd' ? s.slice(0, 10) : s.slice(0, 19).replace('T', ' '); } },
  SpreadsheetApp: { openById: (id) => { if (!files[id]) throw new Error('파일을 열 수 없음'); return files[id]; }, flush() {}, getActiveSpreadsheet: () => null },
  Session: { getActiveUser: () => ({ getEmail: () => 'data@x.org' }), getEffectiveUser: () => ({ getEmail: () => 'data@x.org' }) },
  ScriptApp: { getProjectTriggers: () => [] },
};
vm.createContext(ctx);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
['00_config.js', '01_lib.js', '06_version.js', '08_migrate.js', '10_employee.js', '11_admin.js', '13_emp_align.js', '50_perm.js', '51_auth.js'].forEach(load);
vm.runInContext('function _apBump_() {} function _srOrgCacheClear_() {} function getMembers() { return "명단"; } function saveNotice() { return "저장"; } function _mdMarkDirty_() {} function _catMarkDirtyFromCall_() {}', ctx);
const G = (x) => vm.runInContext(x, ctx);
const newRun = () => { G('_EL_GATE_ = null; _OWNER_OK_ = false; _EMP_CACHE_ = null; _SS_CACHE_ = {};'); };          // 요청마다 전역 변수가 처음으로 돌아가는 것
const run = (f) => { newRun(); return ctx[f](); };
const rpc = (f) => { newRun(); return ctx.rpc('', f, []); };

const HEAD = ['직원ID', '이름', '연락처', '긴급연락처', '주소', 'DISC', 'MBTI', '생년월일', '팀이름', '직급', '권한', '이메일', '서명', '급수', '현재호봉', '다음승급예정월', '자격증', '자격증급수', '자격증취득일', '운전면허증', '운전가능여부', '입사일', '퇴사일', '재직중'];
const E = (id, name, mail, birth, work) => { const r = HEAD.map(() => ''); r[0] = id; r[1] = name; r[7] = birth || ''; r[11] = mail || ''; r[23] = work || 'Y'; return r; };
const line = (...p) => JSON.stringify({ state: '진행', cursor: 1, line: p.map(([id, nm], i) => ({ step: i, empId: id, name: nm, 원결재자ID: i ? id : undefined })), sig: 'data:image/png;base64,EMP01/EMP01+aaaa' });
function setup(own, hr, more) {
  Object.keys(files).forEach((k) => delete files[k]); Object.keys(props).forEach((k) => delete props[k]); Object.keys(cache).forEach((k) => delete cache[k]);
  W.writes = 0; W.dieAt = 0; W.tick = 0; W.sleepHook = null; W.locked = false;
  new SS('D', '가나 · 데이터', Object.assign({ 직원명부: [HEAD].concat(own) }, more || {}));
  new SS('E', '인사·회계', { 직원명부: [HEAD].concat(hr) });
  Object.assign(props, { SUPER_ADMIN_EMAILS: 'data@x.org', 데이터_SS_ID: 'D', ERP_SS_ID: 'E' });
}
const tab = (x, id) => files[id || 'D'].getSheetByName(x).d;
const col = (x, h, id) => { const d = tab(x, id), c = d[0].indexOf(h); return d.slice(1).map((r) => r[c]); };

// ── 글 바꾸기 ──
const M = (s, map) => ctx._elMapText_(s, (t) => (map[t] ? map[t] : t)), SW = { EMP01: 'EMP02', EMP02: 'EMP01' };
eq(M('EMP01', SW), 'EMP02', '칸 전체'); eq(M('EMP01,EMP02, EMP03', SW), 'EMP02,EMP01, EMP03', '목록은 한꺼번에 서로 바꿈');
eq(M('EMP010', SW), 'EMP010', '더 긴 번호는 그대로'); eq(M('EMP01 님이 보고함', SW), 'EMP01 님이 보고함', '글 속 번호는 그대로');
eq(M('직원 EMP01 · 새 기기', SW), '직원 EMP02 · 새 기기', '회원앱 기록'); eq(M('{"a":"EMP01","EMP02":["EMP01"],"b":"글 EMP01 글"}', SW), '{"a":"EMP02","EMP01":["EMP02"],"b":"글 EMP01 글"}', 'JSON 값·이름만');
eq(M('제출 무효: 잘못 냄 EMP01 (2026-12-24 10:00 · EMP01) — 제출 내용·서명·PDF 는 그대로 보관', SW), '제출 무효: 잘못 냄 EMP01 (2026-12-24 10:00 · EMP02) — 제출 내용·서명·PDF 는 그대로 보관', '서류 무효 메모');
eq(M('{"s":"{\\"empId\\":\\"EMP01\\"}"}', SW), '{"s":"{\\"empId\\":\\"EMP02\\"}"}', '겹친 JSON');
eq(M('"data:image/png;base64,EMP01/EMP01+"', SW), '"data:image/png;base64,EMP01/EMP01+"', '서명 그림은 그대로');

// ── 연결 확인 ──
const kim = ['김하나', 'a@x.org'], lee = ['이두리', 'b@x.org'];
setup([], []); props.ERP_SS_ID = ''; eq(rpc('getMembers'), '명단', '연결 안 한 기관은 그대로');
setup([], [E('EMP01', ...lee)]); files.D.sheets = []; eq(rpc('getMembers'), '명단', '자체 명부 탭 없음 → 통과'); eq(JSON.parse(props.EMP_LINK_STATE).ok, true, '통과를 적어 둠');
W.writes = 0; delete files.E; eq(rpc('getMembers'), '명단', '확인 뒤에는 명부를 다시 열지 않음'); eq(W.writes, 0, '확인 뒤에는 쓰지 않음');
setup([E('EMP01', ...kim), E('EMP02', ...lee)], [E('EMP01', '김하나', 'A@X.org '), E('EMP02', ...lee), E('EMP03', '박새로', 'c@x.org')], { 공지사항: [['공지ID', '작성자', '작성자명'], ['1', 'EMP01', '김하나']] });
eq(rpc('getMembers'), '명단', '번호가 같으면 통과(이메일 대소문자·빈칸 무시)');

const RECORDS = () => ({
  회원기초정보: [['회원ID', '이름', '담당자', '비고'], ['M0001', '회원1', 'EMP01', 'EMP01 담당'], ['M0002', '회원2', 'EMP02', ''], ['M0003', '회원3', 'EMP01', '']],
  세션: [['세션ID', '작성자', '작성자명', '결재JSON', '생성일시', '회차'], ['SG-1', 'EMP01', '김하나', line(['EMP01', '김하나'], ['EMP02', '이두리 (대결)']), new Date(0), 3], ['SG-2', 'EMP02', '이두리', line(['EMP02', '이두리'], ['EMP01', '김하나']), new Date(1), 4]],
  직원서명: [['직원ID', '서명', '등록일시'], ['EMP01', 'data:image/png;base64,EMP01/', ''], ['EMP02', 'data:image/png;base64,BBB', '']],
  조직설정: [['구분', '이름', '직원ID'], ['팀장', '1팀', 'EMP01']],
  회원앱기록: [['일시', '회원ID', '비고'], ['t', 'M0001', '직원 EMP02 · 새 코드']],
  자원봉사자명부: [['봉사자ID', '이름', '담당직원ID', '담당직원명'], ['V1', '봉사', 'EMP02', '이두리']],
  채번: [['접두사', '연도', '마지막번호'], ['SG', 2026, 2]],
});
const OWN = [E('EMP01', ...kim), E('EMP02', ...lee)], HR = [E('EMP01', ...lee), E('EMP02', ...kim)];
const start = () => { setup(OWN, HR, RECORDS()); Object.assign(props, { 'SR_ACTAS:data@x.org': 'EMP01', VOLUNTEER_MANAGER_IDS: 'EMP01,EMP02', 'nq:1:2': line(['EMP01', '김하나']), OTHER: 'EMP01' }); };
start();
throws(() => rpc('getMembers'), /직원ID가 서로 달라.*직원ID_1_확인/, '속성에 직접 넣어도 읽기 막힘'); throws(() => rpc('saveNotice'), /서로 달라/, '저장 막힘'); throws(() => rpc('authIssueCode'), /서로 달라/, '확인번호 발급도 막힘'); eq(rpc('authLogout').success, true, '로그아웃은 됨');
eq(tab('세션')[1][1], 'EMP01', '막기만 하고 기록은 그대로');
newRun(); has(ctx._empLinkGate_(), /잠시 멈췄/, '트리거도 쉼');
delete props.ERP_SS_ID; eq(rpc('getMembers'), '명단', '속성을 지우면 바로 다시 열림');
W.locked = true; props.ERP_SS_ID = 'E'; delete props.EMP_LINK_STATE; throws(() => rpc('getMembers'), /확인하고 있습니다/, '다른 요청이 비교 중이면 기다리라고 함'); W.locked = false;
props.ERP_SS_ID = '없는파일'; throws(() => rpc('getMembers'), /읽지 못해/, '파일을 못 열면 통과시키지 않음');
// 앱 안의 길로 넣기
start(); props.ERP_SS_ID = ''; newRun(); eq(ctx.saveAppSettings({ erpSsId: 'E' }).success, false, '앱 설정: 다르면 연결 안 함'); eq(props.ERP_SS_ID, '', '앱 설정: 속성도 그대로');
setup(OWN, OWN, {}); props.ERP_SS_ID = ''; newRun(); eq(ctx._empLinkSet_('E'), '', '맞으면 연결'); eq([props.ERP_SS_ID, JSON.parse(props.EMP_LINK_STATE).ok], ['E', true], '맞으면 속성과 확인 결과');
// 기록이 하나도 없으면 맞출 것도 없다 → 자체 명부 번호만 맞추고 연결
setup(OWN, HR, {}); eq(rpc('getMembers'), '명단', '기록이 없으면 바로 연결'); eq(col('직원명부', '직원ID'), ['EMP02', 'EMP01'], '자체 명부 번호도 맞춤');

// ── 맞추기: 서로 바꾸기 ──
const want = (() => {          // 바뀐 뒤의 모습
  const w = {};
  w.회원 = ['EMP02', 'EMP01', 'EMP02']; w.작성 = ['EMP02', 'EMP01']; w.서명 = ['EMP01', 'EMP02'];          // 직원서명 탭은 인사·회계가 자기 번호로 쓴 것이라 그대로
  w.결재 = [line(['EMP02', '김하나'], ['EMP01', '이두리 (대결)']), line(['EMP01', '이두리'], ['EMP02', '김하나'])]; return w;
})();
const checkDone = (m) => {
  eq([col('회원기초정보', '담당자'), col('세션', '작성자'), col('직원서명', '직원ID'), col('세션', '결재JSON')], [want.회원, want.작성, want.서명, want.결재], m + ': 기록');
  eq([tab('회원기초정보')[1][3], tab('회원앱기록')[1][2], tab('자원봉사자명부')[1][2], tab('조직설정')[1][2], tab('직원서명')[1][1]], ['EMP01 담당', '직원 EMP01 · 새 코드', 'EMP01', 'EMP02', 'data:image/png;base64,EMP01/'], m + ': 그 밖의 칸');
  eq([col('직원명부', '직원ID'), col('직원명부', '이름')], [['EMP02', 'EMP01'], ['김하나', '이두리']], m + ': 자체 명부');
  eq([props['SR_ACTAS:data@x.org'], props.VOLUNTEER_MANAGER_IDS, JSON.parse(props['nq:1:2']).line[0].empId, props.OTHER], ['EMP02', 'EMP02,EMP01', 'EMP02', 'EMP01'], m + ': 속성');
  eq([JSON.parse(props.EMP_LINK_STATE).ok, props.EMP_ALIGN_JOB], [true, undefined], m + ': 상태'); eq(rpc('getMembers'), '명단', m + ': 다시 열림');
};
start(); throws(() => run('직원ID_2_맞추기'), /1_확인 함수를 먼저/, '미리보기 없이는 실행 안 함');
const hrBefore = JSON.stringify(files.E.sheets[0].d), before = JSON.stringify(files.D.sheets.map((s) => s.d));
has(run('직원ID_1_확인'), /EMP01 김하나 → EMP02[\s\S]*직원ID_2_맞추기/, '확인: 바뀔 내용');
eq(JSON.stringify(files.D.sheets.slice(0, -1).map((s) => s.d)), before, '확인: 기록은 그대로'); eq(tab('직원ID맞추기')[1].slice(0, 7), ['EMP01', '김하나', 'a@x.org', '재직', 5, 'EMP02', '김하나'], '확인: 표');
eq(ctx._sessionPut_('EMP01').length, 64, '접속'); const tok = Object.keys(cache).find((k) => k.startsWith('sess:')).slice(5); eq(ctx._sessionEmp_(tok), 'EMP01', '접속 기억');
let blockedInJob = ''; W.sleepHook = () => { try { rpc('saveNotice'); } catch (e) { blockedInJob = e.message; } };
has(run('직원ID_2_맞추기'), /맞췄습니다/, '맞추기'); W.sleepHook = null; has(blockedInJob, /맞추는 중/, '맞추는 중에는 막힘'); checkDone('서로 바꾸기');
eq(ctx._sessionEmp_(tok), '', '옛 번호로 기억된 접속은 끊김');
eq(JSON.stringify(files.E.sheets[0].d), hrBefore, '인사·회계 파일은 그대로');
const bk = Object.keys(files).find((k) => k.startsWith('BK')); eq(JSON.stringify(files[bk].sheets.slice(0, -1).map((s) => s.d)), before, '백업 = 바꾸기 전');
eq([tab('세션')[1][5], tab('세션')[1][4].getTime(), tab('채번')[1][2]], [3, 0, 2], '숫자·날짜는 그대로');
has(run('직원ID_2_맞추기'), /이미 맞춰져/, '두 번 실행'); checkDone('두 번 실행한 뒤'); has(run('직원ID_1_확인'), /이미 바르게/, '맞춘 뒤 확인'); has(run('직원ID_3_취소하고_연결끊기'), /여기서는 끊지 않/, '맞춘 뒤 취소는 안 함');

// ── 어디에서 끊겨도: 쓰기마다 한 번씩 끊어 보고 다시 실행 ──
start(); run('직원ID_1_확인'); W.writes = 0; run('직원ID_2_맞추기'); const total = W.writes; let cuts = 0;
for (let k = 1; k <= total; k++) {
  start(); run('직원ID_1_확인'); W.writes = 0; W.dieAt = k; let died = false;
  try { run('직원ID_2_맞추기'); } catch (e) { died = true; } W.dieAt = 0; if (!died) { fail++; console.log('FAIL 끊기지 않음', k); continue; } cuts++;
  if (props.EMP_LINK_STATE && JSON.parse(props.EMP_LINK_STATE).ok !== true) throws(() => rpc('saveNotice'), /직원ID/, k + '번째 쓰기에서 끊긴 동안 막힘');
  run('직원ID_2_맞추기'); checkDone(k + '번째 쓰기에서 끊긴 뒤 다시 실행');
  // 같은 자리에서 끊긴 뒤 취소
  start(); run('직원ID_1_확인'); W.writes = 0; W.dieAt = k; try { run('직원ID_2_맞추기'); } catch (e) {} W.dieAt = 0;
  if (JSON.parse(props.EMP_LINK_STATE || '{}').ok === true) continue;          // 다 끝나고 정리만 남은 자리
  // 취소도 도중에 한 번 끊는다
  W.writes = 0; W.dieAt = 1 + (k % 5); try { run('직원ID_3_취소하고_연결끊기'); } catch (e) {} W.dieAt = 0;
  if (props.ERP_SS_ID || props.EMP_ALIGN_JOB) run('직원ID_3_취소하고_연결끊기');
  eq(JSON.stringify(files.D.sheets.filter((s) => !s.name.startsWith('직원ID맞추기')).map((s) => s.d)), before, k + '번째에서 끊긴 뒤 취소: 원래대로');
  eq([props['SR_ACTAS:data@x.org'], props.VOLUNTEER_MANAGER_IDS, props.ERP_SS_ID], ['EMP01', 'EMP01,EMP02', undefined], k + '번째 취소: 속성'); eq(rpc('getMembers'), '명단', k + '번째 취소: 다시 열림');
}
n++; if (cuts < 15) { fail++; console.log('FAIL 끊어 본 자리가 적음', cuts); }
// 시간이 모자라 나눠 하기
start(); run('직원ID_1_확인'); W.tick = 30000; let turns = 0, msg = ''; do { msg = run('직원ID_2_맞추기'); turns++; } while (/한 번 더 실행/.test(msg) && turns < 20); W.tick = 0; eq(turns > 1 && /맞췄습니다/.test(msg), true, '여러 번에 나눠 끝냄 ' + turns); checkDone('나눠 하기');

// ── 셋이 돌려 바꾸기, 번호 길이가 달라짐 ──
setup([E('EMP01', ...kim), E('EMP02', ...lee), E('EMP3', '박셋', 'c@x.org')], [E('EMP01', '박셋', 'c@x.org'), E('EMP02', ...kim), E('EMP10', ...lee)], { 세션: [['세션ID', '작성자', '작성자명'], ['1', 'EMP01', '김하나'], ['2', 'EMP02', '이두리'], ['3', 'EMP3', '박셋'], ['4', 'EMP01', '김하나']] });
run('직원ID_1_확인'); run('직원ID_2_맞추기'); eq(col('세션', '작성자'), ['EMP02', 'EMP10', 'EMP01', 'EMP02'], '돌려 바꾸기');

// ── 짝을 못 찾은 직원 ──
const rec = (...a) => ({ 세션: [['세션ID', '작성자', '작성자명']].concat(a.map(([id, nm], i) => ['S' + i, id, nm])) });
const unsure = (own, hr, r, re, m) => { setup(own, hr, r); const s = JSON.stringify(tab('세션')); has(run('직원ID_1_확인'), re, m); throws(() => run('직원ID_2_맞추기'), /확인이 필요한 직원/, m + ': 실행 안 함'); eq(JSON.stringify(tab('세션')), s, m + ': 기록 그대로'); throws(() => rpc('getMembers'), /직원ID/, m + ': 막힘'); };
unsure([E('EMP01', '김하나', ''), E('EMP02', ...lee)], HR, rec(['EMP01', '김하나'], ['EMP02', '이두리']), /✗ EMP01 김하나 — 이름만 같음/, '이메일 빈칸 + 이름만 같음');
unsure([E('EMP01', '김하나', 'same@x.org'), E('EMP02', '이두리', 'same@x.org')], [E('EMP01', '이두리', 'same@x.org'), E('EMP02', '김하나', 'same@x.org')], rec(['EMP01', '김하나']), /✗ EMP01/, '같은 이메일을 두 명이 씀');
unsure([E('EMP01', '김하나', 'a@x.org')], [E('EMP01', ...lee), E('EMP02', '최다른', 'a@x.org')], rec(['EMP01', '김하나']), /이메일은 같은데 이름이 다름/, '이메일은 같고 이름이 다름');
unsure([E('EMP01', ...kim), E('EMP02', '정퇴사', '', '', 'N')], [E('EMP01', ...kim), E('EMP02', ...lee)], rec(['EMP02', '정퇴사']), /✗ EMP02 정퇴사 — 인사·회계 직원명부에 없음/, '인사·회계에 없는 퇴사자');
unsure([E('EMP01', ...kim)], [E('EMP01', ...kim), E('EMP07', ...lee)], rec(['EMP07', '옛직원']), /✗ EMP07 옛직원/, '직원 등록에서 줄을 지운 번호');
unsure([E('EMP01', '김하나', ''), E('EMP02', '김하나', '')], [E('EMP01', '이두리', ''), E('EMP05', '김하나', '')], rec(['EMP01', '김하나']), /같은 이름이 여러 명/, '동명이인');
// 사람이 표에 적으면 풀린다
setup([E('EMP01', '김하나', ''), E('EMP02', ...lee)], HR, rec(['EMP01', '김하나'], ['EMP02', '이두리'])); run('직원ID_1_확인'); tab('직원ID맞추기')[1][8] = 'EMP02';
has(run('직원ID_1_확인'), /직접 적음[\s\S]*직원ID_2_맞추기/, '직접 적은 번호로 풀림'); eq(tab('직원ID맞추기')[1][8], 'EMP02', '적은 값은 표에 남음'); run('직원ID_2_맞추기'); eq(col('세션', '작성자'), ['EMP02', 'EMP01'], '직접 적은 번호로 맞춤');
setup([E('EMP01', '김하나', ''), E('EMP02', ...lee)], HR, rec(['EMP01', '김하나'], ['EMP02', '이두리'])); run('직원ID_1_확인'); tab('직원ID맞추기')[1][8] = 'EMP01'; has(run('직원ID_1_확인'), /두 명이 인사·회계의 같은 직원/, '두 명이 한 번호가 되게 적으면 막음');
// 이메일이 비어도 이름+생년월일이 같으면 짝, 날짜 모양이 달라도 됨
setup([E('EMP01', '김하나', '', '1990-01-02'), E('EMP02', ...lee)], [E('EMP01', ...lee), E('EMP02', '김하나', 'a@x.org', new Date('1990-01-02T00:00:00+09:00'))], rec(['EMP01', '김하나'])); has(run('직원ID_1_확인'), /이름과 생년월일이 같음/, '이름+생년월일'); run('직원ID_2_맞추기'); eq(col('세션', '작성자'), ['EMP02'], '이름+생년월일로 맞춤');
// 기록이 없는 시험용 직원은 막지 않고, 번호가 겹치지 않게 표시만
setup([E('EMP01', '시험', ''), E('EMP02', ...lee)], [E('EMP01', ...kim), E('EMP02', ...lee)], rec(['EMP02', '이두리'])); eq(rpc('getMembers'), '명단', '기록 없는 시험용 줄은 통과'); eq(col('직원명부', '직원ID'), ['미사용-EMP01', 'EMP02'], '남은 번호 정리');
// 손으로 직원 등록의 번호만 바꾼 경우(기록은 옛 번호) → 명부끼리는 같아도 통과시키지 않는다
setup(HR, HR, rec(['EMP01', '김하나'], ['EMP02', '이두리'])); throws(() => rpc('getMembers'), /직원ID/, '손으로 명부만 바꿈: 막힘'); has(run('직원ID_1_확인'), /해샘에 알려[\s\S]*기록에 적힌 이름이/, '손으로 명부만 바꿈: 알림'); has(run('직원ID_3_취소하고_연결끊기'), /더 섞일 수/, '섞인 기록은 연결 끊기도 멈춤');
// 어긋난 채 이미 연결해서 쓴 기관(두 번호 체계가 섞임)
setup(OWN, HR, rec(['EMP01', '김하나'], ['EMP02', '김하나'])); has(run('직원ID_1_확인'), /해샘에 알려/, '섞인 기록은 자동으로 맞추지 않음'); throws(() => run('직원ID_2_맞추기'), /확인이 필요/, '섞인 기록: 실행 안 함');
// 처음부터 연결해 쓴 기관: 옛 시험용 줄이 남아 있거나, 연결 뒤 인사·회계에만 등록한 직원의 기록이 있어도 막지 않는다
setup([E('EMP01', '시험', '')], HR, rec(['EMP01', '이두리'], ['EMP02', '김하나'])); eq(rpc('getMembers'), '명단', '이미 연결해 쓴 기관 + 남은 시험용 줄'); eq([col('세션', '작성자'), col('직원명부', '직원ID')], [['EMP01', 'EMP02'], ['미사용-EMP01']], '기록은 그대로, 남은 줄만 표시');
setup([E('EMP01', ...kim)], [E('EMP01', ...kim), E('EMP05', ...lee)], { 세션: rec(['EMP01', '김하나'], ['EMP05', '이두리']).세션, 업무PC: [['기기ID', '이름', '등록직원ID'], ['P1', '사무실', 'EMP05']] }); eq(rpc('getMembers'), '명단', '연결 뒤에 등록한 직원의 기록');
setup([E('EMP01', ...kim), E('EMP02', ...lee)], [E('EMP01', ...kim), E('EMP02', ...lee), E('EMP05', '박셋', 'c@x.org')], { 업무PC: [['기기ID', '이름', '등록직원ID'], ['P1', '사무실', 'EMP05']] }); eq(rpc('getMembers'), '명단', '이름이 안 남은 번호도 나머지가 맞으면 통과');
// 개명은 섞인 것으로 보지 않는다
setup([E('EMP01', '김새이름', 'a@x.org')], [E('EMP01', '김새이름', 'a@x.org')], rec(['EMP01', '김하나'])); eq(rpc('getMembers'), '명단', '개명');
// 대표 이메일을 첫 직원에게 넣은 기관 — 번호도 이메일도 같지만 다른 사람
unsure([E('EMP01', '김하나', 'office@x.org')], [E('EMP01', '이두리', 'office@x.org')], rec(['EMP01', '김하나']), /✗ EMP01 김하나 — 이메일은 같은데 이름이 다름/, '대표 이메일 + 같은 번호');
// 연결을 끊었다가 다시 이으면 새로 비교한다
setup([E('EMP01', ...kim)], [E('EMP01', ...kim)], rec(['EMP01', '김하나'])); rpc('getMembers'); delete props.ERP_SS_ID; rpc('getMembers'); tab('직원명부').push(E('EMP02', '박새로', 'n@x.org')); tab('세션').push(['S9', 'EMP02', '박새로']); files.E.sheets[0].d.push(E('EMP02', ...lee)); props.ERP_SS_ID = 'E'; throws(() => rpc('getMembers'), /서로 달라/, '끊은 사이 생긴 번호');
// 막힌 것을 풀려고 자체 명부 줄을 지운 경우
setup([], HR, rec(['EMP01', '김하나'], ['EMP02', '이두리'])); throws(() => rpc('getMembers'), /직원ID/, '명부를 지워도 막힘'); setup([], HR, rec(['EMP01', '이두리'], ['EMP02', '김하나'], ['EMP01', '옛이름'])); eq(rpc('getMembers'), '명단', '처음부터 연결한 기관은 통과');
// 연결해 써 온 기관: 이름이 안 남는 칸이 섞여 있어도, 겹치지 않는 퇴사자 번호가 있어도 막지 않는다
setup(OWN, HR, { 세션: rec(['EMP01', '이두리']).세션, 업무PC: [['기기ID', '이름', '등록직원ID'], ['P1', '사무실', 'EMP02']] }); eq(rpc('getMembers'), '명단', '이미 인사·회계 번호로 쓴 기록 + 이름 없는 칸'); eq(col('업무PC', '등록직원ID'), ['EMP02'], '이름 없는 칸도 그대로');
setup([E('EMP01', ...kim), E('EMP02', '정퇴사', '', '', 'N')], [E('EMP01', ...kim), E('EMP03', ...lee)], rec(['EMP02', '정퇴사'], ['EMP03', '이두리'])); eq(rpc('getMembers'), '명단', '인사·회계가 쓰지 않는 퇴사자 번호는 그대로'); eq(col('직원명부', '직원ID'), ['EMP01', 'EMP02'], '퇴사자 번호 그대로');
unsure([E('EMP01', ...kim), E('EMP05', '정퇴사', '', '', 'N')], [E('EMP01', ...kim), E('EMP03', ...lee)], rec(['EMP05', '정퇴사']), /✗ EMP05/, '앞으로 인사·회계가 붙일 수 있는 번호');
setup([E('EMP01', ...kim), E('EMP05', '정퇴사', '', '', 'N')], [E('EMP01', ...kim), E('EMP03', ...lee)], rec(['EMP05', '정퇴사'], ['EMP03', '이두리'])); { const m = run('직원ID_1_확인'); eq(/연결끊기/.test(m), false, '연결해 써 온 기관에는 끊기를 권하지 않음'); } has(run('직원ID_3_취소하고_연결끊기'), /더 섞일 수/, '연결해 써 온 기관은 끊기도 멈춤');
// 시작하다 강제로 끝난 뒤 명부가 바뀌어도 1번으로 돌아갈 수 있다
start(); run('직원ID_1_확인'); W.sleepHook = () => { W.writes = 0; W.dieAt = 1; }; try { run('직원ID_2_맞추기'); } catch (e) {} W.sleepHook = null; W.dieAt = 0; eq([JSON.parse(props.EMP_LINK_STATE).job, props.EMP_ALIGN_JOB], [true, undefined], '백업 전에 끊긴 상태');
files.E.sheets[0].d.push(E('EMP05', '새직원', 'z@x.org')); files.E.sheets[0].d[2][0] = 'EMP04'; throws(() => run('직원ID_2_맞추기'), /다시 실행해 내용/, '명부가 바뀜'); has(run('직원ID_1_확인'), /EMP01 김하나 → EMP04/, '1번이 다시 됨'); run('직원ID_2_맞추기'); eq(col('세션', '작성자'), ['EMP04', 'EMP01'], '이어서 맞춤');
// 잠금을 기다리던 요청이 맞추는 중 표시를 지우지 않는다
start(); run('직원ID_1_확인'); W.writes = 0; W.dieAt = 12; try { run('직원ID_2_맞추기'); } catch (e) {} W.dieAt = 0; eq(!!props.EMP_ALIGN_JOB, true, '맞추는 중'); { const s = props.EMP_LINK_STATE; delete props.EMP_LINK_STATE; throws(() => rpc('getMembers'), /맞추는 중/, '진행 표시가 남아 있으면 비교하지 않음'); props.EMP_LINK_STATE = s; } run('직원ID_2_맞추기'); checkDone('그 뒤 이어서');
// 같은 번호 두 줄
setup([E('EMP01', ...kim)], [E('EMP01', ...kim), E('EMP01', ...lee)], rec(['EMP01', '김하나'])); has(run('직원ID_1_확인'), /같은 직원ID가 두 줄/, '인사·회계에 같은 번호 두 줄');

// ── 맞추는 사이에 시트가 바뀜 ──
const race = (hook) => { start(); run('직원ID_1_확인'); W.writes = 0; const C = SS.prototype.copy; SS.prototype.copy = function (x) { const b = C.call(this, x); hook(); return b; }; try { return run('직원ID_2_맞추기'); } finally { SS.prototype.copy = C; } };
throws(() => race(() => tab('세션').splice(1, 1)), /백업 사본이 원본과 달라/, '백업하는 사이 줄이 지워짐'); throws(() => rpc('saveNotice'), /서로 달라/, '그래도 막힌 채');
start(); run('직원ID_1_확인'); { let k = 0; const s = files.D.getSheetByName('회원앱기록'), g = s.getDataRange; s.getDataRange = function () { if (props.EMP_ALIGN_JOB && !k++) this.d.push(['t2', 'M0002', '직원 EMP01 · 새 기기']); return g.call(this); }; }
has(run('직원ID_2_맞추기'), /맞췄습니다[\s\S]*들어온 줄 1개/, '다른 앱이 줄을 더해도 끝내고 알림');
start(); run('직원ID_1_확인'); files.E.sheets[0].d[1][11] = 'b2@x.org'; files.E.sheets[0].d.push(E('EMP09', ...lee)); files.E.sheets[0].d.splice(1, 1); throws(() => run('직원ID_2_맞추기'), /명부가 바뀌었|확인이 필요/, '확인한 뒤 명부가 바뀌면 다시 확인');
eq(col('세션', '작성자'), ['EMP01', 'EMP02'], '명부가 바뀐 경우 기록 그대로');
// 줄이 밀리면 멈춘다(다른 사람 줄을 고치지 않음)
start(); run('직원ID_1_확인'); { let k = 0; const s = files.D.getSheetByName('자원봉사자명부'), g = s.getDataRange; s.getDataRange = function () { if (JSON.parse(props.EMP_LINK_STATE).job && props.EMP_ALIGN_JOB && !k++) this.d.splice(1, 0, ['V0', '앞줄', 'EMP01', '김하나']); return g.call(this); }; }
throws(() => run('직원ID_2_맞추기'), /바뀌었습니다\(2행/, '줄이 밀리면 멈춤'); throws(() => rpc('saveNotice'), /맞추는 중/, '멈춘 뒤에도 막힘'); has(run('직원ID_3_취소하고_연결끊기'), /원래대로[\s\S]*되돌리지 못/, '취소로 나옴'); eq(col('세션', '작성자'), ['EMP01', 'EMP02'], '취소하면 다른 탭은 원래대로');
// 수식 칸
start(); files.D.getSheetByName('세션').f['2,2'] = '=A1'; run('직원ID_1_확인'); throws(() => run('직원ID_2_맞추기'), /수식/, '수식이 든 칸은 덮어쓰지 않음');

// ── 무작위: 번호를 마구 섞어도 기록마다 사람이 그대로인가 ──
let seed = 7; const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k; }, shuf = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
for (let t = 0; t < 60; t++) {
  const N = 2 + rnd(12), ppl = Array.from({ length: N }, (_, i) => ['직원' + String.fromCharCode(0xac00 + i * 30), 'p' + i + '@x.org']), ids = shuf(Array.from({ length: N + 4 }, (_, i) => 'EMP' + ('0' + (i + 1)).slice(-2)));
  const a = ppl.map((p, i) => ['EMP' + ('0' + (i + 1)).slice(-2), p]), b = ppl.map((p, i) => [ids[i], p]), rows = Array.from({ length: 40 }, (_, i) => { const x = a[rnd(N)], y = a[rnd(N)]; return ['S' + i, x[0], x[1][0], line([x[0], x[1][0]], [y[0], y[1][0]])]; });
  setup(a.map(([id, p]) => E(id, ...p)), b.map(([id, p]) => E(id, ...p)), { 세션: [['세션ID', '작성자', '작성자명', '결재JSON']].concat(rows) });
  if (/2_맞추기/.test(run('직원ID_1_확인'))) { W.writes = 0; W.dieAt = 1 + rnd(12); try { run('직원ID_2_맞추기'); } catch (e) {} W.dieAt = 0; run('직원ID_2_맞추기'); }
  const who = Object.fromEntries(b.map(([id, p]) => [id, p[0]])), bad = tab('세션').slice(1).filter((r) => who[r[1]] !== r[2] || JSON.parse(r[3]).line.some((l) => who[l.empId] !== l.name)).length;
  eq(bad, 0, '무작위 ' + t);
}

// ── 다른 파일과의 이음매 ──
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
eq(fs.readdirSync(root).filter((f) => /^\d\d_.*\.js$/.test(f) && /setProperty\('ERP_SS_ID'/.test(read(f))).sort(), ['13_emp_align.js', '99_main.js'], 'ERP_SS_ID 를 넣는 자리');
eq((read('99_main.js').match(/setProperty\('ERP_SS_ID', ([^)]+)\)/g) || []), ["setProperty('ERP_SS_ID', boundId)"], '첫 설정은 자기 파일만 직접 넣음'); eq(['02_setup.js', '11_admin.js', '99_main.js'].every((f) => /_empLinkSet_\(/.test(read(f))), true, '설정_옵션·앱 설정·첫 설정은 확인을 거침');
fs.readdirSync(root).filter((f) => /^\d\d_.*\.js$/.test(f)).forEach((f) => { const s = read(f), a = (s.match(/^  if \(_migPending_\(\)\) return;/gm) || []).length, b = (s.match(/^  if \(_empLinkGate_\(\)\) return;/gm) || []).length; if (a || b) eq(b, a, '시간 트리거 ' + f); });
console.log(fail ? fail + '건 실패 / ' + n : '모두 통과 (' + n + '건, 끊어 본 자리 ' + cuts + '곳)'); process.exit(fail ? 1 : 0);
