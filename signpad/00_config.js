// ============================================================================
// 서명 패드 (2026-11-15 신설) — 회원이 패드로 서명하는 화면
//   직원이 서비스기록(노트북)에서 [패드로 서명 받기]를 누르면 문서 내용이 '서명요청' 시트에 올라가고, 이 앱을 열어 둔 패드가 그것을 받아
//   회원에게 일지를 보여 주고 동의·서명을 받는다. 서명은 같은 시트에 쓰이고, 직원 화면이 그것을 가져간다(노트북·패드가 직접 통신하지 않고 시트로만 만난다).
//
//   서비스기록과 완전히 별개의 Apps Script 프로젝트(자원봉사자 일지·ICF 자기점검과 같은 패턴) — 서비스기록은 access:DOMAIN 이라
//   로그인 없는 패드가 열 수 없고, 억지로 열게 하면 본체의 "로그인=직원" 전제가 깨진다. 이 앱은 아래 둘만 한다:
//     · 패드 등록 — 서비스기록(관리자)이 발급한 6자리 등록 코드를 패드에서 한 번 입력하면 패드 전용 열쇠(토큰)를 받아 브라우저에 저장한다.
//     · 서명 — 자기 패드 앞으로 온 '대기' 요청 하나를 보여 주고 서명·거부를 받는다.
//   안전장치: 등록 코드는 15분·1회용, 토큰은 해시(SHA-256)만 시트에 둔다, 요청 번호는 추측할 수 없는 32자, 요청은 5분 안에만 유효,
//   다른 패드 앞으로 온 요청은 못 본다, 등록 코드 시도 횟수 제한.
//
//   최초 설정 — 편집기에서 순서대로:
//     1) 프로젝트 설정 > 스크립트 속성에 추가: 데이터_SS_ID(서비스기록과 같은 값), INST_NAME(기관 이름, 선택)
//     2) 설정_초기화() 실행 — 서명패드·서명요청 시트 생성(서비스기록 쪽에서 이미 만들었으면 그대로 씀)
//     3) 배포 > 웹앱으로 배포. 액세스 "모든 사용자", 실행 "나". (이후 코드를 고칠 땐 clasp deploy -i <배포ID> 로 같은 주소에 반영)
// ============================================================================

function _prop_(key, dflt) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return (v == null || v === '') ? (dflt || '') : v;
}
// 화면에 넣는 기관 이름 — 스크립트 속성 INST_NAME, 없으면 '우리 기관'
function _instName_() { return _prop_('INST_NAME', '우리 기관'); }
var CONFIG = { APP_TITLE: _instName_() + ' 서명 패드', 데이터_SS_ID: _prop_('데이터_SS_ID') };

// 서비스기록(97_signpad.js)과 같은 머리글을 쓴다 — 바꿀 땐 두 곳을 같이.
var PAD_HEAD_ = ['패드ID', '이름', '등록코드', '코드만료', '토큰지문', '등록일시', '최종접속', '활성'];
var REQ_HEAD_ = ['요청ID', '패드ID', '상태', '문서종류', '문서제목', '회원ID', '회원명', '요청직원ID', '요청직원명', '요청일시', '만료일시', '내용JSON', '내용해시', '서명', '서명일시', '처리메모'];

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
function _padSheet_() { return _ensureSheet_('서명패드', PAD_HEAD_); }
function _reqSheet_() { return _ensureSheet_('서명요청', REQ_HEAD_); }
function _headerMap_(sheet) {
  var last = Math.max(1, sheet.getLastColumn()), h = sheet.getRange(1, 1, 1, last).getValues()[0], m = {};
  h.forEach(function (t, i) { if (t !== '' && t != null) m[t.toString().trim()] = i; });
  return m;
}
function _nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _str_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : (v == null ? '' : String(v)); }
function _code6_(v) { var s = String(v == null ? '' : v).replace(/\D/g, ''); return s ? ('000000' + s).slice(-6) : ''; }   // 시트가 숫자로 바꾼 코드(앞의 0 사라짐)를 되살린다
function _sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}
function safe_(fn) { try { return fn(); } catch (e) { return { _error: e.toString() }; } }

// 편집기 전용 함수 첫 줄. 이름이 _ 로 끝나지 않는 함수는 누구나 브라우저(google.script.run)에서 직접 부를 수 있고,
//   웹앱은 데이터 계정 권한으로 돈다. 통과: 실행한 사람 = 데이터 계정(편집기·데이터 계정이 설치한 트리거). 직원·방문자는 막힌다.
function _editorOnly_() {
  var a = '', e = '';
  try { a = Session.getActiveUser().getEmail() || ''; e = Session.getEffectiveUser().getEmail() || ''; } catch (x) {}
  if (!a || a.toLowerCase() !== e.toLowerCase()) throw new Error('편집기에서만 실행할 수 있습니다.');
}
