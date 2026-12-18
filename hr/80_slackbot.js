// ===== 슬랙 결재(공용판 묶음 6, 2026-12-01 · 2026-12-18 한 판으로 합침) =====
//   모든 기관에 들어가지만 평소엔 꺼져 있다. 스크립트 속성 SLACK_APPROVAL_ON=Y + 아래 봇 값 둘이 있어야 켜진다(_appEdition_, 00_config.js).
//   다른 파일은 _appEdition_() === 'slack' 일 때만 이 파일 함수를 부른다. 교육판 목록에는 이 파일이 없다.
//   파일 이름이 80_slack_ 로 시작하면 안 된다 — 옛 업데이트 기능이 그런 파일이 든 기본판 목록을 거절한다.
//   슬랙 결재 봇 주소·비밀값(스크립트 속성 SUNRISING_BOT_URL·SUNRISING_BOT_SECRET)은 이 파일에서만 읽는다.
function _slackEditionMark_() { return true; }
function _slackProp_(k) { try { return PropertiesService.getScriptProperties().getProperty(k) || ''; } catch (e) { return ''; } }

// 출근부 확정 결재 — 상신을 막는 설정 문제('' = 없음)
function _slackAcProblem_() {
  var u = _slackProp_('SUNRISING_BOT_URL'), s = _slackProp_('SUNRISING_BOT_SECRET');
  if (u && s) return '';
  return '슬랙 결재 봇 연결(스크립트 속성 SUNRISING_BOT_URL·SUNRISING_BOT_SECRET)이 ' + (u || s ? '하나만 들어 있어' : '없어') + ' 상신할 수 없습니다. 설치 담당자에게 두 값을 넣어 달라고 해 주세요.';
}
// 출근부 확정 결재를 봇에 넘긴다 — 봇이 출근부확정 시트의 결재JSON 을 읽고 쓰며 슬랙으로 이어 간다. 성공하면 true.
function _slackAcSubmit_(docId, year, month, summary) {
  var url = _slackProp_('SUNRISING_BOT_URL'), secret = _slackProp_('SUNRISING_BOT_SECRET');
  if (!url || !secret) return false;
  var payload = { sheetId: SS_ID, sheetName: AC_SHEET, keyCol: '문서ID', keyVal: docId, jsonCol: '결재JSON', statusCol: '결재상태', docLabel: year + '년 ' + month + '월 출근부',
    url: _acLink_('go=attclose&ym=' + _acYm_(year, month)), inboxUrl: _acLink_(''), title: '출근부 확정 결재 요청', summary: summary };
  try {
    var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'X-Journal-Secret': secret }, payload: JSON.stringify(payload), muteHttpExceptions: true });
    return res.getResponseCode() < 300;
  } catch (e) { return false; }
}

// 연차 사용 촉진 메일의 '휴가 신청 방법' 문구(35_leave_promotion.js _leaveHowHtml_ 가 슬랙판일 때 이것을 쓴다)
function _slackLeaveHowHtml_(second) {
  var where = '슬랙 결재 앱의 <strong><code>/휴가신청</code></strong>';
  return second ? '지정된 날짜에 맞추어 ' + where + '으로 휴가를 신청해 주시기 바랍니다.' : where + '으로 신청하시거나, 본 메일에 회신해 주세요.';
}
