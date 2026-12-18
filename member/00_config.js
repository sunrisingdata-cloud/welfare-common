// ============================================================================
// 내 기록 (2026-11-25 신설) — 회원이 자기 휴대폰으로 자기 재사정·월별기록·중간평가·연말평가 문서를 보는 앱 (1단계: 로그인 + 내 문서 보기)
//   설계: 서비스기록 docs/회원앱_1단계_설계.md. 서비스기록(access:DOMAIN)을 열 수 없는 회원이 쓰므로 서명 패드·서류 제출 앱처럼 별개 프로젝트(access:ANYONE_ANONYMOUS)다.
//   로그인 = 직원이 대면으로 주는 1회용 연결 코드(6자리·15분) + 회원이 정하는 숫자 4자리 + 기기 열쇠(토큰) 기억. 회원당 활성 기기 1대. 직원이 언제든 연결 끊기·잠금 풀기.
//   안전 원칙: ① 회원ID 는 화면이 보내지 않는다 — 서버가 기기 열쇠(→ 열람 세션)에서만 알아낸다 ② 문서는 서버가 '그 회원 것'인지 확인한 뒤에만 내려준다 ③ 읽는 곳은 ISP 4종 시트의 결재 끝난 줄뿐
//   ④ 열쇠는 폰에만 있고 시트에는 지문(SHA-256)만 ⑤ 로그·화면 오류에 이름을 찍지 않는다.
//   데이터는 서비스기록과 같은 스프레드시트(`데이터_SS_ID`). 머리글은 서비스기록 85_member_app.js 와 같아야 한다 — 바꿀 땐 두 곳.
//
//   최초 설정 — 편집기에서 순서대로:
//     1) 프로젝트 설정 > 스크립트 속성: 데이터_SS_ID(서비스기록과 같은 값), INST_NAME(기관 이름, 선택), 접속페이지_URL(선택), 부서운영일지_SS_ID(선택, 비우면 내 활동의 일과 숨김)
//     2) 설정_초기화() 실행(권한: 스프레드시트·드라이브)
//     3) 배포 > 웹앱(액세스 모든 사용자, 실행 나). 이후 코드 변경은 clasp deploy -i <배포ID> (인자 없는 deploy 는 새 주소를 만든다)
//     4) 서비스기록 스크립트 속성 MEMBER_APP_URL = 이 앱의 /exec 주소
// ============================================================================
function _prop_(key, dflt) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return (v == null || v === '') ? (dflt || '') : v;
}
var CONFIG = { APP_TITLE: '내 기록', 데이터_SS_ID: _prop_('데이터_SS_ID'),
  부서운영일지_SS_ID: _prop_('부서운영일지_SS_ID') };          // 내 활동의 일중심의일과(읽기만). 비어 있으면 이 기능은 숨는다
// 화면·문항에 넣는 기관 이름 — 스크립트 속성 INST_NAME, 없으면 '우리 기관'
function _instName_() { return _prop_('INST_NAME', '우리 기관'); }

var APP_SHEET_ = '회원앱사용', APP_HEAD_ = ['회원ID', '상태', '시작일', '시작직원ID', '중지일', '사유'];
var CODE_SHEET_ = '회원앱코드', CODE_HEAD_ = ['코드ID', '회원ID', '코드', '만료', '사용여부', '발급직원ID', '발급일시'];
var DEV_SHEET_ = '회원앱기기', DEV_HEAD_ = ['기기ID', '회원ID', '토큰지문', '솔트', '비밀번호지문', '실패횟수', '잠김', '등록일시', '최종접속', '활성', '끊은일시', '끊은사유'];
var LOG_SHEET_ = '회원앱기록', LOG_HEAD_ = ['일시', '회원ID', '동작', '문서ID', '기기ID', '비고'];
// 보여 줄 문서 4종 — 시트 이름은 종류 이름과 같다(서비스기록 96_isp.js ISP_TYPES). dateKey = 날짜 칸.
var DOC_TYPES_ = [
  { code: '재사정', dateKey: '재사정일' }, { code: '월별기록', dateKey: '기록일' }, { code: '중간평가', dateKey: '평가일' }, { code: '연말평가', dateKey: '평가일' }
];

var _SS_CACHE_ = {};
function _ss_() {
  var id = CONFIG.데이터_SS_ID;
  if (!id) throw new Error('스크립트 속성 "데이터_SS_ID" 가 설정되지 않았습니다. 서비스기록과 같은 값을 넣어주세요.');
  if (!_SS_CACHE_[id]) _SS_CACHE_[id] = SpreadsheetApp.openById(id);
  return _SS_CACHE_[id];
}
var _SHEET_OK_ = {};          // 한 번의 실행에서 확인한 시트(머리글 칸을 부를 때마다 다시 읽지 않게)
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
function _appSheet_() { return _ensureSheet_(APP_SHEET_, APP_HEAD_); }
function _codeSheet_() { return _ensureSheet_(CODE_SHEET_, CODE_HEAD_); }
function _devSheet_() { return _ensureSheet_(DEV_SHEET_, DEV_HEAD_); }
function _logSheet_() { return _ensureSheet_(LOG_SHEET_, LOG_HEAD_); }
function _headerMap_(sheet) {
  var last = Math.max(1, sheet.getLastColumn()), h = sheet.getRange(1, 1, 1, last).getValues()[0], m = {};
  h.forEach(function (t, i) { if (t !== '' && t != null) m[t.toString().trim()] = i; });
  return m;
}
function _nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _str_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : (v == null ? '' : String(v)); }
function _sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}
function _rand_(n) { var s = ''; while (s.length < n) s += Utilities.getUuid().replace(/-/g, ''); return s.slice(0, n); }
function _code6_(v) { var s = String(v == null ? '' : v).replace(/\D/g, ''); return s ? ('000000' + s).slice(-6) : ''; }          // 시트가 숫자로 바꿔 앞의 0 이 사라진 코드를 되살린다
// 시도 횟수 제한 — 스크립트 캐시에 (키별) 횟수를 센다. 시간을 sec 초 칸으로 나눠 칸마다 새로 센다
//   (예전엔 부를 때마다 만료 시간이 늘어나, 막힌 뒤에도 누가 계속 부르면 풀리지 않았다).
function _throttle_(key, max, sec) {
  var c = CacheService.getScriptCache(), k = key + ':' + Math.floor(Date.now() / (sec * 1000)), n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), sec);
  if (n > max) throw new Error('시도가 너무 많습니다. 잠시 뒤 다시 해 주세요.');
}
// 한 줄을 { _row, 머리글: 값 } 로(가벼운 시트용)
function _rowsOf_(sheet) {
  var n = sheet.getLastRow(); if (n < 2) return [];
  var hm = _headerMap_(sheet), vals = sheet.getRange(2, 1, n - 1, sheet.getLastColumn()).getValues(), out = [];
  vals.forEach(function (v, i) { var o = { _row: i + 2 }; Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; }); out.push(o); });
  return out;
}
function _setCells_(sheet, row, obj) {
  var hm = _headerMap_(sheet);
  Object.keys(obj).forEach(function (k) { if (hm[k] != null) sheet.getRange(row, hm[k] + 1).setValue(obj[k]); });
}
function _log_(회원ID, 동작, 문서ID, 기기ID, 비고) {
  try { _logSheet_().appendRow([_nowStr_(), 회원ID || '', 동작, 문서ID || '', 기기ID || '', 비고 || '']); } catch (e) {}
}

// 편집기 전용 함수 첫 줄. 이름이 _ 로 끝나지 않는 함수는 누구나 브라우저(google.script.run)에서 직접 부를 수 있고,
//   웹앱은 데이터 계정 권한으로 돈다. 통과: 실행한 사람 = 데이터 계정(편집기·데이터 계정이 설치한 트리거). 직원·방문자는 막힌다.
function _editorOnly_() {
  var a = '', e = '';
  try { a = Session.getActiveUser().getEmail() || ''; e = Session.getEffectiveUser().getEmail() || ''; } catch (x) {}
  if (!a || a.toLowerCase() !== e.toLowerCase()) throw new Error('편집기에서만 실행할 수 있습니다.');
}
