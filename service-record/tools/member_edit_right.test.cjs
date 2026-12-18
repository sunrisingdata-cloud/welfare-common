// node tools/member_edit_right.test.cjs — 회원 정보 수정 권한(_memberEditRight_, 70_member.js) 시험. 직급 판정(_isLeadUp_)은 가짜로 바꾼다.
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '70_member.js'), 'utf8');
const fn = src.slice(src.indexOf('function _leadSure_'), src.indexOf('function updateMember'));
const ctx = { _isLeadUp_: (e) => e.lead === true || e.broken === true, _srRoleFor_: (e) => (e.broken ? { _error: true } : null) }; vm.createContext(ctx); vm.runInContext(fn, ctx);
let fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fail++; console.log('FAIL', m, JSON.stringify(a)); } };
const R = (emp, owner, sup) => ctx._memberEditRight_({ superAdmin: !!sup, employee: emp }, owner);
eq(R(null, 'E1', true), { edit: true, owner: true }, '최고관리자');
eq(R({ 직원ID: 'E9', 행정담당자: true }, 'E1'), { edit: true, owner: true }, '행정담당자');
eq(R({ 직원ID: 'E9', lead: true }, 'E1'), { edit: true, owner: true }, '팀장');
eq(R({ 직원ID: 'E1' }, 'E1'), { edit: true, owner: false }, '담당자 본인 — 담당자 칸은 못 바꿈');
eq(R({ 직원ID: 'E2' }, 'E1'), { edit: false, owner: false }, '다른 직원의 회원');
eq(R({ 직원ID: 'E2' }, ''), { edit: true, owner: false }, '담당자 없는 회원');
eq(R(null, ''), { edit: false, owner: false }, '직원 아님');
eq(R({ 직원ID: 'E2', broken: true }, 'E1'), { edit: false, owner: false }, '조직 설정 못 읽음 — 팀장으로 보지 않음');
console.log(fail ? fail + '건 실패' : '모두 통과 (8건)'); process.exit(fail ? 1 : 0);
