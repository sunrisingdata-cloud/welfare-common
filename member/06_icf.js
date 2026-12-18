// ============================================================================
// ICF 자기점검 (2026-12-07, 사용자 확정) — 옛 별도 앱을 내 기록에 합쳤다. 56문항은 06_icf_questions.js.
//   · 폰: 내 기록에 연결(코드+PIN)한 회원이 로그인한 세션(mses:)으로 한다. 생년월일 확인은 이 세션 확인으로 바뀌었다.
//   · 기관 기기(태블릿·PC): 직원이 서비스기록 [업무 PC 관리]에서 만든 코드로 등록(업무PC·업무PC코드 시트 재사용, 서비스기록 88_member_work.js). 열쇠는 앱마다 따로라 내 기록에서 코드를 한 번 더 넣는다.
//     화면 = 명단(앱 사용 중 + 연결 폰 있는 회원의 ID·이름) → 그 회원의 숫자 4자리 → ICF 점검만. PIN 틀림은 폰과 같은 '실패횟수'로 합쳐 세고 5번이면 잠김(직원이 풂).
//     평일 08~19시(서울)만, 기기당 10분 10번·하루 30번. 세션은 폰(mses:)과 다른 이름표 mctr: — _sess_(01_auth.js)는 mses: 만 읽으므로 문서·PDF·첫 화면·일지·소감은 기관 세션이 자동 거절된다(핵심 방어).
//   · 같은 시트: ICF자기점검(결과)·ICF임시저장(회원당 1건, 30일). 머리글은 서비스기록 74_icf.js _icfHeaders_ 와 같아야 한다 — 바꿀 땐 두 곳(시험이 비교한다).
//   안전: 회원ID 는 세션에서만(기관 모드의 명단 선택은 로그인 때만) · 응답은 문항 번호 키·0~3 정수만 · 이름·생년월일을 화면·로그에 내보내지 않는다(ID 만).
// ============================================================================
var ICF_SHEET_ = 'ICF자기점검', ICF_DRAFT_SHEET_ = 'ICF임시저장', ICF_DRAFT_HEAD_ = ['회원ID', '응답JSON', '메모', '저장일시'], ICF_DRAFT_DAYS_ = 30;
var CPC_SHEET_ = '업무PC', CPC_HEAD_ = ['기기ID', '이름', '토큰지문', '등록일시', '등록직원ID', '최종접속', '활성', '끊은일시', '끊은직원ID'];          // 서비스기록 88_member_work.js _WKP_HEAD_ 와 같아야 한다
var CPCC_SHEET_ = '업무PC코드', CPCC_HEAD_ = ['코드ID', '코드', '만료', '사용여부', '발급직원ID', '발급일시', 'PC이름'];          // 같음 _WKC_HEAD_
var CENTER_IDLE_MS_ = 180000, CENTER_KEEP_S_ = 900;
var MSG_CHOURS_ = '기관 기기에서는 평일 오전 8시부터 오후 7시까지 쓸 수 있어요.';
var MSG_CPC_REVOKED_ = '이 기기의 등록이 끊어졌어요. 직원에게 새 등록 코드를 받아 주세요.';
var MSG_CNOPHONE_ = '선택한 회원으로는 들어갈 수 없어요. 목록에서 다시 골라 주세요.';
var MSG_CMANY_ = '이 기기에서 시도가 너무 많아요. 잠시 뒤 다시 해 주세요.';

function _nowMs_() { return Date.now(); }
function _todayYmd_() { return Utilities.formatDate(new Date(_nowMs_()), 'Asia/Seoul', 'yyyy-MM-dd'); }
// 서울 시간 기준 평일 08:00~18:59 (공휴일은 가리지 않는다 — 회원 업무 앱 01_work.js 와 같은 규칙)
function _centerHoursOk_() { var k = new Date(_nowMs_() + 9 * 3600e3), d = k.getUTCDay(), h = k.getUTCHours(); return d >= 1 && d <= 5 && h >= 8 && h < 19; }
function _dateSafe_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : v; }
function _dtStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : (v == null ? '' : String(v)); }
// 시도 횟수(넘으면 false). 시간을 sec 초 칸으로 나눠 칸마다 새로 센다. shortcut: 구글 캐시는 최대 6시간 보관이라 하루 칸은 6시간 안에 한 번도 안 불리면 다시 센다 — 더 엄격히 하려면 시트에 센다.
function _icfLimit_(key, max, sec) {
  var c = CacheService.getScriptCache(), k = key + ':' + Math.floor(_nowMs_() / (sec * 1000)), n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), Math.min(sec, 21600));
  return n <= max;
}

function _icfActive_(st) { var s = String(st == null ? '' : st).trim(); return s === '등록' || s === '이용중' || s === ''; }
// 회원 한 명(등록 중일 때만) → { 이름 } | null. 회원기초정보 전체를 읽지 않고 회원ID 칸에서 줄을 찾는다.
function _icfMember_(회원ID) {
  var sh = _ss_().getSheetByName('회원기초정보'); if (!sh || sh.getLastRow() < 2) return null;
  var n = sh.getLastRow() - 1, hm = _headerMap_(sh), ids = _colVals_(sh, hm, '회원ID', n), id = String(회원ID == null ? '' : 회원ID).trim();
  if (!ids || !id || hm['이름'] == null) return null;
  for (var i = 0; i < n; i++) {
    if (String(ids[i][0]).trim() !== id) continue;
    if (hm['이용상태'] != null && !_icfActive_(sh.getRange(i + 2, hm['이용상태'] + 1).getValue())) return null;
    return { 이름: String(sh.getRange(i + 2, hm['이름'] + 1).getValue() || '').trim() };
  }
  return null;
}

// ── 결과·임시저장 시트 ─────────────────────────────────────────────────────
// 환경요인 문항은 긍정(Q{No})·부정(Q{No}_neg)을 같은 0~3 척도로 따로 받는다 — 서비스기록 74_icf.js 와 같은 열 구성
function _icfHeaders_() {
  var h = ['기록ID', '회원ID', '회원명', '작성일'];
  ICF_문항_.forEach(function (q) { h.push('Q' + q.No); if (q.유형 === '환경') h.push('Q' + q.No + '_neg'); });
  h.push('메모', '제출일시');
  return h;
}
var _ICF_COLS_OK_ = false;
function _icfResultSheet_() {
  var sh = _ensureSheet_(ICF_SHEET_, _icfHeaders_());
  if (!_ICF_COLS_OK_) {          // 이미 만들어져 있던 시트에 빠진 열(_neg)이 있으면 오른쪽에 덧붙인다(자료는 그대로)
    var last = sh.getLastColumn(), have = last ? sh.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    var add = _icfHeaders_().filter(function (h) { return have.indexOf(h) < 0; });
    if (add.length) sh.getRange(1, have.length + 1, 1, add.length).setValues([add]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    _ICF_COLS_OK_ = true;
  }
  return sh;
}
function _icfDraftSheet_() { return _ensureSheet_(ICF_DRAFT_SHEET_, ICF_DRAFT_HEAD_); }
function _cpcSheet_() { return _ensureSheet_(CPC_SHEET_, CPC_HEAD_); }
function _cpccSheet_() { return _ensureSheet_(CPCC_SHEET_, CPCC_HEAD_); }

// 응답 거르기 — 문항 번호 키(환경요인은 _neg 도)와 0~3 정수만
function _icfClean_(응답) {
  var ok = {}, out = {}; ICF_문항_.forEach(function (q) { ok[String(q.No)] = 1; if (q.유형 === '환경') ok[q.No + '_neg'] = 1; });
  if (!응답 || typeof 응답 !== 'object') return out;
  Object.keys(응답).forEach(function (k) { var v = 응답[k]; if (ok[k] && (typeof v === 'number' || typeof v === 'string') && /^[0-3]$/.test(String(v))) out[k] = Number(v); });
  return out;
}
function _icfDraftRow_(회원ID) { var hit = null; _rowsOf_(_icfDraftSheet_()).forEach(function (r) { if (String(r['회원ID']).trim() === 회원ID) hit = r; }); return hit; }
function _icfDraftOf_(회원ID) {          // 없거나 30일이 지났으면 null(지난 것은 버린다)
  var r = _icfDraftRow_(회원ID); if (!r) return null;
  var at = _dtStr_(r['저장일시']), t = new Date(at.replace(' ', 'T') + '+09:00').getTime();
  if (t && _nowMs_() - t > ICF_DRAFT_DAYS_ * 86400000) { _icfDeleteDraft_(회원ID); return null; }
  return { 응답: _json_(r['응답JSON'], {}), 메모: String(r['메모'] || ''), 저장일시: at };
}
function _icfDeleteDraft_(회원ID) {
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { var cur = _icfDraftRow_(회원ID); if (cur) _icfDraftSheet_().deleteRow(cur._row); } finally { lock.releaseLock(); }
}
// 점검일 → { ymd } | { err } (형식·실제 날짜·범위 2026-01-01 ~ 오늘+1년, 비면 오늘)
function _icfPickDate_(raw) {
  var today = _todayYmd_(), v = String(raw == null ? '' : raw).trim();
  if (!v) return { ymd: today };
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return { err: '점검일 형식이 맞지 않아요.' };
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return { err: '없는 날짜예요.' };
  var max = new Date(_nowMs_()); max.setFullYear(max.getFullYear() + 1);
  if (v < '2026-01-01' || d > max) return { err: '점검일은 2026-01-01부터 오늘로부터 1년 뒤까지만 고를 수 있어요.' };
  return { ymd: v };
}

// ── 기관 기기 등록 — 직원이 만든 6자리 코드(15분·1회용). 코드 시트는 회원 업무 앱과 같다 ──────────────────────
function memCenterRegister(code) {
  if (!_centerHoursOk_()) return { success: false, 시간밖: true, message: MSG_CHOURS_ };
  code = String(code == null ? '' : code).replace(/\D/g, '');
  if (code.length !== 6) return { success: false, message: '등록 코드 6자리를 숫자로 입력해 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _cpccSheet_(), now = _nowMs_(), hit = null;
    _rowsOf_(sh).forEach(function (r) { var st = String(r['사용여부']).toUpperCase(); if (_code6_(r['코드']) === code && st !== 'Y' && st !== 'X' && Number(r['만료']) > now) hit = r; });
    // 맞는 코드는 늘 받는다(누가 틀린 코드를 쏟아부어도 직원의 등록을 막지 못하게, 2026-12-07 보안 점검) — 틀린 시도만 세어 넘으면 같은 거절 문구
    if (!hit && !_icfLimit_('creg:bad', 20, 600)) {          // 틀린 시도가 10분에 20번을 넘으면 열려 있는 등록 코드를 모두 지운다 — 맞힐 확률을 묶어 둔다(새 코드는 직원이 다시 만든다)
      _rowsOf_(sh).forEach(function (r) { var st = String(r['사용여부']).toUpperCase(); if (st !== 'Y' && st !== 'X') _setCells_(sh, r._row, { 사용여부: 'X' }); });
      return { success: false, message: '시도가 너무 많아 열려 있던 등록 코드를 모두 지웠어요. 잠시 뒤 직원에게 새 코드를 받아 주세요.' };
    }
    if (!hit) return { success: false, message: '등록 코드가 맞지 않거나 시간이 지났어요. 직원에게 새 코드를 받아 주세요.' };
    _setCells_(sh, hit._row, { 사용여부: 'Y' });
    var name = String(hit['PC이름'] || '').replace(/\s+/g, ' ').replace(/^[\s=+\-@]+/, '').trim().slice(0, 30) || '기관 기기';          // 이름은 직원이 코드를 만들 때 정한 것만(화면 입력은 받지 않는다 — 수식 주입 방지)
    var token = _rand_(64), did = _rand_(20), nowS = _nowStr_();
    _cpcSheet_().appendRow([did, name, _sha_(token), nowS, String(hit['발급직원ID'] || ''), nowS, 'Y', '', '']);          // 열쇠 원문은 저장하지 않는다(지문만)
    _log_('', '기관기기등록', '', did, '');
    return { success: true, c: token, 이름: name };
  } finally { lock.releaseLock(); }
}
function _cpcByToken_(c) {
  c = String(c || ''); if (c.length < 40 || c.length > 100) return null;
  var fp = _sha_(c), hit = null; _rowsOf_(_cpcSheet_()).forEach(function (r) { if (String(r['토큰지문']) === fp && String(r['활성']).toUpperCase() === 'Y') hit = r; });
  return hit;
}
function _cpcById_(id) { var hit = null; _rowsOf_(_cpcSheet_()).forEach(function (r) { if (String(r['기기ID']) === String(id) && String(r['활성']).toUpperCase() === 'Y') hit = r; }); return hit; }
// 시간·열쇠 확인 → { pc, id } | { fail }. 직원이 끊으면 바로 막힌다(요청마다 다시 본다)
function _cgate_(c) {
  if (!_centerHoursOk_()) return { fail: { success: false, 시간밖: true, message: MSG_CHOURS_ } };
  var pc = _cpcByToken_(c);
  if (!pc) { _icfLimit_('cbadtoken', 300, 600); return { fail: { success: false, 기기끊김: true, message: MSG_CPC_REVOKED_ } }; }
  return { pc: pc, id: String(pc['기기ID']) };
}
// 이 회원의 연결된 폰(활성 기기) 줄 — PIN·실패횟수는 폰과 같은 줄을 쓴다
function _devOfMember_(회원ID) { var hit = null; _rowsOf_(_devSheet_()).forEach(function (r) { if (String(r['회원ID']).trim() === String(회원ID).trim() && String(r['활성']).toUpperCase() === 'Y') hit = r; }); return hit; }
// 명단 — 앱 사용 중 + 연결된 폰(또는 기관 기기 전용 등록)이 있는 등록 회원의 ID·이름뿐(생년월일·문서 없음)
function _centerRoster_() {
  var app = {}, dev = {}, out = [];
  _rowsOf_(_appSheet_()).forEach(function (r) { if (String(r['상태']) === '사용') app[String(r['회원ID']).trim()] = 1; });
  _rowsOf_(_devSheet_()).forEach(function (r) { if (String(r['활성']).toUpperCase() === 'Y') dev[String(r['회원ID']).trim()] = 1; });
  var sh = _ss_().getSheetByName('회원기초정보'); if (!sh || sh.getLastRow() < 2) return out;
  var n = sh.getLastRow() - 1, hm = _headerMap_(sh), ids = _colVals_(sh, hm, '회원ID', n), nm = _colVals_(sh, hm, '이름', n), st = _colVals_(sh, hm, '이용상태', n);
  if (!ids || !nm) return out;
  for (var i = 0; i < n; i++) {
    var id = String(ids[i][0]).trim(), name = String(nm[i][0] || '').trim();
    if (id && name && app[id] && dev[id] && (!st || _icfActive_(st[i][0]))) out.push({ id: id, 이름: name });
  }
  out.sort(function (a, b) { return a.이름.localeCompare(b.이름); });
  return out;
}
function memCenterStart(c) {
  var g = _cgate_(c); if (g.fail) return g.fail;
  _setCells_(_cpcSheet_(), g.pc._row, { 최종접속: _nowStr_() });
  return { success: true, PC이름: String(g.pc['이름'] || ''), 명단: _centerRoster_() };
}
// 회원을 고르고 숫자 4자리 — 실패횟수·잠김은 폰과 같은 줄에서 합쳐 센다(5번이면 잠김, 자동 해제 없음, 직원이 푼다)
function memCenterLogin(c, 회원ID, pin) {
  var g = _cgate_(c); if (g.fail) return g.fail;
  if (!_okPin_(pin)) return { success: false, message: '비밀번호는 숫자 4자리입니다.' };
  if (!_icfLimit_('clog10:' + g.id, 10, 600) || !_icfLimit_('clogday:' + g.id, 30, 86400)) return { success: false, message: MSG_CMANY_ };          // 기기당 10분 10번·하루 30번
  var member = String(회원ID == null ? '' : 회원ID).trim();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var dev = member ? _devOfMember_(member) : null;
    if (!dev || !_appActive_(member) || !_icfMember_(member)) return { success: false, message: MSG_CNOPHONE_ };          // 없는 회원·폰 없음·중지는 같은 말(찔러 보기 방지)
    var dsh = _devSheet_();
    if (String(dev['잠김']).toUpperCase() === 'Y') return { success: false, 잠김: true, message: MSG_LOCKED_ };
    if (_sha_(String(dev['솔트']) + ':' + pin) !== String(dev['비밀번호지문'])) {
      var fails = (Number(dev['실패횟수']) || 0) + 1, locked = fails >= PIN_FAILS_MAX_;
      _setCells_(dsh, dev._row, { 실패횟수: fails, 잠김: locked ? 'Y' : '' });
      _log_(member, locked ? '잠김' : '비밀번호틀림', '', g.id, '기관기기 ' + fails + '회');
      return locked ? { success: false, 잠김: true, message: MSG_LOCKED_ } : { success: false, 남은횟수: PIN_FAILS_MAX_ - fails, message: '비밀번호가 맞지 않아요. (남은 기회 ' + (PIN_FAILS_MAX_ - fails) + '번)' };
    }
    _setCells_(dsh, dev._row, { 실패횟수: 0 });          // 폰의 최종접속은 건드리지 않는다
    _log_(member, '기관로그인', '', g.id, '');
    return { success: true, session: _newCenterSession_(member, g.id), 이름: _icfMember_(member).이름 };
  } finally { lock.releaseLock(); }
}

// ── 폰 없는 회원을 기관 기기에서 처음 등록(2026-12-09, 사용자 결정 '기관 태블릿 전용 회원') ─────────────────────────
//   직원이 서비스기록 회원 앱 카드에서 만든 **같은 연결 코드**(6자리·15분·1회용)를 기관 기기의 [처음 하는 회원]에 넣고 숫자 4자리를 정한다.
//   회원앱기기에 줄을 만들되 토큰지문 = CENTER_ONLY_(SHA 값이 아니므로 어떤 폰 열쇠와도 맞지 않는다) → 폰 로그인·문서 보기는 불가, 기관 기기 ICF 만.
//   회원당 활성 기기 1대 원칙 그대로 — 이미 폰이 연결돼 있으면 그 폰은 끊긴다(직원이 코드를 만들어 준 경우에만 생기는 일). 나중에 폰을 연결하면 이 줄이 끊긴다.
var CENTER_ONLY_ = 'CENTER-ONLY';
function memCenterPair(c, code, pin) {
  var g = _cgate_(c); if (g.fail) return g.fail;
  code = String(code == null ? '' : code).replace(/\D/g, '');
  if (code.length !== 6) return { success: false, message: '연결 코드 6자리를 숫자로 입력해 주세요.' };
  if (!_okPin_(pin)) return { success: false, message: '비밀번호는 숫자 4자리입니다.' };
  if (!_icfLimit_('cpair10:' + g.id, 10, 600)) return { success: false, message: MSG_CMANY_ };          // 기기당 10분 10번
  try { _throttle_('mpair:all', 30, 600); } catch (e) { return { success: false, message: MSG_CMANY_ }; }          // 폰 연결(memPair)과 같은 전체 제한 — 코드 맞히기를 묶어 둔다(던지면 화면이 '인터넷 확인'으로 잘못 알리므로 문구로)
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _codeSheet_(), now = Date.now(), hit = null;
    _rowsOf_(sh).forEach(function (r) { var st = String(r['사용여부']).toUpperCase(); if (_code6_(r['코드']) === code && st !== 'Y' && st !== 'X' && Number(r['만료']) > now) hit = r; });
    if (!hit) return { success: false, message: '연결 코드가 맞지 않거나 시간이 지났어요. 직원에게 새 코드를 받아 주세요.' };
    var member = String(hit['회원ID']).trim();
    if (!_appActive_(member) || !_icfMember_(member)) return { success: false, message: MSG_STOPPED_ };
    _setCells_(sh, hit._row, { 사용여부: 'Y' });
    var dsh = _devSheet_(), nowS = _nowStr_();
    _rowsOf_(dsh).forEach(function (r) { if (String(r['회원ID']).trim() === member && String(r['활성']).toUpperCase() === 'Y') _setCells_(dsh, r._row, { 활성: 'N', 끊은일시: nowS, 끊은사유: '기관 기기 전용으로 연결' }); });
    var salt = _rand_(16), did = _rand_(20);
    dsh.appendRow([did, member, CENTER_ONLY_, salt, _sha_(salt + ':' + pin), 0, '', nowS, nowS, 'Y', '', '']);
    _log_(member, '기관전용연결', '', did, '기관기기 ' + g.id);
    return { success: true, session: _newCenterSession_(member, g.id), 이름: _icfMember_(member).이름 };
  } finally { lock.releaseLock(); }
}

// ── 기관 세션(mctr:) — 3분 무조작이면 서버도 닫는다. 쓸 때마다 시간·기관 기기·회원의 폰 연결·앱 사용을 다시 본다 ──
function _newCenterSession_(회원ID, 기기ID) {
  var sid = _rand_(40);
  CacheService.getScriptCache().put('mctr:' + sid, JSON.stringify({ m: String(회원ID), c: String(기기ID), t: _nowMs_() }), CENTER_KEEP_S_);
  return sid;
}
function _csess_(sid) {
  sid = String(sid || ''); if (sid.length < 30 || sid.length > 60) return { bad: MSG_RELOCK_ };
  var ca = CacheService.getScriptCache(), raw = ca.get('mctr:' + sid), s = null;
  if (!_centerHoursOk_()) { ca.remove('mctr:' + sid); return { bad: MSG_CHOURS_, hours: true }; }
  try { s = raw ? JSON.parse(raw) : null; } catch (e) {}
  if (!s) return { bad: MSG_RELOCK_ };
  if (_nowMs_() - Number(s.t) > CENTER_IDLE_MS_) { ca.remove('mctr:' + sid); return { bad: MSG_RELOCK_ }; }
  if (!_cpcById_(s.c)) { ca.remove('mctr:' + sid); return { bad: MSG_CPC_REVOKED_, pcRevoked: true }; }
  if (!_devOfMember_(s.m) || !_appActive_(s.m)) { ca.remove('mctr:' + sid); return { bad: MSG_CNOPHONE_ }; }
  s.t = _nowMs_(); ca.put('mctr:' + sid, JSON.stringify(s), CENTER_KEEP_S_);
  return { m: s.m, d: s.c, center: true };
}
// ICF 함수는 폰(mses:)·기관(mctr:) 세션 둘 다 받는다. 폰은 쓰는 동안 10분(일지 쓰기와 같게), 기관은 3분.
function _icfWho_(session) {
  var sid = String(session || '');
  if (CacheService.getScriptCache().get('mctr:' + sid)) return _csess_(sid);
  var s = _sess_(sid, true); return s.bad ? s : { m: s.m, d: s.d, center: false };
}
function _icfBad_(w) { return { success: false, 잠김세션: true, message: w.bad, 끊김: !!w.revoked, 중지: !!w.stopped, 기기끊김: !!w.pcRevoked, 시간밖: !!w.hours }; }

// ── ICF 점검 ────────────────────────────────────────────────────────────
function memIcfStart(session) {
  var w = _icfWho_(session); if (w.bad) return _icfBad_(w);
  var m = _icfMember_(w.m); if (!m) return { success: false, message: '회원 정보를 찾을 수 없어요. 직원에게 문의해 주세요.' };
  return { success: true, 이름: m.이름, 문항: ICF_문항_, 척도_능력: ICF_척도_능력_, 척도_환경: ICF_척도_환경_, draft: _icfDraftOf_(w.m), 오늘: _todayYmd_(), 기관: !!w.center };
}
// 임시저장(덮어쓰기). 비어 있으면 쓰지 않고 세션만 이어 준다(기관 화면이 3분 안 끊기게 부르는 용도)
function memIcfSave(session, 응답, 메모) {
  var w = _icfWho_(session); if (w.bad) return _icfBad_(w);
  var clean = _icfClean_(응답), n = Object.keys(clean).length, memo = _cleanText_(메모, TEXT_MAX_);
  if (!n && !memo) return { success: true, 건수: 0 };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _icfDraftSheet_(), cur = _icfDraftRow_(w.m), vals = [w.m, JSON.stringify(clean), memo, _nowStr_()];
    if (cur) sh.getRange(cur._row, 1, 1, vals.length).setValues([vals]); else sh.appendRow(vals);
  } finally { lock.releaseLock(); }
  return { success: true, 건수: n };
}
// data = { 응답, 메모, 작성일(점검일, 비면 오늘) }. 같은 날 두 번은 막는다. 기관 세션은 제출하면 바로 끝난다.
function memIcfSubmit(session, data) {
  var w = _icfWho_(session); if (w.bad) return _icfBad_(w);
  data = data && typeof data === 'object' ? data : {};
  var m = _icfMember_(w.m); if (!m) return { success: false, message: '회원 정보를 찾을 수 없어요. 직원에게 문의해 주세요.' };
  var 응답 = _icfClean_(data.응답);
  var 누락 = ICF_문항_.filter(function (q) { return q.필수 && (응답[q.No] === undefined || (q.유형 === '환경' && 응답[q.No + '_neg'] === undefined)); });
  if (누락.length) return { success: false, message: '필수 문항 ' + 누락.length + '개가 비어 있어요. (예: ' + 누락[0].No + '번)' };
  var res, lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var out = _icfResultSheet_(), 점검 = _icfPickDate_(data.작성일); if (점검.err) return { success: false, message: 점검.err };
    var 날 = 점검.ymd, n = out.getLastRow() - 1, hm = _headerMap_(out), ids = n > 0 ? _colVals_(out, hm, '회원ID', n) : null, dts = n > 0 ? _colVals_(out, hm, '작성일', n) : null;
    for (var i = 0; ids && dts && i < n; i++) if (String(ids[i][0]).trim() === w.m && String(_dateSafe_(dts[i][0])) === 날) return { success: false, message: (날 === _todayYmd_() ? '오늘' : 날 + ' 날짜로') + ' 이미 제출하셨어요. 다시 하시려면 담당 직원에게 문의하세요.' };
    var stamp = _nowStr_().replace(/\D/g, ''), id = 'ICFR-' + stamp.slice(0, 8) + '-' + stamp.slice(8) + '-' + _rand_(4).toUpperCase();          // 같은 초 충돌 방지로 무작위 4글자
    var row = { 기록ID: id, 회원ID: w.m, 회원명: m.이름, 작성일: 날, 메모: _cleanText_(data.메모, TEXT_MAX_), 제출일시: _nowStr_() };
    ICF_문항_.forEach(function (q) { row['Q' + q.No] = 응답[q.No] === undefined ? '' : 응답[q.No]; if (q.유형 === '환경') row['Q' + q.No + '_neg'] = 응답[q.No + '_neg'] === undefined ? '' : 응답[q.No + '_neg']; });
    var vals = Object.keys(hm).map(function () { return ''; }); Object.keys(row).forEach(function (k) { if (hm[k] != null) vals[hm[k]] = row[k]; });
    out.appendRow(vals);
    _log_(w.m, 'ICF제출', id, w.d, w.center ? '기관기기' : '');
    res = { success: true, 회원명: m.이름 };
  } finally { lock.releaseLock(); }
  try { _icfDeleteDraft_(w.m); } catch (e) {}          // 제출했으면 임시저장은 지운다(락을 푼 뒤에)
  if (w.center) CacheService.getScriptCache().remove('mctr:' + String(session));          // 제출 즉시 세션 끝
  return res;
}
