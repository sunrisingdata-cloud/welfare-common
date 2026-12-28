// ============================================================================
// 캘린더 일정 ↔ 일지 대조 — 미작성 일지 찾기 + 월말 슬랙 알림 (2026-11-12, 사용자 요청)
//
//   약속: 직원이 자기 구글 캘린더에 일정 제목을 "종류_회원이름"(소그룹은 "소그룹모임_프로그램명")으로 넣는다.
//     예) 가정방문_홍길동 · 월별만남_홍길동 · 초기면담_홍길동 · 소그룹모임_노래방
//   서비스기록이 그 일정마다 같은 종류·같은 회원(소그룹은 같은 프로그램)의 일지가 일정 날짜 앞뒤 7일 안에 있는지 본다(일정 1건에 일지 1건씩 짝).
//   없으면 '미작성 일지'. 이미 지난 일정(오늘 이전)만 본다. 지난달 1일부터 오늘 전까지.
//   · 캘린더 주인 = 담당자, 그 직원 팀의 팀장도 같이 본다. 국장·원장·관리자 계정은 전체를 본다.
//   · 결과는 '캘린더미작성일지' 탭(개별지원_SS_ID)에 통째로 다시 써 둔다 — 화면(미작성 일지)은 이 탭을 읽는다. 매일 새벽 자동 갱신 + 화면의 [다시 확인].
//   · 매월 마지막 주 월요일 오전에 슬랙(결재 알림과 같은 웹훅)으로 담당자·팀장을 멘션해 알린다. 스크립트 속성 CAL_ALERT_ON=Y 일 때만 보낸다(기본 꺼짐).
//   · 약속 형식이 아닌 일정(회의 등)은 그냥 무시한다. 종류 이름은 맞는데 회원·프로그램 이름이 명단에 없으면 '확인 필요'로 따로 보여 준다(오타 점검용, 알림에는 안 셈).
//   · 각 직원의 캘린더가 서비스기록 배포 계정에 '일정 세부정보 보기'로 공유돼 있어야 읽힌다(구글 관리자: 조직 내 모두 공유 권장). 점검_캘린더읽기() 로 확인.
// ============================================================================

// 2026-11-12 사용자 결정: 서비스기록을 막 쓰기 시작해 캘린더 일정과 일지가 아직 안 맞으므로 **이 기능은 2027년 1월 1일부터** 쓴다.
//   그 전에는 계산을 해도 빈 결과를 쓰고, 월말 슬랙 알림은 보내지 않으며, 일반 직원 메뉴에도 안 보인다(최고관리자는 확인용으로 보임). 날짜는 CAL_START_ 하나만 바꾸면 된다.
var CAL_START_ = '2027-01-01';
var CAL_SHEET_ = '캘린더미작성일지';
var CAL_HEAD_ = ['월', '일정일자', '종류', '대상', '직원ID', '직원명', '팀', '상태', '일정ID', '확인일시'];
var CAL_TOL_DAYS_ = 7;

// ── 주치의 연락 (2026-11-19, 사용자 요청) ─────────────────────────────────────────────────────────────
//   매년 1월 셋째 주 월요일에 담당자들에게 "주치의 연락을 작성하세요" 슬랙 알림을 보내고(주치의연락알림_연초), 그날부터는 **올해 주치의 연락이 없는 등록 회원**을
//   이 미작성 일지 목록에 올린다(캘린더 일정과 상관없음). 대상 = 이용상태 '등록' + 담당자가 있는 회원(**주치의 칸이 비어 있어도 대상** — 알림이 병원·주치의를 입력하게 하는 기회, 사용자 결정 2026-11-19). 올해(일시 연도) 주치의 연락이 한 건이라도 있으면 빠진다.
//   알림은 일지 알림과 같은 스위치(CAL_ALERT_ON=Y)로 켜고, 같은 해에 한 번만 보낸다(DC_ALERT_SENT). 첫 알림은 2027-01-18.
var DC_NO_DOC_ = '주치의없음';          // 미작성 줄의 일정ID 칸에 넣는 표시(캘린더 일정이 아니라서 비어 있는 칸을 쓴다)
function _dcThirdMonday_(year) {
  var dow = new Date(Date.UTC(year, 0, 1)).getUTCDay(), first = 1 + ((1 - dow + 7) % 7), d = first + 14;
  return year + '-01-' + (d < 10 ? '0' + d : d);
}
function _dcMissing_(today) {
  var y = today.slice(0, 4), third = _dcThirdMonday_(Number(y));
  if (today < third) return [];
  var emps = {}; _getEmployees_().forEach(function (e) { emps[String(e.직원ID)] = e; });
  var done = {};
  _rows_(_indSheet_('주치의연락')).forEach(function (r) { if (r['일지ID'] && r['회원ID'] && String(_ymd_(r['일시']) || '').slice(0, 4) === y) done[String(r['회원ID'])] = 1; });
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), out = [];
  _rows_(_memberSheet_()).forEach(function (m) {
    if (!m['회원ID'] || String(m['이용상태'] || '').trim() !== '등록' || done[String(m['회원ID'])]) return;
    var ow = String(m['담당자'] || '').trim(), e = emps[ow];
    if (!e) return;
    var 없음 = !String(m['주치의'] || '').trim();          // 주치의가 입력돼 있지 않아도 대상(알림이 병원·주치의를 입력할 기회) — 표시만 달리한다
    out.push({ 월: today.slice(0, 7), 일정일자: third, 종류: '주치의연락', 대상: String(m['이름'] || ''), 직원ID: e.직원ID, 직원명: e.이름, 팀: e.팀 || '', 상태: '미작성', 일정ID: 없음 ? DC_NO_DOC_ : '', 확인일시: now });
  });
  return out;
}
function _dcAlertText_(rows, y) {
  if (!rows.length) return '';
  var leads = _srLeads_(), byEmp = {}, order = [];
  rows.forEach(function (r) { if (!byEmp[r.직원ID]) { byEmp[r.직원ID] = []; order.push(r.직원ID); } byEmp[r.직원ID].push(r); });
  var lines = ['📨 *' + y + '년 주치의 연락 작성 안내* — 올해 주치의 연락을 아직 쓰지 않은 담당 회원이 ' + rows.length + '명 있습니다. 서비스기록 › 개별지원 › 주치의 연락에서 작성해 주세요.'];
  order.forEach(function (id) {
    var list = byEmp[id], first = list[0], lead = leads[first.팀];
    lines.push('• ' + _mention_(id, first.직원명) + (lead && String(lead.직원ID) !== String(id) ? ' (팀장 ' + _mention_(lead.직원ID, lead.이름) + ')' : '') + ' — ' + list.length + '명: ' + list.slice(0, 12).map(function (r) { return r.대상 + (r.일정ID === DC_NO_DOC_ ? '(주치의 미입력)' : ''); }).join(', ') + (list.length > 12 ? ' 외 ' + (list.length - 12) + '명' : ''));
  });
  var nod = rows.filter(function (r) { return r.일정ID === DC_NO_DOC_; }).length;
  if (nod) lines.push('💡 *주치의가 아직 입력되지 않은 회원이 ' + nod + '명* 있습니다. 편지를 쓰기 전에 서비스기록 › 회원 수정에서 병원과 주치의를 먼저 골라 주세요 — 목록에 없으면 [+ 새 병원 추가…] · [+ 새 주치의 추가…]로 바로 등록할 수 있고, 한 번 등록하면 다른 회원에게도 쓸 수 있습니다. 모르는 회원은 주치의를 비워 두고 병원만 등록해도 됩니다.');
  var url = _webAppUrl_(); if (url) lines.push('👉 <' + url + '|서비스기록 열기> → 미작성 일지');
  return lines.join('\n');
}
// 매일 아침 트리거가 부른다 — 오늘이 1월 셋째 주 월요일이고 알림이 켜져 있고 올해 아직 안 보냈을 때만 보낸다.
function 주치의연락알림_연초() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  if (!_slackOn_()) return { sent: false, reason: '슬랙이 꺼져 있음' };          // 알림은 슬랙으로만 나간다
  var props = PropertiesService.getScriptProperties(), today = _calToday_(), y = today.slice(0, 4);
  if (today < CAL_START_) return { sent: false, reason: CAL_START_ + ' 이전이라 보내지 않음' };
  if (props.getProperty('CAL_ALERT_ON') !== 'Y') return { sent: false, reason: '알림이 꺼져 있음' };
  if (today !== _dcThirdMonday_(Number(y))) return { sent: false, reason: '1월 셋째 주 월요일이 아님' };
  if (props.getProperty('DC_ALERT_SENT') === y) return { sent: false, reason: '올해는 이미 보냄' };
  var text = _dcAlertText_(_dcMissing_(today), y);
  props.setProperty('DC_ALERT_SENT', y);
  if (!text) return { sent: false, reason: '대상 없음' };
  _slack_(text);
  return { sent: true };
}
function 시작_주치의연락알림트리거() {
  _ownerOnly_(arguments[0]);
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '주치의연락알림_연초') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('주치의연락알림_연초').timeBased().everyDays(1).atHour(9).create();
  Logger.log('매일 오전 9시대에 "오늘이 1월 셋째 주 월요일인지" 확인하는 트리거를 만들었습니다(이전 ' + removed + '개 교체). 알림은 일지 알림 스위치(설정_일지알림켜기)가 켜져 있어야 갑니다. 올해 셋째 주 월요일: ' + _dcThirdMonday_(new Date().getFullYear()));
}
// 편집기 점검(읽기 전용) — 알림을 보내지 않고, 지금 기준(오늘이 셋째 주 월요일 이후라고 보고) 대상 인원을 담당자별로 요약한다. 회원 이름은 찍지 않는다.
function 점검_주치의연락대상(기준일) {
  _requireSuperAdmin_();
  var t = String(기준일 || _calToday_()), y = t.slice(0, 4), third = _dcThirdMonday_(Number(y)), rows = _dcMissing_(t < third ? third : t);
  var by = {}, nod = 0; rows.forEach(function (r) { by[r.직원ID] = (by[r.직원ID] || 0) + 1; if (r.일정ID === DC_NO_DOC_) nod++; });
  var out = ['■ 주치의 연락 미작성 대상(' + y + '년, 셋째 주 월요일 ' + third + ') — 총 ' + rows.length + '명 (그중 주치의 미입력 ' + nod + '명) · 담당자 ' + Object.keys(by).length + '명'];
  Object.keys(by).forEach(function (id) { out.push('  직원ID ' + id + ' — ' + by[id] + '명'); });
  out.push('', '※ 읽기만 했습니다. 대상 = 등록 + 담당자 있음 + 올해 주치의 연락 없음(주치의 칸은 비어 있어도 됨).');
  var text = out.join('\n'); Logger.log(text); return text;
}

// 일정 제목 앞 글자(약속어) → 일지. 공백은 무시한다.
var CAL_KINDS_ = {
  '소그룹모임': { type: 'ses', 이름: '소그룹모임' }, '소그룹': { type: 'ses', 이름: '소그룹모임' },
  '가정방문': { type: 'ind', code: '가정방문', 이름: '가정방문' }, '가족지원': { type: 'ind', code: '가족지원', 이름: '가족지원' },
  '위기개입': { type: 'ind', code: '위기개입', 이름: '위기개입' }, '종결사후관리': { type: 'ind', code: '종결사후관리', 이름: '종결사후관리' },
  '주치의연락': { type: 'ind', code: '주치의연락', 이름: '주치의연락' }, '취업장방문': { type: 'ind', code: '취업장방문', 이름: '취업장방문' },
  '초기면담': { type: 'isp', code: '초기면담', 이름: '초기면담' }, '재사정': { type: 'isp', code: '재사정', 이름: '재사정' },
  '월별만남': { type: 'isp', code: '월별기록', 이름: '월별만남' }, '월별기록': { type: 'isp', code: '월별기록', 이름: '월별만남' },
  '중간평가': { type: 'isp', code: '중간평가', 이름: '중간평가' }, '연말평가': { type: 'isp', code: '연말평가', 이름: '연말평가' }
};

function _calNorm_(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
function _calToday_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _calDayNum_(ymd) { var p = String(ymd).split('-'); return Math.round(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000); }

// 제목 → { kind(CAL_KINDS_ 항목), 대상 } 또는 null(약속 형식이 아님)
//   · "종류_회원이름"(가정방문_홍길동 …) — 종류는 CAL_KINDS_ 의 약속어.
//   · **소그룹은 프로그램 이름만 써도 된다**(2026-11-12 사용자 요청): 제목 전체(또는 '_' 앞 부분)가 등록된 프로그램 이름과 같으면 소그룹모임으로 본다
//     — 예) "취업회원 자조모임", "노래방". 띄어쓰기는 무시, 제목이 프로그램 이름과 **정확히** 같을 때만(그래서 "자조모임 준비" 같은 일정은 안 걸린다).
//     "소그룹모임_프로그램이름" 도 그대로 인정. progs = 프로그램 이름 정규화 맵(_calProgs_)
function _calParseTitle_(title, progs) {
  var t = String(title == null ? '' : title).replace(/＿/g, '_'), i = t.indexOf('_');
  if (i >= 1) {
    var kind = CAL_KINDS_[_calNorm_(t.slice(0, i))], who = t.slice(i + 1).trim();
    if (kind && who) return { kind: kind, 대상: who };
  }
  if (progs) {
    var whole = _calNorm_(t), left = i >= 1 ? _calNorm_(t.slice(0, i)) : '';
    if (whole && progs[whole]) return { kind: CAL_KINDS_['소그룹모임'], 대상: t.trim() };
    if (left && progs[left]) return { kind: CAL_KINDS_['소그룹모임'], 대상: t.slice(0, i).trim() };
  }
  return null;
}
// 등록된 프로그램 이름(활성) + 이미 일지가 있는 프로그램 이름 → { 정규화이름: true }
function _calProgs_() {
  var progs = {};
  safe_(function () { _rows_(_sheet_('기초정보_SS_ID', '프로그램')).forEach(function (r) { if (r['프로그램명'] && String(r['활성']).toUpperCase() !== 'N') progs[_calNorm_(r['프로그램명'])] = true; }); });
  safe_(function () { _rows_(_sessionSheet_()).forEach(function (r) { if (r['프로그램명']) progs[_calNorm_(r['프로그램명'])] = true; }); });
  return progs;
}

// 일정과 일지를 짝짓는다 — 같은 종류·같은 대상끼리 날짜가 가장 가까운 것부터 1:1 (앞뒤 7일 안). 짝을 못 찾은 일정을 돌려준다.
//   events: [{ id, date, kindName, key(종류+대상 정규화), ... }], docs: [{ key, date }]
function _calMatch_(events, docs, tol) {
  tol = tol == null ? CAL_TOL_DAYS_ : tol;
  var by = {}, used = {}, unmatched = [];
  docs.forEach(function (d, i) { (by[d.key] = by[d.key] || []).push({ i: i, n: _calDayNum_(d.date) }); });
  events.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (ev) {
    var cand = by[ev.key] || [], n = _calDayNum_(ev.date), best = -1, bd = 1e9;
    cand.forEach(function (c) { if (used[c.i]) return; var d = Math.abs(c.n - n); if (d <= tol && d < bd) { bd = d; best = c.i; } });
    if (best === -1) unmatched.push(ev); else used[best] = true;
  });
  return unmatched;
}

// 이미 저장된 일지(정식 저장본)를 [{ key, date }] 로 모은다. 임시저장은 쓴 것으로 치지 않는다.
function _calDocs_(fromYmd) {
  var docs = [];
  function add(kindName, name, date) { var d = _ymd_(date); if (d && d >= fromYmd && name) docs.push({ key: kindName + '|' + _calNorm_(name), date: d }); }
  Object.keys(IND_TYPES).forEach(function (code) {
    var T = IND_TYPES[code], dk = (T.fields.filter(function (f) { return f.t === 'date'; })[0] || {}).k || '일시';
    safe_(function () { _rows_(_indSheet_(code)).forEach(function (r) {
      if (code === '취업장방문' && String(r['월일지'] || '').toUpperCase() === 'Y') { _wvmVisitsOf_(r).forEach(function (v) { add(code, r['회원명'], v.방문일); }); return; }          // 월 일지 — 방문마다
      add(code, r['회원명'], r[dk]);
    }); });
  });
  ['초기면담', '재사정', '월별기록', '중간평가', '연말평가'].forEach(function (code) {
    var T = ISP_TYPES[code]; if (!T) return;
    var kindName = code === '월별기록' ? '월별만남' : code;
    safe_(function () { _ispRows_(code, true).forEach(function (r) { if (r['일지ID']) add(kindName, r['회원명'], r[T.dateKey]); }); });
  });
  safe_(function () { _rows_(_sessionSheet_()).forEach(function (r) { if (r['세션ID']) add('소그룹모임', r['프로그램명'], r['일시']); }); });
  return docs;
}

// 직원 한 명의 캘린더에서 [from, to) 일정을 읽는다. 읽을 수 없으면 null.
//   ※ CalendarApp.getCalendarById 는 공유돼 있어도 **내 캘린더 목록에 추가(구독)돼 있지 않으면 null** 을 준다(2026-11-12 점검에서 17명 전원 '못 읽음'으로 나온 원인).
//     그래서 못 찾으면 subscribeToCalendar 로 목록에 숨김 상태로 추가한 뒤 읽는다(공유 안 된 캘린더면 여기서 예외 → 못 읽음). 한 번 추가하면 다음부터는 바로 읽힌다.
var _CAL_LAST_ERR_ = '';
//   속도(2026-11-12): 일정 2358건을 읽는데 315초(실행 한도 6분 직전)가 걸렸다 — 일정마다 getMyStatus·getId·getStartTime 을 부르던 탓. 이제 제목(getTitle)만 먼저 보고
//   keep(제목)이 true 인 일정(약속 형식)만 나머지 정보를 읽는다. 반환 { list: 걸러진 일정들, total: 전체 일정 수 } 또는 null.
function _calEvents_(email, fromYmd, toYmd, keep) {
  var cal = null; _CAL_LAST_ERR_ = '';
  try { cal = CalendarApp.getCalendarById(email); } catch (e) { _CAL_LAST_ERR_ = String(e && e.message || e); }
  if (!cal) {
    try { cal = CalendarApp.subscribeToCalendar(email, { hidden: true, selected: false }); } catch (e2) { _CAL_LAST_ERR_ = String(e2 && e2.message || e2); }
  }
  if (!cal) return null;
  var p = function (s) { var a = s.split('-'); return new Date(Number(a[0]), Number(a[1]) - 1, Number(a[2])); };
  var out = [], total = 0;
  try {
    cal.getEvents(p(fromYmd), p(toYmd)).forEach(function (ev) {
      total++;
      var title = ev.getTitle();
      if (keep && !keep(title)) return;
      try { if (ev.getMyStatus && ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (e) {}          // 거절한 일정은 뺀다
      out.push({ id: ev.getId(), title: title, date: Utilities.formatDate(ev.getStartTime(), 'Asia/Seoul', 'yyyy-MM-dd') });
    });
  } catch (e) { return null; }
  return { list: out, total: total };
}

// 전체 계산 → { 줄: [...], 못읽음: [직원명...], 확인일시, 일정수, 약속일정수 }
function _calCompute_() {
  var today = _calToday_(), y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  if (today < CAL_START_) return { 줄: [], 못읽음: [], 확인일시: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), 일정수: 0, 약속일정수: 0, 시작전: true };
  var pm = new Date(y, m - 2, 1), fromYmd = Utilities.formatDate(pm, 'Asia/Seoul', 'yyyy-MM-dd');
  if (fromYmd < CAL_START_) fromYmd = CAL_START_;
  var docFrom = Utilities.formatDate(new Date(new Date(Number(fromYmd.slice(0, 4)), Number(fromYmd.slice(5, 7)) - 1, Number(fromYmd.slice(8, 10))).getTime() - CAL_TOL_DAYS_ * 86400000), 'Asia/Seoul', 'yyyy-MM-dd');
  var docs = _calDocs_(docFrom);
  var members = {}; _rows_(_memberSheet_()).forEach(function (r) { if (r['회원ID'] && r['이름']) members[_calNorm_(r['이름'])] = true; });
  var progs = _calProgs_();
  var t0 = Date.now(), rows = [], unreadable = [], nAll = 0, nUse = 0, now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  _getEmployees_().forEach(function (emp) {
    if (!emp.이메일) return;
    if (Date.now() - t0 > 290000) { unreadable.push(emp.이름 + '(시간 초과 — 다음에 다시)'); return; }          // 실행 한도(6분)를 넘기지 않게
    var evs = _calEvents_(emp.이메일, fromYmd, today, function (title) { return !!_calParseTitle_(title, progs); });
    if (evs === null) { unreadable.push(emp.이름); return; }
    nAll += evs.total;
    var mine = [];
    evs.list.forEach(function (ev) {
      if (ev.date >= today) return;
      var pt = _calParseTitle_(ev.title, progs); if (!pt) return;
      nUse++;
      var kn = pt.kind.이름, known = pt.kind.type === 'ses' ? progs[_calNorm_(pt.대상)] : members[_calNorm_(pt.대상)];
      var base = { 월: ev.date.slice(0, 7), 일정일자: ev.date, 종류: kn, 대상: pt.대상, 직원ID: emp.직원ID, 직원명: emp.이름, 팀: emp.팀 || '', 일정ID: ev.id, 확인일시: now };
      if (!known) { base.상태 = pt.kind.type === 'ses' ? '프로그램 못 찾음' : '회원 못 찾음'; rows.push(base); return; }
      base.key = kn + '|' + _calNorm_(pt.대상); base.date = ev.date;
      mine.push(base);
    });
    _calMatch_(mine, docs).forEach(function (ev) { delete ev.key; delete ev.date; ev.상태 = '미작성'; rows.push(ev); });
  });
  safe_(function () { _dcMissing_(today).forEach(function (r) { rows.push(r); }); });          // 주치의 연락(1월 셋째 주 월요일부터)
  rows.sort(function (a, b) { return a.일정일자 < b.일정일자 ? -1 : a.일정일자 > b.일정일자 ? 1 : 0; });
  return { 줄: rows, 못읽음: unreadable, 확인일시: now, 일정수: nAll, 약속일정수: nUse };
}

function _calSave_(res) {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), CAL_SHEET_, CAL_HEAD_);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, CAL_HEAD_.length).clearContent();
  var vals = res.줄.map(function (r) { return CAL_HEAD_.map(function (h) { return r[h] == null ? '' : String(r[h]); }); });
  if (vals.length) sh.getRange(2, 1, vals.length, CAL_HEAD_.length).setNumberFormat('@').setValues(vals);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('CAL_LAST', JSON.stringify({ 확인일시: res.확인일시, 못읽음: res.못읽음, 일정수: res.일정수, 약속일정수: res.약속일정수 }));
}
function _calLoad_() {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(CAL_SHEET_), rows = [];
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, CAL_HEAD_.length).getDisplayValues().forEach(function (v) {
      var o = {}; CAL_HEAD_.forEach(function (h, i) { o[h] = v[i]; }); if (o.일정일자) rows.push(o);
    });
  }
  var meta = {}; try { meta = JSON.parse(PropertiesService.getScriptProperties().getProperty('CAL_LAST') || '{}'); } catch (e) {}
  return { 줄: rows, 메타: meta };
}

// 매일 새벽 자동 갱신(트리거) / 편집기에서 직접 실행해도 된다.
function 동기화_미작성일지() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  var t0 = Date.now(), res = _calCompute_(); _calSave_(res);
  Logger.log('미작성 일지 확인 — 일정 ' + res.일정수 + '건 중 약속 형식 ' + res.약속일정수 + '건, 미작성·확인 필요 ' + res.줄.length + '건, 캘린더를 못 읽은 직원 ' + res.못읽음.length + '명(' + res.못읽음.join(', ') + '), ' + Math.round((Date.now() - t0) / 1000) + '초');
  return { ok: true, 미작성: res.줄.filter(function (r) { return r.상태 === '미작성'; }).length, 못읽음: res.못읽음 };
}
function 시작_미작성일지자동계산() {
  _ownerOnly_(arguments[0]);
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '동기화_미작성일지') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('동기화_미작성일지').timeBased().everyDays(1).atHour(7).create();
  Logger.log('매일 오전 7시대에 캘린더 일정과 일지를 대조하는 트리거를 만들었습니다(이전 ' + removed + '개 교체). 지금 한 번 실행합니다.');
  return 동기화_미작성일지();
}

// ── 화면용 ────────────────────────────────────────────────────────────────
// 누가 어디까지 보는가: 관리자 계정·국장·원장 = 전체, 팀장 = 자기 팀, 그 밖 = 본인 것.
//   2026-11-12 사용자 결정: 일지 챙기기는 **팀장이 관리**한다. 국장·원장이 전체 미작성 일지를 늘 보는 건 부담이라, **분기 평가 기간에만** 전체를 볼 수 있고 평소엔 본인 것만 본다.
//   분기 평가 기간 = 분기 말 14일 전부터 분기 말 후 21일까지(_calQuarterWindow_). 최고관리자 계정은 늘 전체.
function _calQuarterWindow_(ymd) {
  var y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(5, 7)), qEndMonth = Math.ceil(m / 3) * 3;
  var day = function (yy, mm, dd) { return Math.round(Date.UTC(yy, mm - 1, dd) / 86400000); };
  var t = day(y, m, Number(ymd.slice(8, 10))), end = day(y, qEndMonth + 1, 0);          // 분기 말일
  if (t >= end - 14) return true;                                                      // 분기 말 14일 전 ~ 분기 말
  var prevEnd = day(y, Math.floor((m - 1) / 3) * 3 + 1, 0);                            // 지난 분기 말일
  return t <= prevEnd + 21;                                                            // 지난 분기 말 후 21일까지
}
function _calScope_() {
  var g = _requireStaff_(), me = g.employee || null;
  if (g.superAdmin) return { 범위: '전체', 보기: function () { return true; } };
  if (!me) return { 범위: '본인', 보기: function () { return false; } };
  var nr = _srRoleFor_(Object.assign({}, me, { 행정담당자: false })), rank = me.위계순위, leads = safe_(getTeamLeads_) || {};          // 조직설정 기준(31_org_approval.js): 결재선 = 국장급, 팀장 = 맡은 팀. 없으면 옛 직급 규칙, 읽기 실패면 본인만
  var isDir = nr ? (!nr._error && nr.level === 'dir') : (rank != null && rank >= 3);
  if (isDir) {
    var open = _calQuarterWindow_(_calToday_());
    if (open) return { 범위: '전체', 안내: '분기 평가 기간이라 전체 현황을 볼 수 있습니다.', 보기: function () { return true; } };
    return { 범위: '본인', 안내: '팀별 미작성 일지는 팀장이 관리합니다. 전체 현황은 분기 평가 기간(분기 말 2주 전 ~ 분기 말 3주 후)에 열립니다.', 보기: function (r) { return String(r.직원ID) === String(me.직원ID); } };
  }
  var isLead = nr ? (!nr._error && nr.level === 'lead') : ((rank === 2) || (leads[me.팀] && String(leads[me.팀].직원ID) === String(me.직원ID)));
  if (isLead) return { 범위: (nr ? nr.teams.join('·') : me.팀) || '우리 팀', 보기: function (r) { return (nr ? nr.teams.indexOf(_srKey_(r.팀)) >= 0 : String(r.팀) === String(me.팀)) || String(r.직원ID) === String(me.직원ID); } };
  return { 범위: '본인', 보기: function (r) { return String(r.직원ID) === String(me.직원ID); } };
}
function getUnwrittenJournals() {
  var sc = _calScope_(), d = _calLoad_();
  var rows = d.줄.filter(sc.보기);
  var 시작전 = _calToday_() < CAL_START_, 안내 = 시작전 ? '이 기능은 ' + CAL_START_.slice(0, 4) + '년 ' + Number(CAL_START_.slice(5, 7)) + '월 ' + Number(CAL_START_.slice(8, 10)) + '일부터 사용합니다(그 전에는 점검하지 않습니다).' : (sc.안내 || '');
  return { 범위: sc.범위, 안내: 안내, 확인일시: d.메타.확인일시 || '', 못읽음: sc.범위 === '전체' ? (d.메타.못읽음 || []) : [], 일정수: d.메타.일정수, 약속일정수: d.메타.약속일정수, 줄: rows };
}
// [다시 확인] — 2분 안에 또 누르면 저장된 값을 그대로 돌려준다(캘린더를 전 직원 읽느라 오래 걸림).
function refreshUnwrittenJournals() {
  _requireStaff_();
  var c = CacheService.getScriptCache();
  if (!c.get('cal_busy')) {
    c.put('cal_busy', '1', 120);
    _calSave_(_calCompute_());
  }
  return getUnwrittenJournals();
}

// ── 월말 슬랙 알림 ────────────────────────────────────────────────────────
// 그 달의 마지막 월요일인가(다음 월요일이 다음 달이면)
function _calIsLastMonday_(ymd) {
  var p = ymd.split('-'), d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  if (d.getUTCDay() !== 1) return false;
  var next = new Date(d.getTime() + 7 * 86400000);
  return next.getUTCMonth() !== d.getUTCMonth();
}
// 알림 글 만들기 — 담당자별로 묶고 담당자·팀장을 멘션한다. 보낼 것이 없으면 ''.
function _calAlertText_(rows, ymd) {
  var ym = ymd.slice(0, 7), mine = rows.filter(function (r) { return r.상태 === '미작성' && r.월 === ym; });
  if (!mine.length) return '';
  var leads = _srLeads_(), byEmp = {}, order = [];
  mine.forEach(function (r) { if (!byEmp[r.직원ID]) { byEmp[r.직원ID] = []; order.push(r.직원ID); } byEmp[r.직원ID].push(r); });
  var lines = ['📝 *' + Number(ym.slice(5)) + '월 일지 미작성 안내* — 캘린더에 일정이 있는데 일지가 없는 건이 ' + mine.length + '건 있습니다. 월말(행정 마감)까지 작성해 주세요.'];
  order.forEach(function (id) {
    var list = byEmp[id], first = list[0], lead = leads[first.팀];
    var who = _mention_(id, first.직원명) + (lead && String(lead.직원ID) !== String(id) ? ' (팀장 ' + _mention_(lead.직원ID, lead.이름) + ')' : '');
    lines.push('• ' + who + ' — ' + list.length + '건');
    list.slice(0, 15).forEach(function (r) { lines.push('    ' + r.일정일자.slice(5).replace('-', '/') + ' ' + r.종류 + ' ' + r.대상 + (r.일정ID === DC_NO_DOC_ ? ' (주치의 미입력)' : '')); });
    if (list.length > 15) lines.push('    … 외 ' + (list.length - 15) + '건');
  });
  var url = _webAppUrl_(); if (url) lines.push('👉 <' + url + '|서비스기록 열기> → 결재 › 미작성 일지');
  return lines.join('\n');
}
// 매일 아침 트리거가 부른다 — 마지막 월요일이고 알림이 켜져 있고 이번 달 아직 안 보냈을 때만 보낸다.
function 일지알림_월말() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  if (!_slackOn_()) return { sent: false, reason: '슬랙이 꺼져 있음' };          // 알림은 슬랙으로만 나간다
  safe_(주치의연락알림_연초);          // 같은 아침 트리거가 연초 주치의 연락 알림도 확인한다(올해 한 번만 보냄)
  var props = PropertiesService.getScriptProperties(), today = _calToday_();
  if (today < CAL_START_) return { sent: false, reason: CAL_START_ + ' 이전이라 보내지 않음' };
  if (props.getProperty('CAL_ALERT_ON') !== 'Y') return { sent: false, reason: '알림이 꺼져 있음' };
  if (!_calIsLastMonday_(today)) return { sent: false, reason: '마지막 월요일이 아님' };
  if (props.getProperty('CAL_ALERT_SENT') === today.slice(0, 7)) return { sent: false, reason: '이번 달은 이미 보냄' };
  var res = _calCompute_(); _calSave_(res);
  var text = _calAlertText_(res.줄, today);
  if (!text) { props.setProperty('CAL_ALERT_SENT', today.slice(0, 7)); return { sent: false, reason: '미작성 없음' }; }
  _slack_(text);
  props.setProperty('CAL_ALERT_SENT', today.slice(0, 7));
  return { sent: true };
}
function 시작_일지알림트리거() {
  _ownerOnly_(arguments[0]);
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '일지알림_월말') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('일지알림_월말').timeBased().everyDays(1).atHour(9).create();
  Logger.log('매일 오전 9시대에 "오늘이 마지막 월요일인지" 확인하는 트리거를 만들었습니다(이전 ' + removed + '개 교체). 알림은 설정_일지알림켜기() 를 실행해야 실제로 갑니다.');
}
function 설정_일지알림켜기() { _ownerOnly_(arguments[0]); PropertiesService.getScriptProperties().setProperty('CAL_ALERT_ON', 'Y'); Logger.log('월말 일지 미작성 슬랙 알림을 켰습니다(매월 마지막 월요일 오전, 트리거는 시작_일지알림트리거 로 따로 만들어야 합니다).'); }
function 설정_일지알림끄기() { _ownerOnly_(arguments[0]); PropertiesService.getScriptProperties().setProperty('CAL_ALERT_ON', 'N'); Logger.log('월말 일지 미작성 슬랙 알림을 껐습니다.'); }

// ── 권한 승인(편집기에서 1회, 데이터 계정으로) ────────────────────────────────────────
//   캘린더를 '내 캘린더 목록에 추가(구독)'하려면 읽기 전용(calendar.readonly)이 아니라 전체 권한(auth/calendar)이 필요하다. 읽기만 승인해 둔 상태에서는
//   점검이 "The script does not have permission … Required permissions" 로 전원 실패한다(2026-11-12). 이 함수를 실행하면 승인 창이 뜨고, 지금 승인된 권한 목록도 로그로 보여 준다.
function 설정_캘린더권한승인() {
  _requireSuperAdmin_();
  var out = [], name = CalendarApp.getDefaultCalendar().getName(); out.push('기본 캘린더 읽기 OK: ' + name);
  var me = Session.getEffectiveUser().getEmail();
  try { CalendarApp.subscribeToCalendar(me, { hidden: true, selected: false }); out.push('캘린더 구독 권한 OK'); }
  catch (e) { out.push('캘린더 구독 시도: ' + String(e && e.message || e).slice(0, 120) + (/permission/i.test(String(e && e.message)) ? '  ← 권한이 아직 부족합니다' : '  (권한 문제는 아님)')); }
  try {
    var r = UrlFetchApp.fetch('https://www.googleapis.com/oauth2/v1/tokeninfo?access_token=' + ScriptApp.getOAuthToken(), { muteHttpExceptions: true });
    var sc = String((JSON.parse(r.getContentText()) || {}).scope || '').split(' ').filter(function (s) { return /calendar/.test(s); });
    out.push('승인된 캘린더 권한: ' + (sc.length ? sc.join(', ') : '없음'));
  } catch (e2) { out.push('승인 목록을 읽지 못했습니다: ' + String(e2).slice(0, 80)); }
  out.push('계정: ' + me);
  var text = out.join('\n'); Logger.log(text); return text;
}

// ── 편집기 점검(읽기 전용) ────────────────────────────────────────────────
// 직원별로 캘린더를 읽을 수 있는지, 이번 달 일정이 몇 건이고 그중 약속 형식이 몇 건인지만 본다(일정 제목은 출력하지 않는다).
function 점검_캘린더읽기() {
  _requireSuperAdmin_();
  var today = _calToday_(), from = today.slice(0, 7) + '-01', to = Utilities.formatDate(new Date(Date.now() + 86400000), 'Asia/Seoul', 'yyyy-MM-dd');
  var out = ['■ 캘린더 읽기 점검(직원은 직원ID로 표시) — ' + from + ' ~ ' + today, ''], ok = 0, bad = 0, progsAll = _calProgs_();
  _getEmployees_().forEach(function (emp) {
    if (!emp.이메일) { out.push('  ' + emp.직원ID + ' · 이메일 없음'); return; }
    var evs = _calEvents_(emp.이메일, from, to, function (title) { return !!_calParseTitle_(title, progsAll); });
    if (evs === null) { bad++; out.push('  ✗ ' + emp.직원ID + ' · 캘린더를 못 읽음 — ' + String(_CAL_LAST_ERR_ || '이유 없음').slice(0, 80)); return; }
    ok++; var n = evs.list.length;
    out.push('  ✓ ' + emp.직원ID + ' · 일정 ' + evs.total + '건 중 약속 형식 ' + n + '건');
  });
  out.splice(2, 0, '읽힘 ' + ok + '명 · 못 읽음 ' + bad + '명' + (bad && /permission/i.test(String(_CAL_LAST_ERR_)) ? '  ← 권한 부족입니다. 편집기에서 설정_캘린더권한승인 을 먼저 실행해 승인하세요.' : ''), '');
  out.push('', '※ 읽기만 했습니다. 일정 제목은 출력하지 않습니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
// 알림 글을 보내지 않고 미리 본다.
function 점검_일지알림미리보기() {
  _requireSuperAdmin_();
  var d = _calLoad_(), text = _calAlertText_(d.줄, _calToday_());
  text = text || '(이번 달 미작성 일지가 없어 보낼 알림이 없습니다)';
  Logger.log(text); return text;
}

// 미작성으로 잡힌 일정이 진짜 미작성인지 판단하는 점검(2026-11-12, 읽기 전용) — 저장된 '캘린더미작성일지' 탭의 미작성 줄마다
//   같은 종류·같은 대상의 일지가 **날짜와 상관없이** 있는지, 있으면 가장 가까운 일지가 며칠 차이인지 보여 준다.
//   "일지 없음" = 진짜 안 쓴 것 / "N일 차이" = 일지는 있는데 앞뒤 7일을 벗어나 미작성으로 잡힌 것(날짜 기준 점검 필요).
//   회원·직원 이름은 성만 보이게 가린다(회원은 대상 칸이 이름이라 성만).
function 점검_미작성일지상세() {
  _requireSuperAdmin_();
  var d = _calLoad_(), docs = _calDocs_('2026-01-01'), by = {}, out = [], mask = function (s) { s = String(s || ''); return s ? s.charAt(0) + '**' : ''; };
  docs.forEach(function (x) { (by[x.key] = by[x.key] || []).push(x.date); });
  var rows = d.줄.filter(function (r) { return r.상태 === '미작성'; });
  rows.forEach(function (r) {
    var key = r.종류 + '|' + _calNorm_(r.대상), ds = by[key] || [], n = _calDayNum_(r.일정일자), best = null;
    ds.forEach(function (x) { var diff = Math.abs(_calDayNum_(x) - n); if (best === null || diff < best) best = diff; });
    out.push(r.일정일자 + ' · ' + r.종류 + ' · ' + (r.종류 === '소그룹모임' ? r.대상 : mask(r.대상)) + ' · 담당 ' + mask(r.직원명) + ' → ' + (ds.length ? '같은 종류·대상 일지 ' + ds.length + '건, 가장 가까운 것 ' + best + '일 차이' : '일지 없음'));
  });
  var text = ['■ 미작성 ' + rows.length + '건 상세 (확인일시 ' + (d.메타.확인일시 || '-') + ')'].concat(out, ['', '※ 읽기만 했습니다.']).join('\n');
  Logger.log(text); return text;
}
