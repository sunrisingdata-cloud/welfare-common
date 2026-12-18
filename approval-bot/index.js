const { App, ExpressReceiver } = require('@slack/bolt');
const { google } = require('googleapis');

const receiver = new ExpressReceiver({
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  endpoints: '/slack/events',
});

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  receiver,
});

// 기관마다 따로 설치: 기관 값은 모두 환경변수로 받는다(README.md). 꼭 필요한 값이 없으면 시작하지 않는다.
const need = (k) => { const v = (process.env[k] || '').trim(); if (!v) { console.error(`환경변수 ${k} 가 없습니다 — README.md 의 설치 순서를 보세요.`); process.exit(1); } return v; };
const SPREADSHEET_ID = need('SPREADSHEET_ID');
// 서비스기록(sunrising-service-record) 일지 결재 연동용 — Apps Script 가 이 시크릿을 헤더(X-Journal-Secret)로 보내야
// /external/journal-submit 이 받아준다. Cloud Run 환경변수로 설정. 비어 있으면 그 경로는 항상 401.
const JOURNAL_BOT_SECRET = process.env.JOURNAL_BOT_SECRET || '';
// 인사·회계 문서함에서 휴가 등 승인·반려(/external/hr-decide, 2026-12-06) — 위와 다른 비밀값. 비어 있으면 그 경로는 항상 401.
const SUNRISING_DECIDE_SECRET = process.env.SUNRISING_DECIDE_SECRET || '';

// 중복 처리 방지: 이미 처리한 결재 메시지(ts) 기록 (슬랙 재시도 대응)
const processedActions = new Set();
function alreadyProcessed(key) {
  if (processedActions.has(key)) return true;
  processedActions.add(key);
  // 메모리 누적 방지: 1000개 넘으면 오래된 것 정리
  if (processedActions.size > 1000) {
    const arr = Array.from(processedActions);
    arr.slice(0, 500).forEach((k) => processedActions.delete(k));
  }
  return false;
}
const DOC_SHEET = '결재문서';
const OT_SHEET = '시간외근로';
const HOLIDAY_SHEET = '공휴일';
const FIELD_SHEET = '외근대장';
const ATTEND_SHEET = '근태기록';
const GRANT_SHEET = '휴가대장';
const WORKTIME_SHEET = '직원별근무시간설정';
const LOG_SHEET = '처리로그';

// 근태 미기입 '본인 알림'은 아래 계정에만 보낸다. 비어 있으면(기본) 아무에게도 보내지 않는다.
//   4일차 담당자 요약(notifySummaryToAdmins)은 이 목록과 상관없이 그대로 나간다.
const ATTEND_NOTIFY_EMAILS = process.env.ATTEND_NOTIFY_EMAILS !== undefined ? process.env.ATTEND_NOTIFY_EMAILS.split(',').map((x) => x.trim()).filter(Boolean) : [];          // 환경변수는 쉼표로 여러 개

// 서비스 계정 키: Cloud Run 에서는 Secret Manager 를 /secrets/key.json 으로 마운트(KEY_FILE), 로컬 시험은 ./key.json
const KEY_FILE = process.env.KEY_FILE || 'key.json';
const auth = new google.auth.GoogleAuth({
  keyFile: KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});

// 읽기만 하는 곳(/사업요약)은 읽기 전용 권한으로
const readAuth = new google.auth.GoogleAuth({
  keyFile: KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
});

// 캘린더: 도메인 전체 위임으로 직원 본인 계정을 대행
const ADMIN_SLACK_ID = need('ADMIN_SLACK_ID');          // 오류 알림을 받을 관리자 슬랙 사용자 ID
const KEY = JSON.parse(require('fs').readFileSync(KEY_FILE, 'utf8'));
const { delegateTargets, needsDelegateChoice, withDelegateBlock, readDelegateChoice, delegateLine, delegateDetail } = require('./delegate');
const { parseOrg, buildLine, isTopRank, leaveFacts, pickStep, noteOf, rerouteJson } = require('./line');
const { absenceMapFromRows, fieldCoverage, makeWorkTimeFn, isAttendNotifyTarget } = require('./attendance');
const { makePending, keyOf, stepOf } = require('./pending');
const { makeLeaveTypes, balanceHours, isFemale, FOUNDATION_END } = require('./leaveTypes');
const { otcSummary, otcSlim, confirmedSetFromRows, findOtRowIndex, splitHM: splitHMsafe, timeBlocks, clampEnd, stateHM, readTime, otTimeToMin } = require('./overtime');

function calendarClient(userEmail) {
  const jwt = new google.auth.JWT({
    email: KEY.client_email,
    key: KEY.private_key,
    scopes: ['https://www.googleapis.com/auth/calendar'],
    subject: userEmail,
  });
  return google.calendar({ version: 'v3', auth: jwt });
}

// 종일 일정용: 구글은 종료일을 하루 뒤로 적어야 마지막 날이 포함됨
function nextDayStr(ymd) {
  const d = new Date(ymd + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// 일정 생성 후 이벤트 ID 반환. 실패 시 null
async function createCalendarEvent(userEmail, opt) {
  const cal = calendarClient(userEmail);
  const event = { summary: opt.title };
  if (opt.allDay) {
    event.start = { date: opt.startDate };
    event.end = { date: nextDayStr(opt.endDate) };
  } else {
    event.start = { dateTime: `${opt.startDate}T${opt.startTime}:00`, timeZone: 'Asia/Seoul' };
    event.end = { dateTime: `${opt.startDate}T${opt.endTime}:00`, timeZone: 'Asia/Seoul' };
  }
  const res = await cal.events.insert({ calendarId: 'primary', requestBody: event });
  return res.data.id;
}

// 승인 시 캘린더 등록. 실패해도 승인은 진행되도록 여기서 오류를 흡수
async function safeCreateEvent(client, applicantId, opt) {
  try {
    const emps = await getEmployees();
    const me = emps.find((e) => e.id === applicantId);
    if (!me || !me.email) {
      await client.chat.postMessage({ channel: ADMIN_SLACK_ID, text: `캘린더 등록 실패: 직원명부에 이메일 없음 (사번 ${applicantId})` });
      return '';
    }
    return await createCalendarEvent(me.email, opt);
  } catch (err) {
    await client.chat.postMessage({ channel: ADMIN_SLACK_ID, text: `캘린더 등록 실패 (사번 ${applicantId}): ${err.message}` });
    return '';
  }
}

function sheetsClient() {
  return google.sheets({ version: 'v4', auth });
}

async function ensureLogSheet(sheets) {
  try { await sheets.spreadsheets.batchUpdate({ spreadsheetId: SPREADSHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: LOG_SHEET } } }] } }); }
  catch (e) { if (!/already exists/.test(e.message)) throw e; }          // 동시에 둘이 만들려 한 경우
  await sheets.spreadsheets.values.update({ spreadsheetId: SPREADSHEET_ID, range: `${LOG_SHEET}!A1:B1`, valueInputOption: 'RAW', requestBody: { values: [['키', '처리시각']] } });
}

// durable 중복 방지: 이미 처리한 키면 true(스킵), 아니면 처리로그에 기록하고 false(진행)
// 메모리 가드(빠름, 같은 인스턴스) + 처리로그 시트(durable, 인스턴스 갈려도 유지) 이중 방어
async function markProcessed(key) {
  // 1) 메모리 가드 먼저 — 같은 인스턴스 내 거의 동시 재시도 즉시 차단
  if (alreadyProcessed(key)) return true;
  try {
    // 2) 처리로그 시트 확인 — 인스턴스가 갈리거나 재시작돼도 유지됨
    const sheets = sheetsClient();
    let rows;
    try {
      rows = (await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${LOG_SHEET}!A2:A` })).data.values || [];
    } catch (e) {
      if (!/Unable to parse range/.test(e.message)) throw e;
      await ensureLogSheet(sheets);          // 처음 기록할 때 탭이 없으면 머리글과 함께 만든다(기관마다 새로 설치하는 경우)
      rows = [];
    }
    if (rows.some((r) => (r[0] || '').toString() === key)) return true;
    // 3) 처음 처리 → 기록 후 진행
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${LOG_SHEET}!A:B`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[key, nowStr()]] },
    });
    return false;
  } catch (e) {
    processedActions.delete(key);          // 시트를 못 읽고 못 썼으면 처리한 게 아니니 다시 누를 수 있게
    throw e;
  }
}

async function getEmployees() {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: '직원명부!A2:Y',
  });
  const rows = res.data.values || [];
  return rows.map((r) => ({
    id: r[0] || '',
    name: r[1] || '',
    team: r[8] || '',
    rank: r[9] || '',
    email: (r[11] || '').trim(),
    signature: r[12] || '',
    auth: (r[10] || '').toString().trim(), // K열 권한
    gender: (r[24] || '').toString().trim(), // Y열 성별
    join: toYmd(r[21]), // V열 입사일
    active: (r[23] || '').toString().trim().toUpperCase() !== 'N', // X열 재직
  }));
}

// ===================== 전결 (부재 시 상위자에게 위임) =====================

// 오늘 날짜 (YYYY-MM-DD, KST). Cloud Run이 UTC라 +9h 보정
function todayStr() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

// ===================== 결재선 · 부재(위임 → 전결) — 규칙은 line.js =====================

// 인사·회계 `조직설정`. 시트가 아직 없으면 null(결재를 받지 않음). 다른 읽기 오류는 그대로 낸다(엉뚱한 결재자에게 가지 않게).
async function readOrg() {
  try {
    const res = await sheetsClient().spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: '조직설정!A2:C' });
    return parseOrg(res.data.values);
  } catch (e) {
    if (/Unable to parse range/.test(e.message)) return null;
    throw e;
  }
}
// 조직설정 짧은 기억(60초) — 직급 방식인지 신청을 받을 때 바로 알려고. 사람 지정 방식(직급 줄 없음)는 시트를 더 읽지 않고 예전 순서 그대로 응답한다.
const orgCache = { org: undefined, at: 0 };
async function refreshOrgCache() { try { orgCache.org = await readOrg(); orgCache.at = Date.now(); } catch (e) { /* 이전 값 유지 */ } }
const getOrgCached = async () => { if (!orgCache.at || Date.now() - orgCache.at > 120000) await refreshOrgCache(); return orgCache.org; };
setImmediate(refreshOrgCache);
setInterval(refreshOrgCache, 60 * 1000).unref();
async function readLeaveFacts() {
  try {
    const res = await sheetsClient().spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${DOC_SHEET}!A2:P` });
    return leaveFacts(res.data.values);
  } catch (e) {
    console.error('휴가 기록 읽기 실패(부재 아님으로 보고 원래 결재선):', e.message);
    return leaveFacts([]);
  }
}
async function lineContext(employees) {
  const [list, org, facts] = await Promise.all([employees || getEmployees(), readOrg(), readLeaveFacts()]);
  return { employees: list, org, facts };
}

// 결재자가 없을 때의 안내
const noLineText = (c) => (c.org && c.org.rank ? '결재자를 찾을 수 없습니다. 인사·회계 › 설정 › 조직 설정의 직급 순서와 결재 시작 직급을 확인해 주세요.'
  : c.org ? '결재자를 찾을 수 없습니다. 인사·회계 › 설정 › 조직 설정의 팀장와 결재선을 확인해 주세요.'
  : '조직 설정을 저장하기 전에는 결재를 올릴 수 없습니다. 인사·회계 › 설정 › 조직 설정에서 팀장와 결재선을 저장한 뒤 다시 신청해 주세요.');

const DOC_NAME = { 휴가: '휴가', 휴가취소: '휴가', 외근: '외근', 시간외: '시간외', 시간외확인: '시간외 확인서' };
const lineEntry = (employees, id) => { const e = employees.find((x) => x.id === id); return e ? { id: e.id, name: e.name, email: e.email } : { id, name: id, email: '' }; };
// 결재선 + (직급 방식이면) 신청 화면에서 고른 결재자 확인 → { line, error, picks, choices }. values = 제출한 화면의 입력값(없으면 고른 것 없음).
//   직급 방식(조직설정에 '체계/결재시작' 줄이 있을 때만)에서 한 직급에 결재자가 여럿이면 신청자가 고른다. 서버가 후보 안인지 다시 확인하고, 확인된 값만 picks 로 남긴다.
//   사람 지정 방식은 buildLine 이 choices·error 를 내지 않아 line 만 예전과 같게 나온다.
function lineFor(c, applicant, docType, values) {
  const doc = DOC_NAME[docType];
  let b = buildLine(c.org, applicant, c.employees, doc);
  if (b.choices && b.choices.length) b = buildLine(c.org, applicant, c.employees, doc, readPicks(values, b.choices));
  const used = b.used && Object.keys(b.used).length ? b.used : undefined;
  return { line: b.approvers.map((id) => lineEntry(c.employees, id)), error: b.error || '', setup: !!b.setup, picks: used, choices: b.choices || [] };
}
const approversFor = (c, applicant, docType) => lineFor(c, applicant, docType).line;
// 접수하지 못했을 때 신청자에게 줄 안내(직급 방식에서 결재자를 안 골랐거나 후보 밖일 때)
const pickErrorText = (e) => `❌ *접수되지 않았습니다.* ${e}\n신청 화면에 나타나는 '결재자' 칸을 고른 뒤 다시 신청해 주세요.`;
// 설정 문제(결재 시작 직급이 목록에 없음 등)는 신청자가 고칠 수 없으니 관리자에게 알리게 한다
const lineErrText = (lf) => (lf.setup ? `❌ *접수되지 않았습니다.* 결재선 설정에 문제가 있습니다. 관리자에게 인사·회계 › 설정 › 조직 설정 확인을 요청해 주세요.\n(${lf.error})` : pickErrorText(lf.error));
const withPicks = (p, d) => (p.picks ? { ...d, picks: p.picks } : d);          // 결재문서 상세JSON 에 고른 결재자도 남긴다(없으면 예전과 같음)

const pickBlockId = (rank) => `pick_${rank}`;
const pickBlocks = (choices) => (choices || []).map((ch) => ({
  type: 'input', block_id: pickBlockId(ch.rank), label: { type: 'plain_text', text: `${ch.rank} 결재자`.slice(0, 2000) },
  element: {
    type: 'static_select', action_id: 'val', placeholder: { type: 'plain_text', text: '선택' },
    options: ch.candidates.slice(0, 100).map((x) => ({ text: { type: 'plain_text', text: (x.team ? `${x.name} (${x.team})` : x.name).slice(0, 75) }, value: x.id })),
  },
}));
const keepPickBlocks = (blocks) => (blocks || []).filter((b) => String(b.block_id || '').startsWith('pick_'));
function readPicks(values, choices) {
  const out = {};
  for (const ch of choices) {
    const b = values && values[pickBlockId(ch.rank)], o = b && b.val && b.val.selected_option;
    if (o) out[ch.rank] = o.value;
  }
  return out;
}
const choicesOf = (org, applicant, employees, docType) => (org && org.rank ? buildLine(org, applicant, employees, DOC_NAME[docType]).choices : []);
// 입력한 값을 그대로 살려 같은 창을 다시 그릴 때 쓴다(칸마다 시작 값으로)
function reviveBlocks(blocks, values) {
  return (blocks || []).map((b) => {
    const st = b.type === 'input' && !String(b.block_id).startsWith('pick_') && values && values[b.block_id] && values[b.block_id][b.element.action_id];
    if (!st) return b;
    const e = { ...b.element };
    if ((e.type === 'plain_text_input' || e.type === 'number_input') && st.value != null) e.initial_value = String(st.value);
    else if (e.type === 'datepicker' && st.selected_date) e.initial_date = st.selected_date;
    else if (e.type === 'timepicker' && st.selected_time) e.initial_time = st.selected_time;
    else if (e.type === 'static_select' && st.selected_option) e.initial_option = st.selected_option;
    return { ...b, element: e };
  });
}
// 제출 때 직급 방식에서 고르기가 필요한데 비었거나 후보 밖이면, 창을 닫지 않고 그 자리에서 알린다 → ack 에 줄 내용 | null(문제 없음·직급 방식 아님·판단 못 함)
//   칸이 있으면 칸 아래에 오류(errors), 칸이 아직 안 붙었으면 입력값을 살려 칸을 넣은 화면으로 다시 그린다(update). 사람 지정 방식은 기억해 둔 조직설정에 직급 줄이 없어 바로 null — 응답이 늦어지지 않는다.
async function pickGate(client, userId, docType, view) {
  const org = orgCache.org;
  if (!docType || !org || !org.rank) return null;
  try {
    return await Promise.race([(async () => {
      const { applicant, employees } = await findApplicant(client, userId);
      if (!applicant) return null;
      const b = buildLine(org, applicant, employees, DOC_NAME[docType]);
      if (b.setup || !b.choices.length) return null;
      const pk = readPicks(view.state.values, b.choices), errors = {};
      let noBlock = false;
      for (const ch of b.choices) {
        const id = pickBlockId(ch.rank);
        if (!(view.blocks || []).some((x) => x.block_id === id)) noBlock = true;
        if (!pk[ch.rank]) errors[id] = '결재자를 골라 주세요.';
        else if (!ch.candidates.some((x) => x.id === pk[ch.rank])) errors[id] = '후보에 없는 사람입니다. 다시 골라 주세요.';
      }
      if (!Object.keys(errors).length) return null;
      if (!noBlock) return { response_action: 'errors', errors };
      const blocks = reviveBlocks([...(view.blocks || []).filter((x) => !String(x.block_id).startsWith('pick_')), ...pickBlocks(b.choices)], view.state.values);
      return { response_action: 'update', view: { type: 'modal', callback_id: view.callback_id, title: view.title, submit: view.submit, close: view.close, private_metadata: view.private_metadata, blocks } };
    })(), new Promise((r) => setTimeout(() => r(null), ACK_LIMIT_MS).unref())]);
  } catch (e) { return null; }
}
// ack 를 대신한다 — 고칠 것이 있으면 그 내용으로, 없으면 그냥. 이미 고칠 것을 알렸으면 true(이 신청은 여기서 끝).
async function pickAck(ack, client, userId, docType, view) {
  const r = await pickGate(client, userId, docType, view);
  await (r ? ack(r) : ack());
  return !!r;
}
// 창을 연 직후(3초 제한) 신청자를 찾아 고를 직급이 있으면 '○○ 결재자' 칸을 붙인다. 사람 지정 방식이면 아무것도 하지 않는다. 실패해도 제출 때 다시 확인한다.
async function attachPicks(client, opened, userId, docType) {
  try {
    if (!opened || !opened.view) return;
    const org = await getOrgCached();
    if (!org || !org.rank) return;
    const { applicant, employees } = await findApplicant(client, userId);
    if (!applicant) return;
    const choices = choicesOf(org, applicant, employees, docType);
    if (!choices.length) return;
    const v = opened.view;
    await client.views.update({ view_id: v.id, hash: v.hash, view: { type: 'modal', callback_id: v.callback_id, title: v.title, submit: v.submit, close: v.close, private_metadata: v.private_metadata, blocks: [...v.blocks, ...pickBlocks(choices)] } });
  } catch (err) { console.error('결재자 선택 칸 붙이기 실패(제출 때 다시 확인함):', err.message); }
}

// p.line([{id,name,email}])의 p.step 차례에 부재 규칙을 적용한다. 바뀐 내용은 p.delegations 에 남긴다.
async function settleStep(p, ctx) {
  const c = ctx || await lineContext();
  if (!p.delegations) p.delegations = [];
  const applicant = c.employees.find((e) => e.id === p.applicantId) || { id: p.applicantId, team: p.team, rank: p.rank };
  const line = buildLine(c.org, applicant, c.employees, DOC_NAME[p.docType], p.picks);
  const valid = new Set(c.employees.filter((e) => e.active !== false).map((e) => e.id));
  const from = p.line[p.step];
  const r = pickStep(p.line.map((x) => x.id), p.step, line, c.facts, todayStr(), p.applicantId, valid);
  if (r.step === p.step && r.id === from.id) return;
  if (p.line[r.step].id !== r.id) p.line[r.step] = lineEntry(c.employees, r.id);
  p.step = r.step;
  p.delegations.push(noteOf(r.how, from.name, p.line[r.step].name));
}

// 휴가·외근·휴가취소 — 결재자 목록(p.ln)의 p.st 차례를 정해 결재 요청을 보낸다. → { approver, sent }
async function sendDocRequest(client, p, ctx) {
  const c = ctx || await lineContext();
  const q = { docType: p.docType, applicantId: p.applicantId, team: p.team, rank: p.rank, line: p.ln.map((id) => lineEntry(c.employees, id)), step: p.st, picks: p.picks };
  await settleStep(q, c);
  const approver = q.line[q.step];
  p.ln = q.line.map((x) => x.id); p.st = q.step; p.approverName = approver.name;
  if (q.delegations.length) p.note = [p.note, ...q.delegations].filter(Boolean).join(' / ');
  const slackId = approver.email ? await findSlackUserByEmail(client, approver.email) : null;
  if (!slackId) return { approver, sent: false };
  const kind = { 휴가: ['휴가 결재 요청', 'leave', leaveSummary], 외근: ['외근 결재 요청', 'field', fieldSummary], 휴가취소: ['휴가 취소 결재 요청', 'leave_cancel', cancelSummary] }[p.docType];
  const [title, action, summary] = kind;
  const step = p.ln.length > 1 ? `\n결재 단계: ${p.st + 1}/${p.ln.length} (${approver.name})` : '';
  if (!p.rid) p.rid = newRid();
  const value = JSON.stringify(p);
  const posted = await client.chat.postMessage({
    channel: slackId, text: title,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `${summary(p)}${p.note ? `\n• ${p.note}` : ''}${filesToMsg(p.files || [])}\n${step}\n결재를 요청합니다.` } },
      { type: 'actions', elements: [
        { type: 'button', text: { type: 'plain_text', text: '✅ 승인' }, style: 'primary', action_id: `${action}_approve`, value },
        { type: 'button', text: { type: 'plain_text', text: '❌ 반려' }, style: 'danger', action_id: `${action}_reject`, value },
      ]},
    ],
  });
  await pendingList.put(p, approver, { c: posted.channel, t: posted.ts });
  return { approver, sent: true };
}

// 결재 요청마다 붙이는 짧은 번호 — 같은 내용으로 다시 신청해도 중복 처리 열쇠(decideKey)가 겹치지 않게
const newRid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// 결재한 곳 표시: 슬랙이면 그 사람, 앱이면 '이름(인사·회계 앱)'
const who = (a) => (a.slackId ? `<@${a.slackId}>` : `${a.name || ''}(인사·회계 앱)`);
// 결재자에게 줄 안내 — 슬랙이면 DM, 앱이면 응답으로 돌려줄 notes 에 모은다
async function tell(client, a, text) { if (a.slackId) await client.chat.postMessage({ channel: a.slackId, text }); else (a.notes = a.notes || []).push(text); }
const sec = (text) => [{ type: 'section', text: { type: 'mrkdwn', text } }];
// 결재 요청 메시지 바꾸기 — 실패해도 결재 처리는 계속한다(위치를 모르는 예전 신청은 건너뜀)
async function updMsg(client, loc, text, blocks) {
  if (!loc || !loc.c || !loc.t) return;
  try { await client.chat.update({ channel: loc.c, ts: loc.t, text, blocks }); } catch (e) { console.error('결재 메시지 갱신 실패:', e.message); }
}

// 단계가 더 남았으면 다음 결재자에게 넘기고 true. 마지막이면 결재한 사람들을 p.approverName 에 모으고 false.
async function passToNext(client, loc, a, p) {
  if (!p.ln || p.st >= p.ln.length - 1) {          // p.ln 이 없는 것은 예전에 보낸 한 단계 요청
    if (p.ac) p.approverName = [...p.ac, p.approverName].join(' > ');
    return false;
  }
  const by = p.approverName;
  await updMsg(client, loc, '승인함', sec(`${{ 휴가: leaveSummary, 외근: fieldSummary, 휴가취소: cancelSummary }[p.docType](p)}\n\n✅ *${by} 승인* (${who(a)}) — 다음 결재자에게 넘겼습니다.`));
  const next = { ...p, st: p.st + 1, ac: [...(p.ac || []), by] };
  const r = await sendDocRequest(client, next);
  if (!r.sent) await tell(client, a, `다음 결재자(${r.approver.name})의 슬랙 계정을 찾을 수 없어 결재가 멈췄습니다. 관리자에게 알려 주세요.`);
  else if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `${by} 님이 승인하여 *${r.approver.name}* 님에게 결재가 넘어갔습니다.` });
  return true;
}

// 이번 달(yyyy-MM)에 그 직원이 승인받은 보건휴가가 있는지 (월 1회 제한)
async function usedHealthLeaveInMonth(empId, ym) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DOC_SHEET}!A2:P`,
  });
  const rows = res.data.values || [];
  for (const r of rows) {
    if ((r[2] || '').toString() !== empId.toString()) continue; // C 신청자ID
    if ((r[6] || '').toString() !== '휴가') continue;            // G 종류
    if ((r[11] || '').toString() !== '승인') continue;           // L 결과
    let detail = {};
    try { detail = JSON.parse(r[15] || '{}'); } catch (e) { continue; }
    if (detail.leaveType !== '보건휴가') continue;
    const m = (detail.period || '').toString().match(/\d{4}-\d{2}/);
    if (m && m[0] === ym) return true;
  }
  return false;
}

async function findApplicant(client, userId) {
  const info = await client.users.info({ user: userId });
  const email = (info.user.profile.email || '').trim();
  const employees = await getEmployees();
  // 이메일이 비면(게스트·봇·권한 누락) 아무도 아님 — 명부의 이메일 빈 칸과 짝지어 남으로 보이는 일을 막는다(2026-12-08)
  const key = email.toLowerCase();
  const applicant = key ? employees.find((e) => e.email.toLowerCase() === key) : undefined;
  return { applicant, employees, email };
}

async function findSlackUserByEmail(client, email) {
  try {
    const res = await client.users.lookupByEmail({ email });
    return res.user.id;
  } catch (e) {
    return null;
  }
}

// 휴가 종류 = 인사·회계 '휴가 설정'(leaveTypes.js). 켤 때 읽고 5분마다 다시 읽는다.
const leaveTypes = makeLeaveTypes({ sheets: () => sheetsClient(), spreadsheetId: SPREADSHEET_ID });
setImmediate(() => leaveTypes.refresh());
setInterval(() => leaveTypes.refresh(), 5 * 60 * 1000).unref();

function makeDocId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `AP-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 시간외 시간 계산 (종료-시작, 시간 단위 소수, 자정 넘김 없음 가정)
function calcOtHours(startTime, endTime) {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins < 0) mins = 0;
  return Math.round((mins / 60) * 100) / 100; // 시간(소수 2자리)
}

// 공휴일 목록 읽기 (A열 날짜) → 'YYYY-MM-DD' 문자열 Set
async function getHolidays() {
  try {
    const sheets = sheetsClient();
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${HOLIDAY_SHEET}!A2:A`,
    });
    const rows = res.data.values || [];
    const set = new Set();
    for (const r of rows) {
      if (!r[0]) continue;
      set.add(normalizeDate(r[0]));
    }
    return set;
  } catch (e) {
    return new Set(); // 공휴일 시트 없거나 오류 시 빈 Set (주말만 제외)
  }
}

// 다양한 날짜 표기를 'YYYY-MM-DD'로 정규화
function normalizeDate(val) {
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val).trim();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 일 단위 휴가일수 계산: 시작~종료 중 주말·공휴일 제외
function countWorkdays(startDate, endDate, holidaySet) {
  const s = new Date(startDate + 'T00:00:00');
  const e = new Date(endDate + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return 0;
  let count = 0;
  const cur = new Date(s);
  while (cur <= e) {
    const day = cur.getDay(); // 0=일, 6=토
    const p = (n) => String(n).padStart(2, '0');
    const ymd = `${cur.getFullYear()}-${p(cur.getMonth() + 1)}-${p(cur.getDate())}`;
    if (day !== 0 && day !== 6 && !holidaySet.has(ymd)) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

// 시간차 사용시간: (종료-시작), 5시간 이상이면 1시간 휴게 제외
function calcLeaveHours(startTime, endTime) {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins < 0) mins = 0;
  let hours = mins / 60;
  if (hours >= 5) hours -= 1; // 5시간 이상 휴게 1시간
  return Math.round(hours * 100) / 100;
}

// 결재 대기(인사·회계 앱 홈) — 신청하면 넣고 승인·반려하면 지운다
// 결재대기 줄 서명 키 = 서비스 계정 비밀키(봇만 가짐) — 앱 결재가 시트를 손으로 고친 줄을 믿지 않게
const pendingList = makePending({ sheets: () => sheetsClient(), spreadsheetId: SPREADSHEET_ID, now: () => nowStr(), employees: () => getEmployees(),
  sign: (text) => require('crypto').createHmac('sha256', KEY.private_key).update(text).digest('hex') });

// 직원이 쓴 글이 =·+·-·@ 로 시작하면 시트가 수식으로 읽지 않게 앞에 ' 를 붙인다(USER_ENTERED 로 쓰는 줄 전체에 — 숫자·날짜·시간은 그대로)
const cell = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v);
const cells = (r) => r.map(cell);

// 결재문서 시트에 한 줄 추가
async function appendApprovalRow(data) {
  const sheets = sheetsClient();
  const row = [
    data.docId, data.applyTime, data.applicantId, data.applicantName,
    data.team, data.rank, data.docType, data.paid, data.otHours,
    data.fieldwork, data.approverName, data.result, data.approveTime,
    data.rejectReason, data.note, data.detailJson,
    '', '', '', '',           // Q~T 서명(봇 미기입)
    data.attachments || '',   // U 첨부파일
    data.calendarEventId || '', // V 캘린더ID
  ];
  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DOC_SHEET}!A:V`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [cells(row)] },
  });
}

// 모달 file_input 결과에서 파일 목록 추출 → [{name, link}]
function extractFiles(block) {
  const arr = (block && block.val && block.val.files) ? block.val.files : [];
  return arr.map((f) => ({ name: f.name || '파일', link: f.permalink || f.url_private || '' }));
}
// 결재 메시지용: 📎 첨부 텍스트 (링크)
function filesToMsg(files) {
  if (!files || !files.length) return '';
  return '\n📎 첨부: ' + files.map((f) => (f.link ? `<${f.link}|${f.name}>` : f.name)).join(', ');
}
// 시트 U열용: "파일명 링크" 줄바꿈
function filesToCell(files) {
  if (!files || !files.length) return '';
  return files.map((f) => `${f.name} ${f.link}`.trim()).join('\n');
}

// 시간외근로 시트에 한 줄 추가 (직원ID/이름/연월일/시작/종료/비고)
async function appendOtRow(data) {
  const sheets = sheetsClient();
  const row = [data.applicantId, data.applicantName, data.date, data.startTime, data.endTime, data.note || ''];
  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${OT_SHEET}!A:F`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [cells(row)] },
  });
}

// 외근대장에 한 줄 추가
async function appendFieldRow(data) {
  const sheets = sheetsClient();
  const row = [data.applicantId, data.applicantName, data.date, data.startTime, data.endTime, data.place, data.work, data.companion || ''];
  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${FIELD_SHEET}!A:H`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [cells(row)] },
  });
}

// 외근대장에 동일 (직원ID, 날짜, 시작, 종료) 행이 이미 있는지 확인 (중복 저장 방지)
async function fieldRowExists(empId, date, startTime, endTime) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${FIELD_SHEET}!A2:E`,
  });
  const rows = res.data.values || [];
  return rows.some((r) =>
    (r[0] || '').toString() === empId.toString() &&
    normalizeDate(r[2] || '') === normalizeDate(date) &&
    (r[3] || '').toString() === (startTime || '').toString() &&
    (r[4] || '').toString() === (endTime || '').toString()
  );
}

// 직원별근무시간설정에서 해당 직원+월의 근무시간 조회 (없으면 기본 09:00~18:00)
// 시트: A직원ID B이름 C출근 D퇴근 E적용시작월(YYYY-MM) F적용종료월 G비고
async function getWorkTime(empId, dateStr) {
  const defaultTime = { start: '09:00', end: '18:00' };
  try {
    const month = dateStr.slice(0, 7); // 'YYYY-MM'
    const sheets = sheetsClient();
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${WORKTIME_SHEET}!A2:F`,
    });
    const rows = res.data.values || [];
    for (const r of rows) {
      const id = (r[0] || '').toString();
      const startM = (r[4] || '').toString().slice(0, 7);
      const endM = (r[5] || '').toString().slice(0, 7);
      if (id === empId.toString() && startM && endM && month >= startM && month <= endM) {
        return { start: (r[2] || '09:00').toString(), end: (r[3] || '18:00').toString() };
      }
    }
    return defaultTime;
  } catch (e) {
    return defaultTime;
  }
}

// 근태기록에서 해당 직원+날짜 행 찾기 → 행번호(1-based) 또는 null
// 시트: A직원ID B이름 C연월일 D출근 E퇴근 F비고
async function findAttendRow(empId, dateStr) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${ATTEND_SHEET}!A2:F`,
  });
  const rows = res.data.values || [];
  for (let i = 0; i < rows.length; i++) {
    const id = (rows[i][0] || '').toString();
    const d = normalizeDate(rows[i][2]);
    if (id === empId.toString() && d === dateStr) {
      return { rowNum: i + 2, data: rows[i] }; // +2: 헤더(1) + 0-index
    }
  }
  return null;
}

// 외근 승인 시 근태기록 반영 — 외근 시간대로 못 찍은 카드만 근무시간으로 대신 기록한다(attendance.js fieldCoverage):
//   오전 외근 → 출근만, 오후 외근 → 퇴근만, 종일 외근(또는 시간 정보 없음) → 둘 다, 중간 시간대 외근 → 기록 안 함(출퇴근은 직접 찍는다).
//   이미 찍힌 값은 건드리지 않고(빈 칸만 채움) 비고에 "외근: 업무 @장소 (시간대)" 를 적는다.
async function applyFieldToAttendance(p) {
  const sheets = sheetsClient();
  const workTime = await getWorkTime(p.applicantId, p.date);
  const cov = fieldCoverage(workTime, p.startTime, p.endTime);
  if (!cov.cin && !cov.cout) return;
  const noteText = `외근: ${p.work}${p.place ? ' @' + p.place : ''}${(p.startTime || p.endTime) ? ` (${p.startTime || ''}~${p.endTime || ''})` : ''}`;

  const existing = await findAttendRow(p.applicantId, p.date);
  if (!existing) {
    // 행 없음 → 새 행 (못 찍은 카드만 근무시간으로, 비고 = 업무내용)
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${ATTEND_SHEET}!A:F`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [cells([p.applicantId, p.applicantName, p.date, cov.cin ? workTime.start : '', cov.cout ? workTime.end : '', noteText])] },
    });
  } else {
    // 행 있음 → 빈 칸 중 외근으로 못 찍은 것만 채우고, 비고에 업무내용 추가
    const d = existing.data;
    const curIn = (d[3] || '').toString().trim();
    const curOut = (d[4] || '').toString().trim();
    const curNote = (d[5] || '').toString().trim();
    const newIn = curIn || (cov.cin ? workTime.start : '');
    const newOut = curOut || (cov.cout ? workTime.end : '');
    const newNote = curNote ? `${curNote} / ${noteText}` : noteText;
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `${ATTEND_SHEET}!D${existing.rowNum}:F${existing.rowNum}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [cells([newIn, newOut, newNote])] },
    });
  }
}

// ===================== 휴가 =====================

// 'YYYY-MM-DD'로 정규화 (다양한 표기 대응)
function toYmd(v) {
  const s = (v || '').toString().trim();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
  if (m) return `${m[1]}-${('0' + m[2]).slice(-2)}-${('0' + m[3]).slice(-2)}`;
  return s.slice(0, 10);
}

// 슬랙판 잔여(시간): 직원 한 명의 여러 항목을 시트 한 번씩만 읽어 계산 → {항목: 시간}. 계산 규칙은 leaveTypes.js balanceHours.
async function readLeaveSheets() {
  const sheets = sheetsClient();
  return Promise.all([`${GRANT_SHEET}!A2:H`, `${DOC_SHEET}!A2:P`].map((range) => sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range })));
}
async function slackLeaveBalances(emp, items, rows) {
  const [gRes, dRes] = rows || await readLeaveSheets();
  const id = emp.id.toString(), grants = {}, uses = {};
  for (const r of (gRes.data.values || [])) {
    if ((r[0] || '').toString() !== id) continue;
    (grants[r[4]] = grants[r[4]] || []).push({ date: toYmd(r[2]), year: (r[3] || '').toString(), days: parseFloat(r[5]) || 0 });
  }
  for (const r of (dRes.data.values || [])) {
    if ((r[2] || '').toString() !== id || (r[6] || '').toString() !== '휴가' || (r[11] || '').toString() !== '승인') continue;
    let detail = {}; try { detail = JSON.parse(r[15] || '{}'); } catch (e) { continue; }
    const m = (detail.period || '').toString().match(/\d{4}-\d{2}-\d{2}/);
    if (!m) continue;
    (uses[detail.leaveType] = uses[detail.leaveType] || []).push({ date: m[0], hours: parseFloat(detail.usedHours) || 0 });
  }
  const today = todayStr();
  return Object.fromEntries(items.map((item) => [item, balanceHours({ item, grants: grants[item] || [], uses: uses[item] || [], today, join: emp.join })]));
}

// 잔여 부족 체크: 발생항목(잔여개념 없음)은 항상 통과. 부족하면 안내문 반환, 충분하면 null
async function checkLeaveShortage(emp, item, needHours) {
  if (leaveTypes.noBalance(item)) return null; // 잔여 개념 없음
  const bal = (await slackLeaveBalances(emp, [item]))[item];
  if (needHours > bal + 0.001) {
    return `${item} 잔여가 부족합니다. (필요 ${needHours}시간 / 잔여 ${Math.max(bal, 0)}시간)`;
  }
  return null;
}

// 휴가 모달 view 객체 (종류 옵션만 바뀜)
function leaveModalView(options, extraBlocks) {
  return {
    type: 'modal', callback_id: 'leave_submit',
    title: { type: 'plain_text', text: '휴가 신청' },
    submit: { type: 'plain_text', text: '신청' },
    close: { type: 'plain_text', text: '취소' },
    blocks: [
      {
        type: 'input', block_id: 'leave_type', label: { type: 'plain_text', text: '휴가 종류' },
        element: {
          type: 'static_select', action_id: 'val',
          placeholder: { type: 'plain_text', text: '선택' },
          options: options,
        },
      },
      { type: 'input', block_id: 'start_date', dispatch_action: true, label: { type: 'plain_text', text: '시작일' }, element: { type: 'datepicker', action_id: 'val' } },
      { type: 'input', block_id: 'start_time', dispatch_action: true, optional: true, label: { type: 'plain_text', text: '시작 시간 (시간차만 입력, 일 단위는 비움)' }, element: { type: 'timepicker', action_id: 'val' } },
      { type: 'input', block_id: 'end_date', dispatch_action: true, label: { type: 'plain_text', text: '종료일' }, element: { type: 'datepicker', action_id: 'val' } },
      { type: 'input', block_id: 'end_time', dispatch_action: true, optional: true, label: { type: 'plain_text', text: '종료 시간 (시간차만 입력, 일 단위는 비움)' }, element: { type: 'timepicker', action_id: 'val' } },
      { type: 'input', block_id: 'reason', optional: true, label: { type: 'plain_text', text: '사유' }, element: { type: 'plain_text_input', action_id: 'val', multiline: true } },
      ...(extraBlocks || []),          // 직급 방식의 '○○ 결재자' 칸(없으면 비어 있음)
      { type: 'divider' },
      { type: 'context', elements: [{ type: 'mrkdwn', text: '💡 *믹스 사용*: 하루를 두 종류로 나눠 쓸 때만 아래를 입력하세요. (예: 대체휴무 5시간 + 연차 3시간)' }] },
      {
        type: 'input', block_id: 'sub_type', optional: true, label: { type: 'plain_text', text: '휴가 분할 (선택)' },
        element: { type: 'static_select', action_id: 'val', placeholder: { type: 'plain_text', text: '선택 안 함' }, options: options },
      },
      { type: 'input', block_id: 'sub_hours', optional: true, label: { type: 'plain_text', text: '분할 사용 시간 (선택)' }, element: { type: 'number_input', action_id: 'val', is_decimal_allowed: true, min_value: '0' } },
      { type: 'input', block_id: 'leave_file', optional: true, label: { type: 'plain_text', text: '증빙 첨부 (선택)' }, element: { type: 'file_input', action_id: 'val', max_files: 5 } },
    ],
  };
}

// 이 서버(Cloud Run)는 응답(ack)한 뒤에는 CPU 를 거의 못 써서 뒤의 처리가 한참 걸린다. 그래서 창을 열고 잔여를 붙인 다음 응답한다.
//   슬랙은 3초 안에 응답해야 하므로 ACK_LIMIT_MS 가 지나면 먼저 응답하고 나머지를 이어 간다.
const ACK_LIMIT_MS = 2300;
app.command('/휴가신청', async ({ ack, body, client }) => {
  const sheetRows = readLeaveSheets();          // 명부를 찾는 동안 함께 읽는다
  sheetRows.catch(() => {});                    // 실패는 아래에서 await 할 때 처리
  const show = (async () => {
    const opened = await client.views.open({ trigger_id: body.trigger_id, view: leaveModalView(leaveTypes.options(null)) });          // 이름만 먼저
    // 그 사이 창이 바뀌었으면(hash) 이름만 둔다 — 잔여는 신청할 때 다시 확인한다.
    try {
      const [{ applicant, employees }, , org] = await Promise.all([findApplicant(client, body.user_id), leaveTypes.refresh(), getOrgCached()]);
      if (!applicant) return;
      const balances = await slackLeaveBalances(applicant, leaveTypes.names().filter((n) => !leaveTypes.noBalance(n)), await sheetRows);
      await client.views.update({ view_id: opened.view.id, hash: opened.view.hash, view: leaveModalView(leaveTypes.options(balances, applicant), pickBlocks(choicesOf(org, applicant, employees, '휴가'))) });
    } catch (err) { console.error('휴가 잔여 표시 실패(이름만 표시):', (err.data && err.data.error) || err.message); }
  })();
  let timer;
  await Promise.race([show.catch(() => {}), new Promise((r) => { timer = setTimeout(r, ACK_LIMIT_MS); })]);
  clearTimeout(timer);
  await ack();
  await show;
});

// 휴가 날짜·시간을 고를 때마다: 결재하는 사람의 일 단위 2일 이상이면 '결재 위임' 칸을 넣고, 아니면 뺀다(delegate.js).
//   다른 칸에 고른 값은 슬랙이 그대로 둔다(block_id·action_id 가 같으면).
app.action({ block_id: /^(start_date|end_date|start_time|end_time)$/, action_id: 'val' }, async ({ ack, body, client }) => {
  await ack();
  const view = body.view;
  try {
    if (!view || view.callback_id !== 'leave_submit') return;
    const v = view.state.values;
    const startDate = v.start_date && v.start_date.val.selected_date, endDate = v.end_date && v.end_date.val.selected_date;
    const hourly = !!(v.start_time && v.start_time.val.selected_time && v.end_time && v.end_time.val.selected_time);
    let targets = [];
    if (startDate && endDate && !hourly) {
      const days = countWorkdays(startDate, endDate, await getHolidays());
      if (needsDelegateChoice('일단위', days)) { const f = await findApplicant(client, body.user.id); targets = f.applicant ? delegateTargets(f.applicant, f.employees, await readOrg()) : []; }
    }
    const has = view.blocks.some((b) => b.block_id === 'delegate');
    if (has === !!targets.length) return;          // 바뀔 것이 없으면 다시 그리지 않는다
    await client.views.update({
      view_id: view.id, hash: view.hash,
      view: { type: 'modal', callback_id: view.callback_id, title: view.title, submit: view.submit, close: view.close, blocks: withDelegateBlock(view.blocks, targets) },
    });
  } catch (err) { console.error('휴가 모달 갱신 실패(제출 때 다시 확인함):', err.message); }
});

app.view('leave_submit', async ({ ack, body, view, client }) => {
  if (await pickAck(ack, client, body.user.id, '휴가', view)) return;
  await leaveTypes.refresh();          // 방식·유급/무급은 지금 설정으로
  const v = view.state.values;
  const leaveType = v.leave_type.val.selected_option.value;
  const startDate = v.start_date.val.selected_date;
  const startTime = v.start_time.val.selected_time;
  const endDate = v.end_date.val.selected_date;
  const endTime = v.end_time.val.selected_time;
  const reason = v.reason.val.value || '';
  const files = extractFiles(v.leave_file);
  const subType = (v.sub_type && v.sub_type.val && v.sub_type.val.selected_option) ? v.sub_type.val.selected_option.value : '';
  const subHours = (v.sub_hours && v.sub_hours.val && v.sub_hours.val.value) ? parseFloat(v.sub_hours.val.value) : 0;
  const applicantUserId = body.user.id;

  try {
    const { applicant, employees, email } = await findApplicant(client, applicantUserId);
    if (!applicant) {
      await client.chat.postMessage({ channel: applicantUserId, text: `휴가 신청 실패: 직원명부에서 회원님을 찾을 수 없습니다 (이메일: ${email}).` });
      return;
    }

    // 보건휴가: 여성만 + 월 1회 제한
    if (leaveType === '보건휴가') {
      if (!isFemale(applicant)) {
        await client.chat.postMessage({ channel: applicantUserId, text: '보건휴가는 여성 직원만 신청할 수 있습니다.' });
        return;
      }
      const ym = (startDate || '').slice(0, 7);
      if (ym && await usedHealthLeaveInMonth(applicant.id, ym)) {
        await client.chat.postMessage({ channel: applicantUserId, text: `보건휴가는 월 1회만 사용할 수 있습니다. (${ym} 이미 사용됨)` });
        return;
      }
    }

    const ctx = await lineContext(employees);
    const lf = lineFor(ctx, applicant, '휴가', v);
    if (lf.error) { await client.chat.postMessage({ channel: applicantUserId, text: lineErrText(lf) }); return; }
    const line = lf.line;
    if (!line.length) { await client.chat.postMessage({ channel: applicantUserId, text: noLineText(ctx) }); return; }

    // 형태 판단: 시간을 비우면 일단위, 채우면 시간차
    const isHourly = !!(startTime && endTime);
    let form, usedHours, periodText;
    if (isHourly) {
      form = '시간차';
      usedHours = calcLeaveHours(startTime, endTime);
      periodText = `${startDate} ${startTime}~${endTime}`;
    } else {
      form = '일단위';
      const holidays = await getHolidays();
      const days = countWorkdays(startDate, endDate, holidays);
      usedHours = days * 8;
      periodText = (startDate === endDate) ? `${startDate} (${days}일)` : `${startDate}~${endDate} (${days}일)`;
    }

    // 믹스 여부: 보조 항목+시간이 있으면 하루를 두 항목으로 분할
    const isMix = !!(subType && subHours > 0);
    let mainHours = usedHours;
    if (isMix) {
      if (subType === leaveType) {
        await client.chat.postMessage({ channel: applicantUserId, text: '믹스 신청 실패: 주 항목과 보조 항목이 같습니다.' });
        return;
      }
      if (subHours >= usedHours) {
        await client.chat.postMessage({ channel: applicantUserId, text: `믹스 신청 실패: 보조 시간(${subHours}h)이 전체 사용시간(${usedHours}h)보다 크거나 같습니다.` });
        return;
      }
      mainHours = usedHours - subHours;
    }

    // 개관기념일은 올해 6월 30일까지의 날짜만 (6월에 신청해도 7월 날짜는 안 됨)
    if ((leaveType === '개관기념일' || (isMix && subType === '개관기념일')) && (endDate || startDate) > `${todayStr().slice(0, 4)}-${FOUNDATION_END}`) {
      await client.chat.postMessage({ channel: applicantUserId, text: '❌ 개관기념일 휴가는 올해 6월 30일까지만 사용할 수 있습니다.' });
      return;
    }

    // 잔여 초과 체크 (부여항목만). 초과면 결재 안 올리고 신청자에게 안내
    const mainShort = await checkLeaveShortage(applicant, leaveType, mainHours);
    if (mainShort) { await client.chat.postMessage({ channel: applicantUserId, text: `❌ ${mainShort}` }); return; }
    if (isMix) {
      const subShort = await checkLeaveShortage(applicant, subType, subHours);
      if (subShort) { await client.chat.postMessage({ channel: applicantUserId, text: `❌ ${subShort}` }); return; }
    }

    // 결재 위임(결재하는 사람의 일 단위 2일 이상) — 칸이 뜨기 전에 빠르게 눌러 고르지 못했으면 접수하지 않는다
    const targets = needsDelegateChoice(form, usedHours / 8) ? delegateTargets(applicant, employees, ctx.org) : [];
    const choice = targets.length ? readDelegateChoice(v, targets) : null;
    if (choice && !choice.chosen) {
      await client.chat.postMessage({ channel: applicantUserId, text: '휴가가 *접수되지 않았습니다.* 2일 이상 휴가는 *결재 위임*을 골라야 합니다. `/휴가신청` 에서 날짜를 고른 뒤, 아래에 나타나는 결재 위임 칸을 선택해 다시 신청해 주세요.' });
      return;
    }

    const payload = {
      ...(choice ? { dg: choice.delegate } : {}),
      docType: '휴가', leaveType, form, startDate, startTime: startTime || '', endDate, endTime: endTime || '', reason,
      usedHours, periodText, mainHours,
      isMix, subType: subType || '', subHours: isMix ? subHours : 0,
      applicantId: applicant.id, applicantName: applicant.name, team: applicant.team, rank: applicant.rank,
      applicantSlackId: applicantUserId,
      paid: leaveTypes.paid(leaveType),
      note: '', files, ln: line.map((x) => x.id), st: 0,
      ...(lf.picks ? { picks: lf.picks } : {}),
    };

    const { approver, sent } = await sendDocRequest(client, payload, ctx);
    if (!sent) { await client.chat.postMessage({ channel: applicantUserId, text: `결재자(${approver.name})의 슬랙 계정을 찾을 수 없습니다.` }); return; }
    await client.chat.postMessage({ channel: applicantUserId, text: `휴가 신청이 접수되어 *${approver.name}* 님에게 결재 요청되었습니다.\n${leaveSummary(payload)}${filesToMsg(files)}` });
  } catch (err) {
    await client.chat.postMessage({ channel: applicantUserId, text: `오류: ${err.message}` });
  }
});

function cancelSummary(p) {
  return `*휴가 취소 신청*\n• 신청자: ${p.applicantName} (${p.team} / ${p.rank})\n• 대상: ${p.leaveType} / ${p.period} / ${p.usedHours}시간\n• 사유: ${p.reason || '(없음)'}`;
}

function leaveSummary(p) {
  const mixText = p.isMix ? `\n• 믹스: ${p.leaveType} ${p.mainHours}시간 + ${p.subType} ${p.subHours}시간` : '';
  return `*휴가 신청*\n• 신청자: ${p.applicantName} (${p.team} / ${p.rank})\n• 종류: ${p.leaveType} (${p.paid}) / 형태: ${p.form}\n• 기간: ${p.periodText}\n• 사용시간: ${p.usedHours}시간${mixText}\n• 사유: ${p.reason || '(없음)'}${delegateLine(p)}`;
}

// ── 승인·반려 본체 (2026-12-06) — 슬랙 단추와 인사·회계 문서함(/external/hr-decide, hrDecide.js)이 같은 함수를 쓴다 ──
//   loc = 결재 요청 슬랙 메시지 {c,t}(없으면 메시지는 그대로 둔다), a = 결재한 곳 { slackId } 또는 앱 { name }(앱이면 결재자에게 줄 안내는 a.notes 로 모아 응답).
//   오류는 던진다(슬랙은 결재자에게 DM, 앱은 응답으로). 중복은 runDecide 가 막는다.
async function decideLeave(client, p, act, reason, loc, a) {
  if (await leaveWithdrawn(p)) {
    await updMsg(client, loc, '회수됨', sec(`${leaveSummary(p)}\n\n↩️ *신청자가 회수한 신청입니다.* ${act === 'approve' ? '결재' : '반려'}하지 않습니다.`));
    return { ok: false, message: '신청자가 회수한 신청입니다.' };
  }
  if (act === 'reject') {
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: p.paid, otHours: '', fieldwork: '',
      approverName: p.approverName, result: '반려', approveTime: nowStr(), rejectReason: reason, note: '',
      detailJson: JSON.stringify(withPicks(p, { leaveType: p.leaveType, form: p.form, period: p.periodText, usedHours: p.usedHours, reason: p.reason })),
    });
    await pendingList.remove(p);
    await updMsg(client, loc, '반려됨', sec(`${leaveSummary(p)}\n\n❌ *반려됨* (결재자: ${who(a)})\n• 반려 사유: ${reason}`));
    if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `휴가 신청이 *반려*되었습니다.\n• 사유: ${reason}\n${leaveSummary(p)}` });
    return;
  }
  await updMsg(client, loc, '처리 중', sec(`⏳ *처리 중입니다...* (결재자: ${who(a)})`));
  if (await passToNext(client, loc, a, p)) return;
  // 캘린더 등록 (믹스여도 일정은 1개)
  const calId = await safeCreateEvent(client, p.applicantId, {
    title: `[휴가] ${p.leaveType}`,
    allDay: p.form !== '시간차',
    startDate: p.startDate,
    endDate: p.endDate || p.startDate,
    startTime: p.startTime,
    endTime: p.endTime,
  });

  if (p.isMix) {
    // 주 항목 행
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: p.paid, otHours: '', fieldwork: '',
      approverName: p.approverName, result: '승인', approveTime: nowStr(), rejectReason: '', note: `${p.note || ''}${p.note ? ' / ' : ''}믹스(주)`.trim(),
      detailJson: JSON.stringify(withPicks(p, { leaveType: p.leaveType, form: p.form, period: p.periodText, usedHours: p.mainHours, reason: p.reason, ...delegateDetail(p) })),
      attachments: filesToCell(p.files), calendarEventId: calId,
    });
    // 보조 항목 행
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: p.paid, otHours: '', fieldwork: '',
      approverName: p.approverName, result: '승인', approveTime: nowStr(), rejectReason: '', note: '믹스(보조)',
      detailJson: JSON.stringify(withPicks(p, { leaveType: p.subType, form: p.form, period: p.periodText, usedHours: p.subHours, reason: p.reason })),
      attachments: '', calendarEventId: calId,
    });
  } else {
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: p.paid, otHours: '', fieldwork: '',
      approverName: p.approverName, result: '승인', approveTime: nowStr(), rejectReason: '', note: p.note || '',
      detailJson: JSON.stringify(withPicks(p, { leaveType: p.leaveType, form: p.form, period: p.periodText, usedHours: p.usedHours, reason: p.reason, ...delegateDetail(p) })),
      attachments: filesToCell(p.files), calendarEventId: calId,
    });
  }
  await pendingList.remove(p);
  // 위임받은 분에게 알림(실패해도 승인은 끝난 것)
  if (p.dg) {
    try {
      const to = (await getEmployees()).find((e) => e.id === p.dg.id);
      const slackId = to && await findSlackUserByEmail(client, to.email);
      if (slackId) await client.chat.postMessage({ channel: slackId, text: `*결재 위임 안내*\n${p.applicantName} 님의 휴가 기간(${p.periodText})에 올라오는 결재가 회원님께 옵니다.` });
    } catch (e) { console.error('결재 위임 알림 실패:', e.message); }
  }
  await updMsg(client, loc, '승인 완료', sec(`${leaveSummary(p)}\n\n✅ *승인됨* (결재자: ${who(a)})`));
  if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `휴가 신청이 *승인*되었습니다.\n${leaveSummary(p)}` });
}

// ===================== 시간외 (순차 결재) =====================

// 시간외 신청 모달 — 시작을 고르면 종료 목록이 그 이후만 보이도록 앱이 모달을 다시 그린다(otDynamic 참고). st = 지금까지 고른 값.
const OT_SUBMIT_VIEW = {
  type: 'modal', callback_id: 'ot_submit',
  title: { type: 'plain_text', text: '시간외 신청' },
  submit: { type: 'plain_text', text: '신청' },
  close: { type: 'plain_text', text: '취소' },
};
function otSubmitBlocks(st) {
  st = st || {};
  const c = clampEnd(st.sh || '', st.sm || '', st.eh || '', st.em || '');
  const ver = (st.ever || 0) + (c.reset ? 1 : 0);
  return [
    { type: 'input', block_id: 'ot_date', label: { type: 'plain_text', text: '날짜' }, element: Object.assign({ type: 'datepicker', action_id: 'val' }, st.date ? { initial_date: st.date } : {}) },
    ...timeBlocks('ot_start', '시작', { h: st.sh, m: st.sm }, { dispatchH: true, dispatchM: true }),
    ...timeBlocks('ot_end', '종료', { h: c.h, m: c.m }, { afterH: st.sh, afterM: st.sm, dispatchH: true, ver }),
    { type: 'input', block_id: 'ot_reason', optional: true, label: { type: 'plain_text', text: '업무내용' }, element: Object.assign({ type: 'plain_text_input', action_id: 'val', multiline: true }, st.reason ? { initial_value: st.reason } : {}) },
  ];
}

app.command('/시간외신청', async ({ ack, body, client }) => {
  await ack();
  const opened = await client.views.open({ trigger_id: body.trigger_id, view: Object.assign({}, OT_SUBMIT_VIEW, { blocks: otSubmitBlocks() }) });
  await attachPicks(client, opened, body.user_id, '시간외');
});

// 시간외 확인서 모달 — 같은 방식(실제 시작을 고르면 실제 종료는 그 이후만)
const OT_CONFIRM_VIEW = {
  type: 'modal', callback_id: 'ot_confirm_submit',
  title: { type: 'plain_text', text: '시간외 확인서' },
  submit: { type: 'plain_text', text: '작성' }, close: { type: 'plain_text', text: '취소' },
};
function otConfirmBlocks(d, st) {
  st = st || {};
  const c = clampEnd(st.sh, st.sm, st.eh, st.em);
  const ver = (st.ever || 0) + (c.reset ? 1 : 0);
  return [
    { type: 'section', text: { type: 'mrkdwn', text: `*신청 내용*\n• 일자: ${d.date}\n• 예정: ${d.ps} ~ ${d.pe}\n• 사유: ${d.reason || '(없음)'}` } },
    ...timeBlocks('astart', '실제 시작', { h: st.sh, m: st.sm }, { dispatchH: true, dispatchM: true }),
    ...timeBlocks('aend', '실제 종료', { h: c.h, m: c.m }, { afterH: st.sh, afterM: st.sm, dispatchH: true, ver }),
    { type: 'input', block_id: 'anote', optional: true, label: { type: 'plain_text', text: '비고' }, element: Object.assign({ type: 'plain_text_input', action_id: 'val' }, st.note ? { initial_value: st.note } : {}) },
  ];
}

// 시작(시·분)·종료(시)를 고른 즉시 모달을 다시 그려, 종료 목록에서 시작 이전 시각을 뺀다(슬랙 views.update, 1초 안팎).
//   고른 날짜·업무내용·비고·이미 고른 값은 그대로 다시 채운다. 종료가 새 시작 이전이 돼 버리면 그 칸만 비운다.
app.action({ block_id: /^(ot_start_[hm]|ot_end_h|astart_[hm]|aend_h)(#\d+)?$/, action_id: 'val' }, async ({ ack, body, client }) => {
  await ack();
  const view = body.view;
  try {
    if (!view || !view.state) return;
    const v = view.state.values;
    if (view.callback_id === 'ot_submit') {
      const s = stateHM(v, 'ot_start'), e = stateHM(v, 'ot_end');
      const st = { date: v.ot_date && v.ot_date.val.selected_date, reason: v.ot_reason && v.ot_reason.val.value, sh: s.h, sm: s.m, eh: e.h, em: e.m, ever: e.ver };
      await client.views.update({ view_id: view.id, hash: view.hash, view: Object.assign({}, OT_SUBMIT_VIEW, { blocks: [...otSubmitBlocks(st), ...keepPickBlocks(view.blocks)] }) });
    } else if (view.callback_id === 'ot_confirm_submit') {
      let d = {}; try { d = JSON.parse(view.private_metadata); } catch (err) { return; }
      const s = stateHM(v, 'astart'), e = stateHM(v, 'aend');
      const st = { note: v.anote && v.anote.val.value, sh: s.h, sm: s.m, eh: e.h, em: e.m, ever: e.ver };
      await client.views.update({ view_id: view.id, hash: view.hash, view: Object.assign({}, OT_CONFIRM_VIEW, { private_metadata: view.private_metadata, blocks: [...otConfirmBlocks(d, st), ...keepPickBlocks(view.blocks)] }) });
    }
  } catch (err) { console.error('시간외 모달 갱신 실패(무시 — 제출 때 다시 확인함):', err.message); }
});

// 시간외 요약
function otSummary(p) {
  const hours = calcOtHours(p.startTime, p.endTime);
  return `*시간외 신청*\n• 신청자: ${p.applicantName} (${p.team} / ${p.rank})\n• 일시: ${p.date} ${p.startTime} ~ ${p.endTime} (${hours}시간)\n• 업무내용: ${p.reason || '(없음)'}`;
}

// 현재 결재 단계의 결재자에게 메시지 전송
async function sendOtToApprover(client, p, applicantSlackFallback) {
  const stepApprover = p.line[p.step]; // {name, email}
  const approverSlackId = await findSlackUserByEmail(client, stepApprover.email);
  if (!approverSlackId) {
    if (applicantSlackFallback) {
      await client.chat.postMessage({ channel: applicantSlackFallback, text: `결재자(${stepApprover.name})의 슬랙 계정을 찾을 수 없습니다.` });
    }
    return false;
  }
  const totalSteps = p.line.length;
  const stepInfo = `결재 단계: ${p.step + 1}/${totalSteps} (${stepApprover.name})`;
  if (!p.rid) p.rid = newRid();
  const posted = await client.chat.postMessage({
    channel: approverSlackId, text: '시간외 결재 요청',
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `${otSummary(p)}\n\n${stepInfo}\n결재를 요청합니다.` } },
      { type: 'actions', elements: [
        { type: 'button', text: { type: 'plain_text', text: '✅ 승인' }, style: 'primary', action_id: 'ot_approve', value: JSON.stringify(p) },
        { type: 'button', text: { type: 'plain_text', text: '❌ 반려' }, style: 'danger', action_id: 'ot_reject', value: JSON.stringify(p) },
      ]},
    ],
  });
  await pendingList.put(p, stepApprover, { c: posted.channel, t: posted.ts });
  return true;
}

app.view('ot_submit', async ({ ack, body, view, client }) => {
  const v = view.state.values;
  const date = v.ot_date.val.selected_date;
  const startTime = readTime(v, 'ot_start');
  const endTime = readTime(v, 'ot_end');
  const reason = v.ot_reason.val.value || '';
  if (!startTime || !endTime || otTimeToMin(endTime) <= otTimeToMin(startTime)) {
    // 종료가 시작 이후가 아님(목록에서 걸러지지만 빠르게 눌렀을 때 대비) — 모달을 닫지 않고 알림
    await ack({ response_action: 'errors', errors: { [stateHM(v, 'ot_end').mKey]: '종료 시간은 시작 시간보다 늦어야 합니다.' } });
    return;
  }
  if (await pickAck(ack, client, body.user.id, '시간외', view)) return;
  const applicantUserId = body.user.id;

  try {
    const { applicant, employees, email } = await findApplicant(client, applicantUserId);
    if (!applicant) {
      await client.chat.postMessage({ channel: applicantUserId, text: `시간외 신청 실패: 직원명부에서 찾을 수 없습니다 (이메일: ${email}).` });
      return;
    }
    const ctx = await lineContext(employees);
    const lf = lineFor(ctx, applicant, '시간외', v);
    if (lf.error) { await client.chat.postMessage({ channel: applicantUserId, text: lineErrText(lf) }); return; }
    const line = lf.line;          // 순차 결재 [{id,name,email}]
    if (!line.length) { await client.chat.postMessage({ channel: applicantUserId, text: noLineText(ctx) }); return; }

    const p = {
      docType: '시간외', date, startTime, endTime, reason,
      applicantId: applicant.id, applicantName: applicant.name, team: applicant.team, rank: applicant.rank,
      applicantSlackId: applicantUserId,
      line, step: 0, delegations: [],
      ...(lf.picks ? { picks: lf.picks } : {}),
    };

    await settleStep(p, ctx);          // 첫 결재자가 부재면 위임·전결

    const sent = await sendOtToApprover(client, p, applicantUserId);
    if (sent) {
      await client.chat.postMessage({ channel: applicantUserId, text: `시간외 신청이 접수되어 결재가 시작되었습니다.\n${otSummary(p)}\n결재라인: ${line.map((x) => x.name).join(' → ')}` });
    }
  } catch (err) {
    await client.chat.postMessage({ channel: applicantUserId, text: `오류: ${err.message}` });
  }
});

async function decideOt(client, p, act, reason, loc, a) {
  const cur = p.line[p.step];
  if (act === 'reject') {
    // 반려 → 시트 저장(반려), 중단
    const hours = calcOtHours(p.startTime, p.endTime);
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: '', otHours: hours, fieldwork: '',
      approverName: cur.name, result: '반려', approveTime: nowStr(), rejectReason: reason, note: `${p.step + 1}단계에서 반려`,
      detailJson: JSON.stringify(withPicks(p, { date: p.date, start: p.startTime, end: p.endTime, hours, reason: p.reason })),
    });
    await pendingList.remove(p);
    await updMsg(client, loc, '반려됨', sec(`${otSummary(p)}\n\n❌ *반려됨* (${cur.name}, ${who(a)})\n• 반려 사유: ${reason}`));
    if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `시간외 신청이 *반려*되었습니다.\n• 반려자: ${cur.name}\n• 사유: ${reason}\n${otSummary(p)}` });
    return;
  }
  if (!p.approvedChain) p.approvedChain = [];
  p.approvedChain.push(cur.name); // 실제 결재한 사람만 누적 (부재 전결자 제외)
  // 현재 단계 승인 → 메시지 갱신
  await updMsg(client, loc, '승인함', sec(`${otSummary(p)}\n\n✅ *${cur.name} 승인* (${who(a)})`));

  const isLast = p.step >= p.line.length - 1;
  if (isLast) {
    // 최종 승인 → 시트 2개 저장
    const hours = calcOtHours(p.startTime, p.endTime);
    const approverChain = (p.approvedChain && p.approvedChain.length ? p.approvedChain : p.line.map((x) => x.name)).join(' > ');
    const otNote = (p.delegations && p.delegations.length) ? '전결: ' + p.delegations.join('; ') : '';
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: '', otHours: hours, fieldwork: '',
      approverName: approverChain, result: '승인', approveTime: nowStr(), rejectReason: '', note: otNote,
      detailJson: JSON.stringify(withPicks(p, { date: p.date, start: p.startTime, end: p.endTime, hours, reason: p.reason })),
    });
    await appendOtRow({
      applicantId: p.applicantId, applicantName: p.applicantName, date: p.date,
      startTime: p.startTime, endTime: p.endTime, note: p.reason,
    });
    await pendingList.remove(p);
    if (p.applicantSlackId) {
      const confirmVal = JSON.stringify({ date: p.date, ps: p.startTime, pe: p.endTime, aid: p.applicantId, an: p.applicantName, team: p.team, rank: p.rank, reason: p.reason });
      await client.chat.postMessage({
        channel: p.applicantSlackId, text: '시간외 신청이 최종 승인되었습니다.',
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: `시간외 신청이 *최종 승인*되었습니다.\n${otSummary(p)}\n\n근로 후 아래 버튼으로 *확인서*를 작성하세요.` } },
          { type: 'actions', elements: [{ type: 'button', action_id: 'ot_confirm_open', style: 'primary', text: { type: 'plain_text', text: '✅ 확인서 작성' }, value: confirmVal }] },
        ],
      });
    }
  } else {
    // 다음 결재자에게 전달 (이 시점에 부재면 위임·전결)
    p.step += 1;
    await settleStep(p);
    await sendOtToApprover(client, p, p.applicantSlackId);
    if (p.applicantSlackId) {
      const next = p.line[p.step];
      await client.chat.postMessage({ channel: p.applicantSlackId, text: `${cur.name} 님이 승인하여 *${next.name}* 님에게 결재가 넘어갔습니다.` });
    }
  }
}

// ===================== 외근 =====================

app.command('/외근신청', async ({ ack, body, client }) => {
  await ack();
  const opened = await client.views.open({
    trigger_id: body.trigger_id,
    view: {
      type: 'modal', callback_id: 'field_submit',
      title: { type: 'plain_text', text: '외근 신청' },
      submit: { type: 'plain_text', text: '신청' },
      close: { type: 'plain_text', text: '취소' },
      blocks: [
        { type: 'input', block_id: 'field_date', label: { type: 'plain_text', text: '날짜' }, element: { type: 'datepicker', action_id: 'val' } },
        { type: 'input', block_id: 'field_start', label: { type: 'plain_text', text: '시작 시간' }, element: { type: 'timepicker', action_id: 'val' } },
        { type: 'input', block_id: 'field_end', label: { type: 'plain_text', text: '종료 시간' }, element: { type: 'timepicker', action_id: 'val' } },
        { type: 'input', block_id: 'field_place', label: { type: 'plain_text', text: '행선지' }, element: { type: 'plain_text_input', action_id: 'val' } },
        { type: 'input', block_id: 'field_work', label: { type: 'plain_text', text: '업무내용' }, element: { type: 'plain_text_input', action_id: 'val', multiline: true } },
        { type: 'input', block_id: 'field_companion', optional: true, label: { type: 'plain_text', text: '동행직원' }, element: { type: 'plain_text_input', action_id: 'val' } },
        { type: 'input', block_id: 'field_file', optional: true, label: { type: 'plain_text', text: '증빙 첨부 (선택)' }, element: { type: 'file_input', action_id: 'val', max_files: 5 } },
      ],
    },
  });
  await attachPicks(client, opened, body.user_id, '외근');
});

function fieldSummary(p) {
  return `*외근 신청*\n• 신청자: ${p.applicantName} (${p.team} / ${p.rank})\n• 일시: ${p.date} ${p.startTime}~${p.endTime}\n• 행선지: ${p.place}\n• 업무내용: ${p.work}\n• 동행직원: ${p.companion || '(없음)'}`;
}

app.view('field_submit', async ({ ack, body, view, client }) => {
  if (await pickAck(ack, client, body.user.id, '외근', view)) return;
  const v = view.state.values;
  const date = v.field_date.val.selected_date;
  const startTime = v.field_start.val.selected_time;
  const endTime = v.field_end.val.selected_time;
  const place = v.field_place.val.value || '';
  const work = v.field_work.val.value || '';
  const companion = v.field_companion.val.value || '';
  const files = extractFiles(v.field_file);
  const applicantUserId = body.user.id;

  try {
    const { applicant, employees, email } = await findApplicant(client, applicantUserId);
    if (!applicant) {
      await client.chat.postMessage({ channel: applicantUserId, text: `외근 신청 실패: 직원명부에서 찾을 수 없습니다 (이메일: ${email}).` });
      return;
    }
    const ctx = await lineContext(employees);
    const lf = lineFor(ctx, applicant, '외근', v);
    if (lf.error) { await client.chat.postMessage({ channel: applicantUserId, text: lineErrText(lf) }); return; }
    const line = lf.line;
    if (!line.length) { await client.chat.postMessage({ channel: applicantUserId, text: noLineText(ctx) }); return; }

    const payload = {
      docType: '외근', date, startTime, endTime, place, work, companion,
      applicantId: applicant.id, applicantName: applicant.name, team: applicant.team, rank: applicant.rank,
      applicantSlackId: applicantUserId,
      note: '', files, ln: line.map((x) => x.id), st: 0,
      ...(lf.picks ? { picks: lf.picks } : {}),
    };

    const { approver, sent } = await sendDocRequest(client, payload, ctx);
    if (!sent) { await client.chat.postMessage({ channel: applicantUserId, text: `결재자(${approver.name})의 슬랙 계정을 찾을 수 없습니다.` }); return; }
    await client.chat.postMessage({ channel: applicantUserId, text: `외근 신청이 접수되어 *${approver.name}* 님에게 결재 요청되었습니다.\n${fieldSummary(payload)}` });
  } catch (err) {
    await client.chat.postMessage({ channel: applicantUserId, text: `오류: ${err.message}` });
  }
});

async function decideField(client, p, act, reason, loc, a) {
  const fieldwork = `${p.date} ${p.startTime}~${p.endTime} ${p.place}`;
  const detailJson = JSON.stringify(withPicks(p, { date: p.date, start: p.startTime, end: p.endTime, place: p.place, work: p.work, companion: p.companion }));
  if (act === 'reject') {
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: p.docType, paid: '', otHours: '', fieldwork,
      approverName: p.approverName, result: '반려', approveTime: nowStr(), rejectReason: reason, note: '', detailJson,
    });
    await pendingList.remove(p);
    await updMsg(client, loc, '반려됨', sec(`${fieldSummary(p)}\n\n❌ *반려됨* (결재자: ${who(a)})\n• 반려 사유: ${reason}`));
    if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `외근 신청이 *반려*되었습니다.\n• 사유: ${reason}\n${fieldSummary(p)}` });
    return;
  }
  await updMsg(client, loc, '처리 중', sec(`⏳ *처리 중입니다...* (결재자: ${who(a)})`));
  if (await passToNext(client, loc, a, p)) return;
  const done = sec(`${fieldSummary(p)}\n\n✅ *승인됨* (결재자: ${who(a)})`);
  // 중복 저장 방지: 이미 저장된 외근이면 메시지만 갱신하고 종료 (인스턴스 무관 durable 가드)
  if (await fieldRowExists(p.applicantId, p.date, p.startTime, p.endTime)) {
    await pendingList.remove(p);
    await updMsg(client, loc, '승인 완료', done);
    return;
  }
  // 0) 캘린더 등록
  const calId = await safeCreateEvent(client, p.applicantId, {
    title: `[외근] ${p.place}`,
    allDay: false,
    startDate: p.date,
    startTime: p.startTime,
    endTime: p.endTime,
  });
  // 1) 외근대장 저장
  await appendFieldRow({
    applicantId: p.applicantId, applicantName: p.applicantName, date: p.date,
    startTime: p.startTime, endTime: p.endTime, place: p.place, work: p.work, companion: p.companion,
  });
  // 2) 근태기록 반영
  await applyFieldToAttendance(p);
  // 3) 결재문서 저장
  await appendApprovalRow({
    docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
    team: p.team, rank: p.rank, docType: p.docType, paid: '', otHours: '', fieldwork,
    approverName: p.approverName, result: '승인', approveTime: nowStr(), rejectReason: '', note: p.note || '', detailJson,
    attachments: filesToCell(p.files), calendarEventId: calId,
  });
  await pendingList.remove(p);
  await updMsg(client, loc, '승인 완료', done);
  if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `외근 신청이 *승인*되었습니다.\n${fieldSummary(p)}` });
}

// ===================== 공통 =====================

app.command('/myline', async ({ ack, respond, command, client }) => {
  await ack();
  try {
    const { applicant, employees, email } = await findApplicant(client, command.user_id);
    if (!applicant) { await respond(`직원명부에서 찾을 수 없습니다. (이메일: ${email})`); return; }
    const ctx = await lineContext(employees);
    const rows = ['휴가', '외근', '시간외', '시간외확인'].map((doc) => {
      const lf = lineFor(ctx, applicant, doc), pend = lf.choices.length ? `(+ 신청할 때 고르는 직급: ${lf.choices.map((x) => x.rank).join(', ')})` : '';
      return `• ${DOC_NAME[doc]}: ${[lf.line.map((e) => e.name).join(' → ') || (pend ? '' : '(없음)'), pend].filter(Boolean).join(' ')}`;
    });
    await respond(ctx.org ? `*${applicant.name}* 님 (${applicant.team} / ${applicant.rank})\n${rows.join('\n')}` : noLineText(ctx));
  } catch (err) { await respond(`오류: ${err.message}`); }
});

// ===================== 시간외 확인서 =====================

// 확인서 작성 모달 열기
app.action('ot_confirm_open', async ({ ack, body, client }) => {
  await ack();
  const meta = body.actions[0].value;
  let d = {};
  try { d = JSON.parse(meta); } catch (e) { return; }
  const ps = splitHMsafe(d.ps || '18:00'), pe = splitHMsafe(d.pe || '20:00');
  const opened = await client.views.open({
    trigger_id: body.trigger_id,
    view: Object.assign({}, OT_CONFIRM_VIEW, { private_metadata: meta, blocks: otConfirmBlocks(d, { sh: ps.h, sm: ps.m, eh: pe.h, em: pe.m }) }),
  });
  await attachPicks(client, opened, body.user.id, '시간외확인');
});

// 확인서 제출 → 시간외 신청(명령서)과 같은 결재라인으로 결재 요청 (2026-11-18, 예전엔 결재 없이 '확인'으로 바로 저장했다)
//   최종 승인되면 결재문서 시트에 '시간외확인'(결과 승인)으로 저장하고, 반려되면 '반려'로 저장한다. 결재선의 맨 윗사람은 바로 '확인'으로 저장.
async function sendOtcToApprover(client, p, applicantSlackFallback) {
  const stepApprover = p.line[p.step];
  const approverSlackId = await findSlackUserByEmail(client, stepApprover.email);
  if (!approverSlackId) {
    if (applicantSlackFallback) await client.chat.postMessage({ channel: applicantSlackFallback, text: `결재자(${stepApprover.name})의 슬랙 계정을 찾을 수 없습니다.` });
    return false;
  }
  const stepInfo = `결재 단계: ${p.step + 1}/${p.line.length} (${stepApprover.name})`;
  if (!p.rid) p.rid = newRid();
  const val = JSON.stringify(p);
  const posted = await client.chat.postMessage({
    channel: approverSlackId, text: '시간외 확인서 결재 요청',
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `${otcSummary(p, calcOtHours)}\n\n${stepInfo}\n결재를 요청합니다.` } },
      { type: 'actions', elements: [
        { type: 'button', text: { type: 'plain_text', text: '✅ 승인' }, style: 'primary', action_id: 'otc_approve', value: val },
        { type: 'button', text: { type: 'plain_text', text: '❌ 반려' }, style: 'danger', action_id: 'otc_reject', value: val },
      ]},
    ],
  });
  await pendingList.put(p, stepApprover, { c: posted.channel, t: posted.ts });
  return true;
}

app.view('ot_confirm_submit', async ({ ack, body, view, client }) => {
  let d = {};
  try { d = JSON.parse(view.private_metadata); } catch (e) { await ack(); return; }
  const v = view.state.values;
  const aStart = readTime(v, 'astart');
  const aEnd = readTime(v, 'aend');
  if (!aStart || !aEnd || otTimeToMin(aEnd) <= otTimeToMin(aStart)) {
    await ack({ response_action: 'errors', errors: { [stateHM(v, 'aend').mKey]: '실제 종료 시간은 실제 시작 시간보다 늦어야 합니다.' } });
    return;
  }
  if (await pickAck(ack, client, body.user.id, '시간외확인', view)) return;
  const anote = (v.anote && v.anote.val && v.anote.val.value) || '';
  const actualHours = calcOtHours(aStart, aEnd);
  const userId = body.user.id;
  try {
    const employees = await getEmployees();
    const applicant = employees.find((e) => e.id.toString() === (d.aid || '').toString());
    const ctx = await lineContext(employees);
    const lf = applicant ? lineFor(ctx, applicant, '시간외확인', v) : { line: [], error: '' };
    const line = lf.line;
    if (!ctx.org) { await client.chat.postMessage({ channel: userId, text: noLineText(ctx) }); return; }
    if (lf.error) { await client.chat.postMessage({ channel: userId, text: lineErrText(lf) }); return; }
    const isTop = ctx.org.rank ? !!applicant && isTopRank(ctx.org, applicant) : ctx.org.line[ctx.org.line.length - 1] === String(d.aid);          // 직급 방식은 맨 위 직급
    if (!line.length && !isTop) { await client.chat.postMessage({ channel: userId, text: noLineText(ctx) }); return; }
    if (!line.length) {
      // 결재선의 맨 윗사람(위가 없음) — 본인 확인으로 바로 저장
      await appendApprovalRow({
        docId: makeDocId(), applyTime: nowStr(), applicantId: d.aid, applicantName: d.an,
        team: d.team || '', rank: d.rank || '', docType: '시간외확인', paid: '', otHours: actualHours, fieldwork: '',
        approverName: d.an, result: '확인', approveTime: nowStr(), rejectReason: '', note: anote,
        detailJson: JSON.stringify({ date: d.date, plannedStart: d.ps, plannedEnd: d.pe, actualStart: aStart, actualEnd: aEnd, actualHours, reason: d.reason || '' }),
      });
      await client.chat.postMessage({ channel: userId, text: `✅ 시간외 확인서 작성 완료\n• 일자: ${d.date}\n• 실제: ${aStart} ~ ${aEnd} (${actualHours}시간)` });
      return;
    }
    const p = otcSlim({
      docType: '시간외확인', date: d.date, plannedStart: d.ps, plannedEnd: d.pe, actualStart: aStart, actualEnd: aEnd, actualHours,
      reason: d.reason || '', note: anote,
      applicantId: d.aid, applicantName: d.an, team: d.team || '', rank: d.rank || '', applicantSlackId: userId,
      line, step: 0, delegations: [],
      ...(lf.picks ? { picks: lf.picks } : {}),
    });
    await settleStep(p, ctx);
    const sent = await sendOtcToApprover(client, p, userId);
    if (sent) {
      await client.chat.postMessage({ channel: userId, text: `시간외 확인서가 접수되어 결재가 시작되었습니다.\n${otcSummary(p, calcOtHours)}\n결재라인: ${line.map((x) => x.name).join(' → ')}` });
    }
  } catch (err) {
    await client.chat.postMessage({ channel: userId, text: `확인서 제출 오류: ${err.message}` });
  }
});

// 확인서가 최종 승인되면 시간외근로 시트(급여 원천)의 그 줄을 실제 시간으로 바꾼다(없으면 새로 추가). 최종 시간 = 확인서 시간(2026-11-18).
async function applyConfirmedToOtSheet(p) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${OT_SHEET}!A2:F` });
  const rows = res.data.values || [];
  const idx = findOtRowIndex(rows, { empId: p.applicantId, date: p.date, ps: p.plannedStart, pe: p.plannedEnd }, normalizeDate);
  const tag = `확인서 반영(신청 ${p.plannedStart}~${p.plannedEnd})`;
  if (idx < 0) {
    await appendOtRow({ applicantId: p.applicantId, applicantName: p.applicantName, date: p.date, startTime: p.actualStart, endTime: p.actualEnd, note: [p.reason, tag].filter(Boolean).join(' · ') });
    return 'append';
  }
  const old = ((rows[idx][5]) || '').toString();
  const note = old.includes('확인서 반영') ? old : [old, tag].filter(Boolean).join(' · ');
  const row = idx + 2;     // 머리글 1줄 + 0부터 센 위치
  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID, range: `${OT_SHEET}!D${row}:F${row}`, valueInputOption: 'USER_ENTERED',
    requestBody: { values: [cells([p.actualStart, p.actualEnd, note])] },
  });
  return 'update';
}

// 확인서 결재 — 승인(순차, 부재면 위임·전결)·반려
async function decideOtc(client, p, act, reason, loc, a) {
  const cur = p.line[p.step];
  const detailJson = JSON.stringify(withPicks(p, { date: p.date, plannedStart: p.plannedStart, plannedEnd: p.plannedEnd, actualStart: p.actualStart, actualEnd: p.actualEnd, actualHours: p.actualHours, reason: p.reason }));
  if (act === 'reject') {
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: '시간외확인', paid: '', otHours: p.actualHours, fieldwork: '',
      approverName: cur.name, result: '반려', approveTime: nowStr(), rejectReason: reason, note: `${p.step + 1}단계에서 반려`, detailJson,
    });
    await pendingList.remove(p);
    await updMsg(client, loc, '반려됨', sec(`${otcSummary(p, calcOtHours)}\n\n❌ *반려됨* (${cur.name}, ${who(a)})\n• 반려 사유: ${reason}`));
    if (p.applicantSlackId) {
      const confirmVal = JSON.stringify({ date: p.date, ps: p.plannedStart, pe: p.plannedEnd, aid: p.applicantId, an: p.applicantName, team: p.team, rank: p.rank, reason: p.reason });
      await client.chat.postMessage({
        channel: p.applicantSlackId, text: '시간외 확인서가 반려되었습니다.',
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: `시간외 확인서가 *반려*되었습니다.\n• 반려자: ${cur.name}\n• 사유: ${reason}\n${otcSummary(p, calcOtHours)}\n\n고쳐서 다시 작성해 주세요.` } },
          { type: 'actions', elements: [{ type: 'button', action_id: 'ot_confirm_open', style: 'primary', text: { type: 'plain_text', text: '✅ 확인서 다시 작성' }, value: confirmVal }] },
        ],
      });
    }
    return;
  }
  if (!p.approvedChain) p.approvedChain = [];
  p.approvedChain.push(cur.name);
  await updMsg(client, loc, '승인함', sec(`${otcSummary(p, calcOtHours)}\n\n✅ *${cur.name} 승인* (${who(a)})`));
  const isLast = p.step >= p.line.length - 1;
  if (isLast) {
    const approverChain = (p.approvedChain.length ? p.approvedChain : p.line.map((x) => x.name)).join(' > ');
    const delegNote = (p.delegations && p.delegations.length) ? '전결: ' + p.delegations.join('; ') : '';
    await appendApprovalRow({
      docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
      team: p.team, rank: p.rank, docType: '시간외확인', paid: '', otHours: p.actualHours, fieldwork: '',
      approverName: approverChain, result: '승인', approveTime: nowStr(), rejectReason: '', note: [p.note, delegNote].filter(Boolean).join(' / '), detailJson,
    });
    await pendingList.remove(p);
    let applied = '';
    try { applied = await applyConfirmedToOtSheet(p); } catch (e) { applied = 'error:' + e.message; }          // 급여 원천(시간외근로)을 실제 시간으로
    if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `시간외 확인서가 *최종 승인*되었습니다. 최종 시간외 시간은 확인서의 실제 시간(${p.actualHours}시간)입니다.\n${otcSummary(p, calcOtHours)}` });
    if (applied.startsWith('error:')) await tell(client, a, `⚠ 확인서는 승인됐지만 시간외근로 시트에 실제 시간을 반영하지 못했습니다(${applied.slice(6)}). 관리자에게 알려 주세요.`);
  } else {
    p.step += 1;
    await settleStep(p);
    await sendOtcToApprover(client, p, p.applicantSlackId);
    if (p.applicantSlackId) {
      const next = p.line[p.step];
      await client.chat.postMessage({ channel: p.applicantSlackId, text: `시간외 확인서: ${cur.name} 님이 승인하여 *${next.name}* 님에게 결재가 넘어갔습니다.` });
    }
  }
}

// 근로일 다음 평일 (YYYY-MM-DD)
function nextWeekdayStr(dateStr) {
  const parts = (dateStr || '').split('-');
  if (parts.length !== 3) return '';
  let d = new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2]));
  d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  const p = (n) => ('0' + n).slice(-2);
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

// 직원ID → 슬랙 사용자ID
async function findSlackByEmpId(client, empId) {
  const employees = await getEmployees();
  const emp = employees.find((e) => e.id.toString() === empId.toString());
  if (!emp || !emp.email) return null;
  return await findSlackUserByEmail(client, emp.email);
}

// 미작성 확인서 체크 → 근로일 다음 평일인 건에 알림
async function checkMissingOtConfirms(client) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${DOC_SHEET}!A2:P` });
  const rows = res.data.values || [];
  const applied = [];
  const confirmed = confirmedSetFromRows(rows);          // 결과가 '확인'(예전 방식)·'승인'인 확인서만 작성됨 — 반려된 확인서는 다시 써야 한다
  for (const r of rows) {
    const docType = (r[6] || '').toString();
    const result = (r[11] || '').toString();
    const empId = (r[2] || '').toString();
    let detail = {}; try { detail = JSON.parse(r[15] || '{}'); } catch (e) {}
    const date = (detail.date || '').toString();
    if (docType === '시간외' && result === '승인') applied.push({ empId, name: (r[3] || '').toString(), team: (r[4] || '').toString(), rank: (r[5] || '').toString(), date, detail });
  }
  const today = todayStr();
  let count = 0;
  for (const a of applied) {
    if (!a.date) continue;
    if (confirmed.has(a.empId + '|' + a.date)) continue; // 확인서 있음
    if (today !== nextWeekdayStr(a.date)) continue;       // 근로일 다음 평일에만 알림
    const slackId = await findSlackByEmpId(client, a.empId);
    if (!slackId) continue;
    const confirmVal = JSON.stringify({ date: a.date, ps: a.detail.start, pe: a.detail.end, aid: a.empId, an: a.name, team: a.team, rank: a.rank, reason: a.detail.reason || '' });
    await client.chat.postMessage({
      channel: slackId, text: '시간외 확인서 미작성 알림',
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: `⏰ *시간외 확인서 미작성*\n• 일자: ${a.date}\n• 예정: ${a.detail.start} ~ ${a.detail.end}\n\n확인서를 작성해주세요.` } },
        { type: 'actions', elements: [{ type: 'button', action_id: 'ot_confirm_open', style: 'primary', text: { type: 'plain_text', text: '✅ 확인서 작성' }, value: confirmVal }] },
      ],
    });
    count++;
  }
  return count;
}

// Cloud Scheduler가 매일 호출: 미작성 확인서 알림
receiver.router.get('/cron/ot-confirm-check', async (req, res) => {
  try {
    const n = await checkMissingOtConfirms(app.client);
    res.status(200).send('ot-confirm-check done: ' + n + ' notified');
  } catch (e) {
    res.status(500).send('error: ' + (e && e.message ? e.message : e));
  }
});

// ===================== 근태 미기입 알림 =====================

// 전월 (year, month) 구하기 — KST 오늘 기준
function prevMonthOf(todayYmd) {
  const [y, m] = todayYmd.split('-').map(Number);
  return (m === 1) ? { year: y - 1, month: 12 } : { year: y, month: m - 1 };
}

// 이번 달의 평일 N일차 날짜 (공휴일 제외). N=1이면 첫 평일
function nthWorkdayOfMonth(year, month, n, holidaySet) {
  const p = (x) => ('0' + x).slice(-2);
  const daysIn = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let count = 0;
  for (let d = 1; d <= daysIn; d++) {
    const dt = new Date(Date.UTC(year, month - 1, d));
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const ymd = `${year}-${p(month)}-${p(d)}`;
    if (holidaySet.has(ymd)) continue;
    count++;
    if (count === n) return ymd;
  }
  return '';
}

// 그 달의 평일 목록 (주말·공휴일 제외)
function workdaysOfMonth(year, month, holidaySet) {
  const p = (x) => ('0' + x).slice(-2);
  const daysIn = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const out = [];
  for (let d = 1; d <= daysIn; d++) {
    const dt = new Date(Date.UTC(year, month - 1, d));
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const ymd = `${year}-${p(month)}-${p(d)}`;
    if (holidaySet.has(ymd)) continue;
    out.push(ymd);
  }
  return out;
}

// 결재문서에서 그 달 "직접 찍지 않아도 되는 출퇴근 카드" — Map('empId|date' → {cin, cout, kind}).
//   종일 휴가는 출근·퇴근 모두, 외근은 외근 시간대(오전→출근만, 오후→퇴근만, 종일→둘 다)로 판단한다. 반차·시간연차는 면제하지 않는다. 규칙은 attendance.js
async function getApprovedAbsences(year, month) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${DOC_SHEET}!A2:P` });
  let wtRows = [];
  try { wtRows = (await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${WORKTIME_SHEET}!A2:F` })).data.values || []; } catch (e) {}
  const ym = `${year}-${('0' + month).slice(-2)}`;
  return absenceMapFromRows(res.data.values || [], ym, makeWorkTimeFn(wtRows)).excuse;
}

// 전월 미기입 산출 → [{empId, name, email, missing:[{date, hasIn, hasOut}]}]
async function findMissingAttendance(year, month) {
  const sheets = sheetsClient();
  const holidaySet = await getHolidays(); // 이미 Set
  const workdays = workdaysOfMonth(year, month, holidaySet);
  const absences = await getApprovedAbsences(year, month);

  // 근태기록: empId|date → {in, out}
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${ATTEND_SHEET}!A2:E` });
  const recs = {};
  for (const r of (res.data.values || [])) {
    const empId = (r[0] || '').toString().trim();
    const d = toYmd(r[2] || '');
    if (!empId || !d) continue;
    recs[empId + '|' + d] = { in: (r[3] || '').toString().trim(), out: (r[4] || '').toString().trim() };
  }

  const employees = await getEmployees();
  const out = [];
  for (const e of employees) {
    if (!e.id || !e.name) continue;
    const missing = [];
    for (const d of workdays) {
      if (e.join && d < e.join) continue; // 입사 전 날짜는 미기입으로 보지 않는다
      const key = e.id + '|' + d;
      const ex = absences.get(key) || null;
      if (ex && ex.cin && ex.cout) continue; // 종일 휴가·종일 외근 제외
      const rec = recs[key];
      // 외근 시간대로 면제된 카드(오전 외근의 출근, 오후 외근의 퇴근 등)는 찍힌 것으로 본다
      const hasIn = !!(rec && rec.in) || !!(ex && ex.cin);
      const hasOut = !!(rec && rec.out) || !!(ex && ex.cout);
      if (!hasIn || !hasOut) missing.push({ date: d, hasIn, hasOut });
    }
    if (missing.length) out.push({ empId: e.id, name: e.name, email: e.email, missing });
  }
  return out;
}

// 미기입 입력 모달 열기 (미기입 날짜 전부 한 번에)
app.action('att_fix_open', async ({ ack, body, client }) => {
  await ack();
  const meta = body.actions[0].value;
  let d = {};
  try { d = JSON.parse(meta); } catch (e) { return; }
  const items = d.items || [];
  const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: `미기입 *${items.length}건*을 한 번에 입력합니다.\n※ 이미 기록된 시간은 그대로 두세요.` } }];
  items.forEach((it, idx) => {
    blocks.push({ type: 'divider' });
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*${it.d}*` } });
    blocks.push({
      type: 'input', block_id: `in_${idx}`, optional: true,
      label: { type: 'plain_text', text: '출근시간' },
      element: { type: 'timepicker', action_id: 'val', initial_time: '09:00' },
    });
    blocks.push({
      type: 'input', block_id: `out_${idx}`, optional: true,
      label: { type: 'plain_text', text: '퇴근시간' },
      element: { type: 'timepicker', action_id: 'val', initial_time: '18:00' },
    });
  });
  await client.views.open({
    trigger_id: body.trigger_id,
    view: {
      type: 'modal', callback_id: 'att_fix_submit', private_metadata: meta,
      title: { type: 'plain_text', text: '근태 입력' },
      submit: { type: 'plain_text', text: '저장' }, close: { type: 'plain_text', text: '취소' },
      blocks,
    },
  });
});

// 미기입 입력 저장 → 근태기록 시트 반영 (여러 건 한 번에)
app.view('att_fix_submit', async ({ ack, body, view, client }) => {
  await ack();
  let d = {};
  try { d = JSON.parse(view.private_metadata); } catch (e) { return; }
  const items = d.items || [];
  const v = view.state.values;
  const userId = body.user.id;
  try {
    const sheets = sheetsClient();
    const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${ATTEND_SHEET}!A2:E` });
    const rows = res.data.values || [];
    const rowOf = {};
    for (let i = 0; i < rows.length; i++) {
      const id = (rows[i][0] || '').toString().trim();
      const dt = toYmd(rows[i][2] || '');
      if (id && dt) rowOf[id + '|' + dt] = { row: i + 2, in: (rows[i][3] || '').toString().trim(), out: (rows[i][4] || '').toString().trim() };
    }

    const updates = [];
    const appends = [];
    const saved = [];
    items.forEach((it, idx) => {
      const cin = (v[`in_${idx}`] && v[`in_${idx}`].val && v[`in_${idx}`].val.selected_time) || '';
      const cout = (v[`out_${idx}`] && v[`out_${idx}`].val && v[`out_${idx}`].val.selected_time) || '';
      const key = d.empId + '|' + it.d;
      const ex = rowOf[key];
      // 기존값 보존: 이미 기록된 쪽은 유지, 빈 쪽만 입력값으로 채움
      const finalIn = (ex && ex.in) ? ex.in : cin;
      const finalOut = (ex && ex.out) ? ex.out : cout;
      if (!finalIn && !finalOut) return;
      if (ex) {
        updates.push({ range: `${ATTEND_SHEET}!A${ex.row}:E${ex.row}`, values: [[d.empId, d.name, it.d, finalIn, finalOut]] });
      } else {
        appends.push([d.empId, d.name, it.d, finalIn, finalOut]);
      }
      saved.push(`• ${it.d}: 출근 ${finalIn || '-'} / 퇴근 ${finalOut || '-'}`);
    });

    if (updates.length) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: { valueInputOption: 'USER_ENTERED', data: updates },
      });
    }
    if (appends.length) {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID, range: `${ATTEND_SHEET}!A:E`,
        valueInputOption: 'USER_ENTERED', requestBody: { values: appends },
      });
    }
    await client.chat.postMessage({ channel: userId, text: `✅ 근태 저장 완료 (${saved.length}건)\n${saved.join('\n')}` });
  } catch (err) {
    await client.chat.postMessage({ channel: userId, text: `근태 저장 오류: ${err.message}` });
  }
});

// 본인에게 미기입 알림 (2·3일차)
async function notifyMissingToStaff(client, year, month, list) {
  let n = 0;
  for (const p of list) {
    if (!isAttendNotifyTarget(p.email, ATTEND_NOTIFY_EMAILS)) continue; // 지정한 계정만
    const slackId = await findSlackUserByEmail(client, p.email);
    if (!slackId) continue;
    const shown = p.missing.slice(0, 30); // 모달 블록 한도 고려
    let lines = '';
    for (const m of shown) {
      const lack = (!m.hasIn && !m.hasOut) ? '출근·퇴근' : (!m.hasIn ? '출근' : '퇴근');
      lines += `• *${m.date}* — ${lack} 미기입\n`;
    }
    if (p.missing.length > shown.length) lines += `외 ${p.missing.length - shown.length}건 더 있습니다.\n`;

    const val = JSON.stringify({ empId: p.empId, name: p.name, items: shown.map((m) => ({ d: m.date, i: m.hasIn, o: m.hasOut })) });
    await client.chat.postMessage({
      channel: slackId, text: `${month}월 근태 미기입 알림`,
      blocks: [
        { type: 'section', text: { type: 'mrkdwn', text: `⏰ *${month}월 근태 미기입 ${p.missing.length}건*\n아래 날짜를 확인하고 한 번에 입력해주세요.\n\n${lines}` } },
        { type: 'actions', elements: [{ type: 'button', action_id: 'att_fix_open', style: 'primary', text: { type: 'plain_text', text: '📝 전체 입력' }, value: val }] },
      ],
    });
    n++;
  }
  return n;
}

// 담당자(K열 관리자·행정담당자·마스터 관리자)에게 현황 요약 (4일차)
async function notifySummaryToAdmins(client, year, month, list) {
  const employees = await getEmployees();
  const admins = employees.filter((e) => ['관리자', '마스터관리자', '행정담당자', '행정관리자'].includes(String(e.auth || '').replace(/\s+/g, '')));
  if (!admins.length) return 0;

  const total = employees.filter((e) => e.id && e.name).length;
  const incomplete = list.length;
  const complete = total - incomplete;
  let text = `📋 *${year}년 ${month}월 근태 기입 현황*\n• 전체 ${total}명 / 완료 ${complete}명 / 미완료 ${incomplete}명\n`;
  if (incomplete) {
    text += '\n*미완료*\n';
    for (const p of list) text += `• ${p.name} — ${p.missing.length}건\n`;
  } else {
    text += '\n✅ 전 직원 기입 완료';
  }

  let n = 0;
  for (const a of admins) {
    const slackId = await findSlackUserByEmail(client, a.email);
    if (!slackId) continue;
    await client.chat.postMessage({ channel: slackId, text: `${month}월 근태 기입 현황`, blocks: [{ type: 'section', text: { type: 'mrkdwn', text } }] });
    n++;
  }
  return n;
}

// 매일 호출: 오늘이 평일 2·3일차면 본인 알림, 4일차면 담당자 요약
async function runAttendanceCheck(client) {
  const today = todayStr();
  const holidaySet = await getHolidays(); // 이미 Set
  const [ty, tm] = today.split('-').map(Number);

  const d2 = nthWorkdayOfMonth(ty, tm, 2, holidaySet);
  const d3 = nthWorkdayOfMonth(ty, tm, 3, holidaySet);
  const d4 = nthWorkdayOfMonth(ty, tm, 4, holidaySet);
  if (today !== d2 && today !== d3 && today !== d4) return '오늘은 알림일 아님 (' + today + ')';

  const prev = prevMonthOf(today);
  const list = await findMissingAttendance(prev.year, prev.month);

  if (today === d4) {
    const n = await notifySummaryToAdmins(client, prev.year, prev.month, list);
    return `4일차 담당자 요약 발송: ${n}명 (미완료 ${list.length}명)`;
  }
  const n = await notifyMissingToStaff(client, prev.year, prev.month, list);
  return `${today === d2 ? '2' : '3'}일차 본인 알림 발송: ${n}명`;
}

// ===================== 휴가 취소 =====================

// 결재문서에서 내 승인된 휴가 목록 (취소된 건 제외, 최근 20건)
async function getMyApprovedLeaves(empId) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DOC_SHEET}!A2:V`,
  });
  const rows = res.data.values || [];
  const list = [];
  rows.forEach((r, i) => {
    if ((r[2] || '').toString() !== empId.toString()) return;
    if ((r[6] || '').toString() !== '휴가') return;
    if ((r[11] || '').toString() !== '승인') return;
    if ((r[14] || '').toString().includes('믹스(보조)')) return; // 보조행은 목록에서 숨김
    let detail = {};
    try { detail = JSON.parse(r[15] || '{}'); } catch (e) { return; }
    list.push({
      rowNum: i + 2,
      docId: r[0] || '',
      leaveType: detail.leaveType || '',
      period: detail.period || '',
      usedHours: detail.usedHours || '',
      calId: r[21] || '',
      isMix: (r[14] || '').toString().includes('믹스(주)'),
    });
  });
  return list.slice(-20).reverse();
}

// docId로 행 찾기 (믹스 짝 포함해서 여러 행 반환 가능)
async function findRowsForCancel(docId, empId) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DOC_SHEET}!A2:V`,
  });
  const rows = res.data.values || [];
  let target = null, targetIdx = -1;
  rows.forEach((r, i) => {
    if ((r[0] || '').toString() === docId) { target = r; targetIdx = i; }
  });
  if (!target) return { rows: [], calId: '' };
  const result = [{ rowNum: targetIdx + 2 }];
  // 믹스(주)면 바로 뒤 믹스(보조) 행도 함께
  if ((target[14] || '').toString().includes('믹스(주)')) {
    const next = rows[targetIdx + 1];
    if (next && (next[14] || '').toString().includes('믹스(보조)')
        && (next[2] || '').toString() === empId.toString()) {
      result.push({ rowNum: targetIdx + 3 });
    }
  }
  return { rows: result, calId: target[21] || '' };
}

// L열(결과)을 '취소'로 변경
async function markRowsCancelled(rowNums) {
  const sheets = sheetsClient();
  for (const n of rowNums) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `${DOC_SHEET}!L${n}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['취소']] },
    });
  }
}

// 캘린더 일정 삭제. 실패해도 취소는 진행
async function safeDeleteEvent(client, applicantId, eventId) {
  if (!eventId) return;
  try {
    const emps = await getEmployees();
    const me = emps.find((e) => e.id === applicantId);
    if (!me || !me.email) return;
    const cal = calendarClient(me.email);
    await cal.events.delete({ calendarId: 'primary', eventId });
  } catch (err) {
    await client.chat.postMessage({ channel: ADMIN_SLACK_ID, text: `캘린더 삭제 실패 (사번 ${applicantId}): ${err.message}` });
  }
}

app.command('/휴가취소', async ({ ack, body, client }) => {
  await ack();
  let viewId = null;
  try {
    // 1) trigger_id 만료 전에 로딩 모달부터 즉시 연다
    const opened = await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal', callback_id: 'leave_cancel_loading',
        title: { type: 'plain_text', text: '휴가 취소 신청' },
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: '휴가 목록을 불러오는 중입니다...' } }],
      },
    });
    viewId = opened.view.id;

    // 2) 시간이 걸리는 조회는 모달을 연 뒤에
    const { applicant, employees, email } = await findApplicant(client, body.user_id);
    if (!applicant) {
      await client.views.update({
        view_id: viewId,
        view: {
          type: 'modal', title: { type: 'plain_text', text: '휴가 취소 신청' },
          blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `직원명부에서 회원님을 찾을 수 없습니다.\n(이메일: ${email})` } }],
        },
      });
      return;
    }
    const [list, org] = await Promise.all([getMyApprovedLeaves(applicant.id), getOrgCached()]);
    const pending = await pendingList.leavesOf(applicant.id);   // 결재 대기 중인 휴가 — 바로 회수
    if (!list.length && !pending.length) {
      await client.views.update({
        view_id: viewId,
        view: {
          type: 'modal', title: { type: 'plain_text', text: '휴가 취소 신청' },
          blocks: [{ type: 'section', text: { type: 'mrkdwn', text: '취소할 수 있는 승인된 휴가가 없습니다.' } }],
        },
      });
      return;
    }
    const options = [
      ...pending.map((P) => ({ text: { type: 'plain_text', text: `[결재 대기·회수] ${P.summary}`.slice(0, 75) }, value: 'P|' + P.key })),
      ...list.map((L) => ({
        text: { type: 'plain_text', text: `${L.leaveType} / ${L.period} / ${L.usedHours}h`.slice(0, 75) },
        value: L.docId,
      })),
    ];

    // 3) 목록으로 모달 내용 교체 (trigger_id 불필요)
    await client.views.update({
      view_id: viewId,
      view: {
        type: 'modal', callback_id: 'leave_cancel_submit',
        title: { type: 'plain_text', text: '휴가 취소 신청' },
        submit: { type: 'plain_text', text: '신청' },
        blocks: [
          { type: 'input', block_id: 'target', label: { type: 'plain_text', text: '취소할 휴가' },
            element: { type: 'static_select', action_id: 'val', options } },
          { type: 'input', block_id: 'reason', label: { type: 'plain_text', text: '취소 사유' },
            element: { type: 'plain_text_input', action_id: 'val', multiline: true } },
          ...pickBlocks(choicesOf(org, applicant, employees, '휴가취소')),          // 직급 방식의 '○○ 결재자' 칸(없으면 비어 있음)
        ],
      },
    });
  } catch (err) {
    if (viewId) {
      try {
        await client.views.update({
          view_id: viewId,
          view: {
            type: 'modal', title: { type: 'plain_text', text: '오류' },
            blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `오류: ${err.message}` } }],
          },
        });
      } catch (e) { /* 무시 */ }
    } else {
      await client.chat.postMessage({ channel: body.user_id, text: `오류: ${err.message}` });
    }
  }
});

// 결재 대기 중인 휴가 회수 — 아직 아무도 승인하지 않았으므로 결재 없이 바로 지운다(결재대기 줄 삭제). 결재자에게 알린다.
async function withdrawPendingLeave(client, applicantUserId, applicant, employees, key) {
  const row = await pendingList.findKey(key);
  if (!row || row.applicantId !== applicant.id || row.docType !== '휴가') {
    await client.chat.postMessage({ channel: applicantUserId, text: '이미 결재가 끝났거나 취소된 신청입니다. 승인된 휴가라면 `/휴가취소` 를 다시 열어 확인하세요.' });
    return;
  }
  if (!(await pendingList.removeKey(key))) return;
  const approver = employees.find((e) => e.id === row.approverId);
  const slackId = approver && approver.email ? await findSlackUserByEmail(client, approver.email) : null;
  if (slackId) await client.chat.postMessage({ channel: slackId, text: `${applicant.name} 님이 휴가 신청을 회수했습니다. 결재하지 않으셔도 됩니다.\n• ${row.summary}` });
  await client.chat.postMessage({ channel: applicantUserId, text: `휴가 신청을 *회수*했습니다.\n• ${row.summary}${slackId ? '' : '\n(결재자 슬랙 계정을 찾지 못해 알리지 못했습니다.)'}` });
}

// 회수된 휴가인지 — 결재대기에 줄이 없으면 회수되었거나 이미 처리된 것. 시트 읽기 오류는 결재를 막지 않는다(로그만).
async function leaveWithdrawn(p) {
  if (p.docType !== '휴가') return false;
  try { return !(await pendingList.findKey(keyOf(p))); } catch (e) { console.error('회수 확인 실패(결재는 계속):', e.message); return false; }
}

app.view('leave_cancel_submit', async ({ ack, body, view, client }) => {
  const target = view.state.values.target.val.selected_option.value;
  if (await pickAck(ack, client, body.user.id, target.startsWith('P|') ? null : '휴가취소', view)) return;          // 결재 대기 회수는 결재선이 필요 없다
  const reason = view.state.values.reason.val.value || '';
  const applicantUserId = body.user.id;
  try {
    const { applicant, employees } = await findApplicant(client, applicantUserId);
    if (!applicant) return;
    if (target.startsWith('P|')) return withdrawPendingLeave(client, applicantUserId, applicant, employees, target.slice(2));
    const docId = target;
    const list = await getMyApprovedLeaves(applicant.id);
    const item = list.find((L) => L.docId === docId);
    if (!item) {
      await client.chat.postMessage({ channel: applicantUserId, text: '대상 휴가를 찾을 수 없습니다. 이미 취소되었을 수 있습니다.' });
      return;
    }
    const ctx = await lineContext(employees);
    const lf = lineFor(ctx, applicant, '휴가취소', view.state.values);
    if (lf.error) { await client.chat.postMessage({ channel: applicantUserId, text: lineErrText(lf) }); return; }
    const line = lf.line;
    if (!line.length) { await client.chat.postMessage({ channel: applicantUserId, text: noLineText(ctx) }); return; }

    const payload = {
      docType: '휴가취소', docId, reason,
      leaveType: item.leaveType, period: item.period, usedHours: item.usedHours,
      applicantId: applicant.id, applicantName: applicant.name, team: applicant.team, rank: applicant.rank,
      applicantSlackId: applicantUserId, ln: line.map((x) => x.id), st: 0,
      ...(lf.picks ? { picks: lf.picks } : {}),
    };

    const { approver, sent } = await sendDocRequest(client, payload, ctx);
    if (!sent) { await client.chat.postMessage({ channel: applicantUserId, text: `결재자(${approver.name})의 슬랙 계정을 찾을 수 없습니다.` }); return; }
    await client.chat.postMessage({ channel: applicantUserId, text: `휴가 취소 신청이 *${approver.name}* 님에게 결재 요청되었습니다.\n${cancelSummary(payload)}` });
  } catch (err) {
    await client.chat.postMessage({ channel: applicantUserId, text: `오류: ${err.message}` });
  }
});

async function decideCancel(client, p, act, reason, loc, a) {
  const head = `*휴가 취소*\n• ${p.applicantName} / ${p.leaveType} / ${p.period}`;
  if (act === 'reject') {          // 예전부터 결재문서에는 남기지 않는다(원래 휴가는 그대로)
    await pendingList.remove(p);
    await updMsg(client, loc, '취소 반려', sec(`${head}\n\n❌ *반려됨* (결재자: ${who(a)})${reason ? `\n• 반려 사유: ${reason}` : ''}`));
    if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `휴가 취소 신청이 *반려*되었습니다.\n• ${p.leaveType} / ${p.period}${reason ? `\n• 사유: ${reason}` : ''}` });
    return;
  }
  await updMsg(client, loc, '처리 중', sec(`⏳ *처리 중입니다...* (결재자: ${who(a)})`));
  if (await passToNext(client, loc, a, p)) return;
  const found = await findRowsForCancel(p.docId, p.applicantId);
  if (!found.rows.length) throw new Error('대상 행을 찾을 수 없습니다.');
  await markRowsCancelled(found.rows.map((r) => r.rowNum));
  await safeDeleteEvent(client, p.applicantId, found.calId);
  await appendApprovalRow({
    docId: makeDocId(), applyTime: nowStr(), applicantId: p.applicantId, applicantName: p.applicantName,
    team: p.team, rank: p.rank, docType: '휴가취소', paid: '', otHours: '', fieldwork: '',
    approverName: p.approverName, result: '승인', approveTime: nowStr(), rejectReason: '',
    note: `원문서 ${p.docId} 취소`,
    detailJson: JSON.stringify(withPicks(p, { targetDocId: p.docId, leaveType: p.leaveType, period: p.period, usedHours: p.usedHours, reason: p.reason })),
    attachments: '', calendarEventId: '',
  });
  await pendingList.remove(p);
  await updMsg(client, loc, '취소 승인 완료', sec(`${head}\n\n✅ *승인됨* (결재자: ${who(a)})`));
  if (p.applicantSlackId) await client.chat.postMessage({ channel: p.applicantSlackId, text: `휴가 취소가 *승인*되었습니다.\n• ${p.leaveType} / ${p.period}` });
}

// ── 슬랙 단추·앱 결재 공통 입구 ──
const DECIDERS = { 휴가: decideLeave, 외근: decideField, 휴가취소: decideCancel, 시간외: decideOt, 시간외확인: decideOtc };
// 중복 처리 열쇠 — 슬랙·앱이 같은 열쇠(신청 열쇠 + 신청마다 붙인 rid + 단계)를 쓰므로 한쪽에서 처리한 단계는 다른 쪽에서 다시 처리되지 않는다
const decideKey = (p) => `decide:${keyOf(p)}:${p.rid || ''}:${stepOf(p)}`;
async function runDecide(client, p, act, reason, loc, a) {
  const fn = DECIDERS[p.docType];
  if (!fn) throw new Error('알 수 없는 문서 종류입니다.');
  if (await markProcessed(decideKey(p))) return { ok: false, done: true, message: '이미 처리된 결재입니다.' };
  reason = String(reason || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');          // 슬랙 링크·@here 주입 방지(슬랙·앱 공통)
  const r = (await fn(client, p, act, reason, loc, a)) || { ok: true };
  if (a.notes) r.notes = a.notes;
  return r;
}
async function slackDecide(client, value, act, reason, loc, slackId) {
  try {
    const r = await runDecide(client, JSON.parse(value), act, reason, loc, { slackId });
    if (r.done) await client.chat.postMessage({ channel: slackId, text: '이미 처리된 결재입니다(앱이나 다른 단추에서 처리됨).' });
  } catch (err) {
    await client.chat.postMessage({ channel: slackId, text: `${act === 'approve' ? '승인' : '반려'} 처리 오류: ${err.message}` });
  }
}
const slackLoc = (body) => ({ c: body.channel.id, t: body.message.ts });
for (const kind of ['leave', 'field', 'leave_cancel', 'ot', 'otc']) {
  app.action(`${kind}_approve`, async ({ ack, body, client }) => { await ack(); await slackDecide(client, body.actions[0].value, 'approve', '', slackLoc(body), body.user.id); });
}
// 반려: 휴가취소는 바로, 나머지는 사유 입력 창
app.action('leave_cancel_reject', async ({ ack, body, client }) => { await ack(); await slackDecide(client, body.actions[0].value, 'reject', '', slackLoc(body), body.user.id); });
for (const kind of ['leave', 'field', 'ot', 'otc']) {
  app.action(`${kind}_reject`, async ({ ack, body, client }) => {
    await ack();
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal', callback_id: `${kind}_reject_submit`, private_metadata: JSON.stringify({ payload: body.actions[0].value, channel: body.channel.id, ts: body.message.ts }),
        title: { type: 'plain_text', text: '반려 사유' },
        submit: { type: 'plain_text', text: '반려' }, close: { type: 'plain_text', text: '취소' },
        blocks: [{ type: 'input', block_id: 'reject_reason', label: { type: 'plain_text', text: '반려 사유' }, element: { type: 'plain_text_input', action_id: 'val', multiline: true } }],
      },
    });
  });
  app.view(`${kind}_reject_submit`, async ({ ack, body, view, client }) => {
    await ack();
    const meta = JSON.parse(view.private_metadata);
    await slackDecide(client, meta.payload, 'reject', view.state.values.reject_reason.val.value || '', { c: meta.channel, t: meta.ts }, body.user.id);
  });
}

// Cloud Scheduler가 매일 12시 호출
receiver.router.get('/cron/attendance-check', async (req, res) => {
  try {
    const msg = await runAttendanceCheck(app.client);
    res.status(200).send('attendance-check: ' + msg);
  } catch (e) {
    res.status(500).send('error: ' + (e && e.message ? e.message : e));
  }
});


const { registerJournal, journalStatusText } = require('./journal');

// ============================================================================
// 서비스기록 일지 결재 연동 (2026-09-22, 샘플: 소그룹세션 1건)
//   서비스기록(Apps Script)은 결재 상태를 계속 자기 스프레드시트의 일지 행
//   '결재JSON' 칸에 직접 관리한다(state/line/cursor — 30_approval.js 와 동일 구조).
//   이 봇은 그 값을 대신 '들고' 있지 않는다 — 상신될 때 한 번 알려주면, 이후
//   슬랙 버튼을 누를 때마다 매번 그 칸을 다시 읽고 다시 쓴다(캐시 없음, 항상
//   시트가 최신 진실). 결재문서 시트에는 아무것도 남기지 않는다(휴가·시간외·
//   외근·근태 로직이 그 시트 컬럼 구조에 딱 맞물려 있어, 다른 문서 종류를
//   섞으면 그 로직들을 깨뜨릴 위험이 있기 때문 — 별도 취급).
//
//   전제: 서비스기록 스프레드시트(sheetId)에 이 봇의 서비스 계정(key.json 의
//   client_email)이 "편집자"로 공유돼 있어야 한다(1회 수동 작업).
// ============================================================================

// 0-based 열 인덱스 → A1 표기 열 문자
function journalColLetter(idx0) {
  let n = idx0 + 1, out = '';
  while (n > 0) { const m = (n - 1) % 26; out = String.fromCharCode(65 + m) + out; n = Math.floor((n - 1) / 26); }
  return out;
}

// keyCol 열에서 keyVal 과 일치하는 행을 찾는다(매번 새로 읽음 — row 번호를 캐시하지 않는다,
// 그 사이 행이 추가·삭제될 수 있어서).
async function journalFindRow(sheetId, sheetName, keyCol, keyVal) {
  const sheets = sheetsClient();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `${sheetName}!A1:ZZ` });
  const rows = res.data.values || [];
  if (!rows.length) return null;
  const header = rows[0];
  const keyIdx = header.indexOf(keyCol);
  if (keyIdx === -1) return null;
  for (let i = 1; i < rows.length; i++) {
    if ((rows[i][keyIdx] || '').toString() === keyVal.toString()) return { rowNumber: i + 1, header, values: rows[i] };
  }
  return null;
}

async function journalReadJson(sheetId, sheetName, keyCol, keyVal, jsonCol) {
  const found = await journalFindRow(sheetId, sheetName, keyCol, keyVal);
  if (!found) return null;
  const idx = found.header.indexOf(jsonCol);
  if (idx === -1) return null;
  const raw = found.values[idx];
  let j = null;
  try { j = raw ? JSON.parse(raw) : null; } catch (e) { j = null; }
  return { rowNumber: found.rowNumber, header: found.header, j };
}

async function journalWriteJson(sheetId, sheetName, rowNumber, header, jsonCol, statusCol, j) {
  const sheets = sheetsClient();
  const jIdx = header.indexOf(jsonCol);
  if (jIdx === -1) throw new Error('결재JSON 열을 찾을 수 없습니다: ' + jsonCol);
  const data = [{ range: `${sheetName}!${journalColLetter(jIdx)}${rowNumber}`, values: [[JSON.stringify(j)]] }];
  const sIdx = statusCol ? header.indexOf(statusCol) : -1;
  if (sIdx !== -1) data.push({ range: `${sheetName}!${journalColLetter(sIdx)}${rowNumber}`, values: [[journalStatusText(j)]] });
  await sheets.spreadsheets.values.batchUpdate({ spreadsheetId: sheetId, requestBody: { valueInputOption: 'USER_ENTERED', data } });
}

// 서비스기록(Apps Script)이 상신 시 한 번 호출 — 이후 단계별 알림은 이 봇이 슬랙
// 버튼 클릭에 맞춰 스스로 이어간다(Apps Script 가 매 단계 다시 부를 필요 없음).
//   body-parser/express 의존성을 새로 늘리지 않으려고 요청 본문을 직접 읽는다
//   (Bolt 의 ExpressReceiver 는 자기 라우트에만 body-parser 를 붙여두고, 이렇게
//   receiver.router 에 얹은 커스텀 라우트에는 안 붙어 있다).
function readJsonBody_(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
// 일지·연수 등 결재 알림과 슬랙 승인·반려 (journal.js)
registerJournal({
  app, receiver, getEmployees, findSlackUserByEmail, readJsonBody: readJsonBody_, secret: JOURNAL_BOT_SECRET,
  readJson: journalReadJson, writeJson: journalWriteJson, nowStr, alreadyProcessed,
  // 앱 결재(출근부·서비스기록·인재육성)도 같은 부재 규칙 — 작성자(line[0]) 위의 결재선을 기준으로 본다
  reroute: async (j) => {
    const c = await lineContext();
    const author = c.employees.find((e) => e.id === String((j.line[0] || {}).empId));
    return author ? rerouteJson(j, buildLine(c.org, author, c.employees, '출근부 확정', j.picks), c.facts, todayStr(), c.employees) : null;
  },
});

// 일반 슬랙 DM 알림 — 인재육성의 신청·추가 면담 요청·내일 일정 안내 등 (notify.js)
require('./notify').registerNotify({
  app, receiver, getEmployees, findSlackUserByEmail, readJsonBody: readJsonBody_, secret: JOURNAL_BOT_SECRET,
});

// 인사·회계 문서함에서 휴가·외근·시간외(+확인서·휴가취소) 승인·반려 (hrDecide.js) — 슬랙 단추와 같은 runDecide
require('./hrDecide').registerHrDecide({
  receiver, readJsonBody: readJsonBody_, secret: SUNRISING_DECIDE_SECRET, pending: pendingList, getEmployees,
  decide: (p, act, reason, loc, a) => runDecide(app.client, p, act, reason, loc, a),
});

// 자원봉사자 일지 슬랙 알림 · 슬랙에서 피드백 입력 (volunteer.js)
require('./volunteer').registerVolunteer({
  app, receiver, getEmployees, findSlackUserByEmail, readJsonBody: readJsonBody_,
  secret: JOURNAL_BOT_SECRET, adminSlackId: ADMIN_SLACK_ID,
});

// 슬랙에서 묻기: /내휴가, /사업요약 (ask.js, 2026-12-08)
registerAsk();

receiver.router.get('/', (req, res) => {
  res.send('Haesaem Approval server is running.');
});

function registerAsk() {
  const ask = require('./ask');
  const { fmtHours } = require('./leaveTypes');
  // 서비스기록 일지 스프레드시트(계획평가서가 있는 곳). 비어 있으면 /사업요약은 안내만 한다.
  const SR_SS_ID = process.env.SR_JOURNAL_SS_ID || '';
  let ai = null;
  if (process.env.ANTHROPIC_API_KEY) {
    const mod = require('@anthropic-ai/sdk');
    const Anthropic = mod.default || mod;
    ai = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  const quota = ask.makeQuota({ perUser: 20, total: 200, today: todayStr });

  // 재직 중인 직원만. 아니면 null
  async function staffOf(client, userId) {
    const { applicant } = await findApplicant(client, userId);
    return applicant && applicant.active ? applicant : null;
  }

  app.command('/내휴가', async ({ ack, command, client, respond }) => {
    await ack();
    try {
      const me = await staffOf(client, command.user_id);
      if (!me) { await respond('직원명부에서 찾을 수 없어 휴가 잔여를 보여 드릴 수 없습니다.'); return; }
      await leaveTypes.refresh();
      const items = leaveTypes.names().filter((n) => !leaveTypes.noBalance(n));
      const bal = await slackLeaveBalances(me, items);
      const shown = Object.fromEntries(Object.entries(bal).filter(([, h]) => h > 0));
      await respond(ask.leaveText(me.name, shown, fmtHours));
    } catch (err) {
      console.error('/내휴가 실패:', (err.data && err.data.error) || err.message);
      await respond('휴가 잔여를 읽지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
  });

  app.command('/사업요약', async ({ ack, command, client, respond }) => {
    const { query, year } = ask.parseQuery(command.text);
    if (query.replace(/\s/g, '').length < 2) {
      await ack('사용법: `/사업요약 프로그램이름 [연도]`  예) `/사업요약 바리스타 2025` — 연도를 빼면 가장 최근 평가서를 찾습니다.');
      return;
    }
    await ack('찾는 중입니다… 잠시만 기다려 주세요.');
    try {
      const me = await staffOf(client, command.user_id);
      if (!me) { await respond('직원명부에서 찾을 수 없어 사업 요약을 보여 드릴 수 없습니다.'); return; }
      if (!SR_SS_ID) { await respond('사업 요약이 아직 설정되지 않았습니다. 관리자에게 알려 주세요.'); return; }
      const sheets = google.sheets({ version: 'v4', auth: readAuth });
      const [docRes, goalRes] = await Promise.all(['계획평가서', '계획평가_목표'].map((name) =>
        sheets.spreadsheets.values.get({ spreadsheetId: SR_SS_ID, range: `${name}!A1:ZZ` })));
      const docs = ask.rowsToObjects(docRes.data.values);
      const found = ask.findProgram(docs, query, year);
      if (!found.pick) {
        if (found.matches.length > 1) {
          await respond(`'${ask.slackEsc(query)}'(으)로 여러 사업이 찾아졌습니다. 이름을 더 정확히 적어 주세요.\n` + found.matches.map((m) => `• ${ask.slackEsc(m.사업명)}`).join('\n'));
        } else if (found.matches.length === 1) {
          await respond(`${ask.slackEsc(found.matches[0].사업명)}: ${year ? year + '년에는 ' : ''}결재가 끝난 계획서·평가서가 없습니다.` + (found.years && found.years.length ? ` (있는 해: ${found.years.join(', ')})` : ''));
        } else {
          await respond(`'${ask.slackEsc(query)}'(으)로 결재가 끝난 사업 계획서·평가서를 찾지 못했습니다.`);
        }
        return;
      }
      const ids = new Set([found.pick.계획서, found.pick.평가서].filter(Boolean).map((r) => String(r['문서ID'])));
      const goals = ask.rowsToObjects(goalRes.data.values).filter((g) => ids.has(String(g['문서ID'])));
      let text = null;
      if (ai) {
        const stop = quota(command.user_id);
        if (stop) { await respond(stop); return; }
        text = await ask.aiSummary(ai, found.pick, goals);
      }
      const head = `*${ask.slackEsc(found.pick.사업명)}* (${found.pick.연도}년${found.pick.평가서 ? '' : ', 계획서만'})`;
      await respond(text ? `${head}\n${text}\n_AI 요약입니다. 숫자는 서비스기록 원문과 확인해 주세요._` : ask.templateSummary(found.pick, goals));
    } catch (err) {
      console.error('/사업요약 실패:', (err.data && err.data.error) || err.message);
      await respond('사업 요약을 만들지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
  });
}

const port = process.env.PORT || 8080;
(async () => {
  await app.start(port);
  console.log(`Approval server running on port ${port}`);
})();