// 직원 엑셀로 여러 명 등록(2026-12-05, 인사회계 sunrising-hr c77e78f 를 공용판에 맞춰 옮김)
//   양식 받기(getEmployeeUploadColumns) → 파일 올리기 → 줄마다 검사(checkEmployeeUpload) → '등록 가능'인 줄만 등록(registerEmployeeUpload).
//   공용판은 인사급여 미연동(self-host) 기관만 앱에서 직원을 등록하므로 한 명 등록(saveEmployeeSelfHost)과 같은 조건·같은 열을 쓴다.
//   팀·직급은 기관마다 달라 선택값 검사는 하지 않는다. 권한은 늘 빈 값(일반) — 관리자 권한은 앱 설정에서 따로 준다.

var EU_COLS = ['이름', '팀', '직급', '이메일', '연락처', '생년월일', '입사일'];
var EU_REQ = ['이름'];
var EU_DATES = ['생년월일', '입사일'];
var EU_MAX = 200;
// 직원명부 열 번호(0부터) — 02_setup.js 의 직원명부 머리줄과 같다
var EU_SHEET_COL = { 이름: 1, 연락처: 2, 생년월일: 7, 팀: 8, 직급: 9, 이메일: 11, 입사일: 21 };

function _euGuard_() {
  _requireSuperAdmin_();
  if (!_selfHostEmp_()) throw new Error('이 앱은 인사급여와 연동되어 있어, 직원은 인사급여 시스템에서 등록합니다.');
  var sh = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('직원명부');
  if (!sh) throw new Error('직원명부 시트가 없습니다. 편집기에서 설정_시트생성() 을 먼저 실행하세요.');
  return sh;
}

function getEmployeeUploadColumns() {
  _euGuard_();
  return { 열: EU_COLS, 필수: EU_REQ, 선택값: {} };
}

// 줄 검사 — rows = [{이름, 팀, …}] (화면이 엑셀 날짜를 yyyy-mm-dd 글자로 바꿔 보낸다), d = 직원명부 getValues.
// 반환 [{행, 이름, 팀, 결과, 안내, _o}]
function _euCheck_(rows, d) {
  if (!Array.isArray(rows)) throw new Error('올린 내용을 읽지 못했습니다.');
  if (rows.length > EU_MAX) throw new Error('한 번에 ' + EU_MAX + '줄까지 올릴 수 있습니다.');
  var have = {}, mails = {};
  for (var i = 1; i < d.length; i++) {
    var nm = String(d[i][1] || '').trim(); if (!nm) continue;
    have[nm + '|' + _euDate_(d[i][7])] = 1;
    var m = String(d[i][11] || '').trim().toLowerCase(); if (m) mails[m] = 1;
  }
  var seen = {};
  return rows.map(function (raw, i) {
    var o = {}; EU_COLS.forEach(function (k) { o[k] = String(raw && raw[k] != null ? raw[k] : '').trim().slice(0, 300); });
    var err = [];
    EU_REQ.forEach(function (k) { if (!o[k]) err.push(k + ' 없음'); });
    EU_COLS.forEach(function (k) { if (/^[=+@\-＠]/.test(o[k])) err.push(k + ': = + @ - 로 시작할 수 없음'); });   // 시트에서 수식으로 실행되지 않게
    EU_DATES.forEach(function (k) { if (o[k] && !_euDate_(o[k])) err.push(k + ' 형식(1990-05-05)'); else if (o[k]) o[k] = _euDate_(o[k]); });
    if (o['이메일'] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o['이메일'])) err.push('이메일 형식');
    var result = err.length ? '오류' : '등록 가능';
    if (!err.length) {
      var key = o['이름'] + '|' + o['생년월일'], mail = o['이메일'].toLowerCase();
      if (have[key] || (mail && mails[mail])) { result = '중복'; err.push(have[key] ? '같은 이름·생년월일 직원이 이미 있음' : '같은 이메일 직원이 이미 있음'); }
      else if (seen[key] || (mail && seen['@' + mail])) { result = '중복'; err.push('파일 안에 같은 사람이 두 번'); }
      seen[key] = 1; if (mail) seen['@' + mail] = 1;
    }
    return { 행: i + 2, 이름: o['이름'], 팀: o['팀'], 결과: result, 안내: err.join(' · '), _o: o };
  });
}
function _euDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var m = String(v || '').trim().match(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/);
  if (!m) return '';
  var y = +m[1], mo = +m[2], dd = +m[3], dt = new Date(y, mo - 1, dd);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== dd) return '';
  return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + dd).slice(-2);
}

function checkEmployeeUpload(rows) {
  var sh = _euGuard_();
  return _euCheck_(rows, sh.getDataRange().getValues())
    .map(function (x) { return { 행: x.행, 이름: x.이름, 팀: x.팀, 결과: x.결과, 안내: x.안내 }; });
}

// 등록 — 잠금 안에서 다시 검사하고 '등록 가능'인 줄만 새 직원ID(EMP 다음 번호)를 붙여 쓴다
function registerEmployeeUpload(rows) {
  var sh = _euGuard_();
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var d = sh.getDataRange().getValues();
    var list = _euCheck_(rows, d), ok = list.filter(function (x) { return x.결과 === '등록 가능'; });
    ok.forEach(function (x) {
      var id = _nextEmpId_(d), vals = { 0: id, 10: '', 23: 'Y' };
      Object.keys(EU_SHEET_COL).forEach(function (k) { vals[EU_SHEET_COL[k]] = x._o[k]; });
      _appendEmpRow_(sh, vals);
      d.push([id]);   // 다음 번호 계산용
    });
    _EMP_CACHE_ = null;
    return { 등록: ok.length, 건너뜀: list.length - ok.length };
  } finally { lock.releaseLock(); }
}
