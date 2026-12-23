// 서비스기록(직원 85_member_app.js) + 회원 앱(01_auth.js) 두 앱을 같은 가짜 스프레드시트에 올려 처음부터 끝까지 시험한다.
const assert = require('assert'), path = require('path'), os = require('os'), fs = require('fs'); const { makeEnv } = require('./harness');
const SR = process.env.SR_DIR || path.join(__dirname, '..', '..', 'service-record');
const shared = { sheets: {} };
const sr = makeEnv({ 데이터_SS_ID: 'SS1', MEMBER_APP_URL: 'https://example.test/MEM/exec' }, shared), S = sr.ctx;
const ma = makeEnv({ 데이터_SS_ID: 'SS1' }, shared), M = ma.ctx;
sr.load(['00_config.js', '01_lib.js', '82_member_docs.js', '85_member_app.js'], SR); ma.load(['00_config.js', '06_version.js', '01_auth.js', '02_write.js', '03_sign.js', '05_sogam.js', '06_icf_questions.js', '06_icf.js']);
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.stack.split('\n').slice(0, 5).join('\n  ')); process.exitCode = 1; } };
const ss = S.SpreadsheetApp.openById('x');
// ── 바탕 데이터 ──
const mh = ['회원ID', '이름', '이용상태', '이용구분', '담당자', '소속팀']; const msh = ss.insertSheet('회원기초정보'); msh.getRange(1, 1, 1, mh.length).setValues([mh]);
msh.appendRow(['M0001', '홍길동', '등록', '정원회원', 'EMP1', '지원1팀']); msh.appendRow(['M0002', '김철수', '등록', '정원회원', 'EMP2', '지원2팀']);
S._srRoleFor_ = () => null;          // 조직설정 기준 판정(31_org_approval.js)은 시험에서 끈다 — 옛 직급 규칙으로
S._memberSheet_ = () => msh; S._getEmployeeById_ = id => ({ EMP1: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀' } }[id] || null);
S.getRankSystem = () => [{ 직급코드: 'R1', 직급명: '사회사업가', 위계순위: 1 }, { 직급코드: 'R9', 직급명: '팀장', 위계순위: 5 }];
let me = { superAdmin: false, employee: { 직원ID: 'EMP1', 이름: '김담당', 팀: '지원1팀', 직급코드: 'R1' } }; S._requireStaff_ = () => me;
const FID = 'A'.repeat(30), PDF = Buffer.from('%PDF-1.4 시험용 PDF 내용');
M.__files = { [FID]: PDF };
const url = id => 'https://drive.google.com/file/d/' + id + '/view';
const mk = (name, head, rows) => { const sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]); rows.forEach(r => sh.appendRow(r)); return sh; };
mk('재사정', ['일지ID', '회원ID', '회원명', '결재상태', 'PDF_URL', '재사정일', '회원서명'], [
  ['RA-1', 'M0001', '홍길동', '결재완료', url(FID), '2026-03-02', 'data:image/png;base64,' + 'A'.repeat(500)],
  ['RA-2', 'M0001', '홍길동', '결재대기(김팀장)', '', '2026-09-01', ''], ['RA-3', 'M0001', '홍길동', '작성', '', '2026-10-01', ''], ['RA-4', 'M0001', '홍길동', '반려', '', '2026-10-05', ''],
  ['RA-5', 'M0002', '김철수', '결재완료', url(FID), '2026-04-01', '']]);
mk('월별기록', ['일지ID', '회원ID', '회원명', '결재상태', 'PDF_URL', '기록일', '기록연도', '기록월'], [['MR-1', 'M0001', '홍길동', '완료', url(FID), '2026-11-20', '2026', '11'], ['MR-2', 'M0002', '김철수', '완료', url(FID), '2026-11-21', '2026', '11']]);
mk('중간평가', ['일지ID', '회원ID', '회원명', '결재상태', 'PDF_URL', '평가일'], [['ME-1', 'M0001', '홍길동', '완료', '', '2026-07-10']]);
mk('연말평가', ['일지ID', '회원ID', '회원명', '결재상태', 'PDF_URL', '평가일'], []);
const T = { token: '', session: '', code: '' };

ok('직원: 앱 사용 시작 → 연결 코드', () => {
  assert.ok(/먼저/.test(S.issueMemberAppCode('M0001').message), '시작 전엔 코드를 못 만든다');
  assert.strictEqual(S.startMemberApp('M0001').success, true);
  const r = S.issueMemberAppCode('M0001'); assert.strictEqual(r.success, true); assert.ok(/^\d{6}$/.test(r.코드)); assert.strictEqual(r.유효분, 15); T.code = r.코드;
  const st = S.getMemberAppStatus('M0001'); assert.strictEqual(st.사용, true); assert.strictEqual(st.코드.코드, T.code); assert.strictEqual(st.기기.연결됨, false); assert.strictEqual(st.앱주소, 'https://example.test/MEM/exec');
  const again = S.issueMemberAppCode('M0001'); assert.notStrictEqual(again.코드, T.code); const old = T.code; T.code = again.코드;
  assert.ok(/맞지 않/.test(M.memPair(old, '1234').message), '새 코드를 만들면 이전 코드는 닫힌다');
});
ok('회원: 연결 — 틀린 코드·잘못된 비밀번호 모양은 거부, 맞으면 열쇠와 세션', () => {
  assert.ok(/6자리/.test(M.memPair('123', '1234').message)); assert.ok(/4자리/.test(M.memPair(T.code, '12').message)); assert.ok(/맞지 않/.test(M.memPair('000000', '1234').message));
  const r = M.memPair(T.code, '4321'); assert.strictEqual(r.success, true, r.message); assert.ok(r.token.length === 64 && r.session.length === 40); assert.strictEqual(r.이름, '홍길동'); T.token = r.token; T.session = r.session;
  assert.ok(/맞지 않/.test(M.memPair(T.code, '4321').message), '코드는 한 번만');
  const devs = S._rows_(S._maDev_()); assert.strictEqual(devs.length, 1); assert.ok(!JSON.stringify(devs).includes(T.token), '열쇠 원본은 시트에 없다(지문만)'); assert.ok(!JSON.stringify(devs).includes('4321'), '비밀번호 원본도 없다');
});
ok('일지 보기 없음(2026-12-09) — 다 쓰고 서명한 문서는 앱에서 열 수 없다', () => {
  assert.strictEqual(typeof M.memDocs, 'undefined'); assert.strictEqual(typeof M.memPdf, 'undefined');
  ['memDocs', 'memPdf'].forEach(f => assert.throws(() => M.rpc(f, [T.session]), /허용/));
  const h = M.memHome(T.session); assert.strictEqual(h.success, true, h.message);
  assert.strictEqual(h.문서, undefined); assert.strictEqual(h.문서수, undefined);
  ['RA-1', 'RA-2', 'MR-1', 'ME-1', 'PDF_URL'].forEach(x => assert.ok(!JSON.stringify(h).includes(x), x + ' 는 첫 화면에 안 내려간다'));
  const logs = S._rows_(S._maLog_()).map(r => r['동작']); assert.ok(logs.includes('연결'));
});
ok('로그인 — 비밀번호 5번 틀리면 잠김, 직원이 풀면 다시 로그인', () => {
  assert.strictEqual(M.memLogin(T.token, '4321').success, true);
  let r; for (let i = 1; i <= 4; i++) { r = M.memLogin(T.token, '0000'); assert.strictEqual(r.success, false); assert.strictEqual(r.남은횟수, 5 - i); }
  r = M.memLogin(T.token, '0000'); assert.strictEqual(r.잠김, true);
  assert.strictEqual(M.memLogin(T.token, '4321').잠김, true, '잠긴 뒤에는 맞는 비밀번호도 안 된다');
  assert.strictEqual(S.getMemberAppStatus('M0001').기기.잠김, true);
  assert.strictEqual(S.unlockMemberApp('M0001').success, true);
  r = M.memLogin(T.token, '4321'); assert.strictEqual(r.success, true); T.session = r.session;
  assert.strictEqual(S._rows_(S._maDev_())[0]['실패횟수'], 0);
});
ok('세션 — 3분 가만히 있으면 닫힘', () => {
  const key = Object.keys(M.CacheService.getScriptCache ? {} : {}); // (캐시는 하네스 안)
  const c = M.CacheService.getScriptCache(), raw = JSON.parse(c.get('mses:' + T.session)); raw.t = Date.now() - 181000; c.put('mses:' + T.session, JSON.stringify(raw), 100);
  assert.ok(/다시 눌러/.test(M.memHome(T.session).message)); const r = M.memLogin(T.token, '4321'); assert.strictEqual(r.success, true); T.session = r.session; assert.strictEqual(M.memHome(T.session).success, true);
});
ok('직원이 연결을 끊으면 열려 있던 세션도 바로 막힌다', () => {
  assert.strictEqual(S.revokeMemberApp('M0001', '폰 분실').success, true);
  const d = M.memHome(T.session); assert.strictEqual(d.success, false); assert.strictEqual(d.끊김, true);
  const l = M.memLogin(T.token, '4321'); assert.strictEqual(l.끊김, true);
  assert.strictEqual(S.getMemberAppStatus('M0001').기기.연결됨, false); assert.ok(/연결된 폰이 없/.test(S.revokeMemberApp('M0001').message));
});
ok('새로 연결하면 이전 폰은 끊김(회원당 1대), 사용 중지하면 로그인 불가', () => {
  const r1 = M.memPair(S.issueMemberAppCode('M0001').코드, '1111'); assert.strictEqual(r1.success, true);
  const r2 = M.memPair(S.issueMemberAppCode('M0001').코드, '2222'); assert.strictEqual(r2.success, true);
  assert.strictEqual(M.memLogin(r1.token, '1111').끊김, true, '이전 폰'); assert.strictEqual(M.memLogin(r2.token, '2222').success, true);
  assert.strictEqual(S._rows_(S._maDev_()).filter(x => x['활성'] === 'Y' && x['회원ID'] === 'M0001').length, 1);
  assert.strictEqual(S.stopMemberApp('M0001', '이용 중단').success, true);
  assert.strictEqual(M.memLogin(r2.token, '2222').중지, true); assert.strictEqual(M.memHome(r2.session).중지, true);
  assert.ok(/먼저/.test(S.issueMemberAppCode('M0001').message), '중지 상태에서는 코드를 만들 수 없다');
  assert.strictEqual(S.startMemberApp('M0001').success, true); assert.strictEqual(S.issueMemberAppCode('M0001').success, true, '다시 시작하면 새 코드를 만들 수 있다');
});
ok('권한 — 담당자가 아닌 직원은 관리할 수 없다', () => {
  const keep = me; me = { superAdmin: false, employee: { 직원ID: 'EMP9', 이름: '다른', 팀: '지원2팀', 직급코드: 'R1' } };
  ['getMemberAppStatus', 'startMemberApp', 'issueMemberAppCode', 'unlockMemberApp'].forEach(f => assert.ok(/담당자/.test(S[f]('M0001').message), f));
  assert.ok(/담당자/.test(S.revokeMemberApp('M0001').message)); assert.ok(/담당자/.test(S.stopMemberApp('M0001').message)); me = keep;
  assert.ok(/찾을 수 없/.test(S.getMemberAppStatus('M9999').message));
});
ok('기록에 이름이 없고, 코드는 앞의 0 이 살아 있다', () => {
  const all = JSON.stringify(S._rows_(S._maLog_()).concat(S._rows_(S._maDev_()), S._rows_(S._maCode_()))); assert.ok(!/홍길동|김철수/.test(all), '이름이 시트 기록에 없다');
  const sh = S._maCode_(); const row = sh.getLastRow(); sh.getRange(row, 3).setNumberFormat('@').setValue('000123'); assert.strictEqual(M._code6_(12300), '012300'); assert.strictEqual(M._code6_('123'), '000123');
});
ok('로그인 없이 부를 수 있는 함수는 값을 돌려주지 않고, 모르는 열쇠를 많이 보내도 연결된 회원의 로그인은 막히지 않는다', () => {
  require('vm').runInContext(fs.readFileSync(path.join(__dirname, '..', '04_setup.js'), 'utf8'), M); M.ScriptApp.getService = () => ({ getUrl: () => 'x' });
  assert.strictEqual(M.설정_점검(), undefined); assert.strictEqual(M.설정_초기화(), undefined);
  const live = M.memPair(S.issueMemberAppCode('M0001').코드, '3333'); assert.strictEqual(live.success, true, live.message);
  const bad = 'z'.repeat(64); let blocked = false; for (let i = 0; i < 305; i++) { try { assert.strictEqual(M.memLogin(bad, '0000').끊김, true); } catch (e) { assert.ok(/너무 많/.test(e.message), e.message); blocked = true; break; } }
  assert.ok(blocked, '모르는 열쇠는 제한된다'); assert.strictEqual(M.memLogin(live.token, '3333').success, true, '연결된 회원은 계속 로그인');
  const D = require('vm').runInContext('Date', M), real = D.now; D.now = () => real() + 601000; try { assert.strictEqual(M.memLogin(bad, '0000').끊김, true, '다음 시간 칸에는 풀린다'); } finally { D.now = real; }
});
ok('rpc 허용목록 — 회원 앱은 5개만, 서비스기록은 직원 관리 함수 6개가 목록에 있다', () => {
  ['_sess_', 'memPairX', 'doGet', '설정_점검', '_appRow_'].forEach(f => assert.throws(() => M.rpc(f, []), /허용되지/, f)); assert.strictEqual(M.rpc('memLogout', ['x']).success, true);
  const auth = fs.readFileSync(path.join(SR, '51_auth.js'), 'utf8'), list = eval(auth.match(/var _RPC_ALLOW_LIST_ = (\[[\s\S]*?\n\]);/)[1]), allow = new Set(list);
  ['getMemberAppStatus', 'startMemberApp', 'stopMemberApp', 'issueMemberAppCode', 'unlockMemberApp', 'revokeMemberApp'].forEach(f => assert.ok(allow.has(f), f + ' 가 허용목록에 없음'));
  const html = fs.readFileSync(path.join(SR, 'index.html'), 'utf8'); const used = new Set([...html.matchAll(/run\('([A-Za-z]\w*)'/g)].map(m => m[1])); const server = fs.readFileSync(path.join(SR, '85_member_app.js'), 'utf8');
  const defined = new Set([...server.matchAll(/^function ([A-Za-z]\w*)\(/gm)].map(m => m[1])); const missing = [...used].filter(x => defined.has(x) && !allow.has(x)); assert.deepStrictEqual(JSON.stringify(missing), '[]', '화면이 부르는데 허용목록에 없음: ' + missing.join());
});
console.log(n + '개 통과');
