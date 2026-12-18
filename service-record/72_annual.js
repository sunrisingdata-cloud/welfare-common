// ============================================================================
// 회원 애뉴얼 리포트 — 한 해 데이터를 인포그래픽용으로 집계
//   목표 달성도 궤적(월별기록·연말평가) · 소그룹 참여 월별 · 일지 활동 ·
//   변동이력 타임라인 · 약물/증상 요약 · 나의 비전(재사정) · 욕구영역별 전년대비
// ============================================================================

function _yr_(v) { return String(_ymd_(v)).slice(0, 4); }
function _mo_(v) { return Number(String(_ymd_(v)).slice(5, 7)) || 0; }
function _avg_(arr) {
  arr = (arr || []).filter(function (v) { return v != null && !isNaN(v); });
  if (!arr.length) return null;
  return Math.round((arr.reduce(function (a, b) { return a + b; }, 0) / arr.length) * 10) / 10;
}

// 월별기록·연말평가 목표세트JSON 을 해당 연도만 모아 { 영역: {영역,목표,pts:{month:v}} } 로.
// getMemberAnnual 의 목표 궤적 계산과, 전년도 비교용 도메인 최근값 계산이 이 로직을 공유한다.
// 달성도는 0~10점이다. 10을 넘는 값(예: 70)은 달성률(%)이 0~10 환산 없이 들어온 것으로 보고 10으로 나눠 쓴다(2026-11-16 —
//   참고창 추이 그래프에 '70' 이 찍혀 눈금(0~10) 위로 튀어 나갔다). 원본 시트 값은 건드리지 않는다. 어느 기록인지 찾으려면 편집기 진단_달성도10초과.
function _score10_(v) { return v > 10 && v <= 100 ? Math.round(v) / 10 : v; }
function _yearGoalMap_(회원ID, year) {
  var Y = String(year);
  var mr = safe_(function () {
    return _ispRows_('월별기록', true).filter(function (r) {
      return r['일지ID'] && String(r['회원ID']) === String(회원ID) && String(r['기록연도']) === Y;
    });
  }) || [];
  var ye = safe_(function () {
    return _ispRows_('연말평가', true).filter(function (r) {
      return r['일지ID'] && String(r['회원ID']) === String(회원ID) && String(r['평가연도']) === Y;
    });
  }) || [];
  // 목표관리의 수정 이력(이전목표행ID)을 따라가 같은 목표를 하나로 묶고, 최종 상태(달성=완료/삭제)를 알아낸다.
  //   중간평가에서 '달성'·'삭제'한 목표는 월별기록 참고창의 추이 그래프에서 아래로 내려가 라벨이 붙는다.
  var prevOf = {}, nextOf = {}, rowOf = {};
  safe_(function () {
    _rowsCached_(_goalSheet_()).forEach(function (r) {
      var id = String(r['목표행ID'] || ''); if (!id) return;
      rowOf[id] = r;
      var p = String(r['이전목표행ID'] || ''); if (p) { prevOf[id] = p; nextOf[p] = id; }
    });
  });
  function rootOf(id) { var n = 0; while (prevOf[id] && n++ < 50) id = prevOf[id]; return id; }
  function finalOf(id) { var n = 0; while (nextOf[id] && n++ < 50) id = nextOf[id]; return id; }
  var gmap = {};
  function ingest(month, json) {
    var arr; try { arr = JSON.parse(json || '[]'); } catch (e) { return; }
    (arr || []).forEach(function (g, gi) {
      var gid = String(g.목표행ID || '');
      var key = (gid && rowOf[gid]) ? 'G:' + rootOf(gid) : String(g.순위 || g.목표 || '').trim();
      if (!key) return;
      if (!gmap[key]) gmap[key] = { 영역: g.순위 || '', 목표: g.목표 || '', 계획: '', pts: {}, 상태: '', ord: 99, ordM: -1 };
      if (gid && rowOf[gid]) {
        var st = String((rowOf[finalOf(gid)] || {})['상태'] || '');
        gmap[key].상태 = st === '완료' ? '달성' : st === '삭제' ? '삭제' : '';
      }
      if (g.목표) gmap[key].목표 = g.목표;
      if (g.계획) gmap[key].계획 = g.계획;
      if (month >= gmap[key].ordM) { gmap[key].ordM = month; gmap[key].ord = gi; }          // 가장 늦은 기록의 순서 = 목표 순위(2026-12-10 애뉴얼 리포트 표)
      var v = Number(g.달성도);
      if (g.달성도 !== '' && g.달성도 != null && !isNaN(v)) gmap[key].pts[month] = _score10_(v);
    });
  }
  // 기록월이 비어 있는 옛 이전 기록은 기록일의 달로(2026-11-02 — 비어 있으면 달 0 으로 잡혀 그래프에서 빠졌다)
  mr.forEach(function (r) { ingest(Number(r['기록월']) || Number(String(_ymd_(r['기록일']) || '').slice(5, 7)) || 0, r['목표세트JSON']); });
  ye.forEach(function (r) { ingest(12, r['목표세트JSON']); });
  // 중간평가 달성률(%)도 평가일의 달 점으로 이어진다(0~10 으로 환산해 저장된 달성도 사용)
  (safe_(function () {
    return _ispRows_('중간평가', true).filter(function (r) {
      return r['일지ID'] && String(r['회원ID']) === String(회원ID) && String(r['평가연도']) === Y;
    });
  }) || []).forEach(function (r) {
    var jp = {}; try { jp = JSON.parse(r['목표평가JSON'] || '{}'); } catch (e) {}
    ingest(_mo_(r['평가일']) || 7, JSON.stringify((jp.evals || []).map(function (e) {
      return { 목표행ID: e.목표행ID, 순위: e.순위, 목표: e.목표기존 || e.목표, 달성도: e.달성도 };
    })));
  });
  return gmap;
}
// gmap → { 영역: 최근값(도메인에 목표가 여럿이면 평균) }
function _domainLatestMap_(gmap) {
  var byDomain = {};
  Object.keys(gmap).forEach(function (k) {
    var g = gmap[k];
    var months = Object.keys(g.pts).map(Number).sort(function (a, b) { return a - b; });
    if (!months.length || !g.영역) return;
    (byDomain[g.영역] = byDomain[g.영역] || []).push(g.pts[months[months.length - 1]]);
  });
  var out = {};
  Object.keys(byDomain).forEach(function (d) { out[d] = _avg_(byDomain[d]); });
  return out;
}

// 일중심의일과(부서운영일지, 별도 앱스스크립트 프로젝트 work-orderd-day)는 '데이터수합'
// 탭에 직접 쓴다(회원ID 없이 회원이름으로만 저장 — 그쪽 시트 구조가 그렇다). 2026-09-28
// 정정: 이 앱 자신의 데이터_SS_ID(_ss_())와 같은 파일인 줄 알고 그리로 읽었었는데, 실제로는
// 그 앱이 SpreadsheetApp.getActiveSpreadsheet() 로 자기 자신이 묶인 완전히 다른 스프레드시트
// (CONFIG.부서운영일지_SS_ID)에 쓰고 있었다 — ERP_SS_ID 와 같은 이유로 _ss_() 를 안 쓰고
// SpreadsheetApp.openById() 로 직접 연다(_ss_() 는 무슨 키를 넘겨도 데이터_SS_ID 를 우선함).
// 시트가 없거나(연동 전) 형식이 다르면 조용히 빈 값을 준다.
var _DW_VALS_ = null;
function _dailyWorkSummary_(회원명, year) {
  var out = { months: {}, businessesByMonth: {}, total: 0 };
  if (!회원명) return out;
  var sh;
  try {
    var id = CONFIG.부서운영일지_SS_ID;
    var ss = _SS_CACHE_[id] || (_SS_CACHE_[id] = SpreadsheetApp.openById(id));
    sh = ss.getSheetByName('데이터수합');
  } catch (e) { return out; }
  if (!sh || sh.getLastRow() < 2) return out;
  var vals = _ROWS_ALWAYS_CACHE_ && _DW_VALS_ ? _DW_VALS_ : (_DW_VALS_ = sh.getDataRange().getValues());          // 일괄 만들기 때는 한 번만 읽는다
  var head = vals[0].map(function (h) { return String(h || '').trim(); });
  var iDate = head.indexOf('날짜'), iName = head.indexOf('회원이름'), iWork = head.indexOf('업무');
  if (iDate < 0 || iName < 0) return out;
  var Y = String(year);
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i];
    if (String(r[iName] || '').trim() !== 회원명) continue;
    var ymd = _ymd_(r[iDate]);
    if (String(ymd).slice(0, 4) !== Y) continue;
    var mo = Number(String(ymd).slice(5, 7)) || 0;
    if (!mo) continue;
    out.months[mo] = (out.months[mo] || 0) + 1;
    // 참고창에서 "이번 달 어떤 업무를 몇 번 했는지" 상위 10개를 보여주려고 달별로도 쌓는다.
    var 업무 = iWork >= 0 ? String(r[iWork] || '').trim() : '';
    if (업무) {
      out.businessesByMonth[mo] = out.businessesByMonth[mo] || {};
      out.businessesByMonth[mo][업무] = (out.businessesByMonth[mo][업무] || 0) + 1;
    }
    out.total++;
  }
  return out;
}

// 그 해의 약 변화(2026-11-28 애뉴얼 리포트) — 새로 시작·늘림·줄임·바꿈·다시 시작·중단을 날짜순으로. 지금 먹는 약 전체는 알리지 않는다.
//   '중단' = 종료일이 있는데 같은 약의 다음 줄이 그날~7일 안에 이어지지 않는 경우(증량·감량은 옛 줄을 끝내고 새 줄을 만든다).
//   초기면담에서 처음 적어 넣은 약(등록 기록)은 새로 시작한 것이 아니므로 뺀다.
function _medChanges_(meds, Y) {
  var NAME = { 신규: '새로 시작', 증량: '늘림', 감량: '줄임', 변경: '바꿈', 재개: '다시 시작', 중단: '중단' };
  var day = function (s) { return Date.parse(String(s) + 'T00:00:00Z') / 86400000; }, out = [], seen = {};
  function add(날짜, 변화, 약, 용량) { var k = [날짜, 변화, 약].join('|'); if (seen[k]) return; seen[k] = 1; out.push({ 날짜: 날짜, 변화: 변화, 약: String(약 || ''), 용량: String(용량 || '') }); }
  (meds || []).forEach(function (m) {
    var type = String(m.변경유형 || '').trim(), s = String(m.시작일 || ''), e = String(m.종료일 || '');
    if (type && type !== '중단' && s.slice(0, 4) === Y && !(type === '신규' && /초기면담|^IM/.test(String(m.등록경로 || '')))) {
      var prev = meds.filter(function (p) { return p !== m && p.약물명 === m.약물명 && p.종료일 && String(p.종료일) === s; })[0];
      add(s, NAME[type] || type, m.약물명, prev && prev.용량 && prev.용량 !== m.용량 ? prev.용량 + ' → ' + (m.용량 || '') : m.용량);
    }
    if (e && e.slice(0, 4) === Y) {
      var next = meds.some(function (n) { if (n === m || n.약물명 !== m.약물명 || String(n.변경유형 || '') === '중단') return false; var gap = day(n.시작일) - day(e); return gap >= 0 && gap <= 7; });
      if (!next) add(e, '중단', m.약물명, '');
    }
  });
  return out.sort(function (a, b) { return String(a.날짜).localeCompare(String(b.날짜)); });
}

function getMemberAnnualYears(회원ID) {
  _requireMemberAccess_(회원ID);
  var yrs = {};
  var now = new Date().getFullYear();
  yrs[now] = 1;
  safe_(function () {
    _memberJournals_(회원ID).forEach(function (j) { if (j.일자) yrs[_yr_(j.일자)] = 1; });
  });
  safe_(function () {
    (getMemberEvents(회원ID) || []).forEach(function (e) { if (e.날짜) yrs[_yr_(e.날짜)] = 1; });
  });
  return Object.keys(yrs).filter(function (y) { return /^\d{4}$/.test(y); })
    .map(Number).sort(function (a, b) { return b - a; });
}

// 월별기록·중간평가·재사정 오른쪽 참고창용 가벼운 요약(2026-11-02) — 애뉴얼 리포트 전체(getMemberAnnual)는 누를 때만 만들지만, 참고창의
//   '월별 목표 달성 추이 · 소그룹/일중심의일과/개별지원 참여 실적'은 회원을 고르면 바로 보여야 한다. 그 부분만 같은 방식으로 계산한다(모양은 getMemberAnnual 과 같다).
function getMemberRefSummary(회원ID, year) {
  _requireMemberAccess_(회원ID);
  year = Number(year) || new Date().getFullYear();
  var Y = String(year);
  var m = safe_(function () { return getMember(회원ID); });
  if (!m || m._error || !m.회원ID) return { _err: '회원을 찾을 수 없습니다: ' + 회원ID };
  var gmap = _yearGoalMap_(회원ID, year);
  var goals = Object.keys(gmap).map(function (k) {
    var g = gmap[k];
    var pts = Object.keys(g.pts).map(function (mo) { return { m: Number(mo), v: g.pts[mo] }; }).sort(function (a, b) { return a.m - b.m; });
    return { 영역: g.영역, 목표: g.목표, points: pts, 상태: g.상태 || '', 최근: pts.length ? pts[pts.length - 1].v : null, 처음: pts.length ? pts[0].v : null };
  }).filter(function (g) { return g.points.length; });
  var sg = safe_(function () {
    var part = _rows_(_sheet_('일지_SS_ID', '참여기록')).filter(function (p) { return String(p['회원ID']) === String(회원ID); });
    var byId = {}; _rows_(_sessionSheet_()).forEach(function (s) { byId[String(s['세션ID'])] = s; });
    var months = {}, programs = {}, programsByMonth = {}, total = 0;
    part.forEach(function (p) {
      var s = byId[String(p['세션ID'])];
      if (!s || !s['프로그램명'] || _yr_(s['일시']) !== Y) return;
      var mo = _mo_(s['일시']);
      months[mo] = (months[mo] || 0) + 1; programs[s['프로그램명']] = (programs[s['프로그램명']] || 0) + 1;
      programsByMonth[mo] = programsByMonth[mo] || {}; programsByMonth[mo][s['프로그램명']] = (programsByMonth[mo][s['프로그램명']] || 0) + 1; total++;
    });
    return { months: months, programs: programs, programsByMonth: programsByMonth, total: total };
  }) || { months: {}, programs: {}, programsByMonth: {}, total: 0 };
  var byIndTypeMonth = {};
  (safe_(function () { return _memberJournals_(회원ID, Object.keys(IND_TYPES)); }) || []).filter(function (j) { return _yr_(j.일자) === Y && IND_TYPES.hasOwnProperty(j.code); }).forEach(function (j) {
    var mo = _mo_(j.일자); byIndTypeMonth[mo] = byIndTypeMonth[mo] || {}; byIndTypeMonth[mo][j.종류] = (byIndTypeMonth[mo][j.종류] || 0) + 1;
  });
  return { year: year, goals: goals, 소그룹: sg, 일과: safe_(function () { return _dailyWorkSummary_(m.이름, year); }) || { months: {}, total: 0 }, 개별지원월별: byIndTypeMonth };
}

function getMemberAnnual(회원ID, year) {
  _requireMemberAccess_(회원ID);
  year = Number(year) || new Date().getFullYear();
  var Y = String(year);
  var m = safe_(function () { return getMember(회원ID); });
  if (!m || m._error || !m.회원ID) return { _err: '회원을 찾을 수 없습니다: ' + 회원ID };

  // ── 목표 달성도 궤적 (영역 기준으로 그룹핑, 월별기록 2~11 + 연말평가 12) ──
  var gmap = _yearGoalMap_(회원ID, year);
  var goals = Object.keys(gmap).map(function (k) {
    var g = gmap[k];
    var pts = Object.keys(g.pts).map(function (mo) { return { m: Number(mo), v: g.pts[mo] }; })
      .sort(function (a, b) { return a.m - b.m; });
    return {
      영역: g.영역, 목표: g.목표, 계획: g.계획 || '', ord: g.ord, points: pts, 상태: g.상태 || '',
      최근: pts.length ? pts[pts.length - 1].v : null,
      처음: pts.length ? pts[0].v : null
    };
  }).filter(function (g) { return g.points.length; }).sort(function (a, b) { return a.ord - b.ord; });

  // ── 소그룹 참여 월별 ──
  var sg = safe_(function () {
    var part = _rows_(_sheet_('일지_SS_ID', '참여기록')).filter(function (p) { return String(p['회원ID']) === String(회원ID); });
    var byId = {}; _rows_(_sessionSheet_()).forEach(function (s) { byId[String(s['세션ID'])] = s; });
    var months = {}, programs = {}, programsByMonth = {}, total = 0;
    part.forEach(function (p) {
      var s = byId[String(p['세션ID'])];
      if (!s || !s['프로그램명'] || _yr_(s['일시']) !== Y) return;
      var mo = _mo_(s['일시']);
      months[mo] = (months[mo] || 0) + 1;
      programs[s['프로그램명']] = (programs[s['프로그램명']] || 0) + 1;
      // 참고창의 "지난 한 달" 조회용 — 달별로도 프로그램명 breakdown을 따로 쌓는다.
      programsByMonth[mo] = programsByMonth[mo] || {};
      programsByMonth[mo][s['프로그램명']] = (programsByMonth[mo][s['프로그램명']] || 0) + 1;
      total++;
    });
    return { months: months, programs: programs, programsByMonth: programsByMonth, total: total };
  }) || { months: {}, programs: {}, programsByMonth: {}, total: 0 };

  // ── 일지 활동 (종류별, 올해) ──
  var journals = safe_(function () { return _memberJournals_(회원ID); }) || [];
  var jY = journals.filter(function (j) { return _yr_(j.일자) === Y; });
  var byType = {};
  jY.forEach(function (j) { byType[j.종류] = (byType[j.종류] || 0) + 1; });
  var 일지종류 = Object.keys(byType).map(function (k) { return { 명: k, count: byType[k] }; })
    .sort(function (a, b) { return b.count - a.count; });
  // 개별지원 실적(참고창용) — 일지종류엔 재사정·월별기록 등 ISP 자체도 섞여 있어서,
  // "참여 실적" 취지에 맞는 개별지원형(IND_TYPES: 가정방문·가족지원·위기개입·종결사후관리·취업장방문)만 따로.
  // 달별 조회("지난 한 달")를 위해 월별로도 쪼개서 같이 준다.
  var byIndType = {}, byIndTypeMonth = {};
  jY.filter(function (j) { return IND_TYPES.hasOwnProperty(j.code); })
    .forEach(function (j) {
      byIndType[j.종류] = (byIndType[j.종류] || 0) + 1;
      var mo = _mo_(j.일자);
      byIndTypeMonth[mo] = byIndTypeMonth[mo] || {};
      byIndTypeMonth[mo][j.종류] = (byIndTypeMonth[mo][j.종류] || 0) + 1;
    });
  var 개별지원 = Object.keys(byIndType).map(function (k) { return { 명: k, count: byIndType[k] }; })
    .sort(function (a, b) { return b.count - a.count; });

  // ── 변동이력 타임라인 (올해) ──
  var 전체이벤트 = safe_(function () { return getMemberEvents(회원ID); }) || [];
  var 타임라인 = 전체이벤트
    .filter(function (e) { return _yr_(e.날짜) === Y; })
    .map(function (e) {
      return { 날짜: _ymd_(e.날짜), month: _mo_(e.날짜), 사건유형: e.사건유형, 상세: e.상세 || '' };
    })
    .sort(function (a, b) { return String(a.날짜).localeCompare(String(b.날짜)); });
  var 위기개입비교 = {
    올해: 타임라인.filter(function (e) { return e.사건유형 === '위기개입'; }).length,
    작년: 전체이벤트.filter(function (e) { return _yr_(e.날짜) === String(year - 1) && e.사건유형 === '위기개입'; }).length
  };

  // ── 약물 / 증상 ──
  var meds = safe_(function () { return getMemberMeds(회원ID, false); }) || [];
  var medNow = meds.filter(function (x) { return !String(x.종료일).trim(); });
  var medChg = meds.filter(function (x) {
    return (_yr_(x.시작일) === Y && x.변경유형 && x.변경유형 !== '신규') || _yr_(x.종료일) === Y;
  }).length;
  var symList = (safe_(function () { return symptomFullList(회원ID); }) || [])
    .filter(function (x) { return _yr_(x.발생일자) === Y; })
    .sort(function (a, b) { return String(a.발생일자).localeCompare(String(b.발생일자)); });
  var symY = symList.length;

  // ── 취업 (해당 연도에 재직한 취업 건) ──
  var emp = safe_(function () { return getEmploymentRecords(회원ID); }) || [];
  var yStart = Y + '-01-01', yEnd = Y + '-12-31';
  var empY = emp.filter(function (x) {
    var 입 = String(x.입사일 || ''), 퇴 = String(x.퇴사일 || '');
    if (입 && 입 > yEnd) return false;
    if (퇴 && 퇴 < yStart) return false;
    return !!입;
  });
  var 취업개월 = 0;
  empY.forEach(function (x) {
    var s = (x.입사일 && x.입사일 > yStart) ? x.입사일 : yStart;
    var e = (x.퇴사일 && x.퇴사일 < yEnd) ? x.퇴사일 : yEnd;
    취업개월 += Math.max(1, (Number(e.slice(5, 7)) - Number(s.slice(5, 7))) + 1);
  });

  // ── 나의 비전 (최신 재사정의 삶의목표) ──
  var 비전 = safe_(function () {
    var r = _latestIspRow_('재사정', 회원ID, '재사정일');
    if (!r || !r['삶의목표']) return null;
    return { 삶의목표: r['삶의목표'], 강점: _reassessJoin_(r, ['활동과참여_강점', '정신건강_강점']), 재사정일: _ymd_(r['재사정일']) };
  }) || null;

  // ── 목표 평균 달성도 (전년 대비) ──
  var domPrev = _domainLatestMap_(_yearGoalMap_(회원ID, year - 1));
  var 목표평균 = { 올해: _avg_(goals.map(function (g) { return g.최근; })), 작년: _avg_(Object.keys(domPrev).map(function (k) { return domPrev[k]; })) };

  // ── 욕구영역별 달성도 (올해 vs 작년) — 둘 중 하나라도 값이 있는 영역만 ──
  var domCur = {}; goals.forEach(function (g) { if (g.영역) domCur[g.영역] = g.최근; });
  var 욕구영역 = 목표영역_LIST
    .map(function (d) { return { 영역: d, 올해: domCur[d] != null ? domCur[d] : 0, 작년: domPrev[d] != null ? domPrev[d] : 0 }; })
    .filter(function (d) { return d.올해 || d.작년; });
  if (욕구영역.length < 3) {
    욕구영역 = 목표영역_LIST.map(function (d) { return { 영역: d, 올해: domCur[d] != null ? domCur[d] : 0, 작년: domPrev[d] != null ? domPrev[d] : 0 }; });
  }

  // ── 주요 참여 활동 TOP3 ──
  var 참여top3 = Object.keys(sg.programs).map(function (k) { return { 명: k, n: sg.programs[k] }; })
    .sort(function (a, b) { return b.n - a.n; }).slice(0, 3);

  return {
    회원: {
      이름: m.이름, 회원ID: m.회원ID, 나이: _ageFrom_(m.생년월일), 이용구분: m.이용구분, 이용상태: m.이용상태,
      담당자명: safe_(function () { var e = m.담당자 ? _getEmployeeById_(m.담당자) : null; return e ? e.이름 : ''; })
    },
    year: year,
    years: getMemberAnnualYears(회원ID),
    hero: {
      일지수: jY.length, 소그룹참여: sg.total, 활성목표: goals.length,
      변동이벤트: 타임라인.length, 취업개월: 취업개월, 증상관찰: symY
    },
    비전: 비전,
    목표평균: 목표평균,
    욕구영역: 욕구영역,
    참여top3: 참여top3,
    위기개입비교: 위기개입비교,
    goals: goals,
    소그룹: sg,
    가족참석: safe_(function () { return _familyAttend_(회원ID, year); }) || { total: 0, list: [] },
    일과: safe_(function () { return _dailyWorkSummary_(m.이름, year); }) || { months: {}, total: 0 },
    일지종류: 일지종류,
    개별지원: 개별지원,
    개별지원월별: byIndTypeMonth,
    타임라인: 타임라인,
    약물: { 현재수: medNow.length, 올해변경: medChg, 현재목록: medNow.map(function (x) { return x.약물명; }), 변화: _medChanges_(meds, Y) },
    증상변화: symList.map(function (x) { return { 날짜: x.발생일자, 증상: String(x.증상 || ''), 내용: String(x.증상변화내용 || x.상세내용 || '') }; }),
    오늘월: year < new Date().getFullYear() ? 12 : new Date().getMonth() + 1,
    취업: empY.map(function (x) { return { 취업장명: x.취업장명, 고용유형: x.고용유형, 직무명: x.직무명, 입사일: x.입사일, 퇴사일: x.퇴사일, 재직상태: x.재직상태 }; }),
    health: safe_(function () { return _healthForReport_(회원ID, year); }),
    // 2026-12-10 새 구성(사용자 시안): 머리 정보·출석률·비전 도달 정도·회복 성과·ICF 영역 비교
    머리: { 연령대: _ageBand_(_ageFrom_(m.생년월일)), 성별: m.성별 || '', 소속팀: m.소속팀 || '' },
    출석률: safe_(function () { return _attendRate_(회원ID, year, m.이용시작일); }),
    도달정도: safe_(function () { var r = _yearIspRow_('연말평가', 회원ID, Y); return r ? String(r['도달정도'] || '') : ''; }) || '',
    회복: safe_(function () { return _recoveryRows_(회원ID, year); }) || [],
    icf: safe_(function () { return _icfYearPair_(회원ID, year); }) || null
  };
}


// ── 애뉴얼 리포트 새 구성(2026-12-10) 보조 함수 ──────────────────────────────────────────
function _ageBand_(a) { a = Number(a); return a > 0 ? (a < 20 ? '10대' : Math.floor(a / 10) * 10 + '대') : ''; }
// 그 해 평가 한 줄(가장 늦게 쓴 것) — 평가연도 기준
function _yearIspRow_(code, 회원ID, Y) {
  var rows = (_ispRows_(code, true) || []).filter(function (r) { return r['일지ID'] && String(r['회원ID']) === String(회원ID) && String(r['평가연도']) === String(Y); });
  rows.sort(function (a, b) { return String(b['평가일'] || b['생성일시']).localeCompare(String(a['평가일'] || a['생성일시'])); });
  return rows[0] || null;
}
// 연간 출석률(사용자 결정 2026-12-10: 출근일수 ÷ 평일 수). 분모 기간 = 그 해 출근 기록이 처음 있는 달(누구든)과 회원 이용 시작일 중 늦은 날
//   ~ 연말(올해는 오늘). 출근 기록이 아예 없으면 null(화면에 '-'). 공휴일은 빼지 않는다.
function _attendRate_(회원ID, year, 시작일) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(ATT_SUM_SHEET_);
  if (!sh || sh.getLastRow() < 2) return null;
  var Y = String(year), rows = _rows_(sh).filter(function (r) { return String(r['연월']).slice(0, 4) === Y; });
  if (!rows.length) return null;
  var first = rows.map(function (r) { return String(r['연월']).slice(0, 7); }).sort()[0];
  var days = rows.filter(function (r) { return String(r['회원ID']) === String(회원ID); }).reduce(function (a, r) { return a + (Number(r['출근일수']) || 0); }, 0);
  var s = first + '-01', st = String(_ymd_(시작일) || '');
  if (st > s) s = st;
  var today = _todayYmd_(), e = Y + '-12-31'; if (today < e) e = today;
  if (s > e) return null;
  var wd = 0, d = new Date(s + 'T00:00:00'), end = new Date(e + 'T00:00:00');
  for (; d <= end; d.setDate(d.getDate() + 1)) { var w = d.getDay(); if (w && w !== 6) wd++; }
  if (!wd) return null;
  return { 출근일수: days, 평일수: wd, 율: Math.min(100, Math.round(days / wd * 100)), 시작: s, 끝: e };
}
// 회복 성과(사용자 결정 2026-12-10): 욕구 영역마다 투입 = 그 영역으로 정한 소그룹 프로그램(프로그램 설정의 '욕구 영역'), 산출 = 그 해 참여 횟수,
//   성과 = 연말평가의 '회복 성과' 칸(영역별 한 줄, JSON). 목표영역_LIST 순서로 모두 돌려준다(빈 줄은 화면이 한 줄로 묶어 보여 준다).
function _recoveryInputs_(회원ID, year) {
  var Y = String(year), areaOf = {};
  _rows_(_sheet_('기초정보_SS_ID', '프로그램')).forEach(function (p) {
    var a = String(p['욕구영역'] || '').trim(); if (!a) return;
    if (p['프로그램코드']) areaOf['C:' + p['프로그램코드']] = a;
    if (p['프로그램명']) areaOf['N:' + String(p['프로그램명']).trim()] = a;
  });
  var byId = {}; _rows_(_sessionSheet_()).forEach(function (s) { byId[String(s['세션ID'])] = s; });
  var out = {};
  _rows_(_sheet_('일지_SS_ID', '참여기록')).forEach(function (p) {
    if (String(p['회원ID']) !== String(회원ID)) return;
    var s = byId[String(p['세션ID'])]; if (!s || _yr_(s['일시']) !== Y) return;
    var nm = String(s['프로그램명'] || '').trim(), a = areaOf['C:' + s['프로그램코드']] || areaOf['N:' + nm]; if (!a) return;
    var o = out[a] = out[a] || { 프로그램: {}, 횟수: 0 };
    o.프로그램[nm] = (o.프로그램[nm] || 0) + 1; o.횟수++;
  });
  return out;
}
function _recoveryNames_(o) { return o ? Object.keys(o.프로그램).sort(function (x, y) { return o.프로그램[y] - o.프로그램[x]; }).join(', ') : ''; }
function _recoveryRows_(회원ID, year) {
  var inp = _recoveryInputs_(회원ID, year), yr = safe_(function () { return _yearIspRow_('연말평가', 회원ID, String(year)); }), 성과 = {};
  try { 성과 = JSON.parse(String((yr && !yr._error && yr['회복성과']) || '{}')) || {}; } catch (e) { 성과 = {}; }
  return 목표영역_LIST.map(function (a) {
    var o = inp[a];
    return { 영역: a, 투입: _recoveryNames_(o), 산출: o ? o.횟수 : 0, 성과: String(성과[a] || '') };
  });
}
// 연말평가 작성 화면용 — 그 회원의 영역별 투입·산출(성과 칸 옆에 보여 준다)
function getMemberRecoveryInputs(회원ID, year) {
  _requireMemberAccess_(회원ID);
  var inp = _recoveryInputs_(회원ID, Number(year) || new Date().getFullYear());
  return 목표영역_LIST.map(function (a) { var o = inp[a]; return { 영역: a, 투입: _recoveryNames_(o), 산출: o ? o.횟수 : 0 }; });
}
// 연말평가 '회복 성과' 저장 값 정리 — 아는 영역만, 한 칸 200자까지(96_isp.js 저장에서 부른다)
function _recoveryClean_(v) {
  var o = {}; try { o = typeof v === 'string' ? JSON.parse(v || '{}') : (v || {}); } catch (e) { o = {}; }
  var out = {};
  목표영역_LIST.forEach(function (a) { var t = String((o && o[a]) || '').replace(/\s+/g, ' ').trim().slice(0, 200); if (t) out[a] = t; });
  return Object.keys(out).length ? JSON.stringify(out) : '';
}
// ICF 자기점검: 그 해 마지막 결과와 지난해 마지막 결과(정신기능·활동과참여 문항 번호 → 응답). 영역 묶음·평균은 화면(_ICF_AXES_CAP)이 한다.
function _icfYearPair_(회원ID, year) {
  var list = getMemberIcf(회원ID) || [];          // 작성일 내림차순, 확정된 합의가 있으면 그 응답
  function pick(y) {
    var r = list.filter(function (x) { return String(x.설문일 || '').slice(0, 4) === String(y); })[0]; if (!r) return null;
    var ans = {};
    (r.영역 || []).forEach(function (g) {
      if (g.영역 !== '정신기능' && g.영역 !== '활동과참여') return;
      (g.항목 || []).forEach(function (it) { var no = (String(it.문항 || '').match(/^(\d+)\./) || [])[1]; if (no) ans[('0' + no).slice(-2)] = Number(it.응답); });
    });
    return { 설문일: String(r.설문일 || '').slice(0, 10), 응답: ans };
  }
  var cur = pick(year), prev = pick(year - 1);
  return cur || prev ? { 올해: cur, 작년: prev } : null;
}

// 읽기 전용 — 달성도가 10을 넘게 저장된 월별기록·중간평가 목표를 찾아 로그로 보여 준다(원본을 고칠지 판단용).
function 진단_달성도10초과() {
  _ownerOnly_(arguments[0]);
  var hits = 0;
  [['월별기록', '목표세트JSON', '기록월'], ['중간평가', '목표평가JSON', '평가일']].forEach(function (t) {
    var rows = safe_(function () { return _ispRows_(t[0]); }) || [];
    rows.forEach(function (r) {
      if (!r['일지ID']) return;
      var arr = [];
      try { var j = JSON.parse(r[t[1]] || (t[0] === '중간평가' ? '{}' : '[]')); arr = Array.isArray(j) ? j : (j.evals || []); } catch (e) { return; }
      arr.forEach(function (g) {
        var v = Number(g.달성도);
        if (g.달성도 !== '' && g.달성도 != null && !isNaN(v) && v > 10) {
          hits++;
          Logger.log('%s · %s · %s · %s · 달성도 %s', t[0], r['회원ID'], r[t[2]], String(g.목표기존 || g.목표 || '').slice(0, 20), g.달성도);
        }
      });
    });
  });
  Logger.log('달성도가 10을 넘는 목표: ' + hits + '건');
}
