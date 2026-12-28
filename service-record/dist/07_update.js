// =========================================================================
// 앱 안 업데이트 — 웹앱 설정 › 업데이트 화면에서만(시트 메뉴 없음)
//   dist/manifest.json(목록)과 dist/manifest.sig(목록 서명, RSA-SHA256)를 GitHub 에서 받아
//   ① 앱에 든 공개 열쇠로 서명 확인 → ② 목록 안의 파일 지문(SHA-256) 확인 → ③ Apps Script API 로 코드 교체 → 새 버전 → 웹앱 배포를 그 버전으로(주소 그대로).
//   업데이트·되돌리기는 '앱을 배포한 계정' 본인만(구글 이메일이 보이고 배포 계정과 같을 때). 목록 보기는 최고관리자.
//   자동 적용 없음. 데이터 시트·코드 사본 시트를 만들지 않는다. 되돌리기 = 적용 직전 코드로 만든 'pre-update' 버전.
//   기관이 직접 더한 파일(목록에 없는 파일)이 있으면 지우지 않고 멈춘다. 로그에는 버전 번호만.
//   주의: 코드를 바꾸는 순간부터 시간 트리거는 새 코드로 돈다 → 트리거 진입 함수는 구조 업데이트가 남아 있으면 쉰다(_migPending_).
// =========================================================================
var UPD_API = 'https://script.googleapis.com/v1/projects/';
var UPD_NAME_OK = { SERVER_JS: /^\d\d_[A-Za-z0-9_]+$/, HTML: /^index$/, JSON: /^appsscript$/ };
var UPD_EXT = { SERVER_JS: '.js', HTML: '.html', JSON: '.json' };
var UPD_REQUIRED = ['appsscript', 'index', '06_version', '07_update', '08_migrate'];
var _DIGEST_INFO_SHA256_ = '3031300d060960864801650304020105000420';

function _bytesHex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function _sha256Hex_(text) { return _bytesHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)); }
function _modPow_(b, e, m) {
  var r = BigInt(1), zero = BigInt(0), one = BigInt(1), two = BigInt(2);
  b = b % m;
  while (e > zero) { if (e % two === one) r = (r * b) % m; e = e / two; b = (b * b) % m; }
  return r;
}
// RSA PKCS#1 v1.5 + SHA-256 서명 확인(Apps Script 에는 확인 함수가 없어 직접). 공개 지수 65537. 공개 열쇠가 비어 있으면 항상 false.
function _rsaVerify_(text, sigB64) {
  var nHex = String(UPDATE_PUBKEY_N).replace(/^0+/, '');
  if (!nHex) return false;
  var k = Math.ceil(nHex.length / 2), n = BigInt('0x' + nHex), sigHex;
  try { sigHex = _bytesHex_(Utilities.base64Decode(String(sigB64).trim())); } catch (e) { return false; }
  if (!sigHex || sigHex.length !== k * 2) return false;
  var s = BigInt('0x' + sigHex);
  if (s >= n) return false;
  var m = _modPow_(s, BigInt(65537), n).toString(16);
  while (m.length < k * 2) m = '0' + m;
  var pad = k - 3 - (_DIGEST_INFO_SHA256_.length / 2) - 32;
  if (pad < 8) return false;
  return m === '0001' + new Array(pad + 1).join('ff') + '00' + _DIGEST_INFO_SHA256_ + _sha256Hex_(text);
}

// 목록 형식 검사(서명이 맞은 뒤에도 한다) — 오류 문장 또는 ''
//   appId·required 를 비우면 이 앱(서비스기록) 기준. 함께 쓰는 앱(09_update_apps.js)은 그 앱의 것을 넘긴다.
function _updCheckManifest_(m, appId, required) {
  if (!m || m.app !== (appId || APP_NAME_ID)) return '이 앱(' + (appId || '서비스기록') + ')의 업데이트 목록이 아닙니다.';
  required = required || UPD_REQUIRED;
  if (!/^\d+\.\d+\.\d+$/.test(String(m.version || '')) || !Array.isArray(m.files)) return '업데이트 목록의 형식이 맞지 않습니다.';
  var seen = {};
  for (var i = 0; i < m.files.length; i++) {
    var f = m.files[i], re = UPD_NAME_OK[f && f.type];
    // 파일 주소는 이름 + 확장자 그대로만(.. · 다른 폴더 · 다른 호스트 불가)
    if (!re || !re.test(String(f.name || '')) || seen[f.name] || f.url !== f.name + UPD_EXT[f.type] || !/^[0-9a-f]{64}$/.test(String(f.sha256 || '')))
      return '업데이트 목록의 파일 정보가 맞지 않습니다(' + String(f && f.name).slice(0, 40) + ').';
    seen[f.name] = true;
  }
  for (var j = 0; j < required.length; j++) if (!seen[required[j]]) return '업데이트 목록에 꼭 있어야 할 파일(' + required[j] + ')이 없습니다.';
  return '';
}
function _updGt_(a, b) {
  var pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (var i = 0; i < Math.max(pa.length, pb.length); i++) { var d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0; }
  return false;
}
function _updFetchAll_(urls) {
  return UrlFetchApp.fetchAll(urls.map(function (u) {
    if (u.indexOf(UPD_ALLOWED_PREFIX) !== 0) throw new Error('허용된 배포처의 주소가 아닙니다.');
    return { url: u, muteHttpExceptions: true, followRedirects: false };
  }));
}
// 목록+서명 받기 → { m, text, sigOk, reason }. 열쇠가 없거나 서명이 틀려도 목록은 돌려주되(보여 주기만) 적용은 sigOk 가 참일 때만.
function _updLoadManifest_() {
  var r = _updFetchAll_([UPD_MANIFEST_URL, UPD_ALLOWED_PREFIX + 'manifest.sig']);
  if (r[0].getResponseCode() !== 200) throw new Error('새 버전 목록을 받지 못했습니다(' + r[0].getResponseCode() + ').');
  var text = r[0].getContentText('UTF-8'), m;
  try { m = JSON.parse(text); } catch (e) { throw new Error('새 버전 목록을 읽지 못했습니다(형식 오류).'); }
  var bad = _updCheckManifest_(m);
  if (bad) throw new Error(bad);
  var out = { m: m, text: text, sigOk: false, reason: '' };
  if (!String(UPDATE_PUBKEY_N)) out.reason = 'nokey';
  else if (r[1].getResponseCode() !== 200 || !_rsaVerify_(text, r[1].getContentText('UTF-8'))) out.reason = 'badsig';
  else out.sigOk = true;
  return out;
}

// ── 배포 계정·Apps Script API ──────────────────────────────────────────
function _updEmails_() {
  var a = '', e = '';
  try { a = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (x) {}
  try { e = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (x) {}
  return { active: a, deployer: e };
}
// 앱을 배포한 계정 본인인가(이메일이 비면 아님)
function _updIsDeployer_() { var x = _updEmails_(); return !!x.active && x.active === x.deployer; }
function _updDeploymentId_() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  var m = url.match(/\/s\/([^/]+)\/(exec|dev)/);
  return m && m[2] === 'exec' ? m[1] : null;
}
// scriptId 를 비우면 이 앱. okCodes 의 응답이면 오류 대신 null 을 돌려준다.
function _updApi_(method, path, body, scriptId, okCodes) {
  var res = UrlFetchApp.fetch(UPD_API + (scriptId || ScriptApp.getScriptId()) + path, {
    method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: body ? JSON.stringify(body) : undefined
  });
  var code = res.getResponseCode(), txt = res.getContentText();
  if (code >= 300) {
    if (okCodes && okCodes.indexOf(code) >= 0) return null;
    if (code === 403 && /has not been used in project|SERVICE_DISABLED|it is disabled/i.test(txt))
      throw new Error('업데이트 준비가 안 됐습니다: 이 앱에 표준 클라우드 프로젝트가 연결되지 않았거나, 그 프로젝트에서 "Apps Script API" 가 꺼져 있습니다.');
    if (code === 403 && /User has not enabled the Apps Script API/i.test(txt))
      throw new Error('앱을 배포한 계정의 Apps Script API 설정이 꺼져 있습니다. script.google.com/home/usersettings 에서 켠 뒤 다시 누르세요.');
    throw new Error('업데이트 중 오류(' + code + ' ' + String(path).split('/')[1] + '). 잠시 뒤 다시 누르세요.');
  }
  return txt ? JSON.parse(txt) : {};
}
function _updClean_(files) { return files.map(function (f) { return { name: f.name, type: f.type, source: f.source }; }); }
function _updFile_(files, name) { return (files || []).filter(function (f) { return f.name === name; })[0]; }
function _updScopes_(file) { try { return (JSON.parse(file.source).oauthScopes || []); } catch (e) { return []; } }
function _updExtraFiles_(curFiles, m) {
  var names = m.files.map(function (f) { return f.name; });
  return (curFiles || []).map(function (f) { return f.name; }).filter(function (n) { return names.indexOf(n) < 0; });
}
function _updVerOf_(files) { var f = _updFile_(files, '06_version'), r = f && /var APP_VERSION = '([^']*)';/.exec(f.source || ''); return r ? r[1] : ''; }

// 진행 표시: ScriptLock 은 짧게 잡아 표시만 세우고 바로 푼다(저장 함수들이 같은 잠금을 쓰므로 오래 잡으면 직원 저장이 실패한다)
function _updBegin_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error('다른 작업이 실행 중입니다. 잠시 뒤 다시 누르세요.');
  try {
    var t = Number(_prop_(UPD_PROP.RUNNING, '0'));
    if (t && Date.now() - t < 10 * 60 * 1000) throw new Error('업데이트가 이미 진행 중입니다. 잠시 뒤 다시 확인하세요.');
    _PROPS_.setProperty(UPD_PROP.RUNNING, String(Date.now()));
  } finally { lock.releaseLock(); }
}
function _updEnd_() { try { _PROPS_.deleteProperty(UPD_PROP.RUNNING); } catch (e) {} }
function _updNeedDeployer_() {
  _requireSuperAdmin_();
  if (!_updIsDeployer_()) throw new Error('앱을 배포한 계정으로 열어야 합니다.');
  var id = _updDeploymentId_();
  if (!id) throw new Error('배포된 웹앱 주소(/exec)로 열어서 누르세요.');
  return id;
}

// ── 화면용 ─────────────────────────────────────────────────────────────
function getUpdateStatus() {
  _requireSuperAdmin_();
  var em = _updEmails_();
  var out = { current: APP_VERSION, canView: !!em.active, isDeployer: _updIsDeployer_(), onExec: !!_updDeploymentId_(), keyMissing: !String(UPDATE_PUBKEY_N),
    pendingMig: _migPending_(), canRollback: !!_prop_(UPD_PROP.PREV_VERSION_NUMBER), last: null };
  try { out.last = _prop_(UPD_PROP.LAST) ? JSON.parse(_prop_(UPD_PROP.LAST)) : null; } catch (e) {}
  if (!out.canView) { out.error = '구글 계정 이메일이 확인되지 않습니다. 구글 계정으로 로그인한 상태에서 열어 주세요.'; return out; }
  try {
    var got = _updLoadManifest_(), m = got.m;
    out.latest = m.version; out.newer = _updGt_(m.version, APP_VERSION); out.notes = got.sigOk ? (m.notes || '') : ''; out.sigOk = got.sigOk; out.sigReason = got.reason;   // 서명이 틀린 목록의 안내문은 보여 주지 않는다
    if (out.newer && out.isDeployer) {          // 권한 범위·기관 추가 파일 비교는 코드를 읽을 수 있는 배포 계정에서만
      try {
        var cur = _updApi_('GET', '/content'), curMan = _updFile_(cur.files, 'appsscript'), old = curMan ? _updScopes_(curMan) : [];
        out.addedScopes = (m.oauthScopes || []).filter(function (s) { return old.indexOf(s) < 0; });
        out.extraFiles = _updExtraFiles_(cur.files, m);
      } catch (e) { out.prepError = String(e.message || e); }
    }
  } catch (e) { out.error = String(e.message || e); }
  return out;
}

// [업데이트] — 앱을 배포한 계정 본인만
function applyUpdate(expectVersion, okReauth) {
  var depId = _updNeedDeployer_();
  if (!String(UPDATE_PUBKEY_N)) throw new Error('서명 열쇠가 아직 없습니다. 업데이트를 적용할 수 없습니다.');
  _updBegin_();
  var replaced = false, cur = null;
  try {
    var got = _updLoadManifest_(), m = got.m;
    if (!got.sigOk) throw new Error('업데이트 목록의 서명이 맞지 않습니다. 적용하지 않았습니다.');
    if (expectVersion && String(expectVersion) !== m.version) throw new Error('업데이트 목록이 바뀌었습니다. 화면을 새로 열어 내용을 다시 확인하세요.');
    if (!_updGt_(m.version, APP_VERSION)) throw new Error('이미 최신 버전입니다(' + APP_VERSION + ').');
    var res = _updFetchAll_(m.files.map(function (f) { return UPD_ALLOWED_PREFIX + f.url; }));
    var files = m.files.map(function (f, i) {
      if (res[i].getResponseCode() !== 200) throw new Error(f.name + ' 파일을 받지 못했습니다(' + res[i].getResponseCode() + ').');
      var text = res[i].getContentText('UTF-8');
      if (_sha256Hex_(text) !== f.sha256) throw new Error(f.name + ' 파일의 지문이 목록과 다릅니다. 적용하지 않았습니다.');
      return { name: f.name, type: f.type, source: text };
    });
    if (_updVerOf_(files) !== m.version) throw new Error('목록의 버전과 코드에 적힌 버전이 다릅니다. 적용하지 않았습니다.');
    var newMan = _updFile_(files, 'appsscript'), nm = JSON.parse(newMan.source);
    if ((nm.oauthScopes || []).slice().sort().join('|') !== (m.oauthScopes || []).slice().sort().join('|')) throw new Error('목록의 권한 범위와 appsscript.json 이 다릅니다. 적용하지 않았습니다.');

    cur = _updApi_('GET', '/content');
    if (_updVerOf_(cur.files) !== APP_VERSION) throw new Error('그 사이 다른 업데이트가 끝났습니다. 화면을 새로 열어 주세요.');
    var extra = _updExtraFiles_(cur.files, m);
    if (extra.length) throw new Error('기관이 직접 더한 파일이 있어 업데이트를 멈췄습니다(지우지 않았습니다): ' + extra.join(', '));
    var curMan = _updFile_(cur.files, 'appsscript'), cm = curMan ? JSON.parse(curMan.source) : {};
    if (cm.timeZone) nm.timeZone = cm.timeZone;          // 기관이 바꾼 시간대·웹앱 설정은 살린다
    if (cm.webapp) nm.webapp = cm.webapp;
    newMan.source = JSON.stringify(nm, null, 2);
    var old = _updScopes_(curMan || { source: '{}' }), added = (nm.oauthScopes || []).filter(function (s) { return old.indexOf(s) < 0; });
    if (added.length && !okReauth) return { success: false, needReauthConfirm: true, addedScopes: added };
    var deps = (_updApi_('GET', '/deployments').deployments || []).map(function (d) { return d.deploymentId; });
    if (deps.indexOf(depId) < 0) throw new Error('지금 연 웹앱의 배포를 찾지 못했습니다. 배포 관리 화면의 웹앱 주소로 열어 다시 누르세요.');

    var pre = _updApi_('POST', '/versions', { description: 'pre-update ' + APP_VERSION });          // 되돌리기용: 적용 직전 코드
    _PROPS_.setProperty(UPD_PROP.PREV_VERSION_NUMBER, String(pre.versionNumber));   // 중간에 끊겨도 되돌리기가 남게 바로 기록
    replaced = true;
    _updApi_('PUT', '/content', { files: _updClean_(files) });
    var ver = _updApi_('POST', '/versions', { description: 'update ' + m.version });
    var dep = _updApi_('GET', '/deployments/' + depId);
    _updApi_('PUT', '/deployments/' + depId, { deploymentConfig: { scriptId: ScriptApp.getScriptId(), versionNumber: ver.versionNumber, manifestFileName: 'appsscript',
      description: (dep.deploymentConfig && dep.deploymentConfig.description) || ('v' + m.version) } });
    replaced = false;
    _PROPS_.setProperty(UPD_PROP.LAST, JSON.stringify({ from: APP_VERSION, to: m.version, at: new Date().toISOString() }));
    console.log('update applied', APP_VERSION, '->', m.version);
    return { success: true, version: m.version, needReauth: added.length > 0 };
  } catch (e) {
    if (replaced && cur) {          // 코드를 바꾼 뒤 버전·배포가 실패 → 코드를 원래대로(웹앱은 옛 배포 그대로)
      try { _updApi_('PUT', '/content', { files: _updClean_(cur.files) }); } catch (e2) { throw new Error(String(e.message || e) + ' (코드 자동 복구도 실패했습니다. 되돌리기를 눌러 주세요.)'); }
    }
    throw e;
  } finally { _updEnd_(); }
}

// [되돌리기] — 앱을 배포한 계정 본인만. 적용 직전 코드(pre-update 버전)를 다시 올리고 웹앱 배포를 그 버전으로.
function rollbackUpdate() {
  var depId = _updNeedDeployer_();
  var prev = Number(_prop_(UPD_PROP.PREV_VERSION_NUMBER, '0'));
  if (!prev) throw new Error('되돌릴 이전 버전 기록이 없습니다.');
  _updBegin_();
  try {
    var old = _updApi_('GET', '/content?versionNumber=' + prev);
    if (!old.files || !_updFile_(old.files, 'appsscript') || !_updFile_(old.files, 'index')) throw new Error('이전 버전의 코드를 읽지 못했습니다.');
    var v = _updVerOf_(old.files), oldNames = old.files.map(function (f) { return f.name; });
    // 업데이트가 새로 넣은 파일은 빼고 본다(적용할 때 prev 바로 다음 번호로 새 버전을 남긴다) — 그 밖의 파일이 있으면 기관이 더한 것이므로 멈춘다
    var put = null; try { put = _updApi_('GET', '/content?versionNumber=' + (prev + 1)); } catch (e) {}
    var ours = put && _updVerOf_(put.files) === APP_VERSION ? put.files.map(function (f) { return f.name; }) : [];
    var added = (_updApi_('GET', '/content').files || []).map(function (f) { return f.name; }).filter(function (n) { return oldNames.indexOf(n) < 0 && ours.indexOf(n) < 0; });
    if (added.length) throw new Error('이전 버전에 없는 파일이 있어 되돌리기를 멈췄습니다(지우지 않았습니다): ' + added.join(', '));
    _updApi_('PUT', '/content', { files: _updClean_(old.files) });
    var ver = _updApi_('POST', '/versions', { description: 'rollback to ' + (v || prev) });
    var dep = _updApi_('GET', '/deployments/' + depId);
    _updApi_('PUT', '/deployments/' + depId, { deploymentConfig: { scriptId: ScriptApp.getScriptId(), versionNumber: ver.versionNumber, manifestFileName: 'appsscript',
      description: (dep.deploymentConfig && dep.deploymentConfig.description) || ('rollback ' + (v || prev)) } });
    _PROPS_.deleteProperty(UPD_PROP.PREV_VERSION_NUMBER);
    console.log('update rolled back to', v || prev);
    return { success: true, version: v };
  } finally { _updEnd_(); }
}

// 구조 업데이트 — 최고관리자, 여러 번 눌러도 같은 결과
function runUpdateMigrations() {
  _requireSuperAdmin_();
  var todo = _migTodo_();
  if (!todo.length) return { success: true, applied: 0, now: _migNow_() };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { throw new Error('다른 작업이 실행 중입니다. 잠시 뒤 다시 해 주세요.'); }   // waitLock 은 값을 안 돌려주고 실패하면 던진다
  try {
    var ss = _ss_('데이터_SS_ID');
    todo.forEach(function (m) { m.run(ss); _PROPS_.setProperty(UPD_PROP.SCHEMA_VERSION, String(m.n)); });
    return { success: true, applied: todo.length, now: _migNow_() };
  } finally { lock.releaseLock(); }
}
