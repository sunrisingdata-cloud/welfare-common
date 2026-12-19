// ============================================================================
// 취업장방문일지 목표 보완 (2026-11-24, 사용자 요청)
//   앱시트 때는 목표 시트를 따로 두고 거기에 목표를 적어야 일지에 목표가 나왔는데, 올해 연초에 목표를 적지 않은 직원이 많다.
//   ① 올해 결재가 끝난 취업장방문일지의 '직업유지 실천목표'를 고칠 수 있다 — 결재는 그대로 두고 수정자·사유·이전값·새값을 이력에 남긴다(자원봉사 일지 수정과 같은 방식).
//   ② 일지에 목표가 비어 있으면 그 회원의 앞선(같은 해) 결재완료 일지 중 목표가 있는 가장 가까운 일지의 목표를 보기·PDF 에서 채워 보인다.
//      · 저장된 값은 바꾸지 않는다(원본 보존). 앞 일지의 목표를 고치면 뒤 일지가 저절로 따라간다.
//      · 그 일지에 자기 목표가 있으면 그것이 우선(채우지 않는다).
//      · 채우는 목표가 목표관리에서 이미 달성·삭제됐다면, 그 끝난 달까지의 일지에만 채운다(그 달 이후 일지에는 채우지 않음 — 사용자 결정).
//   · 적용 연도는 `_WVG_YEARS_`(지금은 2026 한 해). 내년부터는 목표관리 연동(`_syncWorkVisitGoals_`)으로 일지에 목표가 바로 들어온다.
//   · 일지 한 건 = 월 일지(회원×취업장×월) 또는 예전 방문 1건 행 둘 다 같은 규칙. 같은 달은 앞선 것으로 보지 않는다.
// ============================================================================
var _WVG_YEARS_ = [2026];
var _WVG_LOG_HEADERS_ = ['이력ID', '일시', '일지ID', '회원ID', '회원명', '수정자ID', '수정자', '사유', '이전목표', '새목표'];

function _wvgYm_(r) {            // 일지의 연월(202611). 월 일지는 년·월 칸, 예전 행은 방문일. 못 읽으면 0
  if (_wvmIsMonth_(r)) { var y = Number(r['년']), m = Number(r['월']); return (y && m) ? y * 100 + m : 0; }
  var d = String(_ymd_(r['방문일']) || '').match(/^(\d{4})-(\d{2})/);
  return d ? Number(d[1]) * 100 + Number(d[2]) : 0;
}
function _wvgDone_(r) { return ['결재완료', '완료'].indexOf(String(r['결재상태'] == null ? '' : r['결재상태']).trim()) !== -1; }
function _wvgOwn_(r) {           // 그 일지에 저장된 목표(글이 있는 것만)
  var a = []; try { a = JSON.parse(r['취업목표기록JSON'] || '[]'); } catch (e) { a = []; }
  return (Array.isArray(a) ? a : []).filter(function (g) { return g && _goalNorm_(g.목표); });
}
// 회원의 목표관리 행으로, 목표 글이 지금 어떤 상태인지 알려 주는 함수를 만든다. 반환 f(글) = { ongoing, endYm }
//   글이 같은 행들의 사슬 끝을 따라가(승계·수정 포함) 하나라도 진행 중이면 진행 중, 모두 끝났으면 가장 늦게 끝난 달(최종수정일). 목표관리에 없으면 진행 중으로 본다.
function _wvgGoalEnds_(회원ID) {
  var every = _rows_(_goalSheet_()), idx = _goalIndex_(every), memo = {};
  var rows = every.filter(function (r) { return r['목표행ID'] && String(r['회원ID']) === String(회원ID); });
  return function (text) {
    var key = _goalNorm_(text); if (memo[key]) return memo[key];
    var ongoing = false, endYm = 0, found = false;
    rows.forEach(function (r) {
      if (_goalNorm_(r['목표']) !== key) return;
      var f = _goalFinalRow_(idx, r['목표행ID']); if (!f) return;
      found = true;
      if (!_goalEndOf_(f)) { ongoing = true; return; }
      var d = String(_ymd_(f['최종수정일']) || '').match(/^(\d{4})-(\d{2})/), ym = d ? Number(d[1]) * 100 + Number(d[2]) : 0;
      if (ym > endYm) endYm = ym;
    });
    return (memo[key] = { ongoing: ongoing || !found || !endYm, endYm: endYm });
  };
}
// 일지 r 에 목표가 비어 있으면 채워 보일 목표를 돌려준다 { goals, fromId, fromYm } — 채울 게 없으면 null. all = 취업장방문 시트 전체 줄.
function _wvgInherit_(r, all) {
  var ym = _wvgYm_(r); if (!ym || _WVG_YEARS_.indexOf(Math.floor(ym / 100)) === -1) return null;
  if (_wvgOwn_(r).length) return null;
  var best = null, bestYm = 0;
  all.forEach(function (x) {
    if (String(x['일지ID']) === String(r['일지ID']) || String(x['회원ID']) !== String(r['회원ID']) || !_wvgDone_(x)) return;
    var xy = _wvgYm_(x); if (!xy || Math.floor(xy / 100) !== Math.floor(ym / 100) || xy >= ym) return;
    if (!_wvgOwn_(x).length) return;
    if (xy >= bestYm) { best = x; bestYm = xy; }
  });
  if (!best) return null;
  var ends = _wvgGoalEnds_(r['회원ID']);
  var goals = _wvgOwn_(best).filter(function (g) { var e = ends(g.목표); return e.ongoing || ym <= e.endYm; });
  return goals.length ? { goals: goals, fromId: String(best['일지ID']), fromYm: bestYm } : null;
}
// PDF 만들 때 쓰는 값 — 채워 보일 목표가 있으면 JSON 문자열, 없으면 ''
function _wvgPdfGoalsJson_(rowObj) {
  var inh = _wvgInherit_(rowObj, _rows_(_wvmSheet_()));
  return inh ? JSON.stringify(inh.goals) : '';
}
function _wvgCanEdit_(g, r) {
  if (!_wvgDone_(r)) return false;
  var ym = _wvgYm_(r); if (!ym || _WVG_YEARS_.indexOf(Math.floor(ym / 100)) === -1) return false;
  if (g.superAdmin) return true;
  var me = g.employee; if (!me) return false;
  if (me.행정담당자) return true;
  // 그 회원의 '현재 담당자'(회원기초정보 담당자 칸) — 이전 담당자가 쓴 일지도 지금 담당자가 고칠 수 있다(2026-11-24, 사용자 요청: 담당자가 바뀐 회원의 올해 일지)
  var owner = r['회원ID'] ? String(safe_(function () { return memberOwner(r['회원ID']); }) || '') : '';
  if (owner && owner === String(me.직원ID)) return true;
  var j = null; try { j = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) {}
  return !!(j && j.line && j.line[0] && String(j.line[0].empId) === String(me.직원ID));          // 작성자 본인
}
function _wvgLogSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '취업장방문목표수정이력', _WVG_LOG_HEADERS_); }
function _wvgLogRows_(일지ID) {
  var sh = _wvgLogSheet_(), out = []; if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, _WVG_LOG_HEADERS_.length).getDisplayValues().forEach(function (v) {
    var o = {}; _WVG_LOG_HEADERS_.forEach(function (h, i) { o[h] = v[i]; });
    if (o['이력ID'] && String(o['일지ID']) === String(일지ID)) out.push(o);
  });
  return out.sort(function (a, b) { return String(b.일시).localeCompare(String(a.일시)); });
}
function _wvgText_(goals) {
  return (goals || []).map(function (g) { return String(g.목표 || '') + (g.계획 ? ' / 계획: ' + String(g.계획).replace(/\s+/g, ' ') : '') + (g.지원필요 ? ' / 지원요청: ' + g.지원필요 : ''); }).join('\n') || '(목표 없음)';
}

// 결재가 끝난 일지의 목표 수정 — goals = [{ 목표, 계획, 지원필요 }], 사유 필수. 결재 상태는 그대로.
function editWorkVisitGoals(일지ID, goals, 사유) {
  var g = _requireStaff_(), reason = String(사유 || '').trim();
  if (!일지ID) return { success: false, message: '일지ID가 없습니다.' };
  if (reason.length < 2) return { success: false, message: '수정 사유를 입력하세요.' };
  var clean = (Array.isArray(goals) ? goals : []).map(function (x) {
    return { 목표: String((x && x.목표) || '').trim(), 계획: String((x && x.계획) || '').trim(), 지원필요: String((x && x.지원필요) || '').trim(), 목표행ID: String((x && x.목표행ID) || '') };
  }).filter(function (x) { return x.목표; });
  if (clean.length > 5) return { success: false, message: '목표는 5개까지 적을 수 있습니다.' };
  for (var i = 0; i < clean.length; i++) if (clean[i].목표.length > 500 || clean[i].계획.length > 3000 || clean[i].지원필요.length > 1000) return { success: false, message: '목표·계획·지원요청 글이 너무 깁니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _wvmSheet_(), all = _rows_(sh), r = all.filter(function (x) { return String(x['일지ID']) === String(일지ID); })[0];
    if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
    if (!_wvgDone_(r)) return { success: false, message: '결재가 끝난 일지만 이 방법으로 고칠 수 있습니다. 결재 중이거나 임시저장인 일지는 일지를 직접 수정하세요.' };
    var ym = _wvgYm_(r);
    if (!ym || _WVG_YEARS_.indexOf(Math.floor(ym / 100)) === -1) return { success: false, message: _WVG_YEARS_.join('·') + '년 일지만 이 방법으로 고칠 수 있습니다.' };
    if (!_wvgCanEdit_(g, r)) return { success: false, message: '이 일지의 작성자·그 회원의 현재 담당자·관리자만 고칠 수 있습니다.' };
    var old = _wvgOwn_(r), keyOf = function (a) { return JSON.stringify(a.map(function (x) { return [_goalNorm_(x.목표), _goalNorm_(x.계획), _goalNorm_(x.지원필요)]; })); };
    if (keyOf(old) === keyOf(clean)) return { success: false, message: '바뀐 내용이 없습니다.' };
    var store = clean.map(function (x) { var o = { 목표: x.목표, 계획: x.계획, 지원필요: x.지원필요 }; if (x.목표행ID) o.목표행ID = x.목표행ID; return o; });
    _updateRow_(sh, r._row, { 취업목표기록JSON: JSON.stringify(store), PDF_URL: '' });          // PDF 는 다음에 받을 때 새로 만든다
    // 이 일지보다 뒤(같은 해)이고 자기 목표가 없는 일지는 채워 보이는 목표가 달라질 수 있으니 PDF 도 새로 만들게 비운다
    var cache = CacheService.getScriptCache(), cleared = 0;
    try { cache.remove(_pdfMetaKey_(일지ID)); } catch (e) {}
    all.forEach(function (x) {
      if (String(x['일지ID']) === String(일지ID) || String(x['회원ID']) !== String(r['회원ID'])) return;
      var xy = _wvgYm_(x); if (!xy || Math.floor(xy / 100) !== Math.floor(ym / 100) || xy <= ym || _wvgOwn_(x).length) return;
      if (String(x['PDF_URL'] || '').trim()) { _updateRow_(sh, x._row, { PDF_URL: '' }); cleared++; }
      try { cache.remove(_pdfMetaKey_(x['일지ID'])); } catch (e) {}
    });
    safe_(function () { _syncWorkVisitGoals_(r['회원ID'], String(일지ID), store); });          // 목표관리에도 반영(새 목표는 출처 '취업장방문'으로 올라가고, 이 일지에서 만든 목표를 지우면 지운 것으로 돌림)
    _append_(_wvgLogSheet_(), {
      이력ID: 'WG-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 4), 일시: _nowStr_(), 일지ID: String(일지ID),
      회원ID: String(r['회원ID'] || ''), 회원명: String(r['회원명'] || ''), 수정자ID: g.superAdmin ? 'admin' : (g.employee ? String(g.employee.직원ID) : ''), 수정자: _volActor_(g),
      사유: reason, 이전목표: _wvgText_(old), 새목표: _wvgText_(store)
    });
    return { success: true, 목표수: store.length, PDF다시만들기: cleared + 1 };
  } finally { lock.releaseLock(); }
}
