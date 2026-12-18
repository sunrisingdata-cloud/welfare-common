// node test/line.test.js — 결재선·부재(위임 → 전결) 규칙(line.js) 시험
const fs = require('fs'), path = require('path'), vm = require('vm');
const L = require('../line');
const D = require('../delegate');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)} / 실제 ${JSON.stringify(a)}`);

const E = [
  { id: 'S', name: '사원', team: '가 팀', rank: '주임' }, { id: 'T', name: '책임', team: '가팀', rank: '과장' }, { id: 'T2', name: '책임2', team: '나팀', rank: '과장' },
  { id: 'D', name: '국', team: '', rank: '국장' }, { id: 'C', name: '원', team: '', rank: '원장' }, { id: 'X', name: '퇴사', team: '', rank: '', active: false },
].map((e) => ({ email: e.id + '@x', ...e }));
const emp = (id) => E.find((e) => e.id === id);

// 조직설정
eq(L.parseOrg([]), null, '빈 시트');
eq(L.parseOrg([['팀', '가팀', ''], ['직급', '과장', '']]), null, '책임자·결재선이 없으면 아직 안 정한 것');
const org = L.parseOrg([['팀', '가팀', 'T'], ['팀', '나팀', 'T2'], ['결재', '', 'D'], ['결재', '', 'C'], ['범위', '외근', 'L:2,3']]);
eq(org, { leaders: { 가팀: 'T', 나팀: 'T2' }, line: ['D', 'C'], levels: { 외근: [2, 3] } }, '읽기');
const ap = (id, doc, o = org) => L.buildLine(o, emp(id), E, doc).approvers;
eq(ap('S', '휴가'), ['T'], '휴가 기본 1단계(팀 이름 띄어쓰기 무시)');
eq(ap('S', '시간외'), ['T', 'D', 'C'], '시간외 전 단계');
eq(ap('S', '외근'), ['D', 'C'], '건너뛰어 고른 단계');
eq(ap('T', '휴가'), ['D'], '책임자 본인은 윗사람');
eq(ap('D', '시간외'), ['C'], '결재선에 있으면 그 뒤');
eq(ap('C', '휴가'), [], '맨 윗사람은 결재자 없음');
// 조직 설정 전에는 결재자가 없다
eq([ap('S', '휴가', null), ap('S', '시간외', null)], [[], []], '설정 전 결재 불가');
// 부재
const row = (id, period, extra = {}, result = '승인', form = '일단위') => ['', '', id, '', '', '', '휴가', '', '', '', '', result, '', '', '', JSON.stringify({ form, period, ...extra })];
const F = (...rows) => L.leaveFacts(rows);
const day = '2026-12-01', line = L.buildLine(org, emp('S'), E, '휴가'), valid = new Set(E.filter((e) => e.active !== false).map((e) => e.id));
const sub = (id, facts, who = 'S', ln = line) => L.substitute(id, ln, facts, day, who, valid);
eq(sub('T', F()), { id: 'T', how: '' }, '부재 아님');
eq(sub('T', F(row('T', '2026-12-01~2026-12-02 (2일)'))), { id: 'D', how: '전결' }, '하루 휴가 → 윗사람');
eq(sub('T', F(row('T', day, {}, '승인', '시간차'))), { id: 'T', how: '' }, '반차·시간차는 부재 아님');
eq(sub('T', F(row('T', day, {}, '취소'))), { id: 'T', how: '' }, '취소된 휴가');
eq(sub('T', F(row('T', day, { delegateTo: 'T2' }))), { id: 'T2', how: '위임' }, '위임이 전결보다 먼저');
eq(sub('T', F(row('T', day, { delegateTo: 'T2' }), row('T2', day))), { id: 'D', how: '전결' }, '결재선 밖 대리자도 휴가면 윗사람(팀장 칸 위)');
eq(sub('T', F(row('T', day, { delegateTo: 'D' }), row('D', day, { delegateTo: 'C' }))), { id: 'C', how: '위임' }, '위임이 이어짐');
eq(sub('T', F(row('T', day, { delegateTo: 'S' }))), { id: 'D', how: '전결' }, '신청자 본인에게는 위임하지 않음');
eq(sub('T', F(row('T', day, { delegateTo: 'X' }))), { id: 'D', how: '전결' }, '퇴사자에게는 위임하지 않음');
eq(sub('C', F(row('C', day))), { id: 'C', how: '' }, '맨 윗사람은 그대로');
eq(sub('C', F(row('C', day, { delegateTo: 'D' }))), { id: 'D', how: '위임' }, '맨 윗사람도 위임은 따름');
eq(L.pickStep(['T', 'D', 'C'], 0, line, F(row('T', day)), day, 'S', valid), { step: 1, id: 'D', how: '전결' }, '뒤 단계 사람이면 그 단계로');
eq(L.pickStep(['T', 'D', 'C'], 0, line, F(row('T', day), row('D', day)), day, 'S', valid), { step: 2, id: 'C', how: '전결' }, '두 명 부재');
eq(L.pickStep(['T'], 0, line, F(row('T', day)), day, 'S', valid), { step: 0, id: 'D', how: '전결' }, '결재선에 없는 윗사람');

// 앱 결재(결재JSON)
const j = () => ({ state: '진행', cursor: 1, line: [{ empId: 'S', name: '사원', act: '작성' }, { empId: 'T', name: '책임', 직급코드: '과장', act: '대기' }, { empId: 'D', name: '국', act: '대기' }] });
eq(L.rerouteJson(j(), line, F(), day, E), null, '바꿀 것 없음');
const a = L.rerouteJson(j(), line, F(row('T', day)), day, E);
eq([a.line.length, a.line[1].empId, a.line[1].원결재자ID, a.line[1].원결재자명], [2, 'D', 'T', '책임'], '뒤 단계로 넘기면 그 단계를 뺌');
const b = L.rerouteJson(j(), line, F(row('T', day, { delegateTo: 'T2' })), day, E);
eq([b.line.length, b.line[1].empId, b.line[1].name, b.line[1].원결재자ID, b.line[1].직급코드], [3, 'T2', '책임2 (대결)', 'T', '과장'], '대리자로 바꿈');
eq(L.rerouteJson(b, line, F(row('T', day, { delegateTo: 'T2' })), day, E), null, '다시 불러도 그대로');

// 위임 대상
eq(D.delegateTargets(emp('T'), E, org).map((t) => t.id), ['D', 'C', 'T2'], '책임자·결재선에서(본인 제외)');
eq(D.delegateTargets(emp('S'), E, org), [], '결재하지 않는 사람');
eq(D.delegateTargets(emp('T'), E, null), [], '조직설정 전에는 위임 대상 없음');

// ───────── 직급 방식 결재선 (2026-12-18) — 인사·회계 test_org_rank.js 와 같은 입력·기대값 ─────────
{
  const R = [['C', '원', '', '원장'], ['D1', '국', '', '국장'], ['T1', '책임1', '가팀', '팀장'], ['T2', '책임2', '나팀', '팀장'], ['T3', '책임3', '나팀', '팀장'], ['T4', '책임4', '다팀', '팀장'],
    ['S', '사원', '가팀', '주임'], ['S2', '사원2', '나팀', '주임'], ['S3', '사원3', '다팀', '주임'], ['S9', '사원9', '', '주임'], ['N', '낯선', '가팀', '기타직']];
  const emps = (off) => R.map(([id, name, team, rank]) => ({ id, name, team, rank, email: id + '@x', active: !(off || []).includes(id) }));
  const RANK = () => [['구분', '이름', '직원ID'], ['팀', '가팀', 'T1'], ['팀', '나팀', ''], ['팀', '다팀', ''],
    ['직급', '원장', ''], ['직급', '국장', ''], ['직급', '팀장', ''], ['직급', '주임', ''], ['직급', '기타직', ''], ['체계', '결재시작', '팀장']];
  const OLD = () => [['구분', '이름', '직원ID'], ['팀', '가팀', 'T1'], ['팀', '나팀', ''], ['팀', '다팀', ''], ['직급', '원장', ''], ['직급', '국장', ''], ['직급', '팀장', ''], ['직급', '주임', ''], ['직급', '기타직', ''], ['결재', '', 'D1'], ['결재', '', 'C']];
  const mk = (rows, off) => ({ org: L.parseOrg(rows), E: emps(off) });
  const bl = (c, id, doc, picks) => L.buildLine(c.org, c.E.find((e) => e.id === id), c.E, doc, picks);
  const ids = (c, id, doc, picks) => bl(c, id, doc, picks).approvers;
  const c0 = mk(RANK());

  eq(c0.org.rank, { ranks: ['원장', '국장', '팀장', '주임', '기타직'], start: '팀장', docs: {} }, '직급 방식 읽기');
  eq(L.parseOrg(OLD()).rank, undefined, '결재시작이 없으면 rank 없음(옛 방식)');
  eq(L.parseOrg(OLD().concat([['체계', '권한체계', '2']])).rank, undefined, '권한체계 줄만 있어도 직급 방식 아님');
  eq(L.parseOrg(OLD()), { leaders: { 가팀: 'T1' }, line: ['D1', 'C'], levels: {} }, '옛 방식 객체는 그대로');
  eq(L.parseOrg([['직급', '원장', ''], ['체계', '결재시작', '원장']]) !== null, true, '팀장·결재선이 없어도 직급 방식이면 org');

  // 1) 같은 팀 — 지정 팀장 먼저. 휴가는 한 단계, 시간외는 위로 전부
  eq(ids(c0, 'S', '휴가'), ['T1'], '휴가: 지정 팀장 한 단계');
  eq(ids(c0, 'S', '시간외'), ['T1', 'D1', 'C'], '시간외: 팀장 → 국장 → 원장');
  eq(ids(c0, 'N', '휴가'), ['T1'], '목록에 없는 직급 작성자는 가장 낮은 직급');
  // 2) 지정 없음·같은 팀 한 명
  eq(ids(c0, 'S3', '시간외'), ['T4', 'D1', 'C'], '팀장 지정 없음·같은 팀 한 명');
  // 3) 여럿이면 고르기
  let r = bl(c0, 'S2', '휴가');
  eq(r.choices.map((n) => [n.rank, n.candidates.map((x) => x.id)]), [['팀장', ['T2', 'T3']]], '같은 팀에 둘 → 후보는 같은 팀 둘');
  eq([r.approvers, /팀장.*골라/.test(r.error)], [[], true], '안 고르면 거절');
  eq(/후보에 없습니다/.test(bl(c0, 'S2', '휴가', { 팀장: 'T1' }).error), true, '후보 밖이면 거절');
  eq([bl(c0, 'S2', '휴가', '엉뚱').error !== '', bl(c0, 'S2', '휴가', { 팀장: '' }).error !== ''], [true, true], '엉뚱한 값·빈 값도 죽지 않고 거절');
  r = bl(c0, 'S2', '시간외', { 팀장: 'T3', 여분: 'X' });
  eq([r.error, r.approvers, r.used], ['', ['T3', 'D1', 'C'], { 팀장: 'T3' }], '고르면 통과·확인된 값만(여분 키 무시)');
  r = bl(c0, 'S9', '휴가');
  eq([r.approvers, r.choices.length], [['D1'], 0], '팀 없음 → 시작 단계는 다른 팀에서 고르지 않고 바로 윗 직급');
  eq(ids(mk(RANK(), ['T4']), 'S3', '휴가'), ['D1'], '팀장 없는 팀 → 다른 팀 팀장 후보 없음');
  eq(ids(mk(RANK().map((x) => (x[0] === '팀' && x[1] === '가팀' ? ['팀', '가팀', 'N'] : x))), 'S', '휴가'), ['T1'], '지정 팀장이 작성자보다 낮은 직급이면 건너뛰고 같은 팀 시작 직급');
  eq(ids(mk(RANK().map((x) => (x[0] === '팀' && x[1] === '가팀' ? ['팀', '가팀', 'X'] : x)).concat([])), 'S', '휴가'), ['T1'], '지정 팀장이 명부에 없어도 같은 팀 시작 직급');
  // 4) 건너뜀 / 막음
  eq(ids(mk(RANK(), ['D1']), 'S', '시간외'), ['T1', 'C'], '국장 없음 → 건너뛰고 원장');
  eq(bl(mk(RANK(), ['T1', 'T2', 'T3', 'T4', 'D1', 'C']), 'S', '휴가').approvers, [], '윗 직급에 아무도 없으면 결재자 0(신청 막음)');
  // 5) 높은 직급 작성자
  eq(ids(c0, 'T1', '시간외'), ['D1', 'C'], '지정 팀장 본인: 국장 → 원장');
  eq(ids(c0, 'T2', '시간외'), ['D1', 'C'], '결재 시작 직급 작성자: 시작 단계 건너뜀');
  eq(ids(c0, 'D1', '휴가'), ['C'], '시작 직급보다 높은 작성자(휴가): 바로 윗 직급');
  // 6) 본인 전결
  eq([L.isTopRank(c0.org, c0.E[0]), L.isTopRank(c0.org, c0.E[1]), L.isTopRank(c0.org, c0.E[6])], [true, false, false], '맨 위 직급만 본인 전결');
  eq(L.isTopRank(mk(OLD()).org, c0.E[0]), false, '옛 방식은 해당 없음');
  // 7) 부재 전결 + picks
  const today = '2026-12-18', T2away = F(row('T2', today));
  const lnPick = bl(c0, 'S2', '시간외', { 팀장: 'T2' }), valid2 = new Set(c0.E.filter((e) => e.active).map((e) => e.id));
  eq(L.pickStep(['T2', 'D1', 'C'], 0, lnPick, T2away, today, 'S2', valid2), { step: 1, id: 'D1', how: '전결' }, '고른 결재자가 부재 → 건너뛰고 국장 차례(전결)');
  eq([lnPick.chain, lnPick.base], [['T2', 'D1', 'C'], 1], 'chain: 시작 직급부터 위로(고른 사람 포함)');
  const lnNo = bl(c0, 'S2', '시간외');
  eq([lnNo.chain, lnNo.base], [['D1', 'C'], 0], 'chain: picks 없으면 그 직급은 건너뜀');
  eq(L.substitute('T2', lnNo, T2away, today, 'S2', valid2), { id: 'D1', how: '전결' }, 'picks 없는 옛 JSON 도 부재 규칙이 죽지 않고 윗사람 전결');
  eq(L.pickStep(['T2', 'D1', 'C'], 0, lnNo, T2away, today, 'S2', valid2), { step: 1, id: 'D1', how: '전결' }, 'picks 없는 옛 JSON: 단계 넘김');
  const jr = { state: '진행', cursor: 1, picks: { 팀장: 'T2' }, line: [{ empId: 'S2', name: '사원2', act: '작성' }, { empId: 'T2', name: '책임2', act: '대기' }, { empId: 'D1', name: '국', act: '대기' }, { empId: 'C', name: '원', act: '대기' }] };
  const rr = L.rerouteJson(jr, bl(c0, 'S2', '출근부 확정', jr.picks), T2away, today, c0.E);
  eq([rr.line.map((x) => x.empId), rr.line[1].원결재자ID], [['S2', 'D1', 'C'], 'T2'], '출근부 확정: j.picks 로 만든 줄에서 부재 전결');
  // 8) 문서결재 까지·단계
  const withDoc = (extra) => mk(RANK().concat(extra));
  eq(ids(withDoc([['문서결재', '시간외', '까지:국장']]), 'S', '시간외'), ['T1', 'D1'], '시간외 까지:국장');
  eq(ids(withDoc([['문서결재', '휴가', '까지:원장']]), 'S', '휴가'), ['T1', 'D1', 'C'], '휴가 까지:원장(기본 한 단계를 넘김)');
  eq(ids(withDoc([['문서결재', '시간외', '단계:원장']]), 'S', '시간외'), ['C'], '시간외 단계:원장');
  eq(ids(withDoc([['문서결재', '시간외', '단계:국장|원장']]), 'S', '시간외'), ['D1', 'C'], '시간외 단계:국장|원장');
  eq(ids(mk(RANK().concat([['문서결재', '시간외', '단계:국장']]), ['D1']), 'S', '시간외'), ['T1'], '고른 직급에 사람이 없으면 바로 윗 직급 한 곳');
  eq(ids(withDoc([['문서결재', '시간외', '이상한값']]), 'S', '시간외'), ['T1', 'D1', 'C'], '형식이 틀린 값은 기본');
  eq(ids(withDoc([['문서결재', '시간외', '까지:없는직급']]), 'S', '시간외'), ['T1', 'D1', 'C'], '목록에 없는 직급을 가리키면 기본');
  eq(ids(mk(RANK().concat([['결재', '', 'S2'], ['범위', '시간외', 'L:1']])), 'S', '시간외'), ['T1', 'D1', 'C'], '옛 결재·범위 줄 무시');
  eq(bl(mk(RANK().map((x) => (x[0] === '체계' ? ['체계', '결재시작', '없는직급'] : x))), 'S', '휴가').error !== '', true, '시작 직급이 목록에 없으면 오류');
  // 9) 옛 방식 그대로
  const cOld = mk(OLD());
  eq([ids(cOld, 'S', '시간외'), ids(cOld, 'S', '휴가'), bl(cOld, 'S', '휴가').choices], [['T1', 'D1', 'C'], ['T1'], undefined], '결재시작이 없으면 옛 방식: 팀장 → 결재선, choices·error 없음');
  eq(Object.keys(bl(cOld, 'S', '휴가')).sort(), ['approvers', 'base', 'chain'], '옛 방식이 돌려주는 모양은 그대로');
  // 휴가 위임 후보
  eq(D.delegateTargets(c0.E[2], c0.E, c0.org).map((t) => t.id).sort(), ['C', 'D1', 'T2', 'T3', 'T4'], '직급 방식 위임 후보: 팀장 + 결재 시작 직급 이상(본인 제외)');
  eq(D.delegateTargets(c0.E[6], c0.E, c0.org), [], '결재하지 않는 사람은 위임 후보 없음');
}

// 인사·회계 hr/48_org.js 의 결재자 계산과 같은지(같은 저장소 welfare-common 의 hr 폴더)
const hr = path.join(__dirname, '../../hr/48_org.js');
if (fs.existsSync(hr)) {
  const sb = {}; vm.createContext(sb); vm.runInContext(fs.readFileSync(hr, 'utf8'), sb);
  const ids = ['S', 'T', 'T2', 'D', 'C'], valids = Object.fromEntries(ids.map((i) => [i, true]));
  let n = 0, bad = 0;
  for (const ln of [[], ['D'], ['D', 'C'], ['C'], ['T', 'C']]) for (const lead of ['', 'T', 'D', 'X']) for (const lv of [null, [1], [2], [3], [2, 3], [1, 3]]) for (const doc of ['휴가', '시간외']) for (const who of ids) {
    const o = { leaders: lead ? { 가팀: lead } : {}, line: ln, levels: lv ? { [doc]: lv } : {} };
    sb._orgRulesCache_ = { leaderOf: () => lead, line: ln, levels: (d) => sb._orgLevelList_(d, o.levels[d], ln.length) };
    const want = JSON.parse(JSON.stringify(sb._orgApprovers_(who, '가팀', doc, valids)));
    const got = L.buildLine(o, { id: who, team: '가팀', rank: '' }, E, doc).approvers;
    n++; if (JSON.stringify(want) !== JSON.stringify(got)) bad++;
  }
  ok(bad === 0, `인사·회계와 결재자 불일치 ${bad}/${n}`);
}
console.log(`통과 ${pass} / 실패 ${fail}`); process.exit(fail ? 1 : 0);
