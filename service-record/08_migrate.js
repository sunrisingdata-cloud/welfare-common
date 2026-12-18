// =========================================================================
// 시트 구조 업데이트 — 번호 붙은 단계를 차례로 적용하고 마지막 번호를 스크립트 속성 SCHEMA_VERSION 에 남긴다.
//   규칙: 추가만 한다(시트·열 추가). 지우기·이름 바꾸기 금지 — 코드를 되돌려도 옛 코드가 그대로 돌아야 한다. 여러 번 실행해도 같은 결과(멱등).
//   새 단계: MIGRATIONS 끝에 { n: 다음 번호, title, run: function (ss) {…} } 을 붙인다. 번호는 다시 쓰지 않는다.
//   도우미 _migEnsure_: 시트가 없으면 만들고, 있으면 없는 열만 뒤에 붙인다(_ensureSheet_ 는 있는 시트의 1행을 덮어쓸 수 있어 있는 시트에는 쓰지 않는다).
// =========================================================================
var MIGRATIONS = [];

function _migEnsure_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) return _ensureSheet_(ss, name, headers);
  _addMissingCols_(sh, headers);
  return sh;
}
function _migNow_() { return Number(_prop_(UPD_PROP.SCHEMA_VERSION, '0')); }
function _migTarget_() { return MIGRATIONS.length ? MIGRATIONS[MIGRATIONS.length - 1].n : 0; }
// 구조 업데이트가 남아 있는지 — 시간 트리거 진입 함수가 이것이면 건너뛴다
function _migPending_() { try { return _migNow_() < _migTarget_(); } catch (e) { return false; } }
function _migTodo_() { var now = _migNow_(); return MIGRATIONS.filter(function (m) { return m.n > now; }); }
