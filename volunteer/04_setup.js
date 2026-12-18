// ============================================================================
// 최초 설정 — 편집기에서 1회 실행.
//   그 전에 프로젝트 설정 > 스크립트 속성에 먼저 넣어둘 것:
//     데이터_SS_ID = (서비스기록과 동일한 값)
//     기관명 = (화면 제목·메일에 쓸 기관 이름)
// ============================================================================

function 설정_초기화() {
  _editorOnly_();
  var out = {};
  out.자원봉사자명부시트 = _volSheet_().getName();
  out.자원봉사일지시트 = _vjSheet_().getName();
  out.데이터_SS_ID_연결됨 = !!CONFIG.데이터_SS_ID;
  Logger.log(JSON.stringify(out, null, 2));
  Logger.log('→ 완료. 배포 > 웹앱으로 배포하세요. 액세스: 모든 사용자 / 실행: 나.');
}

// 연결 점검 — 스프레드시트를 실제로 읽을 수 있는지 확인.
function 설정_점검() {
  _editorOnly_();
  var out = { 데이터_SS_ID설정됨: !!CONFIG.데이터_SS_ID };
  try { out.봉사자수 = _rows_(_volSheet_()).length; } catch (e) { out.자원봉사자명부_오류 = e.toString(); }
  try { out.일지수 = _rows_(_vjSheet_()).length; } catch (e) { out.자원봉사일지_오류 = e.toString(); }
  Logger.log(JSON.stringify(out, null, 2));
}

// 슬랙 알림 연결 점검 — 편집기에서 실행. 슬랙 메시지는 보내지 않는다(일지ID 없이 호출해 인증만 확인).
//   결과 해석: 봇응답 400 = 주소·비밀값 정상 / 401 = 비밀값이 봇과 다름 / 오류 = 주소 문제 또는 권한 승인 필요
function 슬랙연결_점검() { _editorOnly_(); Logger.log(JSON.stringify(_slackCheck_(), null, 2)); }
function _slackCheck_() {
  var out = { 슬랙: _slackOn_() ? '켜짐' : '꺼짐(SLACK_APPROVAL_ON 이 Y 이고 봇 주소·비밀값이 있어야 켜짐)' };
  var url = _slackProp_('SUNRISING_BOT_URL'), secret = _slackProp_('SUNRISING_BOT_SECRET');
  out.SUNRISING_BOT_URL = url ? '있음 → ' + url.replace(/^(https?:\/\/[^\/]+)(.*)$/, '$1$2') : '없음';
  out.SUNRISING_BOT_SECRET = secret ? '있음(' + secret.length + '자)' : '없음';
  out.SERVICE_RECORD_URL = _slackProp_('SERVICE_RECORD_URL') ? '있음' : '없음(선택)';
  try { out.웹앱주소 = ScriptApp.getService().getUrl() || '(배포 전)'; } catch (e) { out.웹앱주소_오류 = String(e); }
  if (_slackOn_()) {
    try {
      var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'X-Journal-Secret': secret }, payload: '{}', muteHttpExceptions: true });
      out.봇응답 = res.getResponseCode() + ' ' + String(res.getContentText()).slice(0, 120);
    } catch (e) { out.봇호출_오류 = String(e); }
  }
  try {
    var rows = _rows_(_vjSheet_());
    out.최근일지_슬랙알림 = rows.slice(-5).map(function (r) { return String(r['제출일시'] || '') + ' ' + String(r['일지ID'] || '') + ' → ' + (String(r['슬랙알림'] || '') || '(빈칸)'); });
  } catch (e) { out.일지읽기_오류 = String(e); }
  return out;
}

// 담당 직원의 슬랙 계정을 못 찾아 관리자에게 대신 갔던 일지 알림을, 담당 직원 정보를 고친 뒤 담당 직원에게 다시 보낸다(2026-10-22).
//   · 일지ID 를 주면 그 일지만, 비우면 "관리자에게 발송"으로 기록된 일지 중 아직 피드백이 없는 것을 최대 10건 다시 보낸다.
//   · 담당 직원은 일지에 남은 이름이 아니라 지금 자원봉사자 명부의 담당 직원으로 찾는다(그래서 명부·직원명부를 고친 뒤에 실행).
//   · 슬랙이 꺼져 있으면(SLACK_APPROVAL_ON) 아무것도 하지 않는다.
//   · 결과는 일지의 '슬랙알림' 칸에 "(다시 보냄 …)"으로 남고, 로그에도 나온다. 다시 관리자에게 가면 담당 직원 이메일이 아직 안 맞는 것이다.
//   편집기에서 설정_일지알림다시보내기() 실행(필요하면 설정_일지알림다시보내기('VJ-…') 처럼 일지ID 지정).
function 설정_일지알림다시보내기(일지ID) { _editorOnly_(); Logger.log(JSON.stringify(_resendNotice_(일지ID), null, 2)); }
function _resendNotice_(일지ID) {
  if (!_slackOn_()) return { 대상: 0, 결과: [], 메모: '슬랙 연동이 꺼져 있습니다.' };
  var sh = _vjSheet_(), hm = _headerMap_(sh), rows = _rows_(sh), vols = _rows_(_volSheet_());
  var targets = rows.filter(function (r) {
    if (일지ID) return String(r['일지ID']) === String(일지ID);
    return /관리자에게 발송/.test(String(r['슬랙알림'] || '')) && !String(r['담당직원코멘트'] || '').trim();
  }).slice(0, 10);
  var out = { 대상: targets.length, 결과: [] };
  targets.forEach(function (r) {
    var v = vols.filter(function (x) { return String(x['봉사자ID']) === String(r['봉사자ID']); })[0] || {};
    var res = safe_(function () {
      return _notifySlack_({ 일지ID: String(r['일지ID']), 봉사자명: String(r['봉사자명'] || ''), 활동일자: _txt_(r['활동일자'], 'yyyy-MM-dd'), 활동시간: String(r['활동시간'] || ''),
        활동부서: String(r['활동부서'] || ''), 봉사내용: String(r['봉사내용'] || ''), 봉사소감: String(r['봉사소감'] || ''),
        담당직원ID: String(v['담당직원ID'] || ''), 담당직원명: String(v['담당직원명'] || '') });
    });
    var text = res && res._error ? '실패: ' + String(res._error).slice(0, 80) : (res && res.text) || '';
    if (hm['슬랙알림'] != null) sh.getRange(r._row, hm['슬랙알림'] + 1).setValue('(다시 보냄 ' + _nowStr_().slice(0, 16) + ') ' + text);
    out.결과.push(String(r['일지ID'] || '') + ' → ' + text);
  });
  return out;
}

// 편집기 전용 읽기 함수 — 이 앱이 쓰는 탭에서 수식이 들어간 칸의 위치(탭·행·열 번호)만 로그에 남긴다(이름·내용은 찍지 않음).
function 점검_수식들어간칸() {
  _editorOnly_();
  var n = 0;
  [['자원봉사자명부', _volSheet_()], ['자원봉사일지', _vjSheet_()]].forEach(function (t) {
    t[1].getDataRange().getFormulas().forEach(function (row, r) { row.forEach(function (f, c) { if (f) { n++; Logger.log(t[0] + ' 행' + (r + 1) + ' 열' + (c + 1)); } }); });
  });
  Logger.log('수식이 들어간 칸: ' + n + '개');
}
// 편집기 전용 읽기 함수 — 생년월일이 빈 활성 명부 줄의 수와 ID 만 로그에 남긴다(이름은 찍지 않음). 이 줄들은 담당 직원이 생년월일을 등록하기 전엔 입장할 수 없다.
function 점검_생년월일빈사람() {
  _editorOnly_();
  var ids = _rows_(_volSheet_()).filter(function (r) { return r['봉사자ID'] && String(r['활성'] || 'Y').toUpperCase() !== 'N' && !_normBirth_(r['생년월일']); }).map(function (r) { return String(r['봉사자ID']); });
  Logger.log('생년월일이 빈 사람: ' + ids.length + '명' + (ids.length ? ' (' + ids.join(', ') + ')' : ''));
}
