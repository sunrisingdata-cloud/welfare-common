// node test/hrDecide.test.js — 인사·회계 문서함 결재(hrDecide.js) 시험. 결재대기 시트·처리 함수는 흉내(테스트 서버).
const assert = require('assert');
const { registerHrDecide, sameSecret } = require('../hrDecide');
const { keyOf } = require('../pending');

const leave = { docType: '휴가', applicantId: 'E1', leaveType: '연차', periodText: '2026-12-10', reason: '개인', ln: ['E3', 'E7'], st: 1, rid: 'r1' };
const ot = { docType: '시간외', applicantId: 'E2', date: '2026-12-11', startTime: '18:00', endTime: '20:00', line: [{ id: 'E3' }, { id: 'E7' }], step: 0, rid: 'r2' };
const ROWS = {
  [keyOf(leave)]: { approverId: 'E7', step: 1, payload: leave, loc: { c: 'D1', t: '1.1' }, signed: true },
  [keyOf(ot)]: { approverId: 'E3', step: 0, payload: ot, loc: null, signed: true }, unsigned: { approverId: 'E3', step: 0, payload: ot, signed: false },
  old: { approverId: 'E3', step: null, payload: null },
};
let handler = null; const calls = [];
registerHrDecide({
  receiver: { router: { post: (path, fn) => { assert.strictEqual(path, '/external/hr-decide'); handler = fn; } } },
  readJsonBody: async (req) => { if (req.bad) throw new Error('x'); return req.body; }, secret: 'sec',
  pending: { findKey: async (k) => ROWS[k] || null }, getEmployees: async () => [{ id: 'E7', name: '원장' }, { id: 'E3', name: '팀장' }],
  decide: async (p, act, reason, loc, a) => { calls.push({ p, act, reason, loc, a }); return { ok: true }; },
});
const call = async (body, secret = 'sec', bad) => {
  let status = 0, json = null; const res = { status(c) { status = c; return this; }, json(o) { json = o; return this; } };
  await handler({ body, bad, get: (h) => (h === 'X-Sunrising-Decide-Secret' ? secret : '') }, res); return { status, json };
};

(async () => {
  assert(sameSecret('abc', 'abc') && !sameSecret('abd', 'abc') && !sameSecret('ab', 'abc') && !sameSecret('', ''), '비밀값 비교');
  const L = { key: keyOf(leave), step: 1, act: 'approve', approverEmpId: 'E7' };
  assert.strictEqual((await call(L, 'wrong')).status, 401, '비밀값 틀림');
  assert.strictEqual((await call(L, '')).status, 401, '비밀값 없음');
  assert.strictEqual((await call(L, 'sec', true)).status, 400, 'JSON 아님');
  assert.strictEqual((await call({ ...L, act: 'delete' })).status, 400, '모르는 동작');
  assert.strictEqual((await call({ ...L, act: 'reject' })).status, 400, '반려는 사유 필수');
  assert.strictEqual((await call({ ...L, approverEmpId: 'E3' })).status, 409, '지금 차례가 아닌 결재자');
  assert.strictEqual((await call({ ...L, step: 0 })).status, 409, '단계가 다름');
  assert.strictEqual((await call({ ...L, key: 'old', approverEmpId: 'E3', step: 0 })).status, 409, '원본 없는 예전 줄은 슬랙으로');
  assert.strictEqual((await call({ ...L, key: 'none' })).status, 409, '없는 줄');
  assert.strictEqual((await call({ key: 'unsigned', step: 0, act: 'approve', approverEmpId: 'E3' })).status, 409, '서명 없는(손으로 고친) 줄');
  assert.strictEqual(calls.length, 0, '거절된 요청은 처리 함수를 부르지 않는다');

  let r = await call(L);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.json.ok, true);
  assert.deepStrictEqual(calls[0].loc, { c: 'D1', t: '1.1' }); assert.strictEqual(calls[0].a.slackId, null); assert.strictEqual(calls[0].a.name, '원장');
  r = await call({ key: keyOf(ot), step: 0, act: 'reject', reason: ' 일정 변경 ', approverEmpId: 'E3' });
  assert.strictEqual(r.status, 200); assert.strictEqual(calls[1].reason, '일정 변경'); assert.strictEqual(calls[1].p.docType, '시간외');
  // 시트 줄과 원본이 어긋나면(손으로 고친 줄 등) 거절
  ROWS.bad = { approverId: 'E7', step: 1, payload: { ...leave, ln: ['E3', 'E9'] }, signed: true };
  assert.strictEqual((await call({ ...L, key: 'bad' })).status, 409, '요청ID와 원본 열쇠가 다름');
  ROWS[keyOf(leave)].payload = { ...leave, ln: ['E3', 'E9'] };
  assert.strictEqual((await call(L)).status, 409, '원본의 현재 결재자가 다름');
  assert.strictEqual(calls.length, 2);
  console.log('앱 결재(hr-decide) 시험 통과');
})().catch((e) => { console.error(e); process.exit(1); });
