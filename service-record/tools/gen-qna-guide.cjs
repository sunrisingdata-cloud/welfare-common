// 직원 Q&A 안내 글 자동 생성 — 원본 docs/staff-guide.md · docs/qna-faq-seed.md → 56_qna_guide.js
// 실행(저장소 맨 위 폴더에서): node tools/gen-qna-guide.cjs
// 확장자를 .cjs 로 둔 이유: clasp 가 .js 는 전부 Apps Script 로 올리므로(node 전용 코드가 올라가면 안 됨).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const strip = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n');

const guide = strip(fs.readFileSync(path.join(root, 'docs/staff-guide.md'), 'utf8')).replace(/\n{3,}/g, '\n\n').trim();

const seedSrc = strip(fs.readFileSync(path.join(root, 'docs/qna-faq-seed.md'), 'utf8'));
const KEYS = { '분류': '분류', '질문': '질문', '다른 표현': '다른표현', '답': '답' };
const seed = [];
let cur = null, field = '';
seedSrc.split('\n').forEach((line, n) => {
  if (/^###\s+\d+\s*$/.test(line)) { cur = {}; seed.push(cur); field = ''; return; }
  if (!cur || /^---\s*$/.test(line)) return;
  const m = line.match(/^- (분류|질문|다른 표현|답):\s*(.*)$/);
  if (m) { field = KEYS[m[1]]; cur[field] = m[2].trim(); return; }
  if (field && line.trim()) cur[field] += '\n' + line.trim();
});
seed.forEach((f, i) => ['분류', '질문', '다른표현', '답'].forEach(k => {
  if (!f[k]) throw new Error('FAQ 시드 ' + (i + 1) + '번에 ' + k + ' 가 비어 있습니다.');
}));
if (!seed.length) throw new Error('FAQ 시드가 비어 있습니다.');
if (!guide) throw new Error('안내서가 비어 있습니다.');

const out = '// 자동 생성 — 원본 docs/staff-guide.md · docs/qna-faq-seed.md. 고친 뒤 CLAUDE.md 의 명령(node tools/gen-qna-guide.cjs)으로 다시 만든다(손으로 고치지 말 것)\n' +
  'var QNA_GUIDE = ' + JSON.stringify(guide) + ';\n' +
  'var QNA_FAQ_SEED = ' + JSON.stringify(seed) + ';\n';
fs.writeFileSync(path.join(root, '56_qna_guide.js'), out);
console.log('56_qna_guide.js 만듦 — 안내서 ' + guide.length + '자, FAQ 시드 ' + seed.length + '개');
