// ============================================================================
// 조회 권한 (§2.5)
//   · 그룹형(소그룹·회의): 전 직원 조회
//   · 개별형(ISP·개별지원 일지·약물이력·회원변동이력): **현재는 재직 직원 전원**(2026-09-23 사용자 결정, 아래 canViewIndividual).
//     원래 설계는 담당자 + 팀장 + 국장 + 원장 이고 그 로직은 canViewIndividual 아래 죽은 코드로 남아 있다.
//       - 담당자 = 회원기초정보.담당자 (변경 시 과거 일지 자동 승계 — 저장값 아니라 조회로 판정하므로)
//       - 팀장  = 직원부가정보/직급체계로 '팀장' 위계인 사람 중 담당자와 같은 팀
//   · 행정담당자 = 인사급여 직원명부 K열 권한이 '관리자' 또는 '마스터 관리자' (2026-09-23 변경,
//     예전엔 직원부가정보.행정담당자여부 = Y). 담당자가 아니어도 전 회원의 개별형 기록을
//     열람하고 회원정보를 수정할 수 있다. ※ 설정(관리) 메뉴는 이 권한이 아니라
//     최고관리자(SUPER_ADMIN_EMAILS)로 막혀 있다 — 예전 주석이 틀려서 바로잡음.
// ============================================================================

function isAdmin(empId) {
  var e = _getEmployeeById_(empId);
  return !!(e && e.행정담당자);
}

// ── 최고관리자 (super-admin) ──────────────────────────────────────────────
//   로그인 이메일로 판정. 둘 중 하나면 최고관리자(2026-11-28 사용자 결정 — 관리자는 인사급여 한 곳에서 지정):
//     ① 인사급여 직원명부(재직)의 권한(K열)이 '마스터 관리자'이고 이메일(L열)이 로그인 계정과 같음 — 바꾸면 최대 10분 뒤 반영
//     ② SUPER_ADMIN_EMAILS 스크립트 속성(콤마로 여러 개, 기본 = 없음) — 예전 명단·편집기 비상 계정
function _superAdminEmails_() {
  var raw = _prop_('SUPER_ADMIN_EMAILS', '');
  return String(raw).split(/[,\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(String);
}
// 구글이 이메일을 알려주지 않는 환경에서는 확인번호로 로그인한 세션(51_auth)의
// 직원명부 이메일로 판정한다. 명단(SUPER_ADMIN_EMAILS)은 어느 경로든 동일하게 적용.
function isSuperAdmin() {
  var email = '';
  try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  if (!email && _SESSION_EMP_) {
    var se = safe_(function () { return _getEmployeeById_(_SESSION_EMP_); });
    if (se && !se._error) email = String(se.이메일 || '').toLowerCase();
  }
  if (!email) return false;
  if (_superAdminEmails_().indexOf(email) !== -1) return true;
  var emps = safe_(_getEmployees_);          // 직원명부를 못 읽으면 속성 명단만 통한다
  return Array.isArray(emps) && emps.some(function (e) { return e.마스터 === true && String(e.이메일 || '').toLowerCase() === email; });
}
function _requireSuperAdmin_() {
  if (!isSuperAdmin()) throw new Error('이 작업은 최고관리자(인사급여의 마스터 관리자)만 할 수 있습니다.');
}
// 첫 설치 관리자 지정(2026-12-23) — 새로 설치하면 관리자 명단·직원명부가 아직 없어 첫 설정 함수를 아무도 못 돌렸다.
//   설정_스프레드시트생성·설정_ID수동에서만 부른다. 속성 4개가 모두 비었고, 실행한 계정이 스크립트를 실제로 돌리는 계정
//   (편집기 실행자, 웹앱이면 배포자 본인)일 때 한 번만 그 계정을 관리자로 적는다. 웹 방문자는 effective user 가 배포자라 통과 못 한다.
var _BOOT_KEYS_ = ['SUPER_ADMIN_EMAILS', '데이터_SS_ID', 'ERP_SS_ID', 'BOOTSTRAP_DONE'];
function _bootstrapOk_(props, active, effective) {
  return !!active && active === effective && _BOOT_KEYS_.every(function (k) { return !props.getProperty(k); });
}
function _bootstrapAdmin_() {
  if (isSuperAdmin()) return;
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { throw new Error('다른 작업이 실행 중입니다. 잠시 뒤 다시 실행해 주세요.'); }
  try {
    var a = '', f = '';
    try { a = String(Session.getActiveUser().getEmail() || '').toLowerCase(); f = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
    var p = PropertiesService.getScriptProperties();
    if (_bootstrapOk_(p, a, f)) {
      p.setProperties({ SUPER_ADMIN_EMAILS: a, BOOTSTRAP_DONE: '1' });
      console.log('bootstrap admin set');          // 이메일은 남기지 않는다
      return;
    }
  } finally { lock.releaseLock(); }
  _requireSuperAdmin_();
}

// 편집기·트리거 전용 문(2026-11-28 권한 점검) — Apps Script 는 이름이 밑줄로 끝나지 않는 전역 함수를 화면(브라우저 콘솔)에서 누구나 부를 수 있다.
//   점검·설정·이전·자동 실행 함수는 첫 줄에서 _ownerOnly_(arguments[0]) 를 부른다: 관리자(데이터 계정)가 편집기에서 실행했거나,
//   이 프로젝트에 설치된 시간 트리거가 부른 것만 통과한다. 한 번 통과한 실행 안에서 이어 부르는 함수는 그대로 지나간다.
var _OWNER_OK_ = false;
function _ownerOnly_(e) {
  if (_OWNER_OK_) return;
  var uid = e && typeof e === 'object' && e.triggerUid ? String(e.triggerUid) : '';
  if (uid && ScriptApp.getProjectTriggers().some(function (t) { return String(t.getUniqueId()) === uid; })) { _OWNER_OK_ = true; return; }
  _requireSuperAdmin_();
  _OWNER_OK_ = true;
}

// 일지 작성자 확정 — 클라이언트가 보낸 작성자직원ID 는 믿지 않는다.
//   예전엔 그 값을 그대로 써서, 로그인한 누구든 남의 직원ID(예: 원장)를 실어 보내 그 사람 이름으로
//   일지를 만들고 결재선까지 바꿀 수 있었다(원장 이름이면 결재 없이 바로 완료). 이제는 로그인한 직원 본인이 작성자이고,
//   최고관리자만 다른 직원을 지정할 수 있다. g = _requireStaff_() 의 반환값.
function _authorIdFor_(g, data) {
  // 최고관리자는 _requireStaff_ 가 employee 를 비워 주므로, 그 계정이 직원명부에도 있으면 그 직원 본인으로 본다.
  var me = (g && g.employee) ? String(g.employee.직원ID) : String((safe_(whoAmI).employee || {}).직원ID || '');
  var asked = data && data.작성자직원ID ? String(data.작성자직원ID) : '';
  if (asked && asked !== me) {
    if (g && g.superAdmin) return asked;
    throw new Error('다른 직원의 이름으로는 일지를 작성할 수 없습니다.');
  }
  return me || asked;
}

// 이미 있는 문서를 고칠 수 있나 — 쓴 사람 본인과 최고관리자만(2026-12-05 사용자 결정, 화면 수정 단추와 같은 기준을 서버에서도). 고칠 수 있으면 ''.
//   작성자 칸이 빈 옛 줄은 최고관리자만(처음 저장한 사람이 작성자가 되는 길을 막는다). 결재 끝난 문서 수정·2026 서명 유지 규칙은 그대로.
function _editDenied_(g, row) {
  if (g && g.superAdmin) return '';
  if (!row) return '고칠 문서를 찾을 수 없습니다. 목록을 새로 고친 뒤 다시 열어 주세요.';
  var me = g && g.employee ? String(g.employee.직원ID || '').trim() : '';
  var author = String(row['작성자'] == null ? '' : row['작성자']).trim();
  if (me && author === me) return '';
  if (!author) return '작성자가 기록되지 않은 예전 문서라 최고관리자만 고칠 수 있습니다.';
  return (String(row['작성자명'] || '').trim() || '다른 직원') + ' 님이 쓴 문서라 고칠 수 없습니다. 쓴 사람이나 최고관리자에게 고쳐 달라고 요청해 주세요.';
}

// 최고관리자 명단 관리 — 관리 → 앱 설정 화면에서. 편집기 접근 불필요.
function getSuperAdmins() { _requireSuperAdmin_(); return _superAdminEmails_(); }
function addSuperAdmin(email) {
  _requireSuperAdmin_();
  var p = PropertiesService.getScriptProperties();
  var cur = _superAdminEmails_();
  var e = String(email || '').trim().toLowerCase();
  if (e && cur.indexOf(e) === -1) cur.push(e);
  p.setProperty('SUPER_ADMIN_EMAILS', cur.join(','));
  return { success: true, admins: cur };
}
function removeSuperAdmin(email) {
  _requireSuperAdmin_();
  var p = PropertiesService.getScriptProperties();
  var e = String(email || '').trim().toLowerCase();
  var cur = _superAdminEmails_().filter(function (x) { return x !== e; });
  if (!cur.length) throw new Error('마지막 관리자는 제거할 수 없습니다.');
  p.setProperty('SUPER_ADMIN_EMAILS', cur.join(','));
  return { success: true, admins: cur };
}

// 회원 담당자 직원ID — 실행 1회당 회원기초정보 전체를 한 번만 읽어 맵으로 캐시한다.
//   getMembers() 의 권한 필터가 회원 수만큼(최대 수백 번) 이 함수를 부르는데, 매번 시트
//   전체(수백 행)를 다시 읽고 있었다 — ISP 등 첫 진입이 유난히 느렸던 원인 중 하나.
var _MEMBER_OWNER_CACHE_ = null;
function memberOwner(회원ID) {
  if (!_MEMBER_OWNER_CACHE_) {
    _MEMBER_OWNER_CACHE_ = {};
    _rows_(_sheet_('기초정보_SS_ID', '회원기초정보')).forEach(function (r) {
      if (r['회원ID']) _MEMBER_OWNER_CACHE_[String(r['회원ID'])] = String(r['담당자'] || '');
    });
  }
  var v = _MEMBER_OWNER_CACHE_[String(회원ID)];
  return v === undefined ? '' : v;
}

// 개별형 일지 1건을 이 직원이 볼 수 있나. journal = { 회원ID }
//   2026-09-23 사용자 요청으로 담당자·팀장·국장·원장 제한을 없애고 전 직원 개방(회원 관리
//   개방과 같은 원칙 — 기관 내부 업무 공유 목적, 병원 인트라넷처럼 타 부서 정보도 볼 수
//   있는 것과 비슷한 판단이라 개인정보 문제로 보지 않는다고 확인받음). 초기면담·재사정·
//   위기개입 등 진단명·자살위험도·복용약물 같은 민감한 임상 기록까지 전 직원이 볼 수 있게
//   된다는 점 설명하고 진행. 되돌릴 땐 아래 이른 return 한 줄만 지우면 원래 로직(담당자·
//   팀장·국장·원장만) 그대로 복구된다 — 이 함수 하나가 개별형 조회 권한의 단일 지점이라
//   (getMemberDetail/개별지원·ISP·단기사업 목록·단건조회 전부 이걸 거친다) 여기만 고치면 됨.
function canViewIndividual(empId, 회원ID) {
  return !!_getEmployeeById_(empId);

  // 예전 로직(담당자·팀장·국장·원장만) — 되돌릴 때 위 return 을 지우면 이게 다시 쓰인다.
  var me = _getEmployeeById_(empId);
  if (!me) return false;
  if (me.행정담당자) return true;
  var rankName = (me.직급코드 || '').toString();
  // 국장·원장은 전체 열람
  var ranks = getRankSystem();
  var myRank = 0, leadRank = 0, gukRank = 0;
  ranks.forEach(function (r) {
    if (r.직급코드 === me.직급코드) myRank = r.위계순위;
    if (String(r.직급명).indexOf('팀장') !== -1) leadRank = r.위계순위;
    if (String(r.직급명).indexOf('국장') !== -1) gukRank = r.위계순위;
  });
  if (gukRank && myRank >= gukRank) return true;           // 국장 이상

  var owner = memberOwner(회원ID);
  if (owner && owner === String(empId)) return true;       // 담당자 본인

  if (leadRank && myRank >= leadRank) {                    // 팀장: 담당자와 같은 팀
    var ownerEmp = owner ? _getEmployeeById_(owner) : null;
    if (ownerEmp && ownerEmp.팀 && ownerEmp.팀 === me.팀) return true;
  }
  return false;
}

// 그룹형은 전 직원
function canViewGroup(empId) { return !!_getEmployeeById_(empId); }

// 일지종류코드로 유형(개별/그룹) 판정 후 권한
function canView(empId, journalCode, 회원ID) {
  var def = getJournalDef(journalCode);
  var 유형 = def ? String(def['유형']) : '개별';
  if (유형 === '그룹') return canViewGroup(empId);
  return canViewIndividual(empId, 회원ID);
}

// 개별형 목록을 이 직원이 볼 수 있는 것만 필터. rows 는 각 항목에 회원ID 필드가 있어야 함
function filterViewableIndividual(empId, rows) {
  var me = _getEmployeeById_(empId);
  if (me && me.행정담당자) return rows;
  var cache = {};
  return (rows || []).filter(function (r) {
    var id = String(r['회원ID'] || r.회원ID || '');
    if (!(id in cache)) cache[id] = canViewIndividual(empId, id);
    return cache[id];
  });
}

// ── 일지 열람 상태 규칙 (2026-10-31, 사용자 결정) ─────────────────────────────────────────────
//   · 임시저장은 쓴 사람 본인만 본다(관리자는 예외 — getListDrafts).
//   · 팀장·국장·원장은 **다른 직원이 쓴 일지 중 완료된 것만** 본다. 작성 중·결재 진행 중·반려·상신 취소 문서는 안 보인다.
//     단, 그 문서의 작성자이거나 결재선에 들어 있으면(결재해야 하므로) 상태와 상관없이 본다.
//   · 최고관리자·행정담당자와 일반 직원은 예전 그대로(다 본다). — 일반 직원 범위는 아직 사용자 확인 전이라 건드리지 않았다.
//   적용 대상: ISP·개별지원·소그룹세션·회의록의 목록과 상세, 회원 상세의 일지 목록·최신 초기면담/재사정.
var _LEADUP_CACHE_ = {};
function _isLeadUp_(emp) {                                   // 팀장 이상(직급명에 '팀장'이 든 직급의 위계순위 이상) — 이전 권한 로직과 같은 기준
  if (!emp) return false;
  var k = String(emp.직원ID);
  if (k in _LEADUP_CACHE_) return _LEADUP_CACHE_[k];
  var nr = _srRoleFor_(Object.assign({}, emp, { 행정담당자: false }));          // 조직설정 기준: 팀장·결재선에 있는 사람(없으면 옛 직급 규칙, 읽기 실패면 제한 쪽으로)
  if (nr) return (_LEADUP_CACHE_[k] = nr._error ? true : (nr.level === 'lead' || nr.level === 'dir'));
  var leadRank = 0, myRank = 0;
  (safe_(getRankSystem) || []).forEach(function (r) {
    if (String(r.직급명).indexOf('팀장') !== -1) leadRank = r.위계순위;
    if (r.직급코드 === emp.직급코드) myRank = r.위계순위;
  });
  return (_LEADUP_CACHE_[k] = !!(leadRank && myRank >= leadRank));
}
function _docInProgress_(status) { var s = String(status || '').trim(); return !/완료$/.test(s) && /^(작성|결재대기|진행|반려|회수|임시)/.test(s); }
// g = _requireStaff_() 결과, row = 일지 행(작성자·결재상태·결재JSON 칸). 이 사람이 이 문서를 볼 수 있나
function docVisible_(g, row) {
  if (!g || g.superAdmin) return true;
  var emp = g.employee;
  if (!emp) return false;
  if (emp.행정담당자 || !_isLeadUp_(emp)) return true;
  var me = String(emp.직원ID);
  if (String(row['작성자'] || '') === me || _canViewViaApproval_(me, row['결재JSON'])) return true;
  return !_docInProgress_(row['결재상태']);
}
function filterVisibleDocs_(g, rows) { return (rows || []).filter(function (r) { return docVisible_(g, r); }); }
var _DOC_HIDDEN_MSG_ = '이 문서는 아직 작성·결재가 끝나지 않았습니다. (팀장·결재선에 있는 직원은 작성자이거나 결재선에 있을 때가 아니면 완료된 문서만 볼 수 있습니다)';

// 회원·일지 등 민감정보 열람 최소 조건 — 로그인 계정이 직원명부에 매칭되거나 최고관리자.
// 매칭 안 된 계정(로그인 안 함 포함)은 아무 것도 못 봄 — client가 보낸 값은 신뢰하지 않고
// 서버가 세션에서 직접 판정한다.
// 신원 확인 경로는 둘이다. 구글이 이메일을 알려주면 그걸 쓰고, 안 알려주면
// 확인번호로 로그인한 세션(51_auth)을 쓴다. 어느 쪽이든 확정되는 것은 "직원ID" 하나뿐이고,
// 그 뒤 열람 범위 판정(canViewIndividual)은 완전히 동일하게 흘러간다.
var _SYSTEM_RUN_ = false;          // 새벽 일괄 작업이 _ownerOnly_ 를 지난 뒤에만 켠다(화면에서는 켤 수 없다 — 실행마다 false 로 시작)
function _requireStaff_() {
  _tm_('~');
  try { return _requireStaffCore_(); } finally { _tm_('신원확인'); }
}
function _requireStaffCore_() {
  if (_SYSTEM_RUN_ || isSuperAdmin()) return { superAdmin: true, employee: null };

  if (_SESSION_EMP_) {
    var se = safe_(function () { return _getEmployeeById_(_SESSION_EMP_); });
    if (se && !se._error && se.직원ID) return { superAdmin: false, employee: se };
  }

  var w = safe_(whoAmI);
  if (!w || w._error || !w.employee) {
    var em = (w && w.email) ? String(w.email) : '';
    throw new Error(em
      ? '이 계정(' + em + ')이 직원명부에 없습니다. 관리자에게 직원 등록을 요청하세요.'
      : '로그인이 필요합니다. 직원 본인확인 후 이용하세요.');
  }
  return { superAdmin: false, employee: w.employee };
}

// 특정 회원의 개인 데이터 열람 — 재직 직원이면 통과(canViewIndividual 이 전 직원 개방, 위 설명).
function _requireMemberAccess_(회원ID) {
  var g = _requireStaff_();
  if (g.superAdmin) return g;
  if (!canViewIndividual(g.employee.직원ID, 회원ID)) {
    throw new Error('이 회원의 정보를 열람할 권한이 없습니다. (담당자·담당 팀 책임자·상위 결재자만 열람 가능)');
  }
  return g;
}
// 특정 문서(개별지원/ISP 등)의 결재선에 실제로 들어 있는 사람은, 담당·팀이 달라도
// 결재를 위해 그 문서를 볼 수 있어야 한다(작성자 팀 기준으로 결재선이 만들어지기 때문에
// 담당자 소속 팀과 어긋날 수 있음). 그 경우의 예외 허용.
function _canViewViaApproval_(empId, approvalJson) {
  try {
    var j = approvalJson ? (typeof approvalJson === 'string' ? JSON.parse(approvalJson) : approvalJson) : null;
    if (!j || !j.line) return false;
    for (var i = 0; i < j.line.length; i++) { if (String(j.line[i].empId) === String(empId)) return true; }
    return false;
  } catch (e) { return false; }
}
// 회원ID 가 행에 담겨 있는 개별 문서(getIndividual/getISP)용 — 담당자/팀장/국장/원장 이거나
// 그 문서 결재선에 있는 사람만 통과.
function _requireDocAccess_(회원ID, 결재JSON) {
  var g = _requireStaff_();
  if (g.superAdmin) return g;
  var ok = canViewIndividual(g.employee.직원ID, 회원ID) || _canViewViaApproval_(g.employee.직원ID, 결재JSON);
  if (!ok) throw new Error('이 기록을 열람할 권한이 없습니다. (담당자·담당 팀 책임자·상위 결재자 또는 결재선에 있는 사람만)');
  return g;
}
