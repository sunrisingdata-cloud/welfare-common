// node tools/update.test.cjs — 앱 안 업데이트 시험: 서명·목록 검사·배포 계정·기관 추가 파일·적용/되돌리기 순서·구조 업데이트 대기·허용 목록·지문
const fs = require('fs'), vm = require('vm'), path = require('path'), os = require('os'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const { build } = require('./build_manifest.cjs');
const props = {};
const signed = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
const state = { active: 'boss@x.org', deployer: 'boss@x.org', url: 'https://script.google.com/macros/s/DEP1/exec', admin: true, remote: {}, calls: [], curFiles: null };
const ctx = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (a, t) => signed(crypto.createHash('sha256').update(typeof t === 'string' ? Buffer.from(t, 'utf8') : Buffer.from(t.map((b) => b & 255))).digest()),
    base64Decode: (s) => signed(Buffer.from(s, 'base64')),
  },
  Session: { getActiveUser: () => ({ getEmail: () => state.active }), getEffectiveUser: () => ({ getEmail: () => state.deployer }) },
  ScriptApp: { getService: () => ({ getUrl: () => state.url }), getScriptId: () => 'SID', getOAuthToken: () => 'tok' },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
  _requireSuperAdmin_: () => { if (!state.admin) throw new Error('최고관리자만'); },
  _ss_: () => ({}), console: { log() {}, warn() {}, error() {} },
};
vm.createContext(ctx);
['00_config.js', '06_version.js', '07_update.js', '08_migrate.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx));
let fail = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { fail++; console.log('FAIL', m, x, '!=', y); } };
const throws = (fn, re, m) => { try { fn(); fail++; console.log('FAIL(안 던짐)', m); } catch (e) { if (!re.test(String(e.message))) { fail++; console.log('FAIL(문구)', m, e.message); } } };

// 시험용 임시 열쇠(메모리에서만)
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent: 65537 });
const N = Buffer.from(publicKey.export({ format: 'jwk' }).n, 'base64url').toString('hex');
const sign = (txt) => crypto.sign('sha256', Buffer.from(txt, 'utf8'), privateKey).toString('base64');

// ── 서명 ──
const text = '{"a":1}\n', sig = sign(text);
ctx.UPDATE_PUBKEY_N = N;
eq(ctx._rsaVerify_(text, sig), true, '서명 맞음');
eq(ctx._rsaVerify_(text + ' ', sig), false, '내용 바뀜');
eq(ctx._rsaVerify_(text, Buffer.from(sig, 'base64').subarray(1).toString('base64')), false, '서명 길이 틀림');
eq(ctx._rsaVerify_(text, 'not base64 !!'), false, '서명 깨짐');
ctx.UPDATE_PUBKEY_N = '';
eq(ctx._rsaVerify_(text, sig), false, '공개 열쇠 비면 거절');

// ── build_manifest: 지문 = dist 파일 바이트 ──
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'srdist-'));
const man = build(root, '9.9.9', ['시험'], out);
eq(man.files.every((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(out, f.url))).digest('hex') === f.sha256), true, '지문=dist 바이트');
eq(man.files.some((f) => f.name === 'appsscript') && man.oauthScopes.length >= 10, true, '목록에 appsscript·권한');
eq(/var APP_VERSION = '9\.9\.9';/.test(fs.readFileSync(path.join(out, '06_version.js'), 'utf8')), true, '버전 찍힘');
eq(fs.readdirSync(out).some((n) => /\.pem$|clasprc/.test(n)), false, '비밀 파일 안 들어감');

// ── 목록 검사 ──
const chk = (mut) => { const m = JSON.parse(JSON.stringify(man)); mut(m); return ctx._updCheckManifest_(m); };
eq(chk(() => {}), '', '정상 목록');
eq(!!chk((m) => { m.app = 'sunrising-common-hr'; }), true, '다른 앱');
eq(!!chk((m) => { m.files[5].name = 'bad name'; m.files[5].url = 'bad name.js'; }), true, '나쁜 이름');
eq(!!chk((m) => { m.files = m.files.filter((f) => f.name !== '07_update'); }), true, '필수 파일 없음');
eq(!!chk((m) => { m.files.find((f) => f.name === '51_auth').url = '../hr/51_auth.js'; }), true, '.. 주소');
eq(!!chk((m) => { m.files.find((f) => f.name === '51_auth').url = 'https://evil.example/51_auth.js'; }), true, '다른 호스트');
eq(!!chk((m) => { m.files.push({ name: 'evil', type: 'SERVER_JS', url: 'evil.js', sha256: 'a'.repeat(64) }); }), true, '숫자 접두어 없는 이름');
eq(!!chk((m) => { m.files.push({ name: 'index', type: 'HTML', url: 'index.html', sha256: 'a'.repeat(64) }); }), true, '중복 파일');
eq(!!chk((m) => { m.files[0].sha256 = 'zz'; }), true, '지문 모양 틀림');

// ── 가짜 서버(GitHub raw + Apps Script API) ──
const P = ctx.UPD_ALLOWED_PREFIX;
const sigText = sign(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
const resp = (code, body) => ({ getResponseCode: () => code, getContentText: () => body });
ctx.UrlFetchApp = {
  fetchAll: (reqs) => reqs.map((r) => {
    const n = r.url.slice(P.length);
    if (n === 'manifest.sig') return resp(200, sigText);
    const f = path.join(out, n);
    return fs.existsSync(f) ? resp(200, fs.readFileSync(f, 'utf8')) : resp(404, '');
  }),
  fetch: (url, o) => {
    const p = url.replace('https://script.googleapis.com/v1/projects/SID', ''), call = o.method + ' ' + p;
    state.calls.push(call + (o.method === 'PUT' && p === '/content' ? ' ' + JSON.parse(o.payload).files.length : ''));
    if (call === 'GET /content') return resp(200, JSON.stringify({ files: state.curFiles }));
    if (state.verMap) { const q = /versionNumber=(\d+)/.exec(call); if (q) return state.verMap[q[1]] ? resp(200, JSON.stringify({ files: state.verMap[q[1]] })) : resp(404, ''); }
    if (call.indexOf('GET /content?versionNumber=') === 0) return resp(200, JSON.stringify({ files: state.verFiles || state.curFiles }));
    if (call === 'GET /deployments') return resp(200, JSON.stringify({ deployments: [{ deploymentId: 'DEP1' }] }));
    if (call === 'GET /deployments/DEP1') return resp(200, JSON.stringify({ deploymentConfig: { description: 'd' } }));
    if (call === 'PUT /content') { state.put = JSON.parse(o.payload).files; return resp(200, '{}'); }
    if (call === 'POST /versions') return resp(200, JSON.stringify({ versionNumber: ++state.vn }));
    if (call === 'PUT /deployments/DEP1') { state.depVer = JSON.parse(o.payload).deploymentConfig.versionNumber; return resp(200, '{}'); }
    return resp(500, 'unexpected ' + call);
  },
};
const fresh = (extra) => {
  state.calls = []; state.put = null; state.vn = 6; state.depVer = null; Object.keys(props).forEach((k) => delete props[k]);
  state.active = state.deployer = 'boss@x.org'; state.admin = true; ctx.UPDATE_PUBKEY_N = N;
  const oldScopes = man.oauthScopes.filter((s) => !/script\.deployments/.test(s));
  state.curFiles = man.files.map((f) => ({ name: f.name, type: f.type, source: f.name === '06_version' ? "var APP_VERSION = '" + ctx.APP_VERSION + "';" : f.name === 'appsscript' ? JSON.stringify({ timeZone: 'Asia/Tokyo', oauthScopes: oldScopes, webapp: { access: 'ANYONE', executeAs: 'USER_DEPLOYING' } }) : 'x' }));
  if (extra) state.curFiles.push({ name: extra, type: 'SERVER_JS', source: 'y' });
};

// 상태 보기
fresh(); let st = ctx.getUpdateStatus();
eq([st.current, st.latest, st.newer, st.sigOk, st.isDeployer, st.addedScopes.length, st.extraFiles], [ctx.APP_VERSION, '9.9.9', true, true, true, 1, []], '상태');
fresh(); ctx.UPDATE_PUBKEY_N = ''; st = ctx.getUpdateStatus(); eq([st.keyMissing, st.sigOk, st.sigReason], [true, false, 'nokey'], '열쇠 없음 안내');
fresh(); state.active = ''; st = ctx.getUpdateStatus(); eq([st.canView, !!st.error], [false, true], '이메일 비면 목록도 안 보임');
fresh(); state.admin = false; throws(() => ctx.getUpdateStatus(), /최고관리자/, '최고관리자 아님');

// 거절들
fresh(); ctx.UPDATE_PUBKEY_N = ''; throws(() => ctx.applyUpdate('9.9.9', true), /서명 열쇠가 아직 없습니다/, '열쇠 비면 적용 거절'); eq(state.calls, [], '거절 시 호출 없음');
fresh(); state.active = ''; throws(() => ctx.applyUpdate('9.9.9', true), /배포한 계정/, '이메일 비면 거절');
fresh(); state.active = 'other@x.org'; throws(() => ctx.applyUpdate('9.9.9', true), /배포한 계정/, '배포 계정 아니면 거절');
fresh(); state.active = 'other@x.org'; throws(() => ctx.rollbackUpdate(), /배포한 계정/, '되돌리기도 거절');
fresh(); state.url = 'https://script.google.com/macros/s/DEP1/dev'; throws(() => ctx.applyUpdate('9.9.9', true), /\/exec/, '/dev 주소 거절'); state.url = 'https://script.google.com/macros/s/DEP1/exec';
fresh(); throws(() => ctx.applyUpdate('1.2.3', true), /바뀌었습니다/, '기대 버전 다르면 거절');
fresh(); ctx.UPDATE_PUBKEY_N = Buffer.from(crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ format: 'jwk' }).n, 'base64url').toString('hex');
throws(() => ctx.applyUpdate('9.9.9', true), /서명이 맞지/, '다른 열쇠 서명 거절'); eq(state.calls, [], '서명 거절 시 API 호출 없음');
fresh(); fs.writeFileSync(path.join(out, '51_auth.js'), 'tampered'); throws(() => ctx.applyUpdate('9.9.9', true), /지문/, '파일 바뀜 거절'); build(root, '9.9.9', ['시험'], out);
fresh('77_custom'); throws(() => ctx.applyUpdate('9.9.9', true), /77_custom/, '기관 추가 파일이면 멈춤+이름'); eq(state.calls.some((c) => /POST|PUT/.test(c)), false, '추가 파일 시 쓰기 호출 없음');

// 새 권한은 먼저 묻는다 → 확인 뒤 적용(순서: 적용 직전 버전 → 코드 → 새 버전 → 배포)
fresh(); let r = ctx.applyUpdate('9.9.9', false); eq([r.success, r.needReauthConfirm], [false, true], '새 권한 먼저 물음'); eq(state.calls.some((c) => /POST|PUT/.test(c)), false, '묻는 동안 쓰기 없음');
fresh(); r = ctx.applyUpdate('9.9.9', true);
eq(r, { success: true, version: '9.9.9', needReauth: true }, '적용 성공');
eq(state.calls.filter((c) => /POST|PUT/.test(c)), ['POST /versions', 'PUT /content ' + man.files.length, 'POST /versions', 'PUT /deployments/DEP1'], '적용 순서');
eq([props.PREV_VERSION_NUMBER, state.depVer, props.UPDATE_RUNNING], ['7', 8, undefined], '되돌리기 번호·배포 버전·진행표시 해제');
const putMan = JSON.parse(state.put.find((f) => f.name === 'appsscript').source);
eq([putMan.timeZone, putMan.webapp.access], ['Asia/Tokyo', 'ANYONE'], '기관 시간대·웹앱 설정 살림');

// 되돌리기
state.calls = []; r = ctx.rollbackUpdate();
eq(state.calls[0], 'GET /content?versionNumber=7', '되돌리기: 그 버전 코드 읽기'); eq(state.calls.filter((c) => /POST|PUT/.test(c)).length, 3, '되돌리기 쓰기 3번'); eq(props.PREV_VERSION_NUMBER, undefined, '되돌린 뒤 번호 지움');
throws(() => ctx.rollbackUpdate(), /기록이 없습니다/, '기록 없으면 거절');
fresh(); props.PREV_VERSION_NUMBER = '7'; state.verFiles = state.curFiles.slice(); state.curFiles.push({ name: '99_mine', type: 'SERVER_JS', source: 'y' });
throws(() => ctx.rollbackUpdate(), /이전 버전에 없는 파일.*99_mine/, '되돌리기도 기관 추가 파일이면 멈춤'); eq(state.calls.filter((c) => /POST|PUT/.test(c)).length, 0, '멈출 때 쓰기 없음'); state.verFiles = null;

// 업데이트가 새로 넣은 파일(12_new)은 되돌리기를 막지 않고, 기관이 더한 파일은 막는다
fresh(); props.PREV_VERSION_NUMBER = '7'; { const before = state.curFiles.slice(), after = before.concat({ name: '12_new', type: 'SERVER_JS', source: 'n' });
  state.verMap = { 7: before, 8: after }; state.curFiles = after.slice(); eq(ctx.rollbackUpdate().success, true, '업데이트가 넣은 새 파일이 있어도 되돌림'); eq(state.put.some((f) => f.name === '12_new'), false, '되돌리면 새 파일은 빠짐');
  props.PREV_VERSION_NUMBER = '7'; state.calls = []; state.curFiles = after.concat({ name: '99_mine', type: 'SERVER_JS', source: 'y' }); throws(() => ctx.rollbackUpdate(), /지우지 않았습니다\): 99_mine$/, '기관 파일만 이름을 알림'); eq(state.calls.some((c) => /POST|PUT/.test(c)), false, '그때 쓰기 없음');
  state.verMap = { 7: before }; state.curFiles = after.slice(); throws(() => ctx.rollbackUpdate(), /12_new/, '다음 버전을 못 읽으면 멈춤(안전한 쪽)');
  state.verMap = { 7: before, 8: after.map((f) => (f.name === '06_version' ? { ...f, source: "var APP_VERSION = '0.0.1';" } : f)) }; throws(() => ctx.rollbackUpdate(), /12_new/, '다음 버전이 지금 버전이 아니면 멈춤'); state.verMap = null; }

// 진행 중 표시
fresh(); props.UPDATE_RUNNING = String(Date.now()); throws(() => ctx.applyUpdate('9.9.9', true), /이미 진행/, '진행 중이면 거절');
fresh(); props.UPDATE_RUNNING = String(Date.now() - 11 * 60 * 1000); eq(ctx.applyUpdate('9.9.9', true).success, true, '10분 지난 표시는 무효');

// ── 구조 업데이트 ──
Object.keys(props).forEach((k) => delete props[k]);
eq(ctx._migPending_(), false, '단계 없으면 대기 아님');
ctx.MIGRATIONS.push({ n: 1, title: 't', run: () => { ctx._ran = (ctx._ran || 0) + 1; } });
eq(ctx._migPending_(), true, '단계 생기면 대기'); fresh();
eq(ctx.runUpdateMigrations(), { success: true, applied: 1, now: 1 }, '구조 업데이트 실행'); eq(ctx._migPending_(), false, '실행 뒤 대기 아님');
eq(ctx.runUpdateMigrations().applied, 0, '두 번째는 할 일 없음(멱등)'); ctx.MIGRATIONS.length = 0;

// ── 허용 목록·트리거·설치 ──
const auth = fs.readFileSync(path.join(root, '51_auth.js'), 'utf8');
['getUpdateStatus', 'applyUpdate', 'rollbackUpdate', 'runUpdateMigrations'].forEach((n) => eq(new RegExp("_RPC_ALLOW_LIST_ = \\[[\\s\\S]*'" + n + "'[\\s\\S]*?\\n\\];").test(auth), true, '허용 목록 ' + n));
eq(/_migPending_\(\) && !_RPC_UPD_PASS_\[name\]/.test(auth), true, 'rpc 대기 중 차단');
[['75_insight.js', '동기화_현황대시보드'], ['75_mydash.js', '동기화_내대시보드'], ['76_attend.js', '동기화_회원출근'], ['82_member_docs.js', '서류알림_매일'], ['98_calendar_check.js', '주치의연락알림_연초'], ['98_calendar_check.js', '동기화_미작성일지'], ['98_calendar_check.js', '일지알림_월말'], ['72_annual_auto.js', '자동_애뉴얼리포트'], ['30_approval.js', '_nqRun_']].forEach(([f, fn]) => {
  eq(new RegExp('function ' + fn + '\\(\\) \\{\\r?\\n(  _ownerOnly_\\(arguments\\[0\\]\\);\\r?\\n)?  if \\(_migPending_\\(\\)\\) return;').test(fs.readFileSync(path.join(root, f), 'utf8')), true, '트리거 쉼 ' + fn);
});
eq(/UPD_PROP\.SCHEMA_VERSION, String\(_migTarget_\(\)\)/.test(fs.readFileSync(path.join(root, '02_setup.js'), 'utf8')), true, '설정_시트생성이 구조 버전 기록');
// 앱 파일 이름 규칙: 슬랙 접두어 금지
eq(fs.readdirSync(root).some((n) => /^80_slack_/.test(n)), false, '80_slack_ 파일 없음');

fs.rmSync(out, { recursive: true, force: true });
console.log(fail ? fail + '건 실패' : '전부 통과');
process.exit(fail ? 1 : 0);
