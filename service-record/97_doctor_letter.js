// ============================================================================
// 주치의연락 편지 — 데이터 계산 (2026-11-19, 사용자 확정 양식)
//   편지 한 통에 들어가는 숫자를 회원 한 명 기준으로 모은다. 화면(입력 화면 미리보기·보기 화면)이 이 값으로 편지를 그린다.
//   · 이용 시간 = 회원출근월별(76_attend.js getMemberAttendance), 일중심의일과·소그룹 상위 3 + 재사정 목표 달성도 = getMemberRefSummary(72_annual.js),
//     신체건강 = 건강측정(73_health.js _healthListOf_) — 올해(1월 1일~오늘) 기준. 위험군(직원이 손으로 쓴 판정)은 일부러 넣지 않는다(사용자 결정).
//   · 제출할 때 이 값을 '편지데이터JSON' 칸에 그대로 저장해 둔다 — 보낸 편지의 숫자가 나중에 바뀌지 않게(95_individual.js saveIndividual).
//   · **2027년 이후 작성분(DL_RICH_FROM_)만 인포그래픽 편지**, 2026년 작성분은 직원 글만 쓰는 간단한 편지(plain) — 사용자 결정(2026-11-19). 간단한 편지는 숫자를 모으지 않는다.
//   · AI 호출 없음. 편지의 요약 문장은 화면(index.html _dlSummary)이 정해진 문장 틀에 이 숫자를 채워 만든다.
// ============================================================================
function _dlNum_(v) { var t = String(v == null ? '' : v).replace(/,/g, '').trim(); if (t === '') return null; var n = Number(t); return isNaN(n) ? null : n; }
function _dlR1_(n) { return Math.round(n * 10) / 10; }
function _dlTop3_(map) {
  return Object.keys(map || {}).map(function (k) { return { 명: k, 횟수: map[k] }; })
    .sort(function (a, b) { return b.횟수 - a.횟수 || String(a.명).localeCompare(String(b.명), 'ko'); }).slice(0, 3);
}
// 서명 줄의 자격 표기 — 직원명부 자격증 칸에 정신건강사회복지사가 있으면 그것, 사회복지사가 있으면 그것, 아니면 직급.
function _dlTitleOf_(emp) {
  if (!emp) return '';
  var c = String(emp.자격증 || '');
  if (c.indexOf('정신건강사회복지') !== -1) return '정신건강사회복지사';
  if (c.indexOf('사회복지사') !== -1) return '사회복지사';
  return String(emp.직급 || '');
}
// 편지에서 회원을 부르는 법(2026-11-27, 사용자 요청): 동명이인 구분 글자(홍길동A·B)는 빼고, 편지 날짜에 만 50세 이상이면 ' 선생님', 아니면 '님'.
//   화면(index.html _dlName)도 같은 규칙. 앱의 목록·파일 이름에는 구분 글자가 그대로 남는다.
function _dlPlainName_(name) {
  var s = String(name == null ? '' : name).trim(), m = s.match(/^(.*[가-힣])\s*[\(（]?\s*[A-Za-zＡ-Ｚａ-ｚ]\s*[\)）]?$/);
  return m ? m[1].trim() : s;
}
function _dlAge_(birth, day) {
  var b = String(_ymd_(birth) || ''), d = String(_ymd_(day) || '') || _todayYmd_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  return Number(d.slice(0, 4)) - Number(b.slice(0, 4)) - (d.slice(5) < b.slice(5) ? 1 : 0);
}
function _dlHonor_(회원ID, 일시) {
  var m = _getMemberUnsafe_(회원ID) || {}, age = _dlAge_(m.생년월일, 일시);
  return age != null && age >= 50 ? ' 선생님' : '님';
}
var DL_RICH_FROM_ = 2027;          // 이 해부터 인포그래픽 편지, 그 전 해에 작성한 것은 간단한 편지
function _dlBuild_(회원ID, 작성자ID, 일시, 강제풍부) {          // 강제풍부 = 편집기 점검용(올해 데이터로 인포그래픽 숫자를 미리 본다)
  var cur = _todayYmd_(), at = _ymd_(일시) || cur, year = Number(at.slice(0, 4)), Y = String(year);
  var today = Y === cur.slice(0, 4) ? cur : Y + '-12-31';          // 올해 작성이면 오늘까지, 지난 해 일시면 그 해 말까지
  var m = _getMemberUnsafe_(회원ID) || {};
  var out = { 연도: year, 기준일: today, 회원ID: String(회원ID), 회원명: m.이름 || '', 회원호칭: _dlHonor_(회원ID, at), 주치의: String(m.주치의 || '').trim(), 병원: String(m.병원 || '').trim(), plain: !강제풍부 && year < DL_RICH_FROM_ };
  var emp0 = 작성자ID ? safe_(function () { return _getEmployeeById_(작성자ID); }) : null;
  out.작성자 = emp0 && !emp0._error ? { 이름: emp0.이름 || '', 호칭: _dlTitleOf_(emp0) } : { 이름: '', 호칭: '' };
  if (out.plain) return out;          // 간단한 편지 — 받는 분·서명 줄만 필요하다

  // 이용 시간
  var att = safe_(function () { return getMemberAttendance(회원ID); }) || {};
  var days = 0, stayDays = 0, stayMin = 0, firstMon = '', hrs = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  (att.목록 || []).forEach(function (r) {
    if (String(r.연월).slice(0, 4) !== Y) return;
    var mo = Number(String(r.연월).slice(5, 7)); if (!mo) return;
    days += r.출근일수 || 0; stayDays += r.체류일수 || 0; stayMin += r.총체류분 || 0;
    hrs[mo - 1] = _dlR1_((r.총체류분 || 0) / 60);
    if (!firstMon || r.연월 < firstMon) firstMon = String(r.연월).slice(0, 7);
  });
  if (days > 0) {
    var start = Y + '-01-01', ms = _ymd_(m.이용시작일);
    if (ms && ms.slice(0, 4) === Y && ms > start) start = ms;
    if (firstMon && firstMon + '-01' > start) start = firstMon + '-01';
    var weeks = Math.max(1, (new Date(today + 'T00:00:00').getTime() - new Date(start + 'T00:00:00').getTime()) / (7 * 86400000));
    out.이용 = { 기간시작: start, 기간끝: today, 출근일수: days, 주평균일: _dlR1_(days / weeks), 하루평균분: stayDays ? Math.round(stayMin / stayDays) : null, 누적시간: Math.round(stayMin / 60), 월별시간: hrs };
  } else out.이용 = null;

  // 일중심의일과·소그룹 상위 3, 재사정 목표 달성도
  var ref = safe_(function () { return getMemberRefSummary(회원ID, year); }) || {};
  var biz = {}, bm = (ref.일과 && ref.일과.businessesByMonth) || {};
  Object.keys(bm).forEach(function (mo) { Object.keys(bm[mo]).forEach(function (k) { biz[k] = (biz[k] || 0) + bm[mo][k]; }); });
  out.일과 = _dlTop3_(biz);
  out.소그룹 = _dlTop3_((ref.소그룹 && ref.소그룹.programs) || {});
  var gl = (ref.goals || []).filter(function (g) { return g.최근 != null && String(g.상태 || '') !== '삭제'; }).slice(0, 5).map(function (g) {
    return { 목표: String(g.목표 || ''), 달성률: Math.max(0, Math.min(100, Math.round(Number(g.최근) * 10))) };
  });
  out.목표 = gl.length ? { 평균: Math.round(gl.reduce(function (a, g) { return a + g.달성률; }, 0) / gl.length), 목록: gl } : null;

  // 신체건강(인바디·혈압·혈액) — 올해 측정, 오래된 것부터
  var rows = (safe_(function () { return _healthListOf_(회원ID); }) || []).filter(function (r) { return String(r.측정일 || '').slice(0, 4) === Y; }).reverse();
  var body = [['체중', 'kg'], ['BMI', ''], ['체지방률', '%'], ['골격근량', 'kg']], metrics = [], used = {};
  body.forEach(function (b) {
    var s = []; rows.forEach(function (r) { var v = _dlNum_(r[b[0]]); if (v != null) { s.push(v); used[r.측정ID] = r.측정일; } });
    if (s.length) metrics.push({ 명: b[0], 단위: b[1], 첫값: s[0], 최근값: s[s.length - 1], 차이: _dlR1_(s[s.length - 1] - s[0]), 값들: s });
  });
  var dates = Object.keys(used).map(function (k) { return used[k]; }).sort();
  if (metrics.length) {
    var h = { 측정횟수: dates.length, 첫측정일: dates[0], 최근측정일: dates[dates.length - 1], 체성분: metrics, 혈압: null, 혈액: null };
    for (var i = rows.length - 1; i >= 0 && !h.혈압; i--) { var sy = _dlNum_(rows[i]['수축기혈압']), di = _dlNum_(rows[i]['이완기혈압']); if (sy != null && di != null) h.혈압 = { 일: rows[i].측정일, 수축: sy, 이완: di, 맥박: _dlNum_(rows[i]['맥박']) }; }
    var blood = [['공복혈당', 'mg/dL'], ['당화혈색소', '%'], ['총콜레스테롤', 'mg/dL'], ['LDL', 'mg/dL'], ['HDL', 'mg/dL'], ['중성지방', 'mg/dL'], ['AST', 'U/L'], ['ALT', 'U/L'], ['크레아티닌', 'mg/dL'], ['eGFR', '']];
    for (var j = rows.length - 1; j >= 0 && !h.혈액; j--) {
      var items = []; blood.forEach(function (b) { var v = _dlNum_(rows[j][b[0]]); if (v != null) items.push({ 명: b[0], 값: v, 단위: b[1] }); });
      if (items.length) h.혈액 = { 일: rows[j].측정일, 항목: items };
    }
    out.건강 = h;
  } else out.건강 = null;

  return out;
}
function getDoctorLetterData(회원ID, 작성자직원ID, 일시) {
  _requireStaff_(); _requireMemberAccess_(회원ID);
  return _dlBuild_(회원ID, 작성자직원ID, 일시);
}
// 편집기 점검(읽기 전용) — 회원ID 를 넣으면 편지 숫자를 요약해서 보여 준다(이름은 찍지 않음).
function 점검_주치의편지데이터(회원ID) {
  _ownerOnly_(arguments[0]);
  var d = _dlBuild_(회원ID, '', '', true), L = [];
  L.push('회원ID ' + d.회원ID + ' · 기준일 ' + d.기준일 + ' · 주치의 칸 ' + (d.주치의 ? '있음' : '비어 있음'));
  L.push('이용: ' + (d.이용 ? '출근 ' + d.이용.출근일수 + '일 · 주 평균 ' + d.이용.주평균일 + '일 · 하루 평균 ' + d.이용.하루평균분 + '분 · 누적 ' + d.이용.누적시간 + '시간' : '출근 기록 없음(근태기기ID 연결·회원출근월별 확인)'));
  L.push('일중심의일과 상위: ' + (d.일과.map(function (x) { return x.명 + ' ' + x.횟수; }).join(' / ') || '없음'));
  L.push('소그룹 상위: ' + (d.소그룹.map(function (x) { return x.명 + ' ' + x.횟수; }).join(' / ') || '없음'));
  L.push('목표 달성: ' + (d.목표 ? '평균 ' + d.목표.평균 + '% (' + d.목표.목록.length + '개)' : '없음'));
  L.push('건강: ' + (d.건강 ? '측정 ' + d.건강.측정횟수 + '회 · 혈압 ' + (d.건강.혈압 ? '있음' : '없음') + ' · 혈액 ' + (d.건강.혈액 ? d.건강.혈액.항목.length + '항목' : '없음') : '올해 인바디 측정 없음'));
  var t = L.join('\n'); Logger.log(t); return t;
}

// 이미 만들어 둔 주치의 연락 PDF 중 부르는 법이 달라지는 것(구분 글자 · 50세 이상)만 새로 만든다. 이름은 찍지 않는다(문서번호·회원ID).
function _dlRename_(commit) {
  _requireSuperAdmin_();
  var props = PropertiesService.getScriptProperties(), done = {}; String(props.getProperty('DL_NAME_DONE') || '').split(',').forEach(function (x) { if (x) done[x] = 1; });
  var list = _rows_(_indSheet_('주치의연락')).filter(function (r) {
    if (!r['일지ID'] || !String(r['PDF_URL'] || '') || done[r['일지ID']]) return false;
    var name = String(r['회원명'] || '');
    return _dlPlainName_(name) !== name.trim() || _dlHonor_(r['회원ID'], r['일시']) !== '님';
  });
  var out = ['■ 주치의 연락 PDF 호칭 — ' + (commit ? '다시 만들기' : '점검(아무것도 바꾸지 않음)'), '새로 만들 PDF ' + list.length + '건' + (list.length ? ': ' + list.map(function (r) { return r['일지ID'] + '(' + r['회원ID'] + ')'; }).join(', ') : '')];
  if (commit) {
    var t0 = Date.now(), ok = 0, left = 0;
    list.forEach(function (r) {
      if (Date.now() - t0 > 270000) { left++; return; }
      try { var res = renderPdfForRef_(_indRef_('주치의연락', r['일지ID'])); if (res && res.url) { ok++; done[r['일지ID']] = 1; } else out.push('  ✗ ' + r['일지ID'] + ' ' + ((res && res.reason) || '만들지 못함')); }
      catch (e) { out.push('  ✗ ' + r['일지ID'] + ' ' + e.message); }
    });
    props.setProperty('DL_NAME_DONE', Object.keys(done).join(','));
    out.push('새로 만든 것 ' + ok + '건' + (left ? ' · 시간이 모자라 ' + left + '건 남음 — 같은 함수를 한 번 더 실행하세요.' : ''));
  }
  var text = out.join('\n'); Logger.log(text); return text;
}
function 점검_주치의PDF호칭() { return _dlRename_(false); }
function 실행_주치의PDF호칭() { return _dlRename_(true); }
