// ============================================================================
// 소그룹 본인 소감 — 직원 쪽 (2026-12-07, 사용자 확정)
//   흐름: 직원이 일지에 참석 회원을 넣고 임시저장(또는 제출) → 그 회원 앱에 '소감 쓰기'가 생긴다(요청) → 회원이 쓰고 보냄 → 직원이 일지의 개인소감 칸에 [넣기] → 일지 제출 때 '반영'.
//   대상: 개인소감 칸이 켜진 프로그램(F_개인소감=Y) 가운데 직원만 참석하는 일지가 아닌 것, 회원ID 가 있는 참석자(가족·외부 제외), 회원 앱을 쓰고 있고(상태 '사용') 폰이 연결된 회원.
//   두 앱은 '회원소감' 시트 한 장으로만 만난다(머리글은 ~/sunrising-member/05_sogam.js 의 SOGAM_HEAD_ 와 같아야 함 — 바꿀 땐 두 곳). 찾는 키 = (프로그램코드, 일시, 회원ID).
//   상태: 요청 → 작성중 → 보냄 → 반영 / 취소. 저장이 끝난 일지는 동기화가 실패해도 그대로 둔다(safe_). 로그에 회원 이름을 찍지 않는다.
// ============================================================================
var _SGM_HEAD_ = ['소감ID', '회원ID', '프로그램코드', '프로그램명', '일시', '세션ID', '상태', '생성직원ID', '생성일시', '소감', '저장일시', '보낸일시', '반영일시'];

function _sgmSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원소감', _SGM_HEAD_); }
function _sgmRows_() { return _rows_(_sgmSheet_()).filter(function (r) { return r['소감ID']; }); }
function _sgmStaffProg_(prog) { return String(prog['참석대상'] || '').split(',').map(function (x) { return x.trim(); }).indexOf('직원') >= 0; }
function _sgmStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }
function _sgmSame_(r, 프로그램코드, ymd) { return String(r['프로그램코드']).trim() === String(프로그램코드).trim() && _ymd_(r['일시']) === ymd; }
// 회원 앱을 쓰고 있고 폰이 연결된 회원ID
function _sgmReachable_() {
  var on = {}, out = {};
  _rows_(_maApp_()).forEach(function (r) { if (String(r['상태']) === '사용') on[String(r['회원ID']).trim()] = 1; });
  _rows_(_maDev_()).forEach(function (r) { var id = String(r['회원ID']).trim(); if (on[id] && String(r['활성']).toUpperCase() === 'Y') out[id] = 1; });
  return out;
}

// saveSession 이 임시저장·제출 때 부른다 — 새 참석자에게 '요청' 줄을 만들고, 빠진 참석자의 요청·작성중 줄은 취소한다. held = 이미 스크립트 잠금을 잡고 있음(제출 경로)
function _sgmSync_(prog, data, 직원ID, held) {
  if (!prog || String(prog['F_개인소감']).toUpperCase() !== 'Y' || _sgmStaffProg_(prog)) return 0;
  var code = String(prog['프로그램코드']), ymd = _ymd_(data && data.일시) || _todayYmd_(), want = {};
  ((data && data.참여) || []).forEach(function (p) {
    var id = p ? String(p.회원ID || '').trim() : '';
    if (id && !p.직원ID && p.구분 !== '가족' && p.구분 !== '외부') want[id] = 1;
  });
  var lock = held ? null : LockService.getScriptLock(); if (lock) lock.waitLock(15000);
  try {
    var sh = _sgmSheet_(), rows = _sgmRows_().filter(function (r) { return _sgmSame_(r, code, ymd) && String(r['상태']) !== '취소'; }), have = {}, n = 0;
    rows.forEach(function (r) {
      var id = String(r['회원ID']).trim(); have[id] = 1;
      if (!want[id] && ['요청', '작성중'].indexOf(String(r['상태'])) >= 0) { _updateRow_(sh, r._row, { 상태: '취소' }); n++; }
    });
    var reach = null;
    Object.keys(want).forEach(function (id) {
      if (have[id]) return;
      if (!reach) reach = _sgmReachable_();
      if (!reach[id]) return;
      _append_(sh, { 소감ID: 'SM' + Utilities.getUuid().replace(/-/g, '').slice(0, 14), 회원ID: id, 프로그램코드: code, 프로그램명: prog['프로그램명'] || '', 일시: ymd, 상태: '요청', 생성직원ID: 직원ID || '', 생성일시: _nowStr_() });
      n++;
    });
    return n;
  } finally { if (lock) lock.releaseLock(); }
}

// 일지 화면용 — 그 프로그램·날짜에 회원이 '보냄' 한 소감(반영된 것 포함). 쓰는 중인 글은 보여 주지 않는다.
//   보이는 범위(보안 검토 2026-12-07): 제출된 일지가 있으면 그 일지를 볼 수 있는 직원에게만(docVisible_ — 50_perm.js), 그 일지의 참석자 소감만.
//   아직 일지가 없는 임시저장 단계에서는 그 요청을 만든 직원(생성직원ID) 본인에게만(관리자는 전부). 이 단계의 참석자 명단은 임시저장에만 있어, 요청이 만들어진 회원만 돌려준다.
function getSessionSogam(프로그램코드, 일시) {
  var g = _requireStaff_();
  var ymd = _ymd_(일시) || _todayYmd_(), code = String(프로그램코드 || '').trim();
  if (!code) return { 목록: [] };
  var sess = _rows_(_sessionSheet_()).filter(function (r) { return r['세션ID'] && String(r['프로그램코드']).trim() === code && _ymd_(r['일시']) === ymd; });
  var allowed = null, me = g.employee ? String(g.employee.직원ID || '') : '';
  if (sess.length) {
    var seen = sess.filter(function (r) { return docVisible_(g, r); });
    if (!seen.length) return { 목록: [] };
    var ids = {}; seen.forEach(function (r) { ids[String(r['세션ID'])] = 1; });
    allowed = {}; _rows_(_partSheet_()).forEach(function (p) { if (ids[String(p['세션ID'])] && p['회원ID']) allowed[String(p['회원ID']).trim()] = 1; });
  }
  var out = [];
  _sgmRows_().forEach(function (r) {
    if (!_sgmSame_(r, code, ymd) || ['보냄', '반영'].indexOf(String(r['상태'])) < 0) return;
    var id = String(r['회원ID']).trim();
    if (allowed ? !allowed[id] : (!g.superAdmin && (!me || String(r['생성직원ID']) !== me))) return;
    out.push({ 회원ID: id, 소감: String(r['소감'] || ''), 상태: String(r['상태']), 보낸일시: _sgmStr_(r['보낸일시']) });
  });
  return { 목록: out };
}

// 일지를 제출한 뒤 — 그 프로그램·날짜의 '보냄' 줄을 '반영'으로
function _sgmApplied_(프로그램코드, 일시, 세션ID) {
  var ymd = _ymd_(일시) || _todayYmd_(), sh = _sgmSheet_(), n = 0;
  _sgmRows_().forEach(function (r) {
    if (_sgmSame_(r, 프로그램코드, ymd) && String(r['상태']) === '보냄') { _updateRow_(sh, r._row, { 상태: '반영', 세션ID: 세션ID, 반영일시: _nowStr_() }); n++; }
  });
  return n;
}

// 일지를 지웠을 때(30_delete.js) — 그 프로그램·날짜의 요청·작성중·보냄 줄과, 지운 일지로 '반영'된 줄을 취소한다. 돌려주는 값: 취소한 수
function _sgmOnSessionDelete_(row, 세션ID) {
  var ymd = _ymd_(row['일시']), code = String(row['프로그램코드'] || '').trim(), sh = _sgmSheet_(), n = 0;
  if (!code || !ymd) return 0;
  _sgmRows_().forEach(function (r) {
    var st = String(r['상태']);
    if ((_sgmSame_(r, code, ymd) && ['요청', '작성중', '보냄'].indexOf(st) >= 0) || (st === '반영' && String(r['세션ID']) === String(세션ID))) { _updateRow_(sh, r._row, { 상태: '취소' }); n++; }
  });
  return n;
}
