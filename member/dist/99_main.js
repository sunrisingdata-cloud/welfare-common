function doGet() {
  var t = HtmlService.createTemplateFromFile('index');
  t.INST = _instName_(); t.PAGE = _prop_('접속페이지_URL');
  return t.evaluate()
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
