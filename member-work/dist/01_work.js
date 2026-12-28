// ============================================================================
// 회원 업무 서버 — rpc 허용목록 5개 + PC 등록(wkRegister) · 시작(wkStart) · 열기(wkLoad) · 저장·보내기(wkSave) · 버리기(wkDiscard)
//   access:ANYONE 이라 브라우저 콘솔에서 google.script.run 으로 전역 함수를 직접 부를 수 있다 → 밖에 나가는 이름은 아래 허용목록뿐, 나머지는 전부 이름 끝에 _ 를 붙인다.
//   모든 요청(등록 포함)은 이용 시간(평일 08~19시, 서울)을 먼저 본다. 열쇠가 있는 요청은 지문·활성도 매번 다시 본다 — 직원이 끊으면 바로 막힌다.
//   상태: 작성중 → 보냄 → 반영(직원이 서비스기록에서 열어 제출) / 취소. 보낸 뒤에는 이 앱에서 고칠 수 없다.
// ============================================================================
var _RPC_ALLOW_LIST_ = ['wkRegister', 'wkStart', 'wkLoad', 'wkSave', 'wkDiscard'];
function rpc(fn, args) {
  var name = String(fn || '');
  if (!name || name.charAt(0) === '_' || _RPC_ALLOW_LIST_.indexOf(name) < 0) throw new Error('허용되지 않은 요청입니다: ' + name);
  var f = globalThis[name];
  if (typeof f !== 'function') throw new Error('알 수 없는 요청입니다: ' + name);
  return f.apply(null, args || []);
}

var WK_KINDS_ = ['소그룹', '전체', '기타'];
var WK_SHORT_ = 200, WK_LONG_ = 4000, WK_SOGAM_ = 1000, WK_PEOPLE_ = 80, WK_ALL_ = 45000, WK_SUGGEST_ = 20;
var WK_SAVE_MAX_ = 60, WK_SAVE_SEC_ = 600, WK_SEND_DAY_ = 30, WK_OPEN_MAX_ = 50, WK_CODE_BAD_MAX_ = 20, WK_CODE_BAD_SEC_ = 600, WK_RESUME_DAYS_ = 7;
var MSG_HOURS_ = '회원 업무는 평일 오전 8시부터 오후 7시까지 쓸 수 있어요.';
var MSG_REVOKED_ = '이 PC 의 등록이 끊어졌어요. 직원에게 새 등록 코드를 받아 주세요.';
// 서울 시간 기준 평일 08:00~18:59 (공휴일은 가리지 않는다)
function _nowMs_() { return Date.now(); }
function _hoursOk_() { var k = new Date(_nowMs_() + 9 * 3600e3), d = k.getUTCDay(), h = k.getUTCHours(); return d >= 1 && d <= 5 && h >= 8 && h < 19; }
function _todayKst_() { return new Date(_nowMs_() + 9 * 3600e3).toISOString().slice(0, 10); }

// 열쇠 → 활성 PC 줄
function _pcByToken_(token) {
  token = String(token || ''); if (token.length < 40 || token.length > 100) return null;
  var fp = _sha_(token), hit = null;
  _rowsOf_(_pcSheet_()).forEach(function (r) { if (String(r['토큰지문']) === fp && String(r['활성']).toUpperCase() === 'Y') hit = r; });
  return hit;
}
// 시간·열쇠 확인 → { pc } 또는 { fail: 화면에 돌려줄 값 }
function _gate_(token) {
  if (!_hoursOk_()) return { fail: { success: false, 시간밖: true, message: MSG_HOURS_ } };
  var pc = _pcByToken_(token);
  if (!pc) { _throttle_('wk:badtoken', 300, 600); return { fail: { success: false, 끊김: true, message: MSG_REVOKED_ } }; }
  return { pc: pc, id: String(pc['기기ID']) };
}

// ── PC 등록 ─────────────────────────────────────────────────────────────
function wkRegister(code, 이름) {
  if (!_hoursOk_()) return { success: false, 시간밖: true, message: MSG_HOURS_ };
  code = String(code == null ? '' : code).replace(/\D/g, '');
  if (code.length !== 6) return { success: false, message: '등록 코드 6자리를 숫자로 입력해 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _codeSheet_(), now = _nowMs_(), hit = null;
    _rowsOf_(sh).forEach(function (r) { var st = String(r['사용여부']).toUpperCase(); if (_code6_(r['코드']) === code && st !== 'Y' && st !== 'X' && Number(r['만료']) > now) hit = r; });
    // 맞는 코드는 늘 받는다(틀린 코드를 쏟아부어도 직원 등록을 막지 못하게, 2026-12-07 보안 점검) — 틀린 시도만 센다
    if (!hit) {
      try { _throttle_('wkreg:bad', WK_CODE_BAD_MAX_, WK_CODE_BAD_SEC_); }
      catch (e) {          // 틀린 시도가 넘치면 열려 있는 등록 코드를 모두 지운다 — 맞힐 확률을 묶어 둔다(새 코드는 직원이 다시 만든다)
        _rowsOf_(sh).forEach(function (r) { var st = String(r['사용여부']).toUpperCase(); if (st !== 'Y' && st !== 'X') _setCells_(sh, r._row, { 사용여부: 'X' }); });
        throw e;
      }
      return { success: false, message: '등록 코드가 맞지 않거나 시간이 지났어요. 직원에게 새 코드를 받아 주세요.' };
    }
    _setCells_(sh, hit._row, { 사용여부: 'Y' });
    var name = String(hit['PC이름'] || '').replace(/\s+/g, ' ').replace(/^[\s=+\-@]+/, '').trim().slice(0, 30) || 'PC';          // 이름은 직원이 코드를 만들 때 정한 것만 쓴다(PC 쪽 입력은 받지 않음 — 수식 주입 방지, 2026-12-07)
    var token = _rand_(64), did = _rand_(20), nowS = _nowStr_();
    _pcSheet_().appendRow([did, name, _sha_(token), nowS, String(hit['발급직원ID'] || ''), nowS, 'Y', '', '']);          // 열쇠 원문은 저장하지 않는다(지문만)
    return { success: true, token: token, 이름: name };
  } finally { lock.releaseLock(); }
}

// ── 시작 — 화면 설정·회원 명단·이 PC 에서 쓰던 글 ─────────────────────────────
function _isActiveMember_(st) { var s = String(st == null ? '' : st).trim(); return s === '' || s === '등록' || s === '이용중'; }
function _flag_(v) { return String(v).toUpperCase() === 'Y'; }
// 쓸 수 있는 소그룹 프로그램 — 직원만 참석하는 프로그램은 뺀다
function _programs_() {
  var sh = _ss_().getSheetByName('프로그램'); if (!sh) return [];
  return _rowsOf_(sh).filter(function (r) {
    return r['프로그램코드'] && String(r['활성']).toUpperCase() !== 'N' && String(r['참석대상'] || '').split(',').map(function (x) { return x.trim(); }).indexOf('직원') < 0;
  }).map(function (r) {
    return { 코드: String(r['프로그램코드']), 명: String(r['프로그램명'] || ''), 대분류: String(r['대분류'] || ''),
      flags: { 개인소감: _flag_(r['F_개인소감']), 주제: _flag_(r['F_주제']), 평가: _flag_(r['F_평가']), 향후계획: _flag_(r['F_향후계획']), 세부내용: _flag_(r['F_세부내용']), 목표: _flag_(r['F_목표']),
        안건: _flag_(r['F_안건']), 논의내용: _flag_(r['F_논의내용']), 결정사항: _flag_(r['F_결정사항']), 시간: _flag_(r['F_시간']), 제목: _flag_(r['제목여부']) } };
  });
}
function _roster_() {
  var sh = _ss_().getSheetByName('회원기초정보'); if (!sh) return [];
  return _rowsOf_(sh).filter(function (r) { return String(r['회원ID'] || '').trim() && String(r['이름'] || '').trim() && _isActiveMember_(r['이용상태']); })
    .map(function (r) { return { 회원ID: String(r['회원ID']).trim(), 이름: String(r['이름']).trim() }; });
}
// 내용 칸은 크므로 기기ID·상태 칸에서 내 줄을 찾은 뒤 그 줄만 읽는다
function _myWork_(기기ID, states) {
  var sh = _workSheet_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  var hm = _headerMap_(sh), dev = _colVals_(sh, hm, '기기ID', n), st = _colVals_(sh, hm, '상태', n), width = sh.getLastColumn(), out = [];
  for (var i = 0; i < n; i++) {
    if (String(dev[i][0]) !== 기기ID || states.indexOf(String(st[i][0])) < 0) continue;
    var v = sh.getRange(i + 2, 1, 1, width).getValues()[0], o = { _row: i + 2 };
    Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; }); out.push(o);
  }
  return out;
}
function _json_(v, dflt) { try { var o = JSON.parse(String(v || '')); return o == null ? dflt : o; } catch (e) { return dflt; } }

function wkStart(token) {
  var g = _gate_(token); if (g.fail) return g.fail;
  _setCells_(_pcSheet_(), g.pc._row, { 최종접속: _nowStr_() });
  var cut = new Date(_nowMs_() + 9 * 3600e3 - WK_RESUME_DAYS_ * 86400e3).toISOString().slice(0, 10), progs = _programs_(), nm = {};
  progs.forEach(function (p) { nm[p.코드] = p.명; });
  var mine = _myWork_(g.id, ['작성중']).filter(function (r) { return _dt_(r['생성일시']).slice(0, 10) >= cut; }).map(function (r) {
    return { 작성ID: String(r['작성ID']), 종류: String(r['종류']), 일시: _str_(r['일시']).slice(0, 10), 이름: nm[String(r['프로그램코드'])] || (String(r['종류']) === '소그룹' ? '소그룹' : String(r['종류']) + '회의록'), 저장일시: _dt_(r['저장일시']).slice(0, 16) };
  }).sort(function (a, b) { return b.저장일시.localeCompare(a.저장일시); });
  return { success: true, PC이름: String(g.pc['이름'] || ''), 오늘: _todayKst_(), 프로그램: progs, 회원: _roster_(), 쓰던글: mine };
}

// ── 글 거르기 — 화면이 보낸 값은 믿지 않는다: 칸 화이트리스트 · 길이 · 회원 명단 안의 회원ID 만. 시트 수식으로 읽힐 첫 글자(= + - @ 와 탭·CR)는 보이지 않는 글자를 앞에 붙인다 ──
function _cleanText_(v, max) {
  var t = String(v == null ? '' : v).replace(/\r\n?/g, '\n').slice(0, max || WK_SHORT_);
  return /^(\s*[=+\-@]|[\t\r])/.test(t) ? '​' + t.replace(/^\s+/, '') : t;
}
function _short_(v) { return _cleanText_(v, WK_SHORT_).replace(/\n/g, ' '); }
function _ymdOk_(v) {
  var s = String(v == null ? '' : v).trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : '';
}
function _timeOk_(v) { var s = String(v == null ? '' : v).trim(); return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : ''; }
// → { error } 또는 { c: 내용(시트 내용JSON 칸), 프로그램코드, 일시, 작성회원ID, 작성회원명, 참석 }
function _clean_(kind, data, progs, roster) {
  data = data && typeof data === 'object' ? data : {};
  var names = {}; roster.forEach(function (m) { names[m.회원ID] = m.이름; });
  var ids = [], seen = {}, raw = Array.isArray(data.참석) ? data.참석 : [];
  raw.forEach(function (x) { var id = String(x == null ? '' : x).trim(); if (names[id] && !seen[id] && ids.length < WK_PEOPLE_) { seen[id] = 1; ids.push(id); } });
  var writer = String(data.작성회원ID == null ? '' : data.작성회원ID).trim(); if (!names[writer]) writer = '';
  var c = { 장소: _short_(data.장소), 참석: ids }, out = { c: c, 일시: _ymdOk_(data.일시), 작성회원ID: writer, 작성회원명: writer ? names[writer] : '', 참석: ids, 프로그램코드: '' };
  if (kind === '소그룹') {
    var code = String(data.프로그램코드 == null ? '' : data.프로그램코드).trim(), p = null;
    progs.forEach(function (x) { if (x.코드 === code) p = x; });
    if (code && !p) return { error: '고를 수 없는 프로그램이에요.' };
    out.프로그램코드 = code;
    if (p) {
      var f = p.flags;
      if (f.제목) c.제목 = _short_(data.제목);
      if (f.시간) { c.시작시간 = _timeOk_(data.시작시간); c.종료시간 = _timeOk_(data.종료시간); }
      if (f.주제) c.주제 = _short_(data.주제);
      ['세부내용', '목표', '안건', '논의내용', '결정사항', '평가', '향후계획'].forEach(function (k) { if (f[k]) c[k] = _cleanText_(data[k], WK_LONG_); });
      if (f.개인소감) {
        var so = data.소감 && typeof data.소감 === 'object' ? data.소감 : {}; c.소감 = {};
        ids.forEach(function (id) { var t = _cleanText_(so[id], WK_SOGAM_); if (t.replace(/​/g, '').trim()) c.소감[id] = t; });
      }
    }
  } else if (kind === '전체') {
    ['공지사항', '협조사항', '기타'].forEach(function (k) { c[k] = _cleanText_(data[k], WK_LONG_); });
    c.건의 = (Array.isArray(data.건의) ? data.건의 : []).slice(0, WK_SUGGEST_).map(function (t) { return _cleanText_(t, WK_LONG_); }).filter(function (t) { return t.replace(/​/g, '').trim(); });
  } else {
    c.회의명 = _short_(data.회의명); c.주제 = _short_(data.주제); c.토론내용 = _cleanText_(data.토론내용, WK_LONG_); c.향후계획 = _cleanText_(data.향후계획, WK_LONG_);
  }
  return out;
}
function _need_(kind, x) {          // 보내기 전 꼭 있어야 하는 것
  if (!x.일시) return '날짜를 정해 주세요.';
  if (!x.작성회원ID) return '쓰는 사람(이름)을 골라 주세요.';
  if (!x.참석.length) return '참석한 회원을 한 명 이상 골라 주세요.';
  if (kind === '소그룹' && !x.프로그램코드) return '어떤 소그룹인지 골라 주세요.';
  if (kind === '기타' && !String(x.c.회의명).trim()) return '회의 이름을 적어 주세요.';
  return '';
}
function _formOf_(r) {          // 저장된 글 → 화면 입력 모양(wkSave 에 보내는 모양과 같다)
  var c = _json_(r['내용JSON'], {}), d = {}; Object.keys(c).forEach(function (k) { d[k] = c[k]; });
  d.일시 = _str_(r['일시']).slice(0, 10); d.프로그램코드 = String(r['프로그램코드'] || ''); d.작성회원ID = String(r['작성회원ID'] || '');
  return d;
}
function _workRow_(작성ID) {
  var sh = _workSheet_(), n = sh.getLastRow() - 1; if (n < 1) return null;
  var ids = sh.getRange(2, 1, n, 1).getValues(), id = String(작성ID || '');
  for (var i = n - 1; i >= 0; i--) if (String(ids[i][0]) === id) { var hm = _headerMap_(sh), v = sh.getRange(i + 2, 1, 1, sh.getLastColumn()).getValues()[0], o = { _row: i + 2 }; Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; }); return o; }
  return null;
}
var MSG_NOWORK_ = '이 글은 지금 열 수 없어요.';

function wkLoad(token, 작성ID) {
  var g = _gate_(token); if (g.fail) return g.fail;
  var r = _workRow_(작성ID);
  if (!r || String(r['기기ID']) !== g.id || String(r['상태']) !== '작성중') return { success: false, message: MSG_NOWORK_ };
  return { success: true, 작성ID: String(r['작성ID']), 종류: String(r['종류']), data: _formOf_(r) };
}

// 저장(보내기=false) · 직원에게 보내기(true). 작성ID 가 비면 새 글.
function wkSave(token, 작성ID, 종류, data, 보내기) {
  var g = _gate_(token); if (g.fail) return g.fail;
  try { _throttle_('wksave:' + g.id, WK_SAVE_MAX_, WK_SAVE_SEC_); } catch (e) { return { success: false, message: String(e.message || e) }; }
  var kind = String(종류 == null ? '' : 종류); if (WK_KINDS_.indexOf(kind) < 0) return { success: false, message: '글 종류를 알 수 없어요.' };
  var x = _clean_(kind, data, _programs_(), _roster_()); if (x.error) return { success: false, message: x.error };
  var send = 보내기 === true;
  if (send) { var why = _need_(kind, x); if (why) return { success: false, message: why }; }
  var json = JSON.stringify(x.c); if (json.length > WK_ALL_) return { success: false, message: '글이 너무 길어요. 조금 줄여 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var now = _nowStr_(), patch = { 종류: kind, 프로그램코드: x.프로그램코드, 일시: x.일시, 작성회원ID: x.작성회원ID, 작성회원명: x.작성회원명, 내용JSON: json, 저장일시: now, 상태: send ? '보냄' : '작성중' };
    if (send) {
      var today = _todayKst_(), sent = 0;
      _rowsOf_(_workSheet_()).forEach(function (r) { if (String(r['기기ID']) === g.id && ['보냄', '반영'].indexOf(String(r['상태'])) >= 0 && _dt_(r['보낸일시']).slice(0, 10) === today) sent++; });
      if (sent >= WK_SEND_DAY_) return { success: false, message: '오늘 이 PC 에서 보낼 수 있는 글(' + WK_SEND_DAY_ + '건)을 다 보냈어요.' };
      patch.보낸일시 = now;
    }
    var id = String(작성ID || '').trim();
    if (id) {
      var r0 = _workRow_(id);
      if (!r0 || String(r0['기기ID']) !== g.id || String(r0['상태']) !== '작성중' || String(r0['종류']) !== kind) return { success: false, message: MSG_NOWORK_ };
      _setCells_(_workSheet_(), r0._row, patch);
    } else {
      if (_myWork_(g.id, ['작성중']).length >= WK_OPEN_MAX_) return { success: false, message: '쓰던 글이 너무 많아요. 안 쓰는 글을 버려 주세요.' };
      id = 'WK' + _rand_(14);
      var row = { 작성ID: id, 기기ID: g.id, 생성일시: now }; Object.keys(patch).forEach(function (k) { row[k] = patch[k]; });
      _workSheet_().appendRow(WORK_HEAD_.map(function (h) { return h in row ? row[h] : ''; }));
    }
    return { success: true, 작성ID: id, 상태: patch.상태 };
  } finally { lock.releaseLock(); }
}

function wkDiscard(token, 작성ID) {
  var g = _gate_(token); if (g.fail) return g.fail;
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _workRow_(작성ID);
    if (!r || String(r['기기ID']) !== g.id || String(r['상태']) !== '작성중') return { success: false, message: MSG_NOWORK_ };
    _setCells_(_workSheet_(), r._row, { 상태: '취소' });
    return { success: true };
  } finally { lock.releaseLock(); }
}
