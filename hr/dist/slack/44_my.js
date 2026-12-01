// =========================================================================
// 직원 본인 화면 — 홈의 '내 정보'·결재 대기, 내 휴가, 내 급여명세서 (2026-11-29)
//   재직 직원 누구나 쓴다. 그래서 여기의 공개 함수는 **직원ID 를 받지 않는다** — 로그인 계정(직원명부 L열 이메일)으로만 본인을 정한다.
//   같은 이메일의 재직 직원이 둘 이상이면 남의 급여가 보일 수 있으므로 거절한다.
//   급여명세서는 확정(잠금)한 달만 보인다(38_payroll_confirm.js).
// =========================================================================

const MY_PENDING_SHEET = '결재대기';          // 해샘 결재 봇이 신청 때 넣고 승인·반려 때 지운다

// 직원 화면 미리보기(2026-11-29, 사용자 요청) — 해샘 데이터 계정만 직원을 골라 그 직원에게 보이는 화면을 확인한다. 보기 전용(화면에서 저장 호출을 막음).
const MY_PREVIEW_ACCOUNT = 'preview-disabled@invalid';          // 공용: 미리보기 계정 없음. 절대 빈 값('')으로 두지 말 것 — 로그인 안 된 사용자의 빈 이메일과 같아져 권한이 열린다
function _myEmail_() { try { return (Session.getActiveUser().getEmail() || '').trim().toLowerCase(); } catch (e) { return ''; } }
function _myActive_(r) { const st = String(r[23] || '').trim().toUpperCase(); return !!String(r[0] || '').trim() && !(st === 'N' || (!st && r[22])); }
function _myObj_(r) { return { id: String(r[0]).trim(), name: String(r[1] || '').trim(), team: String(r[8] || '').trim(), position: String(r[9] || '').trim(), role: { master: 'admin', manager: 'admin', accounting: 'admin', staff: 'staff' }[_roleOfRow_(r)] || 'viewer', master: _roleOfRow_(r) === 'master', hr: ['master', 'manager', 'staff'].indexOf(_roleOfRow_(r)) !== -1 }; }

// asId 는 미리보기 계정일 때만 통한다. 그 밖의 계정이 보내면 거절한다.
function _myEmp_(asId) {
  const email = _myEmail_();
  if (!email) throw new Error('로그인 계정을 확인할 수 없습니다.');
  if (asId && email !== MY_PREVIEW_ACCOUNT) throw new Error('다른 직원의 정보는 볼 수 없습니다.');
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const d = sh ? sh.getDataRange().getValues() : [];
  const hit = d.slice(1).filter(function (r) { return _myActive_(r) && (asId ? String(r[0]).trim() === String(asId) : String(r[11] || '').trim().toLowerCase() === email); });
  if (!hit.length) throw new Error('직원명부에 재직 직원으로 등록된 계정이 아닙니다.');
  if (hit.length > 1) throw new Error('직원명부에 같은 이메일이 두 번 있어 본인을 정할 수 없습니다. 인사 담당자에게 알려 주세요.');
  return _myObj_(hit[0]);
}
// 미리보기에서 고를 직원 목록 — 해샘 데이터 계정이 아니면 빈 목록
function getPreviewStaff() {
  if (_myEmail_() !== MY_PREVIEW_ACCOUNT) return [];
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  return (sh ? sh.getDataRange().getValues() : []).slice(1).filter(_myActive_).map(_myObj_)
    .sort(function (a, b) { return a.team.localeCompare(b.team, 'ko') || a.name.localeCompare(b.name, 'ko'); });
}

function _myRows_(name) {
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getDataRange().getValues().slice(1);
}
function _myText_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  return v == null ? '' : String(v);
}

// 호봉관리: A 직원ID · C 급수 · D 호봉 · E 다음승급예정월
function _myHobong_(id) {
  const r = _myRows_('호봉관리').filter(function (x) { return String(x[0] || '').trim() === id; })[0];
  if (!r) return null;
  const idx = _dbYmIdx_(r[4]);
  return { grade: _myText_(r[2]), hobon: String(r[3] || '').replace(/\D/g, ''), next: idx == null ? '' : Math.floor(idx / 12) + '년 ' + (idx % 12 + 1) + '월' };
}

function _myLeaveList_(id) {
  return _leaveBalance_(id).filter(function (x) { return x.grantHours || x.usedHours; });
}

// 이번 달 승인된 시간외(승인된 확인서가 있으면 그 시간)와 그 달 한도
function _myOvertime_(id, today) {
  const ym = av_ymd(today).slice(0, 7), m = today.getMonth() + 1;
  const v = _myRows_('결재문서'), fin = _otFinalMap_(v);
  let hours = 0;
  v.forEach(function (r) {
    if (String(r[2]) !== id || String(r[6]) !== '시간외' || String(r[11]) !== '승인') return;
    let d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) { return; }
    const date = _attEventDate_('시간외', d, r[1]);
    if (!date || date.slice(0, 7) !== ym) return;
    const f = _otFinal_(fin, id, date);
    hours += f ? f.hours : (parseFloat(r[8]) || parseFloat(d.hours) || 0);
  });
  const s = _buildSettingsRaw_(today.getFullYear());
  const changed = s.overtimeChangeStart && s.overtimeChangeEnd && m >= s.overtimeChangeStart && m <= s.overtimeChangeEnd;
  return { month: m, hours: Math.round(hours * 100) / 100, limit: (changed ? s.overtimeChangeLimit : s.overtimeHourLimit) || 0 };
}

// 결재 대기: A 요청ID · B 문서종류 · C 신청자ID · D 신청자명 · E 내용 · F 현재결재자ID · G 현재결재자명 · H 신청일시
//   일반 직원·행정담당자는 내가 올린 것과 내가 결재할 것만, 전체 권한자는 전부.
function _myPending_(me, all) {
  return _myRows_(MY_PENDING_SHEET).filter(function (r) {
    return r[0] && (all || String(r[2]) === me.id || String(r[5]) === me.id);
  }).map(function (r) {
    return { type: _myText_(r[1]), name: _myText_(r[3]), summary: _myText_(r[4]), approver: _myText_(r[6]), at: _myText_(r[7]),
      mine: String(r[2]) === me.id, toMe: String(r[5]) === me.id };
  }).reverse();
}

// 한 부분이 실패해도(시트 없음 등) 나머지는 보여 준다
function getMyHome(asId) {
  const me = _myEmp_(asId), today = av_today();
  return {
    me: me,
    hobong: _dbSafe_(function () { return _myHobong_(me.id); }),
    leave: _dbSafe_(function () { return _myLeaveList_(me.id); }),
    overtime: _dbSafe_(function () { return _myOvertime_(me.id, today); }),
    pending: _dbSafe_(function () { return _myPending_(me, asId ? me.role === 'admin' : isAdmin_()); })
  };
}

// 내 휴가 잔여 + 최근 신청 내역(결재가 끝난 것)
function getMyLeave(asId) {
  const me = _myEmp_(asId);
  const history = _myRows_('결재문서').filter(function (r) { return String(r[2]) === me.id && String(r[6]) === '휴가'; })
    .map(function (r) {
      let d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) {}
      return { applied: _myText_(r[1]).slice(0, 10), type: String(d.leaveType || ''), period: String(d.period || ''), hours: parseFloat(d.usedHours) || 0, result: String(r[11] || '') };
    }).sort(function (a, b) { return b.period.localeCompare(a.period); }).slice(0, 60);
  return { balances: _myLeaveList_(me.id), history: history };
}

// 확정(잠금)된 달: { '2026-10': true }
function _myLockedMonths_() {
  const last = {};
  _pcRows_(PC_LOCK_SHEET, PC_LOCK_HEADERS).forEach(function (r) { last[parseInt(r['연'], 10) + '-' + parseInt(r['월'], 10)] = r['동작'] === '확정'; });
  return last;
}
// 월급표에서 내 줄만 → 객체 배열
function _mySalaryRows_(id) {
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName('월급표');
  const d = sh ? sh.getDataRange().getValues() : [];
  if (d.length < 2) return [];
  const h = d[0], col = h.indexOf('직원ID');
  if (col < 0) return [];
  return d.slice(1).filter(function (r) { return String(r[col]).trim() === id; }).map(function (r) {
    const o = {}; h.forEach(function (k, j) { o[k] = r[j]; }); o._y = parseInt(r[2], 10); o._m = parseInt(r[3], 10); return o;
  });
}

function getMyPayslips(asId) {
  const me = _myEmp_(asId), locked = _myLockedMonths_(), byMonth = {};
  _mySalaryRows_(me.id).forEach(function (r) {
    const k = r._y + '-' + r._m;
    if (locked[k]) (byMonth[k] = byMonth[k] || []).push(r);
  });
  return Object.keys(byMonth).map(function (k) {
    const rows = byMonth[k], e = _payslipAggregate_(rows)[rows[0]['직원ID']];
    return { year: rows[0]._y, month: rows[0]._m, salary: e.salary, deduct: e.deduct, net: e.net };
  }).sort(function (a, b) { return (b.year - a.year) || (b.month - a.month); });
}

function getMyPayslip(year, month, asId) {
  const me = _myEmp_(asId), y = parseInt(year, 10), m = parseInt(month, 10);
  if (!_myLockedMonths_()[y + '-' + m]) throw new Error('확정된 명세서가 없습니다.');
  const rows = _mySalaryRows_(me.id).filter(function (r) { return r._y === y && r._m === m; });
  if (!rows.length) throw new Error('확정된 명세서가 없습니다.');
  return _buildPayslipHtml_(_payslipAggregate_(rows)[rows[0]['직원ID']], y, m);
}

// 내 연봉표 — 전체 연봉표와 같은 계산에서 본인 것만 돌려준다. 올해와 지난 연도만(내년 것은 아직 정해지지 않음).
function getMySalaryTable(year, asId) {
  const me = _myEmp_(asId), now = av_today().getFullYear();
  const y = Math.min(parseInt(year, 10) || now, now);
  const d = _allSalaryData_(y);
  return { year: y, now: now, settings: d.settings, employee: d.employees.filter(function (e) { return String(e.id) === me.id; })[0] || null };
}
