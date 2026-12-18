// 결재선·부재 규칙 (2026-11-30, 사용자 결정) — 슬랙 휴가·외근·시간외·확인서와 앱 결재(출근부·서비스기록·인재육성)에 같은 규칙.
//   ① 결재자가 휴가 신청에서 위임을 골랐으면(2일 이상) 위임받은 사람에게  ② 위임이 없고 하루 종일 휴가면 윗사람에게(전결)
//   ③ 맨 윗사람은 부재여도 그대로(결재할 사람이 있어야 한다). 신청자 본인에게는 넘기지 않는다.
//   결재선은 인사·회계의 `조직설정`(팀장·결재선·문서별 단계, 48_org.js)만 따른다. 책임자도 결재선도 저장하기 전에는 결재자가 없어 신청을 받지 않는다.
const FIRST_ONLY = ['휴가', '외근'];          // 정하지 않았을 때 1단계만 (48_org.js ORG_FIRST_ONLY 와 같게)
const teamKey = (v) => String(v || '').replace(/\s+/g, '');

function parseLevels(v) {
  const s = String(v || '').trim();
  if (s.indexOf('L:') === 0) return s.slice(2).split(',').map(Number).filter((n) => n >= 1);
  const n = parseInt(s, 10);
  return n > 0 ? Array.from({ length: n }, (_, i) => i + 1) : null;
}

// 조직설정 A2:C → { leaders: {팀: 직원ID}, line: [직원ID], levels: {문서: [단계]} } | null(아직 정하지 않음)
//   '체계/결재시작' 줄이 있을 때만 org.rank = { ranks: [직급(높은 순)], start, docs: {문서: '까지:직급'|'단계:A|B'} } 가 붙는다(직급 방식, 2026-12-18).
//   그 줄이 없으면 위 객체 그대로 — 사람 지정 방식의 결과는 바뀌지 않는다.
function parseOrg(rows) {
  const org = { leaders: {}, line: [], levels: {} };
  const rk = { ranks: [], start: '', docs: {} };
  for (const r of rows || []) {
    const kind = String(r[0] || '').trim(), name = String(r[1] || '').trim(), v = String(r[2] || '').trim();
    if (kind === '팀' && v) org.leaders[teamKey(name)] = v;
    else if (kind === '결재' && v) org.line.push(v);
    else if (kind === '범위') org.levels[name] = parseLevels(v);
    else if (kind === '직급' && name) rk.ranks.push(name);
    else if (kind === '체계' && name === '결재시작') rk.start = v;
    else if (kind === '문서결재' && name) rk.docs[name] = v;
  }
  if (rk.start) { org.rank = rk; return org; }
  return org.line.length || Object.keys(org.leaders).length ? org : null;
}

// ───────── 직급 방식 결재선 — 인사·회계 48_org.js 의 _orgRank*_ 와 같은 규칙(시험: test/line.test.js ↔ sunrising-common-tests/test_org_rank.js) ─────────
const text = (v) => String(v == null ? '' : v).trim();
const teamOf = (e) => (e.team === '기타' ? '' : e.team);
const rankIdx = (rk, name) => rk.ranks.findIndex((r) => teamKey(r) === teamKey(name));
const byName = (a, b) => a.name.localeCompare(b.name, 'ko');
function parseDocRank(v) {
  const s = text(v);
  if (s.indexOf('까지:') === 0 && s.slice(3).trim()) return { type: 'upto', rank: s.slice(3).trim() };
  if (s.indexOf('단계:') === 0) { const r = s.slice(3).split('|').map(text).filter(String); return r.length ? { type: 'steps', ranks: r } : null; }
  return null;
}
// 한 직급 단계 → null(건너뜀) | { rank, id, cands: [] }(정해짐) | { rank, id: '', cands }(직원이 고름)
function rankStep(org, author, employees, rank, isStart) {
  const rk = org.rank, me = String(author.id), key = teamKey(rank), team = teamKey(teamOf(author));
  const act = employees.filter((e) => e.active !== false);
  if (isStart) {
    const lead = org.leaders[team] || '';
    if (lead === me) return null;
    const low = rk.ranks.length - 1, at = (p) => { const i = rankIdx(rk, p); return i < 0 ? low : i; };
    const le = act.find((e) => e.id === lead);
    if (lead && le && at(le.rank) < at(author.rank)) return { rank, id: lead, cands: [] };
  }
  const pool = act.filter((e) => e.id !== me && teamKey(e.rank) === key);
  const mine = team ? pool.filter((e) => teamKey(teamOf(e)) === team) : [];
  const c = (mine.length || isStart ? mine : pool).slice().sort(byName);
  if (!c.length) return null;
  if (c.length === 1) return { rank, id: c[0].id, cands: [] };
  return { rank, id: '', cands: c.map((e) => ({ id: e.id, name: e.name, team: e.team })) };
}
// all = 문서 설정과 상관없이 결재 시작 직급부터 맨 위까지(부재 때 윗사람 찾기용)
function rankPlan(org, author, doc, employees, all) {
  const rk = org.rank, n = rk.ranks.length, s = rankIdx(rk, rk.start);
  if (s < 0) return { steps: [], error: '결재 시작 직급이 직급 목록에 없습니다. 설정 › 조직 설정을 확인해 주세요.' };
  let a = rankIdx(rk, author.rank); if (a < 0) a = n - 1;
  const higher = []; for (let i = n - 1; i >= 0; i--) if (i < a) higher.push(i);
  const fromStart = higher.filter((i) => i <= s);
  const spec = all ? null : parseDocRank(rk.docs[doc]);
  const at = (names) => names.map((x) => rankIdx(rk, x)).filter((i) => i >= 0);
  let scope;
  if (all) scope = fromStart;
  else if (spec && spec.type === 'upto' && at([spec.rank]).length) { const x = at([spec.rank])[0]; scope = x > s ? higher.filter((i) => i === s) : fromStart.filter((i) => i >= x); }
  else if (spec && spec.type === 'steps' && at(spec.ranks).length) { const set = at(spec.ranks); scope = higher.filter((i) => set.includes(i)); }
  else scope = FIRST_ONLY.includes(doc) ? fromStart.filter((i) => i === s) : fromStart;
  const mk = (i) => rankStep(org, author, employees, rk.ranks[i], i === s);
  let steps = scope.map(mk).filter(Boolean);
  if (!steps.length && !all) for (let k = 0; k < fromStart.length && !steps.length; k++) { const st = mk(fromStart[k]); if (st) steps = [st]; }
  return { steps, error: '' };
}
// 직급 방식 결재선 → buildLine 과 같은 { chain, base, approvers } + { choices: [{rank, candidates}], used: {직급: 직원ID}, error }
//   picks = { 직급명: 직원ID } — 빈 값·후보 밖은 error(그때 approvers 에는 정해진 사람만 있으니 error 를 먼저 본다).
function buildRankLine(org, applicant, employees, doc, picks) {
  const rk = org.rank, pk = picks && typeof picks === 'object' ? picks : {};
  const plan = rankPlan(org, applicant, doc, employees, false);
  const out = { chain: [], base: 0, approvers: [], choices: [], used: {}, error: plan.error };
  if (plan.error) { out.setup = true; return out; }          // 설정 문제(고르기 오류와 구별)
  plan.steps.forEach((st) => {
    let id = st.id;
    if (!id) {
      out.choices.push({ rank: st.rank, candidates: st.cands });
      const p = pk[st.rank] == null ? '' : String(pk[st.rank]);
      if (!p) { out.error = out.error || `'${st.rank}' 직급의 결재자를 골라 주세요.`; return; }
      if (!st.cands.some((c) => c.id === p)) { out.error = out.error || `'${st.rank}' 직급에서 고른 결재자가 후보에 없습니다. 다시 골라 주세요.`; return; }
      id = p; out.used[st.rank] = p;
    }
    if (!out.approvers.includes(id)) out.approvers.push(id);
  });
  // 부재 규칙이 쓰는 윗사람 줄 — 시작 직급부터 위로, 여럿이면 고른 사람, 안 골랐으면 그 직급은 건너뜀(picks 없는 옛 결재JSON 도 죽지 않게)
  rankPlan(org, applicant, '', employees, true).steps.forEach((st) => {
    const p = pk[st.rank] == null ? '' : String(pk[st.rank]);
    const id = st.id || (st.cands.some((c) => c.id === p) ? p : '');
    if (!id || out.chain.includes(id)) return;
    out.chain.push(id);
    if (out.chain.length === 1 && teamKey(st.rank) === teamKey(rk.start)) out.base = 1;
  });
  return out;
}
// 맨 위 직급인가 — 직급 방식의 '본인 전결'
const isTopRank = (org, applicant) => !!(org && org.rank) && rankIdx(org.rank, applicant.rank) === 0;
// 결재 시작 직급 이상인 재직 직원 ID — 휴가 위임 후보(직급 방식)
function ranksAtLeast(org, employees) {
  const s = rankIdx(org.rank, org.rank.start);
  return employees.filter((e) => { const i = rankIdx(org.rank, e.rank); return e.active !== false && s >= 0 && i >= 0 && i <= s; }).map((e) => e.id);
}

// { chain: 윗사람 순서(아래→위), base: 그중 팀장 칸 수, approvers: 이 문서의 결재자 } — approvers 는 48_org.js _orgApprovers_ 와 같은 규칙
function buildLine(org, applicant, employees, doc, picks) {
  if (!org) return { chain: [], base: 0, approvers: [] };          // 조직 설정 전
  if (org.rank) return buildRankLine(org, applicant, employees, doc, picks);          // 직급 방식(체계/결재시작 줄이 있을 때만)
  const valid = new Set(employees.filter((e) => e.active !== false).map((e) => e.id));
  const me = applicant.id, full = [org.leaders[teamKey(applicant.team)] || '', ...org.line];
  const ok = (id) => id && id !== me && valid.has(id);
  const at = org.line.indexOf(me), start = at >= 0 ? at + 2 : (full[0] === me ? 1 : 0);
  const cand = full.map((id, i) => ({ id, step: i + 1 })).filter((c, i) => i >= start && ok(c.id));
  const all = Array.from({ length: org.line.length + 1 }, (_, i) => i + 1), saved = org.levels[doc];
  let levels = saved ? all.filter((n) => saved.includes(n)) : (FIRST_ONLY.includes(doc) ? [1] : all);
  if (!levels.length) levels = all;
  const picked = cand.filter((c) => levels.includes(c.step));
  const approvers = [...new Set((picked.length ? picked : cand.slice(0, 1)).map((c) => c.id))];
  return { chain: full.filter(ok), base: ok(full[0]) ? 1 : 0, approvers };
}

// 결재문서 A2:P → 하루 종일 휴가(일단위, 승인)와 그때 고른 위임
function leaveFacts(rows) {
  const list = [];
  for (const r of rows || []) {
    if (String(r[6] || '') !== '휴가' || String(r[11] || '') !== '승인') continue;
    let d = {};
    try { d = JSON.parse(r[15] || '{}'); } catch (e) { continue; }
    if (d.form !== '일단위') continue;
    const days = String(d.period || '').match(/\d{4}-\d{2}-\d{2}/g);
    if (!days) continue;
    list.push({ id: String(r[2] || ''), from: days[0], to: days[1] || days[0], delegate: String(d.delegateTo || '') });
  }
  const on = (id, date) => list.filter((x) => x.id === id && x.from <= date && date <= x.to);
  return {
    absent: (id, date) => on(id, date).length > 0,
    delegateOf: (id, date) => (on(id, date).find((x) => x.delegate) || {}).delegate || '',
  };
}

// 이 결재자 대신 실제로 받을 사람 → { id, how: ''|'위임'|'전결' }
function substitute(startId, line, facts, date, applicantId, valid) {
  const seen = new Set([startId]);
  const usable = (id) => id && !seen.has(id) && id !== applicantId && (!valid || valid.has(id));
  // 지금까지 거친 윗사람 위치. 결재선 밖의 사람(다른 팀장 등)이면 팀장 칸 다음부터 위로 본다.
  let pos = line.chain.includes(startId) ? line.chain.indexOf(startId) : line.base - 1;
  let cur = startId, how = '';
  for (let hop = 0; hop < 6; hop++) {
    let next = facts.delegateOf(cur, date), kind = '위임';
    if (!usable(next)) {
      if (!facts.absent(cur, date)) break;
      next = line.chain.find((id, i) => i > pos && usable(id));
      kind = '전결';
      if (!next) break;
    }
    seen.add(next); cur = next; how = kind;
    pos = Math.max(pos, line.chain.indexOf(next));
  }
  return { id: cur, how };
}

// 결재자 목록 ids 의 step 차례 → { step, id, how }. 대신 받을 사람이 뒤 단계에 있으면 그 단계로 넘어간다.
function pickStep(ids, step, line, facts, date, applicantId, valid) {
  const r = substitute(ids[step], line, facts, date, applicantId, valid);
  const later = r.id === ids[step] ? -1 : ids.indexOf(r.id, step + 1);
  if (later < 0) return { step, id: r.id, how: r.how };
  const n = pickStep(ids, later, line, facts, date, applicantId, valid);
  return { step: n.step, id: n.id, how: r.how };
}

const noteOf = (how, from, to) => (how === '위임' ? `위임: ${from} → ${to}` : `전결: ${from} 부재 → ${to}`);

// 앱 결재(결재JSON, line[0] = 작성자)의 지금 차례에 부재 규칙을 적용한다 → 바뀐 새 j, 바꿀 것이 없으면 null
function rerouteJson(j, line, facts, date, employees) {
  const at = j.cursor, ids = j.line.map((x) => String(x.empId));
  if (!(at >= 1 && at < ids.length)) return null;
  const valid = new Set(employees.filter((e) => e.active !== false).map((e) => e.id));
  const r = pickStep(ids, at, line, facts, date, ids[0], valid);
  if (r.step === at && r.id === ids[at]) return null;
  const next = JSON.parse(JSON.stringify(j)), first = next.line[at];
  next.line.splice(at, r.step - at);          // 뒤 단계 사람에게 바로 가면 그 사이 단계는 뺀다
  const cur = next.line[at], original = r.step > at ? first : cur;
  cur.원결재자ID = original.원결재자ID || String(original.empId);
  cur.원결재자명 = original.원결재자명 || original.name;
  if (String(cur.empId) !== r.id) {
    const e = employees.find((x) => x.id === r.id);
    cur.empId = r.id;
    cur.name = `${e ? e.name : r.id} (${r.how === '위임' ? '대결' : '전결'})`;
  }
  return next;
}

module.exports = { FIRST_ONLY, parseOrg, buildLine, isTopRank, ranksAtLeast, leaveFacts, substitute, pickStep, noteOf, rerouteJson };
