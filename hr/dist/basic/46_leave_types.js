// =========================================================================
// 휴가 종류 (2026-11-29) — 설정 › 휴가 설정. 예전엔 코드 여러 곳(부여·잔여·자동부여·화면·결재 봇)에 따로 적혀 있던 목록.
//   시트 `휴가종류`(없으면 아래 기본값 = 그때까지의 동작): 항목 · 방식(부여: 부여한 만큼 쓰고 잔여를 셈 / 발생: 필요할 때 신청)
//   · 급여(유급/무급) · 매년 1/1 자동 부여 일수 · 슬랙 신청(Y/N) · 사용(Y/N). 순서 = 줄 순서.
//   이름은 휴가대장·결재문서에 그대로 남으므로 고치거나 지우지 않는다(안 쓰면 '사용 안 함').
//   연차휴가(입사일 계산)·개관기념일(4/5)·보건휴가(여성·월 1회, 결재 봇)의 규칙은 이름으로 코드에 있다.
//   해샘 결재 봇도 이 시트를 읽는다 — 머리글을 바꾸지 말 것.
// =========================================================================

const LT_SHEET = '휴가종류';
const LT_HEADERS = ['항목', '방식', '급여', '자동부여일수', '슬랙신청', '사용'];
const LT_DEFAULTS = [
  ['연차휴가', '부여', '유급', 0, 'Y'], ['대체휴무', '부여', '유급', 0, 'Y'], ['보건휴가', '발생', '무급', 0, 'Y'], ['장기근속휴가', '발생', '유급', 0, 'Y'],
  ['가족돌봄휴가', '부여', '유급', 3, 'Y'], ['경조사휴가', '발생', '유급', 0, 'Y'], ['가족기념일', '부여', '유급', 1, 'Y'], ['건강검진휴가', '부여', '유급', 1, 'Y'],
  ['개관기념일', '부여', '유급', 0, 'Y', 'N'], ['병가', '발생', '유급', 0, 'Y'], ['난임치료휴가(유급)', '부여', '유급', 0, 'N'], ['난임치료휴가(무급)', '부여', '무급', 0, 'N'], ['기타', '부여', '유급', 0, 'N']
];
// 규칙이 코드에 있어 방식을 못 바꾸는 항목
const LT_FIXED = { '연차휴가': '부여', '개관기념일': '부여', '보건휴가': '발생' };
const LT_NO_AUTO = ['연차휴가', '개관기념일'];          // 자동 부여 규칙이 따로 있음

var _ltCache_ = null;          // 한 번 실행 안에서 한 번만 읽는다
function _ltObj_(r) { return { name: String(r[0]).trim(), kind: r[1] === '발생' ? '발생' : '부여', paid: r[2] === '무급' ? '무급' : '유급', auto: Number(r[3]) || 0, slack: r[4] !== 'N', on: r[5] !== 'N' }; }
function _leaveTypes_() {
  if (_ltCache_) return _ltCache_;
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName(LT_SHEET);
  const rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, LT_HEADERS.length).getValues().filter(function (r) { return String(r[0]).trim(); }) : [];
  return (_ltCache_ = (rows.length ? rows : LT_DEFAULTS).map(_ltObj_));
}
function _ltGrantItems_() { return _leaveTypes_().filter(function (t) { return t.kind === '부여' && t.on; }).map(function (t) { return t.name; }); }
// 잔여 계산은 '사용 안 함'으로 바꾼 항목도 포함한다(이미 부여한 것이 남아 있을 수 있음)
function _ltBalanceItems_() { return _leaveTypes_().filter(function (t) { return t.kind === '부여'; }).map(function (t) { return t.name; }); }
function _ltAutoFixed_() { return _leaveTypes_().filter(function (t) { return t.kind === '부여' && t.on && t.auto > 0 && LT_NO_AUTO.indexOf(t.name) === -1; }).map(function (t) { return { item: t.name, days: t.auto }; }); }

function getLeaveTypes() {
  requireStaff_();
  return { types: _leaveTypes_(), editable: isAdmin_() && isHrWriter_(), fixed: LT_FIXED, noAuto: LT_NO_AUTO };
}

function saveLeaveTypes(list) {
  requireAdmin_(); requireHrWrite_();
  if (!Array.isArray(list) || !list.length) return { success: false, message: '저장할 내용이 없습니다.' };
  const seen = {}, out = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i] || {}, name = String(t.name || '').trim().slice(0, 40);
    if (!name) return { success: false, message: (i + 1) + '번째 줄의 휴가 이름을 적어 주세요.' };
    if (/^[=+\-@]/.test(name)) return { success: false, message: '이름은 기호(= + - @)로 시작할 수 없습니다.' };
    if (seen[name]) return { success: false, message: "'" + name + "' 이름이 두 번 있습니다." };
    seen[name] = true;
    const kind = LT_FIXED[name] || (t.kind === '발생' ? '발생' : '부여');
    let auto = Number(t.auto) || 0;
    if (!(auto >= 0 && auto <= 30)) return { success: false, message: "'" + name + "' 자동 부여 일수는 0~30 사이여야 합니다." };
    if (kind !== '부여' || LT_NO_AUTO.indexOf(name) !== -1) auto = 0;
    out.push([name, kind, t.paid === '무급' ? '무급' : '유급', auto, t.slack ? 'Y' : 'N', t.on === false ? 'N' : 'Y']);
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    _ltCache_ = null;
    const missing = _leaveTypes_().filter(function (t) { return !seen[t.name]; });
    if (missing.length) return { success: false, message: "'" + missing[0].name + "' 은(는) 지울 수 없습니다. '사용 안 함'으로 바꿔 주세요." };
    const sh = _pcSheet_(LT_SHEET, LT_HEADERS);
    sh.getRange(2, 1, out.length, LT_HEADERS.length).setValues(out);
    _ltCache_ = null;
    return { success: true };
  } finally { lock.releaseLock(); }
}
