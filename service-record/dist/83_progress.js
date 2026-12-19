// ============================================================================
// ISP 진행 현황 — 재사정·월별기록·중간평가·연말평가 (2026-11-24, 사용자 요청 — 관리자용)
//   · 대상 = 이용 중인 정원회원. 문서마다 올해 상태를 '완료 / 작성 중 / 미작성' 으로 본다.
//       완료 = 결재완료·완료 문서가 있음. 작성 중 = 그 밖의 문서(결재 중·반려·회수) 또는 임시저장만 있음. 미작성 = 아무것도 없음.
//   · 보는 사람(2026-11-28): 직원 = 담당 회원(회원별 표만, 거르기 없음) · 팀장 = 자기 팀 · 국장·원장·행정담당자·최고관리자 = 전 시설.
//   · '해야 할 것'(기대) 기준 — 아직 때가 안 된 문서를 '미작성'으로 세지 않기 위한 기준이며 아래 _PG_DUE_ 한 곳에서 바꾼다:
//       재사정 = 올해 내내 · 월별기록 = 2월 ~ 지난달(최대 11월, 7월은 중간평가라 없음) · 중간평가 = 7월부터 · 연말평가 = 12월부터. 지난 해를 보면 모두 해야 할 것으로 센다.
// ============================================================================

var _PG_DUE_ = { 재사정: 1, 월별시작: 2, 월별끝: 11, 중간평가: 7, 연말평가: 12 };
var _PG_DRAFT_KINDS_ = { 'isp:재사정': '재사정', 'isp:월별기록': '월별기록', 'isp:중간평가': '중간평가', 'isp:연말평가': '연말평가' };

function _pgIsDone_(st) { return /^(결재)?완료$/.test(String(st == null ? '' : st).trim()); }
function _pgBetter_(a, b) { var R = { '': 0, '작성중': 1, '완료': 2 }; return (R[b] || 0) > (R[a] || 0) ? b : a; }

// 해야 할 것(기대) — 연도·이번 달 기준
function _pgExpected_(year, now) {
  var cy = now.getFullYear(), cm = now.getMonth() + 1, d = _PG_DUE_;
  if (year > cy) return { 재사정: false, 월별: [], 중간평가: false, 연말평가: false };
  var past = year < cy, months = [];
  for (var m = d.월별시작; m <= d.월별끝; m++) if (m !== d.중간평가 && (past || m <= cm - 1)) months.push(m);          // 중간평가를 하는 달(7월)에는 월별기록이 없다
  return { 재사정: past || cm >= d.재사정, 월별: months, 중간평가: past || cm >= d.중간평가, 연말평가: past || cm >= d.연말평가 };
}

// 올해 문서 상태 → { 재사정:{id:상태}, 중간평가:{id:상태}, 연말평가:{id:상태}, 월별:{id:{월:상태}} }
function _pgStatus_(year) {
  var out = { 재사정: {}, 중간평가: {}, 연말평가: {}, 월별: {} };
  function put(kind, id, month, st) {
    if (kind === '월별기록') { var o = out.월별[id] = out.월별[id] || {}; o[month] = _pgBetter_(o[month] || '', st); }
    else out[kind][id] = _pgBetter_(out[kind][id] || '', st);
  }
  function yearOf(v) { return Number(String(_ymd_(v) || '').slice(0, 4)) || 0; }
  ['재사정', '월별기록', '중간평가', '연말평가'].forEach(function (code) {
    (safe_(function () { return _ispRows_(code, true); }) || []).forEach(function (r) {
      if (!r['일지ID']) return;
      var id = String(r['회원ID'] || '').trim(); if (!id) return;
      var st = _pgIsDone_(r['결재상태']) ? '완료' : '작성중';
      if (code === '월별기록') { var ym = _mrYmOfRow_(r); if (ym.m && (!ym.y || ym.y === year)) put(code, id, ym.m, st); return; }
      var y = code === '재사정' ? yearOf(r['재사정일']) : (Number(r['평가연도']) || yearOf(r['평가일']));
      if (y === year || !y) put(code, id, 0, st);
    });
  });
  // 임시저장 — 문서가 아직 없는 것도 '작성 중'으로 센다(이미 저장된 문서를 고치는 임시저장은 일지ID 가 있어 문서 쪽에서 센다)
  (safe_(function () { return _rows_(_draftSheet_()); }) || []).forEach(function (x) {
    var code = _PG_DRAFT_KINDS_[String(x['일지종류'])]; if (!code) return;
    var d = {}; try { d = JSON.parse(x['데이터JSON'] || '{}'); } catch (e) { return; }
    if (d.일지ID) return;
    var id = String(d.회원ID || '').trim(); if (!id) return;
    if (code === '월별기록') { var ym = _mrYmOfRow_({ 기록일: d.기록일, 기록월: d.기록월, 기록연도: d.기록연도 || String(_nowLike_(x['생성일시']) || '').slice(0, 4) }); if (ym.m && (!ym.y || ym.y === year)) put(code, id, ym.m, '작성중'); return; }
    var y = Number(d.평가연도) || yearOf(code === '재사정' ? d.재사정일 : d.평가일) || Number(String(_nowLike_(x['생성일시']) || '').slice(0, 4));
    if (y === year) put(code, id, 0, '작성중');
  });
  return out;
}

// 화면용 — 보는 사람의 범위 안 회원별 진행 상태. 묶어 세는 일(시설·팀·직원)은 화면이 한다.
function getProgressStatus(year) {
  var g = _requireStaff_(), lv = _mdocLevel_(g), scope = _mdocScope_(lv);          // 보는 범위는 서류 현황과 같다(82_member_docs.js)
  year = Number(year) || new Date().getFullYear();
  var me = g.employee || {}, myTeam = String(me.팀 || ''), emps = {};
  (safe_(_getEmployees_) || []).forEach(function (e) { emps[String(e.직원ID)] = e; });
  var st = _pgStatus_(year), exp = _pgExpected_(year, new Date()), rows = [], teams = {}, owners = {};
  _rows_(_memberSheet_()).forEach(function (m) {
    var id = String(m['회원ID'] || '').trim(); if (!id) return;
    if (!_isActive_(m['이용상태']) || String(m['이용구분'] || '').trim() !== '정원회원') return;
    var owner = emps[String(m['담당자'] || '')] || null, team = _mdocTeamOf_(m, owner);
    if (!_mdocSees_(scope, me, { 담당자ID: String(m['담당자'] || ''), 팀: team })) return;
    var mo = {}; for (var k = _PG_DUE_.월별시작; k <= _PG_DUE_.월별끝; k++) if (k !== _PG_DUE_.중간평가) mo[k] = (st.월별[id] || {})[k] || '';
    rows.push({ 회원ID: id, 이름: String(m['이름'] || ''), 담당자ID: String(m['담당자'] || ''), 담당자명: owner ? owner.이름 : '', 팀: team, 재사정: st.재사정[id] || '', 월별: mo, 중간평가: st.중간평가[id] || '', 연말평가: st.연말평가[id] || '' });
    if (team) teams[team] = 1; var oid = String(m['담당자'] || '') || '-'; owners[oid] = owner ? owner.이름 : '(담당자 없음)';
  });
  rows.sort(function (a, b) { return String(a.팀).localeCompare(String(b.팀), 'ko') || String(a.담당자명).localeCompare(String(b.담당자명), 'ko') || String(a.이름).localeCompare(String(b.이름), 'ko'); });
  return {
    year: year, 역할: lv, 보기범위: scope, 내팀: myTeam, 범위: scope === 'own' ? '내 담당 회원' : scope === 'team' ? myTeam + ' 팀' : '전 시설', 기대: exp,
    기준: { 재사정: '올해 내내', 월별기록: _PG_DUE_.월별시작 + '월 ~ 지난달(최대 ' + _PG_DUE_.월별끝 + '월, ' + _PG_DUE_.중간평가 + '월은 중간평가)', 중간평가: _PG_DUE_.중간평가 + '월부터', 연말평가: _PG_DUE_.연말평가 + '월부터' },
    팀목록: Object.keys(teams).sort(function (a, b) { return a.localeCompare(b, 'ko'); }), rows: rows
  };
}
