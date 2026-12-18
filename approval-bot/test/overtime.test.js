// node test/overtime.test.js — 시간외 확인서 결재 도우미(overtime.js) 시험
const { floorTo10, splitHM, timeBlocks, clampEnd, stateHM, readTime, otcDiffText, otcSummary, otcSlim, confirmedSetFromRows, otTimeToMin, findOtRowIndex } = require('../overtime');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)} / 실제 ${JSON.stringify(a)}`);
const calc = (s, e) => { const [sh, sm] = s.split(':').map(Number), [eh, em] = e.split(':').map(Number); return Math.max(0, Math.round(((eh * 60 + em) - (sh * 60 + sm)) / 60 * 100) / 100); };

eq(otcDiffText(2, 2), '', '같으면 차이 문구 없음');
eq(otcDiffText(2, 3.5), ' (신청보다 1.5시간 많음)', '많을 때');
eq(otcDiffText(2, 1.5), ' (신청보다 0.5시간 적음)', '적을 때');

const p = { applicantName: '가나다', team: '지원1팀', rank: '사회복지사', date: '2026-11-17', plannedStart: '18:00', plannedEnd: '20:00', actualStart: '18:00', actualEnd: '19:30', actualHours: 1.5, reason: '보고서', note: '' };
const s = otcSummary(p, calc);
ok(s.includes('신청(명령서): 18:00 ~ 20:00 (2시간)') && s.includes('실제: 18:00 ~ 19:30 (1.5시간) (신청보다 0.5시간 적음)'), '요약에 신청·실제·차이');
ok(!s.includes('비고'), '비고 없으면 줄 없음');
ok(otcSummary({ ...p, note: '교통 지연' }, calc).includes('• 비고: 교통 지연'), '비고 있으면 표시');

const long = 'ㄱ'.repeat(500);
const sl = otcSlim({ ...p, reason: long, note: long }, 300);
ok(sl.reason.length === 301 && sl.note.length === 301 && sl.date === p.date, '긴 글은 300자로 줄임');
ok(JSON.stringify(otcSlim(p)).length < 2000, '버튼 value 한도 안');

const row = (empId, type, result, detail) => { const r = new Array(16).fill(''); r[2] = empId; r[6] = type; r[11] = result; r[15] = JSON.stringify(detail); return r; };
const set = confirmedSetFromRows([
  row('E1', '시간외확인', '확인', { date: '2026-11-10' }),      // 예전 방식(결재 없음)
  row('E2', '시간외확인', '승인', { date: '2026-11-11' }),      // 새 방식 최종 승인
  row('E3', '시간외확인', '반려', { date: '2026-11-12' }),      // 반려 — 다시 써야 함
  row('E4', '시간외', '승인', { date: '2026-11-13' }),          // 신청 문서는 해당 없음
]);
eq([set.has('E1|2026-11-10'), set.has('E2|2026-11-11'), set.has('E3|2026-11-12'), set.has('E4|2026-11-13')], [true, true, false, false], '작성됨 판정: 확인·승인만');
// 시간 읽기 — 시트가 돌려주는 여러 모양
eq([otTimeToMin('18:00'), otTimeToMin('18:00:00'), otTimeToMin('오후 6:00:00'), otTimeToMin('오전 9:30'), otTimeToMin('오전 12:10'), otTimeToMin(0.75), otTimeToMin('')], [1080, 1080, 1080, 570, 10, 1080, null], '시간 문자열·숫자를 분으로');
const norm = (x) => (x || '').toString().replace(/[./]/g, '-').slice(0, 10);
const sheet = [
  ['E1', '가나다', '2026-11-17', '18:00', '20:00', '보고서'],
  ['E1', '가나다', '2026-11-17', '21:00', '22:00', '추가'],
  ['E2', '라마바', '2026-11-17', '오후 6:00:00', '오후 8:00:00', ''],
  ['E3', '사아자', '2026-11-18', '18:00', '19:00', ''],
];
eq(findOtRowIndex(sheet, { empId: 'E1', date: '2026-11-17', ps: '21:00', pe: '22:00' }, norm), 1, '같은 날 두 줄 — 신청 시간이 같은 줄');
eq(findOtRowIndex(sheet, { empId: 'E1', date: '2026-11-17', ps: '18:00', pe: '20:00' }, norm), 0, '같은 날 두 줄 — 첫 줄');
eq(findOtRowIndex(sheet, { empId: 'E1', date: '2026-11-17', ps: '10:00', pe: '11:00' }, norm), -1, '같은 날 두 줄인데 시간이 안 맞으면 못 정함(새 줄로)');
eq(findOtRowIndex(sheet, { empId: 'E2', date: '2026-11-17', ps: '18:00', pe: '20:00' }, norm), 2, '시트가 오후 6:00:00 로 돌려줘도 찾음');
eq(findOtRowIndex(sheet, { empId: 'E3', date: '2026-11-18', ps: '17:00', pe: '19:00' }, norm), 3, '그 날 한 줄뿐이면 시간이 달라도 그 줄');
eq(findOtRowIndex(sheet, { empId: 'E9', date: '2026-11-17', ps: '18:00', pe: '20:00' }, norm), -1, '없는 직원');

// ── 10분 단위 시간 선택 (2026-11-24)
eq(floorTo10('18:05'), '18:00', '10분 단위로 내림');
eq(floorTo10('18:59'), '18:50', '59분 → 50분');
eq(floorTo10('9:30'), '09:30', '한 자리 시간 보정');
eq(floorTo10('abc'), '', '이상한 값은 빈 값');
{
  const [h, m] = timeBlocks('ot_start', '시작', '18:35');
  eq([h.block_id, m.block_id], ['ot_start_h', 'ot_start_m'], '시·분 칸 블록 ID');
  eq(h.element.options.length, 24, '시 옵션 24개'); eq(m.element.options.map((o) => o.value), ['00', '10', '20', '30', '40', '50'], '분 옵션 10분 단위');
  eq([h.element.initial_option.value, m.element.initial_option.value], ['18', '30'], '초기값은 10분 단위로 내려 맞춤');
  ok(h.element.options.includes(h.element.initial_option) && m.element.options.includes(m.element.initial_option), '초기값이 목록 안에 있음');
  const [h2, m2] = timeBlocks('x', '시작');
  ok(!('initial_option' in h2.element) && !('initial_option' in m2.element), '초기값 없으면 비어 있음');
  ok(h.label.text.includes('시') && m.label.text.includes('분'), '칸 제목에 시·분 표시');
}
const sel = (v) => ({ val: { selected_option: { value: v } } });
eq(readTime({ ot_start_h: sel('19'), ot_start_m: sel('10') }, 'ot_start'), '19:10', '시·분 두 칸 읽기');
eq(readTime({ ot_start_h: sel('19') }, 'ot_start'), '', '분을 안 고르면 빈 값');
eq(readTime({ ot_start: sel('19:10') }, 'ot_start'), '19:10', '바로 앞 방식(한 칸 목록)도 읽음');
eq(readTime({ ot_start: { val: { selected_time: '19:15' } } }, 'ot_start'), '19:15', '예전 timepicker 도 읽음');
eq(readTime({}, 'ot_start'), '', '값 없음');


// ── 종료는 시작 이후만 (2026-11-24)
{
  const vals = (bl) => bl[0].element.options.map((o) => o.value), mvals = (bl) => bl[1].element.options.map((o) => o.value);
  const e1 = timeBlocks('ot_end', '종료', { h: '', m: '' }, { afterH: '18', afterM: '30' });
  eq(vals(e1)[0], '18', '시작 18:30 → 종료 시는 18시부터'); eq(vals(e1).length, 6, '18~23시 6개');
  eq(mvals(e1).length, 6, '종료 시를 안 골랐으면 분은 전부');
  const e2 = timeBlocks('ot_end', '종료', { h: '18', m: '' }, { afterH: '18', afterM: '30' });
  eq(mvals(e2), ['40', '50'], '같은 18시면 분은 30분보다 늦은 것만');
  const e3 = timeBlocks('ot_end', '종료', { h: '19', m: '' }, { afterH: '18', afterM: '30' });
  eq(mvals(e3).length, 6, '더 늦은 시각이면 분 전부');
  const e4 = timeBlocks('ot_end', '종료', {}, { afterH: '22', afterM: '50' });
  eq(vals(e4), ['23'], '시작 22:50 → 22시는 뺌(22:50 이후 10분 단위가 없음)');
  const e5 = timeBlocks('ot_end', '종료', {}, { afterH: '20' });
  eq(vals(e5)[0], '20', '시작 시만 알면 그 시부터');
  const e6 = timeBlocks('ot_end', '종료', { h: '17', m: '10' }, { afterH: '18', afterM: '30' });
  ok(!('initial_option' in e6[0].element), '시작 이전의 시는 미리 고르지 않음'); eq(e6[1].element.initial_option.value, '10', '시를 비워도 쓸 수 있는 분은 그대로 둠');
  const e7 = timeBlocks('ot_end', '종료', {}, { afterH: '18', afterM: '30', ver: 2, dispatchH: true });
  eq([e7[0].block_id, e7[1].block_id], ['ot_end_h#2', 'ot_end_m#2'], '다시 그릴 땐 블록 ID 에 #버전');
  ok(e7[0].dispatch_action === true && !e7[1].dispatch_action, '시 칸만 즉시 알림');
  eq(vals(timeBlocks('ot_start', '시작')).length, 24, '시작은 24개 전부');
  eq(vals(timeBlocks('ot_end', '종료', {}, { afterH: '23', afterM: '50' })).length, 24, '이후가 없으면 목록이 비지 않게 전부 보임(제출 때 막음)');
}
eq(clampEnd('18', '30', '17', '10'), { h: '', m: '10', reset: true }, '종료 시가 시작 이전이면 비움');
eq(clampEnd('18', '30', '18', '20'), { h: '18', m: '', reset: true }, '같은 시에 분이 이르면 분만 비움');
eq(clampEnd('18', '30', '19', '10'), { h: '19', m: '10', reset: false }, '문제 없으면 그대로');
eq(clampEnd('', '', '09', '00'), { h: '09', m: '00', reset: false }, '시작을 안 골랐으면 제한 없음');
eq(clampEnd('18', '', '18', '10'), { h: '18', m: '10', reset: false }, '시작 분을 모르면 시만 비교');
{
  const sel = (v) => ({ val: { selected_option: { value: v } } });
  const v = { 'ot_end_h#2': sel('19'), 'ot_end_m#2': sel('10') };
  const st = stateHM(v, 'ot_end');
  eq([st.h, st.m, st.ver, st.hKey, st.mKey], ['19', '10', 2, 'ot_end_h#2', 'ot_end_m#2'], '버전 붙은 블록도 읽음');
  eq(readTime(v, 'ot_end'), '19:10', '버전 붙은 블록의 시간 읽기');
  eq(stateHM({}, 'ot_end').mKey, 'ot_end_m', '없으면 기본 블록 ID');
}
eq(splitHM('18:35'), { h: '18', m: '30' }, '시·분 나누기(10분 단위 내림)');

console.log(`통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
