// ============================================================================
// 서비스기록·인재육성 결재 연동 (슬랙에서 승인·반려) — index.js 에 있던 일지 결재 부분을 옮겼다(2026-10-19).
//   앱(Apps Script)이 상신 때 /external/journal-submit 을 한 번 부르면, 이후 단계별 알림은 이 봇이
//   슬랙 버튼에 맞춰 스스로 이어간다. 결재 상태는 앱 스프레드시트의 '결재JSON' 칸이 진실이고
//   봇은 버튼을 누를 때마다 그 칸을 읽고 쓴다(캐시 없음).
//
//   상신 본문(앱 → 봇): { sheetId, sheetName, keyCol, keyVal, jsonCol, statusCol, docLabel, url, inboxUrl,
//                         title?, summary?, opinion? }
//     · title   — 문서 종류별 메시지 제목(예: "연수 신청서 결재 요청"). 없으면 "일지 결재 요청".
//     · summary — 결재자가 페이지를 열지 않고 판단할 수 있는 요약(여러 줄 가능, 600자까지).
//     · opinion — true 면 [승인]을 눌렀을 때 의견 입력 창이 뜬다(연수 보고서의 "수퍼바이저 의견").
//   버튼 value(최대 2000자)에 이 값들을 담아 단계마다 그대로 이어 쓴다.
// ============================================================================

const SUMMARY_MAX = 600;
const VALUE_MAX = 1900;                       // 슬랙 버튼 value 한도(2000자)보다 조금 작게

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);

// 표시용 결재상태 — 앱의 approvalStatusText 와 같은 문구(표시용 결재상태 열).
function journalStatusText(j) {
  if (!j) return '';
  if (j.state === '완료') return '결재완료';
  if (j.state === '반려') return '반려';
  const cur = j.line && j.line[j.cursor];
  return cur ? ('결재대기(' + (cur.name || cur.직급코드) + ')') : '진행중';
}

// 상신 본문 → 버튼에 실어 보낼 ctx. 길이가 한도를 넘으면 요약 → 제목 순으로 덜어 낸다.
function buildCtx(body) {
  const b = body || {};
  const ctx = {
    sheetId: b.sheetId, sheetName: b.sheetName, keyCol: b.keyCol, keyVal: String(b.keyVal),
    jsonCol: b.jsonCol || '결재JSON', statusCol: b.statusCol || '결재상태', docLabel: b.docLabel || '',
    url: isHttps(b.url) ? b.url : '', inboxUrl: isHttps(b.inboxUrl) ? b.inboxUrl : '',
  };
  const title = typeof b.title === 'string' ? b.title.trim().slice(0, 40) : '';
  const summary = typeof b.summary === 'string' ? b.summary.trim().slice(0, SUMMARY_MAX) : '';
  if (title) ctx.title = title;
  if (summary) ctx.summary = summary;
  if (b.opinion === true) ctx.op = 1;
  if (JSON.stringify(ctx).length > VALUE_MAX) { delete ctx.summary; }
  if (JSON.stringify(ctx).length > VALUE_MAX) { delete ctx.title; }
  return ctx;
}

// "연수 신청서 결재 요청" → "연수 신청서 결재" (처리 결과 메시지 제목). 기본은 "일지 결재".
function noun(ctx) {
  const t = ctx && ctx.title ? ctx.title : '일지 결재 요청';
  return t.replace(/\s*요청$/, '').trim() || '일지 결재';
}

// 앱에서 처리된 결재 요청 메시지의 결과 문구(버튼 없음)
function resolvedText(ctx, result, by, opinion) {
  const head = `*${esc(noun(ctx))}*\n• 문서: ${esc(ctx.docLabel || ctx.keyVal)}\n\n`;
  if (result === '회수') return `${head}↩️ *작성자가 상신을 취소했습니다.* 더 이상 결재하지 않아도 됩니다.`;
  const mark = result === '승인' ? '✅ *승인*' : '❌ *반려*';
  const who = by ? ` · 결재자: ${esc(by)}` : '';
  const op = opinion ? `\n• ${result === '반려' ? '사유' : '의견'}: ${esc(opinion)}` : '';
  return `${head}${mark} (앱에서 처리됨${who})${op}`;
}

// 슬랙 메시지에 붙일 링크 — doc(그 문서 바로 열기), inbox(결재함 = 앱 첫 화면).
function journalLinks(ctx) {
  const ok = (u) => isHttps(u) ? u : '';
  const doc = ok(ctx && ctx.url);
  const inbox = ok(ctx && ctx.inboxUrl) || (doc ? doc.split('?')[0] : '');
  return { doc: doc && doc !== inbox ? doc : '', inbox };
}
function linkLine(ctx) {
  const l = journalLinks(ctx), parts = [];
  if (l.doc) parts.push(`<${l.doc}|문서 바로 열기>`);
  if (l.inbox) parts.push(`<${l.inbox}|결재함 열기>`);
  return parts.length ? `\n👉 ${parts.join(' · ')}` : '';
}

// 결재 요청 메시지(블록). 요약이 있으면 인용으로 보여 준다.
function requestMessage(ctx, authorName) {
  const title = ctx.title || '일지 결재 요청';
  const label = ctx.docLabel || ctx.keyVal;
  const value = JSON.stringify(ctx);
  const buttons = [
    { type: 'button', text: { type: 'plain_text', text: '✅ 승인' }, style: 'primary', action_id: 'journal_approve', value },
    { type: 'button', text: { type: 'plain_text', text: '❌ 반려' }, style: 'danger', action_id: 'journal_reject', value },
  ];
  const links = journalLinks(ctx);
  if (links.doc) buttons.push({ type: 'button', text: { type: 'plain_text', text: '📄 문서 바로 열기' }, url: links.doc });
  if (links.inbox) buttons.push({ type: 'button', text: { type: 'plain_text', text: '📥 결재함 열기' }, url: links.inbox });
  const summary = ctx.summary ? `\n${String(ctx.summary).split('\n').map((l) => '>' + esc(l)).join('\n')}\n` : '\n';
  const guide = ctx.summary
    ? (ctx.op ? '내용을 확인하고 승인하면 의견을 남길 수 있습니다.' : '내용을 확인한 뒤 승인·반려해 주세요. 자세한 내용은 문서를 열어 볼 수 있습니다.')
    : '결재를 요청합니다. 문서를 확인한 뒤 승인·반려해 주세요.';
  return {
    text: title,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `*${esc(title)}*\n• 문서: ${esc(label)}\n• 작성자: ${esc(authorName)}${summary}\n${guide}` } },
      { type: 'actions', elements: buttons },
    ],
  };
}

function registerJournal({ app, receiver, getEmployees, findSlackUserByEmail, readJsonBody, secret, readJson, writeJson, nowStr, alreadyProcessed, reroute }) {
  // 이메일로 슬랙ID를 못 찾으면 작성자에게만 조용히 알리고 멈춘다(결재선이 끊긴 채로 '알림 없이' 남는 것보다는,
  // 누군가(작성자) 알아채고 관리자에게 알릴 수 있게).
  async function notifyAuthorProblem(client, employees, j, text) {
    const author = j.line && j.line[0];
    const authorEmp = author && employees.find((e) => e.id.toString() === author.empId.toString());
    const authorSlackId = authorEmp && authorEmp.email ? await findSlackUserByEmail(client, authorEmp.email) : null;
    if (authorSlackId) await client.chat.postMessage({ channel: authorSlackId, text });
  }

  // 현재 결재 대기자(j.line[j.cursor])에게 승인·반려 버튼이 있는 슬랙 메시지를 보낸다.
  //   loc({rowNumber, header}) 가 있으면 보낸 메시지의 위치(채널·ts)를 그 결재 단계(line[].slack)에 적어 둔다 — 결재자가 슬랙이 아니라 앱에서 결재했을 때
  //   /external/journal-resolve 가 이 메시지를 '앱에서 승인됨'으로 바꿔 버튼을 없앤다(2026-11-02). 결재상태 칸은 건드리지 않는다(JSON 칸만 다시 씀).
  async function postApprovalRequest(client, ctx, j, loc) {
    // 지금 차례인 사람이 위임했거나 하루 종일 휴가면 대신 받을 사람으로 바꿔 시트에 먼저 적는다(line.js). 안 되면 원래 사람에게 보낸다.
    if (reroute && loc) {
      try {
        const changed = await reroute(j);
        if (changed) { await writeJson(ctx.sheetId, ctx.sheetName, loc.rowNumber, loc.header, ctx.jsonCol, ctx.statusCol, changed); j = changed; }
      } catch (e) { console.error('부재 규칙 적용 실패(원래 결재자에게 보냄):', e.message); }
    }
    const cur = j.line && j.line[j.cursor];
    if (!cur) return;
    const employees = await getEmployees();
    const approverEmp = employees.find((e) => e.id.toString() === cur.empId.toString());
    if (!approverEmp || !approverEmp.email) {
      await notifyAuthorProblem(client, employees, j, `결재자(${cur.name || cur.직급코드})의 직원 정보를 찾을 수 없어 결재 알림을 보내지 못했습니다. 관리자에게 문의해주세요.\n• 문서: ${ctx.docLabel || ctx.keyVal}`);
      return;
    }
    const approverSlackId = await findSlackUserByEmail(client, approverEmp.email);
    if (!approverSlackId) {
      await notifyAuthorProblem(client, employees, j, `결재자(${approverEmp.name})의 슬랙 계정을 찾을 수 없어 결재 알림을 보내지 못했습니다.\n• 문서: ${ctx.docLabel || ctx.keyVal}`);
      return;
    }
    const author = j.line[0];
    const posted = await client.chat.postMessage(Object.assign({ channel: approverSlackId }, requestMessage(ctx, author.name)));
    if (loc && posted && posted.ok && posted.ts) {
      cur.slack = { c: posted.channel, t: posted.ts };
      try { await writeJson(ctx.sheetId, ctx.sheetName, loc.rowNumber, loc.header, ctx.jsonCol, null, j); } catch (e) { /* 위치를 못 적어도 결재 알림 자체는 나간 상태 */ }
    }
  }

  // 앱에서 결재(승인·반려)하거나 상신을 취소(회수)했을 때 앱이 부른다 — 그 단계의 슬랙 메시지를 결과로 바꿔 버튼을 없앤다.
  //   본문: { sheetId, sheetName, keyCol, keyVal, step(결재 단계 번호), result('승인'|'반려'|'회수'), by(처리한 사람 이름), opinion?, title?, docLabel? }
  receiver.router.post('/external/journal-resolve', async (req, res) => {
    try {
      if (!secret || req.get('X-Journal-Secret') !== secret) return res.status(401).json({ ok: false, message: '인증 실패' });
      let body;
      try { body = await readJsonBody(req); } catch (e) { return res.status(400).json({ ok: false, message: '본문이 JSON 이 아닙니다.' }); }
      const { sheetId, sheetName, keyCol, keyVal } = body || {};
      const step = Number(body && body.step), result = String((body && body.result) || '');
      if (!sheetId || !sheetName || !keyCol || !keyVal || !Number.isInteger(step) || !['승인', '반려', '회수'].includes(result)) {
        return res.status(400).json({ ok: false, message: '필수 값이 없습니다 (sheetId/sheetName/keyCol/keyVal/step/result).' });
      }
      const ctx = buildCtx(body);
      const found = await readJson(sheetId, sheetName, keyCol, keyVal, ctx.jsonCol);
      const line = found && found.j && found.j.line, slack = line && line[step] && line[step].slack;
      if (!slack || !slack.c || !slack.t) return res.status(200).json({ ok: true, skipped: true, message: '슬랙 메시지 위치가 없어 바꿀 것이 없습니다.' });
      await app.client.chat.update({ channel: slack.c, ts: slack.t, text: result === '회수' ? '상신 취소됨' : result === '승인' ? '승인됨' : '반려됨',
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: resolvedText(ctx, result, body.by, body.opinion) } }] });
      res.status(200).json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, message: err.message });
    }
  });

  receiver.router.post('/external/journal-submit', async (req, res) => {
    try {
      if (!secret || req.get('X-Journal-Secret') !== secret) {
        return res.status(401).json({ ok: false, message: '인증 실패' });
      }
      let body;
      try { body = await readJsonBody(req); } catch (e) { return res.status(400).json({ ok: false, message: '본문이 JSON 이 아닙니다.' }); }
      const { sheetId, sheetName, keyCol, keyVal } = body || {};
      if (!sheetId || !sheetName || !keyCol || !keyVal) {
        return res.status(400).json({ ok: false, message: '필수 값이 없습니다 (sheetId/sheetName/keyCol/keyVal).' });
      }
      const ctx = buildCtx(body);
      const found = await readJson(sheetId, sheetName, keyCol, keyVal, ctx.jsonCol);
      if (!found || !found.j) return res.status(404).json({ ok: false, message: '결재 데이터를 찾을 수 없습니다.' });
      const j = found.j;
      if (!(j.state === '상신' || j.state === '진행')) {
        return res.status(200).json({ ok: true, skipped: true, message: '알림 대상 상태가 아닙니다: ' + j.state });
      }
      await postApprovalRequest(app.client, ctx, j, found);
      res.status(200).json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, message: err.message });
    }
  });

  // 승인 처리 본체 — 버튼에서 바로(의견 없음) 또는 의견 창을 거쳐(opinion) 들어온다.
  //   channel/ts = 결재 요청 메시지(처리 중 → 결과로 바꿀 대상)
  async function doApprove(client, ctx, approverSlackId, channel, ts, opinion) {
    try {
      // 시트 읽기·쓰기가 몇 초 걸릴 수 있어, 버튼이 그대로면 그 사이에 또 누르게 된다 —
      // 먼저 "처리 중"으로 바꿔 버튼부터 없앤다(휴가 결재와 같은 패턴).
      await client.chat.update({
        channel, ts, text: '처리 중',
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `⏳ *처리 중입니다...* (결재자: <@${approverSlackId}>)` } }],
      });
      const found = await readJson(ctx.sheetId, ctx.sheetName, ctx.keyCol, ctx.keyVal, ctx.jsonCol);
      if (!found || !found.j) { await client.chat.postMessage({ channel: approverSlackId, text: '결재 데이터를 찾을 수 없습니다. 이미 처리됐거나 삭제된 건일 수 있습니다.' }); return; }
      const j = found.j;
      const cur = j.line[j.cursor];
      if (!(j.state === '진행' || j.state === '상신') || !cur || cur.act !== '대기') {          // 회수·반려로 닫힌 문서(줄의 '대기'는 그대로 남음)는 슬랙 단추로 못 건드린다(2026-12-10)
        await client.chat.update({ channel, ts, text: '이미 처리됨',
          blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `이미 처리된 결재 건입니다. (현재 상태: ${journalStatusText(j)})` } }] });
        return;
      }
      const employees = await getEmployees();
      const approverEmp = employees.find((e) => e.id.toString() === cur.empId.toString());
      const expectedSlackId = approverEmp && approverEmp.email ? await findSlackUserByEmail(client, approverEmp.email) : null;
      if (!expectedSlackId || expectedSlackId !== approverSlackId) {
        await client.chat.postMessage({ channel: approverSlackId, text: '본인의 결재 건이 아닙니다.' });
        return;
      }
      cur.act = '승인'; cur.at = nowStr(); cur.opinion = opinion || '';
      let done = false;
      if (j.cursor >= j.line.length - 1) { j.state = '완료'; j.cursor = j.line.length; done = true; }
      else { j.cursor += 1; }
      j.updatedAt = nowStr();
      await writeJson(ctx.sheetId, ctx.sheetName, found.rowNumber, found.header, ctx.jsonCol, ctx.statusCol, j);

      await client.chat.update({
        channel, ts, text: '승인됨',
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `*${esc(noun(ctx))}*\n• 문서: ${esc(ctx.docLabel || ctx.keyVal)}\n\n✅ *승인* (결재자: <@${approverSlackId}>)${opinion ? `\n• 의견: ${esc(opinion)}` : ''}${linkLine(ctx)}` } }],
      });

      if (done) {
        await notifyAuthorProblem(client, employees, j, `${noun(ctx)}가 *완료*되었습니다.\n• 문서: ${ctx.docLabel || ctx.keyVal}${opinion ? `\n• 의견: ${opinion}` : ''}${linkLine(ctx)}`);
      } else {
        await postApprovalRequest(client, ctx, j, found);
      }
    } catch (err) {
      await client.chat.postMessage({ channel: approverSlackId, text: `승인 처리 오류: ${err.message}` });
    }
  }

  app.action('journal_approve', async ({ ack, body, client }) => {
    await ack();
    const ctx = JSON.parse(body.actions[0].value);
    if (ctx.op) {
      // 의견을 남기는 문서(연수 보고서의 수퍼바이저 의견) — 의견 창을 먼저 연다(의견은 비워 둘 수 있다)
      const meta = JSON.stringify({ value: body.actions[0].value, channel: body.channel.id, ts: body.message.ts });
      await client.views.open({
        trigger_id: body.trigger_id,
        view: {
          type: 'modal', callback_id: 'journal_approve_submit', private_metadata: meta,
          title: { type: 'plain_text', text: '승인' },
          submit: { type: 'plain_text', text: '승인' }, close: { type: 'plain_text', text: '취소' },
          blocks: [
            { type: 'section', text: { type: 'mrkdwn', text: `*${esc(ctx.docLabel || ctx.keyVal)}*` } },
            { type: 'input', optional: true, block_id: 'approve_opinion', label: { type: 'plain_text', text: '의견 (수퍼바이저 의견)' }, element: { type: 'plain_text_input', action_id: 'val', multiline: true } },
          ],
        },
      });
      return;
    }
    if (alreadyProcessed('journal_approve:' + body.message.ts)) return;
    await doApprove(client, ctx, body.user.id, body.channel.id, body.message.ts, '');
  });

  app.view('journal_approve_submit', async ({ ack, body, view, client }) => {
    await ack();
    const meta = JSON.parse(view.private_metadata);
    if (alreadyProcessed('journal_approve:' + meta.ts)) return;
    const ctx = JSON.parse(meta.value);
    const opinion = ((view.state.values.approve_opinion || {}).val || {}).value || '';
    await doApprove(client, ctx, body.user.id, meta.channel, meta.ts, opinion);
  });

  app.action('journal_reject', async ({ ack, body, client }) => {
    await ack();
    const meta = JSON.stringify({ value: body.actions[0].value, channel: body.channel.id, ts: body.message.ts });
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal', callback_id: 'journal_reject_submit', private_metadata: meta,
        title: { type: 'plain_text', text: '반려 사유' },
        submit: { type: 'plain_text', text: '반려' }, close: { type: 'plain_text', text: '취소' },
        blocks: [{ type: 'input', block_id: 'reject_reason', label: { type: 'plain_text', text: '반려 사유' }, element: { type: 'plain_text_input', action_id: 'val', multiline: true } }],
      },
    });
  });

  app.view('journal_reject_submit', async ({ ack, body, view, client }) => {
    await ack();
    const meta = JSON.parse(view.private_metadata);
    const ctx = JSON.parse(meta.value);
    const reason = view.state.values.reject_reason.val.value || '';
    const approverSlackId = body.user.id;
    try {
      // 반려 사유 입력 모달을 닫은 뒤에도 시트 반영까지 몇 초 걸릴 수 있어, 원본 메시지를
      // 먼저 "처리 중"으로 바꿔 둔다(승인과 같은 패턴).
      await client.chat.update({
        channel: meta.channel, ts: meta.ts, text: '처리 중',
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `⏳ *반려 처리 중입니다...* (결재자: <@${approverSlackId}>)` } }],
      });
      const found = await readJson(ctx.sheetId, ctx.sheetName, ctx.keyCol, ctx.keyVal, ctx.jsonCol);
      if (!found || !found.j) { await client.chat.postMessage({ channel: approverSlackId, text: '결재 데이터를 찾을 수 없습니다.' }); return; }
      const j = found.j;
      const cur = j.line[j.cursor];
      if (!(j.state === '진행' || j.state === '상신') || !cur || cur.act !== '대기') {          // 회수·반려로 닫힌 문서(줄의 '대기'는 그대로 남음)는 슬랙 단추로 못 건드린다(2026-12-10)
        await client.chat.update({ channel: meta.channel, ts: meta.ts, text: '이미 처리됨',
          blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `이미 처리된 결재 건입니다. (현재 상태: ${journalStatusText(j)})` } }] });
        return;
      }
      const employees = await getEmployees();
      const approverEmp = employees.find((e) => e.id.toString() === cur.empId.toString());
      const expectedSlackId = approverEmp && approverEmp.email ? await findSlackUserByEmail(client, approverEmp.email) : null;
      if (!expectedSlackId || expectedSlackId !== approverSlackId) {
        await client.chat.postMessage({ channel: approverSlackId, text: '본인의 결재 건이 아닙니다.' });
        return;
      }
      cur.act = '반려'; cur.at = nowStr(); cur.opinion = reason;
      j.state = '반려'; j.updatedAt = nowStr();
      await writeJson(ctx.sheetId, ctx.sheetName, found.rowNumber, found.header, ctx.jsonCol, ctx.statusCol, j);

      await client.chat.update({
        channel: meta.channel, ts: meta.ts, text: '반려됨',
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text: `*${esc(noun(ctx))}*\n• 문서: ${esc(ctx.docLabel || ctx.keyVal)}\n\n❌ *반려* (결재자: <@${approverSlackId}>)\n• 사유: ${esc(reason)}${linkLine(ctx)}` } }],
      });
      await notifyAuthorProblem(client, employees, j, `${noun(ctx)}가 *반려*되었습니다.\n• 문서: ${ctx.docLabel || ctx.keyVal}\n• 사유: ${reason}${linkLine(ctx)}`);
    } catch (err) {
      await client.chat.postMessage({ channel: approverSlackId, text: `반려 처리 오류: ${err.message}` });
    }
  });
}

module.exports = { registerJournal, journalStatusText, buildCtx, noun, requestMessage, journalLinks, linkLine, esc, resolvedText };
