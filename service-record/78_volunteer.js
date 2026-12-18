// ============================================================================
// 자원봉사자 일지 — 2026-09-23 신설
//   일지 작성은 별도 앱(sunrising-volunteer, 완전히 다른 Apps Script 프로젝트)
//   에서 한다 — 자원봉사자는 이 앱(access:DOMAIN)에 못 들어오기 때문. 그 앱이
//   이 스프레드시트에 직접 쓰는 '자원봉사일지' 탭을 여기서 조회하고, 담당직원
//   코멘트만 여기서 단다(직원은 이미 로그인돼 있으니까).
//
//   봉사자 등록·명단관리는 처음엔 그 앱 안에 두려고 했는데(직원 로그인 이메일
//   대조), access:ANYONE 환경에서 그 판정이 안정적으로 안 잡혀 등록 화면 자체가
//   안 뜨는 문제가 나서, 이미 안정적인 직원 로그인이 있는 이 앱 쪽으로 옮겼다
//   (2026-09-23). '자원봉사자명부' 탭도 그래서 여기서 만든다.
//
//   두 탭 다 그 앱이 같은 이름으로 참조하므로, 여기서 시트가 없으면 만들어두면
//   그 앱 쪽도 그대로 씀(헤더 순서 다르면 서로 깨지니 그 앱 00_config.js/
//   02_volunteer.js/03_journal.js 의 헤더와 반드시 맞출 것).
// ============================================================================
// ----------------------------------------------------------------------------
//   2026-10-13 개편: 봉사자 등록에 생년월일·이메일·담당(지원)직원 추가(봉사자 앱이 이름+생년월일로 본인 확인),
//   봉사일지 화면은 "누가·언제·지원직원·VMS 입력 체크" 목록 + 행을 열면 오른쪽에 내용·질문·피드백.
//   피드백을 저장하면 등록된 이메일로 발송한다(메일 주소가 없으면 안 보내고 화면에 알림).
// ----------------------------------------------------------------------------

var _VOL_HEADERS_ = ['봉사자ID', '이름', '연락처', '등록일시', '등록자', '활성', '생년월일', '이메일', '담당직원ID', '담당직원명', 'VMS아이디'];
function _volSheet_() {
  var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '자원봉사자명부', _VOL_HEADERS_);
  _addMissingCols_(s, _VOL_HEADERS_);
  return s;
}
var _VJ_HEADERS_ = ['일지ID', '봉사자ID', '봉사자명', '활동부서', '활동일자', '활동시간',
  '봉사내용', '봉사소감', '담당직원코멘트', '코멘트작성자', '코멘트작성일시', '제출일시',
  '지원직원', 'VMS입력', 'VMS입력자', 'VMS입력일시', '피드백메일발송일시', '서명', '서명일시', '슬랙알림',
  '직원서명', '직원서명일시', '직원서명자'];
function _vjSheet_() {
  var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '자원봉사일지', _VJ_HEADERS_);
  _addMissingCols_(s, _VJ_HEADERS_);
  return s;
}

// 시트에서 읽은 값을 화면(google.script.run)으로 보내려면 날짜(Date) 객체가 없어야 한다 — 하나라도 섞이면 응답 전체가
//   null 로 떨어져 "명단이 비어 있음"·"일지가 없음"으로 보인다. 시트는 '2026-09-23 10:00:00' 같은 글자를 쓰는 순간
//   날짜로 바꿔 버리므로(등록일시·제출일시·활동일자 전부) 읽을 때 글자로 되돌린다. 연락처는 맨 앞 0이 사라져 숫자로 들어오기도 한다.
function _volText_(v, fmt) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', fmt);
  return String(v);
}
function _volPhone_(v) {
  if (typeof v === 'number') { var t = String(Math.round(v)); return (t.length >= 9 && t.length <= 10) ? '0' + t : t; }
  return _volText_(v, 'HH:mm');
}
// 생년월일 → 'yyyy-MM-dd' (숫자 8자리·구분자 있는 형식·시트가 날짜로 바꾼 값). 인식 못 하면 ''. 봉사자 앱 02_volunteer.js 와 같은 규칙.
function _volBirth_(v) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var d = String(v).replace(/\D/g, '');
  if (d.length !== 8) return '';
  var y = Number(d.slice(0, 4)), m = Number(d.slice(4, 6)), day = Number(d.slice(6, 8));
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) return '';
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
}
function _volSetText_(sh, row, col, val) { sh.getRange(row, col).setNumberFormat('@').setValue(val); }

function _nextVolunteerId_() {
  var rows = _rows_(_volSheet_());
  var max = 0;
  rows.forEach(function (r) {
    var m = String(r['봉사자ID'] || '').match(/^V0*(\d+)$/i);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return 'V' + ('000' + (max + 1)).slice(-4);
}

function _volView_(r) {
  return {
    봉사자ID: String(r['봉사자ID']), 이름: _volText_(r['이름'], 'yyyy-MM-dd'), 연락처: _volPhone_(r['연락처']),
    생년월일: _volBirth_(r['생년월일']), 이메일: _volText_(r['이메일'], 'yyyy-MM-dd'), VMS아이디: _volText_(r['VMS아이디'], 'yyyy-MM-dd'),
    담당직원ID: _volText_(r['담당직원ID'], 'yyyy-MM-dd'), 담당직원명: _volText_(r['담당직원명'], 'yyyy-MM-dd'),
    등록일시: _volText_(r['등록일시'], 'yyyy-MM-dd HH:mm:ss'), 등록자: _volText_(r['등록자'], 'yyyy-MM-dd'),
    활성: String(r['활성'] || 'Y').toUpperCase() !== 'N'
  };
}

function getVolunteers() {
  _requireStaff_();
  var del = _volCanManage_();
  var cnt = {};
  _rows_(_vjSheet_()).forEach(function (r) { if (r['일지ID']) { var k = String(r['봉사자ID'] || ''); cnt[k] = (cnt[k] || 0) + 1; } });
  return _rows_(_volSheet_())
    .filter(function (r) { return r['봉사자ID']; })
    .map(function (r) { var v = _volView_(r); v.일지수 = cnt[v.봉사자ID] || 0; v.삭제가능 = del; v.관리가능 = del; return v; })
    .sort(function (a, b) { return String(b.등록일시).localeCompare(String(a.등록일시)); });
}

// 입력값 검증 → { ok, v:{이름,연락처,생년월일,이메일,담당직원ID,담당직원명} } 또는 { ok:false, message }
function _volCheckInput_(data) {
  var name = String(data.이름 || '').trim();
  if (!name) return { ok: false, message: '이름을 입력하세요.' };
  var birthRaw = String(data.생년월일 || '').trim();
  if (!birthRaw) return { ok: false, message: '생년월일을 입력해 주세요.' };
  var birth = _volBirth_(birthRaw);
  if (!birth) return { ok: false, message: '생년월일은 숫자 8자리로 입력하세요. 예) 19900102' };
  var email = String(data.이메일 || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: '이메일 주소 형식이 올바르지 않습니다.' };
  var vms = String(data.VMS아이디 || '').trim();
  if (vms && !/^[A-Za-z0-9._\-@]{2,40}$/.test(vms)) return { ok: false, message: 'VMS 아이디는 영문·숫자 위주로 입력하세요. (VMS 홈페이지 아이디)' };
  var empId = String(data.담당직원ID || '').trim(), empName = '';
  if (empId) {
    var emp = safe_(function () { return _getEmployeeById_(empId); });
    if (!emp || emp._error || !emp.직원ID) return { ok: false, message: '담당 직원을 찾을 수 없습니다.' };
    empName = emp.이름 || '';
  }
  return { ok: true, v: { 이름: name, 연락처: String(data.연락처 || '').trim(), 생년월일: birth, 이메일: email, 담당직원ID: empId, 담당직원명: empName, VMS아이디: vms } };
}

// 같은 이름 + 같은 생년월일의 활성 봉사자가 이미 있으면 본인 확인(이름+생년월일)이 모호해지므로 막는다.
function _volDuplicate_(rows, v, exceptId) {
  if (!v.생년월일) return null;
  return rows.filter(function (r) {
    return r['봉사자ID'] && String(r['봉사자ID']) !== String(exceptId || '') && String(r['활성'] || 'Y').toUpperCase() !== 'N' &&
      String(r['이름'] || '').trim() === v.이름 && _volBirth_(r['생년월일']) === v.생년월일;
  })[0] || null;
}

function registerVolunteer(data) {
  var _g = _requireVolManager_('등록');
  var c = _volCheckInput_(data || {});
  if (!c.ok) return { success: false, message: c.message };
  var v = c.v;
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _volSheet_();
    if (_volDuplicate_(_rows_(sh), v, '')) return { success: false, message: '같은 이름·생년월일의 봉사자가 이미 등록되어 있습니다.' };
    var id = _nextVolunteerId_();
    var actor = _g.superAdmin ? '관리자' : (_g.employee ? _g.employee.이름 : '');
    var row = _append_(sh, {
      봉사자ID: id, 이름: v.이름, 연락처: v.연락처, 등록일시: _nowStr_(), 등록자: actor, 활성: 'Y',
      생년월일: v.생년월일, 이메일: v.이메일, 담당직원ID: v.담당직원ID, 담당직원명: v.담당직원명, VMS아이디: v.VMS아이디
    });
    // 하이픈 없이 쓴 전화번호(01012345678)·생년월일은 시트가 숫자·날짜로 바꿔 버린다 — 글자 서식으로 다시 쓴다
    var hm = _headerMap_(sh);
    if (v.연락처 && hm['연락처'] != null) _volSetText_(sh, row, hm['연락처'] + 1, v.연락처);
    if (v.생년월일 && hm['생년월일'] != null) _volSetText_(sh, row, hm['생년월일'] + 1, v.생년월일);
    return { success: true, 봉사자ID: id, 이름: v.이름 };
  } finally { lock.releaseLock(); }
}

// 명단에서 정보 수정 (이름·연락처·생년월일·이메일·담당직원) — 비운 값은 비운 채로 저장한다.
function updateVolunteer(봉사자ID, data) {
  _requireVolManager_('수정');
  var c = _volCheckInput_(data || {});
  if (!c.ok) return { success: false, message: c.message };
  var v = c.v;
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _volSheet_(), rows = _rows_(sh);
    var r = rows.filter(function (x) { return String(x['봉사자ID']) === String(봉사자ID); })[0];
    if (!r) return { success: false, message: '봉사자를 찾을 수 없습니다.' };
    if (_volDuplicate_(rows, v, 봉사자ID)) return { success: false, message: '같은 이름·생년월일의 봉사자가 이미 등록되어 있습니다.' };
    var hm = _headerMap_(sh), n = r._row;
    var set = function (k, val) { if (hm[k] != null) _volSetText_(sh, n, hm[k] + 1, val); };
    set('이름', v.이름); set('연락처', v.연락처); set('생년월일', v.생년월일); set('이메일', v.이메일);
    set('담당직원ID', v.담당직원ID); set('담당직원명', v.담당직원명); set('VMS아이디', v.VMS아이디);
    return { success: true };
  } finally { lock.releaseLock(); }
}

function setVolunteerActive(봉사자ID, 활성) {
  _requireVolManager_('활성·비활성 변경');
  var sh = _volSheet_(), rows = _rows_(sh);
  var r = rows.filter(function (x) { return String(x['봉사자ID']) === String(봉사자ID); })[0];
  if (!r) return { success: false, message: '봉사자를 찾을 수 없습니다.' };
  var hm = _headerMap_(sh);
  sh.getRange(r._row, hm['활성'] + 1).setValue(활성 ? 'Y' : 'N');
  return { success: true };
}

// 봉사자 관리 권한 — 등록·수정·활성/비활성·삭제는 모든 직원에게 열지 않는다(2026-10-23 등록·수정도 담당자만):
//   관리자(데이터 계정) + 지정된 '자원봉사 담당자'만. 명단은 누구나 볼 수 있다.
//   담당자 명단은 스크립트 속성 VOLUNTEER_MANAGER_IDS(직원ID 를 쉼표로)에 두고 봉사자 등록 화면에서 관리한다.
//   2026-10-31 사용자 요청: 담당자를 한 명도 지정하지 않으면 관리자를 포함해 아무도 등록·수정·삭제할 수 없다.
//   이때 관리자는 담당자 지정만 할 수 있다(_volCanEditManagers_).
function _volManagerIds_() {
  return String(PropertiesService.getScriptProperties().getProperty('VOLUNTEER_MANAGER_IDS') || '')
    .split(/[,\s]+/).map(function (x) { return x.trim(); }).filter(String);
}
function _volCanManage_() {
  if (!_volManagerIds_().length) return false;          // 담당자가 없으면 아무도(관리자 포함) 못 한다
  if (isSuperAdmin()) return true;
  var g = safe_(_requireStaff_);
  if (!g || g._error || !g.employee) return false;
  return _volManagerIds_().indexOf(String(g.employee.직원ID)) !== -1;
}
function _volCanDelete_() { return _volCanManage_(); }      // 예전 이름(삭제 권한) — 같은 권한
// 동작 이름('등록'·'수정'·'삭제'…)을 오류 문장에 넣는다. 직원 인증 결과(_requireStaff_)를 돌려준다.
function _requireVolManager_(동작) {
  var g = _requireStaff_();
  if (!_volCanManage_()) throw new Error(_volManagerIds_().length
    ? '봉사자 ' + (동작 || '관리') + '은(는) 관리자와 지정된 자원봉사 담당자만 할 수 있습니다.'
    : '자원봉사 담당자가 아직 지정되지 않아 봉사자 ' + (동작 || '관리') + '을(를) 할 수 없습니다. 관리자가 봉사자 등록 화면에서 담당자를 먼저 지정해 주세요.');
  return g;
}
function _requireVolDeleter_() { return _requireVolManager_('삭제'); }
// 담당자 지정은 관리자(항상)와 지정된 담당자 — 담당자가 아무도 없을 때 관리자가 처음 지정할 수 있어야 한다.
function _volCanEditManagers_() { return isSuperAdmin() || _volCanManage_(); }

// 자원봉사 담당자 명단 — 누구나 볼 수 있고, 관리자와 담당자 본인들만 고친다.
function getVolunteerManagers() {
  _requireStaff_();
  var list = _volManagerIds_().map(function (id) {
    var e = safe_(function () { return _getEmployeeById_(id); });
    return { 직원ID: id, 이름: (e && !e._error && e.이름) ? e.이름 : '(직원명부에 없음)' };
  });
  return { 담당자: list, 편집가능: _volCanManage_(), 담당자편집: _volCanEditManagers_() };
}
function saveVolunteerManagers(ids) {
  _requireStaff_();
  if (!_volCanEditManagers_()) throw new Error('자원봉사 담당자 지정은 관리자와 지정된 자원봉사 담당자만 할 수 있습니다.');
  var seen = {}, out = [];
  (Array.isArray(ids) ? ids : []).forEach(function (x) {
    var id = String(x || '').trim();
    if (!id || seen[id]) return;
    seen[id] = 1; out.push(id);
  });
  for (var i = 0; i < out.length; i++) {
    var e = safe_(function () { return _getEmployeeById_(out[i]); });
    if (!e || e._error || !e.직원ID) return { success: false, message: '직원명부에 없는 직원입니다: ' + out[i] };
  }
  PropertiesService.getScriptProperties().setProperty('VOLUNTEER_MANAGER_IDS', out.join(','));
  return { success: true };
}

// ── 봉사일지 수정·삭제와 이력 (2026-11-23, 사용자 결정) ────────────────────────────────────────────────────────────
//   봉사 시간 관리가 중요해 일지는 원래 고치지 않기로 했지만 실무에서 정정이 필요해, **사유를 적고 이력을 남기며** 고칠 수 있게 한다. 삭제도 같은 이력을 남긴다.
//   · 누가: 그 봉사자의 담당직원(일지의 지원직원) · 지정된 자원봉사 담당자 · 관리자(직원명부 권한 '관리자' 이상·최고관리자). 봉사자 본인은 이 앱에서 고칠 수 없다.
//   · 무엇을: 활동일자·활동시간·활동부서·봉사내용만. **봉사소감과 서명(봉사자·직원)은 고칠 수 없다**(봉사자 본인의 글·서명).
//   · 이력: '자원봉사일지수정이력' 탭에 줄을 더하기만 한다(화면에서 고치거나 지울 수 없음) — 일시·수정자·항목·이전값→새값·사유. 삭제는 그 일지의 내용(서명 그림 제외)을 통째로 남긴다.
//   · 활동일자·활동시간이 바뀌면 이미 체크된 'VMS 입력'은 해제한다(VMS 에도 같은 정정이 필요해서) — 이력에 같이 남고 화면에 알린다.
//   · 봉사자에게 수정 사실을 따로 알리지 않는다(사용자 결정).
var _VJL_HEADERS_ = ['이력ID', '묶음ID', '일시', '구분', '일지ID', '봉사자ID', '봉사자명', '활동일자', '수정자ID', '수정자', '항목', '이전값', '새값', '사유'];
function _vjLogSheet_() {
  var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '자원봉사일지수정이력', _VJL_HEADERS_);
  _addMissingCols_(s, _VJL_HEADERS_);
  return s;
}
var VJ_EDITABLE_ = ['활동일자', '활동시간', '활동부서', '봉사내용'];
function _volCanEditJournal_(g, row, vol) {
  if (g.superAdmin) return true;
  var e = g.employee; if (!e) return false;
  if (e.행정담당자) return true;
  if (_volManagerIds_().indexOf(String(e.직원ID)) !== -1) return true;
  if (vol && String(vol['담당직원ID'] || '') === String(e.직원ID)) return true;
  if (e.이름 && String(row['지원직원'] || '').trim() === String(e.이름)) return true;
  return false;
}
function _volLogAppend_(rows) {
  if (!rows.length) return;
  var sh = _vjLogSheet_(), vals = rows.map(function (r) { return _VJL_HEADERS_.map(function (h) { return r[h] == null ? '' : String(r[h]); }); });
  sh.getRange(sh.getLastRow() + 1, 1, vals.length, _VJL_HEADERS_.length).setNumberFormat('@').setValues(vals);
}
function _volLogId_() { return 'VL-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 4); }
function _volTimeNorm_(t) {          // '10:00~13:00' 꼴만 받는다(공백·물결 변형 허용) → '10:00~13:00', 잘못이면 { error }
  var m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})\s*[~\-–]\s*(\d{1,2}):(\d{2})$/);
  if (!m) return { error: '활동시간은 10:00~13:00 처럼 시작~끝으로 적어 주세요.' };
  var a = Number(m[1]) * 60 + Number(m[2]), b = Number(m[3]) * 60 + Number(m[4]), p2 = function (n) { return ('0' + n).slice(-2); };
  if (Number(m[1]) > 23 || Number(m[3]) > 23 || Number(m[2]) > 59 || Number(m[4]) > 59) return { error: '활동시간의 시·분이 올바르지 않습니다.' };
  if (b <= a) return { error: '활동시간의 끝이 시작보다 늦어야 합니다.' };
  if (b - a > 16 * 60) return { error: '활동시간이 16시간을 넘습니다. 다시 확인해 주세요.' };
  return { value: p2(Number(m[1])) + ':' + m[2] + '~' + p2(Number(m[3])) + ':' + m[4] };
}
// 일지 수정 — patch = { 활동일자?, 활동시간?, 활동부서?, 봉사내용? }(바꾸는 것만), 사유 필수.
function updateVolunteerJournal(일지ID, patch, 사유) {
  var g = _requireStaff_(), reason = String(사유 || '').trim();
  if (!일지ID) return { success: false, message: '일지ID가 없습니다.' };
  if (reason.length < 2) return { success: false, message: '수정 사유를 입력하세요.' };
  patch = patch || {};
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _vjSheet_(), r = _rows_(sh).filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
    if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
    var vol = _rows_(_volSheet_()).filter(function (x) { return String(x['봉사자ID']) === String(r['봉사자ID']); })[0] || {};
    if (!_volCanEditJournal_(g, r, vol)) return { success: false, message: '이 일지는 그 봉사자의 담당 직원과 관리자만 수정할 수 있습니다.' };
    var hm = _headerMap_(sh), changes = [], today = _todayYmd_();
    var oldOf = function (k) { return _volText_(r[k], k === '활동시간' ? 'HH:mm' : 'yyyy-MM-dd'); };
    for (var i = 0; i < VJ_EDITABLE_.length; i++) {
      var k = VJ_EDITABLE_[i]; if (!(k in patch)) continue;
      var nv = String(patch[k] == null ? '' : patch[k]).trim(), ov = oldOf(k);
      if (nv === String(ov).trim()) continue;
      if (k === '활동일자') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(nv) || isNaN(new Date(nv + 'T00:00:00').getTime())) return { success: false, message: '활동일자를 날짜로 입력하세요.' };
        if (nv > today) return { success: false, message: '활동일자가 오늘보다 뒤입니다.' };
      } else if (k === '활동시간') {
        if (nv) { var tn = _volTimeNorm_(nv); if (tn.error) return { success: false, message: tn.error }; nv = tn.value; if (nv === String(ov).trim()) continue; }
      } else if (k === '봉사내용') {
        if (!nv) return { success: false, message: '봉사내용은 비울 수 없습니다.' };
        if (nv.length > 5000) return { success: false, message: '봉사내용이 너무 깁니다(5000자까지).' };
      } else if (nv.length > 100) return { success: false, message: k + '이(가) 너무 깁니다(100자까지).' };
      changes.push({ 항목: k, 이전값: ov, 새값: nv });
    }
    if (!changes.length) return { success: false, message: '바뀐 내용이 없습니다.' };
    var now = _nowStr_(), batch = _volLogId_(), actorId = g.superAdmin ? 'admin' : (g.employee ? String(g.employee.직원ID) : ''), actor = _volActor_(g);
    var timeChanged = changes.some(function (c) { return c.항목 === '활동일자' || c.항목 === '활동시간'; }), vmsReset = false;
    changes.forEach(function (c) { _volSetText_(sh, r._row, hm[c.항목] + 1, c.새값); });
    if (timeChanged && String(r['VMS입력'] || '').toUpperCase() === 'Y') {
      changes.push({ 항목: 'VMS입력', 이전값: '입력 완료(' + _volText_(r['VMS입력자'], 'yyyy-MM-dd') + ' ' + _volText_(r['VMS입력일시'], 'yyyy-MM-dd HH:mm:ss') + ')', 새값: '재입력 필요(일자·시간이 바뀌어 자동 해제)' });
      sh.getRange(r._row, hm['VMS입력'] + 1).setValue(''); _volSetText_(sh, r._row, hm['VMS입력자'] + 1, ''); _volSetText_(sh, r._row, hm['VMS입력일시'] + 1, ''); vmsReset = true;
    }
    var after = function (k) { var c = changes.filter(function (x) { return x.항목 === k; })[0]; return c ? c.새값 : oldOf(k); };
    _volLogAppend_(changes.map(function (c, i) {
      return { 이력ID: batch + '-' + (i + 1), 묶음ID: batch, 일시: now, 구분: '수정', 일지ID: String(일지ID), 봉사자ID: String(r['봉사자ID'] || ''), 봉사자명: _volText_(r['봉사자명'], 'yyyy-MM-dd'), 활동일자: after('활동일자'),
        수정자ID: actorId, 수정자: actor, 항목: c.항목, 이전값: c.이전값, 새값: c.새값, 사유: reason };
    }));
    return { success: true, 변경: changes, VMS해제: vmsReset, 활동일자: after('활동일자'), 활동시간: after('활동시간'), 활동부서: after('활동부서'), 봉사내용: after('봉사내용') };
  } finally { lock.releaseLock(); }
}
// 일지 하나의 수정·삭제 이력(새것부터). 직원이면 누구나 본다.
function getVolunteerJournalLog(일지ID) {
  _requireStaff_();
  return _vjLogRows_(function (r) { return String(r['일지ID']) === String(일지ID); });
}
function _vjLogRows_(filter, limit) {
  var sh = _vjLogSheet_(); if (sh.getLastRow() < 2) return [];
  var out = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, _VJL_HEADERS_.length).getDisplayValues().forEach(function (v) {
    var o = {}; _VJL_HEADERS_.forEach(function (h, i) { o[h] = v[i]; });
    if (o['이력ID'] && (!filter || filter(o))) out.push(o);
  });
  out.sort(function (a, b) { return String(b.일시).localeCompare(String(a.일시)) || String(b.이력ID).localeCompare(String(a.이력ID)); });
  return limit ? out.slice(0, limit) : out;
}
// 전체 이력(관리자·자원봉사 담당자만) — 삭제된 일지의 이력도 여기서 본다.
function getVolunteerEditLogAll(limit) {
  var g = _requireStaff_();
  if (!(g.superAdmin || (g.employee && g.employee.행정담당자) || _volManagerIds_().indexOf(String(g.employee ? g.employee.직원ID : '')) !== -1)) return { success: false, message: '전체 이력은 관리자와 자원봉사 담당자만 볼 수 있습니다.' };
  return { success: true, 목록: _vjLogRows_(null, Number(limit) || 200) };
}

// 봉사일지 한 건 삭제(행 자체를 지운다 — 되돌릴 수 없음). 봉사자의 서명·피드백도 함께 사라진다. 사유 필수, 지운 일지의 내용(서명 그림 제외)은 이력에 통째로 남는다.
function deleteVolunteerJournal(일지ID, 사유) {
  var g = _requireStaff_(), reason = String(사유 || '').trim();
  if (!일지ID) return { success: false, message: '일지ID가 없습니다.' };
  if (reason.length < 2) return { success: false, message: '삭제 사유를 입력하세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _vjSheet_();
    var r = _rows_(sh).filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
    if (!r) return { success: false, message: '일지를 찾을 수 없습니다. (이미 삭제됐을 수 있습니다)' };
    var vol = _rows_(_volSheet_()).filter(function (x) { return String(x['봉사자ID']) === String(r['봉사자ID']); })[0] || {};
    if (!_volCanEditJournal_(g, r, vol)) return { success: false, message: '이 일지는 그 봉사자의 담당 직원과 관리자만 삭제할 수 있습니다.' };
    var snap = {}; _VJ_HEADERS_.forEach(function (h) {
      if (h === '서명' || h === '직원서명') { snap[h] = String(r[h] || '').trim() ? '있음(그림은 저장하지 않음)' : ''; return; }
      snap[h] = _volText_(r[h], h === '활동시간' ? 'HH:mm' : 'yyyy-MM-dd HH:mm:ss');
    });
    var snapText = JSON.stringify(snap); if (snapText.length > 45000) snapText = snapText.slice(0, 45000);
    var batch = _volLogId_(), actorId = g.superAdmin ? 'admin' : (g.employee ? String(g.employee.직원ID) : '');
    _volLogAppend_([{ 이력ID: batch + '-1', 묶음ID: batch, 일시: _nowStr_(), 구분: '삭제', 일지ID: String(일지ID), 봉사자ID: String(r['봉사자ID'] || ''), 봉사자명: _volText_(r['봉사자명'], 'yyyy-MM-dd'),
      활동일자: _volText_(r['활동일자'], 'yyyy-MM-dd'), 수정자ID: actorId, 수정자: _volActor_(g), 항목: '일지 전체', 이전값: snapText, 새값: '(삭제됨)', 사유: reason }]);          // 이력을 먼저 남기고 지운다
    sh.deleteRow(r._row);
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 봉사자 삭제 — 일지가 하나라도 남아 있으면 막는다(일지를 먼저 삭제). 실제 봉사 기록 보호.
function deleteVolunteer(봉사자ID) {
  _requireVolDeleter_();
  if (!봉사자ID) return { success: false, message: '봉사자ID가 없습니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var n = _rows_(_vjSheet_()).filter(function (x) { return x['일지ID'] && String(x['봉사자ID']) === String(봉사자ID); }).length;
    if (n > 0) return { success: false, message: '이 봉사자의 봉사일지가 ' + n + '건 남아 있습니다. 일지를 먼저 삭제하세요.' };
    var sh = _volSheet_();
    var r = _rows_(sh).filter(function (x) { return String(x['봉사자ID']) === String(봉사자ID); })[0];
    if (!r) return { success: false, message: '봉사자를 찾을 수 없습니다. (이미 삭제됐을 수 있습니다)' };
    sh.deleteRow(r._row);
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 봉사일지 목록 — 목록에 필요한 것(누가·언제·지원직원·VMS)과, 행을 열었을 때 쓸 내용·질문·피드백을 함께 준다.
function getVolunteerJournals(opts) {
  _requireStaff_();
  opts = opts || {};
  var vols = {};
  _rows_(_volSheet_()).forEach(function (r) { if (r['봉사자ID']) vols[String(r['봉사자ID'])] = r; });
  var rows = _rows_(_vjSheet_()).filter(function (r) { return r['일지ID']; });
  if (opts.무피드백만) rows = rows.filter(function (r) { return !String(r['담당직원코멘트'] || '').trim(); });
  if (opts.VMS미입력만) rows = rows.filter(function (r) { return String(r['VMS입력'] || '').toUpperCase() !== 'Y'; });
  if (opts.q) {
    var q = String(opts.q).trim();
    rows = rows.filter(function (r) { return String(r['봉사자명'] || '').indexOf(q) !== -1; });
  }
  var gv = _requireStaff_(), editCnt = {};          // 수정·삭제 이력 건수(일지별 수정 묶음 수)
  safe_(function () { var seen = {}; _vjLogRows_(function (o) { return o['구분'] === '수정'; }).forEach(function (o) { if (seen[o['묶음ID']]) return; seen[o['묶음ID']] = 1; editCnt[o['일지ID']] = (editCnt[o['일지ID']] || 0) + 1; }); });
  return rows.map(function (r) {
    var vol = vols[String(r['봉사자ID'])] || {}, can = _volCanEditJournal_(gv, r, vol);
    return {
      삭제가능: can, 수정가능: can, 수정횟수: editCnt[String(r['일지ID'])] || 0,
      일지ID: String(r['일지ID']), 봉사자ID: String(r['봉사자ID'] || ''), 봉사자명: _volText_(r['봉사자명'], 'yyyy-MM-dd'),
      활동부서: _volText_(r['활동부서'], 'yyyy-MM-dd'), 활동일자: _volText_(r['활동일자'], 'yyyy-MM-dd'), 활동시간: _volText_(r['활동시간'], 'HH:mm'),
      봉사내용: _volText_(r['봉사내용'], 'yyyy-MM-dd'), 봉사소감: _volText_(r['봉사소감'], 'yyyy-MM-dd'),
      담당직원코멘트: _volText_(r['담당직원코멘트'], 'yyyy-MM-dd HH:mm:ss'), 코멘트작성자: _volText_(r['코멘트작성자'], 'yyyy-MM-dd'),
      코멘트작성일시: _volText_(r['코멘트작성일시'], 'yyyy-MM-dd HH:mm:ss'),
      제출일시: _volText_(r['제출일시'], 'yyyy-MM-dd HH:mm:ss'),
      지원직원: _volText_(r['지원직원'], 'yyyy-MM-dd') || _volText_(vol['담당직원명'], 'yyyy-MM-dd'),
      VMS입력: String(r['VMS입력'] || '').toUpperCase() === 'Y',
      VMS입력자: _volText_(r['VMS입력자'], 'yyyy-MM-dd'), VMS입력일시: _volText_(r['VMS입력일시'], 'yyyy-MM-dd HH:mm:ss'),
      메일있음: !!String(vol['이메일'] || '').trim(),
      메일발송일시: _volText_(r['피드백메일발송일시'], 'yyyy-MM-dd HH:mm:ss'),
      서명있음: !!String(r['서명'] || '').trim(), 직원서명있음: !!String(r['직원서명'] || '').trim(),                    // 서명 그림 자체는 목록에 싣지 않는다(용량) — getVolunteerSignature 로 따로
      서명일시: _volText_(r['서명일시'], 'yyyy-MM-dd HH:mm:ss'),
      슬랙알림: _volText_(r['슬랙알림'], 'yyyy-MM-dd')
    };
  }).sort(function (a, b) {
    var d = String(b.활동일자).localeCompare(String(a.활동일자));
    return d !== 0 ? d : String(b.제출일시).localeCompare(String(a.제출일시));
  });
}

function _volActor_(g) { return g.superAdmin ? '관리자' : (g.employee ? g.employee.이름 : ''); }

// 한 일지의 서명 그림(PNG data URL). 목록이 무거워지지 않게 행을 열 때만 가져온다.
function getVolunteerSignature(일지ID) {
  _requireStaff_();
  var r = _rows_(_vjSheet_()).filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
  if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
  var ok = function (v) { v = String(v || ''); return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(v) ? v : ''; };
  return { success: true, 서명: ok(r['서명']), 서명일시: _volText_(r['서명일시'], 'yyyy-MM-dd HH:mm:ss'),
    직원서명: ok(r['직원서명']), 직원서명일시: _volText_(r['직원서명일시'], 'yyyy-MM-dd HH:mm:ss'), 직원서명자: _volText_(r['직원서명자'], 'yyyy-MM-dd') };
}

// VMS(자원봉사 관리 시스템) 입력 여부 체크 — 누가 언제 체크했는지 같이 남긴다.
function setVolunteerVms(일지ID, 입력) {
  var g = _requireStaff_();
  if (!일지ID) return { success: false, message: '일지ID가 없습니다.' };
  var sh = _vjSheet_(), rows = _rows_(sh);
  var r = rows.filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
  if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
  var hm = _headerMap_(sh);
  var by = 입력 ? _volActor_(g) : '', at = 입력 ? _nowStr_() : '';
  sh.getRange(r._row, hm['VMS입력'] + 1).setValue(입력 ? 'Y' : '');
  _volSetText_(sh, r._row, hm['VMS입력자'] + 1, by);
  _volSetText_(sh, r._row, hm['VMS입력일시'] + 1, at);
  return { success: true, VMS입력: !!입력, VMS입력자: by, VMS입력일시: at };
}

// 피드백 저장 + 봉사자 메일 발송. 글이 이전과 같으면(다시 저장만 눌렀을 때) 메일을 또 보내지 않는다.
//   mail.status: sent(발송) · no-email(봉사자 메일 주소 없음) · failed(발송 실패) · unchanged(이전과 같아 안 보냄) · empty(빈 피드백)
function saveVolunteerComment(일지ID, comment, 서명) {
  var _g = _requireStaff_();
  if (!일지ID) return { success: false, message: '일지ID가 없습니다.' };
  var sh = _vjSheet_(), rows = _rows_(sh);
  var r = rows.filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
  if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
  var 작성자명 = _volActor_(_g);
  var hm = _headerMap_(sh);
  var text = String(comment || '').trim();
  var prev = String(r['담당직원코멘트'] || '').trim();
  var now = _nowStr_();
  sh.getRange(r._row, hm['담당직원코멘트'] + 1).setValue(text);
  _volSetText_(sh, r._row, hm['코멘트작성자'] + 1, 작성자명);
  _volSetText_(sh, r._row, hm['코멘트작성일시'] + 1, now);
  // 직원(프로그램 담당자) 서명 — 관리자가 등록해 둔 서명만 쓴다(서명 인자는 무시). 피드백과 함께 저장한다(활동일지 출력의 '프로그램 담당자' 칸).
  var sigUrl = _g.employee ? _staffSigOf_(_g.employee.직원ID) : '';
  var sigSaved = false;
  if (sigUrl && hm['직원서명'] != null) {
    _volSetText_(sh, r._row, hm['직원서명'] + 1, sigUrl);
    if (hm['직원서명일시'] != null) _volSetText_(sh, r._row, hm['직원서명일시'] + 1, now);
    if (hm['직원서명자'] != null) _volSetText_(sh, r._row, hm['직원서명자'] + 1, 작성자명);
    sigSaved = true;
  }

  var mail = { status: 'empty' };
  if (text && text === prev) {
    mail = { status: 'unchanged' };
  } else if (text) {
    var vol = _rows_(_volSheet_()).filter(function (x) { return String(x['봉사자ID']) === String(r['봉사자ID']); })[0];
    var to = vol ? String(vol['이메일'] || '').trim() : '';
    if (!to || _actAsMute_()) {          // 데이터 계정 대리 중에는 봉사자에게 메일을 보내지 않는다
      mail = { status: to ? 'muted' : 'no-email' };
    } else {
      try {
        _sendVolunteerFeedbackMail_(to, r, text, 작성자명);
        if (hm['피드백메일발송일시'] != null) _volSetText_(sh, r._row, hm['피드백메일발송일시'] + 1, now);
        mail = { status: 'sent', 발송일시: now };
      } catch (err) {
        mail = { status: 'failed', message: String((err && err.message) || err) };
      }
    }
  }
  return { success: true, 코멘트작성자: 작성자명, 코멘트작성일시: now, mail: mail, 직원서명: sigSaved };
}

function _sendVolunteerFeedbackMail_(to, row, feedback, 작성자명) {
  var name = _volText_(row['봉사자명'], 'yyyy-MM-dd');
  var date = _volText_(row['활동일자'], 'yyyy-MM-dd');
  var clip = function (t, n) { t = String(t || '').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
  var url = ''; try { url = PropertiesService.getScriptProperties().getProperty('VOLUNTEER_APP_URL') || ''; } catch (e) {}
  var lines = [
    name + ' 님, 안녕하세요.',
    _instName_() + ' 자원봉사 일지에 담당 직원의 피드백이 도착했습니다.',
    '',
    '■ 봉사일: ' + date + (row['활동부서'] ? ' · ' + _volText_(row['활동부서'], 'yyyy-MM-dd') : ''),
    '■ 남기신 봉사 내용: ' + clip(_volText_(row['봉사내용'], 'yyyy-MM-dd'), 300)
  ];
  var q = clip(_volText_(row['봉사소감'], 'yyyy-MM-dd'), 300);
  if (q) lines.push('■ 남기신 소감·질문: ' + q);
  lines.push('', '■ 담당 직원 피드백' + (작성자명 ? ' (' + 작성자명 + ')' : ''), feedback);
  if (url) lines.push('', '자원봉사자 앱에서도 확인할 수 있습니다: ' + url);
  lines.push('', '감사합니다.', _instName_());
  MailApp.sendEmail({
    to: to, subject: '[' + _instName_() + '] 자원봉사 일지 피드백이 도착했습니다',
    body: lines.join('\n'), name: (CONFIG.APP_TITLE || _instName_())
  });
}
