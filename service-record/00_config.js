// ============================================================================
// 서비스기록 — 설정
//   스프레드시트 ID·개발옵션은 이 파일이 아니라 "스크립트 속성" 에 저장된다.
//   (clasp push 가 이 파일을 덮어써도 설정이 날아가지 않게)
//   최초 1회: 편집기에서  설정_스프레드시트생성()  →  설정_시트생성()  실행.
// ============================================================================

const _PROPS_ = PropertiesService.getScriptProperties();
function _prop_(key, dflt) {
  var v = _PROPS_.getProperty(key);
  return (v != null && v !== '') ? v : (dflt === undefined ? '' : dflt);
}

const CONFIG = {
  // 인사급여(ERP) 스프레드시트 — 직원명부의 원본. 읽기 전용.
  //   기본값 없음 — 스크립트 속성 ERP_SS_ID 로 지정. 인사급여 시스템 없는 기관은 설정_옵션({erp:데이터_SS_ID}) 로 자기 데이터 파일 지정.
  ERP_SS_ID: _prop_('ERP_SS_ID', ''),

  // 부서운영일지(work-orderd-day, 별도 앱스스크립트) 스프레드시트 — 일중심의일과 원본. 읽기 전용.
  //   그 앱의 '데이터수합' 탭에 [날짜, 오전오후, 업무, 회원이름] 으로 쌓인다(72_annual.js
  //   _dailyWorkSummary_ 참고). 처음엔 이 앱 자신의 데이터_SS_ID와 같은 파일인 줄 알고 그리로
  //   읽었는데(72_annual.js), 실제로는 그 앱이 SpreadsheetApp.getActiveSpreadsheet() 를 써서
  //   자기 자신이 묶인 완전히 다른 스프레드시트에 쓰고 있었다 — 2026-09-28 정정.
  부서운영일지_SS_ID: _prop_('부서운영일지_SS_ID', ''),

  // 일지 데이터 통합 스프레드시트 — 회원·프로그램·약물·일지·ISP·목표·ICF … 전부 한 파일.
  //   설정_스프레드시트생성() 이 만들고 스크립트 속성에 저장한다.
  데이터_SS_ID: _prop_('데이터_SS_ID'),

  // (구버전 호환) 예전 3-파일 구조. 데이터_SS_ID 가 있으면 무시된다.
  기초정보_SS_ID: _prop_('기초정보_SS_ID'),
  일지_SS_ID: _prop_('일지_SS_ID'),
  개별지원_SS_ID: _prop_('개별지원_SS_ID'),

  APP_TITLE: String(_prop_('APP_TITLE', '서비스기록')),

  // 기관 프로필 — 기관마다 켜고 끄는 기능이 다르다. 설정_옵션({기관:'standard'}) 으로 지정.
  //   'standard' = 표준형(ISP 5종 + ICF).
  INSTITUTION: _prop_('INSTITUTION', 'standard'),

  // 결재 알림 슬랙 채널 웹훅. 설정_옵션(slack:'...') 으로 넣는다. 슬랙이 켜졌을 때만 쓴다(_slackOn_).
  SLACK_WEBHOOK_URL: _prop_('SLACK_WEBHOOK_URL'),

  // 슬랙 결재 봇(Cloud Run) 연동 — 결재를 슬랙 버튼으로 승인·반려하게 한다(샘플: 소그룹세션).
  //   프로그램별 '결재봇연동' 체크가 켜진 일지만 해당(30_approval.js _botNotify_). 스크립트 속성으로 넣는다:
  //   PropertiesService.getScriptProperties().setProperty('SUNRISING_BOT_URL','https://.../external/journal-submit')
  //   PropertiesService.getScriptProperties().setProperty('SUNRISING_BOT_SECRET','...')  (봇 쪽 JOURNAL_BOT_SECRET 과 동일한 값)
  SUNRISING_BOT_URL: _prop_('SUNRISING_BOT_URL'),
  SUNRISING_BOT_SECRET: _prop_('SUNRISING_BOT_SECRET'),

  // [개발용] 이 값이 있으면 로그인 이메일과 무관하게 이 직원으로 접속. 실서비스 전 비운다.
  //   설정_옵션(dev:'EMP01') 으로 넣는다.
  DEV_LOGIN_AS: _prop_('DEV_LOGIN_AS'),
};

// 기관 이름 — 문서·메일·화면 문구에 자동으로 들어간다. 스크립트 속성 INST_NAME(작은 회원 앱들도 같은 이름) → APP_TITLE → '우리 기관'.
function _instName_() {
  return String(_prop_('INST_NAME') || _prop_('APP_TITLE') || '우리 기관').trim();
}

// 슬랙 연동이 켜져 있는가 — 모든 슬랙 진입점이 이 한 곳만 본다. 기본 꺼짐: SLACK_ON 이 정확히 'Y' 이고 봇 주소·비밀값이 둘 다 있어야 켜진다.
function _slackOn_() {
  return _prop_('SLACK_ON') === 'Y' && !!_prop_('SUNRISING_BOT_URL') && !!_prop_('SUNRISING_BOT_SECRET');
}

// 기관이 고칠 수 있는 목록(기록월·이용구분·욕구영역·고용유형) — 코드의 기본값을 스크립트 속성 LIST_OVERRIDES(JSON, 예 {"이용구분":["취업","독립"]})가 이름별로 덮어쓴다.
//   shortcut: 화면 없이 속성 JSON 으로만 고친다, 기관이 직접 고치는 화면이 필요해지면 설정 시트로 옮길 것.
function _listOverride_(name, dflt) {
  try {
    var o = JSON.parse(_prop_('LIST_OVERRIDES', '{}') || '{}'), v = o && o[name];
    if (Array.isArray(v) && v.length) return v.map(String);
  } catch (e) {}
  return dflt;
}
