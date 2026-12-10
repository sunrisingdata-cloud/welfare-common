// 직원 Q&A 안내 글 자동 생성 — 원본 docs/staff-guide.md · docs/qna-faq-seed.md → 58_qna_guide.js
// 실행(hr 폴더에서): node tools/gen-qna-guide.cjs
// 확장자를 .cjs 로 둔 이유: clasp 가 .js 는 전부 Apps Script 로 올리므로(node 전용 코드가 올라가면 안 됨).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const strip = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n');

const guide = strip(fs.readFileSync(path.join(root, 'docs/staff-guide.md'), 'utf8')).replace(/\n{3,}/g, '\n\n').trim();

const seedSrc = strip(fs.readFileSync(path.join(root, 'docs/qna-faq-seed.md'), 'utf8'));
const KEYS = { '분류': '분류', '질문': '질문', '다른 표현': '다른표현', '답': '답' };
const seed = [];
let cur = null, field = '';
seedSrc.split('\n').forEach(line => {
  const h = line.match(/^###\s+(\d+)\s*$/);
  if (h) { cur = { sid: Number(h[1]) }; seed.push(cur); field = ''; return; }
  if (!cur || /^---\s*$/.test(line)) return;
  const m = line.match(/^- (분류|질문|다른 표현|답):\s*(.*)$/);
  if (m) { field = KEYS[m[1]]; cur[field] = m[2].trim(); return; }
  if (field && line.trim()) cur[field] += '\n' + line.trim();
});
// 시드번호(### N)는 고정 ID. 1 이상이어야 하고 겹치면 멈춘다.
// 규칙: 이미 있는 번호는 바꾸지 않고, 새 항목은 가장 큰 번호 다음, 지운 번호는 다시 쓰지 않는다.
const seen = new Set();
seed.forEach(f => {
  if (!(f.sid >= 1)) throw new Error('FAQ 시드 번호는 1 이상이어야 합니다: ' + f.sid);
  if (seen.has(f.sid)) throw new Error('FAQ 시드 번호가 겹칩니다: ### ' + f.sid);
  seen.add(f.sid);
  ['분류', '질문', '다른표현', '답'].forEach(k => { if (!f[k]) throw new Error('FAQ 시드 ' + f.sid + '번에 ' + k + ' 가 비어 있습니다.'); });
});
if (!seed.length) throw new Error('FAQ 시드가 비어 있습니다.');
if (!guide) throw new Error('안내서가 비어 있습니다.');
// 내용 지문 — 서버 _qnFp_ 와 같은 계산: 분류·질문·다른표현·답을 줄바꿈 정리·앞뒤 공백 제거 뒤 \u0001 로 이어 sha256 앞 16자
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const fpOf = f => sha(['분류', '질문', '다른표현', '답'].map(k => String(f[k]).replace(/\r\n?/g, '\n').trim()).join('\u0001')).slice(0, 16);
seed.forEach(f => { f.fp = fpOf(f); });
const seedVer = sha(seed.map(f => f.sid + ':' + f.fp).join('\n')).slice(0, 16);

const out = '// 자동 생성 — 원본 docs/staff-guide.md · docs/qna-faq-seed.md. 고친 뒤 README.md 의 명령(node tools/gen-qna-guide.cjs)으로 다시 만든다(손으로 고치지 말 것)\n' +
  'var QNA_GUIDE = ' + JSON.stringify(guide) + ';\n' +
  'var QNA_FAQ_SEED = ' + JSON.stringify(seed) + ';\n' +
  'var QNA_FAQ_SEED_VER = ' + JSON.stringify(seedVer) + ';\n';
fs.writeFileSync(path.join(root, '58_qna_guide.js'), out);
console.log('58_qna_guide.js 만듦 — 안내서 ' + guide.length + '자, FAQ 시드 ' + seed.length + '개, 시드 지문 ' + seedVer);
