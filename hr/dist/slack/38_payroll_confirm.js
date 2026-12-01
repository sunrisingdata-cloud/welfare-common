// =========================================================================
// 급여 확정(잠금) · 조정 · 명세서 발송 이력 (2026-09-20)
//   급여대장이 전 직원을 자동 계산하고, 사람이 손댈 곳을 세 군데로 좁히기 위한 서버 쪽 기록이다.
//   · 급여확정  — 그 달 급여를 확정(잠금)/해제한 기록. 마지막 기록이 '확정'이면 잠긴 것.
//                 잠긴 달은 월급표 저장·조정 추가/취소가 막히고, 명세서는 잠긴 달만 보낼 수 있다.
//   · 급여조정  — 소급 지급·환수·정정처럼 자동 계산이 다루지 못하는 것을 사유와 함께 얹는 기록(삭제하지 않고 취소 표시).
//   · 명세서발송이력 — 누구에게 언제 보냈는지. 같은 확정본을 같은 사람에게 두 번 보내지 않게 막는다.
//   웹에서 부를 수 있는 함수는 전부 requireAdmin_() 가드가 있고, 이름 끝이 밑줄(_)인 함수는 웹에서 호출되지 않는다.
// =========================================================================

const PC_LOCK_SHEET = '급여확정';
const PC_LOCK_HEADERS = ['연', '월', '동작', '일시', '처리자', '인원', '사유'];
const PC_ADJ_SHEET = '급여조정';
const PC_ADJ_HEADERS = ['조정ID', '연', '월', '직원ID', '이름', '항목', '금액', '재원', '과세', '사유', '등록일시', '등록자', '상태', '취소사유', '취소일시', '취소자'];
const PC_SEND_SHEET = '명세서발송이력';
const PC_SEND_HEADERS = ['연', '월', '직원ID', '이름', '이메일', '발송일시', '발송자', '결과', '확정회차', '구분', '오류'];
const PC_SOURCES = ['보조금', '자부담', '법인전입금', '지정후원금', '비지정후원금'];

function _pcNow_() { return Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm'); }
function _pcUser_() { try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; } }
function _pcSheet_(name, headers) {
  const ss = SpreadsheetApp.openById(SS_ID);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
// 시각·이메일이 날짜로 자동 변환되지 않게 그 칸을 텍스트로 지정하고 한 줄 추가
function _pcAppend_(sh, values, textCols) {
  const row = sh.getLastRow() + 1;
  (textCols || []).forEach(function (c) { sh.getRange(row, c).setNumberFormat('@'); });
  sh.getRange(row, 1, 1, values.length).setValues([values]);
  return row;
}
function _pcStr_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'GMT+9', 'yyyy-MM-dd HH:mm');
  return v == null ? '' : v.toString();
}
function _pcRows_(name, headers) {
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues().map(function (r, i) {
    const o = { _row: i + 2 };
    headers.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  });
}

// ---------- 확정(잠금) ----------
// 그 달의 마지막 기록이 '확정'이면 잠김. round = 그 달에 '확정'을 한 횟수(해제 후 다시 확정하면 2회차).
function _pcLockState_(year, month) {
  const rows = _pcRows_(PC_LOCK_SHEET, PC_LOCK_HEADERS).filter(function (r) { return parseInt(r['연'], 10) === parseInt(year, 10) && parseInt(r['월'], 10) === parseInt(month, 10); });
  const confirms = rows.filter(function (r) { return r['동작'] === '확정'; });
  const last = rows[rows.length - 1];
  return {
    locked: !!last && last['동작'] === '확정',
    round: confirms.length,
    at: last ? _pcStr_(last['일시']) : '', by: last ? (last['처리자'] || '') : '',
    count: last ? (parseInt(last['인원'], 10) || 0) : 0,
    history: rows.map(function (r) { return { action: r['동작'], at: _pcStr_(r['일시']), by: r['처리자'] || '', count: parseInt(r['인원'], 10) || 0, reason: r['사유'] || '' }; })
  };
}
function getPayrollLock(year, month) {
  requireAdmin_();
  return _pcLockState_(year, month);
}
function _pcWriteLock_(year, month, action, count, reason) {
  _pcAppend_(_pcSheet_(PC_LOCK_SHEET, PC_LOCK_HEADERS), [parseInt(year, 10), parseInt(month, 10), action, _pcNow_(), _pcUser_(), count || 0, reason || ''], [4]);
}

// 자동 계산 결과(records)를 월급표에 저장하고 그 달을 확정(잠금)한다.
function confirmPayroll(year, month, records, unpaidKey) {
  requireAdmin_();
  year = parseInt(year, 10); month = parseInt(month, 10);
  if (!year || !(month >= 1 && month <= 12)) return { success: false, message: '연·월을 확인하세요.' };
  if (!records || !records.length) return { success: false, message: '확정할 급여가 없습니다.' };
  const bad = records.filter(function (r) { return parseInt(r.year, 10) !== year || parseInt(r.month, 10) !== month; });
  if (bad.length) return { success: false, message: '다른 달의 기록이 섞여 있어 확정하지 않았습니다.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (_pcLockState_(year, month).locked) return { success: false, message: year + '년 ' + month + '월은 이미 확정되어 있습니다.' };
    const acGate = _acPayrollGate_(year, month); if (acGate) return { success: false, message: acGate };      // 전월 출근부 결재가 끝나야 급여 확정(2026-11-24)
    // 무급휴가(그 달 + 전월 미정산)가 급여대장을 연 뒤 바뀌었으면 멈춘다 — 확정한 급여와 정산 기록이 어긋나지 않게(55_unpaid_carry.js)
    const up = _upForMonth_(year, month);
    if (unpaidKey != null && String(unpaidKey) !== up.key) return { success: false, message: '급여대장을 연 뒤 무급휴가가 새로 승인되었거나 바뀌었습니다. 급여대장을 새로 불러온 뒤 다시 확정해 주세요.' };
    if (month > 1) _ocSyncCore_(year, month - 1);          // 잠그기 전에 전월 대체휴무 부여를 급여와 맞춘다
    const res = _saveMonthlySalaryCore_(records);
    if (!res.success) return res;
    const paidIds = {}; records.forEach(function (r) { paidIds[String(r.empId)] = true; });
    _upWriteConfirm_(year, month, up, paidIds);          // 이 급여에 들어간 무급휴가를 기록(이월·환급 찾기의 근거). 급여가 없는 직원 몫은 '직접' 정산으로
    const ids = {}; records.forEach(function (r) { ids[String(r.empId)] = true; });
    const n = Object.keys(ids).length;
    _pcWriteLock_(year, month, '확정', n, '');
    return { success: true, message: year + '년 ' + month + '월 급여를 확정했습니다. (' + n + '명, ' + res.message + ')', count: n };
  } finally { lock.releaseLock(); }
}

// 이미 저장된 월급표를 그대로 두고 잠금만 한다(이 기능이 생기기 전에 저장한 달용).
function lockPayroll(year, month) {
  requireAdmin_();
  year = parseInt(year, 10); month = parseInt(month, 10);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (_pcLockState_(year, month).locked) return { success: false, message: '이미 확정되어 있습니다.' };
    const acGate = _acPayrollGate_(year, month, true); if (acGate) return { success: false, message: acGate };
    const ids = {};
    getMonthlySalary(year, month).forEach(function (r) { ids[String(r['직원ID'])] = true; });
    const n = Object.keys(ids).length;
    if (!n) return { success: false, message: '저장된 월급표가 없어 확정할 수 없습니다.' };
    if (month > 1) _ocSyncCore_(year, month - 1);
    _pcWriteLock_(year, month, '확정', n, '저장값 그대로 확정');
    return { success: true, message: year + '년 ' + month + '월 저장된 급여(' + n + '명)를 그대로 확정했습니다.', count: n };
  } finally { lock.releaseLock(); }
}

function unlockPayroll(year, month, reason) {
  requireAdmin_();
  year = parseInt(year, 10); month = parseInt(month, 10);
  reason = String(reason || '').trim();
  if (reason.length < 2) return { success: false, message: '해제 사유를 입력하세요.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const st = _pcLockState_(year, month);
    if (!st.locked) return { success: false, message: '확정된 달이 아닙니다.' };
    const sent = _pcSentMap_(year, month, st.round);
    _pcWriteLock_(year, month, '해제', 0, reason.slice(0, 200));
    const n = Object.keys(sent).length;
    return { success: true, sent: n, message: year + '년 ' + month + '월 확정을 해제했습니다.' + (n ? ' 이미 명세서를 받은 직원이 ' + n + '명 있으니, 수정 후 다시 확정하면 정정본을 보낼 수 있습니다.' : '') };
  } finally { lock.releaseLock(); }
}

// ---------- 조정 ----------
function getAdjustments(year, month) {
  requireAdmin_();
  year = parseInt(year, 10); month = parseInt(month, 10);
  return _pcRows_(PC_ADJ_SHEET, PC_ADJ_HEADERS)
    .filter(function (r) { return parseInt(r['연'], 10) === year && parseInt(r['월'], 10) === month; })
    .map(function (r) {
      return { id: r['조정ID'], empId: String(r['직원ID']), name: r['이름'], item: r['항목'], amount: parseInt(r['금액'], 10) || 0, source: r['재원'] || '보조금',
        taxable: r['과세'] || '과세', reason: r['사유'] || '', at: _pcStr_(r['등록일시']), by: r['등록자'] || '',
        canceled: r['상태'] === '취소', cancelReason: r['취소사유'] || '', cancelAt: _pcStr_(r['취소일시']), cancelBy: r['취소자'] || '' };
    });
}

// data = {year, month, empId, item, amount(±원), source, taxable('과세'|'비과세'), reason}
//   양수는 지급, 음수는 환수·차감. 급여소계에 들어가 4대보험·소득세도 함께 다시 계산된다(비과세는 세금 계산에서 제외).
function saveAdjustment(data) {
  requireAdmin_();
  data = data || {};
  const year = parseInt(data.year, 10), month = parseInt(data.month, 10);
  const empId = String(data.empId || '').trim();
  const item = String(data.item || '').trim();
  const reason = String(data.reason || '').trim();
  const amount = Math.round(Number(String(data.amount == null ? '' : data.amount).replace(/[^\d.\-]/g, '')));
  const source = String(data.source || '보조금');
  const taxable = data.taxable === '비과세' ? '비과세' : '과세';
  if (!year || !(month >= 1 && month <= 12)) return { success: false, message: '연·월을 확인하세요.' };
  if (!empId) return { success: false, message: '직원을 지정하세요.' };
  if (!item) return { success: false, message: '항목명을 입력하세요.' };
  if (item.length > 30) return { success: false, message: '항목명은 30자 이내로 입력하세요.' };
  if (!amount || isNaN(amount)) return { success: false, message: '금액을 입력하세요. (환수·차감은 마이너스)' };
  if (Math.abs(amount) > 100000000) return { success: false, message: '금액이 너무 큽니다. 다시 확인하세요.' };
  if (PC_SOURCES.indexOf(source) === -1) return { success: false, message: '재원을 확인하세요.' };
  if (taxable === '비과세' && amount < 0) return { success: false, message: '비과세는 지급(양수)에만 쓸 수 있습니다.' };
  if (reason.length < 2) return { success: false, message: '사유를 입력하세요. (명세서와 기록에 남습니다)' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (_pcLockState_(year, month).locked) return { success: false, message: year + '년 ' + month + '월은 확정되어 있어 조정할 수 없습니다. 확정을 해제한 뒤 추가하세요.' };
    let name = '';
    const master = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
    if (master) {
      const md = master.getDataRange().getValues();
      for (let i = 1; i < md.length; i++) { if (md[i][0] && md[i][0].toString() === empId) { name = (md[i][1] || '').toString(); break; } }
    }
    if (!name) return { success: false, message: '직원명부에 없는 직원입니다.' };
    const id = 'ADJ' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    _pcAppend_(_pcSheet_(PC_ADJ_SHEET, PC_ADJ_HEADERS), [id, year, month, empId, name, item, amount, source, taxable, reason.slice(0, 200), _pcNow_(), _pcUser_(), '활성', '', '', ''], [11, 15]);
    return { success: true, id: id, message: name + '님 ' + item + ' ' + amount.toLocaleString() + '원 조정을 추가했습니다.' };
  } finally { lock.releaseLock(); }
}

function cancelAdjustment(id, reason) {
  requireAdmin_();
  reason = String(reason || '').trim();
  if (reason.length < 2) return { success: false, message: '취소 사유를 입력하세요.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const rows = _pcRows_(PC_ADJ_SHEET, PC_ADJ_HEADERS);
    const hit = rows.filter(function (r) { return r['조정ID'] === id; })[0];
    if (!hit) return { success: false, message: '조정을 찾을 수 없습니다.' };
    if (hit['상태'] === '취소') return { success: false, message: '이미 취소된 조정입니다.' };
    if (_pcLockState_(hit['연'], hit['월']).locked) return { success: false, message: '확정된 달의 조정은 취소할 수 없습니다. 확정을 해제한 뒤 취소하세요.' };
    const sh = SpreadsheetApp.openById(SS_ID).getSheetByName(PC_ADJ_SHEET);
    const col = function (h) { return PC_ADJ_HEADERS.indexOf(h) + 1; };
    sh.getRange(hit._row, col('취소일시')).setNumberFormat('@');
    sh.getRange(hit._row, col('상태')).setValue('취소');
    sh.getRange(hit._row, col('취소사유')).setValue(reason.slice(0, 200));
    sh.getRange(hit._row, col('취소일시')).setValue(_pcNow_());
    sh.getRange(hit._row, col('취소자')).setValue(_pcUser_());
    return { success: true, message: '조정을 취소했습니다.' };
  } finally { lock.releaseLock(); }
}

// ---------- 명세서 발송 이력 ----------
// 그 확정 회차에 성공한 발송 {직원ID: {at, by}} (최근 것)
function _pcSentMap_(year, month, round) {
  const out = {};
  _pcRows_(PC_SEND_SHEET, PC_SEND_HEADERS).forEach(function (r) {
    if (parseInt(r['연'], 10) !== parseInt(year, 10) || parseInt(r['월'], 10) !== parseInt(month, 10)) return;
    if (r['결과'] !== '성공' || parseInt(r['확정회차'], 10) !== round) return;
    out[String(r['직원ID'])] = { at: _pcStr_(r['발송일시']), by: r['발송자'] || '' };
  });
  return out;
}
function _pcLogSend_(year, month, empId, name, email, ok, round, kind, err) {
  _pcAppend_(_pcSheet_(PC_SEND_SHEET, PC_SEND_HEADERS), [parseInt(year, 10), parseInt(month, 10), String(empId), name || '', email || '', _pcNow_(), _pcUser_(), ok ? '성공' : '실패', round, kind, err || ''], [5, 6]);
}
// 현재 확정본에 대해 이미 보낸 사람(sent)과, 이전 확정본으로만 보낸 사람(staleIds)
function getPayslipSendStatus(year, month) {
  requireAdmin_();
  const st = _pcLockState_(year, month);
  const stale = {};
  _pcRows_(PC_SEND_SHEET, PC_SEND_HEADERS).forEach(function (r) {
    if (parseInt(r['연'], 10) !== parseInt(year, 10) || parseInt(r['월'], 10) !== parseInt(month, 10)) return;
    if (r['결과'] === '성공' && parseInt(r['확정회차'], 10) !== st.round) stale[String(r['직원ID'])] = _pcStr_(r['발송일시']);
  });
  const sent = _pcSentMap_(year, month, st.round);
  Object.keys(sent).forEach(function (id) { delete stale[id]; });
  return { round: st.round, locked: st.locked, sent: sent, stale: stale };
}
