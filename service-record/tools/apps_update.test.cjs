// node tools/apps_update.test.cjs — 함께 쓰는 앱 업데이트(09_update_apps.js) 시험: 사본 찾기·다른 앱 제외·서명·고친/더한 파일·적용·실패 때 복구·되돌리기.
//   구글(드라이브·Apps Script API)과 GitHub 는 가짜. 목록은 저장소의 세 앱 코드로 실제로 만든다(임시 폴더).
const fs = require('fs'), vm = require('vm'), path = require('path'), os = require('os'), crypto = require('crypto');
const root = path.join(__dirname, '..'), T = require('./apps_manifest.cjs');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent: 65537 });
const N = Buffer.from(publicKey.export({ format: 'jwk' }).n, 'base64url').toString('hex');
let fail = 0, pass = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) pass++; else { fail++; console.log('FAIL', m, x, '!=', y); } };
const throws = (fn, re, m) => { try { fn(); fail++; console.log('FAIL(안 던짐)', m); } catch (e) { if (re.test(String(e.message))) pass++; else { fail++; console.log('FAIL(문구)', m, e.message); } } };

// ── 목록 만들기 ──
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apps-')), his = path.join(tmp, 'history.json');
fs.copyFileSync(path.join(__dirname, 'apps_history.json'), his);
const VER = '9.0.0', man = {}, web = {};
const publish = (app, mut) => {
  const out = path.join(tmp, app); man[app] = T.build(app, VER, ['시험 안내'], { out, history: his });
  if (mut) mut(out);
  fs.readdirSync(out).forEach((n) => { web[app + '/dist/' + n] = fs.readFileSync(path.join(out, n), 'utf8'); });
  web[app + '/dist/manifest.sig'] = crypto.sign('sha256', Buffer.from(web[app + '/dist/manifest.json'], 'utf8'), privateKey).toString('base64');
};
T.APPS.forEach((a) => publish(a));
T.APPS.forEach((a) => {
  eq(man[a].files.map((f) => f.name).filter((n) => /test|dev|CLAUDE|README/.test(n)), [], a + ' 시험·문서 파일 안 들어감');
  eq(Object.keys(man[a].history).includes('0.1.0') && Object.keys(man[a].history).includes(VER), true, a + ' 지문 기록');
});
try { T.build('member', '0.0.9', [], { out: path.join(tmp, 'x'), history: his }); eq(1, 0, '낮은 버전'); } catch (e) { eq(/낮습니다/.test(e.message), true, '낮은 버전은 못 만듦'); }

// ── 가짜 구글 ──
const signed = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
const resp = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const props = {}, G = { projects: {}, drive: [], calls: [], broken: null, active: 'data@x.org', eff: 'data@x.org', admin: true, url: 'https://script.google.com/macros/s/D/exec' };
const ANON = { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' };
const manOf = (files) => JSON.parse(files.find((f) => f.name === 'appsscript').source);
function api(url, o) {
  const m = /^https:\/\/script\.googleapis\.com\/v1\/projects\/([^/]+)\/([^?]+)(\?.*)?$/.exec(url), p = G.projects[m[1]], q = m[3] || '', call = (o.method || 'GET').toUpperCase() + ' ' + m[2];
  G.calls.push(m[1] + ' ' + call);
  if (G.apiOff) return resp(403, 'Apps Script API has not been used in project 1 before or it is disabled');
  if (!p) return resp(404, '{}');
  if (G.broken && G.broken(call, p, o)) return resp(500, 'x');
  if (call === 'GET content') { const v = /versionNumber=(\d+)/.exec(q), fs_ = v ? p.versions[v[1]] : p.files; return resp(200, { files: /fields=files\(name\)/.test(q) ? fs_.map((f) => ({ name: f.name })) : fs_ }); }
  if (call === 'PUT content') { p.files = JSON.parse(o.payload).files; return resp(200, {}); }
  if (call === 'POST versions') { const n = Object.keys(p.versions).length + 1; p.versions[n] = p.files.map((f) => Object.assign({}, f)); return resp(200, { versionNumber: n }); }
  const show = (d) => ({ deploymentId: d.id, deploymentConfig: { versionNumber: d.version, description: d.description }, entryPoints: [{ entryPointType: 'WEB_APP', webApp: { url: 'https://script.google.com/macros/s/' + d.id + (d.version ? '/exec' : '/dev'), entryPointConfig: d.conf } }] });
  if (call === 'GET deployments') return resp(200, { deployments: p.deps.map(show) });
  const dm = /^PUT deployments\/(.+)$/.exec(call);
  if (dm) { const d = p.deps.find((x) => x.id === dm[1]), c = JSON.parse(o.payload).deploymentConfig; d.version = c.versionNumber; d.description = c.description; d.conf = manOf(p.versions[c.versionNumber]).webapp; return resp(200, show(d)); }
  return resp(500, 'unexpected ' + call);
}
const ROOT = 'https://raw.githubusercontent.com/sunrisingdata-cloud/welfare-common/main/';
const one = (r) => { if (r.url.indexOf(ROOT) === 0) { const k = r.url.slice(ROOT.length); return k in web ? resp(200, web[k]) : resp(404, ''); } return api(r.url, r); };
const ctx = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
  Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (a, t) => signed(crypto.createHash('sha256').update(Buffer.from(t, 'utf8')).digest()), base64Decode: (s) => signed(Buffer.from(s, 'base64')) },
  Session: { getActiveUser: () => ({ getEmail: () => G.active }), getEffectiveUser: () => ({ getEmail: () => G.eff }) },
  ScriptApp: { getService: () => ({ getUrl: () => G.url }), getScriptId: () => 'SELF', getOAuthToken: () => 'tok' },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
  DriveApp: {
    searchFiles: (q) => { G.query = q; const l = G.drive.slice(); return { hasNext: () => l.length > 0, next: () => { const id = l.shift(); return { getId: () => id }; } }; },
    getFileById: (id) => ({ isTrashed: () => !!G.projects[id].trashed, getName: () => G.projects[id].name }),
  },
  UrlFetchApp: { fetchAll: (rs) => rs.map(one), fetch: (url, o) => one(Object.assign({ url }, o)) },
  _requireSuperAdmin_: () => { if (!G.admin) throw new Error('최고관리자만'); }, _ss_: () => ({}), console: { log() {} },
};
vm.createContext(ctx);
['00_config.js', '06_version.js', '07_update.js', '08_migrate.js', '09_update_apps.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx));
ctx.UPDATE_PUBKEY_N = N;

// 0.1.0 설치본 = 06_version 이 없고 설정_점검 에 버전 줄이 없는 지금 코드(지문이 기록과 같은지 아래에서 확인)
const oldFiles = (app) => T.readApp(app, null).filter((f) => f.name !== '06_version').map((f) => ({ name: f.name, type: f.type, source: f.text.replace('{ 버전: APP_VERSION, ', '{ ') }));
const copy = (id, name, files, deps) => { G.projects[id] = { name, files, versions: { 1: files.map((f) => Object.assign({}, f)) }, deps: deps || [{ id: id + '-head', version: 0, conf: ANON }, { id: id + '-dep', version: 1, description: '봉사', conf: ANON }] }; G.drive.push(id); };
const H = JSON.parse(fs.readFileSync(path.join(__dirname, 'apps_history.json'), 'utf8'));
T.APPS.forEach((a) => eq(oldFiles(a).filter((f) => f.type !== 'JSON').every((f) => H[a]['0.1.0'][f.name]), true, a + ' 0.1.0 파일 이름'));
const same010 = (a) => oldFiles(a).filter((f) => f.type !== 'JSON' && crypto.createHash('sha256').update(f.source.trim()).digest('hex') !== H[a]['0.1.0'][f.name]).map((f) => f.name);
const later = T.APPS.map(same010);          // 0.1.0 뒤에 앱 코드가 더 바뀌면 여기에 이름이 나온다 — 그때는 아래 '고친 파일'에도 나오는 것이 맞다
const reset = () => {
  Object.keys(props).forEach((k) => delete props[k]); G.projects = {}; G.drive = []; G.calls = []; G.broken = null; G.apiOff = false; G.active = G.eff = 'data@x.org'; G.admin = true;
  G.projects.SELF = { name: '서비스기록', files: [{ name: '00_config', type: 'SERVER_JS', source: '' }], versions: {}, deps: [] }; G.drive.push('SELF');
  copy('V', '자원봉사자 일지 사본', oldFiles('volunteer')); copy('W', '업무 PC 사본', oldFiles('member-work')); copy('M', '내 기록 사본', oldFiles('member'));
  // 기관(또는 해샘)이 따로 쓰는 비슷한 앱: 파일 이름은 같지만 00_config 가 다르다
  const mine = oldFiles('member'); mine.find((f) => f.name === '00_config').source += '\n// 우리 기관 전용'; copy('OWN', '우리 내 기록', mine);
  copy('ETC', '다른 스크립트', [{ name: 'Code', type: 'SERVER_JS', source: 'x' }]);
};
const writes = () => G.calls.filter((c) => /(PUT|POST)/.test(c));
const st = (r) => { const o = {}; ctx.getAppUpdateStatus(r).apps.forEach((a) => { o[a.key] = a; }); return o; };

// ── 찾기·상태 ──
reset(); let s = st();
eq(Object.keys(s).map((k) => s[k].copies.map((c) => c.id + c.version + c.newer)), [['V0.1.0true'], ['W0.1.0true'], ['M0.1.0true']], '세 앱의 첫 설치본을 찾음, 비슷한 다른 앱은 뺌');
eq(/'me' in owners and trashed = false/.test(G.query), true, '내가 가진 것만 찾음'); eq(writes(), [], '상태 보기는 아무것도 안 바꿈');
eq(s.volunteer.copies[0].urls, ['https://script.google.com/macros/s/V-dep/exec'], '편집기용 배포는 뺌');
eq(T.APPS.map((a) => s[a].copies[0].edited), later, '고친 파일 없음'); eq(T.APPS.map((a) => s[a].copies[0].newServices), [[], [], []], '새 권한 없음');
G.calls = []; st(); eq(G.calls.some((c) => /^ETC/.test(c)), false, '두 번째부터는 찾아 둔 사본만 봄');
copy('V2', '둘째 사본', oldFiles('volunteer')); eq(st(true).volunteer.copies.length, 2, '다시 찾기로 둘째 사본');
delete G.projects.V2; G.drive.pop(); eq(st().volunteer.copies.length, 1, '지워진 사본은 안 보임');
reset(); G.active = 'staff@x.org'; eq(ctx.getAppUpdateStatus(), { isDeployer: false, apps: [] }, '배포 계정이 아니면 안 보임'); eq(G.calls, [], '배포 계정이 아니면 구글도 안 부름');
reset(); G.admin = false; throws(() => ctx.getAppUpdateStatus(), /최고관리자/, '최고관리자 아님');
reset(); G.apiOff = true; throws(() => ctx.getAppUpdateStatus(), /업데이트 준비가 안 됐습니다/, 'API 꺼짐은 까닭을 알림'); eq(props.UPDATE_APP_IDS, undefined, '실패하면 찾은 것으로 기록 안 함');

// 목록이 없거나 서명이 틀림
reset(); const keep = web['member/dist/manifest.sig']; delete web['member/dist/manifest.json']; s = st(); eq([s.member.none, s.member.copies.length, s.volunteer.copies.length], [true, 0, 1], '한 앱의 목록이 아직 없어도 나머지는 됨');
publish('member'); web['member/dist/manifest.sig'] = web['volunteer/dist/manifest.sig']; reset(); s = st(true); eq([/서명이 맞지/.test(s.member.error), s.member.latest], [true, ''], '서명 틀리면 내용도 안 보임');
props.UPDATE_APP_IDS = JSON.stringify({ member: ['M'] }); throws(() => ctx.applyAppUpdate('member', 'M', VER), /서명이 맞지/, '서명 틀리면 적용 거절'); eq(writes(), [], '거절 때 쓰기 없음'); publish('member');
web['member/dist/manifest.json'] = web['volunteer/dist/manifest.json']; web['member/dist/manifest.sig'] = web['volunteer/dist/manifest.sig']; eq(/목록이 아닙니다/.test(st().member.error), true, '다른 앱의 목록은 서명이 맞아도 거절'); publish('member');

// ── 적용 ──
T.APPS.forEach((a, i) => {
  const id = ['V', 'W', 'M'][i]; reset(); st(); G.calls = [];
  G.projects[id].files.find((f) => f.name === 'appsscript').source = JSON.stringify({ timeZone: 'Asia/Tokyo', webapp: { access: 'MYSELF', executeAs: 'USER_ACCESSING' } });
  const before = JSON.stringify(props);
  const r = ctx.applyAppUpdate(a, id, VER, {}), p = G.projects[id];
  eq([r.success, r.version, r.deployed, r.needReauth], [true, VER, 1, false], a + ' 적용');
  eq(writes(), [id + ' POST versions', id + ' PUT content', id + ' POST versions', id + ' PUT deployments/' + id + '-dep'], a + ' 순서와, 다른 프로젝트는 안 건드림');
  eq(p.files.filter((f) => f.name !== 'appsscript').every((f) => f.source === web[a + '/dist/' + f.name + (f.type === 'HTML' ? '.html' : '.js')]), true, a + ' 코드 = 목록의 파일');
  eq([p.deps[1].version, p.deps[1].conf, p.deps[1].description, p.deps[0].version, manOf(p.files).timeZone], [3, ANON, '봉사', 0, 'Asia/Tokyo'], a + ' 배포 액세스·설명·시간대 그대로');
  eq(before === JSON.stringify(Object.assign({}, props, { ['UPDATE_APP_PREV_' + id]: undefined })), true, a + ' 다른 속성 안 바꿈');
  const c = st()[a].copies[0]; eq([c.version, c.newer, c.rollbackTo, c.edited], [VER, false, '0.1.0', []], a + ' 적용 뒤 상태');
  throws(() => ctx.applyAppUpdate(a, id, VER, {}), /이미 최신/, a + ' 두 번 누르면 거절');
  // 되돌리기
  const back = ctx.rollbackAppUpdate(a, id); eq([back.version, p.deps[1].version, p.files.some((f) => f.name === '06_version'), props['UPDATE_APP_PREV_' + id]], ['0.1.0', 1, false, undefined], a + ' 되돌리기: 원래 코드·원래 배포 버전');
  throws(() => ctx.rollbackAppUpdate(a, id), /기록이 없습니다/, a + ' 되돌릴 기록 없음');
});

// 거절과 확인
reset(); st(); throws(() => ctx.applyAppUpdate('member', 'OWN', VER), /찾아 둔 사본이 아닙니다/, '찾아 둔 사본만');
props.UPDATE_APP_IDS = JSON.stringify({ member: ['OWN'] }); throws(() => ctx.applyAppUpdate('member', 'OWN', VER), /사본이 아닙니다/, '비슷한 다른 앱은 적용 직전에도 거절'); eq(writes(), [], '쓰기 없음');
reset(); st(); G.active = 'staff@x.org'; throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /배포한 계정/, '배포 계정만 적용'); throws(() => ctx.rollbackAppUpdate('volunteer', 'V'), /배포한 계정/, '배포 계정만 되돌리기');
reset(); st(); throws(() => ctx.applyAppUpdate('volunteer', 'V', '1.1.1'), /바뀌었습니다/, '본 버전과 다르면 거절'); throws(() => ctx.applyAppUpdate('nope', 'V', VER), /알 수 없는/, '없는 앱');
reset(); G.projects.V.files.push({ name: '50_mine', type: 'SERVER_JS', source: 'y' }); eq(st().volunteer.copies[0].extraFiles, ['50_mine'], '더한 파일 보임'); throws(() => ctx.applyAppUpdate('volunteer', 'V', VER, { edited: true }), /50_mine/, '더한 파일이면 멈춤'); eq(writes(), [], '멈출 때 쓰기 없음');
reset(); G.projects.V.files.find((f) => f.name === '03_journal').source += '\nvar x = 1;'; eq(st().volunteer.copies[0].edited.includes('03_journal'), true, '고친 파일 보임');
let r = ctx.applyAppUpdate('volunteer', 'V', VER, {}); eq([r.success, r.needConfirm, r.edited.includes('03_journal')], [false, true, true], '고친 파일이면 먼저 물음'); eq(writes(), [], '묻는 동안 쓰기 없음'); eq(props.UPDATE_RUNNING, undefined, '물은 뒤 진행 표시 풀림');
eq(ctx.applyAppUpdate('volunteer', 'V', VER, { edited: true }).success, true, '확인하면 적용');
reset(); st(); G.projects.V.files.forEach((f) => { f.source = f.source.replace(/\n/g, '\r\n') + '\n\n'; }); eq(st().volunteer.copies[0].edited, later[0], '줄바꿈·끝 빈 줄 차이는 고친 것이 아님');
reset(); st(); props.UPDATE_RUNNING = String(Date.now()); throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /이미 진행/, '서비스기록 업데이트와 겹치지 않음');
reset(); st(); const j = web['volunteer/dist/03_journal.js']; web['volunteer/dist/03_journal.js'] += ' '; throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /지문/, '파일이 바뀌면 거절'); eq(writes(), [], '쓰기 없음'); web['volunteer/dist/03_journal.js'] = j;

// 새 권한이 필요한 업데이트
reset(); st(); G.projects.V.files.forEach((f) => { f.source = f.source.replace(/UrlFetchApp\./g, 'XX.'); }); r = ctx.applyAppUpdate('volunteer', 'V', VER, { edited: true }); eq([r.needConfirm, r.newServices], [true, ['UrlFetchApp']], '새 권한은 먼저 물음'); eq(ctx.applyAppUpdate('volunteer', 'V', VER, { edited: true, reauth: true }).needReauth, true, '확인하면 적용하고 승인 안내');

// 배포가 없거나 여럿
reset(); G.projects.V.deps = [{ id: 'h', version: 0, conf: ANON }]; st(); r = ctx.applyAppUpdate('volunteer', 'V', VER); eq([r.success, r.deployed], [true, 0], '배포 전이면 코드만');
reset(); G.projects.V.deps.push({ id: 'V-dep2', version: 1, conf: ANON }); st(); ctx.applyAppUpdate('volunteer', 'V', VER); eq(G.projects.V.deps.map((d) => d.version), [0, 3, 3], '주소가 둘이면 둘 다 새 버전');
reset(); G.projects.V.deps.push({ id: 'V-dep2', version: 1, conf: { access: 'DOMAIN', executeAs: 'USER_DEPLOYING' } }); st(); throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /서로 달라/, '액세스가 다르면 멈춤'); eq(writes(), [], '쓰기 없음');

// 중간 실패 → 원래대로
const src = (p) => JSON.stringify(p.files);
reset(); st(); let b4 = src(G.projects.V); G.broken = (c, p, o) => c === 'PUT deployments/V-dep' && JSON.parse(o.payload).deploymentConfig.versionNumber !== 1;
throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /되돌려 두었습니다/, '배포 실패'); eq([src(G.projects.V) === b4, G.projects.V.deps[1].version, props.UPDATE_APP_PREV_V, props.UPDATE_RUNNING], [true, 1, undefined, undefined], '코드·배포 원래대로');
reset(); G.projects.V.deps.push({ id: 'V-dep2', version: 1, conf: ANON }); st(); G.broken = (c, p, o) => c === 'PUT deployments/V-dep2' && JSON.parse(o.payload).deploymentConfig.versionNumber !== 1;
throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /되돌려/, '둘째 배포 실패'); eq(G.projects.V.deps.map((d) => d.version), [0, 1, 1], '먼저 옮긴 배포도 원래대로');
reset(); st(); let n = 0; G.broken = (c) => c === 'PUT content' && n++ > 0 || c === 'PUT deployments/V-dep' && n < 2; throws(() => ctx.applyAppUpdate('volunteer', 'V', VER), /되돌리기를 눌러/, '복구도 실패하면 알림'); G.broken = null; eq(ctx.rollbackAppUpdate('volunteer', 'V').version, '0.1.0', '그 뒤 되돌리기로 살림'); eq(G.projects.V.files.some((f) => f.name === '06_version'), false, '원래 코드');
reset(); st(); ctx.applyAppUpdate('volunteer', 'V', VER); G.projects.V.files.push({ name: '50_mine', type: 'SERVER_JS', source: 'y' }); throws(() => ctx.rollbackAppUpdate('volunteer', 'V'), /50_mine/, '되돌리기도 더한 파일이면 멈춤');

// ── 저장소 규칙 ──
const auth = fs.readFileSync(path.join(root, '51_auth.js'), 'utf8');
['getAppUpdateStatus', 'applyAppUpdate', 'rollbackAppUpdate'].forEach((f) => eq(new RegExp("_RPC_ALLOW_LIST_ = \\[[\\s\\S]*'" + f + "'[\\s\\S]*?\\n\\];").test(auth), true, '허용 목록 ' + f));
eq(ctx.UPA_SERVICES.join(), T.SERVICES.join(), '권한 서비스 목록이 도구와 같음'); eq(ctx.UPA_APPS.map((a) => a.key).join(), T.APPS.join(), '앱 목록이 도구와 같음');
T.APPS.forEach((a) => {
  const all = T.readApp(a, null).map((f) => f.text).join('\n');
  eq(/script\.projects|script\.googleapis\.com/.test(all), false, a + ' 에는 코드를 바꾸는 권한이 없음');
  eq(ctx.UPA_APPS.find((x) => x.key === a).sig.every((k) => man[a].files.some((f) => f.name === k)), true, a + ' 찾는 파일 이름이 실제로 있음');
  eq(new RegExp('^' + a + '/dist/\\*\\* -text$', 'm').test(fs.readFileSync(path.join(root, '..', '.gitattributes'), 'utf8')), true, a + ' dist 줄바꿈 보존');
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? fail + '건 실패' : '전부 통과 (' + pass + '건)');
process.exit(fail ? 1 : 0);
