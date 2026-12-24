// ============================================================================
// 웹앱 진입점
// ============================================================================

function doGet(e) {
  _learnWebAppUrl_();   // 슬랙·메일 링크용 앱 주소(/exec)를 익혀 둔다 — 트리거에서는 /dev 주소가 나올 수 있어서
  var out = HtmlService.createHtmlOutputFromFile('index')
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  // 문서 바로가기 링크(?doc=<일지종류>&id=<문서ID>) — 슬랙·메일 결재 알림에서 온다(30_approval.js _docLink_).
  //   값은 화면이 문서를 열 때만 쓰이고(권한은 서버가 문서를 읽을 때 따로 확인), 모양이 이상하면 무시한다.
  var p = (e && e.parameter) || {};
  var doc = String(p.doc || ''), id = String(p.id || '');
  if (/^[0-9A-Za-z가-힣_]{1,30}$/.test(doc) && /^[0-9A-Za-z_\-]{1,60}$/.test(id)) {
    out.append('<script>window.__DEEPLINK__=' + JSON.stringify({ code: doc, id: id }).replace(/</g, '\\u003c') + ';</script>');
  }
  return out;
}

// 이 배포의 기관 유형. 템플릿에 _INST_OVERRIDE_ 파일이 있으면 그게 최우선(고정), 없으면 스크립트 속성.
function _instForced_() { return (typeof _INST_OVERRIDE_ !== 'undefined' && _INST_OVERRIDE_) ? String(_INST_OVERRIDE_).toLowerCase() : ''; }
function _instCode_() {
  return _instForced_() || String(_prop_('INSTITUTION', '') || CONFIG.INSTITUTION || 'standard').toLowerCase();
}

// 웹앱에서 초기 설정 (편집기 안 열고). "사본 만들기" 배포용.
//   최초 실행자(관리자 미지정 상태)를 최고관리자로 등록. 이미 설정된 뒤엔 관리자만 재실행.
function webSetup(opts) {
  opts = opts || {};
  var p = PropertiesService.getScriptProperties();
  var me = '';
  try { me = (Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  var 최초 = !p.getProperty('SUPER_ADMIN_EMAILS');
  if (최초) {
    // 이미 구축된 시스템(코어 탭 존재)인데 관리자만 비어 있으면 → 웹에서 최초 등록 금지(탈취 방지). 편집기에서 설정_옵션({admin}) 로.
    var _built = false;
    try { _built = !!_ss_('데이터_SS_ID').getSheetByName('회원기초정보'); } catch (e) {}
    if (_built) return { success: false, message: '이미 구축된 시스템입니다. 관리자는 편집기에서 설정_옵션({admin:\'이메일\'}) 로 지정하세요.' };
  }
  if (!최초) {
    try { _requireSuperAdmin_(); } catch (e) { return { success: false, message: '이미 설정된 시스템입니다. 관리자 계정으로만 다시 실행할 수 있습니다.' }; }
  }
  var forced = _instForced_();
  var 기관전 = forced || (p.getProperty('INSTITUTION') || '');
  var 기관 = forced || String(opts.기관 || '').toLowerCase();
  if (!forced && opts.기관) {
    if (!_INST_PROFILES_[기관]) return { success: false, message: '알 수 없는 기관 유형: ' + 기관 };
    p.setProperty('INSTITUTION', 기관);
  }
  var 기관후 = forced || (p.getProperty('INSTITUTION') || '');
  if (!기관후) return { success: false, message: '기관 유형을 선택하세요.' };
  if (최초 && me) {
    var list = [me];
    (opts.추가관리자 ? String(opts.추가관리자).split(/[,\s]+/) : []).forEach(function (a) {
      a = a.trim().toLowerCase(); if (a && list.indexOf(a) === -1) list.push(a);
    });
    p.setProperty('SUPER_ADMIN_EMAILS', list.join(','));
  }
  if (opts.제목) p.setProperty('APP_TITLE', String(opts.제목).trim());
  var boundId = '';
  try { boundId = SpreadsheetApp.getActiveSpreadsheet().getId(); } catch (e) {}
  if (boundId && !p.getProperty('데이터_SS_ID')) p.setProperty('데이터_SS_ID', boundId);
  if (boundId && !p.getProperty('ERP_SS_ID') && !opts.erp) p.setProperty('ERP_SS_ID', boundId);
  if (opts.erp) { var linkStop = _empLinkSet_(opts.erp); if (linkStop) return { success: false, message: linkStop }; }          // 직원ID가 다르면 연결하지 않는다(13_emp_align.js)
  // 고정 템플릿이 아니고 기관이 이번에 새로 지정됐으면: ISP 스키마가 로드 시 고정이라 새로고침 필요
  if (!forced && 기관전 !== 기관후) {
    return { success: true, 단계: 1, 기관: (_INST_PROFILES_[기관후] || {}).기관명, 관리자: p.getProperty('SUPER_ADMIN_EMAILS') };
  }
  CONFIG.데이터_SS_ID = p.getProperty('데이터_SS_ID') || CONFIG.데이터_SS_ID;
  var 시트결과 = 설정_시트생성();
  return { success: true, 단계: 2, 관리자: p.getProperty('SUPER_ADMIN_EMAILS'), 기관: getFeatures().기관명, 시트: 시트결과, 점검: 설정_점검() };
}

// 기관 유형 프로필 레지스트리 — ISP 양식 세트별로 하나씩(지금은 standard 하나). 새 유형 = 여기 항목 추가 + 96_isp 스키마.
var _INST_PROFILES_ = {
  // 공유용 표준형 — ISP 양식(초기면담·재사정·월별기록·중간평가·연말평가) + ICF, 슬랙 없음
  standard: {
    기관: 'standard', 기관명: '표준형', 양식설명: '재사정·중간평가·연말평가 + ICF',
    ispCodes: ['초기면담', '재사정', '월별기록', '중간평가', '연말평가'],
    icf: true, 이음벗: false, 회원입력: false, slack: false, 이메일알림: true, 결재최상위: '원장',
    pdf드라이브받기: false          // 공유용은 기관마다 구글 워크스페이스 여부가 달라 기본은 서버로 받기 — 워크스페이스 기관만 켤 것
  }
};
function institutionOptions() {
  return Object.keys(_INST_PROFILES_).map(function (k) {
    return { 코드: k, 명: _INST_PROFILES_[k].기관명, 양식설명: _INST_PROFILES_[k].양식설명 };
  });
}
function getFeatures() {
  return _INST_PROFILES_[_instCode_()] || _INST_PROFILES_.standard;
}

// 프론트 부팅 시 1회 호출
function getBootstrap() {
  var ssOk = false, hasCore = false;
  try { var ss = _ss_('데이터_SS_ID'); ssOk = !!ss; hasCore = !!ss.getSheetByName('회원기초정보'); } catch (e) {}
  var _emps = safe_(_getEmployees_);
  // 직원명부 파일 이름은 '직원 없음' 안내에만 쓴다 — 다른 파일을 여는 게 느려서 직원이 안 보일 때만 연다(2026-10-31).
  var _erpNm = '';
  if (!Array.isArray(_emps) || !_emps.length) { try { _erpNm = SpreadsheetApp.openById(_erpSsId_()).getName(); } catch (e) {} }
  return {
    appTitle: CONFIG.APP_TITLE,
    logoUrl: _prop_('LOGO_URL'),
    instName: _instName_(),               // 기관 이름 — 화면 문구에 자동으로 들어간다(INST_NAME → APP_TITLE → '우리 기관')
    slackOn: _slackOn_(),
    lists: { 기록월: INSIGHT_MONTHLY_MONTHS_ },
    configured: ssOk && hasCore,          // 코어 탭이 있으면 기존 설치 — 그대로 사용
    needsSetup: ssOk && !hasCore,         // 빈 사본 → 초기 설정 필요
    institutionSet: !!(_instForced_() || _prop_('INSTITUTION', '')),
    institutionForced: !!_instForced_(),           // 템플릿에 기관 고정 → 선택 화면 없음
    institutionOptions: institutionOptions(),
    dev: !!CONFIG.DEV_LOGIN_AS,
    features: getFeatures(),
    superAdmin: safe_(isSuperAdmin) === true,
    me: safe_(whoAmI),
    역할구분: safe_(function () { var w = whoAmI(); return _mdocLevel_({ superAdmin: isSuperAdmin() === true, employee: w && w.employee }); }) || '',          // master·dir·lead·staff — 진행 현황 메뉴(팀장 이상) 표시용(서버가 다시 확인)
    employees: _emps,
    staff: {                              // 직원 출처 상태 — "직원 없음" 안내 배너용
      count: Array.isArray(_emps) ? _emps.length : 0,
      error: (_emps && _emps._error) ? String(_emps._error) : '',
      erpName: _erpNm,
      selfHost: _selfHostEmp_(),
      erpLinked: _erpLinked_(),
      linkStop: _empLinkGate_()          // 직원ID가 어긋나 멈춘 까닭(없으면 '')
    },
    masters: safe_(getMasters)
  };
}

// 첫 화면 뒤에 미리 받아 두는 메뉴 설정 6개를 한 요청으로(2026-12-11 속도). 예전엔 요청 6개가 각자 스프레드시트를 열고 직원 확인·회원 시트 읽기를
//   따로 했다. 한 요청 안에서는 같은 시트를 한 번만 읽는다(01_lib.js _READ_MEMO_). 하나가 실패해도 나머지는 받는다 — 실패한 것은 _error 를 달고,
//   화면은 그 값을 버린 뒤 그 메뉴를 처음 열 때 예전처럼 따로 부른다.
function getBootConfigs() {
  _requireStaff_();
  var one = function (f) { try { return f(); } catch (e) { return { _error: String(e && e.message || e) }; } };
  return {
    ses: one(getSessionConfig), addon: one(getAddonConfig), meet: one(getMeetingConfig),
    ind: one(getIndividualConfig), isp: one(getISPConfig)
  };
}

// ── P1 공통 엔진 self-test (실데이터 없이 엔진 동작 확인) ──────────────────
function p1_selftest() {
  _requireSuperAdmin_();
  var out = {};

  out.라벨 = safe_(function () {
    return {
      개별: buildLabel('{회원명}_{일지종류}_{yyyymmdd}', { 회원명: '홍길동', 일지종류: '가정방문일지', date: '2026-09-06' }),
      소그룹: buildLabel('{프로그램명}_{yyyymmdd}', { 프로그램명: '목요자조모임', date: '2026-09-06' }),
      기타회의: buildLabel('{회의명}_{yyyymmdd}', { 회의명: '사례회의', date: '2026-09-06' }),
      월별: buildLabel('{회원명}_월별기록_{yyyymm}', { 회원명: '홍길동', date: '2026-09-06' })
    };
  });

  out.직급체계 = safe_(getRankSystem);

  out.결재라인_dryrun = safe_(function () {
    var me = whoAmI().employee;
    if (!me) return 'whoAmI 직원 없음 (CONFIG.DEV_LOGIN_AS 설정 필요)';
    return approvalBuild_(me.직원ID, '최상');   // 저장 안 함, 조립만
  });

  out.임시저장 = safe_(function () {
    var me = whoAmI().employee || { 직원ID: 'TEST' };
    var s1 = draftSave_(me.직원ID, '_selftest', { 메모: 'abc', n: 1 });
    var l1 = draftLoad_(me.직원ID, '_selftest');
    var s2 = draftSave_(me.직원ID, '_selftest', { 메모: 'xyz', n: 2 }, s1.draftId);
    var l2 = draftLoad_(me.직원ID, '_selftest', s1.draftId);
    var del = draftDelete_(s1.draftId);
    return { 저장: s1, 로드1: l1 && l1.data, 갱신: s2, 로드2: l2 && l2.data, 삭제: del };
  });

  out.채번 = safe_(function () { return [nextSeq_('TEST'), nextSeq_('TEST')]; });

  return out;
}
