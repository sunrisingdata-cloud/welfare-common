// =========================================================================
// 근태기록(출퇴근) 조회 — 근태현황 화면용 (2026-10-23)
//   근태 CSV 를 올리면(34_attendance_upload.js) 근태기록 시트에 직원별·날짜별 출근/퇴근 시각이 쌓인다. 그 내용을 화면에서 확인하게 한다.
//   슬랙 "근태 미기입 알림"(해샘 결재 봇 findMissingAttendance)과 같은 규칙으로 직원별 미기입 날짜도 계산해 보여 준다:
//   평일 − 공휴일 − 승인된 **종일 휴가·외근일** 에 근태기록이 없거나 출근/퇴근 중 하나라도 비면 미기입 → 알림 대상.
//   반차·시간연차(form='시간차')는 하루 8시간 미만이면 제외하지 않는다 — 오전 반차는 오후에 출근, 오후 반차는 낮에 퇴근하므로 출근·퇴근은 여전히 찍어야 한다(2026-10-23).
//   (화면은 오늘 이전 날짜만 본다 — 당일은 아직 입력 전일 수 있다.) 읽기 전용.
// =========================================================================

function _attRecYmd_(v) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  const s = v.toString().trim();
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return '';
}
function _attRecHm_(hours) {
  if (hours == null) return '';
  let h = Math.floor(hours + 1e-9), m = Math.round((hours - h) * 60);
  if (m >= 60) { h += 1; m -= 60; }
  return ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2);
}
function _attRecDow_(ymd) {
  return ['일', '월', '화', '수', '목', '금', '토'][new Date(ymd + 'T12:00:00Z').getUTCDay()];
}
function _attRecAddDays_(ymd, n) {
  const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 근태기록·직원·공휴일·승인 휴가/외근을 한 번에 읽는다 — 근태 기록 조회(getAttendanceRecords)와 출근부 확정 점검(41_attendance_close.js)이 같은 읽기를 쓴다.
//   (2026-11-24 getAttendanceRecords 에서 그대로 분리 — 규칙은 바꾸지 않았다.)
function _attLoadCore_(ss) {
  // 1) 근태기록 전체 읽기
  const recs = [];
  let dmin = '', dmax = '';
  const diag = { 시트행수: 0, 날짜못읽은행수: 0, ID없는행수: 0, 샘플: [] };
  const rawShow = function (x) { return (Object.prototype.toString.call(x) === '[object Date]') ? 'Date(' + (isNaN(x.getTime()) ? '무효' : x.toISOString()) + ')' : (typeof x) + ':' + String(x); };
  const sheet = ss.getSheetByName('근태기록');
  if (sheet && sheet.getLastRow() >= 2) {
    const v = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues();      // A~F (F 비고: 외근 승인 시 봇이 적는 '외근: 업무 @장소')
    diag.시트행수 = v.length;
    for (let i = 0; i < v.length; i++) {
      if (diag.샘플.length < 3) diag.샘플.push({ 직원ID: rawShow(v[i][0]), 이름: String(v[i][1]), 연월일: rawShow(v[i][2]), 출근: rawShow(v[i][3]), 퇴근: rawShow(v[i][4]) });
      const id = (v[i][0] || '').toString().trim();
      const date = _attRecYmd_(v[i][2]);
      if (!id) { diag.ID없는행수++; continue; }
      if (!date) { diag.날짜못읽은행수++; continue; }
      const inH = _toHours_(v[i][3]), outH = _toHours_(v[i][4]);
      recs.push({ empId: id, name: (v[i][1] || '').toString(), date: date, inH: inH, outH: outH, note: (v[i][5] || '').toString() });
      if (!dmin || date < dmin) dmin = date;
      if (!dmax || date > dmax) dmax = date;
    }
  }
  // 같은 직원·같은 날짜가 여러 줄이면(예전 업로드가 만든 중복) 화면에서는 한 줄로 합쳐 본다 — 출근은 가장 이른 값, 퇴근은 가장 늦은 값. 시트 정리는 설정_근태중복정리.
  const mergedRecs = {}, order = [];
  recs.forEach(function (r) {
    const k = r.empId + '|' + r.date, m = mergedRecs[k];
    if (!m) { mergedRecs[k] = Object.assign({}, r); order.push(k); return; }
    if (r.inH != null && (m.inH == null || r.inH < m.inH)) m.inH = r.inH;
    if (r.outH != null && (m.outH == null || r.outH > m.outH)) m.outH = r.outH;
    if (r.note && m.note.indexOf(r.note) < 0) m.note = m.note ? m.note + ' / ' + r.note : r.note;
    m.dup = (m.dup || 1) + 1;
  });
  const dupCount = recs.length - order.length;
  recs.length = 0; order.forEach(function (k) { recs.push(mergedRecs[k]); });
  const dataRange = { from: dmin, to: dmax, total: recs.length, 중복줄: dupCount };

  // 3) 재직 직원(호봉관리) + 입사일·퇴사일(직원명부)
  const emps = [];
  const hs = ss.getSheetByName('호봉관리');
  const joinMap = {}, leaveMap = {}, devMap = {};
  const ms = ss.getSheetByName('직원명부');
  if (ms) {
    const md = ms.getDataRange().getValues();
    for (let i = 1; i < md.length; i++) {
      const id = md[i][0] ? md[i][0].toString().trim() : '';
      if (!id) continue;
      if (md[i][21]) joinMap[id] = _attRecYmd_(md[i][21]);
      if (md[i][22]) leaveMap[id] = _attRecYmd_(md[i][22]);
      devMap[id] = md[i][25] ? md[i][25].toString().trim() : '';      // Z열 근태기기ID
    }
  }
  if (hs) {
    const hd = hs.getDataRange().getValues();
    for (let i = 1; i < hd.length; i++) {
      const id = hd[i][0] ? hd[i][0].toString().trim() : '', name = hd[i][1];
      if (id && name) emps.push({ id: id, name: String(name), position: String(hd[i][8] || '') });
    }
  }

  // 3-1) 진단 — 근태기록의 직원ID 가 재직 직원 목록과 맞는지, 근태기기ID 가 비어 있는 직원은 누구인지
  const empIds = {}; emps.forEach(function (e) { empIds[e.id] = true; });
  const idCount = {}; recs.forEach(function (r) { idCount[r.empId] = (idCount[r.empId] || 0) + 1; });
  const unknownIds = Object.keys(idCount).filter(function (id) { return !empIds[id]; });
  diag.기록직원ID수 = Object.keys(idCount).length;
  diag.직원목록과일치하는기록 = recs.filter(function (r) { return empIds[r.empId]; }).length;
  diag.목록에없는직원ID = unknownIds.slice(0, 10);
  diag.기기ID미등록직원 = emps.filter(function (e) { return !devMap[e.id]; }).map(function (e) { return e.name; });
  diag.재직직원수 = emps.length;

  // 4) 공휴일 · 승인된 휴가·외근일
  const holidays = {};
  const hsheet = ss.getSheetByName('공휴일');
  if (hsheet && hsheet.getLastRow() >= 2) {
    hsheet.getRange(2, 1, hsheet.getLastRow() - 1, 1).getValues().forEach(function (r) { const d = _attRecYmd_(r[0]); if (d) holidays[d] = true; });
  }
  const absent = {};   // empId|date → {cin, cout, kind}  — 그날 직접 찍지 않아도 되는 카드(알림 제외). 종일 휴가는 둘 다, 외근은 외근 시간대로 판단(att_fieldCover)
  const partial = {};  // empId|date → 시간차·반차 사용 시간 합계(승인) — 하루 8시간 미만이면 알림 제외가 아니다(오전·오후 반차도 출근·퇴근은 찍어야 한다)
  const workTime = att_workTimeFn(ss);
  const addExcuse = function (k, cin, cout, kind) {
    const o = absent[k] = absent[k] || { cin: false, cout: false, kind: kind };
    o.cin = o.cin || cin; o.cout = o.cout || cout;
    if (kind === '휴가') o.kind = '휴가';
  };
  const dsheet = ss.getSheetByName('결재문서');
  if (dsheet && dsheet.getLastRow() >= 2) {
    const dv = dsheet.getRange(2, 1, dsheet.getLastRow() - 1, 16).getValues();
    for (let i = 0; i < dv.length; i++) {
      const type = (dv[i][6] || '').toString();
      if ((type !== '휴가' && type !== '외근') || (dv[i][11] || '').toString() !== '승인') continue;
      const id = (dv[i][2] || '').toString().trim();
      let detail = {}; try { detail = JSON.parse(dv[i][15] || '{}'); } catch (e) { continue; }
      if (type === '외근') {
        const d = _attRecYmd_(detail.date);
        if (d) { const cov = att_fieldCover(workTime(id, d), detail.start, detail.end); addExcuse(id + '|' + d, cov.cin, cov.cout, '외근'); }
      } else {
        const ds = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/g) || [];
        if (!ds.length) continue;
        if (detail.form === '시간차') {          // 반차·시간연차: 그날 사용 시간을 합산(믹스 신청은 문서가 둘로 나뉘어 있다)
          const k = id + '|' + ds[0];
          partial[k] = (partial[k] || 0) + (parseFloat(detail.usedHours) || 0);
        } else {                                  // 일단위 휴가: 기간의 모든 날
          for (let d = ds[0], guard = 0; d <= (ds[1] || ds[0]) && guard < 400; d = _attRecAddDays_(d, 1), guard++) addExcuse(id + '|' + d, true, true, '휴가');
        }
      }
    }
    Object.keys(partial).forEach(function (k) { if (partial[k] >= 8) addExcuse(k, true, true, '휴가'); });   // 시간차를 합쳐 하루(8시간 이상)가 되면 종일 휴가로 본다
  }

  return { recs: recs, dmin: dmin, dmax: dmax, dataRange: dataRange, diag: diag, emps: emps, joinMap: joinMap, leaveMap: leaveMap, devMap: devMap, holidays: holidays, absent: absent, partial: partial };
}

// filters = { empId: '전체'|직원ID, from, to }  — from/to 가 없으면 근태기록에 들어 있는 가장 최근 날짜가 속한 달
function getAttendanceRecords(filters) {
  requireStaff_();
  filters = filters || {};
  const ss = SpreadsheetApp.openById(SS_ID);
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');

  const C = _attLoadCore_(ss);
  const recs = C.recs, dmax = C.dmax, dataRange = C.dataRange, diag = C.diag, emps = C.emps, joinMap = C.joinMap, leaveMap = C.leaveMap,
    holidays = C.holidays, absent = C.absent, partial = C.partial;

  // 2) 조회 기간
  let from = _attRecYmd_(filters.from), to = _attRecYmd_(filters.to);
  if (!from || !to) {
    const base = dmax || today;
    from = base.slice(0, 7) + '-01';
    const lastDay = new Date(Date.UTC(+base.slice(0, 4), +base.slice(5, 7), 0)).getUTCDate();
    to = base.slice(0, 7) + '-' + ('0' + lastDay).slice(-2);
  }
  const empFilter = (filters.empId && filters.empId !== '전체') ? String(filters.empId) : '';

  // 5) 기간 내 평일(오늘 이전, 공휴일 제외)
  const workdays = [];
  for (let d = from, guard = 0; d <= to && d < today && guard < 400; d = _attRecAddDays_(d, 1), guard++) {
    const dow = new Date(d + 'T12:00:00Z').getUTCDay();
    if (dow === 0 || dow === 6 || holidays[d]) continue;
    workdays.push(d);
  }

  // 6) 기록 맵 · 행 · 직원별 집계
  const byKey = {};
  recs.forEach(function (r) { byKey[r.empId + '|' + r.date] = r; });
  const rows = [];
  recs.forEach(function (r) {
    if (r.date < from || r.date > to) return;
    if (empFilter && r.empId !== empFilter) return;
    const hasIn = r.inH != null, hasOut = r.outH != null, ex = absent[r.empId + '|' + r.date] || null;
    const needIn = !hasIn && !(ex && ex.cin), needOut = !hasOut && !(ex && ex.cout);      // 외근·휴가로 면제되지 않은 빈 카드만 미기입
    let worked = '';
    if (hasIn && hasOut) {
      const gross = Math.max(0, r.outH - r.inH), wm = Math.round((gross > 4 ? gross - 1 : gross) * 60);    // 4시간 초과면 휴게 1시간 제외(급여 계산과 같은 규칙)
      worked = Math.floor(wm / 60) + '시간 ' + ('0' + (wm % 60)).slice(-2) + '분';
    }
    const raw = (!hasIn && !hasOut) ? '출근·퇴근 미기입' : !hasIn ? '출근 미기입' : !hasOut ? '퇴근 미기입' : '';
    rows.push({ empId: r.empId, name: r.name, date: r.date, dow: _attRecDow_(r.date), checkIn: hasIn ? _attRecHm_(r.inH) : '', checkOut: hasOut ? _attRecHm_(r.outH) : '',
      worked: worked, flag: (needIn || needOut) ? raw : '', absent: ex ? ex.kind : '', excusedIn: !!(ex && ex.cin && !hasIn), excusedOut: !!(ex && ex.cout && !hasOut),
      note: r.note || '', 시간차: partial[r.empId + '|' + r.date] || 0 });
  });
  rows.sort(function (a, b) { return b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'ko'); });

  const perEmp = [];
  emps.forEach(function (e) {
    if (empFilter && e.id !== empFilter) return;
    const days = workdays.filter(function (d) { return (!joinMap[e.id] || d >= joinMap[e.id]) && (!leaveMap[e.id] || d <= leaveMap[e.id]); });
    let recorded = 0, off = 0;
    const missing = [];
    days.forEach(function (d) {
      const k = e.id + '|' + d, ex = absent[k] || null;
      if (ex && ex.cin && ex.cout) { off++; return; }          // 종일 휴가 또는 종일 외근 — 직접 찍을 카드가 없다
      const r = byKey[k];
      const hasIn = !!(r && r.inH != null) || !!(ex && ex.cin), hasOut = !!(r && r.outH != null) || !!(ex && ex.cout);   // 외근 시간대로 면제된 카드는 찍힌 것으로 본다
      if (hasIn && hasOut) recorded++;
      else missing.push({ date: d, dow: _attRecDow_(d), hasIn: hasIn, hasOut: hasOut, 시간차: partial[k] || 0 });
    });
    perEmp.push({ empId: e.id, name: e.name, position: e.position, 대상일수: days.length - off, 기입일수: recorded, 휴가외근일수: off, 미기입: missing });
  });
  perEmp.sort(function (a, b) { return (b.미기입.length - a.미기입.length) || a.name.localeCompare(b.name, 'ko'); });

  return {
    range: { from: from, to: to }, dataRange: dataRange, diag: diag,
    rows: rows, perEmp: perEmp,
    summary: { 기록건수: rows.length, 기록직원수: Object.keys(rows.reduce(function (m, r) { m[r.empId] = 1; return m; }, {})).length,
      알림대상직원수: perEmp.filter(function (p) { return p.미기입.length > 0; }).length, 미기입일수: perEmp.reduce(function (a, p) { return a + p.미기입.length; }, 0), 평일수: workdays.length }
  };
}
