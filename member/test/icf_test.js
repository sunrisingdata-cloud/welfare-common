// ICF 자기점검(06_icf.js) — 폰 + 기관 기기. 서비스기록(직원: 앱 시작·코드·업무 PC 코드·끊기)과 내 기록을 같은 가짜 시트에 올려 처음부터 끝까지.
const assert = require('assert'), path = require('path'), os = require('os'), fs = require('fs');
const ME = path.join(__dirname, '..'), SR = process.env.SR_DIR || path.join(__dirname, '..', '..', 'service-record');
const { makeEnv } = require('./harness');
const shared = { sheets: {} };
const sr = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), S = sr.ctx, ma = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), M = ma.ctx;
sr.load(['00_config.js', '01_lib.js', '82_member_docs.js', '85_member_app.js', '88_member_work.js', '74_icf.js'], SR);
ma.load(['00_config.js', '01_auth.js', '02_write.js', '03_sign.js', '05_sogam.js', '06_icf_questions.js', '06_icf.js'], ME);
const ss = S.SpreadsheetApp.openById('x');
const mk = (name, head, rows) => { const sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]); rows.forEach(r => sh.appendRow(r)); return sh; };
const msh = mk('회원기초정보', ['회원ID', '이름', '이용상태', '이용구분', '담당자', '소속팀'], [
  ['M0001', '홍길동', '등록', '정원회원', 'EMP1', '지원1팀'], ['M0002', '김철수', '등록', '정원회원', 'EMP1', '지원1팀'], ['M0003', '이영희', '등록', '정원회원', 'EMP1', '지원1팀'],
  ['M0004', '박민수', '등록', '정원회원', 'EMP1', '지원1팀'], ['M0005', '최퇴록', '퇴록', '정원회원', 'EMP1', '지원1팀'], ['M0006', '정여섯', '등록', '정원회원', 'EMP1', '지원1팀']]);
S._srRoleFor_ = () => null; S._memberSheet_ = () => msh; S._getEmployeeById_ = id => ({ EMP1: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀' } }[id] || null);
S.getRankSystem = () => [{ 직급코드: 'R1', 직급명: '사회사업가', 위계순위: 1 }];
S._requireStaff_ = () => ({ superAdmin: false, employee: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀', 직급코드: 'R1' } });
// 시간 고정 — 수요일 2026-12-09 10:00 서울(실제 시계와 상관없이 시험이 늘 같게)
const WED10 = Date.UTC(2026, 11, 9, 1, 0, 0); let T = WED10; M._nowMs_ = () => T;
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.stack.split('\n').slice(0, 6).join('\n  ')); process.exitCode = 1; } };
const pair = (id, pin) => { S.startMemberApp(id); return M.memPair(S.issueMemberAppCode(id).코드, pin); };
const issuePc = name => { const c = S.issueWorkPcCode(name), sh = S._wkcSheet_(); sh.getRange(sh.getLastRow(), 3).setValue(T + 15 * 60e3); return c; };          // 직원 쪽은 실제 시계로 만료를 정하므로, 시험 시계에 맞춰 만료를 고쳐 둔다
const regPc = name => { const r = M.memCenterRegister(issuePc(name).코드); assert.ok(r.success, r.message); return r; };
const full = () => { const a = {}; M.ICF_문항_.forEach(q => { a[q.No] = 2; if (q.유형 === '환경') a[q.No + '_neg'] = 1; }); return a; };
const resultRows = () => S._rows_ ? S._rows_(M._icfResultSheet_()) : [];
let P1, P2, P6, C1, PC1, s1;
ok('바탕: 폰 연결(M0001·M0002·M0006), M0003 은 앱만 켬(폰 없음), M0004 는 앱 안 켬, M0005 는 퇴록', () => {
  P1 = pair('M0001', '1234'); P2 = pair('M0002', '2222'); P6 = pair('M0006', '6666'); assert.ok(P1.success && P2.success && P6.success);
  S.startMemberApp('M0003'); const q5 = pair('M0005', '5555'); assert.ok(q5.success);
});
ok('시트 머리글·문항이 서비스기록과 같다', () => {
  assert.strictEqual(JSON.stringify(M._icfHeaders_()), JSON.stringify(S._icfHeaders_()));
  const q47 = q => q.map(x => x.No === '47' ? Object.assign({}, x, { 문항: '' }) : x);          // 47번만 기관 이름이 들어가 서비스기록 쪽 문구와 다르다
  assert.strictEqual(JSON.stringify(q47(M.ICF_문항_)), JSON.stringify(q47(S.ICF_문항_))); assert.strictEqual(M.ICF_문항_.find(x => x.No === '47').문항, M._instName_() + ' 회원은 당신의 회복에 얼마나 영향을 줍니까?'); assert.strictEqual(JSON.stringify(M.ICF_척도_능력_), JSON.stringify(S.ICF_척도_능력_));
  assert.strictEqual(JSON.stringify(M.CPC_HEAD_), JSON.stringify(S._WKP_HEAD_)); assert.strictEqual(JSON.stringify(M.CPCC_HEAD_), JSON.stringify(S._WKC_HEAD_));
});
ok('기관 기기 등록 → 명단(앱 사용 + 폰 연결 + 등록 회원만, ID·이름뿐)', () => {
  assert.ok(/6자리/.test(M.memCenterRegister('12').message)); assert.ok(/맞지 않/.test(M.memCenterRegister('000000').message));
  C1 = regPc('1층 태블릿'); assert.ok(C1.c.length >= 40); assert.strictEqual(C1.이름, '1층 태블릿');
  
  const st = M.memCenterStart(C1.c); assert.ok(st.success, st.message);   assert.strictEqual(st.명단.map(x => x.id).sort().join(), 'M0001,M0002,M0006', '폰 없는 M0003·앱 안 켠 M0004·퇴록 M0005 는 빠진다');
  st.명단.forEach(x => assert.strictEqual(Object.keys(x).sort().join(), 'id,이름'));
  assert.strictEqual(M.memCenterStart('x'.repeat(64)).기기끊김, true, '모르는 열쇠'); assert.strictEqual(M.memCenterStart('짧음').기기끊김, true);
  assert.ok(!JSON.stringify(S._rows_(M._cpcSheet_())).includes(C1.c), '열쇠 원문은 시트에 없다(지문만)');
});
ok('코드는 1회용 — 같은 코드로 두 번 등록 안 됨', () => {
  const code = issuePc('2층').코드; assert.ok(M.memCenterRegister(code).success); assert.strictEqual(M.memCenterRegister(code).success, false);
});
ok('로그인: 틀린 PIN·모르는 회원·폰 없는 회원', () => {
  const dev = regPc('로그인 시험 PC');
  assert.strictEqual(M.memCenterLogin(dev.c, 'M0001', '12').success, false);
  const bad = M.memCenterLogin(dev.c, 'M0001', '0000'); assert.strictEqual(bad.success, false); assert.strictEqual(bad.남은횟수, 4);
  ['M0003', 'M0004', 'M0005', 'M9999', ''].forEach(id => assert.strictEqual(M.memCenterLogin(dev.c, id, '1234').message, M.MSG_CNOPHONE_, id + ' 는 같은 말'));
  const r = M.memCenterLogin(dev.c, 'M0001', '1234'); assert.ok(r.success, r.message); s1 = r.session; assert.strictEqual(r.이름, '홍길동');
  const dv = S._rows_(M._devSheet_()).find(x => x['회원ID'] === 'M0001' && x['활성'] === 'Y'); assert.strictEqual(dv['실패횟수'], 0, '맞으면 폰과 같은 실패횟수가 0 으로');
});
ok('기관 세션으로는 문서·PDF·첫 화면·일지·활동·소감·서명이 모두 거절된다(핵심 방어)', () => {
  const calls = { memHome: [s1], memTasks: [s1], memTask: [s1, 'x'], memTaskRef: [s1, 'x'], memTaskSave: [s1, 'x', {}, false], memActivity: [s1, '2026-11', 'a'], memSogamSave: [s1, 'x', '글', false], memSignPdf: [s1, 'x'], memSignSubmit: [s1, 'x'], memSignPause: [s1, 'x'] };
  Object.keys(calls).forEach(f => { const r = M[f].apply(null, calls[f]); assert.strictEqual(r && r.success, false, f); assert.strictEqual(r.잠김세션, true, f); });
  assert.strictEqual(M.memHome(P1.session).success, true, '폰 세션은 그대로 된다');
});
ok('폰 세션으로는 ICF 가 된다(기관 아님)', () => {
  const r = M.memIcfStart(P1.session); assert.ok(r.success, r.message); assert.strictEqual(r.기관, false); assert.strictEqual(r.문항.length, 56); assert.strictEqual(r.이름, '홍길동');
  assert.strictEqual(M.memIcfStart('x'.repeat(40)).잠김세션, true);
});
ok('임시저장: 거르기·덮어쓰기·세션 유지용 빈 저장·이어 쓰기', () => {
  assert.strictEqual(M.memIcfStart(s1).기관, true); assert.strictEqual(M.memIcfStart(s1).draft, null);
  assert.strictEqual(M.memIcfSave(s1, {}, '').건수, 0); assert.strictEqual(S._rows_(M._icfDraftSheet_()).length, 0, '비어 있으면 쓰지 않는다');
  const r = M.memIcfSave(s1, { '01': 3, '02': '2', '03': 4, '04': 1.5, '05': 'x', '06': true, '99': 1, '39': 1, '39_neg': 0, '01_neg': 2 }, '=SUM(1) 메모'); assert.strictEqual(r.건수, 4, '0~3 정수와 있는 문항 키만');
  const d = M.memIcfStart(s1).draft; assert.deepStrictEqual(JSON.parse(JSON.stringify(d.응답)), { '01': 3, '02': 2, '39': 1, '39_neg': 0 }); assert.strictEqual(d.메모.charCodeAt(0), 0x200B, '수식 방지');
  M.memIcfSave(s1, { '01': 1 }, ''); assert.strictEqual(S._rows_(M._icfDraftSheet_()).length, 1, '회원당 1건 덮어쓰기'); assert.strictEqual(M.memIcfStart(s1).draft.응답['01'], 1);
});
ok('제출: 필수 비면 거절 → 전체 → 회원은 세션에서만 → 같은 날 재제출 거절 → 기관 세션은 끝남', () => {
  assert.ok(/필수 문항/.test(M.memIcfSubmit(s1, { 응답: { '01': 1 } }).message));
  const bad = full(); bad['10'] = 7; assert.ok(/필수 문항 1개/.test(M.memIcfSubmit(s1, { 응답: bad }).message), '범위 밖 값은 빈 것으로 본다');
  const r = M.memIcfSubmit(s1, { 회원ID: 'M0002', 회원명: '가짜', 응답: full(), 메모: '+1 좋았다' }); assert.ok(r.success, r.message); assert.strictEqual(r.회원명, '홍길동');
  const rows = S._rows_(M._icfResultSheet_()); assert.strictEqual(rows.length, 1); const row = rows[0];
  assert.strictEqual(row['회원ID'], 'M0001', '화면이 보낸 회원ID 는 무시'); assert.strictEqual(row['회원명'], '홍길동'); assert.strictEqual(row['작성일'], '2026-12-09'); assert.strictEqual(row['Q01'], 2); assert.strictEqual(row['Q39_neg'], 1); assert.strictEqual(row['Q56'], 2);
  assert.ok(/^ICFR-\d{8}-\d{6}-[0-9A-Z]{4}$/.test(row['기록ID']), row['기록ID']); assert.strictEqual(row['메모'].charCodeAt(0), 0x200B); assert.ok(row['제출일시']);
  assert.strictEqual(S._rows_(M._icfDraftSheet_()).length, 0, '제출하면 임시저장은 지운다');
  assert.strictEqual(M.memIcfSubmit(s1, { 응답: full() }).잠김세션, true, '제출 즉시 기관 세션 끝'); assert.strictEqual(M.memIcfStart(s1).잠김세션, true);
  const s2 = M.memCenterLogin(C1.c, 'M0001', '1234').session; const dup = M.memIcfSubmit(s2, { 응답: full() }); assert.ok(/이미 제출/.test(dup.message), dup.message);
  assert.ok(/형식/.test(M.memIcfSubmit(s2, { 응답: full(), 작성일: '12/10' }).message)); assert.ok(/없는 날짜/.test(M.memIcfSubmit(s2, { 응답: full(), 작성일: '2026-02-30' }).message)); assert.ok(/1년 뒤/.test(M.memIcfSubmit(s2, { 응답: full(), 작성일: '2025-12-01' }).message)); assert.ok(/1년 뒤/.test(M.memIcfSubmit(s2, { 응답: full(), 작성일: '2028-01-01' }).message));
  assert.ok(M.memIcfSubmit(s2, { 응답: full(), 작성일: '2026-12-08' }).success, '다른 점검일은 된다'); assert.strictEqual(S._rows_(M._icfResultSheet_()).length, 2);
  assert.strictEqual(S._rows_(M._icfResultSheet_())[1]['기록ID'] !== row['기록ID'], true);
  const phone = M.memIcfSubmit(P2.session, { 응답: full() }); assert.ok(phone.success, phone.message); assert.strictEqual(M.memHome(P2.session).success, true, '폰 세션은 제출해도 이어진다');
  assert.ok(/이미 제출/.test(M.memIcfSubmit(P2.session, { 응답: full() }).message), '폰도 같은 날 재제출 거절');
});
ok('PIN 틀림은 폰과 합쳐 센다 — 폰 3번 + 기관 2번 = 잠김, 잠기면 폰도 기관도 안 열림, 직원이 풀면 다시', () => {
  const dev = regPc('잠금 시험 PC');
  for (let i = 0; i < 3; i++) assert.strictEqual(M.memLogin(P6.token, '0000').success, false);
  assert.strictEqual(M.memCenterLogin(dev.c, 'M0006', '0000').남은횟수, 1, '폰이 센 3번에 이어 4번째'); const l = M.memCenterLogin(dev.c, 'M0006', '0000'); assert.strictEqual(l.잠김, true);
  assert.strictEqual(M.memLogin(P6.token, '6666').잠김, true, '맞는 PIN 이라도 폰이 잠김'); assert.strictEqual(M.memCenterLogin(dev.c, 'M0006', '6666').잠김, true, '기관도 잠김(자동 해제 없음)');
  T = WED10 + 3600e3; assert.strictEqual(M.memCenterLogin(dev.c, 'M0006', '6666').잠김, true, '시간이 지나도 풀리지 않는다'); T = WED10;
  assert.strictEqual(S.unlockMemberApp('M0006').success, true); assert.ok(M.memCenterLogin(dev.c, 'M0006', '6666').success);
  const d5 = regPc('5번 PC'); for (let i = 0; i < 4; i++) M.memCenterLogin(d5.c, 'M0002', '0000'); assert.strictEqual(M.memLogin(P2.token, '2222').남은횟수, undefined, '기관 4번 뒤 폰 맞는 PIN 은 통과'); assert.strictEqual(M.memLogin(P2.token, '2222').success, true, '맞으면 횟수 0');
});
ok('기기당 10분 10번·하루 30번', () => {
  const dev = regPc('횟수 시험 PC'); let last;
  for (let i = 0; i < 10; i++) { last = M.memCenterLogin(dev.c, 'M0002', '2222'); assert.ok(last.success, i + ' ' + last.message); }
  assert.strictEqual(M.memCenterLogin(dev.c, 'M0002', '2222').message, M.MSG_CMANY_, '11번째는 막힘'); assert.strictEqual(M.memCenterLogin(dev.c, 'M0002', '9999').message, M.MSG_CMANY_);
  const other = regPc('다른 PC'); assert.ok(M.memCenterLogin(other.c, 'M0002', '2222').success, '다른 기기는 영향 없음');
  T = WED10 + 11 * 60e3; for (let i = 0; i < 10; i++) assert.ok(M.memCenterLogin(dev.c, 'M0002', '2222').success, '10분 뒤 새 칸 ' + i);
  T = WED10 + 22 * 60e3; for (let i = 0; i < 10; i++) assert.ok(M.memCenterLogin(dev.c, 'M0002', '2222').success, '또 새 칸 ' + i);
  T = WED10 + 33 * 60e3; assert.strictEqual(M.memCenterLogin(dev.c, 'M0002', '2222').message, M.MSG_CMANY_, '하루 30번 넘으면 새 10분 칸에서도 막힘'); T = WED10;
});
ok('평일 08~19시만 — 등록·시작·로그인·열려 있던 세션 모두', () => {
  const dev = regPc('시간 시험 PC'), live = M.memCenterLogin(dev.c, 'M0001', '1234'); assert.ok(live.success, live.message);
  const at = (d, h, mi) => Date.UTC(2026, 11, d, h - 9, mi || 0);          // 서울 시각
  const cases = [[at(9, 7, 59), false], [at(9, 8, 0), true], [at(9, 18, 59), true], [at(9, 19, 0), false], [at(12, 10), false], [at(13, 10), false], [at(11, 10), true]];          // 12·13일 = 토·일
  cases.forEach(([t, want]) => { T = t; const st = M.memCenterStart(dev.c); assert.strictEqual(!!st.success, want, new Date(t).toISOString()); if (!want) { assert.strictEqual(st.시간밖, true); assert.strictEqual(M.memCenterLogin(dev.c, 'M0001', '1234').시간밖, true); assert.ok(/8시/.test(M.memCenterRegister('123456').message)); } });
  T = at(9, 19, 0); const r = M.memIcfStart(live.session); assert.strictEqual(r.시간밖, true, '열려 있던 세션도 시간이 지나면 닫힌다'); T = at(9, 10); assert.strictEqual(M.memIcfStart(live.session).잠김세션, true, '닫힌 세션은 다시 열리지 않는다'); T = WED10;
});
ok('3분 무조작이면 서버도 닫는다, 쓸 때마다 이어진다', () => {
  const dev = regPc('3분 PC'), s = M.memCenterLogin(dev.c, 'M0001', '1234').session;
  T = WED10 + 170e3; assert.ok(M.memIcfSave(s, { '01': 1 }, '').success); T = WED10 + 340e3; assert.ok(M.memIcfStart(s).success, '저장으로 이어졌다');
  T = WED10 + 340e3 + 181e3; const r = M.memIcfStart(s); assert.strictEqual(r.잠김세션, true); assert.ok(/다시 눌러/.test(r.message)); T = WED10;
  assert.strictEqual(S._rows_(M._icfDraftSheet_()).filter(x => x['회원ID'] === 'M0001').length, 1, '그 전에 저장한 임시저장은 남아 있다');
});
ok('직원이 기관 기기를 끊으면 바로 차단(열려 있던 세션 포함), 폰 연결을 끊으면 그 회원 세션·명단에서 빠진다', () => {
  const dev = regPc('끊을 PC'), s = M.memCenterLogin(dev.c, 'M0002', '2222').session; assert.ok(M.memIcfStart(s).success);
  const id = S.getWorkPcs().PC.find(p => p.이름 === '끊을 PC').기기ID; assert.strictEqual(S.revokeWorkPc(id).success, true);
  const a = M.memIcfStart(s); assert.strictEqual(a.기기끊김, true); assert.strictEqual(M.memCenterStart(dev.c).기기끊김, true); assert.strictEqual(M.memCenterLogin(dev.c, 'M0002', '2222').기기끊김, true);
  const d2 = regPc('폰 끊기 시험 PC'), s2 = M.memCenterLogin(d2.c, 'M0002', '2222').session; assert.ok(M.memIcfStart(s2).success);
  assert.strictEqual(S.revokeMemberApp('M0002', '시험').success, true);
  assert.strictEqual(M.memIcfStart(s2).잠김세션, true, '폰이 끊긴 회원의 기관 세션도 바로 닫힘'); assert.ok(!M.memCenterStart(d2.c).명단.some(x => x.id === 'M0002'), '명단에서도 빠짐');
  assert.strictEqual(M.memCenterLogin(d2.c, 'M0002', '2222').message, M.MSG_CNOPHONE_);
  S.stopMemberApp('M0001', '시험'); assert.ok(!M.memCenterStart(d2.c).명단.some(x => x.id === 'M0001'), '앱 사용 중지 회원도 빠짐'); assert.strictEqual(M.memCenterLogin(d2.c, 'M0001', '1234').message, M.MSG_CNOPHONE_); S.startMemberApp('M0001');
});
ok('memLogout 은 기관 세션도 닫는다, 임시저장 30일이 지나면 버린다, 기록에 이름이 없다', () => {
  const dev = regPc('로그아웃 PC'), s = M.memCenterLogin(dev.c, 'M0006', '6666').session; assert.ok(M.memIcfStart(s).success); M.memLogout(s); assert.strictEqual(M.memIcfStart(s).잠김세션, true);
  const s3 = M.memCenterLogin(dev.c, 'M0006', '6666').session; M.memIcfSave(s3, { '01': 2 }, '');
  const sh = M._icfDraftSheet_(), row = S._rows_(sh).find(x => x['회원ID'] === 'M0006'); sh.getRange(row._row, 4).setValue('2026-11-01 10:00:00'); assert.strictEqual(M.memIcfStart(s3).draft, null, '31일 전'); assert.strictEqual(S._rows_(sh).filter(x => x['회원ID'] === 'M0006').length, 0);
  const all = JSON.stringify(S._rows_(M._logSheet_()).concat(S._rows_(M._cpcSheet_()), S._rows_(M._cpccSheet_()))); assert.ok(!/홍길동|김철수|정여섯|이영희/.test(all), '이름이 기록에 없다'); assert.ok(/기관로그인/.test(all) && /ICF제출/.test(all));
});
ok('폰 없는 회원: 기관 기기에서 연결 코드로 처음 등록 → 바로 ICF, 다음부터 명단·PIN(2026-12-09)', () => {
  const dev = regPc('폰 없는 회원 PC');
  assert.ok(!M.memCenterStart(dev.c).명단.some(x => x.id === 'M0003'), '등록 전엔 명단에 없다');
  assert.strictEqual(M.memCenterPair('x'.repeat(64), '123456', '3333').기기끊김, true, '모르는 기관 열쇠');
  assert.ok(/6자리/.test(M.memCenterPair(dev.c, '12', '3333').message)); assert.ok(/4자리/.test(M.memCenterPair(dev.c, '123456', '33').message));
  assert.ok(/맞지 않/.test(M.memCenterPair(dev.c, '000000', '3333').message));
  const code = S.issueMemberAppCode('M0003').코드, r = M.memCenterPair(dev.c, code, '3333'); assert.ok(r.success, r.message); assert.strictEqual(r.이름, '이영희'); assert.ok(!r.token, '폰 열쇠는 주지 않는다');
  assert.strictEqual(M.memCenterPair(dev.c, code, '3333').success, false, '코드는 1회용');
  assert.ok(M.memIcfStart(r.session).success); assert.strictEqual(M.memIcfStart(r.session).기관, true);
  assert.strictEqual(M.memHome(r.session).잠김세션, true, '기관 세션이라 문서·첫 화면은 거절');
  const row = S._rows_(M._devSheet_()).find(x => x['회원ID'] === 'M0003' && x['활성'] === 'Y'); assert.strictEqual(row['토큰지문'], M.CENTER_ONLY_);
  assert.strictEqual(S.getMemberAppStatus('M0003').기기.기관전용, true, '직원 카드에 기관 태블릿 전용');
  assert.ok(M.memCenterStart(dev.c).명단.some(x => x.id === 'M0003'), '등록 뒤엔 명단에 있다');
  assert.strictEqual(M.memCenterLogin(dev.c, 'M0003', '0000').남은횟수, 4); const l = M.memCenterLogin(dev.c, 'M0003', '3333'); assert.ok(l.success, l.message);
  assert.strictEqual(M.memLogin(M.CENTER_ONLY_, '3333').success, false, '표시 글자로는 폰 로그인 불가');
  const ph = pair('M0003', '4444'); assert.ok(ph.success); assert.strictEqual(S.getMemberAppStatus('M0003').기기.기관전용, false, '나중에 폰을 연결하면 폰으로 바뀐다');
  assert.strictEqual(M.memIcfStart(l.session).잠김세션 || false, false, '폰 연결 회원이라 기관 세션은 이어진다(새 PIN 은 다음 로그인부터)');
  assert.strictEqual(M.memCenterLogin(dev.c, 'M0003', '3333').success, false, '옛 PIN 은 안 된다'); assert.ok(M.memCenterLogin(dev.c, 'M0003', '4444').success);
  const p6 = M.memCenterPair(dev.c, S.issueMemberAppCode('M0006').코드, '7777'); assert.ok(p6.success);
  assert.strictEqual(M.memLogin(P6.token, '6666').끊김, true, '폰이 있던 회원을 기관 전용으로 연결하면 그 폰은 끊긴다');
  const all = JSON.stringify(S._rows_(M._logSheet_())); assert.ok(/기관전용연결/.test(all)); assert.ok(!/이영희|정여섯/.test(all), '이름이 기록에 없다');
});
ok('허용목록 = 밖에서 부를 수 있는 함수(이름이 _ 로 안 끝나는 것)', () => {
  ['_icfWho_', '_csess_', '_icfClean_', '_cgate_', '_centerRoster_', '_icfMember_', '_icfResultSheet_'].forEach(f => assert.throws(() => M.rpc(f, []), /허용/, f));
  ['memCenterRegister', 'memCenterStart', 'memCenterLogin', 'memIcfStart', 'memIcfSave', 'memIcfSubmit', 'memCenterPair'].forEach(f => assert.ok(M.rpc(f, ['x', 'y', 'z']) !== undefined, f));
  const allow = new Set(eval(fs.readFileSync(path.join(ME, '01_auth.js'), 'utf8').match(/var _RPC_ALLOW_LIST_ = (\[[\s\S]*?\]);/)[1]));
  const open = new Set(); fs.readdirSync(ME).filter(f => /^\d\d_.*\.js$/.test(f)).forEach(f => { for (const m of fs.readFileSync(path.join(ME, f), 'utf8').matchAll(/^function ([^\s(]+)\(/gm)) if (!m[1].endsWith('_')) open.add(m[1]); });
  const unlisted = [...open].filter(f => !allow.has(f) && !/^설정_/.test(f) && !['rpc', 'doGet'].includes(f)); assert.deepStrictEqual(unlisted, [], '허용목록 밖인데 이름이 _ 로 안 끝나는 함수: ' + unlisted);
  const notDefined = [...allow].filter(f => !open.has(f)); assert.deepStrictEqual(notDefined, [], '허용목록에 있는데 함수가 없음');
});
console.log(n + '개 통과');
