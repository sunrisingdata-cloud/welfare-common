// =========================================================================
// 출근부 확정 — 전 월 출근부를 점검하고 확정하면 바로 결재 상신 (2026-11-24, 사용자 요청)
//   행정담당자(전환 전에는 권한 '관리자')만 지난달 출근부를 확정할 수 있다. 확정하면 팀장 → 조직 설정의 결재선 순으로 결재한다
//   (기본: 앱 결재함·메일 / 슬랙 결재를 켠 기관: 슬랙 결재 봇 — 80_slackbot.js).
//   · 점검 3가지 (모두 맞아야 확정, 안 맞는 항목은 본인이 사유를 적고 '예외'로 넘길 수 있다):
//       ① 기록 — 재직 직원 전원의 근무일 출근·퇴근이 들어 있는가 (공휴일·종일휴가·외근 시간대로 면제되는 카드는 제외)
//       ② 휴가 — 종일 휴가인 날 출퇴근이 찍혀 있지 않은가, 반차·시간연차는 근무 + 휴가 시간이 소정근로에 맞는가
//       ③ 시간외 — 시간외로 부여된 시간(시간외근로 시트 = 확인서 반영된 값)과 출퇴근으로 계산한 초과 근무가 맞는가
//     하루 기준 식:  실제 근무 = (소정근로 − 휴가 시간) + 시간외 부여 시간  (허용 오차 안이면 맞는 것)
//     시간외 한도(제수당 설정의 월 한도, 지금 15시간 — 설정을 바꾸면 따라간다): 신청 없는 초과 근무 중
//       한도를 넘는 부분은 '확인만'(확정을 막지 않음). 시간외수당 대상이 아닌 직급은 초과 근무를 모두 '확인만'.
//   · 확정하면 `출근부확정` 시트에 한 줄이 생기고(문서ID = AC-연월-회차) 결재JSON 으로 결재가 이어진다
//     — 기본판은 앱 결재 엔진이 단계마다 이 칸을 맞추고(_acMirror_), 슬랙판은 봇이 이 시트에서 읽고 쓴다.
//   · 결재 중·완료인 달은 근태 파일 업로드가 막히고, 출근부 결재가 완료돼야 그 다음 달 급여를 확정할 수 있다(`_acPayrollGate_`).
// =========================================================================

var AC_SHEET = '출근부확정';
var AC_ONLY_STAFF = '출근부 확정(결재 상신)은 행정담당자만 할 수 있습니다.';          // 2026-11-30 사용자 결정
var AC_HEADERS = ['문서ID', '연', '월', '회차', '확정자ID', '확정자명', '확정일시', '허용오차분', '점검요약JSON', '예외JSON', '결재JSON', '결재상태', '해제일시', '해제자', '해제사유'];
var AC_TOL_DEFAULT = 10;                  // 허용 오차(분) 기본값 — 화면에서 바꿀 수 있다
// 출근부 결재가 급여 확정의 조건이 되는 첫 달은 기관 규칙(05_org_rules.js _acRequireFrom_, 비면 조건 없음)
var AC_REST_H = 1, AC_STD_H = 8;          // 휴게 1시간(4시간 초과 근무 시), 소정근로 8시간 — 급여 계산(getWorkSummary)과 같다

function _acPad_(n) { return ('0' + n).slice(-2); }
function _acYm_(y, m) { return y + '-' + _acPad_(m); }
function _acLastDay_(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function _acHm_(h) { const m = Math.round(h * 60); return Math.floor(m / 60) + '시간 ' + _acPad_(m % 60) + '분'; }
function _acClock_(h) { return _attRecHm_(h); }
function _acNow_() { return Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm'); }

// ── 시트 ────────────────────────────────────────────────────────────────
function _acSheet_() {
  const ss = SpreadsheetApp.openById(SS_ID);
  let sh = ss.getSheetByName(AC_SHEET);
  if (!sh) {
    sh = ss.insertSheet(AC_SHEET);
    sh.getRange(1, 1, 1, AC_HEADERS.length).setValues([AC_HEADERS]);
    sh.getRange(1, 1, 1, AC_HEADERS.length).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
function _acRows_() {
  const sh = _acSheet_(), last = sh.getLastRow();
  if (last < 2) return [];
  const hm = {}; AC_HEADERS.forEach(function (h, i) { hm[h] = i; });
  return sh.getRange(2, 1, last - 1, AC_HEADERS.length).getValues().map(function (v, i) {
    const o = { _row: i + 2 };
    AC_HEADERS.forEach(function (h) { o[h] = v[hm[h]]; });
    return o;
  });
}
function _acJson_(s, d) { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } }

// 그 달의 결재 상태 — 미확정 / 결재중 / 완료 / 반려(다시 확정 가능). 해제·회수된 줄은 없는 것으로 본다.
function _acState_(year, month) {
  const rows = _acRows_().filter(function (r) { return parseInt(r['연'], 10) === year && parseInt(r['월'], 10) === month; });
  const rounds = rows.length;
  const live = rows.filter(function (r) { return !String(r['해제일시'] || ''); });
  const last = live[live.length - 1];
  if (!last) return { status: '미확정', round: rounds, locked: false };
  let j = _acJson_(last['결재JSON'], null) || {};
  if (j.appReq && j.state === '진행') {          // 앱 결재: 결재함 쪽이 이미 끝났는데 출근부 줄을 못 맞췄으면(그때 오류) 여기서 다시 맞춘다
    try {
      const rec = _apFind_(j.appReq);
      if (rec && (rec.j.state !== '진행' || rec.j.cursor !== j.cursor)) {
        _acMirror_(rec, rec.j.state === '완료' ? 'done' : rec.j.state === '반려' ? 'rejected' : rec.j.state === '회수' ? 'withdrawn' : 'next');
        return _acState_(year, month);
      }
    } catch (e) { console.error('출근부 결재 다시 맞추기 실패: ' + e); }
  }
  const st = j.state === '완료' ? '완료' : j.state === '반려' ? '반려' : '결재중';
  const rej = (j.line || []).filter(function (x) { return x.act === '반려'; })[0];
  return {
    status: st, locked: st === '결재중' || st === '완료', round: rounds, docId: String(last['문서ID']), at: String(last['확정일시'] || ''), by: String(last['확정자명'] || ''),
    line: (j.line || []).map(function (x) { return { name: x.name, code: x.직급코드, act: x.act, at: x.at, opinion: x.opinion }; }), cursor: j.cursor,
    rejectReason: rej ? (rej.name + ': ' + (rej.opinion || '사유 없음')) : '', row: last._row
  };
}
function _acMonthEnded_(year, month) {
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  return today > _acYm_(year, month) + '-' + _acPad_(_acLastDay_(year, month));
}

// ── 점검에 쓸 자료 읽기 ─────────────────────────────────────────────────
// 시간외로 부여된 시간 — 시간외근로 시트(급여 계산이 읽는 값 — 확인서가 승인되면 봇이 실제 시간으로 바꿔 둔다). {직원ID|날짜: 시간}
function _acLoadOt_(ss, from, to) {
  const out = {}, sh = ss.getSheetByName('시간외근로');
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(function (r) {
    const id = String(r[0] || '').trim(), d = _attRecYmd_(r[2]);
    if (!id || !d || d < from || d > to) return;
    const s = _toHours_(r[3]), e = _toHours_(r[4]);
    if (s == null || e == null) return;
    out[id + '|' + d] = (out[id + '|' + d] || 0) + Math.max(0, e - s);
  });
  return out;
}
// 날짜별 개인 소정근로시간 — 단축근로 6시간 등 / 10시출근제 7시간 / 기본 8시간 (getWorkSummary 와 같은 규칙)
function _acStdFn_(ss, year) {
  const reduced = {}, ps = ss.getSheetByName('개인연봉설정');
  if (ps && ps.getLastRow() >= 2) {
    ps.getDataRange().getValues().slice(1).forEach(function (r) {
      const id = r[0] ? r[0].toString() : '';
      if (!id || r[2] != year) return;
      try { const p = JSON.parse(r[4]); if (p && Array.isArray(p.reducedWork)) reduced[id] = p.reducedWork; } catch (e) {}
    });
  }
  return function (empId, ymd) {
    const rw = reduced[empId];
    if (!rw || !rw.length) return AC_STD_H;
    const d = new Date(ymd);
    for (let k = 0; k < rw.length; k++) {
      const r = rw[k];
      if (!r.start || !r.end) continue;
      if (d >= new Date(r.start) && d <= new Date(r.end)) {
        if (r.type === '10시출근제') return 7;
        if (r.type === '육아기단축근로' || r.type === '정신건강사회복지사2급수련') return r.hours || AC_STD_H;
      }
    }
    return AC_STD_H;
  };
}
// 그 달 시간외 한도(시간) — 제수당 설정(기본 월 한도, 한도를 바꾸는 기간이 있으면 그 기간의 한도). 0 = 한도 없음(미설정).
function _acLimit_(year, month) {
  const s = _buildSettingsRaw_(year) || {};
  const inChange = s.overtimeChangeStart && s.overtimeChangeEnd && month >= s.overtimeChangeStart && month <= s.overtimeChangeEnd;
  return Number(inChange ? (s.overtimeChangeLimit || 0) : (s.overtimeHourLimit || 0)) || 0;
}

// ── 점검 본체(순수 계산 — 시트를 읽지 않는다) ────────────────────────────
//   inp = { from, to, tolMin, limit, emps:[{id,name,position,join,leave}], recs:{'id|date':{inH,outH}}, holidays:{date:true},
//           absent:{'id|date':{cin,cout,kind}}, partial:{'id|date':시간}, ot:{'id|date':시간}, stdFor:function(id,date) }
function _acEvaluate_(inp) {
  const tol = (inp.tolMin || 0) / 60 + 1e-6, out = [];       // 부동소수점 오차 여유
  const dates = [];
  for (let d = inp.from; d <= inp.to; d = _attRecAddDays_(d, 1)) dates.push(d);
  inp.emps.forEach(function (e) {
    const issues = [], infos = [], over = [];                 // over: 신청 없는 초과 근무 후보(한도 처리 전)
    let otTotal = 0, days = 0;
    dates.forEach(function (d) {
      if ((e.join && d < e.join) || (e.leave && d > e.leave)) return;
      const k = e.id + '|' + d, rec = inp.recs[k], ex = inp.absent[k] || null, ph = inp.partial[k] || 0, ot = inp.ot[k] || 0;
      const dow = new Date(d + 'T12:00:00Z').getUTCDay(), workday = dow !== 0 && dow !== 6 && !inp.holidays[d];
      otTotal += ot;
      if (!workday && !rec && !ot) return;
      if (!workday && !rec && ot > 0) { days++; issues.push({ id: k + '|시간외', date: d, cat: '시간외', msg: '휴일 시간외 ' + _acHm_(ot) + ' 부여 — 출퇴근 기록 없음' }); return; }
      const fullLeave = !!(ex && ex.kind === '휴가' && ex.cin && ex.cout), fullField = !!(ex && ex.kind === '외근' && ex.cin && ex.cout);
      if (workday && !rec && (fullLeave || fullField)) return;  // 종일 휴가·종일 외근 — 찍을 카드가 없다
      days++;
      const inH = rec ? rec.inH : null, outH = rec ? rec.outH : null;
      const needIn = inH == null && !(ex && ex.cin), needOut = outH == null && !(ex && ex.cout);
      if (workday || rec) {
        if (needIn || needOut) {
          issues.push({ id: k + '|기록', date: d, cat: '기록', msg: (inH == null && outH == null) ? '출근·퇴근 기록 없음' : inH == null ? '출근 기록 없음' : '퇴근 기록 없음' });
          return;
        }
      }
      if (inH == null || outH == null) return;                // 외근 카드 면제 등으로 시간을 계산할 수 없는 날
      if (outH < inH) { issues.push({ id: k + '|기록', date: d, cat: '기록', msg: '퇴근 시각(' + _acClock_(outH) + ')이 출근 시각(' + _acClock_(inH) + ')보다 빠름' }); return; }
      const gross = outH - inH, worked = gross > 4 ? gross - AC_REST_H : gross;
      const std = workday ? inp.stdFor(e.id, d) : 0;
      const leaveH = fullLeave ? std : Math.min(std, ph), required = Math.max(0, std - leaveH);
      const diff = worked - (required + ot);
      const span = _acClock_(inH) + '~' + _acClock_(outH);
      if (diff < -tol) {
        const s = -diff;
        if (ot > 0) issues.push({ id: k + '|시간외', date: d, cat: '시간외', msg: '시간외 ' + _acHm_(ot) + ' 부여 — 실제 근무(' + span + ', ' + _acHm_(worked) + ')가 소정·시간외 합계보다 ' + _acHm_(s) + ' 모자람' });
        else issues.push({ id: k + '|휴가', date: d, cat: '휴가', msg: '근무 ' + _acHm_(worked) + '(' + span + ')' + (leaveH > 0 ? ' + 휴가 ' + _acHm_(leaveH) : '') + ' = 소정 ' + _acHm_(std) + '에 ' + _acHm_(s) + ' 부족' + (leaveH > 0 ? '' : ' (휴가·시간외 신청 없음)') });
      } else if (diff > tol) {
        if (fullLeave) issues.push({ id: k + '|휴가', date: d, cat: '휴가', msg: '종일 휴가인 날 출퇴근 기록 있음 (' + span + ', ' + _acHm_(worked) + ')' });
        else over.push({ date: d, id: k + '|시간외', hours: diff, span: span, worked: worked, ot: ot });
      }
    });
    // 신청 없는 초과 근무 — 월 한도(부여된 시간 + 받을 수 있는 여유)를 넘는 부분은 '확인만'
    let room = e.noOt ? 0 : (inp.limit > 0 ? Math.max(0, inp.limit - otTotal) : Infinity);
    over.sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (o) {
      const block = Math.min(o.hours, room); room -= (room === Infinity ? 0 : block);
      const rest = o.hours - block;
      if (block > tol) issues.push({ id: o.id, date: o.date, cat: '시간외', msg: '신청 없는 초과 근무 ' + _acHm_(block) + ' (' + o.span + ', 근무 ' + _acHm_(o.worked) + (o.ot > 0 ? ', 시간외 ' + _acHm_(o.ot) + ' 부여' : ', 시간외 신청 없음') + ')' });
      if (rest > 0.01) infos.push({ id: o.id + '|확인', date: o.date, cat: '시간외', msg: (e.noOt ? '시간외수당 대상이 아닌 직원의 초과 근무' : '월 시간외 한도(' + inp.limit + '시간) 초과분') + ' ' + _acHm_(rest) + ' (' + o.span + ') — 확인만' });
    });
    issues.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    out.push({ empId: e.id, name: e.name, position: e.position || '', 근무일수: days, 시간외부여: Math.round(otTotal * 100) / 100, issues: issues, infos: infos });
  });
  const sum = { 직원수: out.length, 이상건수: 0, 확인건수: 0, 이상직원수: 0, 분류: { 기록: 0, 휴가: 0, 시간외: 0 } };
  out.forEach(function (x) {
    sum.이상건수 += x.issues.length; sum.확인건수 += x.infos.length; if (x.issues.length) sum.이상직원수++;
    x.issues.forEach(function (i) { sum.분류[i.cat] = (sum.분류[i.cat] || 0) + 1; });
  });
  return { employees: out, summary: sum };
}

// 시트에서 자료를 읽어 점검을 돌린다
function _acCompute_(year, month, tolMin) {
  const ss = SpreadsheetApp.openById(SS_ID);
  const ym = _acYm_(year, month), from = ym + '-01', to = ym + '-' + _acPad_(_acLastDay_(year, month));
  const C = _attLoadCore_(ss);
  const recs = {};
  C.recs.forEach(function (r) { recs[r.empId + '|' + r.date] = r; });
  const rules = _buildSettingsRaw_(year);
  const emps = C.emps.map(function (e) { return { id: e.id, name: e.name, position: e.position, noOt: !_posPay_(rules, e.position).otPay, join: C.joinMap[e.id] || '', leave: C.leaveMap[e.id] || '' }; });
  const limit = _acLimit_(year, month);
  const res = _acEvaluate_({ from: from, to: to, tolMin: tolMin, limit: limit, emps: emps, recs: recs, holidays: C.holidays, absent: C.absent, partial: C.partial,
    ot: _acLoadOt_(ss, from, to), stdFor: _acStdFn_(ss, year) });
  res.limit = limit;
  return res;
}

function _acTol_(v) { const n = parseInt(v, 10); return isNaN(n) ? AC_TOL_DEFAULT : Math.max(0, Math.min(60, n)); }
function _acYM_(year, month) {
  year = parseInt(year, 10); month = parseInt(month, 10);
  if (!year || !(month >= 1 && month <= 12)) throw new Error('연·월을 확인하세요.');
  return { year: year, month: month };
}

// 화면용 — 그 달의 결재 상태 + 점검 결과
function getAttendanceCloseCheck(year, month, tolMin) {
  requireStaff_();
  const ymv = _acYM_(year, month); year = ymv.year; month = ymv.month;
  const tol = _acTol_(tolMin), state = _acState_(year, month), ended = _acMonthEnded_(year, month);
  const check = _acCompute_(year, month, tol);
  const who = _rosterPerson_() || {};
  let whyNot = '';
  if (!isStaff_()) whyNot = AC_ONLY_STAFF;
  else if (!ended) whyNot = '월이 끝난 뒤에 확정할 수 있습니다.';
  else if (state.locked) whyNot = state.status === '완료' ? '이미 결재가 완료된 달입니다.' : '결재가 진행 중입니다.';
  else if (!who.id) whyNot = '직원명부에 등록된 계정으로만 확정(상신)할 수 있습니다.';
  return { year: year, month: month, tolMin: tol, 한도: check.limit, state: state, check: { employees: check.employees, summary: check.summary }, canConfirm: !whyNot, whyNot: whyNot,
    line: who.id && isStaff_() ? _acPreviewLine_() : [], 결재선고르기: who.id && isStaff_() ? _orgPreviewFor_(who, '출근부 확정', _apEmployees_()) : { rank: false, steps: [] }, 결재설정: !_acSetupProblem_(), 결재안내: _acSetupProblem_(), 결재방식: _acUseApp_() ? 'app' : 'bot' };
}

// ── 결재 라인: 확정자 → 확정자 팀의 팀장 → 조직 설정의 결재선 ───────────────────────────
function _acRoster_() {
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부'), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getDataRange().getValues().slice(1).forEach(function (r) {
    const id = String(r[0] || '').trim(); if (!id) return;
    const st = String(r[23] || '').trim().toUpperCase();
    if (st === 'N' || (!st && r[22])) return;                // 퇴사
    out.push({ id: id, name: String(r[1] || '').trim(), team: String(r[8] || '').replace(/\s+/g, ''), position: String(r[9] || '').replace(/\s+/g, '') });
  });
  return out;
}
// 결재자는 조직 설정(_orgApprovers_). 직급코드 = 결재자의 직급(화면·슬랙 표시용)
function _acBuildLine_(author, roster, picks) {
  const ids = _orgLineFor_(author, '출근부 확정', _apEmployees_(), picks).ids;          // 직급 방식이면 직급 규칙(고른 결재자 picks), 아니면 옛 결재선
  const line = [{ step: 0, 직급코드: author.position || '행정담당', empId: author.id, name: author.name, act: '작성', at: _acNow_(), opinion: '' }];
  ids.forEach(function (id) {
    const e = roster.filter(function (x) { return x.id === id; })[0];
    if (e && id !== author.id && !line.some(function (x) { return x.empId === id; })) line.push({ step: line.length, 직급코드: e.position || '결재자', empId: e.id, name: e.name, act: '대기', at: '', opinion: '' });
  });
  return line;
}
function _acPreviewLine_() {
  const who = _rosterPerson_() || {};
  if (!who.id) return [];
  return _acBuildLine_(who, _acRoster_()).slice(1).map(function (x) { return { name: x.name, code: x.직급코드 }; });
}

function _acProp_(k) { try { return PropertiesService.getScriptProperties().getProperty(k) || ''; } catch (e) { return ''; } }
// 결재 방식: 기본 = 앱 안 결재(결재함·메일, 51_approval_store.js), 슬랙 결재 켬 = 슬랙 결재 봇(80_slackbot.js 의 _slackAcSubmit_).
function _acUseApp_() { return _appEdition_() === 'basic'; }
function _acSetupProblem_() { return _acUseApp_() ? '' : _slackAcProblem_(); }          // 상신을 막는 설정 문제(슬랙판의 봇 연결 등) — 없으면 ''
// 앱 결재가 한 단계 진행될 때마다 출근부 시트의 결재JSON·결재상태를 맞춘다 — 화면·급여 확정 조건(_acState_)·대체휴무가 예전처럼 이 시트를 읽는다.
function _acMirror_(rec, event) {
  var c = rec.content || {}, sh = _acSheet_();
  var r = _acRows_().filter(function (x) { return String(x['문서ID']) === String(c.acDocId); })[0];
  if (!r) return;
  var hm = {}; AC_HEADERS.forEach(function (h, i) { hm[h] = i + 1; });
  var old = _acJson_(r['결재JSON'], {}) || {};
  var j = JSON.parse(JSON.stringify(rec.j)); j.appReq = rec.docId; j.cap = old.cap || j.cap || '';
  var status;
  if (j.state === '회수') { j.state = '반려'; j.withdrawn = true; status = '회수'; }          // 출근부 시트의 회수 표기와 같게(_acState_ 는 '회수' 상태를 모른다)
  else if (j.state === '완료') status = '완료';
  else if (j.state === '반려') status = '반려';
  else status = '결재대기(' + ((j.line[j.cursor] || {}).name || '') + ')';
  sh.getRange(r._row, hm['결재JSON']).setValue(JSON.stringify(j));
  sh.getRange(r._row, hm['결재상태']).setValue(status);
  if (event === 'withdrawn') {          // 확정자가 결재함에서 회수 → 출근부 화면의 회수와 같게 해제 표시(다시 확정할 수 있게)
    sh.getRange(r._row, hm['해제일시']).setValue(_acNow_()); sh.getRange(r._row, hm['해제자']).setValue(rec.applicantName); sh.getRange(r._row, hm['해제사유']).setValue('결재함에서 회수');
  }
  if (event === 'done') { try { _ocSyncCore_(+c.year, +c.month); } catch (e) {} }          // 결재가 끝난 달의 대체휴무 부여를 바로 맞춘다(새벽에도 다시 맞춤)
}
// 결재 종류 등록은 56_attclose_approval.js(결재 엔진 파일보다 뒤에 읽혀야 한다 — 파일 이름 순서)
function _acLink_(query) {
  let base = '';
  try { base = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  base = base || _acProp_('WEBAPP_URL');
  return base ? base + (query ? (base.indexOf('?') === -1 ? '?' : '&') + query : '') : '';
}
function _acSummary_(year, month, check, exceptions, tol) {
  const s = check.summary, L = [];
  L.push(year + '년 ' + month + '월 출근부 (직원 ' + s.직원수 + '명, 허용 오차 ' + tol + '분)');
  L.push('점검: 이상 ' + s.이상건수 + '건 → 예외 확정 ' + exceptions.length + '건' + (s.확인건수 ? ' · 한도 초과 등 확인만 ' + s.확인건수 + '건' : '') + (check.limit ? ' · 월 시간외 한도 ' + check.limit + '시간' : ''));
  const by = {}; exceptions.forEach(function (x) { by[x.cat] = (by[x.cat] || 0) + 1; });
  if (exceptions.length) L.push('예외 분류: ' + Object.keys(by).map(function (k) { return k + ' ' + by[k]; }).join(', '));
  exceptions.slice(0, 4).forEach(function (x) { L.push('· ' + x.name + ' ' + x.date.slice(5) + ' ' + x.cat + ' — 사유: ' + String(x.reason).replace(/\s+/g, ' ').slice(0, 40)); });
  if (exceptions.length > 4) L.push('… 외 ' + (exceptions.length - 4) + '건 (인사·회계 앱 근태관리 › 출근부 확정에서 전체 확인)');
  return L.join('\n');
}
// ── 확정 + 상신 ────────────────────────────────────────────────────────
//   exceptions = [{ id, reason }] — 점검에서 안 맞은 항목을 본인이 판단해 예외로 넘기는 것. 안 맞는 항목마다 사유가 있어야 확정된다.
function confirmAttendanceClose(year, month, tolMin, exceptions, picks) {          // picks = {직급: 직원ID}(직급 방식에서 고를 결재자)
  requireHrWrite_();
  if (!isStaff_()) return { success: false, message: AC_ONLY_STAFF };
  const ymv = _acYM_(year, month); year = ymv.year; month = ymv.month;
  const who = _rosterPerson_() || {};
  if (!who.id) return { success: false, message: '직원명부에 등록된 계정으로만 확정(상신)할 수 있습니다.' };
  if (!_acMonthEnded_(year, month)) return { success: false, message: '월이 끝난 뒤에 확정할 수 있습니다.' };
  const setupBad = _acSetupProblem_();
  if (setupBad) return { success: false, message: setupBad };
  const tol = _acTol_(tolMin);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let docId = '', rowNo = 0, started = null, result = null;
  try {
    const state = _acState_(year, month);
    if (state.locked) return { success: false, message: state.status === '완료' ? '이미 결재가 완료된 달입니다.' : '이미 결재가 진행 중입니다.' };
    const check = _acCompute_(year, month, tol);
    const exMap = {}; (exceptions || []).forEach(function (x) { if (x && x.id) exMap[String(x.id)] = String(x.reason || '').trim(); });
    const used = [], missing = [];
    check.employees.forEach(function (e) {
      e.issues.forEach(function (i) {
        const reason = exMap[i.id];
        if (!reason || reason.length < 2) { missing.push(e.name + ' ' + i.date.slice(5) + ' ' + i.cat); return; }
        used.push({ id: i.id, empId: e.empId, name: e.name, date: i.date, cat: i.cat, msg: i.msg, reason: reason.slice(0, 200) });
      });
    });
    if (missing.length) return { success: false, message: '맞지 않는 항목 ' + missing.length + '건에 사유(예외 처리)가 없습니다: ' + missing.slice(0, 5).join(', ') + (missing.length > 5 ? ' …' : '') };
    const pk = _orgLineFor_(who, '출근부 확정', _apEmployees_(), picks);
    if (pk.error) return { success: false, message: pk.error };
    const line = _acBuildLine_(who, _acRoster_(), picks);
    if (line.length < 2) return { success: false, message: '결재자가 없습니다. 설정 › 조직 설정에서 팀장와 결재선을 저장해 주세요.' };
    const round = state.round + 1;
    docId = 'AC-' + year + _acPad_(month) + '-' + round;
    const j = { state: '진행', cap: line[line.length - 1].직급코드, line: line, cursor: 1, updatedAt: _acNow_() };
    if (_orgRules_().rank.on) j.picks = pk.used;          // 고른 결재자(결재JSON 에 picks 로 남김)
    const sh = _acSheet_();
    sh.appendRow([docId, year, month, round, who.id, who.name, _acNow_(), tol,
      JSON.stringify({ 직원수: check.summary.직원수, 이상건수: check.summary.이상건수, 확인건수: check.summary.확인건수, 분류: check.summary.분류, 한도: check.limit }),
      JSON.stringify(used), JSON.stringify(j), '결재대기(' + line[1].name + ')', '', '', '']);
    rowNo = sh.getLastRow();
    sh.getRange(rowNo, 1).setNumberFormat('@');
    if (_acUseApp_()) {          // 앱 안 결재(공용 기본판) — 같은 잠금 안에서 시작, 메일은 잠금을 푼 뒤
      try {
        started = _apStartCore_('출근부확정', { id: who.id, name: who.name, team: who.team, position: who.position }, { year: year, month: month, acDocId: docId, summary: _acSummary_(year, month, check, used, tol) }, picks);
      } catch (e) {          // 중간 오류 — 출근부 줄을 지우고, 결재함에 문서가 이미 저장됐으면 닫는다(달이 '결재중'으로 잠긴 채 남지 않게)
        console.error('출근부 결재 시작 실패: ' + e);
        sh.deleteRow(rowNo); rowNo = 0;
        try { _apAll_().filter(function (x) { return x.kind === '출근부확정' && x.j.state === '진행' && String((x.content || {}).acDocId) === docId; })
          .forEach(function (x) { _apCloseByAdmin_(x.docId, '시스템', '상신 중 오류'); }); } catch (e2) {}
        return { success: false, message: '결재를 올리는 중 오류가 났습니다. 잠시 뒤 다시 시도해 주세요. (확정되지 않았습니다)' };
      }
      if (!started.out.success) { sh.deleteRow(rowNo); rowNo = 0; return { success: false, message: started.out.message + ' (확정되지 않았습니다)' }; }
    } else if (!_slackAcSubmit_(docId, year, month, _acSummary_(year, month, check, used, tol))) {
      sh.deleteRow(rowNo); rowNo = 0;                       // 슬랙으로 못 보냈으면 확정하지 않는다(결재 라인이 멈추는 것을 막음)
      return { success: false, message: '결재 요청을 슬랙으로 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요. (확정되지 않았습니다)' };
    }
    const shown = started ? started.rec.j.line.slice(1).map(function (x) { return { name: x.name, code: x.직급코드 || '' }; })          // 앱 결재는 실제 결재 라인(부재 규칙 반영)으로 알린다
      : line.slice(1).map(function (x) { return { name: x.name, code: x.직급코드 }; });
    result = { success: true, docId: docId, message: year + '년 ' + month + '월 출근부를 확정하고 결재를 상신했습니다. (' + shown.map(function (x) { return (x.name + ' ' + x.code).trim(); }).join(' → ') + ')', line: shown.map(function (x) { return x.name; }) };
  } finally { lock.releaseLock(); }
  if (started && started.rec && started.rec.j.state === '진행') _apNotify_('request', started.rec, started.emp);          // 첫 결재자에게 메일(잠금 밖)
  return result;
}

// 회수(결재 중인 문서를 거둠 — 확정자·행정담당자) / 해제(결재 완료된 달을 다시 엶 — 전체 권한자만). 사유 필수, 이력은 시트에 남는다.
function reopenAttendanceClose(year, month, reason) {
  requireHrWrite_();
  const ymv = _acYM_(year, month); year = ymv.year; month = ymv.month;
  reason = String(reason || '').trim();
  if (reason.length < 2) return { success: false, message: '사유를 입력하세요.' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let closed = null, out = null;
  try {
    const st = _acState_(year, month);
    if (!st.locked) return { success: false, message: '확정(결재 중·완료)된 달이 아닙니다.' };
    if (st.status === '완료') requireAdmin_();           // 결재가 끝난 달을 여는 건 전체 권한자만
    const sh = _acSheet_(), hm = {}; AC_HEADERS.forEach(function (h, i) { hm[h] = i + 1; });
    if (st.status === '결재중') {                         // 회수 — 봇이 더는 이어 가지 않도록 결재JSON 을 반려로 닫는다
      const j = _acJson_(sh.getRange(st.row, hm['결재JSON']).getValue(), {});
      if (j.appReq) closed = _apCloseByAdmin_(j.appReq, (_rosterPerson_() || {}).name || '', reason);          // 앱 결재면 결재함의 문서도 닫는다
      j.state = '반려'; j.withdrawn = true; j.updatedAt = _acNow_();
      sh.getRange(st.row, hm['결재JSON']).setValue(JSON.stringify(j));
      sh.getRange(st.row, hm['결재상태']).setValue('회수');
    }
    const who = _rosterPerson_() || {}, by = who.name || (function () { try { return _whoEmail_(); } catch (e) { return ''; } })();
    sh.getRange(st.row, hm['해제일시']).setValue(_acNow_()); sh.getRange(st.row, hm['해제자']).setValue(by); sh.getRange(st.row, hm['해제사유']).setValue(reason.slice(0, 200));
    _ocSyncCore_(year, month);          // 이 달로 부여한 대체휴무를 거둔다(다시 완료되면 다시 부여)
    out = { success: true, message: year + '년 ' + month + '월 출근부 ' + (st.status === '완료' ? '확정을 해제' : '결재를 회수') + '했습니다. 고친 뒤 다시 확정하세요.' };
  } finally { lock.releaseLock(); }
  if (closed) { try { _apNotify_('withdrawn', closed.rec, _apEmployees_(), closed.who); } catch (e) {} }          // 차례였던 결재자에게 회수 알림(잠금 밖)
  return out;
}

// ── 다른 기능과의 연결 ─────────────────────────────────────────────────
// 근태 파일 업로드 — 확정(결재 중·완료)된 달의 날짜가 들어 있으면 막는다. ymList: ['2026-11', …]
function _acBlockedMonths_(ymList) {
  const seen = {}, blocked = [];
  (ymList || []).forEach(function (ym) {
    if (!ym || seen[ym]) return; seen[ym] = true;
    const st = _acState_(parseInt(ym.slice(0, 4), 10), parseInt(ym.slice(5, 7), 10));
    if (st.locked) blocked.push(ym.slice(0, 4) + '년 ' + parseInt(ym.slice(5, 7), 10) + '월(' + st.status + ')');
  });
  return blocked;
}
// 급여 확정 조건(2026-11-24, 사용자 기준) — 급여는 그 달 급여대장 + **전월 시간외** 로 계산한다:
//   · 2~11월 급여 = 전월 출근부 결재가 완료돼야 한다(기관 규칙의 시작 월 이전 달은 영향 없음).
//   · 12월 급여 = 12월 급여 + 11월 시간외 + 12월 시간외 — 11월 출근부 결재 완료(2027년부터) + 12월 시간외 직접 입력 저장(12월 20일 즈음 마무리라 출근부를 기다리지 않음). 2026년 12월은 출근부를 쓰기 전이라 직접 입력만 필요.
//   · 1월 급여 = 전월(12월) 시간외는 이미 12월 급여에 들어갔으므로 출근부 조건 없음.
//   asIs = 저장된 월급표를 그대로 잠그는 경우(시간외 입력은 묻지 않는다). 막으면 안내 문구를, 아니면 ''.
function _acPayrollGate_(year, month, asIs) {
  if (!_buildSettingsRaw_(year).positionRulesSet) return year + '년 기본급·제수당 설정에서 시간외수당 제외 직급·관리자수당 대상 직급을 확인하고 저장해야 급여를 확정할 수 있습니다.';
  if (month <= 1) return '';
  const py = year, pm = month - 1;
  if (_acYm_(py, pm) >= _acRequireFrom_()) {
    const st = _acState_(py, pm);
    if (st.status !== '완료') return '급여는 전월 시간외 실적 기준이라 ' + py + '년 ' + pm + '월 출근부 결재가 완료돼야 확정할 수 있습니다. (지금: ' + st.status + ') 근태관리 › 출근부 확정에서 먼저 확정·결재해 주세요.';
  }
  if (month === 12 && !asIs && _oiRequired_(year, 12) && !_oiMap_(year, 12).saved) return '12월 급여는 12월 시간외 시간을 직접 입력해야 확정할 수 있습니다. 급여대장 12월 화면 위쪽의 [12월 시간외 직접 입력]에서 입력·저장해 주세요.';
  return '';
}
// 급여 화면에서 보여 줄 전월 출근부 상태
function getAttendanceCloseGate(year, month) {
  requireAdmin_();
  const msg = _acPayrollGate_(parseInt(year, 10), parseInt(month, 10));
  return { blocked: !!msg, message: msg };
}

// 편집기 진단 — 결재 봇 연결, 그리고 행정담당자(권한 '관리자')마다 결재 라인이 어떻게 만들어지는지(직원ID·팀·직급만, 이름은 적지 않는다).
//   편집기 계정은 직원명부에 없을 수 있어 지금 계정의 라인은 비어 나온다 — 그래서 명부의 행정담당자 전원을 대신 보여 준다.
function 진단_출근부결재() {
  requireAdmin_();          // 편집기(전체 권한 계정)에서만 — 밑줄 없는 함수는 화면 밖에서도 부를 수 있다(2026-11-28)
  const who = _rosterPerson_() || {}, out = [], roster = _acRoster_();
  out.push('판: ' + (_acUseApp_() ? '기본판(앱 결재)' : '슬랙판(슬랙 결재 봇)') + ' · 상신 설정: ' + (_acSetupProblem_() || '문제 없음') + ' · 앱 주소: ' + (_acLink_('') ? '있음' : '없음'));
  out.push('지금 계정 직원ID: ' + (who.id || '(직원명부에 없음)') + ' · 팀 ' + (who.team || '-') + ' · 직급 ' + (who.position || '-'));
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부'), staff = [];
  if (sh && sh.getLastRow() > 1) sh.getDataRange().getValues().slice(1).forEach(function (r) {
    const id = String(r[0] || '').trim(), st = String(r[23] || '').trim().toUpperCase();
    if (!id || st === 'N' || (!st && r[22])) return;
    if (_roleOfRow_(r) === 'staff') staff.push({ id: id, name: '', team: String(r[8] || '').replace(/\s+/g, ''), position: String(r[9] || '').replace(/\s+/g, '') });
  });
  out.push('행정담당자(출근부 확정 권한) ' + staff.length + '명:');
  staff.forEach(function (a) {
    const line = _acBuildLine_(a, roster).slice(1).map(function (x) { return x.직급코드 + '(' + x.empId + ')'; });
    out.push('  · ' + a.id + ' (' + a.team + ' ' + a.position + ') → ' + (line.length ? line.join(' → ') : '결재자 없음'));
  });
  const org = _orgRules_();
  out.push('조직 설정 저장: ' + (org.configured ? '됨' : '안 됨') + ' · 결재선 ' + org.line.length + '명');
  Logger.log(out.join('\n'));
  return out;
}
