// node test/decide.test.js — 승인·반려 본체(index.js)를 슬랙 단추와 앱(/external/hr-decide) 양쪽에서 불러 본다.
//   슬랙·구글 시트·캘린더는 흉내(테스트 서버). 같은 단계를 두 번 처리하지 않는지, 다음 결재자에게 넘어가는지, 결과가 시트에 남는지.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module');
const { keyOf } = require('../pending');

// ── 테스트 시트: { 시트이름: 2차원 배열(1행 = 머리글) } ──
const S = {
  직원명부: [['ID'], ...[['S', '사원', 'A팀', '사원', 's@t.org'], ['T', '팀장', 'A팀', '팀장', 't@t.org'], ['D', '국장', '', '국장', 'd@t.org']]
    .map(([id, name, team, rank, email]) => { const r = Array(25).fill(''); r[0] = id; r[1] = name; r[8] = team; r[9] = rank; r[11] = email; r[23] = 'Y'; return r; })],
  조직설정: [['구분'], ['팀', 'A팀', 'T'], ['결재', '', 'D']],
  결재문서: [['문서ID']], 처리로그: [['키']], 시간외근로: [['ID']],
};
const colN = (L) => L.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const parse = (range) => { const [name, a1] = range.split('!'); const m = a1.match(/^([A-Z]+)(\d*):([A-Z]+)(\d*)$/); return { name, c0: colN(m[1]) - 1, r0: m[2] ? +m[2] - 1 : 0, r1: m[4] ? +m[4] - 1 : null }; };
const sheet = (name) => { if (!S[name]) throw new Error('Unable to parse range: ' + name); return S[name]; };
const sheetsApi = { spreadsheets: {
  values: {
    get: async ({ range }) => { const p = parse(range), t = sheet(p.name); return { data: { values: t.slice(p.r0, p.r1 == null ? undefined : p.r1 + 1).map((r) => (r || []).slice(p.c0)) } }; },
    append: async ({ range, requestBody }) => { sheet(parse(range).name).push(...requestBody.values); },
    update: async ({ range, requestBody }) => { const p = parse(range), t = sheet(p.name); requestBody.values.forEach((v, i) => { const r = t[p.r0 + i] = t[p.r0 + i] || []; v.forEach((x, j) => { r[p.c0 + j] = x; }); }); },
    batchUpdate: async () => {},
  },
  batchUpdate: async ({ requestBody }) => { requestBody.requests.forEach((q) => { if (q.addSheet) S[q.addSheet.properties.title] = []; }); },
} };
const events = [];
const googleMock = { google: {
  auth: { GoogleAuth: function () {}, JWT: function () {} },
  sheets: () => sheetsApi, calendar: () => ({ events: { insert: async (x) => { events.push(x); return { data: { id: 'ev' + events.length } }; }, delete: async () => {} } }),
} };
// ── 테스트 슬랙 ──
const posts = [], updates = [], H = { action: {}, view: {}, post: {} }; let ts = 100;
const client = {
  chat: { postMessage: async (m) => { posts.push(m); return { ok: true, channel: 'C-' + m.channel, ts: String(++ts) }; }, update: async (m) => { updates.push(m); } },
  users: { lookupByEmail: async ({ email }) => ({ user: { id: 'U' + email[0].toUpperCase() } }) }, views: { open: async () => {} },
};
function App() { this.client = client; }
App.prototype.action = function (id, fn) { if (typeof id === 'string') H.action[id] = fn; };
App.prototype.view = function (id, fn) { if (typeof id === 'string') H.view[id] = fn; };
App.prototype.command = function () {}; App.prototype.start = async function () {};
function ExpressReceiver() { this.router = { get() {}, post: (p, fn) => { H.post[p] = fn; } }; }

const keyFile = path.join(os.tmpdir(), 'decide-test-key.json');
fs.writeFileSync(keyFile, JSON.stringify({ client_email: 'x@x', private_key: 'k' }));
process.env.KEY_FILE = keyFile; process.env.SUNRISING_DECIDE_SECRET = 'dsec'; process.env.PORT = '0';
const load = Module._load;
Module._load = function (req, ...rest) { if (req === '@slack/bolt') return { App, ExpressReceiver }; if (req === 'googleapis') return googleMock; return load.call(this, req, ...rest); };
const log = console.log; console.log = () => {};
require('../index');
console.log = log;

const pend = () => (S['결재대기'] || []).slice(1).filter((r) => r[0]);
const seed = (p, approverId, loc) => { S['결재대기'] = S['결재대기'] || [require('../pending').HEADER];
  const json = JSON.stringify(p), step = p.ln ? p.st : p.step, sig = require('crypto').createHmac('sha256', 'k').update([keyOf(p), approverId, step, json, loc ? JSON.stringify(loc) : ''].join('\n')).digest('hex');
  S['결재대기'].push([keyOf(p), p.docType, p.applicantId, '사원', '', approverId, '', '2026-12-06 09:00', json, loc ? JSON.stringify(loc) : '', step, sig]); };
const app = async (body, secret = 'dsec') => { let status = 0, json = null; const res = { status(c) { status = c; return this; }, json(o) { json = o; return this; } };
  const req = require('stream').Readable.from([JSON.stringify(body)]); req.get = (h) => (h === 'X-Sunrising-Decide-Secret' ? secret : '');
  await H.post['/external/hr-decide'](req, res); return { status, json }; };
const click = (id, value, loc, user) => H.action[id]({ ack: async () => {}, client, body: { actions: [{ value: JSON.stringify(value) }], channel: { id: loc.c }, message: { ts: loc.t }, user: { id: user } } });
const docRows = () => S['결재문서'].slice(1);

(async () => {
  await new Promise((r) => setImmediate(r));
  // 1) 휴가 2단계(T → D): 앱에서 T 가 승인 → D 에게 슬랙 요청이 가고 결재대기가 D·1단계로 바뀐다
  const leave = { docType: '휴가', leaveType: '연차', form: '일단위', startDate: '2026-12-10', endDate: '2026-12-10', startTime: '', endTime: '', reason: '개인 사정',
    usedHours: 8, periodText: '2026-12-10', mainHours: 8, isMix: false, applicantId: 'S', applicantName: '사원', team: 'A팀', rank: '사원', applicantSlackId: 'US',
    paid: '유급', note: '', files: [], ln: ['T', 'D'], st: 0, approverName: '팀장', rid: 'r1' };
  seed(leave, 'T', { c: 'DT', t: '1' });
  const real = S['결재대기'][1][5]; S['결재대기'][1][5] = 'D';          // 시트를 손으로 고친 줄(결재자 바꿔치기)은 서명이 안 맞아 거절
  assert.strictEqual((await app({ key: keyOf(leave), step: 0, act: 'approve', approverEmpId: 'D' })).status, 409, '고친 줄');
  S['결재대기'][1][5] = real;
  assert.strictEqual((await app({ key: keyOf(leave), step: 0, act: 'approve', approverEmpId: 'D' })).status, 409, '차례가 아닌 사람');
  let r = await app({ key: keyOf(leave), step: 0, act: 'approve', approverEmpId: 'T' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert(updates.some((u) => u.channel === 'DT' && u.ts === '1' && /팀장\(인사·회계 앱\)/.test(JSON.stringify(u.blocks))), '슬랙 메시지를 앱에서 승인함으로 바꾼다');
  const toD = posts.find((m) => m.channel === 'UD' && m.blocks);
  assert(toD, '다음 결재자 D 에게 결재 요청');
  let row = pend()[0];
  assert.strictEqual(row[5], 'D'); assert.strictEqual(row[10], 1); assert.strictEqual(JSON.parse(row[9]).c, 'C-UD', '새 메시지 위치를 적는다');
  // 2) 슬랙에 남은 T 의 옛 단추를 눌러도 다시 처리하지 않는다(같은 열쇠)
  const nPosts = posts.length;
  await click('leave_approve', leave, { c: 'DT', t: '1' }, 'UT');
  assert.strictEqual(posts.length, nPosts + 1, '같은 단계는 한 번만'); assert(/이미 처리된/.test(posts[nPosts].text), '눌렀던 사람에게 이미 처리됐다고 알림'); assert.strictEqual(pend()[0][5], 'D');
  // 3) D 가 슬랙에서 최종 승인 → 결재문서 승인·캘린더·결재대기 지움
  await click('leave_approve', JSON.parse(toD.blocks[1].elements[0].value), { c: 'C-UD', t: '102' }, 'UD');
  assert.strictEqual(docRows().length, 1); assert.strictEqual(docRows()[0][11], '승인'); assert.strictEqual(docRows()[0][10], '팀장 > 국장');
  assert.strictEqual(events.length, 1, '캘린더 등록'); assert.strictEqual(pend().length, 0, '결재대기에서 지움');
  assert(posts.some((m) => m.channel === 'US' && /승인/.test(m.text)), '신청자에게 알림');
  assert.strictEqual((await app({ key: keyOf(leave), step: 1, act: 'approve', approverEmpId: 'D' })).status, 409, '끝난 신청은 앱에서 거절');
  // 4) 같은 내용으로 다시 신청(rid 다름)은 새로 처리된다
  const again = { ...leave, rid: 'r2' };
  seed(again, 'T', null);
  r = await app({ key: keyOf(again), step: 0, act: 'reject', reason: '날짜 <!here> 조정', approverEmpId: 'T' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json)); assert.strictEqual(docRows()[1][11], '반려'); assert.strictEqual(docRows()[1][13], '날짜 &lt;!here&gt; 조정', '사유의 < > 는 바꿔 넣는다');
  assert.strictEqual(pend().length, 0);
  // 5) 시간외 1단계 앱 반려 → 결재문서 반려 + 신청자 알림
  const ot = { docType: '시간외', date: '2026-12-11', startTime: '18:00', endTime: '20:00', reason: '행사', applicantId: 'S', applicantName: '사원', team: 'A팀', rank: '사원',
    applicantSlackId: 'US', line: [{ id: 'T', name: '팀장', email: 't@t.org' }, { id: 'D', name: '국장', email: 'd@t.org' }], step: 0, delegations: [], rid: 'r3' };
  seed(ot, 'T', { c: 'DT', t: '9' });
  r = await app({ key: keyOf(ot), step: 0, act: 'reject', reason: '불필요', approverEmpId: 'T' });
  assert.strictEqual(r.status, 200); assert.strictEqual(docRows()[2][6], '시간외'); assert.strictEqual(docRows()[2][11], '반려');
  assert(posts.some((m) => m.channel === 'US' && /시간외 신청이 \*반려\*/.test(m.text)));
  // 6) 시간외 앱 승인(1단계) → D 에게, 결재대기 step 1. 슬랙에서 D 가 반려
  const ot2 = { ...ot, date: '2026-12-12', rid: 'r4' };
  seed(ot2, 'T', null);
  assert.strictEqual((await app({ key: keyOf(ot2), step: 0, act: 'approve', approverEmpId: 'T' })).status, 200);
  row = pend()[0]; assert.strictEqual(row[5], 'D'); assert.strictEqual(row[10], 1);
  const p2 = JSON.parse(row[8]); assert.deepStrictEqual(p2.approvedChain, ['팀장']);
  await H.view.ot_reject_submit({ ack: async () => {}, client, body: { user: { id: 'UD' } }, view: { private_metadata: JSON.stringify({ payload: JSON.stringify(p2), channel: 'C-UD', ts: '1' }), state: { values: { reject_reason: { val: { value: '중복' } } } } } });
  assert.strictEqual(docRows()[3][11], '반려'); assert.strictEqual(docRows()[3][14], '2단계에서 반려'); assert.strictEqual(pend().length, 0);
  console.log('승인·반려 본체(슬랙·앱) 시험 통과');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
