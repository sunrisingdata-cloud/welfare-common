// node tools/org_rank.test.cjs — 직급 방식 결재선(31_org_approval.js)의 규칙 16가지를 시험한다
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '31_org_approval.js'), 'utf8'), ctx);
let fail = 0, checks = 0;
const eq = (a, b, m) => { checks++; if (JSON.stringify(a) !== JSON.stringify(b)) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } };
const has = (s, t, m) => { checks++; if (String(s).indexOf(t) < 0) { fail++; console.log('FAIL', m, JSON.stringify(s), '에 없음:', t); } };

const base = [['직급', '원장'], ['직급', '국장'], ['직급', '팀장'], ['직급', '대리'], ['직급', '사원'], ['체계', '결재시작', '팀장'], ['팀', '가팀', 'T1']];
const org = ctx._srOrgParse_(base);
const E = (id, name, team, pos) => ({ 직원ID: id, 이름: name, 팀: team, 직급: pos, 직급코드: '' });
const ALL = [E('S1', '사원1', '가팀', '사원'), E('S2', '대리2', '가팀', '대리'), E('T1', '팀장1', '가팀', '팀장'), E('T2', '팀장2', '나팀', '팀장'), E('T3', '팀장3', '나팀', '팀장'),
  E('N1', '사원N', '나팀', '사원'), E('X1', '사원X', '다팀', '사원'), E('D1', '국장1', '', '국장'), E('D2', '국장2', '', '국장'), E('C', '원장', '', '원장')];
const A = (id, emps) => { const e = (emps || ALL).filter((x) => x.직원ID === id)[0]; return { id: e.직원ID, team: e.팀, position: e.직급 }; };
const line = (id, cap, picks, o, emps) => ctx._srRankLine_(o || org, A(id, emps), cap, ctx._srRankEmp_(emps || ALL), picks);
const plan = (id, cap, o, emps) => ctx._srRankPlan_(o || org, A(id, emps), cap, ctx._srRankEmp_(emps || ALL));
const ranksOf = (p) => p.steps.map((s) => s.rank);

// 1 결재시작 줄이 없으면 직급 방식 아님 — 옛 방식 그대로
const old = ctx._srOrgParse_([['직급', '원장'], ['직급', '팀장'], ['팀', '가팀', 'T'], ['결재', '', 'D']]);
eq([org.rankOn, old.rankOn, org.start, org.ranks, org.viewAll], [true, false, '팀장', ['원장', '국장', '팀장', '대리', '사원'], ''], '1 파싱');
eq(ctx._srApprovers_(old, 'S', '가팀', ctx._srLevels_('L:1,2'), { T: 1, D: 1 }), ['T', 'D'], '1 옛 방식');
eq(ctx._srOrgParse_(base.concat([['체계', '전체열람', '국장']])).viewAll, '국장', '1 전체열람 파싱');

// 2 사원 → 까지:팀장 = 지정 팀장
eq(line('S1', '까지:팀장').ids, ['T1'], '2 팀장까지');

// 3 까지:원장 — 국장이 둘이라 고르기
let l = line('S1', '까지:원장');
eq(l.need, [{ rank: '국장', candidates: [{ id: 'D1', name: '국장1', team: '' }, { id: 'D2', name: '국장2', team: '' }] }], '3 고를 직급');
has(l.error, '국장', '3 오류 문구');
l = line('S1', '까지:원장', { 국장: 'D1' });
eq([l.error, l.ids, l.used, l.rankOf], ['', ['T1', 'D1', 'C'], { 국장: 'D1' }, { T1: '팀장', D1: '국장', C: '원장' }], '3 고른 뒤');

// 4 후보가 아닌 값·없는 ID
has(line('S1', '까지:원장', { 국장: 'S2' }).error, '후보에 없습니다', '4 후보 아님');
has(line('S1', '까지:원장', { 국장: 'ZZ' }).error, '후보에 없습니다', '4 없는 ID');
eq(line('S1', '까지:원장', { 국장: 'S2' }).used, {}, '4 used 비어 있음');

// 5 팀장 미지정 팀 — 그 팀 팀장만 후보
l = line('N1', '까지:팀장');
eq(l.need.length === 1 && l.need[0].candidates.map((c) => c.id), ['T2', 'T3'], '5 후보는 같은 팀 팀장만');

// 6 소속 팀에 팀장이 없으면 다른 팀 팀장을 쓰지 않고 국장으로 올라간다
l = line('X1', '까지:팀장');
eq(l.need.map((n) => [n.rank, n.candidates.map((c) => c.id)]), [['국장', ['D1', 'D2']]], '6 국장 둘이라 고르기');
eq(line('X1', '까지:팀장', null, org, ALL.filter((e) => e.직원ID !== 'D2')).ids, ['D1'], '6 국장 한 명');

// 7 지정 팀장이 작성자 본인이면 그 단계는 건너뜀
const o7 = ctx._srOrgParse_(base.map((r) => (r[0] === '팀' ? ['팀', '가팀', 'S2'] : r)));
eq(ranksOf(plan('S2', '까지:팀장', o7)), ['국장'], '7 팀장 단계 건너뜀');

// 8 팀장이 까지:팀장 일지를 쓰면 국장 단계
eq(ranksOf(plan('T1', '까지:팀장')), ['국장'], '8 팀장 작성 → 국장');

// 9 국장 작성 → 원장
eq(line('D1', '까지:팀장').ids, ['C'], '9 국장 작성 → 원장');

// 10 원장은 맨 위, 위에 아무도 없는데 맨 위가 아니면 상신 막힘
l = line('C', '까지:팀장'); eq([l.ids, ctx._srRankIsTop_(org, A('C'))], [[], true], '10 원장 = 맨 위');
ctx._srOrg_ = () => org; ctx._nowStr_ = () => 'now'; ctx._resolveDelegate_ = () => null;
const setEmps = (emps) => { ctx._getEmployees_ = () => emps; ctx._getEmployeeById_ = (id) => emps.filter((e) => e.직원ID === id)[0] || null; };
setEmps([E('D1', '국장1', '', '국장')]);
let thrown = ''; try { ctx.approvalBuildRank_('D1', '까지:원장'); } catch (e) { thrown = e.message; }
has(thrown, '결재자를 찾을 수 없습니다', '10 국장 위에 아무도 없으면 막힘');
setEmps([E('S1', '사원1', '가팀', '사원')]);
thrown = ''; try { ctx.approvalBuildRank_('S1', '까지:팀장'); } catch (e) { thrown = e.message; }
has(thrown, '결재자를 찾을 수 없습니다', '10 결재자 0명이면 막힘');
has(ctx.approvalPrecheck_('S1', '까지:팀장', null).message, '결재자를 찾을 수 없습니다', '10 저장 전 검사도 막힘');
setEmps(ALL);
eq(ctx.approvalBuildRank_('C', '까지:팀장').state, '완료', '10 원장은 바로 완료');

// 11 틀린 범위·시작 직급
has(line('S1', '까지:부장').error, "'부장'", '11 목록에 없는 직급');
has(line('S1', '팀장').error, '조직설정 직급 목록에 없습니다', '11 형식 틀린 cap');
has(line('S1', '').error, '조직설정 직급 목록에 없습니다', '11 빈 cap');
has(line('S1', '까지:팀장', null, ctx._srOrgParse_(base.map((r) => (r[0] === '체계' ? ['체계', '결재시작', '부장'] : r)))).error, '결재 시작 직급이 직급 목록에 없습니다', '11 시작 직급 오류');

// 12 목록에 없는 직급은 가장 낮은 직급, 팀 이름 띄어쓰기 무시
const odd = ALL.concat([E('Z1', '인턴1', '가 팀', '인턴')]);
eq(line('Z1', '까지:팀장', null, org, odd).ids, ['T1'], '12 목록에 없는 직급 + 팀 띄어쓰기');
eq(plan('Z1', '까지:대리', org, odd).error, '', '12 가장 낮은 직급으로 계산(오류 없음)');

// 13 picks 가 배열·문자열이면 무시
['D1', ['D1'], 5].forEach((p) => { l = line('S1', '까지:원장', p); has(l.error, '골라 주세요', '13 ' + JSON.stringify(p)); eq([l.ids, l.used], [['T1', 'C'], {}], '13 고르지 않은 직급은 빠짐'); });

// 14 직급 방식의 _capStage_
const row = (s, code) => ({ 결재단계: s, 일지종류코드: code || '가정방문' });
eq(['L:1,2', '직접', '', '팀장', '국장'].map((s) => ctx._capStage_(row(s), '팀장')), ['까지:팀장', '까지:팀장', '까지:팀장', '까지:팀장', '까지:팀장'], '14 옛 값은 기본 범위');
eq(ctx._capStage_(row('', '초기면담'), '팀장'), '까지:원장', '14 초기면담');
eq(['재사정', '취업장방문', '전체회의록'].map((c) => ctx._capStage_(row('직접', c), '팀장')), ['까지:원장', '까지:원장', '까지:원장'], '14 맨 위까지 쓰는 일지');
eq(ctx._capStage_(row('없음'), '원장'), '없음', '14 없음');
eq(ctx._capStage_(row(''), '없음'), '없음', '14 빈칸 + 옛 상한 없음');
eq(ctx._capStage_(row('까지:국장'), '팀장'), '까지:국장', '14 까지:국장 그대로');
eq(ctx._capStage_(null, '팀장'), '까지:팀장', '14 행 없음');
ctx._srOrg_ = () => old; eq(ctx._capStage_(row('까지:국장'), '팀장'), '팀장', '14 직급 방식 아니면 까지: 무시'); ctx._srOrg_ = () => org;

// 15 _srStageCheck_
eq(['L:1', '직접', '까지:대리', '까지:부장', '결재', '까지:'].map((s) => !!ctx._srStageCheck_(s)), [true, true, true, true, true, true], '15 직급 방식에서 거절');
eq(['없음', '까지:팀장', '까지:국장', '까지:원장'].map((s) => ctx._srStageCheck_(s)), ['', '', '', ''], '15 직급 방식에서 통과');
ctx._srOrg_ = () => old;
has(ctx._srStageCheck_('까지:팀장'), '직급 방식이 아닌', '15 직급 방식 아니면 까지: 거절');
eq(ctx._srStageCheck_('없음'), '', '15 직급 방식 아니어도 없음 통과');
ctx._srOrg_ = () => org;

// 16 대결 — 직급명은 원결재자 직급
ctx._resolveDelegate_ = (id) => (id === 'T1' ? { empId: 'T9', name: '대결자' } : null);
const j = ctx.approvalBuildRank_('S1', '까지:팀장');
eq([j.line[1].직급명, j.line[1].empId, j.line[1].원결재자ID, j.line[1].name, j.line[1].직급코드, j.state], ['팀장', 'T9', 'T1', '대결자 (대결)', '팀장', '상신'], '16 대결');
ctx._resolveDelegate_ = () => null;

// 덧붙임: 저장 전 검사 · 옵션 · 칸 배정
eq(ctx.approvalPrecheck_('S1', '없음', null), null, '검사 없음은 통과');
eq(ctx.approvalPrecheck_('S1', '까지:팀장', null), null, '검사 통과');
const pc = ctx.approvalPrecheck_('S1', '까지:원장', null); eq([pc.success, pc.needPick.length], [false, 1], '검사: 고르기 필요');
eq(ctx.approvalPrecheck_('S1', '까지:원장', { 국장: 'D2' }), null, '검사: 고른 뒤 통과');
ctx._srOrg_ = () => { throw new Error('x'); }; has(ctx.approvalPrecheck_('S1', '까지:팀장', null).message, '조직설정을 읽지 못해', '검사: 읽기 실패면 막음'); ctx._srOrg_ = () => org;
ctx._srOrg_ = () => old; eq(ctx.approvalPrecheck_('S1', 'L:1', null), null, '검사: 직급 방식 아니면 통과'); ctx._srOrg_ = () => org;
ctx._requireStaff_ = () => {};
eq(ctx.getApprovalStageOptions().options.map((o) => o.value), ['까지:팀장', '까지:국장', '까지:원장', '없음'], '옵션');
eq(['까지:원장', '까지:팀장', '까지:국장'].map((s) => ctx._srMirrorCap_(s)), ['원장', '팀장', '국장'], '결재상한 칸 맞춤');
eq(ctx.approvalBuildRank_('S1', '까지:원장', { 국장: 'D1' }).picks, { 국장: 'D1' }, '결재JSON 에는 검증된 값만');

// 17 결재 없는 일지(정의 행의 두 칸이 비고 코드 기본값이 결재없음) — 직급 방식에서도 결재를 요구하지 않는다(보안 검토 1번)
const m20 = fs.readFileSync(path.join(__dirname, '..', '20_master.js'), 'utf8').split('\n').filter((l) => /^function (_sheetCapOf_|_noAppr_)\(/.test(l)).join('\n');
vm.runInContext(m20, ctx);
ctx._srOrg_ = () => org;
const defs = { 월별기록: { 일지종류코드: '월별기록', 결재상한: '', 결재단계: '' }, 위기개입: { 일지종류코드: '위기개입', 결재상한: '국장', 결재단계: '' } };
ctx.getJournalDef = (c) => defs[c] || null;
eq([ctx._noAppr_('월별기록', { 결재없음: true }), ctx._noAppr_('위기개입', {}), ctx._noAppr_('없는코드', { 결재없음: true })], [true, false, true], '17 결재 없는 일지는 직급 방식에서도 결재 없음');

// 18 열람 역할(팀·결재 줄 없는 직급 방식) — 전체열람 줄이 없으면 dir 없음, 팀장 줄 없는 팀은 그 팀 시작 직급이 lead
const R = (o, e) => ctx._srRankRole_(o, e);
eq([R(org, ALL[7]).level, R(org, ALL[9]).level, R(org, ALL[7]).teams], ['lead', 'lead', []], '18 전체열람 없으면 국장·원장은 dir 아님(시작 직급 이상이라 lead, 맡은 팀 없음)');
const ov = ctx._srOrgParse_(base.concat([['체계', '전체열람', '국장']]));
eq([R(ov, ALL[7]).level, R(ov, ALL[9]).level, R(ov, ALL[2]).level], ['dir', 'dir', 'lead'], '18 전체열람 국장 이상');
eq([R(org, ALL[2]).teams, R(org, ALL[3]).teams, R(org, ALL[0]).level], [['가팀'], ['나팀'], 'staff'], '18 팀 줄 팀장 / 팀장 줄 없는 팀의 시작 직급 / 사원');
eq(R(org, Object.assign({}, ALL[0], { 행정담당자: true })).level, 'master', '18 행정담당자');

console.log(fail ? fail + '건 실패 (확인 ' + checks + ')' : '모두 통과 (확인 ' + checks + ')');
process.exit(fail ? 1 : 0);
