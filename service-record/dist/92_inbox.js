// ============================================================================
// 결재함 — 내 결재 대기 / 내가 상신한 문서 (전 일지종류 통합)
//   각 일지 시트의 결재JSON 을 훑어서 상태별로 모은다.
//   (실데이터가 수천 건이 되면 인덱스 시트로 최적화 필요. 지금은 전수 스캔)
// ============================================================================

var _APPROVABLE_ = [
  { ssKey: '일지_SS_ID', sheet: '세션', keyCol: '세션ID', code: '소그룹세션', 날짜: '일시' },
  { ssKey: '일지_SS_ID', sheet: '전체회의록', keyCol: '회의ID', code: '전체회의록', 날짜: '일시' },
  { ssKey: '일지_SS_ID', sheet: '기타회의록', keyCol: '회의ID', code: '기타회의록', 날짜: '일시' },
  { ssKey: '개별지원_SS_ID', sheet: '가정방문', keyCol: '일지ID', code: '가정방문', 날짜: '일시' },
  { ssKey: '개별지원_SS_ID', sheet: '가족지원', keyCol: '일지ID', code: '가족지원', 날짜: '일시' },
  { ssKey: '개별지원_SS_ID', sheet: '위기개입', keyCol: '일지ID', code: '위기개입', 날짜: '일시' },
  { ssKey: '개별지원_SS_ID', sheet: '종결사후관리', keyCol: '일지ID', code: '종결사후관리', 날짜: '종결일' },
  { ssKey: '개별지원_SS_ID', sheet: '취업장방문', keyCol: '일지ID', code: '취업장방문', 날짜: ['방문일', '취업장방문일', '년월'] },          // 월 일지는 마지막 방문일(없으면 년월) — 예전엔 없는 칸('취업장방문일')을 봐서 일자가 '-' 였다(2026-11-24)
  { ssKey: '개별지원_SS_ID', sheet: '초기면담', keyCol: '일지ID', code: '초기면담', 날짜: '면담일' },
  { ssKey: '개별지원_SS_ID', sheet: '재사정', keyCol: '일지ID', code: '재사정', 날짜: '재사정일' },
  { ssKey: '개별지원_SS_ID', sheet: '월별기록', keyCol: '일지ID', code: '월별기록', 날짜: '기록일' },
  { ssKey: '개별지원_SS_ID', sheet: '중간평가', keyCol: '일지ID', code: '중간평가', 날짜: '평가일' },
  { ssKey: '일지_SS_ID', sheet: '계획평가서', keyCol: '문서ID', code: 'PE', 날짜: ['완료일시', '생성일시'] }          // 사업 계획서·평가서(87_plan_eval.js) — 계획서·평가서는 같은 시트라 code 하나, 구분은 _apKindName_ 이 사업명 + 구분으로 보인다(2026-12-03)
];

// 결재함 '종류' 칸에 보일 이름(2026-11-23 사용자 요청) — 소그룹 세션은 '소그룹모임' 하나로 뭉치지 않고 프로그램 이름(예: 취업회원자조모임, 노래방)으로 보여 준다.
//   프로그램명이 비어 있으면 종류 이름 그대로. 다른 일지는 종류 이름 그대로(code).
// 결재함 '일자' — 종류마다 날짜 칸(여러 개면 앞에서부터 값이 있는 것). 'YYYY-MM' 처럼 날짜가 아닌 값은 그대로.
function _apDate_(e, r) {
  var ks = Array.isArray(e.날짜) ? e.날짜 : [e.날짜];
  for (var i = 0; i < ks.length; i++) { var v = r[ks[i]]; if (v !== '' && v != null) { var d = _ymd_(v); return d || String(v); } }
  return '';
}
function _apKindName_(e, r) {
  if (e.code === '소그룹세션') { var pn = String(r['프로그램명'] || '').trim(); if (pn) return pn; }
  if (e.code === 'PE') return (String(r['사업명'] || '').trim() + ' ' + String(r['구분'] || '').trim()).trim() || e.code;          // 사업 계획서·평가서 — 예: '청년자조모임 계획서'
  return e.code;
}

// 결재함 '회원' 칸 — 일지에 회원명 칸이 있으면 그것, 없으면 비운다.
function _apMember_(e, r) { return String(r['회원명'] || '').trim(); }

// opts(2026-12-01, 문서함 완료 탭 검색용 — 주지 않으면 예전과 똑같이 동작한다):
//   registry       훑을 일지 목록(기본 _APPROVABLE_)
//   includeNoJson  결재JSON 이 비어 있어도 결재상태가 '완료'면 포함 — 결재 없는 일지(월별기록·중간평가·연말평가·주치의연락·온라인/오프라인상담 등)는
//                  저장할 때 결재JSON 을 비워 두고 결재상태만 '완료'로 적기 때문이다. 이때 작성자는 시트의 작성자·작성자명 칸에서 가져온다.
// 일지 행 하나의 결재 정보(결재JSON, includeNoJson 이면 결재 없는 완료 일지의 가짜 완료 결재선) — 훑기와 '완료문서요약'이 같이 쓴다.
function _apRowJ_(r, includeNoJson) {
  var j = null;
  if (r['결재JSON']) { try { j = JSON.parse(r['결재JSON']); } catch (x) { j = null; } }
  if ((!j || !j.line) && includeNoJson && String(r['결재상태'] || '').trim() === '완료') {
    j = { state: '완료', cursor: 1, updatedAt: String(r['생성일시'] || ''), line: [{ empId: String(r['작성자'] || ''), name: String(r['작성자명'] || '') }] };
  }
  return j;
}
function _scanApprovals_(fn, opts) {
  opts = opts || {};
  var reg = opts.registry || _APPROVABLE_;
  var out = [];
  reg.forEach(function (e) {
    var sh;
    try { sh = _ss_(e.ssKey).getSheetByName(e.sheet); } catch (err) { return; }
    if (!sh || sh.getLastRow() < 2) return;
    var rowsAll = e.ssKey === '개별지원_SS_ID' && _ispHasSig_(e.code) ? _rowsSkip_(sh, _ISP_HEAVY_) : _rows_(sh);          // 서명 그림 칸은 결재함에 필요 없고 읽는 시간의 대부분이었다
    _tm_('결재함스캔:' + e.sheet + '(' + rowsAll.length + '줄)');
    rowsAll.forEach(function (r) {
      if (!r[e.keyCol]) return;
      var j = _apRowJ_(r, opts.includeNoJson);
      if (!j || !j.line) return;
      var item = fn(e, r, j);
      if (item) out.push(item);
    });
  });
  return out;
}

// 문서함 완료 탭이 훑을 '모든 일지' 목록(2026-12-01, 사용자: 소그룹모임만이 아니라 모든 일지에 적용). 결재 목록(_APPROVABLE_)에 없는 종류를
//   일지 정의표(IND_TYPES·ISP_TYPES — 다른 파일에 있어서 불러 쓸 때 만든다)에서 자동으로 보탠다 → 새 일지 종류가 생겨도 빠지지 않는다.
//   날짜 칸 = 종류의 dateKey, 없으면 첫 날짜 입력 칸, 그것도 없으면 생성일시.
var _APPROVABLE_ALL_ = null;
function _approvableAll_() {
  if (_APPROVABLE_ALL_) return _APPROVABLE_ALL_;
  var have = {}, out = _APPROVABLE_.slice();
  _APPROVABLE_.forEach(function (e) { have[e.code] = true; });
  [typeof IND_TYPES !== 'undefined' ? IND_TYPES : null, typeof ISP_TYPES !== 'undefined' ? ISP_TYPES : null].forEach(function (T) {
    if (!T) return;
    Object.keys(T).forEach(function (code) {
      var t = T[code];
      if (!t || !t.sheet || have[code]) return;
      var dk = t.dateKey;
      if (!dk) (t.fields || []).some(function (f) { if (f && f.t === 'date') { dk = f.k; return true; } return false; });
      have[code] = true;
      out.push({ ssKey: '개별지원_SS_ID', sheet: t.sheet, keyCol: '일지ID', code: code, 날짜: dk || '생성일시' });
    });
  });
  return (_APPROVABLE_ALL_ = out);
}

// 나에게 결재 대기 중인 문서
function getApprovalInbox() {
  // 항상 서버 세션에서 판정 — 인자로 넘어온 empId 는 (과거 방식) 신뢰하지 않는다.
  var empId = (safe_(whoAmI).employee || {}).직원ID;
  if (!empId) return [];
  return _scanApprovals_(function (e, r, j) {
    if (j.state !== '진행' && j.state !== '상신') return null;
    var cur = j.line[j.cursor];
    if (!cur || String(cur.empId) !== String(empId)) return null;
    var prev = j.line[j.cursor - 1] || {};
    return {
      code: e.code, 종류명: _apKindName_(e, r), sheet: e.sheet, id: r[e.keyCol], 라벨: r['라벨'] || r[e.keyCol],
      회원명: _apMember_(e, r), 작성자명: (j.line[0] || {}).name || r['작성자명'] || '',
      단계: cur.직급명 || cur.직급코드 || '', 대기시작: prev.at || j.updatedAt || '', 일자: _apDate_(e, r)
    };
  }).sort(function (a, b) { return String(a.대기시작).localeCompare(String(b.대기시작)); });
}

// 내가 상신한 문서 (진행 상태 확인용). limit 기본 50
function getMySubmitted(limit) {
  var empId = (safe_(whoAmI).employee || {}).직원ID;
  if (!empId) return [];
  limit = limit || 50;
  var list = _scanApprovals_(function (e, r, j) {
    if (String((j.line[0] || {}).empId) !== String(empId)) return null;
    var cur = j.line[j.cursor] || {};
    return {
      code: e.code, 종류명: _apKindName_(e, r), sheet: e.sheet, id: r[e.keyCol], 라벨: r['라벨'] || r[e.keyCol],
      회원명: _apMember_(e, r), 상태: r['결재상태'] || approvalStatusText(j),
      state: j.state, 현재결재자: (j.state === '진행' || j.state === '상신') ? (cur.name || '') : '',
      updatedAt: j.updatedAt || '', 일자: _apDate_(e, r)
    };
  }).sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  return list.slice(0, limit);
}

// ── 결재함 공용 요약(2026-12-11 속도) ────────────────────────────────────────────────────────────────
//   예전: 결재함 기억이 직원마다 따로라, 누가 무엇이든 저장하면(ap:ver 가 바뀌면) 결재함을 여는 직원마다 일지 시트 12개를 각자 다시 훑었다(한 번에 5~10초).
//   지금: 훑은 결과(결재가 걸린 문서의 요약)를 기관 전체가 함께 쓰는 기억에 둔다. 저장이 생긴 뒤 처음 여는 한 사람만 훑고, 다른 직원은 그 기억에서
//   자기 것만 골라 간다. 기억은 구글 서버(CacheService)에만 있고 화면으로 나가는 것은 예전과 같다(본인 결재 대기·본인 상신 문서 — 거르는 일은 서버에서).
//   요약에는 본문이 없다 — 종류·라벨·회원명·작성자·일자·결재 단계(직원ID·이름·직급·시각)만.
//   기억 열쇠에 ap:ver 를 넣어 저장이 생기면 저절로 새로 만든다. 앱을 거치지 않은 편집(시트 직접 수정 등)도 늦어도 10분 뒤에는 반영된다.
var _AP_IDX_MEMO_ = null;
var _AP_IDX_TTL_ = 600;
// force(결재함 새로고침 단추) — 기억을 건너뛰고 다시 훑어 지금 버전 열쇠에 덮어쓴다. 앱 밖에서 생긴 변경(편집기 함수·봇 편집)이나
//   저장 직후 경쟁으로 옛 값이 기억된 경우를 사람이 바로 풀 수 있는 길이다(2026-12-11 검토).
function _apIndex_(force) {
  var ver = _apVer_(), base = 'api:' + ver;
  if (!force && _AP_IDX_MEMO_ && _AP_IDX_MEMO_.ver === ver) return _AP_IDX_MEMO_.list;
  var s0 = force ? null : _cacheGetBig_(base);          // 조각 나눠 넣고 꺼내기(01_lib.js)
  if (s0 != null) { try { var hit = JSON.parse(s0); _AP_IDX_MEMO_ = { ver: ver, list: hit }; _tm_('결재함:공용 기억'); return hit; } catch (e) {} }
  var list = [];
  _scanApprovals_(function (e, r, j) {
    list.push({
      code: e.code, 종류명: _apKindName_(e, r), sheet: e.sheet, id: r[e.keyCol], 라벨: r['라벨'] || r[e.keyCol],
      회원명: _apMember_(e, r), 작성자명: r['작성자명'] || '', 결재상태: r['결재상태'] || '', 일자: _apDate_(e, r), 생성일: _ymd_(r['생성일시']),
      j: {
        state: j.state, cursor: j.cursor, updatedAt: j.updatedAt || '',
        line: j.line.map(function (x) { x = x || {}; return { empId: x.empId == null ? '' : String(x.empId), name: x.name || '', 직급코드: x.직급코드 || '', 직급명: x.직급명 || '', at: x.at || '' }; })
      }
    });
    return null;
  });
  _AP_IDX_MEMO_ = { ver: ver, list: list };
  try { _cachePutBig_(base, JSON.stringify(list), _AP_IDX_TTL_); } catch (e) {}
  _tm_('결재함:공용 요약 만듦(' + list.length + '건)');
  return list;
}

// 결재함 공용 요약 미리 만들기(2026-12-27 속도) — 누가 저장하면 요약이 지워져 그다음 결재함을 여는 사람이 일지 시트를 다 훑느라 5~13초 기다렸다.
//   ① 저장한 사람의 화면이 저장 직후 이것을 뒤에서 한 번 부른다(index.html run) ② 1분 알림 트리거(30_approval.js _nqRun_)가 평일 낮에 요약이 없으면 만든다(직원 명단·기준표 기억도).
//   버전 열쇠(ap:ver)는 그대로라 옛 요약을 보여 주는 일은 없다 — 기다리는 사람이 줄 뿐이다.
function getApprovalWarm() { _apIndex_(false); return { ok: true }; }
function _apWarmIfMissing_(always) {
  var d = new Date(), h = Number(Utilities.formatDate(d, 'Asia/Seoul', 'H')), wd = Number(Utilities.formatDate(d, 'Asia/Seoul', 'u'));
  if (!always && (wd > 5 || h < 7 || h >= 21)) return;          // 평일 7~21시만(트리거 시간 아끼기)
  _apIndex_(false);
  // 첫 화면(authStatus)이 읽는 직원 명단·기준표 기억도 비어 있으면 채운다 — 10분 지나거나 누가 저장하면 지워져 첫 화면이 4~5초 더 걸렸다.
  //   기준표 서버 기억(01_lib.js _SRV_SHEETS_)은 읽기 요청에서만 채워지므로 여기서만 잠깐 그 상태로 읽는다. 값은 읽기 요청이 넣는 것과 같다.
  safe_(_getEmployees_);
  _READ_MEMO_ = {}; _SRV_OFF_ = false;
  try { safe_(getMasters); } finally { _READ_MEMO_ = null; }
}
// 편집기 점검용 — 요일·시간과 관계없이 한 번 미리 채우고 걸린 시간만 적는다.
function 점검_기억미리채우기() { _ownerOnly_(arguments[0]); var t = Date.now(); _apWarmIfMissing_(true); Logger.log('결재함 요약·직원 명단·기준표 미리 채움 — ' + (Date.now() - t) + 'ms'); }

// 내 결재 대기 + 내가 상신한 문서를 공용 요약에서 고른다(예전엔 직원마다 일지 시트를 전수 스캔했다).
function _scanInboxAndMine_(empId, limit, force) {
  var inbox = [], mine = [], me = String(empId);
  _apIndex_(force).forEach(function (x) {
    var j = x.j, cur = j.line[j.cursor];
    if ((j.state === '진행' || j.state === '상신') && cur && String(cur.empId) === me) {
      var prev = j.line[j.cursor - 1] || {};
      inbox.push({
        code: x.code, 종류명: x.종류명, sheet: x.sheet, id: x.id, 라벨: x.라벨,
        회원명: x.회원명, 작성자명: (j.line[0] || {}).name || x.작성자명 || '',
        단계: cur.직급명 || cur.직급코드 || '', 대기시작: prev.at || j.updatedAt || '', 일자: x.일자
      });
    }
    if (String((j.line[0] || {}).empId) === me) {
      var cur2 = cur || {};
      mine.push({
        code: x.code, 종류명: x.종류명, sheet: x.sheet, id: x.id, 라벨: x.라벨,
        회원명: x.회원명, 상태: x.결재상태 || approvalStatusText(j),
        state: j.state, 현재결재자: (j.state === '진행' || j.state === '상신') ? (cur2.name || '') : '',
        updatedAt: j.updatedAt || '', 일자: x.일자
      });
    }
  });
  inbox.sort(function (a, b) { return String(a.대기시작).localeCompare(String(b.대기시작)); });
  mine.sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  // 2026-12-01 결함 수정: 예전에는 전체를 최근 50건으로 먼저 자른 뒤 화면에서 상태별로 나눠서, 문서를 많이 쓴 직원은 오래된 진행 중·반려 문서가
  //   목록에서 사라지고 탭 건수도 틀렸다. 진행 중·반려처럼 아직 끝나지 않은 문서는 자르지 않고, 끝난(완료) 문서만 최근 limit 건으로 줄인다.
  //   완료 문서 전체는 문서함 '완료' 탭이 searchDocs 로 따로 불러온다.
  var active = mine.filter(function (m) { return m.state !== '완료'; });
  var done = mine.filter(function (m) { return m.state === '완료'; }).slice(0, limit || 50);
  return { inbox: inbox, mine: active.concat(done).sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); }) };
}

// 전체 결재 현황 (최고관리자 전용)
function getAllApprovals() {
  if (!isSuperAdmin()) return { _err: '전체 결재 현황은 관리자(데이터 계정)만 볼 수 있습니다.' };
  var 진행 = [], 완료 = [], 반려 = [];
  _apIndex_().forEach(function (x) {
    var j = x.j, cur = j.line[j.cursor] || {};
    var item = {
      code: x.code, 종류명: x.종류명, id: x.id, 라벨: x.라벨,
      회원명: x.회원명, 작성자명: (j.line[0] || {}).name || x.작성자명 || '',
      상태: x.결재상태 || approvalStatusText(j), state: j.state,
      현재결재자: (j.state === '진행' || j.state === '상신') ? (cur.name || '') : '',
      일자: (x.일자 || x.생성일), updatedAt: j.updatedAt || ''
    };
    if (j.state === '진행' || j.state === '상신') 진행.push(item);
    else if (j.state === '완료') 완료.push(item);
    else if (j.state === '반려') 반려.push(item);
  });
  var srt = function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); };
  진행.sort(srt); 반려.sort(srt); 완료.sort(srt);
  return {
    진행: 진행, 반려: 반려, 완료: 완료.slice(0, 100),
    집계: { 진행: 진행.length, 반려: 반려.length, 완료: 완료.length }
  };
}

// ── 문서함 '완료' 탭 — 내 문서 / 전체 문서 + 검색 (2026-12-01, 사용자 요청·Opus 설계 권고) ──────────────────────────────────────
//   · 결재가 끝난(완료) 문서만 돌려준다. 임시저장·진행 중·반려는 지금처럼 본인 것만(이 함수는 다루지 않는다).
//   · scope 'mine' = 내가 작성한 문서, 'all' = 다른 직원이 쓴 문서까지. 'all' 은 **서버에서** 열람 규칙을 문서마다 다시 건다:
//       docVisible_(팀장·결재선은 남의 문서 중 완료된 것만) + 개별형이면 canViewIndividual(되돌릴 때를 대비해 지금 규칙이 전원 개방이어도 반드시 거친다) /
//       그룹형이면 canViewGroup. 화면에서 숨기는 것은 권한이 아니다(브라우저 콘솔로 서버 함수를 직접 부를 수 있다).
//   · 목록에는 본문을 보내지 않는다(종류·프로그램·회원·작성자·일자만). 이름·프로그램 검색은 받은 목록 안에서 화면이 한다(서버 호출이 늘지 않는다).
//   · year 기본은 올해, '' 이면 전체 연도. 결과는 최대 limit(기본 1000)건. 같은 결과는 90초 기억(문서가 바뀌면 ap:ver 로 무효).
//   · 훑는 일지 = 모든 종류(_approvableAll_: 소그룹·회의록 + 개별지원·ISP 정의표 전부 — 주치의연락·연말평가 포함).
//     결재 없는 일지는 결재JSON 이 비어 있고 결재상태만 '완료'라서 includeNoJson 으로 함께 읽는다. 자원봉사·이음벗 일지·회원 서류는 문서함 대상이 아니라 넣지 않았다.
function _docViewableInAll_(g, e, r) {
  if (e.code === 'PE') return _peVisible_(g, r);          // 계획서·평가서는 완료 뒤 전 직원, 진행 중은 작성자·결재선만(87_plan_eval.js) — docVisible_ 은 일반 직원에게 진행 중 문서까지 열어 쓰지 않는다
  if (!docVisible_(g, r)) return false;
  if (g.superAdmin) return true;
  var me = String(g.employee.직원ID);
  if (e.ssKey === '개별지원_SS_ID') return canViewIndividual(me, r['회원ID']) || _canViewViaApproval_(me, r['결재JSON']);
  return canViewGroup(me);
}
function searchDocs(opts) {
  var g = _requireStaff_();                                    // 로그인·직원명부 확인(최고관리자는 통과)
  opts = opts || {};
  var scope = opts.scope === 'all' ? 'all' : 'mine';
  var year = String(opts.year == null ? new Date().getFullYear() : opts.year).trim();
  var limit = Math.max(1, Math.min(2000, Number(opts.limit) || 1000));
  var viewer = g.superAdmin ? 'SA' : String(g.employee.직원ID);
  var empId = g.employee ? String(g.employee.직원ID) : String((safe_(whoAmI).employee || {}).직원ID || '');
  if (opts.asEmpId && g.superAdmin) empId = String(opts.asEmpId);         // 최고관리자가 직원 한 명을 골라 볼 때(getApprovalSummary 와 같다)
  if (scope === 'mine' && !empId) return { items: [], 총: 0, 연도목록: [], scope: scope, year: year, 잘림: false };

  var key = 'sd:' + _apVer_() + ':' + scope + ':' + viewer + ':' + (scope === 'mine' ? empId : '') + ':' + year;
  if (!opts.force) {
    var hit = null; try { hit = CacheService.getScriptCache().get(key); } catch (e) {}
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  }

  var items = [], yearCount = {}, sum = opts.force ? null : _cdsLoad_();
  if (sum) {          // 새벽에 만들어 둔 '완료문서요약'(92_inbox_done.js)만 읽는다 — 일지 시트 약 20개를 훑지 않는다. 열람 판정은 아래 훑기와 같은 _docViewableInAll_.
    sum.rows.forEach(function (it) {
      if (scope === 'mine') { if (it.wid !== empId) return; }
      else if (!_docViewableInAll_(g, { code: it.code, ssKey: it.ssKey }, _cdsRowOf_(it))) return;
      if (it.연도) yearCount[it.연도] = (yearCount[it.연도] || 0) + 1;
      if (year && it.연도 !== year) return;
      items.push({ code: it.code, 종류명: it.종류명, sheet: it.sheet, id: it.id, 라벨: it.라벨, 회원명: it.회원명, 작성자명: it.작성자명, 프로그램: it.프로그램, 일자: it.일자, 연도: it.연도, updatedAt: it.updatedAt });
    });
  } else _scanApprovals_(function (e, r, j) {
    if (j.state !== '완료') return null;
    if (scope === 'mine') { if (String((j.line[0] || {}).empId) !== empId) return null; }
    else if (!_docViewableInAll_(g, e, r)) return null;
    var date = _apDate_(e, r) || _ymd_(r['생성일시']) || '';
    var y = /^\d{4}/.test(date) ? date.slice(0, 4) : '';
    if (y) yearCount[y] = (yearCount[y] || 0) + 1;
    if (year && y !== year) return null;
    items.push({
      code: e.code, 종류명: _apKindName_(e, r), sheet: e.sheet, id: r[e.keyCol], 라벨: r['라벨'] || r[e.keyCol],
      회원명: _apMember_(e, r), 작성자명: (j.line[0] || {}).name || r['작성자명'] || '',
      프로그램: e.code === '소그룹세션' ? String(r['프로그램명'] || '') : '',
      일자: date, 연도: y, updatedAt: j.updatedAt || ''
    });
    return null;
  }, { registry: _approvableAll_(), includeNoJson: true });
  items.sort(function (a, b) { return String(b.일자).localeCompare(String(a.일자)) || String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  var out = {
    items: items.slice(0, limit), 총: items.length, 잘림: items.length > limit, scope: scope, year: year, 기준: sum ? sum.at : '',          // 기준 = 요약을 새로 만든 시각(없으면 지금 시트에서 직접 읽은 것)
    연도목록: Object.keys(yearCount).sort().reverse().map(function (y) { return { 연도: y, 건수: yearCount[y] }; })
  };
  try { var s = JSON.stringify(out); if (s.length < 90000) CacheService.getScriptCache().put(key, s, 90); } catch (e) {}
  return out;
}

// 결재함 결과 기억(2026-11-15, 성능 측정으로 확인: 결재함을 열 때마다 일지 시트 12개를 훑느라 5~10초). 같은 직원의 같은 결과를 90초까지 기억하고,
//   이 앱에서 값을 바꾸는 호출(rpc)·일지 스프레드시트 편집 때마다 '버전'을 올려 기억을 무효로 만든다. 슬랙 봇이 개별지원 시트를 직접 고친 경우만 최대 90초 늦게 반영된다
//   (새로고침 버튼은 force 로 항상 새로 읽는다 — 기관 공용 요약(_apIndex_)도 다시 훑는다).
function _apVer_() { try { return CacheService.getScriptCache().get('ap:ver') || '0'; } catch (e) { return '0'; } }
function _apBump_() { try { CacheService.getScriptCache().put('ap:ver', String(Date.now()), 21600); } catch (e) {} }
function getApprovalSummary(asEmpId, force) {
  var empId = (safe_(whoAmI).employee || {}).직원ID;
  // 최고관리자(직원명부에 없는 계정 포함)는 직원 한 명을 골라 그 직원의 결재함을 본다(2026-11-15) — 다른 사람은 인자를 무시하고 항상 본인 것만
  if (asEmpId && safe_(isSuperAdmin) === true) empId = String(asEmpId);
  if (!empId) return { empId: '', inbox: [], mine: [], 대기수: 0, 진행중: 0, 반려: 0 };
  var key = 'ap:' + _apVer_() + ':' + empId;
  if (!force) {
    var hit = null; try { hit = CacheService.getScriptCache().get(key); } catch (e) {}
    if (hit) { try { var cached = JSON.parse(hit); _tm_('결재함:기억에서 가져옴'); return cached; } catch (e) {} }
  }
  var both = safe_(function () { return _scanInboxAndMine_(empId, null, !!force); }) || { inbox: [], mine: [] };
  var inbox = both.inbox || [];
  var mine = both.mine || [];
  var out = {
    empId: empId || '',
    inbox: inbox,
    mine: mine,
    대기수: inbox.length,
    진행중: mine.filter(function (m) { return m.state === '진행' || m.state === '상신'; }).length,
    반려: mine.filter(function (m) { return m.state === '반려'; }).length
  };
  try { var s = JSON.stringify(out); if (s.length < 90000) CacheService.getScriptCache().put(key, s, 90); } catch (e) {}
  return out;
}
