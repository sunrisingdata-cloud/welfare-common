// 업데이트 목록 서명 — node tools/sign_manifest.cjs [pem경로]   (먼저 build_manifest.cjs)
//   dist/manifest.json 을 비밀 열쇠로 서명해 dist/manifest.sig(base64)를 쓰고, 06_version.js 의 공개 열쇠로 스스로 확인한다.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const askPassword = require('./_pw.cjs');
(async () => {
  const pem = process.argv[2] || path.join(os.homedir(), '.welfare-common-keys', 'service-record.pem');
  const dist = path.join(__dirname, '..', 'dist');
  const mf = fs.readFileSync(path.join(dist, 'manifest.json'));
  const man = JSON.parse(mf.toString('utf8'));
  man.files.forEach(f => { if (crypto.createHash('sha256').update(fs.readFileSync(path.join(dist, f.url))).digest('hex') !== f.sha256) throw new Error(f.url + ' 지문이 목록과 다릅니다. build_manifest 를 다시 실행하세요.'); });
  const n = /var UPDATE_PUBKEY_N = '([0-9a-f]+)';/.exec(fs.readFileSync(path.join(__dirname, '..', '06_version.js'), 'utf8'));
  if (!n) throw new Error('06_version.js 에 공개 열쇠(UPDATE_PUBKEY_N)가 없습니다. make_key.cjs 를 먼저 실행하세요.');
  const key = crypto.createPrivateKey({ key: fs.readFileSync(pem), passphrase: await askPassword('열쇠 비밀번호: ') });
  const sig = crypto.sign('sha256', mf, key);
  const pub = crypto.createPublicKey({ key: { kty: 'RSA', n: Buffer.from(n[1], 'hex').toString('base64url'), e: 'AQAB' }, format: 'jwk' });
  if (!crypto.verify('sha256', mf, pub, sig)) throw new Error('서명이 06_version.js 의 공개 열쇠와 맞지 않습니다(다른 열쇠 파일입니까?).');
  fs.writeFileSync(path.join(dist, 'manifest.sig'), sig.toString('base64'));
  console.log(man.version + ' 서명 완료 → dist/manifest.sig. 이제 dist 를 커밋·push 하세요.');
})().catch(e => { console.error(e.message); process.exit(1); });
