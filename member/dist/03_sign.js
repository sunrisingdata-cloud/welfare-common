// ============================================================================
// 월별기록 서명 — 회원 쪽 (2026-12-02, 사용자 확정). 직원이 서비스기록 월별기록 화면에서 [회원 폰으로 서명 요청]을 누르면
//   '일지 작성하기'에 '서명해 주세요' 카드가 나온다(2026-12-09부터 — 그전에는 '일지 보기' 목록 맨 위). 회원은 내용을 한 화면씩 읽고 서명하거나, 이야기하고 싶다는 뜻을 전한다.
//   두 앱은 '원격서명요청' 시트 한 장으로 만난다(머리글은 서비스기록 86_remote_sign.js 의 _RS_HEAD_ 와 같아야 함 — 바꿀 땐 두 곳).
//   원칙: 회원ID 는 세션에서만 · 내 요청만 읽고 쓴다 · 서명 때 내용을 바꾸지 않는다(직원이 제출할 때 서버가 요청 때의 내용 해시와 대조) ·
//   '서명하지 않겠다'는 거부가 아니라 '이야기하고 싶다'는 의사 접수 — 직원이 확인해서 다시 열거나 확정한다. 회원 문구는 수평 톤(선생님 표현 금지).
// ============================================================================
var SIGN_SHEET_ = '원격서명요청', SIGN_HEAD_ = ['요청ID', '회원ID', '연도', '월', '상태', '요청직원ID', '요청직원명', '요청일시', '만료일시', '문서JSON', '내용해시', '서명', '서명일시', '거부이유', '거부일시', '임시ID', '제출일지ID', '취소일시', '취소사유', '미리보기PDF_ID', '문서종류'];          // 문서종류: 빈 값 = 월별기록(2026-12-11 재사정·중간평가·연말평가 추가)
var SIGN_MAX_ = 45000;
var SIGN_REASONS_ = ['내용을 잘 모르겠어요', '내용이 사실과 달라요', '지금은 서명하고 싶지 않아요', '직원과 만나서 하고 싶어요'];
var MSG_NOSIGN_ = '이 서명은 지금 할 수 없어요. 직원에게 이야기해요.';
function _signSheet_() { return _ensureSheet_(SIGN_SHEET_, SIGN_HEAD_); }
function _dt_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }
function _signLive_(r) { var st = String(r['상태']); if (['요청', '서명완료', '거부의사'].indexOf(st) < 0) return false; var e = _dt_(r['만료일시']); return !e || e >= _nowStr_().slice(0, 16); }
// 내 서명 요청(살아 있는 것) — 큰 칸(문서·서명)을 읽지 않는 가벼운 목록과, 한 건을 통째로 읽는 것
function _mySigns_(회원ID, full) {
  var sh = _signSheet_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  var hm = _headerMap_(sh), mem = _colVals_(sh, hm, '회원ID', n), st = _colVals_(sh, hm, '상태', n), width = sh.getLastColumn(), out = [];
  for (var i = 0; i < n; i++) {
    if (String(mem[i][0]).trim() !== 회원ID || ['요청', '서명완료', '거부의사'].indexOf(String(st[i][0])) < 0) continue;
    var v = sh.getRange(i + 2, 1, 1, width).getValues()[0], o = { _row: i + 2 };
    Object.keys(hm).forEach(function (k) { if (full || ['문서JSON', '서명', '미리보기PDF_ID'].indexOf(k) < 0) o[k] = v[hm[k]]; });
    if (_signLive_(o)) out.push(o);
  }
  return out;
}
function _mySign_(회원ID, 요청ID) { var id = String(요청ID || ''), hit = null; _mySigns_(회원ID, true).forEach(function (r) { if (String(r['요청ID']) === id) hit = r; }); return hit; }

// '일지 작성하기'에 올릴 서명 항목 — 서명을 기다리는 것('요청')만. 문서는 서명용 미리보기 PDF(memSignPdf)로 열고 맨 아래에서 서명한다.
//   2026-12-09 사용자 결정: 서명을 마쳤거나 이야기하고 싶다고 전한 문서는 다시 열 수 없다(일지 보기 메뉴를 뺌 — 가족이 폰을 볼 때 문제가 될 수 있어서).
var SIGN_LABEL_ = { '요청': '서명이 필요해요' };
function _signEntries_(회원ID) {
  return _mySigns_(회원ID, false).filter(function (g) { return String(g['상태']) === '요청'; }).map(function (g) {
    var kind = String(g['문서종류'] || '') || '월별기록';
    return { 종류: kind, id: String(g['요청ID']), 날짜: '', 제목: Number(g['연도']) + '년' + (kind === '월별기록' ? ' ' + Number(g['월']) + '월' : ''), 상태: SIGN_LABEL_[String(g['상태'])] || '', 열기: true, 서명: { id: String(g['요청ID']), 상태: String(g['상태']), 월: Number(g['월']) }, 이유목록: SIGN_REASONS_ };
  }).sort(function (a, b) { return a.제목 < b.제목 ? 1 : -1; });
}
// 서명용 미리보기 PDF 열기 — 내 요청이고 아직 서명을 기다릴 때('요청')만(2026-12-09: 서명한 뒤에는 열 수 없다). 회원이 읽는 것은 직원이 요청할 때 만든 PDF 그대로다.
function memSignPdf(session, 요청ID) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var r = _mySign_(s.m, 요청ID), fid = r && String(r['상태']) === '요청' ? String(r['미리보기PDF_ID'] || '') : ''; if (!r || !fid) return { success: false, message: MSG_NOSIGN_ };
  try {
    var file = DriveApp.getFileById(fid), size = file.getSize();
    if (size > 20 * 1024 * 1024) return { success: false, message: '문서가 커서 앱에서 열 수 없어요. 직원에게 이야기해요.' };
    _log_(s.m, '서명문서열람', String(r['요청ID']), s.d, '');
    return { success: true, name: (String(r['문서종류'] || '') || '월별기록') + '.pdf', mime: 'application/pdf', b64: Utilities.base64Encode(file.getBlob().getBytes()), size: size, 월: Number(r['월']), 상태: String(r['상태']) };
  } catch (err) { return { success: false, message: '문서를 가져오지 못했어요. 잠시 뒤에 다시 해 봐요.' }; }
}
// 서명하기 — 요청 상태일 때만. 서명 그림은 PNG 글자 모양·크기만 확인한다.
function memSignSubmit(session, 요청ID, 서명) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var sig = String(서명 || '');
  if (!(sig.length > 40 && sig.length <= SIGN_MAX_ && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(sig))) return { success: false, message: '서명이 올바르게 남지 않았어요. 지우고 다시 해요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _mySign_(s.m, 요청ID); if (!r) return { success: false, message: MSG_NOSIGN_ };
    if (String(r['상태']) !== '요청') return { success: false, 이미: String(r['상태']), message: '이 서명은 이미 처리됐어요.' };
    _setCells_(_signSheet_(), r._row, { 상태: '서명완료', 서명: sig, 서명일시: _nowStr_().slice(0, 16) });
    _log_(s.m, '원격서명', String(r['요청ID']), s.d, '');
    return { success: true };
  } finally { lock.releaseLock(); }
}
// 서명하기 전에 이야기하고 싶다는 뜻 전하기 — 고른 이유(정해진 목록)와 선택 메모. 거부 확정이 아니라 직원이 확인해서 다시 열거나 확정한다.
function memSignPause(session, 요청ID, 고른것, 메모) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var picks = (Array.isArray(고른것) ? 고른것 : []).filter(function (x) { return SIGN_REASONS_.indexOf(x) >= 0; });
  var memo = _cleanText_(메모, 200).replace(/\n/g, ' ');
  if (!picks.length && !memo.trim()) return { success: false, message: '마음에 걸리는 점을 하나 골라 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _mySign_(s.m, 요청ID); if (!r) return { success: false, message: MSG_NOSIGN_ };
    if (String(r['상태']) !== '요청') return { success: false, 이미: String(r['상태']), message: '이 서명은 이미 처리됐어요.' };
    _setCells_(_signSheet_(), r._row, { 상태: '거부의사', 거부이유: picks.concat(memo.trim() ? ['(' + memo.trim() + ')'] : []).join(', '), 거부일시: _nowStr_().slice(0, 16) });
    _log_(s.m, '서명이야기요청', String(r['요청ID']), s.d, '');
    return { success: true };
  } finally { lock.releaseLock(); }
}
