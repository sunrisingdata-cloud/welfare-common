// ============================================================================
// 일반 슬랙 DM 알림 (인재육성 등 앱이 부른다) — 2026-10-19
//   POST /external/notify   헤더 X-Journal-Secret (결재 상신과 같은 비밀값)
//   본문: { recipients: ['E03', ...](직원ID, 최대 10), title: '제목', text: '내용(여러 줄 가능)', url?: 'https://…', buttonLabel?: '앱에서 열기' }
//   각 직원ID → 직원명부 이메일 → 슬랙 계정을 찾아 DM 한 통씩. 버튼은 링크만 연다(서버 왕복 없음).
//   응답: { ok:true, sent: 보낸 사람 수, missing: [슬랙 계정을 못 찾은 직원ID] }
//   받는 사람이 하나도 없으면 sent:0 — 호출한 앱은 그때 이메일로 대신 알린다.
// ============================================================================

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
const isHttps = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);

function notifyMessage({ title, text, url, buttonLabel }) {
  const t = clip(String(title || '').trim(), 80), body = clip(String(text || '').trim(), 1500);
  const blocks = [{ type: 'section', text: { type: 'mrkdwn', text: `*${esc(t)}*${body ? '\n' + esc(body) : ''}` } }];
  if (isHttps(url)) {
    blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: clip(String(buttonLabel || '앱에서 열기'), 24) }, url }] });
  }
  return { text: t, blocks };
}

function registerNotify({ app, receiver, getEmployees, findSlackUserByEmail, readJsonBody, secret }) {
  receiver.router.post('/external/notify', async (req, res) => {
    try {
      if (!secret || req.get('X-Journal-Secret') !== secret) return res.status(401).json({ ok: false, message: '인증 실패' });
      let b;
      try { b = await readJsonBody(req); } catch (e) { return res.status(400).json({ ok: false, message: '본문이 JSON 이 아닙니다.' }); }
      b = b || {};
      const ids = Array.isArray(b.recipients) ? [...new Set(b.recipients.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 10) : [];
      if (!ids.length) return res.status(400).json({ ok: false, message: '받는 사람(recipients)이 없습니다.' });
      if (!String(b.title || '').trim()) return res.status(400).json({ ok: false, message: '제목(title)이 없습니다.' });
      const employees = await getEmployees();
      const msg = notifyMessage(b);
      let sent = 0; const missing = [];
      for (const id of ids) {
        const emp = employees.find((e) => String(e.id) === id);
        const slackId = emp && emp.email ? await findSlackUserByEmail(app.client, emp.email) : null;
        if (!slackId) { missing.push(id); continue; }
        try { await app.client.chat.postMessage(Object.assign({ channel: slackId }, msg)); sent++; } catch (e) { missing.push(id); }
      }
      res.status(200).json({ ok: true, sent, missing });
    } catch (err) {
      res.status(500).json({ ok: false, message: err.message });
    }
  });
}

module.exports = { registerNotify, notifyMessage };
