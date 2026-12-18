// ============================================================================
// 대결 (결재 위임) — 2026-11-28 부터 **슬랙 휴가 신청에서 고른다**(아래 '휴가 신청에서 고른 결재 위임'). 아래 신청 함수들은 예전 화면용(화면에서 부르지 않음).
//   (예전) 2일 이상 부재 시 신청. 대결 대상은 조직 위계로 자동 지정.
//   팀장 → 국장, 국장 → 원장 (한 단계 위 조직 담당자). 원장은 바로 아래(국장).
//   본인이 신청(관리자는 남 대신 가능). 1일 휴가는 위임 불필요 → 차단.
//   대결자도 위임 중이면 연쇄(_resolveDelegate_).
// ============================================================================

function _delegateSheet_() {
  return _ensureSheet_(_ss_('기초정보_SS_ID'), '결재위임', [
    '위임ID', '위임자직원ID', '위임자명', '대결자직원ID', '대결자명',
    '시작일', '종료일', '사유', '활성', '생성일시']);
}

// 위임 시 대결 대상 = 위계상 한 단계 위 조직 담당자(팀장→국장, 국장→원장).
//   위가 없으면(원장) 바로 아래 조직 담당자.
function _defaultDelegateFor_(직원ID) {
  var e = _getEmployeeById_(직원ID);
  if (!e) return null;
  var ranks = getRankSystem().slice().sort(function (a, b) { return a.위계순위 - b.위계순위; });
  var myRank = 0;
  ranks.forEach(function (r) { if (r.직급코드 === e.직급코드) myRank = r.위계순위; });
  if (!myRank) return null;
  var i, up;
  for (i = 0; i < ranks.length; i++) {                    // 위로
    if (ranks[i].위계순위 <= myRank) continue;
    up = _firstByRank_(ranks[i].위계순위);
    if (up && String(up.직원ID) !== String(직원ID))
      return { 대결자직원ID: String(up.직원ID), 대결자명: up.이름, 대결직급: ranks[i].직급명 };
  }
  for (i = ranks.length - 1; i >= 0; i--) {               // 없으면 아래로
    if (ranks[i].위계순위 >= myRank) continue;
    up = _firstByRank_(ranks[i].위계순위);
    if (up && String(up.직원ID) !== String(직원ID))
      return { 대결자직원ID: String(up.직원ID), 대결자명: up.이름, 대결직급: ranks[i].직급명 };
  }
  return null;
}
function getDefaultDelegate(직원ID) {
  _requireStaff_();
  return safe_(function () { return _defaultDelegateFor_(직원ID); });
}

// ── 휴가 신청에서 고른 결재 위임 (2026-11-28, 사용자 결정) ──────────────────────────────────────────────
//   팀장·국장·원장이 슬랙에서 일 단위 휴가를 2일 이상 신청할 때 "○○에게 위임 / 위임 안 함" 을 고른다(sunrising-approval delegate.js).
//   승인되면 인사급여 '결재문서' 탭의 상세JSON 에 delegateTo·delegateName 이 남는다. 여기서는 그 **승인된 휴가 기록을 그대로 읽는다** —
//   따로 위임 줄을 만들지 않아, 휴가가 취소되면(결재결과 '취소') 위임도 함께 풀린다.
//   열: C 신청자ID(2) · G 문서종류(6) · L 결재결과(11) · P 상세JSON(15).
function _leaveDelegationsFrom_(values) {
  var out = [];
  (values || []).forEach(function (r) {
    if (String(r[6] || '') !== '휴가' || String(r[11] || '') !== '승인') return;
    var d = {}; try { d = JSON.parse(String(r[15] || '{}')); } catch (e) { return; }
    if (!d.delegateTo || d.form !== '일단위') return;
    var days = String(d.period || '').match(/\d{4}-\d{2}-\d{2}/g) || [];
    if (!days.length) return;
    out.push({ 위임자직원ID: String(r[2] || ''), 대결자직원ID: String(d.delegateTo), 대결자명: String(d.delegateName || ''), 시작일: days[0], 종료일: days[1] || days[0] });
  });
  return out;
}
var _LEAVE_DG_ = null;          // 한 실행 안에서 한 번만 읽는다(결재선을 만들 때 결재자마다 부른다)
function _leaveDelegations_() {
  if (_LEAVE_DG_) return _LEAVE_DG_;
  _LEAVE_DG_ = [];
  if (!_erpLinked_()) return _LEAVE_DG_;          // 휴가 신청은 인사·회계 연동 기관만
  try {
    var sh = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('결재문서');
    if (sh && sh.getLastRow() > 1) _LEAVE_DG_ = _leaveDelegationsFrom_(sh.getRange(2, 1, sh.getLastRow() - 1, 16).getValues());
  } catch (e) { console.error('휴가 위임 읽기 실패(원래 결재자에게 보냄): ' + e); }          // 못 읽으면 결재선은 원래대로
  return _LEAVE_DG_;
}

// 특정 직원이 특정 날짜에 위임 중이면 대결자 (없으면 null)
//   ① 휴가 신청에서 고른 위임 ② 예전 '휴가 위임' 화면에서 신청해 둔 것(결재위임 시트 — 2026-11-28 화면은 없앴고, 남은 기간까지만 쓰인다)
function _delegateFor_(직원ID, 날짜) {
  날짜 = _ymd_(날짜) || _todayYmd_();
  var leave = _leaveDelegations_().filter(function (x) { return x.위임자직원ID === String(직원ID) && x.시작일 <= 날짜 && 날짜 <= x.종료일; })[0];
  if (leave) {
    var 이름 = leave.대결자명 || ((safe_(function () { return _getEmployeeById_(leave.대결자직원ID); }) || {}).이름) || '';
    return { 대결자직원ID: leave.대결자직원ID, 대결자명: 이름 };
  }
  var hit = _rows_(_delegateSheet_()).filter(function (r) {
    if (!r['위임ID'] || String(r['위임자직원ID']) !== String(직원ID)) return false;
    if (String(r['활성']).toUpperCase() === 'N') return false;
    var s = _ymd_(r['시작일']), e = _ymd_(r['종료일']);
    return s && e && s <= 날짜 && 날짜 <= e;
  })[0];
  return hit ? { 대결자직원ID: String(hit['대결자직원ID']), 대결자명: hit['대결자명'] || '' } : null;
}

// 위임 연쇄 해소: empId 가 오늘 위임 중이면 대결자, 그 대결자도 위임 중이면 또 따라감.
function _resolveDelegate_(empId, 작성자ID) {
  var today = _todayYmd_();
  var seen = {}; seen[String(empId)] = 1;
  var cur = String(empId), result = null;
  for (var h = 0; h < 6; h++) {
    var d = _delegateFor_(cur, today);
    if (!d || !d.대결자직원ID) break;
    var nxt = String(d.대결자직원ID);
    if (seen[nxt]) break;
    if (작성자ID && nxt === String(작성자ID)) break;
    seen[nxt] = 1;
    result = { empId: nxt, name: d.대결자명 || nxt };
    cur = nxt;
  }
  return result;
}

function getDelegations() {
  _requireStaff_();
  var me = (safe_(whoAmI).employee || {}).직원ID;
  var admin = safe_(isSuperAdmin) === true;
  var today = _todayYmd_();
  return _rows_(_delegateSheet_())
    .filter(function (r) { return r['위임ID']; })
    .map(function (r) {
      var s = _ymd_(r['시작일']), e = _ymd_(r['종료일']);
      var 활성 = String(r['활성']).toUpperCase() !== 'N';
      return {
        위임ID: r['위임ID'], 위임자직원ID: String(r['위임자직원ID']), 위임자명: r['위임자명'],
        대결자직원ID: String(r['대결자직원ID']), 대결자명: r['대결자명'],
        시작일: s, 종료일: e, 사유: r['사유'] || '', 활성: 활성,
        진행중: 활성 && s <= today && today <= e, 예정: 활성 && s > today, 만료: e < today,
        내것: me && String(r['위임자직원ID']) === String(me)
      };
    })
    .filter(function (d) { return admin || d.내것; })
    .sort(function (a, b) { return String(b.시작일).localeCompare(String(a.시작일)); });
}

function getDelegationConfig() {
  _requireStaff_();
  var me = (safe_(whoAmI).employee || {}).직원ID;
  return {
    me: me || '',
    admin: safe_(isSuperAdmin) === true,
    내대결자: me ? safe_(function () { return _defaultDelegateFor_(me); }) : null,
    staff: safe_(function () {
      return _getEmployees_().map(function (e) { return { 직원ID: e.직원ID, 이름: e.이름, 팀: e.팀 || '', 직급코드: e.직급코드 || '' }; });
    })
  };
}

function saveDelegation(data) {
  _requireStaff_();
  data = data || {};
  var me = (safe_(whoAmI).employee || {}).직원ID;
  var admin = safe_(isSuperAdmin) === true;
  var 위임자ID = String(data.위임자직원ID || me || '');
  if (!위임자ID) return { success: false, message: '위임자를 확인할 수 없습니다. 직원 계정으로 로그인하세요.' };
  if (String(위임자ID) !== String(me) && !admin)
    return { success: false, message: '본인 또는 관리자만 위임을 신청할 수 있습니다.' };
  if (!data.시작일 || !data.종료일) return { success: false, message: '기간(시작일·종료일)을 입력하세요.' };
  var s = _ymd_(data.시작일), e2 = _ymd_(data.종료일);
  if (s > e2) return { success: false, message: '시작일이 종료일보다 뒤입니다.' };
  var days = Math.round((new Date(e2 + 'T00:00:00') - new Date(s + 'T00:00:00')) / 86400000) + 1;
  if (days < 2) return { success: false, message: '1일 휴가는 위임이 필요 없습니다. 복귀 후 결재하세요. (2일 이상만 위임 신청)' };

  var dd = _defaultDelegateFor_(위임자ID);
  if (!dd) return { success: false, message: '대결 대상(상위 직급)이 지정돼 있지 않습니다. 관리자에게 문의하세요. (인사급여 → 인사정보에서 직급 확인)' };

  var 위임자 = _getEmployeeById_(위임자ID);
  var sh = _delegateSheet_();
  var obj = {
    위임자직원ID: 위임자ID, 위임자명: 위임자 ? 위임자.이름 : '',
    대결자직원ID: dd.대결자직원ID, 대결자명: dd.대결자명,
    시작일: s, 종료일: e2, 사유: data.사유 || '', 활성: 'Y'
  };
  if (data.위임ID) {
    var rows = _rows_(sh);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i]['위임ID']) === String(data.위임ID)) {
        if (!admin && String(rows[i]['위임자직원ID']) !== String(me)) return { success: false, message: '본인 위임만 수정할 수 있습니다.' };
        _updateRow_(sh, rows[i]._row, obj); return { success: true, 위임ID: data.위임ID, 대결자명: dd.대결자명 };
      }
    }
  }
  obj['위임ID'] = nextSeq_('DG');
  obj['생성일시'] = _nowStr_();
  _append_(sh, obj);
  return { success: true, 위임ID: obj['위임ID'], 대결자명: dd.대결자명 };
}

function endDelegation(위임ID) {
  _requireStaff_();
  var me = (safe_(whoAmI).employee || {}).직원ID;
  var admin = safe_(isSuperAdmin) === true;
  var sh = _delegateSheet_(), rows = _rows_(sh);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['위임ID']) === String(위임ID)) {
      if (!admin && String(rows[i]['위임자직원ID']) !== String(me)) return { success: false, message: '본인 위임만 해제할 수 있습니다.' };
      _updateRow_(sh, rows[i]._row, { 활성: 'N' });
      return { success: true };
    }
  }
  return { success: false, message: '위임 항목을 찾을 수 없습니다.' };
}

// 편집기 확인(읽기만) — 오늘 이후에 걸려 있는 휴가 위임. 이름은 찍지 않는다(직원ID·날짜).
function 점검_휴가위임() {
  _requireSuperAdmin_();
  var today = _todayYmd_(), out = ['■ 결재 위임 (오늘 ' + today + ' 이후)'];
  var a = _leaveDelegations_().filter(function (x) { return x.종료일 >= today; });
  out.push('휴가 신청에서 고른 것 ' + a.length + '건');
  a.forEach(function (x) { out.push('  ' + x.위임자직원ID + ' → ' + x.대결자직원ID + ' · ' + x.시작일 + ' ~ ' + x.종료일 + (x.시작일 <= today ? ' (지금 적용 중)' : '')); });
  var b = _rows_(_delegateSheet_()).filter(function (r) { return r['위임ID'] && String(r['활성']).toUpperCase() !== 'N' && _ymd_(r['종료일']) >= today; });
  out.push('예전 화면에서 신청해 둔 것 ' + b.length + '건');
  b.forEach(function (r) { out.push('  ' + r['위임자직원ID'] + ' → ' + r['대결자직원ID'] + ' · ' + _ymd_(r['시작일']) + ' ~ ' + _ymd_(r['종료일'])); });
  var t = out.join('\n'); Logger.log(t); return t;
}
