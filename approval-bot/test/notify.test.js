// node test/notify.test.js — 일반 슬랙 DM 알림(notify.js) 시험. 슬랙·직원명부는 흉내(테스트 서버).
const { registerNotify, notifyMessage } = require('../notify');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)} / 실제 ${JSON.stringify(a)}`);

const EMPS = [{ id: 'E03', name: '이팀장', email: 'lead1@t.org' }, { id: 'E05', name: '강팀원', email: 'm1@t.org' }, { id: 'E09', name: '슬랙없음', email: 'none@t.org' }];
const SLACK = { 'lead1@t.org': 'ULEAD', 'm1@t.org': 'UM1' };
function setup(failPostFor) {
  let handler = null; const sent = [];
  const app = { client: { chat: { postMessage: async (m) => { if (m.channel === failPostFor) throw new Error('boom'); sent.push(m); } } } };
  registerNotify({ app, receiver: { router: { post: (p, fn) => { handler = fn; } } }, getEmployees: async () => EMPS,
    findSlackUserByEmail: async (c, e) => SLACK[e] || null, readJsonBody: async (req) => req.body, secret: 'sec' });
  const call = async (body, secret = 'sec') => { let status = 0, json = null; const res = { status(c) { status = c; return this; }, json(o) { json = o; return this; } };
    await handler({ body, get: (h) => (h === 'X-Journal-Secret' ? secret : '') }, res); return { status, json }; };
  return { sent, call };
}

(async () => {
  const m = notifyMessage({ title: '수퍼비전 신청서 — 강팀원', text: '논의 업무: <a> & b', url: 'https://x.test/app?doc=session&id=1', buttonLabel: '신청서 열기' });
  eq(m.text, '수퍼비전 신청서 — 강팀원', 'DM 미리보기 문구는 제목');
  ok(m.blocks[0].text.text.indexOf('*수퍼비전 신청서 — 강팀원*\n논의 업무: &lt;a&gt; &amp; b') === 0, '내용의 < > & 이스케이프(멘션·링크 주입 방지)');
  eq(m.blocks[1].elements[0].url, 'https://x.test/app?doc=session&id=1', '링크 버튼'); eq(m.blocks[1].elements[0].text.text, '신청서 열기', '버튼 이름');
  eq(notifyMessage({ title: 't', text: 'x', url: 'javascript:alert(1)' }).blocks.length, 1, 'https 아닌 링크는 버튼 없음');
  eq(notifyMessage({ title: 't', text: 'x'.repeat(5000) }).blocks[0].text.text.length <= 1600, true, '내용 길이 제한');

  let t = setup();
  eq((await t.call({ recipients: ['E03'], title: 'a' }, 'bad')).status, 401, '비밀값이 틀리면 401');
  eq((await t.call({ title: 'a' })).status, 400, '받는 사람이 없으면 400');
  eq((await t.call({ recipients: ['E03'] })).status, 400, '제목이 없으면 400');
  const r1 = await t.call({ recipients: ['E03', 'E05', 'E03'], title: '내일 원온원 예정', text: '내일 10시', url: 'https://x.test/a' });
  eq([r1.status, r1.json.sent, r1.json.missing], [200, 2, []], '두 명에게 발송(중복 직원ID 는 한 번만)');
  eq(t.sent.map((x) => x.channel), ['ULEAD', 'UM1'], '각자 슬랙 DM');
  const r2 = await t.call({ recipients: ['E09', 'E99'], title: 'x' });
  eq([r2.json.sent, r2.json.missing], [0, ['E09', 'E99']], '슬랙 계정·직원이 없으면 sent 0 (앱이 이메일로 대신 알림)');
  t = setup('UM1');
  const r3 = await t.call({ recipients: ['E03', 'E05'], title: 'x' });
  eq([r3.json.sent, r3.json.missing], [1, ['E05']], '한 명 발송이 실패해도 나머지는 발송');
  const r4 = await t.call({ recipients: Array.from({ length: 30 }, (_, i) => 'E' + i), title: 'x' });
  ok(r4.json.missing.length <= 10, '한 번에 최대 10명');
  console.log('pass', pass, 'fail', fail); process.exit(fail ? 1 : 0);
})();
