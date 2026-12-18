// ============================================================================
// 시간외 확인서 결재 도우미 (2026-11-18)
//   확인서는 예전에 작성자가 직접 '확인'만 눌러 저장하고(결재 없음, 결과 '확인') 끝이었다. 이제는 시간외 신청(명령서)과 같은 결재라인
//   (조직 설정의 결재선, 부재면 위임·전결)으로 결재를 받고, **최종 승인되면** 결재문서 시트에 결과 '승인'으로 저장한다(반려도 '반려'로 저장).
//   결재선의 맨 윗사람은 작성 즉시 '확인'으로 저장한다.
//   미작성 알림은 결과가 '확인'(예전 방식) 또는 '승인'인 확인서만 "작성됨"으로 본다 — 반려된 확인서는 다시 써야 한다.
// ============================================================================

// 신청(명령서) 시간과 실제 시간의 차이 문구
function otcDiffText(plannedHours, actualHours) {
  const d = Math.round((Number(actualHours) - Number(plannedHours)) * 100) / 100;
  if (!d) return '';
  return d > 0 ? ` (신청보다 ${d}시간 많음)` : ` (신청보다 ${Math.abs(d)}시간 적음)`;
}

// 결재자에게 보이는 확인서 요약. calcOtHours(start, end) → 시간(소수)
function otcSummary(p, calcOtHours) {
  const planned = calcOtHours(p.plannedStart, p.plannedEnd);
  return `*시간외 확인서*\n• 신청자: ${p.applicantName} (${p.team} / ${p.rank})\n• 일자: ${p.date}\n` +
    `• 신청(명령서): ${p.plannedStart} ~ ${p.plannedEnd} (${planned}시간)\n` +
    `• 실제: ${p.actualStart} ~ ${p.actualEnd} (${p.actualHours}시간)${otcDiffText(planned, p.actualHours)}\n` +
    `• 업무내용: ${p.reason || '(없음)'}` + (p.note ? `\n• 비고: ${p.note}` : '');
}

// 슬랙 버튼 value 는 2000자까지 — 긴 글(업무내용·비고)은 줄여서 싣는다
function otcSlim(p, max) {
  const m = max || 300, cut = (s) => { s = (s || '').toString(); return s.length > m ? s.slice(0, m) + '…' : s; };
  return { ...p, reason: cut(p.reason), note: cut(p.note) };
}

// 결재문서 시트 행들 → 확인서가 '작성됨'인 (직원ID|일자) 집합. rows: A2:P 행 배열(C 신청자ID, G 문서종류, L 결과, P 상세JSON)
function confirmedSetFromRows(rows) {
  const set = new Set();
  for (const r of rows || []) {
    if ((r[6] || '').toString() !== '시간외확인') continue;
    const result = (r[11] || '').toString();
    if (result !== '확인' && result !== '승인') continue;
    let detail = {}; try { detail = JSON.parse(r[15] || '{}'); } catch (e) {}
    set.add((r[2] || '').toString() + '|' + (detail.date || '').toString());
  }
  return set;
}

// ── 최종 시간 = 확인서 시간 (2026-11-18, 사용자 결정) ─────────────────────────────────────────────────
//   신청(명령서)이 최종 승인되면 시간외근로 시트(급여 계산의 원천)에 신청 시간이 임시로 들어간다. 확인서가 최종 승인되면 그 줄의 시작·종료를 **실제 시간으로 바꾼다**.
//   시트 칸이 날짜·시간 서식이라 'HH:mm', 'HH:mm:ss', '오후 6:00:00', 시각 숫자(0.75) 어느 모양으로 와도 분(0~1439)으로 읽는다.
function otTimeToMin(v) {
  if (typeof v === 'number') return v >= 0 && v < 1 ? Math.round(v * 1440) : null;
  const m = (v == null ? '' : v).toString().trim().match(/(오전|오후|AM|PM|am|pm)?\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = Number(m[2]);
  const ap = m[1];
  if (ap === '오후' || ap === 'PM' || ap === 'pm') { if (h < 12) h += 12; }
  else if (ap === '오전' || ap === 'AM' || ap === 'am') { if (h === 12) h = 0; }
  return h * 60 + Number(m[3]);
}

// 시간외근로 시트 행들(A직원ID B이름 C연월일 D시작 E종료 F비고, 머리글 제외) 중 이 확인서가 바꿀 줄의 위치(0부터), 없으면 -1.
//   같은 직원·같은 날 줄이 여럿이면 신청 시작·종료가 같은 줄을 고르고, 줄이 하나뿐이면 그 줄을 쓴다(시간이 달라도 그 날의 유일한 줄).
function findOtRowIndex(rows, q, normalizeDate) {
  const same = [];
  (rows || []).forEach((r, i) => {
    if ((r[0] || '').toString() === (q.empId || '').toString() && normalizeDate((r[2] || '').toString()) === normalizeDate(q.date)) same.push(i);
  });
  if (!same.length) return -1;
  const ps = otTimeToMin(q.ps), pe = otTimeToMin(q.pe);
  const exact = same.filter((i) => otTimeToMin(rows[i][3]) === ps && otTimeToMin(rows[i][4]) === pe);
  if (exact.length) return exact[0];
  return same.length === 1 ? same[0] : -1;
}

// ── 10분 단위 시간 선택 (2026-11-24, 사용자 요청) ─────────────────────────────────────────────────────
//   슬랙 timepicker 는 분 단위를 제한할 수 없어, 시(00~23)별로 묶은 10분 단위 목록(static_select)으로 대신한다. 값은 'HH:mm' 문자열.
//   지난 시간(예: 18:05)이 초기값으로 오면 10분 단위로 내려 맞춘다.
function floorTo10(t) {
  const m = (t == null ? '' : t).toString().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const h = Number(m[1]), mi = Math.floor(Number(m[2]) / 10) * 10;
  if (h > 23) return '';
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}
// 'HH:mm' → {h, m}(10분 단위로 내려 맞춤, 못 읽으면 빈 값)
function splitHM(t) {
  const ini = floorTo10(t);
  if (!ini) return { h: '', m: '' };
  const [h, m] = ini.split(':');
  return { h, m };
}
// 시·분을 따로 고르는 입력 칸 두 개(슬랙 입력 칸은 선택기를 하나만 둘 수 있어 칸을 둘로 나눈다). id 가 'ot_start' 이면 블록 ID 는 ot_start_h / ot_start_m.
//   시 = 00~23(24시간), 분 = 00·10·20·30·40·50. init = 'HH:mm' 또는 {h, m}(미리 골라 둘 값).
//   o.afterH / o.afterM : 시작 시간 — 주면 그 시각 '이후'만 목록에 보인다(종료용. 자정 넘김은 없음). 시만 알면 그 시 이상, 시·분을 알면 그보다 늦은 10분 단위.
//   o.dispatchH / o.dispatchM : 고르는 즉시 앱이 알아채게 한다(목록을 다시 그리기 위해). o.ver : 블록 ID 뒤에 '#n' — 슬랙은 같은 ID 칸의 선택을 기억하므로, 고른 값을 지우려면 ID 를 바꿔야 한다.
function timeBlocks(id, label, init, o) {
  o = o || {};
  const cur = init && typeof init === 'object' ? { h: init.h || '', m: init.m || '' } : splitHM(init);
  const num = (x) => (x === undefined || x === null || x === '' ? null : Number(x));
  const aH = num(o.afterH), aM = num(o.afterM);
  const hourOk = (h) => aH === null || (aM === null ? h >= aH : h * 60 + 50 > aH * 60 + aM);
  if (cur.h !== '' && !hourOk(Number(cur.h))) cur.h = '';
  const minOk = (m) => !(aH !== null && aM !== null && cur.h !== '' && Number(cur.h) === aH) || m > aM;
  if (cur.m !== '' && !minOk(Number(cur.m))) cur.m = '';
  const opt = (v, text) => ({ text: { type: 'plain_text', text }, value: v });
  // 슬랙 목록은 비어 있으면 안 된다 — 시작이 23:50 처럼 이후가 없을 때는 제한 없이 보이고, 제출 때 '시작보다 늦어야 한다'고 막는다.
  const allH = Array.from({ length: 24 }, (_, h) => h), allM = [0, 10, 20, 30, 40, 50];
  const hoursN = allH.filter(hourOk), minsN = allM.filter(minOk);
  const hours = (hoursN.length ? hoursN : allH).map((h) => { const v = String(h).padStart(2, '0'); return opt(v, v + '시'); });
  const mins = (minsN.length ? minsN : allM).map((m) => { const v = String(m).padStart(2, '0'); return opt(v, v + '분'); });
  const sel = (options, iv, ph) => {
    const el = { type: 'static_select', action_id: 'val', placeholder: { type: 'plain_text', text: ph }, options };
    const found = iv ? options.find((x) => x.value === iv) : null;
    if (found) el.initial_option = found;
    return el;
  };
  const suf = o.ver ? '#' + o.ver : '';
  const hb = { type: 'input', block_id: id + '_h' + suf, label: { type: 'plain_text', text: label + ' — 시' }, element: sel(hours, cur.h, '시 선택') };
  const mb = { type: 'input', block_id: id + '_m' + suf, label: { type: 'plain_text', text: label + ' — 분 (10분 단위)' }, element: sel(mins, cur.m, '분 선택') };
  if (o.dispatchH) hb.dispatch_action = true;
  if (o.dispatchM) mb.dispatch_action = true;
  return [hb, mb];
}
// 종료의 시·분 중 시작 이후가 아닌 것을 비운다. reset=true 면 비운 것이 있다(그 칸은 블록 ID 를 바꿔 다시 그려야 한다).
function clampEnd(sh, sm, eh, em) {
  let h = eh || '', m = em || '', reset = false;
  if (h !== '' && sh !== '') {
    const ok = sm !== '' ? Number(h) * 60 + 50 > Number(sh) * 60 + Number(sm) : Number(h) >= Number(sh);
    if (!ok) { h = ''; reset = true; }
  }
  if (m !== '' && h !== '' && sh !== '' && sm !== '' && Number(h) === Number(sh) && !(Number(m) > Number(sm))) { m = ''; reset = true; }
  return { h, m, reset };
}
// 모달 값(view.state.values)에서 id 의 시·분 선택을 읽는다. 블록 ID 가 'ot_end_h#2' 처럼 바뀌어도 찾는다. → { h, m, ver, hKey, mKey }
function stateHM(v, id) {
  const find = (base) => Object.keys(v || {}).find((k) => k === base || k.startsWith(base + '#')) || '';
  const pick = (base) => {
    const k = find(base), o = k && v[k] && v[k].val && v[k].val.selected_option;
    return { value: (o && o.value) || '', ver: k.includes('#') ? Number(k.split('#')[1]) || 0 : 0, key: k };
  };
  const h = pick(id + '_h'), m = pick(id + '_m');
  return { h: h.value, m: m.value, ver: Math.max(h.ver, m.ver), hKey: h.key || id + '_h', mKey: m.key || id + '_m' };
}
// 모달 제출 값에서 id 의 시간을 'HH:mm' 으로 읽는다 — 시·분 두 칸(새 방식), 한 칸 목록(바로 앞 방식), 예전 timepicker 모두 받는다
//   (배포 전에 열려 있던 모달이 제출될 수도 있어서).
function readTime(v, id) {
  const st = stateHM(v, id);
  if (v && (v[st.hKey] || v[st.mKey])) return st.h && st.m ? st.h + ':' + st.m : '';
  const old = v && v[id] && v[id].val;
  return !old ? '' : (old.selected_option && old.selected_option.value) || old.selected_time || '';
}

module.exports = { floorTo10, splitHM, timeBlocks, clampEnd, stateHM, readTime, otcDiffText, otcSummary, otcSlim, confirmedSetFromRows, otTimeToMin, findOtRowIndex };
