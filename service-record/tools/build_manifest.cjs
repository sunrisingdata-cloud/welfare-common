// 업데이트 목록(manifest.json) 만들기 — node tools/build_manifest.cjs <버전> ["변경 안내" ...]
//   → dist/ 에 올릴 파일 사본 + manifest.json. 그 뒤 node tools/sign_manifest.cjs 로 서명(manifest.sig)하고 커밋·push.
//   올릴 파일은 .claspignore 와 같은 기준(루트의 번호 붙은 .js · index.html · appsscript.json)만. 줄바꿈은 LF 로 통일해 지문이 PC 마다 같게 한다.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ALLOW = [/^appsscript\.json$/, /^index\.html$/, /^\d\d_[A-Za-z0-9_]+\.js$/];

function build(root, version, notes, outDir) {
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw new Error('버전은 0.2.0 같은 모양이어야 합니다.');
  const dist = outDir || path.join(root, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  const names = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isFile() && ALLOW.some(re => re.test(d.name))).map(d => d.name).sort();
  if (!names.includes('appsscript.json') || !names.includes('06_version.js')) throw new Error('appsscript.json 또는 06_version.js 가 없습니다.');
  let scopes = [];
  const files = names.map(f => {
    let text = fs.readFileSync(path.join(root, f), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
    if (f === '06_version.js') {
      if (!/var APP_VERSION = '[^']*';/.test(text)) throw new Error('06_version.js 에서 APP_VERSION 줄을 찾지 못했습니다.');
      text = text.replace(/var APP_VERSION = '[^']*';/, "var APP_VERSION = '" + version + "';");
    }
    if (f === 'appsscript.json') scopes = JSON.parse(text).oauthScopes || [];
    const buf = Buffer.from(text, 'utf8');
    fs.writeFileSync(path.join(dist, f), buf);
    const type = f === 'appsscript.json' ? 'JSON' : f.endsWith('.html') ? 'HTML' : 'SERVER_JS';
    return { name: f.replace(/\.(js|html|json)$/, ''), type, url: f, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
  });
  const man = { app: 'sunrising-common-service-record', version, notes: notes || [], oauthScopes: scopes, files };
  fs.writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify(man, null, 2), 'utf8');
  return man;
}

if (require.main === module) {
  try {
    const m = build(path.join(__dirname, '..'), process.argv[2], process.argv.slice(3));
    console.log(m.version + ': 파일 ' + m.files.length + '개 → dist/manifest.json. 다음: node tools/sign_manifest.cjs');
  } catch (e) { console.error(e.message + '\n사용법: node tools/build_manifest.cjs 0.2.0 "변경 안내 1" "변경 안내 2"'); process.exit(1); }
}
module.exports = { build };
