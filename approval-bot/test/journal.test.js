// node test/journal.test.js — 일지·연수 결재 슬랙 연동(journal.js) 시험. 슬랙·구글 시트는 흉내(테스트 서버)로 대신한다.
const { registerJournal, buildCtx, noun, requestMessage } = require('../journal');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)} / 실제 ${JSON.stringify(a)}`);

const EMPS = [
  { id: 'E01', name: '박원장', email: 'won@t.org' }, { id: 'E02', name: '김국장', email: 'gook@t.org' },
  { id: 'E03', name: '이팀장', email: 'lead1@t.org' }, { id: 'E05', name: '강팀원', email: 'm1@t.org' },
];
const SLACK = { 'won@t.org': 'UWON', 'gook@t.org': 'UGOOK', 'lead1@t.org': 'ULEAD', 'm1@t.org': 'UM1' };
const newJ = () => ({ state: '진행', cap: '원장', cursor: 1, updatedAt: '',
  line: [{ step: 0, empId: 'E05', name: '강팀원', act: '작성', at: '', opinion: '' }, { step: 1, empId: 'E03', name: '이팀장', 직급코드: '팀장', act: '대기', at: '', opinion: '' },
    { step: 2, empId: 'E02', name: '김국장', 직급코드: '국장', act: '대기', at: '', opinion: '' }] });

function setup({ j, noSlackFor, withTs } = {}) {
  const handlers = { actions: {}, views: {}, routes: {} };
  const sent = [], updated = [], opened = [], writes = [];
  const state = { j: j || newJ() };
  const app = { client: { chat: { postMessage: async (m) => { sent.push(m); return withTs ? { ok: true, channel: 'D-' + m.channel, ts: 'TS-' + sent.length } : {}; }, update: async (m) => { updated.push(m); } } },
    action: (id, fn) => { handlers.actions[id] = fn; }, view: (id, fn) => { handlers.views[id] = fn; } };
  const receiver = { router: { post: (p, fn) => { handlers.routes[p] = fn; } } };
  const done = new Set();
  registerJournal({
    app, receiver, getEmployees: async () => EMPS,
    findSlackUserByEmail: async (c, email) => (noSlackFor && noSlackFor === email) ? null : (SLACK[email] || null),
    readJsonBody: async (req) => req.body, secret: 'sec',
    readJson: async (sid, sh, kc, kv) => (kv === 'MISSING' ? null : { rowNumber: 7, header: ['x'], j: JSON.parse(JSON.stringify(state.j)) }),
    writeJson: async (sid, sh, row, header, jc, sc, j) => { state.j = JSON.parse(JSON.stringify(j)); writes.push(j); },
    nowStr: () => '2026-10-19 10:00:00', alreadyProcessed: (k) => { if (done.has(k)) return true; done.add(k); return false; },
  });
  const client = { chat: { postMessage: async (m) => { sent.push(m); return withTs ? { ok: true, channel: 'D-' + m.channel, ts: 'TS-' + sent.length } : undefined; }, update: async (m) => { updated.push(m); } }, views: { open: async (v) => { opened.push(v); } } };
  const submit = async (body, secret = 'sec') => {
    let status = 0, json = null;
    const res = { status(c) { status = c; return this; }, json(o) { json = o; return this; } };
    await handlers.routes['/external/journal-submit']({ body, get: (h) => (h === 'X-Journal-Secret' ? secret : '') }, res);
    return { status, json };
  };
  const resolve = async (body, secret = 'sec') => {
    let status = 0, json = null;
    const res = { status(c) { status = c; return this; }, json(o) { json = o; return this; } };
    await handlers.routes['/external/journal-resolve']({ body, get: (h) => (h === 'X-Journal-Secret' ? secret : '') }, res);
    return { status, json };
  };
  return { handlers, sent, updated, opened, writes, state, client, submit, resolve };
}
const BODY = { sheetId: 'S1', sheetName: '연수신청서', keyCol: '신청ID', keyVal: 'TN-1', jsonCol: '결재JSON', statusCol: '결재상태',
  docLabel: '연수 신청서 · 강팀원 · 수퍼비전 과정', url: 'https://script.google.com/x?doc=trn&id=TN-1', inboxUrl: 'https://script.google.com/x' };
const click = (t, ctx, extra) => ({ body: Object.assign({ user: { id: 'ULEAD' }, channel: { id: 'C1' }, message: { ts: 'T1' }, trigger_id: 'TR', actions: [{ value: JSON.stringify(ctx) }] }, extra || {}) });

(async () => {
  // ── 순수 함수 ──
  const c0 = buildCtx(BODY);
  eq([c0.jsonCol, c0.statusCol, c0.keyVal], ['결재JSON', '결재상태', 'TN-1'], 'ctx 기본값');
  ok(!('title' in c0) && !('summary' in c0) && !('op' in c0), '제목·요약·의견 없으면 ctx 에 안 실림(예전 서비스기록 상신과 같은 모양)');
  const c1 = buildCtx(Object.assign({}, BODY, { title: '연수 신청서 결재 요청', summary: '연수명: A\n일시: B', opinion: true }));
  eq([c1.title, c1.summary, c1.op], ['연수 신청서 결재 요청', '연수명: A\n일시: B', 1], '제목·요약·의견 ctx');
  eq(buildCtx(Object.assign({}, BODY, { summary: 'x'.repeat(5000) })).summary.length <= 600, true, '요약 600자 제한');
  const long = buildCtx(Object.assign({}, BODY, { docLabel: 'L'.repeat(1500), summary: 'y'.repeat(600), title: 'T' }));
  ok(JSON.stringify(long).length <= 1900 || !long.summary, '버튼 value 한도를 넘으면 요약부터 뺌');
  ok(buildCtx(Object.assign({}, BODY, { url: 'javascript:alert(1)' })).url === '', 'https 아닌 링크는 버리기');
  eq(noun({}), '일지 결재', '제목 없으면 "일지 결재"'); eq(noun({ title: '연수 신청서 결재 요청' }), '연수 신청서 결재', '제목에서 "요청" 뗌');
  const m0 = requestMessage(c0, '강팀원');
  eq(m0.text, '일지 결재 요청', '예전 서비스기록 알림 제목 그대로');
  eq(m0.blocks[0].text.text, '*일지 결재 요청*\n• 문서: 연수 신청서 · 강팀원 · 수퍼비전 과정\n• 작성자: 강팀원\n\n결재를 요청합니다. 문서를 확인한 뒤 승인·반려해 주세요.', '요약 없는 메시지는 예전 문구와 같음');
  eq(m0.blocks[1].elements.map((e) => e.action_id || e.text.text), ['journal_approve', 'journal_reject', '📄 문서 바로 열기', '📥 결재함 열기'], '버튼 4개');
  const m1 = requestMessage(c1, '강팀원');
  ok(m1.blocks[0].text.text.indexOf('>연수명: A\n>일시: B') > 0 && m1.blocks[0].text.text.indexOf('*연수 신청서 결재 요청*') === 0, '요약은 인용으로');
  ok(requestMessage(buildCtx(Object.assign({}, BODY, { summary: '<script> & <@U1>' })), 'x').blocks[0].text.text.indexOf('&lt;script&gt; &amp; &lt;@U1&gt;') > 0, '요약의 <,>,& 이스케이프(멘션 주입 방지)');

  // ── 상신 라우트 ──
  let t = setup();
  eq((await t.submit(BODY, 'bad')).status, 401, '비밀값이 틀리면 401');
  eq((await t.submit({ sheetId: 'S1' })).status, 400, '필수 값 없으면 400');
  eq((await t.submit(Object.assign({}, BODY, { keyVal: 'MISSING' }))).status, 404, '문서가 없으면 404');
  const rDone = setup({ j: Object.assign(newJ(), { state: '완료' }) });
  ok((await rDone.submit(BODY)).json.skipped, '이미 끝난 결재는 알림 안 보냄');
  const r1 = await t.submit(Object.assign({}, BODY, { title: '연수 신청서 결재 요청', summary: '연수명: 수퍼비전 과정' }));
  ok(r1.status === 200 && t.sent.length === 1 && t.sent[0].channel === 'ULEAD', '첫 결재자(팀장)에게 슬랙 DM');
  ok(t.sent[0].blocks[0].text.text.indexOf('연수명: 수퍼비전 과정') > 0 && t.sent[0].text === '연수 신청서 결재 요청', 'DM 에 제목·요약');
  const noSlack = setup({ noSlackFor: 'lead1@t.org' });
  await noSlack.submit(BODY);
  ok(noSlack.sent.length === 1 && noSlack.sent[0].channel === 'UM1' && /슬랙 계정을 찾을 수 없어/.test(noSlack.sent[0].text), '결재자 슬랙 계정이 없으면 작성자에게만 알림');

  // ── 승인(의견 없음) → 다음 결재자 → 완료 ──
  t = setup();
  const ctx = buildCtx(Object.assign({}, BODY, { title: '연수 신청서 결재 요청', summary: '요약' }));
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctx)));
  eq(t.writes.length, 1, '시트에 한 번 기록'); eq([t.state.j.line[1].act, t.state.j.cursor, t.state.j.state], ['승인', 2, '진행'], '팀장 승인 → 국장 차례');
  eq(t.sent.map((m) => m.channel), ['UGOOK'], '다음 결재자(국장)에게 요청');
  ok(t.sent[0].blocks[0].text.text.indexOf('요약') > 0 && t.sent[0].blocks[0].text.text.indexOf('연수 신청서 결재 요청') > 0, '다음 단계에도 제목·요약이 이어짐');
  ok(t.updated.some((u) => u.text === '승인됨' && u.blocks[0].text.text.indexOf('*연수 신청서 결재*') === 0), '처리 결과 메시지에 문서 종류');
  // 같은 메시지를 또 누르면 무시
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctx)));
  eq(t.writes.length, 1, '같은 버튼 두 번 눌러도 한 번만 처리');
  // 국장 승인 → 완료 → 작성자에게 알림
  t.sent.length = 0;
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctx, { user: { id: 'UGOOK' }, message: { ts: 'T2' } })));
  eq([t.state.j.state, t.state.j.cursor], ['완료', 3], '마지막 결재자 승인 → 결재완료');
  ok(t.sent.length === 1 && t.sent[0].channel === 'UM1' && /연수 신청서 결재가 \*완료\*/.test(t.sent[0].text), '작성자에게 완료 알림');

  // ── 본인 차례가 아닌 사람 ──
  t = setup();
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctx, { user: { id: 'UGOOK' } })));
  ok(t.writes.length === 0 && t.sent.some((m) => m.text === '본인의 결재 건이 아닙니다.'), '차례가 아닌 사람은 승인 불가');

  // ── 의견을 남기는 문서(연수 보고서): 승인 → 의견 창 → 의견과 함께 승인 ──
  t = setup();
  const ctxOp = buildCtx(Object.assign({}, BODY, { sheetName: '연수보고서', keyCol: '보고ID', keyVal: 'TR-1', title: '연수 보고서 결재 요청', opinion: true }));
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctxOp)));
  ok(t.opened.length === 1 && t.opened[0].view.callback_id === 'journal_approve_submit' && t.writes.length === 0, '[승인]을 누르면 의견 창이 열리고 아직 승인되지 않음');
  ok(t.opened[0].view.blocks[1].optional === true, '의견은 비워 둘 수 있음');
  const meta = t.opened[0].view.private_metadata;
  await t.handlers.views.journal_approve_submit({ ack: async () => {}, client: t.client, body: { user: { id: 'ULEAD' } },
    view: { private_metadata: meta, state: { values: { approve_opinion: { val: { value: '현장에 꼭 적용해 보세요.' } } } } } });
  eq(t.state.j.line[1].opinion, '현장에 꼭 적용해 보세요.', '의견이 결재선에 저장됨(수퍼바이저 의견)');
  eq(t.state.j.line[1].act, '승인', '승인 처리됨');
  ok(t.updated.some((u) => u.blocks[0].text.text.indexOf('의견: 현장에 꼭 적용해 보세요.') > 0), '결과 메시지에 의견');
  // 의견 비우고 승인
  t = setup();
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctxOp)));
  await t.handlers.views.journal_approve_submit({ ack: async () => {}, client: t.client, body: { user: { id: 'ULEAD' } },
    view: { private_metadata: t.opened[0].view.private_metadata, state: { values: { approve_opinion: { val: { value: null } } } } } });
  eq([t.state.j.line[1].act, t.state.j.line[1].opinion], ['승인', ''], '의견 없이도 승인 가능');

  // ── 반려 ──
  t = setup();
  await t.handlers.actions.journal_reject(Object.assign({ ack: async () => {}, client: t.client }, click(1, ctx)));
  ok(t.opened.length === 1 && t.opened[0].view.callback_id === 'journal_reject_submit', '[반려]는 사유 창');
  await t.handlers.views.journal_reject_submit({ ack: async () => {}, client: t.client, body: { user: { id: 'ULEAD' } },
    view: { private_metadata: t.opened[0].view.private_metadata, state: { values: { reject_reason: { val: { value: '일정이 겹칩니다.' } } } } } });
  eq([t.state.j.state, t.state.j.line[1].act, t.state.j.line[1].opinion], ['반려', '반려', '일정이 겹칩니다.'], '반려 상태와 사유 저장');
  ok(t.sent.some((m) => m.channel === 'UM1' && /연수 신청서 결재가 \*반려\*/.test(m.text) && m.text.indexOf('일정이 겹칩니다.') > 0), '작성자에게 반려 알림(사유 포함)');

  // 예전 서비스기록 상신(제목 없음)의 처리 문구는 그대로
  t = setup();
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, buildCtx(BODY))));
  ok(t.updated.some((u) => u.blocks[0].text.text.indexOf('*일지 결재*') === 0), '제목 없는 상신은 "일지 결재" 문구 유지');

  // ── 앱에서 결재했을 때 슬랙 메시지 정리(2026-11-02) ──
  t = setup({ withTs: true });
  await t.submit(BODY);
  eq([t.state.j.line[1].slack], [{ c: 'D-ULEAD', t: 'TS-1' }], '보낸 슬랙 메시지의 위치가 결재 단계에 기록됨');
  eq(t.writes.length, 1, '위치 기록은 JSON 칸 한 번만 쓴다');
  eq((await t.resolve(Object.assign({}, BODY, { step: 1, result: '승인', by: '이팀장' }), 'bad')).status, 401, 'resolve: 비밀값 틀리면 401');
  eq((await t.resolve({ sheetId: 'S1' })).status, 400, 'resolve: 필수 값 없으면 400');
  eq((await t.resolve(Object.assign({}, BODY, { step: 1, result: '엉뚱' }))).status, 400, 'resolve: 결과 값 검사');
  const rr = await t.resolve(Object.assign({}, BODY, { step: 1, result: '승인', by: '이팀장', opinion: '좋습니다' }));
  eq(rr.status, 200, 'resolve 성공');
  ok(t.updated.length === 1 && t.updated[0].channel === 'D-ULEAD' && t.updated[0].ts === 'TS-1', '기록해 둔 메시지를 바꾼다');
  ok(/승인.*앱에서 처리됨.*이팀장/.test(t.updated[0].blocks[0].text.text) && t.updated[0].blocks.length === 1, '버튼 없는 결과 문구');
  const r2 = await t.resolve(Object.assign({}, BODY, { step: 1, result: '반려', by: '이팀장', opinion: '보완 필요' }));
  ok(/반려/.test(t.updated[1].blocks[0].text.text) && /사유: 보완 필요/.test(t.updated[1].blocks[0].text.text), '반려 문구(사유)');
  await t.resolve(Object.assign({}, BODY, { step: 1, result: '회수' }));
  ok(/상신을 취소/.test(t.updated[2].blocks[0].text.text), '회수 문구');
  const r3 = await t.resolve(Object.assign({}, BODY, { step: 2, result: '승인' }));
  eq([r3.status, r3.json.skipped, t.updated.length], [200, true, 3], '위치 기록이 없는 단계는 조용히 건너뜀');
  // 슬랙 버튼으로 승인해 다음 단계로 넘어갈 때도 다음 메시지 위치를 기록
  t = setup({ withTs: true });
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, buildCtx(BODY))));
  ok(t.state.j.line[2].slack && t.state.j.line[2].slack.t, '슬랙에서 승인해 넘어간 다음 결재자 메시지 위치도 기록');

  // ── 회수·반려로 닫힌 문서는 슬랙 단추로 승인·반려할 수 없다(2026-12-10) ──
  t = setup({ j: Object.assign(newJ(), { state: '반려', withdrawn: true }) });
  await t.handlers.actions.journal_approve(Object.assign({ ack: async () => {}, client: t.client }, click(1, buildCtx(BODY))));
  eq([t.writes.length, t.state.j.state, t.state.j.line[1].act], [0, '반려', '대기'], '회수된 문서는 승인 단추가 먹지 않음(시트 그대로)');
  ok(t.updated.some((u) => u.text === '이미 처리됨'), '회수된 문서에 승인 → 이미 처리됨');
  t = setup({ j: Object.assign(newJ(), { state: '반려', withdrawn: true }) });
  await t.handlers.actions.journal_reject(Object.assign({ ack: async () => {}, client: t.client }, click(1, buildCtx(BODY))));
  await t.handlers.views.journal_reject_submit({ ack: async () => {}, client: t.client, body: { user: { id: 'ULEAD' } },
    view: { private_metadata: t.opened[0].view.private_metadata, state: { values: { reject_reason: { val: { value: '또 반려' } } } } } });
  eq([t.writes.length, t.state.j.line[1].act], [0, '대기'], '회수된 문서는 반려 처리도 시트를 바꾸지 않음');
  ok(t.updated.some((u) => u.text === '이미 처리됨'), '회수된 문서에 반려 → 이미 처리됨');

  console.log('pass', pass, 'fail', fail);
  process.exit(fail ? 1 : 0);
})();
