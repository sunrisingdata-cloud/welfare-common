// =========================================================================
// 전국 사회복지시설 통합 호봉산정 시스템 (1-indexed & 4급 자동 승급 반영)
// =========================================================================

// =========================================================================
// 관리자 권한 (2026-09-11 추가)
//   이 앱은 인사·급여 담당자용 관리 도구라 로그인 계정이 등록된 관리자인지만 판정한다.
//   스크립트 편집 권한과는 무관 — 편집자가 아니어도 관리자 명단에만 있으면 정상 이용,
//   편집자라도 명단에 없으면 데이터 접근은 안 됨(코드는 볼 수 있음).
//   ** 최초 도입 시 자동 등록이 없음 — 배포 전에 편집기에서 bootstrapAdmin() 을
//   한 번 실행해 지금 로그인한 계정을 관리자로 등록해야 함(라이브 운영 중인 시스템이라
//   "빈 사본" 개념이 없어 안전한 자동 최초등록을 만들 수 없음). **
// =========================================================================
// 실행 1회 안에서는 결과가 바뀌지 않으므로 기억해 둔다. 가드가 직원 수만큼 반복되는
// 함수(av_itemGranted·bal_usedHours 등)에도 걸려 있어서, 매번 스크립트 속성을 읽으면
// 호출 수백 건에서 눈에 띄게 느려진다. 전역은 실행마다 초기화되므로 캐시가 남지 않는다.
function _inSuperList_() {
  var email = '';
  try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  var raw = email ? PropertiesService.getScriptProperties().getProperty('SUPER_ADMIN_EMAILS') : '';
  return !!(email && raw && raw.split(/[,\s]+/).map(function (s) { return s.trim().toLowerCase(); }).indexOf(email) !== -1);
}
// 급여·회계 화면 — 마스터 관리자·관리자·회계담당자(와 편집기 명단 계정)
var _isAdminCache_ = null;
function isAdmin_() {
  if (_isAdminCache_ !== null) return _isAdminCache_;
  _isAdminCache_ = _inSuperList_() || ['master', 'manager', 'accounting'].indexOf(_rosterRole_()) !== -1;
  return _isAdminCache_;
}
// 권한 지정·조직 설정 — 마스터 관리자만
function isMaster_() { return _inSuperList_() || _rosterRole_() === 'master'; }
// 인사·근태·휴가를 고치는 권한 — 마스터 관리자·관리자·회계담당자·행정담당자(2026-11-30 사용자 결정: 회계담당자도 고칠 수 있다)
function isHrWriter_() { return _inSuperList_() || ['master', 'manager', 'accounting', 'staff'].indexOf(_rosterRole_()) !== -1; }

// ── 권한 체계 (2026-11-30 사용자 결정) ──────────────────────────────────────
//   새 이름: 마스터 관리자(전부) / 관리자(권한 지정·조직 설정만 빼고 전부) / 회계담당자(급여·예산·시군구 보고·급여 설정) / 행정담당자(직원·근태·휴가, 급여 못 봄) / 일반.
//   '관리자'는 예전에 행정담당자였다 — 조직설정 시트의 전환 표시(체계·권한체계·2)를 켜기 전에는 예전 뜻(행정)으로 읽는다.
//   예전 '회계'는 전환 전까지 그대로 전부. 서비스기록·결재 봇 등이 새 이름을 알아듣기 전에는 전환 표시를 켜지 말 것.
var _roleSwitchedCache_ = null;
function _roleSwitched_() {
  if (_roleSwitchedCache_ !== null) return _roleSwitchedCache_;
  var on = false;
  try {
    var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('조직설정');
    if (sh && sh.getLastRow() > 1) on = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().some(function (r) { return String(r[0]).trim() === '체계' && String(r[1]).trim() === '권한체계' && String(r[2]).trim() === '2'; });
  } catch (e) {}
  return (_roleSwitchedCache_ = on);
}
// 직원명부 한 줄의 역할: 'master' · 'manager' · 'accounting' · 'staff' · ''  — 권한(K열)만 본다. 팀·직급 이름으로 정하지 않는다.
function _roleOfRow_(r, sw) {          // sw = 전환 표시를 켠 것으로 볼지(생략하면 지금 시트 값) — 전환 미리보기가 쓴다
  var auth = String(r[10] || '').replace(/\s+/g, ''), on = sw === undefined ? _roleSwitched_() : sw;
  if (auth === '마스터관리자') return 'master';
  if (auth === '회계') return on ? 'accounting' : 'master';          // 예전 '회계'는 전환 전까지 전부 권한, 전환 뒤에는 회계담당자로 읽는다(옛 값이 다시 써져도 권한이 커지지 않게)
  if (auth === '회계담당자' || auth === '회계관리자') return 'accounting';
  if (auth === '행정담당자' || auth === '행정관리자') return 'staff';
  if (auth === '관리자') return on ? 'manager' : 'staff';
  return '';
}
var _rosterRoleCache_ = null;
function _rosterRole_() {
  if (_rosterRoleCache_ !== null) return _rosterRoleCache_;
  var email = '';
  try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  if (!email) return (_rosterRoleCache_ = '');
  var cache = CacheService.getScriptCache(), key = 'role_v5:' + email;
  try { var hit = cache.get(key); if (hit !== null) return (_rosterRoleCache_ = hit === '-' ? '' : hit); } catch (e) {}
  var rank = { master: 4, manager: 3, accounting: 2, staff: 1 }, role = '';
  try {
    var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
    if (sheet && sheet.getLastRow() > 1) {
      var d = sheet.getDataRange().getValues();
      for (var i = 1; i < d.length; i++) {
        var r = d[i];
        if (String(r[11] || '').trim().toLowerCase() !== email) continue;
        var st = String(r[23] || '').trim().toUpperCase();
        if (st === 'N' || (!st && r[22])) continue;                     // 퇴사
        var cand = _roleOfRow_(r);
        if (cand && (!role || rank[cand] > rank[role])) role = cand;
      }
    }
  } catch (e) {}
  try { cache.put(key, role || '-', 120); } catch (e) {}
  return (_rosterRoleCache_ = role);
}
function isStaff_() { return _rosterRole_() === 'staff'; }
function _whoForError_() {
  var who = '';
  try { who = Session.getActiveUser().getEmail() || ''; } catch (e) {}
  return ' (확인된 로그인 계정: ' + (who || '읽을 수 없음') + ')';
}
// 급여·예산·설정 화면
function requireAdmin_() {
  if (!isAdmin_()) throw new Error('이 기능은 마스터 관리자·관리자·회계담당자만 이용할 수 있습니다. 관리자에게 문의하세요.' + _whoForError_());
}
// 인사관리·근태관리·휴가관리 자료 보기 — 위 + 행정담당자
function requireStaff_() {
  if (!isAdmin_() && !isStaff_()) throw new Error('이 시스템은 등록된 담당자만 이용할 수 있습니다. 관리자에게 문의하세요.' + _whoForError_());
}
// 인사·근태·휴가 고치기
function requireHrWrite_() {
  if (!isHrWriter_()) throw new Error('인사·근태·휴가는 마스터 관리자·관리자·회계담당자·행정담당자만 고칠 수 있습니다.' + _whoForError_());
}
function requireMaster_() {
  if (!isMaster_()) throw new Error('이 기능은 마스터 관리자만 이용할 수 있습니다.' + _whoForError_());
}
// 관리자 명단 관리처럼 마스터만 가능한 작업
function requireFullAdmin_() { requireMaster_(); }
// 편집기에서 1회만 실행 — 지금 로그인된 계정(=편집기를 연 계정)을 최초 관리자로 등록.
// 이름에 밑줄(_)을 안 붙인 이유: Apps Script는 이름이 _ 로 끝나는 함수를 "비공개"로 보고
// 편집기 상단 "실행할 함수" 드롭다운에서 숨겨버린다. 그래서 이 함수는 일부러 보통 이름으로 지음.
function bootstrapAdmin() {
  var email = (Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!email) throw new Error('로그인 계정을 확인할 수 없습니다.');
  var p = PropertiesService.getScriptProperties();
  var cur = (p.getProperty('SUPER_ADMIN_EMAILS') || '').split(/[,\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  // 이 함수는 밑줄로 끝나지 않아 웹에서도 호출된다(편집기 드롭다운에 띄우려고 일부러 그렇게 지음).
  // 관리자가 이미 있는데 아무나 자기를 끼워 넣을 수 있으면 관리자 탈취가 된다 → 최초 1회만 허용.
  if (!cur.length) throw new Error('첫 관리자는 시트 메뉴 ‘인사·회계 › 처음 설정(설치)’으로 등록합니다(공용판 — 웹에서 먼저 부른 사람이 관리자가 되는 것을 막음).');
  if (!isMaster_()) {
    throw new Error('이미 관리자가 등록되어 있습니다. 추가는 기존 관리자가 addAdmin(\'이메일\') 로 하세요.');
  }
  if (cur.indexOf(email) === -1) cur.push(email);
  p.setProperty('SUPER_ADMIN_EMAILS', cur.join(','));
  Logger.log('관리자 등록됨: ' + cur.join(', '));
  return cur;
}
function addAdmin(email) {
  requireFullAdmin_();
  var p = PropertiesService.getScriptProperties();
  var cur = (p.getProperty('SUPER_ADMIN_EMAILS') || '').split(/[,\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  var e = String(email || '').trim().toLowerCase();
  if (e && cur.indexOf(e) === -1) cur.push(e);
  p.setProperty('SUPER_ADMIN_EMAILS', cur.join(','));
  return { success: true, admins: cur };
}
function removeAdmin(email) {
  requireFullAdmin_();
  var p = PropertiesService.getScriptProperties();
  var e = String(email || '').trim().toLowerCase();
  var cur = (p.getProperty('SUPER_ADMIN_EMAILS') || '').split(/[,\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  cur = cur.filter(function (x) { return x !== e; });
  if (!cur.length) throw new Error('마지막 관리자는 제거할 수 없습니다.');
  p.setProperty('SUPER_ADMIN_EMAILS', cur.join(','));
  return { success: true, admins: cur };
}
function getAdmins() {
  requireFullAdmin_();
  var list = (PropertiesService.getScriptProperties().getProperty('SUPER_ADMIN_EMAILS') || '').split(/[,\s]+/).filter(Boolean);
  Logger.log('현재 관리자 명단: ' + JSON.stringify(list, null, 2));  // 편집기 "실행"으로 누르면 반환값이 안 보여서 로그로도 남김
  return list;
}
function amIAdmin() { return isAdmin_(); }
// 화면용 — 메뉴를 고르는 데 쓴다. master = 권한·조직 설정, hr = 인사·근태·휴가 고치기, switched = 새 권한 이름 사용
function getMyPerms() { return { master: isMaster_(), hr: isHrWriter_(), switched: _roleSwitched_() }; }
// 화면용 — 내 역할: 'admin'(전체 권한) / 'staff'(행정담당자) / ''(접근 불가). 가드 없음 — 누구나 자기 역할만 본다.
// 'viewer' = 직원명부에 재직으로 올라 있는 그 밖의 직원(일반·열람자 포함) — 예산 메뉴(40_budget_book.js)만 본다(2026-11-13).
function getMyRole() { return isAdmin_() ? 'admin' : (isStaff_() ? 'staff' : (isBudgetViewer_() ? 'viewer' : '')); }

// ── 직원명부에서 로그인 계정의 본인 정보(2026-11-13, 예산 메뉴 권한용) ─────────────────────────────────
//   이메일(L열)이 같은 재직 직원 한 명의 이름·팀(I열)·직급(J열)·권한(K열). 계정별로 2분 기억한다.
var _rosterPersonCache_ = null;
function _rosterPerson_() {
  if (_rosterPersonCache_ !== null) return _rosterPersonCache_;
  var email = '';
  try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  if (!email) return (_rosterPersonCache_ = {});
  var cache = CacheService.getScriptCache(), key = 'person_v1:' + email;
  try { var hit = cache.get(key); if (hit !== null) return (_rosterPersonCache_ = JSON.parse(hit)); } catch (e) {}
  var out = {};
  try {
    var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
    if (sheet && sheet.getLastRow() > 1) {
      var d = sheet.getDataRange().getValues();
      for (var i = 1; i < d.length; i++) {
        var r = d[i];
        if (String(r[11] || '').trim().toLowerCase() !== email) continue;
        var st = String(r[23] || '').trim().toUpperCase();
        if (st === 'N' || (!st && r[22])) continue;                     // 퇴사
        out = { id: String(r[0] || '').trim(), name: String(r[1] || '').trim(), team: String(r[8] || '').replace(/\s+/g, ''), position: String(r[9] || '').replace(/\s+/g, ''), auth: String(r[10] || '').replace(/\s+/g, '') };
        break;
      }
    }
  } catch (e) {}
  try { cache.put(key, JSON.stringify(out), 120); } catch (e) {}
  return (_rosterPersonCache_ = out);
}
// 예산 열람 — 전 직원(직원명부에 재직으로 올라 있는 계정) + 전체 권한·행정담당자
function isBudgetViewer_() { return isAdmin_() || isStaff_() || !!_rosterPerson_().id; }
// 예산 편집 — 급여·회계 권한(마스터 관리자·관리자·회계담당자, 편집기 비상 계정). 직급·팀 이름은 보지 않는다(2026-11-30).
function isBudgetEditor_() { return isAdmin_(); }
function requireBudgetViewer_() { if (!isBudgetViewer_()) throw new Error('예산서는 재직 중인 직원만 볼 수 있습니다.' + _whoForError_()); }
function requireBudgetEditor_() { if (!isBudgetEditor_()) throw new Error('예산 편집은 마스터 관리자·관리자·회계담당자만 할 수 있습니다.' + _whoForError_()); }
// 편집기 진단 — 지금 예산을 편집할 수 있는 직원 목록(직원ID·권한만, 이름은 적지 않음)을 로그로.
function 진단_예산편집권한() {
  requireAdmin_();          // 편집기(전체 권한 계정)에서만 — 밑줄 없는 함수는 화면 밖에서도 부를 수 있다(2026-11-28)
  var sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부'), d = sheet.getDataRange().getValues(), out = [];
  for (var i = 1; i < d.length; i++) {
    var r = d[i], st = String(r[23] || '').trim().toUpperCase();
    if (!String(r[0] || '').trim() || st === 'N' || (!st && r[22])) continue;
    var role = _roleOfRow_(r);
    if (role && role !== 'staff') out.push(String(r[0]).trim() + ' (권한 ' + String(r[10]).trim() + ')');
  }
  Logger.log('예산 편집 가능 직원 ' + out.length + '명: ' + out.join(', '));
  return out;
}

// 편집기 진단용(2026-11-04) — 지금 편집기에 로그인한 계정이 관리자·회계로 인식되는지와 관리자 명단을 로그로 보여 준다.
//   웹앱에서 막힐 때 "앱이 보는 계정"과 명단을 대조하려고 만듦. 이름에 밑줄을 안 붙여 실행 드롭다운에 보인다.
function 진단_내권한확인() {
  var email = '';
  try { email = Session.getActiveUser().getEmail() || ''; } catch (e) {}
  var list = (PropertiesService.getScriptProperties().getProperty('SUPER_ADMIN_EMAILS') || '').split(/[,\s]+/).filter(Boolean);
  Logger.log('이 편집기 로그인 계정: ' + (email || '(읽을 수 없음)'));
  Logger.log('관리자 명단: ' + JSON.stringify(list));
  Logger.log('전체 권한으로 인식: ' + isAdmin_() + ' / 행정담당자로 인식: ' + isStaff_() + ' / 직원명부 역할: ' + (_rosterRole_() || '없음'));
}

// 편집기 진단(2026-11-17) — 이메일 하나를 넣으면 직원명부에서 그 계정이 어떤 역할로 판정되는지와 이유를 보여 준다(읽기 전용, 직원ID·팀·직급·권한만 — 이름은 적지 않음).
//   인자 없이 실행하면 이메일을 넣으라는 안내만 나온다. 예: 진단_이메일권한('name@example.org')
function 진단_이메일권한(email) {
  requireAdmin_();          // 편집기(전체 권한 계정)에서만 — 밑줄 없는 함수는 화면 밖에서도 부를 수 있다(2026-11-28)
  email = String(email || '').trim().toLowerCase();
  if (!email) { Logger.log("이메일을 넣어 실행하세요. 예: 진단_이메일권한('name@example.org')"); return; }
  var d = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부').getDataRange().getValues(), hit = 0;
  for (var i = 1; i < d.length; i++) {
    var r = d[i], mail = String(r[11] || '').trim().toLowerCase();
    if (mail !== email) continue;
    hit++;
    var st = String(r[23] || '').trim().toUpperCase(), left = (st === 'N' || (!st && r[22])), auth = String(r[10] || '').replace(/\s+/g, '');
    var role = left ? '(퇴사로 판정 — 접근 불가)' : ({ master: '전부', manager: '권한 지정·조직 설정 외 전부', accounting: '급여·회계', staff: '행정(인사·근태·휴가)' }[_roleOfRow_(r)] || '담당 권한 없음(본인 화면·예산 보기)');
    Logger.log('직원명부 %s행: %s · %s %s · 권한칸 [%s] · 재직칸(X) [%s] · 퇴사일 칸 [%s] → %s', i + 1, String(r[0]).trim(), String(r[8]).trim(), String(r[9]).trim(), String(r[10] || ''), String(r[23] || ''), r[22] ? '있음' : '없음', role);
  }
  if (!hit) Logger.log('직원명부 L열(이메일)에 %s 가 없습니다 — 이 계정으로 로그인하면 인사·회계에서 직원으로 인식되지 않습니다.', email);
}


// ============================================================================
// 권한 체계 전환 (2026-11-30, 사용자 결정) — 직원명부 K열 값을 새 이름으로 바꾸고 조직설정의 전환 표시(체계·권한체계·2)를 켠다.
//   새 이름: 마스터 관리자 / 관리자 / 회계담당자 / 행정담당자 / 일반. 편집기에서 ① 점검_권한전환 → ② 실행_권한전환 순서로(되돌리기_권한전환 = 되돌림).
//   순서: 서비스기록·결재 봇이 새 이름을 알아듣는 버전을 먼저 배포한 뒤에 실행한다. 로그에는 직원ID·값만 적는다(이름 금지).
// ============================================================================
var ROLE_BACKUP_SHEET = '권한전환백업';
// 이번 전환에서 지정하는 사람(2026-11-30 사용자 배정: 국장·원장 = 마스터 관리자, 통합지원팀 팀장 = 관리자). 그 밖의 '관리자'는 행정담당자로, '회계'는 회계담당자로, '열람자'는 일반으로 바뀐다.
function _roleConvDefault_() { return { 마스터: [], 관리자: [] }; }
var _ROLE_RANK_ = { master: 4, manager: 3, accounting: 2, staff: 1, '': 0 };
var _ROLE_LABEL_ = { master: '마스터(전부)', manager: '관리자(권한 지정·조직 설정 제외 전부)', accounting: '회계담당자(급여·회계 + 인사·근태·휴가)', staff: '행정담당자(인사·근태·휴가)', '': '일반' };

// 직원명부 한 줄 → 바꿀 새 값 (바꿀 것이 없으면 옛 값 그대로). 목록에 없는 기존 '마스터 관리자'가 있으면 abort 사유를 돌려준다.
function _roleConvNext_(id, cur, plan) {
  var norm = String(cur || '').replace(/\s+/g, '');
  if (plan.마스터.indexOf(id) !== -1) return { v: '마스터 관리자' };
  if (plan.관리자.indexOf(id) !== -1) return { v: '관리자' };
  if (norm === '마스터관리자') return { abort: id + ' 은(는) 지금 마스터 관리자인데 전환 목록에 없습니다. 목록(_roleConvDefault_)에 넣거나 먼저 권한을 바꿔 주세요.' };
  if (norm === '관리자') return { v: '행정담당자' };
  if (norm === '회계') return { v: '회계담당자' };
  if (norm === '열람자') return { v: '일반' };
  if (norm === '행정관리자') return { v: '행정담당자' };
  if (norm === '회계관리자') return { v: '회계담당자' };
  return { v: cur };
}
function _roleConvPlan_(plan) {
  plan = plan || _roleConvDefault_(); plan = { 마스터: (plan.마스터 || []).map(String), 관리자: (plan.관리자 || []).map(String) };
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  if (!sh || sh.getLastRow() < 2) throw new Error('직원명부가 비어 있습니다.');
  var d = sh.getRange(2, 1, sh.getLastRow() - 1, 24).getValues(), items = [], aborts = [], liveMasters = 0, noEmail = [];
  d.forEach(function (r, i) {
    var id = String(r[0] || '').trim(); if (!id) return;
    var nx = _roleConvNext_(id, r[10], plan);
    if (nx.abort) { aborts.push(nx.abort); return; }
    var st = String(r[23] || '').trim().toUpperCase(), alive = !(st === 'N' || (!st && r[22])), email = String(r[11] || '').trim();
    if (alive && nx.v.replace(/\s+/g, '') === '마스터관리자') { if (email) liveMasters++; else noEmail.push(id); }
    items.push({ row: i + 2, id: id, old: String(r[10] || ''), next: nx.v, oldRole: _roleOfRow_(r, false), newRole: _roleOfRow_([,,,,,,,,,, nx.v], true) });
  });
  plan.ids = Object.keys(plan.마스터.concat(plan.관리자).reduce(function (o, k) { o[k] = 1; return o; }, {}));
  plan.ids.forEach(function (id) { if (!items.some(function (x) { return x.id === id; })) aborts.push(id + ' 은(는) 직원명부에 없습니다.'); });
  if (!liveMasters) aborts.push('전환 뒤 이메일이 있는 재직 마스터 관리자가 한 명도 없습니다.');
  noEmail.forEach(function (id) { aborts.push(id + ' 은(는) 마스터 관리자로 지정됐지만 이메일(L열)이 없습니다.'); });
  var env = PropertiesService.getScriptProperties().getProperty('SUPER_ADMIN_EMAILS');
  if (!env || !String(env).trim()) aborts.push('비상 계정(스크립트 속성 SUPER_ADMIN_EMAILS)이 비어 있습니다. 잠김을 막으려면 먼저 등록하세요.');
  return { items: items, aborts: aborts, sh: sh };
}
function _roleConvLog_(items) {
  var out = [];
  items.forEach(function (x) {
    if (x.old === x.next) return;
    var a = _ROLE_RANK_[x.oldRole] || 0, b = _ROLE_RANK_[x.newRole] || 0;
    var note = x.oldRole === x.newRole ? '인사·회계 역할 같음' : '인사·회계 ' + _ROLE_LABEL_[x.oldRole] + ' → ' + _ROLE_LABEL_[x.newRole] + (b > a ? ' [넓어짐]' : b < a ? ' [좁아짐]' : ' [권한 모양 바뀜]');
    out.push(x.id + ' · "' + x.old + '" → "' + x.next + '" · ' + note);
  });
  return out;
}
// ① 미리보기(읽기 전용) — 편집기에서 실행. 인자 없이 실행하면 _roleConvDefault_ 의 배정을 쓴다.
function 점검_권한전환(plan) {
  if (!(_inSuperList_() || isMaster_())) throw new Error('마스터 관리자(또는 편집기 비상 계정)만 실행할 수 있습니다.');
  var p = _roleConvPlan_(plan), lines = _roleConvLog_(p.items);
  var msg = (p.aborts.length ? '■ 중단 사유 ' + p.aborts.length + '건 — 실행할 수 없습니다\n' + p.aborts.join('\n') + '\n\n' : '') + '■ 바뀌는 줄 ' + lines.length + '건 (직원ID · 옛 값 → 새 값 · 인사·회계 역할 변화)\n' + (lines.join('\n') || '(없음)') +
    '\n\n서비스기록·결재 봇은 값 이름으로 판정합니다. 서비스기록: 행정담당자·관리자·마스터 관리자 = 행정담당자(전 회원 열람), 마스터 관리자 = 최고관리자, 전환 표시가 켜지면 관리자도 최고관리자. 회계담당자 = 일반 직원.';
  Logger.log(msg); return msg;
}
// ② 실행 — 편집기 비상 계정만. K열을 먼저 쓰고 그다음 전환 표시를 켠다(반대면 그 사이 행정 직원의 '관리자'가 잠깐 전부 권한으로 읽힌다).
function 실행_권한전환(plan) {
  if (!_inSuperList_()) throw new Error('편집기 비상 계정(SUPER_ADMIN_EMAILS)만 실행할 수 있습니다.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var p = _roleConvPlan_(plan);
    if (p.aborts.length) { var m = '중단: ' + p.aborts.join(' / '); Logger.log(m); return m; }
    var changed = p.items.filter(function (x) { return x.old !== x.next; });
    var ss = SpreadsheetApp.openById(SS_ID), bk = ss.getSheetByName(ROLE_BACKUP_SHEET) || ss.insertSheet(ROLE_BACKUP_SHEET);
    if (bk.getLastRow() < 1) bk.appendRow(['일시', '직원ID', '옛 권한']);
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    changed.forEach(function (x) { bk.appendRow([now, x.id, x.old]); });
    changed.forEach(function (x) { p.sh.getRange(x.row, 11).setValue(x.next); });          // K열
    var org = _pcSheet_(ORG_SHEET, ORG_HEADERS), v = org.getLastRow() > 1 ? org.getRange(2, 1, org.getLastRow() - 1, 3).getValues() : [];
    if (!v.some(function (r) { return String(r[0]).trim() === '체계' && String(r[1]).trim() === '권한체계'; })) org.getRange(org.getLastRow() + 1, 1, 1, 3).setNumberFormat('@').setValues([['체계', '권한체계', '2']]);
    _roleCacheClearAll_();
    var out = '완료: ' + changed.length + '건 변경, 전환 표시 켬. 서비스기록 편집기에서 설정_직원캐시비우기()를 바로 실행하세요. 되돌리기: 되돌리기_권한전환()';
    Logger.log(out); return out;
  } finally { lock.releaseLock(); }
}
// ③ 되돌리기 — 가장 최근 전환의 옛 값으로 K열을 복원하고 전환 표시를 지운다.
function 되돌리기_권한전환() {
  if (!_inSuperList_()) throw new Error('편집기 비상 계정(SUPER_ADMIN_EMAILS)만 실행할 수 있습니다.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.openById(SS_ID), bk = ss.getSheetByName(ROLE_BACKUP_SHEET);
    if (!bk || bk.getLastRow() < 2) return '백업이 없습니다.';
    var rows = bk.getRange(2, 1, bk.getLastRow() - 1, 3).getValues(), at = rows[rows.length - 1][0], mine = rows.filter(function (r) { return r[0] === at; }), sh = ss.getSheetByName('직원명부');
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    mine.forEach(function (r) { for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === String(r[1])) { sh.getRange(i + 2, 11).setValue(r[2]); break; } });
    var org = ss.getSheetByName(ORG_SHEET);
    if (org && org.getLastRow() > 1) { var v = org.getRange(2, 1, org.getLastRow() - 1, 3).getValues(); for (var j = v.length - 1; j >= 0; j--) if (String(v[j][0]).trim() === '체계' && String(v[j][1]).trim() === '권한체계') org.deleteRow(j + 2); }
    _roleCacheClearAll_();
    var out = '되돌림: ' + mine.length + '건 복원, 전환 표시 지움. 서비스기록 편집기에서 설정_직원캐시비우기()를 실행하세요.';
    Logger.log(out); return out;
  } finally { lock.releaseLock(); }
}
// 직원명부의 모든 이메일에 대해 역할·본인정보 캐시를 지운다(120초 지연 없이 바로 반영)
function _roleCacheClearAll_() {
  _roleSwitchedCache_ = null; _rosterRoleCache_ = null; _isAdminCache_ = null;
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부'), cache = CacheService.getScriptCache(), keys = [];
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 12, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { var e = String(r[0] || '').trim().toLowerCase(); if (e) keys.push('role_v5:' + e, 'person_v1:' + e); });
  try { cache.removeAll(keys); } catch (e) {}
}
