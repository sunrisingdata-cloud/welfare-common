// ============================================================================
// 회원 연간 제출 서류 현황 + 주치의 편지 작성 현황 + 미수령 알림 (2026-11-24, 사용자 요청)
//   · 회원이 1년에 꼭 내야 하는 서류를 놓치지 않게: 서류 6종의 수령 여부를 회원별로 한 표에서 보고, 담당자가 체크(수령일)한다.
//       의뢰서(주치의에게 받는 종이 서류) · 가족협약서 · 개인정보동의서 · AI 활용 동의서 · 수급증명서(수급자격이 있는 회원만) · 재등록신청서
//     가족협약서·개인정보동의서·AI 활용 동의서·재등록신청서는 앞으로 전자로 제출받을 예정이다 — 전자 제출이 생기면 이 시트의 방식='전자' 줄로 자동 채워지게 하려고
//     시트에 방식·연결문서ID 칸을 미리 두었다(지금은 모두 종이로 받은 것을 담당자가 체크). 의뢰서·수급증명서는 계속 종이라 체크만 한다.
//   · 주치의 편지(주치의 연락 일지)는 우리가 보내는 것이라 체크가 아니라 올해 작성한 일지가 있는지로 본다(건수·마지막 연락일).
//   · 기한: 해마다 1월 31일(= 2월 전)까지 받아 체크. 알림(서류 미수령만): 3월 첫째 월요일 → 그 회원의 담당자, 4월 첫째 월요일 → 담당자 + 그 팀 팀장. 알림은 봇 개인 DM(안 가면 메일).
//   · 시트 `회원서류`(개별지원_SS_ID): 기록ID | 회원ID | 연도 | 서류 | 수령일 | 방식(종이·전자) | 연결문서ID | 확인자ID | 확인일시 | 비고. (회원, 연도, 서류)당 한 줄.
//     `회원서류이력`: 누가 언제 체크·취소했는지.
//   · 편집기 1회: 시작_서류알림트리거() — 매일 아침 확인해 3월·4월 첫째 월요일(그 주 안에 놓쳤으면 따라잡기)에 한 번씩 보낸다. 미리보기_서류알림('yyyy-MM-dd') 는 보내지 않고 대상만 본다.
// ============================================================================

var _MDOC_HEAD_ = ['기록ID', '회원ID', '연도', '서류', '수령일', '방식', '연결문서ID', '확인자ID', '확인일시', '비고'];
var _MDOC_LOG_HEAD_ = ['일시', '회원ID', '연도', '서류', '내용', '처리자ID'];
var _MDOC_TYPES_ = [
  { key: '의뢰서', 방식: '종이', 설명: '주치의에게 받는 서류' },
  { key: '가족협약서', 방식: '전자', 설명: '링크·패드로 전자 제출' },
  { key: '개인정보동의서', 방식: '전자', 설명: '링크·패드로 전자 제출' },
  { key: 'AI 활용 동의서', 방식: '전자예정', 설명: '전자 제출 예정' },
  { key: '수급증명서', 방식: '종이', 설명: '수급자격이 있는 회원만', 수급자만: true },
  { key: '재등록신청서', 방식: '전자', 설명: '링크·패드로 전자 제출' }
];
function _mdocSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원서류', _MDOC_HEAD_); }
function _mdocLogSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원서류이력', _MDOC_LOG_HEAD_); }
function _mdocTypeOf_(key) { return _MDOC_TYPES_.filter(function (t) { return t.key === key; })[0] || null; }

// 직급 구분 — master(최고관리자·행정담당자) / dir(국장 이상) / lead(팀장) / staff
function _mdocRanks_() {
  var lead = 0, guk = 0;
  (safe_(getRankSystem) || []).forEach(function (r) {
    var n = String(r.직급명 || '');
    if (n.indexOf('부') === 0) return;
    if (n.indexOf('팀장') !== -1) lead = Math.max(lead, Number(r.위계순위) || 0);
    if (n.indexOf('국장') !== -1) guk = guk ? Math.min(guk, Number(r.위계순위) || guk) : (Number(r.위계순위) || 0);
  });
  return { lead: lead, guk: guk };
}
function _mdocLevel_(g) {
  if (!g) return '';
  if (g.superAdmin) return 'master';
  var e = g.employee; if (!e) return '';
  if (e.행정담당자) return 'master';
  var nr = _srRoleFor_(e);          // 조직설정 기준(31_org_approval.js): 결재선 = dir, 팀장 = lead. 없으면 아래 옛 직급 규칙, 읽기 실패면 staff
  if (nr) return nr._error ? 'staff' : nr.level;
  var rk = _mdocRanks_(), my = 0;
  (safe_(getRankSystem) || []).forEach(function (r) { if (r.직급코드 === e.직급코드) my = Number(r.위계순위) || 0; });
  if (rk.guk && my >= rk.guk) return 'dir';
  if (rk.lead && my >= rk.lead) return 'lead';
  return 'staff';
}
// 서류 현황에서 보이는 범위(2026-11-28 사용자 결정): 직원 = 내 담당 회원('own') · 팀장 = 우리 팀('team') · 국장·원장 = 전체('all').
//   시스템 관리자와 행정담당자(권한 '관리자')도 전체 — 행정 팀장은 전 회원의 서류 수합을 챙기므로 권한 '관리자'를 준다.
function _mdocScope_(lv) { return lv === 'master' || lv === 'dir' ? 'all' : lv === 'lead' ? 'team' : 'own'; }
function _mdocSees_(scope, me, row) {
  if (scope === 'all') return true;
  if (String(row.담당자ID) === String(me.직원ID || '') && row.담당자ID) return true;
  return scope === 'team' && !!row.팀 && _srTeamIn_(me, row.팀);
}
// 회원의 팀 — 회원 정보의 소속 팀, 없으면 담당자의 팀
function _mdocTeamOf_(m, ownerEmp) { return String(m['소속팀'] || '').trim() || (ownerEmp && ownerEmp.팀 ? String(ownerEmp.팀) : ''); }
// 이 사람이 이 회원의 서류를 체크할 수 있나 — 최고관리자·행정담당자·국장 이상, 그 팀의 팀장, 담당자 본인
function _mdocCanEdit_(g, m, team) {
  var lv = _mdocLevel_(g); if (lv === 'master' || lv === 'dir') return true;
  var e = g.employee; if (!e) return false;
  if (String(m['담당자'] || '') === String(e.직원ID)) return true;
  return lv === 'lead' && !!team && _srTeamIn_(e, team);
}
function _mdocIsRecipient_(m) { return /기초생활|차상위/.test(String(m['수급자격'] || '')); }
function _mdocDue_(year) { return year + '-01-31'; }

// 해마다 3월·4월의 첫째 월요일 (month: 1~12)
function _mdocFirstMonday_(year, month) {
  var d = new Date(Date.UTC(year, month - 1, 1));
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// ── 현황 읽기 ───────────────────────────────────────────────────────────────
// 올해 서류 줄 → { '회원ID|서류': row }
function _mdocRowsOf_(year) {
  var out = {};
  _rows_(_mdocSheet_()).forEach(function (r) {
    if (!r['기록ID'] || String(r['연도']) !== String(year)) return;
    out[String(r['회원ID']) + '|' + String(r['서류'])] = r;
  });
  // 전자로 제출된 서류(84_member_submit.js 의 서류요청)도 '받음'으로 겹쳐 읽는다 — 종이로 체크한 줄이 이미 있으면 그것이 우선. 읽기에 실패해도 현황은 그대로 뜬다.
  safe_(function () {
    _dreqRows_().forEach(function (q) {
      if (String(q['상태']) !== '제출' || String(q['연도']) !== String(year)) return;
      var k = String(q['회원ID']) + '|' + String(q['서류']); if (out[k]) return;
      out[k] = { '기록ID': '', '수령일': String(_ymd_(q['제출일시']) || ''), '방식': '전자', '연결문서ID': String(q['요청ID']), '비고': '전자 제출' };
    });
  });
  return out;
}
// 올해 주치의 연락(주치의 편지) 일지 → { 회원ID: {건수, 마지막일} }
function _mdocDoctorOf_(year) {
  var out = {};
  safe_(function () {
    _rows_(_indSheet_('주치의연락')).forEach(function (r) {
      var id = String(r['회원ID'] || '').trim(); if (!id) return;
      var d = String(_ymd_(r['일시']) || ''); if (d.slice(0, 4) !== String(year)) return;
      var o = out[id] = out[id] || { 건수: 0, 마지막일: '' };
      o.건수++; if (d > o.마지막일) o.마지막일 = d;
    });
  });
  return out;
}
// 대상 회원(이용 중 정원회원) + 서류·주치의 현황 줄을 만든다. 알림 계산도 같은 함수를 쓴다.
function _mdocBuild_(year) {
  var docs = _mdocRowsOf_(year), dr = _mdocDoctorOf_(year), emps = {}, reqs = safe_(function () { return _dreqLatestMap_(year); }) || {};          // 전자 제출 요청(84_member_submit.js) — 줄마다 최신 요청 하나
  (safe_(_getEmployees_) || []).forEach(function (e) { emps[String(e.직원ID)] = e; });
  var rows = [];
  _rows_(_memberSheet_()).forEach(function (m) {
    var id = String(m['회원ID'] || '').trim(); if (!id) return;
    if (!_isActive_(m['이용상태'])) return;
    if (String(m['이용구분'] || '').trim() !== '정원회원') return;
    var owner = emps[String(m['담당자'] || '')] || null, team = _mdocTeamOf_(m, owner), recip = _mdocIsRecipient_(m);
    var per = {}, missing = [];
    _MDOC_TYPES_.forEach(function (t) {
      var applies = !t.수급자만 || recip;
      var r = docs[id + '|' + t.key];
      var rq = reqs[id + '|' + t.key];
      per[t.key] = { 해당: applies, 수령일: r ? String(_ymd_(r['수령일']) || '') : '', 방식: r ? String(r['방식'] || '') : '', 비고: r ? String(r['비고'] || '') : '', 요청: rq && !rq._error ? _dreqView_(rq, true) : null };
      if (applies && !r) missing.push(t.key);
    });
    var d = dr[id] || { 건수: 0, 마지막일: '' };
    rows.push({ 회원ID: id, 이름: String(m['이름'] || ''), 담당자ID: String(m['담당자'] || ''), 담당자명: owner ? owner.이름 : '', 팀: team, 서류: per, 미수령: missing, 주치의: d, _m: m, _owner: owner });
  });
  rows.sort(function (a, b) { return String(a.팀).localeCompare(String(b.팀), 'ko') || String(a.담당자명).localeCompare(String(b.담당자명), 'ko') || String(a.이름).localeCompare(String(b.이름), 'ko'); });
  return rows;
}

// 화면용 — 대상 회원별 서류·주치의 편지 현황. 열람은 모든 직원(회원 정보를 전 직원이 보는 원칙과 같음), 체크는 담당자·그 팀 팀장·국장 이상·관리자만.
function getMemberDocStatus(year) {
  var g = _requireStaff_();
  year = Number(year) || new Date().getFullYear();
  var lv = _mdocLevel_(g), me = g.employee || {}, scope = _mdocScope_(lv);
  var all = _mdocBuild_(year).filter(function (r) { return _mdocSees_(scope, me, r); });          // 볼 수 없는 회원은 화면에 보내지 않는다
  var rows = all.map(function (r) {
    var can = _mdocCanEdit_(g, r._m, r.팀), per = r.서류;
    if (!can) { per = {}; Object.keys(r.서류).forEach(function (k) { var c = r.서류[k], q = c.요청; per[k] = Object.assign({}, c, { 요청: q ? { 요청ID: q.요청ID, 상태: q.상태, 받는방식: q.받는방식, 제출일: q.제출일, 만료일: q.만료일, PDF: q.PDF } : null }); }); }          // 링크·연락처·PDF 주소는 체크 권한자에게만
    return { 회원ID: r.회원ID, 이름: r.이름, 담당자ID: r.담당자ID, 담당자명: r.담당자명, 팀: r.팀, 서류: per, 미수령: r.미수령, 주치의: r.주치의, 수정가능: can };
  });
  var teams = {}, owners = {};
  rows.forEach(function (r) { if (r.팀) teams[r.팀] = 1; if (r.담당자ID) owners[r.담당자ID] = r.담당자명; });
  return {
    year: year, 기한: _mdocDue_(year), 제출주소설정: !!_dreqBase_(), 문자예약일시: _DREQ_SMS_AT_, 문자파일권한: _dreqCanSms_(g), 무효권한: _dreqCanVoid_(g), 서류: _MDOC_TYPES_.map(function (t) { return { key: t.key, 방식: t.방식, 설명: t.설명 }; }),
    역할: lv, 보기범위: scope, 내ID: String(me.직원ID || ''), 내팀: String(me.팀 || ''), 팀목록: Object.keys(teams).sort(function (a, b) { return a.localeCompare(b, 'ko'); }),
    담당자목록: Object.keys(owners).map(function (k) { return { id: k, 이름: owners[k] }; }).sort(function (a, b) { return a.이름.localeCompare(b.이름, 'ko'); }),
    알림: { 담당자: _mdocFirstMonday_(year, 3), 팀장: _mdocFirstMonday_(year, 4) },
    rows: rows
  };
}

// 수령 체크 저장 — 수령일(yyyy-MM-dd)을 넣으면 받음, 비우면 취소. 같은 (회원, 연도, 서류)는 한 줄.
function saveMemberDoc(회원ID, year, 서류, 수령일, 비고) {
  var g = _requireStaff_();
  year = Number(year) || new Date().getFullYear();
  회원ID = String(회원ID || '').trim(); 서류 = String(서류 || '').trim();
  var t = _mdocTypeOf_(서류); if (!t) return { success: false, message: '알 수 없는 서류입니다: ' + 서류 };
  var m = _rows_(_memberSheet_()).filter(function (r) { return String(r['회원ID']).trim() === 회원ID; })[0];
  if (!m) return { success: false, message: '회원을 찾을 수 없습니다.' };
  var owner = safe_(function () { return _getEmployeeById_(m['담당자']); }), team = _mdocTeamOf_(m, owner);
  if (!_mdocCanEdit_(g, m, team)) return { success: false, message: '이 회원의 서류는 담당자·그 팀 팀장·국장 이상·관리자만 체크할 수 있습니다.' };
  var day = String(_ymd_(수령일) || '').trim();
  if (String(수령일 || '').trim() && !day) return { success: false, message: '수령일 형식이 올바르지 않습니다(예: 2026-11-24).' };
  var me = g.employee ? String(g.employee.직원ID || '') : 'admin';
  var newId = nextSeq_('MDC');          // 번호표(nextSeq_)도 스크립트 잠금을 쓰므로, 우리 잠금을 잡기 전에 미리 받는다(같은 실행에서 겹쳐 잡으면 서로 기다린다)
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _mdocSheet_(), cur = _rows_(sh).filter(function (r) { return r['기록ID'] && String(r['회원ID']) === 회원ID && String(r['연도']) === String(year) && String(r['서류']) === 서류; })[0];
    var now = _nowStr_(), note = String(비고 == null ? '' : 비고).slice(0, 200);
    if (!day) {
      if (cur) { sh.deleteRow(cur._row); _append_(_mdocLogSheet_(), { 일시: now, 회원ID: 회원ID, 연도: year, 서류: 서류, 내용: '수령 취소(이전 수령일 ' + (_ymd_(cur['수령일']) || '-') + ')', 처리자ID: me }); }
      return { success: true };
    }
    if (cur) {
      _updateRow_(sh, cur._row, { 수령일: day, 방식: cur['방식'] || '종이', 확인자ID: me, 확인일시: now, 비고: note });
      _append_(_mdocLogSheet_(), { 일시: now, 회원ID: 회원ID, 연도: year, 서류: 서류, 내용: '수령일 변경 ' + (_ymd_(cur['수령일']) || '-') + ' → ' + day, 처리자ID: me });
    } else {
      _append_(sh, { 기록ID: newId, 회원ID: 회원ID, 연도: year, 서류: 서류, 수령일: day, 방식: '종이', 연결문서ID: '', 확인자ID: me, 확인일시: now, 비고: note });
      _append_(_mdocLogSheet_(), { 일시: now, 회원ID: 회원ID, 연도: year, 서류: 서류, 내용: '수령 체크 ' + day, 처리자ID: me });
    }
    return { success: true };
  } finally { lock.releaseLock(); }
}

// ── 알림 ────────────────────────────────────────────────────────────────────
// 알림은 **서류 미수령**만 다룬다 — 주치의 편지 미작성은 기존 '미작성 일지' 알림(98_calendar_check.js, 1월부터)이 따로 챙기므로 겹쳐 보내지 않는다(현황 화면에는 같이 보인다).
function _mdocLine_(r) { return r.이름 + ' (' + r.미수령.join('·') + ')'; }
function _mdocPending_(r) { return r.미수령.length > 0; }
function _mdocClip_(lines, max) { return lines.length > max ? lines.slice(0, max).concat(['… 외 ' + (lines.length - max) + '명 — 앱 "필수 서류 수합 현황"에서 확인']) : lines; }

// 알림 대상 계산(보내지 않음) → { 담당자: {직원ID: {emp, rows[]}}, 팀장: {직원ID: {emp, team, rows[]}} }
function _mdocPlan_(year, stage) {
  var all = _mdocBuild_(year).filter(_mdocPending_), emps = safe_(_getEmployees_) || [], out = { 담당자: {}, 팀장: {} };
  all.forEach(function (r) { if (r.담당자ID && r._owner) { var o = out.담당자[r.담당자ID] = out.담당자[r.담당자ID] || { emp: r._owner, rows: [] }; o.rows.push(r); } });
  if (stage === 4) {
    var rk = _mdocRanks_();
    all.forEach(function (r) {
      if (!r.팀) return;
      var lead = _srLeaderOfTeam_(r.팀);          // 조직설정이 있으면 그 팀의 팀장(없거나 읽기 실패면 알림 생략), 없으면 undefined → 옛 직급 규칙
      if (lead !== undefined) { if (lead) { var o2 = out.팀장[lead.직원ID] = out.팀장[lead.직원ID] || { emp: lead, team: r.팀, rows: [] }; o2.rows.push(r); } return; }
      emps.forEach(function (e) {
        if (String(e.팀 || '') !== r.팀) return;
        var my = Number(e.위계순위) || 0; if (!(rk.lead && my === rk.lead)) return;          // 그 팀의 팀장(직급이 팀장인 사람)
        var o = out.팀장[e.직원ID] = out.팀장[e.직원ID] || { emp: e, team: r.팀, rows: [] }; o.rows.push(r);
      });
    });
  }
  return out;
}
function _mdocSend_(emp, title, text) {
  var url = safe_(_webAppUrl_) || '';
  var ok = false; try { ok = _botDm_(emp.직원ID, title, text, url, '앱 열기'); } catch (e) { ok = false; }
  if (!ok) { try { _mailTo_(emp.직원ID, title, text, null); } catch (e) {} }
  return ok;
}
function _mdocRun_(year, stage, dry) {
  var plan = _mdocPlan_(year, stage), sentN = 0, msgs = [];
  var head = '[' + year + '년 회원 서류 안내] ';
  Object.keys(plan.담당자).forEach(function (id) {
    var o = plan.담당자[id], lines = _mdocClip_(o.rows.map(_mdocLine_), 25);
    var title = head + '미수령 서류 ' + o.rows.length + '명', text = o.emp.이름 + ' 님이 담당하는 회원 중 올해 제출 서류(' + _mdocDue_(year).slice(5).replace('-', '월 ') + '일까지)를 아직 다 받지 못한 회원입니다.\\n' + lines.map(function (l) { return '• ' + l; }).join('\\n') + '\\n받은 서류는 앱 "회원 > 필수 서류 수합 현황"에서 체크해 주세요.';
    msgs.push({ 대상: o.emp.직원ID, 구분: '담당자', 명수: o.rows.length, 제목: title });
    if (!dry) { _mdocSend_(o.emp, title, text.replace(/\\n/g, '\n')); sentN++; }
  });
  Object.keys(plan.팀장).forEach(function (id) {
    var o = plan.팀장[id], byOwner = {};
    o.rows.forEach(function (r) { (byOwner[r.담당자명 || '(담당자 없음)'] = byOwner[r.담당자명 || '(담당자 없음)'] || []).push(r); });
    var lines = [];
    Object.keys(byOwner).forEach(function (n) { lines.push('· ' + n + ' 담당 ' + byOwner[n].length + '명: ' + byOwner[n].map(function (r) { return r.이름; }).join(', ')); });
    var title = head + o.team + ' 미수령 서류 ' + o.rows.length + '명';
    var text = o.emp.이름 + ' 님 팀(' + o.team + ')의 회원 중 올해 제출 서류를 아직 다 받지 못한 회원이 있습니다.\n' + _mdocClip_(lines, 20).join('\n') + '\n3월 첫째 주에 담당자에게 안내한 뒤에도 남아 있는 회원입니다. 앱 "회원 > 필수 서류 수합 현황"에서 확인해 주세요.';
    msgs.push({ 대상: o.emp.직원ID, 구분: '팀장', 팀: o.team, 명수: o.rows.length, 제목: title });
    if (!dry) { _mdocSend_(o.emp, title, text); sentN++; }
  });
  return { 보냄: sentN, 메시지: msgs };
}

// 매일 아침 트리거에서 부른다 — 3월·4월 첫째 월요일부터 그 주(7일) 안에, 아직 안 보냈으면 한 번 보낸다(트리거가 하루 빠져도 따라잡음).
function 서류알림_매일() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  var today = _todayYmd_(), year = Number(today.slice(0, 4)), p = PropertiesService.getScriptProperties(), out = [];
  [3, 4].forEach(function (month) {
    var start = _mdocFirstMonday_(year, month), end = new Date(_mdUtc_(start) + 6 * 86400000).toISOString().slice(0, 10), key = 'MDOC_REM:' + year + ':' + month;
    if (today < start || today > end || p.getProperty(key)) return;
    var r = _mdocRun_(year, month, false);
    p.setProperty(key, today + ' · ' + r.보냄 + '건');
    out.push(month + '월 첫째 월요일(' + start + ') 알림 ' + r.보냄 + '건 보냄');
  });
  if (out.length) Logger.log(out.join('\n'));
  return out;
}
// 편집기 1회 — 매일 아침 8시대에 확인(서류알림_매일).
function 시작_서류알림트리거() {
  _requireSuperAdmin_();
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '서류알림_매일') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('서류알림_매일').timeBased().everyDays(1).atHour(8).create();
  var msg = '서류 알림 트리거를 걸었습니다(기존 ' + removed + '개 교체). 매일 아침 확인해 3월 첫째 월요일(담당자)·4월 첫째 월요일(담당자+팀장)에 보냅니다.';
  Logger.log(msg); return msg;
}
// 보내지 않고 대상만 본다. 날짜 없이 실행하면 올해 4월 단계(담당자+팀장) 기준. 이름은 찍지 않고 직원ID·명수만.
function 미리보기_서류알림(단계월) {
  _requireSuperAdmin_();
  var year = new Date().getFullYear(), stage = Number(단계월) === 3 ? 3 : 4, r = _mdocRun_(year, stage, true), lines = ['■ 서류 알림 미리보기 — ' + year + '년 ' + stage + '월 단계 (보내지 않음)', '  3월 첫째 월요일 ' + _mdocFirstMonday_(year, 3) + ' · 4월 첫째 월요일 ' + _mdocFirstMonday_(year, 4)];
  r.메시지.forEach(function (m) { lines.push('  · ' + m.구분 + ' ' + m.대상 + (m.팀 ? ' (' + m.팀 + ')' : '') + ' — ' + m.명수 + '명'); });
  if (!r.메시지.length) lines.push('  (보낼 대상 없음)');
  Logger.log(lines.join('\n')); return lines.join('\n');
}
function 미리보기_서류알림_3월() { return 미리보기_서류알림(3); }
function 미리보기_서류알림_4월() { return 미리보기_서류알림(4); }
