// ============================================================================
// 회원 앱 서버 — rpc 허용목록 + 연결(memPair)·로그인(memLogin)·내 문서 목록(memDocs)·PDF(memPdf)·잠그기(memLogout)
//   access:ANYONE 이라 브라우저 콘솔에서 google.script.run 으로 전역 함수를 직접 부를 수 있다 → 밖에 나가는 이름은 아래 허용목록뿐.
//   열람 세션은 스크립트 캐시에 두고(메모리에만 — 화면을 새로 열면 다시 비밀번호), 3분 가만히 있으면 서버도 닫는다. 세션을 쓸 때마다 '기기가 아직 연결 중인지·앱 사용 중인지'를 다시 본다 → 직원이 연결을 끊거나 사용을 중지하면 바로 막힌다.
// ============================================================================
var _RPC_ALLOW_LIST_ = ['memPair', 'memLogin', 'memLogout', 'memHome', 'memTasks', 'memTask', 'memTaskRef', 'memTaskSave', 'memActivity', 'memSignPdf', 'memSignSubmit', 'memSignPause', 'memSogamSave',
  'memCenterRegister', 'memCenterStart', 'memCenterLogin', 'memIcfStart', 'memIcfSave', 'memIcfSubmit', 'memCenterPair'];          // 뒤 7개 = ICF 자기점검·기관 기기(06_icf.js, 2026-12-07 · memCenterPair 2026-12-09 폰 없는 회원)
function rpc(fn, args) {
  var name = String(fn || '');
  if (!name || name.charAt(0) === '_' || _RPC_ALLOW_LIST_.indexOf(name) < 0) throw new Error('허용되지 않은 요청입니다: ' + name);
  var f = globalThis[name];
  if (typeof f !== 'function') throw new Error('알 수 없는 요청입니다: ' + name);
  return f.apply(null, args || []);
}

var PIN_FAILS_MAX_ = 5, IDLE_MS_ = 180000, WRITE_IDLE_MS_ = 600000, SESSION_KEEP_S_ = 21600;          // 일지를 쓰는 동안에는 생각하며 멈춰 있을 수 있어 10분
var MSG_LOCKED_ = '비밀번호를 5번 틀려 잠겼어요. 직원에게 알려 주세요.';
var MSG_REVOKED_ = '이 폰의 연결이 끊어졌어요. 직원에게 새 연결 코드를 받아 주세요.';
var MSG_STOPPED_ = '지금은 앱을 쓸 수 없어요. 직원에게 문의해 주세요.';
var MSG_RELOCK_ = '화면이 잠겼어요. 비밀번호를 다시 눌러 주세요.';

function _okPin_(p) { return /^\d{4}$/.test(String(p == null ? '' : p)); }
function _appRow_(회원ID) {
  var rows = _rowsOf_(_appSheet_()), hit = null;
  rows.forEach(function (r) { if (String(r['회원ID']).trim() === String(회원ID).trim()) hit = r; });
  return hit;
}
function _appActive_(회원ID) { var r = _appRow_(회원ID); return !!r && String(r['상태']) === '사용'; }
function _devByToken_(token) {
  token = String(token || ''); if (token.length < 40 || token.length > 100) return null;
  var fp = _sha_(token), rows = _rowsOf_(_devSheet_()), hit = null;
  rows.forEach(function (r) { if (String(r['토큰지문']) === fp && String(r['활성']).toUpperCase() === 'Y') hit = r; });
  return hit;
}
// 끊긴 기기까지 포함해 열쇠로 찾는다(끊은 사유로 '사용 중지'와 '직원이 연결을 끊음'을 구분해 알려 주려고)
function _devAnyByToken_(token) {
  token = String(token || ''); if (token.length < 40 || token.length > 100) return null;
  var fp = _sha_(token), hit = null; _rowsOf_(_devSheet_()).forEach(function (r) { if (String(r['토큰지문']) === fp) hit = r; });
  return hit;
}
function _devAnyById_(기기ID) { var hit = null; _rowsOf_(_devSheet_()).forEach(function (r) { if (String(r['기기ID']) === String(기기ID)) hit = r; }); return hit; }
function _devById_(기기ID) {
  var hit = null; _rowsOf_(_devSheet_()).forEach(function (r) { if (String(r['기기ID']) === String(기기ID) && String(r['활성']).toUpperCase() === 'Y') hit = r; });
  return hit;
}
function _newSession_(회원ID, 기기ID) {
  var sid = _rand_(40);
  CacheService.getScriptCache().put('mses:' + sid, JSON.stringify({ m: String(회원ID), d: String(기기ID), t: Date.now() }), SESSION_KEEP_S_);
  return sid;
}
// 세션 → { m, d } (없거나 오래 가만히 있었거나 기기 연결이 끊겼거나 앱 사용이 중지됐으면 null 과 사유)
//   writing = 일지 쓰기 요청 — 다음 요청까지 기다려 주는 시간이 길어진다(다른 화면 요청을 하면 다시 3분)
function _sess_(sid, writing) {
  sid = String(sid || ''); if (sid.length < 30 || sid.length > 60) return { bad: MSG_RELOCK_ };
  var c = CacheService.getScriptCache(), raw = c.get('mses:' + sid), s = null;
  try { s = raw ? JSON.parse(raw) : null; } catch (e) {}
  if (!s) return { bad: MSG_RELOCK_ };
  if (Date.now() - Number(s.t) > (s.w ? WRITE_IDLE_MS_ : IDLE_MS_)) { c.remove('mses:' + sid); return { bad: MSG_RELOCK_ }; }
  var dev = _devById_(s.d);
  if (!dev || String(dev['회원ID']) !== s.m) {
    c.remove('mses:' + sid); var any = _devAnyById_(s.d);
    if (any && String(any['끊은사유']) === '사용 중지') return { bad: MSG_STOPPED_, stopped: true };
    return { bad: MSG_REVOKED_, revoked: true };
  }
  if (!_appActive_(s.m)) { c.remove('mses:' + sid); return { bad: MSG_STOPPED_, stopped: true }; }
  s.t = Date.now(); s.w = writing ? 1 : 0; c.put('mses:' + sid, JSON.stringify(s), SESSION_KEEP_S_);
  return { m: s.m, d: s.d };
}
function _memberName_(회원ID) {
  try {
    var sh = _ss_().getSheetByName('회원기초정보'); if (!sh || sh.getLastRow() < 2) return '';
    var hm = _headerMap_(sh), ids = sh.getRange(2, hm['회원ID'] + 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === String(회원ID).trim()) return String(sh.getRange(i + 2, hm['이름'] + 1).getValue() || '').trim();
  } catch (e) {}
  return '';
}

// ── 연결(처음 한 번) — 직원이 대면으로 준 6자리 코드 + 새로 정하는 숫자 4자리 ──────────────────────────────
function memPair(code, pin) {
  code = String(code == null ? '' : code).replace(/\D/g, '');
  if (code.length !== 6) return { success: false, message: '연결 코드 6자리를 숫자로 입력해 주세요.' };
  if (!_okPin_(pin)) return { success: false, message: '비밀번호는 숫자 4자리예요.' };
  _throttle_('mpair:all', 30, 600);
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _codeSheet_(), now = Date.now(), hit = null;
    _rowsOf_(sh).forEach(function (r) { if (_code6_(r['코드']) === code && String(r['사용여부']).toUpperCase() !== 'Y' && String(r['사용여부']).toUpperCase() !== 'X' && Number(r['만료']) > now) hit = r; });
    if (!hit) return { success: false, message: '연결 코드가 맞지 않거나 시간이 지났어요. 직원에게 새 코드를 받아 주세요.' };
    var member = String(hit['회원ID']).trim();
    if (!_appActive_(member)) return { success: false, message: MSG_STOPPED_ };
    _setCells_(sh, hit._row, { 사용여부: 'Y' });
    var dsh = _devSheet_(), nowS = _nowStr_();
    _rowsOf_(dsh).forEach(function (r) { if (String(r['회원ID']).trim() === member && String(r['활성']).toUpperCase() === 'Y') _setCells_(dsh, r._row, { 활성: 'N', 끊은일시: nowS, 끊은사유: '새 기기 연결' }); });          // 회원당 활성 기기 1대
    var token = _rand_(64), salt = _rand_(16), did = _rand_(20);
    dsh.appendRow([did, member, _sha_(token), salt, _sha_(salt + ':' + pin), 0, '', nowS, nowS, 'Y', '', '']);
    _log_(member, '연결', '', did, '');
    return { success: true, token: token, session: _newSession_(member, did), 이름: _memberName_(member) };
  } finally { lock.releaseLock(); }
}

// ── 로그인(그 뒤 매번) — 폰에 저장된 열쇠 + 숫자 4자리 ────────────────────────────────────────────────
function memLogin(token, pin) {
  if (!_okPin_(pin)) return { success: false, message: '비밀번호는 숫자 4자리예요.' };
  // 모르는 열쇠는 잠금을 잡기 전에 돌려보내고, 횟수 제한도 여기에만 건다 — 아무나 부를 수 있는 주소라, 예전처럼 전체에 걸면 누가 많이 부르는 것만으로 모든 회원의 로그인이 막혔다(2026-11-28).
  //   연결된 열쇠는 비밀번호 5번 틀림 잠금이 지킨다.
  if (!_devByToken_(token)) {
    _throttle_('mlogin:bad', 300, 600);
    var any = _devAnyByToken_(token);
    return any && String(any['끊은사유']) === '사용 중지' ? { success: false, 중지: true, message: MSG_STOPPED_ } : { success: false, 끊김: true, message: MSG_REVOKED_ };
  }
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var dev = _devByToken_(token);          // 잠금 안에서 다시 읽는다(실패 횟수·끊김)
    if (!dev) return { success: false, 끊김: true, message: MSG_REVOKED_ };
    var member = String(dev['회원ID']).trim(), dsh = _devSheet_();
    if (!_appActive_(member)) return { success: false, 중지: true, message: MSG_STOPPED_ };
    if (String(dev['잠김']).toUpperCase() === 'Y') return { success: false, 잠김: true, message: MSG_LOCKED_ };
    if (_sha_(String(dev['솔트']) + ':' + pin) !== String(dev['비밀번호지문'])) {
      var fails = (Number(dev['실패횟수']) || 0) + 1, locked = fails >= PIN_FAILS_MAX_;
      _setCells_(dsh, dev._row, { 실패횟수: fails, 잠김: locked ? 'Y' : '' });
      _log_(member, locked ? '잠김' : '비밀번호틀림', '', dev['기기ID'], fails + '회');
      return locked ? { success: false, 잠김: true, message: MSG_LOCKED_ } : { success: false, 남은횟수: PIN_FAILS_MAX_ - fails, message: '비밀번호가 맞지 않아요. (남은 기회 ' + (PIN_FAILS_MAX_ - fails) + '번)' };
    }
    _setCells_(dsh, dev._row, { 실패횟수: 0, 최종접속: _nowStr_() });
    _log_(member, '로그인', '', dev['기기ID'], '');
    return { success: true, session: _newSession_(member, dev['기기ID']), 이름: _memberName_(member) };
  } finally { lock.releaseLock(); }
}
function memLogout(session) {
  try { var c = CacheService.getScriptCache(), sid = String(session || ''); c.remove('mses:' + sid); c.remove('mctr:' + sid); } catch (e) {}          // 기관 기기 세션(06_icf.js)도 같이
  return { success: true };
}

// ── 일지 보기(작성·서명이 끝난 문서 열람)는 2026-12-09 사용자 결정으로 뺐다 — 회원 폰을 가족이 볼 때 문제가 될 수 있어서. memDocs·memPdf 없음.
//   _docStatus_ 는 내 활동의 목표 점수(02_write.js)가 쓴다.
function _docStatus_(st) {
  st = String(st == null ? '' : st).trim();
  if (st === '결재완료' || st === '완료') return '완료';
  if (st.indexOf('결재대기') === 0 || st === '진행중') return '진행';
  return '';          // 작성·반려·회수(임시저장) 등은 보이지 않는다
}
function _colVals_(sh, hm, name, n) { return hm[name] == null ? null : sh.getRange(2, hm[name] + 1, n, 1).getValues(); }
