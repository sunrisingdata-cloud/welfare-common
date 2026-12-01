// =========================================================================
// 급여대장 설명용 — 그 달 승인된 유급휴가 사용 내역 (2026-09-20)
//   급여대장의 직원별 설명("유급휴가: 연차 2일 …")에 쓴다. 결재문서의 승인 휴가 중
//   사용날짜(detail.period 의 첫 날짜)가 그 달인 것만, 휴가 종류별 시간 합.
//   무급 판정은 월급 계산의 getUnpaidFromDocs 와 같다(유급구분 '무급' · 항목명에 '(무급)' · 보건휴가) —
//   무급은 여기서 빼고 월급 계산이 무급휴가 차감으로 따로 처리한다.
//   반환: {직원ID: [{type, hours}]}
// =========================================================================
function getMonthLeaveUsage(year, month) {
  requireAdmin_();
  year = parseInt(year, 10);
  month = parseInt(month, 10);
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('결재문서');
  const out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  const ym = year + '-' + ('0' + month).slice(-2);
  const v = sheet.getRange(2, 1, sheet.getLastRow() - 1, 16).getValues();
  const acc = {}; // 직원ID → 종류 → 시간
  for (let i = 0; i < v.length; i++) {
    const empId = (v[i][2] || '').toString();                 // C 신청자ID
    if (!empId) continue;
    if ((v[i][6] || '').toString() !== '휴가') continue;       // G 문서종류
    if ((v[i][11] || '').toString() !== '승인') continue;      // L 결재결과
    const paidGubun = (v[i][7] || '').toString();              // H 유급구분
    let detail = {};
    try { detail = JSON.parse(v[i][15] || '{}'); } catch (e) { continue; } // P 상세JSON
    const item = (detail.leaveType || '').toString();
    if (paidGubun === '무급' || item.indexOf('(무급)') !== -1 || item === '보건휴가') continue;
    const m = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/);
    if (!m || m[0].slice(0, 7) !== ym) continue;
    const hours = parseFloat(detail.usedHours) || 0;
    if (!hours) continue;
    if (!acc[empId]) acc[empId] = {};
    const key = item || '휴가';
    acc[empId][key] = (acc[empId][key] || 0) + hours;
  }
  Object.keys(acc).forEach(id => {
    out[id] = Object.keys(acc[id]).map(t => ({ type: t, hours: acc[id][t] }));
  });
  return out;
}
