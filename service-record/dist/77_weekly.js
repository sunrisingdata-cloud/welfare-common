// ============================================================================
// 주간재활시설 운영 실적표 (2026-11-04) — 관리 메뉴. 소분류(중분류) 실적을 월별로 모아 대분류 실적으로 합친다.
//   · 기준표 = 기초정보 파일의 '주간실적기준' 시트(대분류·소분류·원천·집계·단위·비고). 처음 열 때 엑셀 '주간재활시설 운영 실적 표'의 기준표로 채운다.
//     원천(어디서 세는가)은 화면의 '기준표 설정'(최고관리자)에서 코드 수정 없이 고친다.
//       프로그램:이름1,이름2   소그룹 세션 — 프로그램명이 같은 세션
//       행사:키워드1,키워드2   '행사' 프로그램 세션 중 제목·라벨·주제에 키워드가 든 것
//       회의:전체 | 회의:기타   전체회의록·기타회의록
//       개별:가정방문          개별지원 일지 종류(가정방문·가족지원·위기개입·종결사후관리·취업장방문·주치의연락)
//       월별기록               ISP 월별기록
//       ISP:재사정             그 밖의 ISP 문서(초기면담·재사정·중간평가·연말평가) — 문서 날짜 기준
//       건강측정               건강측정(인바디) 기록 — 측정일 기준
//       변동이력:입원          회원변동이력의 사건유형
//       수기                   서비스기록에 기록이 없는 항목 — 화면에서 월별로 직접 입력('주간실적수기' 시트)
//   · 집계: 연인원(참석자 수의 합) / 건수(세션·일지 수) / 인원(그 달 중복 제외 사람 수). 단위 '%' 는 합치지 않고 평균을 낸다.
//   · 결재완료(완료)된 일지만 센다. 그 전 단계(작성·진행·반려)는 건수만 따로 알려 준다.
//   · 대분류 합계 = 그 대분류의 소분류를 모두 더한 값(엑셀의 합계 수식은 일부 행이 빠져 있었다).
// ============================================================================

var WK_CFG_SHEET_ = '주간실적기준';
var WK_MAN_SHEET_ = '주간실적수기';
var WK_CFG_HEAD_ = ['순서', '대분류', '소분류', '원천', '집계', '단위', '비고'];
var WK_MAN_HEAD_ = ['연도', '월', '대분류', '소분류', '값', '수정일시', '수정자'];
var WK_AGG_ = ['연인원', '건수', '인원'];
var WK_OK_ = { '결재완료': 1, '완료': 1 };

// [대분류, 소분류, 원천, 집계, 단위, 비고] — 엑셀 기준표 순서 그대로(…합계 줄은 자동 계산이라 뺐다)
var WK_SEED_ = [
  ['정신건강지원', '입원지원', '변동이력:입원', '건수', '', '회원변동이력의 입원 사건'],
  ['정신건강지원', '정신건강강좌', '프로그램:정신건강강좌', '연인원', '', ''],
  ['신체건강지원', '인바디', '건강측정', '건수', '', '건강측정 기록(측정일 기준)'],
  ['신체건강지원', '대사증후군워크숍', '프로그램:대사증후군워크숍', '연인원', '', ''],
  ['신체건강지원', '스포츠클럽', '프로그램:스포츠클럽', '연인원', '', ''],
  ['신체건강지원', '건강운동', '프로그램:건강운동', '연인원', '', ''],
  ['신체건강지원', '아쿠아워킹', '프로그램:아쿠아워킹', '연인원', '', ''],
  ['신체건강지원', '구강검진', '수기', '건수', '', ''],
  ['신체건강지원', '대사증후군검사', '수기', '건수', '', ''],
  ['여가문화활동', '문화예술동아리', '프로그램:문화예술', '연인원', '', ''],
  ['여가문화활동', '노래방', '프로그램:노래방', '연인원', '', ''],
  ['여가문화활동', '주말여가', '프로그램:주말여가', '연인원', '', ''],
  ['여가문화활동', '명절프로그램', '행사:명절', '연인원', '', '행사 일지의 제목에 "명절"이 든 것'],
  ['여가문화활동', '합창단', '프로그램:합창단', '연인원', '', ''],
  ['여가문화활동', '캠프', '행사:캠프', '연인원', '', '행사 일지의 제목에 "캠프"가 든 것'],
  ['여가문화활동', '부업내', '프로그램:부서업무내려놓는날', '연인원', '', '부서업무 내려놓는 날'],
  ['여가문화활동', '송년회', '행사:송년회', '연인원', '', ''],
  ['여가문화활동', '음악회', '행사:음악회', '연인원', '', ''],
  ['여가문화활동', '영성모임', '프로그램:영성모임', '연인원', '', ''],
  ['사회참여지원', '바자회', '행사:바자회', '연인원', '', ''],
  ['사회참여지원', '지역연대사업', '행사:지역연대', '연인원', '', ''],
  ['사회참여지원', '지역행사', '행사:지역행사', '연인원', '', ''],
  ['사회참여지원', '클럽하우스세미나', '행사:클럽하우스', '연인원', '', ''],
  ['사회참여지원', '인식개선행사', '행사:인식개선', '연인원', '', ''],
  ['사회참여지원', '복지관PG연계', '수기', '연인원', '', ''],
  ['사회참여지원', '동료지원양성교육연계', '수기', '연인원', '', ''],
  ['취업지원', '취업워크숍', '프로그램:취업워크숍', '연인원', '', ''],
  ['취업지원', '취업자조모임', '프로그램:취업회원자조모임', '연인원', '', ''],
  ['교육지원', '학업자조모임', '프로그램:학업회원자조모임', '연인원', '', ''],
  ['교육지원', '일본어회화', '프로그램:일본어회화', '연인원', '', ''],
  ['교육지원', '컴퓨터활용', '프로그램:컴퓨터활용', '연인원', '', ''],
  ['교육지원', '인권교육', '프로그램:의무교육', '연인원', '', '의무교육 프로그램'],
  ['교육지원', '스탠다드토론', '프로그램:스탠다드토론', '연인원', '', ''],
  ['당사자주도활동', '독립생활자조모임', '프로그램:독립생활회원자조모임', '연인원', '', ''],
  ['당사자주도활동', '당사자인권교육', '프로그램:당사자인권교육', '연인원', '', ''],
  ['당사자주도활동', '영어회화', '프로그램:영어회화', '연인원', '', ''],
  ['당사자주도활동', '전체회의', '회의:전체', '연인원', '', '전체회의록 참석 회원'],
  ['당사자주도활동', '오전부서회의진행', '수기', '건수', '', ''],
  ['당사자주도활동', '오후부서회의진행', '수기', '건수', '', ''],
  ['가족개별지원', '가족개별상담', '개별:가족지원', '건수', '', '가족지원 일지'],
  ['가족지원', '가족교육', '프로그램:가족모임', '연인원', '', '가족모임 프로그램'],
  ['가족지원', '가족자조모임', '프로그램:가족자조모임', '연인원', '', ''],
  ['주간참여 회복지원', '월별만남', '월별기록', '건수', '', 'ISP 월별기록'],
  ['주간참여 회복지원', '가정방문', '개별:가정방문', '건수', '', ''],
  ['주간참여 회복지원', '외래동행', '수기', '건수', '', ''],
  ['주간참여 회복지원', '건강도시락', '프로그램:건강도시락', '연인원', '', ''],
  ['취업참여 회복지원', '취업장방문', '개별:취업장방문', '건수', '', ''],
  ['취업참여 회복지원', '취업지원계획수립', '수기', '건수', '', ''],
  ['취업참여 회복지원', '적응기간지원', '수기', '건수', '', ''],
  ['취업인원', '취업회원%', '수기', '인원', '%', ''],
  ['지역사회 유지인원', '입원회원%', '수기', '인원', '%', '입원 확인 가능한 일지/서류 필요'],
  ['학업 유지인원', '고등교육회원', '수기', '인원', '', '월별기록지에 학업 관련 기록 필요'],
  ['지역사회 기여 인원', '외부강의', '수기', '인원', '', ''],
  ['지역사회 기여 인원', '외부자원봉사활동', '수기', '인원', '', ''],
  ['지역사회 참여 인원', '본관프로그램', '수기', '인원', '', ''],
  ['지역사회 참여 인원', '가사관리서비스', '프로그램:가사관리서비스', '인원', '', '가사관리서비스 프로그램에 참여한 사람 수'],
  ['지역사회 참여 인원', '자격증준비,학원', '수기', '인원', '', '']
];

function _wkCfgSheet_() {
  var sh = _ensureSheet_(_ss_('기초정보_SS_ID'), WK_CFG_SHEET_, WK_CFG_HEAD_);
  if (sh.getLastRow() < 2) {            // 처음 열 때만 엑셀 기준표로 채운다
    var vals = WK_SEED_.map(function (r, i) { return [i + 1].concat(r); });
    sh.getRange(2, 1, vals.length, WK_CFG_HEAD_.length).setNumberFormat('@').setValues(vals);
  }
  return sh;
}
function _wkManSheet_() { return _ensureSheet_(_ss_('기초정보_SS_ID'), WK_MAN_SHEET_, WK_MAN_HEAD_); }

function _wkConfig_() {
  var rows = _rows_(_wkCfgSheet_()).filter(function (r) { return String(r['소분류'] || '').trim(); });
  rows.sort(function (a, b) { return (Number(a['순서']) || 9999) - (Number(b['순서']) || 9999); });
  return rows.map(function (r) {
    var agg = String(r['집계'] || '').trim();
    return { 대분류: String(r['대분류'] || '').trim(), 소분류: String(r['소분류'] || '').trim(), 원천: String(r['원천'] || '').trim() || '수기',
      집계: WK_AGG_.indexOf(agg) >= 0 ? agg : '연인원', 단위: String(r['단위'] || '').trim(), 비고: String(r['비고'] || '').trim() };
  });
}

// '프로그램:가,나' → { kind: '프로그램', vals: ['가','나'] }
function _wkParseSource_(s) {
  s = String(s || '').trim();
  var i = s.indexOf(':'), kind = i < 0 ? s : s.slice(0, i).trim(), rest = i < 0 ? '' : s.slice(i + 1);
  return { kind: kind, vals: rest.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean) };
}

function _wkMember_(r) {
  var id = String(r['회원ID'] == null ? '' : r['회원ID']).trim(), name = String(r['회원명'] == null ? '' : r['회원명']).trim(), staff = String(r['직원ID'] == null ? '' : r['직원ID']).trim();
  if (id) return id;
  return name && !staff ? '#' + name : '';        // 이름만 적힌 수기 참석자는 이름으로, 직원 참석자는 뺀다
}
function _wkIsOk_(r) { return !!WK_OK_[String(r['결재상태'] == null ? '' : r['결재상태']).trim()]; }

function _wkIspCodes_() { return Object.keys(ISP_TYPES).filter(function (c) { return c !== '월별기록' && ISP_TYPES[c].작성주체 !== '회원'; }); }

// 원본을 한 번씩만 읽어 기록(record) 목록으로 만든다. record = { m: 1~12, mem: [사람키], prog?, text? }
function _wkLoad_(year) {
  var Y = String(year), S = { 세션: [], 회의: { 전체: [], 기타: [] }, 개별: {}, 월별기록: [], ISP: {}, 건강측정: [], 변동: [], 대기: { 세션: 0, 회의: 0, 개별: 0, 월별기록: 0, ISP: 0 } };
  var mon = function (ymd) { return ymd && ymd.slice(0, 4) === Y ? Number(ymd.slice(5, 7)) : 0; };

  // 참여기록 → 세션ID/회의ID 별 참석자
  var parts = {};
  safe_(function () { _rows_(_sheet_('일지_SS_ID', '참여기록')).forEach(function (r) { var k = _wkMember_(r); if (!k) return; var id = String(r['세션ID']); (parts[id] = parts[id] || []).push(k); }); });

  safe_(function () {
    _rows_(_sheet_('일지_SS_ID', '세션')).forEach(function (r) {
      var m = mon(_ymd_(r['일시'])); if (!m || !r['세션ID']) return;
      if (!_wkIsOk_(r)) { S.대기.세션++; return; }
      S.세션.push({ m: m, mem: parts[String(r['세션ID'])] || [], prog: String(r['프로그램명'] || '').trim(),
        text: [r['제목'], r['라벨'], r['주제']].join(' ') });
    });
  });
  ['전체', '기타'].forEach(function (kind) {
    safe_(function () {
      _rows_(_meetSheet_(kind)).forEach(function (r) {
        var m = mon(_ymd_(r['일시'])); if (!m || !r['회의ID']) return;
        if (!_wkIsOk_(r)) { S.대기.회의++; return; }
        S.회의[kind].push({ m: m, mem: parts[String(r['회의ID'])] || [] });
      });
    });
  });
  Object.keys(IND_TYPES).forEach(function (code) {
    var list = S.개별[code] = [];
    safe_(function () {
      _rows_(_indSheet_(code)).forEach(function (r) {
        if (code === '취업장방문' && String(r['월일지'] || '').toUpperCase() === 'Y') {          // 월 일지(2026-11-16) — 방문마다 한 건으로 센다
          if (!_wkIsOk_(r)) { S.대기.개별++; return; }
          _wvmVisitsOf_(r).forEach(function (v) { var mv = mon(v.방문일); if (mv) list.push({ m: mv, mem: [String(r['회원ID'] || '').trim() || '#' + String(r['일지ID'] || r._row)] }); });
          return;
        }
        var m = mon(_ymd_(r['일시'] || r['방문일'] || r['취업장방문일'] || r['종결일'])); if (!m) return;
        if (!_wkIsOk_(r)) { S.대기.개별++; return; }
        list.push({ m: m, mem: [String(r['회원ID'] || '').trim() || '#' + String(r['일지ID'] || r._row)] });
      });
    });
  });
  safe_(function () {
    _ispRows_('월별기록', true).forEach(function (r) {
      var d = _ymd_(r['기록일']); if (!d || d.slice(0, 4) !== Y) return;
      if (!_wkIsOk_(r)) { S.대기.월별기록++; return; }
      var m = Number(String(r['기록월'] || '').replace(/\D/g, '')) || Number(d.slice(5, 7));
      S.월별기록.push({ m: m, mem: [String(r['회원ID'] || '').trim() || '#' + r._row] });
    });
  });
  _wkIspCodes_().forEach(function (code) {
    var list = S.ISP[code] = [], key = ISP_TYPES[code].dateKey;
    safe_(function () {
      _ispRows_(code, true).forEach(function (r) {
        var m = mon(_ymd_(r[key])); if (!m || !r['일지ID']) return;
        if (!_wkIsOk_(r)) { S.대기.ISP++; return; }
        list.push({ m: m, mem: [String(r['회원ID'] || '').trim() || '#' + r._row] });
      });
    });
  });
  safe_(function () {
    var sh = _ss_('개별지원_SS_ID').getSheetByName('건강측정'); if (!sh) return;
    _rows_(sh).forEach(function (r) {
      var m = mon(_ymd_(r['측정일'])); if (!m) return;
      S.건강측정.push({ m: m, mem: [String(r['회원ID'] || '').trim() || '#' + r._row], 사건: '' });
    });
  });
  safe_(function () {
    var sh = _ss_('개별지원_SS_ID').getSheetByName('회원변동이력'); if (!sh) return;
    _rows_(sh).forEach(function (r) {
      var m = mon(_ymd_(r['날짜'])); if (!m) return;
      S.변동.push({ m: m, mem: [String(r['회원ID'] || '').trim() || '#' + r._row], 사건: String(r['사건유형'] || '').trim() });
    });
  });
  return S;
}

// 한 줄(소분류)의 원천에 맞는 기록들
function _wkRecordsFor_(src, S) {
  var P = _wkParseSource_(src);
  if (P.kind === '프로그램') return S.세션.filter(function (x) { return P.vals.indexOf(x.prog) >= 0; });
  if (P.kind === '행사') return S.세션.filter(function (x) { return x.prog === '행사' && P.vals.some(function (v) { return x.text.indexOf(v) >= 0; }); });
  if (P.kind === '회의') return S.회의[P.vals[0] === '기타' ? '기타' : '전체'] || [];
  if (P.kind === '개별') return S.개별[P.vals[0]] || [];
  if (P.kind === '월별기록') return S.월별기록;
  if (P.kind === 'ISP') return S.ISP[P.vals[0]] || [];
  if (P.kind === '건강측정') return S.건강측정;
  if (P.kind === '변동이력') return S.변동.filter(function (x) { return P.vals.indexOf(x.사건) >= 0; });
  return null;       // 수기 또는 알 수 없는 원천
}
function _wkAggregate_(recs, agg) {
  var out = [], i;
  for (i = 0; i < 12; i++) out.push({ n: 0, set: {} });
  recs.forEach(function (x) {
    var c = out[x.m - 1]; if (!c) return;
    c.n += agg === '건수' ? 1 : agg === '연인원' ? (x.mem.length || 0) : 0;
    x.mem.forEach(function (k) { c.set[k] = 1; });
  });
  return out.map(function (c) { return agg === '인원' ? Object.keys(c.set).length : c.n; });
}

// 배치 화면에서 끌어다 놓을 수 있는 항목 — 소그룹 프로그램 · 회의 · 개별지원 · ISP · 그 밖. 직원만 참석하는 프로그램은 뺀다.
function _wkCandidates_(S) {
  var names = [], seen = {}, staffOnly = {};
  safe_(function () {
    _rows_(_sheet_('기초정보_SS_ID', '프로그램')).forEach(function (r) {
      var n = String(r['프로그램명'] || '').trim(); if (!n) return;
      var who = String(r['참석대상'] || '').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (who.length === 1 && who[0] === '직원') { staffOnly[n] = 1; return; }
      if (String(r['활성']).toUpperCase() !== 'N' && !seen[n]) { seen[n] = 1; names.push(n); }
    });
  });
  S.세션.forEach(function (x) { if (x.prog && !seen[x.prog] && !staffOnly[x.prog]) { seen[x.prog] = 1; names.push(x.prog); } });          // 지금은 비활성이어도 올해 일지가 있으면
  names.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
  var out = [];
  var add = function (묶음, 이름, 원천, 집계) {
    var recs = _wkRecordsFor_(원천, S) || [];
    out.push({ 묶음: 묶음, 이름: 이름, 원천: 원천, 집계: 집계, 올해: recs.reduce(function (n, x) { return n + (집계 === '연인원' ? x.mem.length : 1); }, 0) });
  };
  names.forEach(function (n) { add('소그룹', n, '프로그램:' + n, '연인원'); });
  add('회의', '전체회의', '회의:전체', '연인원'); add('회의', '기타회의', '회의:기타', '연인원');
  Object.keys(IND_TYPES).forEach(function (c) { add('개별지원', c === '종결사후관리' ? '종결·사후관리' : c === '주치의연락' ? '주치의 연락' : c, '개별:' + c, '건수'); });
  add('ISP', '월별기록', '월별기록', '건수');
  _wkIspCodes_().forEach(function (c) { add('ISP', c, 'ISP:' + c, '건수'); });
  add('그 밖', '건강측정', '건강측정', '건수'); add('그 밖', '입원', '변동이력:입원', '건수');
  return out;
}

// 화면용: 한 해의 실적표
function getWeeklyReport(year) {
  _requireStaff_();
  year = Number(year) || new Date().getFullYear();
  var cfg = _wkConfig_(), S = _wkLoad_(year);
  var man = {};
  _rows_(_wkManSheet_()).forEach(function (r) {
    if (Number(r['연도']) !== year) return;
    var v = r['값']; if (v === '' || v == null) return;
    man[r['대분류'] + '|' + r['소분류'] + '|' + Number(r['월'])] = Number(v);
  });
  var rows = cfg.map(function (c) {
    var recs = _wkRecordsFor_(c.원천, S), months = [], manual = recs === null;
    if (manual) { for (var m = 1; m <= 12; m++) { var v = man[c.대분류 + '|' + c.소분류 + '|' + m]; months.push(v == null ? null : v); } }
    else {
      months = _wkAggregate_(recs, c.집계);
    }
    return { 대분류: c.대분류, 소분류: c.소분류, 원천: c.원천, 집계: c.집계, 단위: c.단위, 비고: c.비고, 수기: manual, 월: months };
  });
  return {
    연도: year, 행: rows, 최고관리자: isSuperAdmin(),
    항목: _wkCandidates_(S),
    결재전: S.대기, 계산시각: _nowStr_()
  };
}

// 수기 칸 저장 — 값을 비우면 지운다
function saveWeeklyManual(year, month, 대분류, 소분류, 값) {
  var g = _requireStaff_();
  year = Number(year); month = Number(month);
  if (!year || month < 1 || month > 12) return { success: false, message: '연도·월을 확인하세요.' };
  var c = _wkConfig_().filter(function (x) { return x.대분류 === 대분류 && x.소분류 === 소분류; })[0];
  if (!c || _wkRecordsFor_(c.원천, { 세션: [], 회의: {}, 개별: {}, 월별기록: [], ISP: {}, 건강측정: [], 변동: [] }) !== null) return { success: false, message: '직접 입력하는 항목이 아닙니다.' };
  var txt = String(값 == null ? '' : 값).trim(), num = txt === '' ? null : Number(txt.replace(/,/g, ''));
  if (txt !== '' && (!isFinite(num) || num < 0)) return { success: false, message: '숫자(0 이상)를 입력하세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _wkManSheet_(), rows = _rows_(sh), hit = rows.filter(function (r) { return Number(r['연도']) === year && Number(r['월']) === month && r['대분류'] === 대분류 && r['소분류'] === 소분류; })[0];
    var who = (g && g.employee && g.employee.이름) || (Session.getActiveUser().getEmail() || ''), hm = _headerMap_(sh);
    if (hit) {
      if (num === null) sh.deleteRow(hit._row);
      else { sh.getRange(hit._row, hm['값'] + 1).setValue(num); sh.getRange(hit._row, hm['수정일시'] + 1).setValue(_nowStr_()); sh.getRange(hit._row, hm['수정자'] + 1).setValue(who); }
    } else if (num !== null) {
      _append_(sh, { 연도: year, 월: month, 대분류: 대분류, 소분류: 소분류, 값: num, 수정일시: _nowStr_(), 수정자: who });
    }
    return { success: true, 값: num };
  } finally { lock.releaseLock(); }
}

// 기준표 설정 화면 — 최고관리자만 고친다
function getWeeklyConfig() {
  _requireStaff_();
  return { 행: _wkConfig_(), 집계: WK_AGG_, 최고관리자: isSuperAdmin() };
}
function saveWeeklyConfig(rows) {
  _requireSuperAdmin_();
  rows = (rows || []).map(function (r) {
    return { 대분류: String(r.대분류 || '').trim(), 소분류: String(r.소분류 || '').trim(), 원천: String(r.원천 || '').trim() || '수기',
      집계: WK_AGG_.indexOf(r.집계) >= 0 ? r.집계 : '연인원', 단위: String(r.단위 || '').trim(), 비고: String(r.비고 || '').trim() };
  }).filter(function (r) { return r.소분류; });
  if (!rows.length) return { success: false, message: '기준표가 비어 있습니다.' };
  var seen = {}, dup = '';
  rows.forEach(function (r) { var k = r.대분류 + '|' + r.소분류; if (seen[k]) dup = dup || k.replace('|', ' › '); seen[k] = 1; });
  if (dup) return { success: false, message: '같은 대분류에 같은 소분류가 두 번 있습니다: ' + dup };
  var bad = rows.filter(function (r) { var k = _wkParseSource_(r.원천).kind; return ['프로그램', '행사', '회의', '개별', '월별기록', 'ISP', '건강측정', '변동이력', '수기'].indexOf(k) < 0; })[0];
  if (bad) return { success: false, message: '원천을 읽을 수 없습니다: "' + bad.원천 + '" (프로그램:이름 · 행사:키워드 · 회의:전체 · 개별:종류 · 월별기록 · ISP:종류 · 건강측정 · 변동이력:사건 · 수기)' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    _wkMoveManual_(_wkConfig_(), rows);
    var sh = _wkCfgSheet_(), last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, WK_CFG_HEAD_.length).clearContent();
    var vals = rows.map(function (r, i) { return [i + 1, r.대분류, r.소분류, r.원천, r.집계, r.단위, r.비고]; });
    sh.getRange(2, 1, vals.length, WK_CFG_HEAD_.length).setNumberFormat('@').setValues(vals);
    return { success: true, 건수: vals.length };
  } finally { lock.releaseLock(); }
}
// 직접 입력 항목을 다른 분류로 옮기면 이미 입력한 월별 값도 따라 옮긴다(값의 열쇠가 '대분류+소분류'라서)
function _wkMoveManual_(before, after) {
  var key = function (r) { return r.대분류 + '|' + r.소분류; }, had = {}, has = {}, moves = {};
  before.forEach(function (r) { had[key(r)] = 1; }); after.forEach(function (r) { has[key(r)] = 1; });
  before.forEach(function (o) {
    if (has[key(o)] || _wkParseSource_(o.원천).kind !== '수기') return;
    var to = after.filter(function (n) { return n.소분류 === o.소분류 && !had[key(n)] && _wkParseSource_(n.원천).kind === '수기'; });
    if (to.length === 1) moves[key(o)] = to[0].대분류;
  });
  if (!Object.keys(moves).length) return 0;
  var sh = _wkManSheet_(), hm = _headerMap_(sh), n = 0;
  _rows_(sh).forEach(function (r) {
    var to = moves[r['대분류'] + '|' + r['소분류']];
    if (to) { sh.getRange(r._row, hm['대분류'] + 1).setValue(to); n++; }
  });
  return n;
}
