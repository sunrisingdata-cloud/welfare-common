// =========================================================================
// 시간외 → 대체휴무 (2026-11-30, 사용자 확정)
//   · 그 달 승인 시간외를 날짜순으로 월 한도(제수당 설정)까지 수당, 넘는 시간은 대체휴무. 직원은 고르지 않는다.
//   · 대체휴무 = 한 달의 (넘는 1배×1 + 넘는 1.5배×1.5)를 합친 뒤 소수점 이하 버림. 1배 = 소정근로를 못 채운 날의 보충분.
//   · 행정담당자·전체 권한, 팀장(자기 팀)이 그 근무월의 급여 확정 전까지 수당 시간을 고친다. 팀장 본인 것은 팀장이 못 고친다.
//   · 출근부 결재가 완료된 달만 휴가대장에 부여한다(매일 새벽 · 수정할 때 · 급여 확정 때 맞춤). 확정을 해제하면 거둔다.
//   · 12월 근무분은 급여대장에 직접 입력한 수당 시간(42_overtime_input.js)이 기준이고 남는 시간만 대체휴무(두 번 주지 않게).
//   · 시간외수당 대상이 아닌 직급(제수당 설정)은 뺀다. 한도가 설정되지 않은 해는 전부 수당(지금까지의 동작).
//   · 시트 `시간외대체` = 사람이 고친 값만(없으면 자동 계산).
// =========================================================================

var OC_SHEET = '시간외대체';
var OC_HEADERS = ['연', '월', '직원ID', '수당1배', '수당1.5배', '수정자', '수정일시'];
// 대체휴무를 시작하는 근무월은 기관 규칙(05_org_rules.js _ocFrom_, 비면 쓰지 않음 = 전부 수당)
var OC_NOTE = '시간외 대체휴무 ';              // 휴가대장 사유 = 이 말 + 근무월. 이 줄은 앱이 맞춰 쓴다.

function _ocYm_(y, m) { return y + '-' + ('0' + m).slice(-2); }
function _ocR_(n) { return Math.round(n * 100) / 100; }

// 순수 계산. days = [{date, h10, h15}], limit 0 = 한도 없음, manual = {pay10, pay15} | null
function _ocSplit_(days, limit, manual) {
  let room = limit > 0 ? limit : Infinity, t10 = 0, t15 = 0, p10 = 0, p15 = 0;
  days.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (d) {
    const a = Math.min(d.h10, room); room -= a;
    const b = Math.min(d.h15, room); room -= b;
    t10 += d.h10; t15 += d.h15; p10 += a; p15 += b;
  });
  t10 = _ocR_(t10); t15 = _ocR_(t15);
  let unpaid;
  if (manual) {
    // 사람이 정한 수당 시간. 1배·1.5배를 바꿔 적어도 '전체 − 수당'보다 많이 휴가로 주지 않는다.
    unpaid = Math.max(0, t10 + t15 - manual.pay10 - manual.pay15);
    p10 = Math.min(manual.pay10, t10); p15 = Math.min(manual.pay15, t15);
  } else unpaid = t10 + t15 - p10 - p15;
  const c15 = Math.min(Math.max(0, t15 - p15), unpaid), c10 = Math.min(Math.max(0, t10 - p10), unpaid - c15);
  return { total10: t10, total15: t15, pay10: _ocR_(p10), pay15: _ocR_(p15), compHours: Math.floor(c10 + c15 * 1.5 + 1e-6) };
}

function _ocLimit_(year, month) {
  const s = _buildSettingsRaw_(year) || {};
  const inChange = s.overtimeChangeStart && s.overtimeChangeEnd && month >= s.overtimeChangeStart && month <= s.overtimeChangeEnd;
  return Number(inChange ? (s.overtimeChangeLimit || 0) : (s.overtimeHourLimit || 0)) || 0;
}
function _ocManual_(year, month) {
  const out = {};
  _pcRows_(OC_SHEET, OC_HEADERS).forEach(function (r) {
    if (parseInt(r['연'], 10) === year && parseInt(r['월'], 10) === month) out[String(r['직원ID'])] = { pay10: Number(r['수당1배']) || 0, pay15: Number(r['수당1.5배']) || 0, by: String(r['수정자'] || ''), at: _pcStr_(r['수정일시']), row: r._row };
  });
  return out;
}

// 그 근무월에 시간외가 있는 직원(원장 제외)의 분할. ignoreInput = 12월 직접 입력을 무시한 자동값(입력 화면의 참고값)
function _ocMonth_(year, month, memo, ignoreInput) {
  const work = _workSummary_(year, month, memo), limit = _ocLimit_(year, month);
  const manual = _ocManual_(year, month);
  const input = (!ignoreInput && month === 12 && _oiRequired_(year, 12)) ? _oiMap_(year, 12) : { saved: false };
  const out = [], rules = _buildSettingsRaw_(year);
  _dbEmployees_().forEach(function (e) {
    const w = work[e.id];
    if (!w || !w.days || !w.days.length || !_posPay_(rules, e.position).otPay) return;          // 시간외수당 대상이 아닌 직급은 뺀다
    let m = month === 12 ? null : (manual[e.id] || null);
    if (input.saved) { const i = input.map[e.id] || {}; m = { pay10: i.overtime10 || 0, pay15: i.overtime15 || 0 }; }
    const s = _ocSplit_(w.days, limit, m);
    s.empId = e.id; s.name = e.name; s.team = e.team;
    s.manual = month !== 12 && !!manual[e.id]; s.by = s.manual ? manual[e.id].by : ''; s.at = s.manual ? manual[e.id].at : '';
    out.push(s);
  });
  return out;
}

// 급여에 넣을 시간외 {직원ID: {overtime10, overtime15}} — 시작 전 달은 예전 그대로
function _ocPay_(year, month, memo, ignoreInput) {
  const work = _workSummary_(year, month, memo);
  if (_ocYm_(year, month) < _ocFrom_()) return work;
  const out = {};
  Object.keys(work).forEach(function (id) { out[id] = { overtime10: work[id].overtime10, overtime15: work[id].overtime15 }; });
  _ocMonth_(year, month, memo, ignoreInput).forEach(function (s) { out[s.empId] = { overtime10: s.pay10, overtime15: s.pay15 }; });
  return out;
}

// 그 근무월의 급여(다음 달, 12월 근무분은 12월)가 확정됐는지
function _ocPayLocked_(year, month) { return _pcLockState_(year, month === 12 ? 12 : month + 1).locked; }

// 휴가대장의 이 근무월 자동 부여 줄을 분할 결과에 맞춘다. 확정된 급여의 근무월(12월 제외)은 건드리지 않는다. 잠금(LockService)은 부르는 쪽에서.
function _ocSyncCore_(year, month) {
  if (month !== 12 && _ocPayLocked_(year, month)) return 0;
  const before = _ocYm_(year, month) < _ocFrom_();          // 시작 전 달(또는 대체휴무를 끈 경우): 전부 수당 → 예전에 자동 부여한 줄이 있으면 거둔다
  const tag = OC_NOTE + _ocYm_(year, month), sh = _ensureLeaveGrantSheet_(), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 8).getValues() : [];
  const mine = [];
  rows.forEach(function (r, i) { if (String(r[4]) === '대체휴무' && String(r[6]) === tag && String(r[7]) === '자동') mine.push({ row: i + 2, id: String(r[0]), days: Number(r[5]) || 0 }); });
  const want = {};
  if (!before && _acState_(year, month).status === '완료') _ocMonth_(year, month, {}).forEach(function (s) { if (s.compHours > 0) want[s.empId] = { name: s.name, days: s.compHours / 8 }; });
  let changed = 0;
  mine.reverse().forEach(function (g) {          // 아래 줄부터 — 지워도 위 줄 번호가 밀리지 않는다
    const w = want[g.id];
    if (!w) { sh.deleteRow(g.row); changed++; return; }
    if (w.days !== g.days) { sh.getRange(g.row, 6).setValue(w.days); changed++; }
    delete want[g.id];
  });
  const today = av_today();                       // 부여일 = 실제 부여한 날(직원별 리셋 기준에 걸려 바로 사라지지 않게)
  Object.keys(want).forEach(function (id) {
    sh.appendRow([id, want[id].name, av_ymd(today), today.getFullYear(), '대체휴무', want[id].days, tag, '자동', '유급']); changed++;
  });
  return changed;
}
function _ocSync_(year, month) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return _ocSyncCore_(year, month); } finally { lock.releaseLock(); }
}
// 매일 새벽(av_dailyGrant) — 지난 3개월
function _ocSyncRecent_() {
  const t = av_today();
  for (let back = 1; back <= 3; back++) { const d = new Date(t.getFullYear(), t.getMonth() - back, 1); _ocSync_(d.getFullYear(), d.getMonth() + 1); }
}

// ── 화면(근태 › 시간외 › 대체휴무) ─────────────────────────────────────────
// 보는 범위: 행정담당자·전체 = 전 직원 / 팀장 = 자기 팀 / 그 밖 = 본인. asId 는 직원 화면 미리보기(보기 전용).
function _ocActor_(asId) {
  const as = asId ? _myEmp_(asId) : null;
  const p = as || _rosterPerson_() || {};
  const staff = as ? as.hr : isHrWriter_();          // 인사·근태를 고치는 권한(행정담당자·관리자·마스터)
  if (!staff && !p.id) throw new Error('재직 중인 직원만 볼 수 있습니다.' + _whoForError_());
  return { id: p.id || '', staff: staff, teams: p.id ? _orgRules_().ledTeams(p.id) : [], preview: !!as };          // teams = 팀장인 팀
}
function _ocCanSee_(a, id, team) { return a.staff || id === a.id || a.teams.indexOf(_orgKey_(team)) !== -1; }
function _ocCanEdit_(a, id, team) {
  if (a.preview || (a.teams.length && id === a.id)) return false;          // 팀장 본인 것은 팀장이 못 고침
  return a.staff || a.teams.indexOf(_orgKey_(team)) !== -1;
}

function getOtComp(year, month, asId) {
  const a = _ocActor_(asId);
  year = parseInt(year, 10); month = parseInt(month, 10);
  if (!(year >= 2000 && month >= 1 && month <= 12)) throw new Error('연·월을 확인하세요.');
  const started = _ocYm_(year, month) >= _ocFrom_();
  const locked = started && _ocPayLocked_(year, month);
  const rows = !started ? [] : _ocMonth_(year, month, {}).filter(function (s) { return _ocCanSee_(a, s.empId, s.team); });
  rows.forEach(function (s) { s.canEdit = month !== 12 && !locked && _ocCanEdit_(a, s.empId, s.team); });
  rows.sort(function (x, y) { return String(x.team).localeCompare(String(y.team), 'ko') || String(x.name).localeCompare(String(y.name), 'ko'); });
  return { year: year, month: month, from: _ocFrom_(), started: started, limit: _ocLimit_(year, month), locked: locked, close: started ? _acState_(year, month).status : '', rows: rows };
}

// pay10·pay15 가 null 이면 고친 값을 지우고 자동 계산으로 되돌린다
function saveOtComp(year, month, empId, pay10, pay15) {
  const a = _ocActor_();
  year = parseInt(year, 10); month = parseInt(month, 10); empId = String(empId || '').trim();
  if (!(month >= 1 && month <= 11) || _ocYm_(year, month) < _ocFrom_()) return { success: false, message: month === 12 ? '12월 근무분은 급여대장의 12월 시간외 입력이 기준입니다.' : (_ocFrom_() === INST_RULE_OFF_YM ? '대체휴무를 쓰지 않는 기관입니다(설정 › 기초 설정 › 기관 규칙).' : _ocFrom_().slice(0, 4) + '년 ' + (+_ocFrom_().slice(5)) + '월 근무분부터 고칠 수 있습니다.') };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (_ocPayLocked_(year, month)) return { success: false, message: '이 달 시간외가 들어가는 급여가 확정되어 고칠 수 없습니다.' };
    const s = _ocMonth_(year, month, {}).filter(function (x) { return x.empId === empId; })[0];
    if (!s) return { success: false, message: '그 달에 시간외가 없는 직원입니다.' };
    if (!_ocCanEdit_(a, empId, s.team)) return { success: false, message: '이 직원의 시간외는 고칠 수 없습니다. (행정담당자 또는 해당 팀장, 책임자 본인 것은 행정담당자)' };
    const auto = pay10 === null || pay10 === undefined || pay10 === '';
    let v10 = 0, v15 = 0;
    if (!auto) {
      v10 = Number(pay10); v15 = Number(pay15);
      if (!(v10 >= 0 && v10 <= s.total10 && v15 >= 0 && v15 <= s.total15)) return { success: false, message: '수당 시간은 0부터 그 달 시간외 시간까지만 넣을 수 있습니다.' };
      v10 = _ocR_(v10); v15 = _ocR_(v15);
    }
    const sh = _pcSheet_(OC_SHEET, OC_HEADERS), old = _ocManual_(year, month)[empId];
    if (auto) { if (old) sh.deleteRow(old.row); }
    else {
      const who = (_rosterPerson_() || {}).name || _pcUser_();
      const line = [year, month, empId, v10, v15, who, _pcNow_()];
      if (old) sh.getRange(old.row, 1, 1, line.length).setValues([line]); else _pcAppend_(sh, line, [7]);
    }
    _ocSyncCore_(year, month);
    return { success: true };
  } finally { lock.releaseLock(); }
}
