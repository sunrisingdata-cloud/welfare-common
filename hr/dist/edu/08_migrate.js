// =========================================================================
// 시트 구조 업데이트 (공용판 묶음 8, 2026-12-01 — 시험판 10_migrate.js 를 합침)
//   번호 붙은 단계(M001, M002…)를 차례로 적용하고, 마지막으로 적용한 번호를 스크립트 속성 SCHEMA_VERSION 에 남긴다.
//   규칙: **추가만** 한다(시트·열 추가, 빈 칸에 기본값). 지우기·이름 바꾸기는 하지 않는다 — 그래야 코드를 되돌려도 옛 코드가 그대로 돈다.
//         여러 번 실행해도 결과가 같아야 한다(멱등). 기관이 직접 붙인 열·시트는 건드리지 않는다. 머리글은 이름으로 찾는다(열 번호 아님).
//   새 단계를 더할 때: MIGRATIONS 끝에 { n: 다음 번호, title, plan, run } 을 붙인다. 번호는 다시 쓰지 않는다.
//   대부분의 시트는 쓰는 곳에서 없으면 만든다(_ensureSheet_). 여기에는 '이미 있는 시트에 열을 더해야 하는' 변경을 둔다.
// =========================================================================
var MIGRATIONS = [
  { n: 1, title: "'기관설정' 시트(기관 이름·로고·기관 규칙)", plan: _migPlanM001_, run: _migRunM001_ },
  { n: 2, title: '기본 시트(직원명부·호봉관리·경력상세·기본급·간이세액표·세금퇴직금·공휴일·조직설정)', plan: function (ss) { return _migM002_(ss, true); }, run: function (ss) { _migM002_(ss, false); } },
  { n: 3, title: '머리글 빈칸 채우기(휴가대장 I열 유급구분, 근태기록 F열 비고)', plan: function (ss) { return _migM003_(ss, true); }, run: function (ss) { _migM003_(ss, false); } }
];

// ── M002: 빈 스프레드시트에서 앱이 뜨고 주요 화면이 도는 데 필요한 시트(코드가 스스로 만들지 않는 것). 이미 있는 시트는 건드리지 않는다
//   (이 시트들은 열 번호로 읽으므로 기존 시트에 머리글을 덧붙이면 오히려 헷갈린다). 열 뜻: 10_hobong.js addNewEmployee·getEmployeeDetail.
var MIG_EMP_HEADERS = ['직원ID', '이름', '연락처', '긴급연락처', '주소', 'DISC', 'MBTI', '생년월일', '팀', '직급', '권한', '이메일', '서명', '급수', '현재호봉', '다음승급예정월', '자격증', '자격증급수', '자격증취득일', '운전면허증', '운전가능여부', '입사일', '퇴사일', '재직중', '성별', '근태기기ID'];
var MIG_BASE_SHEETS = [
  ['직원명부', MIG_EMP_HEADERS],
  ['호봉관리', ['직원ID', '이름', '급수', '현재호봉', '다음승급예정월', '자격증', '자격증급수', '자격증취득일', '직급']],
  ['경력상세', ['직원ID', '근무처명', '입사일', '퇴사일', '환산율(%)']],
  ['기본급', ['급수', '호봉', '금액', '연도']],
  ['간이세액표', ['급여이상(천원)', '급여미만(천원)', '1인', '2인', '3인', '4인', '5인', '6인', '7인', '8인', '9인', '10인', '11인']],
  ['공휴일', ['날짜', '이름']]
];
var MIG_TAX_ITEMS = ['국민연금(근)', '국민연금(사)', '건강보험(근)', '건강보험(사)', '장기요양(근)', '장기요양(사)', '고용보험(근)', '고용보험(사)', '산재보험(사)', '퇴직적립금(사)', '주민세'];
function _migM002_(ss, dry) {
  var out = [];
  MIG_BASE_SHEETS.forEach(function (x) {
    if (ss.getSheetByName(x[0])) return;
    out.push("'" + x[0] + "' 시트를 새로 만듭니다.");
    if (!dry) { var sh = ss.insertSheet(x[0]); sh.getRange(1, 1, 1, x[1].length).setValues([x[1]]); sh.setFrozenRows(1); }
  });
  // 세금/퇴직금 요율 — B2 에 '국민연금'이 있는 시트로 찾는다(14_tax_rate.js). 없으면 올해 항목 줄(비율은 빈칸)을 만든다 → 급여 설정 화면이나 fillTaxRates 로 채운다
  if (!_taxSheet_(ss)) {
    out.push("'세금퇴직금' 시트(올해 항목 " + MIG_TAX_ITEMS.length + '줄, 비율은 빈칸)를 새로 만듭니다.');
    if (!dry) {
      var t = ss.insertSheet('세금퇴직금'), y = new Date().getFullYear();
      t.getRange(1, 1, 1, 3).setValues([['연도', '항목', '비율(%)']]);
      t.getRange(2, 1, MIG_TAX_ITEMS.length, 3).setValues(MIG_TAX_ITEMS.map(function (it) { return [y, it, '']; }));
      t.setFrozenRows(1);
    }
  }
  // 조직설정 — 공용판은 처음부터 새 권한 이름(마스터 관리자·관리자·회계담당자·행정담당자)을 쓴다 → 권한 체계 표시(체계·권한체계·2)를 켠다(01_admin.js _roleSwitched_)
  var org = ss.getSheetByName(ORG_SHEET), has = false;
  if (org && org.getLastRow() > 1) has = org.getRange(2, 1, org.getLastRow() - 1, 3).getValues().some(function (r) { return String(r[0]).trim() === '체계' && String(r[1]).trim() === '권한체계'; });
  if (!has) {
    out.push(org ? "'조직설정' 에 새 권한 체계 표시를 넣습니다." : "'조직설정' 시트(새 권한 체계 표시 포함)를 새로 만듭니다.");
    if (!dry) {
      if (!org) { org = ss.insertSheet(ORG_SHEET); org.getRange(1, 1, 1, ORG_HEADERS.length).setValues([ORG_HEADERS]); }
      org.getRange(org.getLastRow() + 1, 1, 1, 3).setNumberFormat('@').setValues([['체계', '권한체계', '2']]);
    }
  }
  return out;
}
// ── M003: 코드는 쓰는데 머리글이 비어 있던 칸(그 자리가 비어 있을 때만 채운다 — 기관이 다른 이름을 붙였으면 그대로)
function _migM003_(ss, dry) {
  var out = [];
  [['휴가대장', 9, '유급구분'], ['근태기록', 6, '비고']].forEach(function (x) {
    var sh = ss.getSheetByName(x[0]);
    if (!sh) return;          // 없으면 쓰는 곳이 만들 때 새 머리글로 만든다
    var cur = sh.getLastColumn() >= x[1] ? String(sh.getRange(1, x[1]).getValue() || '').trim() : '';
    if (cur) return;
    out.push("'" + x[0] + "' " + x[1] + '번째 칸 머리글을 ' + x[2] + ' 로 채웁니다.');
    if (!dry) sh.getRange(1, x[1]).setValue(x[2]);
  });
  return out;
}

function _migHeaderMap_(sh) {
  var map = {}, lastCol = sh.getLastColumn();
  if (lastCol < 1) return map;
  sh.getRange(1, 1, 1, lastCol).getValues()[0].forEach(function (h, i) { var k = String(h || '').trim(); if (k && !(k in map)) map[k] = i + 1; });
  return map;
}
// 시트가 없으면 만들고, 있으면 없는 머리글만 맨 뒤에 붙인다 → 바꿀 내용(문장 목록)
function _migEnsureHeaders_(ss, name, headers, dry) {
  var sh = ss.getSheetByName(name);
  if (!sh) { if (!dry) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, headers.length).setValues([headers]); } return ["'" + name + "' 시트를 새로 만듭니다."]; }
  var have = _migHeaderMap_(sh), miss = headers.filter(function (h) { return !(h in have); });
  if (!miss.length) return [];
  if (!dry) sh.getRange(1, Math.max(1, sh.getLastColumn()) + 1, 1, miss.length).setValues([miss]);
  return ["'" + name + "' 에 없는 열 추가: " + miss.join(', ')];
}
function _migPlanM001_(ss) { return _migEnsureHeaders_(ss, PROFILE_SHEET, PROFILE_HEADERS, true); }
function _migRunM001_(ss) { _migEnsureHeaders_(ss, PROFILE_SHEET, PROFILE_HEADERS, false); }

function _migNow_() { return Number(_updProps_().getProperty(UPD_PROP.SCHEMA_VERSION) || 0); }
function _migTarget_() { return MIGRATIONS.length ? MIGRATIONS[MIGRATIONS.length - 1].n : 0; }
// 구조 업데이트가 남아 있는지 — 시간 트리거 진입 함수가 이것이면 건너뛴다(코드는 바뀌었는데 시트 구조는 아직 옛것일 때 새 코드가 돌지 않게)
function _migPending_() { try { return _migNow_() < _migTarget_(); } catch (e) { return false; } }
function _migSkipNote_(fn) { console.warn(fn + ': 시트 구조 업데이트가 남아 있어 건너뜀(마스터 관리자: 시트 메뉴 › 구조 업데이트 실행)'); return { success: false, message: '시트 구조 업데이트가 필요합니다. 마스터 관리자가 시트 메뉴 ‘인사·회계 › 구조 업데이트 실행’을 눌러 주세요.' }; }
// 처음 설정 때 — 백업 없이 전부 적용(새 시트)
function _migApplyAll_(ss) { _migTodo_().forEach(function (m) { m.run(ss); _updProps_().setProperty(UPD_PROP.SCHEMA_VERSION, String(m.n)); }); }
function _migTodo_() { var now = _migNow_(); return MIGRATIONS.filter(function (m) { return m.n > now; }); }

// 미리보기 — 아무것도 바꾸지 않는다
function migratePreview() {
  var ui = _updGuard_('구조 점검'); if (!ui) return '';
  var ss = SpreadsheetApp.openById(SS_ID), lines = [];
  _migTodo_().forEach(function (m) {
    var steps = m.plan(ss);
    lines.push('M' + ('00' + m.n).slice(-3) + ' ' + m.title + (steps.length ? '\n  - ' + steps.join('\n  - ') : '\n  - (바꿀 내용 없음)'));
  });
  var msg = lines.length ? lines.join('\n') : '이미 최신 구조입니다(구조 버전 ' + _migNow_() + ').';
  ui.alert('구조 점검(미리보기)', msg, ui.ButtonSet.OK);
  return msg;
}
// 실행 — 잠금 → 시트 백업 사본 → 단계마다 적용하고 번호를 남긴다(중간에 멈추면 다음 실행이 그 단계부터)
function migrateRun() {
  var ui = _updGuard_('구조 업데이트'); if (!ui) return { success: false, reason: 'guard' };
  var todo = _migTodo_();
  if (!todo.length) { ui.alert('구조 업데이트', '이미 최신 구조입니다(구조 버전 ' + _migNow_() + ').', ui.ButtonSet.OK); return { success: true, applied: 0 }; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { ui.alert('구조 업데이트', '다른 작업이 실행 중입니다. 잠시 뒤 다시 해 주세요.', ui.ButtonSet.OK); return { success: false, reason: 'locked' }; }
  try {
    var ss = SpreadsheetApp.openById(SS_ID), backup = _updBackupSheet_('구조업데이트 전');
    todo.forEach(function (m) { m.run(ss); _updProps_().setProperty(UPD_PROP.SCHEMA_VERSION, String(m.n)); });
    ui.alert('구조 업데이트 완료', '구조 버전 ' + _migNow_() + ' 로 올렸습니다.\n백업 사본: ' + backup, ui.ButtonSet.OK);
    return { success: true, applied: todo.length };
  } finally { lock.releaseLock(); }
}
