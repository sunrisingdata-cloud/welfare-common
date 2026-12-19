// ─────────────────────────────────────────────────────────────────────────────
// 회원 구분 자동 판정 + 주거이력 (2026-10)
//
// 월별기록의 '구분'(취업회원·독립회원·청년회원·신체건강집중지원군)은 직원이 고르지 않고,
// 회원 변화 기록에 입력된 값으로 그 달 기준으로 자동 판정한다. 한 회원이 여러 구분에 해당할 수 있다.
//   · 취업회원 = 그 달에 재직(휴직 포함) 중인 취업기록이 있다   (회원 변화 기록 → 취업기록)
//   · 독립회원 = 그 달 말일 기준 가장 최근 주거이력의 동거인이 '혼자'   (회원 변화 기록 → 주거이력)
//   · 청년회원 = 그 달 말일 기준 만 19~34세 (2026-11-23 사용자 요청으로 상한 38 → 34, 하한 19는 그대로)
//   · 신체건강집중지원군 = 그 달 말일까지의 최신 인바디 측정·내과질환이 '집중지원군' 기준(73_health.js _건강군판정_)에 해당
// 이번 달 판정은 새벽에 계산해 '회원구분캐시' 탭에 저장해 두고 읽는다(아래 '판정 결과 저장', 2026-10-31 — 예전엔 열 때마다 계산).
// 월별기록에는 제출 시점의 결과를 '구분' 칸에 문자열로 남긴다.
// ─────────────────────────────────────────────────────────────────────────────
var 청년_최소나이_ = 19, 청년_최대나이_ = 34;          // 2026-11-23: 상한 38 → 34(만 나이, 그 달 말일 기준). 이 한 줄만 바꾸면 된다
var 주거_동거인_LIST = ['혼자', '가족', '기타'];
var 주거_형태_LIST = ['자가', '전월세', '영구임대', '공동생활가정', '자립지원주택', '자립생활주택', '기타'];

var _RESREC_HEADERS_ = ['기록ID', '회원ID', '회원명', '변경일', '주거형태', '동거인', '비고', '작성자', '생성일시', '최종수정일'];
function _resRecSheet_() {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '주거이력', _RESREC_HEADERS_);
  safe_(function () { _addMissingCols_(sh, _RESREC_HEADERS_); });
  return sh;
}

function getResidenceRecords(회원ID) {
  _requireMemberAccess_(회원ID);
  return _resRecsOf_(회원ID);
}
function _resRecsOf_(회원ID) {          // 권한 확인 없이 — getMemberCategories·새벽 계산 전용
  return _rows_(_resRecSheet_())
    .filter(function (r) { return r['기록ID'] && String(r['회원ID']) === String(회원ID); })
    .map(function (r) {
      var o = {}; for (var k in r) { if (k === '_row') continue; o[k] = _pdfSafe_(r[k]); }
      o.변경일 = _ymd_(o.변경일) || o.변경일 || '';
      return o;
    })
    .sort(function (a, b) { return String(b.변경일).localeCompare(String(a.변경일)) || String(b.생성일시).localeCompare(String(a.생성일시)); });
}

function saveResidenceRecord(data) {
  _requireStaff_();
  data = data || {};
  if (!data.회원ID) return { success: false, message: '회원을 선택하세요.' };
  var _g = _requireMemberAccess_(data.회원ID);
  if (!_memberEditRight_(_g, String((getMember(data.회원ID) || {}).담당자 || '')).edit) return { success: false, message: '약물·주거이력 고치기는 회원 담당자·팀장·행정담당자만 할 수 있습니다.' };          // 2026-12-17 사용자 결정
  if (!String(data.변경일 || '').trim()) return { success: false, message: '변경일(이사·독립한 날)을 입력하세요.' };
  if (!String(data.동거인 || '').trim()) return { success: false, message: '동거인(혼자/가족/기타)을 선택하세요.' };
  var member = getMember(data.회원ID);
  var sh = _resRecSheet_();
  var obj = {
    회원ID: data.회원ID, 회원명: member ? member.이름 : '', 변경일: _ymd_(data.변경일),
    주거형태: data.주거형태 || '', 동거인: data.동거인, 비고: data.비고 || '', 최종수정일: _nowStr_()
  };
  if (data.기록ID) {
    var rows = _rows_(sh);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i]['기록ID']) === String(data.기록ID) && String(rows[i]['회원ID']) === String(data.회원ID)) {
        _updateRow_(sh, rows[i]._row, obj); return { success: true, 기록ID: data.기록ID, updated: true };
      }
    }
  }
  var id = nextSeq_('RS');
  obj['기록ID'] = id; obj['작성자'] = (safe_(whoAmI).employee || {}).직원ID || ''; obj['생성일시'] = _nowStr_();
  _append_(sh, obj);
  return { success: true, 기록ID: id };
}

function deleteResidenceRecord(기록ID, 회원ID) {
  _requireStaff_();
  if (!기록ID || !회원ID) return { success: false, message: '대상이 없습니다.' };
  var _g = _requireMemberAccess_(회원ID);
  if (!_memberEditRight_(_g, String((getMember(회원ID) || {}).담당자 || '')).edit) return { success: false, message: '약물·주거이력 고치기는 회원 담당자·팀장·행정담당자만 할 수 있습니다.' };          // 2026-12-17 사용자 결정
  var sh = _resRecSheet_(), rows = _rows_(sh);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['기록ID']) === String(기록ID) && String(rows[i]['회원ID']) === String(회원ID)) {
      sh.deleteRow(rows[i]._row); return { success: true };
    }
  }
  return { success: false, message: '기록을 찾을 수 없습니다.' };
}

// 판정 본체 — 회원(생년월일)·취업기록·주거이력과 기준 연·월을 받아 [{구분, 근거}] 를 돌려준다
function _calcCategories_(member, empRecs, resRecs, year, month, health) {
  var mm = ('0' + month).slice(-2);
  var mStart = year + '-' + mm + '-01';
  var mEnd = year + '-' + mm + '-' + ('0' + new Date(year, month, 0).getDate()).slice(-2);
  var out = [];
  empRecs = Array.isArray(empRecs) ? empRecs : []; resRecs = Array.isArray(resRecs) ? resRecs : [];

  // 취업회원
  var job = (empRecs || []).filter(function (r) {
    var s = _ymd_(r['입사일']), e = _ymd_(r['퇴사일']);
    if (!s || s > mEnd) return false;
    if (e && e < mStart) return false;
    if (!e && r['재직상태'] === '퇴사') return false;
    return true;
  });
  if (job.length) {
    var j = job[0];
    out.push({ 구분: '취업회원', 근거: (j['취업장명'] || '취업장') + ' ' + (j['재직상태'] === '휴직' ? '휴직 중' : '재직') + ' (입사 ' + _ymd_(j['입사일']) + ')' });
  }
  // 독립회원
  var res = (resRecs || []).filter(function (r) { return _ymd_(r['변경일']) && _ymd_(r['변경일']) <= mEnd; })
    .sort(function (a, b) { return String(_ymd_(b['변경일'])).localeCompare(String(_ymd_(a['변경일']))); })[0];
  if (res && res['동거인'] === '혼자') out.push({ 구분: '독립회원', 근거: '혼자 거주 (' + _ymd_(res['변경일']) + '부터' + (res['주거형태'] ? ', ' + res['주거형태'] : '') + ')' });
  // 신체건강집중지원군 — 그 달 말일까지의 최신 인바디 측정 + 내과질환으로 '건강관리 집중지원군' 기준에 해당할 때(73_health.js)
  if (health && health.있음 && health.군 === '집중지원군') out.push({ 구분: '신체건강집중지원군', 근거: health.근거.join(' / ') + ' (측정 ' + health.측정일 + ')' });
  // 청년회원
  var birth = _ymd_(member && member.생년월일), mt = String(birth).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mt) {
    var age = year - Number(mt[1]);
    if (mm + '-' + ('0' + new Date(year, month, 0).getDate()).slice(-2) < mt[2] + '-' + mt[3]) age--;
    if (age >= 청년_최소나이_ && age <= 청년_최대나이_) out.push({ 구분: '청년회원', 근거: '만 ' + age + '세' });
  }
  var 쓰는구분 = _listOverride_('구분', ['취업회원', '독립회원', '청년회원', '신체건강집중지원군']);          // 기관이 LIST_OVERRIDES 로 뺄 수 있다(청년 계산은 '청년회원'이 있을 때만 의미)
  return out.filter(function (x) { return 쓰는구분.indexOf(x.구분) !== -1; });
}

// 한 회원의 그 달 구분. 연·월을 안 주면 이번 달.
function getMemberCategories(회원ID, 연도, 월) {
  _requireMemberAccess_(회원ID);
  var now = new Date();
  var y = Number(연도) || now.getFullYear(), m = Number(월) || (now.getMonth() + 1);
  // 이번 달은 저장해 둔 판정을 읽는다(아래 '판정 결과 저장'). 지난달·다음 달 등은 그때 계산.
  if (y === now.getFullYear() && m === now.getMonth() + 1) {
    var ym = _catYm_(y, m), c = safe_(function () { return _catLoad_()[회원ID + '|' + ym]; });
    if (c && !c._error && c.자료 && !(_catDirtyAt_(회원ID) > c.갱신)) return c.자료;
    var fresh = _catCompute_(회원ID, y, m);
    safe_(function () { _catSave_([[회원ID, ym, _catNow_(), JSON.stringify(fresh)]], false); });
    return fresh;
  }
  return _catCompute_(회원ID, y, m);
}

// ── 판정 결과 저장(2026-10-31) ─────────────────────────────────────────────────
//   판정에 쓰는 자료(취업기록·주거이력·건강 기록·생년월일·초기면담 신체질환)는 자주 바뀌지 않는데 회원 상세·월별기록을 열 때마다
//   이 시트들을 다 읽어 1.6초씩 걸렸다. 매일 새벽 전 회원의 '이번 달' 판정을 '회원구분캐시' 탭(회원ID·연월·갱신일시·JSON)에
//   저장하고 화면은 그것을 읽는다. 관련 기록을 저장하면(51_auth.js rpc → _catMarkDirtyFromCall_) 그 회원만 다음에 다시 계산한다.
//   시트를 손으로 고친 것은 다음 새벽에 반영된다. 새벽 계산은 75_mydash.js 동기화_내대시보드 끝에서 같이 돈다(트리거 하나).
//   월별기록 제출 때 '구분' 칸에 남기는 값은 예전처럼 제출 순간에 계산한다(96_isp.js).
var CAT_SHEET_ = '회원구분캐시';
function _catYm_(y, m) { return y + '-' + ('0' + m).slice(-2); }
function _catNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _catSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), CAT_SHEET_, ['회원ID', '연월', '갱신일시', 'JSON']); }
function _catCompute_(회원ID, y, m) {          // 권한 확인 없이 — 부르는 쪽이 확인했거나 새벽 계산
  var mm = ('0' + m).slice(-2), end = y + '-' + mm + '-' + ('0' + new Date(y, m, 0).getDate()).slice(-2);
  var health = safe_(function () { return _건강요약_(회원ID, end); });
  return _calcCategories_(_getMemberUnsafe_(회원ID), _empRecsOf_(회원ID), _resRecsOf_(회원ID), y, m, health);
}
// { '회원ID|연월': { 갱신, 자료, 줄 } }
function _catLoad_() {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(CAT_SHEET_), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(function (r, i) {
    try { out[r[0] + '|' + r[1]] = { 갱신: r[2], 자료: JSON.parse(r[3]), 줄: i + 2 }; } catch (e) {}
  });
  return out;
}
// rows: [[회원ID, 연월, 갱신일시, JSON]…]. replaceAll=true 면 시트를 통째로 이 내용으로 바꾼다(새벽 계산).
function _catSave_(rows, replaceAll) {
  if (!rows.length) return;
  var sh = _catSheet_();
  if (replaceAll) {
    var last = sh.getLastRow(); if (last >= 2) sh.getRange(2, 1, last - 1, 4).clearContent();
    sh.getRange(2, 1, rows.length, 4).setNumberFormat('@').setValues(rows.map(function (r) { return r.map(String); }));
    return;
  }
  var have = _catLoad_(), add = [];
  rows.forEach(function (r) {
    var h = have[r[0] + '|' + r[1]];
    if (h) sh.getRange(h.줄, 1, 1, 4).setNumberFormat('@').setValues([r.map(String)]); else add.push(r);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 4).setNumberFormat('@').setValues(add.map(function (r) { return r.map(String); }));
}
// 다시 계산 표시 — 스크립트 속성 'catd:<회원ID>'(그 회원) / 'catd:*'(누군지 모를 때 전원)에 시각을 남긴다.
function _catDirtyAt_(회원ID) {
  var p = PropertiesService.getScriptProperties();
  var a = p.getProperty('catd:' + 회원ID) || '', b = p.getProperty('catd:*') || '';
  return a > b ? a : b;
}
var _CAT_AFFECT_RE_ = /Employment|Residence|health|Health|Member|ISP|symptom/;
function _catMarkDirtyFromCall_(name, args) {
  if (!_CAT_AFFECT_RE_.test(name)) return;
  var ids = {};
  (args || []).forEach(function (a) {
    if (typeof a === 'string' && /^M\d+$/.test(a)) ids[a] = 1;
    else if (a && typeof a === 'object' && a.회원ID) ids[String(a.회원ID)] = 1;
  });
  var keys = Object.keys(ids); if (!keys.length) keys = ['*'];
  var p = PropertiesService.getScriptProperties(), at = _catNow_();
  keys.forEach(function (k) { p.setProperty('catd:' + k, at); });
}
// 새벽 — 등록 회원 전원의 이번 달 판정을 계산해 시트를 통째로 바꾼다. 다시 계산 표시는 지운다.
function 동기화_회원구분() {
  _ownerOnly_(arguments[0]);
  var t0 = Date.now(), now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1, ym = _catYm_(y, m), at = _catNow_();
  var prev = _ROWS_ALWAYS_CACHE_; _ROWS_ALWAYS_CACHE_ = true;          // 읽기만 하는 계산 — 같은 시트를 회원마다 다시 읽지 않게
  var rows = [];
  try {
    _rows_(_memberSheet_()).forEach(function (r) {
      if (!r['회원ID'] || !_isActive_(r['이용상태'])) return;
      if (Date.now() - t0 > 240000) return;
      var d = safe_(function () { return _catCompute_(String(r['회원ID']), y, m); });
      if (d && !d._error) rows.push([String(r['회원ID']), ym, at, JSON.stringify(d)]);
    });
  } finally { _ROWS_ALWAYS_CACHE_ = prev; }
  _catSave_(rows, true);
  var p = PropertiesService.getScriptProperties();
  p.getKeys().forEach(function (k) { if (k.indexOf('catd:') === 0) p.deleteProperty(k); });
  Logger.log('회원 구분 미리 판정 — ' + rows.length + '명, ' + Math.round((Date.now() - t0) / 1000) + '초');
  return { ok: true, 회원수: rows.length };
}
