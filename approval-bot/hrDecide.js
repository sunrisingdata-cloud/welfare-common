// ============================================================================
// 인사·회계 문서함에서 휴가·외근·시간외(+시간외 확인서·휴가취소) 승인·반려 (2026-12-06)
//   POST /external/hr-decide   헤더 X-Sunrising-Decide-Secret (Cloud Run 환경변수 SUNRISING_DECIDE_SECRET — 일지 비밀값과 다른 값)
//   본문: { key: 결재대기 요청ID, step: 단계(0부터), act: 'approve'|'reject', reason: 반려 사유, approverEmpId: 결재하는 직원ID }
//   인사·회계는 로그인 계정으로 approverEmpId 를 정해 보낸다. 여기서는 결재대기 줄의 현재결재자ID·단계와 맞을 때만
//   슬랙 단추와 같은 처리 함수(decide = runDecide)로 처리하고, 처리가 다 끝난 뒤 응답한다(Cloud Run 은 응답 뒤 CPU 를 줄인다).
//   응답: { ok:true, notes?:[결재자 안내] } / { ok:false, message }
// ============================================================================
const crypto = require('crypto');
const { keyOf, stepOf } = require('./pending');

function sameSecret(got, want) {
  const a = Buffer.from(String(got || '')), b = Buffer.from(String(want || ''));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
const approverIdOf = (p) => String(p.ln ? p.ln[p.st] : ((p.line || [])[p.step] || {}).id || '');

function registerHrDecide({ receiver, readJsonBody, secret, pending, getEmployees, decide }) {
  receiver.router.post('/external/hr-decide', async (req, res) => {
    const no = (code, message) => res.status(code).json({ ok: false, message });
    try {
      if (!sameSecret(req.get('X-Sunrising-Decide-Secret'), secret)) return no(401, '인증 실패');
      let b;
      try { b = (await readJsonBody(req)) || {}; } catch (e) { return no(400, '본문이 JSON 이 아닙니다.'); }
      const key = String(b.key || ''), step = Number(b.step), act = b.act, empId = String(b.approverEmpId || '').trim();
      const reason = String(b.reason || '').trim().slice(0, 1000);
      if (!key || !empId || !Number.isInteger(step) || (act !== 'approve' && act !== 'reject')) return no(400, '요청 값이 올바르지 않습니다.');
      if (act === 'reject' && !reason) return no(400, '반려 사유를 적어 주세요.');
      const row = await pending.findKey(key);
      const p = row && row.payload;
      if (!p || !row.signed) return no(409, '이미 처리되었거나 앱에서 결재할 수 없는 신청입니다(봇을 고치기 전에 올린 신청 등). 슬랙에서 결재해 주세요.');
      // 시트 줄·원본이 서로 맞고, 지금 차례가 이 직원일 때만
      if (keyOf(p) !== key || row.step !== step || stepOf(p) !== step || row.approverId !== empId || approverIdOf(p) !== empId) {
        return no(409, '지금 결재할 차례가 아니거나 이미 처리된 신청입니다. 화면을 새로 고쳐 확인해 주세요.');
      }
      const emp = (await getEmployees()).find((e) => e.id === empId);
      const r = await decide(p, act, reason, row.loc, { slackId: null, name: emp ? emp.name : '' });
      return res.status(r.ok ? 200 : 409).json(r);
    } catch (err) {
      console.error('앱 결재 처리 실패:', err.message);          // 자세한 내용은 로그에만
      return no(500, '처리 중 오류가 났습니다. 화면을 새로 고쳐 결과를 확인하고, 그대로면 관리자에게 알려 주세요.');
    }
  });
}

module.exports = { registerHrDecide, sameSecret };
