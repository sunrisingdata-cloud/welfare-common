// 결재 대기 시트 기록 — 테스트 시트로 (node test/pending.test.js)
const assert = require('assert'), { makePending, keyOf, stepOf, HEADER } = require('../pending');
(async () => {
  let sheet = null, fail = false;
  const api = { spreadsheets: {
    values: {
      get: async () => { if (fail) throw new Error('quota'); if (!sheet) throw new Error('Unable to parse range: 결재대기!A1:K'); return { data: { values: sheet } }; },
      update: async ({ range, requestBody }) => { const n = Number(range.match(/A(\d+):/)[1]); sheet[n - 1] = requestBody.values[0]; },
    },
    batchUpdate: async () => { sheet = []; },
  } };
  const P = makePending({ sheets: () => api, spreadsheetId: 'x', now: () => '2026-11-29 10:00:00', employees: async () => [{ id: 'E9', email: 'Boss@x.org' }], sign: (t) => require('crypto').createHash('sha256').update(t).digest('hex') });
  const leave = { docType: '휴가', applicantId: 'E1', applicantName: '가', leaveType: '병가', periodText: '2026-12-01', usedHours: 8, reason: '아픔' };
  const ot = { docType: '시간외', applicantId: 'E2', applicantName: '나', date: '2026-12-02', startTime: '18:00', endTime: '20:00' };
  await P.put(leave, { id: 'E5', name: '마' });
  await P.put(ot, { email: 'boss@x.org', name: '국' });
  assert.deepStrictEqual(sheet[0], HEADER);
  assert.strictEqual(sheet.length, 3);
  assert(!sheet[1].slice(0, 8).join().includes('아픔'), '내용(E)까지는 사유를 적지 않는다');
  assert.strictEqual(JSON.parse(sheet[1][8]).reason, '아픔', 'I 원본에는 payload 그대로');
  assert.strictEqual(sheet[1][10], 0, 'K 단계');
  assert.strictEqual(sheet[2][5], 'E9', '이메일로 결재자ID');
  await P.put(ot, { id: 'E7', name: '원' });          // 다음 단계 → 같은 줄, 신청일시 유지
  assert.strictEqual(sheet.length, 3); assert.strictEqual(sheet[2][6], '원'); assert.strictEqual(sheet[2][7], '2026-11-29 10:00:00');
  await P.remove(leave);
  assert.strictEqual(sheet[1][0], '');
  await P.put({ ...leave, periodText: '2026-12-05' }, { id: 'E5', name: '마' });          // 빈 줄을 다시 쓴다
  assert.strictEqual(sheet.length, 3); assert(sheet[1][0].endsWith('2026-12-05'));
  fail = true; const err = console.error; console.error = () => {};
  await P.put(leave, { id: 'E5' }); await P.remove(ot);          // 오류가 나도 던지지 않는다
  console.error = err; fail = false;
  await P.remove(ot); assert.strictEqual(sheet[2][0], '');
  // 회수·앱 결재용: 찾기(원본·슬랙 위치·단계)·신청자별 목록·줄 지우기(오류는 던진다)
  await P.put({ ...leave, ln: ['E5', 'E7'], st: 1 }, { id: 'E5', name: '마' }, { c: 'D1', t: '123.4' });
  const k = keyOf(leave), f = await P.findKey(k);
  assert.strictEqual(f.signed, true, '봇이 쓴 줄은 서명이 맞다');
  const at = sheet.findIndex((r) => r[0] === k); sheet[at][5] = 'E6';
  assert.strictEqual((await P.findKey(k)).signed, false, '결재자를 손으로 바꾸면 서명이 안 맞는다'); sheet[at][5] = 'E5';
  sheet[at][9] = '{"c":"D2","t":"9"}'; assert.strictEqual((await P.findKey(k)).signed, false, '슬랙 위치를 바꿔도 서명이 안 맞는다'); sheet[at][9] = '{"c":"D1","t":"123.4"}';
  assert.strictEqual(f.approverId, 'E5'); assert.deepStrictEqual(f.loc, { c: 'D1', t: '123.4' }); assert.strictEqual(f.step, 1); assert.strictEqual(f.payload.reason, '아픔');
  assert.strictEqual(stepOf({ ln: ['a'], st: 2 }), 2); assert.strictEqual(stepOf({ line: [], step: 1 }), 1); assert.strictEqual(stepOf({}), 0);
  assert.strictEqual((await P.leavesOf('E1')).length, 2);
  assert.strictEqual((await P.leavesOf('E2')).length, 0);
  assert.strictEqual(await P.removeKey(k), true);
  assert.strictEqual(await P.findKey(k), null);
  assert.strictEqual(await P.removeKey(k), false);
  fail = true; let threw = false; try { await P.removeKey(k); } catch (e) { threw = true; } fail = false;
  assert(threw, '회수 줄 지우기 오류는 던져야 한다');
  // 예전 시트(A~H 머리글)는 새 머리글로 한 번 채운다
  sheet = [HEADER.slice(0, 8)]; await P.put(ot, { id: 'E7', name: '원' });
  assert.deepStrictEqual(sheet[0], HEADER); assert.strictEqual(sheet[1][5], 'E7');
  console.log('결재 대기 시험 통과');
})().catch((e) => { console.error(e); process.exit(1); });
