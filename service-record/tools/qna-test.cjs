// 직원 Q&A 시험(서비스기록) — node tools/qna-test.cjs (저장소 맨 위 폴더에서)
//   ① 화면의 FAQ 찾기(index.html QNA_SEARCH 블록 — 인사회계 사본과 같은지도 본다) ② 서버 55_qna.js 를 Apps Script 대역(시트·잠금·캐시·AI 호출)에서 돌려
//   이름 가리기·확인 뒤 보내기·기록·권한·횟수·FAQ 저장 검사를 본다. 확장자 .cjs — clasp 가 .js 는 전부 Apps Script 로 올리므로.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; } catch (e) { fail++; console.log('실패: ' + name + '\n   ' + String(e.message).split('\n').join('\n   ')); } }

// ── ① FAQ 찾기 ──────────────────────────────────────────────────────────
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const blockOf = s => { const m = s.match(/\/\/ QNA_SEARCH_BEGIN\r?\n([\s\S]*?)\/\/ QNA_SEARCH_END/); return m && m[1]; };
const blk = blockOf(html);
if (!blk) throw new Error('index.html 에서 QNA_SEARCH 블록을 찾지 못했습니다.');
const { qnaNorm, qnaSearch } = new Function(blk + '\nreturn { qnaNorm, qnaSearch };')();
const seedCtx = {}; vm.runInNewContext(fs.readFileSync(path.join(root, '56_qna_guide.js'), 'utf8'), seedCtx);
const SEED_N = seedCtx.QNA_FAQ_SEED.length;
const faqs = () => seedCtx.QNA_FAQ_SEED.map((s, i) => ({ id: 'FQ-' + ('000' + (i + 1)).slice(-3), cat: s['분류'], q: s['질문'], alt: s['다른표현'], a: s['답'] }));
const top = (q, here) => qnaSearch(faqs(), q, here || []);

t('인사회계 QNA_SEARCH 블록과 같은 코드', () => {
  const hrPath = path.join(root, '..', 'sunrising-hr', 'index.html');
  if (!fs.existsSync(hrPath)) return;          // 인사회계 저장소가 옆에 없으면 건너뜀
  const norm = s => s.split(/\r?\n/).map(x => x.trim()).filter(Boolean).join('\n');
  assert.strictEqual(norm(blk), norm(blockOf(fs.readFileSync(hrPath, 'utf8'))));
});
t('시드: 25~70개, 칸이 다 있음', () => { assert.ok(SEED_N >= 25 && SEED_N <= 70, SEED_N); seedCtx.QNA_FAQ_SEED.forEach(f => ['분류', '질문', '다른표현', '답'].forEach(k => assert.ok(f[k], k))); });
t('안내서: 확인 필요 주석은 빠짐', () => { assert.ok(seedCtx.QNA_GUIDE.length > 3000); assert.ok(!/확인 필요|<!--/.test(seedCtx.QNA_GUIDE)); });
t('안내서·시드에 회원ID·전화·주민번호 꼴 없음', () => { const all = seedCtx.QNA_GUIDE + JSON.stringify(seedCtx.QNA_FAQ_SEED); assert.ok(!/(?<![A-Za-z])M\d{3,5}|01[016789]-?\d{3,4}-?\d{4}|\d{6}-[1-4]\d{6}/.test(all)); });
t('"월별기록 임시저장 이어 쓰기" → 후보가 나옴', () => { const r = top('월별기록 임시저장 이어서 쓰려면'); assert.ok(r.length >= 1); });
t('엉뚱한 글은 후보 없음', () => assert.deepStrictEqual(top('zxqv 점심 메뉴 추천'), []));
t('시드 분류는 왼쪽 메뉴 이름과 맞음(화면 가산점용)', () => {
  const labels = ['시작하기', '대시보드', '내 대시보드', '문서함', '회원', '회원 관리', '필수 서류 수합 현황', 'ISP 진행 현황', '애뉴얼 리포트', '소그룹·회의', '소그룹모임 일지', '사업 계획서·평가서', '개별지원', '가정방문', 'ISP', '월별기록', '자원봉사', '봉사일지 조회 및 기록', '설정', '업무 PC 관리', '도움말·질문'];
  const miss = faqs().filter(f => !String(f.cat).split('›').map(s => s.trim()).some(x => labels.includes(x) || /^(접속과 권한|화면 사용 기본|임시저장과 제출|결재|회원 서명)$/.test(x)));
  assert.strictEqual(JSON.stringify(miss.map(f => f.cat)), '[]');
});

// ── ② 서버 ──────────────────────────────────────────────────────────────
function makeEnv(opts) {
  opts = opts || {};
  const props = new Map(Object.entries(opts.props || {})), cache = new Map(), sheets = {}, calls = [], logs = [];
  const KST = d => new Date(d.getTime() + 9 * 3600 * 1000), p2 = n => ('0' + n).slice(-2);
  const Sheet = name => { const s = { name, rows: [[]], max: 1000 };
    s.getLastRow = () => { let l = 0; s.rows.forEach((r, i) => { if (r && r.some(v => v !== '' && v != null)) l = i + 1; }); return l; };
    s.getLastColumn = () => Math.max(...s.rows.map(r => (r || []).length), 1);
    s.getName = () => name; s.getMaxRows = () => s.max; s.insertRowsAfter = (_, n) => { s.max += n; }; s.setFrozenRows = () => {};
    s.getRange = (r, c, nr, nc) => { nr = nr || 1; nc = nc || 1;
      const g = { getValues: () => { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (s.rows[r - 1 + i] || [])[c - 1 + j]; row.push(v == null ? '' : v); } o.push(row); } return o; },
        setValues: vs => { vs.forEach((row, i) => row.forEach((v, j) => { (s.rows[r - 1 + i] = s.rows[r - 1 + i] || [])[c - 1 + j] = v; })); return g; },
        getValue: () => g.getValues()[0][0], setValue: v => g.setValues([[v]]),
        setNumberFormat: () => g, setFontWeight: () => g, setBackground: () => g, setFontColor: () => g };
      return g; };
    return s; };
  const memberSheet = Sheet('회원기초정보'); memberSheet.rows = [['회원ID', '이름', '이용상태']].concat((opts.members || []).map((n, i) => ['M' + (1001 + i), n, '이용']));
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = Sheet(n)) };
  const me = opts.noStaff ? null : opts.superNoEmp ? null : { 직원ID: opts.me || 'EMP99', 이름: '시험직원', 행정담당자: !!opts.admin };
  const ctx = vm.createContext({
    console: { log() {}, error: e => logs.push(String(e)) }, JSON, Math, Object, Array, String, Number, Date, RegExp, Set, Map, Error,
    Logger: { log: x => logs.push(String(x)) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => props.set(k, String(v)), deleteProperty: k => props.delete(k) }) },
    CacheService: { getScriptCache: () => ({ get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (alg, x, cs) => Array.from(require('crypto').createHash(alg).update(String(x), cs).digest()).map(b => (b > 127 ? b - 256 : b)), getUuid: () => require('crypto').randomUUID(), formatDate: (d, tz, f) => { const k = KST(d), Y = k.getUTCFullYear(), M = p2(k.getUTCMonth() + 1), D = p2(k.getUTCDate()), h = p2(k.getUTCHours()), mi = p2(k.getUTCMinutes());
      return f === 'yyyy-MM-dd HH' ? `${Y}-${M}-${D} ${h}` : f === 'yyyy-MM-dd HH:mm' ? `${Y}-${M}-${D} ${h}:${mi}` : `${Y}-${M}-${D}`; } },
    UrlFetchApp: { fetch: (url, o) => { calls.push({ url, o, body: JSON.parse(o.payload) }); const r = opts.reply ? opts.reply(calls.length) : { code: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify({ answer: 'ISP › 월별기록에서 씁니다.', found: true, refs: ['ISP › 월별기록'] }) }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5020, candidatesTokenCount: 30, thoughtsTokenCount: 10 } } };
      return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.body) }; } },
    // 서비스기록 쪽 대역
    _prop_: (k, d) => (props.has(k) && props.get(k) !== '' ? props.get(k) : (d === undefined ? '' : d)),
    safe_: fn => { try { return fn(); } catch (e) { return { _error: String(e) }; } },
    _ss_: () => ss, _memberSheet_: () => memberSheet,
    _getEmployees_: () => (opts.staffNames || []).map((n, i) => ({ 직원ID: 'EMP' + (10 + i), 이름: n })),
    _requireStaff_: () => { if (opts.noStaff) throw new Error('로그인이 필요합니다.'); return { superAdmin: !!opts.superAdmin, employee: me }; },
    _ownerOnly_: () => { if (!opts.owner) throw new Error('최고관리자만'); }
  });
  vm.runInContext('function _qnSafe_(v) { var t = v == null ? "" : String(v); return /^[=+\\-@]/.test(t) ? "\'" + t : t; }', ctx);          // 01_lib.js 로 옮긴 것(2026-12-17)
  ['55_qna.js', '56_qna_guide.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
  return { ctx, props, cache, sheets, calls, logs, run: code => vm.runInContext(code, ctx) };
}
const U = c => c.body.contents[0].parts[0].text, S = c => c.body.systemInstruction.parts[0].text;
const J = (env, code) => JSON.parse(env.run('JSON.stringify(' + code + ')'));
const logRows = env => { const s = env.sheets['질문기록']; return s ? s.rows.slice(1).filter(r => r && r[0]) : []; };
const H = ['기록ID', '일시', '화면', '질문', '처리', 'FAQID', 'AI답', '도움됨', '상태', '처리자ID', '처리일시', '입력토큰', '출력토큰'];
const MEMBERS = ['홍길동', '김수A', '이보람', '최영희B'], STAFF = ['박지원', '정민'];
const mk = (env, x) => J(env, '_qnMask_(' + JSON.stringify(x) + ')');

// 가리기
{
  const env = makeEnv({ members: MEMBERS, staffNames: STAFF });
  const cases = [
    ['홍길동 회원 월별기록은 어디서', '[회원] 회원 월별기록은 어디서'],
    ['홍 길동 씨 서명', '[회원] 씨 서명'],
    ['길동님 재사정', '[회원]님 재사정'],
    ['보람이가 쓴 소감', '[회원]이가 쓴 소감'],
    ['최영희B 와 최영희 기록', '[회원] 와 [회원] 기록'],
    ['김수 회원 출근', '[회원] 회원 출근'],
    ['김수가 서명 못함', '[회원]가 서명 못함'],
    ['김수님 상담', '[회원]님 상담'],
    ['박지원 팀장 결재', '[이름] 팀장 결재'],
    ['정민 선생님께 결재', '[이름] 선생님께 결재'],
    ['M0012 월별기록', '[회원ID] 월별기록'],
    ['EMP16 계정이 안 열려요', '[직원ID] 계정이 안 열려요'],
    ['010-1234-5678 로 전화', '[번호] 로 전화'],
    ['조현병 회원 클로자핀 복용 기록', '[건강정보] 회원 [건강정보] 복용 기록'],
    ['계좌 1234567890123 입력', '계좌 [번호] 입력'],
    ['생일 1990.01.02', '[날짜]']
  ];
  cases.forEach(([i, o]) => t('가림: ' + i, () => { const r = mk(env, i); assert.strictEqual(r.text, o); assert.strictEqual(r.masked, true); }));
  ['길동 거리에서', '김수정 프로그램', '지원금 신청', '정민원 처리', '월별기록 2026.12.24 제출', '결재 3단계', '임시저장 이어 쓰기', '보람찬 하루'].forEach(i =>
    t('그대로: ' + i, () => { const r = mk(env, i); assert.strictEqual(r.text, i); assert.strictEqual(r.masked, false); }));
  t('안내서·시드 글은 (이름 없이) 거의 그대로 — 건강·번호 규칙이 앱 글을 망치지 않음', () => {
    const e = makeEnv(); const g = seedCtx.QNA_GUIDE, r = mk(e, g);
    const diff = (r.text.match(/\[(번호|날짜|회원ID|직원ID|건강정보|메일)\]/g) || []);
    assert.ok(diff.length <= 2, '가려진 곳 ' + diff.length + '개: ' + diff.join(','));
  });
  t('명부를 못 읽어도 번호 가리기는 계속', () => { const e = makeEnv(); e.run('_memberSheet_ = function () { throw new Error("x"); }'); assert.strictEqual(mk(e, '010-1111-2222').text, '[번호]'); });
  t('주민번호 꼴은 막음', () => assert.ok(env.run('_qnPii_("900101-1234567")')));
}

// previewQna — 확인용: 기록·AI 호출 없음
{
  const env = makeEnv({ members: MEMBERS, staffNames: STAFF, props: { QNA_AI_KEY: 'k' } });
  const r = J(env, 'previewQna("박지원 월별기록 어디서 써요")');
  t('preview: 가린 글·masked·ready', () => { assert.strictEqual(r.success, true); assert.strictEqual(r.text, '[이름] 월별기록 어디서 써요'); assert.strictEqual(r.masked, true); assert.strictEqual(r.ready, true); });
  t('preview: AI 호출·기록 없음', () => { assert.strictEqual(env.calls.length, 0); assert.strictEqual(logRows(env).length, 0); assert.ok(!env.props.has('QNA_AI_USE')); });
  t('preview: 회원 이름·회원ID 가 있으면 막음(회원 질문 안 받음)', () => { ['홍길동 월별기록 어디서 써요', '이보람이가 출근했나요', 'M0012 서류'].forEach(q => { const o = J(env, 'previewQna(' + JSON.stringify(q) + ')'); assert.strictEqual(o.success, false, q); assert.strictEqual(o.blocked, true, q); assert.ok(/회원에 대한 질문/.test(o.message), q); }); });
  t('preview: 주민번호면 blocked', () => assert.strictEqual(J(env, 'previewQna("900101-1234567")').blocked, true));
  t('preview: 키 없으면 ready:false', () => assert.strictEqual(J(makeEnv(), 'previewQna("월별기록")').ready, false));
  t('preview: 하루 200번 제한', () => { const e = makeEnv(); for (let i = 0; i < 200; i++) e.run('previewQna("월별기록")'); assert.strictEqual(J(e, 'previewQna("월별기록")').success, false); });
  t('preview: 로그인 안 하면 막힘', () => assert.throws(() => makeEnv({ noStaff: true }).run('previewQna("월별")'), /로그인/));
}

// 시작·FAQ
{
  t('시작: 데이터 계정만', () => assert.throws(() => makeEnv().run('설정_질문답변시작()'), /최고관리자/));
  const env = makeEnv({ owner: true });
  env.run('설정_질문답변시작()');
  t('시작: 두 탭과 머리글·시드 사용=Y', () => { assert.deepStrictEqual(env.sheets['질문기록'].rows[0], H); const r = env.sheets['자주묻는질문'].rows.slice(1); assert.strictEqual(r.length, SEED_N); assert.ok(r.every(x => x[6] === 'Y')); });
  t('시작: 다시 실행해도 안 늘어남·로그에 키 값 없음', () => { env.run('설정_질문답변시작()'); assert.strictEqual(env.sheets['자주묻는질문'].rows.slice(1).length, SEED_N); assert.ok(/AI 키 없음/.test(env.logs.join('\n'))); });
  t('getQnaFaq: 직원용 모양', () => { const r = J(env, 'getQnaFaq()'); assert.strictEqual(r.items.length, SEED_N); assert.deepStrictEqual(Object.keys(r.items[0]).sort(), ['a', 'alt', 'cat', 'id', 'q']); });
}

// askQna
{
  const env = makeEnv({ owner: true, members: MEMBERS, staffNames: STAFF, props: { QNA_AI_KEY: 'sk-test-key' } });
  env.run('설정_질문답변시작()');
  const r = J(env, 'askQna("박지원 월별기록 010-1234-5678 어디서 써요?", "ISP › 월별기록")');
  const c = env.calls[0];
  t('askQna: 성공·sent 는 가린 글', () => { assert.strictEqual(r.success, true); assert.strictEqual(r.found, true); assert.strictEqual(r.sent, '[이름] 월별기록 [번호] 어디서 써요?'); assert.ok(/^QL-[0-9a-f]{12}$/.test(r.logId)); });
  t('호출: 제미나이·키 머리글·JSON 형식', () => {
    assert.ok(c.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent'));
    assert.strictEqual(c.o.headers['x-goog-api-key'], 'sk-test-key'); assert.ok(!c.url.includes('sk-test-key'));
    assert.deepStrictEqual(c.body.generationConfig.responseSchema.required, ['answer', 'found', 'refs']);
  });
  t('호출: 지시문 + 서비스기록 안내서 + FAQ, 회원 이름 없음', () => { const s1 = S(c); assert.ok(/서비스기록 앱/.test(s1) && /<guide>/.test(s1) && /<\/faq>$/.test(s1)); const all = JSON.stringify(c.body); ['박지원', '1234-5678'].forEach(x => assert.ok(!all.includes(x), x)); });
  t('호출: question 은 가린 글', () => assert.ok(U(c).startsWith('<question>[이름] 월별기록 [번호] 어디서 써요?</question>')));
  t('화면 칸도 가린다', () => { const e = makeEnv({ members: MEMBERS, props: { QNA_AI_KEY: 'k' } }); e.run('askQna("월별기록", "회원 › 홍길동")'); assert.ok(U(e.calls[0]).includes('회원 › [회원]')); assert.ok(!JSON.stringify(logRows(e)).includes('홍길동')); });
  t('기록: 직원ID·이름 없음, 가린 글', () => { const rows = logRows(env); assert.strictEqual(rows.length, 1); const all = JSON.stringify(rows); assert.ok(!all.includes('EMP99') && !all.includes('박지원')); assert.strictEqual(rows[0][4], 'AI답'); assert.strictEqual(rows[0][12], '40'); });
  t('차단: 주민번호면 AI 안 부르고 가린 글만 기록', () => { const n = env.calls.length, b = J(env, 'askQna("홍길동 900101-1234567", "홈")'); assert.strictEqual(b.blocked, true); assert.strictEqual(env.calls.length, n); const x = logRows(env).pop(); assert.strictEqual(x[4], '차단'); assert.ok(!x[3].includes('홍길동') && !x[3].includes('1234567')); });
  t('회원 질문: AI 안 부르고 기록·횟수도 안 남김', () => { const e = makeEnv({ members: MEMBERS, props: { QNA_AI_KEY: 'k' } }); const o = J(e, 'askQna("홍길동 이번 달 월별기록 썼나요", "홈")'); assert.strictEqual(o.blocked, true); assert.ok(/회원에 대한 질문/.test(o.message)); assert.strictEqual(e.calls.length, 0); assert.strictEqual(logRows(e).length, 0); assert.ok(!e.props.has('QNA_AI_USE')); });
  t('지시문: 회원 질문은 답하지 않게', () => assert.ok(/특정 회원에 대한 질문/.test(env.run('QN_AI_SYSTEM'))));
  t('키 없음 → 준비 안 됨(횟수 안 씀)', () => { const e = makeEnv(); const o = J(e, 'askQna("월별기록", "홈")'); assert.ok(/준비되지 않았/.test(o.message)); assert.ok(!e.props.has('QNA_AI_USE')); });
  t('하루 한 사람 10번', () => { const e = makeEnv({ props: { QNA_AI_KEY: 'k' } }); let last; for (let i = 0; i < 11; i++) last = J(e, 'askQna("월별 ' + i + '", "홈")'); assert.strictEqual(e.calls.length, 10); assert.ok(/10번/.test(last.message)); });
  t('직원 줄 없는 최고관리자는 SA 로 셈', () => { const e = makeEnv({ superAdmin: true, superNoEmp: true, props: { QNA_AI_KEY: 'k' } }); assert.strictEqual(J(e, 'askQna("월별", "홈")').success, true); assert.ok(JSON.parse(e.props.get('QNA_AI_USE')).per.SA === 1); });
  t('429 → 바쁨, 키·질문이 오류 로그에 없음', () => { const e = makeEnv({ props: { QNA_AI_KEY: 'sk-secret' }, reply: () => ({ code: 429, body: { error: { status: 'RESOURCE_EXHAUSTED' } } }) }); const o = J(e, 'askQna("비밀 질문", "홈")'); assert.ok(/바쁩/.test(o.message)); assert.ok(!e.logs.join('').includes('sk-secret') && !e.logs.join('').includes('비밀 질문')); });
  t('found=false → AI모름', () => { const e = makeEnv({ props: { QNA_AI_KEY: 'k' }, reply: () => ({ code: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify({ answer: '없음', found: false, refs: [] }) }] }, finishReason: 'STOP' }] } }) }); const o = J(e, 'askQna("점심 메뉴", "홈")'); assert.strictEqual(o.found, false); assert.strictEqual(logRows(e)[0][4], 'AI모름'); });
  t('rateQna: 한 번만', () => { const o = J(env, 'askQna("임시저장 어디", "홈")'); assert.strictEqual(J(env, 'rateQna(' + JSON.stringify(o.logId) + ', "Y")').success, true); assert.strictEqual(J(env, 'rateQna(' + JSON.stringify(o.logId) + ', "N")').kept, true); });
}

// logQnaFaqHit
{
  const e = makeEnv({ owner: true, members: MEMBERS }); e.run('설정_질문답변시작()');
  t('logQnaFaqHit: 이름·화면 가려 기록', () => { assert.strictEqual(J(e, 'logQnaFaqHit("홍길동 서명", "회원 › 홍길동", "FQ-001")').success, true); const x = logRows(e)[0]; assert.strictEqual(x[4], 'FAQ'); assert.ok(!JSON.stringify(x).includes('홍길동')); });
  t('logQnaFaqHit: 없는 FAQ·로그인 안 함은 조용히 실패', () => { assert.strictEqual(J(e, 'logQnaFaqHit("a", "홈", "FQ-999")').success, false); assert.strictEqual(J(makeEnv({ noStaff: true }), 'logQnaFaqHit("a","홈","FQ-001")').success, false); });
  t('하루 기록 60번', () => { for (let i = 0; i < 65; i++) e.run('logQnaFaqHit("서명", "홈", "FQ-001")'); assert.strictEqual(logRows(e).length, 60); });
}

// 관리
{
  t('관리: 일반 직원은 막힘', () => { const n = makeEnv(); ['listQnaFaqAll()', 'saveQnaFaq({q:"a",a:"b"})', 'listQnaLog({})', 'setQnaLogState("QL-000000000000","버림")', 'promoteQnaLog("QL-000000000000")'].forEach(c => assert.throws(() => n.run(c), /최고관리자와 행정담당자/, c)); });
  t('관리: 행정담당자·최고관리자는 됨', () => { assert.strictEqual(J(makeEnv({ admin: true }), 'listQnaFaqAll()').success, true); assert.strictEqual(J(makeEnv({ superAdmin: true, superNoEmp: true }), 'listQnaFaqAll()').success, true); });
  const e = makeEnv({ owner: true, admin: true, members: MEMBERS, staffNames: STAFF, props: { QNA_AI_KEY: 'k' } }); e.run('설정_질문답변시작()');
  t('saveQnaFaq: 회원·직원 이름·번호가 든 글은 거절', () => {
    ['홍길동 회원은', '박지원 팀장에게', '010-1234-5678', 'M0012'].forEach(x => { const r = J(e, 'saveQnaFaq({q:"질문",a:' + JSON.stringify('답 ' + x) + ',use:"Y"})'); assert.strictEqual(r.success, false, x); assert.ok(/개인정보/.test(r.message)); });
  });
  t('saveQnaFaq: 진단·약 이름은 안내에 쓰일 수 있어 막지 않음', () => assert.strictEqual(J(e, 'saveQnaFaq({q:"약 목록에 클로자핀 넣기",a:"설정 › 약물 목록에서",use:"N"})').success, true));
  t('saveQnaFaq: 새 ID·수정자ID', () => { const r = J(e, 'saveQnaFaq({q:"새 질문",a:"새 답",use:"Y"})'); const n = r.items[r.items.length - 1]; assert.ok(/^FQ-\d{3}$/.test(n.id)); assert.strictEqual(e.sheets['자주묻는질문'].rows.slice(-1)[0][8], 'EMP99'); });
  const o = J(e, 'askQna("새 질문을 해 봅니다 서명패드", "설정")');
  t('promoteQnaLog: 초안 사용=N, 직원에게 안 보임', () => { const r = J(e, 'promoteQnaLog(' + JSON.stringify(o.logId) + ')'); const d = r.items[r.items.length - 1]; assert.strictEqual(d.use, 'N'); assert.strictEqual(d.src, o.logId); assert.ok(!J(e, 'getQnaFaq()').items.some(x => x.id === d.id)); });
  t('setQnaLogState: 처리자ID', () => { const o2 = J(e, 'askQna("또 다른 질문", "홈")'); assert.strictEqual(J(e, 'setQnaLogState(' + JSON.stringify(o2.logId) + ', "버림")').success, true); assert.strictEqual(logRows(e).find(r => r[0] === o2.logId)[9], 'EMP99'); });
  t('수식 막기', () => { const r = J(e, 'saveQnaFaq({q:"=1+1",a:"@a",use:"N"})'); assert.strictEqual(r.items[r.items.length - 1].q, '=1+1'); assert.strictEqual(e.sheets['자주묻는질문'].rows.slice(-1)[0][3], "'=1+1"); });
  t('머리글이 바뀌면 멈춤', () => { const e2 = makeEnv({ owner: true, admin: true }); e2.run('설정_질문답변시작()'); e2.sheets['자주묻는질문'].rows[0][1] = '엉뚱'; assert.throws(() => e2.run('getQnaFaq()'), /칸 순서가 바뀌었습니다/); });
}

// 화면·rpc
{
  const auth = fs.readFileSync(path.join(root, '51_auth.js'), 'utf8');
  const allow = auth.slice(auth.indexOf('var _RPC_ALLOW_LIST_'), auth.indexOf('];', auth.indexOf('var _RPC_ALLOW_LIST_')));
  const used = [...new Set([...html.matchAll(/(?:run|runQuiet|_qaBg|_qmCall)\('((?:get|preview|ask|rate|log|list|save|set|promote)Qna\w*)'/g)].map(m => m[1]))];
  t('화면이 부르는 Q&A 함수는 모두 허용 목록에', () => { assert.ok(used.length >= 10, used.join(',')); used.forEach(f => assert.ok(allow.includes("'" + f + "'"), f)); });
  t('rpc: 질문 기록 호출은 결재함 기억을 지우지 않음', () => { assert.ok(/_RPC_QNA_\[name\] === true/.test(auth)); ['askQna', 'rateQna', 'logQnaFaqHit'].forEach(f => assert.ok(new RegExp(f + ': true').test(auth), f)); });
  t('화면: 보내기 전 확인 단계(previewQna → askQna)', () => { assert.ok(html.includes("runQuiet('previewQna'")); assert.ok(html.includes('이대로 보내기')); assert.ok(html.includes("runQuiet('askQna', pv.q")); });
  t('화면: 답은 글자로만(unsafeHTML 안 씀)', () => { const seg = html.slice(html.indexOf('_renderQa() {'), html.indexOf('_qmState()')); assert.ok(!/unsafeHTML|innerHTML/.test(seg)); });
  t('화면: Q&A 관리 메뉴는 최고관리자·행정담당자만', () => assert.ok(html.includes("(b.superAdmin || this.me?.행정담당자) ? [{ label: 'Q&A 관리'")));
}

// 건의함 보내기
{
  const URL_ = 'https://script.google.com/macros/s/TEST/exec', KEY = 'I01.secretvalue123';
  const okReply = () => ({ code: 200, body: { ok: true, id: 'IB-261210-001' } });
  const mkEnv = o => makeEnv(Object.assign({ owner: true, members: MEMBERS, staffNames: STAFF, props: { QNA_AI_KEY: 'k', QNA_INBOX_URL: URL_, QNA_INBOX_KEY: KEY }, reply: undefined }, o));
  // 건의함 쪽 호출만 따로 받는 환경: AI 호출은 기본 답, 건의함 주소로 가는 호출은 inboxReply
  const mkIb = (o, inboxReply) => { const env = mkEnv(Object.assign({}, o, { reply: undefined })); const orig = env.ctx.UrlFetchApp.fetch; env.ib = []; env.ctx.UrlFetchApp.fetch = (url, opt) => { if (url === URL_) { env.ib.push(JSON.parse(opt.payload)); const r = (inboxReply || okReply)(env.ib.length); return { getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) }; } return orig(url, opt); }; return env; };
  const ask = (env, q) => J(env, 'askQna(' + JSON.stringify(q || '월별기록 서명 박지원 팀장 결재') + ', "ISP › 월별기록")');
  // AI 가 모른다고 답하게 하는 환경
  const unk = () => ({ code: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify({ answer: '없음', found: false, refs: [] }) }] }, finishReason: 'STOP' }] } });
  const mkUnknown = (o, ir) => { const env = mkIb(Object.assign({}, o), ir); const f = env.ctx.UrlFetchApp.fetch; env.ctx.UrlFetchApp.fetch = (url, opt) => { if (url === URL_) return f(url, opt); const r = unk(); return { getResponseCode: () => 200, getContentText: () => JSON.stringify(r.body) }; }; env.run('0'); env.calls.length = 0; return env; };

  // 답 돌려받기·AI 실패 기록(2026-12-23)
  t('AI 실패: 가린 질문을 AI실패 로 남기고 건의함에 보낼 수 있음', () => {
    const env = mkIb(); const f = env.ctx.UrlFetchApp.fetch; env.ctx.UrlFetchApp.fetch = (url, opt) => url === URL_ ? f(url, opt) : { getResponseCode: () => 503, getContentText: () => '{}' };
    const a = ask(env); assert.strictEqual(a.success, false); assert.ok(a.logId); assert.strictEqual(logRows(env)[0][4], 'AI실패'); assert.ok(!JSON.stringify(logRows(env)).includes('박지원'));
    const r = J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')'); assert.strictEqual(r.success, true); assert.strictEqual(r.src, a.logId);
  });
  t('AI 키가 없어도 건의함이 있으면 질문을 남기고 이어 줌, 둘 다 없으면 예전 안내', () => {
    const env = mkEnv({ props: { QNA_INBOX_URL: URL_, QNA_INBOX_KEY: KEY } }); const pv = J(env, 'previewQna("월별기록 어디서 써요")'); assert.strictEqual(pv.ready, true); assert.strictEqual(pv.ai, false);
    const a = ask(env, '월별기록 어디서 써요'); assert.strictEqual(a.found, false); assert.ok(a.logId); assert.strictEqual(env.calls.length, 0);
    const e2 = mkEnv({ props: {} }); assert.strictEqual(J(e2, 'previewQna("월별기록 어디서 써요")').ready, false); assert.ok(/준비되지/.test(ask(e2, '월별기록 어디서 써요').message));
  });
  t('getQnaAnswers: 접수ID·원기록ID 만 보내고 물어본 것의 답만 돌려줌', () => {
    const env = mkIb({}, () => ({ code: 200, body: { ok: true, items: [{ id: 'IB-261210-001', answer: 'ISP › 월별기록에서 씁니다.', at: '2026-12-24' }, { id: 'IB-261210-009', answer: '남의 답' }] } }));
    const r = J(env, 'getQnaAnswers([{ id: "IB-261210-001", src: "QL-000000000001" }, { id: "x", src: "y" }])');
    assert.deepStrictEqual(r.items, [{ id: 'IB-261210-001', answer: 'ISP › 월별기록에서 씁니다.', at: '2026-12-24' }]);
    assert.deepStrictEqual(env.ib[0].items, [{ id: 'IB-261210-001', src: 'QL-000000000001' }]); assert.deepStrictEqual(Object.keys(env.ib[0]).sort(), ['inst', 'items', 'key', 'op']);
    assert.strictEqual(J(mkIb({}, () => ({ code: 200, body: 'html' })), 'getQnaAnswers([{ id: "IB-261210-001", src: "QL-000000000001" }])').success, false);
  });
  t('getQnaFaq: 시트가 없으면 시작 FAQ 를 스스로 넣고, 두 번째는 시트를 다시 고치지 않음', () => {
    const e = makeEnv({ owner: false }); assert.strictEqual(J(e, 'getQnaFaq()').items.length, SEED_N); assert.ok(e.sheets['질문기록']);
    const R = e.sheets['자주묻는질문'].rows; R[1][5] = '바뀐 답'; e.run('_qnDropCache_()'); assert.strictEqual(J(e, 'getQnaFaq()').items[0].a, '바뀐 답');
  });
  t('답은 질문에만: 제안·오류 안내에는 답 이야기가 없고, 이어 쓴 질문은 답못함 으로 감', () => {
    const go = k => { const env = mkIb(); const r = J(env, 'sendQnaReport("월별기록 저장이 어디 있어요", ' + JSON.stringify(k) + ', "ISP")'); return [r, env.ib[0] && env.ib[0].kind]; };
    ['제안', '오류'].forEach(k => { const [r, sent] = go(k); assert.strictEqual(r.success, true); assert.strictEqual(sent, k); assert.ok(!/답/.test(r.message), r.message); });
    const [r, sent] = go('질문'); assert.strictEqual(r.success, true); assert.strictEqual(sent, '답못함'); assert.ok(/내가 보낸 질문/.test(r.message)); assert.strictEqual(go('기타')[0].success, false);
  });
  t('화면: 내가 보낸 질문은 찾기 첫 화면에만, 이름에 검색어(qa.q)를 쓰지 않음', () => {
    const h = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
    assert.strictEqual(h.split('this._qaMineBox()').length - 1, 1); assert.ok(/q\.length < 2 \? this\._qaMineBox\(\)/.test(h));
    const m = h.match(/this\._qaMineAdd\(r, '질문', [^;]*;/); assert.ok(m); assert.ok(!/qa\.q\b/.test(m[0]));
    assert.ok(/if \(rp\.kind === '질문'\) this\._qaMineAdd\(/.test(h)); assert.strictEqual(h.split('this._qaMineAdd(').length - 1, 2);
  });
  t('init: 속성 둘 다 있어야 inbox true', () => {
    assert.strictEqual(J(mkEnv(), 'getQnaFaq()').inbox, true);
    assert.strictEqual(J(makeEnv({ owner: true }), 'getQnaFaq()').inbox, false);
    assert.strictEqual(J(makeEnv({ owner: true, props: { QNA_INBOX_URL: URL_ } }), 'getQnaFaq()').inbox, false);
    assert.strictEqual(J(makeEnv({ owner: true, props: { QNA_INBOX_KEY: KEY } }), 'getQnaFaq()').inbox, false);
  });
  t('꺼져 있으면 보내기 함수 모두 안 보내고 막음', () => {
    const e = makeEnv({ owner: true, props: { QNA_AI_KEY: 'k' } }); e.run('설정_질문답변시작()'); const n = e.calls.length;
    assert.strictEqual(J(e, 'sendQnaInbox("QL-000000000000")').success, false);
    assert.strictEqual(J(e, 'previewQnaReport("화면이 느려요")').success, false);
    assert.strictEqual(J(e, 'sendQnaReport("화면이 느려요", "오류", "홈")').success, false);
    assert.strictEqual(e.calls.length, n);
  });
  t('sendQnaInbox: AI모름 줄을 본인이 보냄 — 가린 글만, 이름·ID 없음', () => {
    const env = mkUnknown(); env.run('설정_질문답변시작()');
    const a = ask(env); assert.strictEqual(a.found, false);
    const r = J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')');
    assert.strictEqual(r.success, true); assert.ok(/접수 IB-261210-001/.test(r.message));
    assert.strictEqual(env.ib.length, 1); const p = env.ib[0];
    assert.deepStrictEqual(Object.keys(p).sort(), ['app', 'inst', 'key', 'kind', 'screen', 'srcId', 'text', 'ver']);
    assert.strictEqual(p.inst, 'I01'); assert.strictEqual(p.key, KEY); assert.strictEqual(p.app, '서비스기록'); assert.strictEqual(p.kind, '답못함'); assert.strictEqual(p.srcId, a.logId);
    assert.strictEqual(p.text, '월별기록 서명 [이름] 팀장 결재'); assert.strictEqual(p.screen, 'ISP › 월별기록'); assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(p.ver));
    const body = JSON.stringify(p); ['박지원', '정민', '시험직원', 'EMP99', 'EMP10', '홍길동'].forEach(x => assert.ok(!body.includes(x), x));
  });
  t('sendQnaInbox: 기록에 직원ID 안 씀(캐시에만)', () => { const env = mkUnknown(); env.run('설정_질문답변시작()'); const a = ask(env); assert.ok(!JSON.stringify(logRows(env)).includes('EMP99')); assert.strictEqual(env.cache.get('qnown:' + a.logId), 'EMP99'); });
  t('sendQnaInbox: 도움됨=N 인 AI답 줄도 가능', () => {
    const env = mkIb(); env.run('설정_질문답변시작()'); const a = ask(env, '임시저장 어디'); assert.strictEqual(a.found, true);
    assert.strictEqual(J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')').success, false);          // 아직 처리=AI답·도움됨 빈칸 → 안 됨
    env.run('rateQna(' + JSON.stringify(a.logId) + ', "N")');
    assert.strictEqual(J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')').success, true);
  });
  t('sendQnaInbox: 처리 정상(AI답·Y)이면 거절·안 보냄', () => {
    const env = mkIb(); env.run('설정_질문답변시작()'); const a = ask(env, '임시저장 어디'); env.run('rateQna(' + JSON.stringify(a.logId) + ', "Y")');
    const r = J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')'); assert.strictEqual(r.success, false); assert.strictEqual(env.ib.length, 0);
  });
  t('sendQnaInbox: 본인 줄이 아니면 거절', () => {
    const env = mkUnknown(); env.run('설정_질문답변시작()'); const a = ask(env);
    env.run('_requireStaff_ = function () { return { superAdmin: false, employee: { 직원ID: "EMP77", 이름: "다른직원" } }; }');
    const r = J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')'); assert.strictEqual(r.success, false); assert.strictEqual(env.ib.length, 0);
  });
  t('sendQnaInbox: 캐시 만료면 안내 문구·안 보냄', () => {
    const env = mkUnknown(); env.run('설정_질문답변시작()'); const a = ask(env); env.cache.delete('qnown:' + a.logId);
    const r = J(env, 'sendQnaInbox(' + JSON.stringify(a.logId) + ')'); assert.strictEqual(r.success, false); assert.strictEqual(r.message, "시간이 지나 보낼 수 없습니다. '제안·오류 신고'에 적어 주세요."); assert.strictEqual(env.ib.length, 0);
  });
  t('sendQnaInbox: 없는 기록ID·엉뚱한 형식·로그인 안 함', () => {
    const env = mkIb(); assert.strictEqual(J(env, 'sendQnaInbox("QL-aaaaaaaaaaaa")').success, false); assert.strictEqual(J(env, 'sendQnaInbox("../x")').success, false); assert.strictEqual(env.ib.length, 0);
    assert.throws(() => mkEnv({ noStaff: true }).run('sendQnaInbox("QL-aaaaaaaaaaaa")'), /로그인/);
  });
  t('previewQnaReport: 가린 글, 회원 이름·주민번호는 막음', () => {
    const env = mkIb();
    const r = J(env, 'previewQnaReport("박지원 팀장이 결재가 안 보여요 010-1234-5678")'); assert.strictEqual(r.success, true); assert.strictEqual(r.text, '[이름] 팀장이 결재가 안 보여요 [번호]'); assert.strictEqual(r.masked, true);
    assert.strictEqual(J(env, 'previewQnaReport("홍길동 회원 화면이 이상해요")').blocked, true);
    assert.strictEqual(J(env, 'previewQnaReport("900101-1234567")').blocked, true);
    assert.strictEqual(env.ib.length, 0);
  });
  t('sendQnaReport: 서버가 다시 가려 보냄·srcId 는 R+무작위·종류 검사', () => {
    const env = mkIb(); const r = J(env, 'sendQnaReport("박지원 님 결재선이 틀려요 jung@x.org", "오류", "홈 › 박지원")');
    assert.strictEqual(r.success, true); const p = env.ib[0];
    assert.strictEqual(p.kind, '오류'); assert.ok(/^R[0-9a-f]{12}$/.test(p.srcId)); assert.strictEqual(p.text, '[이름] 님 결재선이 틀려요 [메일]'); assert.strictEqual(p.screen, '홈 › [이름]');
    ['박지원', 'jung@x.org', 'EMP99', '시험직원'].forEach(x => assert.ok(!JSON.stringify(p).includes(x), x));
    assert.strictEqual(J(env, 'sendQnaReport("좋은 제안", "칭찬", "홈")').success, false);
    assert.strictEqual(J(env, 'sendQnaReport("홍길동 회원 기록이", "제안", "홈")').success, false);
    assert.strictEqual(J(env, 'sendQnaReport("900101-1234567", "제안", "홈")').success, false);
    assert.strictEqual(env.ib.length, 1);
  });
  t('신고 사진: 가린 사진은 본문 맨 앞에, 확인·모양·크기 검사, 못 전하면 알림', () => {
    const J1 = '/9j/' + 'A'.repeat(4000);
    const go = (img, reply) => { const env = mkIb({}, reply); let raw = ''; const f = env.ctx.UrlFetchApp.fetch; env.ctx.UrlFetchApp.fetch = (u, o) => { if (u === URL_) raw = o.payload; return f(u, o); }; return [J(env, 'sendQnaReport("저장이 안 돼요", "오류", "홈", ' + JSON.stringify(img) + ')'), raw, env]; };
    let [r, raw] = go({ b64: J1, ok: true }, () => ({ code: 200, body: { ok: true, id: 'IB-1231-001', shot: true } }));
    assert.strictEqual(r.success, true); assert.ok(/사진 포함/.test(r.message)); assert.ok(raw.startsWith('{"shot":"/9j/')); assert.strictEqual(JSON.parse(raw).text, '저장이 안 돼요');
    [r] = go({ b64: J1, ok: true }, () => ({ code: 200, body: { ok: true, id: 'IB-1231-001', shot: false } })); assert.strictEqual(r.success, true); assert.ok(/사진은 전달되지 않았습니다/.test(r.message));
    [{ b64: J1 }, { b64: J1, ok: 'y' }, { b64: 'iVBORw0KGgo', ok: true }, { b64: '/9j/<x>', ok: true }, { ok: true }, { b64: '/9j/' + 'A'.repeat(1200000), ok: true }].forEach(x => { const [q, w] = go(x); assert.strictEqual(q.success, false); assert.strictEqual(w, ''); });
    [r, raw] = go(null); assert.strictEqual(r.success, true); assert.ok(!('shot' in JSON.parse(raw))); assert.ok(!/사진/.test(r.message));
  });
  t('화면 새로 열기: 안쪽 틀만 다시 읽지 않고 앱 주소로 창 전체를', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), auth = fs.readFileSync(path.join(root, '51_auth.js'), 'utf8');
    assert.ok(!/[^(]location\.reload\(\)/.test(html)); assert.ok(/window\.open\(u, '_top'\)/.test(html)); assert.ok(auth.includes("'getAppUrl'") && /getAppUrl: true/.test(auth));
  });
  t('sendQnaReport: 500자까지만', () => { const env = mkIb(); env.run('sendQnaReport("가".repeat(700), "제안", "홈")'); assert.strictEqual(env.ib[0].text.length, 500); });
  t('하루 한 사람 5건·그 뒤 안내', () => { const env = mkIb(); let last; for (let i = 0; i < 6; i++) last = J(env, 'sendQnaReport("제안 ' + i + '", "제안", "홈")'); assert.strictEqual(env.ib.length, 5); assert.ok(/5건/.test(last.message)); });
  t('하루 기관 30건', () => {
    const env = mkIb(); const d = env.run('_qnToday_()'); env.props.set('QNA_INBOX_USE', JSON.stringify({ date: d, total: 30 }));
    const r = J(env, 'sendQnaReport("제안", "제안", "홈")'); assert.strictEqual(r.success, false); assert.ok(/30건/.test(r.message)); assert.strictEqual(env.ib.length, 0);
  });
  t('받는 쪽 거절 code 별 문구', () => {
    const msgs = { PII: /개인정보로 보이는 내용이 있어 보내지 않았습니다\. 화면 이름과 날짜로 적어 주세요\./, KEY: /연결/, OFF: /닫혀/, LIMIT: /횟수/, DUP: /이미/, SIZE: /길어/, BAD: /보낼 수 없는/, ERR: /문제/ };
    Object.keys(msgs).forEach(c => { const env = mkIb({}, () => ({ code: 200, body: { ok: false, code: c } })); const r = J(env, 'sendQnaReport("제안", "제안", "홈")'); assert.strictEqual(r.success, false); assert.ok(msgs[c].test(r.message), c + ' ' + r.message); assert.ok(!/IB-/.test(r.message)); });
  });
  t('응답 파싱 실패·네트워크 오류 → 보내지 못했습니다', () => {
    const e1 = mkIb({}, () => ({ code: 200, body: '<html>oops' })); assert.strictEqual(J(e1, 'sendQnaReport("제안", "제안", "홈")').message, '보내지 못했습니다. 잠시 뒤 다시 해 주세요.');
    const e2 = mkIb(); const orig = e2.ctx.UrlFetchApp.fetch; e2.ctx.UrlFetchApp.fetch = (u, o) => { if (u === URL_) throw new Error('net'); return orig(u, o); };
    assert.strictEqual(J(e2, 'sendQnaReport("제안", "제안", "홈")').message, '보내지 못했습니다. 잠시 뒤 다시 해 주세요.');
  });
  t('요청 모양: post·json·muteHttpExceptions·followRedirects', () => {
    const env = mkIb(); let seen; const f = env.ctx.UrlFetchApp.fetch; env.ctx.UrlFetchApp.fetch = (u, o) => { if (u === URL_) seen = o; return f(u, o); };
    env.run('sendQnaReport("제안", "제안", "홈")'); assert.strictEqual(seen.method, 'post'); assert.strictEqual(seen.contentType, 'application/json'); assert.strictEqual(seen.muteHttpExceptions, true); assert.strictEqual(seen.followRedirects, true);
  });
  t('rpc 허용 목록·화면 연결', () => {
    const auth = fs.readFileSync(path.join(root, '51_auth.js'), 'utf8');
    ['sendQnaInbox', 'previewQnaReport', 'sendQnaReport'].forEach(f => { assert.ok(auth.includes("'" + f + "'"), f); assert.ok(new RegExp(f + ': true').test(auth), f); assert.ok(html.includes("'" + f + "'"), f); });
    const seg = html.slice(html.indexOf('_renderQa() {'), html.indexOf('_qmState()'));
    assert.ok(/qa\.inbox/.test(seg) && /<select/.test(seg) && /제안·오류 신고/.test(seg) && /건의함에 보내기/.test(seg) && /미리 보기/.test(seg));
  });
  t('검색어는 AI 질문으로 가지 않음', () => {
    const a = html.indexOf('_qaPreview() {'), b = html.indexOf('_qaRate(v) {'), seg = html.slice(a, b);
    assert.ok(a > 0 && b > a && /qa\.ask/.test(seg) && !/qa\.q\b/.test(seg));
    assert.strictEqual(html.split("'askQna'").length, 2); assert.strictEqual(html.split("'previewQna'").length, 2);
  });
}

// 동기화_시드FAQ — 이미 만든 시트에 바뀐 시드를 반영(직원이 고친 줄은 그대로)
{
  const mkSync = () => { const e = makeEnv({ owner: true }); e.run('설정_질문답변시작()'); return e; };
  const rowsOf = e => e.sheets['자주묻는질문'].rows;
  t('동기화: 데이터 계정만', () => assert.throws(() => makeEnv().run('동기화_시드FAQ()'), /최고관리자/));
  t('동기화: 시드 줄은 고치고, 직원이 고친 줄·같은 질문은 건드리지 않고, 번호가 겹치면 한 번만 덧붙이고, 두 번째는 변화 없음', () => {
    const e = mkSync(), R = rowsOf(e), seed = seedCtx.QNA_FAQ_SEED;
    R.length = 1 + 34;                                                    // 예전에 34개만 넣었던 시트처럼
    R[1][5] = '옛 답';                                                   // FQ-001: 시드 줄, 답이 옛것
    R[2][5] = '직원이 고친 답'; R[2][8] = 'EMP7'; R[2][9] = '2026-12-01 09:00';  // FQ-002: 직원이 고침
    R[3][3] = '옛 질문 문구';                                            // FQ-003: 시드 줄, 질문 문구가 바뀌기 전 → 번호로 찾음
    R[4][3] = seed[3]['질문'] + ' (직원 수정)'; R[4][8] = 'EMP7';         // FQ-004: 직원이 질문을 고침 → 같은 질문이 없어 새로 덧붙음
    R.push(['FQ-035', 35, '기타', '직원이 FAQ로 옮긴 다른 질문', '', '답', 'Y', 'QL-0123456789ab', 'EMP5', '2026-12-02 10:00']);  // 35번 자리를 이미 차지한 줄
    e.run('_qnDropCache_()');
    e.run('동기화_시드FAQ()');
    const body = R.slice(1).filter(r => r && r[0]), by = id => body.find(r => r[0] === id);
    assert.strictEqual(by('FQ-001')[5], seed[0]['답']); assert.ok(by('FQ-001')[9]);
    assert.strictEqual(by('FQ-002')[5], '직원이 고친 답'); assert.strictEqual(by('FQ-002')[9], '2026-12-01 09:00'); assert.strictEqual(by('FQ-002')[8], 'EMP7');
    assert.strictEqual(by('FQ-003')[3], seed[2]['질문']);
    assert.strictEqual(by('FQ-004')[3], seed[3]['질문'] + ' (직원 수정)');
    assert.strictEqual(by('FQ-035')[3], '직원이 FAQ로 옮긴 다른 질문');
    for (let i = 35; i <= SEED_N; i++) assert.strictEqual(body.filter(r => r[3] === seed[i - 1]['질문']).length, 1, '시드 ' + i);
    assert.strictEqual(body.filter(r => r[3] === seed[3]['질문']).length, 1);   // 4번 시드는 직원이 고친 줄과 별개로 한 번 덧붙음
    const added = body.filter(r => r[8] === '시드' && Number(r[0].slice(3)) > 35);
    assert.ok(added.every(r => r[6] === 'Y'));
    const snap = JSON.stringify(R);
    e.run('동기화_시드FAQ()');
    assert.strictEqual(JSON.stringify(R), snap);                         // 두 번째는 아무것도 바뀌지 않음
    assert.ok(e.logs.some(x => /시드 FAQ 동기화/.test(x)));
  });
}

// ── 2026-12-28 건의함 연결 신청(붙여 넣기 없음) ──────────────────────────────
{
  const crypto = require('crypto'), sha = x => crypto.createHash('sha256').update(x).digest('hex'), HOME = /^https:\/\/script\.google\.com\/macros\/s\/AKfycb[\w-]{60,}\/exec$/;
  // st.v = 받는 쪽이 join-check 에 주는 답
  const on = (o, st) => { const e = makeEnv(Object.assign({ reply: () => ({ code: 200, body: {} }) }, o)); e.run("_instName_ = function () { return '가나다 센터'; };"); e.st = st || { join: { ok: true, state: 'wait' }, v: { ok: true, state: 'wait' } }; e.sent = [];
    e.ctx.UrlFetchApp.fetch = (url, x) => { const b = JSON.parse(x.payload); e.sent.push({ url, b }); const r = b.op === 'join' ? e.st.join : e.st.v; if (r === 'net') throw new Error('x'); return { getResponseCode: () => 200, getContentText: () => (typeof r === 'string' ? r : JSON.stringify(r)) }; }; return e; };
  const TOP = { superAdmin: true }, ask = e => J(e, 'requestQnaInboxLink()'), look = e => J(e, 'getQnaInboxLink()');
  t('연결 신청: 지문만 보내고, 화면에는 확인 번호만(비밀값은 어디에도 안 나감)', () => {
    const e = on(TOP), r = ask(e), j = JSON.parse(e.props.get('QNA_JOIN')); assert.strictEqual(r.on, false); assert.strictEqual(r.state, 'wait');
    assert.ok(HOME.test(e.sent[0].url)); assert.deepStrictEqual(e.sent[0].b, { op: 'join', rid: j.rid, hash: sha(j.sec), name: '가나다 센터', app: '서비스기록' });
    assert.strictEqual(r.wait.code, ('000' + parseInt(sha(j.sec).slice(0, 6), 16) % 10000).slice(-4)); assert.ok(!JSON.stringify([r, e.sent, e.logs]).includes(j.sec)); assert.ok(!e.props.has('QNA_INBOX_KEY')); assert.strictEqual(J(e, 'getQnaFaq()').inbox, false);
  });
  t('연결 신청: 두 번 눌러도 같은 신청', () => { const e = on(TOP), a = ask(e), b = ask(e); assert.strictEqual(a.wait.code, b.wait.code); assert.strictEqual(e.sent[0].b.rid, e.sent[1].b.rid); });
  t('연결 신청: 못 보냈거나 거절이면 남기지 않고 안내', () => { [[{ ok: false, code: 'LIMIT' }, /내일/], [{ ok: false, code: 'BAD' }, /잠시 뒤/], ['net', /잠시 뒤/], ['<html>', /잠시 뒤/]].forEach(([v, re]) => { const e = on(TOP, { join: v }), r = ask(e); assert.strictEqual(r.success, false); assert.ok(re.test(r.message)); assert.ok(!e.props.has('QNA_JOIN')); }); });
  t('승인되면 화면을 열 때 이어지고, 그 열쇠로 보냄', () => {
    const e = on(TOP); ask(e); const sec = JSON.parse(e.props.get('QNA_JOIN')).sec; assert.strictEqual(look(e).state, 'wait'); e.st.v = { ok: true, state: 'on', inst: 'I02' };
    const r = look(e); assert.deepStrictEqual([r.on, r.inst, r.state, r.wait], [true, 'I02', 'on', null]); assert.ok(HOME.test(e.props.get('QNA_INBOX_URL'))); assert.strictEqual(e.props.get('QNA_INBOX_KEY'), 'I02.' + sec); assert.ok(!e.props.has('QNA_JOIN'));
    const n = e.sent.length; look(e); assert.strictEqual(e.sent.length, n, '이어진 뒤에는 묻지 않음'); assert.strictEqual(ask(e).on, true); assert.strictEqual(e.sent.length, n);
  });
  t('승인 뒤 직원이 도움말을 열어도 이어지고, 기다리는 동안은 10분에 한 번만 물음', () => {
    const e = on(TOP); J(e, 'getQnaFaq()'); assert.strictEqual(e.sent.length, 0, '신청이 없으면 묻지 않음'); ask(e); J(e, 'getQnaFaq()'); J(e, 'getQnaFaq()'); assert.strictEqual(e.sent.length, 2); e.cache.clear(); e.st.v = { ok: true, state: 'on', inst: 'I02' }; assert.strictEqual(J(e, 'getQnaFaq()').inbox, true);
    const f = on(TOP); ask(f); f.cache.clear(); f.st.v = 'net'; assert.strictEqual(J(f, 'getQnaFaq()').success, true); assert.ok(f.props.has('QNA_JOIN'));
  });
  t('거절·사라진 신청은 지우고, 통신 오류·이상한 답은 그대로 둠', () => {
    [{ ok: true, state: 'no' }, { ok: false, code: 'NONE' }, { ok: false, code: 'KEY' }, { ok: false, code: 'OFF' }].forEach(v => { const e = on(TOP); ask(e); e.st.v = v; const r = look(e); assert.strictEqual(r.state, 'no'); assert.strictEqual(r.wait, null); assert.ok(!e.props.has('QNA_JOIN')); });
    ['net', '<html>', { ok: false, code: 'ERR' }, { ok: true, state: 'on', inst: 'zz' }].forEach(v => { const e = on(TOP); ask(e); e.st.v = v; const r = look(e); assert.strictEqual(r.state, 'err'); assert.ok(r.wait && !r.on); });
  });
  t('끊기·신청 취소: 모두 지움', () => { const e = on(TOP); ask(e); assert.strictEqual(J(e, 'clearQnaInboxLink()').wait, null); ask(e); e.st.v = { ok: true, state: 'on', inst: 'I02' }; look(e); assert.strictEqual(J(e, 'clearQnaInboxLink()').on, false); ['QNA_INBOX_KEY', 'QNA_INBOX_URL', 'QNA_JOIN'].forEach(k => assert.ok(!e.props.has(k))); });
  t('연결 권한: 신청·끊기는 맨 위 관리자만, 행정담당자는 보기만(받는 쪽에 묻지 않음), 일반 직원은 막힘', () => {
    const a = on({ admin: true }); a.props.set('QNA_JOIN', JSON.stringify({ rid: 'J' + 'a'.repeat(16), sec: 'b'.repeat(64), at: '2026-12-28' })); assert.strictEqual(look(a).can, false); assert.strictEqual(a.sent.length, 0);
    [a, on({})].forEach(e => { ['requestQnaInboxLink()', 'clearQnaInboxLink()'].forEach(c => assert.throws(() => e.run(c), /최고관리자/)); assert.strictEqual(e.sent.length, 0); }); assert.throws(() => on({}).run('getQnaInboxLink()'));
  });
}

console.log('통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
