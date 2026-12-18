// =========================================================================
// 앱 안 결재 — 시트 저장과 진행(공용판 묶음 3, 2026-12-01). 계산은 50_approval_core.js, 메일은 52_approval_notify.js.
//   시트 `결재진행`: 진행 중·끝난 앱 결재 한 건 = 한 줄(이력 보존). 끝나면 종류별 처리(AP_KINDS[종류].onDone)가 `결재문서`에 봇과 같은 줄을 남긴다.
//   시트 `결재대기`: 홈 화면의 '아직 끝나지 않은 신청' — 봇 pending.js 와 같은 칸(44_my.js _myPending_ 가 읽음).
//   모든 상태 변경은 스크립트 잠금 안에서 줄을 다시 읽고 한다(두 번 누르기·동시 결재 방지). 메일은 잠금을 푼 뒤 보낸다.
//   종류별 처리(onDone)가 중간에 실패하면 결재진행 줄은 바뀌지 않아 다시 시도할 수 있다 — 다만 onDone 이 이미 쓴 시트 줄은 남을 수 있으니
//   onDone 은 '확인 → 쓰기' 순서로, 쓰기는 가능한 한 마지막에 몰아서 할 것.
// =========================================================================

var AP_SHEET = '결재진행';
var AP_HEADERS = ['문서번호', '종류', '신청자ID', '신청자명', '팀', '직급', '상태', '내용JSON', '결재JSON', '이력JSON', '신청일시', '갱신일시'];
var AP_DOC_SHEET = '결재문서';
var AP_DOC_HEADERS = ['문서ID', '신청일시', '신청자ID', '신청자명', '팀', '직급', '문서종류', '유급구분', '시간외시간', '외근정보', '결재자', '결과', '결재일시', '반려사유', '비고', '상세JSON', '서명1', '서명2', '서명3', '서명4', '첨부', '캘린더ID'];
var AP_PENDING_SHEET = '결재대기';
var AP_PENDING_HEADERS = ['요청ID', '문서종류', '신청자ID', '신청자명', '내용', '현재결재자ID', '현재결재자명', '신청일시'];
var AP_ACT_NAME = { approve: '승인', reject: '반려', withdraw: '회수' };

function _apSs_() { return SpreadsheetApp.openById(SS_ID); }

// 직원명부 → { 직원ID: { id, name, team, position, email, active } }
function _apEmployees_() {
  var sh = _apSs_().getSheetByName('직원명부');
  var d = sh ? sh.getDataRange().getValues() : [];
  var map = {};
  d.slice(1).forEach(function (r) {
    var id = String(r[0] == null ? '' : r[0]).trim();
    if (!id) return;
    map[id] = { id: id, name: String(r[1] || '').trim(), team: String(r[8] || '').trim(), position: String(r[9] || '').trim(), email: String(r[11] || '').trim().toLowerCase(), active: _myActive_(r) };
  });
  return map;
}
function _apValid_(emp) { var v = {}; Object.keys(emp).forEach(function (id) { if (emp[id].active) v[id] = true; }); return v; }

// 결재문서 줄(머리글 뺀 값) — 부재 규칙(휴가 중인 결재자)을 볼 때 쓴다
function _apDocRows_() {
  var sh = _apSs_().getSheetByName(AP_DOC_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(16, Math.min(sh.getLastColumn(), AP_DOC_HEADERS.length))).getValues();
}
// 지금 차례에 부재 규칙을 적용한다(진행 중일 때만). applicant = {id, team, position}
//   직급 방식이면 윗사람 줄은 결재 시작 직급부터 위로(여럿인 직급은 문서의 j.picks, 없으면 그 직급은 건너뜀). 부재 엔진(50_)은 그대로.
function _apSettle_(j, applicant, emp) {
  if (!j || j.state !== '진행') return j;
  var org = _orgRules_();
  var chain = org.rank.on ? _orgRankChain_(applicant, emp, j.picks) : _apChainOf_(applicant.id, org.leaderOf(applicant.team), org.line, _apValid_(emp));
  var r = _apReroute_(j, chain, _apLeaveFacts_(_apDocRows_()), _apToday_(), emp);
  return r || j;
}

// ── 결재진행 시트 ──
function _apRecOf_(row, rowNum) {
  var p = function (s, d) { try { return JSON.parse(s); } catch (e) { return d; } };
  return {
    rowNum: rowNum, docId: String(row[0]), kind: String(row[1]), applicantId: String(row[2]), applicantName: String(row[3]),
    team: String(row[4] || ''), rank: String(row[5] || ''), state: String(row[6]), content: p(row[7], {}), j: p(row[8], null),
    history: p(row[9], []), applyTime: String(row[10] || ''), updatedAt: String(row[11] || '')
  };
}
function _apAll_() {
  var sh = _apSs_().getSheetByName(AP_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, AP_HEADERS.length).getValues()
    .map(function (r, i) { return _apRecOf_(r, i + 2); })
    .filter(function (x) { return x.docId && x.j; });
}
function _apFind_(docId) { return _apAll_().filter(function (x) { return x.docId === String(docId); })[0] || null; }
function _apSave_(rec) {
  var sh = _ensureSheet_(AP_SHEET, AP_HEADERS);
  var vals = [[rec.docId, rec.kind, rec.applicantId, rec.applicantName, rec.team || '', rec.rank || '', rec.j.state,
    JSON.stringify(rec.content || {}), JSON.stringify(rec.j), JSON.stringify(rec.history || []), rec.applyTime, rec.j.updatedAt || rec.applyTime]];
  var rowNum = rec.rowNum || 0;
  if (rowNum && String(sh.getRange(rowNum, 1).getValue()) !== rec.docId) rowNum = 0;          // 그 사이 줄이 움직였으면(사람이 정렬·삭제) 다시 찾는다
  if (!rowNum) { var f = _apFind_(rec.docId); rowNum = f ? f.rowNum : 0; }
  if (!rowNum) { sh.appendRow(vals[0]); rowNum = sh.getLastRow(); }          // 새 줄은 덧붙인다(끝 줄 번호를 미리 잡아 쓰지 않는다)
  sh.getRange(rowNum, 1, 1, AP_HEADERS.length).setNumberFormat('@').setValues(vals);          // 글자 그대로(날짜·숫자로 바뀌지 않게)
  rec.rowNum = rowNum;
}
function _apNewId_() {
  var taken = {}; _apAll_().forEach(function (x) { taken[x.docId] = true; });
  var base = 'RQ-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd-HHmmss');
  for (var i = 0; i < 50; i++) { var id = base + '-' + (100 + Math.floor(Math.random() * 900)); if (!taken[id]) return id; }
  throw new Error('신청 번호를 만들지 못했습니다.');
}

// ── 결재문서(봇과 같은 줄) — 종류별 onDone/onReject 가 부른다. objs = _apDocRow_ 에 넣을 값들(docId 는 여기서 만든다)
//   rec 를 주면 상세JSON 에 신청 번호(reqId)를 넣는다 → 같은 신청의 줄이 이미 있으면 다시 쓰지 않는 근거(_apDocHasReq_).
//   한 줄씩 appendRow 로 덧붙인다 — 슬랙 봇이 같은 시트에 덧붙이는 경우에도 서로의 줄을 덮어쓰지 않게.
//   종류별 처리(_apRunHook_ 로 부른 onDone·onReject) 안에서는 rec 를 넘기지 않아도 지금 처리 중인 신청 번호가 자동으로 들어간다.
var _AP_CUR_REQ_ = '';
function _apAppendDocRows_(objs, rec) {
  var sh = _ensureSheet_(AP_DOC_SHEET, AP_DOC_HEADERS);
  var taken = {};
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { taken[String(r[0])] = true; });
  var now = new Date(), ids = [], reqId = rec ? rec.docId : _AP_CUR_REQ_;
  objs.forEach(function (o) {
    var id = _apMakeDocId_(now, taken); taken[id] = true; ids.push(id);
    var detail = o.detailJson || '{}';
    if (reqId) { try { var d = JSON.parse(detail); d.reqId = reqId; detail = JSON.stringify(d); } catch (e) {} }
    sh.appendRow(_apDocRow_(Object.assign({}, o, { docId: id, detailJson: detail })));
  });
  return ids;
}
// 이 신청(RQ-…)으로 결재문서에 이미 줄을 썼는가 — 끝날 때 처리를 두 번 하지 않기 위해
function _apDocHasReq_(reqId) {
  var sh = _apSs_().getSheetByName(AP_DOC_SHEET);
  if (!sh || sh.getLastRow() < 2) return false;
  var needle = '"reqId":"' + reqId + '"';
  return sh.getRange(2, 16, sh.getLastRow() - 1, 1).getValues().some(function (r) { return String(r[0]).indexOf(needle) >= 0; });
}
// 종류별 처리 부르기 — 이미 결재문서에 이 신청의 줄이 있으면(앞선 실행이 쓰고 저장 전에 실패) 다시 하지 않는다
function _apRunHook_(K, name, rec, ctx) {
  if (!K || !K[name]) return;
  if (_apDocHasReq_(rec.docId)) return;
  _AP_CUR_REQ_ = rec.docId;
  try { K[name](rec, ctx); } finally { _AP_CUR_REQ_ = ''; }
}
// 이 결재 한 건으로 결재문서에 쓸 공통 값(결재자 칸·비고·결재일시)
function _apDocBase_(rec, result) {
  return {
    applyTime: rec.applyTime, applicantId: rec.applicantId, applicantName: rec.applicantName, team: rec.team, rank: rec.rank,
    approverName: _apApproverNames_(rec.j), result: result, approveTime: rec.j.updatedAt,
    rejectReason: result === '반려' ? (rec.j.line.filter(function (x) { return x.act === '반려'; })[0] || {}).opinion || '' : '',
    note: _apDelegationNote_(rec.j)
  };
}

// ── 결재대기(홈 화면) ──
function _apPendingPut_(rec, emp) {
  var sh = _ensureSheet_(AP_PENDING_SHEET, AP_PENDING_HEADERS);
  var cur = rec.j.line[rec.j.cursor] || {}, K = AP_KINDS[rec.kind] || {};
  var vals = [[rec.docId, K.label || rec.kind, rec.applicantId, rec.applicantName, K.summary ? K.summary(rec.content) : '', String(cur.empId || ''), cur.name || '', rec.applyTime]];
  // 줄을 지우지 않는다(봇 pending.js 와 같은 방식) — 지우면 아래 줄이 올라가 다른 쪽이 잡아 둔 줄 번호가 어긋난다. 빈 줄은 다시 쓴다.
  var last = sh.getLastRow(), at = 0, empty = 0;
  if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) { var v = String(r[0] || ''); if (v === rec.docId) at = i + 2; else if (!v && !empty) empty = i + 2; });
  var row = at || empty;
  if (!row) { sh.appendRow(vals[0]); row = sh.getLastRow(); }
  sh.getRange(row, 1, 1, AP_PENDING_HEADERS.length).setNumberFormat('@').setValues(vals);
}
function _apPendingRemove_(docId) {
  var sh = _apSs_().getSheetByName(AP_PENDING_SHEET);
  if (!sh || sh.getLastRow() < 2) return;
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r, i) {
    if (String(r[0]) === String(docId)) sh.getRange(i + 2, 1, 1, AP_PENDING_HEADERS.length).clearContent();          // 빈칸으로(줄은 남김)
  });
}
// 신청한 사람이 결재선 맨 위인가 — 그때만 '본인 전결'. (결재선이 없으면 자기 팀 팀장일 때) 직급 방식은 직급 목록의 맨 위 직급일 때.
function _apIsTop_(me) {
  var org = _orgRules_(), line = org.line || [];
  if (org.rank.on) return _orgRankIsTop_(me);
  return line.length ? String(line[line.length - 1]) === String(me.id) : String(org.leaderOf(me.team)) === String(me.id);
}

// ── 신청(종류별 신청 함수가 부른다). me = _myEmp_() 결과 { id, name, team, position }
function _apStart_(kind, me, content, picks) {
  if (!AP_KINDS[kind]) throw new Error('알 수 없는 문서 종류입니다: ' + kind);
  if (_appEdition_() === 'slack') return { success: false, message: '이 기관은 슬랙 결재 앱으로 신청합니다. 슬랙에서 신청해 주세요.' };          // 슬랙판: 신청 길은 슬랙 하나(이미 올라와 있던 앱 결재는 결재함에서 끝까지 처리 가능)
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { success: false, message: '다른 결재가 처리 중입니다. 잠시 뒤 다시 해 주세요.' };
  var r;
  try { r = _apStartCore_(kind, me, content, picks); } finally { lock.releaseLock(); }
  if (r.rec && r.rec.j.state === '진행') _apNotify_('request', r.rec, r.emp);          // 메일은 잠금을 푼 뒤
  return r.out;
}
// 신청의 본체 — 부르는 쪽이 이미 스크립트 잠금을 잡고 있어야 한다(출근부 확정처럼 자기 잠금 안에서 결재를 시작하는 경우).
//   메일은 보내지 않는다: 돌려받은 rec·emp 로 잠금을 푼 뒤 _apNotify_('request', rec, emp) 를 부를 것. → { out: 화면에 줄 결과, rec, emp }
//   picks = {직급: 직원ID} — 직급 방식에서 같은 직급에 후보가 여럿일 때 신청자가 고른 결재자(서버가 후보 안인지 다시 확인, 결재JSON 의 picks 로 남긴다).
function _apStartCore_(kind, me, content, picks) {
  var K = AP_KINDS[kind];
  if (!K) throw new Error('알 수 없는 문서 종류입니다: ' + kind);
  var fail = function (m) { return { out: { success: false, message: m } }; };
  if (!_orgRead_()) return fail('조직 설정을 저장하기 전에는 결재를 올릴 수 없습니다. 설정 › 조직 설정에서 팀장과 결재선을 저장해 주세요.');
  if (JSON.stringify(content || {}).length > 20000) return fail('내용이 너무 깁니다. 줄여서 다시 신청해 주세요.');          // 시트 한 칸 한도(5만 자) 안쪽
  var bad = K.validate ? K.validate(content, me) : '';          // 잠금 안에서 확인(잔여 등은 동시에 두 건을 내면 어긋날 수 있다)
  if (bad) return fail(bad);
  var emp = _apEmployees_();
  var ln = _orgLineFor_(me, K.doc, emp, picks);          // 직급 방식이면 직급 규칙, 아니면 옛 결재선
  if (ln.error) return fail(ln.error);
  var approvers = ln.ids;
  // 결재자가 없을 때 본인 전결은 결재선 맨 위 사람만. 그 밖(팀장 미지정·결재선 사람 퇴사 등)은 봇처럼 막는다(자동 승인 방지).
  if (!approvers.length && !_apIsTop_(me)) return fail(_orgRules_().rank.on ? '결재자를 찾을 수 없습니다. 설정 › 조직 설정의 직급과 직원 정보(직급)를 확인해 주세요.' : '결재자를 찾을 수 없습니다. 설정 › 조직 설정의 팀장과 결재선을 확인해 주세요.');
  var now = _apNow_();
  var j0 = _apNewJson_(me, approvers, emp, now);
  if (_orgRules_().rank.on) j0.picks = ln.used;          // 고른 결재자(없으면 빈 칸) — 부재 규칙이 윗사람을 찾을 때 쓴다
  var j = _apSettle_(j0, me, emp);
  var rec = { docId: _apNewId_(), kind: kind, applicantId: me.id, applicantName: me.name, team: me.team || '', rank: me.position || '',
    content: content, j: j, history: [{ at: now, by: me.id, act: '신청' }], applyTime: now };
  if (j.state === '완료') { _apRunHook_(K, 'onDone', rec, { emp: emp }); rec.history.push({ at: now, by: me.id, act: '본인 전결' }); }
  _apSave_(rec);
  if (K.onChange) K.onChange(rec, j.state === '완료' ? 'done' : 'start');          // 종류별 '단계가 바뀔 때' 처리(출근부 시트 맞추기 등)
  if (j.state === '진행') _apPendingPut_(rec, emp);
  var cur = rec.j.line[rec.j.cursor] || {};
  return { out: { success: true, docId: rec.docId, state: rec.j.state, approver: rec.j.state === '진행' ? cur.name : '', self: !!rec.j.self }, rec: rec, emp: emp };
}
// 관리자가 결재 중인 문서를 닫는다(출근부 결재 회수 등 — 첫 승인 전 규칙과 무관). 잠금 안에서 부른다. → 닫은 rec 와 그때 차례였던 줄(알림용) | null
function _apCloseByAdmin_(docId, byName, reason) {
  var rec = _apFind_(docId);
  if (!rec || rec.j.state !== '진행') return null;
  var who = rec.j.line[rec.j.cursor];
  var now = _apNow_(), j = _apClone_(rec.j);
  j.state = '회수'; j.withdrawn = { at: now, by: String(byName || ''), reason: String(reason || '').slice(0, 200) }; j.updatedAt = now;
  rec.j = j;
  rec.history.push({ at: now, by: String(byName || ''), act: '회수(관리)' });
  _apSave_(rec);
  _apPendingRemove_(rec.docId);
  return { rec: rec, who: who };
}

// ── 승인·반려·회수(화면에서 부름). expectedCursor = 화면이 보고 있던 차례
function approvalAct(docId, action, opinion, expectedCursor) {
  if (!AP_ACT_NAME[action]) return { success: false, message: '알 수 없는 동작입니다.' };
  if (action !== 'withdraw' && (expectedCursor == null || expectedCursor === '')) return { success: false, message: '화면을 새로고침한 뒤 다시 해 주세요.' };          // 승인·반려는 화면이 본 차례가 꼭 있어야 한다
  var me = _myEmp_();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { success: false, message: '다른 결재가 처리 중입니다. 잠시 뒤 다시 해 주세요.' };
  var rec, emp, event, before;
  try {
    rec = _apFind_(docId);
    if (!rec) return { success: false, message: '문서를 찾을 수 없습니다.' };
    var K = AP_KINDS[rec.kind];
    if (!K) return { success: false, message: '이 문서 종류는 이 앱에서 처리할 수 없습니다.' };
    var t = _apTransition_(rec.j, action, me.id, opinion, _apNow_(), expectedCursor);          // 먼저 '내 차례인가'(남에게 다시 확인 결과를 보이지 않게)
    if (!t.ok) return { success: false, message: t.error, code: t.code };
    if (action === 'approve' && K.recheck) { var why = K.recheck(rec); if (why) return { success: false, message: why }; }
    emp = _apEmployees_();
    before = rec.j;
    event = t.event;
    var team = (emp[rec.applicantId] || {}).team || rec.team;          // 부재 규칙은 지금 팀 기준(봇과 같음)
    var j = event === 'next' ? _apSettle_(t.j, { id: rec.applicantId, team: team, position: (emp[rec.applicantId] || {}).position || rec.rank }, emp) : t.j;
    var done = Object.assign({}, rec, { j: j });
    if (event === 'done') _apRunHook_(K, 'onDone', done, { emp: emp });
    if (event === 'rejected') _apRunHook_(K, 'onReject', done, { emp: emp });
    rec.j = j;
    rec.history.push({ at: j.updatedAt, by: me.id, act: AP_ACT_NAME[action] });
    _apSave_(rec);
    if (K.onChange) { try { K.onChange(rec, event); } catch (e) { console.error('결재 onChange 실패 ' + rec.docId + ': ' + e); } }          // 종류별 '단계가 바뀔 때' 처리(출근부 시트 맞추기 등) — 실패해도 결재는 저장됐으므로 이어 가고, 종류 쪽이 읽을 때 다시 맞춘다(_acState_)
    if (event === 'next') _apPendingPut_(rec, emp); else _apPendingRemove_(rec.docId);
  } finally { lock.releaseLock(); }
  if (event === 'next') _apNotify_('request', rec, emp);
  else if (event === 'done' || event === 'rejected') _apNotify_('result', rec, emp);
  else if (event === 'withdrawn') _apNotify_('withdrawn', rec, emp, before.line[before.cursor]);
  return { success: true, state: rec.j.state, event: event };
}

// ── 신청 화면용 결재선 미리보기 — 직급 방식이면 { rank:true, steps:[{rank, name, candidates:[{id,name,team}]}] }(candidates 가 있으면 신청자가 고른다), 아니면 { rank:false }
//   doc = 조직 설정의 문서 이름('휴가'·'외근'·'출근부 확정' …). 신청할 때 picks {직급: 직원ID} 로 돌려받고 서버가 후보 안인지 다시 확인한다.
function getApprovalPreview(doc) {
  var me = _myEmp_();
  return _orgPreviewFor_(me, String(doc || ''), _apEmployees_());
}

// ── 결재함(화면) — 내가 결재할 것 / 내가 올린 것(최근 50건)
function getMyApprovals() {
  var me = _myEmp_();
  var all = _apAll_();
  var view = function (x, withDetail) {
    var K = AP_KINDS[x.kind] || {}, cur = x.j.line[x.j.cursor] || {};
    return {
      id: x.docId, kind: x.kind, label: K.label || x.kind, summary: K.summary ? K.summary(x.content) : '',
      detail: withDetail && K.detail ? K.detail(x.content) : '',
      applicantName: x.applicantName, applyTime: x.applyTime, state: x.j.state, cursor: x.j.cursor, self: !!x.j.self,
      current: x.j.state === '진행' ? (cur.name || '') : '',
      line: x.j.line.map(function (l) { return { name: l.name, act: l.act, at: l.at, opinion: l.opinion || '' }; }),
      canWithdraw: x.applicantId === me.id && x.j.state === '진행' && !x.j.line.slice(1).some(function (l) { return l.act === '승인'; })
    };
  };
  return {
    toMe: all.filter(function (x) { return x.j.state === '진행' && String((x.j.line[x.j.cursor] || {}).empId) === me.id; }).map(function (x) { return view(x, true); }),
    mine: all.filter(function (x) { return x.applicantId === me.id; }).slice(-50).reverse().map(function (x) { return view(x, true); })
  };
}
