// =========================================================================
// 교육판 — 웹앱 입구 (2026-12-02). 교육판 목록에만 들어간다.
//   doGet(02_entry.js)이 맨 앞에서 _eduDoGet_ 을 부른다. index.html 머리에 window.__EDU__ 를 넣어 화면이 교육 입구(로그인·안내 띠)로 시작하게 한다.
//   이 앱은 접속한 사람의 이메일을 모른다(웹앱이 운영 계정 권한으로 실행) → 로그인은 교육 코드 + 별명 + 연습번호.
// =========================================================================
function _eduDoGet_(e) {
  var html = HtmlService.createHtmlOutputFromFile('index').getContent();
  var url = ''; try { url = ScriptApp.getService().getUrl() || ''; } catch (x) {}
  var inject = '<script>window.__EDU__ = ' + JSON.stringify({ appUrl: url }).replace(/</g, '\\u003c') + ';</script>';          // appUrl: 새로고침용(흰 화면 방지)
  html = html.indexOf('<head>') >= 0 ? html.replace('<head>', function () { return '<head>' + inject; }) : inject + html;
  return HtmlService.createHtmlOutput(html).addMetaTag('viewport', 'width=device-width, initial-scale=1').setTitle('인사·회계 연습').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
