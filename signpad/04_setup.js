function 설정_초기화() {
  _editorOnly_();
  var out = { 데이터_SS_ID_연결됨: !!CONFIG.데이터_SS_ID };
  out.서명패드시트 = _padSheet_().getName();
  out.서명요청시트 = _reqSheet_().getName();
  Logger.log(JSON.stringify(out, null, 2));
  Logger.log('→ 완료. 배포 > 웹앱으로 배포하세요(액세스: 모든 사용자 / 실행: 나). 서비스기록 관리 화면에서 패드를 등록하면 6자리 코드가 나옵니다.');
}
function 설정_점검() {
  _editorOnly_();
  var out = { 데이터_SS_ID설정됨: !!CONFIG.데이터_SS_ID };
  try { var p = _padSheet_(); out.패드수 = Math.max(0, p.getLastRow() - 1); } catch (e) { out.서명패드_오류 = e.toString(); }
  try { var r = _reqSheet_(); out.요청수 = Math.max(0, r.getLastRow() - 1); } catch (e) { out.서명요청_오류 = e.toString(); }
  try { out.웹앱주소 = ScriptApp.getService().getUrl() || '(배포 전)'; } catch (e) { out.웹앱주소_오류 = String(e); }
  Logger.log(JSON.stringify(out, null, 2));
}
