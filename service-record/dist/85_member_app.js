// ============================================================================
// 회원 앱('내 기록', 별도 앱 ~/sunrising-member) — 직원 쪽 관리 (2026-11-25, 사용자 요청: 회원이 자기 재사정·월별기록·중간평가·연말평가를 휴대폰으로 본다)
//   설계: docs/회원앱_1단계_설계.md. 회원 앱은 로그인 없는 별도 앱이고, 두 앱은 같은 스프레드시트의 시트 4장으로만 만난다:
//     회원앱사용(회원별 사용 여부 — 직원이 '앱 사용 시작'을 눌러 준 회원만) · 회원앱코드(1회용 연결 코드) · 회원앱기기(연결된 폰: 토큰·비밀번호 지문, 회원당 1대) · 회원앱기록(접속·열람 감사 기록)
//   직원이 하는 일: 앱 사용 시작/중지 · 연결 코드 만들기(6자리·15분·1회용, 회원에게 대면으로 알려 줌) · 잠금 풀기 · 연결 끊기. 접속·열람 기록은 시트에만 남긴다(2026-11-27).
//   권한은 서류 체크와 같다(그 회원 담당자·그 팀 팀장·국장 이상·관리자 — 82_member_docs.js _mdocCanEdit_). 회원 이름은 로그·기록에 찍지 않는다(회원ID 만).
//   시트 머리글은 ~/sunrising-member/00_config.js 와 같아야 한다 — 바꿀 땐 두 곳. 스크립트 속성 MEMBER_APP_URL = 회원 앱 /exec 주소(안내용).
// ============================================================================
var _MA_APP_HEAD_ = ['회원ID', '상태', '시작일', '시작직원ID', '중지일', '사유'];
var _MA_CODE_HEAD_ = ['코드ID', '회원ID', '코드', '만료', '사용여부', '발급직원ID', '발급일시'];
var _MA_DEV_HEAD_ = ['기기ID', '회원ID', '토큰지문', '솔트', '비밀번호지문', '실패횟수', '잠김', '등록일시', '최종접속', '활성', '끊은일시', '끊은사유'];
var _MA_LOG_HEAD_ = ['일시', '회원ID', '동작', '문서ID', '기기ID', '비고'];
var _MA_CODE_MIN_ = 15;          // 연결 코드 유효 시간(분)

function _maApp_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원앱사용', _MA_APP_HEAD_); }
function _maCode_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원앱코드', _MA_CODE_HEAD_); }
function _maDev_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원앱기기', _MA_DEV_HEAD_); }
function _maLog_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원앱기록', _MA_LOG_HEAD_); }
function _maStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }
function _maLogAdd_(회원ID, 동작, 직원ID, 기기ID, 비고) { try { _maLog_().appendRow([_nowStr_(), 회원ID, 동작, '', 기기ID || '', (직원ID ? '직원 ' + 직원ID + (비고 ? ' · ' : '') : '') + (비고 || '')]); } catch (e) {} }

// 이 직원이 이 회원의 앱을 관리할 수 있나 → { g, member, 직원ID } 또는 { error }
function _maGate_(회원ID) {
  var g = _requireStaff_(), id = String(회원ID || '').trim();
  var m = _rows_(_memberSheet_()).filter(function (r) { return String(r['회원ID']).trim() === id; })[0];
  if (!m) return { error: '회원을 찾을 수 없습니다.' };
  var owner = safe_(function () { return _getEmployeeById_(m['담당자']); }); if (owner && owner._error) owner = null;
  if (!_mdocCanEdit_(g, m, _mdocTeamOf_(m, owner))) return { error: '이 회원의 앱은 담당자·그 팀 팀장·국장 이상·관리자만 관리할 수 있습니다.' };
  return { g: g, member: m, id: id, 직원ID: g.employee ? String(g.employee.직원ID || '') : 'admin' };
}
function _maAppRow_(id) { var hit = null; _rows_(_maApp_()).forEach(function (r) { if (String(r['회원ID']).trim() === id) hit = r; }); return hit; }
function _maActiveDev_(id) { var hit = null; _rows_(_maDev_()).forEach(function (r) { if (String(r['회원ID']).trim() === id && String(r['활성']).toUpperCase() === 'Y') hit = r; }); return hit; }

// 상태 — 사용 여부·연결된 폰·살아 있는 코드(권한자에게만, 발급 뒤 15분 안에 쓰지 않은 것). 접속·열람 기록은 '회원앱기록' 시트에만 남기고 화면에는 보여 주지 않는다(2026-11-27)
function getMemberAppStatus(회원ID) {
  var gt = _maGate_(회원ID); if (gt.error) return { success: false, message: gt.error };
  var id = gt.id, app = _maAppRow_(id), dev = _maActiveDev_(id), now = Date.now(), code = null;
  _rows_(_maCode_()).forEach(function (r) { if (String(r['회원ID']).trim() === id && String(r['사용여부']).toUpperCase() !== 'Y' && String(r['사용여부']).toUpperCase() !== 'X' && Number(r['만료']) > now) { if (!code || r._row > code._row) code = r; } });
  return { success: true, 사용: !!app && String(app['상태']) === '사용', 중지됨: !!app && String(app['상태']) !== '사용', 시작일: app ? _maStr_(app['시작일']).slice(0, 10) : '',
    기기: dev ? { 연결됨: true, 기관전용: String(dev['토큰지문']) === 'CENTER-ONLY', 잠김: String(dev['잠김']).toUpperCase() === 'Y', 실패횟수: Number(dev['실패횟수']) || 0, 등록일시: _maStr_(dev['등록일시']), 최종접속: _maStr_(dev['최종접속']) } : { 연결됨: false },
    코드: code ? { 코드: ('000000' + String(code['코드']).replace(/\D/g, '')).slice(-6), 남은분: Math.max(1, Math.ceil((Number(code['만료']) - now) / 60000)) } : null,
    앱주소: _prop_('MEMBER_APP_URL', '') };
}
function startMemberApp(회원ID) {
  var gt = _maGate_(회원ID); if (gt.error) return { success: false, message: gt.error };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _maApp_(), app = _maAppRow_(gt.id), today = _todayYmd_();
    if (app) _updateRow_(sh, app._row, { 상태: '사용', 중지일: '', 사유: '' });
    else _append_(sh, { 회원ID: gt.id, 상태: '사용', 시작일: today, 시작직원ID: gt.직원ID });
    _maLogAdd_(gt.id, '앱사용시작', gt.직원ID, '', '');
    return { success: true };
  } finally { lock.releaseLock(); }
}
// 사용 중지 — 연결된 폰도 함께 끊는다
function stopMemberApp(회원ID, 사유) {
  var gt = _maGate_(회원ID); if (gt.error) return { success: false, message: gt.error };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var app = _maAppRow_(gt.id); if (!app) return { success: false, message: '앱 사용을 시작하지 않은 회원입니다.' };
    _updateRow_(_maApp_(), app._row, { 상태: '중지', 중지일: _todayYmd_(), 사유: String(사유 || '').slice(0, 80) });
    var dv = _maActiveDev_(gt.id); if (dv) _updateRow_(_maDev_(), dv._row, { 활성: 'N', 끊은일시: _nowStr_(), 끊은사유: '사용 중지' });
    _rows_(_maCode_()).forEach(function (r) { if (String(r['회원ID']).trim() === gt.id && String(r['사용여부']).toUpperCase() === '') _updateRow_(_maCode_(), r._row, { 사용여부: 'X' }); });
    _maLogAdd_(gt.id, '앱사용중지', gt.직원ID, dv ? dv['기기ID'] : '', String(사유 || '').slice(0, 80));
    return { success: true };
  } finally { lock.releaseLock(); }
}
// 연결 코드 — 6자리, 15분, 1회용. 새 코드를 만들면 쓰지 않은 이전 코드는 닫힌다. 회원에게 직접 알려 준다.
function issueMemberAppCode(회원ID) {
  var gt = _maGate_(회원ID); if (gt.error) return { success: false, message: gt.error };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var app = _maAppRow_(gt.id); if (!app || String(app['상태']) !== '사용') return { success: false, message: '먼저 [앱 사용 시작]을 눌러 주세요.' };
    var sh = _maCode_(), rows = _rows_(sh), now = Date.now(), live = {};
    rows.forEach(function (r) {
      var st = String(r['사용여부']).toUpperCase();
      if (st !== 'Y' && st !== 'X' && Number(r['만료']) > now) { live[('000000' + String(r['코드']).replace(/\D/g, '')).slice(-6)] = 1; if (String(r['회원ID']).trim() === gt.id) _updateRow_(sh, r._row, { 사용여부: 'X' }); }
    });
    var code = ''; for (var i = 0; i < 60; i++) { var c = _randDigits_(6); if (!live[c]) { code = c; break; } }
    if (!code) return { success: false, message: '코드를 만들지 못했습니다. 다시 눌러 주세요.' };
    var cid = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    sh.appendRow([cid, gt.id, '', now + _MA_CODE_MIN_ * 60000, '', gt.직원ID, _nowStr_()]);
    sh.getRange(sh.getLastRow(), 3).setNumberFormat('@').setValue(code);          // 앞의 0 이 시트에서 사라지지 않게 글자로(읽을 때도 6자리로 되살린다)
    _maLogAdd_(gt.id, '연결코드발급', gt.직원ID, '', '');
    return { success: true, 코드: code, 유효분: _MA_CODE_MIN_ };
  } finally { lock.releaseLock(); }
}
function unlockMemberApp(회원ID) {
  var gt = _maGate_(회원ID); if (gt.error) return { success: false, message: gt.error };
  var dv = _maActiveDev_(gt.id); if (!dv) return { success: false, message: '연결된 폰이 없습니다.' };
  _updateRow_(_maDev_(), dv._row, { 잠김: '', 실패횟수: 0 });
  _maLogAdd_(gt.id, '잠금풀기', gt.직원ID, dv['기기ID'], '');
  return { success: true };
}
// 연결 끊기 — 폰 분실·가족이 알게 된 경우·폰 교체. 끊은 뒤 [연결 코드 만들기]로 새로 연결한다.
function revokeMemberApp(회원ID, 사유) {
  var gt = _maGate_(회원ID); if (gt.error) return { success: false, message: gt.error };
  var dv = _maActiveDev_(gt.id); if (!dv) return { success: false, message: '연결된 폰이 없습니다.' };
  _updateRow_(_maDev_(), dv._row, { 활성: 'N', 끊은일시: _nowStr_(), 끊은사유: ('직원이 끊음 ' + String(사유 || '')).trim().slice(0, 80) });
  _maLogAdd_(gt.id, '연결끊김', gt.직원ID, dv['기기ID'], String(사유 || '').slice(0, 80));
  return { success: true };
}

// 편집기에서 한 번 실행 — 회원 앱 주소를 스크립트 속성 MEMBER_APP_URL 에 넣는다(2026-11-26).
//   편집기 '속성 추가' 단추는 속성이 50개에 이르면 사라지므로, 코드로 넣는다(코드로는 계속 넣을 수 있다).
function 설정_회원앱주소() {
  _ownerOnly_(arguments[0]);
  var url = '';          // 회원 앱 접속 페이지 주소를 여기에 적는다(기관마다 다름) — 앱 /exec 를 직접 알려 주지 않는다
  if (!url) { Logger.log('위 url 에 회원 앱 접속 페이지 주소를 적은 뒤 다시 실행하세요.'); return; }
  PropertiesService.getScriptProperties().setProperty('MEMBER_APP_URL', url);
  Logger.log('MEMBER_APP_URL 저장 완료 (현재 속성 개수: ' + Object.keys(PropertiesService.getScriptProperties().getProperties()).length + ')');
}
