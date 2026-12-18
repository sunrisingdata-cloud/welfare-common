// =========================================================================
// 휴가 신청·휴가 취소 신청 — 앱 안 결재(공용판 묶음 4, 2026-12-01). 규칙: APPROVAL_RULES.md 2·4·5절.
//   슬랙 결재 봇(sunrising-approval index.js leave_submit·leave_approve·/휴가취소)과 **같은 검사·같은 기록 형식**:
//     · 기간 글자(period): 일단위 'YYYY-MM-DD (N일)' 또는 'YYYY-MM-DD~YYYY-MM-DD (N일)', 시간차 'YYYY-MM-DD HH:mm~HH:mm'
//     · 사용 시간: 일단위 = 근무일(주말·공휴일 제외) × 8, 시간차 = 종료−시작(5시간 이상이면 휴게 1시간 뺌)
//     · 결재문서 상세JSON: { leaveType, form, period, usedHours, reason, delegateTo?, delegateName? } — 잔여·근태·급여 계산이 이 칸을 읽는다
//   믹스(두 종류 섞기)·첨부·캘린더는 3단계라 아직 없다.
//   휴가 종류별 특별 규칙(보건휴가: 여성·월 1회 / 개관기념일: 6월 30일까지)은 휴가 설정의 이름을 보고 적용한다(인사·회계 잔여 계산·봇과 같음).
// =========================================================================

var LV_DAY_HOURS = 8;
var LV_DELEGATE_MIN_DAYS = 2;
var LV_MAX_SPAN_DAYS = 92;          // 한 번에 신청할 수 있는 기간(달력 날짜 수) — 아주 먼 날짜로 계산이 멈추지 않게
// 신청 날짜는 올해 앞뒤 1년 안
function _lvYearOk_(ymd) { var y = +ymd.slice(0, 4), now = +_apToday_().slice(0, 4); return y >= now - 1 && y <= now + 1; }          // 결재하는 사람이 일단위 2일 이상이면 위임을 고른다(봇 delegate.js 와 같음)

function _lvYmd_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var s = String(v == null ? '' : v).trim(), m = s.match(/(\d{4})[-.\/]\s*(\d{1,2})[-.\/]\s*(\d{1,2})/);
  if (!m) return '';
  var d = new Date(+m[1], +m[2] - 1, +m[3]);          // 없는 날짜(2월 31일 등)는 거절
  if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return '';
  return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}
function _lvTime_(v) { var m = String(v == null ? '' : v).match(/^(\d{1,2}):(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; }
function _lvHolidays_() {
  var set = {};
  try {
    var sh = _apSs_().getSheetByName('공휴일');
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { var d = _lvYmd_(r[0]); if (d) set[d] = true; });
  } catch (e) {}
  return set;
}
// 근무일 수(주말·공휴일 제외) — 봇 countWorkdays 와 같다
function _lvWorkdays_(from, to, holidays) {
  var s = new Date(from + 'T00:00:00'), e = new Date(to + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return 0;
  var n = 0;
  for (var cur = new Date(s); cur <= e; cur.setDate(cur.getDate() + 1)) {
    var dow = cur.getDay(), ymd = Utilities.formatDate(cur, 'Asia/Seoul', 'yyyy-MM-dd');
    if (dow !== 0 && dow !== 6 && !holidays[ymd]) n++;
  }
  return n;
}
// 시간차 사용 시간 — 봇 calcLeaveHours 와 같다(5시간 이상이면 휴게 1시간 뺌, 소수 둘째 자리)
function _lvHours_(start, end) {
  var a = start.split(':').map(Number), b = end.split(':').map(Number);
  var mins = Math.max(0, (b[0] * 60 + b[1]) - (a[0] * 60 + a[1])), h = mins / 60;
  if (h >= 5) h -= 1;
  return Math.round(h * 100) / 100;
}
function _lvGender_(empId) {
  var sh = _apSs_().getSheetByName('직원명부'), d = sh ? sh.getDataRange().getValues() : [];
  for (var i = 1; i < d.length; i++) if (String(d[i][0]).trim() === String(empId)) return String(d[i][24] || '').trim();          // Y열 성별(봇과 같음)
  return '';
}
function _lvIsFemale_(empId) { var g = _lvGender_(empId); return g.indexOf('여') === 0 || g.toUpperCase() === 'F'; }

// 신청할 수 있는 휴가 종류(휴가 설정에서 '사용'·'신청 가능'). 보건휴가는 여성만.
function _lvRequestTypes_(empId) {
  var female = null;
  return _leaveTypes_().filter(function (t) {
    if (!t.on || !t.slack) return false;
    if (t.name === '보건휴가') { if (female === null) female = _lvIsFemale_(empId); return female; }
    return true;
  });
}
// 이 사람이 진행 중인(결재 안 끝난) 같은 종류 휴가 시간 합 — 잔여 확인 때 함께 뺀다(동시에 두 건 내는 것 방지)
function _lvPendingHours_(empId, type, exceptId) {
  return _apAll_().filter(function (x) {
    return x.kind === '휴가' && x.j.state === '진행' && x.applicantId === String(empId) && x.docId !== exceptId && x.content && x.content.leaveType === type;
  }).reduce(function (s, x) { return s + (Number(x.content.usedHours) || 0); }, 0);
}
function _lvBalanceHours_(empId, type) {
  var b = _leaveBalance_(empId).filter(function (x) { return x.item === type; })[0];
  return b ? Number(b.balanceHours) || 0 : 0;
}
// 결재문서: 이번 달에 승인된 보건휴가가 있는가(월 1회) — 봇 usedHealthLeaveInMonth 와 같다
function _lvHealthUsed_(empId, ym) {
  return _apDocRows_().some(function (r) {
    if (String(r[2]) !== String(empId) || String(r[6]) !== '휴가' || String(r[11]) !== '승인') return false;
    var d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) { return false; }
    var m = String(d.period || '').match(/\d{4}-\d{2}/);
    return d.leaveType === '보건휴가' && !!m && m[0] === ym;
  });
}
// 위임 받을 수 있는 사람(조직 설정의 팀장·결재선, 본인 제외, 재직) — 결재하는 사람이 아니면 빈 목록(봇 delegateTargets 와 같음)
//   직급 방식이면 '팀장 + 결재 시작 직급 이상인 사람'(2026-12-18)
function _lvDelegateTargets_(me) {
  if (!_orgRead_()) return [];
  var org = _orgRules_(), emp = _apEmployees_();
  var leaders = [];
  _orgRead_().teams.forEach(function (t) { if (t.leaderId) leaders.push(t.leaderId); });
  var ids = org.line.concat(leaders).filter(function (id, i, a) { return id && a.indexOf(id) === i; });
  if (org.rank.on) ids = leaders.concat(_orgRankAtLeast_(emp)).filter(function (id, i, a) { return id && a.indexOf(id) === i; });
  if (ids.indexOf(String(me.id)) < 0) return [];
  var list = ids.filter(function (id) { return id !== String(me.id) && emp[id] && emp[id].active; }).map(function (id) { return emp[id]; });
  var same = function (e) { return list.filter(function (x) { return x.name === e.name; }).length > 1; };
  return list.map(function (e) { return { id: e.id, name: same(e) ? (e.name + ' ' + e.position).trim() : e.name }; });
}

// 화면 입력 → 신청 내용(검사 전). f = { leaveType, form:'일단위'|'시간차', startDate, endDate, startTime, endTime, reason, delegate:'none'|직원ID|'' }
function _lvBuild_(f, me) {
  f = f || {};
  var type = String(f.leaveType || '').trim();
  var t = _lvRequestTypes_(me.id).filter(function (x) { return x.name === type; })[0];
  if (!t) return { error: '신청할 수 없는 휴가 종류입니다.' };
  var start = _lvYmd_(f.startDate);
  if (!start) return { error: '시작일을 골라 주세요(없는 날짜는 고를 수 없습니다).' };
  if (!_lvYearOk_(start)) return { error: '올해 앞뒤 1년 안의 날짜만 신청할 수 있습니다.' };
  var reason = String(f.reason || '').trim().slice(0, 500);
  var c = { leaveType: type, paid: t.paid, kind: t.kind, startDate: start, reason: reason };
  if (f.form === '시간차') {
    var st = _lvTime_(f.startTime), et = _lvTime_(f.endTime);
    if (!st || !et || et <= st) return { error: '시작·종료 시각을 확인해 주세요(종료가 시작보다 늦어야 합니다).' };
    c.form = '시간차'; c.endDate = start; c.startTime = st; c.endTime = et;
    c.usedHours = _lvHours_(st, et);
    c.periodText = start + ' ' + st + '~' + et;
  } else {
    var end = _lvYmd_(f.endDate) || start;
    if (end < start) return { error: '종료일이 시작일보다 빠릅니다.' };
    if ((new Date(end + 'T00:00:00') - new Date(start + 'T00:00:00')) / 86400000 + 1 > LV_MAX_SPAN_DAYS) return { error: '한 번에 ' + LV_MAX_SPAN_DAYS + '일까지 신청할 수 있습니다. 나눠서 신청해 주세요.' };
    var days = _lvWorkdays_(start, end, _lvHolidays_());
    c.form = '일단위'; c.endDate = end; c.startTime = ''; c.endTime = '';
    c.days = days; c.usedHours = days * LV_DAY_HOURS;
    c.periodText = start === end ? start + ' (' + days + '일)' : start + '~' + end + ' (' + days + '일)';
  }
  if (!(c.usedHours > 0)) return { error: c.form === '일단위' ? '고른 기간에 근무일이 없습니다(주말·공휴일).' : '사용 시간이 0시간입니다.' };
  return { content: c };
}

// 신청·승인 때 공통 확인(잠금 안). pendingToo = 진행 중인 다른 신청까지 빼고 볼지(신청 때 true, 승인 때 false)
function _lvCheck_(c, empId, exceptId, pendingToo) {
  if (c.leaveType === '보건휴가' && _lvHealthUsed_(empId, c.startDate.slice(0, 7))) return '보건휴가는 월 1회만 사용할 수 있습니다. (' + c.startDate.slice(0, 7) + ' 이미 사용됨)';
  var fEnd = _foundationEnd_();
  if (c.leaveType === '개관기념일' && (c.endDate || c.startDate) > _apToday_().slice(0, 4) + '-' + fEnd) return '개관기념일 휴가는 올해 ' + (+fEnd.slice(0, 2)) + '월 ' + (+fEnd.slice(3)) + '일까지만 사용할 수 있습니다.';
  if (c.kind === '부여') {
    var bal = _lvBalanceHours_(empId, c.leaveType), pend = pendingToo ? _lvPendingHours_(empId, c.leaveType, exceptId) : 0;
    if (c.usedHours > bal - pend + 0.001) {
      return c.leaveType + ' 잔여가 부족합니다. (필요 ' + c.usedHours + '시간 / 잔여 ' + Math.max(bal, 0) + '시간' + (pend ? ', 결재 중인 신청 ' + pend + '시간' : '') + ')';
    }
  }
  return '';
}

AP_KINDS['휴가'] = {
  doc: '휴가', label: '휴가',
  summary: function (c) { return c.leaveType + ' ' + c.periodText + ' (' + c.usedHours + '시간)'; },          // 봇 결재대기와 같은 문구(사유 없음)
  detail: function (c) { return c.leaveType + ' (' + c.paid + ') · ' + c.form + ' · ' + c.periodText + ' · ' + c.usedHours + '시간' + (c.delegate ? ' · 결재 위임: ' + c.delegate.name : '') + (c.reason ? '\n사유: ' + c.reason : ''); },
  validate: function (c, me) { return _lvCheck_(c, me.id, '', true); },
  recheck: function (rec) { return _lvCheck_(rec.content, rec.applicantId, rec.docId, false); },          // 그 사이 다른 휴가가 승인돼 잔여가 줄었으면 승인 막음
  onDone: function (rec) {
    var c = rec.content, d = { leaveType: c.leaveType, form: c.form, period: c.periodText, usedHours: c.usedHours, reason: c.reason };
    if (c.delegate) { d.delegateTo = c.delegate.id; d.delegateName = c.delegate.name; }
    _apAppendDocRows_([Object.assign(_apDocBase_(rec, '승인'), { docType: '휴가', paid: c.paid, detailJson: JSON.stringify(d) })]);
  },
  onReject: function (rec) {
    var c = rec.content;
    _apAppendDocRows_([Object.assign(_apDocBase_(rec, '반려'), { docType: '휴가', paid: c.paid, detailJson: JSON.stringify({ leaveType: c.leaveType, form: c.form, period: c.periodText, usedHours: c.usedHours, reason: c.reason }) })]);
  }
};

// ── 화면: 신청 화면에 필요한 것(종류·잔여·진행 중 시간)
function getLeaveRequestInfo() {
  var me = _myEmp_();
  var bal = {}; _leaveBalance_(me.id).forEach(function (b) { bal[b.item] = b; });
  return {
    me: { name: me.name },
    types: _lvRequestTypes_(me.id).map(function (t) {
      var b = bal[t.name];
      return { name: t.name, paid: t.paid, kind: t.kind, balanceHours: t.kind === '부여' ? (b ? b.balanceHours : 0) : null, balanceText: t.kind === '부여' ? (b ? b.balanceText : '0시간') : '', pendingHours: _lvPendingHours_(me.id, t.name, '') };
    }),
    orgReady: !!_orgRead_(),
    approval: { 휴가: _orgPreviewFor_(me, '휴가', _apEmployees_()) },          // 직급 방식이면 고를 결재자 후보(신청·취소 모두 '휴가' 결재선)
    genderMissing: _leaveTypes_().some(function (t) { return t.name === '보건휴가' && t.on && t.slack; }) && !_empGender_(_lvGender_(me.id))          // 성별이 비어 보건휴가가 안 보이는 경우 안내
  };
}
// ── 화면: 휴가 신청. 위임을 골라야 하는데 안 골랐으면 { needDelegate, targets } 를 돌려주고 접수하지 않는다(봇과 같음)
function submitLeaveRequest(f) {          // f.picks = {직급: 직원ID}(직급 방식에서 고를 결재자)
  var me = _myEmp_();
  var b = _lvBuild_(f, me);
  if (b.error) return { success: false, message: b.error };
  var c = b.content;
  var targets = c.form === '일단위' && c.days >= LV_DELEGATE_MIN_DAYS ? _lvDelegateTargets_(me) : [];
  if (targets.length) {
    var pick = String((f && f.delegate) || '');
    if (!pick) return { success: false, needDelegate: true, targets: targets, message: '2일 이상 휴가는 그동안 결재를 맡길 사람(결재 위임)을 골라야 합니다. 위임하지 않으려면 \'위임 안 함\'을 고르세요.' };
    if (pick !== 'none') {
      var t = targets.filter(function (x) { return x.id === pick; })[0];
      if (!t) return { success: false, needDelegate: true, targets: targets, message: '위임할 수 없는 사람입니다. 다시 골라 주세요.' };
      c.delegate = { id: t.id, name: t.name };
    } else c.delegate = null;
  }
  return _apStart_('휴가', me, c, f && f.picks);
}

// ───────────── 휴가 취소 신청 ─────────────
// 기간 글자 → 걸친 달 'YYYY-M' 목록(급여 확정 확인용)
function _lvMonthsOf_(period) {
  var days = String(period || '').match(/\d{4}-\d{2}-\d{2}/g) || [];
  if (!days.length) return [];
  var a = days[0], b = days[1] || days[0], out = [];
  var y = +a.slice(0, 4), m = +a.slice(5, 7), y2 = +b.slice(0, 4), m2 = +b.slice(5, 7);
  while (y < y2 || (y === y2 && m <= m2)) { out.push(y + '-' + m); m++; if (m > 12) { m = 1; y++; } if (out.length > 24) break; }
  return out;
}
// 급여를 확정한 달에 걸친 휴가면 그 달 문구, 아니면 ''(사용자 확정 2026-12-01: 취소 신청을 막는다)
function _lvLockedText_(period, locked) {
  locked = locked || _myLockedMonths_();
  var hit = _lvMonthsOf_(period).filter(function (k) { return locked[k]; });
  return hit.length ? hit.map(function (k) { var p = k.split('-'); return p[0] + '년 ' + p[1] + '월'; }).join(', ') + ' 급여 확정 — 관리자에게 문의' : '';
}
// 결재문서에서 내 승인된 휴가(믹스 보조 줄 제외, 최근 20건) — 봇 getMyApprovedLeaves 와 같은 범위
function _lvMyApproved_(empId, all) {
  var list = [];
  _apDocRows_().forEach(function (r) {
    if (String(r[2]) !== String(empId) || String(r[6]) !== '휴가' || String(r[11]) !== '승인' || String(r[14] || '').indexOf('믹스(보조)') >= 0) return;
    var d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) { return; }
    list.push({ docId: String(r[0]), leaveType: d.leaveType || '', period: d.period || '', usedHours: d.usedHours || '' });
  });
  return all ? list : list.slice(-20).reverse();
}
function _lvCancelPending_(targetDocId, exceptId) {
  return _apAll_().some(function (x) { return x.kind === '휴가취소' && x.j.state === '진행' && x.docId !== exceptId && x.content && x.content.targetDocId === targetDocId; });
}
function _lvCancelCheck_(c, empId, exceptId) {
  var item = _lvMyApproved_(empId, true).filter(function (x) { return x.docId === c.targetDocId; })[0];          // 최근 20건 밖이어도 찾는다(승인 사이에 새 휴가가 많이 생긴 경우)
  if (!item) return '취소할 휴가를 찾을 수 없습니다. 이미 취소되었을 수 있습니다.';
  var lockedText = _lvLockedText_(item.period);
  if (lockedText) return '급여를 확정한 달의 휴가는 취소 신청할 수 없습니다(' + lockedText + ').';
  if (_lvCancelPending_(c.targetDocId, exceptId)) return '이 휴가는 이미 취소 신청이 결재 중입니다.';
  return '';
}

AP_KINDS['휴가취소'] = {
  doc: '휴가', label: '휴가 취소',          // 결재선은 휴가와 같다(봇 DOC_NAME 과 같음)
  summary: function (c) { return c.leaveType + ' ' + c.period + ' 취소'; },
  detail: function (c) { return c.leaveType + ' · ' + c.period + ' · ' + c.usedHours + '시간 취소' + (c.reason ? '\n취소 사유: ' + c.reason : ''); },
  validate: function (c, me) { return _lvCancelCheck_(c, me.id, ''); },
  recheck: function (rec) { return _lvCancelCheck_(rec.content, rec.applicantId, rec.docId); },          // 승인 때도 다시(그 사이 급여 확정 등)
  onDone: function (rec) {
    var c = rec.content, sh = _apSs_().getSheetByName(AP_DOC_SHEET);
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, Math.min(sh.getLastColumn(), AP_DOC_HEADERS.length)).getValues(), at = -1;
    vals.forEach(function (r, i) { if (String(r[0]) === c.targetDocId) at = i; });
    if (at < 0) throw new Error('취소할 휴가 기록을 찾을 수 없습니다.');
    var rows = [at];
    if (String(vals[at][14] || '').indexOf('믹스(주)') >= 0 && vals[at + 1] && String(vals[at + 1][14] || '').indexOf('믹스(보조)') >= 0 && String(vals[at + 1][2]) === rec.applicantId) rows.push(at + 1);
    rows.forEach(function (i) { sh.getRange(i + 2, 12).setValue('취소'); });          // L열 결과 → 취소(봇 markRowsCancelled 와 같음). 다시 해도 같은 결과
    _apAppendDocRows_([Object.assign(_apDocBase_(rec, '승인'), {
      docType: '휴가취소', paid: '', note: ['원문서 ' + c.targetDocId + ' 취소', _apDelegationNote_(rec.j)].filter(String).join(' / '),
      detailJson: JSON.stringify({ targetDocId: c.targetDocId, leaveType: c.leaveType, period: c.period, usedHours: c.usedHours, reason: c.reason })
    })]);
  }
  // 반려: 봇처럼 결재문서에 남기지 않는다(원래 휴가는 그대로 '승인')
};

// ── 화면: 취소할 수 있는 내 휴가(급여 확정·취소 결재 중 표시)
function getMyCancelableLeaves() {
  var me = _myEmp_(), locked = _myLockedMonths_();
  return _lvMyApproved_(me.id).map(function (x) {
    return { docId: x.docId, leaveType: x.leaveType, period: x.period, usedHours: x.usedHours, blocked: _lvLockedText_(x.period, locked), pending: _lvCancelPending_(x.docId, '') };
  });
}
// ── 화면: 휴가 취소 신청(사유 필수 — 봇과 같음)
function submitLeaveCancel(targetDocId, reason, picks) {
  var me = _myEmp_();
  var r = String(reason || '').trim().slice(0, 500);
  if (!r) return { success: false, message: '취소 사유를 적어 주세요.' };
  var item = _lvMyApproved_(me.id).filter(function (x) { return x.docId === String(targetDocId); })[0];
  if (!item) return { success: false, message: '취소할 휴가를 찾을 수 없습니다. 이미 취소되었을 수 있습니다.' };
  return _apStart_('휴가취소', me, { targetDocId: item.docId, leaveType: item.leaveType, period: item.period, usedHours: item.usedHours, reason: r }, picks);
}
