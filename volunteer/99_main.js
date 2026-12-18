function doGet() {
  var t = HtmlService.createTemplateFromFile('index');
  t.orgName = CONFIG.기관명;
  return t.evaluate()
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
