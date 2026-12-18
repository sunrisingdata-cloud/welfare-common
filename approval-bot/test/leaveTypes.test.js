// 휴가 종류 읽기 — 테스트 시트로 (node test/leaveTypes.test.js)
const assert = require('assert'), { makeLeaveTypes, periodStart, balanceHours, fmtHours } = require('../leaveTypes');
(async () => {
  let rows = null;
  const api = { spreadsheets: { values: { get: async () => { if (!rows) throw new Error('Unable to parse range: 휴가종류!A2:F'); return { data: { values: rows } }; } } } };
  const L = makeLeaveTypes({ sheets: () => api, spreadsheetId: 'x' });
  await L.refresh();
  assert.deepStrictEqual(L.names(), ['연차휴가', '대체휴무', '보건휴가', '장기근속휴가', '가족돌봄휴가', '경조사휴가', '가족기념일', '건강검진휴가', '개관기념일', '병가'], '시트가 없으면 예전 목록 그대로');
  assert.deepStrictEqual(['보건휴가', '경조사휴가', '병가', '장기근속휴가', '연차휴가'].map((n) => L.noBalance(n)), [true, true, true, true, false]);
  assert.strictEqual(L.paid('보건휴가'), '무급'); assert.strictEqual(L.paid('연차휴가'), '유급');
  rows = [['연차휴가', '부여', '유급', '0', 'Y', 'Y'], ['포상휴가', '부여', '유급', '0', 'Y', 'Y'], ['공가', '발생', '유급', '0', 'Y', 'Y'], ['병가', '발생', '무급', '0', 'Y', 'N'], ['기타', '부여', '유급', '0', 'N', 'Y'], ['']];
  await L.refresh();
  assert.deepStrictEqual(L.names(), ['연차휴가', '포상휴가', '공가']);
  assert.strictEqual(L.noBalance('공가'), true); assert.strictEqual(L.paid('병가'), '무급');
  rows = null; await L.refresh();
  assert.deepStrictEqual(L.names(), ['연차휴가', '포상휴가', '공가'], '읽지 못하면 직전 목록');
  // 연차가 아닌 휴가의 리셋 시점
  const P = (j, t) => periodStart(j, t);
  assert.strictEqual(P('2017-06-30', '2026-11-30'), null, '7/1 전 입사는 회계연도');
  assert.strictEqual(P('2017. 1', '2026-11-30'), null, '날짜를 못 읽으면 회계연도');
  assert.strictEqual(P('2017-07-01', '2026-06-30'), '2025-07-01');
  assert.strictEqual(P('2024-03-02', '2026-03-02'), '2026-03-02', '기념일 당일에 리셋');
  assert.strictEqual(P('2026-04-01', '2026-11-30'), '2026-04-01', '첫해는 입사일');
  assert.strictEqual(P('2024-02-29', '2025-02-28'), '2025-02-28', '2/29 입사');
  // 잔여 계산과 신청 창 목록
  const g = (date, days) => ({ date, year: date.slice(0, 4), days }), u = (date, hours) => ({ date, hours });
  const B = (item, grants, uses, today = '2026-11-30', join = '2012-05-10') => balanceHours({ item, grants, uses, today, join });
  assert.strictEqual(B('연차휴가', [g('2025-01-01', 15), g('2026-01-01', 16), g('2026-03-01', 1)], [u('2025-06-01', 8), u('2026-06-01', 8)]), 128);
  assert.strictEqual(B('연차휴가', [], []), 0);
  assert.strictEqual(B('대체휴무', [g('2025-12-01', 1), g('2026-02-01', 1)], [u('2026-03-01', 3)]), 5, '회계연도');
  assert.strictEqual(B('대체휴무', [g('2026-02-01', 1), g('2026-04-01', 1)], [u('2026-02-20', 8)], '2026-11-30', '2024-03-02'), 8, '입사 기념일부터');
  assert.strictEqual(B('개관기념일', [g('2027-04-05', 1)], [], '2027-06-30'), 8);
  assert.strictEqual(B('개관기념일', [g('2027-04-05', 1)], [], '2027-07-01'), 0);
  assert.deepStrictEqual([0, 3, 8, 11, -4].map(fmtHours), ['0시간', '3시간', '1일', '1일 3시간', '0시간']);
  await L.refresh();
  assert.deepStrictEqual(L.options({ 연차휴가: 11 }).map((o) => o.text.text), ['연차휴가 (1일 3시간)', '공가'], '잔여 없는 항목은 숨김');
  assert.deepStrictEqual(L.options({ 연차휴가: 11 }).map((o) => o.value), ['연차휴가', '공가'], '값은 이름 그대로');
  assert.deepStrictEqual(L.options({ 연차휴가: -3, 포상휴가: 0 }).map((o) => o.value), ['공가']);
  rows = null; const D = makeLeaveTypes({ sheets: () => api, spreadsheetId: 'x' });          // 기본 목록
  const names = (g) => D.options({ 대체휴무: 2 }, { gender: g }).map((o) => o.value);
  assert.deepStrictEqual(names('여'), ['대체휴무', '보건휴가', '장기근속휴가', '경조사휴가', '병가']);
  assert.deepStrictEqual(names('남'), ['대체휴무', '장기근속휴가', '경조사휴가', '병가'], '보건휴가는 여성만');
  assert.deepStrictEqual(names(''), names('남'));
  assert.strictEqual(D.options(null).length, 10, '계산 전에는 전체');
  assert.deepStrictEqual(L.options(null).map((o) => o.text.text), ['연차휴가', '포상휴가', '공가']);
  console.log('휴가 종류 시험 통과');
})().catch((e) => { console.error(e); process.exit(1); });
