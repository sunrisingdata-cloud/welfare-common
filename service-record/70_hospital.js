// ============================================================================
// 병원·주치의 목록 (2026-11-19, 사용자 요청) — 회원 등록·수정에서 병원과 주치의를 손으로 쓰지 않고 목록에서 고르게 한다(이름 표기 통일, 주치의 연락 편지의 받는 분).
//   · 목록은 '병원주치의' 탭(데이터_SS_ID): 병원 | 주치의 | 활성 | 등록자(직원ID) | 등록일시. 한 줄 = 병원 한 곳의 주치의 한 명(주치의 칸이 빈 줄 = 병원만 등록).
//   · 처음에는 비어 있고(사용자 결정 — 기존 입력에서 자동으로 뽑지 않는다) **직원이 회원 수정 화면에서 새 병원·주치의를 직접 추가**한다(권한 제한 없음, 직원이면 누구나).
//   · 회원기초정보의 '병원'·'주치의' 칸은 그대로 글자로 저장한다(다른 기능·편지가 그대로 읽는다). 목록에 없는 기존 입력은 화면에 '(기존 입력)'으로 남는다.
//   · 잘못 넣은 줄은 시트에서 활성을 N 으로 바꾸면 고르는 목록에서 빠진다(이미 회원에 저장된 글자는 바뀌지 않음).
// ============================================================================
var HOSP_SHEET_ = '병원주치의', HOSP_HEAD_ = ['병원', '주치의', '활성', '등록자', '등록일시'];
function _hospSheet_() { return _ensureSheet_(_ss_('데이터_SS_ID'), HOSP_SHEET_, HOSP_HEAD_); }
function _hospNorm_(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
function _hospKey_(s) { return _hospNorm_(s).replace(/\s+/g, '').toLowerCase(); }
function _hospLoad_() {
  var sh = _hospSheet_(), out = [];
  _rows_(sh).forEach(function (r) {
    if (!_hospNorm_(r['병원']) || String(r['활성'] || 'Y').toUpperCase() === 'N') return;
    out.push({ 병원: _hospNorm_(r['병원']), 주치의: _hospNorm_(r['주치의']) });
  });
  return out.sort(function (a, b) { return String(a.병원).localeCompare(String(b.병원), 'ko') || String(a.주치의).localeCompare(String(b.주치의), 'ko'); });
}
function getHospitalList() { _requireStaff_(); return _hospLoad_(); }
// 새 병원·주치의 추가. 이미 있으면(띄어쓰기·대소문자 무시) 새로 만들지 않고 있는 것을 돌려준다.
function addHospitalDoctor(병원, 주치의) {
  var g = _requireStaff_(), h = _hospNorm_(병원), d = _hospNorm_(주치의);
  if (!h) return { success: false, message: '병원 이름을 입력하세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _hospSheet_(), rows = _rows_(sh), hm = _headerMap_(sh), canonH = h, hasH = false, hit = null;
    rows.forEach(function (r) {
      if (_hospKey_(r['병원']) !== _hospKey_(h)) return;
      if (!hasH) { canonH = _hospNorm_(r['병원']); hasH = true; }          // 이미 있는 병원은 그 표기를 쓴다
      if (d && _hospKey_(r['주치의']) === _hospKey_(d)) hit = r;
    });
    if (hit) {
      if (String(hit['활성'] || 'Y').toUpperCase() === 'N') sh.getRange(hit._row, hm['활성'] + 1).setValue('Y');          // 꺼 둔 줄을 다시 쓰면 되살린다
      d = _hospNorm_(hit['주치의']);
    } else if (!hasH || d) {
      _append_(sh, { 병원: canonH, 주치의: d, 활성: 'Y', 등록자: g.employee ? String(g.employee.직원ID) : 'admin', 등록일시: _nowStr_() });
    }
    return { success: true, 병원: canonH, 주치의: d, 목록: _hospLoad_() };
  } finally { lock.releaseLock(); }
}
// 편집기 점검(읽기 전용) — 목록 줄 수와 병원 수, 그리고 회원에 입력된 병원·주치의 중 목록에 없는 글자가 몇 건인지(이름은 안 찍음).
function 점검_병원주치의목록() {
  _requireSuperAdmin_();
  var list = _hospLoad_(), hs = {}, ds = {};
  list.forEach(function (x) { hs[_hospKey_(x.병원)] = 1; if (x.주치의) ds[_hospKey_(x.병원) + '|' + _hospKey_(x.주치의)] = 1; });
  var n = 0, noH = 0, noD = 0;
  _rows_(_memberSheet_()).forEach(function (m) {
    if (!m['회원ID']) return;
    var h = _hospNorm_(m['병원']), d = _hospNorm_(m['주치의']); if (!h && !d) return; n++;
    if (h && !hs[_hospKey_(h)]) noH++; else if (d && !ds[_hospKey_(h) + '|' + _hospKey_(d)]) noD++;
  });
  var t = '병원 ' + Object.keys(hs).length + '곳 · 주치의 ' + Object.keys(ds).length + '명(목록 ' + list.length + '줄)\n병원·주치의가 입력된 회원 ' + n + '명 중 병원이 목록에 없음 ' + noH + '명 · 병원은 있으나 주치의가 목록에 없음 ' + noD + '명';
  Logger.log(t); return t;
}
