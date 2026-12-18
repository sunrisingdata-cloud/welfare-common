// ============================================================================
// 서류 제출(공용판) — 회원·가족이 문자 링크(또는 직원이 건넨 패드)로 열어 서류를 읽고 작성·서명해 제출하는 로그인 없는 앱
//   서비스기록은 access:DOMAIN(조직 계정만)이라 가족·회원이 열 수 없다 → 서명 패드 앱과 같은 방식의 별개 프로젝트.
//   직원이 서비스기록 '회원 서류 현황'에서 요청을 만들면 시트 `서류요청` 에 한 줄(추측할 수 없는 요청ID = 링크의 열쇠)이 생기고,
//   이 앱은 그 줄만 읽고(subOpen) 제출 내용을 그 줄에 쓴다(subSubmit). 두 앱은 같은 스프레드시트의 이 시트로만 만난다.
//   머리글(REQ_HEAD_)은 서비스기록 앱 회원 서류 제출 쪽의 _DREQ_HEAD_ 와 같아야 한다 — 바꿀 땐 두 곳을 같이.
//
//   최초 설정 — 편집기에서 순서대로:
//     1) 프로젝트 설정 > 스크립트 속성에 추가: 데이터_SS_ID(서비스기록과 같은 값), 기관명(서류 문구·화면 제목에 쓰는 기관 이름),
//        선택: 기관주소·기관전화(서류 맨 아래 안내, 비우면 그 줄은 안 나옴), LOGO_FILE_ID(PDF 머리에 넣을 드라이브 그림 파일의 ID, 없으면 로고 없음)
//     2) 설정_초기화() 실행(권한 허용: 스프레드시트·드라이브·문서)
//     3) 배포 > 웹앱으로 배포. 액세스 "모든 사용자", 실행 "나". (이후 코드를 고칠 땐 clasp deploy -i <배포ID> — 인자 없는 deploy 는 새 주소를 만든다)
//     4) 서비스기록 스크립트 속성 SUBMIT_URL = 이 앱의 /exec 주소
//     5) 편집기에서 시작_PDF재시도트리거() 실행(PDF 만들기에 실패한 제출을 매시간 다시 시도)
// ============================================================================

// 로그인 없는 웹앱(ANYONE_ANONYMOUS)에서는 이름이 _로 끝나지 않는 함수를 방문자가 브라우저에서 직접 부를 수 있다.
// 편집기 전용 함수는 첫 줄에서 이것을 부른다: 편집기에서 실행하면 실행한 사람 = 소유자라 통과, 익명 방문자는 이메일이 비어 막힌다.
function _editorOnly_() {
  var a = '', e = '';
  try { a = Session.getActiveUser().getEmail(); e = Session.getEffectiveUser().getEmail(); } catch (x) {}
  if (!a || a !== e) throw new Error('편집기에서만 실행할 수 있습니다.');
}

function _prop_(key, dflt) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return (v == null || v === '') ? (dflt || '') : v;
}
var CONFIG = { 기관명: _prop_('기관명'), APP_TITLE: (_prop_('기관명') ? _prop_('기관명') + ' ' : '') + '서류 제출', 데이터_SS_ID: _prop_('데이터_SS_ID') };

var REQ_SHEET_ = '서류요청';
var REQ_HEAD_ = ['요청ID', '회원ID', '회원명', '서류', '연도', '상태', '받는방식', '받는사람', '연락처', '생성일시', '만료일시', '생성자ID', '표시JSON', '제출JSON', '서명', '제출일시', '제출방식', 'PDF파일ID', 'PDF주소', '처리메모', '문자상태', '문자예약일시'];

var _SS_CACHE_ = {};
function _ss_() {
  var id = CONFIG.데이터_SS_ID;
  if (!id) throw new Error('스크립트 속성 "데이터_SS_ID" 가 설정되지 않았습니다. 서비스기록과 같은 값을 넣어주세요.');
  if (!_SS_CACHE_[id]) _SS_CACHE_[id] = SpreadsheetApp.openById(id);
  return _SS_CACHE_[id];
}
function _ensureSheet_(name, headers) {
  var ss = _ss_(), s = ss.getSheetByName(name);
  if (!s) s = ss.insertSheet(name);
  if (headers && headers.length && s.getRange(1, 1).getValue() !== headers[0]) {
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    s.setFrozenRows(1);
  }
  return s;
}
function _reqSheet_() { return _ensureSheet_(REQ_SHEET_, REQ_HEAD_); }
function _headerMap_(sheet) {
  var last = Math.max(1, sheet.getLastColumn()), h = sheet.getRange(1, 1, 1, last).getValues()[0], m = {};
  h.forEach(function (t, i) { if (t !== '' && t != null) m[t.toString().trim()] = i; });
  return m;
}
function _nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _todayStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _str_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : (v == null ? '' : String(v)); }
function safe_(fn) { try { return fn(); } catch (e) { return { _error: e.toString() }; } }

// 시도 횟수 제한 — 스크립트 캐시에 (키별) 횟수를 센다.
function _throttle_(key, max, sec) {
  var c = CacheService.getScriptCache(), n = Number(c.get(key) || 0) + 1;
  c.put(key, String(n), sec);
  if (n > max) throw new Error('시도가 너무 많아요. 잠시 뒤 다시 해 주세요.');
}

// 시간 트리거 함수 첫 줄(이름은 설치된 트리거와 묶여 있어 못 바꾼다). 트리거가 넘기는 e.triggerUid 가 이 프로젝트의
//   실제 트리거면 통과, 아니면(브라우저·편집기에서 직접 부름) _editorOnly_. 트리거 ID 는 화면에 나가지 않아 흉내 낼 수 없다.
function _triggerOrEditor_(e) {
  var uid = e && e.triggerUid ? String(e.triggerUid) : '';
  if (uid && ScriptApp.getProjectTriggers().some(function (t) { return t.getUniqueId() === uid; })) return;
  _editorOnly_();
}
