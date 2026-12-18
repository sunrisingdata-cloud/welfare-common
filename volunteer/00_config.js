// ============================================================================
// 자원봉사자 일지 (공용판)
//   서비스기록 앱과 완전히 별개의 앱이지만, 같은 데이터
//   스프레드시트를 공유한다(자원봉사자명부·자원봉사일지 탭을 여기서 만들고 쓴다).
//   서비스기록 본체에는 넣지 않는다 — access:DOMAIN(직원 전용)이라 자원봉사자는
//   애초에 열 수 없고, 억지로 열게 하려면 본체의 모든 함수가 "이 사람은 직원이다"를
//   전제하는 구조를 깨야 해서 위험이 앱 전체로 번진다. ICF 자기점검 앱과
//   같은 패턴 — 로그인 없이 본인 이름을 검색해서 바로 들어간다.
//
//   봉사자 등록·명단 관리는 이 앱에서 안 한다(2026-09-23) — 서비스기록 쪽에
//   이미 안정적인 직원 로그인이 있으니 거기서 등록하고(78_volunteer.js),
//   담당직원코멘트도 거기서 단다. 처음엔 이 앱에서 Session.getActiveUser() 로
//   직원 여부를 판정해 등록 화면을 보여주려 했는데, access:ANYONE 환경에서
//   그게 기대만큼 안정적으로 안 잡혀서(등록 화면 자체가 안 뜨는 문제) 통째로
//   서비스기록으로 옮겼다. 이 앱은 봉사자 본인이 이름 검색해서 일지 쓰는
//   것만 한다 — ICF 자기점검 앱과 같은 패턴.
//
//   최초 설정 — 편집기에서 순서대로 실행:
//     1) 프로젝트 설정 > 스크립트 속성에 서비스기록과 동일한 값 추가: 데이터_SS_ID, 기관명(화면·메일에 쓰는 기관 이름)
//     2) 설정_초기화() 실행 — 자원봉사자명부·자원봉사일지 시트 생성
//     3) 배포 > 웹앱으로 배포. 액세스 권한 "모든 사용자", 실행: "나"(스크립트 소유자).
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

var CONFIG = {
  기관명: _prop_('기관명'),
  APP_TITLE: (_prop_('기관명') ? _prop_('기관명') + ' ' : '') + '자원봉사자 일지',
  데이터_SS_ID: _prop_('데이터_SS_ID'),
};

var _SS_CACHE_ = {};
function _ss_() {
  var id = CONFIG.데이터_SS_ID;
  if (!id) throw new Error('스크립트 속성 "데이터_SS_ID" 가 설정되지 않았습니다. 서비스기록과 같은 값을 넣어주세요.');
  if (!_SS_CACHE_[id]) _SS_CACHE_[id] = SpreadsheetApp.openById(id);
  return _SS_CACHE_[id];
}
function _sheet_(name) {
  var s = _ss_().getSheetByName(name);
  if (!s) throw new Error('시트 없음: ' + name);
  return s;
}
function _ensureSheet_(name, headers) {
  var ss = _ss_();
  var s = ss.getSheetByName(name);
  if (!s) s = ss.insertSheet(name);
  if (headers && headers.length && s.getRange(1, 1).getValue() !== headers[0]) {
    s.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    s.setFrozenRows(1);
  }
  return s;
}
// 이미 만들어진 시트에 새 열을 오른쪽에 덧붙인다(기존 데이터 보존). 서비스기록 쪽 78_volunteer.js 의 헤더와 같게 유지할 것.
function _ensureCols_(sheet, headers) {
  var last = sheet.getLastColumn();
  var have = last ? sheet.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
  var add = headers.filter(function (h) { return have.indexOf(h) === -1; });
  if (add.length) {
    sheet.getRange(1, have.length + 1, 1, add.length).setValues([add])
      .setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
  }
  return add;
}
function _headerMap_(sheet) {
  var last = Math.max(1, sheet.getLastColumn());
  var h = sheet.getRange(1, 1, 1, last).getValues()[0];
  var m = {};
  h.forEach(function (t, i) { if (t !== '' && t != null) m[t.toString().trim()] = i; });
  return m;
}
function _rows_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  var vals = sheet.getDataRange().getValues();
  var head = vals[0].map(function (t) { return (t == null ? '' : t).toString().trim(); });
  var out = [];
  for (var r = 1; r < vals.length; r++) {
    var o = { _row: r + 1 };
    for (var c = 0; c < head.length; c++) if (head[c]) o[head[c]] = vals[r][c];
    out.push(o);
  }
  return out;
}
// 시트 수식으로 읽힐 첫 글자(= + - @ 와 탭·CR) 앞에 보이지 않는 글자를 붙인다(서비스기록 쓰기 코드의 _cleanText_ 와 같은 방식). 글자 값에만 쓴다.
function _cleanText_(v) {
  var t = String(v == null ? '' : v);
  return /^(\s*[=+\-@]|[\t\r])/.test(t) ? '\u200B' + t.replace(/^\s+/, '') : t;
}
function _appendByHeader_(sheet, obj) {
  var head = _headerMap_(sheet);
  var vals = Object.keys(head).map(function () { return ''; });
  Object.keys(obj).forEach(function (k) { if (head[k] != null) vals[head[k]] = typeof obj[k] === 'string' ? _cleanText_(obj[k]) : obj[k]; });
  sheet.appendRow(vals);
}
function _todayYmd_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function safe_(fn) { try { return fn(); } catch (e) { return { _error: e.toString() }; } }
