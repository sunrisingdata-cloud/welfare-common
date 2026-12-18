// 슬랙에서 묻기(/내휴가, /사업요약) — node test/ask.test.js
const assert = require('assert');
const A = require('../ask');
const { fmtHours } = require('../leaveTypes');

(async () => {
  // 검색어 나누기
  assert.deepStrictEqual(A.parseQuery('바리스타 교육 2025'), { query: '바리스타 교육', year: 2025 });
  assert.deepStrictEqual(A.parseQuery('바리스타 2025년'), { query: '바리스타', year: 2025 });
  assert.deepStrictEqual(A.parseQuery('  자조모임 '), { query: '자조모임', year: null });
  assert.deepStrictEqual(A.parseQuery('2025'), { query: '', year: 2025 });

  const done = JSON.stringify({ state: '완료' }), wip = JSON.stringify({ state: '진행' });
  const head = ['문서ID', '구분', '연도', '사업키', '사업명', '판', '대체됨', '결재JSON', '결재상태', '잘된점', '개선점', '참여자변화사례', '기타', '본문파일JSON', '집행률'];
  const sheet = [head,
    ['P1', '계획서', '2025', 'K1', '바리스타 교육', '1', '', done, '결재완료', '', '', '', '', '[{"id":"f"}]', ''],
    ['E1', '평가서', '2025', 'K1', '바리스타 교육', '1', 'Y', done, '결재완료', '옛 판', '', '', '', '', ''],
    ['E2', '평가서', '2025', 'K1', '바리스타 교육', '2', '', done, '결재완료', '참여율이 높았다. 문의 010-1234-5678', '<!channel> 홍보 부족', '김철수 회원이 취업', '비밀', '', '95%'],
    ['E3', '평가서', '2026', 'K1', '바리스타 교육', '1', '', wip, '결재대기(팀장)', '진행 중 판', '', '', '', '', ''],
    ['P2', '계획서', '2025', 'K2', '바리스타 심화', '1', '', done, '결재완료', '', '', '', '', '', ''],
    ['P3', '계획서', '2025', 'K3', '자조모임', '1', '', '', '', '', '', '', '', '', ''],
  ];
  const rows = A.rowsToObjects(sheet);
  assert.strictEqual(rows.length, 6);
  assert.strictEqual(rows[0]['사업명'], '바리스타 교육');

  // 결재 완료만
  assert.strictEqual(A.isDone(rows[0]), true);
  assert.strictEqual(A.isDone(rows[3]), false);
  assert.strictEqual(A.isDone(rows[5]), false);
  assert.strictEqual(A.findProgram(rows, '자조모임').pick, null, '결재 안 끝난 사업은 못 찾음');
  assert.strictEqual(A.findProgram(rows, '자조모임').matches.length, 0);

  // 한 글자·빈 검색어는 거절
  assert.strictEqual(A.findProgram(rows, '바').pick, null);
  assert.strictEqual(A.findProgram(rows, '바').matches.length, 0);

  // 여러 사업이면 고르게
  const many = A.findProgram(rows, '바리스타');
  assert.strictEqual(many.pick, null);
  assert.deepStrictEqual(many.matches.map((m) => m.사업명).sort(), ['바리스타 교육', '바리스타 심화']);

  // 이름이 똑같으면 그 하나, 연도 없으면 평가서가 있는 최근 해, 대체된 판·결재 중 판은 빼고 최신 판
  const one = A.findProgram(rows, '바리스타 교육');
  assert.ok(one.pick);
  assert.strictEqual(one.pick.연도, 2025, '2026 평가서는 결재 중이라 2025');
  assert.strictEqual(one.pick.평가서['문서ID'], 'E2', '대체된 E1 말고 E2');
  assert.strictEqual(one.pick.계획서['문서ID'], 'P1');
  const y2026 = A.findProgram(rows, '바리스타 교육', 2026);
  assert.strictEqual(y2026.pick, null, '2026은 결재 완료 문서 없음');
  assert.deepStrictEqual(y2026.years, [2025]);

  // 목표 줄: 문서ID로만 묶는다
  const goals = A.rowsToObjects([
    ['문서ID', '행종류', '순번', '세부사업명', '실제횟수', '실인원', '산출실적', '목표', '목표치', '달성여부'],
    ['E2', '세부사업', '1', '실습', '20', '12', '', '', '', ''],
    ['E2', '성과목표', '2', '', '', '', '', '자격 취득', '5명', '달성'],
    ['E2', '', '3', '', '', '', '', '만족도', '80점', '미달성'],
    ['E1', '세부사업', '1', '옛 실습', '1', '1', '', '', '', ''],
    ['E3', '세부사업', '1', '결재중 실습', '9', '9', '', '', '', ''],
  ]);
  const txt = A.summaryInput(one.pick, goals);
  assert.ok(txt.includes('실습') && txt.includes('자격 취득') && txt.includes('만족도'));
  assert.ok(!txt.includes('옛 실습') && !txt.includes('결재중 실습'), '다른 판 줄은 안 들어감');
  assert.ok(!txt.includes('김철수') && !txt.includes('비밀'), '참여자변화사례·기타는 빼기');
  assert.ok(!txt.includes('010-1234-5678') && txt.includes('[삭제]'), '전화번호 지우기');
  assert.ok(!txt.includes('"id"'), '파일 칸은 빼기');

  // AI 없는 요약
  const t = A.templateSummary(one.pick, goals);
  assert.ok(t.startsWith('*바리스타 교육* (2025년)'));
  assert.ok(t.includes('실습: 실제횟수 20 · 실인원 12'));
  assert.ok(t.includes('성과목표 2개 중 달성 1개'), '미달성은 달성으로 세지 않음');
  assert.ok(t.includes('집행률 95%'));
  assert.ok(t.includes('&lt;!channel&gt;') && !t.includes('<!channel>'), '슬랙 특수 표시 막기');
  assert.ok(!t.includes('김철수') && !t.includes('010-1234'));

  // AI 한 번 — 가짜 클라이언트
  let sent = null;
  const fake = { messages: { create: async (req) => { sent = req; return { stop_reason: 'end_turn', content: [{ type: 'text', text: '좋았다 <@U1>' }] }; } } };
  assert.strictEqual(await A.aiSummary(fake, one.pick, goals), '좋았다 &lt;@U1&gt;');
  assert.strictEqual(sent.model, 'claude-haiku-5-5');
  assert.deepStrictEqual(sent.output_config, { effort: 'low' });
  assert.ok(sent.messages[0].content.includes('자격 취득'));
  assert.ok(!('thinking' in sent) && !('temperature' in sent));
  const refuse = { messages: { create: async () => ({ stop_reason: 'refusal', content: [] }) } };
  assert.strictEqual(await A.aiSummary(refuse, one.pick, goals), null);
  const boom = { messages: { create: async () => { throw Object.assign(new Error('x'), { status: 500 }); } } };
  const err = console.error; console.error = () => {};
  assert.strictEqual(await A.aiSummary(boom, one.pick, goals), null, '실패하면 틀 요약으로');
  console.error = err;
  assert.strictEqual(await A.aiSummary(null, one.pick, goals), null);

  // 하루 횟수
  let day = '2026-12-08';
  const take = A.makeQuota({ perUser: 2, total: 3, today: () => day });
  assert.strictEqual(take('a'), null); assert.strictEqual(take('a'), null);
  assert.ok(take('a'), '사람당 한도');
  assert.strictEqual(take('b'), null);
  assert.ok(take('c'), '기관 한도');
  day = '2026-12-09';
  assert.strictEqual(take('a'), null, '다음 날 다시');

  // /내휴가 답
  assert.strictEqual(A.leaveText('홍', {}, fmtHours), '홍님의 잔여가 있는 휴가가 없습니다.');
  const lt = A.leaveText('홍', { 연차휴가: 11, 대체휴무: 3 }, fmtHours);
  assert.ok(lt.includes('• 연차휴가: 1일 3시간') && lt.includes('• 대체휴무: 3시간'));

  console.log('슬랙 묻기 시험 통과');
})().catch((e) => { console.error(e); process.exit(1); });
