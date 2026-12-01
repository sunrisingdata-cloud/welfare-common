// =========================================================================
// 대시보드 (2026-09-20 신설)
//   화면 첫 페이지에 보여줄 요약 — 서버에서 한 번에 집계해 내려준다.
//     getDashboardWork    재직·오늘 근무 현황(팀별), 승급 예정, 시간외 한도 임박
//     getDashboardLeave   연차 사용 현황(소진율 낮은 직원 · 연차촉진 대상자)
//     getDashboardSubsidy 인건비 보조금 배정액 대비 집행·잔액 (4대보험·퇴직적립금 별도 표기)
//     getSubsidyAllocation / saveSubsidyAllocation  연도별 보조금 배정액 입력
//   세 함수를 따로 둔 이유: 무거운 집계(연차)가 가벼운 것(근무 현황)을 붙잡지 않게 하고,
//   하나가 실패해도 나머지 카드는 그대로 뜨게 하려는 것이다.
//   이 파일의 함수 이름 끝 밑줄(_)은 Apps Script 에서 "비공개"라 웹에서 직접 호출되지 않는다.
//   웹에서 부를 수 있는 함수는 위 5개뿐이고 전부 requireAdmin_() 가드가 있다.
// =========================================================================

const DB_SUBSIDY_SHEET = '보조금배정';
const DB_SUBSIDY_HEADERS = ['연도', '배정액', '비고', '수정일시', '수정자'];
const DB_OT_WARN_RATIO = 0.8; // 시간외 한도의 80% 이상이면 "임박"

// ---------- 공통 ----------
function _dbNum_(v) {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  const n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
  return isNaN(n) ? 0 : n;
}

// 무거운 집계는 잠깐 캐시한다(force=true 면 새로고침 버튼처럼 건너뜀).
// 결재문서가 승인되면 바로 반영돼야 하는 화면은 아니라서 1~3분 지연은 감수한다.
function _dbCached_(key, ttl, force, fn) {
  const cache = CacheService.getScriptCache();
  if (!force) {
    try { const hit = cache.get(key); if (hit) return JSON.parse(hit); } catch (e) {}
  }
  const out = fn();
  try {
    const s = JSON.stringify(out);
    if (s.length < 90000) cache.put(key, s, ttl); // 항목당 100KB 한도
  } catch (e) {}
  return out;
}

// 한 구역이 실패해도 대시보드 전체가 죽지 않게 — 실패한 구역만 {_error} 로 내려보낸다.
function _dbSafe_(fn) {
  try { return fn(); } catch (e) { return { _error: (e && e.message) ? e.message : String(e) }; }
}

// 직원명부 전체(재직·퇴사 모두). 열: A직원ID B이름 I팀 J직급 V입사일 W퇴사일 X재직중('N'=퇴사)
function _dbEmployees_() {
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const out = [];
  if (!sh) return out;
  const d = sh.getDataRange().getValues();
  for (let i = 1; i < d.length; i++) {
    const id = d[i][0] ? d[i][0].toString().trim() : '';
    const name = d[i][1] ? d[i][1].toString().trim() : '';
    if (!id || !name) continue;
    out.push({
      id: id, name: name,
      team: (d[i][8] || '').toString().trim() || '기타',
      position: (d[i][9] || '').toString().trim(),
      join: av_asDate(d[i][21]), leave: av_asDate(d[i][22]),
      active: (d[i][23] || '').toString().trim().toUpperCase() !== 'N'
    });
  }
  return out;
}

// "2026-09-20" 또는 "2026-09-20 ~ 2026-09-22" 형태의 기간 문자열 → {from, to}
function _dbRange_(period) {
  const m = String(period || '').match(/\d{4}-\d{2}-\d{2}/g);
  if (!m) return null;
  const from = m[0], last = m[m.length - 1];
  return { from: from, to: last > from ? last : from };
}

// "2026년 09월" 같은 문자열 또는 Date → 연*12+월(0~11) 인덱스. 못 읽으면 null
function _dbYmIdx_(v) {
  if (v == null || v === '') return null;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? null : v.getFullYear() * 12 + v.getMonth();
  }
  const m = String(v).match(/(\d{4})\D+(\d{1,2})/);
  return m ? parseInt(m[1], 10) * 12 + (parseInt(m[2], 10) - 1) : null;
}

function _dbDayMs_() { return 86400000; }
function _dbDaysBetween_(a, b) { return Math.round((b.getTime() - a.getTime()) / _dbDayMs_()); }

// =========================================================================
// 1) 재직·근무 현황 / 승급 예정 / 시간외 한도
// =========================================================================
function getDashboardWork(force) {
  requireAdmin_();
  const today = av_today();
  const todayStr = av_ymd(today);
  return _dbCached_('db:work:' + todayStr, 60, !!force, function () { return _dbBuildWork_(today, todayStr); });
}

function _dbBuildWork_(today, todayStr) {
  const ym = todayStr.slice(0, 7);
  const emps = _dbEmployees_();
  const active = emps.filter(function (e) { return e.active; });
  const activeMap = {};
  active.forEach(function (e) { activeMap[e.id] = e; });

  // 결재문서를 한 번만 읽어 휴가·외근·시간외를 함께 뽑는다(승인건만).
  //   교육(연수)은 이 앱이 아니라 서비스기록 쪽에 기록되므로 외근에 넣지 않는다.
  const leaveToday = {}, fieldToday = {}, otMonth = {};
  const docSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('결재문서');
  if (docSheet && docSheet.getLastRow() >= 2) {
    const v = docSheet.getRange(2, 1, docSheet.getLastRow() - 1, 16).getValues();
    const fin = _otFinalMap_(v);          // 승인된 확인서 = 시간외의 최종 시간(28_attendance_view.js)
    for (let i = 0; i < v.length; i++) {
      const r = v[i];
      if ((r[11] || '').toString() !== '승인') continue;           // L 결재결과
      const type = (r[6] || '').toString();                         // G 문서종류
      if (type !== '휴가' && type !== '외근' && type !== '시간외') continue;
      const empId = (r[2] || '').toString();                        // C 신청자ID
      if (!empId) continue;
      let detail = {};
      try { detail = JSON.parse(r[15] || '{}'); } catch (e) { continue; } // P 상세JSON

      if (type === '휴가') {
        const rg = _dbRange_(detail.period);
        if (rg && rg.from <= todayStr && todayStr <= rg.to) {
          leaveToday[empId] = {
            type: (detail.leaveType || '휴가').toString(),
            hours: parseFloat(detail.usedHours) || 0
          };
        }
      } else if (type === '외근') {
        if (_attEventDate_('외근', detail, r[1]) === todayStr) {
          fieldToday[empId] = { place: (detail.place || '').toString(), work: (detail.work || '').toString() };
        }
      } else { // 시간외 — 이번 달 승인 누적
        const d = _attEventDate_('시간외', detail, r[1]);
        if (d && d.slice(0, 7) === ym) {
          const f = _otFinal_(fin, empId, d);
          otMonth[empId] = (otMonth[empId] || 0) + (f ? f.hours : ((parseFloat(r[8]) || parseFloat(detail.hours) || 0)));
        }
      }
    }
  }

  // 사람별 오늘 상태. 우선순위: 종일 휴가 > 외근 > 근무.
  //   반차·시간연차처럼 일부만 쉬는 사람은 근무로 세되 칩에 시간을 표시한다.
  const people = active.map(function (e) {
    const L = leaveToday[e.id], F = fieldToday[e.id];
    let status = '근무', detail = '', partial = false;
    const fullLeave = L && (L.hours <= 0 || L.hours >= BAL_DAY_HOURS);
    if (fullLeave) { status = '휴가'; detail = L.type; }
    else if (F) {
      status = '외근'; detail = F.place || F.work || '';
      if (L) { partial = true; detail += (detail ? ' · ' : '') + L.type + ' ' + L.hours + '시간'; }
    } else if (L) { partial = true; detail = L.type + ' ' + L.hours + '시간'; }
    return { id: e.id, name: e.name, team: e.team, position: e.position, status: status, detail: detail, partial: partial };
  });

  // 팀별 집계 (팀명 가나다순, '기타' 는 맨 뒤)
  const teamMap = {};
  people.forEach(function (p) {
    if (!teamMap[p.team]) teamMap[p.team] = { team: p.team, total: 0, work: 0, field: 0, leave: 0, people: [] };
    const t = teamMap[p.team];
    t.total++;
    if (p.status === '근무') t.work++; else if (p.status === '외근') t.field++; else t.leave++;
    t.people.push(p);
  });
  const rank = { '휴가': 0, '외근': 1, '근무': 2 };
  const teams = Object.keys(teamMap).map(function (k) { return teamMap[k]; });
  teams.forEach(function (t) {
    t.people.sort(function (a, b) { return (rank[a.status] - rank[b.status]) || a.name.localeCompare(b.name, 'ko'); });
  });
  teams.sort(function (a, b) {
    if (a.team === '기타') return 1;
    if (b.team === '기타') return -1;
    return a.team.localeCompare(b.team, 'ko');
  });

  // 이번 달 입·퇴사
  const joined = [], left = [];
  emps.forEach(function (e) {
    if (e.join && av_ymd(e.join).slice(0, 7) === ym) joined.push({ name: e.name, team: e.team, date: av_ymd(e.join) });
    if (e.leave && av_ymd(e.leave).slice(0, 7) === ym) left.push({ name: e.name, team: e.team, date: av_ymd(e.leave) });
  });

  return {
    asOf: Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm'),
    today: todayStr,
    isWorkday: av_isWorkday(today),
    summary: {
      total: people.length,
      work: people.filter(function (p) { return p.status === '근무'; }).length,
      field: people.filter(function (p) { return p.status === '외근'; }).length,
      leave: people.filter(function (p) { return p.status === '휴가'; }).length,
      joined: joined, left: left
    },
    teams: teams,
    promotions: _dbSafe_(function () { return _dbPromotions_(today, activeMap); }),
    overtime: _dbSafe_(function () { return _dbOvertime_(today, activeMap, otMonth); })
  };
}

// 승급 예정 — 호봉관리 시트의 '다음승급예정월'(E열)을 쓴다.
//   이 값은 getHobongData(앱을 열 때 실행)가 매번 다시 써 넣는다. 익월 1일 승급이라
//   "이번 달에 이미 승급한 사람"은 다음 승급월이 내년으로 넘어가 있으므로 이번 달 칸에는
//   (앱을 열기 전 값이 남은 경우를 빼면) 거의 비고, 다음 달·다다음 달이 실질적인 예정자다.
function _dbPromotions_(today, activeMap) {
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  if (!sh) return { months: [], stale: 0 };
  const d = sh.getDataRange().getValues();
  const cur = today.getFullYear() * 12 + today.getMonth();
  const buckets = [[], [], []];
  let stale = 0;
  for (let i = 1; i < d.length; i++) {
    const id = d[i][0] ? d[i][0].toString().trim() : '';
    const e = activeMap[id];
    if (!e) continue; // 재직자만
    const idx = _dbYmIdx_(d[i][4]);
    if (idx == null) continue;
    const diff = idx - cur;
    if (diff < 0) { stale++; continue; } // 지난 달 값이 남아 있음 = 호봉 재계산 전
    if (diff > 2) continue;
    const hobon = parseInt(String(d[i][3] || '').replace(/\D/g, ''), 10);
    buckets[diff].push({
      id: id, name: e.name, team: e.team,
      position: (d[i][8] || e.position || '').toString(),
      grade: (d[i][2] || '').toString(),
      hobon: isNaN(hobon) ? '' : hobon, next: isNaN(hobon) ? '' : hobon + 1
    });
  }
  const months = [0, 1, 2].map(function (k) {
    const idx = cur + k;
    buckets[k].sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    return { offset: k, year: Math.floor(idx / 12), month: (idx % 12) + 1, list: buckets[k] };
  });
  return { months: months, stale: stale };
}

// 시간외 한도 임박 — 이번 달 승인된 시간외 누적 시간 vs 그 달 한도(제수당 설정).
//   급여는 전월 실적으로 계산하지만 여기서는 "이번 달 쌓이고 있는 시간"을 본다(첫 버전).
function _dbOvertime_(today, activeMap, otMonth) {
  const s = _buildSettingsFromSheet(today.getFullYear());
  const m = today.getMonth() + 1;
  const inChange = s.overtimeChangeStart && s.overtimeChangeEnd && m >= s.overtimeChangeStart && m <= s.overtimeChangeEnd;
  const limit = inChange ? (s.overtimeChangeLimit || 0) : (s.overtimeHourLimit || 0);
  if (!limit) return { limit: 0, month: m, list: [] };
  const list = [];
  Object.keys(otMonth).forEach(function (id) {
    const e = activeMap[id];
    if (!e) return;
    const h = Math.round(otMonth[id] * 100) / 100;
    if (h >= limit * DB_OT_WARN_RATIO) {
      list.push({ id: id, name: e.name, team: e.team, hours: h, limit: limit, pct: Math.round(h / limit * 100) });
    }
  });
  list.sort(function (a, b) { return b.hours - a.hours; });
  return { limit: limit, month: m, list: list };
}

// =========================================================================
// 2) 연차 사용 현황 — 소진율 낮은 직원 · 연차촉진 대상자
// =========================================================================
function getDashboardLeave(force) {
  requireAdmin_();
  const today = av_today();
  return _dbCached_('db:leave:' + av_ymd(today), 180, !!force, function () { return _dbBuildLeave_(today); });
}

function _dbBuildLeave_(today) {
  const active = _dbEmployees_().filter(function (e) { return e.active && e.join; });

  // 연차 부여·사용은 휴가 잔여 화면과 같은 계산(getAllLeaveBalance)을 그대로 쓴다 — 숫자가 어긋나지 않게.
  const balMap = {};
  getAllLeaveBalance().forEach(function (p) {
    const a = (p.balances || []).filter(function (b) { return b.item === '연차휴가'; })[0];
    if (a) balMap[p.empId] = a;
  });

  // 연차촉진 진행 기록: 직원|만료연도 → {1차 발송일, 2차 대상 등록, 지정일}
  const prMap = {};
  const prSheet = SpreadsheetApp.openById(SS_ID).getSheetByName(PR_SHEET);
  if (prSheet && prSheet.getLastRow() >= 2) {
    prSheet.getRange(2, 1, prSheet.getLastRow() - 1, 8).getValues().forEach(function (r) {
      const key = (r[0] || '').toString() + '|' + (r[2] || '').toString();
      if (!prMap[key]) prMap[key] = { first: false, second: false, assigned: '' };
      const stage = (r[3] || '').toString();
      if (stage === '1') prMap[key].first = true;
      if (stage === '2') {
        prMap[key].second = true;
        const g = (r[6] || '').toString().trim();
        if (g) prMap[key].assigned = g;
      }
    });
  }

  const rows = [];
  active.forEach(function (e) {
    const a = balMap[e.id];
    if (!a) return;
    const expiry = pr_expiryDate(e.join, today);
    // 연차연도 = (만료일 다음날 − 1년) ~ 만료일. 회계연도 기준자는 1/1~12/31.
    const start = new Date(expiry.getFullYear() - 1, expiry.getMonth(), expiry.getDate() + 1);
    const span = Math.max(1, _dbDaysBetween_(start, pr_addDays(expiry, 1)));
    const elapsed = Math.min(1, Math.max(0, _dbDaysBetween_(start, today) / span));
    const grant = a.grantHours, used = a.usedHours, bal = a.balanceHours;
    rows.push({
      id: e.id, name: e.name, team: e.team,
      grantHours: grant, usedHours: used, balanceHours: bal,
      grantText: bal_fmt(grant), usedText: bal_fmt(used), balanceText: bal_fmt(Math.max(0, bal)),
      rate: grant > 0 ? used / grant : null,
      elapsed: elapsed,
      expiry: pr_ymd(expiry), daysToExpiry: _dbDaysBetween_(today, expiry),
      expiryYear: expiry.getFullYear()
    });
  });

  // 소진율: 지금까지 흘러간 연차연도 비율보다 얼마나 뒤처졌는지(경과율 − 소진율)가 큰 순.
  //   연초에는 누구나 소진율이 낮으므로 소진율만 보면 의미가 없다.
  const lowUse = rows
    .filter(function (r) { return r.rate != null && r.balanceHours > 0 && r.elapsed - r.rate > 0.05; })
    .map(function (r) { return Object.assign({}, r, { lag: r.elapsed - r.rate }); })
    .sort(function (a, b) { return b.lag - a.lag; })
    .slice(0, 8);

  // 연차촉진 대상자 — 잔여가 있고 만료가 6개월 이내(1차 안내 시점 이후)인 직원
  const limitDay = pr_addMonths(today, 6);
  const promo = [];
  rows.forEach(function (r) {
    if (r.balanceHours <= 0) return;
    const expiry = pr_asDate(r.expiry);
    if (expiry > limitDay) return;
    const pm = prMap[r.id + '|' + r.expiryYear] || { first: false, second: false, assigned: '' };
    const deadline2 = pr_addMonths(expiry, -2); // 2차 통보 마감
    let stage;
    if (pm.assigned) stage = '2차 통보 완료';
    else if (pm.second) stage = '2차 지정일 입력 필요';
    else if (pm.first) stage = '1차 안내 발송';
    else stage = '1차 안내 전';
    promo.push({
      id: r.id, name: r.name, team: r.team,
      balanceText: r.balanceText, balanceHours: r.balanceHours,
      expiry: r.expiry, daysToExpiry: r.daysToExpiry,
      deadline: pr_ymd(deadline2), daysToDeadline: _dbDaysBetween_(today, deadline2),
      stage: stage, done: !!pm.assigned
    });
  });
  promo.sort(function (a, b) { return a.expiry.localeCompare(b.expiry) || b.balanceHours - a.balanceHours; });

  const withGrant = rows.filter(function (r) { return r.grantHours > 0; });
  const sumGrant = withGrant.reduce(function (s, r) { return s + r.grantHours; }, 0);
  const sumUsed = withGrant.reduce(function (s, r) { return s + r.usedHours; }, 0);
  return {
    asOf: Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm'),
    summary: {
      count: withGrant.length,
      avgRate: sumGrant > 0 ? sumUsed / sumGrant : null,
      promoCount: promo.length,
      promoDone: promo.filter(function (p) { return p.done; }).length
    },
    lowUse: lowUse,
    promo: promo
  };
}

// =========================================================================
// 3) 인건비 보조금 — 배정액 대비 집행·잔액
//   집행 = 월급표에서 재원이 '보조금'인 행의
//        급여소계(근로자 부담 4대보험·세금을 떼기 전 총지급액, 시간외 포함)
//      + 사업자부담 4대보험(국민연금·건강보험·장기요양·고용보험·산재보험)
//      + 퇴직적립금
//   4대보험은 별도로 표시하지만 잔액 계산에는 포함한다. 근로자 부담분은 급여소계에 이미 들어 있어
//   따로 더하지 않는다(이중계산 방지).
//   월급표는 직원 한 명씩 저장되므로 일부만 저장된 달이 있을 수 있다 → 직원 수를 함께 내려 표시한다.
// =========================================================================
function _dbSubsidySheet_(create) {
  const ss = SpreadsheetApp.openById(SS_ID);
  let sh = ss.getSheetByName(DB_SUBSIDY_SHEET);
  if (!sh && create) {
    sh = ss.insertSheet(DB_SUBSIDY_SHEET);
    sh.getRange(1, 1, 1, DB_SUBSIDY_HEADERS.length).setValues([DB_SUBSIDY_HEADERS])
      .setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function _dbReadAlloc_(year) {
  const sh = _dbSubsidySheet_(false);
  if (!sh || sh.getLastRow() < 2) return null;
  const d = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
  for (let i = 0; i < d.length; i++) {
    if (parseInt(d[i][0], 10) !== year) continue;
    const upd = d[i][3];
    return {
      row: i + 2, year: year, amount: _dbNum_(d[i][1]), note: (d[i][2] || '').toString(),
      updated: Object.prototype.toString.call(upd) === '[object Date]'
        ? Utilities.formatDate(upd, 'GMT+9', 'yyyy-MM-dd HH:mm') : (upd || '').toString(),
      by: (d[i][4] || '').toString()
    };
  }
  return null;
}

function getSubsidyAllocation(year) {
  requireAdmin_();
  return _dbReadAlloc_(parseInt(year, 10));
}

function saveSubsidyAllocation(year, amount, note) {
  requireAdmin_();
  year = parseInt(year, 10);
  const amt = Math.round(_dbNum_(amount));
  if (!year || year < 2000 || year > 2100) return { success: false, message: '연도를 확인하세요.' };
  if (!(amt > 0)) return { success: false, message: '배정액은 0보다 큰 금액(원)으로 입력하세요.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = _dbSubsidySheet_(true);
    const cur = _dbReadAlloc_(year);
    let by = '';
    try { by = Session.getActiveUser().getEmail() || ''; } catch (e) {}
    const now = Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm');
    const vals = [[year, amt, note || '', now, by]];
    const row = cur ? cur.row : sh.getLastRow() + 1;
    sh.getRange(row, 4).setNumberFormat('@'); // 수정일시가 날짜로 자동 변환되지 않게 텍스트로
    sh.getRange(row, 1, 1, 5).setValues(vals);
    try { CacheService.getScriptCache().remove('db:subsidy:' + year); } catch (e) {}
    return { success: true, message: year + '년 보조금 배정액을 저장했습니다.' };
  } finally { lock.releaseLock(); }
}

function getDashboardSubsidy(year, force) {
  requireAdmin_();
  year = parseInt(year, 10) || av_today().getFullYear();
  // 월급표 저장(17_monthly_salary.js)·배정액 저장 때 캐시를 비우므로 6시간 둬도 된다(2026-10-31, 예전 60초).
  return _dbCached_('db:subsidy:' + year, 21600, !!force, function () { return _dbBuildSubsidy_(year); });
}

function _dbBuildSubsidy_(year) {
  const alloc = _dbReadAlloc_(year);
  const warnings = [];
  const months = [];
  for (let m = 1; m <= 12; m++) months.push({ m: m, pay: 0, ins: 0, ret: 0, total: 0, people: 0, _ids: {} });
  const insDetail = { '국민연금': 0, '건강보험': 0, '장기요양보험': 0, '고용보험': 0, '산재보험': 0 };
  const INS_COLS = [['국민연금', '국민연금(사)'], ['건강보험', '건강보험(사)'], ['장기요양보험', '장기요양보험(사)'],
                    ['고용보험', '고용보험(사)'], ['산재보험', '산재보험']];

  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('월급표');
  if (!sheet || sheet.getLastRow() < 2) {
    warnings.push('월급표에 저장된 급여가 아직 없습니다.');
  } else {
    const data = sheet.getDataRange().getValues();
    const H = {};
    data[0].forEach(function (h, i) { H[(h == null ? '' : h).toString().trim()] = i; });
    const need = ['연', '월', '급여소계', '퇴직적립금'];
    need.forEach(function (c) { if (H[c] == null) warnings.push('월급표에 "' + c + '" 열이 없습니다.'); });
    INS_COLS.forEach(function (c) { if (H[c[1]] == null) warnings.push('월급표에 "' + c[1] + '" 열이 없어 이 항목은 0으로 계산됩니다.'); });
    const col = function (row, name) { return H[name] == null ? 0 : _dbNum_(row[H[name]]); };

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (H['연'] == null || H['월'] == null) break;
      if (parseInt(row[H['연']], 10) !== year) continue;
      const m = parseInt(row[H['월']], 10);
      if (!(m >= 1 && m <= 12)) continue;
      const src = (H['재원'] != null && row[H['재원']]) ? row[H['재원']].toString().trim() : '보조금';
      if (src !== '보조금') continue;
      const mo = months[m - 1];
      const pay = col(row, '급여소계'), ret = col(row, '퇴직적립금');
      let ins = 0;
      INS_COLS.forEach(function (c) { const v = col(row, c[1]); insDetail[c[0]] += v; ins += v; });
      mo.pay += pay; mo.ins += ins; mo.ret += ret;
      if (H['직원ID'] != null && row[H['직원ID']]) mo._ids[row[H['직원ID']].toString()] = true;
    }
  }

  months.forEach(function (mo) {
    mo.total = mo.pay + mo.ins + mo.ret;
    mo.people = Object.keys(mo._ids).length;
    delete mo._ids;
  });
  const sum = function (k) { return months.reduce(function (s, mo) { return s + mo[k]; }, 0); };
  const spent = { pay: sum('pay'), ins: sum('ins'), ret: sum('ret'), total: sum('total'), insDetail: insDetail };

  // 일부 직원만 저장된 달 표시: 그 해 가장 많이 저장된 달의 90% 미만이면 "일부"
  const maxPeople = months.reduce(function (mx, mo) { return Math.max(mx, mo.people); }, 0);
  months.forEach(function (mo) { mo.partial = mo.people > 0 && mo.people < Math.max(1, Math.round(maxPeople * 0.9)); });

  // 남은 달 단순 예상: 완전히 저장된 최근 3개월의 월평균을 남은 달에 적용.
  //   입퇴사·승급·명절수당 같은 변동은 반영하지 않는다(어디까지나 참고용).
  let forecast = null;
  const complete = months.filter(function (mo) { return mo.people > 0 && !mo.partial; });
  if (complete.length) {
    const basis = complete.slice(-3);
    const avg = basis.reduce(function (s, mo) { return s + mo.total; }, 0) / basis.length;
    const lastComplete = complete[complete.length - 1].m;
    // 소진 예상월은 "지금은 잔액이 남아 있는데 남은 달을 지나며 바닥나는 달"만 표시한다.
    // 이미 잔액이 음수면 화면의 잔액 자체가 경고이므로 예상월은 두지 않는다.
    let projected = 0, exhaust = null;
    let running = (alloc && alloc.amount - spent.total >= 0) ? alloc.amount - spent.total : null;
    for (let m = lastComplete + 1; m <= 12; m++) {
      const mo = months[m - 1];
      const add = mo.total > 0 ? Math.max(0, avg - mo.total) : avg; // 일부만 저장된 달은 모자란 만큼만
      projected += add;
      if (running != null) {
        running -= add;
        if (running < 0 && exhaust == null) exhaust = m;
      }
    }
    forecast = {
      basisMonths: basis.map(function (mo) { return mo.m; }),
      avgMonthly: Math.round(avg),
      projectedRemaining: Math.round(projected),
      yearEndSpent: Math.round(spent.total + projected),
      yearEndBalance: alloc ? Math.round(alloc.amount - spent.total - projected) : null,
      exhaustMonth: exhaust
    };
  }

  const lastMonth = months.reduce(function (mx, mo) { return mo.total > 0 ? mo.m : mx; }, 0);
  return {
    asOf: Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm'),
    year: year,
    allocation: alloc ? { amount: alloc.amount, note: alloc.note, updated: alloc.updated, by: alloc.by } : null,
    spent: spent,
    balance: alloc ? alloc.amount - spent.total : null,
    rate: (alloc && alloc.amount > 0) ? spent.total / alloc.amount : null,
    forecast: forecast,
    lastMonth: lastMonth,
    monthly: months,
    warnings: warnings
  };
}
