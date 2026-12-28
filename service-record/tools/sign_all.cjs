// 만들어 둔 업데이트 목록을 비밀번호 한 번으로 모두 서명 — node tools/sign_all.cjs [pem경로]   (service-record 폴더, PowerShell)
//   서비스기록(dist)과 함께 쓰는 앱(volunteer·member-work·member 의 dist)을 같은 열쇠로 서명한다. 이미 맞게 서명된 목록은 건너뛴다.
//   하나라도 지문이나 열쇠가 맞지 않으면 아무 서명도 쓰지 않는다. 인사·회계(hr/dist)는 서명이 없다.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), REPO = path.join(ROOT, '..');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const LIST = [['서비스기록', 'service-record'], ['자원봉사자 일지', 'volunteer'], ['업무 PC', 'member-work'], ['내 기록', 'member']];

function plan(repo) {
  const n = /var UPDATE_PUBKEY_N = '([0-9a-f]+)';/.exec(fs.readFileSync(path.join(repo, 'service-record', '06_version.js'), 'utf8'));
  if (!n) throw new Error('06_version.js 에 공개 열쇠(UPDATE_PUBKEY_N)가 없습니다.');
  const pub = crypto.createPublicKey({ key: { kty: 'RSA', n: Buffer.from(n[1], 'hex').toString('base64url'), e: 'AQAB' }, format: 'jwk' });
  const all = LIST.map(([title, dir]) => {
    const dist = path.join(repo, dir, 'dist'), mp = path.join(dist, 'manifest.json'), sp = path.join(dist, 'manifest.sig');
    if (!fs.existsSync(mp)) return { title, none: true };
    const buf = fs.readFileSync(mp), man = JSON.parse(buf.toString('utf8'));
    if (man.app !== 'sunrising-common-' + dir) throw new Error(title + ' 목록의 앱 이름이 맞지 않습니다.');
    man.files.forEach(f => { if (sha(fs.readFileSync(path.join(dist, f.url))) !== f.sha256) throw new Error(title + '/' + f.url + ' 지문이 목록과 다릅니다. 목록을 다시 만드세요.'); });
    const done = fs.existsSync(sp) && crypto.verify('sha256', buf, pub, Buffer.from(fs.readFileSync(sp, 'utf8'), 'base64'));
    return { title, buf, sp, version: man.version, done };
  });
  return { pub, all };
}
function signWith(key, p) {
  const todo = p.all.filter(x => !x.none && !x.done);
  const sigs = todo.map(t => { const s = crypto.sign('sha256', t.buf, key); if (!crypto.verify('sha256', t.buf, p.pub, s)) throw new Error('서명이 공개 열쇠와 맞지 않습니다(다른 열쇠 파일입니까?).'); return s; });
  todo.forEach((t, i) => fs.writeFileSync(t.sp, sigs[i].toString('base64')));
  return todo;
}

if (require.main === module) (async () => {
  const p = plan(REPO);
  p.all.forEach(x => console.log(x.title + ': ' + (x.none ? '만든 목록 없음' : x.version + (x.done ? ' — 이미 서명됨' : ' — 서명할 것'))));
  if (!p.all.some(x => !x.none && !x.done)) return console.log('서명할 목록이 없습니다.');
  const pem = fs.readFileSync(process.argv[2] || path.join(os.homedir(), '.welfare-common-keys', 'service-record.pem'));
  const key = crypto.createPrivateKey({ key: pem, passphrase: await require('./_pw.cjs')('열쇠 비밀번호: ') });
  signWith(key, p).forEach(t => console.log(t.title + ' ' + t.version + ' 서명 완료'));
})().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { plan, signWith, LIST };
