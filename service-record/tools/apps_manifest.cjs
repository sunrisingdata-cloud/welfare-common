// 함께 쓰는 앱(자원봉사자 일지·업무 PC·내 기록)의 업데이트 목록 만들기와 서명 — 서비스기록 09_update_apps.js 가 받는다.
//   만들기: node tools/apps_manifest.cjs build <volunteer|member-work|member> <버전> "변경 안내" ...
//   서명:   node tools/apps_manifest.cjs sign [pem경로]     (서비스기록과 같은 열쇠. 비밀번호 한 번으로 서명이 필요한 목록을 모두 서명 — PowerShell 에서)
//   만들면 <앱>/dist/ 에 올릴 파일과 manifest.json 이 생기고, tools/apps_history.json 에 그 버전의 파일 지문이 남는다(기관이 고친 파일을 알아보는 데 쓴다 — 지우지 말 것).
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const APPS = ['volunteer', 'member-work', 'member'];
const ALLOW = [/^appsscript\.json$/, /^index\.html$/, /^\d\d_[A-Za-z0-9_]+\.js$/];
const SERVICES = ['SpreadsheetApp', 'DriveApp', 'DocumentApp', 'MailApp', 'GmailApp', 'CalendarApp', 'UrlFetchApp', 'SlidesApp', 'FormApp', 'ScriptApp'];
const REPO = path.join(__dirname, '..', '..'), HISTORY = path.join(__dirname, 'apps_history.json');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const clean = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const gt = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

function readApp(app, version, repo) {
  const root = path.join(repo || REPO, app);
  return fs.readdirSync(root).filter((n) => ALLOW.some((re) => re.test(n))).sort().map((n) => {
    let text = clean(fs.readFileSync(path.join(root, n), 'utf8'));
    if (n === '06_version.js' && version) {
      if (!/var APP_VERSION = '[^']*';/.test(text) || !text.includes("var APP_NAME_ID = 'sunrising-common-" + app + "';")) throw new Error(app + '/06_version.js 의 APP_NAME_ID·APP_VERSION 줄이 맞지 않습니다.');
      text = text.replace(/var APP_VERSION = '[^']*';/, "var APP_VERSION = '" + version + "';");
    }
    return { file: n, name: n.replace(/\.(js|html|json)$/, ''), type: n.endsWith('.json') ? 'JSON' : n.endsWith('.html') ? 'HTML' : 'SERVER_JS', text };
  });
}
// 앞뒤 빈 줄을 뺀 지문(앱의 _upaNormHash_ 와 같은 방식)
const normMap = (files) => Object.fromEntries(files.filter((f) => f.type !== 'JSON').map((f) => [f.name, sha(Buffer.from(f.text.trim(), 'utf8'))]));

function build(app, version, notes, opt) {
  opt = opt || {};
  const hisFile = opt.history || HISTORY, repo = opt.repo || REPO;
  if (!APPS.includes(app)) throw new Error('앱은 ' + APPS.join(' · ') + ' 중 하나여야 합니다.');
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw new Error('버전은 0.1.1 같은 모양이어야 합니다.');
  const his = JSON.parse(fs.readFileSync(hisFile, 'utf8')), past = his[app];
  const newest = Object.keys(past).reduce((a, b) => (gt(a, b) ? a : b));
  if (gt(newest, version) || version === '0.1.0') throw new Error('이미 나온 버전(' + newest + ')보다 낮습니다.');
  const files = readApp(app, version, repo);
  if (!files.some((f) => f.name === '06_version')) throw new Error('06_version.js 가 없습니다.');
  const dist = opt.out || path.join(repo, app, 'dist');
  fs.rmSync(dist, { recursive: true, force: true }); fs.mkdirSync(dist, { recursive: true });
  files.forEach((f) => fs.writeFileSync(path.join(dist, f.file), f.text, 'utf8'));
  past[version] = normMap(files);
  const all = files.filter((f) => f.type === 'SERVER_JS').map((f) => f.text).join('\n');
  const man = { app: 'sunrising-common-' + app, version, notes: notes || [], services: SERVICES.filter((s) => new RegExp('\\b' + s + '\\.').test(all)),
    files: files.map((f) => ({ name: f.name, type: f.type, url: f.file, sha256: sha(Buffer.from(f.text, 'utf8')) })), history: past };
  fs.writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify(man, null, 2), 'utf8');
  fs.writeFileSync(hisFile, JSON.stringify(his, null, 1) + '\n', 'utf8');
  return man;
}

function pubKey() {
  const n = /var UPDATE_PUBKEY_N = '([0-9a-f]+)';/.exec(fs.readFileSync(path.join(__dirname, '..', '06_version.js'), 'utf8'));
  if (!n) throw new Error('서비스기록 06_version.js 에 공개 열쇠가 없습니다.');
  return crypto.createPublicKey({ key: { kty: 'RSA', n: Buffer.from(n[1], 'hex').toString('base64url'), e: 'AQAB' }, format: 'jwk' });
}
async function sign(pem) {
  const pub = pubKey(), todo = [];
  for (const app of APPS) {
    const dist = path.join(REPO, app, 'dist'), mp = path.join(dist, 'manifest.json'), sp = path.join(dist, 'manifest.sig');
    if (!fs.existsSync(mp)) { console.log(app + ': 만든 목록이 없어 건너뜁니다.'); continue; }
    const buf = fs.readFileSync(mp), man = JSON.parse(buf.toString('utf8'));
    man.files.forEach((f) => { if (sha(fs.readFileSync(path.join(dist, f.url))) !== f.sha256) throw new Error(app + '/' + f.url + ' 지문이 목록과 다릅니다. 다시 만드세요.'); });
    if (fs.existsSync(sp) && crypto.verify('sha256', buf, pub, Buffer.from(fs.readFileSync(sp, 'utf8'), 'base64'))) { console.log(app + ' ' + man.version + ': 이미 서명돼 있습니다.'); continue; }
    todo.push({ app, buf, sp, version: man.version });
  }
  if (!todo.length) return;
  const key = crypto.createPrivateKey({ key: fs.readFileSync(pem || path.join(os.homedir(), '.welfare-common-keys', 'service-record.pem')), passphrase: await require('./_pw.cjs')('열쇠 비밀번호: ') });
  const sigs = todo.map((t) => { const s = crypto.sign('sha256', t.buf, key); if (!crypto.verify('sha256', t.buf, pub, s)) throw new Error('서명이 서비스기록의 공개 열쇠와 맞지 않습니다(다른 열쇠 파일입니까?).'); return s; });
  todo.forEach((t, i) => { fs.writeFileSync(t.sp, sigs[i].toString('base64')); console.log(t.app + ' ' + t.version + ' 서명 완료'); });
}

if (require.main === module) {
  const [cmd, a, b, ...notes] = process.argv.slice(2);
  Promise.resolve().then(() => {
    if (cmd === 'build') { const m = build(a, b, notes); console.log(a + ' ' + m.version + ': 파일 ' + m.files.length + '개 → ' + a + '/dist/manifest.json. 다음: node tools/apps_manifest.cjs sign'); return; }
    if (cmd === 'sign') return sign(a);
    throw new Error('사용법:\n  node tools/apps_manifest.cjs build volunteer 0.1.1 "변경 안내"\n  node tools/apps_manifest.cjs sign');
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { build, readApp, normMap, APPS, SERVICES };
