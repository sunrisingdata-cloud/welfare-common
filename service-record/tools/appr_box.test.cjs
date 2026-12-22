// node tools/appr_box.test.cjs — 결재란 칸 맞추기(60_pdf.js _fitApprovalCols_·_approvalCells_)와 빈 양식 칸(94_forms.js _apprLabelsFor_). 문서는 대역.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { DocumentApp: { ElementType: { TABLE: 'T' } }, _instName_: () => '' }; vm.createContext(ctx);
['31_org_approval.js', '60_pdf.js', '94_forms.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx));
let fail = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fail++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } };

// 안쪽 결재 표 [제목 줄, 토큰 줄] 하나만 있는 문서 대역
function doc(heads, tokens) {
  const mkCell = (t) => ({ t, getText() { return this.t; }, editAsText() { const c = this; return { setText: (v) => { c.t = v; }, getText: () => c.t }; }, getAttributes: () => ({}), setAttributes() {}, getChild: () => ({ asParagraph: () => ({ getAlignment: () => 0, setAlignment() {} }) }) });
  const rows = [heads, tokens].map((r) => { const cells = r.map(mkCell); return { cells, getNumCells: () => cells.length, getCell: (i) => cells[i], appendTableCell: (t) => { const c = mkCell(t); cells.push(c); return c; }, removeCell: (i) => cells.splice(i, 1) }; });
  const inner = { getNumRows: () => 2, getRow: (i) => rows[i], getColumnWidth: () => 56, setColumnWidth() {}, getText: () => rows.map((r) => r.cells.map((c) => c.t).join(' ')).join(' ') };
  const wrapCell = { getNumChildren: () => 1, getChild: () => ({ getType: () => 'T', asTable: () => inner }) };
  const wrap = { getNumRows: () => 1, getRow: () => ({ getNumCells: () => 2, getCell: (i) => (i ? wrapCell : { getNumChildren: () => 0 }) }), getColumnWidth: () => 200, setColumnWidth() {}, getText: () => inner.getText() };
  return { getTables: () => [wrap], findText: (re) => (new RegExp(re).test(inner.getText()) ? {} : null), read: () => rows.map((r) => r.cells.map((c) => c.t)) };
}
const OLD = () => doc(['담당', '팀장'], ['{{결재담당}}', '{{결재팀장}}']);
const fit = (d, line) => { ctx._fitApprovalCols_(d, line && { line: [{ step: 0 }].concat(line.map((l, i) => Object.assign({ step: i + 1 }, l))) }); return d.read(); };
const rank = (n, code) => ({ 직급명: n, 직급코드: code });

eq(fit(OLD(), [rank('과장', '팀장'), rank('부장', '국장'), rank('본부장', '원장'), rank('관장', '')]),
  [['담당', '과장', '부장', '본부장', '관장'], ['{{결재담당}}', '{{결재1}}', '{{결재2}}', '{{결재3}}', '{{결재4}}']], '네 단계 — 늘림');
eq(fit(doc(['담당', '팀장', '국장', '원장'], ['{{결재담당}}', '{{결재팀장}}', '{{결재국장}}', '{{결재원장}}']), [rank('과장', '팀장')]),
  [['담당', '과장'], ['{{결재담당}}', '{{결재1}}']], '남는 칸은 지움');
eq(fit(OLD(), [{ 직급코드: '원장' }]), [['담당', '팀장', '원장'], ['{{결재담당}}', '{{결재팀장}}', '{{결재원장}}']], '옛 결재 + 옛 양식은 예전 그대로');
eq(fit(OLD(), [{ 직급코드: '팀장' }]), OLD().read(), '옛 결재 — 바꿀 것 없음');
eq(fit(OLD(), null), OLD().read(), '결재 정보 없으면 그대로');
eq(fit(doc(['담당', '과장'], ['{{결재담당}}', '{{결재1}}']), [{ 직급코드: '원장' }]), [['담당', '원장'], ['{{결재담당}}', '{{결재1}}']], '번호 양식 + 옛 결재');

ctx._staffSigMapFor_ = () => ({});
const cells = ctx._approvalCells_({ line: [{ step: 0, act: '작성', name: '가' }, { step: 1, act: '승인', name: '나', 직급코드: '원장' }, { step: 2, act: '대기', 직급코드: '' }] }, null);
eq([cells['담당'].text, cells['1'].text, cells['원장'].text, cells['2'].text, cells['팀장'].text], ['가', '나', '나', '대기', ''], '번호 칸 + 옛 칸');

const org = ctx._srOrgParse_([['직급', '관장'], ['직급', '본부장'], ['직급', '부장'], ['직급', '과장'], ['직급', '사원'], ['체계', '결재시작', '과장']]);
let def;
ctx.getJournalDef = () => def; ctx._srOrg_ = () => org;
def = { 결재상한: '원장', 일지종류코드: '초기면담' };
eq(ctx._apprLabelsFor_('초기면담').라벨들, ['담당', '과장', '부장', '본부장', '관장'], '빈 양식: 상한까지 직급 수만큼');
def = { 결재상한: '팀장', 일지종류코드: '가정방문' };
eq(ctx._apprLabelsFor_('가정방문').토큰들, ['{{결재담당}}', '{{결재1}}'], '빈 양식: 시작 직급까지');
def = { 결재상한: '', 결재단계: '' };
eq(ctx._apprLabelsFor_('월별기록').라벨들, ['담당'], '빈 양식: 결재 없음');
ctx._srOrg_ = () => ({ configured: true }); def = { 결재상한: '국장' };
eq(ctx._apprLabelsFor_('x'), { 라벨들: ['담당', '팀장', '국장'], 토큰들: ['{{결재담당}}', '{{결재팀장}}', '{{결재국장}}'] }, "'결재' 줄 방식은 예전 그대로");
console.log(fail ? fail + '건 실패' : '모두 통과'); process.exit(fail ? 1 : 0);
