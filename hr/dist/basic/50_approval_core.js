// =========================================================================
// 앱 안 결재 — 엔진의 순수 계산(공용판 묶음 3, 2026-12-01). 규칙은 저장소의 APPROVAL_RULES.md.
//   이 파일은 시트·메일을 만지지 않는다(시험하기 쉽게). 시트는 51_approval_store.js, 메일은 52_approval_notify.js.
//
//   결재JSON — 출근부확정 시트와 같은 구조:
//     { state: '진행'|'완료'|'반려'|'회수', cap: '', cursor, updatedAt, self?, withdrawn?,
//       line: [{ step, 직급코드, empId, name, act: '작성'|'대기'|'승인'|'반려', at, opinion, 원결재자ID?, 원결재자명?, 대리? }] }
//     line[0] = 신청한 사람. cursor = 지금 결재할 줄(끝나면 line.length). self = 결재할 윗사람이 없어 '본인 전결'로 끝난 문서.
//
//   부재 규칙(위임 → 전결)은 슬랙 결재 봇 line.js 를 그대로 옮겼다 — 바꿀 땐 두 곳을 같이(sunrising-common-tests 가 두 코드를 대조).
// =========================================================================

// 문서 종류별 처리. 53_ 이후 파일이 등록한다.
//   { doc: 조직 설정의 문서 이름(결재선 단계), label: 화면·메일 이름, summary(content) → 한 줄 요약(사유 넣지 말 것),
//     validate?(content, me) → 오류 문구|'' , onDone(rec, ctx), onReject?(rec, ctx) }
var AP_KINDS = {};

function _apNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function _apToday_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _apClone_(o) { return JSON.parse(JSON.stringify(o)); }

// 새 결재 — author = {id, name, position}, approverIds = 결재자 직원ID 순서, emp = {직원ID: {name, position}}
//   결재할 윗사람이 없으면(결재선 맨 위) 바로 완료하고 self 표시(사용자 확정 2026-12-01: 바로 승인, '본인 전결').
function _apNewJson_(author, approverIds, emp, now) {
  var line = [{ step: 0, 직급코드: author.position || '', empId: String(author.id), name: author.name || String(author.id), act: '작성', at: now, opinion: '' }];
  (approverIds || []).forEach(function (id, i) {
    var e = emp[id] || {};
    line.push({ step: i + 1, 직급코드: e.position || '', empId: String(id), name: e.name || String(id), act: '대기', at: '', opinion: '' });
  });
  if (line.length === 1) return { state: '완료', cap: '', line: line, cursor: 1, updatedAt: now, self: true };
  return { state: '진행', cap: '', line: line, cursor: 1, updatedAt: now };
}

// 상태 바꾸기 — 승인(approve)·반려(reject)·회수(withdraw). 원본은 바꾸지 않고 새 결재JSON 을 돌려준다.
//   expectedCursor: 화면이 보고 있던 차례. 그 사이 다른 사람이 처리했으면 거절(두 번 누르기·늦은 화면 방지).
//   → { ok:true, j, event:'next'|'done'|'rejected'|'withdrawn' } | { ok:false, error, code }
function _apTransition_(j, action, actorId, opinion, now, expectedCursor) {
  if (!j || !Array.isArray(j.line) || !j.line.length) return { ok: false, error: '결재 정보를 읽을 수 없습니다.', code: 'bad' };
  var me = String(actorId || '');
  if (action === 'approve' || action === 'reject') {
    if (j.state !== '진행') return { ok: false, error: '이미 끝난 결재입니다.', code: 'closed' };
    if (expectedCursor != null && expectedCursor !== '' && Number(expectedCursor) !== Number(j.cursor)) return { ok: false, error: '그 사이 결재가 진행되었습니다. 새로고침해 주세요.', code: 'stale' };
    var cur = j.line[j.cursor];
    if (!cur || String(cur.empId) !== me) return { ok: false, error: '지금 결재할 차례가 아닙니다.', code: 'not-turn' };
    var n = _apClone_(j), c = n.line[n.cursor];
    c.act = action === 'approve' ? '승인' : '반려';
    c.at = now;
    c.opinion = String(opinion == null ? '' : opinion).replace(/[\r\n]+/g, ' ').trim().slice(0, 500);
    n.updatedAt = now;
    if (action === 'reject') { n.state = '반려'; return { ok: true, j: n, event: 'rejected' }; }
    n.cursor += 1;
    if (n.cursor >= n.line.length) { n.state = '완료'; return { ok: true, j: n, event: 'done' }; }
    return { ok: true, j: n, event: 'next' };
  }
  if (action === 'withdraw') {
    if (j.state !== '진행') return { ok: false, error: '이미 끝난 결재는 회수할 수 없습니다.', code: 'closed' };
    if (String(j.line[0].empId) !== me) return { ok: false, error: '신청한 사람만 회수할 수 있습니다.', code: 'not-author' };
    if (j.line.slice(1).some(function (x) { return x.act === '승인'; })) return { ok: false, error: '이미 승인한 사람이 있어 회수할 수 없습니다(첫 승인 전까지만).', code: 'approved' };
    var w = _apClone_(j);
    w.state = '회수'; w.withdrawn = { at: now, by: me }; w.updatedAt = now;
    return { ok: true, j: w, event: 'withdrawn' };
  }
  return { ok: false, error: '알 수 없는 동작입니다.', code: 'bad' };
}

// 결재문서 '결재자' 칸 — 결재한 사람을 순서대로 'A > B'. 본인 전결이면 '본인 전결'.
//   봇과 같게: 이름 뒤 ' (대결)'·' (전결)' 꼬리는 떼고(그 내용은 비고 칸에), 반려 줄에는 반려한 사람 한 명만.
function _apPlainName_(s) { return String(s || '').replace(/ \((대결|전결)\)$/, ''); }
function _apApproverNames_(j) {
  if (j.self) return '본인 전결';
  if (j.state === '반려') return _apPlainName_((j.line.filter(function (x) { return x.act === '반려'; })[0] || {}).name);
  return j.line.slice(1).filter(function (x) { return x.act === '승인'; }).map(function (x) { return _apPlainName_(x.name); }).join(' > ');
}
// 글자 칸이 = + - @ 로 시작하면 시트가 수식으로 읽는다 → 앞에 ' 를 붙여 글자로 둔다(시트에는 ' 없이 원래 글자로 저장된다)
function _apSafeCell_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }
// 결재문서 '비고' 칸 — 위임·전결로 바뀐 단계(봇 noteOf 와 같은 문구)
function _apDelegationNote_(j) {
  return j.line.slice(1).filter(function (x) { return x.원결재자명 && x.대리; }).map(function (x) {
    var to = String(x.name).replace(/ \((대결|전결)\)$/, '');
    return x.대리 === '위임' ? '위임: ' + x.원결재자명 + ' → ' + to : '전결: ' + x.원결재자명 + ' 부재 → ' + to;
  }).join(' / ');
}

// 결재문서 한 줄(A~V) — 슬랙 봇 appendApprovalRow 와 같은 칸 순서. 읽는 쪽(28·31·32·33·34·36·37·39·44 등)이 칸 번호로 읽는다.
function _apDocRow_(x) {
  var s = _apSafeCell_;
  return [x.docId, x.applyTime, x.applicantId, s(x.applicantName), s(x.team || ''), s(x.rank || ''), x.docType, x.paid || '', x.otHours === 0 ? 0 : (x.otHours || ''),
    s(x.fieldwork || ''), s(x.approverName || ''), x.result, x.approveTime || '', s(x.rejectReason || ''), s(x.note || ''), x.detailJson || '',
    '', '', '', '', s(x.attachments || ''), x.calendarEventId || ''];
}
// 문서번호 — 봇과 같은 'AP-연월일-시분초'. 같은 초에 이미 있으면 '-2', '-3' … 을 붙인다(봇은 겹칠 수 있었다).
function _apMakeDocId_(date, taken) {
  var base = 'AP-' + Utilities.formatDate(date, 'Asia/Seoul', 'yyyyMMdd-HHmmss');
  if (!taken[base]) return base;
  for (var n = 2; n < 1000; n++) if (!taken[base + '-' + n]) return base + '-' + n;
  throw new Error('문서번호를 만들지 못했습니다.');
}

// ───────────── 부재 규칙(슬랙 결재 봇 line.js 를 옮김) ─────────────
// 결재문서 줄들(머리글 뺀 값) → 하루 종일 휴가(일단위, 승인)와 그때 고른 위임
function _apLeaveFacts_(rows) {
  var list = [];
  (rows || []).forEach(function (r) {
    if (String(r[6] || '') !== '휴가' || String(r[11] || '') !== '승인') return;
    var d = {};
    try { d = JSON.parse(r[15] || '{}'); } catch (e) { return; }
    if (d.form !== '일단위') return;
    var days = String(d.period || '').match(/\d{4}-\d{2}-\d{2}/g);
    if (!days) return;
    list.push({ id: String(r[2] || ''), from: days[0], to: days[1] || days[0], delegate: String(d.delegateTo || '') });
  });
  var on = function (id, date) { return list.filter(function (x) { return x.id === id && x.from <= date && date <= x.to; }); };
  return {
    absent: function (id, date) { return on(id, date).length > 0; },
    delegateOf: function (id, date) { return (on(id, date).filter(function (x) { return x.delegate; })[0] || {}).delegate || ''; }
  };
}
// 신청자의 윗사람 사슬 { chain: 아래→위, base: 그중 팀장 칸 수 } — 봇 buildLine 의 chain·base 와 같다.
//   leaderId = 신청자 팀의 팀장, line = 조직 설정 결재선, valid = {직원ID: true}(재직)
function _apChainOf_(authorId, leaderId, line, valid) {
  var me = String(authorId);
  var ok = function (id) { return !!id && id !== me && !!valid[id]; };
  var full = [leaderId || ''].concat(line || []);
  return { chain: full.filter(ok), base: ok(full[0]) ? 1 : 0 };
}
// 이 결재자 대신 실제로 받을 사람 → { id, how: ''|'위임'|'전결' }
function _apSubstitute_(startId, line, facts, date, applicantId, valid) {
  var seen = {}; seen[startId] = true;
  var usable = function (id) { return !!id && !seen[id] && id !== applicantId && (!valid || !!valid[id]); };
  var pos = line.chain.indexOf(startId) >= 0 ? line.chain.indexOf(startId) : line.base - 1;
  var cur = startId, how = '';
  for (var hop = 0; hop < 6; hop++) {
    var next = facts.delegateOf(cur, date), kind = '위임';
    if (!usable(next)) {
      if (!facts.absent(cur, date)) break;
      next = null;
      for (var i = 0; i < line.chain.length; i++) { if (i > pos && usable(line.chain[i])) { next = line.chain[i]; break; } }
      kind = '전결';
      if (!next) break;
    }
    seen[next] = true; cur = next; how = kind;
    pos = Math.max(pos, line.chain.indexOf(next));
  }
  return { id: cur, how: how };
}
// 결재자 목록 ids 의 step 차례 → { step, id, how }. 대신 받을 사람이 뒤 단계에 있으면 그 단계로 넘어간다.
function _apPickStep_(ids, step, line, facts, date, applicantId, valid) {
  var r = _apSubstitute_(ids[step], line, facts, date, applicantId, valid);
  var later = r.id === ids[step] ? -1 : ids.indexOf(r.id, step + 1);
  if (later < 0) return { step: step, id: r.id, how: r.how };
  var n = _apPickStep_(ids, later, line, facts, date, applicantId, valid);
  return { step: n.step, id: n.id, how: r.how };
}
// 지금 차례에 부재 규칙을 적용한 새 결재JSON, 바꿀 것이 없으면 null. emp = {직원ID: {name, active}}
function _apReroute_(j, line, facts, date, emp) {
  var at = j.cursor, ids = j.line.map(function (x) { return String(x.empId); });
  if (!(j.state === '진행' && at >= 1 && at < ids.length)) return null;
  var valid = {}; Object.keys(emp).forEach(function (id) { if (emp[id].active !== false) valid[id] = true; });
  var r = _apPickStep_(ids, at, line, facts, date, ids[0], valid);
  if (r.step === at && r.id === ids[at]) return null;
  var next = _apClone_(j), first = next.line[at];
  next.line.splice(at, r.step - at);          // 뒤 단계 사람에게 바로 가면 그 사이 단계는 뺀다
  var cur = next.line[at], original = r.step > at ? first : cur;
  cur.원결재자ID = original.원결재자ID || String(original.empId);
  cur.원결재자명 = original.원결재자명 || original.name;
  cur.대리 = r.how;
  if (String(cur.empId) !== r.id) {
    var e = emp[r.id];
    cur.empId = r.id;
    cur.name = (e ? e.name : r.id) + ' (' + (r.how === '위임' ? '대결' : '전결') + ')';
  }
  return next;          // 봇과 같게 step 번호는 다시 매기지 않는다(대리 칸만 더함 — 비고 문구용)
}
