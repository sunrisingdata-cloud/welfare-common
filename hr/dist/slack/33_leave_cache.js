// =========================================================================
// [잔여 캐시] code.gs 맨 아래에 추가 (이름 cache_ 충돌 없음)
// 매일 새벽 전 직원 잔여를 '잔여캐시' 시트에 저장 → 슬랙 모달이 빠르게 읽음
// ※ getAllLeaveBalance 가 code.gs에 이미 있어야 함
// 잔여캐시 시트: A 직원ID  B 이름  C 잔여JSON(항목:잔여시간)  D 갱신시각
// =========================================================================

// 매일 트리거로 실행: 전 직원 잔여를 계산해 캐시 시트에 저장
function buildLeaveBalanceCache() {
  if (_migPending_()) return _migSkipNote_('buildLeaveBalanceCache');
  requireStaff_();
  var all = getAllLeaveBalance(); // [{empId, name, balances:[{item, balanceHours,...}]}]
  var ss = SpreadsheetApp.openById(SS_ID);
  var sheet = ss.getSheetByName('잔여캐시');
  if (!sheet) {
    sheet = ss.insertSheet('잔여캐시');
    sheet.getRange(1, 1, 1, 4).setValues([['직원ID', '이름', '잔여JSON', '갱신시각']]);
    sheet.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  // 기존 데이터 삭제 (헤더 아래)
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();

  var now = Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm');
  var rows = all.map(function (p) {
    var obj = {};
    (p.balances || []).forEach(function (b) { obj[b.item] = b.balanceHours; });
    return [p.empId, p.name, JSON.stringify(obj), now];
  });
  if (rows.length) sheet.getRange(2, 1, rows.length, 4).setValues(rows);
  return { success: true, message: rows.length + '명 잔여 캐시 갱신', time: now };
}

// 편집기에서 1회 실행: 매일 새벽 4시 잔여캐시 갱신 트리거 등록
function setupBalanceCacheTrigger() {
  requireStaff_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'buildLeaveBalanceCache') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('buildLeaveBalanceCache').timeBased().everyDays(1).atHour(4).create();
  return { success: true, message: '매일 새벽 4시 잔여캐시 갱신 트리거 등록 완료' };
}

// [무급 휴가 → 월급 반영] code.gs 맨 아래에 추가
// 결재문서에서 그 달 '무급' 휴가 사용시간을 무급일수(÷8)로 집계
// 무급 판정: H열='무급' 또는 항목명에 '(무급)' 또는 보건휴가
function getUnpaidFromDocs(year, month) {
  requireStaff_();
  year = parseInt(year, 10);
  month = parseInt(month, 10);
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('결재문서');
  const out = {};
  if (!sheet) return out;
  const last = sheet.getLastRow();
  if (last < 2) return out;
  const v = sheet.getRange(2, 1, last - 1, 16).getValues();
  const ym = year + '-' + ('0' + month).slice(-2);
  for (let i = 0; i < v.length; i++) {
    const empId = (v[i][2] || '').toString();          // C 신청자ID
    if (!empId) continue;
    if ((v[i][6] || '').toString() !== '휴가') continue; // G 문서종류
    if ((v[i][11] || '').toString() !== '승인') continue; // L 결재결과
    const paidGubun = (v[i][7] || '').toString();        // H 유급구분
    let detail = {};
    try { detail = JSON.parse(v[i][15] || '{}'); } catch (e) { continue; } // P 상세
    const item = (detail.leaveType || '').toString();
    const isUnpaid = (paidGubun === '무급') || item.indexOf('(무급)') !== -1 || item === '보건휴가';
    if (!isUnpaid) continue;
    const m = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/);
    if (!m || m[0].slice(0, 7) !== ym) continue;         // 사용날짜가 그 달만
    const hours = parseFloat(detail.usedHours) || 0;
    out[empId] = (out[empId] || 0) + hours / 8;          // 시간 → 일
  }
  return out;
}
