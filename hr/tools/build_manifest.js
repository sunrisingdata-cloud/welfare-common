// 판별 업데이트 목록(manifest.json) 만들기 (공용판 묶음 6, 2026-12-01)
//   node tools/build_manifest.js <basic|slack> <버전> ["변경 안내"]
//   → dist/<판>/manifest.json + 그 판에 들어가는 파일 사본. 판 폴더를 https 로 열리는 곳에 올리고,
//     기관의 스크립트 속성 UPDATE_MANIFEST_URL 에 그 판의 manifest.json 주소를 넣는다(기관의 판 = 이 주소).
//   · basic(기본판): 80번대 slack 파일을 뺀다 → 앱 안 결재·메일.  · slack(슬랙판): 전부 넣는다 → 슬랙 결재 봇.
//   · 업데이트는 프로젝트 코드를 목록 그대로 통째로 바꾸므로, 목록에 없는 파일은 지워진다(기본판 기관에 슬랙 파일이 생기지 않는다).
//   · 목록에 edition 을 적는다 — 앱의 [업데이트]는 지금 판과 다른 목록이면 거절해야 한다(묶음 8에서 구현, 판 바꾸기는 별도 메뉴).
// ※ 보안: 허용 목록에 맞는 파일만 담는다(.clasprc.json 같은 로그인 파일은 어떤 이름이어도 안 들어감).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALLOW = [/^appsscript\.json$/, /^index\.html$/, /^\d\d_[A-Za-z0-9_]+\.js$/];
const SLACK_ONLY = /^8\d_slack_[A-Za-z0-9_]+\.js$/;
const EDITIONS = ['basic', 'slack'];

function build(root, edition, version, notes) {
  if (EDITIONS.indexOf(edition) < 0) throw new Error('판은 basic 또는 slack 입니다.');
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw new Error('버전은 0.2.0 같은 모양이어야 합니다.');
  const dist = path.join(root, 'dist', edition);
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  const names = fs.readdirSync(root, { withFileTypes: true })
    .filter(d => d.isFile() && ALLOW.some(re => re.test(d.name)))
    .map(d => d.name)
    .filter(n => edition === 'slack' || !SLACK_ONLY.test(n))
    .sort();
  if (!names.includes('appsscript.json')) throw new Error('appsscript.json 이 없습니다.');
  // 기본판에 슬랙 코드가 섞이면 멈춘다(이름 규칙 8x_slack_ 을 벗어난 슬랙 파일·슬랙 코드를 잘못 넣은 경우). 04 설치 파일의 초기화 목록은 속성 이름만 적은 것이라 뺀다.
  if (edition === 'basic') {
    const leak = names.filter(f => /\.js$/.test(f) && /SUNRISING_BOT_(URL|SECRET)|_slackEditionMark_\s*\(\s*\)\s*\{/.test(fs.readFileSync(path.join(root, f), 'utf8').replace(/^.*SETUP_RESET_KEYS.*$/mg, '')));
    if (leak.length) throw new Error('기본판에 슬랙 코드가 들어 있습니다: ' + leak.join(', ') + ' — 슬랙 코드는 8x_slack_ 파일로 옮기세요.');
  }
  if (names.includes('06_version.js') && !/var APP_VERSION = '[^']*';/.test(fs.readFileSync(path.join(root, '06_version.js'), 'utf8'))) throw new Error('06_version.js 에서 APP_VERSION 줄을 찾지 못했습니다.');
  const files = names.map(f => {
    let text = fs.readFileSync(path.join(root, f), 'utf8').replace(/^\uFEFF/, '');          // 파일 머리의 BOM 은 뺀다(appsscript.json 에 있으면 API 가 거절할 수 있음)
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
  } catch (e) { console.error(e.message + '\n사용법: node tools/build_manifest.js <basic|slack> 0.2.0 "변경 안내"'); process.exit(1); }
}
module.exports = { build, SLACK_ONLY };
