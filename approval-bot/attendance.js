// ============================================================================
// 근태 미기입 알림용 "직접 찍지 않아도 되는 출퇴근 카드" 계산 (2026-10-23)
//   · 승인된 일단위 휴가의 모든 날 — 출근·퇴근 모두 면제.
//   · 승인된 외근 — 외근 **시간대(시작~종료)** 를 직원의 근무시간과 비교해 어느 카드를 못 찍었는지 판단한다.
//       외근이 근무 시작 무렵부터(시작 ≤ 근무 시작 + 60분) → 출근 카드를 못 찍음(직출)
//       외근이 근무 종료 무렵까지(종료 ≥ 근무 종료 − 60분) → 퇴근 카드를 못 찍음(직퇴)
//     오전 외근은 출근만, 오후 외근은 퇴근만, 종일 외근은 둘 다 면제. 중간 시간대 외근(예: 13:00~16:00)은 둘 다 직접 찍어야 한다.
//     시간 정보가 없는 외근은 종일로 본다. 같은 날 외근이 여러 건이면 합쳐서 본다.
//   · 반차·시간연차(form='시간차')는 면제하지 않는다 — 오전 반차는 오후에 출근, 오후 반차는 낮에 퇴근하므로 출근·퇴근은 찍어야 한다.
//     같은 날 시간차 사용 시간(믹스 신청은 문서가 둘로 나뉨)을 합쳐 하루(8시간) 이상이면 종일 휴가로 본다.
//   인사급여 앱 34_attendance_upload.js(att_fieldCover) 와 같은 규칙이므로 바꿀 땐 둘 다 맞출 것.
//   rows: 결재문서 시트 A2:P 행 배열 (C 신청자ID, G 문서종류, L 결재결과, P 상세JSON). ym: 'YYYY-MM'.
//   workTimeFn(empId, 'YYYY-MM-DD') → {start:'09:00', end:'18:00'}
//   반환: { excuse: Map('empId|YYYY-MM-DD' → {cin, cout, kind:'휴가'|'외근'}), partial: {'empId|date': 시간차 사용 시간} }
// ============================================================================
const DAY_HOURS = 8;
const FIELD_TOL_MIN = 60;

const toYmdLoose = (v) => {
  const s = (v || '').toString().trim();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
  if (m) return `${m[1]}-${('0' + m[2]).slice(-2)}-${('0' + m[3]).slice(-2)}`;
  return s.slice(0, 10);
};
const toMin = (t) => {
  const m = (t == null ? '' : t).toString().match(/(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
};

// 외근 시간대가 가리는 카드 → {cin, cout}
function fieldCoverage(wt, start, end) {
  const ws = toMin(wt && wt.start), we = toMin(wt && wt.end), S = toMin(start), E = toMin(end);
  if (S == null && E == null) return { cin: true, cout: true };
  const w1 = ws == null ? 540 : ws, w2 = we == null ? 1080 : we;       // 근무시간 정보가 없으면 09:00~18:00
  return { cin: S == null ? true : S <= w1 + FIELD_TOL_MIN, cout: E == null ? true : E >= w2 - FIELD_TOL_MIN };
}

function absenceMapFromRows(rows, ym, workTimeFn) {
  const excuse = new Map();
  const partial = {};
  const add = (k, cin, cout, kind) => {
    const o = excuse.get(k) || { cin: false, cout: false, kind };
    o.cin = o.cin || cin; o.cout = o.cout || cout;
    if (kind === '휴가') o.kind = '휴가';
    excuse.set(k, o);
  };
  for (const r of rows || []) {
    const docType = (r[6] || '').toString();
    if (docType !== '휴가' && docType !== '외근') continue;
    if ((r[11] || '').toString() !== '승인') continue;
    const empId = (r[2] || '').toString();
    let detail = {}; try { detail = JSON.parse(r[15] || '{}'); } catch (e) { continue; }
    if (docType === '외근') {
      const d = toYmdLoose(detail.date || '');
      if (d.slice(0, 7) !== ym) continue;
      const wt = workTimeFn ? workTimeFn(empId, d) : { start: '09:00', end: '18:00' };
      const c = fieldCoverage(wt, detail.start, detail.end);
      add(empId + '|' + d, c.cin, c.cout, '외근');
      continue;
    }
    const dates = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/g) || [];
    if (!dates.length) continue;
    if (detail.form === '시간차') {
      if (dates[0].slice(0, 7) === ym) { const k = empId + '|' + dates[0]; partial[k] = (partial[k] || 0) + (parseFloat(detail.usedHours) || 0); }
      continue;
    }
    // 일단위 휴가(또는 form 이 없는 예전 문서): 기간의 모든 날
    let cur = new Date(dates[0] + 'T00:00:00Z');
    const endD = new Date((dates[1] || dates[0]) + 'T00:00:00Z');
    while (cur <= endD) {
      const p2 = (x) => ('0' + x).slice(-2);
      const ds = `${cur.getUTCFullYear()}-${p2(cur.getUTCMonth() + 1)}-${p2(cur.getUTCDate())}`;
      if (ds.slice(0, 7) === ym) add(empId + '|' + ds, true, true, '휴가');
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }
  Object.keys(partial).forEach((k) => { if (partial[k] >= DAY_HOURS) add(k, true, true, '휴가'); });
  return { excuse, partial };
}

// 직원별근무시간설정 시트 행(A직원ID B이름 C출근 D퇴근 E적용시작월 F적용종료월) → function(empId, dateStr)
function makeWorkTimeFn(rows) {
  return (empId, dateStr) => {
    const month = (dateStr || '').slice(0, 7);
    for (const r of rows || []) {
      const startM = (r[4] || '').toString().slice(0, 7), endM = (r[5] || '').toString().slice(0, 7);
      if ((r[0] || '').toString() === (empId || '').toString() && startM && endM && month >= startM && month <= endM) {
        return { start: (r[2] || '09:00').toString(), end: (r[3] || '18:00').toString() };
      }
    }
    return { start: '09:00', end: '18:00' };
  };
}

// 미기입 본인 알림을 받을 계정인지 — 목록에 있는 이메일만(대소문자·앞뒤 공백 무시). 목록이 비면 아무도 아니다.
function isAttendNotifyTarget(email, list) {
  const e = String(email || '').trim().toLowerCase();
  return !!e && (list || []).some((x) => String(x || '').trim().toLowerCase() === e);
}

module.exports = { absenceMapFromRows, fieldCoverage, makeWorkTimeFn, isAttendNotifyTarget, DAY_HOURS, FIELD_TOL_MIN };
