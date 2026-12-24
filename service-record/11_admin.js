// ============================================================================
// 관리자 설정 — 앱 설정 / 점검 도구
//
//   (2026-09-23) 직원 직급·권한 편집 기능(getStaffExtra/saveStaffExtra/saveStaffExtraBulk)은
//   삭제했다. 직급코드와 행정담당자는 이제 인사급여 직원명부의 직급(J)·권한(K)에서 바로
//   가져오므로(10_employee.js) 이 앱에서 따로 입력할 값이 없다.
//     · 직급을 바꾸려면 → 인사급여 "인사관리 → 인사정보"에서 직급 변경
//     · 행정담당자를 바꾸려면 → 인사급여 같은 화면에서 권한을 '관리자' 이상으로
//     · 슬랙ID → 데이터 스프레드시트 '직원부가정보' 시트의 슬랙ID 열에 직접 입력
//   (2026-11-28) "점검·양식" 화면은 지웠다. '다른 직원으로 보기'(devLoginAs)도 함께 삭제 — 고른 직원으로 모두가 접속되던 기능.
// ============================================================================

// ── 앱 설정 값 읽기·저장 (화면은 2026-11-28 삭제 — 편집기에서만 쓴다) ──────────
function getAppSettings() {
  _requireSuperAdmin_();
  var p = PropertiesService.getScriptProperties();
  var slack = p.getProperty('SLACK_WEBHOOK_URL') || '';
  var dev = p.getProperty('DEV_LOGIN_AS') || '';
  var devName = '';
  if (dev) { var e = safe_(function () { return _getEmployeeById_(dev); }); devName = (e && e.이름) || dev; }
  var erpId = p.getProperty('ERP_SS_ID') || '';
  var erpName = '';
  if (erpId) { try { erpName = SpreadsheetApp.openById(erpId).getName(); } catch (e) { erpName = '(열 수 없음)'; } }
  return {
    appTitle: String(p.getProperty('APP_TITLE') || '서비스기록'),
    slack설정됨: !!slack,
    slack끝자리: slack ? ('…' + slack.slice(-6)) : '',
    webAppUrl: p.getProperty('WEBAPP_URL') || (safe_(function () { return ScriptApp.getService().getUrl(); }) || ''),
    erpSsId: erpId, erpName: erpName, erp기본: !p.getProperty('ERP_SS_ID'),
    devLoginAs: dev, devName: devName
  };
}
function saveAppSettings(opts) {
  try { _requireSuperAdmin_(); } catch (e) { return { success: false, message: e.message }; }
  opts = opts || {};
  var p = PropertiesService.getScriptProperties();
  if (typeof opts.appTitle === 'string' && opts.appTitle.trim()) p.setProperty('APP_TITLE', opts.appTitle.trim());
  if (typeof opts.erpSsId === 'string') {
    var eid = opts.erpSsId.trim();
    if (eid) {
      try {
        var esh = SpreadsheetApp.openById(eid).getSheetByName('직원명부');
        if (!esh) return { success: false, message: '그 스프레드시트에 "직원명부" 시트가 없습니다.' };
      } catch (e) { return { success: false, message: '스프레드시트를 열 수 없습니다. ID를 확인하세요.' }; }
      var stop = _empLinkSet_(eid); if (stop) return { success: false, message: stop };          // 직원ID가 다르면 연결하지 않는다(13_emp_align.js)
    } else {
      p.deleteProperty('ERP_SS_ID');
    }
  }
  if (typeof opts.slack === 'string') {
    var s = opts.slack.trim();
    if (s && s.indexOf('https://hooks.slack.com/') !== 0)
      return { success: false, message: 'Slack Incoming Webhook URL 형식이 아닙니다 (https://hooks.slack.com/... 이어야 함).' };
    p.setProperty('SLACK_WEBHOOK_URL', s);
  }
  if (opts.clearDev) p.deleteProperty('DEV_LOGIN_AS');
  return { success: true, settings: getAppSettings() };
}
// 슬랙 알림 시험 발송
function testSlack() {
  _requireSuperAdmin_();
  if (!_slackOn_()) return { success: false, message: '슬랙이 꺼져 있습니다(스크립트 속성 SLACK_ON=Y 와 봇 주소·비밀값이 필요).' };
  var url = PropertiesService.getScriptProperties().getProperty('SLACK_WEBHOOK_URL');
  var out;
  if (!url) {
    out = { success: false, message: '슬랙 웹훅 URL이 저장돼 있지 않습니다. 앱의 [설정 → 앱 설정 → 슬랙 결재 알림] 칸에 먼저 넣으세요.' };
  } else {
    try {
      var r = UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify({ text: '[' + _instName_() + ' 서비스기록] 슬랙 알림 연결 테스트입니다. 이 메시지가 보이면 정상입니다.' }),
        muteHttpExceptions: true
      });
      var code = r.getResponseCode();
      out = { success: code === 200, code: code, body: r.getContentText().slice(0, 200), 저장된URL끝자리: '…' + url.slice(-8) };
    } catch (e) { out = { success: false, message: e.toString() }; }
  }
  console.log(JSON.stringify(out, null, 2));
  return out;
}

// 설정 점검 — 결재라인 성립 여부 미리보기
function checkApprovalReadiness() {
  _requireSuperAdmin_();
  var emps = safe_(_getEmployees_) || [];
  if (emps._error) return { _err: '직원 목록을 읽을 수 없습니다.' };
  var ranks = safe_(getRankSystem) || [];
  var leadRank = 0, gukRank = 0, wonRank = 0;
  ranks.forEach(function (r) {
    if (String(r.직급명).indexOf('팀장') !== -1) leadRank = r.위계순위;
    if (String(r.직급명).indexOf('국장') !== -1) gukRank = r.위계순위;
    if (String(r.직급명).indexOf('원장') !== -1) wonRank = r.위계순위;
  });
  var teams = {}, gukCnt = 0, wonCnt = 0, 미지정 = [];
  emps.forEach(function (e) {
    if (!e.직급코드) 미지정.push(e.이름);
    if (e.위계순위 === leadRank && e.팀) teams[e.팀] = (teams[e.팀] || 0) + 1;
    if (e.위계순위 === gukRank) gukCnt++;
    if (e.위계순위 === wonRank) wonCnt++;
  });
  var 팀중복 = Object.keys(teams).filter(function (t) { return teams[t] > 1; });
  var 팀없음 = [];
  emps.forEach(function (e) { if (e.팀 && !teams[e.팀]) 팀없음.push(e.팀); });
  return {
    직급코드_미지정: 미지정,
    팀장_2명이상인_팀: 팀중복,
    팀장_없는_팀: 팀없음.filter(function (v, i, a) { return a.indexOf(v) === i; }),
    국장_수: gukCnt, 원장_수: wonCnt,
    행정담당자: emps.filter(function (e) { return e.행정담당자; }).map(function (e) { return e.이름; })
  };
}

// 팀별로 "그 팀 최하위 직원이 상신하면 결재선이 어떻게 잡히는가" 미리보기.
// 실데이터를 만들지 않고 approvalBuild 만 돌린다 → 직급 세팅 검증용.
function previewApprovalLines() {
  _requireSuperAdmin_();
  var emps = safe_(_getEmployees_) || [];
  if (emps._error) return { _err: '직원 목록 오류' };
  var byTeam = {};
  emps.forEach(function (e) { (byTeam[e.팀 || '(무팀)'] = byTeam[e.팀 || '(무팀)'] || []).push(e); });
  var out = [];
  Object.keys(byTeam).forEach(function (team) {
    var member = byTeam[team].slice().sort(function (a, b) { return (a.위계순위 || 0) - (b.위계순위 || 0); })[0];
    if (!member) return;
    ['시작', '최상'].forEach(function (cap) {
      var j = safe_(function () { return approvalBuild_(member.직원ID, cap); });
      out.push({
        팀: team, 작성자: member.이름 + '(' + (member.직급코드 || '코드없음') + ')', 결재상한: cap,
        결재선: (j && j.line)
          ? j.line.map(function (l) { return l.name + (l.직급코드 ? '/' + l.직급코드 : ''); }).join('  →  ')
          : ('오류: ' + JSON.stringify(j))
      });
    });
  });
  return out;
}
