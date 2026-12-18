// ============================================================================
// 자원봉사자 명부 — 본인 확인(이름+생년월일)만 이 앱에서. 등록·명단관리는 서비스기록(78_volunteer.js)
//   쪽에서 한다(2026-09-23 이전 — 이 앱이 access:ANYONE 이라 직원 판정이 안정적이지 않았다).
//
//   2026-10-13 본인 확인 방식 변경: 예전엔 이름을 검색해서 고르기만 하면 들어가 남의 일지도 볼 수 있었다.
//   이제 이름 + 생년월일이 둘 다 맞아야 들어가고, 들어가면 서버가 임시 입장권(token)을 준다. 이후 일지 조회·제출은
//   그 입장권으로만 된다(봉사자ID 만 알아서는 못 읽는다 — 이 앱의 전역 함수는 브라우저에서 직접 불러도 되기 때문).
//   생년월일이 비어 있는 봉사자는 입장시키지 않고 입력값도 저장하지 않는다(2026-12-18 — 담당 직원이 서비스기록에서 먼저 등록).
// ============================================================================

var _VOL_HEADERS_ = ['봉사자ID', '이름', '연락처', '등록일시', '등록자', '활성', '생년월일', '이메일', '담당직원ID', '담당직원명', 'VMS아이디'];
function _volSheet_() {
  var s = _ensureSheet_('자원봉사자명부', _VOL_HEADERS_);
  _ensureCols_(s, _VOL_HEADERS_);
  return s;
}

// 같은 이름으로 틀리게 계속 입력하는 걸 막는다 — 10분에 5번까지.
var _VOL_NAME_MAX_FAIL_ = 5;
var _VOL_NAME_WINDOW_SEC_ = 600;
// 하루(서울 날짜 기준) 같은 이름 20번까지. 캐시는 최대 6시간만 보관돼서 스크립트 속성 한 칸(VOL_FAIL_DAY)에 센다.
// shortcut: 이름 칸을 1000개까지만 세고 넘으면 새 이름은 세지 않음 — 속성 용량 보호, 수천 개 이름으로 채우는 공격이 걱정되면 시트로 옮길 것.
var _VOL_NAME_DAY_MAX_ = 20;
var _VOL_DAY_KEYS_MAX_ = 1000;
function _nameKey_(name) { return 'vf_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, name)); }
function _dayFails_() {
  var o = {};
  try { o = JSON.parse(PropertiesService.getScriptProperties().getProperty('VOL_FAIL_DAY') || '{}'); } catch (e) { o = {}; }
  var today = _todayYmd_();
  return (o && o.d === today && o.c) ? o : { d: today, c: {} };
}
function _nameLocked_(name) {
  return Number(CacheService.getScriptCache().get(_nameKey_(name)) || 0) >= _VOL_NAME_MAX_FAIL_ ||
    Number(_dayFails_().c[_nameKey_(name)] || 0) >= _VOL_NAME_DAY_MAX_;
}
function _nameFail_(name) {
  var c = CacheService.getScriptCache(), k = _nameKey_(name);
  c.put(k, String(Number(c.get(k) || 0) + 1), _VOL_NAME_WINDOW_SEC_);
  var o = _dayFails_();
  if (o.c[k] != null || Object.keys(o.c).length < _VOL_DAY_KEYS_MAX_) {
    o.c[k] = Number(o.c[k] || 0) + 1;
    PropertiesService.getScriptProperties().setProperty('VOL_FAIL_DAY', JSON.stringify(o));
  }
}

// 생년월일 → 'yyyy-MM-dd' (숫자 8자리·구분자 있는 형식·시트가 날짜로 바꾼 값 모두). 인식 못 하면 ''.
function _normBirth_(v) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var d = String(v).replace(/\D/g, '');
  if (d.length !== 8) return '';
  var y = Number(d.slice(0, 4)), m = Number(d.slice(4, 6)), day = Number(d.slice(6, 8));
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) return '';
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
}

var _TOKEN_TTL_SEC_ = 6 * 60 * 60;
function _issueToken_(봉사자ID) {
  var t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put('vt_' + t, String(봉사자ID), _TOKEN_TTL_SEC_);
  return t;
}
// 입장권 → 봉사자ID (없거나 만료면 ''). 일지 조회·제출은 반드시 이걸 거친다.
function _volIdFromToken_(token) {
  token = String(token || '');
  if (!/^[0-9a-f]{40,80}$/.test(token)) return '';
  return CacheService.getScriptCache().get('vt_' + token) || '';
}

function _verifyFail_(msg) { return { success: false, message: msg }; }

// 이름 + 생년월일 확인 → 입장권과 최근 일지.
function verifyVolunteer(이름, 생년월일) {
  var name = String(이름 || '').trim();
  var birth = _normBirth_(생년월일);
  if (!name) return _verifyFail_('이름을 입력해주세요.');
  if (!birth) return _verifyFail_('생년월일을 숫자 8자리로 입력해주세요. 예) 19900102');
  if (_nameLocked_(name)) return _verifyFail_('입력이 여러 번 맞지 않아 잠시 잠겼습니다. 잠시 뒤(하루 20번 넘게 틀리면 내일) 다시 시도하거나 담당 직원에게 문의해주세요.');

  var sh = _volSheet_();
  var same = _rows_(sh).filter(function (r) {
    return r['봉사자ID'] && String(r['활성'] || 'Y').toUpperCase() !== 'N' && String(r['이름'] || '').trim() === name;
  });
  var hit = same.filter(function (r) { return _normBirth_(r['생년월일']) === birth; })[0];
  if (!hit) {
    // 생년월일이 비어 있으면 입력값을 저장하지 않고 들여보내지도 않는다(먼저 입력한 사람이 차지하는 것 방지, 2026-12-18).
    if (same.some(function (r) { return !_normBirth_(r['생년월일']); })) return _verifyFail_('담당 직원에게 생년월일 등록을 요청해 주세요.');
  }
  if (!hit) {
    _nameFail_(name);
    return _verifyFail_('이름 또는 생년월일이 맞지 않습니다. 처음이시면 담당 직원에게 등록을 요청해주세요.');
  }
  return {
    success: true, token: _issueToken_(hit['봉사자ID']),
    봉사자명: String(hit['이름'] || ''), 최근일지: _myJournals_(String(hit['봉사자ID'])).slice(0, 10)
  };
}
