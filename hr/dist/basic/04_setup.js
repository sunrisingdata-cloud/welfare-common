// =========================================================================
// 설치 — 시트 메뉴 '인사·회계 › 처음 설정' (공용판, 2026-12-01)
//   설치 담당자가 템플릿 시트의 사본을 만든 뒤, 그 시트에서 메뉴를 누른다.
//   ① 이 시트의 ID 를 스크립트 속성 SS_ID 에 넣는다(웹앱·트리거가 시트를 찾는 기준, 00_config.js _resolveSsId_).
//   ② 누른 사람을 첫 마스터 관리자(SUPER_ADMIN_EMAILS)로 등록한다.
//   템플릿을 복사하면 만든 쪽의 스크립트 속성이 따라올 수 있다(구글 문서로 확인 못 함). 그래서 기록된 SS_ID 가 지금 시트와 다르면
//   '새 복사본'으로 보고 설치마다 달라지는 값(관리자 명단·다른 앱 연결·봇 주소·비밀값·웹앱 주소)을 지운 뒤 새로 등록한다.
//   — 그대로 두면 템플릿을 만든 사람이 다른 기관 앱의 마스터 관리자가 된다.
//   이미 설치된 시트에서 다시 누르면 마스터 관리자만 실행할 수 있고, 관리자 명단은 바꾸지 않는다(점검만).
//   함수 이름 끝에 밑줄이 없는 것은 시트 메뉴에서 부르기 위해서다. 웹 화면에서 부르면 getUi 가 실패해 아무것도 하지 않는다.
// =========================================================================

var SETUP_RESET_KEYS = ['SUPER_ADMIN_EMAILS', 'SERVICE_SS_ID', 'SUNRISING_BOT_URL', 'SUNRISING_BOT_SECRET', 'SLACK_ON', 'WEBAPP_URL', 'DEPLOYMENT_ID', 'PREV_VERSION_NUMBER', 'BACKUP_FILE_ID', 'QNA_AI_KEY', 'QNA_AI_MODEL', 'QNA_AI_USE', 'QNA_INBOX_URL', 'QNA_INBOX_KEY', 'QNA_INBOX_USE', 'QNA_JOIN', 'QNA_SEED_VER', 'QNA_SEED_DONE'];          // 업데이트 주소·구조 버전은 템플릿 것을 그대로 쓴다(같은 판·같은 시트 구조)
var SETUP_CORE_SHEETS = ['직원명부', '호봉관리', '경력상세', '기본급', '제수당', '조직설정'];

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('인사·회계')
      .addItem('처음 설정(설치)', 'setupInstall')
      .addItem('설치 상태 점검', 'setupStatus')
      .addSeparator()
      .addItem('업데이트 확인', 'updateCheck')
      .addItem('업데이트 적용', 'updateApply')
      .addItem('이전 버전으로 되돌리기', 'updateRollback')
      .addSeparator()
      .addItem('구조 점검(미리보기)', 'migratePreview')
      .addItem('구조 업데이트 실행', 'migrateRun')
      .addSeparator()
      .addItem('진단 기록(업데이트 전후 확인용)', 'updateDiag')
      .addToUi();
  } catch (e) {}
}

// 시트 메뉴에서 실행 중인지 — 웹 화면·트리거에서는 getUi 가 실패한다.
function _setupUi_() {
  try { return SpreadsheetApp.getUi(); } catch (e) { return null; }
}
function _setupMyEmail_() {
  try { return (_whoEmail_() || '').trim().toLowerCase(); } catch (e) { return ''; }
}
function _setupMasterSafe_() { try { return isMaster_() === true; } catch (e) { return false; } }

// 처음 설정. 결과 객체를 돌려주고(시험용), 시트에서는 안내 창을 띄운다.
function setupInstall() {
  var ui = _setupUi_();
  if (!ui) throw new Error('처음 설정은 구글 시트의 메뉴(인사·회계 › 처음 설정)에서만 실행할 수 있습니다.');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('이 스크립트가 붙은 시트를 찾지 못했습니다. 시트를 연 상태에서 메뉴로 실행해 주세요.');
  var me = _setupMyEmail_();
  if (!me) { ui.alert('처음 설정', '로그인한 계정을 확인할 수 없습니다. 구글 계정으로 로그인한 뒤 다시 실행해 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'no-email' }; }

  var props = PropertiesService.getScriptProperties();
  var here = ss.getId();
  var recorded = String(props.getProperty('SS_ID') || '').trim();
  var fresh = recorded !== here;

  if (!fresh) {
    // 이미 이 시트로 설치됨 — 마스터 관리자만 다시 실행(점검만)
    if (!_setupMasterSafe_()) {
      ui.alert('처음 설정', '이미 설치된 시트입니다. 다시 실행은 마스터 관리자만 할 수 있습니다.', ui.ButtonSet.OK);
      return { success: false, reason: 'not-master' };
    }
    var st = _setupCheck_(ss);
    ui.alert('처음 설정', '이미 설치되어 있습니다. 관리자 명단은 바꾸지 않았습니다.\n\n' + _setupReport_(st), ui.ButtonSet.OK);
    return { success: true, fresh: false, status: st };
  }

  var ok = ui.alert('처음 설정',
    '이 시트를 인사·회계 앱의 데이터 시트로 설정하고, 지금 계정을 첫 마스터 관리자로 등록합니다.' +
    (recorded ? '\n\n다른 시트에서 복사해 온 설정이 있어, 관리자 명단과 다른 앱·알림 연결 정보를 지우고 새로 시작합니다.' : '') +
    '\n\n진행할까요?', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return { success: false, reason: 'cancelled' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { ui.alert('처음 설정', '다른 작업이 진행 중입니다. 잠시 뒤 다시 해 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'locked' }; }
  var cleared = [];
  try {
    SETUP_RESET_KEYS.forEach(function (k) { if (props.getProperty(k) != null) { props.deleteProperty(k); cleared.push(k); } });
    props.setProperty('SS_ID', here);
    props.setProperty('SUPER_ADMIN_EMAILS', me);
    _migApplyAll_(ss);          // 시트 구조를 지금 코드에 맞춘다(새 시트라 백업 없이)
    try { if (typeof _qnInit_ === 'function') _qnInit_(ss, true); } catch (e) { console.warn('질문답변 시트 준비는 건너뜀(나중에 편집기에서 설정_질문답변시작 실행): ' + String((e && e.message) || e).slice(0, 80)); }          // 도움말·질문(57_qna.js) 시트·시작 FAQ — 실패해도 처음 설정은 계속
  } finally { lock.releaseLock(); }

  var st2 = _setupCheck_(ss);
  ui.alert('처음 설정 완료',
    '이 시트를 데이터 시트로 설정했고, 지금 계정을 마스터 관리자로 등록했습니다.\n\n' + _setupReport_(st2) +
    '\n\n다음 할 일\n1. 확장 프로그램 › Apps Script › 배포 › 새 배포 › 웹 앱 으로 앱 주소를 만듭니다.\n2. 앱을 열어 설정 › 기초 설정에서 기관 이름과 로고를 등록합니다.\n3. 직원명부에 직원을 입력하고, 설정 › 조직 설정에서 팀·직급·결재선을 정합니다.',
    ui.ButtonSet.OK);
  return { success: true, fresh: true, cleared: cleared, status: st2 };
}

// 설치 상태 점검 — 값(이메일·ID)은 보여 주지 않고 있음/없음과 개수만.
function setupStatus() {
  var ui = _setupUi_();
  if (!ui) throw new Error('설치 상태 점검은 구글 시트의 메뉴(인사·회계)에서만 실행할 수 있습니다.');          // 웹 화면에서 관리자 수·버전 등을 보지 못하게
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var st = _setupCheck_(ss);
  if (ui) ui.alert('설치 상태 점검', _setupReport_(st), ui.ButtonSet.OK);
  return st;
}

function _setupCheck_(ss) {
  var props = PropertiesService.getScriptProperties();
  var recorded = String(props.getProperty('SS_ID') || '').trim();
  var admins = String(props.getProperty('SUPER_ADMIN_EMAILS') || '').split(/[,\s]+/).filter(function (s) { return s.trim(); });
  var here = ss ? ss.getId() : '';
  var missing = [];
  if (ss) SETUP_CORE_SHEETS.forEach(function (n) { if (!ss.getSheetByName(n)) missing.push(n); });
  var orgName = '';
  try { orgName = _orgName_(); } catch (e) {}
  return {
    linked: !!recorded && recorded === here,
    recordedButDifferent: !!recorded && !!here && recorded !== here,
    adminCount: admins.length,
    orgNameSet: !!orgName,
    missingSheets: missing,
    version: APP_VERSION, slack: _slackApprovalState_(),
    updateUrlSet: !!props.getProperty('UPDATE_MANIFEST_URL'), deploymentSet: !!props.getProperty('DEPLOYMENT_ID'),
    schema: Number(props.getProperty('SCHEMA_VERSION') || 0), schemaTarget: MIGRATIONS.length ? MIGRATIONS[MIGRATIONS.length - 1].n : 0
  };
}
function _setupReport_(st) {
  return [
    '· 데이터 시트 연결: ' + (st.linked ? '이 시트로 연결됨' : (st.recordedButDifferent ? '다른 시트로 기록되어 있음(처음 설정 필요)' : '아직 안 됨(처음 설정 필요)')),
    '· 마스터 관리자(편집기 명단): ' + st.adminCount + '명',
    '· 기관 이름: ' + (st.orgNameSet ? '입력됨' : '아직 없음(앱의 설정 › 기초 설정)'),
    '· 기본 시트: ' + (st.missingSheets.length ? '없는 시트 ' + st.missingSheets.join(', ') + ' — 템플릿 시트의 사본인지 확인해 주세요' : '모두 있음'),
    '· 버전: ' + st.version + ' · 구조 버전 ' + st.schema + '/' + st.schemaTarget + (st.schema < st.schemaTarget ? ' (메뉴 구조 업데이트 실행 필요)' : ''),
    '· 결재: ' + (st.slack === 'on' ? '슬랙 결재 봇(켜짐)' : st.slack === 'missing' ? '앱 결재 — ⚠ 슬랙 결재를 켰지만 봇 주소·비밀값(SUNRISING_BOT_URL·SECRET)이 없어 쓰지 않음' : '앱 결재(슬랙 꺼짐)'),
    '· 업데이트 주소: ' + (st.updateUrlSet ? '있음' : '없음(업데이트를 받으려면 UPDATE_MANIFEST_URL)') + ' · 웹앱 배포 ID: ' + (st.deploymentSet ? '있음' : '없음(DEPLOYMENT_ID)')
  ].join('\n');
}
