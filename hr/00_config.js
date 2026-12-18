// ===== 스프레드시트 ID (공용판, 2026-12-01) =====
//   코드에 시트 ID 를 적지 않는다. 찾는 순서: ① 스크립트 속성 SS_ID(시트 메뉴 '인사·회계 › 처음 설정'이 넣는다) ② 이 스크립트가 붙은 시트.
//   웹앱·시간 트리거에서는 ②가 되지 않을 수 있어(구글 문서로 확인 못 함) 처음 설정에서 ①을 꼭 넣는다.
//   읽기에 실패해도 오류를 내지 않고 '' — 그때 웹앱(doGet)은 설치 안내를 보여 준다. 이 함수는 같은 파일 안에 있어야 한다(파일 순서상 다른 파일 함수는 아직 없다).
function _resolveSsId_() {
  try { var v = PropertiesService.getScriptProperties().getProperty('SS_ID'); if (v && String(v).trim()) return String(v).trim(); } catch (e) {}
  try { var a = SpreadsheetApp.getActiveSpreadsheet(); if (a) return a.getId(); } catch (e) {}
  return '';
}
var SS_ID = _resolveSsId_(); // var: 교육판 관문이 실행 안에서 연습 파일 ID 로 바꿔 끼운다(실행마다 전역이 새로 만들어진다)

// 캐시(CacheService) 열쇠는 전부 이 함수를 거친다 — 열쇠 앞에 시트 ID 를 붙여, 시트가 다르면 기억이 섞이지 않게 한다.
//   교육판은 연습자마다 다른 연습 파일을 쓰는데 캐시는 사이트 하나가 같이 쓰므로, 이게 없으면 남의 권한·기관 이름이 보인다.
//   일반 기관은 시트가 하나라 결과가 같다(배포 직후 한 번 캐시를 다시 채울 뿐). 새 캐시를 만들면 읽기·쓰기·지우기 모두 _ck_() 로.
function _ck_(key) { return String(SS_ID || '') + '|' + key; }

// 메일은 전부 이 함수로 보낸다(교육판 꽂는 자리, 2026-12-02) — 코드에서 MailApp.sendEmail 을 직접 부르지 말 것.
//   일반·슬랙판은 MailApp 으로 그대로 보낸다. 교육판은 교육 파일이 _eduSideEffect_ 를 정의해, 실제로는 보내지 않고
//   연습 파일의 가상 메일함에 적는다. 교육판 처리에서 오류가 나도 실제 메일로 넘어가지 않는다(오류를 그대로 올림).
function _sendMail_(opts) {
  if (typeof _eduSideEffect_ === 'function') { _eduSideEffect_('mail', opts); return; }
  MailApp.sendEmail(opts);
}
// 오늘 더 보낼 수 있는 메일 수. 교육판은 실제로 보내지 않으니 한도가 없다.
function _mailQuotaLeft_() {
  if (typeof _eduSideEffect_ === 'function') return 100000;
  return MailApp.getRemainingDailyQuota();
}

// 로그인한 사람의 이메일을 알아내는 곳은 이 함수 하나다(교육판 꽂는 자리, 2026-12-02).
//   일반판은 구글이 알려 주는 값 그대로. 교육판은 교육 파일이 _eduWhoOverride_ 를 정의해 '지금 역할의 가상 이메일'을 돌려준다.
//   일반·슬랙판에는 그 함수가 없어 아래 마지막 줄과 동작이 같다.
function _whoEmail_() {
  try {
    if (typeof _eduWhoOverride_ === 'function') { var o = _eduWhoOverride_(); if (o) return o; }
  } catch (e) {}
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

// 결재 방식(2026-12-18 한 판으로 합침): 슬랙 코드(80_slackbot.js)는 모든 기관에 들어 있고 평소엔 꺼져 있다.
//   스크립트 속성 SLACK_APPROVAL_ON=Y 이고 봇 주소·비밀값(SUNRISING_BOT_URL·SECRET)이 둘 다 있을 때만 'slack'(슬랙 결재 봇),
//   그 밖에는 'basic'(앱 안 결재·메일) — 켜 놓고 봇 값을 빠뜨려도 휴가 신청 길이 막히지 않는다. 교육판은 슬랙 파일이 없어 늘 'basic'.
function _slackApprovalState_() {
  var p; try { p = PropertiesService.getScriptProperties(); } catch (e) { return 'off'; }
  if (typeof _slackEditionMark_ !== 'function' || p.getProperty('SLACK_APPROVAL_ON') !== 'Y') return 'off';
  return p.getProperty('SUNRISING_BOT_URL') && p.getProperty('SUNRISING_BOT_SECRET') ? 'on' : 'missing';          // missing = 켰지만 봇 값 없음(앱 결재로 계속)
}
function _appEdition_() { return _slackApprovalState_() === 'on' ? 'slack' : 'basic'; }

// 줄 번호 여러 개를 이어진 묶음마다 한 번에 지운다(아래부터) — 한 줄씩 지우면 줄마다 서버를 오간다.
function _deleteRowsGrouped_(sheet, rowNums) {
  var a = rowNums.slice().sort(function (x, y) { return y - x; });
  for (var i = 0; i < a.length;) {
    var n = 1; while (i + n < a.length && a[i + n] === a[i] - n) n++;
    if (n === 1) sheet.deleteRow(a[i]); else sheet.deleteRows(a[i] - n + 1, n);
    i += n;
  }
}

function _checkOt() {
  requireAdmin_();
  Logger.log(getAllowanceSettings(2026));
}

// ── 편집기 진단(2026-11-14): 앱을 열 때 부르는 서버 함수가 각각 몇 초 걸리는지 재서 로그로 보여 준다. 읽기만 하고 아무것도 바꾸지 않는다(호봉 시트 갱신은 getHobongData 가 원래 하는 일). ──
//   실행: 편집기에서 '진단_시작속도' 선택 → 실행 → 아래 '실행 로그'. 캐시를 쓰는 함수는 두 번 재서(처음 / 바로 다시) 캐시 효과도 보여 준다.
function 진단_시작속도() {
  var steps = [
    ['getMyRole', function () { return getMyRole(); }],
    ['getAllowanceSettings', function () { return getAllowanceSettings(new Date().getFullYear()); }],
    ['loadEmpAllowances', function () { return loadEmpAllowances(); }],
    ['getHobongData', function () { return getHobongData(); }],
    ['getAllEmployeesFromMaster', function () { return getAllEmployeesFromMaster(); }],
    ['getDashboardWork(새로 계산)', function () { return getDashboardWork(true); }],
    ['getDashboardLeave(새로 계산)', function () { return getDashboardLeave(true); }],
    ['getDashboardSubsidy(새로 계산)', function () { return getDashboardSubsidy(new Date().getFullYear(), true); }],
    ['getDashboardLeave(캐시)', function () { return getDashboardLeave(false); }]
  ], total = Date.now();
  steps.forEach(function (s) {
    var t = Date.now(), msg;
    try { s[1](); msg = ((Date.now() - t) / 1000).toFixed(1) + '초'; } catch (e) { msg = '오류: ' + e.message + ' (' + ((Date.now() - t) / 1000).toFixed(1) + '초)'; }
    Logger.log(s[0] + ' — ' + msg);
  });
  Logger.log('합계 ' + ((Date.now() - total) / 1000).toFixed(1) + '초 (앱은 이 중 여러 개를 동시에 부르므로 실제 대기는 이보다 짧거나, 서로 느려져 더 길 수 있음)');
}
