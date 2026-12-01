// =========================================================================
// 앱 안 결재 — 메일 알림(공용판 묶음 3, 2026-12-01, 규칙: APPROVAL_RULES.md 7절)
//   · 결재 차례가 오면 결재자에게, 최종 승인·반려는 신청자에게, 회수하면 그때 차례였던 결재자에게 1통.
//   · 메일에는 종류·한 줄 요약(사유 없음)·신청자 이름만. 휴가 사유·취소 사유·반려 사유는 넣지 않는다(사용자 확정).
//   · 메일이 실패해도 결재는 이미 저장되어 있다. 결과는 시트 `알림기록`(직원ID만, 이메일·내용 없음)에 남기고 apRetryMail 로 다시 보낸다.
//   · 아침 대기 모음 메일은 없다(사용자 확정).
// =========================================================================

var AP_MAIL_LOG = '알림기록';
var AP_MAIL_HEADERS = ['일시', '문서번호', '받는사람ID', '알림', '상태', '오류'];
var AP_EVENT_NAME = { request: '결재 요청', result: '결과', withdrawn: '회수' };

function _apEsc_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function _apAppUrl_() {
  try { var u = PropertiesService.getScriptProperties().getProperty('WEBAPP_URL'); if (u) return u; } catch (e) {}
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}
function _apMailLog_(docId, toId, event, status, err) {
  try {
    var sh = _ensureSheet_(AP_MAIL_LOG, AP_MAIL_HEADERS);
    var msg = String(err || '').replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+/g, '(이메일)').slice(0, 200);          // 오류 문구에 받는 사람 주소가 섞여 들어오면 지운다
    sh.appendRow([_apNow_(), docId, String(toId || ''), AP_EVENT_NAME[event] || event, status, msg]);          // 덧붙이기(잠금 밖에서 동시에 써도 줄을 덮지 않게)
  } catch (e) {}
}

// 받는 사람과 문구를 정한다 → { toId, subject, lead } | null. who = 회수 때 그때 차례였던 줄
function _apMailPlan_(event, rec, who) {
  var K = AP_KINDS[rec.kind] || {}, label = K.label || rec.kind;
  if (event === 'request') {
    var cur = rec.j.line[rec.j.cursor];
    if (!cur) return null;
    return { toId: cur.empId, subject: '결재 요청: ' + label + ' (' + rec.applicantName + ')', lead: rec.applicantName + ' 님의 ' + label + ' 결재 차례입니다.' };
  }
  if (event === 'result') {
    var ok = rec.j.state === '완료';
    return { toId: rec.applicantId, subject: label + ' ' + (ok ? '승인' : '반려'), lead: '신청하신 ' + label + '이(가) ' + (ok ? '승인' : '반려') + '되었습니다.' };
  }
  if (event === 'withdrawn' && who) {
    var hist = rec.history || [], byAdmin = hist.length && hist[hist.length - 1].act === '회수(관리)';          // 출근부 화면에서 담당자가 회수한 경우
    var by = byAdmin ? ((rec.j.withdrawn && rec.j.withdrawn.by) || '담당자') : rec.applicantName;
    return { toId: who.empId, subject: label + ' 회수 (' + rec.applicantName + ')', lead: by + ' 님이 결재 요청을 거둬들였습니다. 결재하지 않아도 됩니다.' };
  }
  return null;
}
function _apMailHtml_(plan, rec) {
  var K = AP_KINDS[rec.kind] || {}, url = _apAppUrl_();
  var summary = K.mailSummary ? K.mailSummary(rec.content) : (K.summary ? K.summary(rec.content) : '');          // 메일용 요약이 따로 있으면 그것(외근 업무 내용 등 빼기)
  return '<div style="font-family:sans-serif;max-width:560px;line-height:1.7;color:#1f2a4a">' +
    '<p>' + _apEsc_(plan.lead) + '</p>' +
    '<table style="border-collapse:collapse;font-size:14px">' +
    '<tr><td style="color:#64748b;padding:2px 12px 2px 0">종류</td><td>' + _apEsc_(K.label || rec.kind) + '</td></tr>' +
    '<tr><td style="color:#64748b;padding:2px 12px 2px 0">신청자</td><td>' + _apEsc_(rec.applicantName) + '</td></tr>' +
    (summary ? '<tr><td style="color:#64748b;padding:2px 12px 2px 0">내용</td><td>' + _apEsc_(summary) + '</td></tr>' : '') +
    '</table>' +
    (url ? '<p style="margin-top:18px"><a href="' + _apEsc_(url + '?go=approvals') + '" style="background:#3f6fe3;color:#fff;padding:9px 18px;border-radius:8px;text-decoration:none">앱에서 열기</a></p>' : '') +
    '<p style="color:#94a3b8;font-size:12px;margin-top:22px">' + _orgLabelHtml_() + ' 인사·회계에서 자동으로 보낸 메일입니다. 자세한 내용은 앱에서 확인하세요.</p></div>';
}

// 보내기. emp = _apEmployees_() 결과. 실패해도 오류를 던지지 않는다(결재는 이미 저장됨).
function _apNotify_(event, rec, emp, who) {
  var plan = null;
  try {
    plan = _apMailPlan_(event, rec, who);
    if (!plan) return false;
    var e = (emp || {})[plan.toId];
    if (!e || !e.email) { _apMailLog_(rec.docId, plan.toId, event, '실패', '직원명부에 이메일 없음'); return false; }
    if (MailApp.getRemainingDailyQuota() < 1) { _apMailLog_(rec.docId, plan.toId, event, '대기', '하루 발송 한도'); return false; }
    MailApp.sendEmail({ to: e.email, subject: '[' + _orgLabel_() + '] ' + plan.subject, htmlBody: _apMailHtml_(plan, rec), name: _orgLabel_() + ' 인사·회계' });
    _apMailLog_(rec.docId, plan.toId, event, '성공', '');
    return true;
  } catch (err) {
    _apMailLog_(rec.docId, plan ? plan.toId : '', event, '실패', (err && err.message) || err);
    return false;
  }
}

// 실패·대기 알림 다시 보내기(시간 트리거로 부를 예정 — 설치·업데이트 묶음에서 트리거를 만든다).
//   최근 3일, 같은 문서·받는 사람·알림에 '성공'이 없는 것만. 결재가 그 사이 더 진행됐으면(받는 사람이 지금 차례가 아니면) 보내지 않는다.
function apRetryMail(e) {
  // 웹 화면에서도 부를 수 있는 이름이라 막는다: 이 프로젝트의 실제 시간 트리거(e.triggerUid 가 트리거 목록에 있음)이거나, 마스터 관리자만.
  //   (시간 트리거에서 getActiveUser 가 빈 값인지는 공식 문서로 확인되지 않아 이메일에 기대지 않는다)
  var fromTrigger = false;
  try {
    if (e && e.triggerUid) fromTrigger = ScriptApp.getProjectTriggers().some(function (t) { return String(t.getUniqueId()) === String(e.triggerUid); }) === true;
  } catch (x) { fromTrigger = false; }
  if (!fromTrigger) {
    var em = ''; try { em = (Session.getActiveUser().getEmail() || '').trim(); } catch (x) {}
    if (!em || !isMaster_()) throw new Error('알림 다시 보내기는 마스터 관리자만 실행할 수 있습니다.');
  }
  var sh = _apSs_().getSheetByName(AP_MAIL_LOG);
  if (!sh || sh.getLastRow() < 2) return 0;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, AP_MAIL_HEADERS.length).getValues();
  var since = Utilities.formatDate(new Date(Date.now() - 3 * 86400000), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  var key = function (r) { return r[1] + '|' + r[2] + '|' + r[3]; };
  var okSet = {}, todo = {};
  rows.forEach(function (r) { if (r[4] === '성공') okSet[key(r)] = true; });
  rows.forEach(function (r) { if ((r[4] === '실패' || r[4] === '대기') && String(r[0]) >= since && !okSet[key(r)]) todo[key(r)] = r; });
  var emp = null, sent = 0, evOf = { '결재 요청': 'request', '결과': 'result', '회수': 'withdrawn' };
  var recs = {}; if (Object.keys(todo).length) _apAll_().forEach(function (x) { recs[x.docId] = x; });          // 한 번만 읽는다
  Object.keys(todo).forEach(function (k) {
    var r = todo[k], rec = recs[String(r[1])], ev = evOf[r[3]];
    if (!rec || !ev) return;
    if (ev === 'request' && (rec.j.state !== '진행' || String((rec.j.line[rec.j.cursor] || {}).empId) !== String(r[2]))) return;
    var who = ev === 'withdrawn' ? { empId: String(r[2]) } : null;
    emp = emp || _apEmployees_();
    if (_apNotify_(ev, rec, emp, who)) sent++;
  });
  return sent;
}
