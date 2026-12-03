// =========================================================================
// 앱 안 업데이트 (공용판 묶음 8, 2026-12-01 — 시험판 20_update.js 를 합치고 Opus 검토 반영)
//   Apps Script API 로 이 프로젝트의 코드를 업데이트 목록(manifest.json)의 파일로 통째로 바꾸고, 기존 웹앱 배포를 새 버전으로 옮긴다(주소 그대로).
//   시트 메뉴 '인사·회계 › 업데이트 …' 에서만(마스터 관리자, 운영 시트에서). 웹 화면·트리거에서 부르면 아무것도 하지 않고 멈춘다(_updGuard_).
//   안전 장치: 메뉴·운영 시트·마스터 확인 → 주소(https, 허용 주소) → 목록의 앱·판·파일 이름·종류·버전 확인 → 지문(SHA-256) 대조 →
//             보안 설정 변경·지워지는 파일 경고 → 사용자 확인 → (잠금) 코드 스냅샷(시트에 보관) → 시트 백업 사본 → 교체 → 새 버전 → 배포 옮기기
//             → 그 뒤에만 되돌리기 정보 저장. 중간 실패 시 스냅샷으로 자동 복구.
//   판(basic/slack): 목록의 edition 이 지금 판(_appEdition_)과 다르면 [업데이트 적용]은 거절 — 판은 [판 바꾸기]로만 바꾼다.
//   주의: 코드를 바꾸는 순간부터 시간 트리거·시트 메뉴는 새 코드로 돈다. 그래서 트리거 진입 함수는 구조 업데이트가 남아 있으면 건너뛴다(_migPending_, 08_migrate.js).
//   ※ 실제 구글 계정에서 아직 시험하지 않았다(Apps Script API 사용 설정, 기본 클라우드 프로젝트의 API 허용, 교체 뒤 속성·트리거·실행 계정 유지).
// =========================================================================
var UPD_API = 'https://script.googleapis.com/v1/projects/';
var UPD_SNAP_SHEET = '업데이트스냅샷';            // 되돌리기용 코드 사본(코드·appsscript.json 만 — 비밀값 없음). 다른 마스터도 되돌릴 수 있게 드라이브 개인 파일 대신 이 시트에 둔다
var UPD_SNAP_CHUNK = 40000;
var UPD_SNAP_KEEP = 2;                           // 최근 사본 몇 개를 남길지
var UPD_NAME_OK = { SERVER_JS: /^\d\d_[A-Za-z0-9_]+$/, HTML: /^index$/, JSON: /^appsscript$/ };

function _updApi_(method, path, body) {
  var res = UrlFetchApp.fetch(UPD_API + path, {
    method: method, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: body ? JSON.stringify(body) : undefined, muteHttpExceptions: true
  });
  var code = res.getResponseCode(), text = res.getContentText();
  if (code >= 300) {
    // 2026-12-01 시범에서 확인: 앱에 자동으로 붙는 '기본' 클라우드 프로젝트는 아무도 API 를 켤 수 없다 → 기관이 만든 '표준' 클라우드 프로젝트를 연결해야 한다(설치 안내 '클라우드 연결').
    var hint = '';
    if (code === 403 && /has not been used in project|it is disabled/i.test(text)) hint = '\n\n※ 이 앱에 연결된 구글 클라우드 프로젝트에서 Apps Script API 가 꺼져 있습니다. 설치 안내의 "클라우드 프로젝트 연결"을 마쳤는지 확인해 주세요(Apps Script 편집기 › 프로젝트 설정 › GCP 프로젝트가 "표준"이어야 합니다). 연결했다면 그 프로젝트에서 Apps Script API 를 "사용"으로 켜 주세요.';
    else if (code === 403 && /User has not enabled the Apps Script API/i.test(text)) hint = '\n\n※ 업데이트를 실행하는 계정의 Apps Script API 사용 설정이 꺼져 있습니다: https://script.google.com/home/usersettings 에서 켜 주세요.';
    throw new Error('Apps Script API ' + code + ': ' + text.slice(0, 400) + hint);
  }
  return text ? JSON.parse(text) : {};
}
function _updClean_(files) { return files.map(function (f) { return { name: f.name, type: f.type, source: f.source }; }); }
function _updHost_(url) { var m = /^https:\/\/([^\/?#@]+)(?:[\/?#]|$)/.exec(String(url || '')); return m ? m[1].toLowerCase() : ''; }
function _updFetch_(url) { return UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: false }); }          // 다른 주소로 넘겨 주는 응답은 따라가지 않는다

// 목록 읽기 → { m, base, host }
function _updManifest_() {
  var url = String(_updProps_().getProperty(UPD_PROP.MANIFEST_URL) || '').trim();
  if (!url) throw new Error('업데이트 주소(스크립트 속성 UPDATE_MANIFEST_URL)가 없습니다. 설치 안내에 따라 넣어 주세요.');
  var host = _updHost_(url);
  if (!host) throw new Error('업데이트 주소는 https 로 시작해야 합니다.');
  if (UPD_ALLOWED_PREFIXES.length && !UPD_ALLOWED_PREFIXES.some(function (p) { return url.indexOf(p) === 0; })) throw new Error('허용된 배포처의 업데이트 주소가 아닙니다. 설치 안내의 주소를 그대로 넣어 주세요.');
  var res = _updFetch_(url);
  if (res.getResponseCode() !== 200) throw new Error('새 버전 목록을 받지 못했습니다(' + res.getResponseCode() + ').');
  var m; try { m = JSON.parse(res.getContentText()); } catch (e) { throw new Error('새 버전 목록을 읽지 못했습니다(형식 오류).'); }
  if (!m || m.app !== APP_NAME_ID) throw new Error('이 앱(인사·회계)의 업데이트 목록이 아닙니다. 업데이트 주소를 확인해 주세요.');
  if (['basic', 'slack'].indexOf(m.edition) < 0 || !/^\d+\.\d+\.\d+$/.test(String(m.version || '')) || !Array.isArray(m.files)) throw new Error('업데이트 목록의 형식이 맞지 않습니다.');
  var seen = {};
  m.files.forEach(function (f) {          // 목록 안의 파일 정보 확인(이름 규칙·종류·한 번씩)
    var re = UPD_NAME_OK[f && f.type];
    if (!re || !re.test(String(f.name || '')) || seen[f.name]) throw new Error('업데이트 목록의 파일 정보가 맞지 않습니다(' + String(f && f.name).slice(0, 40) + ').');
    seen[f.name] = true;
  });
  if (!seen.appsscript || !seen.index || !seen['06_version']) throw new Error('업데이트 목록에 꼭 있어야 할 파일(appsscript·index·06_version)이 없습니다.');
  return { m: m, base: url.replace(/[^\/]*$/, ''), host: host };
}
// 파일 주소: 상대 경로는 목록 주소 기준, 절대 주소는 같은 호스트(https)만
function _updFileUrl_(u, base, host) {
  u = String(u || '');
  if (!u) throw new Error('파일 주소가 비어 있습니다.');
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) { if (_updHost_(u) !== host) throw new Error('목록과 다른 주소의 파일은 받을 수 없습니다.'); return u; }
  if (u.indexOf('..') >= 0) throw new Error('파일 주소에 .. 을 쓸 수 없습니다.');
  return base + u;
}
function _updSha_(bytes) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(function (b) { return ((b < 0 ? b + 256 : b) + 0x100).toString(16).slice(1); }).join(''); }
function _updGt_(a, b) {
  var pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (var i = 0; i < Math.max(pa.length, pb.length); i++) { var d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0; }
  return false;
}
function _updEditionName_(e) { return e === 'slack' ? '슬랙판(슬랙 결재)' : '기본판(앱 결재)'; }
// 새 appsscript.json 에서 바뀌는 보안 설정(권한 범위·웹앱 접근/실행 계정)
function _updManifestChanges_(curFiles, newFiles) {
  var get = function (files) { var f = files.filter(function (x) { return x.name === 'appsscript'; })[0]; try { return f ? JSON.parse(f.source) : {}; } catch (e) { return {}; } };
  var cur = get(curFiles), nw = get(newFiles), out = [];
  var sc = function (a) { return (a || []).slice().sort().join('|'); };
  if (sc(cur.oauthScopes) !== sc(nw.oauthScopes)) out.push('- 요청하는 권한 범위가 바뀝니다. 적용 뒤 웹앱을 배포한 사람과 자동 실행(트리거)을 만든 사람이 시트에서 메뉴를 한 번 눌러 권한을 다시 허용해야 웹앱·자동 실행이 다시 돕니다.');
  var w = function (x) { return JSON.stringify([(x.webapp || {}).access || '', (x.webapp || {}).executeAs || '']); };
  if (w(cur) !== w(nw)) out.push('- 웹앱 접근·실행 계정 설정이 바뀝니다: (' + ((cur.webapp || {}).access || '-') + ' / ' + ((cur.webapp || {}).executeAs || '-') + ') → (' + ((nw.webapp || {}).access || '-') + ' / ' + ((nw.webapp || {}).executeAs || '-') + ')');
  return out;
}
// 시트 전체 백업 사본. 사본에도 앱이 붙어 따라오므로 이름에 '열지 말 것'을 적는다(사본에서 메뉴를 눌러도 _updGuard_ 가 막는다).
function _updBackupSheet_(why) {
  var ss = SpreadsheetApp.openById(SS_ID);
  var stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd-HHmmss');
  return ss.copy(ss.getName() + ' [백업 ' + why + ' ' + stamp + ' — 열지 말 것]').getName();
}
// 코드 사본을 시트에 보관(조각) → 사본 ID / 읽기
function _updSnapSave_(snap) {
  var sh = _ensureSheet_(UPD_SNAP_SHEET, ['사본ID', '순번', '내용']);
  var id = 'S' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMddHHmmss') + '-' + APP_VERSION;
  var text = JSON.stringify({ files: _updClean_(snap.files || []) }), rows = [];
  for (var i = 0, n = 0; i < text.length; i += UPD_SNAP_CHUNK, n++) rows.push([id, n, text.slice(i, i + UPD_SNAP_CHUNK)]);
  var last = sh.getLastRow();
  sh.getRange(last + 1, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
  // 오래된 사본 정리(최근 UPD_SNAP_KEEP 개만)
  var all = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var ids = []; all.forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); });
  var drop = ids.slice(0, Math.max(0, ids.length - UPD_SNAP_KEEP));
  if (drop.length) { var rn = []; all.forEach(function (x, i) { if (drop.indexOf(x) >= 0) rn.push(i + 2); }); _deleteRowsGrouped_(sh, rn); }
  try { sh.hideSheet(); } catch (e) {}
  return id;
}
function _updSnapLoad_(id) {
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName(UPD_SNAP_SHEET);
  if (!sh || sh.getLastRow() < 2) return null;
  var parts = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(function (r) { return String(r[0]) === String(id); }).sort(function (a, b) { return a[1] - b[1]; });
  if (!parts.length) return null;
  try { return JSON.parse(parts.map(function (r) { return String(r[2]); }).join('')); } catch (e) { return null; }
}
// 판을 바꾸기 전에 알릴 것: 진행 중인 앱 결재, 결재 중인 출근부
function _updPendingInfo_() {
  var n = 0, ac = 0;
  try { n = _apAll_().filter(function (x) { return x.j.state === '진행'; }).length; } catch (e) {}
  try { ac = _acRows_().filter(function (r) { var j = _acJson_(r['결재JSON'], {}) || {}; return !String(r['해제일시'] || '') && j.state === '진행'; }).length; } catch (e) {}
  return { app: n, attClose: ac };
}
// 시트 메뉴에서만 · 운영 시트에서만(백업 사본에서 누르면 운영 시트를 건드리게 되므로) · 마스터 관리자만 → ui | null
function _updGuard_(title) {
  var ui = _setupUi_();
  if (!ui) throw new Error('이 기능은 구글 시트의 메뉴(인사·회계)에서만 실행할 수 있습니다.');
  var here = ''; try { here = SpreadsheetApp.getActiveSpreadsheet().getId(); } catch (e) {}
  if (!SS_ID || here !== SS_ID) { ui.alert(title, '이 시트는 앱의 운영 시트가 아닙니다(백업 사본이거나 아직 처음 설정 전). 운영 시트에서 실행해 주세요.', ui.ButtonSet.OK); return null; }
  var ok = false; try { ok = isMaster_() === true; } catch (e) {}
  if (!ok) { ui.alert(title, '마스터 관리자만 할 수 있습니다.', ui.ButtonSet.OK); return null; }
  return ui;
}

function updateCheck() {
  var ui = _updGuard_('업데이트 확인'); if (!ui) return;
  try {
    var m = _updManifest_().m, ed = _appEdition_();
    var msg = '지금 버전: ' + APP_VERSION + ' · ' + _updEditionName_(ed) + '\n목록 버전: ' + m.version + ' · ' + _updEditionName_(m.edition);
    if (m.edition !== ed) msg += '\n\n⚠ 업데이트 주소가 다른 판의 목록을 가리킵니다. [업데이트 적용]은 하지 않습니다. 판을 바꾸려는 것이면 [판 바꾸기]를 쓰세요.';
    else msg += _updGt_(m.version, APP_VERSION) ? '\n\n업데이트할 수 있습니다.' : '\n\n최신입니다.';
    if (m.notes) msg += '\n\n변경 안내:\n' + String(m.notes).slice(0, 800);
    ui.alert('업데이트 확인', msg, ui.ButtonSet.OK);
  } catch (e) { ui.alert('업데이트 확인 실패', String(e.message || e), ui.ButtonSet.OK); }
}
function updateApply() { return _updRun_('update'); }
function updateSwitchEdition() { return _updRun_('switch'); }

// mode: 'update' = 같은 판의 새 버전만 / 'switch' = 다른 판의 목록으로 바꾸기(같거나 새 버전)
function _updRun_(mode) {
  var title = mode === 'update' ? '업데이트 적용' : '판 바꾸기';
  var ui = _updGuard_(title); if (!ui) return { success: false, reason: 'guard' };
  var scriptId = ScriptApp.getScriptId(), lock = null, replaced = false, snapshot = null;
  try {
    var got = _updManifest_(), m = got.m, ed = _appEdition_();
    if (mode === 'update') {
      if (m.edition !== ed) { ui.alert(title, '업데이트 주소가 ' + _updEditionName_(m.edition) + ' 목록입니다. 이 기관은 ' + _updEditionName_(ed) + '이라 적용하지 않았습니다.\n주소가 잘못됐다면 스크립트 속성 UPDATE_MANIFEST_URL 을 고치고, 판을 바꾸려는 것이면 [판 바꾸기]를 쓰세요.', ui.ButtonSet.OK); return { success: false, reason: 'edition' }; }
      if (!_updGt_(m.version, APP_VERSION)) { ui.alert(title, '이미 최신 버전입니다(' + APP_VERSION + ').', ui.ButtonSet.OK); return { success: false, reason: 'latest' }; }
    } else {
      if (m.edition === ed) { ui.alert(title, '업데이트 주소가 지금과 같은 판(' + _updEditionName_(ed) + ')의 목록입니다. 먼저 스크립트 속성 UPDATE_MANIFEST_URL 을 바꿀 판의 목록 주소로 고쳐 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'same-edition' }; }
      if (_updGt_(APP_VERSION, m.version)) { ui.alert(title, '바꿀 판의 목록(' + m.version + ')이 지금 버전(' + APP_VERSION + ')보다 오래됐습니다. 그 판의 새 목록이 나온 뒤에 바꿔 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'older' }; }
    }
    var depId = _updProps_().getProperty(UPD_PROP.DEPLOYMENT_ID);
    if (!depId) throw new Error('웹앱 배포 ID(스크립트 속성 DEPLOYMENT_ID)가 없습니다. 설치 안내에 따라 넣어 주세요.');

    // 1) 새 파일 받기 + 지문 대조(하나라도 틀리면 아무것도 바꾸지 않음)
    var files = m.files.map(function (f) {
      var r = _updFetch_(_updFileUrl_(f.url, got.base, got.host));
      if (r.getResponseCode() !== 200) throw new Error(f.name + ' 파일을 받지 못했습니다(' + r.getResponseCode() + ').');
      if (_updSha_(r.getContent()) !== String(f.sha256 || '').toLowerCase()) throw new Error(f.name + ' 파일의 지문이 목록과 다릅니다. 중단합니다.');
      return { name: f.name, type: f.type, source: r.getContentText('UTF-8') };
    });
    var hasSlack = files.some(function (f) { return /^8\d_slack_/.test(f.name); });
    if ((m.edition === 'slack') !== hasSlack) throw new Error('목록의 판 표시와 파일 구성이 맞지 않습니다. 중단합니다.');
    var vf = files.filter(function (f) { return f.name === '06_version'; })[0], vm = /var APP_VERSION = '([^']*)';/.exec(vf.source);
    if (!vm || vm[1] !== m.version) throw new Error('목록의 버전과 코드에 적힌 버전이 다릅니다. 중단합니다.');

    // 2) 지금 코드와 비교 → 보안 설정 변경·지워지는 파일 경고 → 확인
    var cur = _updApi_('GET', scriptId + '/content');
    var warn = _updManifestChanges_(cur.files || [], files);
    var gone = (cur.files || []).map(function (f) { return f.name; }).filter(function (n) { return !files.some(function (f) { return f.name === n; }); });
    var msg = mode === 'update' ? APP_VERSION + ' → ' + m.version + ' 로 바꿉니다.' : _updEditionName_(ed) + ' → ' + _updEditionName_(m.edition) + ' (' + m.version + ') 으로 바꿉니다.';
    if (mode === 'switch') {
      var pi = _updPendingInfo_();
      msg += '\n\n' + (m.edition === 'slack'
        ? '· 바꾼 뒤에는 휴가·외근을 슬랙으로만 신청합니다(앱 신청 메뉴가 사라짐). 진행 중인 앱 결재 ' + pi.app + '건은 결재함에서 끝까지 처리할 수 있습니다.\n· 출근부 확정은 슬랙 결재 봇으로 올라갑니다 — 슬랙 결재 봇 주소·비밀값(스크립트 속성 두 개, 슬랙판 설치 안내 참고)을 넣어야 합니다.'
        : '· 바꾼 뒤에는 휴가·외근을 앱에서 신청합니다. 슬랙 결재 봇은 더 이상 이 앱을 부르지 않습니다.' + (pi.attClose ? '\n· 결재 중인 출근부 ' + pi.attClose + '건은 슬랙 봇이 마저 처리하거나, 출근부 화면에서 회수한 뒤 다시 확정하세요.' : ''));
    }
    if (gone.length) msg += '\n\n⚠ 새 목록에 없는 파일은 지워집니다: ' + gone.join(', ');
    if (warn.length) msg += '\n\n⚠ 보안 관련 설정이 바뀝니다. 내용을 확인하세요.\n' + warn.join('\n');
    msg += '\n\n먼저 코드와 시트를 백업합니다. 적용 뒤 메뉴 [구조 업데이트 실행]까지 마쳐야 자동 실행(새벽 휴가 부여 등)이 다시 돕니다.';
    if (ui.alert(title, msg + '\n\n진행할까요?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return { success: false, reason: 'cancelled' };

    // 3) 잠금(확인창을 기다리는 동안은 잠그지 않는다) → 잠근 뒤 코드를 다시 받아 사본 → 백업 → 교체 → 새 버전 → 배포 옮기기
    lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) { lock = null; ui.alert(title, '다른 작업이 실행 중입니다. 잠시 뒤 다시 해 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'locked' }; }
    snapshot = _updApi_('GET', scriptId + '/content');
    // 확인 창을 띄운 사이 다른 업데이트(두 번 누름·다른 마스터)가 먼저 끝났으면 멈춘다 — 그대로 가면 같은 버전을 또 올리고 '이전 버전' 기록이 새 버전을 가리켜 되돌리기가 안 된다(2026-12-01 시범에서 실제로 생김)
    var sv = (snapshot.files || []).filter(function (f) { return f.name === '06_version'; })[0], svm = sv && /var APP_VERSION = '([^']*)';/.exec(sv.source || '');
    if (!svm || svm[1] !== APP_VERSION) { ui.alert(title, '그 사이 다른 업데이트가 먼저 끝났습니다(지금 코드 ' + (svm ? svm[1] : '?') + '). 아무것도 바꾸지 않았습니다. 시트를 새로고침한 뒤 [업데이트 확인]으로 지금 버전을 확인해 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'raced' }; }
    var snapId = _updSnapSave_(snapshot);
    var backupName = _updBackupSheet_(mode === 'update' ? '업데이트 전' : '판 바꾸기 전');
    var dep = _updApi_('GET', scriptId + '/deployments/' + depId), prevVer = String((dep.deploymentConfig || {}).versionNumber || '');

    _updApi_('PUT', scriptId + '/content', { files: _updClean_(files) });
    replaced = true;
    var ver = _updApi_('POST', scriptId + '/versions', { description: (mode === 'update' ? 'update ' : 'switch ' + m.edition + ' ') + m.version });
    _updApi_('PUT', scriptId + '/deployments/' + depId, { deploymentConfig: { scriptId: scriptId, versionNumber: ver.versionNumber, manifestFileName: 'appsscript', description: 'v' + m.version + ' ' + m.edition } });
    replaced = false;
    _updProps_().setProperty(UPD_PROP.BACKUP_FILE_ID, snapId);          // 끝까지 성공한 뒤에만 되돌리기 정보를 바꾼다(중간 실패면 지난번 정보가 그대로 남는다)
    _updProps_().setProperty(UPD_PROP.PREV_VERSION_NUMBER, prevVer);
    ui.alert(title + ' 완료', m.version + ' (' + _updEditionName_(m.edition) + ') 을 적용했습니다.\n백업 사본: ' + backupName + '\n\n지금 시트를 새로고침한 뒤 메뉴 [구조 점검(미리보기)] → [구조 업데이트 실행]을 눌러 주세요. 그 전에는 자동 실행이 쉬습니다.', ui.ButtonSet.OK);
    return { success: true, version: m.version, edition: m.edition };
  } catch (e) {
    var extra = '';
    if (replaced && snapshot) {          // 코드를 바꾼 뒤 버전·배포가 실패 → 메뉴·트리거(새 코드)와 웹앱(옛 배포)이 어긋나지 않게 되돌린다
      try { _updApi_('PUT', scriptId + '/content', { files: _updClean_(snapshot.files || []) }); extra = '\n\n코드를 업데이트 전 상태로 자동 복구했습니다.'; }
      catch (e2) { extra = '\n\n⚠ 자동 복구도 실패했습니다. 메뉴 [이전 버전으로 되돌리기]를 눌러 주세요. (' + String(e2.message || e2).slice(0, 200) + ')'; }
    }
    ui.alert('업데이트 중단', String(e.message || e) + extra, ui.ButtonSet.OK);
    return { success: false, reason: 'error', message: String(e.message || e), restored: extra.indexOf('복구했습니다') >= 0 };
  } finally { if (lock) lock.releaseLock(); }
}

// 되돌리기: 코드 사본을 먼저 읽고 → 코드를 되돌린 뒤 → 웹앱 배포를 직전 버전으로(중간에 실패해도 웹앱과 코드가 어긋난 채 남지 않게)
function updateRollback() {
  var ui = _updGuard_('되돌리기'); if (!ui) return { success: false, reason: 'guard' };
  try {
    var p = _updProps_(), prev = Number(p.getProperty(UPD_PROP.PREV_VERSION_NUMBER) || 0), snapId = p.getProperty(UPD_PROP.BACKUP_FILE_ID), depId = p.getProperty(UPD_PROP.DEPLOYMENT_ID);
    if (!prev || !depId) { ui.alert('되돌리기', '되돌릴 이전 버전 기록이 없습니다.', ui.ButtonSet.OK); return { success: false, reason: 'none' }; }
    var snap = snapId ? _updSnapLoad_(snapId) : null;
    var ask = '웹앱을 이전 버전(' + prev + ')으로 되돌립니다.' + (snap ? ' 편집기 코드(자동 실행·시트 메뉴가 쓰는 코드)도 함께 되돌립니다.' : '\n⚠ 코드 사본을 찾지 못해 웹앱만 되돌립니다 — 자동 실행·시트 메뉴는 새 코드로 남습니다.');
    if (ui.alert('되돌리기', ask + '\n진행할까요?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return { success: false, reason: 'cancelled' };
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) { ui.alert('되돌리기', '다른 작업이 실행 중입니다.', ui.ButtonSet.OK); return { success: false, reason: 'locked' }; }
    try {
      var scriptId = ScriptApp.getScriptId();
      if (snap) _updApi_('PUT', scriptId + '/content', { files: _updClean_(snap.files || []) });
      _updApi_('PUT', scriptId + '/deployments/' + depId, { deploymentConfig: { scriptId: scriptId, versionNumber: prev, manifestFileName: 'appsscript', description: 'rollback to ' + prev } });
      p.deleteProperty(UPD_PROP.PREV_VERSION_NUMBER); p.deleteProperty(UPD_PROP.BACKUP_FILE_ID);
      ui.alert('되돌리기 완료', '웹앱을 ' + prev + ' 버전으로 옮겼습니다.' + (snap ? '\n편집기 코드도 되돌렸습니다.' : '\n⚠ 편집기 코드는 되돌리지 못했습니다.') +
        '\n(시트 구조 업데이트는 되돌리지 않습니다 — 추가만 하므로 옛 코드도 그대로 동작합니다.)\n판을 바꾼 뒤 되돌린 것이면 스크립트 속성 UPDATE_MANIFEST_URL 도 원래 판의 주소로 고쳐 주세요.', ui.ButtonSet.OK);
      return { success: true, version: prev, codeRestored: !!snap };
    } finally { lock.releaseLock(); }
  } catch (e) { ui.alert('되돌리기 실패', String(e.message || e), ui.ButtonSet.OK); return { success: false, reason: 'error', message: String(e.message || e) }; }
}

// 진단 기록 — 업데이트 전후에 눌러 '속성·트리거·구조 버전·웹앱 주소가 남는지'를 시트 `진단로그` 에 한 줄 남긴다(값은 적지 않고 개수·있음/없음만).
function updateDiag() {
  var ui = _updGuard_('진단 기록'); if (!ui) return null;
  var p = _updProps_(), web = '';
  try { web = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  var row = [Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), APP_VERSION, _appEdition_(), _migNow_(), p.getKeys().length,
    ScriptApp.getProjectTriggers().length, web ? '있음' : '없음', p.getProperty('SS_ID') ? '있음' : '없음', p.getProperty('SUPER_ADMIN_EMAILS') ? '있음' : '없음'];
  var sh = _ensureSheet_('진단로그', ['일시', '코드버전', '판', '구조버전', '속성개수', '트리거개수', '웹앱주소', 'SS_ID', '관리자명단']);
  sh.appendRow(row);
  ui.alert('진단 기록', "'진단로그' 시트에 한 줄 남겼습니다. 업데이트 전후 줄을 비교해 속성·트리거 개수가 같은지 확인하세요.", ui.ButtonSet.OK);
  return row;
}
