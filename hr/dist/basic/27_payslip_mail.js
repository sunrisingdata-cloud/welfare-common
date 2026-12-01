// =========================================================================
// 급여명세서 일괄 발송 - 그 달 월급표를 직원별 HTML 명세서로 전 직원 발송
// 재원 구분 없이 직원별 합산. 이메일=직원명부 L열
// =========================================================================
// 직원ID → 이메일 (직원명부 L열)
function _payslipEmailMap_() {
  const emailMap = {};
  const master = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  if (master) {
    const md = master.getDataRange().getValues();
    for (let i = 1; i < md.length; i++) {
      const id = md[i][0] ? md[i][0].toString() : '';
      if (id) emailMap[id] = md[i][11] ? md[i][11].toString().trim() : '';
    }
  }
  return emailMap;
}

// 월급표 행(재원별 다중 행) → 직원별 합산 {직원ID: {name, basic, ot, allow{}, salary, …}}
function _payslipAggregate_(rows) {
  const num = (v) => parseInt(v) || 0;
  const emp = {};
  rows.forEach(r => {
    const id = r['직원ID'];
    if (!emp[id]) emp[id] = { name: r['이름'], basic: 0, ot: 0, allow: {},
      salary: 0, pension: 0, health: 0, longterm: 0, employment: 0, incomeTax: 0, residentTax: 0, deduct: 0, net: 0 };
    const e = emp[id];
    e.basic += num(r['기본급']); e.ot += num(r['시간외수당']); e.salary += num(r['급여소계']);
    e.pension += num(r['국민연금']); e.health += num(r['건강보험']); e.longterm += num(r['장기요양보험']);
    e.employment += num(r['고용보험']); e.incomeTax += num(r['소득세']); e.residentTax += num(r['주민세']);
    e.deduct += num(r['공제총액']); e.net += num(r['차인지급액']);
    let obj = {};
    try { obj = JSON.parse(r['제수당'] || '{}'); } catch (ex) {}
    if (!e.unpaid) e.unpaid = {};
    Object.keys(obj).forEach(n => {
      if (n === '_무급') { Object.keys(obj[n] || {}).forEach(k => { e.unpaid[k] = (e.unpaid[k] || 0) + num(obj[n][k]); }); return; }          // 무급휴가 공제·환급(2026-12-01)
      const key = (n.indexOf('가족수당') === 0) ? '가족수당' : n;
      e.allow[key] = (e.allow[key] || 0) + num(obj[n]);
    });
  });
  return emp;
}

// 전 직원 발송. 확정(잠금)된 달만 보내고, 이번 확정본을 이미 받은 직원은 건너뛴다(force=true 면 모두 다시 보낸다).
function sendPayslipEmails(year, month, force) {
  requireAdmin_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);   // 버튼을 두 번 눌러도 동시에 두 번 나가지 않게
  try {
    year = parseInt(year, 10);
    month = parseInt(month, 10);
    const st = _pcLockState_(year, month);
    if (!st.locked) return { success: false, message: '확정(잠금)된 달만 명세서를 보낼 수 있습니다. 급여대장에서 먼저 확정하세요.' };

    // 월급표 조회
    const rows = getMonthlySalary(year, month); // 재원별 다중 행
    if (!rows.length) return { success: false, message: '해당 월 월급표 데이터가 없습니다.' };

    const emailMap = _payslipEmailMap_();
    const emp = _payslipAggregate_(rows);
    const already = force ? {} : _pcSentMap_(year, month, st.round);

    let sent = 0, failed = 0, skipped = 0;
    const failList = [];
    Object.keys(emp).forEach(id => {
      const e = emp[id];
      if (already[id]) { skipped++; return; }
      const email = emailMap[id];
      if (!email) { failed++; failList.push(e.name + '(이메일없음)'); _pcLogSend_(year, month, id, e.name, '', false, st.round, '전체', '이메일 없음'); return; }
      const html = _buildPayslipHtml_(e, year, month);
      try {
        MailApp.sendEmail({ to: email, subject: e.name + '님 ' + year + '년 ' + month + '월 급여명세서', htmlBody: html });
        sent++;
        _pcLogSend_(year, month, id, e.name, email, true, st.round, '전체', '');
      } catch (ex) {
        failed++; failList.push(e.name + '(' + ex.toString() + ')');
        _pcLogSend_(year, month, id, e.name, email, false, st.round, '전체', ex.toString());
      }
    });
    return { success: true, message: '발송 ' + sent + '명, 실패 ' + failed + '명' + (skipped ? ', 이미 받은 ' + skipped + '명 제외' : '') + (failList.length ? ' [' + failList.join(', ') + ']' : '') };
  } catch (e) {
    return { success: false, message: '발송 실패: ' + e.toString() };
  } finally { lock.releaseLock(); }
}

// 직원 1명에게만 그 달 명세서를 보낸다. 본인 것만 나가며, 다른 직원의 급여는 메일에 들어가지 않는다.
//   이번 확정본을 이미 받았으면 {already:true} 로 알리고 보내지 않는다(force=true 면 다시 보낸다).
function sendPayslipEmail(year, month, empId, force) {
  requireAdmin_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    year = parseInt(year, 10);
    month = parseInt(month, 10);
    const id = String(empId || '').trim();
    if (!id) return { success: false, message: '직원을 지정하세요.' };
    const st = _pcLockState_(year, month);
    if (!st.locked) return { success: false, message: '확정(잠금)된 달만 명세서를 보낼 수 있습니다. 급여대장에서 먼저 확정하세요.' };
    const rows = getMonthlySalary(year, month).filter(r => String(r['직원ID']) === id);
    if (!rows.length) return { success: false, message: '이 직원의 ' + year + '년 ' + month + '월 저장된 월급표가 없습니다.' };
    const e = _payslipAggregate_(rows)[rows[0]['직원ID']];
    if (!force) {
      const prev = _pcSentMap_(year, month, st.round)[id];
      if (prev) return { success: false, already: true, sentAt: prev.at, message: e.name + '님에게는 이미 ' + prev.at + '에 발송했습니다.' };
    }
    const email = _payslipEmailMap_()[id];
    if (!email) { _pcLogSend_(year, month, id, e.name, '', false, st.round, '개별', '이메일 없음'); return { success: false, message: e.name + '님의 이메일이 직원명부에 없습니다.' }; }
    try {
      MailApp.sendEmail({ to: email, subject: e.name + '님 ' + year + '년 ' + month + '월 급여명세서', htmlBody: _buildPayslipHtml_(e, year, month) });
    } catch (ex) {
      _pcLogSend_(year, month, id, e.name, email, false, st.round, '개별', ex.toString());
      return { success: false, message: '발송 실패: ' + ex.toString() };
    }
    _pcLogSend_(year, month, id, e.name, email, true, st.round, '개별', '');
    return { success: true, message: e.name + '님(' + email + ')에게 발송했습니다.', name: e.name, email: email };
  } catch (e) {
    return { success: false, message: '발송 실패: ' + e.toString() };
  } finally { lock.releaseLock(); }
}

function _buildPayslipHtml_(e, year, month) {
  const won = (v) => (parseInt(v) || 0).toLocaleString() + '원';
  const payRows = [];
  payRows.push(['기본급', e.basic]);
  Object.keys(e.allow).forEach(n => { if (e.allow[n]) payRows.push([n, e.allow[n]]); });
  if (e.ot) payRows.push(['시간외수당', e.ot]);
  // 무급휴가 공제(−)·환급(+) — 급여 소계에 이미 들어 있는 금액을 항목으로 보인다(임금명세서 공제 항목·계산 방법 표시, 2026-12-01)
  const unpaidRows = Object.keys(e.unpaid || {}).filter(n => e.unpaid[n]).map(n => [n === '무급휴가차감' ? '무급휴가 차감' : n, e.unpaid[n]]);
  unpaidRows.forEach(r => payRows.push(r));
  const dedRows = [['국민연금', e.pension], ['건강보험', e.health], ['장기요양보험', e.longterm], ['고용보험', e.employment], ['소득세', e.incomeTax], ['주민세', e.residentTax]];

  const rowHtml = (label, v) => '<tr><td style="padding:6px 10px; border-bottom:1px solid #eee; color:#555;">' + label + '</td><td style="padding:6px 10px; border-bottom:1px solid #eee; text-align:right;">' + won(v) + '</td></tr>';
  const payHtml = payRows.map(r => rowHtml(r[0], r[1])).join('');
  const dedHtml = dedRows.map(r => rowHtml(r[0], r[1])).join('');

  return '' +
    '<div style="max-width:520px; margin:0 auto; font-family:Malgun Gothic,sans-serif; color:#222;">' +
      '<h2 style="text-align:center; color:#0f766e;">' + year + '년 ' + month + '월 급여명세서</h2>' +
      '<p style="text-align:center; color:#666; margin-top:-8px;">' + e.name + '님</p>' +
      '<table style="width:100%; border-collapse:collapse; margin-top:16px;">' +
        '<tr><th colspan="2" style="background:#e8f5e9; padding:8px; text-align:left;">지급 항목</th></tr>' +
        payHtml +
        '<tr><td style="padding:8px 10px; font-weight:bold; border-top:2px solid #ccc;">급여 소계</td><td style="padding:8px 10px; text-align:right; font-weight:bold; border-top:2px solid #ccc;">' + won(e.salary) + '</td></tr>' +
        '<tr><th colspan="2" style="background:#fdecea; padding:8px; text-align:left;">공제 항목</th></tr>' +
        dedHtml +
        '<tr><td style="padding:8px 10px; font-weight:bold; border-top:2px solid #ccc;">공제 총액</td><td style="padding:8px 10px; text-align:right; font-weight:bold; border-top:2px solid #ccc;">' + won(e.deduct) + '</td></tr>' +
        '<tr><td style="padding:12px 10px; font-weight:bold; background:#e0f2fe; font-size:16px;">차인지급액</td><td style="padding:12px 10px; text-align:right; font-weight:bold; background:#e0f2fe; font-size:16px; color:#0f766e;">' + won(e.net) + '</td></tr>' +
      '</table>' +
      (unpaidRows.length ? '<p style="color:#666; font-size:12px; margin-top:12px;">무급휴가 차감·환급 = 월 통상임금 ÷ (휴가가 속한 달의) 날짜 수 × 무급 일수. \'이월\'은 그 달 급여를 확정한 뒤 승인되어 이번 달에 정산한 것입니다.</p>' : '') +
      '<p style="color:#999; font-size:12px; margin-top:20px; text-align:center;">본 명세서는 ' + _orgLabelHtml_() + '에서 자동 발송되었습니다.</p>' +
    '</div>';
}
