function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('접속 시험')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function whoAmI() {
  return {
    viewer: Session.getActiveUser().getEmail() || '(보이지 않음)',
    owner: Session.getEffectiveUser().getEmail(),
    time: new Date().toString()
  };
}
