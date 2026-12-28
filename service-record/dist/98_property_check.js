// 스크립트 속성 점검 (2026-11-25) — 편집기에서 실행. 읽기 전용: 값은 읽지도 찍지도 않고 이름만 본다.
//   코드가 쓰는 이름 / 규칙에 맞는 임시 이름 / 끝난 작업 기록 / 코드가 모르는 이름 으로 나눠 로그에 보여 준다.
//   지우는 일은 이 함수가 하지 않는다 — 로그를 보고 지울 이름을 정한 뒤 정리_스크립트속성(['이름',...]) 로.
var _PROP_USED_ = {
  // 설정·연결
  '데이터_SS_ID': '데이터 스프레드시트', 'ERP_SS_ID': '직원명부 시트', 'SUPER_ADMIN_EMAILS': '최고관리자', 'APP_TITLE': '앱 이름',
  'INSTITUTION': '기관 구분', 'WEBAPP_URL': '웹앱 주소', 'WEBAPP_URL_AUTO': '웹앱 주소(자동)', 'SLACK_WEBHOOK_URL': '슬랙 웹훅',
  'SLACK_ON': '슬랙 켜기(Y)', 'INST_NAME': '기관 이름', 'LIST_OVERRIDES': '목록 덮어쓰기(JSON)', 'LOGO_URL': '기관 로고 주소', 'VMS_MANAGER': '자원봉사 개인정보보호책임자', 'VMS_QR_URL': 'VMS 아이디 QR 그림',
  'EMAIL_NOTIFY': '이메일 알림', 'DEV_LOGIN_AS': '개발 접속 모드', 'SUNRISING_BOT_URL': '결재 봇 주소', 'SUNRISING_BOT_SECRET': '결재 봇 비밀값',
  'SIGNPAD_URL': '패드 서명 앱 주소', 'VOLUNTEER_APP_URL': '자원봉사자 앱 주소', 'VOLUNTEER_MANAGER_IDS': '자원봉사 담당자',
  'EMP_LINK_STATE': '인사·회계 연결 확인 결과', 'EMP_ALIGN_JOB': '직원ID 맞추는 중', 'EMP_ALIGN_PREVIEW': '직원ID 맞추기 미리보기', 'SESS_EPOCH': '로그인 기준 시각',
  'DOC_DELETE_OPEN_UNTIL': '문서 삭제 열어 둔 기한', 'NOTIFY_QUEUE': '알림 대기열 켜짐/꺼짐',
  'PDF_월별기록V2_DocID': 'PDF 양식(월별기록)', 'PDF_취업장방문월_DocID': 'PDF 양식(취업장방문 월)',
  'CAL_ALERT_ON': '일지 알림 켜짐', 'CAL_ALERT_SENT': '일지 알림 보낸 달', 'CAL_LAST': '캘린더 확인 결과', 'DC_ALERT_SENT': '주치의 연락 알림 보낸 해',
  'MUNJANARA_ID': '문자나라 아이디', 'MUNJANARA_PW2': '문자나라 2차 비밀번호', 'MUNJANARA_SENDER': '문자나라 발신번호'
};
// 예전 3-파일 구조의 파일 ID — 데이터 통합 이관에 쓰이고, 통합 파일이 없을 때만 대신 쓰인다.
var _PROP_LEGACY_ = { '기초정보_SS_ID': 1, '일지_SS_ID': 1, '개별지원_SS_ID': 1 };
// 끝난 이전·재생성 작업이 남기는 진행·기록 (작업이 돌고 있지 않으면 지워도 됨)
var _PROP_JOBLOG_ = { 'SG_PDF_RUN': 1, 'SG_PDF_LOG': 1, 'ISP_PDF_RUN': 1, 'ISP_PDF_LOG': 1, 'PDF_SHARE_RUN': 1, 'PDF_SHARE_POS': 1, 'PDF_SHARE_LOG': 1,
  'PDF_REGEN_RUN': 1, 'PDF_REGEN_LOG': 1, 'PDF_REGEN_JOBS': 1 };

function _propClass_(k) {
  if (_PROP_USED_[k]) return '쓰는 이름';
  if (_PROP_LEGACY_[k]) return '옛 3-파일 ID';
  if (_PROP_JOBLOG_[k] || /^PDF_REGEN_.+_\d+_\d+$/.test(k)) return '작업 기록';
  if (k.indexOf('nq:') === 0) return '알림 대기열(임시)';
  if (k.indexOf('catd:') === 0) return '분류 변경 표시(임시)';
  if (k.indexOf('MDOC_REM:') === 0) return '서류 알림 보낸 기록';
  return '모르는 이름';
}

function 점검_스크립트속성() {
  _requireSuperAdmin_();
  var keys = PropertiesService.getScriptProperties().getKeys().sort(), groups = {}, order = ['쓰는 이름', '옛 3-파일 ID', '작업 기록', '알림 대기열(임시)', '분류 변경 표시(임시)', '서류 알림 보낸 기록', '모르는 이름'];
  keys.forEach(function (k) { var c = _propClass_(k); (groups[c] = groups[c] || []).push(k); });
  var lines = ['■ 스크립트 속성 ' + keys.length + '개 (값은 읽지 않음)'];
  order.forEach(function (c) {
    var g = groups[c] || []; if (!g.length) return;
    lines.push('', '[' + c + '] ' + g.length + '개');
    if (c === '알림 대기열(임시)' || c === '분류 변경 표시(임시)') { lines.push('  (이름이 규칙대로라 개수만: ' + g.length + '개)'); return; }
    g.forEach(function (k) { lines.push('  ' + k + (_PROP_USED_[k] ? '  — ' + _PROP_USED_[k] : '')); });
  });
  var need = ['MUNJANARA_ID', 'MUNJANARA_PW2', 'MUNJANARA_SENDER'].filter(function (k) { return keys.indexOf(k) < 0; });
  if (need.length) lines.push('', '※ 문자나라 속성 중 아직 없는 것: ' + need.join(', '));
  var msg = lines.join('\n'); Logger.log(msg); return msg;
}

// 지울 이름을 직접 넘긴다. 코드가 쓰는 이름은 거부하고, 목록에 없는 이름은 건너뛴다.
//   예: 정리_스크립트속성(['이름1','이름2'])  — 먼저 실행 없이 부르면(미리보기) 무엇을 지울지만 보여 준다: 정리_스크립트속성(['이름1'], false)
function 정리_스크립트속성(이름들, 실행) {
  _requireSuperAdmin_();
  if (!이름들 || !이름들.length) { var m0 = '지울 이름 목록을 넣어 실행하세요. 예: 정리_스크립트속성([\'이름\'], true)  (두 번째 값이 true 여야 실제로 지웁니다)'; Logger.log(m0); return m0; }
  var p = PropertiesService.getScriptProperties(), have = p.getKeys(), out = [];
  이름들.forEach(function (k) {
    if (have.indexOf(k) < 0) { out.push(k + ' — 없음(건너뜀)'); return; }
    if (_PROP_USED_[k]) { out.push(k + ' — 코드가 쓰는 이름이라 거부'); return; }
    if (실행 === true) { p.deleteProperty(k); out.push(k + ' — 삭제함'); } else out.push(k + ' — 지울 예정(미리보기)');
  });
  var msg = (실행 === true ? '■ 삭제 결과' : '■ 미리보기 — 아직 지우지 않았습니다') + '\n' + out.join('\n'); Logger.log(msg); return msg;
}
