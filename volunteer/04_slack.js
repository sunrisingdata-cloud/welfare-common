// ============================================================================
// 슬랙 알림 · 슬랙에서 입력한 피드백 받기 (슬랙 결재 봇 연동, 기본은 꺼짐)
//   1) 봉사자가 일지를 제출하면 _notifySlack_ 이 봇(SUNRISING_BOT_URL)을 불러, 담당 직원에게 슬랙 DM 을 보낸다.
//      DM 에는 [피드백 입력] 버튼이 있고, 담당자가 슬랙 창에서 바로 피드백을 쓴다.
//   2) 봇이 이 웹앱의 주소로 POST(doPost) 하면 slackFeedback_ 이 일지에 피드백을 저장하고 봉사자 메일로 보낸다.
//   스크립트 속성: SUNRISING_BOT_URL(봇의 /external/volunteer-journal 전체 주소) · SUNRISING_BOT_SECRET(봇의 JOURNAL_BOT_SECRET 과 같은 값)
//                  SERVICE_RECORD_URL(선택 — 슬랙 메시지의 "봉사일지 열기" 링크로 쓸 서비스기록 주소)
//   슬랙은 기본 꺼짐 — 스크립트 속성 SLACK_APPROVAL_ON 이 정확히 'Y' 이고 위 두 속성이 있어야 켜진다(_slackOn_). 꺼져 있으면 알림·doPost·재전송이 모두 멈추고 일지 제출은 정상 처리된다.
// ============================================================================

function _slackProp_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
// 슬랙 연동이 켜져 있는가 — 모든 슬랙 진입점이 이 한 곳만 본다.
function _slackOn_() { return _slackProp_('SLACK_APPROVAL_ON') === 'Y' && !!_slackProp_('SUNRISING_BOT_URL') && !!_slackProp_('SUNRISING_BOT_SECRET'); }

// 일지 한 건을 봇에 알린다. 반환 {text} — 일지의 '슬랙알림' 칸에 남길 결과
function _notifySlack_(info) {
  if (!_slackOn_()) return { text: '' };
  var url = _slackProp_('SUNRISING_BOT_URL'), secret = _slackProp_('SUNRISING_BOT_SECRET');
  var cb = ''; try { cb = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  var payload = Object.assign({}, info, { callbackUrl: cb, openUrl: _slackProp_('SERVICE_RECORD_URL') });
  var res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', headers: { 'X-Journal-Secret': secret },
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var code = res.getResponseCode(), body = {};
  try { body = JSON.parse(res.getContentText()); } catch (e) {}
  if (code >= 300 || body.ok === false) return { text: '실패: ' + (body.message || ('HTTP ' + code)) };
  return { text: body.notified === 'fallback' ? '관리자에게 발송(담당 직원 슬랙 계정 없음)' : body.notified === 'none' ? '발송 못함' : '담당 직원에게 발송' };
}

// 봇이 보내는 요청. 헤더를 읽을 수 없어 본문의 secret 으로 확인한다.
function doPost(e) {
  var out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  if (!_slackOn_()) return out({ ok: false, message: '슬랙 연동이 꺼져 있습니다.' });
  var p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out({ ok: false, message: '본문이 JSON 이 아닙니다.' }); }
  var secret = _slackProp_('SUNRISING_BOT_SECRET');
  if (!secret || p.secret !== secret) return out({ ok: false, message: '인증 실패' });
  if (p.action === 'slackFeedback') return out(safe_(function () { return slackFeedback_(p); }));
  return out({ ok: false, message: '알 수 없는 요청' });
}

// 슬랙에서 담당자가 입력한 피드백 저장 + 봉사자 메일 발송
function slackFeedback_(p) {
  var id = String(p.일지ID || '').trim(), text = String(p.피드백 || '').trim();
  if (!id) return { ok: false, message: '일지ID가 없습니다.' };
  if (!text) return { ok: false, message: '피드백 내용이 비어 있습니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _vjSheet_(), rows = _rows_(sh);
    var r = rows.filter(function (x) { return String(x['일지ID']) === id; })[0];
    if (!r) return { ok: false, message: '일지를 찾을 수 없습니다.' };
    var hm = _headerMap_(sh), now = _nowStr_(), by = String(p.작성자명 || '담당 직원').trim();
    var prev = String(r['담당직원코멘트'] || '').trim();
    sh.getRange(r._row, hm['담당직원코멘트'] + 1).setValue(_cleanText_(text));
    sh.getRange(r._row, hm['코멘트작성자'] + 1).setNumberFormat('@').setValue(_cleanText_(by + ' (슬랙)'));
    sh.getRange(r._row, hm['코멘트작성일시'] + 1).setNumberFormat('@').setValue(now);
    // 직원(프로그램 담당자) 서명 — 서비스기록의 '직원서명' 탭(같은 스프레드시트)에 등록해 둔 서명을 직원ID 로 찾아 함께 저장
    var sig = _staffSignatureOf_(String(p.작성자ID || ''));
    if (sig && hm['직원서명'] != null) {
      sh.getRange(r._row, hm['직원서명'] + 1).setNumberFormat('@').setValue(sig);
      if (hm['직원서명일시'] != null) sh.getRange(r._row, hm['직원서명일시'] + 1).setNumberFormat('@').setValue(now);
      if (hm['직원서명자'] != null) sh.getRange(r._row, hm['직원서명자'] + 1).setNumberFormat('@').setValue(by);
    }
    var mail = { status: 'empty' };
    if (text === prev) mail = { status: 'unchanged' };
    else {
      var vol = _rows_(_volSheet_()).filter(function (x) { return String(x['봉사자ID']) === String(r['봉사자ID']); })[0];
      var to = vol ? String(vol['이메일'] || '').trim() : '';
      if (!to) mail = { status: 'no-email' };
      else {
        try {
          _sendFeedbackMail_(to, r, text, by);
          if (hm['피드백메일발송일시'] != null) sh.getRange(r._row, hm['피드백메일발송일시'] + 1).setNumberFormat('@').setValue(now);
          mail = { status: 'sent' };
        } catch (err) { mail = { status: 'failed', message: String((err && err.message) || err) }; }
      }
    }
    return { ok: true, 봉사자명: String(r['봉사자명'] || ''), mail: mail, 직원서명: sig ? '있음' : '없음' };
  } finally { lock.releaseLock(); }
}

// 서비스기록이 직원별로 한 번 등록해 둔 서명('직원서명' 탭: 직원ID · 서명 · 등록일시). 없으면 ''.
function _staffSignatureOf_(직원ID) {
  if (!직원ID) return '';
  var sh = _ss_().getSheetByName('직원서명');
  if (!sh || sh.getLastRow() < 2) return '';
  var rows = _rows_(sh);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['직원ID']) === String(직원ID)) {
      var v = String(rows[i]['서명'] || '');
      return /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(v) && v.length <= 45000 ? v : '';
    }
  }
  return '';
}

function _sendFeedbackMail_(to, row, feedback, by) {
  var clip = function (t, n) { t = String(t || '').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
  var org = CONFIG.기관명 ? CONFIG.기관명 + ' ' : '';
  var lines = [
    String(row['봉사자명'] || '') + ' 님, 안녕하세요.',
    org + '자원봉사 일지에 담당 직원의 피드백이 도착했습니다.', '',
    '■ 봉사일: ' + _txt_(row['활동일자'], 'yyyy-MM-dd') + (row['활동부서'] ? ' · ' + _txt_(row['활동부서'], 'yyyy-MM-dd') : ''),
    '■ 남기신 봉사 내용: ' + clip(_txt_(row['봉사내용'], 'yyyy-MM-dd'), 300)
  ];
  var q = clip(_txt_(row['봉사소감'], 'yyyy-MM-dd'), 300);
  if (q) lines.push('■ 남기신 소감·질문: ' + q);
  lines.push('', '■ 담당 직원 피드백' + (by ? ' (' + by + ')' : ''), feedback, '', '감사합니다.');
  if (CONFIG.기관명) lines.push(CONFIG.기관명);
  MailApp.sendEmail({ to: to, subject: (CONFIG.기관명 ? '[' + CONFIG.기관명 + '] ' : '') + '자원봉사 일지 피드백이 도착했습니다', body: lines.join('\n'), name: CONFIG.APP_TITLE });
}
