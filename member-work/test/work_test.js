// 서비스기록(88_member_work.js: PC 관리·받은 글) + 회원 업무 앱을 같은 가짜 시트에 올려 처음부터 끝까지 시험한다(실제 구글 환경은 아님).
const assert = require('assert'), path = require('path'), os = require('os'), fs = require('fs');
const ME = path.join(__dirname, '..'), SR = process.env.SR_DIR || path.join(__dirname, '..', '..', 'service-record');
const { makeEnv } = require('./harness');
const shared = { sheets: {} };
const sr = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), S = sr.ctx, wk = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), W = wk.ctx;
sr.load(['00_config.js', '01_lib.js', '20_master.js', '88_member_work.js'], SR); wk.load(['00_config.js', '01_work.js', '04_setup.js', '06_version.js', '99_main.js'], ME);
const ss = S.SpreadsheetApp.openById('x');
const mk = (name, head, rows) => { const sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]); rows.forEach(r => sh.appendRow(r)); return sh; };
const msh = mk('회원기초정보', ['회원ID', '이름', '이용상태'], [['M0001', '홍길동', '등록'], ['M0002', '김철수', '등록'], ['M0003', '이영희', '종결'], ['M0004', '박민수', '']]);
mk('프로그램', ['프로그램코드', '프로그램명', '대분류', '참석대상', 'F_개인소감', 'F_주제', 'F_평가', 'F_세부내용', 'F_시간', '제목여부', '활성'], [
  ['PGM01', '자조모임', '자조', '', 'Y', 'N', 'Y', 'N', 'Y', 'N', 'Y'], ['PGM02', '직원회의', '회의', '직원', 'N', 'N', 'N', 'N', 'N', 'N', 'Y'], ['PGM03', '옛모임', '자조', '', 'N', 'N', 'N', 'N', 'N', 'N', 'N'], ['PGM08', '행사', '행사', '', 'N', 'N', 'N', 'N', 'N', 'Y', 'Y']]);
S._memberSheet_ = () => msh; S._requireStaff_ = () => ({ superAdmin: false, employee: { 직원ID: 'EMP1', 이름: '김담당' } });
let clock = Date.UTC(2026, 11, 7, 1, 0);          // 2026-12-07(월) 10:00 서울
W._nowMs_ = () => clock;
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.stack.split('\n').slice(0, 6).join('\n  ')); process.exitCode = 1; } };
let T, token, id;
ok('직원: 등록 코드 만들기 — 이름 필수·6자리', () => {
  assert.strictEqual(S.issueWorkPcCode('  ').success, false);
  const r = S.issueWorkPcCode('1층 사무실 PC'); assert.ok(r.success && /^\d{6}$/.test(r.코드), JSON.stringify(r)); T = r;
  assert.strictEqual(S.getWorkPcs().코드.length, 1);
});
ok('PC 등록 — 틀린 코드 거절, 맞으면 열쇠(원문은 시트에 없음), 코드는 1회용', () => {
  assert.strictEqual(wk.ctx.wkRegister('12', '').success, false); assert.strictEqual(W.wkRegister('000000', '').success, false);
  const r = W.wkRegister(T.코드, ''); assert.ok(r.success, r.message); token = r.token; assert.strictEqual(r.이름, '1층 사무실 PC');
  assert.ok(!JSON.stringify(S._rows_(S._wkpSheet_())).includes(token), '열쇠 원문 저장 금지');
  assert.strictEqual(W.wkRegister(T.코드, '').success, false, '1회용'); assert.strictEqual(S.getWorkPcs().PC.length, 1); assert.strictEqual(S.getWorkPcs().코드.length, 0);
});
ok('시작 — 직원만 참석 프로그램·꺼진 프로그램은 빼고, 등록 회원만', () => {
  const s = W.wkStart(token); assert.ok(s.success, s.message);
  assert.strictEqual(s.프로그램.map(p => p.코드).sort().join(), 'PGM01,PGM08'); assert.strictEqual(s.회원.map(m => m.회원ID).sort().join(), 'M0001,M0002,M0004');
  assert.strictEqual(s.프로그램.find(p => p.코드 === 'PGM01').flags.개인소감, true); assert.strictEqual(s.쓰던글.length, 0); assert.ok(!JSON.stringify(s).includes('토큰'));
  assert.ok(S.getWorkPcs().PC[0].최종접속);
});
ok('이용 시간 — 평일 08~19시 밖(밤·토요일)은 모두 거절', () => {
  const keep = clock;
  clock = Date.UTC(2026, 11, 7, 10, 0); assert.strictEqual(W.wkStart(token).시간밖, true);          // 19:00
  clock = Date.UTC(2026, 11, 6, 22, 59); assert.strictEqual(W.wkStart(token).시간밖, true);          // 일요일 07:59
  clock = Date.UTC(2026, 11, 5, 3, 0); assert.strictEqual(W.wkStart(token).시간밖, true);          // 토요일
  assert.strictEqual(W.wkRegister('123456', '').시간밖, true); assert.strictEqual(W.wkSave(token, '', '소그룹', {}, false).시간밖, true);
  clock = Date.UTC(2026, 11, 7, 9, 59); assert.ok(W.wkStart(token).success, '18:59 까지'); clock = Date.UTC(2026, 11, 6, 23, 0); assert.ok(W.wkStart(token).success, '월요일 08:00');
  clock = keep;
});
const form = { 프로그램코드: 'PGM01', 일시: '2026-12-07', 장소: '강당', 작성회원ID: 'M0001', 참석: ['M0001', 'M0002', 'M9999', 'M0003', 'M0001'], 소감: { M0001: '=1+1 좋았다', M0002: '- 즐거웠다', M9999: '남' }, 주제: '건강', 평가: '좋음', 세부내용: '꺼진 칸', 시작시간: '14:00', 종료시간: '25:99', 제목: '꺼진 칸', 직원ID: 'X', 아무칸: 'Y' };
ok('저장 — 칸 화이트리스트·명단 밖 회원 제거·수식 방지·시간 모양', () => {
  const r = W.wkSave(token, '', '소그룹', form, false); assert.ok(r.success, r.message); assert.strictEqual(r.상태, '작성중'); id = r.작성ID;
  const l = W.wkLoad(token, id); assert.ok(l.success); const d = l.data;
  assert.strictEqual(d.참석.join(), 'M0001,M0002'); assert.strictEqual(Object.keys(d.소감).sort().join(), 'M0001,M0002');
  assert.strictEqual(d.소감.M0001[0], '​'); assert.strictEqual(d.소감.M0002[0], '​', '- 로 시작해도 수식 방지');
  assert.ok(!('주제' in d), '꺼진 칸(주제)'); assert.strictEqual(d.평가, '좋음'); assert.strictEqual(d.시작시간, '14:00'); assert.strictEqual(d.종료시간, ''); assert.ok(!('세부내용' in d) && !('제목' in d) && !('아무칸' in d) && !('직원ID' in d), '꺼진 칸·모르는 칸은 버린다');
  assert.strictEqual(W.wkSave(token, '', '소그룹', { 프로그램코드: 'PGM02' }, false).success, false, '직원회의 프로그램은 못 쓴다');
  assert.strictEqual(W.wkSave(token, '', '이상한', {}, false).success, false);
  ['=A', '+A', '-A', '@A', '\tA'].forEach(t => assert.strictEqual(W._cleanText_(t)[0], '​', JSON.stringify(t))); assert.strictEqual(W._cleanText_('a=b'), 'a=b');
});
ok('길이 제한 — 짧은 칸 200자·긴 칸 4000자·소감 1000자·참석 80명·전체 45000자', () => {
  const long = 'x'.repeat(5000);
  assert.strictEqual(W.wkSave(token, id, '소그룹', Object.assign({}, form, { 장소: long, 평가: long, 소감: { M0001: long } }), false).success, true);
  const d = W.wkLoad(token, id).data; assert.strictEqual(d.장소.length, 200); assert.strictEqual(d.평가.length, 4000); assert.strictEqual(d.소감.M0001.length, 1000);
  for (let i = 5; i < 120; i++) msh.appendRow(['M' + String(i).padStart(4, '0'), '회원' + i, '등록']);
  W.wkSave(token, id, '소그룹', Object.assign({}, form, { 참석: Array.from({ length: 119 }, (_, i) => 'M' + String(i + 5).padStart(4, '0')) }), false); assert.strictEqual(W.wkLoad(token, id).data.참석.length, 80);
  const big = { 공지사항: long, 협조사항: long, 기타: long, 건의: Array.from({ length: 30 }, () => long) };
  const r = W.wkSave(token, '', '전체', big, false); assert.strictEqual(r.success, false, '전체 45000자를 넘으면 거절'); assert.ok(/길어/.test(r.message));
  assert.strictEqual(W.wkSave(token, '', '전체', { 건의: Array.from({ length: 30 }, () => 'a') }, false).success, true); const items = W._json_(S._wkwSheet_().getRange(S._wkwSheet_().getLastRow(), 7).getValue(), {}); assert.strictEqual(items.건의.length, 20, '건의는 20건까지');
});
ok('보내기 — 필수 확인, 보낸 뒤 못 고침·못 열기, 남의 PC 글은 못 건드림', () => {
  assert.ok(/참석/.test(W.wkSave(token, id, '소그룹', Object.assign({}, form, { 참석: [] }), true).message)); assert.ok(/쓰는 사람/.test(W.wkSave(token, id, '소그룹', Object.assign({}, form, { 작성회원ID: '' }), true).message));
  assert.ok(/회의 이름/.test(W.wkSave(token, '', '기타', { 일시: '2026-12-07', 작성회원ID: 'M0001', 참석: ['M0001'] }, true).message));
  const r = W.wkSave(token, id, '소그룹', form, true); assert.strictEqual(r.상태, '보냄', r.message);
  assert.strictEqual(W.wkSave(token, id, '소그룹', form, false).success, false); assert.strictEqual(W.wkLoad(token, id).success, false); assert.strictEqual(W.wkDiscard(token, id).success, false);
  assert.strictEqual(W.wkStart(token).쓰던글.length, 1, '보낸 글은 쓰던 글에서 빠진다(전체 글 하나만 남음)');
  S.startedOther = S.issueWorkPcCode('2층'); const o = W.wkRegister(S.startedOther.코드, '').token;
  assert.strictEqual(W.wkLoad(o, W.wkStart(token).쓰던글[0].작성ID).success, false, '다른 PC 의 글은 못 연다'); assert.strictEqual(W.wkDiscard(o, 'WKnone').success, false);
});
ok('직원: 받은 글 열기 → 작성 화면용 값 → 제출하면 반영 / 취소', () => {
  const inbox = S.getMemberWorkInbox().목록; assert.strictEqual(inbox.length, 1); assert.strictEqual(inbox[0].프로그램명, '자조모임'); assert.strictEqual(inbox[0].PC, '1층 사무실 PC'); assert.strictEqual(inbox[0].일시, '2026-12-07');
  const g = S.getMemberWork(id); assert.ok(g.success, g.message); const d = g.data;
  assert.strictEqual(d.회원업무ID, id); assert.strictEqual(d.프로그램코드, 'PGM01'); assert.strictEqual(d.참여.map(p => p.회원ID).join(), 'M0001,M0002'); assert.strictEqual(d.참여[1].회원명, '김철수'); assert.ok(d.참여[0].개인소감.endsWith('좋았다'));
  assert.strictEqual(S._wkwMarkApplied_(id, '전체', 'MT-1', 'EMP1'), false, '종류가 다르면 반영 안 함'); assert.strictEqual(S._wkwMarkApplied_(id, '소그룹', 'SG-1', 'EMP1'), true);
  assert.strictEqual(S.getMemberWork(id).success, false, '처리한 글은 다시 못 연다'); assert.strictEqual(S.getMemberWorkInbox().목록.length, 0);
  const r = W.wkSave(token, '', '전체', { 일시: '2026-12-07', 작성회원ID: 'M0002', 참석: ['M0002'], 공지사항: '안내', 건의: ['건의1', ' ', '건의2'] }, true); assert.strictEqual(r.상태, '보냄');
  const m = S.getMemberWork(r.작성ID).data; assert.strictEqual(m.건의목록.map(x => x.내용).join(), '건의1,건의2'); assert.strictEqual(m.공지사항, '안내');
  assert.ok(S.cancelMemberWork(r.작성ID).success); assert.strictEqual(S.cancelMemberWork(r.작성ID).success, false); assert.strictEqual(S.getMemberWork(r.작성ID).success, false);
  const e = W.wkSave(token, '', '기타', { 회의명: '운영회의', 일시: '2026-12-07', 작성회원ID: 'M0001', 참석: ['M0001'], 토론내용: '내용' }, true); assert.strictEqual(S.getMemberWork(e.작성ID).data.회의명, '운영회의');
});
ok('버리기·쓰던 글 개수·하루 보내기 한도', () => {
  const a = W.wkSave(token, '', '기타', { 회의명: '임시' }, false); assert.ok(W.wkDiscard(token, a.작성ID).success); assert.strictEqual(W.wkLoad(token, a.작성ID).success, false);
  for (let i = 0; i < 49; i++) { clock += 20000; { const r = W.wkSave(token, '', '기타', { 회의명: 'k' + i }, false); assert.ok(r.success, 'i=' + i + ' ' + r.message); } }
  clock += 20000; const cnt = W._myWork_(S._rows_(S._wkpSheet_())[0]['기기ID'], ['작성중']).length; assert.strictEqual(cnt, 50 - 0, String(cnt) + '건 쓰는 중'); assert.ok(/너무 많/.test(W.wkSave(token, '', '기타', { 회의명: '또' }, false).message));
});
ok('저장 횟수 — PC 당 10분 60번', () => {
  clock = Date.UTC(2026, 11, 7, 3, 0); const id2 = W.wkSave(token, '', '기타', {}, false).success ? null : null; let blocked = false;
  const fr = W._myWork_(S._rows_(S._wkpSheet_())[0]['기기ID'], ['작성중']).filter(r => r['종류'] === '기타')[0], first = fr['작성ID'];
  for (let i = 0; i < 70; i++) { const r = W.wkSave(token, first, '기타', { 회의명: 'x' }, false); if (!r.success && /너무 많/.test(r.message)) { blocked = true; break; } }
  assert.ok(blocked); clock += 601000; { const r = W.wkSave(token, first, '기타', { 회의명: 'y' }, false); assert.ok(r.success, '다음 시간 칸엔 풀린다 ' + JSON.stringify(r)); }
});
ok('하루 30건 보내기 한도', () => {
  const dev = S._rows_(S._wkpSheet_())[0]['기기ID']; W._myWork_(dev, ['작성중']).forEach(r => W.wkDiscard(token, r['작성ID']));
  let last; for (let i = 0; i < 32; i++) { clock += 11 * 1000; const r0 = W.wkSave(token, '', '기타', { 회의명: 's' + i, 일시: '2026-12-07', 작성회원ID: 'M0001', 참석: ['M0001'] }, true); last = r0; if (!r0.success) break; }
  assert.ok(!last.success && /30건/.test(last.message), JSON.stringify(last));
});
ok('틀린 코드가 넘치면 열린 코드를 모두 지운다(맞히기 막기)', () => {
  clock = Date.UTC(2026, 11, 7, 5, 0); const good = S.issueWorkPcCode('3층').코드; let blocked = false;
  for (let i = 0; i < 25; i++) { try { W.wkRegister('999999', ''); } catch (e) { assert.ok(/너무 많/.test(e.message)); blocked = true; break; } }
  assert.ok(blocked); let r2; try { r2 = W.wkRegister(good, ''); } catch (e) { r2 = { success: false }; } assert.strictEqual(r2.success, false);          // 지워진 코드
  clock += 601000; const fresh = S.issueWorkPcCode('3층').코드; assert.ok(W.wkRegister(fresh, '').success);
});
ok('끊기 — 즉시 모든 요청이 막힌다', () => {
  clock = Date.UTC(2026, 11, 7, 6, 0); const dev = S._rows_(S._wkpSheet_())[0]['기기ID'];
  assert.ok(W.wkStart(token).success); assert.ok(S.revokeWorkPc(dev).success); assert.strictEqual(S.revokeWorkPc(dev).success, false); assert.strictEqual(S.revokeWorkPc('없음').success, false);
  ['wkStart', 'wkLoad', 'wkSave', 'wkDiscard'].forEach(f => { const r = W[f](token, 'x', '기타', {}, false); assert.strictEqual(r.끊김, true, f); });
  assert.strictEqual(S.getWorkPcs().PC.find(p => p.기기ID === dev).활성, false);
});
ok('밖에서 부를 수 있는 함수 = 허용목록(+ doGet·rpc·편집기용 설정_*)', () => {
  const names = []; ['00_config.js', '01_work.js', '04_setup.js', '06_version.js', '99_main.js'].forEach(f => { for (const m of fs.readFileSync(path.join(ME, f), 'utf8').matchAll(/^function\s+([^\s(]+)\(/gm)) names.push(m[1]); });
  const open = names.filter(x => !x.endsWith('_')).sort();
  const allow = eval(fs.readFileSync(path.join(ME, '01_work.js'), 'utf8').match(/var _RPC_ALLOW_LIST_ = (\[.*?\]);/)[1]);
  assert.strictEqual(open.join(), [...allow, 'doGet', 'rpc', '설정_점검', '설정_초기화'].sort().join(), '새 함수는 이름 끝에 _ 를 붙이거나 허용목록에 넣을 것');
  assert.strictEqual(allow.length, 5); ['_gate_', '_clean_', '_roster_', 'wkRegisterX', 'doGet', '설정_점검'].forEach(f => assert.throws(() => W.rpc(f, []), /허용/, f)); assert.strictEqual(W.rpc('wkStart', ['x']).끊김, true);
  const auth = fs.readFileSync(path.join(SR, '51_auth.js'), 'utf8'), a2 = eval(auth.match(/var _RPC_ALLOW_LIST_ = (\[[\s\S]*?\n\]);/)[1]);
  ['issueWorkPcCode', 'getWorkPcs', 'revokeWorkPc', 'getMemberWorkInbox', 'getMemberWork', 'cancelMemberWork'].forEach(f => assert.ok(a2.includes(f), f + ' 가 서비스기록 허용목록에 없음'));
  assert.ok(!/홍길동|김철수/.test(JSON.stringify(S._rows_(S._wkpSheet_()).concat(S._rows_(S._wkcSheet_())))), '이름이 PC·코드 시트에 없다');
});
console.log(n + '개 통과');
