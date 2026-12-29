// ============================================================================
// 직원 본인확인 (2026-09-11 신설)
//
//   웹앱이 개발자 권한(executeAs: USER_DEPLOYING)으로 실행될 때, 구글은 "배포한
//   사람과 다른 도메인" 접속자의 이메일을 스크립트에 알려주지 않는다. 개인정보 보호
//   정책이라 코드로 우회할 수 없다. 그 결과 데이터 계정이 앱을 대신 배포해 주는
//   기간에는 그 기관 직원이, 개인 Gmail 을 쓰는 기관에서는 그 직원들이 전부 "직원이 아님"
//   으로 막혀 버린다.
//
//   그래서 신원 확인 경로를 하나 더 둔다.
//     · 구글이 이메일을 알려주면  → 기존대로 자동 인식 (이 파일은 아예 안 탄다)
//     · 알려주지 않으면          → 직원이 이름 선택 + 확인번호 입력으로 본인 확인
//
//   기관이 소유권을 넘겨받아 직접 배포하면 접속자와 배포자가 같은 도메인이 되므로
//   구글 인식이 되살아나고, 설정을 건드리지 않아도 자동으로 원래 방식으로 돌아간다.
//
//   ★ 확인 경로만 다를 뿐, 회원별 열람 제한(canViewIndividual)은 그대로 적용된다.
//     여기서 하는 일은 "누구인지" 확정까지이고, "무엇을 볼 수 있는지"는 50_perm 담당.
// ============================================================================

var _CODE_LEN_ = 6;
var _CODE_MAX_FAIL_ = 5;        // 연속 실패 허용 횟수
var _CODE_LOCK_MIN_ = 10;       // 초과 시 잠금(분)
var _SESSION_HOURS_ = 6;        // 로그인 유지 시간

// rpc() 가 토큰을 풀어서 여기에 직원ID를 넣는다. _requireStaff_ 가 이걸 먼저 본다.
var _SESSION_EMP_ = '';
var _IN_WEB_ = false;          // 화면에서 온 호출(rpc·authStatus)일 때만 true — 트리거·편집기 실행에서는 데이터 계정 대리(whoAmI actAs)를 타지 않게(2026-12-18 보안 검토)

function _authSheet_() {
  return _ensureSheet_(_ss_('기초정보_SS_ID'), '직원인증',
    ['직원ID', '확인번호지문', '솔트', '실패횟수', '잠금until', '최종로그인']);
}

// 원본은 저장하지 않는다. 대조용 지문(SHA-256)만 남긴다.
function _codeFingerprint_(code, salt) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(salt) + ':' + String(code), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function _newCode_() {
  return _randDigits_(_CODE_LEN_);
}

function _authRow_(직원ID) {
  var rows = _rows_(_authSheet_());
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['직원ID']) === String(직원ID)) return rows[i];
  }
  return null;
}

// ── 세션 ────────────────────────────────────────────────────────────────────
// 접속자를 구분할 다른 수단이 없으므로(구글이 신원을 안 알려주는 상황이 전제),
// 토큰을 클라이언트가 보관하고 매 호출에 실어 보낸다.
// 열쇠에 SESS_EPOCH 를 넣는다 — 직원ID를 맞춘 뒤(13_emp_align.js) 옛 번호로 기억된 접속이 다른 직원으로 이어지지 않게 한꺼번에 끊는다
function _sessKey_(token) { var ep = _prop_('SESS_EPOCH', ''); return 'sess:' + (ep ? ep + ':' : '') + String(token || ''); }
function _sessionPut_(직원ID) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put(_sessKey_(token), String(직원ID), _SESSION_HOURS_ * 3600);
  return token;
}
function _sessionEmp_(token) {
  if (!token) return '';
  try { return CacheService.getScriptCache().get(_sessKey_(token)) || ''; } catch (e) { return ''; }
}

// ── 클라이언트 호출 관문 ────────────────────────────────────────────────────
// 클라이언트는 모든 서버 호출을 이 함수 하나로 통과시킨다(index.html 의 run()).
// 새 공격면은 없다 — google.script.run 은 원래 전역 함수를 직접 부를 수 있기 때문에,
// 여기서 막는 것은 원래 클라이언트가 부를 수 없던 내부 헬퍼(_ 로 시작)뿐이다.
// 클라이언트는 모든 서버 호출을 이 함수 하나로 통과시킨다(index.html 의 run()).
//
// Apps Script 는 원래 화면이 google.script.run 으로 전역 함수를 이름만 알면 직접 부를 수 있다
// (rpc() 를 안 거쳐도 마찬가지). 그래서 함수마다 권한 가드를 다는 것과 별개로, "화면이 실제로 쓰는
// 함수"만 이 관문으로 부를 수 있게 한 번 더 막는다(2026-09-19).
//   · 여기 없는 이름은 아예 실행되지 않는다 — 편집기 전용 점검·양식·설정 함수, 내부 도우미가 전부 닫힌다.
//   · 화면에 새 기능을 붙여 run('새함수') 를 쓰기 시작하면 이 목록에도 추가해야 한다. 빠뜨리면 그 기능만
//     "허용되지 않은 요청입니다: 새함수" 로 막히고 함수 이름이 그대로 나오므로 바로 알아볼 수 있다(로그인엔 영향 없음).
//   · 목록은 index.html 의 run(...)/_open(...) 호출을 그대로 뽑아 만든 것이다.
var _RPC_ALLOW_LIST_ = [
  'logClientTimes',          // 속도 측정(임시, 01_lib.js)
  'getApprovalWarm',          // 저장 뒤 결재함 요약 미리 만들기(92_inbox.js)
  // 패드 서명(97_signpad.js)
  'getLatestWorkVisitInfo', 'getSessionPhoto', 'getJournalPhoto', 'getSignPads', 'createSignPad', 'reissueSignPadCode', 'removeSignPad', 'createSignRequest', 'getSignRequest', 'cancelSignRequest', 'getSignPadUrl',
  // ISP
  'actISPApproval', 'getISP', 'getISPConfig', 'getISPList', 'getMonthGoals', 'getYearEndedGoals', 'getReassessGoals', 'getReassessInitialGoals', 'getWorkGoals', 'findMonthlyRecord', 'findSameDoc', 'saveISP',
  // 회원 서류 현황(82_member_docs.js)
  'getMemberDocStatus', 'saveMemberDoc', 'getProgressStatus',
  'getDocRequestDefaults', 'createDocRequest', 'cancelDocRequest', 'getDocSubmission', 'getDocSmsList', 'markDocSmsReserved', 'createDocRequestsBulk', 'voidDocSubmission',
  'getMemberAppStatus', 'startMemberApp', 'stopMemberApp', 'issueMemberAppCode', 'unlockMemberApp', 'revokeMemberApp',          // 회원 앱 관리(85_member_app.js)          // 회원 서류 전자 제출·문자 발송 파일(84_member_submit.js) — 목록에 빠지면 "허용되지 않은 요청" 으로 막힌다(2026-11-25 시험에서 확인)
  'requestRemoteSign', 'getRemoteSign', 'cancelRemoteSign', 'reopenRemoteSign',          // 월별기록 원격 서명(86_remote_sign.js)
  'issueWorkPcCode', 'getWorkPcs', 'revokeWorkPc', 'getMemberWorkInbox', 'getMemberWork', 'cancelMemberWork',          // 회원 업무 앱 PC 관리·받은 글(88_member_work.js)
  'getMemberWriteBoard', 'requestMemberWrite', 'cancelMemberWrite', 'returnMemberWrite', 'getMemberWrite', 'getMemberWriteWaiting',          // 회원 앱 일지 작성 요청(85_member_write.js)
  // 개별지원 일지
  'actIndividualApproval', 'getIndividual', 'getIndividualConfig', 'getIndividuals', 'getWorkVisitDigest', 'saveIndividual', 'withdrawIndividual',
  // 회의록
  'actMeetingApproval', 'getMeeting', 'downloadMeetingFile', 'downloadSessionFile', 'deleteMyDocument', 'getMeetingConfig', 'getMeetings', 'saveMeeting',
  // 소그룹모임 일지
  'actSessionApproval', 'getSession', 'getSessionConfig', 'getSessions', 'saveSession', 'getSessionSogam',          // getSessionSogam = 회원이 쓴 소감(89_member_sogam.js)

  // 회원 변화 기록(약물·증상·변동이력·취업)
  'addMemberEventManual', 'getAddonConfig', 'getMemberAddon', 'getWorksitesFull', 'medChange', 'requestMedDelete', 'cancelMedDeleteRequest', 'getMedDeleteApprover', 'medRegister', 'medUpdate', 'saveEmploymentRecord', 'saveWorksite', 'symptomRegister',
  // 주거이력·구분 자동 판정
  'getMemberCategories', 'saveResidenceRecord', 'deleteResidenceRecord',
  // 서명(직원 서명 등록)
  'getMySignature', 'saveMySignature', 'saveStaffSignature', 'saveStaffSignatures', 'getStaffSignature', 'getStaffSignatureStatus',
  // 건강 메뉴(인바디 등 측정 기록 보기)
  'getMemberHealth', 'previewInbody', 'saveInbody', 'getHealthRoster',
  // 로그인·부팅 (절대 빼지 말 것 — 빼면 로그인이 안 된다)
  'authClearCode', 'authCodeList', 'authIssueCode', 'authLogin', 'authLogout', 'authStatus',
  // 공지사항
  'deleteNotice', 'getNotices', 'saveNotice',
  // 자원봉사자 일지 — 작성은 별도 앱, 여기선 조회·코멘트 + 봉사자 등록·명단관리
  'getVolunteerJournals', 'saveVolunteerComment',
  'updateVolunteerJournal', 'getVolunteerJournalLog', 'getVolunteerEditLogAll',   // 일지 수정·이력(78_volunteer.js) — 목록에 빠져 "허용되지 않은 요청" 으로 막혔던 것(2026-11-24)
  'editWorkVisitGoals',                                                              // 결재 끝난 취업장방문일지 목표 수정(95_workvisit_goals.js)
  'getHospitalList', 'addHospitalDoctor', 'getDoctorLetterData',                    // 병원·주치의 목록, 주치의 연락 양식(70_hospital.js, 97_doctor_letter.js)
  'getVolunteers', 'registerVolunteer', 'updateVolunteer', 'setVolunteerActive', 'deleteVolunteer', 'deleteVolunteerJournal', 'getVolunteerManagers', 'saveVolunteerManagers', 'setVolunteerVms', 'getVolunteerSignature', 'getVolunteerActivityPrint',
  // 임시저장(결재 화면 "임시저장" 탭)
  'deleteMyDraft', 'getMyDrafts', 'getListDrafts', 'loadMyDraft', 'autoSaveDraft',
  // 이음벗(동료지원가) — 명단·일지 코멘트·수퍼비전·출근부 (78_peer.js)
  'getMemberForEdit', 'getPeers', 'registerPeer', 'updatePeer', 'setPeerActive', 'getPeerJournals', 'savePeerComment',
  'getPeerSupervisions', 'savePeerSupervision', 'deletePeerSupervision', 'getPeerAttendance', 'editPeerAttendance',
  // 기준정보
  'deleteProgram', 'getProgramsAll', 'saveProgram', 'getJournalApprovalCaps', 'saveJournalApprovalCap', 'getApprovalStageOptions', 'saveJournalApprovalStage', 'getProgramCategories', 'getOrCreateFreeTextProgram',
  // 약물사전(참고자료)
  'deleteMedDictEntry', 'getMedDict', 'saveMedDictEntry',
  // 주간재활시설 실적표
  'getOpenSuggestions', 'withdrawApproval', 'getWeeklyReport', 'saveWeeklyManual', 'getWeeklyConfig', 'saveWeeklyConfig',
  // 휴가 위임(대결)은 2026-11-28 부터 슬랙 휴가 신청에서 고른다 — 화면에서 부르는 함수 없음
  // 결재함
  'getAllApprovals', 'getApprovalSummary', 'searchDocs',
  'getBootConfigs',          // 첫 화면 뒤 메뉴 설정 6개 한 번에(99_main.js, 2026-12-11)
  // 부팅·설정
  'getBootstrap', 'p1_selftest', 'webSetup',
  // 직원
  'getEmployeesForEdit', 'saveEmployeeSelfHost', 'getEmployeeUploadColumns', 'checkEmployeeUpload', 'registerEmployeeUpload',
  // ICF
  'getMemberIcf', 'getIcfAgreement', 'saveIcfAgreement', 'reopenIcfAgreement',          // 함께 점검하기(합의, 74_icf_agree.js)
  // 회원 연간
  'getMemberAnnual', 'getAnnualList', 'getAnnualReport', 'remakeAnnualReport',
  // 회원 상세
  'getMemberDetail', 'getMemberJournalList', 'getMemberRefSummary',
  // 회원
  'deleteMember', 'getMemberFormOptions', 'getMembers', 'registerMember', 'updateMember', 'checkMemberUpload', 'registerMemberUpload', 'getMemberUploadColumns',
  // 내 대시보드 · 회원·서비스 현황(2026-10-30, 75_insight.js)
  'getMyDashboard', 'getUnwrittenJournals', 'refreshUnwrittenJournals', 'getInsightBoard', 'saveInsightWidgets', 'getInsightWidgetResult', 'getInsightSources',
  // 월별기록 참고창의 회원 출근 요약(76_attend.js) · 일지 PDF 받기(60_pdf.js) — 화면이 부르는데 목록에 빠져 있던 것들
  'getMemberAttendance', 'downloadJournalPdf', 'downloadJournalPdfBatch',
  // PDF·양식
  'getPdfTokenGuide',
  // 건강측정
  'healthAdd',
  // 첨부
  'uploadFiles',
  // 사업 계획서·평가서(87_plan_eval.js, 2026-12-03) — 읽기 함수는 get…/download… 로 시작해 _RPC_READ_RE_ 에 걸린다
  'getPlanEvalConfig', 'getPlanEvals', 'getPlanEval', 'getPlanEvalHistory', 'savePlanEval', 'createPlanEvalVersion', 'uploadPlanEvalFile', 'removePlanEvalFile', 'downloadPlanEvalFile', 'actPlanEvalApproval', 'extractPlanEvalFromFile', 'extractPlanEvalFromUpload', 'summarizePrevEval', 'setActAs',
  // 직원 도움말·질문(55_qna.js, 2026-12-09)
  'getQnaFaq', 'previewQna', 'askQna', 'rateQna', 'sendQnaInbox', 'previewQnaReport', 'sendQnaReport', 'getQnaAnswers', 'logQnaFaqHit', 'listQnaFaqAll', 'saveQnaFaq', 'listQnaLog', 'setQnaLogState', 'promoteQnaLog', 'getQnaInboxLink', 'requestQnaInboxLink', 'clearQnaInboxLink',
  // 설정
  '설정_주소',
  // 앱 안 업데이트(07_update.js)
  'getUpdateStatus', 'applyUpdate', 'rollbackUpdate', 'runUpdateMigrations', 'getAppUrl',
  // 함께 쓰는 앱 업데이트(09_update_apps.js)
  'getAppUpdateStatus', 'applyAppUpdate', 'rollbackAppUpdate'
];
var _RPC_QNA_ = { askQna: true, rateQna: true, sendQnaInbox: true, previewQnaReport: true, sendQnaReport: true, logQnaFaqHit: true, saveQnaFaq: true, setQnaLogState: true, promoteQnaLog: true, requestQnaInboxLink: true, clearQnaInboxLink: true };
var _RPC_UPD_PASS_ = { getAppUrl: true, getUpdateStatus: true, applyUpdate: true, rollbackUpdate: true, runUpdateMigrations: true, getBootstrap: true, logClientTimes: true };
var _RPC_ALLOW_ = null;
function _rpcAllowed_(name) {
  if (!_RPC_ALLOW_) {
    _RPC_ALLOW_ = {};
    for (var i = 0; i < _RPC_ALLOW_LIST_.length; i++) _RPC_ALLOW_[_RPC_ALLOW_LIST_[i]] = true;
  }
  return _RPC_ALLOW_[name] === true;
}

function rpc(token, fn, args) {
  _IN_WEB_ = true;
  _tmBegin_();
  _SESSION_EMP_ = _sessionEmp_(token);
  _tm_('세션확인');
  var name = String(fn || '');
  if (!name || name.charAt(0) === '_') throw new Error('허용되지 않은 요청입니다: ' + name);
  if (!_rpcAllowed_(name)) throw new Error('허용되지 않은 요청입니다: ' + name);
  // 시트 구조 업데이트가 남아 있으면(코드는 새것, 시트는 옛것) 업데이트 함수·첫 화면·로그인만 통과(가장 작은 방식)
  if (_migPending_() && !_RPC_UPD_PASS_[name] && !/^auth/.test(name)) throw new Error('업데이트 마무리 중입니다. 최고관리자가 설정 › 업데이트에서 마무리해 주세요.');
  // 인사·회계와 직원ID가 어긋난 채로는 읽지도 쓰지도 않는다(13_emp_align.js) — 첫 화면·로그인·업데이트만 통과
  //   확인번호 발급·해제(authIssueCode·authClearCode)도 막는다 — 어긋난 채 발급하면 다른 직원의 번호가 된다
  var linkStop = !_RPC_UPD_PASS_[name] && !/^auth(Status|Login|Logout)$/.test(name) ? _empLinkGate_() : ''; if (linkStop) throw new Error(linkStop);
  var f = globalThis[name];
  if (typeof f !== 'function') throw new Error('알 수 없는 요청입니다: ' + name);
  // 읽기 요청이면 같은 시트를 한 번만 읽게 기억을 켠다(01_lib.js _READ_MEMO_). 이름은 읽기지만 시트에 쓰기도 하는 요청은 뺀다(_RPC_NOMEMO_).
  _READ_MEMO_ = (_RPC_READ_RE_.test(name) && !_RPC_NOMEMO_[name] && !/^auth(?!Status$)/.test(name)) ? {} : null;          // 첫 요청 authStatus 는 읽기만 한다(첫 화면 준비값 포함)
  _SRV_OFF_ = false; _WROTE_ = false;
  var out;
  try { out = f.apply(null, args || []); } finally { _READ_MEMO_ = null; }
  _tm_('함수 끝까지');
  // 값을 바꾸는 호출이었으면 그 직원의 '내 대시보드' 미리 계산값을 다음에 다시 계산하게 표시한다(75_mydash.js).
  //   임시저장(1분 자동 저장 포함)·임시저장 삭제는 문서를 바꾸지 않는다 — 예전엔 누가 글을 쓰는 동안 1분마다 모두의 결재함 기억과 그 직원의 대시보드 계산값이 지워졌다(2026-11-28).
  // 도움말·질문(55_qna.js)은 일지·회원을 바꾸지 않는다 — 결재함 기억·대시보드·회원 구분 다시 계산 표시를 하지 않고, 질문 글이 다른 함수로 넘어가지 않게(2026-12-09 보안 검토)
  if (name === 'logClientTimes') return out;          // 측정 보고는 기억·대시보드를 건드리지 않고 자신도 재지 않는다
  var draftOnly = name === 'autoSaveDraft' || name === 'deleteMyDraft' || _RPC_QNA_[name] === true || !!(out && out.draft === true);
  if (!draftOnly && (!_RPC_READ_RE_.test(name) || _WROTE_)) {          // 이름이 읽기여도 lib 쓰기 함수로 썼으면(_WROTE_) 기억을 새로
    // 모아 둔 시트 쓰기를 먼저 반영한 뒤 버전을 올린다 — 안 그러면 그 사이 다른 직원이 옛 값을 새 버전으로 10분 기억할 수 있다(2026-12-11 검토)
    try { SpreadsheetApp.flush(); } catch (e) {}
    _apBump_();          // 값을 바꾸는 호출이었으면 결재함 기억(92_inbox.js)을 무효로 한다
    safe_(function () { _mdMarkDirty_((safe_(whoAmI).employee || {}).직원ID); });
    safe_(function () { _catMarkDirtyFromCall_(name, args); });          // 회원 구분 판정(97_category.js) — 관련 기록이 바뀐 회원만 다음에 다시 계산
    if (/Employee|Staff|Signature|Rank|SuperAdmin/.test(name)) safe_(_empCacheClear_);   // 직원 명단 10분 기억(10_employee.js)
    _tm_('후처리');
  }
  _tmEnd_(name);
  return out;
}
var _RPC_READ_RE_ = /^(get|list|load|search|find|fetch|lookup|count|query|peek|preview|auth|whoami|status|check|download)/i;
// 이름은 읽기(get… 등)지만 시트에 값을 쓰는 요청 — 읽기 기억을 켜지 않는다(2026-12-11 점검: 저장·계산값 기록·PDF 주소 기록 등)
var _RPC_NOMEMO_ = { getOrCreateFreeTextProgram: true, checkMemberUpload: true, getMyDashboard: true, getInsightBoard: true, getInsightWidgetResult: true,
  downloadJournalPdf: true, downloadJournalPdfBatch: true, getPlanEvals: true, getMemberCategories: true, getAnnualList: true, getQnaFaq: true };

// ── 로그인 화면용 ───────────────────────────────────────────────────────────
// 가드 없음 — 로그인하기 전에 불러야 하는 함수다. 직원 이름·소속만 내보내고
// 회원 정보나 이메일은 포함하지 않는다.
function authStatus() {
  _IN_WEB_ = true;
  var email = '';
  try { email = String(Session.getActiveUser().getEmail() || ''); } catch (e) {}
  // 로그인돼 있으면 첫 화면 준비값(getBootstrap)도 같이 돌려준다 — 화면이 서버를 한 번 덜 오간다(2026-10-31). 실패하면 화면이 따로 부른다.
  if (email) return { mode: 'google', email: email, needCode: false, loggedIn: true, boot: safe_(getBootstrap) };

  // 이미 로그인해 둔 토큰이 살아 있으면 다시 물을 필요가 없다.
  if (_SESSION_EMP_) {
    var cur = safe_(function () { return _getEmployeeById_(_SESSION_EMP_); });
    if (cur && !cur._error && cur.직원ID) {
      return { mode: 'code', needCode: false, loggedIn: true, 이름: cur.이름, boot: safe_(getBootstrap) };
    }
  }

  var staff = safe_(function () {
    return _getEmployees_().map(function (e) { return { 직원ID: e.직원ID, 이름: e.이름, 팀: e.팀 || '' }; });
  });
  return {
    mode: 'code',
    needCode: true,
    loggedIn: false,
    staff: (staff && !staff._error) ? staff : [],
    staffError: (staff && staff._error) ? String(staff._error) : ''
  };
}

function authLogin(직원ID, code) {
  var id = String(직원ID || '').trim();
  var c = String(code || '').trim();
  if (!id || !c) throw new Error('직원과 확인번호를 모두 입력하세요.');

  var sh = _authSheet_();
  var row = _authRow_(id);
  if (!row || !row['확인번호지문']) throw new Error('아직 확인번호가 발급되지 않았습니다. 관리자에게 요청하세요.');

  var until = row['잠금until'] ? new Date(row['잠금until']).getTime() : 0;
  if (until && until > Date.now()) {
    throw new Error('연속 실패로 잠겨 있습니다. ' + Math.ceil((until - Date.now()) / 60000) + '분 후 다시 시도하세요.');
  }

  var hm = _headerMap_(sh);
  if (_codeFingerprint_(c, row['솔트']) !== String(row['확인번호지문'])) {
    var fail = Number(row['실패횟수'] || 0) + 1;
    sh.getRange(row._row, hm['실패횟수'] + 1).setValue(fail);
    if (fail >= _CODE_MAX_FAIL_) {
      sh.getRange(row._row, hm['잠금until'] + 1).setValue(new Date(Date.now() + _CODE_LOCK_MIN_ * 60000));
      sh.getRange(row._row, hm['실패횟수'] + 1).setValue(0);
      throw new Error('연속 ' + _CODE_MAX_FAIL_ + '회 실패로 ' + _CODE_LOCK_MIN_ + '분간 잠겼습니다.');
    }
    throw new Error('확인번호가 맞지 않습니다. (' + (_CODE_MAX_FAIL_ - fail) + '회 남음)');
  }

  sh.getRange(row._row, hm['실패횟수'] + 1).setValue(0);
  sh.getRange(row._row, hm['잠금until'] + 1).setValue('');
  sh.getRange(row._row, hm['최종로그인'] + 1).setValue(new Date());

  var emp = _getEmployeeById_(id);
  if (!emp) throw new Error('직원명부에서 찾을 수 없습니다: ' + id);
  return { success: true, token: _sessionPut_(id), employee: emp };
}

function authLogout(token) {
  try { CacheService.getScriptCache().remove(_sessKey_(token)); } catch (e) {}
  return { success: true };
}

// ── 관리자: 확인번호 발급·해제 ──────────────────────────────────────────────
// 발급된 번호는 이 순간 한 번만 화면에 보인다(지문만 저장하므로 다시 볼 수 없다).
function authIssueCode(직원ID) {
  _requireSuperAdmin_();
  var id = String(직원ID || '').trim();
  if (!id) throw new Error('직원을 선택하세요.');
  var emp = _getEmployeeById_(id);
  if (!emp) throw new Error('직원명부에서 찾을 수 없습니다: ' + id);

  var code = _newCode_();
  var salt = Utilities.getUuid();
  var sh = _authSheet_(), hm = _headerMap_(sh), row = _authRow_(id);
  if (row) {
    sh.getRange(row._row, hm['확인번호지문'] + 1).setValue(_codeFingerprint_(code, salt));
    sh.getRange(row._row, hm['솔트'] + 1).setValue(salt);
    sh.getRange(row._row, hm['실패횟수'] + 1).setValue(0);
    sh.getRange(row._row, hm['잠금until'] + 1).setValue('');
  } else {
    sh.appendRow([id, _codeFingerprint_(code, salt), salt, 0, '', '']);
  }
  return { success: true, 직원ID: id, 이름: emp.이름, code: code };
}

function authClearCode(직원ID) {
  _requireSuperAdmin_();
  var sh = _authSheet_(), row = _authRow_(String(직원ID || '').trim());
  if (!row) return { success: true };
  sh.deleteRow(row._row);
  return { success: true };
}

// 관리자 화면 목록 — 직원별 발급 여부·최종 로그인. 번호 자체는 나가지 않는다.
function authCodeList() {
  _requireSuperAdmin_();
  var map = {};
  _rows_(_authSheet_()).forEach(function (r) {
    map[String(r['직원ID'])] = {
      발급됨: !!r['확인번호지문'],
      최종로그인: r['최종로그인'] ? _ymd_(r['최종로그인']) : '',
      잠김: r['잠금until'] ? new Date(r['잠금until']).getTime() > Date.now() : false
    };
  });
  return _getEmployees_().map(function (e) {
    var a = map[e.직원ID] || {};
    return { 직원ID: e.직원ID, 이름: e.이름, 팀: e.팀 || '', 직급: e.직급 || '',
      발급됨: !!a.발급됨, 최종로그인: a.최종로그인 || '', 잠김: !!a.잠김 };
  });
}
