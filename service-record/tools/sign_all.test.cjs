// node tools/sign_all.test.cjs — 임시 폴더와 시험용 열쇠로 sign_all 을 돌리고, 앱의 확인 함수(07_update.js _rsaVerify_)로 맞는지 본다.
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const { plan, signWith, LIST } = require('./sign_all.cjs');
const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const N = Buffer.from(publicKey.export({ format: 'jwk' }).n, 'base64url').toString('hex');
const put = (dir, app) => { const d = path.join(tmp, dir, 'dist'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'index.html'), dir); fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify({ app: app || 'sunrising-common-' + dir, version: '0.1.2', files: [{ url: 'index.html', sha256: crypto.createHash('sha256').update(dir).digest('hex') }] })); };
const sig = dir => path.join(tmp, dir, 'dist', 'manifest.sig');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
LIST.slice(0, 3).forEach(([, d]) => put(d)); fs.writeFileSync(path.join(tmp, 'service-record', '06_version.js'), "var UPDATE_PUBKEY_N = '" + N + "';");
t('다른 열쇠면 아무 서명도 안 씀', () => { assert.throws(() => signWith(other, plan(tmp)), /맞지 않습니다/); LIST.forEach(([, d]) => assert.ok(!fs.existsSync(sig(d)))); });
t('있는 목록만 한 번에 서명', () => assert.strictEqual(signWith(privateKey, plan(tmp)).length, 3));
t('앱의 확인 함수로 맞음', () => {
  const ctx = vm.createContext({ BigInt, UPDATE_PUBKEY_N: N, Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (a, x) => [...crypto.createHash('sha256').update(x, 'utf8').digest()], base64Decode: s => [...Buffer.from(s, 'base64')] } });
  vm.runInContext(fs.readFileSync(path.join(root, '07_update.js'), 'utf8'), ctx);
  LIST.slice(0, 3).forEach(([, d]) => { ctx.T = fs.readFileSync(path.join(tmp, d, 'dist', 'manifest.json'), 'utf8'); ctx.S = fs.readFileSync(sig(d), 'utf8'); assert.strictEqual(vm.runInContext('_rsaVerify_(T, S)', ctx), true); assert.strictEqual(vm.runInContext('_rsaVerify_(T + " ", S)', ctx), false); });
});
t('다시 돌리면 건너뜀, 바뀐 것만 다시', () => { assert.strictEqual(signWith(privateKey, plan(tmp)).length, 0); const p = path.join(tmp, 'volunteer', 'dist', 'manifest.json'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('0.1.2', '0.1.3')); assert.strictEqual(signWith(privateKey, plan(tmp)).length, 1); });
t('파일 지문·앱 이름이 다르면 멈춤', () => { fs.writeFileSync(path.join(tmp, 'volunteer', 'dist', 'index.html'), 'x'); assert.throws(() => plan(tmp), /지문/); put('volunteer', 'sunrising-common-member'); assert.throws(() => plan(tmp), /앱 이름/); });
fs.rmSync(tmp, { recursive: true, force: true }); console.log('통과 ' + n);
