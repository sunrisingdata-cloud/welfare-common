// 휴가 종류 (2026-11-29) — 인사·회계 앱 '설정 › 휴가 설정'에서 등록한다(시트 `휴가종류`: 항목·방식·급여·자동부여일수·슬랙신청·사용).
//   시트가 없거나 읽지 못하면 아래 기본값(= 그때까지의 동작). 기본값과 열 순서는 인사·회계 46_leave_types.js 와 같게 둔다.
//   '발생' = 부여 없이 필요할 때 신청(잔여를 세지 않음). 보건휴가의 여성·월 1회 규칙은 index.js 에 있다.
const DEFAULTS = [
  ['연차휴가', '부여', '유급', 0, 'Y'], ['대체휴무', '부여', '유급', 0, 'Y'], ['보건휴가', '발생', '무급', 0, 'Y'], ['장기근속휴가', '발생', '유급', 0, 'Y'],
  ['가족돌봄휴가', '부여', '유급', 3, 'Y'], ['경조사휴가', '발생', '유급', 0, 'Y'], ['가족기념일', '부여', '유급', 1, 'Y'], ['건강검진휴가', '부여', '유급', 1, 'Y'],
  ['개관기념일', '부여', '유급', 0, 'Y'], ['병가', '발생', '유급', 0, 'Y'], ['난임치료휴가(유급)', '부여', '유급', 0, 'N'], ['난임치료휴가(무급)', '부여', '무급', 0, 'N'], ['기타', '부여', '유급', 0, 'N'],
];
const toType = (r) => ({ name: String(r[0]).trim(), kind: r[1] === '발생' ? '발생' : '부여', paid: r[2] === '무급' ? '무급' : '유급', slack: r[4] !== 'N', on: r[5] !== 'N' });

function makeLeaveTypes({ sheets, spreadsheetId }) {
  let list = DEFAULTS.map(toType);
  const find = (name) => list.find((t) => t.name === name);
  return {
    // 실패해도 던지지 않는다 — 직전에 읽은 목록을 계속 쓴다
    async refresh() {
      try {
        const res = await sheets().spreadsheets.values.get({ spreadsheetId, range: '휴가종류!A2:F' });
        const rows = (res.data.values || []).filter((r) => String(r[0] || '').trim());
        if (rows.length) list = rows.map(toType);
      } catch (e) { if (!/Unable to parse range/.test(e.message)) console.error('휴가 종류 읽기 실패:', e.message); }
    },
    // 슬랙 신청 목록
    names() { const n = list.filter((t) => t.on && t.slack).map((t) => t.name); return n.length ? n : DEFAULTS.map(toType).filter((t) => t.slack).map((t) => t.name); },
    noBalance(name) { const t = find(name); return !!t && t.kind === '발생'; },
    paid(name) { const t = find(name); return t ? t.paid : (name === '보건휴가' ? '무급' : '유급'); },
    // 신청 창 선택 목록. balances = {항목: 잔여시간} 이면 지금 신청할 수 있는 것만: 잔여가 남은 항목(잔여 표시)과 잔여를 세지 않는 항목
    //   (보건휴가는 여성만 — person = 명부의 직원). null 이면(계산 전·실패) 전체 이름만. 고를 것이 하나도 없으면 슬랙 오류가 나므로 전체 이름.
    options(balances, person) {
      const opt = (n, text) => ({ text: { type: 'plain_text', text }, value: n });
      const all = this.names().map((n) => opt(n, n));
      if (!balances) return all;
      const can = this.names().flatMap((n) => {
        if (this.noBalance(n)) return n === '보건휴가' && !isFemale(person) ? [] : [opt(n, n)];
        return balances[n] > 0 ? [opt(n, `${n} (${fmtHours(balances[n])})`)] : [];
      });
      return can.length ? can : all;
    },
  };
}

// 연차가 아닌 휴가의 리셋 시작일. 2017-07-01 부터 입사 = 가장 최근 입사 기념일(첫해는 입사일), 그 전 입사·입사일 모름 = null(회계연도).
//   그 해에 없는 2/29 는 2/28. 인사·회계 31_leave_balance.js _balPeriodStart_ 와 같은 규칙.
function periodStart(join, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(join || '') || join < '2017-07-01') return null;
  const anni = (y) => { let md = join.slice(5); if (md === '02-29' && new Date(y, 1, 29).getMonth() !== 1) md = '02-28'; return `${y}-${md}`; };
  const y = Number(today.slice(0, 4));
  let start = anni(y);
  if (start > today) start = anni(y - 1);
  return start > join ? start : join;
}

// 보건휴가를 신청할 수 있는 직원(명부 Y열 성별)
function isFemale(person) {
  const g = (person && person.gender) || '';
  return g.startsWith('여') || g.toUpperCase() === 'F';
}

// 시간 → "N일 M시간" (1일 8시간, 음수는 0시간)
function fmtHours(h) {
  const v = Math.max(0, Math.round(h * 100) / 100);
  const days = Math.floor(v / 8), rem = Math.round((v - days * 8) * 100) / 100;
  if (!days) return `${rem}시간`;
  return rem ? `${days}일 ${rem}시간` : `${days}일`;
}

const FOUNDATION_END = '06-30'; // 개관기념일 휴가는 상반기까지 — 인사·회계 BAL_FOUNDATION_END 와 같게

// 한 항목의 잔여 시간. grants = [{date, year, days}], uses = [{date, hours}] (승인된 것). 규칙은 인사·회계 31_leave_balance.js 와 같게.
//   연차 = 가장 최근 연간부여일(15일↑, 없으면 최초 부여일)부터 / 개관기념일 = 올해 6/30까지 / 그 외 = periodStart 부터, 없으면 올해
function balanceHours({ item, grants, uses, today, join }) {
  const year = today.slice(0, 4);
  let inGrant, inUse;
  if (item === '연차휴가') {
    const annual = grants.filter((g) => g.days >= 15).map((g) => g.date).sort();
    const start = annual.length ? annual[annual.length - 1] : grants.map((g) => g.date).sort()[0];
    if (!start) return 0;
    inGrant = (g) => g.date >= start; inUse = (u) => u.date >= start;
  } else if (item === '개관기념일') {
    const end = `${year}-${FOUNDATION_END}`;
    if (today > end) return 0;
    inGrant = (g) => g.year === year; inUse = (u) => u.date.slice(0, 4) === year && u.date <= end;
  } else {
    const from = periodStart(join, today);
    inGrant = from ? (g) => g.date >= from : (g) => g.year === year;
    inUse = from ? (u) => u.date >= from : (u) => u.date.slice(0, 4) === year;
  }
  return grants.filter(inGrant).reduce((s, g) => s + g.days * 8, 0) - uses.filter(inUse).reduce((s, u) => s + u.hours, 0);
}

module.exports = { makeLeaveTypes, periodStart, balanceHours, fmtHours, isFemale, FOUNDATION_END };
