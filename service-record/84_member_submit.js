// ============================================================================
// 회원 서류 전자 제출 — 서비스기록(직원) 쪽 (2026-11-25, 사용자 요청: 가족협약서·개인정보 동의서·재등록 신청서를 링크로 받는다)
//   회원·가족은 조직 계정이 없어 서비스기록(access:DOMAIN)을 열 수 없다 → 작성 화면은 별개 앱 sunrising-submit(로그인 없음). 두 앱은 같은 스프레드시트의 시트 `서류요청` 한 장으로만 만난다.
//   흐름: 직원이 '회원 서류 현황'에서 요청을 만든다(createDocRequest — 받는 방식 문자/패드, 받는 사람 회원/보호자, 연락처) → 줄 하나(요청ID = 링크의 열쇠)가 생긴다
//         → 링크(SUBMIT_URL?t=요청ID)를 문자로 보내거나(나중에 문자나라 연동·예약 발송) 직원이 패드로 열어 회원 옆에서 받는다 → 제출되면 그 줄에 답·서명·PDF 가 채워진다(sunrising-submit)
//         → 서류 현황이 제출을 '받음(전자)'로 보여 준다(82_member_docs.js _mdocRowsOf_ 가 제출된 요청을 겹쳐 읽음 — 회원서류 시트를 따로 쓰지 않는다. 종이로 체크한 줄이 있으면 그것이 우선).
//   받는 방식(문자/패드)은 직원이 줄마다 고르고 회원이 보는 서류에는 나타나지 않는다. 재등록 신청서의 '변동내용'은 담당자가 확인하고 직접 반영한다(자동 반영 없음).
//   시트 머리글(_DREQ_HEAD_)은 sunrising-submit 00_config.js 의 REQ_HEAD_ 와 같아야 한다 — 바꿀 땐 두 곳을 같이.
//   스크립트 속성 SUBMIT_URL = sunrising-submit 의 /exec 주소(없으면 링크를 만들지 못하고 화면이 안내).
// ============================================================================
var _DREQ_SHEET_ = '서류요청';
var _DREQ_HEAD_ = ['요청ID', '회원ID', '회원명', '서류', '연도', '상태', '받는방식', '받는사람', '연락처', '생성일시', '만료일시', '생성자ID', '표시JSON', '제출JSON', '서명', '제출일시', '제출방식', 'PDF파일ID', 'PDF주소', '처리메모', '문자상태', '문자예약일시'];
var _DREQ_TYPES_ = ['가족협약서', '개인정보동의서', '재등록신청서'];
var _DREQ_DAYS_ = 14;            // 링크 유효 기간(일)
var _DREQ_HEAVY_ = ['서명', '제출JSON'];          // 한 칸이 매우 큰 열 — 현황을 읽을 때는 건너뛴다

function _dreqSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), _DREQ_SHEET_, _DREQ_HEAD_); }
function _dreqRows_() { return _rowsSkip_(_dreqSheet_(), _DREQ_HEAVY_).filter(function (r) { return String(r['요청ID'] || '').length >= 12; }); }
function _dreqBase_() { return String(_prop_('SUBMIT_URL', '') || '').trim(); }
function _dreqPrefix_() { var b = _dreqBase_(); return b ? b + (b.indexOf('?') < 0 ? '?' : '&') + 't=' : ''; }
function _dreqLink_(id) { var p = _dreqPrefix_(); return p ? p + id : ''; }
// 새 요청 열쇠 — 12자(영소문자+숫자, 첫 글자는 영문: 시트가 '000123…'·'12e45…' 같은 값을 숫자로 바꿔 버리지 않게). 문자나라 {내용} 칸이 약 20자까지만 받는다(2026-11-25 시험). 61비트 무작위.
function _dreqNewId_(taken) {
  for (var t = 0; t < 20; t++) {
    var n = BigInt('0x' + Utilities.getUuid().replace(/-/g, '')).toString(36), id = 'abcdefghijklmnopqrstuvwxyz'.charAt(parseInt(n.slice(0, 2), 36) % 26) + n.slice(-11);
    if (/^[a-z][a-z0-9]{11}$/.test(id) && !(taken && taken[id])) return id;
  }
  throw new Error('요청 번호를 만들지 못했습니다. 다시 시도해 주세요.');
}
function _dreqMs_(v) { return Number(v) || 0; }
function _dreqStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }

// 요청 줄의 화면용 모양. 링크는 열 수 있는(대기) 요청만, 체크 권한이 있을 때만.
function _dreqView_(r, canEdit) {
  var st = String(r['상태'] || ''), now = Date.now(), exp = _dreqMs_(r['만료일시']);
  if (st === '대기' && !(exp > now)) st = '만료';
  var o = { 요청ID: String(r['요청ID']), 상태: st, 받는방식: String(r['받는방식'] || ''), 받는사람: String(r['받는사람'] || ''), 만료일: exp ? Utilities.formatDate(new Date(exp), 'Asia/Seoul', 'yyyy-MM-dd') : '',
    제출일: String(_ymd_(r['제출일시']) || ''), 문자상태: String(r['문자상태'] || ''), 문자예약일시: _dreqStr_(r['문자예약일시']), 메모: String(r['처리메모'] || ''), PDF: !!String(r['PDF주소'] || '').trim() };
  if (canEdit) { o.연락처 = String(r['연락처'] || ''); if (st === '대기') o.링크 = _dreqLink_(String(r['요청ID'])); if (st === '제출') o.PDF주소 = String(r['PDF주소'] || ''); }
  return o;
}
// (회원ID|서류) → 올해 가장 의미 있는 요청 하나: 제출 > 살아 있는 대기 > 가장 나중의 취소·만료
function _dreqLatestMap_(year, rows) {
  var best = {}, now = Date.now(), rank = function (r) { var st = String(r['상태']); return st === '제출' ? 3 : (st === '대기' && _dreqMs_(r['만료일시']) > now) ? 2 : 1; };
  (rows || _dreqRows_()).forEach(function (r) {
    if (String(r['연도']) !== String(year)) return;
    var k = String(r['회원ID']) + '|' + String(r['서류']), cur = best[k];
    if (!cur || rank(r) > rank(cur) || (rank(r) === rank(cur) && r._row > cur._row)) best[k] = r;
  });
  return best;
}

// 활동기간 글 — 등록일 ~ 현재 (N년 M개월)
function _dreqPeriod_(start, today) {
  var s = String(_ymd_(start) || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var t = String(today || _todayYmd_()), mo = (Number(t.slice(0, 4)) - Number(s.slice(0, 4))) * 12 + (Number(t.slice(5, 7)) - Number(s.slice(5, 7))) - (Number(t.slice(8, 10)) < Number(s.slice(8, 10)) ? 1 : 0);
  if (mo < 0) mo = 0;
  var y = Math.floor(mo / 12), m = mo % 12, len = (y ? y + '년 ' : '') + (m || !y ? m + '개월' : '');
  return s.replace(/-/g, '.') + ' ~ 현재 (' + len.trim() + ')';
}
// 요청 화면에 미리 채워 보여 줄 기관 정보(회원이 고치지 않음) — 만들 때의 값을 그대로 남긴다.
function _dreqDisplay_(m, owner) {
  return { 활동기간: _dreqPeriod_(m['이용시작일'], _todayYmd_()), 담당직원: owner ? String(owner.이름 || '') : '' };          // 서류 제출 앱(재등록신청서)의 표시 칸과 같다 — 옛 자료의 월별만남직원은 그 앱이 담당직원 자리에 보여 준다
}

// 직원이 요청을 만들 때 연락처 칸을 채우는 데 쓰는 기본값 — 회원 본인 연락처와 긴급연락처(보호자) 글
function getDocRequestDefaults(회원ID) {
  _requireStaff_();
  var m = _rows_(_memberSheet_()).filter(function (r) { return String(r['회원ID']).trim() === String(회원ID).trim(); })[0];
  if (!m) return { success: false, message: '회원을 찾을 수 없습니다.' };
  return { success: true, 회원연락처: String(m['연락처'] || ''), 긴급연락처: String(m['긴급연락처'] || ''), 제출주소설정: !!_dreqBase_() };
}

// 요청 만들기 — 같은 (회원, 연도, 서류)에 살아 있는 요청이 있으면 새로 만들지 않고 그 요청의 방식·받는사람·연락처를 바꾼다(새 링크가 필요하면 opts.새링크).
//   opts = { 연도, 받는방식('문자'|'패드'), 받는사람('회원'|'보호자'), 연락처, 유효일, 발송일('yyyy-MM-dd' — 문자를 그날 보낸다면 만료를 그날부터 셈), 새링크 }
function createDocRequest(회원ID, 서류, opts) {
  var g = _requireStaff_(); opts = opts || {};
  회원ID = String(회원ID || '').trim(); 서류 = String(서류 || '').trim();
  if (_DREQ_TYPES_.indexOf(서류) < 0) return { success: false, message: '전자로 받는 서류가 아닙니다: ' + 서류 };
  if (!_dreqBase_()) return { success: false, message: '서류 제출 앱 주소(SUBMIT_URL)가 아직 설정되지 않았습니다. 관리자에게 알려 주세요.' };
  var m = _rows_(_memberSheet_()).filter(function (r) { return String(r['회원ID']).trim() === 회원ID; })[0];
  if (!m) return { success: false, message: '회원을 찾을 수 없습니다.' };
  var owner = safe_(function () { return _getEmployeeById_(m['담당자']); }); if (owner && owner._error) owner = null;
  if (!_mdocCanEdit_(g, m, _mdocTeamOf_(m, owner))) return { success: false, message: '이 회원의 서류는 담당자·그 팀 팀장·국장 이상·관리자만 받을 수 있습니다.' };
  var year = Number(opts.연도) || new Date().getFullYear();
  var how = String(opts.받는방식 || '문자'); if (how !== '문자' && how !== '패드') return { success: false, message: '받는 방식은 문자 또는 패드입니다.' };
  var who = String(opts.받는사람 || (서류 === '가족협약서' ? '보호자' : '회원')); if (who !== '회원' && who !== '보호자') return { success: false, message: '받는 사람은 회원 또는 보호자입니다.' };
  var tel = String(opts.연락처 == null ? '' : opts.연락처).trim().slice(0, 40);
  var days = Math.max(1, Math.min(60, Number(opts.유효일) || _DREQ_DAYS_));
  var base = /^\d{4}-\d{2}-\d{2}$/.test(String(opts.발송일 || '')) ? new Date(String(opts.발송일) + 'T00:00:00+09:00').getTime() : Date.now();
  var expire = base + days * 86400000 + (opts.발송일 ? 86399000 : 0);          // 발송일을 주면 그날 0시부터 센 마지막 날 23:59:59 까지
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _dreqSheet_(), mine = _dreqRows_().filter(function (r) { return String(r['회원ID']) === 회원ID && String(r['서류']) === 서류 && String(r['연도']) === String(year); });
    if (mine.some(function (r) { return String(r['상태']) === '제출'; })) return { success: false, message: '이미 전자로 제출된 서류입니다.' };
    var live = mine.filter(function (r) { return String(r['상태']) === '대기' && _dreqMs_(r['만료일시']) > Date.now(); }).sort(function (a, b) { return b._row - a._row; })[0];
    var me = g.employee ? String(g.employee.직원ID || '') : 'admin', now = _nowStr_();
    if (live && !opts.새링크) {
      var same = String(live['받는방식']) === how && String(live['연락처'] || '') === tel && String(live['받는사람'] || '') === who;          // 번호·방식·받는 사람이 바뀌면 이미 올린 발송 파일과 달라지므로 '예약됨' 표시를 되돌린다
      _updateRow_(sh, live._row, { 받는방식: how, 받는사람: who, 연락처: tel, 만료일시: (opts.발송일 || opts.유효일) ? expire : _dreqMs_(live['만료일시']), 문자상태: how === '문자' ? (same ? (String(live['문자상태'] || '') || '발송 전') : '발송 전') : '', 문자예약일시: how === '문자' && same ? _dreqStr_(live['문자예약일시']) : '', 처리메모: '' });
      return { success: true, 요청ID: String(live['요청ID']), 링크: _dreqLink_(String(live['요청ID'])), 새로만듦: false };
    }
    if (live) _updateRow_(sh, live._row, { 상태: '취소', 처리메모: '새 링크를 만들어 취소(' + now + ')' });
    var taken = {}; _dreqRows_().forEach(function (r) { taken[String(r['요청ID'])] = 1; });
    var id = _dreqNewId_(taken);
    _append_(sh, { 요청ID: id, 회원ID: 회원ID, 회원명: String(m['이름'] || ''), 서류: 서류, 연도: year, 상태: '대기', 받는방식: how, 받는사람: who, 연락처: tel, 생성일시: now, 만료일시: expire, 생성자ID: me,
      표시JSON: JSON.stringify(_dreqDisplay_(m, owner)), 문자상태: how === '문자' ? '발송 전' : '' });
    return { success: true, 요청ID: id, 링크: _dreqLink_(id), 새로만듦: true };
  } finally { lock.releaseLock(); }
}

// 요청 취소 — 아직 제출되지 않은 요청만. 취소하면 링크가 바로 닫힌다.
function cancelDocRequest(요청ID, 사유) {
  var g = _requireStaff_();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _dreqSheet_(), r = _dreqRows_().filter(function (x) { return String(x['요청ID']) === String(요청ID); })[0];
    if (!r) return { success: false, message: '요청을 찾을 수 없습니다.' };
    var m = _rows_(_memberSheet_()).filter(function (x) { return String(x['회원ID']).trim() === String(r['회원ID']); })[0];
    var owner = m ? safe_(function () { return _getEmployeeById_(m['담당자']); }) : null; if (owner && owner._error) owner = null;
    if (!m || !_mdocCanEdit_(g, m, _mdocTeamOf_(m, owner))) return { success: false, message: '이 회원의 서류는 담당자·그 팀 팀장·국장 이상·관리자만 바꿀 수 있습니다.' };
    if (String(r['상태']) === '제출') return { success: false, message: '이미 제출된 요청은 취소할 수 없습니다.' };
    if (String(r['상태']) === '취소') return { success: true };
    _updateRow_(sh, r._row, { 상태: '취소', 처리메모: String(사유 || '직원이 취소').slice(0, 100) + ' (' + _nowStr_().slice(0, 10) + ')' });
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 제출된 재등록 신청서의 변동내용·활동목적 — 담당자가 확인하고 직접 반영하도록 보여 주는 용도(체크 권한자만).
function getDocSubmission(요청ID) {
  var g = _requireStaff_();
  var sh = _dreqSheet_(), r = _rows_(sh).filter(function (x) { return String(x['요청ID']) === String(요청ID); })[0];
  if (!r || String(r['상태']) !== '제출') return { success: false, message: '제출된 서류가 아닙니다.' };
  var m = _rows_(_memberSheet_()).filter(function (x) { return String(x['회원ID']).trim() === String(r['회원ID']); })[0];
  var owner = m ? safe_(function () { return _getEmployeeById_(m['담당자']); }) : null; if (owner && owner._error) owner = null;
  if (!m || !_mdocCanEdit_(g, m, _mdocTeamOf_(m, owner))) return { success: false, message: '이 회원의 서류는 담당자·그 팀 팀장·국장 이상·관리자만 볼 수 있습니다.' };
  var ans = {}; try { ans = JSON.parse(String(r['제출JSON'] || '{}')); } catch (e) {}
  return { success: true, 서류: String(r['서류']), 회원명: String(r['회원명']), 제출일시: _dreqStr_(r['제출일시']), 제출방식: String(r['제출방식'] || ''), 답: ans, PDF주소: String(r['PDF주소'] || '') };
}

// ── 문자 발송 파일 (2026-11-25 사용자 결정: 문자나라는 앱스스크립트의 유동 IP 를 못 받아 줘서 직접 발송 불가 → 앱이 '받는 번호 + 링크가 든 내용' 엑셀을 만들고 직원이 문자나라 웹에 올려 예약) ──
//   요청을 만들 때 발송 예정일을 넣으면(문자) 링크 기한이 그날부터 셈된다. 아래는 지금 살아 있는 '문자' 요청을 한 목록으로 돌려주고, 직원이 예약을 건 뒤 '예약됨'으로 표시한다.
//   연락처가 들어 있어서 최고관리자·행정담당자·국장 이상만 부를 수 있다. 엑셀 파일 자체는 화면(브라우저)에서 만든다.
var _DREQ_SMS_AT_ = '';          // 일괄 발송 예약 일시 — 비우면 예약 없이 보낸다
function _dreqCanSms_(g) { return _mdocLevel_(g) === 'master'; }          // 문자 발송 파일(목록·일괄 요청·예약 표시) = 관리자(시스템 관리자·권한 '관리자' 행정담당자)만(2026-11-28)
function _dreqCanVoid_(g) { var lv = _mdocLevel_(g); return lv === 'master' || lv === 'dir'; }          // 전자 제출 무효 = 관리자·국장 이상
// 휴대전화 번호 → 숫자만(010…). 휴대전화가 아니거나 자릿수가 이상하면 ''.
function _dreqPhone_(v) {
  var d = String(v == null ? '' : v).replace(/\D/g, '');
  if (d.indexOf('82') === 0 && d.length >= 11) d = '0' + d.slice(2);
  return /^01[016789]\d{7,8}$/.test(d) ? d : '';
}
function getDocSmsList(year) {
  var g = _requireStaff_();
  if (!_dreqCanSms_(g)) return { success: false, message: '문자 발송 파일은 관리자만 만들 수 있습니다.' };
  year = Number(year) || new Date().getFullYear();
  var now = Date.now(), rows = _dreqRows_().filter(function (r) { return String(r['연도']) === String(year) && String(r['상태']) === '대기' && String(r['받는방식']) === '문자' && _dreqMs_(r['만료일시']) > now; });
  var latest = {}; rows.forEach(function (r) { var k = String(r['회원ID']) + '|' + String(r['서류']); if (!latest[k] || r._row > latest[k]._row) latest[k] = r; });
  var out = Object.keys(latest).map(function (k) {
    var r = latest[k], tel = _dreqPhone_(r['연락처']), exp = _dreqMs_(r['만료일시']);
    var who = String(r['받는사람'] || ''), name = String(r['회원명']);
    return { 요청ID: String(r['요청ID']), 회원ID: String(r['회원ID']), 회원명: name, 호칭: who === '보호자' ? name + ' 회원 보호자' : name, 서류: String(r['서류']), 받는사람: String(r['받는사람'] || ''), 연락처: String(r['연락처'] || ''), 번호: tel, 문제: tel ? '' : (String(r['연락처'] || '').trim() ? '휴대전화 번호 형식이 아님' : '번호 없음'),
      링크: _dreqLink_(String(r['요청ID'])), 만료일: exp ? Utilities.formatDate(new Date(exp), 'Asia/Seoul', 'yyyy-MM-dd') : '', 문자상태: String(r['문자상태'] || ''), 문자예약일시: _dreqStr_(r['문자예약일시']) };
  });
  out.sort(function (a, b) { return a.서류.localeCompare(b.서류, 'ko') || a.회원명.localeCompare(b.회원명, 'ko'); });
  return { success: true, 연도: year, 예약일시: _DREQ_SMS_AT_, 링크앞부분: _dreqPrefix_(), 목록: out };
}
// 직원이 문자나라에 올려 예약을 건 뒤 표시한다 — 문자상태 '예약됨', 문자예약일시. 살아 있는 문자 요청만.
function markDocSmsReserved(요청IDs, 예약일시) {
  var g = _requireStaff_();
  if (!_dreqCanSms_(g)) return { success: false, message: '관리자만 표시할 수 있습니다.' };
  var ids = {}; (요청IDs || []).forEach(function (x) { ids[String(x)] = 1; });
  var at = String(예약일시 || _DREQ_SMS_AT_).slice(0, 20), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _dreqSheet_(), n = 0;
    _dreqRows_().forEach(function (r) { if (ids[String(r['요청ID'])] && String(r['상태']) === '대기' && String(r['받는방식']) === '문자') { _updateRow_(sh, r._row, { 문자상태: '예약됨', 문자예약일시: at }); n++; } });
    return { success: true, 표시: n };
  } finally { lock.releaseLock(); }
}

// ── 일괄 요청 만들기 (2026-11-25 사용자 요청: 회원마다 하나씩 누르지 않게) ─────────────────────────────────
//   이용 중인 정원회원 전원에게 한 번에 '문자' 요청을 만든다. 번호는 회원 정보에서 가져온다 — 개인정보동의서·재등록신청서는 회원 연락처, 가족협약서는 긴급연락처에서 찾은 첫 휴대전화 번호(보호자).
//   번호가 없거나 휴대전화가 아니면 요청은 만들되 번호를 비워 둔다 → 문자 발송 파일 카드에 '번호 문제'로 뜨고, 그 회원의 서류 칸에서 번호를 채우면 된다(패드로 받을 회원도 같은 칸에서 방식을 바꾼다).
//   이미 받은 서류(종이 체크·전자 제출)·살아 있는 요청이 있는 회원은 건드리지 않는다 — 여러 번 눌러도 같은 결과(이어서 새 회원만 추가). 최고관리자·행정담당자·국장 이상만.
//   opts = { 발송일('yyyy-MM-dd'), 유효일, dry(true 면 만들지 않고 개수만) }
function _dreqFindPhone_(text) {
  var m = String(text == null ? '' : text).match(/(?:\+?82[-\s.]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g) || [];
  for (var i = 0; i < m.length; i++) { var p = _dreqPhone_(m[i]); if (p) return p; }
  return '';
}
function createDocRequestsBulk(year, 서류들, opts) {
  var g = _requireStaff_(); opts = opts || {};
  if (!_dreqCanSms_(g)) return { success: false, message: '일괄 요청은 관리자만 만들 수 있습니다.' };
  if (!_dreqBase_()) return { success: false, message: '서류 제출 앱 주소(SUBMIT_URL)가 아직 설정되지 않았습니다.' };
  year = Number(year) || new Date().getFullYear();
  var types = (서류들 || []).filter(function (t) { return _DREQ_TYPES_.indexOf(t) >= 0; });
  if (!types.length) return { success: false, message: '서류를 하나 이상 고르세요.' };
  var sendDay = /^\d{4}-\d{2}-\d{2}$/.test(String(opts.발송일 || '')) ? String(opts.발송일) : '';
  var days = Math.max(1, Math.min(60, Number(opts.유효일) || _DREQ_DAYS_));
  var baseMs = sendDay ? new Date(sendDay + 'T00:00:00+09:00').getTime() : Date.now(), expire = baseMs + days * 86400000 + (sendDay ? 86399000 : 0);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = _dreqSheet_(), reqRows = _dreqRows_(), taken = {}, live = {}, now = Date.now();
    reqRows.forEach(function (r) {
      taken[String(r['요청ID'])] = 1;
      if (String(r['연도']) === String(year) && String(r['상태']) === '대기' && _dreqMs_(r['만료일시']) > now) live[String(r['회원ID']) + '|' + String(r['서류'])] = 1;
    });
    var got = _mdocRowsOf_(year), emps = {}; (safe_(_getEmployees_) || []).forEach(function (e) { emps[String(e.직원ID)] = e; });
    var me = g.employee ? String(g.employee.직원ID || '') : 'admin', stamp = _nowStr_(), res = {}, rowsOut = [];
    types.forEach(function (t) { res[t] = { 대상: 0, 만듦: 0, 번호있음: 0, 번호없음: 0, 이미받음: 0, 이미요청: 0, 해당없음: 0 }; });
    _rows_(_memberSheet_()).forEach(function (m) {
      var id = String(m['회원ID'] || '').trim(); if (!id || !_isActive_(m['이용상태']) || String(m['이용구분'] || '').trim() !== '정원회원') return;
      var owner = emps[String(m['담당자'] || '')] || null, disp = null;
      types.forEach(function (t) {
        var R = res[t]; R.대상++;
        if (got[id + '|' + t]) { R.이미받음++; return; }
        if (live[id + '|' + t]) { R.이미요청++; return; }
        var tel = t === '가족협약서' ? _dreqFindPhone_(m['긴급연락처']) : _dreqPhone_(m['연락처']);
        R.만듦++; if (tel) R.번호있음++; else R.번호없음++;
        if (opts.dry) return;
        disp = disp || JSON.stringify(_dreqDisplay_(m, owner));
        var rid = _dreqNewId_(taken); taken[rid] = 1;
        var row = {}; row['요청ID'] = rid; row['회원ID'] = id; row['회원명'] = String(m['이름'] || ''); row['서류'] = t; row['연도'] = year; row['상태'] = '대기'; row['받는방식'] = '문자'; row['받는사람'] = t === '가족협약서' ? '보호자' : '회원'; row['연락처'] = tel;
        row['생성일시'] = stamp; row['만료일시'] = expire; row['생성자ID'] = me; row['표시JSON'] = disp; row['문자상태'] = '발송 전';
        rowsOut.push(_DREQ_HEAD_.map(function (h) { return row[h] == null ? '' : row[h]; }));
      });
    });
    if (rowsOut.length) {
      var hm = _headerMap_(sh), start = Math.max(2, sh.getLastRow() + 1);
      sh.getRange(start, 1, rowsOut.length, _DREQ_HEAD_.length).setNumberFormat('@').setValues(rowsOut);          // 열쇠가 숫자로 바뀌지 않게 글자 서식
    }
    return { success: true, dry: !!opts.dry, 연도: year, 발송일: sendDay, 결과: res, 만든수: rowsOut.length };
  } finally { lock.releaseLock(); }
}

// ── 제출 무효 처리 (2026-11-25 시험에서 필요해짐: 잘못 낸 서류를 다시 받을 길이 없었다) ──────────────────────────
//   제출된 요청을 '취소'로 돌리고(사유 필수) 서류 현황에서는 다시 미수령으로 보이게 한다 → 같은 칸에서 새 요청을 만들 수 있다. 제출 내용·서명·PDF 는 시트·드라이브에 그대로 남는다(기록 보존, 처리메모에 사유·일시·처리자).
//   최고관리자·행정담당자·국장 이상만(서류가 받은 것으로 잡힌 걸 되돌리는 일이라).
function voidDocSubmission(요청ID, 사유) {
  var g = _requireStaff_();
  if (!_dreqCanVoid_(g)) return { success: false, message: '제출을 무효로 하는 일은 관리자·행정담당자·국장 이상만 할 수 있습니다.' };
  var why = String(사유 == null ? '' : 사유).trim().slice(0, 80); if (!why) return { success: false, message: '무효로 하는 사유를 적어 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _dreqSheet_(), r = _dreqRows_().filter(function (x) { return String(x['요청ID']) === String(요청ID); })[0];
    if (!r) return { success: false, message: '요청을 찾을 수 없습니다.' };
    if (String(r['상태']) !== '제출') return { success: false, message: '제출된 요청이 아닙니다.' };
    var me = g.employee ? String(g.employee.직원ID || '') : 'admin';
    _updateRow_(sh, r._row, { 상태: '취소', 처리메모: '제출 무효: ' + why + ' (' + _nowStr_().slice(0, 16) + ' · ' + me + ') — 제출 내용·서명·PDF 는 그대로 보관' });
    return { success: true };
  } finally { lock.releaseLock(); }
}
