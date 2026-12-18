// ── 편집기에서 실행하는 설정·점검 ─────────────────────────────────────────────
function 설정_초기화() {
  _editorOnly_();
  var out = { 데이터_SS_ID_연결됨: !!CONFIG.데이터_SS_ID };
  out.서류요청시트 = _reqSheet_().getName();
  Logger.log(JSON.stringify(out, null, 2));
  Logger.log('→ 완료. 배포 > 웹앱으로 배포하세요(액세스: 모든 사용자 / 실행: 나). 이 앱의 /exec 주소를 서비스기록 스크립트 속성 SUBMIT_URL 에 넣으세요.');
}
function 설정_점검() { _editorOnly_(); Logger.log(JSON.stringify(_checkInfo_(), null, 2)); }
function _checkInfo_() {
  var out = { 데이터_SS_ID설정됨: !!CONFIG.데이터_SS_ID, 기관명설정됨: !!CONFIG.기관명, 로고: _prop_('LOGO_FILE_ID') ? '있음' : '없음(기본)' };
  try { var s = _reqSheet_(), n = Math.max(0, s.getLastRow() - 1), cnt = { 대기: 0, 제출: 0, 취소: 0 }, noPdf = 0;
    if (n) { var hm = _headerMap_(s); s.getRange(2, 1, n, s.getLastColumn()).getValues().forEach(function (v) { var st = String(v[hm['상태']]); cnt[st] = (cnt[st] || 0) + 1; if (st === '제출' && !String(v[hm['PDF파일ID']] || '').trim()) noPdf++; }); }
    out.요청수 = n; out.상태별 = cnt; out.PDF없는제출 = noPdf; } catch (e) { out.서류요청_오류 = e.toString(); }
  try { out.웹앱주소 = ScriptApp.getService().getUrl() || '(배포 전)'; } catch (e) { out.웹앱주소_오류 = String(e); }
  out.PDF재시도트리거 = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === '재시도_PDF'; }).length;
  return out;
}
// 기관별 서류 문구 시트 `서류양식`(서류 | 칸 | 순서 | 문구)을 만들고 지금 기본 문구를 미리 채운다. 이미 내용이 있으면 건드리지 않는다. 쓰는 법은 README·02_forms.js.
function 설정_서류양식시트() {
  _editorOnly_();
  var sh = _ensureSheet_(_OVR_SHEET_, ['서류', '칸', '순서', '문구']);
  if (sh.getLastRow() > 1) { Logger.log('`' + _OVR_SHEET_ + '` 시트에 이미 내용이 있어 그대로 둡니다. 시트에서 직접 고치세요.'); return; }
  var rows = _formDefaultRows_(); sh.getRange(2, 1, rows.length, 4).setValues(rows);
  CacheService.getScriptCache().remove(_OVR_KEY_);
  Logger.log('`' + _OVR_SHEET_ + '` 시트를 만들고 기본 문구 ' + rows.length + '줄을 채웠습니다. 바꿀 줄의 문구만 고치고(1분 안에 반영), 기본 문구 그대로 둘 줄은 지워도 됩니다.');
}
// 제출은 됐는데 PDF 만들기에 실패한 줄을 다시 시도한다(한 번에 10건까지). 매시간 트리거 또는 편집기에서 직접.
function 재시도_PDF(e) { _triggerOrEditor_(e); _retryPdf_(); }
function _retryPdf_() {
  var sh = _reqSheet_(), n = sh.getLastRow(); if (n < 2) return { 시도: 0 };
  var hm = _headerMap_(sh), vals = sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues(), tried = 0, ok = 0;
  for (var i = 0; i < vals.length && tried < 10; i++) {
    var v = vals[i];
    if (String(v[hm['상태']]) !== '제출' || String(v[hm['PDF파일ID']] || '').trim() || !String(v[hm['제출JSON']] || '').trim()) continue;
    tried++; if (_tryPdf_(String(v[hm['요청ID']]))) ok++;
  }
  Logger.log('PDF 다시 만들기: 시도 ' + tried + '건 · 성공 ' + ok + '건'); return { 시도: tried, 성공: ok };
}
function 시작_PDF재시도트리거() {
  _editorOnly_();
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '재시도_PDF') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('재시도_PDF').timeBased().everyHours(1).create();
  var msg = 'PDF 재시도 트리거를 걸었습니다(기존 ' + removed + '개 교체). 매시간 PDF 가 없는 제출을 다시 만듭니다.'; Logger.log(msg);
}

// ── PDF 양식 확인용 (2026-11-25) ───────────────────────────────────────────────
// 시험 서명·가짜 회원(홍길동)으로 서류 3종 PDF 를 `서비스기록_PDF/PDF견본/` 에 만든다. 시트에는 아무것도 쓰지 않는다. 로그에 파일 주소가 나온다.
var _SAMPLE_SIG_ = 'iVBORw0' + 'KGgoAAAANSUhEUgAAAlgAAADwCAAAAAD53UWqAAAFpklEQVR42u3dW47jNhBAUa6E+98lAwwQIHDa06LERxV1LjBfsa2mdULrZbk0aULFWyCwBJbAksASWAJLAktgCSwJLIElsCSwBJbAksASWAJLAktgCSwJLIElsCSwBJbAksASWAJLAktgCSwJLIElsCSwBJbAksASWAJLAktgCSwJLIElsCSwBJbAksASWAJLAktgCSwJLIElsCSwBJbAksASWAJLY6r/BpZGm6rH6AIroqoDbIEVVFV2WmDFZZWaFliRWSWmBVZsVmlpgRXG1ff/BJbusfr1EWCpm9Wlh4GlLlejHgkWVl1Y0soCK7SrvLLA2uaq/ylgaeT0k3LSAiu8q5yTFlg7XK18KlhcnSQLrOgfg0llgZVguvp4CbA0dL5JJQusNK5yyQIrj6tUssBa6CrUS4HFVUZZYGX5GPx4PbC4GishiSywkrnKIgusbK6SyAIrnascssBKsjuYbdcQrHyuUkxZYCV0lUEWWBldJZAFVkpX8WWBldNVeFlgJXUF1up1GWBffM2fEFvWZVg1Faqdb/qypYeWVTrGkE3Vnvd94YIjy+qBVROqWv6HL11oYFkl8wBqvNstrl3ipGXVAZs+XTNWzcpq+Zpe9VYNvojwz78xQygt6ZRVb3TI7uDwFfMBaiWsaLKuoFlPa+c23UBQQ4ZRWkJZ19+AlbQ27YfeWOZvoFbOWIE2s3qHv4jWruMbHUu9CGoPrBrK1SSLiVxdWTG9oBbuFYaRdRfIbFo7D/Z/38rcAOoGrAiynuCYSCvGSaQQoO7A2r6Z9RTGLFq7T3z/d/G7QT2BVfe7GrPhf4ir3mN6U0HdgtViXDQw5iZToway8WMw0gz1DNbGD8Nx628srR2uIoO6CWubrKHrbyCttRczJAD1EFZNzGogrUXTVSZQd2FtkTVj/Q2gNf1wfieoUGdzS4sva/7Bp4c39a8RZiiw4mzGPKE1Y5J49pEXS1ZpwWXNneTv0hr74TNoGyo7rKWyFl6UcP0igVGsRm+UR5JVWmhZa6+jurKoEZvKs/byIn0Ylifr4ghX7cdTIiMMrj9sEEjWI1j1DFft69m2Xx4Q7zhUdlhLZC0+NDPhqxnrD2zGmbJK2BHs/E7gQ1Ybj5SHkVWijmDz15hvsYpw6iWKrMew6kGuLtoKCSraZlaJ+b/G1lNfl1WFPDkcZMoqIUew/8TXX1XFvtoghqwScARxztR//CVJLl8J8e6VeCOI97Pa2a6HSg9riqxArjJeYBdlyhoDq57lKiuoSLJKiyVr7+5gdlCBZJUWSdauG7YcAyrOZlZpgWQtvx/eeaDCTFmlxZG17j7W54IKI6u0MLLmu3oDqCiySgsia+o9ht4EKois0mLImsLqnaAOgvVc1lhX7wYVQ1ZpAWQNu5ECUGFklcFjuDOKx66AiiertN2yntz8EaiwskrbLOvW95CBWnwoaCese0SCf+vFlBUAVr+sBN96ISsArF5av7oCKq+s0mbJqtcfWYE6TlZp82Rd/vEkoM6TVaYN4/tg/vfVF6DO2zUsbbKsz6/i/cAEqANllakDGRNQCWWVySMB6qWyyvShAPVKWWXBWIB6oaw521j28k6VVbfAAupwWR1PL0C9T1Z99AILYAH1Jll9Ty4j/kygXiCr86kzYQF1jqzuS6LKBFdAZZBV5z5t5IwF1KGT1p0fTRgBC6ijJ617P/EyYK9QeWXVrgf3rOvifX63rDqFFVhofQfz6JfOwCLrJzWPf8McLLSG/NIZWOqmdefFwUJrAiuw0JrCCixNYQWWvtN69KJg6crhB7AUI7AElsASWBJYAktgSWAJLIElgSWwBJYElsASWBJYAktgSWAJLIElgSWwBJYElsASWBJYAktgSWAJLIElgSWwBJYElsASWBJYAktgSWAJLIElgSWwBJYElsASWBJYAktgSb/0D9H6gyYfDpj2AAAAAElFTkSuQmCC';
function 시험_PDF견본() {
  _editorOnly_();
  var it = DriveApp.getFoldersByName(PDF_ROOT_FOLDER_NAME), root = it.hasNext() ? it.next() : DriveApp.createFolder(PDF_ROOT_FOLDER_NAME), folder = _subFolder_(root, 'PDF견본'), out = [];
  var base = { 요청ID: 'sample000001', 회원ID: 'M0000', 회원명: '홍길동', 연도: 2027, 서명: 'data:image/png;base64,' + _SAMPLE_SIG_, 제출일시: '2027-02-03 10:20:30', 제출방식: '문자',
    표시JSON: JSON.stringify({ 활동기간: '2025.03.04 ~ 현재 (1년 11개월)', 담당직원: '김담당' }) };
  var chg = _CHG_ITEMS_.map(function (x, i) { return { 항목: x, 변경: i === 2 || i === 5 ? '있음' : '없음', 내용: i === 2 ? '서울시 강남구로 이사했습니다' : i === 5 ? '운동을 시작했습니다' : '' }; });
  var cases = [
    { 서류: '가족협약서', 제출JSON: JSON.stringify({ 동의: true, 보호자성명: '홍어머니', 관계: '모', 관계기타: '' }) },
    { 서류: '개인정보동의서', 제출JSON: JSON.stringify({ 생년월일: '1980-05-17', 수집이용: '예', 민감정보: '예', 제3자제공: '아니오' }) },
    { 서류: '재등록신청서', 제출JSON: JSON.stringify({ 활동목적: '올해도 계속 활동하고 싶습니다. 취업 준비 프로그램에 더 참여하고 싶고, 건강 관리를 위한 운동 모임도 이어가고 싶습니다.', 변동: chg }) }
  ];
  cases.forEach(function (cs) { var req = {}; Object.keys(base).forEach(function (k) { req[k] = base[k]; }); req['서류'] = cs.서류; req['제출JSON'] = cs.제출JSON; var r = _buildPdf_(req, folder); out.push(cs.서류 + ' [' + r.how + '] ' + r.url); });
  Logger.log('PDF 견본을 만들었습니다(폴더: ' + PDF_ROOT_FOLDER_NAME + '/PDF견본)\n' + out.join('\n'));
}
// 이미 제출된 서류의 PDF 를 새 양식으로 다시 만든다(옛 PDF 파일은 휴지통으로). 한 번에 25건까지 — 끝날 때까지 다시 실행. 이미 새 양식으로 만든 줄은 건너뛴다.
function 재생성_PDF전체() {
  _editorOnly_();
  var sh = _reqSheet_(), n = sh.getLastRow(); if (n < 2) { Logger.log('다시 만들 서류가 없습니다.'); return; }
  var hm = _headerMap_(sh), vals = sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues(), done = 0, left = 0, fail = 0;
  for (var i = 0; i < vals.length; i++) {
    var v = vals[i]; if (String(v[hm['상태']]) !== '제출' || !String(v[hm['제출JSON']] || '').trim()) continue;
    if (String(v[hm['처리메모']] || '') === 'PDF새양식') continue;
    if (done >= 25) { left++; continue; }
    var req = _findReq_(String(v[hm['요청ID']]));
    try {
      var old = String(req['PDF파일ID'] || '').trim(), r = _buildPdf_(req);
      _setReq_(req._row, { PDF파일ID: r.id, PDF주소: r.url, 처리메모: 'PDF새양식' });
      if (old) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) {} }
      done++;
    } catch (e) { fail++; Logger.log('실패 ' + String(req['요청ID']) + ': ' + (e && e.message || e)); }
  }
  var msg = 'PDF 새 양식으로 다시 만듦 ' + done + '건 · 실패 ' + fail + '건 · 남음 ' + left + '건' + (left ? ' — 한 번 더 실행하세요' : ''); Logger.log(msg);
}
