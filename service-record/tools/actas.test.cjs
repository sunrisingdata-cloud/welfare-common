// whoAmI 대리(actAs) 판정 시험 — 직원명부 없는 최고관리자만 탄다. node tools/actas.test.cjs
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../10_employee.js', 'utf8');
function run(o) {
  const props = Object.assign({}, o.props);
  const ctx = {
    CONFIG: {}, safe_: f => { try { return f(); } catch (e) { return { _error: String(e) }; } },
    Session: { getActiveUser: () => ({ getEmail: () => o.email }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] == null ? null : props[k] }) },
    _prop_: (k, d) => props[k] == null ? d : props[k],
    _IN_WEB_: o.web !== false, isSuperAdmin: () => !!o.sa, _getEmployees_: () => o.emps,
  };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  ctx._getEmployees_ = () => o.emps;           // 10_employee.js 가 정의한 것을 시험용으로 덮는다
  ctx._getEmployeeById_ = id => o.emps.filter(e => e.직원ID === String(id))[0] || null;
  return { w: ctx.whoAmI(), mute: ctx._actAsMute_() };
}
const emps = [{ 직원ID: 'E1', 이메일: 'staff@x.org' }, { 직원ID: 'E2', 이메일: 'boss@x.org' }];
const key = 'SR_ACTAS:data@x.org';
let r = run({ email: 'data@x.org', sa: true, emps, props: { [key]: 'E1' } });
assert(r.w.actAs && r.w.employee.직원ID === 'E1' && r.mute, '명부 없는 최고관리자는 대리');
r = run({ email: 'boss@x.org', sa: true, emps, props: { 'SR_ACTAS:boss@x.org': 'E1' } });
assert(!r.w.actAs && r.w.employee.직원ID === 'E2' && !r.mute, '명부에 있는 최고관리자는 본인');
r = run({ email: 'data@x.org', sa: false, emps, props: { [key]: 'E1' } });
assert(!r.w.actAs && !r.w.employee && !r.mute, '일반(최고관리자 아님)은 대리 안 함');
r = run({ email: 'data@x.org', sa: true, emps, props: { [key]: 'E1', ACTAS_OFF: '1' } });
assert(!r.w.actAs && !r.w.employee, 'ACTAS_OFF 면 끔');
r = run({ email: 'data@x.org', sa: true, emps, props: {} });
assert(!r.w.actAs && !r.w.employee, '고른 직원 없으면 대리 아님');
r = run({ email: 'data@x.org', sa: true, emps, props: { [key]: 'E1' }, web: false });
assert(!r.w.actAs && !r.mute, '트리거·편집기(화면 밖)에서는 대리 아님 — 알림이 막히지 않는다');
console.log('actas 6건 통과');
