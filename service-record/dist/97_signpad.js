// ============================================================================
// 패드 서명 — 서비스기록(직원 노트북) 쪽 서버 (2026-11-15, 사용자 요청: 은행 창구처럼 회원은 패드로 일지를 보고 서명, 직원은 노트북에서 진행)
//   회원 서명을 노트북 트랙패드가 아니라 패드(터치)에서 받는다. 패드는 별도 앱(sunrising-signpad, 로그인 없음)이고, 두 앱은 같은 스프레드시트의 시트 둘로만 만난다:
//     · 서명패드  — 패드ID · 이름 · 등록코드(6자리, 15분 1회용) · 코드만료 · 토큰지문(패드가 등록 때 받은 열쇠의 SHA-256) · 등록일시 · 최종접속 · 활성
//     · 서명요청  — 요청ID(추측 못 하는 32자) · 패드ID · 상태(대기/서명완료/거부/취소) · 문서 정보 · 내용JSON(패드에 보여 줄 일지) · 서명(PNG) · 서명일시 …
//   흐름: 관리자가 패드를 등록(코드 발급) → 패드에서 코드 입력 → 직원이 작성 중인 일지에서 [패드로 서명 받기] → createSignRequest(내용 올림, 5분 유효)
//         → 패드가 4초마다 확인해 문서를 보여 주고 회원이 동의·서명 → 직원 화면이 getSignRequest 로 가져와 서명란에 채움(방식 '화면', 저장 때 서버가 일시·입회·해시를 남김 — 96_sign.js 그대로).
//   머리글(_SPAD_HEAD_·_SREQ_HEAD_)은 패드 앱(00_config.js)과 같아야 한다 — 바꿀 땐 두 곳을 같이.
// ============================================================================
var _SPAD_HEAD_ = ['패드ID', '이름', '등록코드', '코드만료', '토큰지문', '등록일시', '최종접속', '활성'];
var _SREQ_HEAD_ = ['요청ID', '패드ID', '상태', '문서종류', '문서제목', '회원ID', '회원명', '요청직원ID', '요청직원명', '요청일시', '만료일시', '내용JSON', '내용해시', '서명', '서명일시', '처리메모'];
var _SREQ_TTL_MS_ = 5 * 60 * 1000;          // 요청 유효 시간
var _SPAD_CODE_MS_ = 15 * 60 * 1000;        // 등록 코드 유효 시간
var _SPAD_ONLINE_MS_ = 90 * 1000;           // 최종접속이 이 안이면 '연결됨'
var _SREQ_MAX_CONTENT_ = 48000;             // 시트 한 칸(5만 자) 아래로

function _spadSheet_() { return _ensureSheet_(_ss_('기초정보_SS_ID'), '서명패드', _SPAD_HEAD_); }          // 등록코드가 시트에서 숫자로 바뀌어 앞의 0 이 사라져도 _spCode_ 가 6자리로 되살린다
function _sreqSheet_() { return _ensureSheet_(_ss_('기초정보_SS_ID'), '서명요청', _SREQ_HEAD_); }
function _spStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : (v == null ? '' : String(v)); }
function _spMs_(s) { var m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime() : 0; }
function _spCode_(v) { var s = String(v == null ? '' : v).replace(/\D/g, ''); return s ? ('000000' + s).slice(-6) : ''; }

// ── 패드 관리 ───────────────────────────────────────────────────────────────
// 패드 목록 — 직원은 등록된(활성) 패드와 연결 여부를, 최고관리자는 거기에 아직 쓰지 않은 등록 코드까지 본다.
function getSignPads() {
  var g = _requireStaff_(), now = Date.now(), out = [];
  var sh = _spadSheet_(); if (sh.getLastRow() < 2) return [];
  var busy = {};          // 패드별 '지금 서명을 받는 중'(대기 요청이 살아 있음) — 여러 직원이 같은 패드를 겹쳐 쓰지 않게 목록에 보여 준다
  try {
    var rs = _sreqSheet_(), n = rs.getLastRow();
    if (n >= 2) {
      var hm = _headerMap_(rs), W = Math.max(hm['만료일시'], hm['요청직원명'], hm['패드ID'], hm['상태']) + 1;
      rs.getRange(2, 1, n - 1, W).getValues().forEach(function (v) {
        if (String(v[hm['상태']]) === '대기' && Number(v[hm['만료일시']]) > now) busy[String(v[hm['패드ID']])] = { 사용자: String(v[hm['요청직원명']] || ''), 남은초: Math.ceil((Number(v[hm['만료일시']]) - now) / 1000) };
      });
    }
  } catch (e) {}
  _rows_(sh).forEach(function (r) {
    if (!r['패드ID'] || String(r['활성']).toUpperCase() === 'N') return;
    var paired = !!String(r['토큰지문'] || '').trim(), seen = _spMs_(_spStr_(r['최종접속']));
    var o = { 패드ID: String(r['패드ID']), 이름: String(r['이름'] || ''), 등록됨: paired, 연결: paired && seen > 0 && now - seen < _SPAD_ONLINE_MS_, 최종접속: _spStr_(r['최종접속']).slice(0, 16) };
    var bz = busy[String(r['패드ID'])]; if (bz) { o.사용중 = true; o.사용자 = bz.사용자; o.남은초 = bz.남은초; }
    if (g.superAdmin && !paired && Number(r['코드만료']) > now) { o.등록코드 = _spCode_(r['등록코드']); o.코드남은분 = Math.ceil((Number(r['코드만료']) - now) / 60000); }
    out.push(o);
  });
  return out;
}
function _newPadCode_(rows) {
  var used = {}, now = Date.now(); rows.forEach(function (r) { if (Number(r['코드만료']) > now) used[_spCode_(r['등록코드'])] = 1; });
  for (var i = 0; i < 50; i++) { var c = _randDigits_(6); if (!used[c]) return c; }
  throw new Error('등록 코드를 만들지 못했습니다. 다시 시도하세요.');
}
// 새 패드 등록 — 6자리 코드를 만든다. 패드에서 서명 패드 앱을 열어 이 코드를 한 번 입력하면 연결된다(15분 안, 1회용).
function createSignPad(이름) {
  _requireSuperAdmin_();
  var name = String(이름 || '').trim(); if (!name) return { success: false, message: '패드 이름을 입력하세요(예: 1번 패드 상담실).' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _spadSheet_(), rows = _rows_(sh), code = _newPadCode_(rows), id = nextSeq_('SP');
    _append_(sh, { 패드ID: id, 이름: name, 등록코드: code, 코드만료: Date.now() + _SPAD_CODE_MS_, 토큰지문: '', 등록일시: _nowStr_(), 최종접속: '', 활성: 'Y' });
    return { success: true, 패드ID: id, 등록코드: code, 유효분: _SPAD_CODE_MS_ / 60000 };
  } finally { lock.releaseLock(); }
}
// 이미 등록된 패드를 다시 연결하거나(패드를 바꿨을 때) 만료된 코드를 새로 받는다 — 기존 연결은 끊긴다.
function reissueSignPadCode(패드ID) {
  _requireSuperAdmin_();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _spadSheet_(), rows = _rows_(sh), hit = rows.filter(function (r) { return String(r['패드ID']) === String(패드ID) && String(r['활성']).toUpperCase() !== 'N'; })[0];
    if (!hit) return { success: false, message: '패드를 찾을 수 없습니다.' };
    var code = _newPadCode_(rows);
    _updateRow_(sh, hit._row, { 등록코드: code, 코드만료: Date.now() + _SPAD_CODE_MS_, 토큰지문: '', 최종접속: '' });
    return { success: true, 패드ID: String(패드ID), 등록코드: code, 유효분: _SPAD_CODE_MS_ / 60000 };
  } finally { lock.releaseLock(); }
}
function removeSignPad(패드ID) {
  _requireSuperAdmin_();
  var sh = _spadSheet_(), hit = _rows_(sh).filter(function (r) { return String(r['패드ID']) === String(패드ID); })[0];
  if (!hit) return { success: false, message: '패드를 찾을 수 없습니다.' };
  _updateRow_(sh, hit._row, { 활성: 'N', 토큰지문: '', 등록코드: '', 코드만료: '' });
  return { success: true };
}

// ── 서명 요청 ───────────────────────────────────────────────────────────────
//   info = { 문서종류, 제목, 회원ID, 회원명, 내용(JSON 글자: {title, sub, blocks[]}), 해시(작성 내용 요약 — 서명이 오면 화면이 지금 내용과 같은지 비교) }
function createSignRequest(패드ID, info) {
  var g = _requireStaff_(); info = info || {};
  var content = String(info.내용 || ''); if (!content) return { success: false, message: '패드에 보여 줄 내용이 없습니다.' };
  if (content.length > _SREQ_MAX_CONTENT_) return { success: false, message: '문서가 너무 길어 패드로 보낼 수 없습니다. 노트북에서 직접 서명을 받아 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var psh = _spadSheet_(), pad = _rows_(psh).filter(function (r) { return String(r['패드ID']) === String(패드ID) && String(r['활성']).toUpperCase() !== 'N'; })[0];
    if (!pad) return { success: false, message: '패드를 찾을 수 없습니다. 관리자에게 패드 등록을 요청하세요.' };
    if (!String(pad['토큰지문'] || '').trim()) return { success: false, message: '이 패드는 아직 연결되지 않았습니다(등록 코드를 패드에 입력해야 합니다).' };
    var rsh = _sreqSheet_(), now = Date.now(), rows = _rows_(rsh), keep = now - 2 * 24 * 3600 * 1000;
    // 같은 패드에 다른 직원이 서명을 받는 중이면(대기 요청이 살아 있음) 끼어들지 않는다 — 다른 회원의 문서가 패드에서 사라지거나 섞이는 것을 막는다. 같은 직원이 다시 요청하면 이전 요청을 취소하고 새로 보낸다.
    var me = String((g.employee || {}).직원ID || info.요청직원ID || '');
    var other = rows.filter(function (r) { return String(r['패드ID']) === String(패드ID) && String(r['상태']) === '대기' && Number(r['만료일시']) > now && String(r['요청직원ID'] || '') !== me; })[0];
    if (other) return { success: false, 사용중: true, message: (String(other['요청직원명'] || '다른 직원') + ' 님이 이 패드로 서명을 받는 중입니다. 다른 패드를 고르거나, 끝난 뒤(최대 5분) 다시 요청하세요.') };
    // 같은 직원의 이전 대기 요청은 취소하고, 이틀 지난 요청은 지운다(시트를 작게 유지 — 패드가 4초마다 읽는다).
    rows.forEach(function (r) { if (String(r['패드ID']) === String(패드ID) && String(r['상태']) === '대기') _updateRow_(rsh, r._row, { 상태: '취소', 처리메모: '새 요청으로 대체됨' }); });
    for (var i = rows.length - 1; i >= 0; i--) if (_spMs_(_spStr_(rows[i]['요청일시'])) < keep && !(Number(rows[i]['만료일시']) > now)) rsh.deleteRow(rows[i]._row);
    var emp = g.employee || {}, id = Utilities.getUuid().replace(/-/g, '');
    _append_(rsh, { 요청ID: id, 패드ID: String(패드ID), 상태: '대기', 문서종류: String(info.문서종류 || ''), 문서제목: String(info.제목 || ''), 회원ID: String(info.회원ID || ''), 회원명: String(info.회원명 || ''),
      요청직원ID: String(emp.직원ID || info.요청직원ID || ''), 요청직원명: String(emp.이름 || info.요청직원명 || ''), 요청일시: _nowStr_(), 만료일시: now + _SREQ_TTL_MS_, 내용JSON: content, 내용해시: String(info.해시 || '') });
    return { success: true, 요청ID: id, 만료: now + _SREQ_TTL_MS_, 패드이름: String(pad['이름'] || ''), 연결: _spMs_(_spStr_(pad['최종접속'])) > now - _SPAD_ONLINE_MS_ };
  } finally { lock.releaseLock(); }
}
// 직원 화면이 몇 초마다 부른다 — 상태만 돌려주고, 서명이 왔을 때만 서명 이미지를 싣는다.
function getSignRequest(요청ID) {
  _requireStaff_();
  var id = String(요청ID || ''); if (id.length < 20) return { 상태: '없음' };
  var sh = _sreqSheet_(), n = sh.getLastRow(); if (n < 2) return { 상태: '없음' };
  var hm = _headerMap_(sh), ids = sh.getRange(2, hm['요청ID'] + 1, n - 1, 1).getValues(), row = -1;
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === id) { row = i + 2; break; }
  if (row < 0) return { 상태: '없음' };
  var v = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], st = String(v[hm['상태']]), exp = Number(v[hm['만료일시']]);
  if (st === '대기' && exp <= Date.now()) return { 상태: '만료' };
  var out = { 상태: st, 메모: String(v[hm['처리메모']] || '') };
  if (st === '서명완료') { out.서명 = String(v[hm['서명']] || ''); out.서명일시 = _spStr_(v[hm['서명일시']]); out.해시 = String(v[hm['내용해시']] || ''); }
  return out;
}
function cancelSignRequest(요청ID) {
  _requireStaff_();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _sreqSheet_(), hit = _rows_(sh).filter(function (r) { return String(r['요청ID']) === String(요청ID); })[0];
    if (!hit) return { success: false, message: '요청을 찾을 수 없습니다.' };
    if (String(hit['상태']) === '대기') _updateRow_(sh, hit._row, { 상태: '취소', 처리메모: '직원이 취소' });
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 서명 패드 앱 주소 — 관리자 화면 안내용(스크립트 속성 SIGNPAD_URL). 편집기에서 설정_서명패드주소('https://script.google.com/…/exec') 로 한 번 넣는다.
function getSignPadUrl() { _requireStaff_(); return { 주소: _prop_('SIGNPAD_URL', '') }; }
function 설정_서명패드주소(url) {
  _requireSuperAdmin_();
  var u = String(url || '').trim();
  if (u && !/^https:\/\/script\.google\.com\//.test(u)) throw new Error('script.google.com 주소를 넣어 주세요.');
  PropertiesService.getScriptProperties().setProperty('SIGNPAD_URL', u);
  return { success: true, 주소: u || '(지움)' };
}

