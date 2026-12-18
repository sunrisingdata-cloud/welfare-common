// ============================================================================
// 이음벗(동료지원가) — 2026-10-31 신설. 수퍼비전·출근부·명단 관리 (직원 화면)
//   이음벗 본인이 쓰는 앱(sunrising-peer, 완전히 다른 Apps Script 프로젝트)이 이 스프레드시트(서비스기록 데이터 파일)에 직접 쓰는 탭을 여기서 읽는다:
//     이음벗명부 · 이음벗일지(업무일지 형식: 업무내용·평가, 서명 없음) · 이음벗출근(하루 한 줄)
//   여기서 직원이 하는 일: 이음벗 등록·수정·비활성, 일지 보고 수퍼비전 코멘트, 이음벗별 수퍼비전 기록(이음벗수퍼비전 탭 — 이 앱만 쓴다),
//   출근부 보기·고치기. 열 이름을 바꾸면 그 앱(00_config.js·02_peer.js·03_journal.js·05_attend.js)도 같이 고칠 것.
//   자원봉사자 쪽(78_volunteer.js)의 텍스트·생년월일 도우미(_volText_·_volBirth_·_volPhone_·_volSetText_)를 그대로 쓴다.
// ============================================================================

var _PEER_HEADERS_ = ['이음벗ID', '이름', '연락처', '등록일시', '등록자', '활성', '생년월일', '담당직원ID', '담당직원명'];
function _prSheet_() { var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '이음벗명부', _PEER_HEADERS_); _addMissingCols_(s, _PEER_HEADERS_); return s; }
var _PJ_HEADERS_ = ['일지ID', '이음벗ID', '이음벗명', '활동부서', '활동일자', '활동시간',
  '업무내용', '평가', '수퍼비전코멘트', '코멘트작성자', '코멘트작성일시', '제출일시', '지원직원'];
function _pjSheet_() { var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '이음벗일지', _PJ_HEADERS_); _addMissingCols_(s, _PJ_HEADERS_); return s; }
var _PA_HEADERS_ = ['출근ID', '이음벗ID', '이음벗명', '날짜', '출근시각', '퇴근시각', '근무분', '비고', '수정자', '수정일시'];
function _paSheet_() { var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '이음벗출근', _PA_HEADERS_); _addMissingCols_(s, _PA_HEADERS_); return s; }
var _PS_HEADERS_ = ['수퍼비전ID', '이음벗ID', '이음벗명', '일시', '수퍼바이저ID', '수퍼바이저명', '내용', '다음과제', '생성일시', '수정일시'];
function _psSheet_() { var s = _ensureSheet_(_ss_('기초정보_SS_ID'), '이음벗수퍼비전', _PS_HEADERS_); _addMissingCols_(s, _PS_HEADERS_); return s; }

function _prActor_(g) { return g.superAdmin ? '관리자' : (g.employee ? g.employee.이름 : ''); }
function _prActorId_(g) { return g.employee ? String(g.employee.직원ID) : ''; }
function _prHm_(v) {                         // 시트가 시간으로 바꿔 둔 값(Date)도 'HH:mm' 글자로
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'HH:mm');
  var m = String(v).match(/(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}
function _prMin_(hm) { var m = String(hm || '').match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }

function _nextPeerId_() {
  var max = 0;
  _rows_(_prSheet_()).forEach(function (r) { var m = String(r['이음벗ID'] || '').match(/^P0*(\d+)$/i); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  return 'P' + ('000' + (max + 1)).slice(-4);
}
function _peerView_(r) {
  return {
    이음벗ID: String(r['이음벗ID']), 이름: _volText_(r['이름'], 'yyyy-MM-dd'), 연락처: _volPhone_(r['연락처']), 생년월일: _volBirth_(r['생년월일']),
    담당직원ID: _volText_(r['담당직원ID'], 'yyyy-MM-dd'), 담당직원명: _volText_(r['담당직원명'], 'yyyy-MM-dd'),
    등록일시: _volText_(r['등록일시'], 'yyyy-MM-dd HH:mm:ss'), 등록자: _volText_(r['등록자'], 'yyyy-MM-dd'),
    활성: String(r['활성'] || 'Y').toUpperCase() !== 'N'
  };
}

// ── 명단 ────────────────────────────────────────────────────────────────
function getPeers() {
  _requireStaff_();
  var cnt = {}, last = {}, month = {}, ym = _todayYmd_().slice(0, 7);
  _rows_(_pjSheet_()).forEach(function (r) { if (r['일지ID']) { var k = String(r['이음벗ID'] || ''); cnt[k] = (cnt[k] || 0) + 1; } });
  _rows_(_paSheet_()).forEach(function (r) {
    var k = String(r['이음벗ID'] || ''), d = _volText_(r['날짜'], 'yyyy-MM-dd');
    if (!k || !d) return;
    if (!last[k] || d > last[k]) last[k] = d;
    if (d.indexOf(ym) === 0 && _prHm_(r['출근시각'])) month[k] = (month[k] || 0) + 1;
  });
  return _rows_(_prSheet_()).filter(function (r) { return r['이음벗ID']; }).map(function (r) {
    var v = _peerView_(r); v.일지수 = cnt[v.이음벗ID] || 0; v.최근출근 = last[v.이음벗ID] || ''; v.이번달출근 = month[v.이음벗ID] || 0; return v;
  }).sort(function (a, b) { return String(a.이름).localeCompare(String(b.이름), 'ko'); });
}
function _peerCheck_(data, exceptId) {
  var name = String(data.이름 || '').trim();
  if (!name) return { ok: false, message: '이름을 입력하세요.' };
  var birthRaw = String(data.생년월일 || '').trim();
  if (!birthRaw) return { ok: false, message: '생년월일을 입력해 주세요.' };
  var birth = _volBirth_(birthRaw);
  if (!birth) return { ok: false, message: '생년월일은 숫자 8자리로 입력하세요. 예) 19900102' };
  var dup = _rows_(_prSheet_()).filter(function (r) { return r['이음벗ID'] && String(r['이음벗ID']) !== String(exceptId || '') && String(r['이름']).trim() === name && (birth ? _volBirth_(r['생년월일']) === birth : true); })[0];
  if (dup) return { ok: false, message: '같은 이름' + (birth ? '·생년월일' : '') + '의 이음벗이 이미 있습니다(' + dup['이음벗ID'] + ').' };
  var 담당ID = String(data.담당직원ID || '').trim(), 담당명 = '';
  if (담당ID) { var e = _getEmployeeById_(담당ID); if (!e || e._error) return { ok: false, message: '담당 직원을 직원명부에서 찾을 수 없습니다.' }; 담당명 = e.이름; }
  return { ok: true, v: { 이름: name, 연락처: String(data.연락처 || '').trim(), 생년월일: birth, 담당직원ID: 담당ID, 담당직원명: 담당명 } };
}
function registerPeer(data) {
  var g = _requireStaff_();
  var c = _peerCheck_(data || {}); if (!c.ok) return { success: false, message: c.message };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _prSheet_(), id = _nextPeerId_(), hm = _headerMap_(sh);
    _append_(sh, { 이음벗ID: id, 이름: c.v.이름, 등록일시: _nowStr_(), 등록자: _prActor_(g), 활성: 'Y', 담당직원ID: c.v.담당직원ID, 담당직원명: c.v.담당직원명 });
    var row = sh.getLastRow();
    _volSetText_(sh, row, hm['연락처'] + 1, c.v.연락처); _volSetText_(sh, row, hm['생년월일'] + 1, c.v.생년월일);
    return { success: true, 이음벗ID: id };
  } finally { lock.releaseLock(); }
}
function updatePeer(이음벗ID, data) {
  _requireStaff_();
  var c = _peerCheck_(data || {}, 이음벗ID); if (!c.ok) return { success: false, message: c.message };
  var sh = _prSheet_(), r = _rows_(sh).filter(function (x) { return String(x['이음벗ID']) === String(이음벗ID); })[0];
  if (!r) return { success: false, message: '이음벗을 찾을 수 없습니다.' };
  var hm = _headerMap_(sh);
  _volSetText_(sh, r._row, hm['이름'] + 1, c.v.이름); _volSetText_(sh, r._row, hm['연락처'] + 1, c.v.연락처); _volSetText_(sh, r._row, hm['생년월일'] + 1, c.v.생년월일);
  _volSetText_(sh, r._row, hm['담당직원ID'] + 1, c.v.담당직원ID); _volSetText_(sh, r._row, hm['담당직원명'] + 1, c.v.담당직원명);
  return { success: true };
}
function setPeerActive(이음벗ID, 활성) {
  _requireStaff_();
  var sh = _prSheet_(), r = _rows_(sh).filter(function (x) { return String(x['이음벗ID']) === String(이음벗ID); })[0];
  if (!r) return { success: false, message: '이음벗을 찾을 수 없습니다.' };
  sh.getRange(r._row, _headerMap_(sh)['활성'] + 1).setValue(활성 ? 'Y' : 'N');
  return { success: true };
}

// ── 활동일지 + 수퍼비전 코멘트 ────────────────────────────────────────────
function getPeerJournals(opts) {
  _requireStaff_();
  opts = opts || {};
  var rows = _rows_(_pjSheet_()).filter(function (r) { return r['일지ID']; });
  if (opts.이음벗ID) rows = rows.filter(function (r) { return String(r['이음벗ID']) === String(opts.이음벗ID); });
  if (opts.무코멘트만) rows = rows.filter(function (r) { return !String(r['수퍼비전코멘트'] || '').trim(); });
  if (opts.q) { var q = String(opts.q).trim(); rows = rows.filter(function (r) { return String(r['이음벗명'] || '').indexOf(q) !== -1; }); }
  return rows.map(function (r) {
    return {
      일지ID: String(r['일지ID']), 이음벗ID: String(r['이음벗ID'] || ''), 이음벗명: _volText_(r['이음벗명'], 'yyyy-MM-dd'),
      활동부서: _volText_(r['활동부서'], 'yyyy-MM-dd'), 활동일자: _volText_(r['활동일자'], 'yyyy-MM-dd'), 활동시간: _volText_(r['활동시간'], 'HH:mm'),
      업무내용: _volText_(r['업무내용'], 'yyyy-MM-dd'), 평가: _volText_(r['평가'], 'yyyy-MM-dd'),
      수퍼비전코멘트: _volText_(r['수퍼비전코멘트'], 'yyyy-MM-dd HH:mm:ss'), 코멘트작성자: _volText_(r['코멘트작성자'], 'yyyy-MM-dd'),
      코멘트작성일시: _volText_(r['코멘트작성일시'], 'yyyy-MM-dd HH:mm:ss'), 제출일시: _volText_(r['제출일시'], 'yyyy-MM-dd HH:mm:ss'),
      지원직원: _volText_(r['지원직원'], 'yyyy-MM-dd')
    };
  }).sort(function (a, b) { var d = String(b.활동일자).localeCompare(String(a.활동일자)); return d !== 0 ? d : String(b.제출일시).localeCompare(String(a.제출일시)); });
}
function savePeerComment(일지ID, comment) {
  var g = _requireStaff_();
  var sh = _pjSheet_(), r = _rows_(sh).filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
  if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
  var hm = _headerMap_(sh), now = _nowStr_();
  sh.getRange(r._row, hm['수퍼비전코멘트'] + 1).setValue(String(comment || '').trim());
  _volSetText_(sh, r._row, hm['코멘트작성자'] + 1, _prActor_(g)); _volSetText_(sh, r._row, hm['코멘트작성일시'] + 1, now);
  return { success: true, 코멘트작성자: _prActor_(g), 코멘트작성일시: now };
}

// ── 이음벗별 수퍼비전 기록 ────────────────────────────────────────────────
function _supView_(r) {
  return { 수퍼비전ID: String(r['수퍼비전ID']), 이음벗ID: String(r['이음벗ID'] || ''), 이음벗명: _volText_(r['이음벗명'], 'yyyy-MM-dd'),
    일시: _volText_(r['일시'], 'yyyy-MM-dd'), 수퍼바이저ID: String(r['수퍼바이저ID'] || ''), 수퍼바이저명: _volText_(r['수퍼바이저명'], 'yyyy-MM-dd'),
    내용: _volText_(r['내용'], 'yyyy-MM-dd'), 다음과제: _volText_(r['다음과제'], 'yyyy-MM-dd'), 생성일시: _volText_(r['생성일시'], 'yyyy-MM-dd HH:mm:ss') };
}
function getPeerSupervisions(이음벗ID) {
  _requireStaff_();
  return _rows_(_psSheet_()).filter(function (r) { return r['수퍼비전ID'] && (!이음벗ID || String(r['이음벗ID']) === String(이음벗ID)); })
    .map(_supView_).sort(function (a, b) { return String(b.일시).localeCompare(String(a.일시)) || String(b.생성일시).localeCompare(String(a.생성일시)); });
}
// data = { 수퍼비전ID?(수정), 이음벗ID, 일시, 내용, 다음과제 }
function savePeerSupervision(data) {
  var g = _requireStaff_();
  data = data || {};
  var peer = _rows_(_prSheet_()).filter(function (r) { return String(r['이음벗ID']) === String(data.이음벗ID); })[0];
  if (!peer) return { success: false, message: '이음벗을 선택하세요.' };
  var 내용 = String(data.내용 || '').trim();
  if (!내용) return { success: false, message: '수퍼비전 내용을 입력하세요.' };
  var 일시 = String(data.일시 || '').trim() || _todayYmd_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(일시)) return { success: false, message: '일시는 날짜(예: 2026-11-02)로 입력하세요.' };
  var sh = _psSheet_(), hm = _headerMap_(sh), now = _nowStr_();
  var same = _rows_(sh).filter(function (r) { return r['수퍼비전ID'] && String(r['수퍼비전ID']) !== String(data.수퍼비전ID || '') && String(r['이음벗ID']) === String(peer['이음벗ID']) && _ymd_(r['일시']) === 일시; })[0];
  var cur = data.수퍼비전ID ? _rows_(sh).filter(function (r) { return String(r['수퍼비전ID']) === String(data.수퍼비전ID); })[0] : null;
  if (same && !(cur && _ymd_(cur['일시']) === 일시) && !(data.중복허용 === true && g.superAdmin)) return { success: false, existingId: String(same['수퍼비전ID']), message: '같은 날의 수퍼비전 기록이 이미 있습니다(' + 일시 + '). 그 기록을 고쳐 주세요.' };
  if (data.수퍼비전ID) {
    var ex = _rows_(sh).filter(function (r) { return String(r['수퍼비전ID']) === String(data.수퍼비전ID); })[0];
    if (!ex) return { success: false, message: '수퍼비전 기록을 찾을 수 없습니다.' };
    if (!g.superAdmin && String(ex['수퍼바이저ID']) !== _prActorId_(g)) return { success: false, message: '쓴 사람 본인(또는 관리자)만 고칠 수 있습니다.' };
    _volSetText_(sh, ex._row, hm['일시'] + 1, 일시); _volSetText_(sh, ex._row, hm['내용'] + 1, 내용); _volSetText_(sh, ex._row, hm['다음과제'] + 1, String(data.다음과제 || '').trim());
    _volSetText_(sh, ex._row, hm['수정일시'] + 1, now);
    return { success: true, 수퍼비전ID: String(data.수퍼비전ID) };
  }
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var id = 'SV-' + now.replace(/\D/g, '').slice(0, 14) + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 3);
    _append_(sh, { 수퍼비전ID: id, 이음벗ID: String(peer['이음벗ID']), 이음벗명: _volText_(peer['이름'], 'yyyy-MM-dd'), 일시: 일시, 수퍼바이저ID: _prActorId_(g), 수퍼바이저명: _prActor_(g),
      내용: 내용, 다음과제: String(data.다음과제 || '').trim(), 생성일시: now, 수정일시: '' });
    var row = sh.getLastRow(); _volSetText_(sh, row, hm['일시'] + 1, 일시);
    return { success: true, 수퍼비전ID: id };
  } finally { lock.releaseLock(); }
}
function deletePeerSupervision(수퍼비전ID) {
  var g = _requireStaff_();
  var sh = _psSheet_(), r = _rows_(sh).filter(function (x) { return String(x['수퍼비전ID']) === String(수퍼비전ID); })[0];
  if (!r) return { success: false, message: '수퍼비전 기록을 찾을 수 없습니다.' };
  if (!g.superAdmin && String(r['수퍼바이저ID']) !== _prActorId_(g)) return { success: false, message: '쓴 사람 본인(또는 관리자)만 지울 수 있습니다.' };
  sh.deleteRow(r._row);
  return { success: true };
}

// ── 출근부 ──────────────────────────────────────────────────────────────
// 한 달 출근부 — 이음벗별 날짜 칸. 활성인 이음벗과, 그 달에 기록이 있는 이음벗을 보여 준다. 근무시간 합계는 근무분(퇴근 − 출근).
function getPeerAttendance(ym) {
  _requireStaff_();
  ym = /^\d{4}-\d{2}$/.test(String(ym || '')) ? String(ym) : _todayYmd_().slice(0, 7);
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)), days = new Date(y, m, 0).getDate();
  var by = {};
  _rows_(_paSheet_()).forEach(function (r) {
    var d = _volText_(r['날짜'], 'yyyy-MM-dd'); if (d.indexOf(ym) !== 0) return;
    var k = String(r['이음벗ID'] || ''); (by[k] = by[k] || {})[d] = { 출근: _prHm_(r['출근시각']), 퇴근: _prHm_(r['퇴근시각']), 근무분: r['근무분'] === '' || r['근무분'] == null ? null : Number(r['근무분']), 비고: String(r['비고'] || '') };
  });
  var rows = [];
  _rows_(_prSheet_()).filter(function (r) { return r['이음벗ID']; }).forEach(function (r) {
    var v = _peerView_(r), recs = by[v.이음벗ID] || {};
    if (!v.활성 && !Object.keys(recs).length) return;
    var ds = Object.keys(recs).filter(function (d) { return recs[d].출근; });
    rows.push({ 이음벗ID: v.이음벗ID, 이름: v.이름, 활성: v.활성, 일수: ds.length, 총근무분: ds.reduce(function (s, d) { return s + (recs[d].근무분 || 0); }, 0), 날짜별: recs });
  });
  rows.sort(function (a, b) { return String(a.이름).localeCompare(String(b.이름), 'ko'); });
  return { 월: ym, 일수: days, 이음벗: rows };
}
// 직원이 출근·퇴근을 고치거나 새로 넣는다(퇴근을 못 눌렀거나 오기록). 비고에 고친 사람·시각이 남는다. 출근·퇴근 둘 다 비우면 그날 기록을 지운다.
function editPeerAttendance(이음벗ID, 날짜, 출근, 퇴근, 비고) {
  var g = _requireStaff_();
  var date = String(날짜 || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { success: false, message: '날짜를 확인하세요.' };
  var a = _prHm_(출근), b = _prHm_(퇴근);
  if ((String(출근 || '').trim() && !a) || (String(퇴근 || '').trim() && !b)) return { success: false, message: '시간은 09:00 처럼 입력하세요.' };
  var peer = _rows_(_prSheet_()).filter(function (r) { return String(r['이음벗ID']) === String(이음벗ID); })[0];
  if (!peer) return { success: false, message: '이음벗을 찾을 수 없습니다.' };
  if (b && !a) return { success: false, message: '퇴근 시각만 넣을 수는 없습니다. 출근 시각도 입력하세요.' };
  var mins = a && b ? _prMin_(b) - _prMin_(a) : '';
  if (a && b && mins < 0) return { success: false, message: '퇴근이 출근보다 빠릅니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _paSheet_(), hm = _headerMap_(sh), now = _nowStr_();
    var ex = _rows_(sh).filter(function (r) { return String(r['이음벗ID']) === String(이음벗ID) && _volText_(r['날짜'], 'yyyy-MM-dd') === date; })[0];
    if (!a && !b) { if (ex) sh.deleteRow(ex._row); return { success: true, 삭제: !!ex }; }
    var note = String(비고 || '').trim(), mark = '직원 수정(' + _prActor_(g) + ' ' + now.slice(0, 16) + ')';
    var full = [note, mark].filter(String).join(' · ');
    if (ex) {
      _volSetText_(sh, ex._row, hm['출근시각'] + 1, a); _volSetText_(sh, ex._row, hm['퇴근시각'] + 1, b);
      sh.getRange(ex._row, hm['근무분'] + 1).setValue(mins);
      _volSetText_(sh, ex._row, hm['비고'] + 1, full); _volSetText_(sh, ex._row, hm['수정자'] + 1, _prActor_(g)); _volSetText_(sh, ex._row, hm['수정일시'] + 1, now);
    } else {
      _append_(sh, { 출근ID: 'PA-' + date.replace(/-/g, '') + '-' + 이음벗ID, 이음벗ID: 이음벗ID, 이음벗명: _volText_(peer['이름'], 'yyyy-MM-dd'), 근무분: mins });
      var row = sh.getLastRow();
      _volSetText_(sh, row, hm['날짜'] + 1, date); _volSetText_(sh, row, hm['출근시각'] + 1, a); _volSetText_(sh, row, hm['퇴근시각'] + 1, b);
      _volSetText_(sh, row, hm['비고'] + 1, full); _volSetText_(sh, row, hm['수정자'] + 1, _prActor_(g)); _volSetText_(sh, row, hm['수정일시'] + 1, now);
    }
    return { success: true };
  } finally { lock.releaseLock(); }
}
