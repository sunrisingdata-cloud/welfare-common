// ============================================================================
// 직원 — 인사급여(ERP) 직원명부가 원본
//   ERP 직원명부 열: A직원ID B이름 … I팀이름 J직급 K권한 L이메일 … X재직중  (ERP 고정 순서)
//
//   2026-09-23 변경 — 직급코드·행정담당자를 인사급여 값에서 바로 만든다.
//     예전엔 이 두 가지를 기초정보 '직원부가정보' 시트에 손으로 또 적어야 했다. 인사급여에서
//     승진·권한을 바꿔도 이쪽은 그대로라, 두 값이 어긋나면 결재선과 열람권한이 틀어졌다.
//     이제 인사급여 J열(직급)·K열(권한)만 보고 판정한다 — 어긋날 자리가 아예 없어진다.
//     직원부가정보 시트는 슬랙ID 용으로만 남는다(인사급여에 없는 값이라).
//     · 직급코드: J열 직급 → 원장/국장/팀장 만 결재 단계로 의미가 있고 나머지는 전부 팀원
//     · 행정담당자: K열 권한이 '관리자' 또는 '마스터 관리자'
//   위계순위는 여전히 기초정보 '직급체계' 표(팀원1/팀장2/국장3/원장4)에서 온다 — 이건
//   사람별 값이 아니라 단계 정의라 인사급여에 같은 개념이 없다.
// ============================================================================

// 인사급여 직급(J열) → 서비스기록 직급체계 코드.
//   인사급여 직급 목록: 원장·국장·팀장·대리·사회복지사·취업지원매니저.
//   결재 단계로 의미가 있는 건 위 셋뿐이고 나머지는 전부 팀원이다. 앞으로 인사급여에
//   새 직급이 생겨도 여기 없으면 팀원(결재 권한 없음)으로 떨어지는 게 안전한 기본값이다.
var _ERP직급_직급코드_ = { '원장': '원장', '국장': '국장', '팀장': '팀장' };
function _rankCodeFromErp_(직급) {
  return _ERP직급_직급코드_[String(직급 == null ? '' : 직급).trim()] || '팀원';
}

// 인사급여 권한(K열) → 서비스기록 행정담당자 여부(전체 회원 열람 + 설정 메뉴).
//   인사급여 권한 값: 일반 / 열람자 / 회계 / 관리자 / 마스터 관리자, 전환 뒤 일반 / 행정담당자 / 회계담당자 / 관리자 / 마스터 관리자. 행정담당자·관리자·마스터 관리자가 해당.
//   시트에 '마스터관리자'처럼 띄어쓰기 없이 들어가도 인식되게 공백을 지우고 비교한다.
function _isErpMaster_(권한) { return String(권한 == null ? '' : 권한).replace(/\s+/g, '') === '마스터관리자'; }
function _isErpAdmin_(권한) {
  var s = String(권한 == null ? '' : 권한).replace(/\s+/g, '');
  return s === '관리자' || s === '마스터관리자' || s === '행정담당자' || s === '행정관리자';          // 회계담당자는 서비스기록에서는 일반 직원
}
// 새 권한 체계로 전환한 뒤(조직설정 전환 표시)에는 '관리자'(권한 지정·조직 설정만 빼고 전부)도 최고관리자다 — 전환 전에는 '관리자' = 행정담당자(2026-11-30 사용자 결정)
function _erpIsTopAdmin_(권한) {
  var s = String(권한 == null ? '' : 권한).replace(/\s+/g, '');
  if (s === '마스터관리자') return true;
  if (s !== '관리자') return false;
  var org = safe_(_srOrg_);
  return !!(org && !org._error && org.switched);
}

// 직원명부 원본: ERP_SS_ID 가 있으면 인사·회계 공용판 직원명부, 없으면 이 앱 데이터 파일 안의 자체 '직원명부' 탭(self-host, 열 위치는 인사·회계와 같다).
function _erpSsId_() { return _prop_('ERP_SS_ID') || CONFIG.ERP_SS_ID || _prop_('데이터_SS_ID') || CONFIG.데이터_SS_ID; }
// 자체 직원명부를 쓰는가(ERP_SS_ID 가 비었거나 데이터 파일과 같음). 아니면 인사·회계와 연동 — 결재문서·조직설정·회원근태기록도 거기서 읽는다.
function _selfHostEmp_() {
  var e = _prop_('ERP_SS_ID', ''), d = _prop_('데이터_SS_ID', '');
  return !e || e === d;
}
function _erpLinked_() { return !_selfHostEmp_(); }

// 실행 1회당 캐시 — 이 함수가 회원 권한 필터(getMembers 등)에서 회원 수만큼(최대 수백 번)
// 불리는데, 매번 인사급여(다른 스프레드시트 파일!)를 새로 열고 있어서 그게 그대로 체감
// 속도 저하였다(2026-09-23, ISP 첫 하위메뉴만 유난히 느리다는 사용자 보고로 발견).
// Apps Script 는 요청마다 새로 실행되므로 이 변수는 자연히 요청 단위로만 유지된다.
// 2026-10-31 실행 사이에도 10분 기억(CacheService) — 서버 호출마다 신원 확인(_requireStaff_ → whoAmI)이 이 함수를 불러
//   인사급여 파일을 새로 열고 시트 3개를 읽느라 호출 하나당 0.5~1.4초가 더 들었다(진단_화면로딩시간). 직원명부는 인사급여에서
//   바뀌므로 여기서 알 수 없다 → 새 직원·퇴사 반영은 최대 10분 늦다. 이 앱에서 직원 관련 저장을 하면(51_auth.js rpc) 바로 비운다.
//   즉시 비우기: 편집기 설정_직원캐시비우기().
var _EMP_CACHE_ = null;
function _empCacheKey_() { return 'emp_v4:' + _erpSsId_(); }          // v2 = 자격증, v3 = 마스터 관리자 여부(2026-11-28), v4 = 새 권한 이름·전환 표시(2026-11-30)
function _empCacheClear_() { _EMP_CACHE_ = null; try { CacheService.getScriptCache().remove(_empCacheKey_()); } catch (e) {} }
function 설정_직원캐시비우기() { _ownerOnly_(arguments[0]); _empCacheClear_(); _srOrgCacheClear_(); Logger.log('직원 명단 기억을 비웠습니다. 다음 호출부터 직원명부를 새로 읽습니다.'); }
function _getEmployees_() {
  if (_EMP_CACHE_) return _EMP_CACHE_;
  try { var hit = CacheService.getScriptCache().get(_empCacheKey_()); if (hit) return _EMP_CACHE_ = JSON.parse(hit); } catch (e) {}
  var erp = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('직원명부');
  if (!erp) throw new Error('직원명부 시트 없음. 자체 명부를 쓰는 기관은 편집기에서 설정_시트생성() 을 실행하세요.');
  var d = erp.getDataRange().getValues();

  var addMap = {}, gradeMap = {};
  // 직원부가정보는 이제 슬랙ID 만 쓴다(직급코드·행정담당자여부 열은 더 이상 읽지 않음 — 위 주석 참고).
  try { _rows_(_sheet_('기초정보_SS_ID', '직원부가정보')).forEach(function (r) { addMap[String(r['직원ID'])] = r; }); } catch (e) {}
  try { _rows_(_sheet_('기초정보_SS_ID', '직급체계')).forEach(function (r) { gradeMap[String(r['직급코드'])] = r; }); } catch (e) {}

  var out = [];
  for (var i = 1; i < d.length; i++) {
    var id = d[i][0] ? String(d[i][0]).trim() : '';
    if (!id) continue;
    if (String(d[i][23] || '').toUpperCase() === 'N') continue; // X: 재직중 = N → 제외
    var add = addMap[id] || {};
    var 직급코드 = _rankCodeFromErp_(d[i][9]);
    var g = gradeMap[직급코드] || {};
    out.push({
      직원ID: id,
      이름: d[i][1],
      팀: d[i][8] || '',
      직급: d[i][9] || '',
      자격증: String(d[i][16] || '').trim(),          // Q열(주치의연락 편지 서명 줄의 자격 표기용)
      이메일: (d[i][11] || '').toString().trim(),
      직급코드: 직급코드,
      위계순위: g['위계순위'] !== undefined && g['위계순위'] !== '' ? Number(g['위계순위']) : null,
      행정담당자: _isErpAdmin_(d[i][10]),
      마스터: _erpIsTopAdmin_(d[i][10]),          // 서비스기록 최고관리자(50_perm.js isSuperAdmin)
      슬랙ID: _slackOn_() ? (add['슬랙ID'] || '') : ''
    });
  }
  _EMP_CACHE_ = out;
  try { var js = JSON.stringify(out); if (js.length < 90000) CacheService.getScriptCache().put(_empCacheKey_(), js, 600); } catch (e) {}
  return out;
}

function _getEmployeeById_(empId) {
  var t = String(empId);
  return _getEmployees_().filter(function (e) { return e.직원ID === t; })[0] || null;
}

// 클라이언트 공개용 — 직원으로 로그인한 사람만. 서버 내부에서는 _getEmployees_ /
// _getEmployeeById_ 를 쓴다(신원 판정 자체가 직원명부를 읽어야 해서, 여기에 가드를
// 걸면 로그인 경로가 자기 자신을 호출하게 된다).
function getEmployees() { _requireStaff_(); return _getEmployees_(); }
function getEmployeeById(empId) { _requireStaff_(); return _getEmployeeById_(empId); }

// 로그인 계정 → 직원 (이메일 교차확인). CONFIG.DEV_LOGIN_AS 있으면 그 직원으로 강제(새 방식(actAs)이 있으니 DEV_LOGIN_AS 는 비워 두기 권장).
//   직원명부에 없는 최고관리자(데이터 계정)는 대시보드 '관리자 보기'에서 고른 직원으로 일한다 → { actAs: true }. 끄기: 스크립트 속성 ACTAS_OFF='1'.
function whoAmI() {
  var email = '';
  try { email = Session.getActiveUser().getEmail() || ''; } catch (e) {}
  var emp = null;
  if (CONFIG.DEV_LOGIN_AS && isSuperAdmin()) {   // "이 직원으로 보기"는 최고관리자에게만 — 속성이 남아 있어도 남이 그 직원으로 통과하지 못하게(2026-12-06)
    emp = safe_(function () { return _getEmployeeById_(CONFIG.DEV_LOGIN_AS); });
    if (emp && !emp._error) return { email: email, employee: emp, dev: true };
  }
  if (email) {
    try {
      emp = _getEmployees_().filter(function (e) {
        return e.이메일 && e.이메일.toLowerCase() === email.toLowerCase();
      })[0] || null;
    } catch (e) {}
  }
  if (_IN_WEB_ && !emp && email && _prop_('ACTAS_OFF', '') !== '1' && isSuperAdmin()) {          // 직원명부 조회 다음 — 명부에 있는 최고관리자(본인 직원 계정)는 이 길을 타지 않는다
    var aid = _actAsGet_(), ae = aid ? safe_(function () { return _getEmployeeById_(aid); }) : null;
    if (ae && !ae._error) return { email: email, employee: ae, actAs: true };
  }
  return { email: email, employee: emp };
}
// 최고관리자가 고른 '관리자 보기' 직원 — 계정 이메일마다 따로 기억(스크립트가 배포자 권한으로 돌아 사용자 속성은 모두 같은 곳이라 이메일을 열쇠에 넣는다)
function _actAsKey_() { var e = ''; try { e = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (x) {} return e ? 'SR_ACTAS:' + e : ''; }
function _actAsGet_() { var k = _actAsKey_(); return k ? String(PropertiesService.getScriptProperties().getProperty(k) || '') : ''; }
function setActAs(empId) {
  _requireSuperAdmin_();
  var k = _actAsKey_(); if (!k) return { success: false };
  empId = String(empId || '').trim();
  if (empId && !_getEmployeeById_(empId)) return { success: false, message: '없는 직원입니다.' };
  var p = PropertiesService.getScriptProperties(); empId ? p.setProperty(k, empId) : p.deleteProperty(k);
  return { success: true };
}
// 대리 중(whoAmI().actAs)이면 슬랙·봇·메일 알림을 보내지 않는다 — 한 실행에서 한 번만 계산.
var _ACTAS_MUTE_ = null;
function _actAsMute_() { if (_ACTAS_MUTE_ === null) _ACTAS_MUTE_ = !!(safe_(whoAmI) || {}).actAs; return _ACTAS_MUTE_; }

// 팀별 팀장(위계순위상 '팀장' 직급) — 결재 엔진에서 사용 예정
function getTeamLeads_() {
  var leadRank = null;
  try {
    _rows_(_sheet_('기초정보_SS_ID', '직급체계')).forEach(function (r) {
      if (String(r['직급명']).indexOf('팀장') !== -1) leadRank = Number(r['위계순위']);
    });
  } catch (e) {}
  var map = {};
  if (leadRank != null) {
    _getEmployees_().forEach(function (e) {
      if (e.위계순위 === leadRank && e.팀) map[e.팀] = e;
    });
  }
  return map;
}

// ============================================================================
// self-host 직원 등록 — 인사급여 미연동 기관용 (ERP_SS_ID 가 비었거나 데이터 파일과 같음)
//   직원명부 탭을 앱 화면에서 직접 편집. 인사급여 연동된 기관은 인사급여에서 등록.
// ============================================================================
function getEmployeesForEdit() {
  _requireSuperAdmin_();
  if (!_selfHostEmp_()) return { selfHost: false, rows: [] };
  var sh = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('직원명부');
  if (!sh) return { selfHost: true, noSheet: true, rows: [] };
  var d = sh.getDataRange().getValues();
  var rows = [];
  for (var i = 1; i < d.length; i++) {
    if (!d[i][0] && !d[i][1]) continue;
    rows.push({
      직원ID: String(d[i][0] || '').trim(), 이름: d[i][1] || '', 연락처: d[i][2] || '',
      팀이름: d[i][8] || '', 직급: d[i][9] || '', 권한: d[i][10] || '',
      이메일: (d[i][11] || '').toString().trim(),
      재직중: String(d[i][23] || '').toUpperCase() !== 'N'
    });
  }
  return { selfHost: true, rows: rows };
}

function saveEmployeeSelfHost(data) {
  _requireSuperAdmin_();
  if (!_selfHostEmp_()) return { success: false, message: '이 앱은 인사급여와 연동되어 있어, 직원은 인사급여 시스템에서 등록합니다.' };
  data = data || {};
  if (!data.이름 || !String(data.이름).trim()) return { success: false, message: '이름을 입력하세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('직원명부');
    if (!sh) return { success: false, message: '직원명부 시트가 없습니다. 편집기에서 설정_시트생성() 을 먼저 실행하세요.' };
    var d = sh.getDataRange().getValues();
    var id = String(data.직원ID || '').trim(), rowIdx = -1;
    if (id) for (var i = 1; i < d.length; i++) { if (String(d[i][0]).trim() === id) { rowIdx = i; break; } }
    if (rowIdx === -1 && !id) {
      var mx = 0;
      for (var j = 1; j < d.length; j++) {
        var m = String(d[j][0] || '').match(/^EMP0*(\d+)$/i);
        if (m) mx = Math.max(mx, parseInt(m[1], 10));
      }
      id = 'EMP' + ('00' + (mx + 1)).slice(-2);
    }
    var vals = { 0: id, 1: String(data.이름).trim(), 2: data.연락처 || '', 8: data.팀이름 || '',
      9: data.직급 || '', 10: data.권한 || '', 11: String(data.이메일 || '').trim(),
      23: (data.재직중 === false ? 'N' : 'Y') };
    if (rowIdx === -1) {
      var width = Math.max(24, sh.getLastColumn());
      var newRow = []; for (var w = 0; w < width; w++) newRow.push(vals[w] !== undefined ? vals[w] : '');
      sh.appendRow(newRow);
    } else {
      Object.keys(vals).forEach(function (k) { sh.getRange(rowIdx + 1, Number(k) + 1).setValue(vals[k]); });
    }
    return { success: true, 직원ID: id };
  } finally { lock.releaseLock(); }
}
