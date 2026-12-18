// ============================================================================
// 회원 업무 (2026-12-07 신설, 사용자 확정) — 회원이 기관 PC 에서 소그룹 일지·전체회의록·기타회의록을 직접 써 직원에게 보내는 별도 앱.
//   '내 기록' 앱을 본뜬 별개 Apps Script 프로젝트(access:ANYONE_ANONYMOUS, 실행 USER_DEPLOYING) — 서비스기록은 access:DOMAIN 이라 회원이 열 수 없다.
//   로그인·비밀번호 없음: 직원이 서비스기록 [설정 › 업무 PC 관리]에서 만든 1회용 코드(6자리·15분)로 PC 를 등록하면, 그 PC(브라우저 localStorage 의 열쇠)에서는 누구나 쓴다(나중에 바뀔 수 있음).
//   안전 원칙: ① 열쇠 원문은 PC 에만, 시트에는 지문(SHA-256)만 ② 요청마다 지문·활성·이용 시간(평일 08~19시, 서울)을 확인 — 직원이 끊으면 바로 막힘
//   ③ 밖으로 열린 함수는 wkRegister·wkStart·wkLoad·wkSave·wkDiscard 5개뿐(이름이 _ 로 끝나지 않는 함수는 인터넷에서 직접 부를 수 있다) ④ 화면이 보낸 값은 칸 화이트리스트·길이·회원명단으로 거른다 ⑤ 로그·화면 오류에 이름을 찍지 않는다.
//   데이터는 서비스기록과 같은 스프레드시트(`데이터_SS_ID`). 시트 머리글은 서비스기록 88_member_work.js 와 같아야 한다 — 바꿀 땐 두 곳.
// ============================================================================
function _prop_(key, dflt) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return (v == null || v === '') ? (dflt || '') : v;
}
var CONFIG = { APP_TITLE: '회원 업무', 데이터_SS_ID: _prop_('데이터_SS_ID') };
// 화면에 넣는 기관 이름 — 스크립트 속성 INST_NAME, 없으면 '우리 기관'
function _instName_() { return _prop_('INST_NAME', '우리 기관'); }

var PC_SHEET_ = '업무PC', PC_HEAD_ = ['기기ID', '이름', '토큰지문', '등록일시', '등록직원ID', '최종접속', '활성', '끊은일시', '끊은직원ID'];
var CODE_SHEET_ = '업무PC코드', CODE_HEAD_ = ['코드ID', '코드', '만료', '사용여부', '발급직원ID', '발급일시', 'PC이름'];
var WORK_SHEET_ = '회원업무작성', WORK_HEAD_ = ['작성ID', '종류', '프로그램코드', '일시', '작성회원ID', '작성회원명', '내용JSON', '상태', '기기ID', '생성일시', '저장일시', '보낸일시', '처리직원ID', '반영일시', '반영일지ID'];

var _SS_CACHE_ = {};
function _ss_() {
  var id = CONFIG.데이터_SS_ID;
  if (!id) throw new Error('스크립트 속성 "데이터_SS_ID" 가 설정되지 않았습니다. 서비스기록과 같은 값을 넣어주세요.');
  if (!_SS_CACHE_[id]) _SS_CACHE_[id] = SpreadsheetApp.openById(id);
  return _SS_CACHE_[id];
}
var _SHEET_OK_ = {};
function _ensureSheet_(name, headers) {
  if (_SHEET_OK_[name]) return _SHEET_OK_[name];
  var ss = _ss_(), s = ss.getSheetByName(name);
  if (!s) s = ss.insertSheet(name);
  if (headers && headers.length && s.getRange(1, 1).getValue() !== headers[0]) {
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    s.setFrozenRows(1);
  }
  return (_SHEET_OK_[name] = s);
}
function _pcSheet_() { return _ensureSheet_(PC_SHEET_, PC_HEAD_); }
function _codeSheet_() { return _ensureSheet_(CODE_SHEET_, CODE_HEAD_); }
function _workSheet_() { return _ensureSheet_(WORK_SHEET_, WORK_HEAD_); }
function _headerMap_(sheet) {
  var last = Math.max(1, sheet.getLastColumn()), h = sheet.getRange(1, 1, 1, last).getValues()[0], m = {};
  h.forEach(function (t, i) { if (t !== '' && t != null) m[t.toString().trim()] = i; });
  return m;
}
function _nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _str_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : (v == null ? '' : String(v)); }
function _dt_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : (v == null ? '' : String(v)); }
function _sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}
function _rand_(n) { var s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g, ''); return s.slice(0, n); }
function _code6_(v) { var s = String(v == null ? '' : v).replace(/\D/g, ''); return s ? ('000000' + s).slice(-6) : ''; }
// 시도 횟수 제한 — 스크립트 캐시에 (키별) 횟수를 센다. 시간을 sec 초 칸으로 나눠 칸마다 새로 센다.
function _throttleKey_(key, sec) { return key + ':' + Math.floor(_nowMs_() / (sec * 1000)); }
function _throttle_(key, max, sec) {
  var c = CacheService.getScriptCache(), k = _throttleKey_(key, sec), n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), sec);
  if (n > max) throw new Error('시도가 너무 많아요. 조금 뒤에 다시 해 봐요.');
}
function _throttlePeek_(key, max, sec) {          // 세지 않고 이미 넘었는지만 본다(틀린 시도만 세려고)
  if (Number(CacheService.getScriptCache().get(_throttleKey_(key, sec)) || 0) >= max) throw new Error('시도가 너무 많아요. 조금 뒤에 다시 해 봐요.');
}
function _rowsOf_(sheet) {
  var n = sheet.getLastRow(); if (n < 2) return [];
  var hm = _headerMap_(sheet), vals = sheet.getRange(2, 1, n - 1, sheet.getLastColumn()).getValues(), out = [];
  vals.forEach(function (v, i) { var o = { _row: i + 2 }; Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; }); out.push(o); });
  return out;
}
function _colVals_(sh, hm, name, n) { return hm[name] == null ? null : sh.getRange(2, hm[name] + 1, n, 1).getValues(); }
function _setCells_(sheet, row, obj) {
  var hm = _headerMap_(sheet);
  Object.keys(obj).forEach(function (k) { if (hm[k] != null) sheet.getRange(row, hm[k] + 1).setValue(obj[k]); });
}
// 편집기 전용 함수 첫 줄(이름이 _ 로 끝나지 않는 함수는 누구나 브라우저에서 직접 부를 수 있다). 통과: 실행한 사람 = 데이터 계정.
function _editorOnly_() {
  var a = '', e = '';
  try { a = Session.getActiveUser().getEmail() || ''; e = Session.getEffectiveUser().getEmail() || ''; } catch (x) {}
  if (!a || a.toLowerCase() !== e.toLowerCase()) throw new Error('편집기에서만 실행할 수 있습니다.');
}
