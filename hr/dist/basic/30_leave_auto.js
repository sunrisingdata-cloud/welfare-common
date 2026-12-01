// =========================================================================
// [연차·정기휴가 자동부여 v2] — code.gs 맨 아래에 그대로 붙여넣기만 하면 됨
// 기존 자동부여 조각과 이름이 하나도 겹치지 않음(전부 av_ 접두사) → 충돌 없음. 지울 것 없음.
// CRUD(addLeaveGrant, LEAVE_GRANT_SHEET, formatDateOnly)만 참조 (이미 있음)
// =========================================================================

var AV_BASE = 15;
var AV_CAP = 25;
// 회계연도 기준 입사일 상한은 기관 규칙(05_org_rules.js _leaveCutoff_ — 그 날짜 전 입사 = 회계연도, 비면 전원 입사일 기준)
function av_daysForYears(years) {
  if (years < 1) return 0;
  var days = AV_BASE;
  if (years >= 3) days += Math.floor((years - 1) / 2);
  return Math.min(days, AV_CAP);
}
// to 가 속한 달의 부여일 — 입사일(29~31일)이 없는 달은 말일
function av_dueDay(from, to) { return Math.min(from.getDate(), new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate()); }
function av_months(from, to) {
  var m = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < av_dueDay(from, to)) m -= 1;
  return m;
}
function av_years(from, to) {
  var y = to.getFullYear() - from.getFullYear();
  var mm = to.getMonth() - from.getMonth();
  if (mm < 0 || (mm === 0 && to.getDate() < av_dueDay(from, to))) y -= 1;
  return y;
}
function av_today() {
  var d = new Date(Date.now() + 9 * 3600 * 1000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
function av_asDate(val) {
  if (!val) return null;
  var d = (Object.prototype.toString.call(val) === '[object Date]') ? val : new Date(val.toString());
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function av_ymd(date) {
  var p = function (n) { return ('0' + n).slice(-2); };
  return date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate());
}
function av_isWorkday(date) {
  requireStaff_();
  var day = date.getDay();
  if (day === 0 || day === 6) return false;
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('공휴일');
  if (sheet) {
    var last = sheet.getLastRow();
    if (last >= 2) {
      var rows = sheet.getRange(2, 1, last - 1, 1).getValues();
      var target = av_ymd(date);
      for (var i = 0; i < rows.length; i++) {
        if (!rows[i][0]) continue;
        var d = av_asDate(rows[i][0]);
        if (d && av_ymd(d) === target) return false;
      }
    }
  }
  return true;
}
// 그 해에 자동으로 특정 항목이 이미 부여됐는지
function av_itemGranted(empId, item, year) {
  requireStaff_();
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName(LEAVE_GRANT_SHEET);
  if (!sheet) return false;
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var v = sheet.getRange(2, 1, last - 1, 8).getValues();
  for (var i = 0; i < v.length; i++) {
    if ((v[i][0] || '').toString() !== empId.toString()) continue;
    if ((v[i][4] || '').toString() !== item) continue;
    if ((v[i][3] || '').toString() !== year.toString()) continue;
    if ((v[i][7] || '').toString() !== '자동') continue;
    return true;
  }
  return false;
}
// 기준일 이후에 그 항목이 이미 부여됐는지(직접 부여 포함 — 겹쳐 주지 않음)
function av_grantedSince(empId, item, start) {
  requireStaff_();
  return _balGrant_(empId, item, function (gd) { return gd >= start; }) > 0;
}
// 특정 날짜에 그 직원 자동 연차가 이미 있는지 (월차 중복 방지)
function av_annualOnDate(empId, dateStr) {
  requireStaff_();
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName(LEAVE_GRANT_SHEET);
  if (!sheet) return false;
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var v = sheet.getRange(2, 1, last - 1, 8).getValues();
  for (var i = 0; i < v.length; i++) {
    if ((v[i][0] || '').toString() !== empId.toString()) continue;
    if ((v[i][4] || '').toString() !== '연차휴가') continue;
    if (formatDateOnly(v[i][2]) !== dateStr) continue;
    if ((v[i][7] || '').toString() !== '자동') continue;
    return true;
  }
  return false;
}
// 그 해 자동 정기연차(15일 이상) 이미 부여됐는지
function av_annualYear(empId, year) {
  requireStaff_();
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName(LEAVE_GRANT_SHEET);
  if (!sheet) return false;
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var v = sheet.getRange(2, 1, last - 1, 8).getValues();
  for (var i = 0; i < v.length; i++) {
    if ((v[i][0] || '').toString() !== empId.toString()) continue;
    if ((v[i][4] || '').toString() !== '연차휴가') continue;
    if ((v[i][3] || '').toString() !== year.toString()) continue;
    if ((v[i][7] || '').toString() !== '자동') continue;
    if ((parseFloat(v[i][5]) || 0) >= AV_BASE) return true;
  }
  return false;
}
// 오늘 이 직원에게 부여할 연차 판정
function av_dueAnnual(join, today, cutoff) {
  var isFiscal = join < cutoff;
  if (isFiscal) {
    if (today.getMonth() === 0 && today.getDate() === 1) {
      var yy = av_years(join, today);
      if (yy < 1) return null;
      return { days: av_daysForYears(yy), reason: '연차 정기부여(회계연도, 근속 ' + yy + '년)', type: 'yearly' };
    }
    return null;
  }
  if (today.getDate() !== av_dueDay(join, today)) return null;
  var months = av_months(join, today);
  if (months >= 1 && months <= 11) return { days: 1, reason: '입사 ' + months + '개월 월차', type: 'monthly' };
  var years = av_years(join, today);
  if (years >= 1 && today.getMonth() === join.getMonth()) {
    return { days: av_daysForYears(years), reason: '연차 정기부여(입사일, 근속 ' + years + '년)', type: 'yearly' };
  }
  return null;
}

// ===== 매일 트리거로 실행 =====
function av_dailyGrant() {
  requireStaff_();
  if (_migPending_()) return _migSkipNote_('av_dailyGrant');
  var master = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  if (!master) return { success: false, message: '직원명부 없음' };
  var data = master.getDataRange().getValues();
  var today = av_today();
  var todayStr = av_ymd(today);
  var cutoff = new Date(_leaveCutoff_() + 'T00:00:00');
  var year = today.getFullYear();
  var isJan1 = (today.getMonth() === 0 && today.getDate() === 1);
  var fday = _foundationDay_(), isFoundation = !!fday && todayStr.slice(5) === fday && av_isWorkday(today);          // 개관기념일(기관 규칙, 평일일 때만)
  var out = [];
  for (var i = 1; i < data.length; i++) {
    var empId = data[i][0] ? data[i][0].toString() : '';
    var name = data[i][1];
    var status = data[i][23];
    var joinRaw = data[i][21];
    if (!empId || !name || status === 'N') continue;
    // 연차
    if (joinRaw) {
      var join = av_asDate(joinRaw);
      if (join) {
        var g = av_dueAnnual(join, today, cutoff);
        if (g) {
          var dup = (g.type === 'monthly') ? av_annualOnDate(empId, todayStr) : av_annualYear(empId, year);
          if (!dup) { addLeaveGrant({ empId: empId, name: name, grantDate: todayStr, year: year, item: '연차휴가', days: g.days, note: g.reason, registrar: '자동' }); out.push(name + ' 연차+' + g.days); }
        }
      }
    }
    // 정기휴가 — 회계연도 기준 입사자(기관 규칙): 1/1 / 그 밖: 입사일과 해마다 입사 기념일(명부 등록이 늦어도 30일 안이면 부여)
    var join2 = av_asDate(joinRaw), start = join2 ? _balPeriodStart_(av_ymd(join2), todayStr) : null;
    if (start ? (start <= todayStr && today - av_asDate(start + 'T00:00:00') <= 30 * 86400000) : isJan1) {
      var fixed = _ltAutoFixed_();
      for (var k = 0; k < fixed.length; k++) {
        var f = fixed[k], day = start || todayStr;
        if (start ? av_grantedSince(empId, f.item, start) : av_itemGranted(empId, f.item, year)) continue;
        addLeaveGrant({ empId: empId, name: name, grantDate: day, year: Number(day.slice(0, 4)), item: f.item, days: f.days, note: f.item + ' 정기부여', registrar: '자동' }); out.push(name + ' ' + f.item + '+' + f.days);
      }
    }
    // 개관기념일(기관 규칙의 날짜, 평일)
    if (isFoundation && _ltGrantItems_().indexOf('개관기념일') !== -1 && !av_itemGranted(empId, '개관기념일', year)) {
      addLeaveGrant({ empId: empId, name: name, grantDate: todayStr, year: year, item: '개관기념일', days: 1, note: year + ' 개관기념일', registrar: '자동' });
      out.push(name + ' 개관기념일+1');
    }
  }
  try { _ocSyncRecent_(); } catch (e) { console.error('대체휴무 맞춤 실패: ' + e.message); }          // 출근부 결재가 끝난 달의 시간외 → 대체휴무
  return { success: true, message: out.length ? out.join(', ') : '오늘 부여 대상 없음', count: out.length };
}

// ===== (1회용) 지금 전 직원 올해 연차 초기부여 =====
function av_seedAnnualNow() {
  requireStaff_();
  var master = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  if (!master) return { success: false, message: '직원명부 없음' };
  var data = master.getDataRange().getValues();
  var today = av_today();
  var todayStr = av_ymd(today);
  var year = today.getFullYear();
  var out = [];
  for (var i = 1; i < data.length; i++) {
    var empId = data[i][0] ? data[i][0].toString() : '';
    var name = data[i][1];
    var status = data[i][23];
    var joinRaw = data[i][21];
    if (!empId || !name || status === 'N' || !joinRaw) continue;
    var join = av_asDate(joinRaw);
    if (!join) continue;
    if (av_annualOnDate(empId, todayStr)) continue;
    var years = av_years(join, today), days, reason;
    if (years >= 1) { days = av_daysForYears(years); reason = '연차 초기부여(근속 ' + years + '년)'; }
    else { var m = av_months(join, today); days = Math.min(Math.max(m, 0), 11); reason = '연차 초기부여(입사 ' + m + '개월분)'; }
    if (days <= 0) continue;
    addLeaveGrant({ empId: empId, name: name, grantDate: todayStr, year: year, item: '연차휴가', days: days, note: reason, registrar: '자동' });
    out.push(name + ' +' + days + '일');
  }
  return { success: true, message: out.length ? out.join(', ') : '부여 대상 없음', count: out.length };
}

// ===== (1회용) 휴가 기준 전환(2026-11-30) — 2017-07-01 부터 입사한 재직자에게 지금 기간(최근 입사 기념일부터)의 정기휴가를 채운다 =====
//   먼저 점검_휴가기준전환 으로 로그를 확인하고 설정_휴가기준전환 을 실행. 그 기간에 이미 부여된 항목은 건너뛰어 여러 번 실행해도 겹치지 않는다.
function 점검_휴가기준전환() { return av_switchBasis_(false); }
function 설정_휴가기준전환() { return av_switchBasis_(true); }
function av_switchBasis_(write) {
  requireAdmin_();
  var data = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부').getDataRange().getValues();
  var todayStr = av_ymd(av_today()), fixed = _ltAutoFixed_(), count = 0;
  for (var i = 1; i < data.length; i++) {
    var empId = data[i][0] ? data[i][0].toString() : '';
    var join = av_asDate(data[i][21]);
    if (!empId || !data[i][1] || data[i][23] === 'N' || !join) continue;
    var start = _balPeriodStart_(av_ymd(join), todayStr);
    if (!start || start > todayStr) continue;
    for (var k = 0; k < fixed.length; k++) {
      var f = fixed[k];
      if (av_grantedSince(empId, f.item, start)) continue;
      if (write) addLeaveGrant({ empId: empId, name: data[i][1], grantDate: start, year: Number(start.slice(0, 4)), item: f.item, days: f.days, note: f.item + ' 기준 전환 부여', registrar: '자동' });
      Logger.log(empId + ' · ' + f.item + ' ' + f.days + '일 · 기준일 ' + start);
      count++;
    }
  }
  Logger.log((write ? '부여함: ' : '부여 예정(아직 쓰지 않음): ') + count + '건');
  return count;
}

// ===== (1회 실행) 매일 새벽 3시 트리거 등록 (옛 트리거도 정리) =====
function av_registerTrigger() {
  requireStaff_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var fn = t.getHandlerFunction();
    if (fn === 'av_dailyGrant' || fn === 'dailyLeaveGrant') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('av_dailyGrant').timeBased().everyDays(1).atHour(3).create();
  return { success: true, message: '매일 새벽 3시 자동부여 트리거 등록 완료' };
}
