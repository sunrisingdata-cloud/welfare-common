// 업데이트 서명 열쇠 만들기(처음 한 번) — node tools/make_key.cjs [pem경로]
//   RSA 2048 열쇠를 만들어 비밀번호로 암호화해 저장소 밖(기본 %USERPROFILE%\.welfare-common-keys\service-record.pem)에 저장하고,
//   공개 열쇠(N, 16진)를 06_version.js 의 UPDATE_PUBKEY_N 에 써 넣는다. 이미 파일이 있으면 덮어쓰지 않고 멈춘다.
//   비밀번호는 잃어버리면 복구할 수 없다(새 열쇠를 만들면 이미 설치된 앱은 새 업데이트를 못 받는다).
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const askPassword = require('./_pw.cjs');
(async () => {
  const pem = process.argv[2] || path.join(os.homedir(), '.welfare-common-keys', 'service-record.pem');
  const verFile = path.join(__dirname, '..', '06_version.js');
  if (fs.existsSync(pem)) throw new Error('이미 열쇠 파일이 있습니다. 덮어쓰지 않고 멈춥니다: ' + pem);
  const src = fs.readFileSync(verFile, 'utf8');
  if (!/var UPDATE_PUBKEY_N = '';/.test(src)) throw new Error('06_version.js 의 UPDATE_PUBKEY_N 이 이미 채워져 있습니다. 바꾸려면 직접 비우고 다시 실행하세요(이미 설치된 앱은 새 열쇠로 업데이트할 수 없게 됩니다).');
  const p1 = await askPassword('새 열쇠 비밀번호(12자 이상): ');
  if (p1.length < 12) throw new Error('비밀번호가 너무 짧습니다.');
  if (p1 !== await askPassword('한 번 더: ')) throw new Error('비밀번호가 서로 다릅니다.');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent: 65537 });
  fs.mkdirSync(path.dirname(pem), { recursive: true });
  fs.writeFileSync(pem, privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: p1 }), { mode: 0o600, flag: 'wx' });
  const n = Buffer.from(publicKey.export({ format: 'jwk' }).n, 'base64url').toString('hex');
  fs.writeFileSync(verFile, src.replace("var UPDATE_PUBKEY_N = '';", "var UPDATE_PUBKEY_N = '" + n + "';"));
  console.log('열쇠 저장: ' + pem + '\n공개 열쇠를 06_version.js 에 넣었습니다. 열쇠 파일과 비밀번호를 따로 잘 보관하세요(저장소에 올리지 마세요).');
})().catch(e => { console.error(e.message); process.exit(1); });
