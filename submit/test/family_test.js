// 가족·외부 참석자(서비스기록 80_session.js·90_meeting.js·72_annual.js) 서버 규칙 시험
const assert = require('assert'), path = require('path'), os = require('os'); const { makeEnv } = require('./harness');
const SR = process.env.SR_DIR || path.join(os.homedir(), 'service-record');
const env = makeEnv({ 데이터_SS_ID: 'SS1' }), S = env.ctx;
env.load(['00_config.js', '01_lib.js', '80_session.js', '90_meeting.js', '72_annual.js'], SR);
const eq = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.stack.split('\n').slice(0, 4).join('\n  ')); process.exitCode = 1; } };
const msh = S.SpreadsheetApp.openById('x').insertSheet('회원기초정보'); msh.getRange(1, 1, 1, 3).setValues([['회원ID', '이름', '이용상태']]);
msh.appendRow(['M0001', '홍길동', '등록']); msh.appendRow(['M0002', '김철수', '등록']);
S._memberSheet_ = () => msh;
S._sheet_ = (k, name) => S.SpreadsheetApp.openById('x').getSheetByName(name) || S.SpreadsheetApp.openById('x').insertSheet(name);

ok('가족 참석자: 회원 연결·표시 이름을 서버가 맞춘다', () => {
  const out = S._normParts_([
    { 회원ID: 'M0002', 회원명: '김철수' },
    { 구분: '가족', 가족회원ID: 'M0001', 관계: '모', 회원명: '아무거나', 회원ID: 'M0009', 개인소감: '좋았다' },
    { 구분: '가족', 가족회원ID: 'M0001', 관계: '  이모  ' },
    { 구분: '가족', 가족회원ID: 'M9999', 관계: '부', 회원명: '없는회원 부' },          // 없는 회원 → 이름만 있는 참석자로
    { 구분: '가족', 가족회원ID: 'M0001', 관계: '', 회원명: '홍길동' },                 // 관계 없음 → 일반
    { 구분: '외부', 회원명: ' 김OO(○○기관) ', 회원ID: 'M0001', 직원ID: 'E1' }
  ]);
  assert.strictEqual(out.length, 6);
  eq([out[1].회원명, out[1].회원ID, out[1].가족회원ID, out[1].관계, out[1].구분, out[1].개인소감], ['홍길동 모', '', 'M0001', '모', '가족', '좋았다'], '회원ID 는 비워 회원 본인 통계에 안 세어진다');
  assert.strictEqual(out[2].회원명, '홍길동 이모');
  assert.strictEqual(out[3].구분, ''); assert.strictEqual(out[3].가족회원ID, ''); assert.strictEqual(out[3].회원명, '없는회원 부');
  assert.strictEqual(out[4].구분, ''); assert.strictEqual(out[4].회원명, '홍길동');
  eq([out[5].회원명, out[5].회원ID, out[5].직원ID, out[5].구분], ['김OO(○○기관)', '', '', '외부']);
});
ok('참여기록에 저장되고 다시 읽힌다(소그룹)', () => {
  S._saveParticipants_('SG-1', S._normParts_([{ 회원ID: 'M0002', 회원명: '김철수', 개인소감: '재미' }, { 구분: '가족', 가족회원ID: 'M0001', 관계: '모', 개인소감: '' }, { 구분: '가족', 가족회원ID: 'M0001', 관계: '부' }]));
  const rows = S._rows_(S._partSheet_()).filter(r => r['세션ID'] === 'SG-1');
  assert.strictEqual(rows.length, 3); eq(rows.map(r => r['회원명']), ['김철수', '홍길동 모', '홍길동 부']); eq(rows.map(r => r['구분']), ['', '가족', '가족']);
  assert.strictEqual(S._attendeeSummary_({ 참여: rows.map(r => ({ 회원명: r['회원명'], 회원ID: r['회원ID'] })) }), '김철수, 홍길동 모, 홍길동 부');
  assert.strictEqual(rows.filter(r => String(r['회원ID']) === 'M0001').length, 0, '홍길동 본인의 참여로는 안 잡힘');
});
ok('가족 참석 목록(애뉴얼 카드)', () => {
  const ss = S._sessionSheet_(); ss.getRange(1, 1, 1, 4).setValues([['세션ID', '프로그램명', '일시', '결재상태']]); ss.appendRow(['SG-1', '가족교육', '2026-11-20', '완료']);
  S._saveParticipants_('SG-2', S._normParts_([{ 구분: '가족', 가족회원ID: 'M0001', 관계: '모' }])); ss.appendRow(['SG-2', '가족자조모임', '2025-03-01', '완료']);
  const all = S._familyAttend_('M0001'), y26 = S._familyAttend_('M0001', 2026);
  assert.strictEqual(all.total, 3); assert.strictEqual(y26.total, 2); eq(y26.list.map(x => x.관계).sort(), ['모', '부']); assert.strictEqual(S._familyAttend_('M0002', 2026).total, 0);
});
ok('회의록 참석자: 회원도 직원도 아니면 외부로 저장', () => {
  S._saveMeetingParticipants_('MT-1', [{ 직원ID: 'E1', 회원명: '이직원' }, { 회원명: '박외부(기관)' }, { 구분: '외부', 회원명: '최외부' }]);
  const rows = S._rows_(S._sheet_('일지_SS_ID', '참여기록')).filter(r => r['세션ID'] === 'MT-1');
  eq(rows.map(r => r['구분']), ['', '외부', '외부']); assert.strictEqual(rows[0]['직원ID'], 'E1');
});
console.log(n + '개 통과');
