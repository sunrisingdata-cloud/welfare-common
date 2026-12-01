// =========================================================================
// [근태 CSV 업로드] code.gs 맨 아래에 추가 (이름 att_ 로 충돌 없음)
// 화면에서 CSV 파싱 후 rows 배열을 넘겨받아 근태기록 시트에 반영
// - 직원 매칭: 직원명부 Z열(근태기기ID) ↔ CSV의 ID
// - 중복: 같은 (직원ID + 날짜) 있으면 덮어쓰기(CSV 값이 비면 기존 출근/퇴근은 유지)
// 근태기록 시트: A직원ID B이름 C연월일 D출근시간 E퇴근시간
// 회원 출근(2026-10-29): 직원명부에 없는 기기ID 중 숫자 1~999 번은 **회원**(직원은 1000번대)이라 '회원근태기록' 시트(A기기ID B이름 C연월일 D출근시간 E퇴근시간 F올린일시)에
//   그대로 저장한다 — 직원 매칭 실패로 버리지 않는다. 서비스기록은 이 시트를 읽어 회원별 월 출근 요약(출근 일수·평균 체류시간)을, 성과관리는 날짜별 출근 인원을 가져간다.
// =========================================================================

// 근태기기ID → {empId, name} 매핑 (직원명부 Z열 = index 25)
function att_deviceMap() {
  requireStaff_();
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const map = {};
  if (!sheet) return map;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const empId = data[i][0] ? data[i][0].toString().trim() : '';
    const name = data[i][1];
    const devId = data[i][25] ? data[i][25].toString().trim() : ''; // Z열
    if (!empId || !devId) continue;
    map[devId] = { empId: empId, name: name };
    map[att_devKey(devId)] = { empId: empId, name: name };    // '00123' 과 '123' 처럼 앞자리 0 이 달라도 같은 기기ID 로 본다
  }
  return map;
}

// 기기ID 비교용 키 — 공백·앞자리 0 제거(숫자면 숫자로)
function att_devKey(v) {
  const t = (v == null ? '' : v).toString().trim();
  return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t;
}

// 시간 정규화: '8:46' → '08:46'
function att_time(v) {
  const s = (v || '').toString().trim();
  if (!s) return '';
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return s;
  return ('0' + m[1]).slice(-2) + ':' + m[2];
}

// 날짜 정규화 → 'YYYY-MM-DD'. 2026-10-05 · 2026.10.05 · 2026. 10. 5. · 2026/10/5 · 20261005 · 2026년 10월 5일 · 10/5/2026 · Date 모두 읽는다.
function att_date(v) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  const s = v.toString().trim();
  const p2 = function (x) { return ('0' + x).slice(-2); };
  let m = s.match(/(\d{4})\s*[-.\/]\s*(\d{1,2})\s*[-.\/]\s*(\d{1,2})/);
  if (m) return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]);
  m = s.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})/);
  if (m) return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})(?!\d)/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);                 // 미국식 M/D/YYYY
  if (m) return m[3] + '-' + p2(m[1]) + '-' + p2(m[2]);
  return '';
}

// 화면에서 넘긴 CSV 행 반영
// rows: [{ devId, date, checkIn, checkOut }]
// 반환: { success, message, added, updated, skipped:[...] }
function importAttendanceRows(rows) {
  requireHrWrite_();
  try {
    if (typeof rows === 'string') rows = JSON.parse(rows);
    if (!rows || !rows.length) return { success: false, message: '데이터가 없습니다.' };
    // 출근부가 확정(결재 중·완료)된 달의 날짜가 들어 있으면 올리지 않는다(2026-11-24, 41_attendance_close.js) — 고치려면 먼저 회수·해제
    const lockedYm = _acBlockedMonths_(rows.map(function (r) { const d = att_date(r.date); return d ? d.slice(0, 7) : ''; }));
    if (lockedYm.length) return { success: false, message: '출근부가 확정된 달의 기록이 들어 있어 올리지 않았습니다: ' + lockedYm.join(', ') + '. 고쳐야 한다면 근태관리 › 출근부 확정에서 결재를 회수(해제)한 뒤 다시 올려 주세요.' };

    const ss = SpreadsheetApp.openById(SS_ID);
    let sheet = ss.getSheetByName('근태기록');
    if (!sheet) {
      sheet = ss.insertSheet('근태기록');
      sheet.getRange(1, 1, 1, 6).setValues([['직원ID', '이름', '연월일', '출근시간', '퇴근시간', '비고']]);          // F 비고 = 외근 메모
      sheet.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }

    const map = att_deviceMap();

    // 기존 행 인덱스: 'empId|date' → {행번호, 기존 출근, 기존 퇴근}
    const last = sheet.getLastRow();
    const existing = {};
    if (last >= 2) {
      const cur = sheet.getRange(2, 1, last - 1, 5).getValues();
      for (let i = 0; i < cur.length; i++) {
        const id = (cur[i][0] || '').toString().trim();
        const dt = att_date(cur[i][2]);
        if (id && dt) existing[id + '|' + dt] = { row: i + 2, cin: att_time(cur[i][3]), cout: att_time(cur[i][4]) };
      }
    }

    const appends = [];
    const skipped = [];
    const skippedIds = {};
    let badRows = 0; const badSample = [];
    let updated = 0, same = 0, dmin = '', dmax = '';
    const memberRows = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const devId = (r.devId || '').toString().trim();
      const date = att_date(r.date);
      const cin = att_time(r.checkIn);
      const cout = att_time(r.checkOut);
      if (!devId) continue;
      if (!date) { badRows++; if (badSample.length < 3) badSample.push(String(r.date || '')); continue; }     // 날짜를 읽지 못한 줄 — 건너뛰고 알린다

      const emp = map[devId] || map[att_devKey(devId)];
      if (!emp && att_isMemberDev(devId)) { memberRows.push({ dev: att_devKey(devId), name: (r.name || '').toString().trim(), date: date, cin: cin, cout: cout }); continue; }           // 회원 출근 — 아래에서 회원근태기록에 저장
      if (!emp) { skipped.push(devId + ' (' + date + ')'); skippedIds[devId] = (skippedIds[devId] || 0) + 1; continue; } // 기기ID 매칭 실패
      if (!dmin || date < dmin) dmin = date;
      if (!dmax || date > dmax) dmax = date;

      const key = emp.empId + '|' + date;
      const ex = existing[key];
      if (ex && ex.row > 0) {
        // 이미 있는 (직원+날짜) — 같은 파일을 다시 올려도 줄이 늘지 않는다. 값이 바뀐 줄만 쓰고(시트 호출 절약), 같으면 건드리지 않는다.
        // CSV 값이 비어 있으면 기존 값을 지우지 않는다(슬랙 "근태 입력"·외근 승인으로 채워진 출퇴근이 파일을 다시 올릴 때 사라지는 것을 막기 위함).
        const nin = cin || ex.cin, nout = cout || ex.cout;
        if (nin !== ex.cin || nout !== ex.cout) {
          sheet.getRange(ex.row, 1, 1, 5).setValues([[emp.empId, emp.name, date, nin, nout]]);
          ex.cin = nin; ex.cout = nout;
          updated++;
        } else same++;
      } else if (ex && ex.at != null) {
        // 같은 파일 안에서 같은 (직원+날짜)가 또 나옴 — 새 줄을 더 만들지 않고 빈 칸만 채운다(이미 담아 둔 줄에 합침)
        const a = appends[ex.at]; a[3] = cin || a[3]; a[4] = cout || a[4];
      } else {
        appends.push([emp.empId, emp.name, date, cin, cout]);
        existing[key] = { row: -1, at: appends.length - 1, cin: cin, cout: cout }; // 같은 배치 내 중복 방지
      }
    }

    if (appends.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, appends.length, 5).setValues(appends);
    }

    let mem = { added: 0, updated: 0, ids: 0 };
    try { mem = att_saveMemberRows(ss, memberRows); } catch (e) { mem.error = String(e && e.message || e); }

    // 같은 직원·날짜 중복 줄 정리 → 승인된 외근일에 못 찍은 출퇴근 대신 기록 (실패해도 업로드 결과는 유지)
    let dd = { groups: 0, removed: 0 }, ff = { created: 0, filled: 0 };
    try { dd = att_dedupe(); } catch (e) {}
    try { if (dmin) ff = att_fillFieldWork(dmin, dmax); } catch (e) {}
    const msg = '신규 ' + appends.length + '건, 갱신 ' + updated + '건, 이미 같은 값 ' + same + '건' + (mem.added || mem.updated ? ', 회원 출근 ' + (mem.added + mem.updated) + '건(회원 ' + mem.ids + '명)' : '') + (mem.error ? ', 회원 출근 저장 실패: ' + mem.error : '') + (skipped.length ? ', 직원 매칭 실패 ' + skipped.length + '건' : '') + (badRows ? ', 날짜를 읽지 못한 줄 ' + badRows + '건' : '') + (dd.removed ? ', 중복 줄 ' + dd.removed + '건 정리' : '') + ((ff.created + ff.filled) ? ', 외근 ' + (ff.created + ff.filled) + '건에 출퇴근을 대신 기록' : '');
    return { success: true, message: msg, added: appends.length, updated: updated, skipped: skipped,
      skippedDevIds: Object.keys(skippedIds), memberAdded: mem.added, memberUpdated: mem.updated, memberIds: mem.ids, fromDate: dmin, toDate: dmax, badRows: badRows, badSample: badSample, deduped: dd.removed, fieldFilled: ff.created + ff.filled };
  } catch (e) {
    return { success: false, message: '반영 실패: ' + e.toString() };
  }
}

// 회원 기기ID — 직원은 1000번대, 회원은 1~999 (사용자 확인 2026-10-29). 앞자리 0 은 무시.
function att_isMemberDev(devId) {
  const k = att_devKey(devId);
  const max = _memberDevMax_();          // 기관 규칙(05_org_rules.js) — 0 이면 회원 줄 없음
  return max > 0 && /^\d+$/.test(k) && Number(k) >= 1 && Number(k) <= max;
}
// 회원 출근 줄을 '회원근태기록' 시트에 저장 — 같은 (기기ID+날짜) 는 덮어쓰되 CSV 값이 비면 기존 출근/퇴근은 유지. 한 번에 모아 쓴다(setValues).
function att_saveMemberRows(ss, rows) {
  const out = { added: 0, updated: 0, ids: 0 };
  if (!rows || !rows.length) return out;
  const COLS = 6;
  let sh = ss.getSheetByName('회원근태기록');
  if (!sh) {
    sh = ss.insertSheet('회원근태기록');
    sh.getRange(1, 1, 1, COLS).setValues([['기기ID', '이름', '연월일', '출근시간', '퇴근시간', '올린일시']]);
    sh.getRange(1, 1, 1, COLS).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff'); sh.setFrozenRows(1);
  }
  const last = sh.getLastRow(), n = last >= 2 ? last - 1 : 0, idx = {}, addAt = {}, data = n ? sh.getRange(2, 1, n, COLS).getValues() : [];
  data.forEach(function (r, i) { const k = att_devKey(r[0]) + '|' + att_date(r[2]); if (k.charAt(0) !== '|') idx[k] = i; });
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), seen = {}, add = [];
  let touched = false;
  rows.forEach(function (r) {
    seen[r.dev] = 1;
    const k = r.dev + '|' + r.date;
    if (k in idx) {                                                                // 이미 있는 줄 — 새 값이 있을 때만 바꾼다(빈 값으로 지우지 않음)
      const row = data[idx[k]], cin = r.cin || att_time(row[3]), cout = r.cout || att_time(row[4]), nm = r.name || row[1];
      if (att_time(row[3]) !== cin || att_time(row[4]) !== cout || String(row[1]) !== String(nm)) { data[idx[k]] = [r.dev, nm, r.date, cin, cout, now]; touched = true; out.updated++; }   // 값이 달라진 줄만 갱신으로 센다(같은 파일을 다시 올리면 0건)
    } else if (k in addAt) {                                                       // 같은 파일 안 중복 — 빈 칸만 채움
      const row = add[addAt[k]]; row[1] = r.name || row[1]; row[3] = r.cin || row[3]; row[4] = r.cout || row[4];
    } else { addAt[k] = add.length; add.push([r.dev, r.name, r.date, r.cin, r.cout, now]); out.added++; }
  });
  if (touched && n) sh.getRange(2, 1, n, COLS).setNumberFormat('@').setValues(data);
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, COLS).setNumberFormat('@').setValues(add);
  out.ids = Object.keys(seen).length;
  return out;
}

// =========================================================================
// 근태기록 정리·외근 대신 기록 (2026-10-23)
// =========================================================================

// 'YYYY-MM'(적용 시작월·종료월) 정규화 — 2026-10 · 2026.10 · 2026-10-01 · 2026년 10월 · Date 모두 읽는다
function att_ym(v) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM');
  const m = v.toString().match(/(\d{4})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : '';
}

// 같은 직원·같은 날짜가 여러 줄인 것을 한 줄로 합친다 — 예전 업로드가 시트에서 읽은 날짜 칸(날짜 서식)을 몰라보고 같은 날을 계속 새 줄로 붙이던 문제로 생긴 중복.
//   합치기: 출근 = 가장 이른 값, 퇴근 = 가장 늦은 값(비어 있지 않은 것 중), 비고 = 서로 다른 내용을 " / "로 이음. 첫 줄만 남기고 나머지는 지운다.
//   importAttendanceRows 끝에서 자동으로 부르며, 편집기에서 직접 실행해도 된다(설정_근태중복정리).
function att_dedupe() {
  requireStaff_();
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('근태기록');
  if (!sheet || sheet.getLastRow() < 3) return { groups: 0, removed: 0 };
  const last = sheet.getLastRow(), width = Math.max(sheet.getLastColumn(), 5);
  const vals = sheet.getRange(2, 1, last - 1, width).getValues();
  const groups = {};
  for (let i = 0; i < vals.length; i++) {
    const id = (vals[i][0] || '').toString().trim(), dt = att_date(vals[i][2]);
    if (!id || !dt) continue;
    (groups[id + '|' + dt] = groups[id + '|' + dt] || []).push(i);
  }
  const del = [];
  let merged = 0;
  Object.keys(groups).forEach(function (k) {
    const idx = groups[k];
    if (idx.length < 2) return;
    const ins = [], outs = [], notes = [];
    idx.forEach(function (i) {
      const a = att_time(vals[i][3]), b = att_time(vals[i][4]);
      if (a) ins.push(a); if (b) outs.push(b);
      const n = width >= 6 ? (vals[i][5] || '').toString().trim() : '';
      if (n && notes.indexOf(n) < 0) notes.push(n);
    });
    ins.sort(); outs.sort();
    const first = idx[0] + 2;
    sheet.getRange(first, 4, 1, 2).setValues([[ins[0] || '', outs.length ? outs[outs.length - 1] : '']]);
    if (width >= 6) sheet.getRange(first, 6, 1, 1).setValues([[notes.join(' / ')]]);
    idx.slice(1).forEach(function (i) { del.push(i + 2); });
    merged++;
  });
  del.sort(function (a, b) { return b - a; }).forEach(function (r) { sheet.deleteRow(r); });
  return { groups: merged, removed: del.length };
}
function 설정_근태중복정리() { const r = att_dedupe(); Logger.log(JSON.stringify(r)); return r; }

// ---- 외근 시간대로 "어느 쪽 카드를 못 찍었는지" 판단 (2026-10-23) ----
//   외근은 시간대(시작~종료)를 신청서에 적는다. 직원의 근무시간(직원별근무시간설정, 없으면 09:00~18:00)과 비교해
//     · 외근이 근무 시작 무렵부터(시작 ≤ 근무 시작 + 60분) → 출근 카드를 못 찍음(외근 직출)
//     · 외근이 근무 종료 무렵까지(종료 ≥ 근무 종료 − 60분) → 퇴근 카드를 못 찍음(외근 직퇴)
//   오전 외근은 출근만, 오후 외근은 퇴근만, 종일 외근은 둘 다 대신 기록 대상이다. 중간 시간대 외근(예: 13:00~16:00)은 둘 다 직접 찍어야 한다.
//   시간 정보가 없는 외근은 종일로 본다. (해샘 결재 봇 attendance.js 의 fieldCoverage 와 같은 규칙)
const ATT_FIELD_TOL_MIN = 60;
function att_toMin(t) {
  const m = (t == null ? '' : t).toString().match(/(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}
function att_fieldCover(wt, start, end) {
  const ws = att_toMin(wt.start), we = att_toMin(wt.end), S = att_toMin(start), E = att_toMin(end);
  if (S == null && E == null) return { cin: true, cout: true };
  return { cin: S == null ? true : S <= ws + ATT_FIELD_TOL_MIN, cout: E == null ? true : E >= we - ATT_FIELD_TOL_MIN };
}
// 직원별 근무시간 조회 함수(시트를 한 번만 읽는다) → function(empId, 'YYYY-MM-DD') = {start, end}
function att_workTimeFn(ss) {
  const wt = [];
  const ws = ss.getSheetByName('직원별근무시간설정');
  if (ws && ws.getLastRow() >= 2) ws.getRange(2, 1, ws.getLastRow() - 1, 6).getValues().forEach(function (r) { wt.push(r); });
  return function (empId, date) {
    const ym = date.slice(0, 7);
    for (let i = 0; i < wt.length; i++) {
      const s = att_ym(wt[i][4]), e = att_ym(wt[i][5]);
      if ((wt[i][0] || '').toString().trim() === empId && s && e && ym >= s && ym <= e) return { start: att_time(wt[i][2]) || '09:00', end: att_time(wt[i][3]) || '18:00' };
    }
    return { start: '09:00', end: '18:00' };
  };
}

// 승인된 외근일에 출근·퇴근 카드를 못 찍은 경우 외근 시간대를 보고 대신 기록한다 (위 규칙).
//   해샘 결재 봇이 외근 승인 때 같은 일을 하지만(applyFieldToAttendance), CSV 업로드 뒤에 비게 된 경우를 다시 채운다.
//   · 대신 기록할 칸이 있는데 그 날 근태기록 행이 없으면 새로 만들고, 있으면 **비어 있는 칸만** 채운다(찍힌 값은 그대로). 비고에 "외근: 업무 @장소 (시간대)"를 적는다.
//   from/to('YYYY-MM-DD') 안의 외근만 처리. 반환 {created, filled}
// 화면·편집기용(권한 확인). 결재 승인 처리(외근 onDone)는 결재자가 행정담당자가 아닐 수 있어 아래 내부 함수를 직접 부른다(공용판 2026-12-01).
function att_fillFieldWork(from, to) {
  requireStaff_();
  return _attFillFieldWork_(from, to);
}
function _attFillFieldWork_(from, to) {
  const ss = SpreadsheetApp.openById(SS_ID);
  const doc = ss.getSheetByName('결재문서');
  if (!doc || doc.getLastRow() < 2) return { created: 0, filled: 0 };
  const workTime = att_workTimeFn(ss);
  // 외근 승인 → (직원, 날짜)별로 모은다(오전·오후 외근 두 건이면 합침)
  const per = {};
  doc.getRange(2, 1, doc.getLastRow() - 1, 16).getValues().forEach(function (r) {
    if ((r[6] || '').toString() !== '외근' || (r[11] || '').toString() !== '승인') return;
    let d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) { return; }
    const date = att_date(d.date);
    if (!date || (from && date < from) || (to && date > to)) return;
    const id = (r[2] || '').toString().trim(), k = id + '|' + date;
    const cov = att_fieldCover(workTime(id, date), d.start, d.end);
    const o = per[k] = per[k] || { id: id, name: (r[3] || '').toString(), date: date, cin: false, cout: false, notes: [] };
    o.cin = o.cin || cov.cin; o.cout = o.cout || cov.cout;
    o.notes.push('외근: ' + (d.work || '') + (d.place ? ' @' + d.place : '') + ((d.start || d.end) ? ' (' + (d.start || '') + '~' + (d.end || '') + ')' : ''));
  });
  const keys = Object.keys(per);
  if (!keys.length) return { created: 0, filled: 0 };
  const sheet = ss.getSheetByName('근태기록');
  if (!sheet) return { created: 0, filled: 0 };
  const width = Math.max(sheet.getLastColumn(), 6);
  const last = sheet.getLastRow();
  const cur = last >= 2 ? sheet.getRange(2, 1, last - 1, width).getValues() : [];
  const rowOf = {};
  cur.forEach(function (r, i) { const id = (r[0] || '').toString().trim(), dt = att_date(r[2]); if (id && dt && !rowOf[id + '|' + dt]) rowOf[id + '|' + dt] = i; });
  let created = 0, filled = 0;
  const appends = [];
  keys.forEach(function (k) {
    const o = per[k];
    if (!o.cin && !o.cout) return;                           // 중간 시간대 외근 — 대신 기록할 칸이 없다
    const wtm = workTime(o.id, o.date), i = rowOf[k], note = o.notes.join(' / ');
    if (i == null) {
      appends.push([o.id, o.name, o.date, o.cin ? wtm.start : '', o.cout ? wtm.end : '', note]);
      rowOf[k] = -1; created++;
      return;
    }
    if (i < 0) return;
    const r = cur[i], cin = att_time(r[3]), cout = att_time(r[4]), oldNote = (r[5] || '').toString().trim();
    const newIn = cin || (o.cin ? wtm.start : ''), newOut = cout || (o.cout ? wtm.end : '');
    const newNote = oldNote.indexOf('외근') >= 0 ? oldNote : (oldNote ? oldNote + ' / ' + note : note);
    if (newIn !== cin || newOut !== cout || newNote !== oldNote) {
      sheet.getRange(i + 2, 4, 1, 3).setValues([[newIn, newOut, newNote]]);
      filled++;
    }
  });
  if (appends.length) sheet.getRange(sheet.getLastRow() + 1, 1, appends.length, 6).setValues(appends);
  return { created: created, filled: filled };
}
function 설정_외근출퇴근채우기(시작일, 종료일) { const r = att_fillFieldWork(시작일 || '', 종료일 || ''); Logger.log(JSON.stringify(r)); return r; }
