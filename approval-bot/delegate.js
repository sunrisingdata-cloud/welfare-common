// 휴가 신청의 '결재 위임' (2026-11-28, 사용자 결정) — 결재하는 사람이 일 단위 휴가를 2일 이상 신청하면 신청 화면에서
//   "○○에게 위임 / 위임 안 함" 을 고른다(고르지 않으면 신청 불가). 고른 값은 승인될 때 결재문서의 상세JSON
//   (delegateTo·delegateName)에 남고, 그 기간의 결재(슬랙·앱 모두, line.js)와 서비스기록 일지 결재(12_delegate.js)가 그 사람에게 간다.
//   휴가가 취소되면 결과가 '취소'가 되어 위임도 함께 풀린다.
//   받는 사람(2026-11-30): 인사·회계 조직설정의 책임자·결재선 중에서 고른다.
const MIN_DAYS = 2;
const { ranksAtLeast } = require('./line');

// 고를 수 있는 사람 목록 [{ id, name }] — 비면 위임 칸이 없다. org = line.js parseOrg 결과(없으면 null)
function delegateTargets(applicant, employees, org) {
  if (!org || !applicant) return [];
  // 직급 방식(2026-12-18): 지정 팀장 + 결재 시작 직급 이상인 사람
  const ids = [...new Set(org.rank ? [...Object.values(org.leaders), ...ranksAtLeast(org, employees || [])] : [...org.line, ...Object.values(org.leaders)])];
  if (!ids.includes(applicant.id)) return [];          // 결재하는 사람이 아니면 해당 없음
  const list = ids.filter((id) => id !== applicant.id).map((id) => (employees || []).find((e) => e.id === id && e.active !== false)).filter(Boolean);
  const same = (e) => list.filter((x) => x.name === e.name).length > 1;
  return list.slice(0, 99).map((e) => ({ id: e.id, name: same(e) ? `${e.name} ${e.rank}`.trim() : e.name }));
}

// 위임 칸을 보여야 하는가 — 일 단위(시간을 비움)이고 근무일 2일 이상
function needsDelegateChoice(form, workdays) { return form === '일단위' && Number(workdays) >= MIN_DAYS; }

const opt = (text, value) => ({ text: { type: 'plain_text', text }, value });
function delegateBlock(targets) {
  return {
    type: 'input', block_id: 'delegate', label: { type: 'plain_text', text: '결재 위임' },
    hint: { type: 'plain_text', text: '위임하면 휴가 기간에 올라오는 결재가 그분에게 갑니다. 이미 올라온 결재는 그대로 남습니다.' },
    element: {
      type: 'static_select', action_id: 'val', placeholder: { type: 'plain_text', text: '선택' },
      options: [...targets.map((t) => opt(`${t.name}에게 위임`, t.id)), opt('위임 안 함', 'none')],
    },
  };
}

// 지금 화면의 블록에서 위임 칸을 넣거나 뺀 새 블록 목록 — targets 가 있으면 '종료 시간' 칸 바로 아래에 넣는다
function withDelegateBlock(blocks, targets) {
  const base = (blocks || []).filter((b) => b.block_id !== 'delegate');
  if (!targets || !targets.length) return base;
  const at = base.findIndex((b) => b.block_id === 'end_time');
  const i = at < 0 ? base.length : at + 1;
  return base.slice(0, i).concat([delegateBlock(targets)], base.slice(i));
}

// 제출한 화면에서 고른 값 → { chosen: 골랐는가, delegate: {id,name} | null }
function readDelegateChoice(values, targets) {
  const sel = values && values.delegate && values.delegate.val && values.delegate.val.selected_option;
  if (!sel) return { chosen: false, delegate: null };
  if (sel.value === 'none') return { chosen: true, delegate: null };
  const t = (targets || []).find((x) => x.id === sel.value);
  return t ? { chosen: true, delegate: { id: t.id, name: t.name } } : { chosen: false, delegate: null };
}

// 요약 글 한 줄 — 위임 칸이 해당 없으면 ''
function delegateLine(p) {
  if (!p || p.dg === undefined) return '';
  return p.dg ? `\n• 결재 위임: ${p.dg.name}` : '\n• 결재 위임: 안 함';
}
// 결재문서 상세JSON 에 더할 칸
function delegateDetail(p) { return p && p.dg ? { delegateTo: p.dg.id, delegateName: p.dg.name } : {}; }

module.exports = { MIN_DAYS, delegateTargets, needsDelegateChoice, delegateBlock, withDelegateBlock, readDelegateChoice, delegateLine, delegateDetail };
