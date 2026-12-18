// 서비스기록(요청) + 회원 앱(작성·활동) 을 같은 가짜 시트에 올려 처음부터 끝까지
const assert = require('assert'), path = require('path'), os = require('os');
const ME = path.join(__dirname, '..'), SR = process.env.SR_DIR || path.join(__dirname, '..', '..', 'service-record');
const { makeEnv } = require('./harness');
const shared = { sheets: {} };
const sr = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), S = sr.ctx, ma = makeEnv({ 데이터_SS_ID: 'SS1', 부서운영일지_SS_ID: 'DAILY' }, shared), M = ma.ctx;
sr.load(['00_config.js', '01_lib.js', '40_draft.js', '82_member_docs.js', '85_member_app.js', '96_isp.js', '41_dup.js', '85_member_write.js', '86_remote_sign.js', '89_member_sogam.js', '96_sign.js'], SR); ma.load(['00_config.js', '01_auth.js', '02_write.js', '03_sign.js', '05_sogam.js'], ME);
const ss = S.SpreadsheetApp.openById('x');
const mk = (name, head, rows) => { const sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]); rows.forEach(r => sh.appendRow(r)); return sh; };
const msh = mk('회원기초정보', ['회원ID', '이름', '이용상태', '이용구분', '담당자', '소속팀'], [['M0001', '홍길동', '등록', '정원회원', 'EMP1', '지원1팀'], ['M0002', '김철수', '등록', '정원회원', 'EMP2', '지원2팀'], ['M0003', '이영희', '등록', '정원회원', 'EMP1', '지원1팀'], ['M0004', '이영희', '퇴록', '정원회원', 'EMP2', '지원2팀']]);
S._srRoleFor_ = () => null;          // 조직설정 기준 판정(31_org_approval.js)은 시험에서 끈다 — 옛 직급 규칙으로
S._memberSheet_ = () => msh; S._getEmployeeById_ = id => ({ EMP1: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀' }, EMP2: { 직원ID: 'EMP2', 이름: '박담당', 팀: '지원2팀' } }[id] || null);
S.getRankSystem = () => [{ 직급코드: 'R1', 직급명: '사회사업가', 위계순위: 1 }];
S._requireStaff_ = () => ({ superAdmin: false, employee: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀', 직급코드: 'R1' } }); S._requireMemberAccess_ = () => true;
S._ispRows_ = code => { const sh = ss.getSheetByName(code); return sh ? S._rowsOfTest(sh) : []; };
S._rowsOfTest = sh => { const v = sh.getDataRange().getValues(); return v.slice(1).map((r, i) => Object.fromEntries([['_row', i + 2], ...v[0].map((h, j) => [h, r[j]])])); };
S.goalsForMonth_ = id => id === 'M0001' ? [{ 목표행ID: 'G2', 순위: '건강관리', 목표: '주 2회 운동하기', 계획: '- 스포츠클럽', 지원필요: '' }] : [];
S._todayYmd_ = () => '2026-11-26';
const cur = new Date().getMonth() + 1;
mk('월별기록', ['일지ID', '회원ID', '회원명', '결재상태', 'PDF_URL', '기록일', '기록연도', '기록월', '목표세트JSON'], [
  ['MR-9', 'M0001', '홍길동', '완료', '', '2026-09-20', 2026, 9, JSON.stringify([{ 목표행ID: 'G1', 목표: '주 1회 운동', 달성도: '6' }])],
  ['MR-10', 'M0001', '홍길동', '완료', '', '2026-10-20', 2026, 10, JSON.stringify([{ 목표행ID: 'G2', 목표: '주 2회 운동하기', 달성도: '7' }])],
  ['MR-x', 'M0001', '홍길동', '작성', '', '2026-08-20', 2026, 8, JSON.stringify([{ 목표행ID: 'G2', 목표: 'x', 달성도: '1' }])],
  ['MR-o', 'M0002', '김철수', '완료', '', '2026-10-20', 2026, 10, JSON.stringify([{ 목표행ID: 'G9', 목표: '남의 목표', 달성도: '3' }])]]);
mk('연말평가', ['일지ID', '회원ID', '결재상태', '평가연도', '목표세트JSON'], []);
mk('목표관리', ['목표행ID', '이전목표행ID'], [['G1', ''], ['G2', 'G1']]);
mk('세션', ['세션ID', '일시', '프로그램명'], [['S1', '2026-10-06', '스포츠클럽'], ['S2', require('vm').runInContext("new Date('2026-10-13T00:00:00+09:00')", M), '스포츠클럽'], ['S3', '2026-10-20', '영어회화'], ['S4', '2026-09-01', '영어회화']]);
mk('참여기록', ['세션ID', '회원ID'], [['S1', 'M0001'], ['S2', 'M0001'], ['S3', 'M0001'], ['S4', 'M0001'], ['S1', 'M0002']]);
mk('데이터수합', ['날짜', '회원이름', '업무'], [['2026-10-01', '홍길동', '조리'], ['2026-10-01', '홍길동', '청소'], ['2026-10-02', '홍길동', '조리'], ['2026-10-02', '김철수', '사무']]);
mk('건강측정', ['측정ID', '회원ID', '측정일', '체중', 'BMI', '심뇌혈관위험군'], [['H1', 'M0001', '2026-05-01', 80, 27, '위험'], ['H2', 'M0001', '2026-10-01', 78, '', '위험'], ['H3', 'M0002', '2026-10-01', 60, 20, '']]);
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.stack.split('\n').slice(0, 6).join('\n  ')); process.exitCode = 1; } };
const pair = id => { S.startMemberApp(id); const c = S.issueMemberAppCode(id).코드; return M.memPair(c, '1234'); };
let A, B, rid;
ok('직원: 요청 화면과 요청', () => {
  A = pair('M0001'); assert.ok(A.success, A.message); S.startMemberApp('M0003');
  const b = S.getMemberWriteBoard(2026, 11); assert.ok(b.success, b.message); assert.strictEqual(b.회원.map(x => x.회원ID).sort().join(), 'M0001,M0003', '앱 사용 중이고 관리할 수 있는 회원만');
  assert.ok(/고를|골라/.test(S.getMemberWriteBoard(2026, 7).message || '')); assert.ok(/새 양식/.test(S.getMemberWriteBoard(2026, 5).message));
  const r = S.requestMemberWrite(['M0001', 'M0002', 'M0004', 'M9999'], 2026, 11); assert.strictEqual(r.요청, 1, JSON.stringify(r)); assert.strictEqual(r.건너뜀.length, 3);
  assert.strictEqual(S.requestMemberWrite(['M0001'], 2026, 11).요청, 0, '중복 요청 안 됨'); assert.strictEqual(S.requestMemberWrite(['M0001'], 2026, 10).요청, 0, '이미 월별기록 있는 달');
  rid = S.getMemberWriteBoard(2026, 11).회원.find(x => x.회원ID === 'M0001').요청ID; assert.ok(rid);
});
ok('회원: 첫 화면·목록·질문(회원 칸만)·참고 활동', () => {
  const h = M.memHome(A.session); assert.strictEqual(h.쓸일지, 1); assert.strictEqual(h.문서, undefined, '다 쓴 문서 목록은 없다(2026-12-09)'); assert.strictEqual(h.서명.length, 0);
  assert.strictEqual(M.memTasks(A.session).일지.length, 1);
  const t = M.memTask(A.session, rid); assert.ok(t.success, t.message);
  const keys = t.양식.단계.flatMap(s => s.항목.map(f => f.k));
  assert.strictEqual(keys.join(), '감정,주요감정상황,관계만족,관계만족이유,자발적참여,자발적참여이유,일중심소감,소그룹소감,아쉬운점,가장아쉬운점,개인적고민');
  assert.ok(!JSON.stringify(t.양식).includes('직원피드백')); assert.strictEqual(t.양식.목표[0].목표, '주 2회 운동하기'); assert.ok(!/^\(/.test(t.양식.단계[0].항목[0].label));
  assert.strictEqual(t.참고.월, 10); assert.ok(!t.참고.일과, '일지를 열 때는 활동을 읽지 않는다');
  const f = M.rpc('memTaskRef', [A.session, rid]); assert.strictEqual(f.참고.월, 10); assert.strictEqual(f.참고.소그룹.총, 3); assert.strictEqual(f.참고.일과.날수, 2);
  assert.strictEqual(M.memTaskRef(A.session, '없는요청').success, false); assert.strictEqual(M.memTaskRef('x', rid).잠김세션, true);
});
ok('회원: 저장 — 거르기, 직원에게는 보내기 전 안 보임', () => {
  const bad = { 감정: ['기쁜', '없는감정', '뿌듯한'], 감정_기타: '신남', 주요감정상황: '=HYPERLINK("x")', 관계만족: '11', 자발적참여: '7', 아쉬운점: ['컨디션', '아쉬운 점 없음'], 직원피드백_객관: '몰래', 목표: [{ 목표행ID: 'G9', 달성도: '8', 실천노력: '- 걸었다' }] };
  const r = M.memTaskSave(A.session, rid, bad, false); assert.strictEqual(r.상태, '작성중', r.message);
  const a = M.memTask(A.session, rid).답변;
  assert.strictEqual(a.감정, '기쁜, 뿌듯한'); assert.ok(a.주요감정상황.charCodeAt(0) === 0x200B); assert.strictEqual(a.관계만족, ''); assert.strictEqual(a.자발적참여, '7'); assert.strictEqual(a.아쉬운점, '아쉬운 점 없음'); assert.ok(!('직원피드백_객관' in a)); assert.strictEqual(a.목표[0].목표행ID, 'G2'); assert.strictEqual(a.목표[0].실천노력, '\u200B- 걸었다', '- 로 시작하는 글도 수식 방지');
  ['-1+1', '\tcmd', ' =1', '@a', '+1'].forEach(t => assert.strictEqual(M._cleanText_(t)[0], '\u200B', JSON.stringify(t))); assert.strictEqual(M._cleanText_('안녕 -1'), '안녕 -1');
  const q = S.getMemberWrite('M0001', 2026, 11).요청; assert.strictEqual(q.상태, '작성중'); assert.ok(!q.답변); assert.strictEqual(S.getMemberWriteWaiting().목록.length, 0);
  assert.ok(/너무 길/.test(M.memTaskSave(A.session, rid, { 주요감정상황: 'x', 목표: [] }, false).message || '') === false);
});
ok('남의 요청은 못 본다', () => {
  S._requireStaff_ = () => ({ superAdmin: true, employee: { 직원ID: 'EMP1', 팀: '지원1팀', 직급코드: 'R1' } });
  B = pair('M0002');
  assert.strictEqual(M.memTask(B.session, rid).success, false); assert.strictEqual(M.memTaskSave(B.session, rid, {}, true).success, false); assert.strictEqual(M.memTasks(B.session).일지.length, 0);
});
ok('보내기 → 잠김 → 직원 확인 → 돌려보내기 → 다시 보내기 → 반영', () => {
  assert.strictEqual(M.memTaskSave(A.session, rid, { 감정: ['기쁜'], 목표: [{ 달성도: '8' }] }, true).상태, '보냄');
  assert.strictEqual(M.memTaskSave(A.session, rid, {}, false).보냄, true);
  assert.strictEqual(S.getMemberWriteWaiting().목록.length, 1);
  assert.strictEqual(S.getMemberWrite('M0001', 2026, 11).요청.답변.감정, '기쁜');
  assert.ok(S.returnMemberWrite(rid).success); assert.strictEqual(M.memTasks(A.session).일지[0].상태, '작성중');
  M.memTaskSave(A.session, rid, { 감정: ['기쁜'] }, true);
  assert.strictEqual(S._mwMarkApplied_(rid, 'M0002', 'MR-n', 11), false, '다른 회원이면 반영 안 함');
  assert.strictEqual(S._mwMarkApplied_(rid, 'M0001', 'MR-n', 10), false, '다른 달이면 반영 안 함');
  assert.strictEqual(S._mwMarkApplied_(rid, 'M0001', 'MR-n', 11), true);
  assert.strictEqual(M.memTasks(A.session).일지.length, 0); assert.strictEqual(M.memTask(A.session, rid).success, false);
});
ok('취소하면 회원에게 안 보이고 다시 요청할 수 있다', () => {
  ss.getSheetByName('회원작성').getRange(2, 5).setValue('보냄'); assert.ok(S.cancelMemberWrite(rid).success); assert.strictEqual(M.memTasks(A.session).일지.length, 0);
  assert.strictEqual(S.requestMemberWrite(['M0001'], 2026, 11).요청, 1); assert.ok(/상태/.test(S.cancelMemberWrite(rid).message));
});
ok('내 활동 — 내 것만, 위험군 없음, 같은 이름은 일과 숨김', () => {
  const a = M.memActivity(A.session, '2026-10'); assert.ok(a.success); assert.strictEqual(a.달, '2026-10');
  assert.strictEqual(a.소그룹.총, 3); assert.strictEqual(a.소그룹.목록[0].이름, '스포츠클럽'); assert.strictEqual(a.일과.날수, 2); assert.strictEqual(a.일과.목록[0].횟수, 2);
  assert.strictEqual(a.목표.length, 1, JSON.stringify(a.목표)); assert.strictEqual(a.목표[0].점수.map(p => p.월 + ':' + p.점).join(), '9:6,10:7'); assert.ok(!JSON.stringify(a).includes('남의 목표'));
  assert.strictEqual(a.건강.find(h => h.이름 === '체중').값, '78'); assert.strictEqual(a.건강.find(h => h.이름 === '체중').이전값, '80'); assert.strictEqual(a.건강.find(h => h.이름 === 'BMI').값, '27'); assert.ok(!JSON.stringify(a).includes('위험'));
  assert.strictEqual(M.memActivity(A.session, '1999-01').달, a.달목록[0]); assert.strictEqual(M._dailyOf_('M0003', 2026, 10).숨김, true);
});
ok('세션: 쓰는 중에는 10분, 그 밖에는 3분', () => {
  const c = M.CacheService.getScriptCache(), age = ms => { const o = JSON.parse(c.get('mses:' + A.session)); o.t = Date.now() - ms; c.put('mses:' + A.session, JSON.stringify(o)); };
  M.memTasks(A.session); const id = M.memTasks(A.session).일지[0].id;
  M.memTask(A.session, id); age(5 * 60000); assert.ok(M.memTaskSave(A.session, id, {}, false).success);
  M.memHome(A.session); age(5 * 60000); assert.strictEqual(M.memTaskSave(A.session, id, {}, false).잠김세션, true);
});
ok('쓰던 화면 저장', () => {
  const relog = M.memLogin(A.token, '1234'); assert.ok(relog.success, relog.message); A.session = relog.session;
  S.requestMemberWrite(['M0001'], 2026, 11); const id = M.memTasks(A.session).일지[0].id;
  M.memTaskSave(A.session, id, { 감정: ['기쁜'], 위치: 4 }, false); assert.strictEqual(M.memTask(A.session, id).답변.위치, 4);
  M.memTaskSave(A.session, id, { 위치: 999 }, false); assert.strictEqual(M.memTask(A.session, id).답변.위치, 0);
});
ok('직원이 일지를 지우면 회원 앱 요청도 취소', () => {
  S._requireStaff_ = () => ({ superAdmin: true, employee: { 직원ID: 'EMP1', 팀: '지원1팀', 직급코드: 'R1' } });
  const live = () => S._mwRows_().filter(r => r['회원ID'] === 'M0001' && r['상태'] !== '취소');
  const reset = () => { live().forEach(r => S._mwCancel_(r, 'x')); S.requestMemberWrite(['M0001'], 2026, 11); return M.memTasks(A.session).일지[0].id; };
  let id = reset();
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 기록월: '11', 기록연도: 2026 }), 0, '회원이 아직 안 보냈으면 임시저장 삭제로는 그대로');
  assert.strictEqual(M.memTasks(A.session).일지.length, 1);
  M.memTaskSave(A.session, id, {}, true);
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 기록월: '9', 기록연도: 2026 }), 0, '다른 달');
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 기록월: '11', 기록연도: 2026 }), 1, '보낸 글 + 그 달 제출본 없음');
  assert.strictEqual(M.memTasks(A.session).일지.length, 0); assert.strictEqual(S.getMemberWrite('M0001', 2026, 11).요청, null);
  id = reset();
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 기록월: '11', 기록연도: 2026, 회원작성ID: id }), 1, '회원 글을 넣었던 임시저장');
  id = reset(); M.memTaskSave(A.session, id, {}, false);
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0002', 기록월: 11, 기록연도: 2026 }, 'MR-z'), 0);
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 기록월: 11, 기록연도: 2026 }, 'MR-z'), 1, '제출본 삭제 → 쓰는 중인 요청도 취소');
  id = reset(); M.memTaskSave(A.session, id, {}, true); S._mwMarkApplied_(id, 'M0001', 'MR-77', 11);
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 기록월: 11, 기록연도: 2026 }, 'MR-other'), 0, '다른 문서 삭제는 반영 기록 유지');
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 기록월: 11, 기록연도: 2026 }, 'MR-77'), 1);
});
ok('소감: 요청 → 회원이 쓰고 보냄 → 직원 확인 → 반영·삭제', () => {
  const day = k => new Date(Date.now() + 9 * 3600e3 - k * 86400e3).toISOString().slice(0, 10), today = day(0);
  const ssh = mk('세션2', ['세션ID', '프로그램코드', '일시'], []), psh = mk('참여기록2', ['세션ID', '회원ID'], []);          // 일지 없음 = 임시저장 단계
  S._sessionSheet_ = () => ssh; S._partSheet_ = () => psh; let vis = true; S.docVisible_ = () => vis; const real = S._requireStaff_;
  const prog = { 프로그램코드: 'PGM01', 프로그램명: '자조모임', F_개인소감: 'Y', 참석대상: '' };
  A.session = M.memLogin(A.token, '1234').session; B.session = M.memLogin(B.token, '1234').session;
  const parts = [{ 회원ID: 'M0001' }, { 회원ID: 'M0002' }, { 회원ID: 'M0003' }, { 직원ID: 'EMP9' }, { 구분: '가족', 회원ID: '', 가족회원ID: 'M0001' }, { 구분: '외부', 회원명: '외부인' }];
  assert.strictEqual(S._sgmSync_(prog, { 일시: today, 참여: parts }, 'EMP1'), 2, '앱을 쓰고 폰이 연결된 회원만(M0003 은 폰 없음, 가족·외부·직원 제외)');
  assert.strictEqual(S._sgmSync_(prog, { 일시: today, 참여: parts }, 'EMP1'), 0, '다시 저장해도 요청이 늘지 않는다');
  assert.strictEqual(S._sgmSync_(Object.assign({}, prog, { 참석대상: '직원' }), { 일시: today, 참여: parts }, 'EMP1'), 0, '직원만 참석하는 일지는 안 만든다');
  assert.strictEqual(S._sgmSync_(Object.assign({}, prog, { F_개인소감: 'N' }), { 일시: today, 참여: parts }, 'EMP1'), 0, '개인소감 칸이 꺼진 프로그램은 안 만든다');
  const h = M.memHome(A.session); assert.strictEqual(h.소감.length, 1); assert.strictEqual(h.소감[0].프로그램명, '자조모임'); assert.strictEqual(h.쓸소감, 1); assert.ok(!('소감' in h.소감[0]) || h.소감[0].소감 === '');
  const id = h.소감[0].id, idB = M.memHome(B.session).소감[0].id;
  assert.strictEqual(M.memSogamSave(B.session, id, '남의 것', false).success, false, '남의 소감은 못 쓴다');
  assert.strictEqual(M.memSogamSave(A.session, id, '   ', true).success, false, '빈 글은 못 보낸다');
  assert.strictEqual(M.memSogamSave(A.session, id, '=SUM(1) 좋았다', false).상태, '작성중'); assert.strictEqual(M.memHome(A.session).소감[0].소감.charCodeAt(0), 0x200B, '수식으로 읽히는 글은 앞에 보이지 않는 글자');
  assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 0, '보내기 전 글은 직원에게 안 보인다');
  assert.strictEqual(M.memSogamSave(A.session, id, 'x'.repeat(1500), true).상태, '보냄'); assert.strictEqual(M.memHome(A.session).소감[0].소감.length, 1000, '1000자까지');
  assert.strictEqual(M.memSogamSave(A.session, id, '고침', false).보냄, true, '보낸 뒤에는 못 고친다'); assert.strictEqual(M.memHome(A.session).쓸소감, 0);
  ssh.appendRow(['SX1', 'PGM01', today]); psh.appendRow(['SX1', 'M0002']);
  // 보안: 제출된 일지가 있으면 그 일지를 볼 수 있고 참석자인 회원 소감만, 임시저장 단계에서는 요청을 만든 직원(관리자는 전부)만
  assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 0, '일지 참석자(M0002)가 아닌 M0001 소감은 안 준다');
  psh.appendRow(['SX1', 'M0001']); assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 1); vis = false; assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 0, '일지를 볼 수 없는 직원에게는 안 준다'); vis = true;
  ssh.getRange(2, 1).setValue('');  // 일지 없음 = 임시저장 단계
  S._requireStaff_ = () => ({ superAdmin: false, employee: { 직원ID: 'EMP7', 팀: 'x', 직급코드: 'R1' } }); assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 0, '요청을 만들지 않은 직원에게는 안 준다');
  S._requireStaff_ = () => ({ superAdmin: false, employee: { 직원ID: 'EMP1', 팀: 'x', 직급코드: 'R1' } }); assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 1, '요청을 만든 직원');
  S._requireStaff_ = real;
  const g = S.getSessionSogam('PGM01', today).목록; assert.strictEqual(g.length, 1); assert.strictEqual(g[0].회원ID, 'M0001'); assert.strictEqual(g[0].상태, '보냄');
  assert.strictEqual(S.getSessionSogam('PGM01', day(1)).목록.length, 0, '다른 날짜');
  assert.strictEqual(S._sgmSync_(prog, { 일시: today, 참여: [{ 회원ID: 'M0001' }] }, 'EMP1'), 1, '빠진 참석자(M0002)의 요청은 취소, 보낸 소감(M0001)은 그대로');
  assert.strictEqual(M.memHome(B.session).소감.length, 0); assert.strictEqual(M.memSogamSave(B.session, idB, '늦음', false).success, false, '취소된 요청은 못 쓴다'); assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 1);
  assert.strictEqual(S._sgmSync_(prog, { 일시: day(3), 참여: [{ 회원ID: 'M0001' }] }, 'EMP1'), 1); assert.strictEqual(M.memHome(A.session).소감.length, 1, '3일 전 모임은 첫 화면에 안 나온다');
  assert.strictEqual(S._sgmApplied_('PGM01', today, 'SG-1'), 1); assert.strictEqual(S.getSessionSogam('PGM01', today).목록[0].상태, '반영'); assert.strictEqual(M.memHome(A.session).소감.length, 0, '반영된 것은 안 나온다');
  assert.strictEqual(S._sgmOnSessionDelete_({ 프로그램코드: 'PGM01', 일시: today }, 'SG-1'), 1, '일지를 지우면 반영된 소감도 취소'); assert.strictEqual(S.getSessionSogam('PGM01', today).목록.length, 0);
  assert.ok(!/홍길동|김철수|외부인/.test(JSON.stringify(S._rows_(S._sgmSheet_()))), '소감 시트에 이름이 없다');
});
ok('연 단위 문서(2026-12-18): 재사정·중간평가·연말평가 요청 → 작성 → 보냄 → 반영, 옛 월별기록 요청 호환', () => {
  S._requireStaff_ = () => ({ superAdmin: true, employee: { 직원ID: 'EMP1', 팀: '지원1팀', 직급코드: 'R1' } });
  const Y = new Date().getFullYear(), vmx = require('vm'), TY = vmx.runInContext('ISP_TYPES', S);
  mk('재사정', ['일지ID', '회원ID', '결재상태', '재사정일', '평가연도'], []); mk('중간평가', ['일지ID', '회원ID', '결재상태', '평가일', '평가연도'], []);
  S._dupRows_ = kind => ({ idKey: '일지ID', rows: S._ispRows_(kind.slice(4)).filter(r => r['일지ID']) });          // 41_dup.js 가 읽는 시트 대신 가짜 시트
  const live = () => S._mwRows_().filter(r => r['상태'] !== '취소'); live().forEach(r => S._mwCancel_(r, 'x'));
  A.session = M.memLogin(A.token, '1234').session;
  const own = (code, id) => S._mwRows_().filter(r => r['회원ID'] === (id || 'M0001') && r['상태'] !== '취소' && S._mwRowCode_(r) === code);
  const label = (code, k) => { const f = TY[code].fields.find(x => x.k === k); return f.label; };
  // 요청 검사
  assert.ok(S.getMemberWriteBoard(Y, 0, '연말평가').success); assert.ok(!S.getMemberWriteBoard(Y, 0, '꿈찾기').success); assert.ok(!S.getMemberWriteBoard(Y - 3, 0, '연말평가').success, '너무 옛 연도');
  assert.strictEqual(!!S._mwOk_('재사정', Y + 1, 0), new Date().getMonth() !== 11, '다음 해 재사정은 12월에만'); assert.ok(S._mwOk_('연말평가', Y + 1, 0), '다음 해 연말평가는 안 됨');
  // ③ 이미 연말평가 문서가 있으면 요청 막힘
  ss.getSheetByName('연말평가').appendRow(['YE-1', 'M0001', '완료', Y, '']);
  let r = S.requestMemberWrite(['M0001'], Y, 0, '연말평가'); assert.strictEqual(r.요청, 0); assert.ok(/이미 있음/.test(r.건너뜀[0].이유), JSON.stringify(r));
  assert.strictEqual(S.getMemberWriteBoard(Y, 0, '연말평가').회원.find(x => x.회원ID === 'M0001').일지있음, true);
  ss.getSheetByName('연말평가').deleteRow(2);
  // ② 연말평가 요청 → 회원 작성 → 보냄 → 직원 넣기 → 제출 반영
  r = S.requestMemberWrite(['M0001'], Y, 0, '연말평가'); assert.strictEqual(r.요청, 1, JSON.stringify(r));
  assert.strictEqual(S.requestMemberWrite(['M0001'], Y, 0, '연말평가').요청, 0, '같은 해 연말평가 두 번 요청은 막힘');
  const rid = own('연말평가')[0]['요청ID']; assert.strictEqual(own('연말평가')[0]['월'], 0);
  const tl = M.memTasks(A.session).일지; assert.strictEqual(tl.length, 1); assert.strictEqual(tl[0].종류, '연말평가'); assert.strictEqual(tl[0].연도, Y); assert.strictEqual(M.memHome(A.session).쓸일지, 1);
  const t = M.memTask(A.session, rid); assert.ok(t.success, t.message); assert.strictEqual(t.종류, '연말평가'); assert.strictEqual(JSON.stringify(t.참고), '{}'); assert.strictEqual(t.양식.목표.length, 1, '연말평가에도 그해 목표를 실어 회원이 달성률을 먼저 매긴다(2026-12-18)'); assert.strictEqual(t.양식.목표눈금, '%');
  const items = t.양식.단계.flatMap(s => s.항목);
  assert.strictEqual(items.map(f => f.k).join(), '올해변화,자기평가점수,도달이유,지금의나,도달정도,회원종합소감,미래희망계획');
  items.forEach(f => assert.ok(!/직원/.test(f.k) && !/^\s*(\(\d+\)|\d+\)|\d+\.)/.test(f.label), f.k));
  assert.strictEqual(items.find(f => f.k === '미래희망계획').label, S._mwText_('4. 미래 희망 계획(선택)'), '칸 이름이 비면 그 칸 위 소제목 그대로');
  assert.strictEqual(items.find(f => f.k === '올해변화').label, S._mwText_(label('연말평가', '올해변화'))); assert.strictEqual(items.find(f => f.k === '도달정도').opts.join(), '매우 가깝다,어느정도 가깝다,아직은 과정 중이다');
  assert.strictEqual(M.memTaskRef(A.session, rid).success, true); assert.ok(!M.memTaskRef(A.session, rid).참고.일과, '연 단위는 지난달 활동을 안 읽는다');
  assert.strictEqual(M.memTaskSave(A.session, rid, { 도달정도: '엉뚱한 값', 자기평가점수: '11', 지금의나: '=1+1', 올해변화: '좋았다', 직원종합소감_객관: '몰래' }, false).상태, '작성중');
  let a = M.memTask(A.session, rid).답변; assert.strictEqual(a.도달정도, '', '고르기 칸은 정해진 값만'); assert.strictEqual(a.자기평가점수, ''); assert.strictEqual(a.지금의나.charCodeAt(0), 0x200B); assert.ok(!('직원종합소감_객관' in a));
  M.memTaskSave(A.session, rid, { 도달정도: '어느정도 가깝다', 자기평가점수: '0', 올해변화: '좋았다' }, false); a = M.memTask(A.session, rid).답변; assert.strictEqual(a.도달정도, '어느정도 가깝다'); assert.strictEqual(a.자기평가점수, '0');
  assert.strictEqual(S.getMemberWrite('M0001', Y, 0, '연말평가').요청.답변, undefined, '보내기 전 글은 직원에게 안 보임');
  assert.strictEqual(S.getMemberWrite('M0001', Y, 6, '재사정').요청, null, '종류가 다르면 찾지 않는다');
  assert.strictEqual(M.memTaskSave(A.session, rid, { 도달정도: '어느정도 가깝다', 올해변화: '좋았다' }, true).상태, '보냄');
  const w = S.getMemberWriteWaiting().목록.find(x => x.요청ID === rid); assert.ok(w && w.종류 === '연말평가' && w.연도 === Y);
  assert.strictEqual(S.getMemberWrite('M0001', Y, 0, '연말평가').요청.답변.도달정도, '어느정도 가깝다');
  // ⑤ 보낸 뒤 [다시 쓰게 하기]
  assert.ok(S.returnMemberWrite(rid).success); assert.strictEqual(M.memTasks(A.session).일지[0].상태, '작성중'); assert.strictEqual(M.memTaskSave(A.session, rid, { 올해변화: '고침' }, true).상태, '보냄');
  // 반영 — 종류·회원이 맞을 때만
  assert.strictEqual(S._mwMarkApplied_(rid, 'M0001', 'YE-9', 0, '재사정'), false, '다른 종류'); assert.strictEqual(S._mwMarkApplied_(rid, 'M0002', 'YE-9', 0, '연말평가'), false, '다른 회원');
  assert.strictEqual(S._mwMarkApplied_(rid, 'M0001', 'YE-9', 0, '연말평가'), true); assert.strictEqual(M.memTasks(A.session).일지.length, 0);
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 평가연도: Y, 평가일: Y + '-12-20' }, 'YE-other', '연말평가'), 0, '다른 문서 삭제는 반영 기록 유지'); assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 평가연도: Y, 평가일: Y + '-12-20' }, 'YE-9', '연말평가'), 1, '반영한 문서를 지우면 요청도 취소');
  // ④ 같은 해 재사정 두 번 요청 막힘 + 회복요인 '기타'
  assert.strictEqual(S.requestMemberWrite(['M0001'], Y, 0, '재사정').요청, 1); const rr = S.requestMemberWrite(['M0001'], Y, 0, '재사정'); assert.strictEqual(rr.요청, 0); assert.strictEqual(rr.건너뜀[0].이유, '이미 요청함');
  const rid2 = own('재사정')[0]['요청ID'], t2 = M.memTask(A.session, rid2), it2 = t2.양식.단계.flatMap(s => s.항목);
  assert.strictEqual(it2.map(f => f.k).join(), '삶의목표,회복요인'); assert.strictEqual(it2[0].label, S._mwText_('2. 내가 디자인하고 싶은 삶의 모습')); assert.strictEqual(it2[1].other, true); assert.ok(it2[1].opts.includes('기타'));
  M.memTaskSave(A.session, rid2, { 회복요인: ['관계', '기타', '없는것'], 회복요인_기타: '산책' }, false); a = M.memTask(A.session, rid2).답변; assert.strictEqual(a.회복요인, '관계, 기타'); assert.strictEqual(a.회복요인_기타, '산책');
  // ⑥ 요청 취소
  assert.ok(S.cancelMemberWrite(rid2).success); assert.strictEqual(M.memTasks(A.session).일지.length, 0); assert.strictEqual(S.getMemberWrite('M0001', Y, 0, '재사정').요청, null);
  // 중간평가 칸
  assert.strictEqual(S.requestMemberWrite(['M0001'], Y, 0, '중간평가').요청, 1); const t3 = M.memTask(A.session, own('중간평가')[0]['요청ID']);
  assert.strictEqual(t3.양식.단계.flatMap(s => s.항목.map(f => f.k)).join(), '상반기잘한점,상반기어려운점,자기평가점수,도달이유,지금의나,연초모습도달,하반기지원필요'); assert.ok(S.cancelMemberWrite(own('중간평가')[0]['요청ID']).success);
  // ⑦ 임시저장·문서 삭제 연동(재사정)
  S.requestMemberWrite(['M0001'], Y, 0, '재사정'); const id4 = own('재사정')[0]['요청ID'];
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 재사정일: Y + '-05-01' }, '재사정'), 0, '회원이 쓰는 중이면 그대로');
  M.memTaskSave(A.session, id4, { 삶의목표: '글' }, true);
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 재사정일: (Y - 1) + '-05-01' }, '재사정'), 0, '다른 해'); assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 평가일: Y + '-05-01' }, '연말평가'), 0, '다른 종류');
  assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 재사정일: Y + '-05-01' }, '재사정'), 1, '보낸 글 + 그 해 제출본 없음'); assert.strictEqual(M.memTasks(A.session).일지.length, 0);
  S.requestMemberWrite(['M0001'], Y, 0, '재사정'); const id5 = own('재사정')[0]['요청ID']; assert.strictEqual(S._mwOnDraftDelete_({ 회원ID: 'M0001', 회원작성ID: id5 }, '재사정'), 1, '날짜가 없어도 글을 넣었던 임시저장이면 취소');
  S.requestMemberWrite(['M0001'], Y, 0, '재사정'); const id6 = own('재사정')[0]['요청ID']; M.memTaskSave(A.session, id6, {}, false);
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 재사정일: Y + '-05-01' }, 'RA-z', '재사정'), 1, '제출본 삭제 → 그 해 진행 중 요청 취소'); assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 재사정일: Y + '-05-01' }, 'RA-z', '연말평가'), 0);
  // ⑧ 12월에 요청해 다음 해 1월 날짜로 쓰는 문서 — 앞 해 '보냄' 요청을 본다
  S.requestMemberWrite(['M0001'], Y, 0, '연말평가'); const id7 = own('연말평가')[0]['요청ID'];
  assert.strictEqual(S.getMemberWrite('M0001', Y + 1, 0, '연말평가').요청, null, '쓰는 중이면 앞 해 요청은 안 본다'); M.memTaskSave(A.session, id7, { 올해변화: '글' }, true);
  assert.strictEqual(S.getMemberWrite('M0001', Y + 1, 0, '연말평가').요청.요청ID, id7); assert.strictEqual(S.getMemberWrite('M0001', Y + 1, 0, '연말평가').요청.답변.올해변화, '글'); assert.strictEqual(S.getMemberWrite('M0001', Y + 1, 0, '재사정').요청, null);
  assert.strictEqual(S._mwMarkApplied_(id7, 'M0001', 'YE-77', 0, '연말평가'), true, '다음 해 날짜의 문서로도 반영');
  assert.strictEqual(S._mwOnDocDelete_({ 회원ID: 'M0001', 평가일: (Y + 1) + '-01-05' }, 'YE-77', '연말평가'), 1, '반영한 문서를 지우면(날짜 해가 달라도) 취소');
  // ① 옛 월별기록 요청(문서종류 빈 줄)은 그대로 동작하고, 문서종류 칸이 없는 옛 시트에는 칸을 붙인다
  const mwSh = ss.getSheetByName('회원작성'); mwSh._grid.forEach(row => { row.length = 14; }); S._MW_COLS_OK_ = false;
  assert.strictEqual(S.requestMemberWrite(['M0001'], 2026, 11).요청, 1, '월별기록 기본값'); assert.strictEqual(mwSh.getRange(1, 15).getValue(), '문서종류', '옛 시트에 문서종류 칸을 붙인다');
  const old = S._mwRows_().filter(x => x['상태'] === '요청' && S._mwRowCode_(x) === '월별기록')[0]; assert.strictEqual(old['문서종류'], '월별기록'); mwSh.getRange(old._row, 15).setValue('');          // 문서종류가 빈 옛 줄
  assert.strictEqual(S.getMemberWrite('M0001', 2026, 11).요청.종류, '월별기록'); assert.strictEqual(M.memTasks(A.session).일지[0].종류, '월별기록'); assert.strictEqual(M.memTask(A.session, old['요청ID']).참고.월, 10);
  assert.strictEqual(S.getMemberWrite('M0001', 2026, 11, '연말평가').요청, null); M.memTaskSave(A.session, old['요청ID'], { 감정: ['기쁜'] }, true);
  assert.strictEqual(S._mwMarkApplied_(old['요청ID'], 'M0001', 'MR-88', 11), true); assert.strictEqual(S.getMemberWriteBoard(2026, 11).회원.find(x => x.회원ID === 'M0001').상태, '반영');
});
ok('목표 점수 합의(2026-12-18): 회원이 먼저 매기고 → 직원과 합의 → 서명으로 확정', () => {
  const vmx = require('vm'), Y = new Date().getFullYear(), SIG = 'data:image/png;base64,' + 'A'.repeat(60), STAFF = 'data:image/png;base64,' + 'B'.repeat(60);
  S._requireStaff_ = () => ({ superAdmin: true, employee: { 직원ID: 'EMP1', 팀: '지원1팀', 직급코드: 'R1' } });
  A.session = M.memLogin(A.token, '1234').session;
  const live = () => S._mwRows_().filter(r => r['상태'] !== '취소'); live().forEach(r => S._mwCancel_(r, 'x'));
  // ── saveISP 시험용 가짜: 문서 줄은 메모리에 보관(시트에는 안 씀) ──
  const docs = {}; let seq = 0, saved = null;
  S.buildLabel = () => '라벨'; S._authorIdFor_ = () => 'EMP1'; S.getMember = id => ({ 회원ID: id, 이름: '홍길동', 생년월일: '1990-01-02' }); S._editDenied_ = () => null; S._dupBlock_ = () => null; S._dupWith_ = d => d; S._staffSigOf_ = () => STAFF;
  S._ispSheet_ = code => ({ __doc: code }); S._ispRowNum_ = () => 2; S._ispRowById_ = (code, id) => docs[id] || null; S.nextSeq_ = p => p + '-T' + (++seq);
  S._calcCategories_ = () => [{ 구분: '취업회원' }]; S.getEmploymentRecords = () => []; S.getResidenceRecords = () => []; S._건강요약_ = () => ({});
  S._sweepMonthlyDrafts_ = () => {}; S._mrGoalEditOpen_ = () => false; S._noAppr_ = () => true; S._ispRef_ = () => ({}); S._pdfAfterSave_ = () => {}; S._cdsSyncRow_ = () => {};
  S._rsCancelActiveFor_ = () => {}; S._rsMarkSubmitted_ = () => {}; S._processMidEvalGoals_ = () => {}; S._processYearEndGoals_ = () => {}; S.approvalSubmit_ = () => ({});
  const realAppend = S._append_, realUpdate = S._updateRow_;
  S._append_ = (sh, o) => { if (sh && sh.__doc) { docs[o['일지ID']] = JSON.parse(JSON.stringify(o)); saved = docs[o['일지ID']]; } else realAppend(sh, o); };
  S._updateRow_ = (sh, n, o) => { if (sh && sh.__doc) { const id = Object.keys(docs).find(k => docs[k]['일지ID'] === o['일지ID']) || Object.keys(docs).pop(); Object.assign(docs[id], JSON.parse(JSON.stringify(o))); saved = docs[id]; } else realUpdate(sh, n, o); };
  const sets = row => JSON.parse(row['목표세트JSON'] || '[]'), evals = row => (JSON.parse(row['목표평가JSON'] || '{}').evals || []);
  const sigs = { 회원서명: SIG, 회원서명방식: '화면', 직원서명: STAFF };
  // 예전 방식(2026-12-18 이전) 서명 해시 — 새 코드가 같은 값을 내는지 비교하는 기준
  const oldHash = (T, rowObj, data) => {
    const skip = ['section', 'member', 'meds', 'admissions', 'family', 'goals', 'monthgoals', 'midgoals', 'matrix', 'evalgoals', 'icfcompare', 'memberinfo', 'signature', 'categories'], parts = [];
    T.fields.forEach(f => { if (skip.indexOf(f.t) !== -1) return; if (f.t === 'recovery' && !String(rowObj[f.k] == null ? '' : rowObj[f.k]).trim()) return; parts.push(f.k + '=' + String(rowObj[f.k] == null ? '' : rowObj[f.k]).trim()); });
    ['목표', '목표세트', '목표재수립', '신규목표'].forEach(k => (data[k] || []).forEach(g => parts.push(k + ':' + [g.순위, g.목표, g.목표기존, g.계획, g.지원필요, g.평가결과, g.달성도, g.달성률].map(x => String(x == null ? '' : x).trim()).join('|'))));
    const d = S.Utilities.computeDigest(S.Utilities.DigestAlgorithm.MD5, parts.join('\n'), S.Utilities.Charset.UTF_8); return d.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
  };
  const TY = vmx.runInContext('ISP_TYPES', S), SK = ['section', 'member', 'meds', 'admissions', 'family', 'goals', 'monthgoals', 'midgoals', 'matrix', 'evalgoals', 'icfcompare', 'memberinfo', 'signature', 'categories', 'icfcompare'];
  const base = (code, extra) => { const d = { 회원ID: 'M0001' }; TY[code].fields.forEach(f => { if (!SK.includes(f.t) && !f.legacy) d[f.k] = f.t === 'date' ? '' : (f.opts && f.t !== 'emotions' ? f.opts[0] : '값'); }); return Object.assign(d, extra); };
  const goal = { 목표행ID: 'G2', 순위: '건강관리', 목표: '주 2회 운동하기', 계획: '- 스포츠클럽', 지원필요: '' };
  const sendAs = (rid, ans) => { assert.strictEqual(M.memTaskSave(A.session, rid, ans, true).상태, '보냄'); };

  // ① 요청에 목표 점수 눈금·문구·자리가 실린다(월별기록 0~10 / 연말 %), 직원 메모·평가결과는 없다
  let r = S.requestMemberWrite(['M0001'], 2026, 11); assert.strictEqual(r.요청, 1, JSON.stringify(r));
  const ridM = live().find(x => S._mwRowCode_(x) === '월별기록')['요청ID'], fm = M.memTask(A.session, ridM).양식;
  assert.strictEqual(fm.목표눈금, '10'); assert.strictEqual(fm.목표문구, '목표 달성도'); assert.strictEqual(fm.목표위치, fm.단계.findIndex(s => s.항목.some(f => f.k === '개인적고민')), '월별기록은 지금처럼 개인적 고민 앞');
  assert.deepStrictEqual(Object.keys(fm.목표[0]).sort(), ['계획', '목표', '목표행ID', '순위', '지원필요']);
  r = S.requestMemberWrite(['M0001'], Y, 0, '연말평가'); assert.strictEqual(r.요청, 1, JSON.stringify(r));
  const ridY = live().find(x => S._mwRowCode_(x) === '연말평가')['요청ID'], fy = M.memTask(A.session, ridY).양식;
  assert.strictEqual(fy.목표.length, 1); assert.strictEqual(fy.목표[0].목표행ID, 'G2'); assert.strictEqual(fy.목표눈금, '%'); assert.strictEqual(fy.목표문구, '연간 목표 달성도'); assert.strictEqual(fy.목표위치, 5, '직원 양식에서 목표 칸이 도달정도 뒤·회원종합소감 앞');
  // 중간평가: 2027년 문서부터 목표를 싣는다(2026년 문서는 목표 없음)
  S._reassessGoals_ = () => [Object.assign({ 직원메모: '비밀', 평가결과: '달성' }, goal), { 목표행ID: 'GB', 순위: '대인관계', 목표: '인사하기', 계획: '', 지원필요: '' }];
  assert.strictEqual(S._mwForm_('M0001', 2026, 0, '중간평가').목표.length, 0, '2026년 중간평가는 달성률을 안 쓴다');
  const fmid = S._mwForm_('M0001', 2027, 0, '중간평가'); assert.strictEqual(fmid.목표.length, 2); assert.strictEqual(fmid.목표눈금, '%'); assert.strictEqual(fmid.목표문구, '달성률'); assert.strictEqual(fmid.목표위치, 6); assert.ok(!JSON.stringify(fmid).includes('비밀'));
  assert.ok(S.getMemberWrite('M0001', Y, 0, '연말평가').요청 && S.getMemberWrite('M0001', Y, 0, '연말평가').요청.목표눈금 === undefined, '보내기 전에는 직원에게 안 보임');

  // ② 월별기록: 회원 7 → 직원 6 으로 합의 → 문서 달성도 6, 회원달성도 7. 화면이 보낸 회원달성도(위조)는 서버가 요청 시트 값으로 덮는다
  sendAs(ridM, { 목표: [{ 목표행ID: 'G2', 달성도: '7', 실천노력: '걸었다' }] });
  const w = S.getMemberWrite('M0001', 2026, 11).요청; assert.strictEqual(w.상태, '보냄'); assert.strictEqual(w.답변.목표[0].달성도, '7'); assert.strictEqual(w.목표눈금, '10');
  const dM = base('월별기록', Object.assign({ 기록월: 11, 기록일: '2026-11-26', 회원작성ID: ridM, 목표세트: [Object.assign({}, goal, { 달성도: '6', 회원달성도: '9', 합의이유: '  이번 달은\n  덜 했어요  ' })] }, sigs));
  let res = S.saveISP('월별기록', dM, true, null); assert.ok(res.success, res.message);
  let g0 = sets(saved)[0]; assert.strictEqual(g0.달성도, '6'); assert.strictEqual(g0.회원달성도, '7', '위조값 9 는 요청 시트의 7 로'); assert.strictEqual(g0.합의이유, '이번 달은 덜 했어요'); assert.strictEqual(g0.회원달성률, undefined);
  assert.strictEqual(S.getMemberWriteBoard(2026, 11).회원.find(x => x.회원ID === 'M0001').상태, '반영', '제출하면 요청은 반영');
  const idM = res.일지ID, signedHash = saved['서명내용해시']; assert.ok(signedHash);

  // ③ 고쳐서 다시 저장해도(요청 번호 없이, 화면이 값을 바꿔 보내도) 저장된 회원 점수는 그대로
  const dM2 = base('월별기록', Object.assign({ 일지ID: idM, 기록월: 11, 기록일: '2026-11-26', 목표세트: [Object.assign({}, goal, { 달성도: '6', 회원달성도: '1', 합의이유: '이번 달은 덜 했어요' })] }, sigs));
  res = S.saveISP('월별기록', dM2, true, null); assert.ok(res.success, res.message); assert.strictEqual(sets(saved)[0].회원달성도, '7'); assert.strictEqual(saved['서명내용해시'], signedHash, '같은 내용이면 해시 그대로');
  // ④ 요청 없이 새로 저장하면서 회원달성도를 몰래 넣어도 버려진다 · 합의 이유도 회원 점수가 없으면 버린다
  res = S.saveISP('월별기록', base('월별기록', Object.assign({ 기록월: 10, 기록일: '2026-10-26', 목표세트: [Object.assign({}, goal, { 달성도: '5', 회원달성도: '10', 회원달성률: '100', 합의이유: '몰래' })] }, sigs)), true, null); assert.ok(res.success, res.message);
  g0 = sets(saved)[0]; assert.ok(!('회원달성도' in g0) && !('회원달성률' in g0) && !('합의이유' in g0), JSON.stringify(g0));
  // ⑤ 회원 요청이 없는 저장 — 서명 해시는 예전 방식과 같다. 합의 이유·회원달성도 칸이 비어 있어도 같다(예전 문서·2027년 수정 때 서명이 지워지지 않게)
  const dN = base('월별기록', Object.assign({ 기록월: 9, 기록일: '2026-09-26', 목표세트: [Object.assign({}, goal, { 달성도: '5' })] }, sigs));
  res = S.saveISP('월별기록', JSON.parse(JSON.stringify(dN)), true, null); assert.ok(res.success, res.message);
  assert.strictEqual(saved['서명내용해시'], oldHash(TY['월별기록'], saved, dN), '요청 없는 문서의 해시는 변하지 않는다');
  const blank = JSON.parse(JSON.stringify(dN)); blank.목표세트[0].합의이유 = ''; blank.목표세트[0].회원달성도 = ''; blank.목표세트[0].회원달성률 = '';
  assert.strictEqual(S._sigHash_(TY['월별기록'], saved, blank, true), oldHash(TY['월별기록'], saved, dN), '빈 칸은 해시에 안 들어간다');
  const withMember = JSON.parse(JSON.stringify(dN)); withMember.목표세트[0].회원달성도 = '7'; assert.notStrictEqual(S._sigHash_(TY['월별기록'], saved, withMember, true), oldHash(TY['월별기록'], saved, dN), '회원 점수가 있으면 해시에 들어간다');
  // 예전 문서(해시가 예전 방식)를 2027년 규칙(서명 뒤 수정하면 지움)에서 그대로 다시 저장 — 서명 유지
  const keep = S._sigKeepOnEdit_; S._sigKeepOnEdit_ = () => false;
  docs['MR-old'] = Object.assign({}, saved, { 일지ID: 'MR-old', 서명내용해시: oldHash(TY['월별기록'], saved, dN) });
  res = S.saveISP('월별기록', Object.assign(JSON.parse(JSON.stringify(dN)), { 일지ID: 'MR-old' }), true, null); assert.ok(res.success, res.message); assert.ok(docs['MR-old']['회원서명'], '예전 서명 유지');
  S._sigKeepOnEdit_ = keep;

  // ⑥ 연말평가: 회원 70% → 달성률 70(달성도 7). 거르기: 101·15·abc 는 빈 값
  sendAs(ridY, { 목표: [{ 달성률: '70', 달성도: '3', 실천노력: '무시' }] });
  const ay = S.getMemberWrite('M0001', Y, 0, '연말평가').요청; assert.deepStrictEqual(JSON.parse(JSON.stringify(ay.답변.목표[0])), { 목표행ID: 'G2', 목표: '주 2회 운동하기', 달성률: '70' }, '% 문서는 달성률만');
  res = S.saveISP('연말평가', base('연말평가', Object.assign({ 평가일: Y + '-12-20', 회원작성ID: ridY, 목표세트: [Object.assign({}, goal, { 달성률: '70', 달성도: '7', 평가결과: '유지' })] }, sigs)), true, null); assert.ok(res.success, res.message);
  g0 = sets(saved)[0]; assert.strictEqual(g0.달성률, '70'); assert.strictEqual(g0.달성도, '7'); assert.strictEqual(g0.회원달성률, '70'); assert.strictEqual(g0.회원달성도, '7');
  assert.strictEqual(S.getMemberWriteBoard(Y, 0, '연말평가').회원.find(x => x.회원ID === 'M0001').상태, '반영');
  const cl = v => M._cleanAnswers_({ 단계: [], 목표: [{ 목표행ID: 'G', 목표: 'x' }], 목표눈금: '%' }, { 목표: [{ 달성률: v, 달성도: '5', 실천노력: 'a', 보완점: 'b' }] }).목표[0];
  ['101', '15', 'abc', '-10', '1e1', '', '7.5'].forEach(v => assert.strictEqual(cl(v).달성률, '', JSON.stringify(v)));
  ['0', '10', '70', '100', 70].forEach(v => assert.strictEqual(cl(v).달성률, String(v))); assert.deepStrictEqual(Object.keys(cl('70')).sort(), ['달성률', '목표', '목표행ID'], '% 문서에는 점수·실천·보완 칸이 없다');
  assert.strictEqual(M._cleanAnswers_({ 단계: [], 목표: [{ 목표행ID: 'G', 목표: 'x' }] }, { 목표: [{ 달성도: '8', 달성률: '70', 실천노력: 'a' }] }).목표[0].실천노력, 'a', '눈금 없는 옛 요청(월별기록)은 예전처럼');

  // ⑦ 중간평가: 목표행ID 로 짝짓고, 요청 뒤 지워진 목표(GB)는 다시 넣지 않는다. 2027년 문서는 서명 필수, 2026년 문서는 아님
  S._append_(S._mwSheet_(), { 요청ID: 'MWMID', 회원ID: 'M0001', 연도: 2027, 월: 0, 상태: '요청', 요청직원ID: 'EMP1', 요청일시: '2026-12-18 10:00', 양식JSON: JSON.stringify(fmid), 문서종류: '중간평가' });
  const stepsMid = M.memTask(A.session, 'MWMID').양식; assert.strictEqual(stepsMid.목표눈금, '%');
  sendAs('MWMID', { 목표: [{ 달성률: '40' }, { 달성률: '90' }] });
  const mdata = base('중간평가', Object.assign({ 평가일: '2027-06-30', 회원작성ID: 'MWMID', 목표재수립: [{ 목표행ID: 'G2', 순위: '건강관리', 목표기존: '주 2회 운동하기', 평가결과: '유지', 달성률: '40', 달성도: '4', 회원달성률: '100' }, { 목표행ID: 'GC', 순위: '취업', 목표기존: '새로 생긴 목표', 평가결과: '유지', 달성률: '20', 달성도: '2' }] }));
  res = S.saveISP('중간평가', JSON.parse(JSON.stringify(mdata)), true, null); assert.ok(!res.success && /서명/.test(res.message), '2027년 중간평가는 서명 필수: ' + res.message);
  res = S.saveISP('중간평가', Object.assign(JSON.parse(JSON.stringify(mdata)), sigs), true, null); assert.ok(res.success, res.message);
  const ev = evals(saved); assert.strictEqual(ev.length, 2, '지워진 목표 GB 를 다시 넣지 않는다'); assert.strictEqual(ev[0].회원달성률, '40', '위조 100 은 요청 시트의 40 으로'); assert.strictEqual(ev[0].회원달성도, '4'); assert.strictEqual(ev[0].달성률, '40');
  assert.ok(!('회원달성률' in ev[1]), '요청에 없던 새 목표는 회원 점수 없음');
  assert.strictEqual(S.getMemberWriteBoard ? S._mwById_('MWMID')['상태'] : '', '반영');
  res = S.saveISP('중간평가', base('중간평가', { 평가일: '2026-06-30', 목표재수립: [{ 목표행ID: 'G2', 목표기존: 'x', 평가결과: '유지' }] }), true, null); assert.ok(res.success, '2026년 중간평가는 서명 없이도 제출: ' + res.message);

  // ⑧ 옛 요청(목표 [] · 눈금·자리 없음)은 그대로 동작한다
  S._append_(S._mwSheet_(), { 요청ID: 'MWOLD', 회원ID: 'M0001', 연도: Y, 월: 0, 상태: '요청', 요청직원ID: 'EMP1', 요청일시: '2026-12-01 10:00', 양식JSON: JSON.stringify({ 단계: [{ 제목: '올해 변화', 참고: '', 항목: [{ k: '올해변화', t: 'textarea', label: '올해 변화', guide: '' }] }], 목표: [] }), 문서종류: '연말평가' });
  const old = M.memTask(A.session, 'MWOLD'); assert.ok(old.success); assert.strictEqual(old.양식.목표.length, 0); assert.strictEqual(old.양식.목표눈금, undefined);
  assert.strictEqual(M.memTaskSave(A.session, 'MWOLD', { 올해변화: '글' }, true).상태, '보냄');
  const od = { 회원ID: 'M0001', 회원작성ID: 'MWOLD', 목표세트: [Object.assign({}, goal, { 달성률: '50', 달성도: '5', 회원달성률: '90' })] }; S._mwAttach_('연말평가', od, null);
  assert.ok(!('회원달성률' in od.목표세트[0]) && od.목표세트[0].달성률 === '50', '목표 없는 옛 요청 — 위조 값만 지워지고 오류 없음');
  S._append_ = realAppend; S._updateRow_ = realUpdate;
});
ok('rpc 허용목록', () => {
  ['_docsOf_', '_groupsOf_', '_cleanAnswers_', '_writeSheet_'].forEach(f => assert.throws(() => M.rpc(f, []), /허용/));
  const auth = require('fs').readFileSync(path.join(SR, '51_auth.js'), 'utf8'), allow = eval(auth.match(/var _RPC_ALLOW_LIST_ = (\[[\s\S]*?\n\]);/)[1]);
  ['getMemberWriteBoard', 'requestMemberWrite', 'cancelMemberWrite', 'returnMemberWrite', 'getMemberWrite', 'getMemberWriteWaiting', 'getMemberAppStatus', 'getSessionSogam'].forEach(f => assert.ok(allow.includes(f), f));
  assert.strictEqual(M.rpc('memSogamSave', ['x', 'y', 'z', false]).success, false, 'memSogamSave 는 허용목록 안(잘못된 세션이라 거절만 된다)'); ['_mySogam_', '_sogamList_', '_sogamSheet_'].forEach(f => assert.throws(() => M.rpc(f, []), /허용/));
});
ok('서명(2026-12-09): 서명을 기다리는 것만 일지 작성하기에 나오고, 서명한 문서는 다시 열 수 없다', () => {
  A.session = M.memLogin(A.token, '1234').session; M.__files = Object.assign(M.__files || {}, { PV1: Buffer.from('%PDF-1.4 a'), PV2: Buffer.from('%PDF-1.4 b') });
  const sh = M._signSheet_(), H = M.SIGN_HEAD_, row = o => H.map(k => o[k] == null ? '' : o[k]);
  sh.appendRow(row({ 요청ID: 'RS-1', 회원ID: 'M0001', 연도: 2026, 월: 11, 상태: '요청', 미리보기PDF_ID: 'PV1' }));
  sh.appendRow(row({ 요청ID: 'RS-2', 회원ID: 'M0001', 연도: 2026, 월: 10, 상태: '서명완료', 미리보기PDF_ID: 'PV2' }));
  sh.appendRow(row({ 요청ID: 'RS-3', 회원ID: 'M0001', 연도: 2026, 월: 9, 상태: '거부의사', 미리보기PDF_ID: 'PV2' }));
  const h = M.memHome(A.session); assert.strictEqual(h.서명.length, 1); assert.strictEqual(h.서명[0].id, 'RS-1'); assert.strictEqual(h.서명할일지, 1);
  assert.strictEqual(M.memSignPdf(A.session, 'RS-1').success, true, '서명 전에는 읽을 수 있다');
  assert.strictEqual(M.memSignPdf(A.session, 'RS-2').success, false, '서명한 뒤에는 못 연다'); assert.strictEqual(M.memSignPdf(A.session, 'RS-3').success, false);
  assert.strictEqual(M.memSignSubmit(A.session, 'RS-1', 'data:image/png;base64,' + 'A'.repeat(100)).success, true);
  assert.strictEqual(M.memSignPdf(A.session, 'RS-1').success, false, '방금 서명한 것도 다시 못 연다'); assert.strictEqual(M.memHome(A.session).서명.length, 0);
});
ok('보낸 글 알림(2026-12-18): 담당자 DM 한 번, 답변 내용 없음, 다시 보내면 또, 취소·옛 것은 안 보냄', () => {
  const sent = []; S._botDm_ = (id, t, x) => { sent.push([id, x]); return true; }; S._webAppUrl_ = () => 'U';
  const wsh = ss.getSheetByName('회원작성'), kst = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
  const add = o => wsh.appendRow(S._MW_HEAD_.map(k => o[k] == null ? '' : o[k]));
  const find = id => S._mwRows_().find(r => String(r['요청ID']) === id);
  S._mwNotifyRun_(); sent.length = 0;          // 앞 시험에서 남은 보냄 줄은 먼저 비운다
  assert.strictEqual(S._MW_HEAD_.join(), M.WRITE_HEAD_.join(), '머리글 두 곳 동일'); assert.strictEqual(S._MW_HEAD_[S._MW_HEAD_.length - 1], '알림일시');
  B.session = M.memLogin(B.token, '1234').session;
  assert.strictEqual(S.requestMemberWrite(['M0002'], 2026, 11).요청, 1); const id2 = M.memTasks(B.session).일지[0].id;
  assert.strictEqual(M.memTaskSave(B.session, id2, { 주요감정상황: '비밀답변XYZ', 감정: ['기쁜'], 목표: [] }, true).상태, '보냄');
  S._mwNotifyRun_(); assert.strictEqual(sent.length, 1); assert.strictEqual(sent[0][0], 'EMP2'); assert.ok(sent[0][1].includes('김철수 · 11월 월별기록'), sent[0][1]); assert.ok(!/비밀답변|기쁜/.test(sent[0][1]), '답변 내용 없음');
  assert.ok(find(id2)['알림일시'], '알림일시 기록');
  S._mwNotifyRun_(); assert.strictEqual(sent.length, 1, '두 번째 실행은 0건');
  assert.ok(S.returnMemberWrite(id2).success); M.memTaskSave(B.session, id2, { 감정: ['기쁜'] }, true);
  wsh.getRange(find(id2)._row, S._headerMap_(wsh)['알림일시'] + 1).setValue(kst(Date.now() - 5000));          // 같은 초에 다시 보낸 시험 보정
  S._mwNotifyRun_(); assert.strictEqual(sent.length, 2, '돌려보냈다 다시 보내면 다시 알림');
  assert.ok(S.cancelMemberWrite(id2).success); S._mwNotifyRun_(); assert.strictEqual(sent.length, 2, '취소하면 알리지 않음');
  const base = { 연도: 2026, 월: 0, 상태: '보냄', 문서종류: '연말평가' };
  add({ ...base, 요청ID: 'OLD1', 회원ID: 'M0001', 요청직원ID: 'EMP1', 보낸일시: kst(Date.now() - 2 * 864e5) });
  S._mwNotifyRun_(); assert.strictEqual(sent.length, 2, '이틀 지난 것은 알리지 않음'); assert.ok(find('OLD1')['알림일시'], '그래도 알림일시는 채움');
  msh.appendRow(['M0005', '무담당', '등록', '정원회원', '', '지원1팀']);
  add({ ...base, 요청ID: 'NOOWN', 회원ID: 'M0005', 요청직원ID: 'EMP9', 보낸일시: kst(Date.now() - 1000) });
  S._mwNotifyRun_(); assert.strictEqual(sent.length, 3); assert.strictEqual(sent[2][0], 'EMP9', '담당자 없으면 요청 직원'); assert.ok(sent[2][1].includes('2026년 연말평가'));
  add({ ...base, 요청ID: 'T1', 회원ID: 'M0001', 요청직원ID: 'EMP2', 보낸일시: kst(Date.now() - 1000), 문서종류: '중간평가' }); add({ ...base, 요청ID: 'T2', 회원ID: 'M0003', 요청직원ID: 'EMP2', 보낸일시: kst(Date.now() - 1000) });
  S._mwNotifyRun_(); assert.strictEqual(sent.length, 4); assert.strictEqual(sent[3][0], 'EMP1', '같은 담당자는 DM 한 통'); assert.strictEqual(sent[3][1].split('\n').filter(l => / · /.test(l)).length, 2);
  const tried = []; S._botDm_ = id => { tried.push(id); return id === 'EMP2'; };          // 담당자 DM 실패 → 요청 직원에게 한 번 더
  add({ ...base, 요청ID: 'FB', 회원ID: 'M0001', 요청직원ID: 'EMP2', 보낸일시: kst(Date.now() - 1000), 문서종류: '재사정' });
  S._mwNotifyRun_(); assert.strictEqual(tried.join(), 'EMP1,EMP2'); assert.ok(find('FB')['알림일시']);
});
console.log(n + '개 통과');
