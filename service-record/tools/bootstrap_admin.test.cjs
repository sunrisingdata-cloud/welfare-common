// node tools/bootstrap_admin.test.cjs — 첫 설치 관리자 지정(_bootstrapAdmin_, 50_perm.js) 시험. 구글 서비스는 가짜로 바꾼다.
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '50_perm.js'), 'utf8');
const fn = src.slice(src.indexOf('var _BOOT_KEYS_'), src.indexOf('// 편집기·트리거 전용 문'));
let fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fail++; console.log('FAIL', m, JSON.stringify(a)); } };
function run(props, active, effective, admin) {
  const store = Object.assign({}, props);
  const ctx = {
    console: { log() {} },
    isSuperAdmin: () => !!admin,
    _requireSuperAdmin_: () => { if (!admin) throw new Error('막힘'); },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getActiveUser: () => ({ getEmail: () => active }), getEffectiveUser: () => ({ getEmail: () => effective }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => store[k] || null, setProperties: (o) => Object.assign(store, o) }) },
  };
  vm.createContext(ctx); vm.runInContext(fn, ctx);
  let ok = true; try { ctx._bootstrapAdmin_(); } catch (e) { ok = false; }
  return { ok, admin: store.SUPER_ADMIN_EMAILS || '', done: store.BOOTSTRAP_DONE || '' };
}
eq(run({}, 'A@x.org', 'a@x.org'), { ok: true, admin: 'a@x.org', done: '1' }, '새 설치, 편집기 실행자 = 관리자');
eq(run({}, 'v@x.org', 'a@x.org'), { ok: false, admin: '', done: '' }, '웹 방문자는 통과 못 함');
eq(run({}, '', ''), { ok: false, admin: '', done: '' }, '이메일 안 보임');
eq(run({ 데이터_SS_ID: 'S' }, 'a@x.org', 'a@x.org'), { ok: false, admin: '', done: '' }, '이미 데이터 파일 있음');
eq(run({ ERP_SS_ID: 'E' }, 'a@x.org', 'a@x.org'), { ok: false, admin: '', done: '' }, '인사급여 연결 있음');
eq(run({ BOOTSTRAP_DONE: '1' }, 'a@x.org', 'a@x.org'), { ok: false, admin: '', done: '1' }, '한 번 지정한 뒤 명단을 비워도 다시 안 됨');
eq(run({ SUPER_ADMIN_EMAILS: 'b@x.org' }, 'a@x.org', 'a@x.org'), { ok: false, admin: 'b@x.org', done: '' }, '관리자 있으면 그대로');
eq(run({ 데이터_SS_ID: 'S' }, 'a@x.org', 'a@x.org', true), { ok: true, admin: '', done: '' }, '기존 관리자는 그대로 통과');
console.log(fail ? fail + '건 실패' : '모두 통과 (8건)'); process.exit(fail ? 1 : 0);
