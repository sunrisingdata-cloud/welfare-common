// =========================================================================
// [휴가 잔여 계산] code.gs 맨 아래에 그대로 추가 (이름 av2_/bal_ 로 충돌 없음)
// - 연차휴가: 최근 연차연도 부여 − 그 이후 사용 (사용날짜 기준, 이전분 소멸)
//   (입사일 기준자·회계연도 기준자 자동 처리: 가장 최근 '연간부여일'이 그 구간 시작)
// - 개관기념일: 모든 직원이 그 해 6/30까지만(7/1부터는 부여·사용 모두 세지 않음)
// - 그 외(대체휴무·건강검진·가족돌봄·가족기념일·기타) (2026-11-30):
//     2017-07-01 부터 입사 = 가장 최근 입사 기념일(첫해는 입사일) 이후 부여 − 사용 / 그 전 입사 = 회계연도(올해)
// - 표시: 일 + 시간 (1일 = 8시간). 사용날짜 = 결재문서 P열 상세JSON의 날짜
// =========================================================================

var BAL_DAY_HOURS = 8;
var BAL_ANNUAL_MIN = 15; // 연차 '연간부여(15일↑)' 식별 기준
// 개관기념일 휴가 사용 기한은 기관 규칙(05_org_rules.js _foundationEnd_, 비면 12-31)

// 시간 → "N일 M시간"
function bal_fmt(hours) {
  var neg = hours < 0;
  var h = Math.abs(Math.round(hours * 100) / 100);
  var days = Math.floor(h / BAL_DAY_HOURS);
  var rem = Math.round((h - days * BAL_DAY_HOURS) * 100) / 100;
  var s = '';
  if (days > 0) s += days + '일 ';
  s += rem + '시간';
  return (neg ? '-' : '') + s.trim();
}

// 결재문서 승인 휴가에서 사용시간 합 (dateOk: 사용날짜 조건함수)
function bal_usedHours(empId, item, dateOk) { requireStaff_(); return _balUsed_(empId, item, dateOk); }
function _balUsed_(empId, item, dateOk) {
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('결재문서');
  if (!sheet) return 0;
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var v = sheet.getRange(2, 1, last - 1, 16).getValues();
  var sum = 0;
  for (var i = 0; i < v.length; i++) {
    if ((v[i][2] || '').toString() !== empId.toString()) continue; // C 신청자ID
    if ((v[i][6] || '').toString() !== '휴가') continue;           // G 종류
    if ((v[i][11] || '').toString() !== '승인') continue;          // L 결과
    var detail = {};
    try { detail = JSON.parse(v[i][15] || '{}'); } catch (e) { continue; }
    if (detail.leaveType !== item) continue;
    var m = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/);
    var useDate = m ? m[0] : '';
    if (!useDate || !dateOk(useDate)) continue;
    sum += parseFloat(detail.usedHours) || 0;
  }
  return sum;
}

// 휴가대장 부여 일수 합 (rowOk: (부여일자, 적용연도, 일수) 조건함수)
function bal_grantDays(empId, item, rowOk) { requireStaff_(); return _balGrant_(empId, item, rowOk); }
function _balGrant_(empId, item, rowOk) {
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName(LEAVE_GRANT_SHEET);
  if (!sheet) return 0;
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var v = sheet.getRange(2, 1, last - 1, 8).getValues();
  var sum = 0;
  for (var i = 0; i < v.length; i++) {
    if ((v[i][0] || '').toString() !== empId.toString()) continue;
    if ((v[i][4] || '').toString() !== item) continue;
    var grantDate = formatDateOnly(v[i][2]);
    var year = (v[i][3] || '').toString();
    var days = parseFloat(v[i][5]) || 0;
    if (rowOk(grantDate, year, days)) sum += days;
  }
  return sum;
}

// 연차 현재 연차연도 시작일 = 가장 최근 '연간부여일'(15일↑), 없으면(월차만) 최초 부여일
function bal_annualStart(empId) { requireStaff_(); return _balStart_(empId); }
function _balStart_(empId) {
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName(LEAVE_GRANT_SHEET);
  if (!sheet) return null;
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var v = sheet.getRange(2, 1, last - 1, 8).getValues();
  var annualDates = [], allDates = [];
  for (var i = 0; i < v.length; i++) {
    if ((v[i][0] || '').toString() !== empId.toString()) continue;
    if ((v[i][4] || '').toString() !== '연차휴가') continue;
    var d = formatDateOnly(v[i][2]);
    var days = parseFloat(v[i][5]) || 0;
    if (!d) continue;
    allDates.push(d);
    if (days >= BAL_ANNUAL_MIN) annualDates.push(d);
  }
  if (annualDates.length) { annualDates.sort(); return annualDates[annualDates.length - 1]; }
  if (allDates.length) { allDates.sort(); return allDates[0]; }
  return null;
}

// 연차가 아닌 휴가의 리셋 시작일. 2017-07-01 부터 입사 = 가장 최근 입사 기념일(첫해는 입사일), 그 전 입사·입사일 없음 = null(회계연도).
//   29~31일처럼 그 해에 없는 날(2/29)은 말일. 해샘 결재 봇 leaveTypes.js periodStart 와 같은 규칙 — 같이 바꿀 것.
function _balPeriodStart_(joinYmd, todayYmd) {
  if (!joinYmd || joinYmd < _leaveCutoff_()) return null;
  var anni = function (y) { var md = joinYmd.slice(5); if (md === '02-29' && new Date(y, 1, 29).getMonth() !== 1) md = '02-28'; return y + '-' + md; };
  var y = parseInt(todayYmd.slice(0, 4), 10), start = anni(y);
  if (start > todayYmd) start = anni(y - 1);
  return start > joinYmd ? start : joinYmd;
}
// 직원명부 V열 입사일 → 'YYYY-MM-DD' (없으면 '')
function _balYmd_(v) { var d = av_asDate(v); return d ? av_ymd(d) : ''; }
function _balJoin_(empId) {
  var rows = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부').getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) if (String(rows[i][0]) === String(empId)) return _balYmd_(rows[i][21]);
  return '';
}

// 직원 1명의 항목별 잔여
function getLeaveBalance(empId) { requireStaff_(); return _leaveBalance_(empId); }
function _leaveBalance_(empId) {
  var today = (typeof av_today === 'function') ? av_today() : new Date();
  var year = today.getFullYear().toString();
  var out = [];
  var items = _ltBalanceItems_();
  var from = _balPeriodStart_(_balJoin_(empId), av_ymd(today));
  for (var k = 0; k < items.length; k++) {
    var item = items[k];
    var grantDays = 0, usedHours = 0;
    if (item === '연차휴가') {
      var start = _balStart_(empId);
      if (start) {
        grantDays = _balGrant_(empId, item, function (gd) { return gd >= start; });
        usedHours = _balUsed_(empId, item, function (ud) { return ud >= start; });
      }
    } else if (item === '개관기념일') {
      var end = year + '-' + _foundationEnd_();
      if (av_ymd(today) <= end) {
        grantDays = _balGrant_(empId, item, function (gd, gy) { return gy === year; });
        usedHours = _balUsed_(empId, item, function (ud) { return ud.slice(0, 4) === year && ud <= end; });
      }
    } else if (from) {
      grantDays = _balGrant_(empId, item, function (gd) { return gd >= from; });
      usedHours = _balUsed_(empId, item, function (ud) { return ud >= from; });
    } else {
      grantDays = _balGrant_(empId, item, function (gd, gy) { return gy === year; });
      usedHours = _balUsed_(empId, item, function (ud) { return ud.slice(0, 4) === year; });
    }
    var grantH = grantDays * BAL_DAY_HOURS;
    var balH = grantH - usedHours;
    out.push({
      item: item,
      grantHours: grantH, usedHours: usedHours, balanceHours: balH,
      grantText: bal_fmt(grantH), usedText: bal_fmt(usedHours), balanceText: bal_fmt(balH)
    });
  }
  return out;
}

// 편집기 테스트용: empId 바꿔서 실행 → 로그로 잔여 확인
function bal_test() {
  requireStaff_();
  var empId = ''; // ← 확인할 직원ID로 바꿔
  var r = getLeaveBalance(empId);
  r.forEach(function (x) {
    Logger.log(x.item + ' : 잔여 ' + x.balanceText + '  (부여 ' + x.grantText + ' − 사용 ' + x.usedText + ')');
  });
}
