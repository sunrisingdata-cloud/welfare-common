// ============================================================================
// 내 담당 회원 대시보드 — 로그인한 직원의 담당 회원만 대상으로.
//   위 상자 3개(문서함·ISP 서류 수합·ISP 진행) + 아래 회원 활동 표 (2026-11-28 새로 설계, 아래 _myDashCompute_).
//   전체 사업 현황(프로그램별 실적, 회원 전체 통계)은 여기 없음 — 관리자용 별도
//   화면의 몫이라 직원 개인 대시보드에는 넣지 않기로 함(2026-09-16 논의).
// ============================================================================


// ── 새벽 미리 계산(2026-10-31) ──────────────────────────────────────────────
//   담당 회원마다 일지 시트를 훑어서 첫 화면이 느렸다. 매일 새벽 직원별로 계산해 '내대시보드캐시' 탭에 넣어 두고
//   화면은 그 값을 읽는다. 결재 대기 건수는 여기서 세지 않고 화면이 결재함 요약(getApprovalSummary, 로그인 때 이미 부름)의 대기수를 쓴다
//   — 예전엔 같은 결재 전수 조회를 로그인 때 두 번 했다.
//   · 저장된 값이 오늘 것이 아니거나, 그 직원이 그 뒤에 무언가 저장했으면(51_auth.js rpc 가 표시) 그 직원 것만 새로 계산한다.
//   · 화면의 '다시 계산'은 그 직원 것만 바로 다시 계산한다.
//   · 트리거: 편집기에서 시작_내대시보드자동계산() 1회(매일 새벽 6시대). 회원 구분 판정(97_category.js 동기화_회원구분)도 이 트리거 끝에서 같이 돈다. 트리거가 없어도 하루 첫 화면에서 한 번 계산해 저장하므로 동작은 한다.
var MYDASH_SHEET_ = '내대시보드캐시';
function _mdSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), MYDASH_SHEET_, ['직원ID', '갱신일시', 'JSON']); }
function _mdNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _mdLoad_(empId) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(MYDASH_SHEET_); if (!sh || sh.getLastRow() < 2) return null;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(empId)) {
    try { return { 갱신: v[i][1], 자료: JSON.parse(v[i][2]) }; } catch (e) { return null; }
  }
  return null;
}
// rows: [[직원ID, 갱신일시, JSON]...] — 있는 직원은 그 줄을 바꾸고 없으면 아래에 붙인다.
function _mdSave_(rows) {
  if (!rows.length) return;
  var sh = _mdSheet_(), last = sh.getLastRow();
  var ids = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (r) { return String(r[0]); }) : [];
  var add = [];
  rows.forEach(function (r) {
    var at = ids.indexOf(String(r[0]));
    if (at === -1) add.push(r); else sh.getRange(at + 2, 1, 1, 3).setNumberFormat('@').setValues([r.map(String)]);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setNumberFormat('@').setValues(add.map(function (r) { return r.map(String); }));
}
function _mdDirtyKey_(empId) { return 'mydash_dirty:' + empId; }
// 51_auth.js rpc 가 값을 바꾸는 호출 뒤에 부른다 — 그 직원의 미리 계산한 값을 다음 화면에서 다시 계산하게 표시만 한다(가벼움).
function _mdMarkDirty_(empId) {
  if (!empId) return;
  try { CacheService.getScriptCache().put(_mdDirtyKey_(empId), _mdNow_(), 21600); } catch (e) {}
}

function getMyDashboard(force, asEmpId) {
  var g = _requireStaff_();
  var me = g.employee, proxy = false;
  // 관리자는 직원 한 명을 골라 그 직원의 담당 회원 현황을 읽기 전용으로 볼 수 있다(2026-11-02)
  if (asEmpId) {
    if (!g.superAdmin) throw new Error('다른 직원의 대시보드는 관리자만 볼 수 있습니다.');
    var pe = _getEmployeeById_(asEmpId);
    if (!pe || pe._error || !pe.직원ID) throw new Error('직원을 찾을 수 없습니다: ' + asEmpId);
    me = pe; proxy = true;
  }
  if (!me) {
    return { v: MYDASH_VER_, 담당회원수: 0, 안내: '이 계정에는 담당 회원 정보가 없습니다.' };
  }
  var c = force ? null : safe_(function () { return _mdLoad_(me.직원ID); });
  var dirty = null; try { dirty = CacheService.getScriptCache().get(_mdDirtyKey_(me.직원ID)); } catch (e) {}
  var today = _mdNow_().slice(0, 10);
  if (c && c.자료 && !c._error && String(c.갱신).slice(0, 10) === today && !(dirty && dirty > c.갱신) && c.자료.v === MYDASH_VER_) {          // 예전 모양의 저장값은 다시 계산
    var d = c.자료; d.기준시각 = c.갱신; d.미리계산 = true;
    if (proxy) { d.대리보기 = true; d.보는직원명 = me.이름; }
    return d;
  }
  // 오늘 계산값이 있는데 그 뒤에 저장만 있었으면(dirty) 서류·진행 상자만 다시 계산하고 회원 활동 표는 오늘 계산값을 그대로 쓴다(2026-12-11 속도) —
  //   활동 표는 출근 파일·부서운영일지(다른 스프레드시트)·소그룹 참석을 모두 훑어 가장 오래 걸리고, 주 평균이라 저장 한 번으로 거의 바뀌지 않는다.
  //   담당 회원이 바뀌었으면 활동 표도 새로. 화면의 '다시 계산'(force)은 늘 전부 새로 계산한다.
  var keep = (!force && c && c.자료 && !c._error && String(c.갱신).slice(0, 10) === today && c.자료.v === MYDASH_VER_ && c.자료.활동)
    ? { 활동: c.자료.활동, 활동시각: c.자료.활동시각 || c.갱신 } : null;
  var fresh = _myDashCompute_(me, keep), at = _mdNow_();
  safe_(function () { _mdSave_([[me.직원ID, at, JSON.stringify(fresh)]]); });
  fresh.기준시각 = at; fresh.미리계산 = false;
  if (proxy) { fresh.대리보기 = true; fresh.보는직원명 = me.이름; }
  return fresh;
}

// 매일 새벽 — 담당 회원이 있는 직원 전원 것을 미리 계산한다.
function 동기화_내대시보드() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  var t0 = Date.now();
  var emps = {};
  _rows_(_memberSheet_()).forEach(function (r) { if (r['회원ID'] && r['담당자'] && _isActive_(r['이용상태'])) emps[String(r['담당자'])] = true; });
  var rows = [], at = _mdNow_(), n = 0, skip = 0;
  Object.keys(emps).forEach(function (id) {
    if (Date.now() - t0 > 300000) { skip++; return; }      // 5분 넘으면 멈춤(남은 직원은 첫 화면에서 계산)
    var me = safe_(function () { return _getEmployeeById_(id); });
    if (!me || me._error || !me.직원ID) return;
    var d = safe_(function () { return _myDashCompute_(me); });
    if (!d || d._error) return;
    rows.push([me.직원ID, at, JSON.stringify(d)]); n++;
  });
  _mdSave_(rows);
  Logger.log('내 대시보드 미리 계산 — 직원 ' + n + '명' + (skip ? '(시간이 모자라 ' + skip + '명 못 함)' : '') + ', ' + Math.round((Date.now() - t0) / 1000) + '초');
  var cat = safe_(동기화_회원구분);              // 회원 구분 판정도 같은 새벽 트리거에서(97_category.js)
  safe_(_arAfterNightly_);                        // 11~2월: 1분 뒤 애뉴얼 리포트 자동 만들기(72_annual_auto.js)
  return { ok: true, 직원수: n, 회원구분: cat };
}
function 시작_내대시보드자동계산() {
  _ownerOnly_(arguments[0]);
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '동기화_내대시보드') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('동기화_내대시보드').timeBased().everyDays(1).atHour(6).create();
  Logger.log('매일 새벽 6시대에 직원별 내 대시보드를 미리 계산하는 트리거를 만들었습니다(이전 ' + removed + '개 교체). 지금 한 번 계산합니다.');
  return 동기화_내대시보드();
}

// 담당 회원 기준 계산 — 화면·새벽 계산 공용(읽기만). 2026-11-28 새로 설계(사용자 요청):
//   위 상자 3개 = 문서함(화면이 결재함 요약·임시저장에서 직접 셈) · ISP 서류 수합 현황(회원 서류) · ISP 진행 현황(재사정·월별기록·중간·연말평가)
//   아래 '회원 활동' = 담당 회원마다 올해 주 평균 출근·일중심의일과·소그룹과 지금 다니는 취업장.
var MYDASH_VER_ = 4;
function _myDashCompute_(me, keep) {
  var now = new Date(), year = now.getFullYear(), today = _mdNow_().slice(0, 10);
  var caseload = _rowsCached_(_memberSheet_()).filter(function (r) {
    return r['회원ID'] && String(r['담당자']) === String(me.직원ID) && _isActive_(r['이용상태']);
  }).map(_memberView_);
  var out = { v: MYDASH_VER_, 연도: year, 담당회원수: caseload.length };
  if (!caseload.length) return out;
  var idSet = {}; caseload.forEach(function (m) { idSet[m.회원ID] = m; });
  var part = function (fn) { var r = safe_(fn); return r && !r._error ? r : null; };          // 한 부분을 못 읽어도 나머지는 보인다
  out.서류 = part(function () { return _mdDocs_(idSet, year); });
  out.진행 = part(function () { return _mdProgress_(idSet, year, now); });
  var ids = caseload.map(function (m) { return String(m.회원ID); }).sort().join(',');
  var keptIds = keep && keep.활동 && Array.isArray(keep.활동.rows) ? keep.활동.rows.map(function (r) { return String(r.회원ID); }).sort().join(',') : null;
  if (keptIds !== null && keptIds === ids) { out.활동 = keep.활동; out.활동시각 = keep.활동시각; _tm_('대시보드:활동 표는 오늘 계산값'); }
  else { out.활동 = part(function () { return _mdActivity_(caseload, year, today); }); out.활동시각 = _mdNow_(); }
  return out;
}
// 필수 서류 수합 — 상자에는 4가지만(2026-11-28 사용자 지정, 상자가 커지지 않게). 대상·수령 기준은 82_member_docs.js(이용 중 정원회원).
var _MD_DOC_ROWS_ = [['재등록신청서', '재등록 신청서'], ['개인정보동의서', '개인정보이용동의서'], ['가족협약서', '가족협약서'], ['의뢰서', '의뢰서']];
// 새벽 계산은 직원마다 같은 전체 계산을 되풀이해 5분 안에 다 못 끝냈다 — 한 번 실행 안에서는 연도별로 한 번만 계산한다(2026-12-27).
var _MD_MEMO_ = {};
function _mdMemo_(key, fn) { return _MD_MEMO_.hasOwnProperty(key) ? _MD_MEMO_[key] : (_MD_MEMO_[key] = fn()); }
function _mdDocs_(idSet, year) {
  var rows = _mdMemo_('docs:' + year, function () { return _mdocBuild_(year); }).filter(function (r) { return idSet[r.회원ID]; }), done = 0, all = 0;
  var list = _MD_DOC_ROWS_.map(function (t) {
    var d = 0, n = 0;
    rows.forEach(function (r) { var c = r.서류[t[0]]; if (!c || !c.해당) return; n++; if (c.수령일) d++; });
    done += d; all += n;
    return { 명: t[1], 실행: d, 목표: n };
  });
  return { 회원수: rows.length, 항목: list, 실행: done, 목표: all, 비율: all ? Math.round(done * 100 / all) : null };
}
// ISP 진행(83_progress.js 와 같은 기준 — 이용 중 정원회원). 네 가지를 늘 보여 주고, 아직 때가 안 된 것(시작)은 전체 % 에서 뺀다.
function _mdProgress_(idSet, year, now) {
  var ids = _rowsCached_(_memberSheet_()).filter(function (m) { return idSet[String(m['회원ID'])] && String(m['이용구분'] || '').trim() === '정원회원'; }).map(function (m) { return String(m['회원ID']); });
  var st = _mdMemo_('pg:' + year, function () { return _pgStatus_(year); }), exp = _pgExpected_(year, now), list = [], done = 0, all = 0;
  var add = function (명, d, t, due, from) { list.push({ 명: 명, 실행: d, 목표: t, 시작: due ? '' : from }); if (due) { done += d; all += t; } };
  var count = function (map) { return ids.filter(function (id) { return map[id] === '완료'; }).length; };
  var monthDone = ids.reduce(function (n, id) { var o = st.월별[id] || {}; return n + exp.월별.filter(function (m) { return o[m] === '완료'; }).length; }, 0);
  add('재사정', count(st.재사정), ids.length, exp.재사정, _PG_DUE_.재사정 + '월부터');
  add('월별기록', monthDone, ids.length * exp.월별.length, exp.월별.length > 0, (_PG_DUE_.월별시작 + 1) + '월부터');
  add('중간평가', count(st.중간평가), ids.length, exp.중간평가, _PG_DUE_.중간평가 + '월부터');
  add('연말평가', count(st.연말평가), ids.length, exp.연말평가, _PG_DUE_.연말평가 + '월부터');
  return { 회원수: ids.length, 항목: list, 실행: done, 목표: all, 비율: all ? Math.round(done * 100 / all) : null, 월별끝: exp.월별.length ? exp.월별[exp.월별.length - 1] : 0 };
}
// 회원 활동 — 올해(이용 시작이 더 늦으면 그날부터) 주 평균. 출근은 올린 출근 파일의 마지막 날까지, 일과·소그룹은 오늘까지.
function _mdWeeks_(start, end) { return Math.max(1, (Math.round((_mdUtc_(end) - _mdUtc_(start)) / 86400000) + 1) / 7); }
function _mdAvg_(count, start, end) { return Math.round(count / _mdWeeks_(start, end) * 10) / 10; }
function _mdActivity_(caseload, year, today) {
  var Y = String(year), jan1 = Y + '-01-01', att = _mdAttendance_(Y);
  var starts = {}; caseload.forEach(function (m) { starts[m.회원ID] = m.이용시작일 && m.이용시작일 > jan1 ? m.이용시작일 : jan1; });
  // 일중심의일과 — 부서운영일지에는 이름만 있어, 같은 이름의 회원이 둘 이상이면 세지 않는다('-')
  var names = {}; _rowsCached_(_memberSheet_()).forEach(function (m) { var n = String(m['이름'] || '').trim(); if (m['회원ID'] && n && _isActive_(m['이용상태'])) names[n] = (names[n] || 0) + 1; });
  var daily = safe_(function () { return _mdDailyRows_(Y); }); daily = Array.isArray(daily) ? daily : null;
  var dayN = {}; if (daily) { var byName = {}; caseload.forEach(function (m) { if (names[String(m.이름).trim()] === 1) byName[String(m.이름).trim()] = m.회원ID; }); daily.forEach(function (d) { var id = byName[d.name]; if (id && d.date >= starts[id] && d.date <= today) dayN[id] = (dayN[id] || 0) + 1; }); }
  // 소그룹 — 참석 기록(회원·세션)
  var sg = {}, sdate = {}; _rowsCached_(_sessionSheet_()).forEach(function (s) { sdate[String(s['세션ID'])] = _ymd_(s['일시']); });
  _rowsCached_(_partSheet_()).forEach(function (p) { var id = String(p['회원ID'] || ''); if (!starts[id]) return; var d = sdate[String(p['세션ID'])]; if (d && d >= starts[id] && d <= today) (sg[id] = sg[id] || {})[String(p['세션ID'])] = 1; });
  // 취업 — 지금 다니는 곳(재직·휴직)
  var jobs = {}; (safe_(function () { return _empRecsOf_(''); }) || []).forEach(function (r) {
    var id = String(r.회원ID || ''); if (!starts[id]) return;
    var s = _ymd_(r.입사일), e = _ymd_(r.퇴사일);
    if (!s || s > today || (e && e < today) || (!e && r.재직상태 === '퇴사')) return;
    var name = String(r.취업장명 || '취업장'); var list = jobs[id] = jobs[id] || []; if (list.indexOf(name) < 0) list.push(name);
  });
  var sum = { 출근: [0, 0], 일과: [0, 0], 소그룹: [0, 0] };
  var rows = caseload.map(function (m) {
    var id = m.회원ID, start = starts[id], row = { 회원ID: id, 이름: m.이름, 취업: (jobs[id] || []).join(', ') };
    var days = att.by[id];
    if (!att.last) row.출근 = null;
    else if (!days) row.출근 = '미연결';
    else if (start > att.last) row.출근 = null;
    else row.출근 = _mdAvg_(Object.keys(days).filter(function (d) { return d >= start && d <= att.last; }).length, start, att.last);
    row.일과 = !daily || names[String(m.이름).trim()] !== 1 || start > today ? null : _mdAvg_(dayN[id] || 0, start, today);
    row.소그룹 = start > today ? null : _mdAvg_(Object.keys(sg[id] || {}).length, start, today);
    ['출근', '일과', '소그룹'].forEach(function (k) { if (typeof row[k] === 'number') { sum[k][0] += row[k]; sum[k][1]++; } });
    return row;
  }).sort(function (a, b) { return String(a.이름).localeCompare(String(b.이름), 'ko'); });
  var avg = {}; Object.keys(sum).forEach(function (k) { avg[k] = sum[k][1] ? Math.round(sum[k][0] / sum[k][1] * 10) / 10 : null; });
  avg.취업 = rows.filter(function (r) { return r.취업; }).length;
  return { 출근기준: att.last, 오늘: today, 일과읽음: !!daily, rows: rows, 평균: avg };
}
// 부서운영일지 '데이터수합' 의 올해 줄 [{date, name}] — 한 줄 = 한 번 참여
function _mdDailyRows_(Y) {
  if (_MD_DAILY_ && _MD_DAILY_.Y === Y) return _MD_DAILY_.rows;
  var id = CONFIG.부서운영일지_SS_ID; if (!id) return null;          // 부서운영일지 연결이 없는 기관 — 호출부가 "일과 못 읽음"으로 처리
  var ss = _SS_CACHE_[id] || (_SS_CACHE_[id] = SpreadsheetApp.openById(id)), sh = ss.getSheetByName('데이터수합');
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h || '').trim(); }), iD = head.indexOf('날짜'), iN = head.indexOf('회원이름');
  if (iD < 0 || iN < 0) throw new Error('데이터수합 머리글을 찾지 못함');
  var rows = [];
  for (var i = 1; i < vals.length; i++) { var d = _ymd_(vals[i][iD]), n = String(vals[i][iN] || '').trim(); if (n && d.slice(0, 4) === Y) rows.push({ date: d, name: n }); }
  _MD_DAILY_ = { Y: Y, rows: rows };
  return rows;
}
var _MD_DAILY_ = null;

// ── 출근 파일 읽기 ──
var _MD_ATT_ = null;          // 실행 1회 캐시 — 새벽 계산이 직원마다 출근 시트를 다시 읽지 않게
function _mdAttendance_(year) {
  if (_MD_ATT_ && _MD_ATT_.year === year) return _MD_ATT_;
  var out = { year: year, by: {}, last: '', 연결못한: 0 };
  try {
    var rd = _attReadDays_();
    if (!rd.missing && rd.days.length) {
      var lk = _attLink_(rd.days, false);
      rd.days.forEach(function (d) {
        if (d.date.slice(0, 4) !== year) return;
        if (d.date > out.last) out.last = d.date;
        var id = lk.map[d.dev]; if (!id) return;
        (out.by[id] = out.by[id] || {})[d.date] = 1;
      });
      out.연결못한 = lk.unresolved.length;
    }
  } catch (e) {}
  return _MD_ATT_ = out;
}
function _mdUtc_(ymd) { var p = String(ymd).split('-'); return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
