// =========================================================================
// 교육판 핵심 (2026-12-02, 설계_교육용에디션.md) — **교육판 업데이트 목록에만 들어간다**(기본판·슬랙판 목록에는 없다. tools/build_manifest.js).
//   개인 지메일로 들어온 연습자가 가짜 자료로 인사·회계를 연습하는 사이트. 운영 계정 하나가 앱을 실행하고(executeAs 나),
//   앱은 연습자의 이메일을 모른다 → 교육 코드 + 별명으로 입장해 **연습번호 6자리**를 받고, 이후엔 서명된 토큰으로 일한다.
//   · 연습자마다 자기 연습 파일(구글 시트)이 있고, 호출마다 SS_ID 를 그 파일로 바꿔 끼운다(실행마다 전역이 새로 만들어져 섞이지 않는다).
//   · 역할 바꾸기: 연습 파일 직원명부의 가상 직원 한 명을 '지금 나'로 정한다 → _whoEmail_() 이 그 가상 이메일을 돌려주고
//     기존 권한 판정(_rosterRole_·_myEmp_ …)이 코드 수정 없이 그 역할대로 움직인다.
//   · 메일은 실제로 보내지 않고 연습 파일의 가상 메일함 시트에 적는다(_sendMail_ → _eduSideEffect_).
//   · 화면은 eduRpc(토큰, 함수이름, 인자) 한 관문으로 서버를 부른다(index.html srRun). 토큰 없이 함수를 직접 부르면 SS_ID 가 비어 모두 거절된다.
//   이 파일의 함수 중 이름이 edu 로 시작하는 것은 화면이 직접 부르는 입구다(eduRpc 로는 못 부른다).
//   스크립트 속성: EDU_ADMIN_SS_ID(교육관리 시트) · EDU_TEMPLATE_ID(연습 파일 원본) · EDU_SECRET(토큰 서명 비밀값) · EDU_FOLDER_ID(선택).
// =========================================================================

var EDU_TOKEN_TTL_MS = 6 * 3600 * 1000;       // 토큰 6시간
var EDU_FAIL_LIMIT = 5, EDU_LOCK_SEC = 600;    // 번호·관리 코드를 5번 틀리면 10분 잠금
var EDU_ROUND_HEAD = ['교육코드', '이름', '시작', '끝', '정원', '상태', '관리코드해시', '관리솔트', '만든일시'];
var EDU_PRAC_HEAD = ['연습자ID', '교육코드', '별명', '연습번호해시', '솔트', '연습파일ID', '현재역할직원ID', '현재역할이메일', '상태', '만든일시', '마지막사용', '처음상태횟수', '처음상태일자'];
var EDU_LOG_HEAD = ['일시', '연습자ID', '종류', '비고'];

// 지금 호출의 연습자(eduRpc·edu* 입구가 정한다). 실행마다 새로 만들어지므로 다른 호출로 새지 않는다.
var _eduCtx_ = null;

// ── 판 꽂는 자리 (00_config.js 의 _whoEmail_·_sendMail_·_mailQuotaLeft_ 가 이 함수들이 있으면 쓴다) ─────────────────
function _eduWhoOverride_() { return _eduCtx_ && _eduCtx_.email ? String(_eduCtx_.email).toLowerCase() : ''; }
function _eduSideEffect_(kind, payload) {
  if (kind === 'mail') { _eduVirtualMail_(payload); return; }
  throw new Error('교육판에서는 쓰지 않는 기능입니다(' + kind + ').');
}
// 보내려던 메일을 연습 파일의 '가상메일함' 시트에 적는다(실제로는 나가지 않는다). 연습자는 화면에서 이것을 본다.
function _eduVirtualMail_(m) {
  if (!SS_ID || !_eduCtx_) throw new Error('교육판: 연습 파일이 정해지지 않아 가상 메일을 쓰지 않았습니다.');
  var ss = SpreadsheetApp.openById(SS_ID), sh = ss.getSheetByName('가상메일함');
  if (!sh) { sh = ss.insertSheet('가상메일함'); sh.getRange(1, 1, 1, 5).setNumberFormat('@').setValues([['받는사람', '제목', '본문', '때', '보낸역할']]); }
  var body = String((m && (m.htmlBody || m.body)) || '');
  if (body.length > 45000) body = body.slice(0, 45000) + '…(줄임)';
  var row = [String((m && m.to) || ''), String((m && m.subject) || ''), body, _eduNowStr_(), String(_eduCtx_.empId || '')];
  sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setNumberFormat('@').setValues([row]);
}

// ── 작은 도구 ────────────────────────────────────────────────────────────────────────────────────────────
function _eduProp_(k) { try { return String(PropertiesService.getScriptProperties().getProperty(k) || '').trim(); } catch (e) { return ''; } }
function _eduNow_() { return new Date(); }
function _eduNowStr_() { return Utilities.formatDate(_eduNow_(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _eduToday_() { return Utilities.formatDate(_eduNow_(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _eduHex_(bytes) { return Array.prototype.map.call(bytes, function (b) { b = b < 0 ? b + 256 : b; return (b < 16 ? '0' : '') + b.toString(16); }).join(''); }
function _eduHash_(salt, text) { return _eduHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + '|' + String(text), Utilities.Charset.UTF_8)); }
function _eduRand_(n, chars) { var s = ''; for (var i = 0; i < n; i++) s += chars.charAt(Math.floor(Math.random() * chars.length)); return s; }
function _eduSame_(a, b) { a = String(a); b = String(b); var d = a.length ^ b.length; for (var i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

function _eduAdminSs_() {
  var id = _eduProp_('EDU_ADMIN_SS_ID');
  if (!id) throw new Error('교육판 설치가 끝나지 않았습니다. 운영자에게 알려 주세요.');
  return SpreadsheetApp.openById(id);
}
function _eduSheet_(ss, name, head) {
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setNumberFormat('@').setValues([head]); }
  return sh;
}
function _eduRows_(sh) {
  var v = sh.getDataRange().getValues(); if (v.length < 2) return [];
  var h = v[0];
  return v.slice(1).map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { o[k] = r[j] === undefined || r[j] === null ? '' : r[j]; }); return o; });
}
// 글자 칸(@)으로 쓴다 — 날짜·숫자처럼 보이는 글(코드·해시)이 시트에서 날짜·숫자로 바뀌지 않게
function _eduAppend_(sh, head, obj) {
  var row = head.map(function (k) { return obj[k] === undefined || obj[k] === null ? '' : String(obj[k]); });
  var n = sh.getLastRow() + 1;
  sh.getRange(n, 1, 1, head.length).setNumberFormat('@').setValues([row]);
  return n;
}
function _eduSet_(sh, head, rowNum, patch) {
  Object.keys(patch).forEach(function (k) {
    var j = head.indexOf(k); if (j < 0) return;
    sh.getRange(rowNum, j + 1, 1, 1).setNumberFormat('@').setValues([[patch[k] === undefined || patch[k] === null ? '' : String(patch[k])]]);
  });
}
function _eduLog_(pid, kind, note) {
  try { _eduAppend_(_eduSheet_(_eduAdminSs_(), '작업기록', EDU_LOG_HEAD), EDU_LOG_HEAD, { 일시: _eduNowStr_(), 연습자ID: pid || '', 종류: kind, 비고: note || '' }); } catch (e) {}
}

// ── 토큰(서명) ──────────────────────────────────────────────────────────────────────────────────────────
//   모양: 본문.서명  (본문 = {p: 연습자ID, x: 만료시각} 의 웹 안전 base64, 서명 = EDU_SECRET 으로 만든 HMAC-SHA256)
function _eduSign_(text) {
  var secret = _eduProp_('EDU_SECRET');
  if (!secret) throw new Error('교육판 설치가 끝나지 않았습니다(비밀값).');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret));
}
var _eduTokRole_ = '';          // 이 호출 토큰에 실린 '지금 나'(공용 연습 파일에서만 쓴다 — _eduReadToken_ 이 채운다)
function _eduMakeToken_(pid, role) {
  var o = { p: pid, x: _eduNow_().getTime() + EDU_TOKEN_TTL_MS }; if (role) o.r = String(role);
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8);
  return body + '.' + _eduSign_(body);
}
function _eduReadToken_(token) {
  var t = String(token || ''), i = t.indexOf('.');
  if (i < 1) throw new Error('다시 입장해 주세요.');
  var body = t.slice(0, i), sig = t.slice(i + 1);
  if (!_eduSame_(_eduSign_(body), sig)) throw new Error('다시 입장해 주세요.');
  var p; try { p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(body)).getDataAsString('UTF-8')); } catch (e) { throw new Error('다시 입장해 주세요.'); }
  if (!p || !p.p || !(p.x > _eduNow_().getTime())) throw new Error('입장 시간이 지났습니다. 다시 입장해 주세요.');
  _eduTokRole_ = p.r ? String(p.r) : '';
  return String(p.p);
}

// ── 번호·코드 틀린 횟수 잠금 ──────────────────────────────────────────────────────────────────────────────
function _eduLockCheck_(name) {
  var n = 0; try { n = Number(CacheService.getScriptCache().get(_ck_('edulock:' + name)) || 0); } catch (e) {}
  if (n >= EDU_FAIL_LIMIT) throw new Error('여러 번 틀려서 잠시 잠겼습니다. 10분 뒤에 다시 해 주세요.');
}
function _eduLockFail_(name) {
  try { var c = CacheService.getScriptCache(), k = _ck_('edulock:' + name); c.put(k, String(Number(c.get(k) || 0) + 1), EDU_LOCK_SEC); } catch (e) {}
}
function _eduLockClear_(name) { try { CacheService.getScriptCache().remove(_ck_('edulock:' + name)); } catch (e) {} }

// ── 회차·연습자 찾기 ───────────────────────────────────────────────────────────────────────────────────────
function _eduRoundOf_(ss, code) {
  code = String(code || '').trim().toUpperCase();
  var r = _eduRows_(_eduSheet_(ss, '회차', EDU_ROUND_HEAD)).filter(function (x) { return String(x.교육코드).toUpperCase() === code; })[0];
  return r || null;
}
function _eduRoundOpen_(r) { var t = _eduToday_(); return !!r && r.상태 === '진행' && String(r.시작) <= t && t <= String(r.끝); }
function _eduPracOf_(ss, pid) {
  return _eduRows_(_eduSheet_(ss, '연습자', EDU_PRAC_HEAD)).filter(function (x) { return x.연습자ID === pid; })[0] || null;
}

// 토큰 확인 → 연습자 줄 → 이 실행의 SS_ID·지금 나(_eduCtx_)를 정한다. 모든 입구가 이것을 거친다.
function _eduAuth_(token) {
  var pid = _eduReadToken_(token);
  var ss = _eduAdminSs_(), p = _eduPracOf_(ss, pid);
  if (!p || p.상태 !== '사용' || !p.연습파일ID) throw new Error('연습 자료를 찾을 수 없습니다. 다시 입장해 주세요.');
  _eduUse_(p);
  if (_eduIsShared_(p)) {          // 공용 연습 파일: '지금 나'는 줄이 아니라 이 사람의 토큰에 실려 있다(방문자마다 다른 직원). 처음엔 아무도 아님
    var rr = _eduTokRole_ ? _eduRoleList_().filter(function (x) { return x.empId === _eduTokRole_; })[0] : null;
    p.현재역할직원ID = rr ? rr.empId : ''; p.현재역할이메일 = rr ? rr.email : '';
    _eduUse_(p);
  }
  // 마지막 사용 시각은 10분 넘게 지났을 때만 고친다(매 호출마다 쓰지 않으려고)
  try {
    var last = String(p.마지막사용 || ''), nowMs = _eduNow_().getTime(), lastMs = last ? new Date(last.replace(' ', 'T') + '+09:00').getTime() : 0;
    if (!(nowMs - lastMs < 600000)) _eduSet_(_eduSheet_(ss, '연습자', EDU_PRAC_HEAD), EDU_PRAC_HEAD, p._row, { 마지막사용: _eduNowStr_() });
  } catch (e) {}
  return p;
}
function _eduUse_(p) {
  SS_ID = p.연습파일ID;
  _eduCtx_ = { pid: p.연습자ID, email: p.현재역할이메일, empId: p.현재역할직원ID, nick: p.별명, round: p.교육코드 };
}

// ── 입장 ──────────────────────────────────────────────────────────────────────────────────────────────────
// 교육 코드 + 별명(+동의)으로 처음 들어온다. 연습 파일을 만들어(30~60초) 연습번호를 한 번 보여 준다.
function eduEnter(code, nick, agreed) {
  code = String(code || '').trim().toUpperCase(); nick = String(nick || '').trim();
  if (agreed !== true) return { success: false, message: '"실제 이름·주민번호·회원 정보를 넣지 않겠습니다"에 체크해 주세요.' };
  if (!code) return { success: false, message: '교육 코드를 입력해 주세요.' };
  if (!nick || nick.length > 20) return { success: false, message: '별명은 1~20글자로 정해 주세요.' };
  _eduLockCheck_('enter:' + code);
  var ss = _eduAdminSs_(), round = _eduRoundOf_(ss, code);
  if (!_eduRoundOpen_(round)) { _eduLockFail_('enter:' + code); return { success: false, message: '교육 코드가 맞지 않거나 기간이 아닙니다.' }; }
  _eduLockClear_('enter:' + code);

  var pracSh = _eduSheet_(ss, '연습자', EDU_PRAC_HEAD);
  var no = _eduRand_(6, '0123456789'), salt = _eduRand_(12, 'abcdefghijklmnopqrstuvwxyz0123456789'), pid = 'E' + _eduRand_(9, 'abcdefghijklmnopqrstuvwxyz0123456789'), rowNum;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {                     // 정원·별명 중복 확인과 자리 잡기만 잠금 안에서(연습 파일 만들기는 오래 걸려 밖에서)
    var mine = _eduRows_(pracSh).filter(function (x) { return x.교육코드 === round.교육코드 && (x.상태 === '사용' || x.상태 === '만드는중'); });
    if (mine.length >= Number(round.정원 || 0)) return { success: false, message: '이 교육의 정원이 다 찼습니다. 담당자에게 알려 주세요.' };
    if (mine.some(function (x) { return String(x.별명).toLowerCase() === nick.toLowerCase(); })) return { success: false, message: '이미 쓰는 별명입니다. 다른 별명을 정해 주세요(전에 들어온 사람이면 "이어 하기"를 쓰세요).' };
    rowNum = _eduAppend_(pracSh, EDU_PRAC_HEAD, { 연습자ID: pid, 교육코드: round.교육코드, 별명: nick, 연습번호해시: _eduHash_(salt, no), 솔트: salt, 상태: '만드는중', 만든일시: _eduNowStr_(), 처음상태횟수: 0 });
  } finally { lock.releaseLock(); }

  var made;
  try { made = _eduCreatePractice_(pid); }
  catch (e) { _eduSet_(pracSh, EDU_PRAC_HEAD, rowNum, { 상태: '실패' }); _eduLog_(pid, '입장실패', String(e && e.message || e).slice(0, 200)); return { success: false, message: '연습 파일을 만들지 못했습니다. 잠시 뒤 다시 해 주세요.' }; }
  _eduSet_(pracSh, EDU_PRAC_HEAD, rowNum, { 연습파일ID: made.fileId, 현재역할직원ID: made.empId, 현재역할이메일: made.email, 상태: '사용', 마지막사용: _eduNowStr_() });
  _eduLog_(pid, '입장', round.교육코드);
  return { success: true, token: _eduMakeToken_(pid), practiceNo: no, nick: nick, roundName: String(round.이름 || '') };
}

// 다른 기기에서 이어 하기 — 교육 코드 + 별명 + 연습번호
function eduResume(code, nick, no) {
  code = String(code || '').trim().toUpperCase(); nick = String(nick || '').trim(); no = String(no || '').trim();
  var lockName = 'resume:' + code + '|' + nick.toLowerCase();
  _eduLockCheck_(lockName);
  var ss = _eduAdminSs_();
  var p = _eduRows_(_eduSheet_(ss, '연습자', EDU_PRAC_HEAD)).filter(function (x) { return String(x.교육코드).toUpperCase() === code && String(x.별명).toLowerCase() === nick.toLowerCase() && x.상태 === '사용'; })[0];
  if (!p || !_eduSame_(_eduHash_(p.솔트, no), p.연습번호해시)) { _eduLockFail_(lockName); return { success: false, message: '교육 코드·별명·연습번호가 맞지 않습니다.' }; }
  _eduLockClear_(lockName);
  _eduLog_(p.연습자ID, '이어하기', '');
  return { success: true, token: _eduMakeToken_(p.연습자ID), nick: p.별명 };
}

// ── 화면 정보 · 역할 바꾸기 ───────────────────────────────────────────────────────────────────────────────
function _eduRoleList_() {
  var ss = SpreadsheetApp.openById(SS_ID), sh = ss.getSheetByName('직원명부'); if (!sh) return [];
  return _eduRows_(sh).filter(function (r) { return String(r.재직중).toUpperCase() !== 'N' && r.직원ID && r.이메일; }).map(function (r) {
    return { empId: String(r.직원ID), name: String(r.이름), team: String(r.팀), position: String(r.직급), perm: String(r.권한), email: String(r.이메일).toLowerCase() };
  });
}
function _eduRoleLabel_(r) { return r.name + ' · ' + (r.position || '') + (r.perm ? ' · ' + r.perm : ''); }

function eduState(token) {
  var p = _eduAuth_(token), roles = _eduRoleList_(), me = roles.filter(function (r) { return r.empId === p.현재역할직원ID; })[0];
  var round = _eduRoundOf_(_eduAdminSs_(), p.교육코드) || {};
  return { nick: p.별명, roundName: String(round.이름 || ''), roundCode: p.교육코드, empId: p.현재역할직원ID, roleLabel: me ? _eduRoleLabel_(me) : '', roles: roles.map(function (r) { return { empId: r.empId, label: _eduRoleLabel_(r) }; }) };
}

function eduSwitchRole(token, empId) {
  var p = _eduAuth_(token), want = String(empId || '').trim();
  var r = _eduRoleList_().filter(function (x) { return x.empId === want; })[0];
  if (!r) throw new Error('그 역할을 찾을 수 없습니다.');
  if (_eduIsShared_(p)) {          // 공용 연습 파일 — 줄을 고치면 모두가 같이 바뀌므로 새 토큰에 담아 돌려준다
    _eduCtx_.empId = r.empId; _eduCtx_.email = r.email;
    _eduCacheForget_();
    return { success: true, roleLabel: _eduRoleLabel_(r), token: _eduMakeToken_(p.연습자ID, r.empId) };
  }
  _eduSet_(_eduSheet_(_eduAdminSs_(), '연습자', EDU_PRAC_HEAD), EDU_PRAC_HEAD, p._row, { 현재역할직원ID: r.empId, 현재역할이메일: r.email });
  _eduCtx_.empId = r.empId; _eduCtx_.email = r.email;
  _eduCacheForget_();
  return { success: true, roleLabel: _eduRoleLabel_(r) };
}
// 역할이 바뀌면 이 연습 파일의 권한·본인정보 기억을 비운다(_ck_ 열쇠는 시트 ID 로 갈라져 있어 이 연습 파일 것만 지워진다)
function _eduCacheForget_() { try { _roleCacheClearAll_(); } catch (e) {} }

// ── 관문: 화면의 모든 서버 호출 ───────────────────────────────────────────────────────────────────────────
//   막는 것: ① 밑줄이 들어간 이름(내부 도구·av_/pr_/att_/bal_ 같은 도메인 내부)·한글 이름(편집기 전용) ② 이름이 edu 로 시작하는 것(입구는 직접 부른다)
//   ③ 아래 이름 목록(설치·업데이트·트리거·관리자 명단) ④ 전역에 함수로 없는 것. 나머지는 지금 역할의 권한 검사(requireAdmin_ 등)가 그대로 지킨다.
var EDU_DENY = {
  doGet: 1, onOpen: 1, setupInstall: 1, setupStatus: 1, setupWorkSheets: 1, setupBalanceCacheTrigger: 1, setupPromotionTrigger: 1,
  migratePreview: 1, migrateRun: 1, updateApply: 1, updateCheck: 1, updateDiag: 1, updateRollback: 1, updateSwitchEdition: 1,
  addAdmin: 1, removeAdmin: 1, bootstrapAdmin: 1
};
function _eduAllowed_(name) {
  name = String(name || '');
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) return false;
  if (/^edu/i.test(name) || EDU_DENY[name] === 1) return false;
  return typeof globalThis[name] === 'function';
}
function eduRpc(token, name, args) {
  _eduAuth_(token);
  // 직원을 아직 안 고른 사람(공용 입장 직후)은 아무 기능도 못 쓴다 — 이때 가상 이메일이 비어 있어 _whoEmail_ 이 실제 운영 계정으로 넘어가면 안 된다
  if (!_eduCtx_ || !_eduCtx_.empId || !_eduCtx_.email) throw new Error('먼저 화면 위 "지금 나"에서 직원을 골라 주세요.');
  name = String(name || '');
  if (!_eduAllowed_(name)) throw new Error('교육판에서는 쓸 수 없는 기능입니다.');
  return globalThis[name].apply(null, Array.isArray(args) ? args : []);
}

// ── 시연 연동: 고른 직원으로 서비스기록·성과관리 열기 (2026-12-04) ──────────────────────────────────
var DEMO_SSO_KEY_ = 'sunrising-demo-sso-2026-12-v1';
function _ssoSig_(payload) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(payload) + '|' + DEMO_SSO_KEY_, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

// 화면의 [서비스기록 열기]·[성과관리 열기] 단추가 부른다 → 통행증이 붙은 주소. 주소는 편집기 교육_SSO주소설정() 으로 넣어 둔다.
function eduSsoLink(token, app) {
  var p = _eduAuth_(token);
  var key = app === 'perf' ? 'EDU_SSO_URL_PERF' : 'EDU_SSO_URL_SVC';
  var base = _eduProp_(key);
  if (!base) throw new Error('연동할 앱 주소가 아직 등록되지 않았습니다. 운영자에게 알려 주세요.');
  var id = String(p.현재역할직원ID || '');
  if (!/^[A-Za-z0-9_-]{1,24}$/.test(id)) throw new Error('선택된 직원이 없습니다.');
  var exp = String(Date.now() + 120000);
  return { url: base + (base.indexOf('?') === -1 ? '?' : '&') + 'sso=' + id + '.' + exp + '.' + _ssoSig_(id + '.' + exp) };
}

// ── 공용 연습 파일 입장 (2026-12-04) — 교육 코드만 넣고 들어가 직원을 고른다. 방문자 모두가 같은 연습 파일 하나를 쓴다 ───────────
//   (서비스기록·성과관리·부서운영일지는 연습 파일 하나만 읽으므로, 방문자마다 파일이 따로면 직원 연동이 안 된다.)
//   회차마다 '(공용)' 연습자 줄 하나가 그 파일을 갖는다. '지금 나'는 방문자별 토큰에 실린다(_eduAuth_). 다른 기관 시연 전엔 처음 상태로.
var EDU_SHARED_NICK = '(공용)';
function _eduIsShared_(p) { return !!p && String(p.별명) === EDU_SHARED_NICK; }
function eduEnterShared(code, agreed) {
  code = String(code || '').trim().toUpperCase();
  if (agreed !== true) return { success: false, message: '"실제 이름·주민번호·회원 정보를 넣지 않겠습니다"에 체크해 주세요.' };
  if (!code) return { success: false, message: '교육 코드를 입력해 주세요.' };
  _eduLockCheck_('enter:' + code);
  var ss = _eduAdminSs_(), round = _eduRoundOf_(ss, code);
  if (!_eduRoundOpen_(round)) { _eduLockFail_('enter:' + code); return { success: false, message: '교육 코드가 맞지 않거나 기간이 아닙니다.' }; }
  _eduLockClear_('enter:' + code);

  var pracSh = _eduSheet_(ss, '연습자', EDU_PRAC_HEAD), pid, rowNum, row, lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    row = _eduRows_(pracSh).filter(function (x) { return x.교육코드 === round.교육코드 && x.별명 === EDU_SHARED_NICK && (x.상태 === '사용' || x.상태 === '만드는중'); })[0];
    if (row && row.상태 === '만드는중') return { success: false, message: '연습 자료를 준비하는 중입니다. 1분 뒤에 다시 들어와 주세요.' };
    if (!row) {
      pid = 'E' + _eduRand_(9, 'abcdefghijklmnopqrstuvwxyz0123456789');
      rowNum = _eduAppend_(pracSh, EDU_PRAC_HEAD, { 연습자ID: pid, 교육코드: round.교육코드, 별명: EDU_SHARED_NICK, 상태: '만드는중', 만든일시: _eduNowStr_(), 처음상태횟수: 0 });
    }
  } finally { lock.releaseLock(); }
  if (row) { _eduLog_(row.연습자ID, '공용입장', round.교육코드); return { success: true, token: _eduMakeToken_(row.연습자ID), roundName: String(round.이름 || ''), shared: true }; }

  var made;
  try { made = _eduCreatePractice_(pid); }
  catch (e) { _eduSet_(pracSh, EDU_PRAC_HEAD, rowNum, { 상태: '실패' }); _eduLog_(pid, '입장실패', String(e && e.message || e).slice(0, 200)); return { success: false, message: '연습 파일을 만들지 못했습니다. 잠시 뒤 다시 해 주세요.' }; }
  _eduSet_(pracSh, EDU_PRAC_HEAD, rowNum, { 연습파일ID: made.fileId, 현재역할직원ID: made.empId, 현재역할이메일: made.email, 상태: '사용', 마지막사용: _eduNowStr_() });
  _eduLog_(pid, '공용입장(처음)', round.교육코드);
  return { success: true, token: _eduMakeToken_(pid), roundName: String(round.이름 || ''), shared: true };
}
