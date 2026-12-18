// 서비스기록(직원) + 서류 제출 앱(가족) 두 앱을 같은 가짜 스프레드시트에 올려 처음부터 끝까지 시험한다.
const assert = require('assert'), path = require('path'), os = require('os'); const { makeEnv } = require('./harness');
const SR = process.env.SR_DIR || path.join(os.homedir(), 'service-record');
const shared = { sheets: {} };
const sr = makeEnv({ 데이터_SS_ID: 'SS1', SUBMIT_URL: 'https://script.google.com/macros/s/ABC/exec' }, shared), S = sr.ctx;
const pub = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), P = pub.ctx;
sr.load(['00_config.js', '01_lib.js', '82_member_docs.js', '84_member_submit.js'], SR); pub.load(['00_config.js', '02_forms.js', '03_logo.js', '05_pdf.js', '01_submit.js']);
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.stack.split('\n').slice(0, 4).join('\n  ')); process.exitCode = 1; } };
// 직원 쪽 바탕 데이터: 회원기초정보 + 직원
const mh = ['회원ID', '이름', '이용상태', '이용구분', '담당자', '소속팀', '이용시작일', '연락처', '긴급연락처', '수급자격'];
const msh = sr.ctx.SpreadsheetApp.openById('x').insertSheet('회원기초정보'); msh.getRange(1, 1, 1, mh.length).setValues([mh]);
msh.appendRow(['M0001', '홍길동', '등록', '정원회원', 'EMP1', '지원1팀', '2025-03-04', '010-1111-2222', '어머니 010-3333-4444', '']);
msh.appendRow(['M0002', '김철수', '등록', '정원회원', 'EMP2', '지원2팀', '2026-01-10', '', '', '']);
S._memberSheet_ = () => msh;
S._getEmployees_ = () => [{ 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀', 직급코드: 'R1', 위계순위: 1 }];
S._getEmployeeById_ = id => ({ EMP1: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀' } }[id] || null);
S.getRankSystem = () => [{ 직급코드: 'R1', 직급명: '사회사업가', 위계순위: 1 }, { 직급코드: 'R9', 직급명: '팀장', 위계순위: 5 }];
S._isActive_ = st => ['', '등록', '이용중'].includes(String(st == null ? '' : st).trim()); S._indSheet_ = () => null; S.getFeatures = () => ({});
let me = { superAdmin: false, employee: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀', 직급코드: 'R1' } };
S._requireStaff_ = () => me;
const SIG = 'data:image/png;base64,' + 'B'.repeat(300);
let reqId = '';
ok('요청 만들기(문자·보호자)', () => {
  const r = S.createDocRequest('M0001', '가족협약서', { 받는방식: '문자', 연락처: '010-3333-4444' });
  assert.strictEqual(r.success, true, r.message); assert.ok(/^https:\/\/script\.google\.com\/macros\/s\/ABC\/exec\?t=[a-z][a-z0-9]{11}$/.test(r.링크)); reqId = r.요청ID;
  const again = S.createDocRequest('M0001', '가족협약서', { 받는방식: '패드', 연락처: '' }); assert.strictEqual(again.새로만듦, false); assert.strictEqual(again.요청ID, reqId, '같은 요청을 고친다');
  assert.strictEqual(P.subOpen(reqId).상태, '열림'); assert.strictEqual(P.subOpen(reqId).회원명, '홍길동');
});
ok('권한 없는 직원은 못 만든다', () => {
  const keep = me; me = { superAdmin: false, employee: { 직원ID: 'EMP9', 이름: '다른', 팀: '지원2팀', 직급코드: 'R1' } };
  assert.ok(/담당자/.test(S.createDocRequest('M0001', '개인정보동의서', {}).message)); assert.ok(/담당자/.test(S.cancelDocRequest(reqId).message)); me = keep;
});
ok('서류 현황에 대기 요청이 보임', () => {
  const d = S.getMemberDocStatus(new Date().getFullYear()), row = d.rows.filter(r => r.이름 === '홍길동')[0], c = row.서류['가족협약서'];
  assert.ok(d.제출주소설정); assert.strictEqual(c.수령일, ''); assert.strictEqual(c.요청.상태, '대기'); assert.strictEqual(c.요청.받는방식, '패드'); assert.ok(c.요청.링크); assert.ok(row.미수령.includes('가족협약서'));
  const keep = me; me = { superAdmin: false, employee: { 직원ID: 'EMP9', 이름: '다른', 팀: '지원2팀', 직급코드: 'R1' } };
  const c2 = S.getMemberDocStatus(new Date().getFullYear()).rows.filter(r => r.이름 === '홍길동')[0].서류['가족협약서']; me = keep;
  assert.ok(!('링크' in c2.요청) && !('연락처' in c2.요청), '권한 없는 직원에게는 링크·연락처 숨김');
});
ok('가족이 제출 → 서류 현황이 받음(전자)', () => {
  const r = P.subSubmit(reqId, { 동의: true, 보호자성명: '홍어머니', 관계: '모' }, SIG); assert.strictEqual(r.success, true, r.message);
  const row = S.getMemberDocStatus(new Date().getFullYear()).rows.filter(r => r.이름 === '홍길동')[0], c = row.서류['가족협약서'];
  assert.strictEqual(c.방식, '전자'); assert.ok(/^\d{4}-\d\d-\d\d$/.test(c.수령일)); assert.ok(!row.미수령.includes('가족협약서')); assert.strictEqual(c.요청.상태, '제출'); assert.ok(c.요청.PDF주소.startsWith('https://drive/'));
  assert.ok(/이미 전자로/.test(S.createDocRequest('M0001', '가족협약서', {}).message)); assert.ok(/제출/.test(S.cancelDocRequest(reqId).message));
  const sub = S.getDocSubmission(reqId); assert.strictEqual(sub.답.보호자성명, '홍어머니');
});
ok('종이 체크가 있으면 종이가 우선', () => {
  const Y = new Date().getFullYear(); S.nextSeq_ = () => 'MDC-1';
  S._append_(S._mdocSheet_(), { 기록ID: 'MDC-9', 회원ID: 'M0001', 연도: Y, 서류: '가족협약서', 수령일: '2026-01-02', 방식: '종이' });
  const c = S.getMemberDocStatus(Y).rows.filter(r => r.이름 === '홍길동')[0].서류['가족협약서']; assert.strictEqual(c.방식, '종이'); assert.strictEqual(c.수령일, '2026-01-02');
  const sh = S._mdocSheet_(); sh.getRange(sh.getLastRow(), 1, 1, 10).setValues([['', '', '', '', '', '', '', '', '', '']]);          // 종이 줄을 비워 되돌린다
});
ok('재등록: 표시 정보·취소·새 링크', () => {
  const r = S.createDocRequest('M0001', '재등록신청서', { 받는방식: '패드', 받는사람: '회원' }); assert.strictEqual(r.success, true, r.message);
  const o = P.subOpen(r.요청ID); assert.strictEqual(o.표시.소속부서, '지원1팀'); assert.strictEqual(o.표시.월별만남직원, '김담당'); assert.ok(/^2025\.03\.04 ~ 현재 \(\d+년 \d+개월\)$/.test(o.표시.활동기간), o.표시.활동기간);
  const n2 = S.createDocRequest('M0001', '재등록신청서', { 새링크: true }); assert.strictEqual(n2.새로만듦, true); assert.notStrictEqual(n2.요청ID, r.요청ID); assert.strictEqual(P.subOpen(r.요청ID).상태, '취소', '옛 링크는 닫힘');
  assert.strictEqual(S.cancelDocRequest(n2.요청ID, '시험').success, true); assert.strictEqual(P.subOpen(n2.요청ID).상태, '취소');
  const st = S.getMemberDocStatus(new Date().getFullYear()).rows.filter(r => r.이름 === '홍길동')[0].서류['재등록신청서']; assert.ok(['취소'].includes(st.요청.상태));
});
ok('주소 미설정·잘못된 서류', () => {
  assert.ok(/전자로 받는/.test(S.createDocRequest('M0001', '의뢰서', {}).message)); const keep = sr.props.SUBMIT_URL; delete sr.props.SUBMIT_URL;
  assert.ok(/SUBMIT_URL/.test(S.createDocRequest('M0001', '개인정보동의서', {}).message)); sr.props.SUBMIT_URL = keep;
});
ok('문자 발송 목록·예약 표시', () => {
  const Y = new Date().getFullYear(), emp0 = me.employee; me = { superAdmin: true, employee: emp0 };
  assert.strictEqual(S._dreqPhone_('010-3333-4444'), '01033334444'); assert.strictEqual(S._dreqPhone_('+82 10 3333 4444'), '01033334444'); assert.strictEqual(S._dreqPhone_('02-123-4567'), ''); assert.strictEqual(S._dreqPhone_('어머니 010 3333 4444'), '01033334444'); assert.strictEqual(S._dreqPhone_(''), '');
  const a = S.createDocRequest('M0001', '개인정보동의서', { 받는방식: '문자', 받는사람: '회원', 연락처: '010-1111-2222', 발송일: '2027-02-01' }); assert.strictEqual(a.success, true, a.message);
  const exp = Number(S._dreqRows_().filter(r => r['요청ID'] === a.요청ID)[0]['만료일시']); assert.strictEqual(S.Utilities.formatDate(new Date(exp), 'Asia/Seoul', 'yyyy-MM-dd'), '2027-02-15', '발송일부터 14일(그날 끝까지)');
  assert.ok(P.subOpen(a.요청ID).상태 === '열림');
  const b = S.createDocRequest('M0001', '재등록신청서', { 받는방식: '문자', 받는사람: '회원', 연락처: '집 02-123' }); assert.strictEqual(b.success, true, b.message);
  const L = S.getDocSmsList(Y); assert.strictEqual(L.success, true); const rows = L.목록;
  const ra = rows.filter(r => r.요청ID === a.요청ID)[0], rb = rows.filter(r => r.요청ID === b.요청ID)[0];
  assert.strictEqual(ra.호칭, '홍길동'); assert.strictEqual(ra.번호, '01011112222'); assert.strictEqual(ra.문제, ''); assert.ok(ra.링크.endsWith(a.요청ID)); assert.strictEqual(ra.만료일, '2027-02-15'); assert.strictEqual(rb.번호, ''); assert.ok(/형식/.test(rb.문제));
  const keep = me; me = { superAdmin: false, employee: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀', 직급코드: 'R1' } }; assert.ok(/관리자/.test(S.getDocSmsList(Y).message), '일반 담당자는 못 부름'); me = keep;
  const m = S.markDocSmsReserved([a.요청ID], '2027-02-01 16:00'); assert.strictEqual(m.표시, 1);
  assert.strictEqual(S.getDocSmsList(Y).목록.filter(r => r.요청ID === a.요청ID)[0].문자상태, '예약됨');
  const again = S.createDocRequest('M0001', '개인정보동의서', { 받는방식: '문자', 받는사람: '회원', 연락처: '010-1111-2222' }); assert.strictEqual(again.요청ID, a.요청ID);
  assert.strictEqual(S.getDocSmsList(Y).목록.filter(r => r.요청ID === a.요청ID)[0].문자상태, '예약됨', '그대로 저장하면 예약됨 유지'); assert.strictEqual(S.getDocSmsList(Y).목록.filter(r => r.요청ID === a.요청ID)[0].만료일, '2027-02-15', '발송일 없이 저장해도 기한 유지');
  S.createDocRequest('M0001', '개인정보동의서', { 받는방식: '문자', 받는사람: '회원', 연락처: '010-9999-8888' });
  assert.strictEqual(S.getDocSmsList(Y).목록.filter(r => r.요청ID === a.요청ID)[0].문자상태, '발송 전', '번호를 바꾸면 예약 표시가 풀림');
  const st = S.getMemberDocStatus(Y); assert.ok(st.문자파일권한 === true); assert.ok(/2027-02-01/.test(st.문자예약일시)); me = { superAdmin: false, employee: emp0 };
});
ok('새 열쇠 모양·중복 없음', () => {
  const seen = {}; for (let i = 0; i < 2000; i++) { const id = S._dreqNewId_(seen); assert.ok(/^[a-z][a-z0-9]{11}$/.test(id), id); assert.ok(!seen[id]); seen[id] = 1; }
  const keepMe = me; me = { superAdmin: true, employee: keepMe.employee };
  const L = S.getDocSmsList(new Date().getFullYear()); me = keepMe; assert.strictEqual(L.링크앞부분, 'https://script.google.com/macros/s/ABC/exec?t='); assert.ok(L.목록.every(r => /^[a-z][a-z0-9]{11}$/.test(r.요청ID)));
});
ok('화면이 부르는 서버 함수가 서비스기록 rpc 허용목록에 다 있다', () => {
  const fs = require('fs'), auth = fs.readFileSync(path.join(SR, '51_auth.js'), 'utf8'), html = fs.readFileSync(path.join(SR, 'index.html'), 'utf8');
  const list = eval(auth.match(/var _RPC_ALLOW_LIST_ = (\[[\s\S]*?\n\]);/)[1]), allow = new Set(list);
  const server = ['82_member_docs.js', '84_member_submit.js'].map(f => fs.readFileSync(path.join(SR, f), 'utf8')).join('\n'), defined = new Set([...server.matchAll(/^function ([A-Za-z]\w*)\(/gm)].map(m => m[1]));
  const used = new Set([...html.matchAll(/run\('([A-Za-z]\w*)'/g)].map(m => m[1]).filter(n => defined.has(n)));
  assert.ok(used.size >= 6, [...used].join()); const missing = [...used].filter(n => !allow.has(n)); assert.deepStrictEqual(missing, [], '허용목록에 없음: ' + missing.join());
});
ok('일괄 요청 만들기', () => {
  const emp0 = me.employee; me = { superAdmin: true, employee: emp0 }; const T = ['가족협약서', '개인정보동의서', '재등록신청서'];
  assert.strictEqual(S._dreqFindPhone_('어머니 010-3333-4444 / 아버지 02-123-4567'), '01033334444'); assert.strictEqual(S._dreqFindPhone_('집 02-123-4567'), ''); assert.strictEqual(S._dreqFindPhone_('아버지 02-123-4567, 010 5555 6666'), '01055556666');
  const dry = S.createDocRequestsBulk(2031, T, { 발송일: '2027-02-01', dry: true }); assert.strictEqual(dry.success, true, dry.message); assert.strictEqual(dry.만든수, 0);
  T.forEach(t => { const x = dry.결과[t]; assert.strictEqual(x.만듦, 2, t); assert.strictEqual(x.번호있음, 1, t); assert.strictEqual(x.번호없음, 1, t); });
  const r = S.createDocRequestsBulk(2031, T, { 발송일: '2027-02-01' }); assert.strictEqual(r.만든수, 6);
  const again = S.createDocRequestsBulk(2031, T, { 발송일: '2027-02-01' }); assert.strictEqual(again.만든수, 0); T.forEach(t => assert.strictEqual(again.결과[t].이미요청, 2));
  const L = S.getDocSmsList(2031); assert.strictEqual(L.목록.length, 6); const ok2 = L.목록.filter(x => x.번호); assert.strictEqual(ok2.length, 3); assert.ok(ok2.every(x => x.회원명 === '홍길동'));
  const fam = L.목록.filter(x => x.서류 === '가족협약서' && x.회원명 === '홍길동')[0]; assert.strictEqual(fam.호칭, '홍길동 회원 보호자'); assert.strictEqual(fam.번호, '01033334444'); assert.strictEqual(fam.만료일, '2027-02-15');
  assert.strictEqual(L.목록.filter(x => x.서류 === '개인정보동의서' && x.회원명 === '홍길동')[0].번호, '01011112222');
  const o = P.subOpen(fam.요청ID); assert.strictEqual(o.상태, '열림'); assert.strictEqual(o.회원명, '홍길동');
  const bad = L.목록.filter(x => x.회원명 === '김철수'); assert.ok(bad.length === 3 && bad.every(x => /번호 없음/.test(x.문제)));
  const raw = S._dreqRows_().filter(x => String(x['연도']) === '2031')[0]; assert.strictEqual(typeof raw['요청ID'], 'string');
  // 1년 미만 재등록 제외, 이미 받은 서류 제외
  const d2 = S.createDocRequestsBulk(2032, ['재등록신청서'], { 발송일: '2026-06-01', dry: true }); assert.strictEqual(d2.결과['재등록신청서'].만듦, 1); assert.strictEqual(d2.결과['재등록신청서'].해당없음, 1);
  const d3 = S.createDocRequestsBulk(2032, ['재등록신청서'], { 발송일: '2026-06-01', dry: true, 재등록1년이상: false }); assert.strictEqual(d3.결과['재등록신청서'].만듦, 2);
  S._append_(S._mdocSheet_(), { 기록ID: 'MDC-X1', 회원ID: 'M0001', 연도: 2033, 서류: '가족협약서', 수령일: '2033-01-02', 방식: '종이' });
  const d4 = S.createDocRequestsBulk(2033, ['가족협약서'], { dry: true }); assert.strictEqual(d4.결과['가족협약서'].이미받음, 1); assert.strictEqual(d4.결과['가족협약서'].만듦, 1);
  me = { superAdmin: false, employee: emp0 }; assert.ok(/관리자/.test(S.createDocRequestsBulk(2031, T, {}).message), '일반 담당자는 못 함');
  assert.ok(/하나 이상/.test((me = { superAdmin: true, employee: emp0 }, S.createDocRequestsBulk(2031, [], {}).message))); me = { superAdmin: false, employee: emp0 };
});
ok('제출 무효 처리 후 다시 받기', () => {
  const emp0 = me.employee, Y = new Date().getFullYear(); me = { superAdmin: true, employee: emp0 };
  const r = S.createDocRequest('M0001', '개인정보동의서', { 연도: 2041, 받는방식: '패드', 받는사람: '회원' }); assert.strictEqual(r.success, true, r.message);
  assert.strictEqual(P.subSubmit(r.요청ID, { 생년월일: '1980-05-17', 수집이용: '예', 제3자제공: '예' }, SIG).success, true);
  assert.ok(/이미 전자로/.test(S.createDocRequest('M0001', '개인정보동의서', { 연도: 2041 }).message));
  assert.ok(/사유/.test(S.voidDocSubmission(r.요청ID, ' ').message));
  me = { superAdmin: false, employee: emp0 }; assert.ok(/관리자/.test(S.voidDocSubmission(r.요청ID, '시험').message), '일반 담당자는 못 함'); me = { superAdmin: true, employee: emp0 };
  assert.strictEqual(S.voidDocSubmission(r.요청ID, '서명 시험을 다시 하려고').success, true);
  assert.ok(/제출된 요청이 아닙니다/.test(S.voidDocSubmission(r.요청ID, 'x').message));
  assert.strictEqual(P.subOpen(r.요청ID).상태, '취소', '옛 링크는 닫힘');
  const st = S.getMemberDocStatus(2041).rows.filter(x => x.이름 === '홍길동')[0].서류['개인정보동의서']; assert.strictEqual(st.수령일, '', '다시 미수령'); assert.strictEqual(st.요청.상태, '취소');
  const again = S.createDocRequest('M0001', '개인정보동의서', { 연도: 2041, 받는방식: '패드', 받는사람: '회원' }); assert.strictEqual(again.success, true, again.message); assert.notStrictEqual(again.요청ID, r.요청ID);
  const raw = S._dreqRows_().filter(x => x['요청ID'] === r.요청ID)[0]; assert.ok(/제출 무효: 서명 시험을 다시 하려고/.test(raw['처리메모'])); assert.ok(String(raw['PDF파일ID']), 'PDF 는 보관');
  me = { superAdmin: false, employee: emp0 };
});
ok('활동기간 계산', () => { assert.strictEqual(S._dreqPeriod_('2025-03-04', '2026-11-25'), '2025.03.04 ~ 현재 (1년 8개월)'); assert.strictEqual(S._dreqPeriod_('2026-11-20', '2026-11-25'), '2026.11.20 ~ 현재 (0개월)'); assert.strictEqual(S._dreqPeriod_('', '2026-11-25'), ''); });
console.log(n + '개 통과');
