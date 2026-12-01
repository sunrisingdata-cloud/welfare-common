// =========================================================================
// 근태 현황 조회 — 결재문서 시트 통합 조회
// code.gs 맨 아래에 붙여넣기. (직원 드롭다운은 기존 getAllEmployeesFromMaster() 재사용)
//
// 결재문서 시트 열: A문서ID B신청일시 C신청자ID D신청자명 E소속팀 F직급
//   G문서종류 H유급구분 I시간외시간 J외근정보 K결재자명 L결재결과
//   M결재일시 N반려사유 O비고 P상세JSON  (Q~T 서명은 현황에서 미사용)
// =========================================================================

// filters = {
//   type:    '전체' | '휴가' | '시간외' | '외근',
//   empName: '전체' | 직원명,
//   result:  '전체' | '승인' | '반려',
//   from:    'YYYY-MM-DD' (선택),
//   to:      'YYYY-MM-DD' (선택)
// }
// 반환: { rows: [...], summary: {count, otHours, leaveHours, fieldCount} }
function getAttendanceStatus(filters) {
  requireStaff_();
  filters = filters || {};
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('결재문서');
  if (!sheet) return { rows: [], summary: { count: 0, otHours: 0, leaveHours: 0, fieldCount: 0 } };

  const last = sheet.getLastRow();
  if (last < 2) return { rows: [], summary: { count: 0, otHours: 0, leaveHours: 0, fieldCount: 0 } };

  const values = sheet.getRange(2, 1, last - 1, 16).getValues(); // A~P
  const fin = _otFinalMap_(values);   // 승인된 확인서 — 그 날 시간외의 최종 시간
  const rows = [];
  let otHours = 0, leaveHours = 0, fieldCount = 0;

  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const docType  = (r[6]  || '').toString(); // G 문서종류
    const name     = (r[3]  || '').toString(); // D 신청자명
    const team     = (r[4]  || '').toString(); // E 소속팀
    const rank     = (r[5]  || '').toString(); // F 직급
    const result   = (r[11] || '').toString(); // L 결재결과
    const approver = (r[10] || '').toString(); // K 결재자명
    const otH      = parseFloat(r[8]) || 0;     // I 시간외시간

    let detail = {};
    try { detail = JSON.parse(r[15] || '{}'); } catch (e) { detail = {}; }

    const eventDate = _attEventDate_(docType, detail, r[1]); // 이벤트 날짜(YYYY-MM-DD)

    let content = '', usedHours = 0;
    if (docType === '휴가') {
      content = (detail.leaveType || '') + (detail.period ? ' / ' + detail.period : '');
      usedHours = parseFloat(detail.usedHours) || 0;
    } else if (docType === '시간외') {
      content = (detail.start || '') + '~' + (detail.end || '');
      usedHours = otH || (parseFloat(detail.hours) || 0);
      if (result === '승인') {
        const f = _otFinal_(fin, r[2], eventDate);
        if (f) { usedHours = f.hours; content = (f.start || '') + '~' + (f.end || '') + ' (확인서 · 신청 ' + (detail.start || '') + '~' + (detail.end || '') + ')'; }
      }
    } else if (docType === '외근') {
      content = (detail.place || '') + (detail.work ? ' / ' + detail.work : '');
    }

    // ---- 필터 ----
    if (filters.type    && filters.type    !== '전체' && docType !== filters.type)   continue;
    if (filters.empName && filters.empName !== '전체' && name    !== filters.empName) continue;
    if (filters.result  && filters.result  !== '전체' && result  !== filters.result)  continue;
    if (filters.from    && eventDate && eventDate < filters.from) continue;
    if (filters.to      && eventDate && eventDate > filters.to)   continue;

    // ---- 합계 (필터 통과분, 승인만 집계) ----
    if (result === '승인') {
      if (docType === '시간외') otHours += usedHours;
      if (docType === '휴가')   leaveHours += usedHours;
      if (docType === '외근')   fieldCount += 1;
    }

    rows.push({
      docId: (r[0] || '').toString(),
      date: eventDate,
      applyTime: _attDateTime_(r[1]),
      type: docType,
      name: name, team: team, rank: rank,
      content: content,
      usedHours: usedHours,
      result: result,
      approver: approver,
      reason: (docType === '외근') ? (detail.work || '') : (detail.reason || '')
    });
  }

  // 시간외 직원별 '달력상 월' 누적 (승인 건만, 오래된 순으로 누적)
  const asc = rows.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const cumMap = {};
  asc.forEach(function (row) {
    if (row.type !== '시간외' || row.result !== '승인') return;
    const ym = (row.date || '').slice(0, 7);
    const key = row.name + '|' + ym;
    cumMap[key] = (cumMap[key] || 0) + (parseFloat(row.usedHours) || 0);
    row.cumHours = Math.round(cumMap[key] * 100) / 100;
  });

  rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  return {
    rows: rows,
    summary: {
      count: rows.length,
      otHours: Math.round(otHours * 100) / 100,
      leaveHours: Math.round(leaveHours * 100) / 100,
      fieldCount: fieldCount
    }
  };
}

// 이벤트 날짜 추출: 시간외/외근은 detail.date, 휴가는 period 첫 날짜, 없으면 신청일시
function _attEventDate_(docType, detail, applyTimeVal) {
  if ((docType === '시간외' || docType === '외근') && detail && detail.date) {
    return _attYmd_(detail.date);
  }
  if (docType === '휴가' && detail && detail.period) {
    const m = detail.period.toString().match(/\d{4}-\d{2}-\d{2}/);
    if (m) return m[0];
  }
  return _attYmd_(applyTimeVal);
}

// 값을 'YYYY-MM-DD'로 정규화 (결재문서는 소규모라 formatDate 사용 무방)
function _attYmd_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, 'GMT+9', 'yyyy-MM-dd');
  }
  const s = val.toString();
  const m = s.match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : s.slice(0, 10);
}

// 값을 'YYYY-MM-DD HH:mm'로
function _attDateTime_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, 'GMT+9', 'yyyy-MM-dd HH:mm');
  }
  return val.toString();
}

// 시간외의 최종 시간 = 확인서의 실제 시간 (2026-11-18, 사용자 결정 — 신청(명령서) 시간이 아니라 확인서 시간)
//   결재문서에서 결과가 '승인'인 '시간외확인'(확인서)을 (직원ID|날짜)로 모은다. 같은 직원·같은 날 승인된 시간외 신청이 둘 이상이면 어느 신청의 확인서인지 알 수 없어
//   신청 시간을 그대로 쓴다(cnt 로 판단). 예전 방식(결과 '확인', 결재 없이 본인이 저장)의 확인서는 쓰지 않는다 — 급여 원천(시간외근로 시트)에도 반영된 적이 없다.
//   values: 결재문서 A~P 행 배열. 반환 {conf:{키:{hours,start,end}}, cnt:{키:승인된 시간외 신청 수}}
function _otFinalMap_(values) {
  const conf = {}, cnt = {};
  for (let i = 0; i < values.length; i++) {
    const r = values[i], type = (r[6] || '').toString(), result = (r[11] || '').toString(), emp = (r[2] || '').toString();
    if (!emp || result !== '승인') continue;
    if (type !== '시간외' && type !== '시간외확인') continue;
    let d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) { continue; }
    const date = (type === '시간외' ? _attEventDate_('시간외', d, r[1]) : (d.date || '')).toString();
    if (!date) continue;
    const key = emp + '|' + date;
    if (type === '시간외') cnt[key] = (cnt[key] || 0) + 1;
    else conf[key] = { hours: parseFloat(d.actualHours) || parseFloat(r[8]) || 0, start: (d.actualStart || '').toString(), end: (d.actualEnd || '').toString() };
  }
  return { conf: conf, cnt: cnt };
}
function _otFinal_(map, empId, date) {
  const key = (empId || '').toString() + '|' + (date || '');
  return (map.conf[key] && map.cnt[key] === 1) ? map.conf[key] : null;
}
