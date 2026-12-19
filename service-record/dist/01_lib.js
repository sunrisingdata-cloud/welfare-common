// ============================================================================
// 공통 라이브러리 — 스프레드시트 접근, 컬럼제목 기반 읽기/쓰기, 채번
//   컬럼은 열 번호가 아니라 헤더(1행) 제목으로 찾는다. 중간 열이 삭제돼도 안 깨짐.
// ============================================================================

var _SS_CACHE_ = {};
// 데이터 스프레드시트 ID 확정: 프로퍼티/CONFIG → 없으면 이 스크립트가 붙어 있는 스프레드시트("사본 만들기" 배포)
function _dataSsId_() {
  var id = CONFIG.데이터_SS_ID || _prop_('데이터_SS_ID') || CONFIG.기초정보_SS_ID || _prop_('기초정보_SS_ID');
  if (!id) { try { var a = SpreadsheetApp.getActiveSpreadsheet(); if (a) id = a.getId(); } catch (e) {} }
  return id;
}
function _ss_(key) {
  var id = _dataSsId_() || CONFIG[key] || _prop_(key);
  if (!id) throw new Error('데이터 스프레드시트를 찾을 수 없습니다. 웹앱에서 "초기 설정"을 실행하거나 설정_스프레드시트생성() 을 먼저 실행하세요.');
  if (!_SS_CACHE_[id]) { _tm_('~'); _SS_CACHE_[id] = SpreadsheetApp.openById(id); _tm_('파일열기'); }
  return _SS_CACHE_[id];
}
function _sheet_(ssKey, name) {
  var s = _ss_(ssKey).getSheetByName(name);
  if (!s) throw new Error('시트 없음: ' + name + ' (' + ssKey + ')');
  return s;
}

// 시트 전체 → [{컬럼제목: 값, _row: 실제행번호}]
// 새벽 일괄 계산처럼 '읽기만 하는' 실행에서만 true 로 켠다 — 켜져 있으면 _rows_ 도 실행 1회 캐시(_rowsCached_)를 쓴다(회원 수백 명을 도는 계산이 같은 시트를 수백 번 읽지 않게).
var _ROWS_ALWAYS_CACHE_ = false;
function _rows_(sheet) {
  if (_ROWS_ALWAYS_CACHE_) return _rowsCached_(sheet);
  return _rowsRead_(sheet);
}
// 읽기 요청 한 번 안의 시트 기억(2026-12-11 속도) — rpc 가 읽기 요청(get…·list… 등)일 때만 {} 로 켠다. 한 요청 안에서 같은 시트를 두세 번 읽던 것을
//   한 번만 읽는다. 기억하는 것은 시트 값(2차원 배열)뿐이고 줄 객체는 부를 때마다 새로 만든다(받은 쪽이 고치거나 정렬해도 다른 곳에 번지지 않게).
//   이 파일의 쓰기 함수(_append_·_updateRow_·_ensureSheet_·_addMissingCols_·_deleteRowsGrouped_)를 부르면 기억을 비운다.
var _READ_MEMO_ = null;
// _WROTE_: 이 요청이 lib 쓰기 함수로 시트에 썼다 — 이름이 읽기인 요청이어도 rpc 가 결재함·기준표 기억 버전을 올린다(51_auth.js).
var _WROTE_ = false;
function _readMemoClear_() { if (_READ_MEMO_) _READ_MEMO_ = {}; _SRV_OFF_ = true; _WROTE_ = true; }

// 기준표·회원 명단 서버 기억(2026-12-11 속도) — 거의 바뀌지 않는데 화면마다 읽던 시트의 값을 구글 서버 기억(CacheService)에 10분 둔다.
//   PC·폰에는 남지 않는다. 열쇠에 ap:ver(92_inbox.js — 앱에서 무엇이든 저장하면 바뀜)를 넣어 저장이 생기면 저절로 새로 읽는다.
//   읽기 요청(_READ_MEMO_ 가 켜진 rpc)에서만 쓰고, 그 요청이 시트에 쓰는 순간부터는 쓰지 않는다(_SRV_OFF_). 저장 요청·트리거·편집기 함수는 늘 시트를 바로 읽는다.
//   앱을 거치지 않고 시트를 직접 고친 것(편집기 함수·새벽 계산 등)은 늦어도 10분 뒤 보인다. 날짜 칸은 Date 그대로 되살린다.
var _SRV_SHEETS_ = { '일지정의': 1, '프로그램': 1, '직급체계': 1, '사건유형': 1, '장소': 1, '취업장목록': 1, '회원기초정보': 1, '직원부가정보': 1 };
var _SRV_OFF_ = false, _SRV_TTL_ = 600;
function _srvKey_(name) { return 'sv:' + (typeof _apVer_ === 'function' ? _apVer_() : '0') + ':' + name; }
function _srvValsGet_(key) {
  var s = _cacheGetBig_(key); if (s == null) return null;
  try { return JSON.parse(s, function (k, v) { return (v && typeof v === 'object' && typeof v.$d === 'number' && Object.keys(v).length === 1) ? new Date(v.$d) : v; }); } catch (e) { return null; }
}
function _srvValsPut_(key, vals) {          // key 는 읽기 전에 만든 것을 그대로 받는다 — 읽는 사이 버전이 올라가면 옛 값이 새 버전 열쇠에 들어가지 않게
  try { _cachePutBig_(key, JSON.stringify(vals, function (k, v) { var o = this[k]; return Object.prototype.toString.call(o) === '[object Date]' ? { $d: o.getTime() } : v; }), _SRV_TTL_); } catch (e) {}
}
// 100KB 넘는 글을 조각으로 나눠 서버 기억에 넣고 꺼낸다 — 조각을 다 넣은 뒤 조각 수를 적으므로, 조각 수가 보이면 조각이 다 있거나(하나라도 없으면 null).
var _BIG_CHUNK_ = 25000;
function _cacheGetBig_(base) {
  var cache; try { cache = CacheService.getScriptCache(); } catch (e) { return null; }
  var n = 0; try { n = Number(cache.get(base) || 0); } catch (e) { return null; }
  if (!(n > 0)) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push(base + ':' + i);
  var got = {}; try { got = cache.getAll(keys) || {}; } catch (e) { return null; }
  var parts = keys.map(function (k) { return got[k]; });
  return parts.every(function (p) { return typeof p === 'string'; }) ? parts.join('') : null;
}
function _cachePutBig_(base, s, ttl) {
  var m = Math.ceil(s.length / _BIG_CHUNK_) || 1; if (m > 200) return false;
  var cache = CacheService.getScriptCache(), put = {};
  for (var c = 0; c < m; c++) put[base + ':' + c] = s.slice(c * _BIG_CHUNK_, (c + 1) * _BIG_CHUNK_);
  cache.putAll(put, ttl); cache.put(base, String(m), ttl);
  return true;
}
function _rowsRead_(sheet) {
  if (!sheet) return [];
  var mk = null, vals = null;
  var sn = null;
  if (_READ_MEMO_) { try { sn = sheet.getName(); mk = sheet.getParent().getId() + '::' + sn; } catch (e) { mk = null; } if (mk && _READ_MEMO_[mk]) vals = _READ_MEMO_[mk]; }
  var srv = !!(mk && !_SRV_OFF_ && _SRV_SHEETS_[sn]), skey = srv ? _srvKey_(sn) : null;
  if (!vals && srv) { vals = _srvValsGet_(skey); if (vals) { _READ_MEMO_[mk] = vals; _tm_('서버기억:' + sn); } }
  if (!vals) {
    if (sheet.getLastRow() < 2) { if (mk) _READ_MEMO_[mk] = [[]]; return []; }
    vals = sheet.getDataRange().getValues();
    if (mk) _READ_MEMO_[mk] = vals;
    if (srv && !_SRV_OFF_) _srvValsPut_(skey, vals);
  }
  if (vals.length < 2) return [];
  var head = vals[0].map(function (t) { return (t == null ? '' : t).toString().trim(); });
  var out = [];
  for (var r = 1; r < vals.length; r++) {
    var o = { _row: r + 1 };
    for (var c = 0; c < head.length; c++) if (head[c]) o[head[c]] = vals[r][c];
    out.push(o);
  }
  return out;
}

// 무거운 칸(서명 그림 등)을 빼고 시트를 읽는다(2026-11-18). 빼는 칸 사이사이의 이어진 칸 묶음마다 한 번씩 읽어 붙인다.
//   진단_시트크기 결과: 월별기록 565줄을 통째로 읽는 데 2초 — 대부분이 서명 그림(한 칸 최대 4.5만 자)을 함께 실어 나르는 시간이었다.
function _rowsSkip_(sheet, skipNames) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  var lr = sheet.getLastRow(), lc = sheet.getLastColumn();
  var head = sheet.getRange(1, 1, 1, lc).getValues()[0].map(function (t) { return (t == null ? '' : t).toString().trim(); });
  var skip = {}, n = 0;
  head.forEach(function (h, i) { if (skipNames.indexOf(h) !== -1) { skip[i] = true; n++; } });
  if (!n) return _rowsRead_(sheet);
  var segs = [], s = -1;
  for (var c = 0; c <= lc; c++) {
    if (c < lc && !skip[c]) { if (s < 0) s = c; }
    else if (s >= 0) { segs.push([s, c - 1]); s = -1; }
  }
  var blocks = segs.map(function (g) { return { g: g, v: sheet.getRange(2, g[0] + 1, lr - 1, g[1] - g[0] + 1).getValues() }; });
  var out = [];
  for (var r = 0; r < lr - 1; r++) {
    var o = { _row: r + 2 };
    blocks.forEach(function (b) { for (var k = 0; k <= b.g[1] - b.g[0]; k++) { var h = head[b.g[0] + k]; if (h) o[h] = b.v[r][k]; } });
    out.push(o);
  }
  return out;
}
// 한 줄만 읽는다(머리글 + 그 줄) — _rows_() 와 같은 모양의 객체({_row, 머리글: 값}).
function _rowAt_(sheet, rowNum) {
  var lc = sheet.getLastColumn();
  var head = sheet.getRange(1, 1, 1, lc).getValues()[0], vals = sheet.getRange(rowNum, 1, 1, lc).getValues()[0];
  var o = { _row: rowNum };
  head.forEach(function (h, i) { h = (h == null ? '' : h).toString().trim(); if (h) o[h] = vals[i]; });
  return o;
}

// 열쇠 칸에서 줄을 찾아 그 줄(들)만 읽는다 — 문서 하나를 열 때 시트를 통째로 읽지 않게(2026-11-28). _rows_() 와 같은 모양의 객체 배열.
//   같은 열쇠의 줄이 여럿이면(참여기록) 첫 줄~끝 줄을 한 번에 읽고 맞는 줄만 남긴다.
function _rowsByKey_(sheet, keyCol, id) {
  if (!sheet) return [];
  if (_ROWS_ALWAYS_CACHE_) {          // 새벽 일괄 계산 — 시트를 한 번 읽어 둔 것에서 거른다(회원마다 시트를 세 번씩 읽지 않게, 2026-12-11 검토)
    var key0 = String(id).trim();
    return _rowsCached_(sheet).filter(function (o) { return String(o[keyCol]).trim() === key0; });
  }
  if (sheet.getLastRow() < 2) return [];
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (t) { return (t == null ? '' : t).toString().trim(); });
  var k = head.indexOf(keyCol); if (k < 0) return [];
  var key = String(id).trim(), col = sheet.getRange(2, k + 1, sheet.getLastRow() - 1, 1).getValues(), first = -1, last = -1;
  for (var i = 0; i < col.length; i++) if (String(col[i][0]).trim() === key) { if (first < 0) first = i; last = i; }
  if (first < 0) return [];
  return sheet.getRange(first + 2, 1, last - first + 1, head.length).getValues()
    .map(function (v, n) { var o = { _row: first + 2 + n }; head.forEach(function (h, c) { if (h) o[h] = v[c]; }); return o; })
    .filter(function (o) { return String(o[keyCol]).trim() === key; });
}
// 줄 번호 여러 개를 이어진 묶음마다 한 번에 지운다(아래부터) — 한 줄씩 지우면 줄마다 서버를 오간다.
function _deleteRowsGrouped_(sheet, rowNums) {
  _readMemoClear_();
  var a = rowNums.slice().sort(function (x, y) { return y - x; });
  for (var i = 0; i < a.length;) {
    var n = 1; while (i + n < a.length && a[i + n] === a[i] - n) n++;
    if (n === 1) sheet.deleteRow(a[i]); else sheet.deleteRows(a[i] - n + 1, n);
    i += n;
  }
}

// 실행 1회당 캐시가 붙은 _rows_() — 오직 순수 조회(읽기 전용) 경로에서만 쓸 것. 같은
// 실행 안에서 방금 쓴 값을 바로 다시 읽어야 하는 곳(저장 직후 중복 확인 등)엔 쓰면
// 안 된다(캐시가 옛 값을 돌려줌) — 그런 곳은 그냥 _rows_() 를 쓴다.
// 2026-09-29 회원상세·애뉴얼리포트가 느리다는 신고 — getMemberAnnual 안에서
// _memberJournals_(13개 시트 조회)가 2번, _yearGoalMap_(월별기록·연말평가)이 2번
// (올해/작년) 중복 호출되고 있었다. 같은 이유로 이 두 화면(71_memberview.js/
// 72_annual.js)에서만 _rows_ 대신 이걸 쓰게 바꿨다.
var _ROWS_CACHE_ = {};
function _rowsCached_(sheet) {
  if (!sheet) return [];
  var key;
  try { key = sheet.getParent().getId() + '::' + sheet.getSheetId(); }
  catch (e) { return _rowsRead_(sheet); }
  if (_ROWS_CACHE_[key]) return _ROWS_CACHE_[key];
  return _ROWS_CACHE_[key] = _rowsRead_(sheet);
}

// 헤더(1행) 제목 → 0-based 컬럼 인덱스 맵
function _headerMap_(sheet) {
  var last = Math.max(1, sheet.getLastColumn());
  var h = sheet.getRange(1, 1, 1, last).getValues()[0];
  var m = {};
  h.forEach(function (t, i) { if (t !== '' && t != null) m[t.toString().trim()] = i; });
  return m;
}

// 시트 확보(없으면 생성) + 헤더 세팅(비어 있을 때만)
function _ensureSheet_(ss, name, headers) {
  var s = ss.getSheetByName(name);
  if (!s) { _readMemoClear_(); s = ss.insertSheet(name); }
  if (headers && headers.length && s.getRange(1, 1).getValue() !== headers[0]) {
    _readMemoClear_();
    s.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    s.setFrozenRows(1);
  }
  return s;
}

// 기존 시트에 헤더에 없는 컬럼을 오른쪽에 추가 (데이터 보존). 추가된 컬럼명 배열 반환.
function _addMissingCols_(sheet, headers) {
  var last = sheet.getLastColumn();
  var have = last ? sheet.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
  var add = headers.filter(function (h) { return have.indexOf(h) === -1; });
  if (add.length) {
    _readMemoClear_();
    var need = have.length + add.length - sheet.getMaxColumns();          // 시트의 열이 모자라면 먼저 늘린다(없으면 범위 밖 오류로 시트를 못 연다, 2026-11-18)
    if (need > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), need);
    sheet.getRange(1, have.length + 1, 1, add.length).setValues([add])
      .setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
  }
  return add;
}

// 쓸 때: = + - @ 로 시작하는 글은 수식으로 읽히지 않게 앞에 ' 를 붙인다(55_qna.js 에서 옮김)
function _qnSafe_(v) { var t = v == null ? '' : String(v); return /^[=+\-@]/.test(t) ? "'" + t : t; }
// 문자열 값에만 적용(숫자·Date·불리언은 그대로)
function _formulaSafe_(v) { return typeof v === 'string' ? _qnSafe_(v) : v; }

// 객체 한 개를 헤더 순서에 맞춰 append. 헤더에 없는 키는 무시, 없는 헤더는 빈 값.
function _append_(sheet, obj) {
  _readMemoClear_();
  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (t) { return (t == null ? '' : t).toString().trim(); });
  var row = head.map(function (h) { return (h && (h in obj)) ? _formulaSafe_(obj[h]) : ''; });
  sheet.appendRow(row);
  return sheet.getLastRow();
}

// 특정 행을 객체로 부분 업데이트 (컬럼제목 기준)
function _updateRow_(sheet, rowNum, obj) {
  _readMemoClear_();
  var hm = _headerMap_(sheet);
  Object.keys(obj).forEach(function (k) {
    if (k in hm) sheet.getRange(rowNum, hm[k] + 1).setValue(_formulaSafe_(obj[k]));
  });
}

// 확인·연결 코드용 숫자 n자리(n ≤ 10, 앞자리 0 가능) — Math.random 대신 Utilities.getUuid 난수(88_member_work.js 와 같은 방식)
function _randDigits_(n) {
  return ('0000000000' + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 10000000000)).slice(-10).slice(-n);
}

function _todayYmd_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function _nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _ymd_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var m = v.toString().match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : v.toString().slice(0, 10);
}
function _uuid_() { return Utilities.getUuid(); }

// 종류별 접두사 채번 (개별지원_SS_ID 의 '채번' 시트). 예: nextSeq_('IM') → 'IM-2026-0001'
function nextSeq_(prefix) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '채번', ['접두사', '연도', '마지막번호']);
    var year = new Date().getFullYear();
    var data = sh.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === prefix && data[i][1] == year) {
        var n = (parseInt(data[i][2], 10) || 0) + 1;
        sh.getRange(i + 1, 3).setValue(n);
        return prefix + '-' + year + '-' + ('0000' + n).slice(-4);
      }
    }
    sh.appendRow([prefix, year, 1]);
    return prefix + '-' + year + '-0001';
  } finally {
    lock.releaseLock();
  }
}

// 회원ID: M + 4자리 (연도 무관, 사람 단위). 채번 시트에 접두사 'M', 연도 0 으로 관리.
function nextMemberId_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '채번', ['접두사', '연도', '마지막번호']);
    var data = sh.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] === 'M' && data[i][1] == 0) {
        var n = (parseInt(data[i][2], 10) || 0) + 1;
        sh.getRange(i + 1, 3).setValue(n);
        return 'M' + ('0000' + n).slice(-4);
      }
    }
    sh.appendRow(['M', 0, 1]);
    return 'M0001';
  } finally {
    lock.releaseLock();
  }
}

function safe_(fn) { try { return fn(); } catch (e) { return { _error: e.toString() }; } }

// ── 성능 측정(2026-11-15, 임시 — 불러오기·저장·결재가 어디서 오래 걸리는지 찾는 용도. 원인을 찾고 고친 뒤 지울 것) ──────────
//   호출 하나(rpc)마다 단계별 걸린 시간을 모아 0.5초 넘은 호출만 최근 40건을 기억해 둔다(스크립트 캐시, 6시간).
//   편집기에서 '진단_최근호출시간' 을 실행하면 로그로 보여 준다. 읽기·쓰기에는 영향이 없다(실패해도 조용히 넘어감).
var _TM_ = { t0: 0, last: 0, steps: [] };
function _tmBegin_() { _TM_.t0 = _TM_.last = Date.now(); _TM_.steps = []; }
function _tm_(label) { var n = Date.now(); _TM_.steps.push(label + ' ' + (n - _TM_.last) + 'ms'); _TM_.last = n; }
function _tmEnd_(name) {
  var total0 = Date.now() - _TM_.t0;
  _tmAgg_(String(name), total0);
  try {
    var total = total0; if (total < 500) return;
    var c = CacheService.getScriptCache(), raw = c.get('tm:ring'), arr = [];
    try { arr = raw ? JSON.parse(raw) : []; } catch (e) { arr = []; }
    arr.unshift({ at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm:ss'), fn: String(name), total: total, steps: _TM_.steps.join(' · ') });
    if (arr.length > 40) arr.length = 40;
    c.put('tm:ring', JSON.stringify(arr), 21600);
  } catch (e) {}
}
// ── 함수별 모아 보기(2026-12-10, 임시 — 속도 개선 전후를 숫자로 비교하려는 용도. 개선이 끝나면 지울 것) ──
//   0.5초 기준 없이 모든 호출을 함수별로 센다: 횟수·합계·가장 느린 값·최근 40개(느린 쪽 10% 계산용)·단계별 합계. 스크립트 캐시 6시간.
//   여러 직원이 동시에 부르면 몇 건 빠질 수 있다(잠금 없이 읽고 쓰므로) — 측정용이라 그대로 둔다. 화면이 잰 왕복 시간은 logClientTimes 가 'tm:cli' 에 모은다.
//   직원 이름·내용은 남기지 않는다(함수 이름과 숫자만).
function _tmAggPut_(key, fn, ms, steps) {
  try {
    var c = CacheService.getScriptCache(), raw = c.get(key), agg = {};
    try { agg = raw ? JSON.parse(raw) : {}; } catch (e) { agg = {}; }
    var a = agg[fn] || (agg[fn] = { n: 0, sum: 0, max: 0, last: [], st: {} });
    a.n++; a.sum += ms; if (ms > a.max) a.max = ms; a.last.push(ms); if (a.last.length > 40) a.last.shift();
    (steps || []).forEach(function (x) { var l = x[0] === '~' || x[0] === '함수 끝까지' ? '그밖' : x[0]; a.st[l] = (a.st[l] || 0) + x[1]; });
    var out = JSON.stringify(agg); if (out.length < 95000) c.put(key, out, 21600);
  } catch (e) {}
}
function _tmAgg_(fn, total) {
  var steps = _TM_.steps.map(function (t) { var i = t.lastIndexOf(' '); return [t.slice(0, i), parseInt(t.slice(i + 1), 10) || 0]; });
  _tmAggPut_('tm:agg', fn, total, steps);
}
// 화면이 잰 왕복 시간(호출 버튼을 누른 순간 ~ 답이 화면에 온 순간) 묶음을 받는다. list = [[함수, ms], ...] 최대 60개.
function logClientTimes(list) {
  (Array.isArray(list) ? list : []).slice(0, 60).forEach(function (x) {
    if (!Array.isArray(x)) return; var fn = String(x[0] || '').replace(/[^\w~가-힣]/g, '').slice(0, 60), ms = Number(x[1]);
    if (fn && ms >= 0 && ms < 600000) _tmAggPut_('tm:cli', fn, Math.round(ms), null);
  });
  return { ok: true };
}
function _tmP90_(arr) { var s = arr.slice().sort(function (a, b) { return a - b; }); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] : 0; }
function 진단_호출시간요약() {
  _ownerOnly_(arguments[0]);
  var c = CacheService.getScriptCache(), sv = {}, cl = {};
  try { sv = JSON.parse(c.get('tm:agg') || '{}'); } catch (e) {}
  try { cl = JSON.parse(c.get('tm:cli') || '{}'); } catch (e) {}
  var names = Object.keys(sv).concat(Object.keys(cl).filter(function (k) { return !sv[k]; }));
  if (!names.length) { Logger.log('기록이 없습니다. 시험 주소(/dev)에서 앱을 써 본 뒤 6시간 안에 다시 실행하세요.'); return; }
  var s1 = function (ms) { return (ms / 1000).toFixed(2) + '초'; };
  names.sort(function (a, b) { var x = sv[a] || cl[a], y = sv[b] || cl[b]; return (y.sum) - (x.sum); });
  Logger.log('함수 | 횟수 | 서버 평균 · 느린10% · 최대 | 화면 왕복 평균 · 느린10% | 서버 단계 평균');
  names.forEach(function (k) {
    var a = sv[k], b = cl[k], line = k + ' | ' + ((a || b).n) + '회';
    if (a) line += ' | 서버 ' + s1(a.sum / a.n) + ' · ' + s1(_tmP90_(a.last)) + ' · ' + s1(a.max);
    if (b) line += ' | 화면 ' + s1(b.sum / b.n) + ' · ' + s1(_tmP90_(b.last));
    if (a) line += ' | ' + Object.keys(a.st).map(function (t) { return t + ' ' + s1(a.st[t] / a.n); }).join(', ');
    Logger.log(line);
  });
}
function 진단_호출시간초기화() { _ownerOnly_(arguments[0]); CacheService.getScriptCache().removeAll(['tm:agg', 'tm:cli', 'tm:ring']); Logger.log('지웠습니다.'); }
function 진단_최근호출시간() {
  _ownerOnly_(arguments[0]);
  var raw = CacheService.getScriptCache().get('tm:ring'), arr = []; try { arr = raw ? JSON.parse(raw) : []; } catch (e) {}
  if (!arr.length) { Logger.log('기록이 없습니다. 앱에서 저장·결재·일지 열기를 해 본 뒤 다시 실행하세요(0.5초 넘은 호출만 기록, 6시간 보관).'); return; }
  arr.forEach(function (x) { Logger.log(x.at + '  ' + x.fn + '  총 ' + (x.total / 1000).toFixed(1) + '초\n      ' + x.steps); });
}

// ── 데이터 크기 진단 (2026-11-18, 읽기 전용) ─────────────────────────────────────────────
//   시트를 계속 쓸 때 "언제 어디가 무거워지는지"를 숫자로 보려는 함수. 데이터 파일의 탭마다 줄 수·열 수·통째로 읽는 데 걸린 시간,
//   업무 날짜 칸 기준 연도별 줄 수(2025·2026), 올해 속도로 늘 때 5년 뒤 예상 줄 수와 예상 읽기 시간, 파일 전체 칸 사용량(한도 1천만 칸)을 로그에 적는다.
//   이름 등 개인정보는 적지 않는다(탭 이름과 숫자만). 연도는 업무 날짜 칸(일시·기록일·면담일 등)으로 세며, 없으면 생성일시로 센다 —
//   앱시트에서 옮긴 옛 기록은 생성일시가 이전한 날이라 업무 날짜 칸을 먼저 쓴다.
function 진단_시트크기() {
  _ownerOnly_(arguments[0]);
  var t0 = Date.now(), ss = _ss_('데이터_SS_ID'), sheets = ss.getSheets(), LIMIT = 10000000;
  var DATE_COLS = ['일시', '기록일', '면담일', '평가일', '상담일', '방문일', '재사정일', '종결일', '작성일', '연월일', '날짜', '일자', '발생일자', '생성일시', '작성일시'];
  var now = new Date(), y = now.getFullYear(), monthsGone = now.getMonth() + now.getDate() / 31;
  var yearOf = function (v) {
    if (Object.prototype.toString.call(v) === '[object Date]') return v.getFullYear();
    var m = String(v || '').match(/(20\d\d)[-./년\s]/); return m ? Number(m[1]) : 0;
  };
  var rows = [], cells = 0, dataCells = 0, skipped = 0;
  sheets.forEach(function (sh) {
    var lr = sh.getLastRow(), lc = sh.getLastColumn();
    cells += sh.getMaxRows() * sh.getMaxColumns(); dataCells += lr * lc;
    var r = { name: sh.getName(), rows: Math.max(0, lr - 1), cols: lc, ms: null, col: '', y1: 0, y0: 0 };
    if (lr >= 2 && lc >= 1 && Date.now() - t0 < 300000) {
      var a = Date.now(), v = sh.getRange(1, 1, lr, lc).getValues();
      r.ms = Date.now() - a;
      var head = v[0].map(function (h) { return String(h == null ? '' : h).trim(); }), ci = -1;
      for (var k = 0; k < DATE_COLS.length && ci < 0; k++) { ci = head.indexOf(DATE_COLS[k]); if (ci >= 0) r.col = DATE_COLS[k]; }
      if (ci >= 0) for (var i = 1; i < v.length; i++) { var yy = yearOf(v[i][ci]); if (yy === y) r.y1++; else if (yy === y - 1) r.y0++; }
    } else if (lr >= 2) skipped++;
    rows.push(r);
  });
  rows.sort(function (a, b) { return b.rows - a.rows; });
  var perYear = function (r) { return r.y1 ? Math.round(r.y1 * 12 / monthsGone) : 0; };
  Logger.log('■ 데이터 파일 칸 사용량 ' + cells.toLocaleString() + ' / ' + LIMIT.toLocaleString() + ' (' + (cells / LIMIT * 100).toFixed(1) + '퍼센트) · 그중 실제 데이터가 든 범위 ' + dataCells.toLocaleString() + '칸(' + (dataCells / LIMIT * 100).toFixed(1) + '퍼센트) · 나머지는 탭마다 미리 잡힌 빈 줄·빈 열 · 탭 ' + sheets.length + '개');
  Logger.log('■ 탭별 (줄 수 많은 순) — 줄 · 열 · 통째로 읽기 · 연도별(' + String(y - 1) + '/' + String(y) + ', 기준 칸) · 올해 속도면 1년에 · 5년 뒤 줄 · 5년 뒤 읽기(추정)');
  var totalRows = 0, totalMs = 0, totalYear = 0;
  rows.forEach(function (r) {
    totalRows += r.rows; totalMs += r.ms || 0; totalYear += perYear(r);
    if (!r.rows) return;
    var py = perYear(r), r5 = r.rows + py * 5, ms5 = r.ms != null && r.rows ? Math.round(r.ms * r5 / r.rows) : null;
    Logger.log('  ' + [r.name, String(r.rows) + '줄', String(r.cols) + '열', r.ms == null ? '(시간 부족으로 안 읽음)' : String(r.ms) + 'ms',
      r.col ? (String(r.y0) + '/' + String(r.y1) + ' (' + r.col + ')') : '(날짜 칸 없음)', py ? '+' + String(py) + '줄' : '-', py ? String(r5) + '줄' : '-', ms5 != null && py ? String(ms5) + 'ms' : '-'].join(' · '));
  });
  Logger.log('■ 합계 ' + totalRows.toLocaleString() + '줄 · 전 탭 통째로 읽기 ' + String(totalMs) + 'ms · 올해 속도면 1년에 약 +' + totalYear.toLocaleString() + '줄' + (skipped ? ' · 시간 부족으로 안 읽은 탭 ' + skipped + '개' : ''));
  Logger.log('※ 읽기 시간은 그때그때 달라집니다(0.2~1초 차이). 5년 뒤 값은 올해 속도가 그대로라는 가정의 단순 추정입니다.');
}
