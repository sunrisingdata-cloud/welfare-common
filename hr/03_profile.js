// =========================================================================
// 기관 기초 설정 — 기관 이름·로고 (공용판, 2026-12-01 사용자 요청: 기관 로고도 등록하는 방식, 기관 이름도 직접 입력)
//   시트 `기관설정`(항목 | 값) 에 저장한다. 코드는 어떤 기관 이름도 알지 못한다 — 이름이 필요한 곳(메일·화면·경력 기록)은 _orgName_() 로만 읽는다.
//   · 보기: 로그인한 직원 누구나(왼쪽 위 로고·이름, 메일 문구에 쓰임). 고치기: 마스터 관리자만.
//   · 로고는 PNG·JPEG·WEBP 그림만 받는다(SVG 는 스크립트를 담을 수 있어 거절). 화면에서 작게 줄여 올리고, 서버도 크기·글자를 다시 확인한다.
//     시트 한 칸은 5만 자까지라 그림을 4만 자씩 조각내어 `로고조각1…N` 줄에 나눠 담는다.
//   · 시트 머리글(항목·값)·항목 이름을 바꾸지 말 것 — 다른 앱이 같은 시트를 읽게 될 수 있다.
// =========================================================================

var PROFILE_SHEET = '기관설정';
var PROFILE_HEADERS = ['항목', '값'];
var PROFILE_NAME_MAX = 40;
var PROFILE_LOGO_MAX = 160000;          // 받아들이는 로고 글자 수 상한(data URL 전체) ≈ 120KB
var PROFILE_CHUNK = 40000;              // 한 칸에 담는 조각 크기(시트 한 칸 한도 5만 자 아래)
var PROFILE_CACHE_KEY = 'org:profile:v1';

// 시트 → { 항목: 값 }. 시트가 없으면 만들지 않고 빈 객체(읽기만으로 시트를 만들지 않는다).
function _profileRead_() {
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName(PROFILE_SHEET);
  var out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    var k = String(r[0] == null ? '' : r[0]).trim();
    if (k) out[k] = r[1] == null ? '' : String(r[1]);
  });
  return out;
}

// 조각들을 이어 붙인 로고(data URL). 조각 수·길이가 맞지 않으면 깨진 것으로 보고 없는 것으로 친다.
function _profileLogo_(kv) {
  var n = parseInt(kv['로고조각수'], 10) || 0;
  if (n < 1 || n > 6) return '';
  var s = '';
  for (var i = 1; i <= n; i++) s += kv['로고조각' + i] || '';
  return _profileLogoOk_(s) ? s : '';
}
function _profileLogoOk_(s) {
  return typeof s === 'string' && s.length <= PROFILE_LOGO_MAX && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+=*$/.test(s);
}

// 기관 이름. 설정하지 않았으면 ''. 메일·경력 기록 등 서버 쪽에서 쓴다.
function _orgName_() {
  try { return String(_profileRead_()['기관명'] || '').trim(); } catch (e) { return ''; }
}
// 메일 문구용 — 이름이 없으면 앱 이름으로 대신한다.
function _orgLabel_() { return _orgName_() || '인사·회계'; }
// 메일 HTML 본문용(기관 이름에 <, >, & 가 들어 있어도 깨지거나 끼어들지 않게)
function _orgLabelHtml_() { return _orgLabel_().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// 퇴사 처리(직원명부·호봉관리·경력 기록)를 시작하기 전에 부른다 — 기관 이름이 없으면 경력을 남길 근무처 이름이 없으므로, 아무것도 바꾸지 않고 멈춘다.
function _requireOrgNameForLeave_() {
  if (!_orgName_()) throw new Error('기관 이름이 설정되어 있지 않아 퇴사 경력을 기록할 수 없습니다. 설정 › 기초 설정에서 기관 이름을 먼저 입력해 주세요(마스터 관리자).');
}

// 화면용: 로그인한 직원 누구나(역할이 있는 사람). 로고를 포함해 5분 기억한다(저장하면 비운다).
function getOrgProfile() {
  if (!getMyRole()) throw new Error('이 시스템은 등록된 직원만 이용할 수 있습니다.');
  var cache = null; try { cache = CacheService.getScriptCache(); } catch (e) {}
  var hit = null; try { hit = cache && cache.get(_ck_(PROFILE_CACHE_KEY)); } catch (e) {}
  var base;
  if (hit) { try { base = JSON.parse(hit); } catch (e) { base = null; } }
  if (!base) {
    var kv = _profileRead_();
    base = { name: String(kv['기관명'] || '').trim(), logo: _profileLogo_(kv), updatedAt: kv['수정일시'] || '' };
    try { var s = JSON.stringify(base); if (cache && s.length < 90000) cache.put(_ck_(PROFILE_CACHE_KEY), s, 300); } catch (e) {}
  }
  return { name: base.name, logo: base.logo, updatedAt: base.updatedAt, canEdit: isMaster_(), edition: _appEdition_(), rules: _instRules_(), version: APP_VERSION };
}

// 저장(마스터 관리자만). p = { name, logo } — logo: undefined/null = 그대로, '' = 지움, 'data:image/…' = 새로 등록.
function saveOrgProfile(p) {
  requireMaster_();
  p = p || {};
  var name = String(p.name == null ? '' : p.name).replace(/[\r\n\t]+/g, ' ').trim();
  if (!name) return { success: false, message: '기관 이름을 입력해 주세요.' };
  if (name.length > PROFILE_NAME_MAX) return { success: false, message: '기관 이름은 ' + PROFILE_NAME_MAX + '자 이하로 입력해 주세요.' };
  var logoIn = p.logo;
  if (logoIn != null && logoIn !== '' && !_profileLogoOk_(logoIn)) {
    return { success: false, message: '로고는 PNG·JPEG·WEBP 그림(약 120KB 이하)만 등록할 수 있습니다.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { success: false, message: '다른 저장이 진행 중입니다. 잠시 뒤 다시 해 주세요.' };
  try {
    var kv = _profileRead_();
    var logo = (logoIn == null) ? _profileLogo_(kv) : logoIn;          // 그대로 두면 지금 로고를 다시 쓴다
    var rows = [['기관명', name]];
    var chunks = [];
    for (var i = 0; i < logo.length; i += PROFILE_CHUNK) chunks.push(logo.slice(i, i + PROFILE_CHUNK));
    rows.push(['로고조각수', String(chunks.length)]);
    chunks.forEach(function (c, idx) { rows.push(['로고조각' + (idx + 1), c]); });
    Object.keys(kv).forEach(function (k) { if (k === '기관명' || /^로고조각/.test(k) || k === '수정일시' || k === '수정자') return; rows.push([k, kv[k]]); });          // 다른 항목(기관 규칙 등)은 그대로 남긴다
    var who = ''; try { who = _whoEmail_() || ''; } catch (e) {}
    rows.push(['수정일시', Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss')]);
    rows.push(['수정자', who]);

    var sh = _ensureSheet_(PROFILE_SHEET, PROFILE_HEADERS);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();          // 옛 줄(조각 수가 줄어든 경우 포함)을 지우고 새로 쓴다
    sh.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);          // 글자로 저장(긴 글자·숫자처럼 보이는 값이 바뀌지 않게)
    SpreadsheetApp.flush();
    var back = _profileRead_();          // 방금 쓴 것을 다시 읽어 확인 — 긴 글자가 잘리거나 시트가 값을 바꿔 저장한 경우를 잡는다
    if (String(back['기관명'] || '') !== name || _profileLogo_(back) !== logo) {
      try { CacheService.getScriptCache().remove(_ck_(PROFILE_CACHE_KEY)); } catch (e) {}
      return { success: false, message: '저장한 내용을 다시 읽어 확인하지 못했습니다. 다시 시도해 주세요. 계속되면 로고를 더 작은 그림으로 바꿔 보세요.' };
    }
    try { CacheService.getScriptCache().remove(_ck_(PROFILE_CACHE_KEY)); } catch (e) {}
    return { success: true, name: name, hasLogo: !!logo };
  } finally {
    lock.releaseLock();
  }
}
