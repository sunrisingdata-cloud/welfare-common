// =========================================================================
// 교육판 — 가짜 자료(시드) (2026-12-02, 설계 4.4장). 교육판 목록에만 들어간다.
//   가상 기관 '교육복지센터(교육용)'의 직원 10명·기본급표·세액표·조직설정·연차 부여. **모든 날짜는 오늘 기준**으로 계산한다.
//   이름·금액·요율은 전부 가짜다(화면에도 "연습용 숫자"라고 표시 — 급여 기준표는 실제와 다르다).
//   직원 이메일은 존재할 수 없는 주소(p01@edu.invalid …)라 실제 사람에게 연결되지 않는다.
//   이 첫 버전은 직원·조직·기준표·연차까지다. 근태·시간외·휴가 신청·급여 확정·예산 같은 연습 자료는 이어서 넣는다(설계 4.4 표).
// =========================================================================

// [ID, 이름, 팀, 직급, 권한, 이메일, 급수, 입사일, 성별]
function _eduPeople_(y) {
  var em = function (n) { return 'p' + (n < 10 ? '0' : '') + n + '@edu.invalid'; };
  return [
    ['E01', '원장(가상)', '', '원장', '', em(1), '1급', (y - 15) + '-03-02', '남'],
    ['E02', '국장(가상)', '', '국장', '마스터 관리자', em(2), '3급', (y - 12) + '-03-02', '여'],
    ['E03', '운영지원팀장(가상)', '운영지원팀', '팀장', '관리자', em(3), '4급', (y - 8) + '-05-01', '남'],
    ['E04', '재활팀장(가상)', '재활팀', '팀장', '', em(4), '4급', (y - 7) + '-04-01', '여'],
    ['E05', '취업지원팀장(가상)', '취업지원팀', '팀장', '', em(5), '4급', (y - 7) + '-09-01', '남'],
    ['E06', '회계담당(가상)', '운영지원팀', '사회복지사', '회계담당자', em(6), '5급', (y - 3) + '-01-02', '여'],
    ['E07', '행정담당(가상)', '운영지원팀', '행정', '행정담당자', em(7), '5급', (y - 4) + '-07-01', '여'],
    ['E08', '복지사가(가상)', '재활팀', '사회복지사', '', em(8), '5급', (y - 2) + '-03-04', '여'],
    ['E09', '복지사나(가상)', '재활팀', '사회복지사', '', em(9), '5급', (y - 1) + '-09-01', '남'],
    ['E10', '복지사다(가상)', '취업지원팀', '사회복지사', '', em(10), '5급', (y - 1) + '-03-02', '여']
  ];
}

// 연습 파일 하나에 가짜 자료를 넣는다. 결과: 처음 '지금 나'(마스터 관리자) { empId, email }.
//   이 실행 동안만 SS_ID 를 그 파일로, 지금 나를 마스터로 바꿔 끼운다(끝나면 원래대로).
function _eduSeed_(fileId) {
  var prevSs = SS_ID, prevCtx = _eduCtx_;
  SS_ID = fileId;
  try {
    var ss = SpreadsheetApp.openById(fileId);
    var y = Number(Utilities.formatDate(_eduNow_(), 'Asia/Seoul', 'yyyy'));
    var P = _eduPeople_(y);
    var master = P.filter(function (p) { return p[4] === '마스터 관리자'; })[0];

    // 직원명부(권한은 이름 그대로 — 새 권한 체계), 호봉관리, 경력상세
    var emp = ss.getSheetByName('직원명부');
    if (emp.getLastRow() > 1) throw new Error('연습 파일 원본에 이미 자료가 있습니다(원본은 머리글만 두어야 합니다).');
    var rows = P.map(function (p) {
      var r = new Array(MIG_EMP_HEADERS.length).fill('');
      r[0] = p[0]; r[1] = p[1]; r[8] = p[2]; r[9] = p[3]; r[10] = p[4]; r[11] = p[5]; r[13] = p[6]; r[21] = p[7]; r[23] = 'Y'; r[24] = p[8];
      return r;
    });
    emp.getRange(2, 1, rows.length, rows[0].length).setNumberFormat('@').setValues(rows);
    ss.getSheetByName('호봉관리').getRange(2, 1, P.length, 9).setValues(P.map(function (p) { return [p[0], p[1], p[6], '1 호봉', '', '', '', '', p[3]]; }));
    ss.getSheetByName('경력상세').getRange(2, 1, P.length, 5).setValues(P.map(function (p) { return [p[0], '교육복지센터(가상)', p[7], '재직중', 100]; }));

    // 기본급표(가짜): 1~5급 × 1~30호봉, 올해
    var basic = [];
    for (var g = 1; g <= 5; g++) for (var h = 1; h <= 30; h++) basic.push([g + '급', h, 2000000 + (5 - g) * 350000 + (h - 1) * 45000, y]);
    ss.getSheetByName('기본급').getRange(2, 1, basic.length, 4).setValues(basic);

    // 간이세액표(가짜): 100만~1000만 원을 50만 원 구간으로, 부양가족이 늘수록 줄어드는 값
    var tax = [];
    for (var lo = 1000; lo < 10000; lo += 500) {
      var row = [lo, lo + 500];
      for (var d = 1; d <= 11; d++) row.push(Math.max(0, Math.round((lo - 1000) * (0.06 - d * 0.004)) * 10));
      tax.push(row);
    }
    ss.getSheetByName('간이세액표').getRange(2, 1, tax.length, 13).setValues(tax);
    // 이 아래는 권한 검사가 있는 기존 함수를 쓰므로 지금 나를 마스터 관리자로(직원명부가 이미 채워졌다)
    _eduCtx_ = { pid: 'seed', email: master[5], empId: master[0], nick: 'seed' };
    try { fillTaxRates(y); } catch (e) { console.warn('요율 넣기 실패: ' + e.message); }

    // 공휴일(올해, 일부)
    var hol = [['01-01', '신정'], ['03-01', '삼일절'], ['05-05', '어린이날'], ['06-06', '현충일'], ['08-15', '광복절'], ['10-03', '개천절'], ['10-09', '한글날'], ['12-25', '성탄절']];
    ss.getSheetByName('공휴일').getRange(2, 1, hol.length, 2).setNumberFormat('@').setValues(hol.map(function (x) { return [y + '-' + x[0], x[1]]; }));

    // 근태·시간외(지난달)
    var nowD = _eduNow_(), pm = Number(Utilities.formatDate(nowD, 'Asia/Seoul', 'MM')) - 1, py = y;
    if (pm < 1) { pm = 12; py = y - 1; }
    _eduSeedAttendance_(ss, py, pm, hol.map(function (x) { return y + '-' + x[0]; }).concat(hol.map(function (x) { return py + '-' + x[0]; })));

    // 조직설정: 팀(팀장) · 직급 · 결재선(국장 → 원장)
    var org = ss.getSheetByName(ORG_SHEET);
    var orgRows = [['팀', '운영지원팀', 'E03'], ['팀', '재활팀', 'E04'], ['팀', '취업지원팀', 'E05'],
      ['직급', '원장', ''], ['직급', '국장', ''], ['직급', '팀장', ''], ['직급', '사회복지사', ''], ['직급', '행정', ''], ['결재', '', 'E02'], ['결재', '', 'E01']];
    org.getRange(org.getLastRow() + 1, 1, orgRows.length, 3).setNumberFormat('@').setValues(orgRows);

    // 이 아래는 권한 검사가 있는 기존 함수를 쓰므로 지금 나를 마스터 관리자로(직원명부가 이미 채워졌다)
    _profileSetKeys_({ '기관명': '교육복지센터(교육용)' });
    // 연차 부여(올해 1/1, 15일)
    P.forEach(function (p) { addLeaveGrant({ empId: p[0], name: p[1], grantDate: y + '-01-01', year: y, item: '연차휴가', days: 15, note: '연습 자료', registrar: '교육' }); });
    return { empId: master[0], email: master[5] };
  } finally { SS_ID = prevSs; _eduCtx_ = prevCtx; }
}

// ── 근태·시간외 연습 자료 (2026-12-02) ─────────────────────────────────────────────────────────────────────
//   지난달 평일 전부에 출퇴근을 넣고, **일부러 이상한 줄**을 섞는다(출근부 확정 점검 연습용). 날짜는 오늘 기준 지난달.
//   이상 줄: 복지사가(E08) 퇴근 빠진 날 · 복지사나(E09) 근무가 짧은데 휴가도 시간외도 없는 날 · 복지사다(E10) 신청 없이 늦게까지 근무한 날.
//   정상 시간외: 복지사가(E08) 이틀 2시간(신청 있음, 출퇴근도 맞음).
function _eduSeedAttendance_(ss, y, mo, holidays) {
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var last = new Date(y, mo, 0).getDate(), att = [], ot = [], day = 0, weekdays = [];
  for (var d = 1; d <= last; d++) { var w = new Date(y, mo - 1, d).getDay(), ds = y + '-' + pad(mo) + '-' + pad(d); if (w !== 0 && w !== 6 && holidays.indexOf(ds) < 0) weekdays.push(ds); }
  var P = _eduPeople_(y);
  var pick = function (i) { return weekdays[Math.min(weekdays.length - 1, i)]; };
  var anomaly = {}; anomaly['E08|' + pick(3)] = 'noout'; anomaly['E09|' + pick(6)] = 'short'; anomaly['E10|' + pick(9)] = 'late';
  var otDay = {}; otDay['E08|' + pick(11)] = 1; otDay['E08|' + pick(14)] = 1;
  weekdays.forEach(function (ds, di) {
    P.forEach(function (p, pi) {
      var key = p[0] + '|' + ds, inM = 50 + ((pi * 7 + di * 3) % 9), cin = '08:' + pad(inM), cout = '18:' + pad((pi + di) % 7);
      var a = anomaly[key];
      if (a === 'noout') cout = '';
      else if (a === 'short') { cin = '10:30'; cout = '15:10'; }
      else if (a === 'late') cout = '21:40';
      else if (otDay[key]) cout = '20:' + pad(2 + (di % 5));
      att.push([p[0], p[1], ds, cin, cout, '']);
      if (otDay[key]) ot.push([p[0], p[1], ds, '18:00', '20:00', '연습 자료(신청)']);
    });
  });
  var put = function (name, rows) { if (!rows.length) return; var sh = ss.getSheetByName(name); if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, 6).setValues([['직원ID', '이름', '연월일', '출근시간', '퇴근시간', '비고']]); } sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setNumberFormat('@').setValues(rows); };
  put('근태기록', att); put('시간외근로', ot);
  return { attendance: att.length, overtime: ot.length, month: y + '-' + pad(mo) };
}
