// ===== 스프레드시트 ID (공용판, 2026-12-01) =====
//   코드에 시트 ID 를 적지 않는다. 찾는 순서: ① 스크립트 속성 SS_ID(시트 메뉴 '인사·회계 › 처음 설정'이 넣는다) ② 이 스크립트가 붙은 시트.
//   웹앱·시간 트리거에서는 ②가 되지 않을 수 있어(구글 문서로 확인 못 함) 처음 설정에서 ①을 꼭 넣는다.
//   읽기에 실패해도 오류를 내지 않고 '' — 그때 웹앱(doGet)은 설치 안내를 보여 준다. 이 함수는 같은 파일 안에 있어야 한다(파일 순서상 다른 파일 함수는 아직 없다).
function _resolveSsId_() {
  try { var v = PropertiesService.getScriptProperties().getProperty('SS_ID'); if (v && String(v).trim()) return String(v).trim(); } catch (e) {}
  try { var a = SpreadsheetApp.getActiveSpreadsheet(); if (a) return a.getId(); } catch (e) {}
  return '';
}
const SS_ID = _resolveSsId_();

// 판(공용판 묶음 6, 2026-12-01): 슬랙판 파일(80_slack_*.js)이 들어 있으면 'slack', 없으면 'basic'(앱 안 결재·메일).
//   판마다 업데이트 목록이 따로라 파일이 있느냐로 정해진다 — 설정값으로 바꾸지 않는다(한 기관에 결재 방식은 하나).
function _appEdition_() { return typeof _slackEditionMark_ === 'function' ? 'slack' : 'basic'; }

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
