// node test/volunteer.test.js — 자원봉사자 일지 슬랙 연동(volunteer.js) 시험. 슬랙·구글은 흉내(테스트 서버)로 대신한다.
const { registerVolunteer } = require('../volunteer');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } };

function setup({ fetchImpl, employees } = {}) {
  const handlers = { actions: {}, views: {}, routes: {} };
  const sent = [], updated = [], opened = [];
  const app = {
    client: { chat: { postMessage: async (m) => { sent.push(m); return {}; } } },
    action: (id, fn) => { handlers.actions[id] = fn; },
    view: (id, fn) => { handlers.views[id] = fn; },
  };
  const receiver = { router: { post: (path, fn) => { handlers.routes[path] = fn; } } };
  const emps = employees || [{ id: 'E03', name: '이팀장', email: 'lead1@t.org' }, { id: 'E05', name: '강팀원', email: 'm1@t.org' }];
  registerVolunteer({
    app, receiver, getEmployees: async () => emps,
    findSlackUserByEmail: async (c, email) => ({ 'lead1@t.org': 'USLACK3', 'm1@t.org': 'USLACK5' }[email] || null),
    readJsonBody: async (req) => req.body, secret: 'sec', adminSlackId: 'UADMIN', fetchImpl,
  });
  const client = {
    chat: { postMessage: async (m) => { sent.push(m); }, update: async (m) => { updated.push(m); } },
    views: { open: async (v) => { opened.push(v); } },
    users: { info: async () => ({ user: { real_name: '이팀장(슬랙)', profile: { email: 'lead1@t.org' } } }) },
  };
  const call = async (body, secret = 'sec') => {
    let status = 0, json = null;
    const res = { status(c) { status = c; return this; }, json(o) { json = o; return this; } };
    await handlers.routes['/external/volunteer-journal']({ body, get: (h) => (h === 'X-Journal-Secret' ? secret : '') }, res);
    return { status, json };
  };
  return { handlers, sent, updated, opened, call, client, app };
}

(async () => {
  console.log('● 일지 제출 알림');
  let s = setup();
  let r = await s.call({ 일지ID: 'VJ-1' }, 'wrong');
  ok(r.status === 401, '시크릿이 틀리면 401');
  r = await s.call({});
  ok(r.status === 400, '일지ID 없으면 400');
  r = await s.call({ 일지ID: 'VJ-1', 봉사자명: '김봉사', 활동일자: '2026-10-15', 활동시간: '10:00~13:00', 활동부서: '프로그램팀',
    봉사내용: '배식 <b>도움</b> & 설거지', 봉사소감: '궁금한 점 있어요', 담당직원ID: 'E03',
    callbackUrl: 'https://script.google.com/macros/s/AKfyc/exec', openUrl: 'https://script.google.com/a/macros/org.example/s/X/exec' });
  ok(r.status === 200 && r.json.notified === 'dm', '담당 직원에게 DM: ' + JSON.stringify(r.json));
  let m = s.sent[0];
  ok(m.channel === 'USLACK3', '담당 직원 슬랙ID 로 발송');
  const txt = m.blocks[0].text.text;
  ok(/김봉사/.test(txt) && /2026-10-15/.test(txt) && /프로그램팀/.test(txt), '봉사자·봉사일·부서 표시');
  ok(txt.indexOf('<b>') < 0 && /&lt;b&gt;/.test(txt), '글 속 < > 는 이스케이프(링크·멘션 방지)');
  const btns = m.blocks[1].elements;
  ok(btns.some((b) => b.action_id === 'volunteer_feedback_open'), '[피드백 입력] 버튼');
  ok(btns.some((b) => b.url && /script\.google\.com/.test(b.url)), '[봉사일지 열기] 링크 버튼');
  const val = JSON.parse(btns[0].value);
  ok(val.일지ID === 'VJ-1' && val.callbackUrl && JSON.stringify(val).length < 1500, '버튼 값에 일지ID·콜백 주소(비밀값 없음): ' + btns[0].value.length);
  ok(btns[0].value.indexOf('sec') < 0, '버튼 값에 시크릿이 없음');

  console.log('● 담당 직원 없음/슬랙 계정 없음 → 관리자');
  s = setup();
  r = await s.call({ 일지ID: 'VJ-2', 봉사자명: '이봉사', 활동일자: '2026-10-15', 봉사내용: 'x', callbackUrl: 'https://script.google.com/macros/s/A/exec' });
  ok(r.json.notified === 'fallback' && s.sent[0].channel === 'UADMIN', '담당자가 없으면 관리자에게');
  ok(/지정되지 않았/.test(s.sent[0].blocks[0].text.text), '담당자 미지정 안내');
  s = setup({ employees: [{ id: 'E09', name: '서팀원', email: 'nobody@t.org' }] });
  r = await s.call({ 일지ID: 'VJ-3', 봉사자명: '박봉사', 담당직원ID: 'E09', callbackUrl: 'https://script.google.com/macros/s/A/exec' });
  ok(r.json.notified === 'fallback', '슬랙 계정을 못 찾으면 관리자에게');

  console.log('● 콜백 주소 검증');
  s = setup();
  r = await s.call({ 일지ID: 'VJ-4', 봉사자명: '최봉사', 담당직원ID: 'E03', callbackUrl: 'https://evil.example.com/x' });
  ok(!s.sent[0].blocks[1].elements || !s.sent[0].blocks[1].elements.some((b) => b.action_id === 'volunteer_feedback_open'), '앱스스크립트 주소가 아니면 피드백 버튼을 만들지 않음');

  console.log('● 슬랙에서 피드백 입력');
  const calls = [];
  s = setup({ fetchImpl: async (url, opt) => { calls.push({ url, opt }); return { text: async () => JSON.stringify({ ok: true, 봉사자명: '김봉사', mail: { status: 'sent' } }) }; } });
  const ctx = { 일지ID: 'VJ-1', 봉사자명: '김봉사', 봉사일: '2026-10-15', callbackUrl: 'https://script.google.com/macros/s/AKfyc/exec' };
  await s.handlers.actions.volunteer_feedback_open({ ack: async () => {}, body: { actions: [{ value: JSON.stringify(ctx) }], channel: { id: 'D1' }, message: { ts: '1.2' }, trigger_id: 'T' }, client: s.client });
  ok(s.opened.length === 1 && s.opened[0].view.callback_id === 'volunteer_feedback_submit', '모달 열림');
  const meta = s.opened[0].view.private_metadata;
  await s.handlers.views.volunteer_feedback_submit({ ack: async () => {}, body: { user: { id: 'USLACK3' } },
    view: { private_metadata: meta, state: { values: { fb: { val: { value: '잘 하셨어요. 질문 답변드립니다.' } } } } }, client: s.client });
  ok(calls.length === 1 && calls[0].url === ctx.callbackUrl, '자원봉사자 앱 주소로 저장 요청');
  const sentBody = JSON.parse(calls[0].opt.body);
  ok(sentBody.secret === 'sec' && sentBody.action === 'slackFeedback' && sentBody.일지ID === 'VJ-1' && sentBody.피드백.indexOf('질문') >= 0 && sentBody.작성자명 === '이팀장', '요청 내용(시크릿·일지ID·피드백·작성자 이름)');
ok(sentBody.작성자ID === 'E03', '작성자 직원ID 전달(직원 서명 조회용)');
  ok(calls[0].opt.redirect === 'follow', '앱스스크립트 리다이렉트를 따라감');
  const last = s.updated[s.updated.length - 1];
  ok(/저장했습니다/.test(last.text) && /메일로 발송/.test(last.text), '완료 메시지에 메일 발송 결과 표시');
  ok(s.updated.some((u) => /저장하는 중/.test(u.text)), '처리 중 표시');

  console.log('● 저장 실패');
  s = setup({ fetchImpl: async () => ({ text: async () => JSON.stringify({ ok: false, message: '일지를 찾을 수 없습니다.' }) }) });
  await s.handlers.views.volunteer_feedback_submit({ ack: async () => {}, body: { user: { id: 'USLACK3' } },
    view: { private_metadata: JSON.stringify({ value: JSON.stringify(ctx), channel: 'D1', ts: '1.2' }), state: { values: { fb: { val: { value: '내용' } } } } }, client: s.client });
  ok(s.sent.some((m) => /피드백 저장 오류/.test(m.text) && /찾을 수 없/.test(m.text)), '실패 사유를 DM 으로 알림');

  console.log('● 빈 피드백 / 잘못된 주소');
  s = setup({ fetchImpl: async () => { throw new Error('호출되면 안 됨'); } });
  await s.handlers.views.volunteer_feedback_submit({ ack: async () => {}, body: { user: { id: 'U' } },
    view: { private_metadata: JSON.stringify({ value: JSON.stringify(ctx), channel: 'D1', ts: '1' }), state: { values: { fb: { val: { value: '  ' } } } } }, client: s.client });
  ok(s.sent.some((m) => /비어 있어/.test(m.text)), '빈 피드백은 저장하지 않음');
  await s.handlers.views.volunteer_feedback_submit({ ack: async () => {}, body: { user: { id: 'U' } },
    view: { private_metadata: JSON.stringify({ value: JSON.stringify({ ...ctx, callbackUrl: 'https://evil.example.com' }), channel: 'D1', ts: '1' }), state: { values: { fb: { val: { value: '내용' } } } } }, client: s.client });
  ok(s.sent.some((m) => /주소를 알 수 없어/.test(m.text)), '허용되지 않은 주소로는 보내지 않음');

  console.log('\n통과 ' + pass + ' / 실패 ' + fail);
  process.exit(fail ? 1 : 0);
})();
