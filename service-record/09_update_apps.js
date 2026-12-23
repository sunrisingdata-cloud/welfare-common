// =========================================================================
// 함께 쓰는 앱 업데이트 — 자원봉사자 일지 · 업무 PC · 내 기록 을 이 앱(설정 › 업데이트)에서 바꾼다.
//   왜 여기인가: 세 앱은 로그인 없이 누구나 여는 웹앱이라 화면에 단추를 둘 수 없고, 코드를 바꾸는 권한(script.projects)을 주는 것도 위험하다.
//     Apps Script API 는 같은 계정이 가진 다른 프로젝트의 코드도 바꿀 수 있으므로, 이미 준비가 끝난 서비스기록(표준 클라우드 프로젝트·API 켜기·권한)이 대신한다.
//     세 앱에는 새 권한도, 클라우드 연결도 필요 없다. 이 기능이 없던 때 설치한 사본도 그대로 찾아 바꾼다.
//   순서: ① 서명된 목록 받기(앱마다 <앱>/dist) → ② 배포 계정의 드라이브에서 사본 찾기 → ③ 그 앱이 맞는지 확인 → ④ 코드 교체 → 새 버전 → 웹앱 배포 이동(주소 그대로).
//   사본 확인: 06_version 의 APP_NAME_ID. 없으면(0.1.0 설치본) 00_config 의 지문이 공용 설치본과 같을 때만 — 이름이 비슷한 다른 앱(기관이 따로 만든 앱)은 건드리지 않는다.
//   기관이 더한 파일이 있으면 멈추고, 고친 파일이 있으면 먼저 묻는다. 되돌리기 = 적용 직전 코드 버전 + 배포마다 원래 버전 번호.
//   모든 함수는 '앱을 배포한 계정' 본인만. 스크립트 속성은 이 앱 것만 쓴다(세 앱의 속성·데이터는 읽지도 바꾸지도 않는다).
// =========================================================================
var UPA_ROOT = 'https://raw.githubusercontent.com/sunrisingdata-cloud/welfare-common/main/';
var UPA_BASE_VERSION = '0.1.0';                     // 버전 표시(06_version)가 없던 첫 설치본
var UPA_REQUIRED = ['appsscript', 'index', '00_config', '06_version'];
var UPA_PROP_IDS = 'UPDATE_APP_IDS';                // 찾은 사본 { 앱: [스크립트ID] }
var UPA_PROP_PREV = 'UPDATE_APP_PREV_';             // + 스크립트ID: 되돌리기 정보
var UPA_SCAN_MAX = 150;
var UPA_APPS = [          // sig: 드라이브에서 후보를 고를 때 보는 파일 이름
  { key: 'volunteer', id: 'sunrising-common-volunteer', title: '자원봉사자 일지', sig: ['01_auth', '02_volunteer', '03_journal'] },
  { key: 'member-work', id: 'sunrising-common-member-work', title: '업무 PC', sig: ['00_config', '01_work', '04_setup'] },
  { key: 'member', id: 'sunrising-common-member', title: '내 기록', sig: ['01_auth', '05_sogam', '06_icf'] }
];
// 권한 승인이 걸리는 구글 서비스(tools/apps_manifest.cjs 와 같은 목록) — 새로 쓰기 시작하면 편집기에서 다시 승인해야 한다
var UPA_SERVICES = ['SpreadsheetApp', 'DriveApp', 'DocumentApp', 'MailApp', 'GmailApp', 'CalendarApp', 'UrlFetchApp', 'SlidesApp', 'FormApp', 'ScriptApp'];

function _upaApp_(key) {
  var a = UPA_APPS.filter(function (x) { return x.key === key; })[0];
  if (!a) throw new Error('알 수 없는 앱입니다.');
  return a;
}
function _upaPrefix_(app) { return UPA_ROOT + app.key + '/dist/'; }
// 줄바꿈·앞뒤 빈 줄 차이는 고친 것으로 보지 않는다(편집기에 붙여 넣으며 달라질 수 있다)
function _upaNormHash_(text) { return _sha256Hex_(String(text || '').replace(/\r\n/g, '\n').trim()); }
function _upaServices_(files) {
  var all = files.filter(function (f) { return f.type === 'SERVER_JS'; }).map(function (f) { return f.source || ''; }).join('\n');
  return UPA_SERVICES.filter(function (s) { return new RegExp('\\b' + s + '\\.').test(all); });
}
function _upaFetch_(urls) { return UrlFetchApp.fetchAll(urls.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: false }; })); }

// 목록 + 서명 → { m } 또는 { error }. 서명이 맞지 않으면 내용을 쓰지 않는다(사본 확인에 쓰는 지문도 목록 안에 있으므로).
function _upaParseManifest_(app, res, sigRes) {
  var code = res.getResponseCode();
  if (code === 404) return { error: '아직 나온 업데이트가 없습니다.', none: true };
  if (code !== 200) return { error: '새 버전 목록을 받지 못했습니다(' + code + ').' };
  if (!String(UPDATE_PUBKEY_N)) return { error: '서명 열쇠가 아직 없습니다.' };
  var text = res.getContentText('UTF-8'), m;
  if (sigRes.getResponseCode() !== 200 || !_rsaVerify_(text, sigRes.getContentText('UTF-8'))) return { error: '새 버전 목록의 서명이 맞지 않습니다. 업데이트하지 마세요.' };
  try { m = JSON.parse(text); } catch (e) { return { error: '새 버전 목록을 읽지 못했습니다(형식 오류).' }; }
  var bad = _updCheckManifest_(m, app.id, UPA_REQUIRED);
  if (!bad && (!m.history || !m.history[UPA_BASE_VERSION])) bad = '업데이트 목록에 첫 설치본 정보가 없습니다.';
  return bad ? { error: bad } : { m: m };
}
function _upaManifests_(apps) {
  var urls = [];
  apps.forEach(function (a) { urls.push(_upaPrefix_(a) + 'manifest.json', _upaPrefix_(a) + 'manifest.sig'); });
  var res = _upaFetch_(urls), out = {};
  apps.forEach(function (a, i) { out[a.key] = _upaParseManifest_(a, res[i * 2], res[i * 2 + 1]); });
  return out;
}

// 이 사본이 그 앱인가 → 버전('0.1.0' = 표시 없는 첫 설치본) 또는 ''
function _upaIdentify_(app, files, m) {
  var v = _updFile_(files, '06_version');
  if (v && /var APP_NAME_ID\s*=/.test(v.source || '')) return v.source.indexOf("var APP_NAME_ID = '" + app.id + "';") >= 0 ? _updVerOf_(files) : '';
  var c = _updFile_(files, '00_config');
  return c && _upaNormHash_(c.source) === m.history[UPA_BASE_VERSION]['00_config'] ? UPA_BASE_VERSION : '';
}
// 그 버전의 원래 코드와 달라진 파일(기관이 고친 것). 그 버전의 지문이 없으면 null(모름)
function _upaEdited_(files, version, m) {
  var h = m.history[version];
  if (!h) return null;
  return files.filter(function (f) { return f.type !== 'JSON' && h[f.name] && _upaNormHash_(f.source) !== h[f.name]; }).map(function (f) { return f.name; });
}
// 기관이 더한 파일: 새 목록에도, 그 버전의 원래 코드에도 없는 파일(우리가 없앤 옛 파일은 기관 파일이 아니다)
function _upaExtra_(files, version, m) { var h = m.history[version] || {}; return _updExtraFiles_(files, m).filter(function (n) { return !h[n]; }); }

// 배포한 계정이 가진 단독 스크립트 중에서 세 앱의 사본 찾기 → { 앱: [스크립트ID] }. 먼저 파일 이름만 받아 후보를 고르고, 후보만 코드를 읽는다.
function _upaScan_(mans) {
  var ids = [], it = DriveApp.searchFiles("mimeType = 'application/vnd.google-apps.script' and 'me' in owners and trashed = false"), self = ScriptApp.getScriptId();
  while (it.hasNext() && ids.length < UPA_SCAN_MAX) { var id = it.next().getId(); if (id !== self) ids.push(id); }
  var found = {}, cand = [], tok = ScriptApp.getOAuthToken();
  UPA_APPS.forEach(function (a) { found[a.key] = []; });
  _updApi_('GET', '/content?fields=files(name)');          // 이 앱으로 먼저 확인 — 준비가 안 됐으면(API 꺼짐) 여기서 까닭을 알린다
  for (var i = 0; i < ids.length; i += 10) {
    var part = ids.slice(i, i + 10);
    UrlFetchApp.fetchAll(part.map(function (x) { return { url: UPD_API + x + '/content?fields=files(name)', headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true }; })).forEach(function (r, j) {
      if (r.getResponseCode() !== 200) return;
      var names = (JSON.parse(r.getContentText()).files || []).map(function (f) { return f.name; });
      UPA_APPS.forEach(function (a) { if (mans[a.key].m && a.sig.every(function (n) { return names.indexOf(n) >= 0; })) cand.push({ app: a, id: part[j] }); });
    });
  }
  cand.forEach(function (c) {
    var cur = _updApi_('GET', '/content', null, c.id, [403, 404]);
    if (cur && _upaIdentify_(c.app, cur.files || [], mans[c.app.key].m)) found[c.app.key].push(c.id);
  });
  return found;
}
function _upaSavedIds_() { try { return JSON.parse(_prop_(UPA_PROP_IDS, '')) || null; } catch (e) { return null; } }

// 웹앱 배포(버전이 정해진 것만 — 편집기용 HEAD 배포는 뺀다) → [{ id, version, url, conf, description }]
function _upaDeploys_(scriptId) {
  return (_updApi_('GET', '/deployments?pageSize=50', null, scriptId).deployments || []).map(function (d) {
    var c = d.deploymentConfig || {}, w = (d.entryPoints || []).filter(function (e) { return e.entryPointType === 'WEB_APP' && e.webApp; })[0];
    return w && c.versionNumber ? { id: d.deploymentId, version: c.versionNumber, description: c.description || '', url: w.webApp.url || '', conf: w.webApp.entryPointConfig || {} } : null;
  }).filter(Boolean);
}
function _upaConfKey_(c) { return (c && c.access || '') + '/' + (c && c.executeAs || ''); }
function _upaPrev_(scriptId) { try { return JSON.parse(_prop_(UPA_PROP_PREV + scriptId, '')) || null; } catch (e) { return null; } }

// ── 화면용 ─────────────────────────────────────────────────────────────
// 세 앱의 상태. refind = true 면 드라이브에서 다시 찾는다(처음 한 번은 저절로).
function getAppUpdateStatus(refind) {
  _requireSuperAdmin_();
  if (!_updIsDeployer_() || !_updDeploymentId_()) return { isDeployer: false, apps: [] };
  var mans = _upaManifests_(UPA_APPS), saved = _upaSavedIds_(), usable = UPA_APPS.some(function (a) { return !!mans[a.key].m; });
  if (usable && (refind || !saved)) { saved = _upaScan_(mans); _PROPS_.setProperty(UPA_PROP_IDS, JSON.stringify(saved)); }
  return {
    isDeployer: true,
    apps: UPA_APPS.map(function (a) {
      var man = mans[a.key], out = { key: a.key, title: a.title, error: man.error || '', none: !!man.none, latest: man.m ? man.m.version : '', notes: man.m ? (man.m.notes || []) : [], copies: [] };
      if (!man.m) return out;
      ((saved && saved[a.key]) || []).forEach(function (id) {
        try { var c = _upaCopy_(a, id, man.m); if (c) out.copies.push(c); } catch (e) { out.copies.push({ id: id, name: '', error: String(e.message || e) }); }
      });
      return out;
    })
  };
}
function _upaCopy_(app, id, m) {
  var cur = _updApi_('GET', '/content', null, id, [404]);
  if (!cur) return null;          // 지워진 사본
  var files = cur.files || [], ver = _upaIdentify_(app, files, m), name = '';
  if (!ver) return null;
  try { var f = DriveApp.getFileById(id); if (f.isTrashed()) return null; name = f.getName(); } catch (e) {}
  var have = _upaServices_(files), prev = _upaPrev_(id);
  return { id: id, name: name, version: ver, newer: _updGt_(m.version, ver), edited: _upaEdited_(files, ver, m) || [], extraFiles: _upaExtra_(files, ver, m),
    newServices: (m.services || []).filter(function (s) { return have.indexOf(s) < 0; }), urls: _upaDeploys_(id).map(function (d) { return d.url; }), rollbackTo: prev ? prev.from : '' };
}

// [업데이트] — ok: { edited: 고친 파일이 사라지는 것 확인, reauth: 새 권한 확인 }
function applyAppUpdate(key, scriptId, expectVersion, ok) {
  _updNeedDeployer_();
  var app = _upaApp_(key); ok = ok || {};
  scriptId = _upaKnownId_(app, scriptId);
  _updBegin_();
  var cur = null, moved = [], replaced = false, deps = [];
  try {
    var man = _upaManifests_([app])[key];
    if (!man.m) throw new Error(man.error);
    var m = man.m;
    if (expectVersion && String(expectVersion) !== m.version) throw new Error('업데이트 목록이 바뀌었습니다. 화면을 새로 열어 내용을 다시 확인하세요.');
    cur = _updApi_('GET', '/content', null, scriptId);
    var from = _upaIdentify_(app, cur.files || [], m);
    if (!from) throw new Error(app.title + ' 앱의 사본이 아닙니다. 바꾸지 않았습니다.');
    if (!_updGt_(m.version, from)) throw new Error('이미 최신 버전입니다(' + from + ').');
    var extra = _upaExtra_(cur.files, from, m);
    if (extra.length) throw new Error('기관이 직접 더한 파일이 있어 업데이트를 멈췄습니다(지우지 않았습니다): ' + extra.join(', '));
    var edited = _upaEdited_(cur.files, from, m) || [], have = _upaServices_(cur.files), added = (m.services || []).filter(function (s) { return have.indexOf(s) < 0; });
    if ((edited.length && !ok.edited) || (added.length && !ok.reauth)) return { success: false, needConfirm: true, edited: edited, newServices: added };

    var res = _upaFetch_(m.files.map(function (f) { return _upaPrefix_(app) + f.url; }));
    var files = m.files.map(function (f, i) {
      if (res[i].getResponseCode() !== 200) throw new Error(f.name + ' 파일을 받지 못했습니다(' + res[i].getResponseCode() + ').');
      var text = res[i].getContentText('UTF-8');
      if (_sha256Hex_(text) !== f.sha256) throw new Error(f.name + ' 파일의 지문이 목록과 다릅니다. 적용하지 않았습니다.');
      return { name: f.name, type: f.type, source: text };
    });
    if (_upaIdentify_(app, files, m) !== m.version) throw new Error('목록의 버전과 코드에 적힌 버전이 다릅니다. 적용하지 않았습니다.');

    deps = _upaDeploys_(scriptId);
    var confs = deps.map(function (d) { return _upaConfKey_(d.conf); }).filter(function (k, i, a) { return a.indexOf(k) === i; });
    if (confs.length > 1) throw new Error('웹앱 배포가 여럿이고 액세스 설정이 서로 달라 멈췄습니다. 쓰지 않는 배포를 보관 처리한 뒤 다시 누르세요.');
    var newMan = _updFile_(files, 'appsscript'), nm = JSON.parse(newMan.source), curMan = _updFile_(cur.files, 'appsscript'), cm = curMan ? JSON.parse(curMan.source) : {};
    if (cm.timeZone) nm.timeZone = cm.timeZone;
    // 액세스·실행 계정은 지금 열려 있는 배포와 똑같이(배포를 옮기면 코드에 적힌 값이 쓰이므로)
    if (deps.length && deps[0].conf.access && deps[0].conf.executeAs) nm.webapp = { executeAs: deps[0].conf.executeAs, access: deps[0].conf.access };
    else if (cm.webapp) nm.webapp = cm.webapp;
    newMan.source = JSON.stringify(nm, null, 2);

    var pre = _updApi_('POST', '/versions', { description: 'pre-update ' + from }, scriptId), prev = { from: from, to: m.version, version: pre.versionNumber, deps: {} };
    deps.forEach(function (d) { prev.deps[d.id] = d.version; });
    _PROPS_.setProperty(UPA_PROP_PREV + scriptId, JSON.stringify(prev));          // 중간에 끊겨도 되돌리기가 남게 먼저 기록
    replaced = true;
    _updApi_('PUT', '/content', { files: _updClean_(files) }, scriptId);
    if (deps.length) {
      var ver = _updApi_('POST', '/versions', { description: 'update ' + m.version }, scriptId);
      deps.forEach(function (d) { moved.push(d); _upaMove_(scriptId, d, ver.versionNumber); });
    }
    replaced = false;
    console.log('app update applied', key, from, '->', m.version);
    return { success: true, version: m.version, deployed: deps.length, needReauth: added.length > 0 };
  } catch (e) {
    if (replaced && cur) {          // 코드를 바꾼 뒤 실패 → 코드와 옮긴 배포를 원래대로
      var bad = false;
      try { _updApi_('PUT', '/content', { files: _updClean_(cur.files) }, scriptId); } catch (e2) { bad = true; }
      moved.forEach(function (d) { try { _upaMove_(scriptId, d, d.version, true); } catch (e3) { bad = true; } });
      if (bad) throw new Error(String(e.message || e) + ' (자동 복구도 실패했습니다. 되돌리기를 눌러 주세요.)');
      _PROPS_.deleteProperty(UPA_PROP_PREV + scriptId);
      throw new Error(String(e.message || e) + ' 원래 코드로 되돌려 두었습니다.');
    }
    throw e;
  } finally { _updEnd_(); }
}
// 배포를 그 버전으로. 옮긴 뒤 액세스 설정이 달라졌으면 오류(회원·봉사자가 못 여는 앱이 되지 않게)
function _upaMove_(scriptId, dep, versionNumber, noCheck) {
  var r = _updApi_('PUT', '/deployments/' + dep.id, { deploymentConfig: { scriptId: scriptId, versionNumber: versionNumber, manifestFileName: 'appsscript', description: dep.description } }, scriptId);
  if (noCheck) return;
  var w = ((r && r.entryPoints) || []).filter(function (e) { return e.entryPointType === 'WEB_APP' && e.webApp; })[0], c = w && w.webApp.entryPointConfig;
  if (c && _upaConfKey_(c) !== _upaConfKey_(dep.conf)) throw new Error('배포의 액세스 설정이 달라져 멈췄습니다.');
}
// 화면이 보낸 ID 는 우리가 찾아 둔 사본일 때만 받는다
function _upaKnownId_(app, scriptId) {
  var s = _upaSavedIds_() || {};
  if ((s[app.key] || []).indexOf(String(scriptId)) < 0) throw new Error('찾아 둔 사본이 아닙니다. [앱 다시 찾기]를 누른 뒤 다시 해 주세요.');
  return String(scriptId);
}

// [되돌리기] — 업데이트 직전 코드로, 배포는 저마다 원래 버전 번호로
function rollbackAppUpdate(key, scriptId) {
  _updNeedDeployer_();
  var app = _upaApp_(key);
  scriptId = _upaKnownId_(app, scriptId);
  var prev = _upaPrev_(scriptId);
  if (!prev) throw new Error('되돌릴 이전 버전 기록이 없습니다.');
  _updBegin_();
  try {
    var old = _updApi_('GET', '/content?versionNumber=' + prev.version, null, scriptId);
    if (!old.files || !_updFile_(old.files, 'appsscript') || !_updFile_(old.files, 'index')) throw new Error('이전 버전의 코드를 읽지 못했습니다.');
    // 업데이트가 새로 넣은 파일은 빼고 본다 — 그 밖의 파일이 있으면 기관이 더한 것이므로 멈춘다
    var man = _upaManifests_([app])[key], ours = man.m ? man.m.files.map(function (f) { return f.name; }) : ['06_version'], names = old.files.map(function (f) { return f.name; });
    var extra = (_updApi_('GET', '/content', null, scriptId).files || []).map(function (f) { return f.name; }).filter(function (n) { return names.indexOf(n) < 0 && ours.indexOf(n) < 0; });
    if (extra.length) throw new Error('이전 버전에 없는 파일이 있어 되돌리기를 멈췄습니다(지우지 않았습니다): ' + extra.join(', '));
    _updApi_('PUT', '/content', { files: _updClean_(old.files) }, scriptId);
    _upaDeploys_(scriptId).forEach(function (d) { if (prev.deps[d.id]) _upaMove_(scriptId, d, prev.deps[d.id], true); });
    _PROPS_.deleteProperty(UPA_PROP_PREV + scriptId);
    console.log('app update rolled back', key, prev.from);
    return { success: true, version: prev.from };
  } finally { _updEnd_(); }
}
