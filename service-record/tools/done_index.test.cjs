// node tools/done_index.test.cjs — 문서함 완료 탭 '완료문서요약'(92_inbox_done.js)과 예전 방식(일지 시트 훑기)이 같은 결과를 내는지,
//   낮의 한 줄 반영·낡은 요약 되돌리기, 통계 대시보드 현황캐시(75_insight.js)가 키별로 자기 줄만 바꾸는지 시험한다. 가짜 시트 — 구글 없이.
//   가짜 구글 환경은 저장소 밖 sunrising-common-tests/harness.js 를 쓴다(없으면 건너뜀).
const path = require('path'), fs = require('fs');
const HP = process.env.HARNESS_PATH || path.join(__dirname, '..', '..', '..', 'sunrising-common-tests', 'harness.js');
if (!fs.existsSync(HP)) { console.log('harness.js 가 없어 건너뜀: ' + HP); process.exit(0); }
const { loadProject } = require(HP);
let fail = 0, pass = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; if (!ok) console.log('FAIL ' + name + ' got=' + String(JSON.stringify(got)).slice(0, 400) + ' want=' + String(JSON.stringify(want)).slice(0, 400)); };

const J = (state, line, upd) => JSON.stringify({ state, cursor: line.length, updatedAt: upd || '2026-12-01 10:00:00', line });
const L = (...ids) => ids.map(id => ({ empId: id, name: '이름' + id }));
const sheets = {
  '세션': [['세션ID', '라벨', '프로그램명', '프로그램코드', '일시', '결재JSON', '결재상태', '작성자', '작성자명', '생성일시'],
    ['S1', '노래방_1201', '노래방', 'P1', '2026-12-01', J('진행', L('E1', 'E2')), '결재대기', 'E1', '이름E1', ''],
    ['S2', '노래방_1102', '노래방', 'P1', '2026-11-02', J('완료', L('E1', 'E2', 'E3')), '결재완료', 'E1', '이름E1', ''],
    ['S3', '요리_1103', '요리', 'P2', '2025-11-03', J('완료', L('E4', 'E2')), '결재완료', 'E4', '이름E4', ''],
    ['S4', '결재상태만 낡음', '요리', 'P2', '2026-12-02', J('완료', L('E4', 'E2')), '결재대기', 'E4', '이름E4', '']],
  '가정방문': [['일지ID', '라벨', '회원명', '회원ID', '일시', '결재JSON', '결재상태', '작성자', '작성자명', '생성일시'],
    ['H1', '홍_가정방문', '홍길동', 'M1', '2026-12-05', J('완료', L('E1', 'E2')), '결재완료', 'E1', '이름E1', ''],
    ['H2', '김_가정방문', '김회원', 'M2', '2026-12-06', J('반려', L('E1', 'E2')), '반려', 'E1', '이름E1', ''],
    ['H3', '박_가정방문', '박회원', 'M3', '2026-12-07', J('완료', [{ empId: 'E5', name: '대결자', 원결재자ID: 'E2' }, { empId: 'E4', name: 'x' }]), '결재완료', 'E5', '이름E5', '']],
  '월별기록': [['일지ID', '라벨', '회원명', '회원ID', '기록일', '결재JSON', '결재상태', '작성자', '작성자명', '생성일시'],
    ['I1', '홍_월별', '홍길동', 'M1', '2026-11-30', '', '완료', 'E4', '이름E4', '2026-11-30 09:00:00'],
    ['I2', '임시', '김회원', 'M2', '2026-11-30', '', '작성', 'E4', '이름E4', '']],
  '계획평가서': [['문서ID', '라벨', '구분', '사업명', '작성자', '결재JSON', '결재상태', '완료일시', '생성일시'],
    ['PE1', '자조_계획', '계획서', '자조모임', 'E4', J('완료', L('E4', 'E2')), '결재완료', '2026-12-03', '2026-11-20'],
    ['PE2', '자조_평가', '평가서', '자조모임', 'E4', J('진행', L('E4', 'E2')), '결재대기', '', '2026-11-21']]
};
const c = loadProject(path.join(__dirname, '..'), { sheets, properties: { 데이터_SS_ID: 'X' } });
eq('읽기 오류 없음', c.__loadErrors.filter(e => /92_inbox|75_insight|30_approval|30_delete/.test(e.file)), []);
// 가짜 시트가 모자란 부분(행 수 늘리기)을 채운다
const wrap = s => { if (s) { s.getMaxRows = () => 1e6; s.insertRowsAfter = () => {}; } return s; };
const ss = c.__ss, gs = ss.getSheetByName.bind(ss), ins = ss.insertSheet.bind(ss);
ss.getSheetByName = n => wrap(gs(n)); ss.insertSheet = n => wrap(ins(n));
c.getPrograms = () => [];
const emps = { E1: { 직원ID: 'E1', 이름: '일' }, E2: { 직원ID: 'E2', 이름: '이', lead: true }, E4: { 직원ID: 'E4', 이름: '사' }, E5: { 직원ID: 'E5', 이름: '오', lead: true }, A1: { 직원ID: 'A1', 이름: '행정', 행정담당자: true } };
c._getEmployeeById_ = id => emps[id] || null;
c._isLeadUp_ = e => !!(e && e.lead);
let g = null; c._requireStaff_ = () => g;
const as = (emp) => { g = emp === 'SA' ? { superAdmin: true, employee: null } : { superAdmin: false, employee: emps[emp] }; };
c.whoAmI = () => ({ employee: g && g.employee });

const viewers = ['E1', 'E2', 'E4', 'E5', 'A1', 'SA'], years = ['2026', '2025', ''], scopes = ['mine', 'all'];
const strip = o => { const x = JSON.parse(JSON.stringify(o)); delete x.기준; return x; };
const compare = (label) => {
  viewers.forEach(v => scopes.forEach(sc => years.forEach(y => {
    if (v === 'SA' && sc === 'mine') return;
    as(v);
    const old = c.searchDocs({ scope: sc, year: y, force: true }), nw = c.searchDocs({ scope: sc, year: y });
    eq(label + ' ' + v + '/' + sc + '/' + (y || '전체'), strip(nw), strip(old));
  })));
};

// 요약이 없으면 예전 방식
as('E2');
eq('요약 없음 → 기준 빈 값', c.searchDocs({ scope: 'all', year: '' }).기준, '');
const base = c.searchDocs({ scope: 'all', year: '' });
eq('예전 방식: E2(팀장·결재선)가 보는 완료 문서', base.items.map(x => x.id).sort(), ['H1', 'H3', 'I1', 'PE1', 'S2', 'S3', 'S4']);
// 팀장 E5 는 결재선에 없는 문서 중 결재상태가 끝나지 않은 S4 를 못 본다
as('E5'); eq('예전 방식: 팀장 E5 는 S4 안 보임', c.searchDocs({ scope: 'all', year: '' }).items.map(x => x.id).includes('S4'), false); as('E2');

// 새벽 재구성
const rb = c._cdsRebuild_();
eq('재구성 건수 = 완료 문서', rb.건수, 7);
eq('요약 탭 줄 수', sheets['완료문서요약'].length, 8);
eq('요약에 본문·서명 없음', JSON.stringify(sheets['완료문서요약']).includes('긴 본문'), false);
as('E2'); eq('요약이 있으면 기준 시각', /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(c.searchDocs({ scope: 'all', year: '' }).기준), true);
compare('요약=예전');
as('E1'); eq('force 면 예전 방식(기준 빈 값)', c.searchDocs({ scope: 'mine', year: '', force: true }).기준, '');

// 낮: 결재가 끝나는 순간 한 줄 더하기 / 회수로 빼기
const refS1 = { ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: 'S1', jsonCol: '결재JSON', statusCol: '결재상태' };
c._writeApproval_(refS1, { state: '완료', cursor: 2, updatedAt: '2026-12-18 09:00:00', line: [{ empId: 'E1', name: '이름E1', act: '작성', at: 'x' }, { empId: 'E2', name: '이름E2', act: '승인', at: 'x' }] });
as('E1'); eq('결재 완료 → 요약에 한 줄', c.searchDocs({ scope: 'mine', year: '2026' }).items.some(x => x.id === 'S1'), true);
compare('완료 반영 뒤');
c._writeApproval_(refS1, { state: '회수', cursor: 1, updatedAt: '2026-12-18 09:05:00', line: [{ empId: 'E1', name: 'a' }, { empId: 'E2', name: 'b' }] });
as('E1'); eq('회수 → 요약에서 빠짐', c.searchDocs({ scope: 'mine', year: '2026' }).items.some(x => x.id === 'S1'), false);
compare('회수 뒤');
// 결재 없는 일지(월별기록 I2 를 완료로 저장한 것처럼)
sheets['월별기록'][2][6] = '완료'; c._cdsSyncRow_('월별기록', 'I2');
compare('결재 없는 일지 추가 뒤');
eq('요약 열쇠 겹침 없음', sheets['완료문서요약'].slice(1).map(r => r[0]).filter((k, i, a) => a.indexOf(k) !== i), []);
sheets['월별기록'][2][2] = '이름바뀜'; c._cdsSyncRow_('월별기록', 'I2');
as('E4'); eq('고치면 같은 줄을 고침', [c.searchDocs({ scope: 'mine', year: '' }).items.filter(x => x.id === 'I2').length, c.searchDocs({ scope: 'mine', year: '' }).items.filter(x => x.id === 'I2')[0].회원명], [1, '이름바뀜']);
// 삭제
sheets['가정방문'].splice(1, 1); c._cdsSyncRow_('가정방문', 'H1');
compare('삭제 뒤');
// 요약을 만들기 전·모르는 시트는 아무 일도 안 한다
const n0 = sheets['완료문서요약'].length; c._cdsSyncRow_('없는시트', 'Z'); eq('모르는 시트는 무시', sheets['완료문서요약'].length, n0);

// 낡은 요약·깨진 요약은 예전 방식
const props = c.__props;
props.CDS_BUILT = '2020-01-01 00:00:00'; as('E4'); eq('낡은 요약 → 예전 방식', c.searchDocs({ scope: 'mine', year: '' }).기준, '');
props.CDS_BUILT = c._nowStr_(); sheets['완료문서요약'][0][3] = '다른머리글'; eq('머리글이 다르면 예전 방식', c.searchDocs({ scope: 'mine', year: '' }).기준, '');
sheets['완료문서요약'][0][3] = '코드'; eq('고치면 다시 요약', c.searchDocs({ scope: 'mine', year: '' }).기준 !== '', true);
delete props.CDS_BUILT; eq('만든 적 없으면 예전 방식', c.searchDocs({ scope: 'mine', year: '' }).기준, '');
c._cdsSyncRow_('세션', 'S2'); eq('만든 적 없으면 낮 반영도 안 함', sheets['완료문서요약'].length > 1, true);

// ── 통계 대시보드 현황캐시: 키마다 자기 줄만 ─────────────────────────────────────────
const V = c.__eval('INSIGHT_VER_'), D = (t, extra) => Object.assign({ 버전: V, 갱신: '2026-12-18 06:00:00', 결과: { w1: t }, 오류: {} }, extra || {});
const big = 'x'.repeat(90000);
c._inSave_(D('공용1'));
c._inSave_(D(big, { 서명: 'p' }), '개인:E1');
c._inSave_(D('개인E2', { 서명: 'q' }), '개인:E2');
eq('공용 읽기', c._inLoad_().결과.w1, '공용1');
eq('개인(조각 3개) 읽기', c._inLoad_('개인:E1').결과.w1.length, 90000);
c._inSave_(D('공용2'));
eq('공용을 다시 저장해도 개인은 그대로', [c._inLoad_().결과.w1, c._inLoad_('개인:E1').서명, c._inLoad_('개인:E2').결과.w1], ['공용2', 'p', '개인E2']);
c._inSave_(D('작게', { 서명: 'p2' }), '개인:E1');
eq('개인 하나만 바꾸면 남은 조각 없음', [c._inLoad_('개인:E1').결과.w1, c._inLoad_().결과.w1, sheets['현황캐시'].filter(r => r[0] === '개인:E1').length], ['작게', '공용2', 1]);
c._inSaveMany_({ '개인:E3': D('3') }, k => k.indexOf('개인:') === 0 && k !== '개인:E3');
eq('정리: 만들지 않은 직원의 옛 개인 줄 삭제·공용은 유지', [c._inLoad_('개인:E1'), c._inLoad_('개인:E2'), c._inLoad_('개인:E3').결과.w1, c._inLoad_().결과.w1], [null, null, '3', '공용2']);
eq('다른 버전은 버림', (c._inSave_(Object.assign(D('옛'), { 버전: V - 1 }), '개인:E9'), c._inLoad_('개인:E9')), null);

console.log(fail ? fail + '건 실패 / ' + pass + ' 통과' : '모두 통과 (' + pass + '건)');
process.exit(fail ? 1 : 0);
