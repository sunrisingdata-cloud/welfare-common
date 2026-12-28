// ============================================================================
// 소그룹 본인 소감 쓰기 (2026-12-07, 사용자 확정) — 직원이 소그룹 일지에 참석자를 넣고 임시저장(제출)하면 서비스기록(89_member_sogam.js)이 '회원소감' 시트에 '요청' 줄을 만든다.
//   회원은 첫 화면의 '써야 할 것'에서 최근 2일 안 모임의 소감을 쓰고 [직원에게 보내기]. 보낸 뒤에는 고칠 수 없다(직원이 일지에 넣는다).
//   머리글은 서비스기록 89_member_sogam.js 의 _SGM_HEAD_ 와 같아야 한다 — 바꿀 땐 두 곳. 상태: 요청 → 작성중 → 보냄 → 반영 / 취소.
//   안전: 회원ID 는 세션에서만 · 내 줄만 읽고 쓴다 · 글은 1000자, 수식으로 읽힐 첫 글자(= + @)는 보이지 않는 글자를 앞에 붙인다 · 로그에 이름을 찍지 않는다.
// ============================================================================
var SOGAM_SHEET_ = '회원소감', SOGAM_HEAD_ = ['소감ID', '회원ID', '프로그램코드', '프로그램명', '일시', '세션ID', '상태', '생성직원ID', '생성일시', '소감', '저장일시', '보낸일시', '반영일시'];
var SOGAM_MAX_ = 1000, SOGAM_DAYS_ = 2;
function _sogamSheet_() { return _ensureSheet_(SOGAM_SHEET_, SOGAM_HEAD_); }
// 내 줄(요청·작성중·보냄) — 회원ID·상태 칸에서 내 줄을 찾은 뒤 그 줄만 읽는다
function _mySogam_(회원ID) {
  var sh = _sogamSheet_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  var hm = _headerMap_(sh), mem = _colVals_(sh, hm, '회원ID', n), st = _colVals_(sh, hm, '상태', n), width = sh.getLastColumn(), out = [];
  for (var i = 0; i < n; i++) {
    if (String(mem[i][0]).trim() !== 회원ID || ['요청', '작성중', '보냄'].indexOf(String(st[i][0])) < 0) continue;
    var v = sh.getRange(i + 2, 1, 1, width).getValues()[0], o = { _row: i + 2 };
    Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; }); out.push(o);
  }
  return out;
}
// 첫 화면에 보일 소감 — 모임 날짜가 오늘·어제인 것만(프로그램명·날짜·내가 쓰던 글)
function _sogamList_(회원ID) {
  var cut = new Date(Date.now() + 9 * 3600e3 - (SOGAM_DAYS_ - 1) * 86400e3).toISOString().slice(0, 10);
  return _mySogam_(회원ID).filter(function (r) { return _str_(r['일시']).slice(0, 10) >= cut; }).map(function (r) {
    return { id: String(r['소감ID']), 프로그램명: String(r['프로그램명'] || ''), 일시: _str_(r['일시']).slice(0, 10), 상태: String(r['상태']), 소감: String(r['소감'] || '') };
  }).sort(function (a, b) { return b.일시.localeCompare(a.일시) || a.프로그램명.localeCompare(b.프로그램명); });
}
// 저장(보내기=false) · 직원에게 보내기(true)
function memSogamSave(session, 소감ID, 글, 보내기) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var id = String(소감ID || ''), r = null; _mySogam_(s.m).forEach(function (x) { if (String(x['소감ID']) === id) r = x; });
    if (!r) return { success: false, message: '이 소감은 지금 쓸 수 없어요. 직원에게 문의해 주세요.' };
    if (String(r['상태']) === '보냄') return { success: false, 보냄: true, message: '이미 직원에게 보낸 소감이에요. 고치려면 직원에게 말씀해 주세요.' };
    var text = _cleanText_(글, SOGAM_MAX_);
    if (보내기 === true && !text.replace(/​/g, '').trim()) return { success: false, message: '소감을 한 줄이라도 써 주세요.' };
    var now = _nowStr_(), patch = { 소감: text, 저장일시: now, 상태: 보내기 === true ? '보냄' : '작성중' };
    if (보내기 === true) patch.보낸일시 = now;
    _setCells_(_sogamSheet_(), r._row, patch);
    if (보내기 === true) _log_(s.m, '소감보냄', id, s.d, '');
    return { success: true, 상태: patch.상태 };
  } finally { lock.releaseLock(); }
}
