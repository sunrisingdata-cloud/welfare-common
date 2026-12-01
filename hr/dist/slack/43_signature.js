// ============================================================================
// 직원 서명 등록 (2026-11-28, 사용자 결정: 서비스기록 '내 서명' 대신 인사정보 > 직원상세정보에서 등록)
//   저장 위치는 그대로 — 서비스기록 데이터 스프레드시트의 '직원서명' 탭(직원ID · 서명 · 등록일시, 직원당 한 줄).
//   서비스기록(결재칸·일지 서명)·인재육성·자원봉사가 이 탭을 읽으므로 위치와 머리글을 바꾸지 않는다.
//   연결: 스크립트 속성 SERVICE_SS_ID = 서비스기록의 '데이터_SS_ID' 값. 권한: 인사관리를 쓰는 사람(requireStaff_).
// ============================================================================
var _ESIG_MAX_ = 45000;          // 시트 한 칸 한도(5만 자) 아래 — 서비스기록 96_sign.js 와 같다

function _esigSheet_() {
  var id = String(PropertiesService.getScriptProperties().getProperty('SERVICE_SS_ID') || '').trim();
  if (!id) throw new Error('서비스기록 연결이 설정되지 않았습니다. 인사·회계 앱스 스크립트의 스크립트 속성 SERVICE_SS_ID 에 서비스기록의 데이터_SS_ID 값을 넣어 주세요.');
  var sh = SpreadsheetApp.openById(id).getSheetByName('직원서명');
  if (!sh) throw new Error('연결한 파일에 직원서명 탭이 없습니다. SERVICE_SS_ID 값이 서비스기록의 데이터_SS_ID 와 같은지 확인해 주세요.');          // 잘못된 파일에 새 탭을 만들지 않는다
  return sh;
}
function _esigRow_(sh, empId) {
  var last = sh.getLastRow(); if (last < 2) return 0;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === empId) return i + 2;
  return 0;
}
function _esigWhen_(v) { return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(v == null ? '' : v).slice(0, 16); }
function _esigEmpExists_(empId) {
  var d = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부').getDataRange().getValues();
  for (var i = 1; i < d.length; i++) if (String(d[i][0]).trim() === empId) return true;
  return false;
}

// 등록된 서명 보기 → { ok, 서명, 등록일시 } / { ok:false, message }
function getEmployeeSignature(empId) {
  requireStaff_();
  empId = String(empId || '').trim();
  if (!empId) return { ok: false, message: '직원을 먼저 선택해 주세요.' };
  try {
    var sh = _esigSheet_(), n = _esigRow_(sh, empId);
    if (!n) return { ok: true, 서명: '', 등록일시: '' };
    var v = sh.getRange(n, 2, 1, 2).getValues()[0];
    return { ok: true, 서명: String(v[0] || ''), 등록일시: _esigWhen_(v[1]) };
  } catch (e) { return { ok: false, message: e.message || String(e) }; }
}

// 서명 등록·교체 (화면이 배경을 지우고 줄인 PNG 글자를 보낸다)
function saveEmployeeSignature(empId, dataUrl) {
  requireHrWrite_();
  empId = String(empId || '').trim();
  var s = String(dataUrl || '');
  if (!empId || !_esigEmpExists_(empId)) return { ok: false, message: '직원명부에서 직원을 찾을 수 없습니다. 먼저 직원 정보를 저장해 주세요.' };
  if (!(s.length > 40 && s.length <= _ESIG_MAX_ && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(s))) return { ok: false, message: '서명 이미지가 올바르지 않거나 너무 큽니다. 다른 이미지를 골라 주세요.' };
  try {
    var lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      var sh = _esigSheet_(), n = _esigRow_(sh, empId), now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
      if (n) sh.getRange(n, 1, 1, 3).setValues([[empId, s, now]]); else sh.appendRow([empId, s, now]);
      return { ok: true, 서명: s, 등록일시: now.slice(0, 16) };
    } finally { lock.releaseLock(); }
  } catch (e) { return { ok: false, message: e.message || String(e) }; }
}

// 편집기 확인(읽기만) — 연결이 되는지와 등록된 서명 수. 이름은 찍지 않는다.
function 점검_서명연결() {
  requireStaff_();
  var out;
  try { var sh = _esigSheet_(); out = '서비스기록 연결 정상 · 직원서명 탭에 ' + Math.max(0, sh.getLastRow() - 1) + '명 등록'; }
  catch (e) { out = '연결 안 됨: ' + (e.message || e); }
  Logger.log(out); return out;
}
