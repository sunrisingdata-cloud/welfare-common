// ============================================================================
// 마스터 조회 + 라벨 빌더 (§2.1)
//   일지정의 / 프로그램 / 직급체계 / 사건유형 / 장소 — 기초정보 파일
// ============================================================================

// 2026-09-24 실행 1회당 캐시 — getMeetingConfig 가 getJournalDef 를 코드 2개(전체회의록·
//   기타회의록)에 대해 연달아 부르는데, 캐시가 없으면 매번 '일지정의' 시트를 통째로 다시
//   읽는다(진단_설정로딩시간() 로 확인: getMeetingConfig 가 개별지원·ISP보다 훨씬 느린
//   원인 중 하나). _botNotify_ 등 다른 곳에서도 일지 하나 처리할 때 여러 번 불릴 수 있어
//   getRankSystem 과 같은 패턴으로 캐시한다.
var _JOURNALDEF_CACHE_ = null;
function getJournalDefs() {
  if (_JOURNALDEF_CACHE_) return _JOURNALDEF_CACHE_;
  return _JOURNALDEF_CACHE_ = _rows_(_sheet_('기초정보_SS_ID', '일지정의'))
    .filter(function (r) { return r['일지종류코드'] && String(r['활성']).toUpperCase() !== 'N'; });
}
function getJournalDef(code) {
  return getJournalDefs().filter(function (r) { return r['일지종류코드'] === code; })[0] || null;
}

function getPrograms() {
  return _rows_(_sheet_('기초정보_SS_ID', '프로그램'))
    .filter(function (r) { return r['프로그램코드'] && String(r['활성']).toUpperCase() !== 'N'; });
}
function getProgram(code) {
  return getPrograms().filter(function (r) { return r['프로그램코드'] === code; })[0] || null;
}

// ── 프로그램 설정 (관리) ──────────────────────────────────────────────────
function getProgramsAll() {
  _requireStaff_();
  return _rows_(_sheet_('기초정보_SS_ID', '프로그램'))
    .filter(function (r) { return r['프로그램코드']; })
    .map(function (r) {
      return {
        프로그램코드: r['프로그램코드'], 프로그램명: r['프로그램명'], 대분류: r['대분류'] || '', 유형: r['유형'] || '그룹',
        라벨포맷: r['라벨포맷'] || '{프로그램명}_{yyyymmdd}', 결재상한: r['결재상한'] || '팀장', 결재단계현재: safe_(function () { return _stageNow_(r, String(r['결재상한'] || '팀장')); }) || '',
        F_개인소감: String(r['F_개인소감'] || '').toUpperCase() === 'Y',
        F_주제: String(r['F_주제'] || '').toUpperCase() === 'Y',
        F_평가: String(r['F_평가'] || '').toUpperCase() === 'Y',
        F_향후계획: String(r['F_향후계획'] || '').toUpperCase() === 'Y',
        F_세부내용: String(r['F_세부내용'] || '').toUpperCase() === 'Y',
        F_목표: String(r['F_목표'] || '').toUpperCase() === 'Y',
        F_안건: String(r['F_안건'] || '').toUpperCase() === 'Y',
        F_논의내용: String(r['F_논의내용'] || '').toUpperCase() === 'Y',
        F_결정사항: String(r['F_결정사항'] || '').toUpperCase() === 'Y',
        F_시간: String(r['F_시간'] || '').toUpperCase() === 'Y',          // 시작·종료 시간(회의 일지)
        F_첨부: String(r['F_첨부'] || '').toUpperCase() === 'Y',          // 회의자료 파일 첨부
        인턴십여부: String(r['인턴십여부'] || '').toUpperCase() === 'Y',
        제목여부: String(r['제목여부'] || '').toUpperCase() === 'Y',
        사업: r['사업'] || '',
        욕구영역: r['욕구영역'] || '',          // 애뉴얼 리포트 '나의 회복 성과'의 투입(2026-12-10)
        참석대상: String(r['참석대상'] || '').split(',').map(function (x) { return x.trim(); }).filter(String),
        활성: String(r['활성'] || 'Y').toUpperCase() !== 'N',
        결재봇연동: String(r['결재봇연동'] || '').toUpperCase() === 'Y'
      };
    });
}
function saveProgram(data) {
  // 2026-09-23 전 직원 개방 — 약물사전과 같은 원칙(참고자료 성격, 회원 개인정보 아님).
  try { _requireStaff_(); } catch (e) { return { success: false, message: e.message }; }
  data = data || {};
  if (!String(data.프로그램명 || '').trim()) return { success: false, message: '프로그램명을 입력하세요.' };
  var sh = _sheet_('기초정보_SS_ID', '프로그램');
  var yn = function (v) { return (v === true || String(v).toUpperCase() === 'Y') ? 'Y' : 'N'; };
  var 인턴 = yn(data.인턴십여부);
  var 제목여부 = yn(data.제목여부);
  var obj = {
    프로그램명: String(data.프로그램명).trim(), 대분류: String(data.대분류 || '').trim(), 유형: '그룹',
    라벨포맷: data.라벨포맷 || (제목여부 === 'Y' ? '{제목}_{yyyymmdd}'
      : (인턴 === 'Y' ? '{프로그램명}_{회원명}_{yyyymmdd}' : '{프로그램명}_{yyyymmdd}')),
    결재상한: ['팀장', '국장', '원장', '없음', '직접'].indexOf(String(data.결재상한 || '')) >= 0 ? data.결재상한 : '팀장',          // 없음 = 결재 없이 제출하면 완료, 직접 = 문서마다 결재자를 고른다(직원회의)
    F_시간: yn(data.F_시간), F_첨부: yn(data.F_첨부),
    F_개인소감: yn(data.F_개인소감), F_주제: yn(data.F_주제), F_평가: yn(data.F_평가), F_향후계획: yn(data.F_향후계획),
    F_세부내용: yn(data.F_세부내용),
    F_목표: yn(data.F_목표), F_안건: yn(data.F_안건), F_논의내용: yn(data.F_논의내용), F_결정사항: yn(data.F_결정사항),
    인턴십여부: 인턴, 제목여부: 제목여부, 사업: String(data.사업 || '').trim(),
    욕구영역: 목표영역_LIST.indexOf(String(data.욕구영역 || '')) >= 0 ? String(data.욕구영역) : '',
    활성: (data.활성 === false || String(data.활성).toUpperCase() === 'N') ? 'N' : 'Y',
    // 결재봇연동: 이 프로그램의 일지가 상신되면 슬랙 결재 봇이 결재자에게 승인·반려 버튼을 보낸다
    // (30_approval.js _botNotify_ 참고). 샘플 단계 — 소그룹세션 한 종류만 지원.
    결재봇연동: yn(data.결재봇연동)
  };
  // 참석 대상(이용구분 중복 선택) — 비면 모든 회원. 예전 시트엔 칸이 없어 처음 저장할 때 만든다.
  var 대상 = (Array.isArray(data.참석대상) ? data.참석대상 : String(data.참석대상 || '').split(',')).map(function (x) { return String(x).trim(); }).filter(String);
  obj['참석대상'] = 대상.join(',');
  _addMissingCols_(sh, ['참석대상', 'F_시간', 'F_첨부', '결재단계', '욕구영역']);
  var rows = _rows_(sh), code = data.프로그램코드;
  // 결재 순서는 최고관리자만 바꾼다(2026-11-30) — 직원 누구나 '없음'으로 바꿔 결재 없이 제출하던 길을 막는다. 화면은 사람이 고른 경우에만 결재단계를 보낸다.
  var wantStage = String(data.결재단계 == null ? '' : data.결재단계).trim(), cur = code ? rows.filter(function (r) { return String(r['프로그램코드']) === String(code); })[0] : null;
  if (wantStage) { var bad = _srStageCheck_(wantStage); if (bad) return { success: false, message: bad }; obj.결재상한 = _srMirrorCap_(wantStage); obj.결재단계 = wantStage; }
  var capChanged = wantStage ? wantStage !== (cur ? _capStage_(cur, String(cur['결재상한'] || '팀장')) : '팀장') : (cur ? String(obj.결재상한) !== String(cur['결재상한'] || '팀장') : obj.결재상한 !== '팀장');
  if (capChanged && !isSuperAdmin()) return { success: false, message: '결재 순서는 최고관리자(인사급여의 마스터 관리자)만 바꿀 수 있습니다.' };
  if (code) {
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i]['프로그램코드']) === String(code)) {
        _updateRow_(sh, rows[i]._row, obj);
        return { success: true, 프로그램코드: code, updated: true };
      }
    }
  }
  var n = rows.length + 1;
  code = 'PGM' + ('0' + n).slice(-2);
  while (rows.some(function (r) { return String(r['프로그램코드']) === code; })) { n++; code = 'PGM' + ('0' + n).slice(-2); }
  obj['프로그램코드'] = code;
  _append_(sh, obj);
  return { success: true, 프로그램코드: code };
}
// 프로그램 삭제 — 이 프로그램으로 작성된 소그룹 일지가 있으면 삭제 불가(비활성 안내)
function deleteProgram(code) {
  try { _requireStaff_(); } catch (e) { return { success: false, message: e.message }; }
  if (!code) return { success: false, message: '프로그램코드가 없습니다.' };
  var used = 0;
  try {
    used = _rows_(_sheet_('일지_SS_ID', '세션'))
      .filter(function (r) { return String(r['프로그램코드']) === String(code); }).length;
  } catch (e) {}
  if (used > 0) return { success: false, message: '이 프로그램으로 작성된 일지가 ' + used + '건 있어 삭제할 수 없습니다. 대신 "비활성"으로 바꾸면 작성 목록에서 숨겨집니다.' };
  var sh = _sheet_('기초정보_SS_ID', '프로그램'), rows = _rows_(sh);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['프로그램코드']) === String(code)) { sh.deleteRow(rows[i]._row); return { success: true, deleted: code }; }
  }
  return { success: false, message: '프로그램을 찾을 수 없습니다: ' + code };
}

// 이미 쓰이고 있는 대분류 값 목록(중복 제거) — 관리 화면 자동완성, 작성 화면 카테고리 셀렉트용.
// 미리 정해둔 고정 목록(LIST 상수)이 아니라 실제 입력된 값에서 뽑는다 —
// "교육프로그램" 같은 새 대분류가 언제든 생길 수 있어서 고정 목록을 유지보수하기보다
// 자유 입력 + 기존값 재사용 쪽이 맞다.
function getProgramCategories() {
  var seen = {}, out = [];
  _rows_(_sheet_('기초정보_SS_ID', '프로그램')).forEach(function (r) {
    var v = String(r['대분류'] || '').trim();
    if (v && !seen[v]) { seen[v] = true; out.push(v); }
  });
  return out.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
}

// 회의·행사처럼 프로그램을 미리 등록해두지 않고 그때그때 이름을 직접 쓰고 싶을 때 —
// 작성 화면에서 "직접입력"을 고르면 호출한다. 그 대분류에 제목여부=Y인 프로그램이
// 이미 있으면 그걸 재사용하고, 없으면 하나 자동으로 만든다(라벨포맷 {제목}_{yyyymmdd},
// 기존 '행사' 프로그램과 같은 방식). 이후 saveSession 등에서 이 프로그램코드 + 화면에서
// 입력한 제목으로 평소처럼 저장된다.
function getOrCreateFreeTextProgram(대분류) {
  _requireStaff_();
  대분류 = String(대분류 || '').trim();
  if (!대분류) return { success: false, message: '대분류가 없습니다.' };
  // 이름이 매번 달라지는 행사·회의에만 허용한다(2026-10) — 다른 대분류(자조모임·동아리 등)에서 쓰면 이름이 제각각인
  // '직접입력' 프로그램이 쌓여 프로그램별 통계가 흐트러진다. 화면 선택지도 같은 조건으로만 보인다.
  if (!/행사|회의/.test(대분류)) return { success: false, message: '직접 입력은 행사·회의 대분류에서만 쓸 수 있습니다. 프로그램 설정에서 프로그램을 먼저 등록해주세요.' };
  var existing = getPrograms().filter(function (r) {
    return String(r['대분류'] || '').trim() === 대분류 && String(r['제목여부']).toUpperCase() === 'Y';
  })[0];
  if (existing) return { success: true, 프로그램코드: existing['프로그램코드'], 프로그램명: existing['프로그램명'] };
  return saveProgram({
    프로그램명: 대분류 + ' 직접입력', 대분류: 대분류, 제목여부: true,
    라벨포맷: '{제목}_{yyyymmdd}', 결재상한: '팀장'
  });
}

var _RANK_CACHE_ = null; // 실행 1회당 캐시 — canViewIndividual 이 회원 수만큼 반복 호출한다(10_employee.js 참고).
function getRankSystem() {
  if (_RANK_CACHE_) return _RANK_CACHE_;
  return _RANK_CACHE_ = _rows_(_sheet_('기초정보_SS_ID', '직급체계'))
    .map(function (r) { return { 직급코드: String(r['직급코드']), 직급명: r['직급명'], 위계순위: Number(r['위계순위']) || 0 }; })
    .sort(function (a, b) { return a.위계순위 - b.위계순위; });
}
function getEventTypes() {
  return _rows_(_sheet_('기초정보_SS_ID', '사건유형'))
    .filter(function (r) { return r['사건유형명'] && String(r['활성']).toUpperCase() !== 'N'; });
}
var _PLACES_CACHE_ = null; // 실행 1회당 캐시 — 소그룹·회의 설정이 둘 다 부른다.
function getPlaces() {
  if (_PLACES_CACHE_) return _PLACES_CACHE_;
  return _PLACES_CACHE_ = _rows_(_sheet_('기초정보_SS_ID', '장소')).map(function (r) { return r['장소명']; }).filter(String);
}

// ── 라벨 빌더 ────────────────────────────────────────────────────────────
// format 예: "{회원명}_{일지종류}_{yyyymmdd}", "{프로그램명}_{yyyymmdd}", "{회의명}_{yyyymmdd}"
// ctx: { 회원명, 일지종류, 프로그램명, 회의명, date(Date|'YYYY-MM-DD') }
function buildLabel(format, ctx) {
  ctx = ctx || {};
  var d = ctx.date ? (ctx.date instanceof Date ? ctx.date : new Date(ctx.date)) : new Date();
  var tz = 'Asia/Seoul';
  var tokens = {
    '회원명': ctx.회원명 || '',
    '일지종류': ctx.일지종류 || '',
    '프로그램명': ctx.프로그램명 || '',
    '회의명': ctx.회의명 || '',
    '제목': ctx.제목 || '',
    'yyyymmdd': Utilities.formatDate(d, tz, 'yyyyMMdd'),
    'yyyy-mm-dd': Utilities.formatDate(d, tz, 'yyyy-MM-dd'),
    'yyyymm': Utilities.formatDate(d, tz, 'yyyyMM'),
    'yyyy': Utilities.formatDate(d, tz, 'yyyy')
  };
  var s = String(format || '{일지종류}_{yyyymmdd}');
  Object.keys(tokens).forEach(function (k) {
    s = s.split('{' + k + '}').join(tokens[k]);
  });
  return s.replace(/_{2,}/g, '_').replace(/^_|_$/g, '');
}

// 프론트 부팅용 묶음
function getMasters() {
  return {
    journalDefs: safe_(getJournalDefs),
    programs: safe_(getPrograms),
    ranks: safe_(getRankSystem),
    eventTypes: safe_(getEventTypes),
    places: safe_(getPlaces)
  };
}

// ── 개별지원·ISP·단기상담 일지의 결재선(결재 상한) 설정 (2026-11-17) ────────────────
//   프로그램 설정 화면에는 소그룹 프로그램만 나와서, 초기면담 같은 개별 일지의 결재선은 편집기에서 시트를 직접 고쳐야 했다.
//   결재 상한은 '일지정의' 시트의 결재상한 칸이 우선: 팀장·국장·원장 = 그 직급까지 결재, '없음' = 결재 없이 제출하면 완료.
//   칸이 비어 있으면 코드의 기본값(IND/ISP_TYPES 의 결재상한·결재없음), 그것도 없으면 팀장 — **상신 때와 화면 표시가 모두 이 규칙(_noAppr_/_capOf_)을 쓴다.**
//   바꾸면 **앞으로 제출하는 문서부터** 적용된다(이미 상신된 문서의 결재선은 그대로).
function _journalCapGroups_() { return [['개별지원', IND_TYPES], ['ISP', ISP_TYPES], ['계획·평가서', typeof PE_TYPES !== 'undefined' ? PE_TYPES : {}]]; }          // 계획·평가서 = 87_plan_eval.js (2026-12-03)
function _sheetCapOf_(code) { var d = getJournalDef(code); if (!d) return ''; var cap = String(d['결재상한'] || '').trim(); if (!cap && !String(d['결재단계'] || '').trim()) return ''; return _capStage_(d, cap); }          // 두 칸 다 비면 '' — 직급 방식에서도 코드 기본값(결재없음)을 따르게          // 결재단계 칸이 있으면 그것이 우선(31_org_approval.js)
function _noAppr_(code, T) { var c = _sheetCapOf_(code); if (c === '없음') return true; if (c) return false; return !!(T && T.결재없음); }
function _capOf_(code, T) { var c = _sheetCapOf_(code); if (c === '없음') return '없음'; if (c) return c; return (T && T.결재없음) ? '없음' : _srCapName_((T && T.결재상한) || '시작'); }
function getJournalApprovalCaps() {
  _requireStaff_();
  var out = [];
  _journalCapGroups_().forEach(function (g) {
    Object.keys(g[1]).forEach(function (code) {
      var T = g[1][code], def = getJournalDef(code);
      out.push({ 그룹: g[0], code: code, 명: T.명 || code, 현재: _capOf_(code, T), 시트값: def ? String(def['결재상한'] || '') : '', 단계현재: safe_(function () { return _stageNow_(def, _capOf_(code, T)); }) || '', 기본: T.결재없음 ? '없음' : _srCapName_(T.결재상한 || '시작'), 정의있음: !!def });
    });
  });
  return out;
}
// 결재 상한·순서를 바꾼 사람·시각을 남긴다(2026-12-17 사용자 결정: 전 직원에게 열되 기록은 남김). 기록 실패가 저장을 막지는 않는다.
function _capLog_(code, 명, 항목, before, after) {
  safe_(function () {
    var e = (safe_(whoAmI) || {}).employee || {};
    var sh = _ensureSheet_(_ss_("기초정보_SS_ID"), "결재설정변경기록", ["시각", "일지종류코드", "일지명", "항목", "전", "후", "바꾼직원ID", "바꾼사람"]);
    _append_(sh, { 시각: _nowStr_(), 일지종류코드: code, 일지명: 명, 항목: 항목, 전: String(before || ""), 후: String(after || ""), 바꾼직원ID: String(e.직원ID || ""), 바꾼사람: String(e.이름 || Session.getActiveUser().getEmail() || "") });
  });
}
function saveJournalApprovalCap(code, cap) {
  try { _requireStaff_(); } catch (e) { return { success: false, message: e.message }; }          // 전 직원(2026-12-17 사용자 결정)
  if (['없음', '팀장', '국장', '원장'].indexOf(String(cap)) < 0) return { success: false, message: '결재 상한은 없음·팀장·국장·원장 중에서 고르세요.' };
  var T = null;
  _journalCapGroups_().forEach(function (g) { if (g[1][code]) T = g[1][code]; });
  if (!T) return { success: false, message: '알 수 없는 일지 종류입니다: ' + code };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh);
    var row = _rows_(sh).filter(function (x) { return x['일지종류코드'] === code; })[0];
    if (!row || hm['결재상한'] == null) return { success: false, message: '일지정의 시트에 ' + code + ' 행(또는 결재상한 열)이 없습니다. 편집기에서 확인해 주세요.' };
    var before = _capOf_(code, T);
    sh.getRange(row._row, hm['결재상한'] + 1).setValue(cap);
    _JOURNALDEF_CACHE_ = null;
    _capLog_(code, T.명, '결재상한', before, cap);
    return { success: true, message: T.명 + ' 결재 상한: ' + before + ' → ' + cap + ' (앞으로 제출하는 문서부터 적용)' };
  } finally { lock.releaseLock(); }
}
// 편집기 확인용(읽기 전용) — 일지마다 시트 값 / 코드 기본값 / 실제 적용값. 배포 전에 '시트 값'이 예상과 다른 일지가 없는지 본다.
function 진단_일지결재선() {
  _requireSuperAdmin_();
  var lines = getJournalApprovalCaps().map(function (c) { return c.그룹 + ' · ' + c.명 + ' — 시트 ' + (c.시트값 || '(빈칸)') + ' / 기본 ' + c.기본 + ' → 적용 ' + c.현재 + (c.정의있음 ? '' : ' (일지정의 행 없음)'); });
  var m = lines.join('\n'); Logger.log(m); return m;
}
