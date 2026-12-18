// 웹앱 진입점 — 링크의 ?t=<요청ID> 를 화면에 심어 준다(웹앱은 iframe 안이라 화면이 주소의 값을 직접 못 읽는다). 모양이 이상하면 빈 값.
function doGet(e) {
  var t = String(((e && e.parameter) || {}).t || '');
  var tpl = HtmlService.createTemplateFromFile('index');
  tpl.tokenJson = JSON.stringify(_tokenOk_(t) ? t : '');
  tpl.orgName = CONFIG.기관명; tpl.footJson = JSON.stringify(_formFoot_());
  return tpl.evaluate()
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
