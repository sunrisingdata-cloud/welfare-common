// node test/attendance.test.js — 근태 미기입 알림에서 "직접 찍지 않아도 되는 카드" 계산(attendance.js) 시험
const { absenceMapFromRows, fieldCoverage, makeWorkTimeFn, isAttendNotifyTarget } = require('../attendance');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)} / 실제 ${JSON.stringify(a)}`);
const doc = (empId, type, result, detail) => { const r = new Array(16).fill(''); r[2] = empId; r[6] = type; r[11] = result; r[15] = JSON.stringify(detail); return r; };
const W = { start: '09:00', end: '18:00' };

// isAttendNotifyTarget — 본인 알림은 지정 계정만
eq(isAttendNotifyTarget(' Admin@org.example ', ['admin@org.example']), true, '지정 계정(대소문자·공백 무시)');
eq(isAttendNotifyTarget('other@org.example', ['admin@org.example']), false, '다른 직원은 안 보냄');
eq(isAttendNotifyTarget('', ['admin@org.example']), false, '이메일 없는 직원');
eq(isAttendNotifyTarget('admin@org.example', []), false, '목록이 비면 아무에게도 안 보냄');

// fieldCoverage — 외근 시간대로 어느 카드를 못 찍었나
eq(fieldCoverage(W, '09:00', '12:00'), { cin: true, cout: false }, '오전 외근(09~12): 출근만');
eq(fieldCoverage(W, '14:00', '18:00'), { cin: false, cout: true }, '오후 외근(14~18): 퇴근만');
eq(fieldCoverage(W, '09:00', '18:00'), { cin: true, cout: true }, '종일 외근: 둘 다');
eq(fieldCoverage(W, '10:00', '18:00'), { cin: true, cout: true }, '직출 종일(시작 10:00 ≤ 09:00+60분)');
eq(fieldCoverage(W, '10:30', '12:00'), { cin: false, cout: false }, '10:30 시작·12:00 종료: 둘 다 직접 찍어야 함');
eq(fieldCoverage(W, '13:00', '16:00'), { cin: false, cout: false }, '중간 시간대 외근: 둘 다 직접');
eq(fieldCoverage(W, '', ''), { cin: true, cout: true }, '시간 정보가 없으면 종일');
eq(fieldCoverage({ start: '10:00', end: '19:00' }, '10:00', '12:00'), { cin: true, cout: false }, '10시 출근제 직원은 근무시간 기준으로 비교');
eq(fieldCoverage({ start: '10:00', end: '19:00' }, '14:00', '18:00'), { cin: false, cout: true }, '10시 출근제: 18:00 종료 ≥ 19:00−60분');

const wtFn = makeWorkTimeFn([['E8', '정팀원', '10:00', '19:00', '2026-09', '2026-09', '']]);
eq([wtFn('E8', '2026-09-10'), wtFn('E8', '2026-10-10'), wtFn('E1', '2026-09-10')], [{ start: '10:00', end: '19:00' }, { start: '09:00', end: '18:00' }, { start: '09:00', end: '18:00' }], '직원별근무시간설정 적용 월·기본값');

const rows = [
  doc('E1', '휴가', '승인', { form: '일단위', usedHours: 16, period: '2026-09-07~2026-09-08 (2일)' }),
  doc('E2', '휴가', '승인', { form: '시간차', usedHours: 4, period: '2026-09-10 09:00~13:00' }),                  // 오전 반차 — 면제 안 함
  doc('E3', '휴가', '승인', { form: '시간차', usedHours: 4, period: '2026-09-11 13:00~18:00' }),                  // 오후 반차(오전 오후 합쳐 8h)
  doc('E3', '휴가', '승인', { form: '시간차', usedHours: 4, period: '2026-09-11 09:00~13:00' }),
  doc('E4', '휴가', '승인', { usedHours: 8, period: '2026-09-14~2026-09-14 (1일)' }),                              // form 없는 예전 문서 = 일단위
  doc('E5', '외근', '승인', { date: '2026-09-15', start: '09:00', end: '12:00', place: '시청' }),                  // 오전 외근
  doc('E5', '외근', '승인', { date: '2026-09-16', start: '14:00', end: '18:00' }),                                 // 오후 외근
  doc('E5', '외근', '승인', { date: '2026-09-17', start: '13:00', end: '16:00' }),                                 // 중간
  doc('E5', '외근', '승인', { date: '2026-09-18', start: '09:00', end: '12:00' }),                                 // 오전 + 오후 두 건
  doc('E5', '외근', '승인', { date: '2026-09-18', start: '14:00', end: '18:00' }),
  doc('E5', '외근', '대기', { date: '2026-09-21', start: '09:00', end: '18:00' }),
  doc('E6', '휴가', '반려', { form: '일단위', period: '2026-09-22~2026-09-22 (1일)' }),
  doc('E7', '휴가', '승인', { form: '시간차', usedHours: 2, period: '2026-09-23 15:00~17:00' }),
  doc('E8', '외근', '승인', { date: '2026-09-24', start: '10:00', end: '12:00' }),                                 // 10시 출근제 직원 오전 외근
  doc('E1', '휴가', '승인', { form: '일단위', period: '2026-10-01~2026-10-02 (2일)' }),                           // 다른 달
  ['', '', '', '', '', '', '시간외', '', '', '', '', '승인', '', '', '', '{}'],
];
const { excuse, partial } = absenceMapFromRows(rows, '2026-09', wtFn);
const g = (k) => { const o = excuse.get(k); return o ? [o.cin, o.cout, o.kind] : null; };
eq(g('E1|2026-09-07'), [true, true, '휴가'], '일단위 휴가: 출근·퇴근 모두 면제');
eq(g('E1|2026-10-01'), null, '다른 달은 이번 달 집합에 넣지 않음');
eq(g('E2|2026-09-10'), null, '오전 반차(4h): 면제 없음(출근·퇴근 모두 직접)'); eq(partial['E2|2026-09-10'], 4, '시간차 시간 기록');
eq(g('E3|2026-09-11'), [true, true, '휴가'], '오전+오후 시간차 합계 8h 는 종일 휴가');
eq(g('E4|2026-09-14'), [true, true, '휴가'], 'form 이 없는 예전 휴가 문서는 일단위');
eq(g('E5|2026-09-15'), [true, false, '외근'], '오전 외근: 출근만 면제');
eq(g('E5|2026-09-16'), [false, true, '외근'], '오후 외근: 퇴근만 면제');
eq(g('E5|2026-09-17'), [false, false, '외근'], '중간 시간대 외근: 면제 없음(기록은 남기되 직접 찍어야 함)');
eq(g('E5|2026-09-18'), [true, true, '외근'], '같은 날 오전·오후 외근 두 건은 합쳐 종일');
eq(g('E5|2026-09-21'), null, '승인 전 외근은 면제하지 않음');
eq(g('E6|2026-09-22'), null, '반려된 휴가는 면제하지 않음');
eq(g('E7|2026-09-23'), null, '2시간 시간연차도 면제하지 않음');
eq(g('E8|2026-09-24'), [true, false, '외근'], '10시 출근제(근무 10:00~19:00) 직원의 10:00~12:00 외근: 출근만 면제');
console.log(`\n통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
