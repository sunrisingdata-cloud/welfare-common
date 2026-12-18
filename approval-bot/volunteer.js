// ============================================================================
// 자원봉사자 일지 슬랙 알림 · 슬랙에서 피드백 입력 (2026-10-15)
//   · POST /external/volunteer-journal  (헤더 X-Journal-Secret) — 자원봉사자 앱(Apps Script)이 일지 제출 때 부른다.
//       담당 직원에게 슬랙 DM(요약 + [💬 피드백 입력] 버튼)을 보낸다. 담당 직원이 없거나 슬랙 계정을 못 찾으면 관리자에게 보낸다.
//   · 버튼 → 모달에서 피드백을 쓰면, 봇이 자원봉사자 앱의 웹앱 주소(callbackUrl)로 POST 해 저장·봉사자 메일 발송을 맡긴다.
//   index.js 에서 registerVolunteer({...}) 로 한 번 등록한다. 의존하는 함수는 모두 주입받는다(시험 가능하게).
// ============================================================================

const clip = (s, n) => { s = String(s == null ? '' : s).trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
// 슬랙 mrkdwn 에서 의미가 있는 문자를 막는다(사용자가 쓴 글이 링크·멘션으로 바뀌지 않게)
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// 콜백은 Apps Script 웹앱 주소로만 보낸다(임의 주소로 요청을 보내는 것을 막는다)
const okCallback = (u) => typeof u === 'string' && /^https:\/\/script\.google\.com\/[^\s]+$/.test(u);
const okLink = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);

function registerVolunteer({ app, receiver, getEmployees, findSlackUserByEmail, readJsonBody, secret, adminSlackId, fetchImpl }) {
  const doFetch = fetchImpl || fetch;

  receiver.router.post('/external/volunteer-journal', async (req, res) => {
    try {
      if (!secret || req.get('X-Journal-Secret') !== secret) return res.status(401).json({ ok: false, message: '인증 실패' });
      let b;
      try { b = await readJsonBody(req); } catch (e) { return res.status(400).json({ ok: false, message: '본문이 JSON 이 아닙니다.' }); }
      b = b || {};
      if (!b.일지ID) return res.status(400).json({ ok: false, message: '일지ID가 없습니다.' });

      const employees = await getEmployees();
      const target = b.담당직원ID ? employees.find((e) => String(e.id) === String(b.담당직원ID)) : null;
      let slackId = target && target.email ? await findSlackUserByEmail(app.client, target.email) : null;
      let notified = 'dm';
      if (!slackId) { slackId = adminSlackId; notified = slackId ? 'fallback' : 'none'; }
      if (!slackId) return res.status(200).json({ ok: true, notified: 'none' });

      const ctx = { 일지ID: String(b.일지ID), 봉사자명: String(b.봉사자명 || ''), 봉사일: String(b.활동일자 || ''), callbackUrl: okCallback(b.callbackUrl) ? b.callbackUrl : '' };
      const who = target ? `담당 직원: ${target.name}` : '담당 직원이 지정되지 않았습니다(또는 슬랙 계정을 찾지 못했습니다).';
      const lines = [
        `*자원봉사 일지가 제출되었습니다*`,
        `• 봉사자: *${esc(b.봉사자명)}*`,
        `• 봉사일: ${esc(b.활동일자)}${b.활동시간 ? ' · ' + esc(b.활동시간) : ''}${b.활동부서 ? ' · ' + esc(b.활동부서) : ''}`,
        `• 봉사 내용:\n>${esc(clip(b.봉사내용, 900)).replace(/\n/g, '\n>')}`,
      ];
      if (b.봉사소감) lines.push(`• 소감·질문:\n>${esc(clip(b.봉사소감, 600)).replace(/\n/g, '\n>')}`);
      if (notified === 'fallback') lines.push(`\n_${who}_`);
      const elements = [];
      if (ctx.callbackUrl) {
        elements.push({ type: 'button', text: { type: 'plain_text', text: '💬 피드백 입력' }, style: 'primary', action_id: 'volunteer_feedback_open', value: JSON.stringify(ctx) });
      }
      if (okLink(b.openUrl)) elements.push({ type: 'button', text: { type: 'plain_text', text: '📄 봉사일지 열기' }, url: b.openUrl });
      const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: lines.join('\n') } }];
      if (elements.length) blocks.push({ type: 'actions', elements });
      else blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: '피드백은 서비스기록 앱 "봉사일지 조회 및 기록"에서 입력해 주세요.' }] });
      await app.client.chat.postMessage({ channel: slackId, text: `자원봉사 일지 제출 — ${b.봉사자명}`, blocks });
      res.status(200).json({ ok: true, notified });
    } catch (err) {
      res.status(500).json({ ok: false, message: err.message });
    }
  });

  // [피드백 입력] 버튼 → 모달
  app.action('volunteer_feedback_open', async ({ ack, body, client }) => {
    await ack();
    const meta = JSON.stringify({ value: body.actions[0].value, channel: body.channel && body.channel.id, ts: body.message && body.message.ts });
    let c = {};
    try { c = JSON.parse(body.actions[0].value); } catch (e) {}
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal', callback_id: 'volunteer_feedback_submit', private_metadata: meta,
        title: { type: 'plain_text', text: '봉사자 피드백' },
        submit: { type: 'plain_text', text: '저장·메일 발송' }, close: { type: 'plain_text', text: '취소' },
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: `*${esc(c.봉사자명 || '')}* 님 · ${esc(c.봉사일 || '')}\n저장하면 봉사자 메일로 바로 발송됩니다.` } },
          { type: 'input', block_id: 'fb', label: { type: 'plain_text', text: '피드백 · 질문에 대한 답변' },
            element: { type: 'plain_text_input', action_id: 'val', multiline: true, max_length: 1500, placeholder: { type: 'plain_text', text: '봉사자에게 전할 말을 적어 주세요.' } } },
        ],
      },
    });
  });

  // 모달 제출 → 자원봉사자 앱에 저장 요청
  app.view('volunteer_feedback_submit', async ({ ack, body, view, client }) => {
    await ack();
    const meta = JSON.parse(view.private_metadata);
    const ctx = JSON.parse(meta.value);
    const text = (view.state.values.fb.val.value || '').trim();
    const userId = body.user.id;
    const update = (t, extra = []) => (meta.channel && meta.ts)
      ? client.chat.update({ channel: meta.channel, ts: meta.ts, text: t, blocks: [{ type: 'section', text: { type: 'mrkdwn', text: t } }, ...extra] })
      : client.chat.postMessage({ channel: userId, text: t });
    try {
      if (!text) { await client.chat.postMessage({ channel: userId, text: '피드백 내용이 비어 있어 저장하지 않았습니다.' }); return; }
      if (!okCallback(ctx.callbackUrl)) { await client.chat.postMessage({ channel: userId, text: '자원봉사자 앱 주소를 알 수 없어 저장하지 못했습니다. 서비스기록 앱의 "봉사일지 조회 및 기록"에서 입력해 주세요.' }); return; }
      // 작성자 이름 — 슬랙 계정 이메일 → 직원명부
      let by = '', byId = '';
      try {
        const info = await client.users.info({ user: userId });
        const email = ((info.user.profile && info.user.profile.email) || '').trim();
        const emp = (await getEmployees()).find((e) => e.email && e.email.toLowerCase() === email.toLowerCase());
        by = emp ? emp.name : (info.user.real_name || '');
        byId = emp ? String(emp.id) : '';
      } catch (e) {}
      await update(`⏳ *피드백을 저장하는 중입니다...* (${esc(ctx.봉사자명)} 님 · ${esc(ctx.봉사일)})`);
      const r = await doFetch(ctx.callbackUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
        body: JSON.stringify({ secret, action: 'slackFeedback', 일지ID: ctx.일지ID, 피드백: text, 작성자명: by, 작성자ID: byId }),
      });
      const raw = await r.text();
      let out = {};
      try { out = JSON.parse(raw); } catch (e) { throw new Error('자원봉사자 앱 응답을 읽을 수 없습니다: ' + raw.slice(0, 120)); }
      if (!out.ok) throw new Error(out.message || '저장 실패');
      const m = out.mail || {};
      const mailText = m.status === 'sent' ? '✉️ 봉사자 메일로 발송했습니다.'
        : m.status === 'no-email' ? '⚠️ 봉사자 메일 주소가 등록되어 있지 않아 메일은 보내지 못했습니다. (서비스기록 "봉사자 등록"에서 입력)'
        : m.status === 'failed' ? '⚠️ 메일 발송에 실패했습니다: ' + esc(m.message || '')
        : m.status === 'unchanged' ? '내용이 이전과 같아 메일은 다시 보내지 않았습니다.' : '';
      const sigText = out.직원서명 === '없음' ? '\n⚠️ 등록된 직원 서명이 없어 서명 없이 저장했습니다. 서비스기록 앱에서 서명을 등록하고 피드백을 다시 저장하면 활동일지에 들어갑니다.' : '';
      await update(`✅ *피드백을 저장했습니다* — ${esc(ctx.봉사자명)} 님 · ${esc(ctx.봉사일)}\n>${esc(clip(text, 600)).replace(/\n/g, '\n>')}\n${mailText}${sigText}`);
    } catch (err) {
      await client.chat.postMessage({ channel: userId, text: `피드백 저장 오류: ${err.message}` });
    }
  });
}

module.exports = { registerVolunteer, okCallback, esc };
