// =========================================================================
// 월급계산용 통합 데이터 (한 번의 호출로 계산에 필요한 모든 것)
// =========================================================================
function getPayrollData(year, month) {
  requireAdmin_();
  year = parseInt(year, 10);
  month = parseInt(month, 10);
  const all = getAllSalaryData(year);          // {settings, employees[]}
  const taxRates = getTaxRates(year);          // {항목: 비율}

  // 시간외수당은 전월 실적 반영. 1월=0, 12월=11월분+12월분. 2027년 근무분부터는 대체휴무로 넘긴 시간을 뺀다(_ocPay_)
  let overtimePrev = {};
  const memo = {};          // 근태 시트를 이 계산에서 한 번만 읽는다
  let overtimeInput = { required: false, saved: false, at: '', by: '' };
  if (month === 12) {
    // 2026년 12월부터 12월 시간외는 급여대장에서 직접 입력한 값을 쓴다(12월 20일 즈음 마무리, 42_overtime_input.js). 그 전 연도는 근태 자동 계산.
    if (_oiRequired_(year, 12)) {
      const oi = _oiMap_(year, 12);
      overtimeInput = { required: true, saved: oi.saved, at: oi.at, by: oi.by };
      // 2026년은 11월 시간외도 직접 입력한 값(11월은 닥스웨이브 결재라 시트에 없음). 입력 전이면 시트 값.
      const prevOi = _oiPrevManual_(year) ? _oiMap_(year, 11) : { saved: false, map: {} };
      overtimePrev = _mergeOvertime_(prevOi.saved ? prevOi.map : _ocPay_(year, 11, memo), oi.map);
    } else overtimePrev = _mergeOvertime_(_ocPay_(year, 11, memo), _ocPay_(year, 12, memo));
  } else if (month > 1) {
    overtimePrev = _mergeOvertime_(_ocPay_(year, month - 1, memo), {});
  }

  // 무급휴가는 당월 실적
  const cur = getWorkSummary(year, month, memo);
  const unpaid = {};
  Object.keys(cur).forEach(id => { unpaid[id] = cur[id].unpaidDays || 0; });
  // 결재문서의 무급휴가 — 그 달 것 + 앞 달 확정 뒤 승인돼 빠졌던 것(전월 미정산, 55_unpaid_carry.js)
  const up = _upForMonth_(year, month);
  Object.keys(up.same).forEach(id => { unpaid[id] = (unpaid[id] || 0) + up.same[id]; });

  const daysInMonth = new Date(year, month, 0).getDate();

  return {
    settings: all.settings,
    employees: all.employees,
    taxRates: taxRates,
    overtimePrev: overtimePrev,   // {empId: {overtime10, overtime15}}
    overtimeInput: overtimeInput, // 12월 시간외 직접 입력 상태(필요 여부·저장 여부)
    unpaid: unpaid,               // {empId: 무급일수}
    unpaidCarry: up.carry,        // {empId: [{docId, from:'YYYY-MM', period, days}]} 이월 무급휴가(앞 달 확정 뒤 승인)
    unpaidRefund: up.refund,      // {empId: [...]} 무급휴가 환급(이미 뺀 뒤 취소)
    unpaidKey: up.key,            // 확정 때 대조(그 사이 무급휴가가 바뀌면 확정을 멈춘다)
    daysInMonth: daysInMonth
  };
}

// 두 월의 시간외(1배/1.5배 시간) 합산
function _mergeOvertime_(a, b) {
  const out = {};
  [a, b].forEach(src => {
    Object.keys(src || {}).forEach(id => {
      if (!out[id]) out[id] = { overtime10: 0, overtime15: 0 };
      out[id].overtime10 += (src[id].overtime10 || 0);
      out[id].overtime15 += (src[id].overtime15 || 0);
    });
  });
  return out;
}
