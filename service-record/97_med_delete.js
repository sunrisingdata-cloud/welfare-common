// ============================================================================
// 약물 기록 삭제 요청 (2026-11-12, 사용자 요청) — 직접 지우지 않고, 사유를 적어 요청하면 상위 결재권자에게 슬랙으로 승인 요청이 간다.
//   · 결재권자 = 요청자 바로 위 직급 한 명: 팀원 → 그 팀 팀장, 팀장 → 국장, 국장 → 원장. 그 자리가 비어 있으면 그 위로 올라간다(팀장 공석이면 국장 …).
//   · 요청은 '삭제요청' 탭(일지_SS_ID)에 한 줄로 쌓이고 결재JSON 칸에 결재 상태가 들어간다 — 기존 결재 엔진(approvalSubmitCustom_)과 슬랙 결재 봇(/external/journal-submit)을 그대로 쓴다.
//     슬랙 메시지에 회원·약물·요청자·삭제 사유가 같이 나오고, 결재권자가 슬랙에서 [승인]/[반려]를 누른다(반려하면 사유 입력 창이 뜬다).
//   · 승인되면(봇이 결재상태를 '결재완료'로 씀 → 일지 스프레드시트의 설치형 onEdit 트리거 _onBotEdit_ 가 알아챔) 그 약물 기록을 '삭제된약물이력' 탭에 원본 그대로 옮겨 놓고 약물이력에서 지운다.
//     트리거가 못 알아챈 경우를 위해 약물 목록을 열 때(getMemberAddon → medFullList)에도 한 번 더 처리한다(_delReqReconcile_).
//   · 이전 약물의 종료일 등 다른 줄은 자동으로 고치지 않는다(필요하면 그 줄을 '수정'으로 고침).
// ============================================================================

var DELREQ_SHEET_ = '삭제요청';
var DELREQ_HEAD_ = ['요청ID', '대상종류', '대상ID', '회원ID', '회원명', '대상내용', '사유', '요청자ID', '요청자명', '요청일시', '라벨', '결재JSON', '결재상태', '처리결과', '처리일시'];
var DELREQ_BACKUP_ = '삭제된약물이력';

function _drSheet_() { return _ensureSheet_(_ss_('일지_SS_ID'), DELREQ_SHEET_, DELREQ_HEAD_); }
function _drRef_(id) {
  return { ssKey: '일지_SS_ID', sheetName: DELREQ_SHEET_, keyCol: '요청ID', keyVal: id, jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '약물삭제요청', botEnabled: true };
}
function _drNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _drJson_(r) { try { return r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) { return null; } }

// 요청자 바로 위 결재권자 — { 직급코드, 직급명, emp } 또는 null
function _drApprover_(me) {
  var org = safe_(_srOrg_);
  if (org && org._error) return null;          // 조직설정을 못 읽으면 요청을 막는다(가장 좁게)
  if (org && org.configured) {          // 조직설정 방식 — 바로 윗사람 한 명(31_org_approval.js). 결재란 칸은 직접 지정 후보와 같은 규칙이라 서버 검사를 통과한다.
    var valid = {}; (safe_(_getEmployees_) || []).forEach(function (e) { valid[e.직원ID] = true; });
    var ids = _srApprovers_(org, me.직원ID, me.팀, [1], valid), cands = _srCustomCands_();
    if (!ids.length || !cands) return null;          // 맨 윗사람은 결재자가 없어 요청을 만들 수 없다
    var emp = _getEmployeeById_(ids[0]), slot = ['팀장', '국장', '원장'].filter(function (k) { return cands[k].some(function (c) { return c.직원ID === ids[0]; }); })[0];
    return emp && slot ? { 직급코드: slot, 직급명: emp.직급 || slot, emp: emp } : null;
  }
  var ranks = getRankSystem(), byCode = {}; ranks.forEach(function (r) { byCode[r.직급코드] = r; });
  var myRank = _rankOf_(me, byCode), leads = safe_(getTeamLeads_) || {}, found = null;
  ranks.slice().sort(function (a, b) { return a.위계순위 - b.위계순위; }).forEach(function (r) {
    if (found || r.위계순위 <= myRank) return;
    var cand = String(r.직급명).indexOf('팀장') !== -1 ? (leads[me.팀] || null) : _firstByRank_(r.위계순위);
    if (cand && String(cand.직원ID) !== String(me.직원ID)) found = { 직급코드: r.직급코드, 직급명: r.직급명, emp: cand };
  });
  return found;
}

// 직급 방식 기관이면 결재 시작 직급 한 단계로 결재선을 만든다 — { cap, author, ln } 또는 null(직급 방식 아님). 못 읽으면 { error }.
function _drRankLine_(me, picks) {
  var org; try { org = _srOrg_(); } catch (e) { return { error: '조직설정을 읽지 못해 요청을 만들 수 없습니다. 잠시 뒤 다시 해 주세요.' }; }
  if (!org.rankOn) return null;
  var author = { id: me.직원ID, team: me.팀 || '', position: me.직급 || '' }, cap = '까지:' + org.start;
  if (_srRankIsTop_(org, author)) return { error: '결재권자(상위 직급)가 없어 요청을 만들 수 없습니다. 관리자에게 문의해 주세요.' };          // 맨 위 직급은 결재 없이 완료되어 버리므로 막는다
  return { cap: cap, ln: _srRankLine_(org, author, cap, _srRankEmp_(_getEmployees_()), picks) };
}

// 화면이 요청 전에 "누구에게 승인 요청이 가는지" 보여 주려고 부른다.
function getMedDeleteApprover() {
  var g = _requireStaff_(), me = g.employee;
  if (!me) return { ok: false, message: '직원 정보가 없는 계정은 삭제 요청을 만들 수 없습니다.' };
  var rk = _drRankLine_(me, null);
  if (rk) {
    if (rk.error) return { ok: false, message: rk.error };
    if (rk.ln.need.length) return { ok: true, 이름: '요청할 때 고릅니다', 직급: '', 고름: true };
    if (rk.ln.error || !rk.ln.ids.length) return { ok: false, message: rk.ln.error || '결재권자(상위 직급)가 없어 요청을 만들 수 없습니다. 관리자에게 문의해 주세요.' };
    var e0 = _getEmployeeById_(rk.ln.ids[0]);
    return { ok: true, 이름: e0 ? e0.이름 : '', 직급: rk.ln.rankOf[rk.ln.ids[0]] };
  }
  var ap = _drApprover_(me);
  if (!ap) return { ok: false, message: '결재권자(상위 직급)가 없어 요청을 만들 수 없습니다. 관리자에게 문의해 주세요.' };
  return { ok: true, 이름: ap.emp.이름, 직급: ap.직급명 };
}

// 삭제 요청 만들기 — 사유 필수.
function requestMedDelete(약물이력ID, 사유, picks) {
  var g = _requireStaff_(), me = g.employee;
  사유 = String(사유 == null ? '' : 사유).trim();
  if (!사유) return { success: false, message: '삭제 사유를 입력하세요.' };
  if (사유.length > 500) return { success: false, message: '삭제 사유는 500자까지 적을 수 있습니다.' };
  if (!me) return { success: false, message: '직원 정보가 없는 계정은 삭제 요청을 만들 수 없습니다.' };
  var med = _rows_(_medSheet_()).filter(function (r) { return String(r['약물이력ID']) === String(약물이력ID); })[0];
  if (!med) return { success: false, message: '약물 기록을 찾을 수 없습니다(이미 삭제됐을 수 있습니다).' };
  _requireMemberAccess_(med['회원ID']);
  var rk = _drRankLine_(me, null), ap = null;
  if (rk) {
    if (rk.error) return { success: false, message: rk.error };
    var pc = approvalPrecheck_(me.직원ID, rk.cap, picks); if (pc) return pc;          // 행을 쓰기 전에 막는다 — 고를 사람이 있으면 화면이 고르기 창을 띄운다
  } else {
    ap = _drApprover_(me);
    if (!ap) return { success: false, message: '결재권자(상위 직급)가 없어 요청을 만들 수 없습니다. 관리자에게 문의해 주세요.' };
    picks = {}; picks[ap.직급코드] = String(ap.emp.직원ID);
    try { approvalBuildCustom_(me.직원ID, picks); } catch (e) { return { success: false, message: String(e.message || e) }; }          // 요청 줄을 만들기 전에 결재선이 되는지 확인(예전엔 줄만 남고 결재가 안 붙을 수 있었다)
  }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _drSheet_(), dup = _rows_(sh).filter(function (r) {
      if (String(r['대상종류']) !== '약물이력' || String(r['대상ID']) !== String(약물이력ID)) return false;
      var j = _drJson_(r); return j && (j.state === '진행' || j.state === '상신');
    })[0];
    if (dup) return { success: false, message: '이미 삭제 요청이 진행 중입니다(승인 대기).' };
    var member = safe_(function () { return _getMemberUnsafe_(med['회원ID']); }) || {}, 회원명 = member.이름 || med['회원명'] || '';
    var 기간 = (_ymd_(med['시작일']) || '-') + ' ~ ' + (_ymd_(med['종료일']) || '복용중');
    var 내용 = [_medNameOf_(med['약물명']), med['용량'], med['복용법']].filter(function (x) { return String(x || '').trim(); }).join(' · ') + ' (' + 기간 + (med['변경유형'] ? ', ' + med['변경유형'] : '') + ')';
    var id = nextSeq_('DR'), 라벨 = 회원명 + ' · ' + _medNameOf_(med['약물명']) + ' 삭제 요청';
    _append_(sh, { 요청ID: id, 대상종류: '약물이력', 대상ID: String(약물이력ID), 회원ID: med['회원ID'], 회원명: 회원명, 대상내용: 내용, 사유: 사유,
      요청자ID: me.직원ID, 요청자명: me.이름, 요청일시: _drNow_(), 라벨: 라벨, 결재JSON: '', 결재상태: '', 처리결과: '', 처리일시: '' });
    var ref = _drRef_(id);
    ref.title = '약물 기록 삭제 요청';
    ref.summary = ['회원: ' + 회원명, '약물: ' + 내용, '요청자: ' + me.이름 + (me.팀 ? ' (' + me.팀 + ')' : ''), '삭제 사유: ' + 사유].join('\n');
    if (rk) {
      var rr = approvalSubmit_(ref, me.직원ID, rk.cap, picks), jj = _readApproval_(ref), c1 = jj && jj.line[1];
      return { success: true, 요청ID: id, 승인자: c1 ? (c1.원결재자명 || c1.name) : '', 승인자직급: c1 ? (c1.직급명 || '') : '', 상태: rr.status };
    }
    var r = approvalSubmitCustom_(ref, me.직원ID, picks);
    return { success: true, 요청ID: id, 승인자: ap.emp.이름, 승인자직급: ap.직급명, 상태: r.status };
  } finally { lock.releaseLock(); }
}

// 진행 중인 요청을 요청자(또는 관리자)가 거둔다 — 슬랙 메시지의 버튼도 '상신 취소됨'으로 바뀐다.
function cancelMedDeleteRequest(요청ID) {
  var g = _requireStaff_(), me = g.employee;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _drSheet_(), r = _rows_(sh).filter(function (x) { return String(x['요청ID']) === String(요청ID); })[0];
    if (!r) return { success: false, message: '요청을 찾을 수 없습니다.' };
    if (!g.superAdmin && (!me || String(r['요청자ID']) !== String(me.직원ID))) return { success: false, message: '요청한 본인(또는 관리자)만 취소할 수 있습니다.' };
    var ref = _drRef_(요청ID), j = _drJson_(r);
    if (!j || (j.state !== '진행' && j.state !== '상신')) return { success: false, message: '승인 대기 중인 요청이 아닙니다.' };
    var step = j.cursor;
    j.state = '회수'; j.withdrawnAt = _drNow_(); j.updatedAt = _drNow_();
    _writeApproval_(ref, j);
    _botResolve_(ref, step, '회수', '', '');
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 승인된 요청을 실제로 반영 — 약물 기록을 백업 탭으로 옮기고 지운다. 이미 처리했으면 아무것도 안 한다.
function _delReqApply_(요청ID) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _drSheet_(), r = _rows_(sh).filter(function (x) { return String(x['요청ID']) === String(요청ID); })[0];
    if (!r || String(r['결재상태']) !== '결재완료' || String(r['처리결과'] || '').trim()) return false;
    var msh = _medSheet_(), med = _rows_(msh).filter(function (x) { return String(x['약물이력ID']) === String(r['대상ID']); })[0], j = _drJson_(r) || {};
    var approver = ((j.line || []).filter(function (l) { return l.act === '승인'; }).pop() || {}).name || '';
    var result;
    if (!med) result = '대상 없음(이미 삭제됨)';
    else {
      var bk = _ensureSheet_(_ss_('개별지원_SS_ID'), DELREQ_BACKUP_, ['삭제일시', '요청ID', '회원ID', '회원명', '사유', '요청자', '승인자', '원본JSON']);
      var orig = {}; Object.keys(med).forEach(function (k) { if (k !== '_row') orig[k] = med[k] instanceof Date ? _ymd_(med[k]) : med[k]; });
      _append_(bk, { 삭제일시: _drNow_(), 요청ID: r['요청ID'], 회원ID: r['회원ID'], 회원명: r['회원명'], 사유: r['사유'], 요청자: r['요청자명'], 승인자: approver, 원본JSON: JSON.stringify(orig) });
      msh.deleteRow(med._row);
      result = '삭제됨';
    }
    _updateRow_(sh, r._row, { 처리결과: result, 처리일시: _drNow_() });
    return true;
  } finally { lock.releaseLock(); }
}
// 승인은 됐는데 아직 반영 안 된 요청을 모두 처리(트리거가 놓쳤을 때를 위한 보정).
function _delReqReconcile_() {
  var sh = _ss_('일지_SS_ID').getSheetByName(DELREQ_SHEET_);
  if (!sh || sh.getLastRow() < 2) return 0;
  var n = 0;
  _rows_(sh).forEach(function (r) { if (r['요청ID'] && String(r['결재상태']) === '결재완료' && !String(r['처리결과'] || '').trim()) { if (safe_(function () { return _delReqApply_(r['요청ID']); }) === true) n++; } });
  return n;
}

// 약물 목록에 붙일 요청 상태 — { 약물이력ID: { 요청ID, 상태('대기'|'반려'), 승인자, 사유, 반려사유, 내요청 } }
function _delReqStates_(me) {
  var sh = _ss_('일지_SS_ID').getSheetByName(DELREQ_SHEET_), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  _rows_(sh).forEach(function (r) {
    if (String(r['대상종류']) !== '약물이력' || !r['요청ID']) return;
    var j = _drJson_(r); if (!j) return;
    var cur = (j.line || [])[j.cursor] || {}, state = j.state === '진행' || j.state === '상신' ? '대기' : j.state === '반려' ? '반려' : '';
    if (!state) return;
    out[String(r['대상ID'])] = { 요청ID: r['요청ID'], 상태: state, 승인자: cur.name || '', 사유: r['사유'], 반려사유: state === '반려' ? (cur.opinion || '') : '', 요청자: r['요청자명'], 내요청: !!(me && String(r['요청자ID']) === String(me.직원ID)) };
  });
  return out;
}
