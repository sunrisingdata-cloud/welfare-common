// ── 편집기에서 실행하는 설정·점검 — 로그인 없는 앱이라 결과를 돌려주지 않고 실행 기록(Logger)에만 남긴다 ──
function 설정_초기화() {
  _editorOnly_();
  var out = { 데이터_SS_ID_연결됨: !!CONFIG.데이터_SS_ID };
  out.시트 = [_pcSheet_(), _codeSheet_(), _workSheet_()].map(function (s) { return s.getName(); });
  Logger.log(JSON.stringify(out, null, 2));
  Logger.log('→ 완료. 배포 > 웹앱으로 배포(액세스 모든 사용자 / 실행 나). /exec 주소를 직원에게 알려 주세요.');
}
// 사용 현황(이름 없이 개수만)
function 설정_점검() {
  _editorOnly_();
  var out = { 버전: APP_VERSION, 데이터_SS_ID설정됨: !!CONFIG.데이터_SS_ID };
  try {
    var pcs = _rowsOf_(_pcSheet_()), works = _rowsOf_(_workSheet_()), by = {};
    out.사용중PC = pcs.filter(function (r) { return String(r['활성']).toUpperCase() === 'Y'; }).length;
    works.forEach(function (r) { by[r['상태']] = (by[r['상태']] || 0) + 1; });
    out.글상태별 = by;
  } catch (e) { out.오류 = String(e && e.message || e); }
  try { out.웹앱주소 = ScriptApp.getService().getUrl() || '(배포 전)'; } catch (e) { out.웹앱주소_오류 = String(e); }
  Logger.log(JSON.stringify(out, null, 2));
}
