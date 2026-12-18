// node test/rank.test.js — 직급 방식 결재선을 index.js 로 끝까지 돌려 본다(슬랙·구글 시트·캘린더는 테스트 서버·테스트 시트).
//   고르기 칸이 붙는지 · 안 고르면/후보 밖이면 접수 안 함 · 고르면 그 사람에게 · picks 가 다음 단계·결재문서까지 이어지는지 · 처리로그 탭 자동 생성.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), Module = require('module');
const { keyOf } = require('../pending');

// ── 테스트 시트: { 시트이름: 2차원 배열(1행 = 머리글) } ──
const person = ([id, name, team, rank, email]) => { const r = Array(25).fill(''); r[0] = id; r[1] = name; r[8] = team; r[9] = rank; r[11] = email; r[23] = 'Y'; return r; };
const S = {
  직원명부: [['ID'], ...[['S', '사원', 'A팀', '사원', 's@t.org'], ['T', '팀장', 'A팀', '팀장', 't@t.org'], ['T2', '팀장2', 'A팀', '팀장', 'u@t.org'], ['D', '국장', '', '국장', 'd@t.org']].map(person)],
  조직설정: [['구분', '이름', '직원ID'], ['직급', '국장', ''], ['직급', '팀장', ''], ['직급', '사원', ''], ['체계', '결재시작', '팀장'], ['문서결재', '외근', '단계:팀장|국장']],
  결재문서: [['문서ID']], 외근대장: [['h']], 근태기록: [['h']], 시간외근로: [['ID']],          // 처리로그 탭은 일부러 없음(봇이 만들어야 함)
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
const opens = [], viewUpdates = [], posts = [], updates = [], H = { action: {}, view: {}, post: {}, command: {} }; let ts = 100;
const client = {
  chat: { postMessage: async (m) => { posts.push(m); return { ok: true, channel: 'C-' + m.channel, ts: String(++ts) }; }, update: async (m) => { updates.push(m); } },
  users: { lookupByEmail: async ({ email }) => ({ user: { id: 'U' + email[0].toUpperCase() } }), info: async ({ user }) => ({ user: { profile: { email: user.slice(1).toLowerCase() + '@t.org' } } }) },
  views: { open: async (x) => { opens.push(x); return { view: { id: 'V1', hash: 'h1', ...x.view } }; }, update: async (x) => { viewUpdates.push(x); } },
};
function App() { this.client = client; }
App.prototype.action = function (id, fn) { if (typeof id === 'string') H.action[id] = fn; };
App.prototype.view = function (id, fn) { if (typeof id === 'string') H.view[id] = fn; };
App.prototype.command = function (id, fn) { H.command[id] = fn; }; App.prototype.start = async function () {};
function ExpressReceiver() { this.router = { get() {}, post: (p, fn) => { H.post[p] = fn; } }; }

const keyFile = path.join(os.tmpdir(), 'decide-test-key.json');
fs.writeFileSync(keyFile, JSON.stringify({ client_email: 'x@x', private_key: 'k' }));
process.env.KEY_FILE = keyFile; process.env.SUNRISING_DECIDE_SECRET = 'dsec'; process.env.PORT = '0';
process.env.SPREADSHEET_ID = 'TEST_SS'; process.env.ADMIN_SLACK_ID = 'UADMIN';
const load = Module._load;
Module._load = function (req, ...rest) { if (req === '@slack/bolt') return { App, ExpressReceiver }; if (req === 'googleapis') return googleMock; return load.call(this, req, ...rest); };
const log = console.log; console.log = () => {};
require('../index');
console.log = log;

const pend = () => (S['결재대기'] || []).slice(1).filter((r) => r[0]);
const docRows = () => S['결재문서'].slice(1);
const sel = (v) => ({ val: { selected_option: { value: v } } });
const fieldView = (extra) => ({ state: { values: {
  field_date: { val: { selected_date: '2026-12-21' } }, field_start: { val: { selected_time: '10:00' } }, field_end: { val: { selected_time: '12:00' } },
  field_place: { val: { value: '시청' } }, field_work: { val: { value: '협의' } }, field_companion: { val: { value: '' } }, field_file: { val: { files: [] } }, ...extra } } });
const acks = [], lastAck = () => acks[acks.length - 1];
const submit = (extra, user = 'US', blocks = []) => H.view.field_submit({ ack: async (x) => { acks.push(x); }, client, body: { user: { id: user } },
  view: { ...fieldView(extra), blocks, callback_id: 'field_submit', title: { type: 'plain_text', text: '외근 신청' }, submit: { type: 'plain_text', text: '신청' }, close: { type: 'plain_text', text: '취소' }, private_metadata: '' } });
const click = (id, value, loc, user) => H.action[id]({ ack: async () => {}, client, body: { actions: [{ value: JSON.stringify(value) }], channel: { id: loc.c }, message: { ts: loc.t }, user: { id: user } } });

(async () => {
  await new Promise((r) => setTimeout(r, 50));          // 조직설정 기억이 채워질 때까지
  // 1) 창을 열면 '팀장 결재자' 칸이 붙는다(같은 팀에 팀장이 둘, 외근은 팀장|국장 두 단계)
  await H.command['/외근신청']({ ack: async () => {}, client, body: { trigger_id: 'tr', user_id: 'US' } });
  assert.strictEqual(opens.length, 1); assert.strictEqual(viewUpdates.length, 1, '고르기 칸을 붙이는 views.update');
  const blk = viewUpdates[0].view.blocks.find((b) => b.block_id === 'pick_팀장');
  assert(blk && blk.element.type === 'static_select', '팀장 결재자 칸'); assert.deepStrictEqual(blk.element.options.map((o) => o.value), ['T', 'T2']);
  assert(!viewUpdates[0].view.blocks.some((b) => b.block_id === 'pick_국장'), '한 명뿐인 국장은 고르지 않음');
  const before = viewUpdates.length; await H.command['/외근신청']({ ack: async () => {}, client, body: { trigger_id: 'tr', user_id: 'UT' } });
  assert.strictEqual(viewUpdates.length, before, '고를 직급이 없으면 칸을 붙이지 않음');

  // 2) 칸이 아직 안 붙은 창에서 제출(안 고름) → 창을 닫지 않고, 입력값을 살려 고르기 칸을 넣은 화면으로 다시 그린다
  const plain = opens[0].view.blocks, withPick = viewUpdates[0].view.blocks;
  await submit({}, 'US', plain);
  let a = lastAck(); assert.strictEqual(a.response_action, 'update'); assert(a.view.blocks.some((x) => x.block_id === 'pick_팀장'), '칸이 들어감');
  assert.strictEqual(a.view.blocks.find((x) => x.block_id === 'field_place').element.initial_value, '시청', '입력값 보존');
  assert.strictEqual(a.view.blocks.find((x) => x.block_id === 'field_date').element.initial_date, '2026-12-21'); assert.strictEqual(a.view.callback_id, 'field_submit');
  assert.strictEqual(pend().length, 0, '결재대기 없음'); assert(!posts.some((m) => m.channel === 'US'), '창 안에서 알렸으니 DM 없음');
  // 3) 칸이 있는데 비었거나 후보 밖(국장)이면 칸 아래 오류
  await submit({}, 'US', withPick); a = lastAck(); assert.strictEqual(a.response_action, 'errors'); assert(/골라/.test(a.errors['pick_팀장']));
  await submit({ 'pick_팀장': sel('D') }, 'US', withPick); a = lastAck(); assert.strictEqual(a.response_action, 'errors'); assert(/후보에 없는/.test(a.errors['pick_팀장']));
  assert.strictEqual(pend().length, 0); assert(!posts.some((m) => m.blocks), '결재 요청 안 감'); assert(!posts.some((m) => m.channel === 'US'));
  // 4) 고르면 그 사람(T2)에게 요청, picks 가 원본에 남는다(여분 칸은 무시)
  await submit({ 'pick_팀장': sel('T2'), 'pick_없는직급': sel('X'), field_place: { val: { value: '=HYPERLINK("x")' } } }, 'US', withPick);          // 장소는 = 로 시작(수식 막기 시험) assert.strictEqual(lastAck(), undefined, '문제 없으면 그냥 ack');
  const toT2 = posts.find((m) => m.channel === 'UU' && m.blocks);
  assert(toT2, '고른 팀장에게 결재 요청'); assert(!posts.some((m) => m.channel === 'UT' && m.blocks), '고르지 않은 팀장에게는 안 감');
  let row = pend()[0]; assert.strictEqual(row[5], 'T2'); const p0 = JSON.parse(row[8]); assert.deepStrictEqual(p0.picks, { 팀장: 'T2' });
  // 5) T2 승인 → 국장에게(다음 단계에도 picks 가 이어진다)
  const val = JSON.parse(toT2.blocks[1].elements[0].value); assert.deepStrictEqual(val.picks, { 팀장: 'T2' });
  await click('field_approve', val, { c: 'C-UU', t: '101' }, 'UU');
  const toD = posts.find((m) => m.channel === 'UD' && m.blocks); assert(toD, '국장에게 넘어감');
  row = pend()[0]; assert.strictEqual(row[5], 'D'); assert.deepStrictEqual(JSON.parse(row[8]).picks, { 팀장: 'T2' });
  // 6) 국장 승인 → 결재문서 상세JSON 에 picks, 처리로그 탭이 자동으로 만들어졌다
  await click('field_approve', JSON.parse(toD.blocks[1].elements[0].value), { c: 'C-UD', t: '102' }, 'UD');
  assert.strictEqual(docRows().length, 1, JSON.stringify(docRows())); assert.strictEqual(docRows()[0][11], '승인');
  assert.deepStrictEqual(JSON.parse(docRows()[0][15]).picks, { 팀장: 'T2' }, '상세JSON 에 picks'); assert.strictEqual(pend().length, 0);
  const fr = S['외근대장'][S['외근대장'].length - 1]; assert.strictEqual(fr[5], '\'=HYPERLINK("x")', '직원 글은 수식이 아니라 글로 저장'); assert.strictEqual(fr[3], '10:00', '시간은 그대로');
  assert.deepStrictEqual(S['처리로그'][0], ['키', '처리시각'], '처리로그 머리글'); assert(S['처리로그'].length >= 3, '처리 기록이 쌓임');
  // 7) 고를 것이 없는 신청자(팀장 T2: 위는 국장 한 명)는 바로 접수, picks 칸 없음
  S['조직설정'].pop();          // 문서결재 줄을 빼 외근은 기본(한 단계)으로
  await submit({}, 'UU');
  const toD2 = posts.filter((m) => m.channel === 'UD' && m.blocks);
  assert.strictEqual(toD2.length, 2, '고를 것 없는 신청은 바로 접수'); assert.strictEqual(JSON.parse(pend()[0][8]).picks, undefined, '고른 것이 없으면 picks 칸 없음');
  // 8) 설정 오류(결재 시작 직급이 목록에 없음)는 고르기 오류와 다른 문구 — 관리자에게 알리게 한다
  S['조직설정'].find((r) => r[1] === '결재시작')[2] = '없는직급';
  await submit({ 'pick_팀장': sel('T2') });
  assert(posts.some((m) => m.channel === 'US' && /관리자에게/.test(m.text) && /조직 설정/.test(m.text)), '설정 오류 문구');
  console.log('직급 방식 슬랙 신청·결재 시험 통과');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
