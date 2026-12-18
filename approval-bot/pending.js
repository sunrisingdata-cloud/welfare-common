// 결재 대기 (2026-11-29) — 인사·회계 앱 홈에 보여 줄 '아직 끝나지 않은 신청'을 시트 `결재대기` 에 둔다.
//   신청·다음 결재자에게 넘어갈 때 넣거나 고치고(put), 최종 승인·반려 때 지운다(remove). 결재문서 시트는 건드리지 않는다.
//   결재 흐름에 영향을 주지 않는다 — 여기서 난 오류는 로그만 남긴다. 내용(E)에는 사유를 적지 않는다.
//   2026-12-06: 인사·회계 문서함에서도 결재하도록 I 원본(슬랙 단추와 같은 payload JSON — 사유 포함, 앱은 현재 결재자·본인에게만 보여 줌)
//   · J 슬랙 메시지 위치 {c,t} · K 단계 · L 서명(요청ID·결재자ID·단계·원본·슬랙 위치에 봇만 아는 키로 HMAC — 시트를 손으로 고친 줄은 앱 결재 거절)을 더했다(hrDecide.js 가 읽는다).
//   머리글과 순서는 인사·회계 앱(44_my.js _myPending_)이 읽으므로 바꾸면 두 곳을 같이.
const SHEET = '결재대기';
const HEADER = ['요청ID', '문서종류', '신청자ID', '신청자명', '내용', '현재결재자ID', '현재결재자명', '신청일시', '원본', '슬랙위치', '단계', '서명'];

// 슬랙 버튼에 담긴 값만으로 같은 신청을 다시 찾는 열쇠(버튼 내용은 바꾸지 않는다)
function keyOf(p) {
  if (p.docType === '휴가취소') return ['휴가취소', p.docId].join('|');
  if (p.docType === '휴가') return ['휴가', p.applicantId, p.leaveType, p.periodText].join('|');
  if (p.docType === '시간외확인') return ['시간외확인', p.applicantId, p.date, p.plannedStart].join('|');
  return [p.docType, p.applicantId, p.date, p.startTime, p.endTime].join('|');
}
// 지금 결재 단계(0부터) — 휴가·외근·휴가취소는 st, 시간외·확인서는 step
const stepOf = (p) => Number(p.ln ? p.st : p.step) || 0;
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
function summaryOf(p) {
  if (p.docType === '휴가') return `${p.leaveType} ${p.periodText} (${p.usedHours}시간)`;
  if (p.docType === '휴가취소') return `${p.leaveType} ${p.period} 취소`;
  if (p.docType === '시간외확인') return `${p.date} 실제 ${p.actualStart}~${p.actualEnd}`;
  if (p.docType === '외근') return `${p.date} ${p.startTime}~${p.endTime} ${p.place || ''} ${p.work || ''}`.trim();
  return `${p.date} ${p.startTime}~${p.endTime}`;
}

function makePending({ sheets, spreadsheetId, now, employees, sign }) {
  const sig = (key, aid, step, json, locJson) => (sign ? sign([key, aid, step, json, locJson].join('\n')) : '');
  // shortcut: 한 인스턴스 안에서만 차례로 쓴다 — 두 인스턴스가 같은 순간에 쓰면 한 줄이 덮일 수 있음. 잦아지면 요청ID 별 별도 저장소로.
  let queue = Promise.resolve();
  const safe = (fn) => (queue = queue.then(fn).catch((e) => console.error('결재 대기 기록 실패:', e.message)));
  async function rows() {
    try {
      const all = (await sheets().spreadsheets.values.get({ spreadsheetId, range: `${SHEET}!A1:L` })).data.values || [];
      if ((all[0] || []).length < HEADER.length) await write(1, HEADER);          // 예전 시트(A~H 머리글)에 새 열 머리글을 한 번 채운다
      return all.slice(1);
    } catch (e) {
      if (!/Unable to parse range/.test(e.message)) throw e;
      await sheets().spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title: SHEET } } }] } });
      await write(1, HEADER);
      return [];
    }
  }
  const write = (rowNum, values) => sheets().spreadsheets.values.update({
    spreadsheetId, range: `${SHEET}!A${rowNum}:L${rowNum}`, valueInputOption: 'RAW', requestBody: { values: [values] },
  });
  return {
    put: (p, approver, loc) => safe(async () => {
      const list = await rows(), key = keyOf(p);
      let i = list.findIndex((r) => r[0] === key);
      const since = i >= 0 ? list[i][7] : now();
      if (i < 0) i = list.findIndex((r) => !r[0]);
      if (i < 0) i = list.length;
      let aid = approver.id || '';
      if (!aid) {
        const e = (await employees()).find((x) => x.email && x.email.toLowerCase() === String(approver.email || '').toLowerCase());
        aid = e ? e.id : '';
      }
      const json = JSON.stringify(p), step = stepOf(p), locJson = loc ? JSON.stringify(loc) : '';
      await write(i + 2, [key, p.docType, p.applicantId, p.applicantName, summaryOf(p), aid, approver.name || '', since,
        json, locJson, step, sig(key, aid, step, json, locJson)]);
    }),
    remove: (p) => safe(async () => {
      const list = await rows(), key = keyOf(p);
      const i = list.findIndex((r) => r[0] === key);
      if (i >= 0) await write(i + 2, HEADER.map(() => ''));
    }),
    // 회수(휴가 상신 취소)·앱 결재용 — 줄을 찾는다. 읽기 오류는 던진다(호출하는 쪽이 판단).
    findKey: async (key) => {
      const r = (await rows()).find((x) => x[0] === key);
      return r ? { key: r[0], docType: r[1], applicantId: r[2], summary: r[4], approverId: r[5] || '', approverName: r[6] || '', since: r[7] || '',
        payload: parse(r[8]), loc: parse(r[9]), step: r[10] === '' || r[10] == null ? null : Number(r[10]),
        signed: !!sign && !!r[11] && r[11] === sig(r[0], r[5] || '', Number(r[10]), r[8] || '', r[9] || '') } : null;
    },
    // 신청자의 결재 대기 휴가 목록
    leavesOf: async (applicantId) => (await rows())
      .filter((x) => x[1] === '휴가' && x[2] === applicantId)
      .map((x) => ({ key: x[0], summary: x[4], approverId: x[5] || '' })),
    // 회수는 실패를 알려야 하므로 오류를 던진다(safe 로 삼키지 않음)
    removeKey: async (key) => {
      const list = await rows();
      const i = list.findIndex((r) => r[0] === key);
      if (i >= 0) await write(i + 2, HEADER.map(() => ''));
      return i >= 0;
    },
  };
}

module.exports = { makePending, keyOf, summaryOf, stepOf, HEADER };
