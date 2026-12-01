// =========================================================================
// [전 직원 휴가 잔여 일괄 계산] code.gs 맨 아래에 추가 (이름 bal2_ 충돌 없음)
// 시트를 각 1번씩만 읽어 재직 직원 전원 잔여 계산 (빠름)
// 규칙은 getLeaveBalance와 동일: 연차=최근 연차연도 부여 이후 / 나머지=2017-07-01 부터 입사자는 입사 기념일 이후, 그 전 입사자는 올해
// =========================================================================

// 반환: [{ empId, name, balances: [{item, grantHours, usedHours, balanceHours, grantText, usedText, balanceText}] }]
function getAllLeaveBalance() {
  requireStaff_();
  var ss = SpreadsheetApp.openById(SS_ID);
  var todayDate = (typeof av_today === 'function') ? av_today() : new Date();
  var year = todayDate.getFullYear().toString();

  // 1) 재직 직원
  var master = ss.getSheetByName('직원명부');
  var mv = master.getDataRange().getValues();
  var emps = [];
  for (var i = 1; i < mv.length; i++) {
    var id = mv[i][0] ? mv[i][0].toString() : '';
    var nm = mv[i][1];
    var st = mv[i][23];
    if (!id || !nm || st === 'N') continue;
    emps.push({ empId: id, name: nm, from: _balPeriodStart_(_balYmd_(mv[i][21]), av_ymd(todayDate)) });
  }

  // 2) 휴가대장 전체 (부여)
  var grantSheet = ss.getSheetByName(LEAVE_GRANT_SHEET);
  var gv = [];
  if (grantSheet && grantSheet.getLastRow() >= 2) gv = grantSheet.getRange(2, 1, grantSheet.getLastRow() - 1, 8).getValues();

  // 3) 결재문서 전체 (사용)
  var docSheet = ss.getSheetByName('결재문서');
  var dv = [];
  if (docSheet && docSheet.getLastRow() >= 2) dv = docSheet.getRange(2, 1, docSheet.getLastRow() - 1, 16).getValues();

  // 사용 인덱스: empId → item → [{date, hours}]
  var useMap = {};
  for (var d = 0; d < dv.length; d++) {
    if ((dv[d][6] || '').toString() !== '휴가') continue;
    if ((dv[d][11] || '').toString() !== '승인') continue;
    var uid = (dv[d][2] || '').toString();
    var detail = {};
    try { detail = JSON.parse(dv[d][15] || '{}'); } catch (e) { continue; }
    var it = detail.leaveType;
    if (!it) continue;
    var m = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/);
    if (!m) continue;
    var hrs = parseFloat(detail.usedHours) || 0;
    if (!useMap[uid]) useMap[uid] = {};
    if (!useMap[uid][it]) useMap[uid][it] = [];
    useMap[uid][it].push({ date: m[0], hours: hrs });
  }

  // 부여 인덱스: empId → item → [{date, year, days}]
  var grantMap = {};
  for (var g = 0; g < gv.length; g++) {
    var gid = (gv[g][0] || '').toString();
    var git = (gv[g][4] || '').toString();
    if (!gid || !git) continue;
    var gdate = formatDateOnly(gv[g][2]);
    var gyear = (gv[g][3] || '').toString();
    var gdays = parseFloat(gv[g][5]) || 0;
    if (!grantMap[gid]) grantMap[gid] = {};
    if (!grantMap[gid][git]) grantMap[gid][git] = [];
    grantMap[gid][git].push({ date: gdate, year: gyear, days: gdays });
  }

  var out = [];
  for (var e = 0; e < emps.length; e++) {
    var id2 = emps[e].empId;
    var balances = [];
    var items = _ltBalanceItems_();
    for (var k = 0; k < items.length; k++) {
      var item = items[k];
      var grants = (grantMap[id2] && grantMap[id2][item]) ? grantMap[id2][item] : [];
      var uses = (useMap[id2] && useMap[id2][item]) ? useMap[id2][item] : [];
      var grantDays = 0, usedHours = 0;

      if (item === '연차휴가') {
        var start = bal2_annualStart(grants);
        if (start) {
          for (var a = 0; a < grants.length; a++) if (grants[a].date >= start) grantDays += grants[a].days;
          for (var b = 0; b < uses.length; b++) if (uses[b].date >= start) usedHours += uses[b].hours;
        }
      } else if (item === '개관기념일') {
        var end = year + '-' + _foundationEnd_();
        if (av_ymd(todayDate) <= end) {
          for (var a3 = 0; a3 < grants.length; a3++) if (grants[a3].year === year) grantDays += grants[a3].days;
          for (var b3 = 0; b3 < uses.length; b3++) if (uses[b3].date.slice(0, 4) === year && uses[b3].date <= end) usedHours += uses[b3].hours;
        }
      } else if (emps[e].from) {
        var from = emps[e].from;
        for (var a3 = 0; a3 < grants.length; a3++) if (grants[a3].date >= from) grantDays += grants[a3].days;
        for (var b3 = 0; b3 < uses.length; b3++) if (uses[b3].date >= from) usedHours += uses[b3].hours;
      } else {
        for (var a2 = 0; a2 < grants.length; a2++) if (grants[a2].year === year) grantDays += grants[a2].days;
        for (var b2 = 0; b2 < uses.length; b2++) if (uses[b2].date.slice(0, 4) === year) usedHours += uses[b2].hours;
      }

      var grantH = grantDays * BAL_DAY_HOURS;
      var balH = grantH - usedHours;
      if (grantH === 0 && usedHours === 0) continue; // 없는 항목 생략
      balances.push({
        item: item, grantHours: grantH, usedHours: usedHours, balanceHours: balH,
        grantText: bal_fmt(grantH), usedText: bal_fmt(usedHours), balanceText: bal_fmt(balH)
      });
    }
    out.push({ empId: id2, name: emps[e].name, balances: balances });
  }
  return out;
}

// 연차 연간부여 시작일 (grants 배열에서). 15일↑ 최근, 없으면 최초
function bal2_annualStart(grants) {
  var annual = [], all = [];
  for (var i = 0; i < grants.length; i++) {
    if (!grants[i].date) continue;
    all.push(grants[i].date);
    if (grants[i].days >= BAL_ANNUAL_MIN) annual.push(grants[i].date);
  }
  if (annual.length) { annual.sort(); return annual[annual.length - 1]; }
  if (all.length) { all.sort(); return all[0]; }
  return null;
}

// 편집기 테스트용: 전 직원 잔여를 로그로
function bal2_test() {
  requireStaff_();
  var all = getAllLeaveBalance();
  all.forEach(function (p) {
    var s = p.balances.map(function (b) { return b.item + ' ' + b.balanceText; }).join(', ');
    Logger.log(p.name + ' : ' + (s || '(없음)'));
  });
}
