// ============================================================================
// 통합 회원 상세 — 흩어진 회원 정보를 한 번에 조립
//   기본정보 + 초기면담·재사정 요약 + 약물·증상·변동이력 + 목표 진행
//   + 소그룹 참여 + 취업기록 + 전체 일지 목록
//   각 부분 safe_() 로 감싸 하나 실패해도 화면은 뜬다.
// ============================================================================

function _ageFrom_(ymd) {
  if (!ymd) return '';
  var m = String(ymd).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  var b = new Date(+m[1], +m[2] - 1, +m[3]), n = new Date();
  var a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a >= 0 && a < 130 ? a : '';
}

function _latestIspRow_(code, 회원ID, dateKey) {
  var g = safe_(_requireStaff_);          // 열람 상태 규칙(50_perm.js) — 팀장·국장·원장에게는 다른 직원의 미완료 문서를 최신 문서로 보이지 않는다
  var rows = _ispRows_(code, true).filter(function (r) { return r['일지ID'] && String(r['회원ID']) === String(회원ID) && (!g || g._error || docVisible_(g, r)); });
  if (!rows.length) return null;
  rows.sort(function (a, b) { return String(b[dateKey] || b['생성일시']).localeCompare(String(a[dateKey] || a['생성일시'])); });
  return rows[0];
}

// 일지 시트들(개별지원·ISP·청년)을 실행 1회에 한 번만 찾아 읽는다(2026-10-31). 예전엔 회원 한 명마다 시트 20여 개를
//   다시 찾고(getSheetByName·getLastRow) 있어서, 담당 회원 43명 대시보드가 50초 넘게 걸렸다(진단_화면로딩시간).
var _MJ_SHEETS_ = null;
function _mjSheets_(specs, noCache) {          // noCache: 종류를 걸러 읽은 일부 시트 묶음은 실행 기억(_MJ_SHEETS_)에 넣지 않는다
  if (_MJ_SHEETS_) return _MJ_SHEETS_;
  var ss; try { ss = _ss_('개별지원_SS_ID'); } catch (e) { return []; }
  var out = [];
  specs.forEach(function (sp) {
    var sh = ss.getSheetByName(sp.sheet);
    if (!sh || sh.getLastRow() < 2) return;
    out.push({ sp: sp, rows: _ispHasSig_(sp.code) ? _rowsSkip_(sh, _ISP_HEAVY_) : _rowsCached_(sh) });          // 목록에는 서명 그림이 필요 없다
  });
  return noCache ? out : (_MJ_SHEETS_ = out);
}
function _mjSpecs_() {
  var specs = [];
  Object.keys(IND_TYPES).forEach(function (c) {
    specs.push({ code: c, sheet: IND_TYPES[c].sheet, 명: IND_TYPES[c].명, date: (IND_TYPES[c].fields[0] || {}).k || '일시' });
  });
  ['초기면담', '재사정', '월별기록', '중간평가', '연말평가'].forEach(function (c) {
    if (ISP_TYPES[c]) specs.push({ code: c, sheet: ISP_TYPES[c].sheet, 명: ISP_TYPES[c].명, date: ISP_TYPES[c].dateKey });
  });
  return specs;
}
// 여러 회원의 일지 목록을 한 번에 — { 회원ID: [일지…] }. 시트를 한 번만 훑고, 보는 사람 권한(docVisible_)도 한 번만 확인한다.
//   내 대시보드(담당 회원 수십 명)가 회원마다 따로 부르던 것을 대신한다(2026-10-31).
//   codes(선택): 이 종류 코드의 시트만 읽는다(없으면 전부).
function _memberJournalsMany_(ids, codes) {
  var g = safe_(_requireStaff_), want = {}, out = {}, only = null;
  if (codes) { only = {}; codes.forEach(function (c) { only[c] = true; }); }
  (ids || []).forEach(function (id) { want[String(id)] = true; out[String(id)] = []; });
  _mjSheets_(only ? _mjSpecs_().filter(function (s) { return only[s.code]; }) : _mjSpecs_(), !!only).forEach(function (x) {
    var sp = x.sp;
    if (only && !only[sp.code]) return;          // 이미 전부 읽어 둔 기억이 있으면 거기서 거른다
    x.rows.forEach(function (r) {
      var mid = String(r['회원ID']);
      if (!r['일지ID'] || !want[mid]) return;
      if (g && !g._error && !docVisible_(g, r)) return;
      out[mid].push({
        code: sp.code, 종류: sp.명, 일지ID: r['일지ID'], 라벨: r['라벨'] || r['일지ID'],
        일자: _ymd_(r[sp.date] || r['생성일시']), 결재상태: r['결재상태'] || ''
      });
    });
  });
  Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return String(b.일자).localeCompare(String(a.일자)); }); });
  return out;
}
function _memberJournals_(회원ID, codes) { return _memberJournalsMany_([회원ID], codes)[String(회원ID)] || []; }

// 회원 상세의 '작성된 일지' 목록만 따로(2026-10-31) — 일지 시트 20여 개를 읽어 가장 오래 걸리는 조각이라,
//   화면이 getMemberDetail(나머지)과 동시에 불러 회원 상세가 먼저 뜨게 한다.
function getMemberJournalList(회원ID) {
  _requireMemberAccess_(회원ID);
  return _memberJournals_(회원ID);
}

function getMemberDetail(회원ID, opts) {
  _requireMemberAccess_(회원ID);
  var m = safe_(function () { return getMember(회원ID); });
  if (!m || m._error || !m.회원ID) return { _err: '회원을 찾을 수 없습니다: ' + 회원ID };

  var out = { 회원: m };
  var rrnRow = safe_(function () { return _rows_(_memberSheet_()).filter(function (x) { return String(x['회원ID']) === String(회원ID); })[0]; });
  out.추가항목 = safe_(function () {          // 수정 화면의 '기타 항목'(회원기초정보 시트의 그 밖의 열)도 상세에서 보이게(2026-11-20)
    var cols = _memberExtraCols_(), row = rrnRow && !rrnRow._error ? rrnRow : null;
    return cols.map(function (c) { var x = row ? row[c] : ''; return { 명: c, 값: Object.prototype.toString.call(x) === '[object Date]' ? _ymd_(x) : (x == null ? '' : String(x)) }; });
  }) || [];
  out.담당자명 = safe_(function () { var e = m.담당자 ? _getEmployeeById_(m.담당자) : null; return e ? e.이름 : (m.담당자 || ''); });
  out.나이 = _ageFrom_(m.생년월일);
  out.이용이력 = safe_(function () { return _useHistRows_(회원ID).sort(function (a, b) { return String(b.이용시작일).localeCompare(String(a.이용시작일)); }); }) || [];          // 종결했다가 다시 이용한 회원의 지난 이용(2026-11-16)
  out.구분 = safe_(function () { return getMemberCategories(회원ID); });

  out.초기면담 = safe_(function () {
    var r = _latestIspRow_('초기면담', 회원ID, '면담일');
    if (!r) return null;
    return {
      일지ID: r['일지ID'], 라벨: r['라벨'], 면담일: _ymd_(r['면담일']), 결재상태: r['결재상태'],
      진단명: r['정신과진단명'] || '', 신체질환: r['신체질환'] || '', 병식수준: r['병식수준'] || '',
      강점및자원: r['강점및자원'] || '', 초기목표: r['초기목표'] || '', 종합소견: r['종합소견'] || '',
      병력이력: safe_(function () { return _subRows_('병력이력', '초기면담ID', r['일지ID']); }),
      가족구성원: safe_(function () { return _subRows_('가족구성원', '초기면담ID', r['일지ID']); })
    };
  });
  out.재사정 = safe_(function () {
    var r = _latestIspRow_('재사정', 회원ID, '재사정일');
    if (!r) return null;
    return {
      일지ID: r['일지ID'], 라벨: r['라벨'], 재사정일: _ymd_(r['재사정일']), 결재상태: r['결재상태'],
      강점: _reassessJoin_(r, ['활동과참여_강점', '정신건강_강점']), 도움필요: _reassessJoin_(r, ['활동과참여_도움필요', '정신건강_도움필요']), 삶의목표: r['삶의목표'] || ''
    };
  });

  out.약물_현재 = safe_(function () { return getMemberMeds(회원ID, true); });
  out.약물_이력수 = safe_(function () { return (getMemberMeds(회원ID, false) || []).length; });
  out.증상 = safe_(function () { return (symptomFullList(회원ID) || []).slice(0, 8); });
  out.변동이력 = safe_(function () { return (getMemberEvents(회원ID) || []).slice(0, 20); });
  out.취업기록 = safe_(function () { return getEmploymentRecords(회원ID); });

  out.목표 = safe_(function () {
    return _rows_(_goalSheet_()).filter(function (g) {
      return g['목표행ID'] && String(g['회원ID']) === String(회원ID) &&
        String(g['활성']).toUpperCase() === 'Y' && ['진행중', '유지'].indexOf(String(g['상태'])) !== -1;
    }).map(_goalView_);
  });

  out.소그룹참여 = safe_(function () {
    var part = _rows_(_sheet_('일지_SS_ID', '참여기록')).filter(function (p) { return String(p['회원ID']) === String(회원ID); });
    if (!part.length) return [];
    var byId = {};
    _rows_(_sessionSheet_()).forEach(function (s) { byId[String(s['세션ID'])] = s; });
    return part.map(function (p) {
      var s = byId[String(p['세션ID'])] || {};
      return {
        세션ID: p['세션ID'], 라벨: s['라벨'] || '', 프로그램명: s['프로그램명'] || '',
        일시: _ymd_(s['일시']), 개인소감: p['개인소감'] || ''
      };
    }).filter(function (x) { return x.프로그램명; })
      .sort(function (a, b) { return String(b.일시).localeCompare(String(a.일시)); }).slice(0, 15);
  });

  // 일지 목록은 화면이 getMemberJournalList 로 따로(동시에) 받는다. 옛 화면 호환용으로 noJournals 가 아니면 같이 넣는다.
  if (!opts || !opts.noJournals) out.일지목록 = safe_(function () { return _memberJournals_(회원ID); });
  return out;
}
