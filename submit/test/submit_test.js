const assert = require('assert'), fs = require('fs'), path = require('path'); const { makeEnv } = require('./harness');
const env = makeEnv({ 데이터_SS_ID: 'SS1', 기관명: '시험복지관', 기관주소: '시험시 시험로 1', 기관전화: '000-0000' }); const C = env.ctx;
env.load(['00_config.js', '02_forms.js', '05_pdf.js', '01_submit.js', '99_main.js', '04_setup.js']);
let n = 0; const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.log('실패:', name, '\n ', e.message); process.exitCode = 1; } };
const SIG = 'data:image/png;base64,' + 'A'.repeat(200);
const head = C.REQ_HEAD_;
function addReq(o) {
  const sh = C._reqSheet_(); const row = head.map(h => (o[h] == null ? '' : o[h]));
  const r = sh.getLastRow() + 1; sh.getRange(r, 1, 1, head.length).setValues([row]); return o['요청ID'];
}
const tok = () => require('crypto').randomBytes(16).toString('hex');
const base = (서류, extra) => Object.assign({ 요청ID: tok(), 회원ID: 'M0001', 회원명: '홍길동', 서류, 연도: 2026, 상태: '대기', 받는방식: '문자', 만료일시: Date.now() + 86400000, 표시JSON: JSON.stringify({ 활동기간: '2025.03.04 ~ 현재 (1년 8개월)', 담당직원: '김담당' }) }, extra || {});
const get = (t) => { const sh = C._reqSheet_(), hm = C._headerMap_(sh), v = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues().filter(r => r[0] === t)[0], o = {}; Object.keys(hm).forEach(k => o[k] = v[hm[k]]); return o; };

ok('rpc 허용목록', () => { assert.throws(() => C.rpc('_findReq_', ['x']), /허용되지/); assert.throws(() => C.rpc('subSubmitX', []), /허용되지/); assert.throws(() => C.rpc('설정_초기화', []), /허용되지/); });
ok('12자 짧은 열쇠도 열리고, 이상한 모양은 거부', () => {
  const t = 'k' + require('crypto').randomBytes(8).toString('hex').slice(0, 11).replace(/[^a-z0-9]/g, 'a'); assert.ok(/^[a-z][a-z0-9]{11}$/.test(t), t);
  const a = addReq(base('가족협약서', { 요청ID: t })); assert.strictEqual(C.subOpen(a).상태, '열림'); assert.strictEqual(C.subSubmit(a, { 동의: true, 보호자성명: '홍', 관계: '부' }, SIG).success, true);
  ['1' + 'a'.repeat(11), 'A' + 'a'.repeat(11), 'a'.repeat(10), 'a'.repeat(13), 'a'.repeat(11) + '-'].forEach(x => assert.strictEqual(C.subOpen(x).상태, '없음', x));
});
ok('없는 링크', () => { assert.strictEqual(C.subOpen('zz').상태, '없음'); assert.strictEqual(C.subOpen(tok()).상태, '없음'); });
ok('doGet 은 올바른 열쇠만 심는다', () => {
  const t = tok(); assert.strictEqual(JSON.parse(C.doGet({ parameter: { t } }).tpl.tokenJson), t);
  assert.strictEqual(JSON.parse(C.doGet({ parameter: { t: '"><script>' } }).tpl.tokenJson), ''); assert.strictEqual(JSON.parse(C.doGet({}).tpl.tokenJson), '');
});
ok('열기: 서류별 양식·표시', () => {
  const a = addReq(base('재등록신청서')), d = C.subOpen(a);
  assert.strictEqual(d.상태, '열림'); assert.strictEqual(d.회원명, '홍길동'); assert.strictEqual(d.표시.담당직원, '김담당'); assert.ok(d.양식.서문); assert.strictEqual(d.변동항목.length, 6);
  assert.ok(!('연락처' in d) && !('생성자ID' in d), '받는 사람 정보가 나가면 안 됨');
});
ok('상태별 열기', () => {
  assert.strictEqual(C.subOpen(addReq(base('가족협약서', { 상태: '취소' }))).상태, '취소');
  assert.strictEqual(C.subOpen(addReq(base('가족협약서', { 만료일시: Date.now() - 1 }))).상태, '만료');
  assert.strictEqual(C.subOpen(addReq(base('가족협약서', { 만료일시: '' }))).상태, '만료');
  const s = C.subOpen(addReq(base('가족협약서', { 상태: '제출', 제출일시: '2026-11-25 10:00:00' }))); assert.strictEqual(s.상태, '제출됨'); assert.strictEqual(s.제출일, '2026-11-25');
});
ok('가족협약서 제출', () => {
  const a = addReq(base('가족협약서')); const A = { 동의: true, 보호자성명: '홍어머니', 관계: '모' };
  assert.ok(/동의/.test(C.subSubmit(a, { ...A, 동의: false }, SIG).message));
  assert.ok(/성명/.test(C.subSubmit(a, { ...A, 보호자성명: ' ' }, SIG).message));
  assert.ok(/관계/.test(C.subSubmit(a, { ...A, 관계: '이모' }, SIG).message));
  assert.ok(/직접/.test(C.subSubmit(a, { ...A, 관계: '기타(직접 입력)', 관계기타: '' }, SIG).message));
  assert.ok(/서명/.test(C.subSubmit(a, A, 'x').message)); assert.ok(/서명/.test(C.subSubmit(a, A, 'data:image/png;base64,' + 'A'.repeat(46000)).message));
  assert.strictEqual(get(a).상태, '대기', '실패한 제출은 저장되지 않음');
  const r = C.subSubmit(a, A, SIG); assert.strictEqual(r.success, true); assert.ok(r.요약.some(x => /홍어머니 \(모\)/.test(x)));
  const g = get(a); assert.strictEqual(g.상태, '제출'); assert.strictEqual(g.제출방식, '문자'); assert.ok(g.PDF파일ID, 'PDF 연결'); assert.ok(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(g.제출일시)); assert.deepStrictEqual(JSON.parse(g.제출JSON), { 동의: true, 보호자성명: '홍어머니', 관계: '모', 관계기타: '' });
  assert.strictEqual(C.subSubmit(a, A, SIG).이미, true, '두 번째 제출 막힘'); assert.strictEqual(C.subOpen(a).상태, '제출됨');
});
ok('개인정보 동의서', () => {
  const a = addReq(base('개인정보동의서')), A = { 생년월일: '1980-05-17', 수집이용: '아니오', 민감정보: '예', 제3자제공: '예' };
  assert.ok(/생년월일/.test(C.subSubmit(a, { ...A, 생년월일: '1980-02-31' }, SIG).message)); assert.ok(/생년월일/.test(C.subSubmit(a, { ...A, 생년월일: '2999-01-01' }, SIG).message)); assert.ok(/수집/.test(C.subSubmit(a, { ...A, 수집이용: '' }, SIG).message)); assert.ok(/제공/.test(C.subSubmit(a, { ...A, 제3자제공: 'x' }, SIG).message));
  assert.ok(/민감정보/.test(C.subSubmit(a, { ...A, 민감정보: '' }, SIG).message), '세 번째 질문도 답해야 제출'); assert.ok(/민감정보/.test(C.subSubmit(a, { ...A, 민감정보: undefined }, SIG).message)); assert.strictEqual(get(a).상태, '대기');
  const r = C.subSubmit(a, A, SIG); assert.strictEqual(r.success, true); assert.ok(r.요약.some(x => /수집·이용: 아니오/.test(x))); assert.ok(r.요약.some(x => /민감정보: 예/.test(x)));
  assert.strictEqual(get(a).제출JSON, JSON.stringify({ 생년월일: '1980-05-17', 수집이용: '아니오', 민감정보: '예', 제3자제공: '예' }));
  const doc = env.log.docs[env.log.docs.length - 1]; assert.ok(doc.paras.some(p => /☑ 아니오/.test(p.t)), '아니오 답이 PDF 에 보임'); assert.strictEqual(doc.paras.filter(p => /☑ 예|☑ 아니오/.test(p.t)).length, 3, '세 답 모두 PDF 에'); assert.ok(doc.paras.some(p => /1980년 5월 17일/.test(p.t)));
});
ok('재등록 신청서 + PDF', () => {
  const a = addReq(base('재등록신청서', { 받는방식: '패드' })), chg = (v) => ['주치의/병원', '결혼유무', '거주지/연락처', '취업여부', '신체건강', '기 타'].map((x, i) => ({ 항목: x, 변경: i === 2 ? '있음' : '없음', 내용: i === 2 ? v : '' }));
  assert.ok(/목적/.test(C.subSubmit(a, { 활동목적: ' ', 변동: chg('이사') }, SIG).message)); assert.ok(/바뀐 내용/.test(C.subSubmit(a, { 활동목적: '계속', 변동: chg('') }, SIG).message)); assert.ok(/골라/.test(C.subSubmit(a, { 활동목적: '계속', 변동: chg('이사').slice(0, 3) }, SIG).message));
  const r = C.subSubmit(a, { 활동목적: '계속 활동하고 싶습니다', 변동: chg('서울시 이사') }, SIG); assert.strictEqual(r.success, true); assert.ok(r.요약.some(x => /거주지\/연락처/.test(x)));
  const g = get(a); assert.strictEqual(g.제출방식, '패드'); const doc = env.log.docs[env.log.docs.length - 1]; assert.strictEqual(doc.images, 1, '서명 그림만(로고는 기본 꺼짐)'); assert.ok(doc.paras.some(p => /김담당/.test(p.t))); assert.ok(!doc.paras.some(p => /소속부서|월별만남/.test(p.t))); assert.ok(doc.paras.some(p => /서울시 이사/.test(p.t)));
  const f = env.log.files[env.log.files.length - 1]; assert.ok(/회원서류\/홍길동\(M0001\)/.test(f.folder), f.folder); assert.ok(/^재등록신청서_2026_홍길동\(M0001\)_/.test(f.blob.name)); assert.strictEqual(env.log.sharing.length > 0, true);
});
ok('기한 지난·취소 요청은 제출 거부', () => {
  assert.ok(/기한/.test(C.subSubmit(addReq(base('가족협약서', { 만료일시: Date.now() - 5 })), { 동의: true, 보호자성명: 'a', 관계: '부' }, SIG).message));
  assert.ok(/취소/.test(C.subSubmit(addReq(base('가족협약서', { 상태: '취소' })), { 동의: true, 보호자성명: 'a', 관계: '부' }, SIG).message));
});
ok('새 PDF 양식: 서류별 내용이 들어가고, 실패하면 단순 양식으로 대신', () => {
  const full = (doc, ...xs) => xs.forEach(x => assert.ok(doc.paras.some(p => p.t.includes(x)), '없음: ' + x + ' / ' + doc.paras.map(p => p.t).join('|').slice(0, 300)));
  let a = addReq(base('가족협약서')); C.subSubmit(a, { 동의: true, 보호자성명: '홍어머니', 관계: '모' }, SIG); let doc = env.log.docs[env.log.docs.length - 1];
  full(doc, '협 약 서', '홍길동', '1. 회원이 정신과 치료와 약 복용', '☑ 위 내용을 모두 읽었고 동의합니다', '홍어머니', '모'); assert.strictEqual(doc.images, 1, '서명만');
  a = addReq(base('개인정보동의서')); C.subSubmit(a, { 생년월일: '1980-05-17', 수집이용: '아니오', 민감정보: '예', 제3자제공: '예' }, SIG); doc = env.log.docs[env.log.docs.length - 1];
  full(doc, '개인정보 수집 및 이용 동의서', '동의자 성명', '1980년 5월 17일', '☐ 예      ☑ 아니오', '☑ 예      ☐ 아니오', '동의인', '2. 수집 항목', '8. 민감정보 처리', '9. 제3자 제공', '6. 동의를 거부할 권리'); assert.ok(!doc.paras.some(p => /※/.test(p.t)), '옛 안내 문장 없음'); assert.strictEqual(doc.images, 1);
  a = addReq(base('재등록신청서')); C.subSubmit(a, { 활동목적: '계속하고 싶습니다', 변동: ['주치의/병원', '결혼유무', '거주지/연락처', '취업여부', '신체건강', '기 타'].map((x, i) => ({ 항목: x, 변경: i === 2 ? '있음' : '없음', 내용: i === 2 ? '서울시 이사' : '' })) }, SIG); doc = env.log.docs[env.log.docs.length - 1];
  full(doc, '시험복지관 재등록 신청서', '활동기간', '담당 직원', '김담당', '계속하고 싶습니다', '서울시 이사', '위와 같이 시험복지관 재등록을 신청합니다.', '신청인'); assert.strictEqual(doc.images, 1);
  const orig = C._pdfLayout_; C._pdfLayout_ = () => { throw new Error('API 오류 시험'); }; a = addReq(base('가족협약서')); const r = C.subSubmit(a, { 동의: true, 보호자성명: '홍', 관계: '부' }, SIG); C._pdfLayout_ = orig;
  assert.strictEqual(r.PDF, true, '새 양식이 실패해도 PDF 는 만들어진다'); doc = env.log.docs[env.log.docs.length - 1]; full(doc, '협약서', '제출:');
});
ok('PDF 가 2쪽이면 간격을 줄여 다시 만든다', () => {
  C.__pages = [2, 2, 1]; const a = addReq(base('재등록신청서')); const before = env.log.docs.length;
  C.subSubmit(a, { 활동목적: '긴 답변', 변동: ['주치의/병원', '결혼유무', '거주지/연락처', '취업여부', '신체건강', '기 타'].map(x => ({ 항목: x, 변경: '없음', 내용: '' })) }, SIG);
  assert.ok(env.log.docs.length - before >= 3, '3번 만들었어야 함: ' + (env.log.docs.length - before)); C.__pages = [];
  assert.strictEqual(C._Q_(10, 20), 13, '2쪽,2쪽,1쪽 → 세 번째(간격 0.3)에서 멈춤'); C._PDF_Z_ = 1; assert.strictEqual(C._Q_(10, 20), 20);
});
ok('PDF 실패는 제출을 잃지 않고 재시도로 만든다', () => {
  const a = addReq(base('가족협약서')); const orig = C.DocumentApp.create; C.DocumentApp.create = () => { throw new Error('문서 서버 오류'); };
  const r = C.subSubmit(a, { 동의: true, 보호자성명: '홍', 관계: '부' }, SIG); C.DocumentApp.create = orig;
  assert.strictEqual(r.success, true); assert.strictEqual(r.PDF, false); let g = get(a); assert.strictEqual(g.상태, '제출'); assert.ok(/PDF 만들기 실패/.test(g.처리메모)); assert.ok(!g.PDF파일ID);
  const t = C._retryPdf_(); assert.ok(t.시도 >= 1 && t.성공 >= 1); g = get(a); assert.ok(g.PDF파일ID); assert.strictEqual(g.처리메모, '');
});
ok('점검', () => { const o = C._checkInfo_(); assert.ok(o.요청수 > 5); assert.strictEqual(o.PDF없는제출, 1, '시험이 직접 넣은 제출 줄 하나만 PDF 없음'); });
ok('기관명이 서류 문구·제목에 들어가고 {기관명} 이 남지 않는다', () => {
  ['가족협약서', '개인정보동의서', '재등록신청서'].forEach(k => { const d = C.subOpen(addReq(base(k))); const j = JSON.stringify(d.양식); assert.ok(!/\{기관명\}/.test(j), k); assert.ok(j.includes('시험복지관'), k); });
  assert.ok(C.subOpen(addReq(base('개인정보동의서'))).양식.서문.startsWith('시험복지관은 '), '받침 있는 이름 → 은');
  const old = C.CONFIG.기관명; C.CONFIG.기관명 = '시험센터'; assert.ok(C.subOpen(addReq(base('개인정보동의서'))).양식.서문.startsWith('시험센터는 '), '받침 없는 이름 → 는'); C.CONFIG.기관명 = '';
  assert.ok(C.subOpen(addReq(base('가족협약서'))).양식.부제.startsWith('기관 '), '이름이 비면 기관'); C.CONFIG.기관명 = old;
  assert.ok(!/\uD0DC\uD654|\uD574\uC0D8|\uAD11\uD3C9\uB85C|2040/.test(JSON.stringify(C._FORMS_)), '서류 원문에 특정 기관 이름이 없음');
});
ok('푸터: 주소·전화가 있으면 두 줄, 비면 그 줄을 뺀다', () => {
  const a = addReq(base('가족협약서')); assert.strictEqual(JSON.stringify(C.subOpen(a).푸터), JSON.stringify(['시험복지관 · 시험시 시험로 1', '전화 000-0000']));
  env.props.기관전화 = ''; assert.strictEqual(JSON.stringify(C.subOpen(a).푸터), JSON.stringify(['시험복지관 · 시험시 시험로 1'])); env.props.기관주소 = ''; assert.strictEqual(JSON.stringify(C.subOpen(a).푸터), JSON.stringify(['시험복지관']));
  env.props.기관주소 = '시험시 시험로 1'; env.props.기관전화 = '000-0000';
});
ok('화면(index.html): 제목·메타에 기관명, 로고 그림·특정 기관 글자 없음', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'); assert.ok(!/hs-logo|base64,iVBOR|\uD0DC\uD654|\uD574\uC0D8|2040/.test(html));
  const v = { orgName: '시험복지관', footJson: JSON.stringify(C._formFoot_()), tokenJson: '""' };
  const out = html.replace(/<\?!?=([\s\S]*?)\?>/g, (m, ex) => String(new Function('orgName', 'footJson', 'tokenJson', 'return ' + ex)(v.orgName, v.footJson, v.tokenJson)));
  assert.ok(/<title>시험복지관 서류 제출<\/title>/.test(out)); assert.ok(/name="org" content="시험복지관"/.test(out));
  const d = C.doGet({}); assert.strictEqual(d.tpl.orgName, '시험복지관'); assert.strictEqual(d.tpl.footJson, JSON.stringify(C._formFoot_())); assert.strictEqual(C.CONFIG.APP_TITLE, '시험복지관 서류 제출');
});
ok('없는 열쇠로 제출을 계속 시도해도 올바른 링크의 제출은 막히지 않는다', () => {
  let blocked = 0; for (let i = 0; i < 205; i++) { try { C.subSubmit(tok(), {}, SIG); } catch (e) { blocked++; assert.ok(/너무 많아요/.test(e.message)); } }
  assert.ok(blocked >= 4, '없는 열쇠는 한도 뒤 막힘: ' + blocked);
  const a = addReq(base('가족협약서')); const r = C.subSubmit(a, { 동의: true, 보호자성명: '홍', 관계: '부' }, SIG); assert.strictEqual(r.success, true, '올바른 링크는 그대로 제출됨');
});
ok('PDF 로고는 기본 꺼짐, LOGO_FILE_ID 가 있으면 드라이브 그림을 넣고, 못 읽어도 PDF 는 만든다', () => {
  const sub1 = (x) => { const a = addReq(base('가족협약서')); const r = C.subSubmit(a, { 동의: true, 보호자성명: '홍', 관계: '부' }, SIG); assert.strictEqual(r.PDF, true); return env.log.docs[env.log.docs.length - 1]; };
  assert.strictEqual(sub1().images, 1, '기본: 서명만');
  env.props.LOGO_FILE_ID = 'LOGOID'; let doc = sub1(); assert.strictEqual(doc.images, 2); assert.ok(doc.imageBlobs.some(b => b && b.logoOf === 'LOGOID')); assert.ok(doc.lastImage.h > 0, '크기 지정');
  env.props.LOGO_FILE_ID = 'NOLOGO'; assert.strictEqual(sub1().images, 1, '못 읽으면 로고만 뺌'); delete env.props.LOGO_FILE_ID;
});
ok('PDF 폴더 이름과 재등록 서문(기관명)', () => {
  const a = addReq(base('재등록신청서')); C.subSubmit(a, { 활동목적: '계속', 변동: ['주치의/병원', '결혼유무', '거주지/연락처', '취업여부', '신체건강', '기 타'].map(x => ({ 항목: x, 변경: '없음', 내용: '' })) }, SIG);
  const doc = env.log.docs[env.log.docs.length - 1]; assert.ok(doc.paras.some(p => p.t.startsWith('시험복지관은 회원이 1년마다')), '서문이 02_forms.js 에서 옴');
  assert.ok(/^서비스기록_PDF\//.test(env.log.files[env.log.files.length - 1].folder), env.log.files[env.log.files.length - 1].folder);
  assert.strictEqual(C.PDF_ROOT_FOLDER_NAME, '서비스기록_PDF');
});
ok('재등록 담당 직원: 화면 입력 저장·옛 요청 값 대체·PDF', () => {
  const chg = ['주치의/병원', '결혼유무', '거주지/연락처', '취업여부', '신체건강', '기 타'].map(x => ({ 항목: x, 변경: '없음', 내용: '' }));
  let a = addReq(base('재등록신청서')); assert.strictEqual(C.subSubmit(a, { 활동목적: '계속', 담당직원: '  이직원  ', 변동: chg }, SIG).success, true);
  assert.strictEqual(JSON.parse(get(a).제출JSON).담당직원, '이직원'); assert.ok(env.log.docs[env.log.docs.length - 1].paras.some(p => p.t === '이직원'));
  a = addReq(base('재등록신청서', { 표시JSON: JSON.stringify({ 월별만남직원: '옛직원' }) })); assert.strictEqual(C.subOpen(a).표시.담당직원, '옛직원', '옛 요청 값도 미리 채움');
  C.subSubmit(a, { 활동목적: '계속', 변동: chg }, SIG); assert.ok(env.log.docs[env.log.docs.length - 1].paras.some(p => p.t === '옛직원'));
  assert.ok(!('소속부서' in JSON.parse(get(a).제출JSON)) && !('월별만남직원' in JSON.parse(get(a).제출JSON)));
});
ok('서류양식 시트 덮어쓰기: 시트 없으면 기본 문구, 읽기만으로는 시트를 만들지 않음', () => {
  const cache = C.CacheService.getScriptCache(); cache.remove('formovr'); assert.ok(!env.sheets['서류양식']);
  const d = C.subOpen(addReq(base('가족협약서'))); assert.ok(d.양식.조항[0].startsWith('회원이 정신과 치료')); assert.ok(!env.sheets['서류양식'], '읽기 경로에서 시트를 만들지 않음');
  assert.strictEqual(C._formOf_('없는서류'), null);
});
ok('서류양식 시트: 일부 칸만 바꾸고 나머지는 기본, {기관명}·{회원명} 동작, 길이·글자 정리', () => {
  const sh = C._ss_().insertSheet('서류양식'); const hd = ['서류', '칸', '순서', '문구']; sh.getRange(1, 1, 1, 4).setValues([hd]);
  const rows = [
    ['가족협약서', '서문', '', '{회원명} 님 가족입니다. {기관명}과 함께합니다. {회원명}'],
    ['가족협약서', '조항', 2, '둘째 조항 {회원명}'], ['가족협약서', '조항', 1, '첫째 조항 <b>{기관명}</b>'],
    ['개인정보동의서', '질문2', '', '민감정보 질문 바꿈'], ['개인정보동의서', '질문3제목', '', '9. 제공'],
    ['개인정보동의서', '항목제목', 2, '2. 둘째 제목'], ['개인정보동의서', '항목제목', 1, '1. 첫째 제목'],
    ['개인정보동의서', '항목줄', 1, '첫째-가'], ['개인정보동의서', '항목줄', 2, '둘째-가'], ['개인정보동의서', '항목줄', 1, '첫째-나 {회원명}'],
    ['재등록신청서', '신청문', '', 'x'.repeat(900)], ['재등록신청서', '제목', '', '   '], ['엉뚱한서류', '제목', '', '무시'], ['재등록신청서', '모르는칸', '', '무시'], ['재등록신청서', '인사작게', '', 'a\u0001b']
  ]; sh.getRange(2, 1, rows.length, 4).setValues(rows); C.CacheService.getScriptCache().remove('formovr');
  let d = C.subOpen(addReq(base('가족협약서'))).양식;
  assert.strictEqual(d.서문, '{회원명} 님 가족입니다. 시험복지관과 함께합니다. {회원명}', '서문의 {회원명} 은 화면이 굵게 채움'); assert.strictEqual(JSON.stringify(d.조항), JSON.stringify(['첫째 조항 <b>시험복지관</b>', '둘째 조항 홍길동'])); assert.strictEqual(d.제목, '협약서', '안 적은 칸은 기본'); assert.ok(d.동의문.startsWith('위 내용을'));
  d = C.subOpen(addReq(base('개인정보동의서'))).양식; assert.strictEqual(d.질문2.문장, '민감정보 질문 바꿈'); assert.ok(d.질문2.제목.startsWith('8.'), '질문 제목은 기본'); assert.strictEqual(d.질문3.제목, '9. 제공'); assert.ok(d.질문1.문장.startsWith('위 1·2번'));
  assert.strictEqual(JSON.stringify(d.항목), JSON.stringify([{ 제목: '1. 첫째 제목', 줄: ['첫째-가', '첫째-나 홍길동'] }, { 제목: '2. 둘째 제목', 줄: ['둘째-가'] }]));
  d = C.subOpen(addReq(base('재등록신청서'))).양식; assert.strictEqual(d.신청문.length, 600, '길이 제한'); assert.ok(d.제목.includes('재등록 신청서'), '빈 문구는 기본'); assert.strictEqual(d.인사작게, 'ab', '제어문자 제거'); assert.strictEqual(d.모르는칸, undefined);
  // PDF 도 같은 문구
  const a = addReq(base('가족협약서')); C.subSubmit(a, { 동의: true, 보호자성명: '홍', 관계: '부' }, SIG); const doc = env.log.docs[env.log.docs.length - 1];
  assert.ok(doc.paras.some(p => p.t === '1. 첫째 조항 <b>시험복지관</b>'), 'PDF 는 글자 그대로'); assert.ok(doc.paras.some(p => p.t === '홍길동'), '서문의 회원 이름');
  // 1분 캐시 — 시트를 고쳐도 캐시가 남아 있는 동안은 그대로, 지우면 반영
  sh.getRange(2, 4).setValue('바뀐 서문'); assert.ok(C.subOpen(addReq(base('가족협약서'))).양식.서문.includes('님 가족입니다')); C.CacheService.getScriptCache().remove('formovr'); assert.strictEqual(C.subOpen(addReq(base('가족협약서'))).양식.서문, '바뀐 서문');
  // 시트를 못 읽으면 기본 문구
  C.CacheService.getScriptCache().remove('formovr'); const orig = C._ss_; C._ss_ = () => { throw new Error('시트 오류'); }; assert.ok(C._formOf_('가족협약서').서문.startsWith('저는 '), '시트 오류여도 서류는 열림'); C._ss_ = orig; C.CacheService.getScriptCache().remove('formovr');
});
ok('설정_서류양식시트: 편집기에서만, 기본 문구를 채우고, 이미 있으면 건드리지 않음', () => {
  delete env.sheets['서류양식']; C._SS_CACHE_ = {};
  assert.throws(() => C.rpc('설정_서류양식시트', []), /허용되지/);
  const old = C.Session; C.Session = { getActiveUser: () => ({ getEmail: () => '' }), getEffectiveUser: () => ({ getEmail: () => 'o@x' }) }; assert.throws(() => C.설정_서류양식시트(), /편집기에서만/); assert.ok(!env.sheets['서류양식'], '익명이면 만들지 않음');
  C.Session = { getActiveUser: () => ({ getEmail: () => 'o@x' }), getEffectiveUser: () => ({ getEmail: () => 'o@x' }) }; C.설정_서류양식시트(); C.Session = old;
  const g = env.sheets['서류양식']._grid; assert.strictEqual(JSON.stringify(g[0]), JSON.stringify(['서류', '칸', '순서', '문구'])); assert.ok(g.length > 30); assert.ok(g.some(r => r[0] === '개인정보동의서' && r[1] === '항목줄' && r[2] === 3));
  const want = JSON.stringify(C._formDefaultRows_()); assert.strictEqual(JSON.stringify(g.slice(1)), want);
  C.CacheService.getScriptCache().remove('formovr');
  ['가족협약서', '개인정보동의서', '재등록신청서'].forEach(k => assert.deepStrictEqual(JSON.parse(JSON.stringify(C.subOpen(addReq(base(k))).양식)), JSON.parse(JSON.stringify((() => { const o = C._formOf_(k, '홍길동'); return o; })())), k + ': 채운 기본 문구와 같음'));
  g[1][3] = '손으로 고침'; C.설정_서류양식시트 && (C.Session = { getActiveUser: () => ({ getEmail: () => 'o@x' }), getEffectiveUser: () => ({ getEmail: () => 'o@x' }) }); C.설정_서류양식시트(); C.Session = old; assert.strictEqual(g[1][3], '손으로 고침', '이미 내용이 있으면 그대로');
  delete env.sheets['서류양식']; C._SS_CACHE_ = {}; C.CacheService.getScriptCache().remove('formovr');
});
console.log(n + '개 통과');
