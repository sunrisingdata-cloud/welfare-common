// 판별 업데이트 목록(manifest.json) 만들기 (공용판 묶음 6, 2026-12-01)
//   node tools/build_manifest.js <basic|slack|edu> <버전> ["변경 안내"]
//   → dist/<판>/manifest.json + 그 판에 들어가는 파일 사본. 판 폴더를 https 로 열리는 곳에 올리고,
//     기관의 스크립트 속성 UPDATE_MANIFEST_URL 에 그 판의 manifest.json 주소를 넣는다(기관의 판 = 이 주소).
//   · basic·slack: 2026-12-18 한 판으로 합쳤다 — 두 목록은 **같은 파일**(슬랙 코드 80_slackbot.js 포함, 평소 꺼짐)이고 edition 표시만 다르다.
//     dist/slack 은 옛 주소 보존용이다. 새 기관에는 dist/basic 주소만 안내한다. 슬랙 결재는 기관 스크립트 속성 SLACK_APPROVAL_ON=Y 로 켠다.
//     옛 업데이트 기능이 목록 edition 이 자기 판과 다르면, 또는 기본판 목록에 80_slack_ 로 시작하는 파일이 있으면 거절하므로 두 가지를 지킨다.
//   · edu(교육판): 슬랙 파일을 뺀다. 업데이트는 목록에 없는 파일을 지운다.
// ※ 보안: 허용 목록에 맞는 파일만 담는다(.clasprc.json 같은 로그인 파일은 어떤 이름이어도 안 들어감).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALLOW = [/^appsscript\.json$/, /^index\.html$/, /^\d\d_[A-Za-z0-9_]+\.js$/];
const SLACK_ONLY = /^8\d_slack[A-Za-z0-9_]*\.js$/;          // 슬랙 코드 — 교육판에서만 뺀다
const EDU_ONLY = /^9\d_edu_[A-Za-z0-9_]+\.js$/;          // 교육판 전용(입장·연습 파일·가짜 자료·교육 관리). 기본판·슬랙판 목록에는 들어가지 않는다.
const EDITIONS = ['basic', 'slack', 'edu'];
// 교육판은 메일·외부 주소 호출·앱 안 업데이트 권한을 아예 받지 않는다(코드가 실수로 보내려 해도 구글이 거절 — 설계 4.1).
//   권한 범위·웹앱 설정은 tools/edu_appsscript.json 을 쓴다.
const EDU_FORBIDDEN_SCOPES = ['script.send_mail', 'script.external_request', 'script.projects', 'script.deployments', 'gmail'];

function build(root, edition, version, notes) {
  if (EDITIONS.indexOf(edition) < 0) throw new Error('판은 basic, slack, edu 중 하나입니다.');
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw new Error('버전은 0.2.0 같은 모양이어야 합니다.');
  const dist = path.join(root, 'dist', edition);
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  const names = fs.readdirSync(root, { withFileTypes: true })
    .filter(d => d.isFile() && ALLOW.some(re => re.test(d.name)))
    .map(d => d.name)
    .filter(n => edition !== 'edu' || !SLACK_ONLY.test(n))
    .filter(n => edition === 'edu' || !EDU_ONLY.test(n))
    .sort();
  if (!names.includes('appsscript.json')) throw new Error('appsscript.json 이 없습니다.');
  // 기본판·슬랙판에 교육판 코드가 섞이면 멈춘다(교육판이 되면 메일이 가상 메일함으로만 가고 로그인이 바뀐다).
  if (edition !== 'edu') {
    const leakEdu = names.filter(f => /\.js$/.test(f) && /function\s+_eduSideEffect_\s*\(|function\s+_eduWhoOverride_\s*\(/.test(fs.readFileSync(path.join(root, f), 'utf8')));
    if (leakEdu.length) throw new Error('기본판·슬랙판에 교육판 코드가 들어 있습니다: ' + leakEdu.join(', ') + ' — 교육판 코드는 9x_edu_ 파일로 옮기세요.');
  }
  if (edition === 'edu') {
    const eduManifest = path.join(__dirname, 'edu_appsscript.json');
    if (!fs.existsSync(eduManifest)) throw new Error('tools/edu_appsscript.json 이 없습니다.');
    const scopes = (JSON.parse(fs.readFileSync(eduManifest, 'utf8')).oauthScopes || []).join(' ');
    const bad = EDU_FORBIDDEN_SCOPES.filter(s => scopes.indexOf(s) >= 0);
    if (bad.length) throw new Error('교육판 권한 범위에 넣으면 안 되는 것이 있습니다: ' + bad.join(', '));
  }
  // 옛 기본판 업데이트 기능은 /^8\d_slack_/ 파일이 든 기본판 목록을 거절한다(2026-12-18 이전 코드) — 그런 이름이 다시 생기면 멈춘다.
  if (edition !== 'edu') {
    const old = names.filter(f => /^8\d_slack_/.test(f));
    if (old.length) throw new Error('옛 업데이트 기능이 거절하는 파일 이름입니다: ' + old.join(', ') + ' — 80_slackbot.js 처럼 80_slack_ 로 시작하지 않게 지어 주세요.');
  }
  if (names.includes('06_version.js') && !/var APP_VERSION = '[^']*';/.test(fs.readFileSync(path.join(root, '06_version.js'), 'utf8'))) throw new Error('06_version.js 에서 APP_VERSION 줄을 찾지 못했습니다.');
  const files = names.map(f => {
    const srcPath = (f === 'appsscript.json' && edition === 'edu') ? path.join(__dirname, 'edu_appsscript.json') : path.join(root, f);          // 교육판은 권한 범위를 줄인 별도 appsscript.json
    let text = fs.readFileSync(srcPath, 'utf8').replace(/^\uFEFF/, '');          // 파일 머리의 BOM 은 뺀다(appsscript.json 에 있으면 API 가 거절할 수 있음)
    if (f === '06_version.js') text = text.replace(/var APP_VERSION = '[^']*';/, "var APP_VERSION = '" + version + "';");          // 목록의 버전을 코드에 찍는다(지문은 찍은 뒤 내용으로)
    fs.writeFileSync(path.join(dist, f), text, 'utf8');
    const type = f === 'appsscript.json' ? 'JSON' : f.endsWith('.html') ? 'HTML' : 'SERVER_JS';
    const sha256 = crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
    return { name: f.replace(/\.(js|html|json)$/, ''), type, url: f, sha256 };
  });
  const man = { app: 'sunrising-common-hr', edition, version, notes: notes || '', files };
  fs.writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify(man, null, 2), 'utf8');
  return man;
}

if (require.main === module) {
  try {
    const m = build(path.join(__dirname, '..'), process.argv[2], process.argv[3], process.argv[4]);
    console.log(m.edition + ' 판 ' + m.version + ': 파일 ' + m.files.length + '개 → dist/' + m.edition + '/manifest.json');
  } catch (e) { console.error(e.message + '\n사용법: node tools/build_manifest.js <basic|slack|edu> 0.2.0 "변경 안내"'); process.exit(1); }
}
module.exports = { build, SLACK_ONLY, EDU_ONLY };
