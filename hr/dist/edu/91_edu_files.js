// =========================================================================
// 교육판 — 연습 파일 만들기·처음 상태로·정리, 운영자 설치 함수 (2026-12-02, 설계 3·4.5장). 교육판 목록에만 들어간다.
//   연습 파일 = 연습자 한 명이 쓰는 구글 시트 한 개(원본 템플릿을 복사해 가짜 자료를 넣는다). 운영 계정의 드라이브에 만들어지고 운영자만 열 수 있다.
//   템플릿 = 구조(시트·머리글)만 있고 자료가 없는 시트 — 코드가 바뀌어 시트가 늘면 편집기 함수 '교육_템플릿새로만들기' 로 다시 만든다.
// =========================================================================

// 새 연습 파일을 만들고 가짜 자료를 넣는다. 결과: { fileId, empId, email }(처음 '지금 나' 역할). 실패하면 만든 파일을 휴지통으로 보내고 오류를 올린다.
function _eduCreatePractice_(pid) {
  var tpl = _eduProp_('EDU_TEMPLATE_ID');
  if (!tpl) throw new Error('교육판 설치가 끝나지 않았습니다(연습 파일 원본).');
  var folderId = _eduProp_('EDU_FOLDER_ID'), name = '연습파일-' + pid + '-' + _eduToday_();
  var src = DriveApp.getFileById(tpl);
  var copy = folderId ? src.makeCopy(name, DriveApp.getFolderById(folderId)) : src.makeCopy(name);
  var fileId = copy.getId();
  try {
    var seeded = _eduSeed_(fileId);
    return { fileId: fileId, empId: seeded.empId, email: seeded.email };
  } catch (e) {
    _eduTrash_(fileId);
    throw e;
  }
}
function _eduTrash_(fileId) { try { if (fileId) DriveApp.getFileById(fileId).setTrashed(true); } catch (e) {} }

// 처음 상태로 — 새 연습 파일을 먼저 만들고(실패하면 기존 파일 그대로), 성공하면 연습자 줄의 파일을 바꾸고 옛 파일을 휴지통으로. 연습번호는 그대로.
//   하루 10번까지(구글의 하루 문서 만들기 한도를 아끼려고).
var EDU_RESET_PER_DAY = 10;
function eduReset(token) {
  var p = _eduAuth_(token);
  return _eduResetRow_(p);
}
function _eduResetRow_(p) {
  var today = _eduToday_(), cnt = String(p.처음상태일자) === today ? Number(p.처음상태횟수 || 0) : 0;
  if (cnt >= EDU_RESET_PER_DAY) throw new Error('오늘은 처음 상태로 돌리기를 ' + EDU_RESET_PER_DAY + '번 했습니다. 내일 다시 해 주세요.');
  var made = _eduCreatePractice_(p.연습자ID), oldId = p.연습파일ID;
  var sh = _eduSheet_(_eduAdminSs_(), '연습자', EDU_PRAC_HEAD);
  _eduSet_(sh, EDU_PRAC_HEAD, p._row, { 연습파일ID: made.fileId, 현재역할직원ID: made.empId, 현재역할이메일: made.email, 처음상태횟수: cnt + 1, 처음상태일자: today, 마지막사용: _eduNowStr_() });
  _eduTrash_(oldId);
  _eduLog_(p.연습자ID, '처음상태로', '');
  return { success: true, empId: made.empId };
}

// ── 운영자(편집기) 설치 함수 — 이름이 한글이라 화면(eduRpc)에서는 부를 수 없다 ─────────────────────────────────
function 교육_템플릿새로만들기() {
  var ss = SpreadsheetApp.create('교육판-연습파일-템플릿');
  var props = PropertiesService.getScriptProperties(), prev = SS_ID, prevVer = props.getProperty('SCHEMA_VERSION');
  try {
    SS_ID = ss.getId();
    props.setProperty('SCHEMA_VERSION', '0');        // 새 시트라 구조를 처음부터 전부 만든다
    _migApplyAll_(ss);
  } finally { SS_ID = prev; if (prevVer == null) props.deleteProperty('SCHEMA_VERSION'); }
  props.setProperty('EDU_TEMPLATE_ID', ss.getId());
  console.log('연습 파일 원본을 만들었습니다(속성 EDU_TEMPLATE_ID). 시트 수: ' + ss.getSheets().length);
  return ss.getId();
}

// 처음 한 번: 비밀값·교육관리 시트·연습 파일 원본을 만든다(이미 있는 것은 건드리지 않는다). 값은 로그에 적지 않는다.
function 교육_처음설정() {
  var props = PropertiesService.getScriptProperties(), made = [];
  if (!_eduProp_('EDU_SECRET')) { props.setProperty('EDU_SECRET', _eduRand_(48, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')); made.push('비밀값'); }
  if (!_eduProp_('EDU_ADMIN_SS_ID')) {
    var a = SpreadsheetApp.create('교육관리');
    props.setProperty('EDU_ADMIN_SS_ID', a.getId());
    _eduSheet_(a, '회차', EDU_ROUND_HEAD); _eduSheet_(a, '연습자', EDU_PRAC_HEAD); _eduSheet_(a, '작업기록', EDU_LOG_HEAD);
    made.push('교육관리 시트');
  }
  if (!_eduProp_('EDU_TEMPLATE_ID')) { 교육_템플릿새로만들기(); made.push('연습 파일 원본'); }
  var st = '새로 만든 것: ' + (made.join(', ') || '없음(이미 모두 있음)') + ' · 비밀값 ' + (_eduProp_('EDU_SECRET') ? '있음' : '없음') + ' · 교육관리 시트 ' + (_eduProp_('EDU_ADMIN_SS_ID') ? '있음' : '없음') + ' · 원본 ' + (_eduProp_('EDU_TEMPLATE_ID') ? '있음' : '없음');
  console.log(st);
  return st;
}
