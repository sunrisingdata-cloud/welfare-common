// ── 편집기에서 실행하는 설정·점검 ─────────────────────────────────────────────
//   로그인 없는 앱이라 이름이 밑줄로 끝나지 않는 함수는 화면 밖(브라우저 콘솔)에서도 부를 수 있다 → 결과를 돌려주지 말고 실행 기록(Logger)에만 남긴다(2026-11-28).
function 설정_초기화() {
  _editorOnly_();
  var out = { 데이터_SS_ID_연결됨: !!CONFIG.데이터_SS_ID };
  out.시트 = [_appSheet_(), _codeSheet_(), _devSheet_(), _logSheet_(), _sogamSheet_(), _icfResultSheet_(), _icfDraftSheet_(), _cpcSheet_(), _cpccSheet_()].map(function (s) { return s.getName(); });
  Logger.log(JSON.stringify(out, null, 2));
  Logger.log('→ 완료. 배포 > 웹앱으로 배포(액세스 모든 사용자 / 실행 나). 이 앱의 /exec 주소를 서비스기록 스크립트 속성 MEMBER_APP_URL 에 넣으세요.');
}
// 사용 현황(이름 없이 ID 와 개수만)
function 설정_점검() {
  _editorOnly_();
  var out = { 버전: APP_VERSION, 데이터_SS_ID설정됨: !!CONFIG.데이터_SS_ID };
  try {
    var apps = _rowsOf_(_appSheet_()), devs = _rowsOf_(_devSheet_());
    out.앱사용중 = apps.filter(function (r) { return String(r['상태']) === '사용'; }).length;
    out.연결된기기 = devs.filter(function (r) { return String(r['활성']).toUpperCase() === 'Y'; }).length;
    out.기관기기 = _rowsOf_(_cpcSheet_()).filter(function (r) { return String(r['활성']).toUpperCase() === 'Y'; }).length;
    out.잠긴기기 = devs.filter(function (r) { return String(r['활성']).toUpperCase() === 'Y' && String(r['잠김']).toUpperCase() === 'Y'; }).length;
  } catch (e) { out.오류 = String(e && e.message || e); }
  try { out.웹앱주소 = ScriptApp.getService().getUrl() || '(배포 전)'; } catch (e) { out.웹앱주소_오류 = String(e); }
  Logger.log(JSON.stringify(out, null, 2));
}
// 오래된 기록 정리 — 1년 지난 감사 기록은 지우지 않는다(개인정보 열람 이력). 만료된 코드·끊긴 기기 줄만 6개월 뒤 정리하려면 직원과 상의 후 사용. (지금은 점검만)
