// =========================================================================
// 근태기록 / 시간외근로 / 휴가기록 시트 - 구조·저장·조회·집계
// =========================================================================

// ---- 시트 생성/헤더 준비 (편집기에서 1회 실행: setupWorkSheets) ----
function setupWorkSheets() {
  requireHrWrite_();
  _ensureSheet_('근태기록', ['직원ID','이름','연월일','출근시간','퇴근시간','비고']);
  _ensureSheet_('시간외근로', ['직원ID','이름','연월일','시작시간','종료시간','비고']);
  _ensureSheet_('휴가기록', ['직원ID','이름','연월일','휴가종류']);
  return { success: true, message: '근태/시간외/휴가 시트 준비 완료' };
}

function _ensureSheet_(name, headers) {
  const ss = SpreadsheetApp.openById(SS_ID);
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getRange(1, 1).getValue() !== headers[0]) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ---- 저장(append). rows: 객체 배열 ----
function addAttendance(rows) {   // 근태기록
  requireHrWrite_();
  return _appendRows_('근태기록', ['직원ID','이름','연월일','출근시간','퇴근시간'],
    rows, r => [r.empId, r.name, r.date, r.checkIn, r.checkOut]);
}
function addOvertime(rows) {     // 시간외근로 (슬랙 웹훅도 같은 컬럼 순서로 append)
  requireHrWrite_();               // 슬랙 웹훅은 시트에 직접 쓰므로 이 가드와 무관(doPost 없음)
  return _appendRows_('시간외근로', ['직원ID','이름','연월일','시작시간','종료시간','비고'],
    rows, r => [r.empId, r.name, r.date, r.start, r.end, r.note || '']);
}
function addLeave(rows) {        // 휴가기록
  requireHrWrite_();
  return _appendRows_('휴가기록', ['직원ID','이름','연월일','휴가종류'],
    rows, r => [r.empId, r.name, r.date, r.leaveType]);
}

function _appendRows_(sheetName, headers, rows, mapFn) {
  try {
    if (!rows || !rows.length) return { success: false, message: '저장할 데이터가 없습니다.' };
    const sheet = _ensureSheet_(sheetName, headers);
    const values = rows.map(mapFn);
    sheet.getRange(sheet.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
    return { success: true, message: values.length + '건 저장' };
  } catch (e) {
    return { success: false, message: '저장 실패: ' + e.toString() };
  }
}

// 휴가 기간(시작~종료)을 하루 1행으로 펼쳐 저장
function addLeaveRange(empId, name, startDate, endDate, leaveType) {
  requireHrWrite_();
  const rows = [];
  const s = new Date(startDate), e = new Date(endDate);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear();
    const m = ('0' + (d.getMonth() + 1)).slice(-2);
    const day = ('0' + d.getDate()).slice(-2);
    rows.push({ empId: empId, name: name, date: y + '-' + m + '-' + day, leaveType: leaveType });
  }
  return addLeave(rows);
}

// ---- 조회 (연/월 필터). 시간(HH:MM 또는 Date)을 시간숫자로 변환 ----
function _toHours_(v) {
  if (v == null || v === '') return null;
  if (Object.prototype.toString.call(v) === '[object Date]') return v.getHours() + v.getMinutes() / 60;
  const m = v.toString().match(/(\d{1,2}):(\d{2})/);
  if (m) return parseInt(m[1], 10) + parseInt(m[2], 10) / 60;
  const num = parseFloat(v);
  return isNaN(num) ? null : num;
}

function _matchYM_(dateVal, year, month) {
  const d = (Object.prototype.toString.call(dateVal) === '[object Date]') ? dateVal : new Date(dateVal);
  if (isNaN(d.getTime())) return false;
  if (d.getFullYear() != year) return false;
  if (month != null && month !== '' && (d.getMonth() + 1) != month) return false;
  return true;
}

// ---- 월별 집계: 직원별 연장근로(1배/1.5배 시간), 무급휴가 일수 ----
// 규칙: 그 날 총근로 = 퇴근-출근-1h(휴게). 8시간 초과분 = 1.5배.
// 시간외 시트에 그 날 기록이 있고 총근로가 8h 미만이면 부족분(최대 8h까지)은 1배.
//   memo(선택, 서버 안에서만): 여러 달을 이어서 집계할 때 읽은 시트 값을 돌려 쓴다.
function getWorkSummary(year, month, memo) { requireStaff_(); return _workSummary_(year, month, memo); }
function _workSummary_(year, month, memo) {
  const seen = memo || {};
  let ss = null;
  const values = function (name) {
    if (!(name in seen)) { ss = ss || SpreadsheetApp.openById(SS_ID); const s = ss.getSheetByName(name); seen[name] = s ? s.getDataRange().getValues() : null; }
    return seen[name];
  };
  const REST = 1;        // 휴게 1시간 가정
  const STD = 8;         // 기본 소정근로 8시간

  // 개인연봉설정 → 직원별 단축근로 (그 해 기준)
  const reducedMap = {};
  const pSheet = values('개인연봉설정');
  if (pSheet) {
    const pd = pSheet;
    for (let i = 1; i < pd.length; i++) {
      const id = pd[i][0] ? pd[i][0].toString() : '';
      if (!id || pd[i][2] != year) continue;
      try { const parsed = JSON.parse(pd[i][4]); if (parsed && Array.isArray(parsed.reducedWork)) reducedMap[id] = parsed.reducedWork; } catch (e) {}
    }
  }
  // 날짜별 개인 소정근로시간 (단축근로 6h 등 / 10시출근제 7h / 기본 8h)
  const stdFor = (empId, dateVal) => {
    const rw = reducedMap[empId];
    if (!rw || !rw.length) return STD;
    const date = (Object.prototype.toString.call(dateVal) === '[object Date]') ? dateVal : new Date(dateVal);
    for (let k = 0; k < rw.length; k++) {
      const r = rw[k];
      if (!r.start || !r.end) continue;
      const s = new Date(r.start), e = new Date(r.end);
      if (date >= s && date <= e) {
        if (r.type === '10시출근제') return 7;
        if (r.type === '육아기단축근로' || r.type === '정신건강사회복지사2급수련') return r.hours || STD;
      }
    }
    return STD;
  };

  // 근태: {empId|date: 총근로시간}
  const att = {};
  const attSheet = values('근태기록');
  if (attSheet) {
    const d = attSheet;
    for (let i = 1; i < d.length; i++) {
      if (!_matchYM_(d[i][2], year, month)) continue;
      const inH = _toHours_(d[i][3]), outH = _toHours_(d[i][4]);
      if (inH == null || outH == null) continue;
      const gross = Math.max(0, outH - inH);            // 휴게 전 재실시간
      const rest = (gross > 4) ? REST : 0;              // 4시간 이하는 휴게 0, 초과는 1시간
      const worked = Math.max(0, gross - rest);
      const key = d[i][0] + '|' + d[i][2];
      att[key] = worked;
    }
  }

  // 시간외 신청: {empId|date: 시간합} (시작~종료에서 계산, 근태 대조·승인 확인용)
  const otReq = {}, otDate = {};
  const otSheet = values('시간외근로');
  if (otSheet) {
    const d = otSheet;
    for (let i = 1; i < d.length; i++) {
      if (!_matchYM_(d[i][2], year, month)) continue;
      const sH = _toHours_(d[i][3]); // 시작시간
      const eH = _toHours_(d[i][4]); // 종료시간
      if (sH == null || eH == null) continue;
      const h = Math.max(0, eH - sH);
      const key = d[i][0] + '|' + d[i][2];
      otReq[key] = (otReq[key] || 0) + h;
      otDate[key] = _attRecYmd_(d[i][2]);
    }
  }

  // 직원별 1배/1.5배 집계
  // 시간외는 '시간외근로 시트'로만 인정. 근태 총근로가 소정 미달이면 그 부족분을 시간외가 먼저 1배로 메꾸고, 나머지는 1.5배
  const perEmp = {}; // empId: {overtime15, overtime10}
  const addEmp = (empId) => { if (!perEmp[empId]) perEmp[empId] = { normalOT: 0, overtime15: 0, overtime10: 0, days: [] }; return perEmp[empId]; };

  // 시간외가 있는 날만 판정 (시간외 시트 기준)
  Object.keys(otReq).forEach(key => {
    const parts = key.split('|');
    const empId = parts[0];
    const dateStr = parts[1];
    const otHours = otReq[key] || 0;
    if (otHours <= 0) return;
    const std = stdFor(empId, dateStr);
    const e = addEmp(empId);

    const worked = att[key]; // 그 날 근태 총근로 (없으면 undefined)
    if (worked == null) {
      // 근태 없음 → 시간외 전부 1.5배 (소정 다 채웠다고 가정)
      e.overtime15 += otHours;
      e.days.push({ date: otDate[key], h10: 0, h15: otHours });
    } else {
      // 부족분 = 소정 대비 미달분 (초과분은 무시)
      const shortfall = Math.max(0, std - worked);
      const at10 = Math.min(otHours, shortfall);  // 부족분 메꾸는 부분 = 1배
      const at15 = otHours - at10;                // 나머지 = 1.5배
      e.overtime10 += at10;
      e.overtime15 += at15;
      e.days.push({ date: otDate[key], h10: at10, h15: at15 });
    }
  });

  // 무급휴가 일수
  const unpaid = {}; // empId: days
  const leaveSheet = values('휴가기록');
  if (leaveSheet) {
    const d = leaveSheet;
    for (let i = 1; i < d.length; i++) {
      if (!_matchYM_(d[i][2], year, month)) continue;
      const type = (d[i][3] || '').toString();
      if (type.indexOf('무급') !== -1) {
        const empId = d[i][0];
        unpaid[empId] = (unpaid[empId] || 0) + 1;
      }
    }
  }

  // 결과 병합
  const result = {};
  Object.keys(perEmp).forEach(id => {
    result[id] = {
      overtime10: Math.round(perEmp[id].overtime10 * 100) / 100,
      overtime15: Math.round(perEmp[id].overtime15 * 100) / 100,
      unpaidDays: unpaid[id] || 0,
      days: perEmp[id].days          // 날짜별 1배·1.5배 — 대체휴무 분할(47_overtime_comp.js)
    };
  });
  Object.keys(unpaid).forEach(id => {
    if (!result[id]) result[id] = { overtime10: 0, overtime15: 0, unpaidDays: unpaid[id] };
  });
  return result;
}
