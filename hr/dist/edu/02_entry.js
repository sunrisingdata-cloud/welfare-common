function doGet(e) {
  if (typeof _eduDoGet_ === 'function') return _eduDoGet_(e);          // 교육판(94_edu_ui.js)
  // 공용판(2026-12-01): 데이터 시트가 아직 연결되지 않았으면 앱 대신 설치 안내를 보여 준다(00_config.js _resolveSsId_, 04_setup.js).
  if (!SS_ID) {
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui,sans-serif;background:#f4f6fb;color:#1f2a4a;margin:0;padding:40px 16px}main{max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;box-shadow:0 2px 10px rgba(80,100,160,.12);line-height:1.7}h1{font-size:20px;margin:0 0 12px}</style></head><body><main>' +
      '<h1>설치가 아직 끝나지 않았습니다</h1>' +
      '<p>이 앱이 붙어 있는 구글 시트를 열고, 위쪽 메뉴 <b>인사·회계 › 처음 설정(설치)</b>을 실행해 주세요. 실행한 사람이 첫 마스터 관리자가 됩니다.</p>' +
      '<p>설치를 마친 뒤 이 주소를 다시 열면 앱이 보입니다.</p></main></body></html>'
    ).setTitle('인사·회계 — 설치 필요');
  }
  const out = HtmlService.createHtmlOutputFromFile('index')
    .setTitle('인사·회계')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  // 슬랙 결재 알림의 바로가기(?go=attclose&ym=2026-11) — 화면이 그 탭을 열 때만 쓴다(권한은 서버가 따로 확인)
  const p = (e && e.parameter) || {}, go = String(p.go || ''), ym = String(p.ym || '');
  if (/^[a-z\-]{1,30}$/.test(go) && /^(\d{4}-\d{2})?$/.test(ym)) out.append('<script>window.__GO__=' + JSON.stringify({ go: go, ym: ym }) + ';</script>');
  return out;
}

function getActiveSheetByName(name) {
  requireAdmin_();
  return SpreadsheetApp.openById(SS_ID).getSheetByName(name);
}
