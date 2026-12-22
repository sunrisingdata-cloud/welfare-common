// node tools/common.test.cjs — 공용판 분기 시험: 기관 이름(_instName_)·슬랙 판정(_slackOn_)·목록 덮어쓰기·직원명부 판정·서류 표시(_dreqDisplay_)
const fs = require('fs'), vm = require('vm'), path = require('path');
const props = {};
const ctx = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null) }) },
  _ymd_: (v) => String(v || ''), _todayYmd_: () => '2026-12-18', _mdocTeamOf_: () => '팀', safe_: (f) => f(), _srOrg_: () => ({}),
};
vm.createContext(ctx);
['00_config.js', '10_employee.js', '84_member_submit.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx));
// 00_config 의 _PROPS_ 는 시험 안에서 같은 객체를 본다 — 속성을 바꿔 가며 확인
let fail = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { fail++; console.log('FAIL', m, x, '!=', y); } };
const set = (o) => { Object.keys(props).forEach((k) => delete props[k]); Object.assign(props, o); };

// 기관 이름: INST_NAME → APP_TITLE → '우리 기관'
set({}); eq(ctx._instName_(), '우리 기관', '이름 기본');
set({ APP_TITLE: '서비스기록 앱' }); eq(ctx._instName_(), '서비스기록 앱', '이름 APP_TITLE');
set({ APP_TITLE: '앱', INST_NAME: '가나다 복지관' }); eq(ctx._instName_(), '가나다 복지관', '이름 INST_NAME 우선');

// 슬랙: SLACK_ON=Y 이고 봇 주소·비밀값 둘 다 있을 때만
set({}); eq(ctx._slackOn_(), false, '슬랙 기본 꺼짐');
set({ SLACK_ON: 'Y' }); eq(ctx._slackOn_(), false, '슬랙 봇 값 없음');
set({ SLACK_ON: 'Y', SUNRISING_BOT_URL: 'u' }); eq(ctx._slackOn_(), false, '슬랙 비밀값 없음');
set({ SUNRISING_BOT_URL: 'u', SUNRISING_BOT_SECRET: 's' }); eq(ctx._slackOn_(), false, '슬랙 SLACK_ON 없음');
set({ SLACK_ON: 'y', SUNRISING_BOT_URL: 'u', SUNRISING_BOT_SECRET: 's' }); eq(ctx._slackOn_(), false, '슬랙 소문자 y 는 아님');
set({ SLACK_ON: 'Y', SUNRISING_BOT_URL: 'u', SUNRISING_BOT_SECRET: 's' }); eq(ctx._slackOn_(), true, '슬랙 켜짐');

// 목록 덮어쓰기
set({}); eq(ctx._listOverride_('구분', ['a']), ['a'], '목록 기본');
set({ LIST_OVERRIDES: '{"구분":["취업회원"],"기록월":[3,4]}' }); eq(ctx._listOverride_('구분', ['a']), ['취업회원'], '목록 덮어씀');
eq(ctx._listOverride_('기록월', []), ['3', '4'], '목록 글자로');
eq(ctx._listOverride_('없는이름', ['x']), ['x'], '없는 이름은 기본');
set({ LIST_OVERRIDES: '깨진JSON' }); eq(ctx._listOverride_('구분', ['a']), ['a'], '깨진 JSON 은 기본');
set({ LIST_OVERRIDES: '{"구분":[]}' }); eq(ctx._listOverride_('구분', ['a']), ['a'], '빈 목록은 기본');

// 직원명부: ERP_SS_ID 가 있고 데이터 파일과 다르면 인사·회계 연동, 아니면 자체 명부
set({ 데이터_SS_ID: 'D' }); eq([ctx._selfHostEmp_(), ctx._erpLinked_(), ctx._erpSsId_()], [true, false, 'D'], '명부 ERP 없음 → 자체');
set({ 데이터_SS_ID: 'D', ERP_SS_ID: 'D' }); eq([ctx._selfHostEmp_(), ctx._erpLinked_(), ctx._erpSsId_()], [true, false, 'D'], '명부 ERP=데이터 → 자체');
set({ 데이터_SS_ID: 'D', ERP_SS_ID: 'E' }); eq([ctx._selfHostEmp_(), ctx._erpLinked_(), ctx._erpSsId_()], [false, true, 'E'], '명부 ERP 있음 → 연동');

// 서류 요청 표시(서류 제출 앱 재등록신청서): 활동기간·담당직원만
const d = ctx._dreqDisplay_({ 이용시작일: '2025-03-04' }, { 이름: '김담당' });
eq(Object.keys(d), ['활동기간', '담당직원'], '표시 칸');
eq(d.담당직원, '김담당', '담당직원 값');
eq(ctx._dreqDisplay_({ 이용시작일: '2025-03-04' }, null).담당직원, '', '담당자 없으면 빈칸');

// 결재·권한·PDF·양식 파일에 직급 이름을 새로 박아 넣지 않았는지(주석 제외). 아래 예외는 옛 '결재' 줄 방식·옛 결재JSON 호환 코드와 견본.
const ALLOW = {
  '31_org_approval.js': ["var _SR_LINE_BOXES_ =", "out = { 팀장: [], 국장: [], 원장: [] };", "['팀장', '국장', '원장'].forEach(function (cap) {", "return x === _srKey_(o.ranks[0]) ? '원장'", "return e && (e.직급코드 === '국장'"],
  '30_approval.js': ["/팀장|국장|원장/.test(nm)"],
  '50_perm.js': ["indexOf('국장') !== -1) gukRank"],          // canViewIndividual 의 쓰지 않는 옛 코드
  '60_pdf.js': ["'\\\\{\\\\{결재(담당|팀장|국장|원장|[0-9]+)"],
  '94_isp_sample.js': ["직급코드: '원장', empId: '', name: '견본 원장'", "cap: '원장', cursor: 3"],
};
fs.readdirSync(path.join(__dirname, '..')).filter((f) => /^(30|31|50|60|94)_.*\.js$/.test(f)).forEach((f) => {
  const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  src.split(/\r?\n/).forEach((l, i) => {
    const code = l.replace(/(^|\s)\/\/.*$/, '');
    if (/국장|원장/.test(code) && !(ALLOW[f] || []).some((a) => code.includes(a))) eq(f + ':' + (i + 1) + ' ' + code.trim(), '', '직급 이름 하드코딩');
  });
});

console.log(fail ? fail + ' 실패' : '통과'); process.exit(fail ? 1 : 0);
