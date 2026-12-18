// ============================================================================
// 완료문서요약 — 문서함 '완료' 탭용 기관 공용 요약 (2026-12-18, 사용자: "새벽에 만들어 두고 낮에는 그것을 읽게")
//   예전: 완료 탭을 열 때마다 일지 시트 약 20개를 통째로 읽었다(searchDocs → _scanApprovals_).
//   지금: 개별지원 파일의 '완료문서요약' 탭에 완료 문서 한 건 = 한 줄로 둔다(본문 없음 — 종류·라벨·회원·작성자·일자와 열람 판정에 필요한 칸만).
//     · 새벽: 동기화_현황대시보드(75_insight.js, 매일 6시 트리거)가 통째로 다시 만든다 → 기준 시각(스크립트 속성 CDS_BUILT) 갱신.
//     · 낮: 결재가 끝나는 순간(_writeApproval_)·결재 없는 일지 저장·문서 삭제·슬랙 결재 완료 때 그 한 줄만 더하거나 고치거나 지운다(실패해도 본 작업은 막지 않는다).
//     · 못 잡는 경로(완료 뒤 관리자가 내용만 고침 등)는 다음 새벽 재구성이 바로잡는다.
//   요약이 없거나(CDS_BUILT 없음)·36시간 넘게 안 만들어졌거나·머리글이 다르면 searchDocs 가 예전 방식으로 읽는다. PC·폰에는 아무것도 저장하지 않는다(서버 시트만).
// ============================================================================
var CDS_SHEET_ = '완료문서요약';
var CDS_PROP_ = 'CDS_BUILT';
var CDS_HEAD_ = ['키', '시트', 'ssKey', '코드', 'ID', '종류명', '라벨', '회원명', '작성자명', '프로그램', '일자', '연도', 'updatedAt', '작성자', '결재상태', '회원ID', '결재', '작성자ID'];
var CDS_MAX_AGE_MS_ = 36 * 3600 * 1000;

function _cdsStr_(v) { return v == null ? '' : String(v); }
// 일지 행 하나 → 요약 한 건. 완료가 아니면 null. 열람 판정(_docViewableInAll_)에 쓰는 칸(작성자·결재상태·결재 줄의 직원ID·회원ID)을 같이 둔다.
function _cdsItem_(e, r) {
  var j = _apRowJ_(r, true);
  if (!j || !j.line || j.state !== '완료' || !r[e.keyCol]) return null;
  var date = _apDate_(e, r) || _ymd_(r['생성일시']) || '';
  var raw = r['결재JSON'] ? _apRowJ_({ 결재JSON: r['결재JSON'] }, false) : null;
  return {
    key: e.sheet + '|' + r[e.keyCol], sheet: e.sheet, ssKey: e.ssKey, code: e.code, id: _cdsStr_(r[e.keyCol]),
    종류명: _apKindName_(e, r), 라벨: _cdsStr_(r['라벨'] || r[e.keyCol]), 회원명: _apMember_(e, r), 작성자명: _cdsStr_((j.line[0] || {}).name || r['작성자명']),
    프로그램: e.code === '소그룹세션' ? _cdsStr_(r['프로그램명']) : '', 일자: date, 연도: /^\d{4}/.test(date) ? date.slice(0, 4) : '', updatedAt: _cdsStr_(j.updatedAt),
    작성자: _cdsStr_(r['작성자']), 결재상태: _cdsStr_(r['결재상태']), 회원ID: _cdsStr_(r['회원ID']),
    결재: raw && raw.line ? JSON.stringify({ state: raw.state, line: raw.line.map(function (x) { x = x || {}; return { empId: x.empId == null ? '' : String(x.empId), 원결재자ID: x.원결재자ID == null ? '' : String(x.원결재자ID) }; }) }) : '',
    wid: _cdsStr_((j.line[0] || {}).empId)
  };
}
var CDS_KEY_ = { '키': 'key', '시트': 'sheet', '코드': 'code', 'ID': 'id', '작성자ID': 'wid' };          // 시트 머리글 → 요약 한 건의 속성 이름(나머지는 같은 이름)
function _cdsVals_(it) { return CDS_HEAD_.map(function (h) { return _cdsStr_(it[CDS_KEY_[h] || h]); }); }
function _cdsFromVals_(v) { var it = {}; CDS_HEAD_.forEach(function (h, i) { it[CDS_KEY_[h] || h] = _cdsStr_(v[i]); }); return it; }
// _docViewableInAll_(g, e, r) 에 줄 일지 행 모양
function _cdsRowOf_(it) { return { 작성자: it.작성자, 결재상태: it.결재상태, 결재JSON: it.결재, 회원ID: it.회원ID }; }

function _cdsBuiltAt_() { try { return PropertiesService.getScriptProperties().getProperty(CDS_PROP_) || ''; } catch (e) { return ''; } }
// 요약을 읽는다: { at, rows } 또는 null(없음·낡음·깨짐 → 호출한 쪽이 예전 방식으로)
function _cdsLoad_() {
  try {
    var at = _cdsBuiltAt_(); if (!at) return null;
    var t = new Date(at.replace(' ', 'T') + '+09:00').getTime(); if (!(t > 0) || Date.now() - t > CDS_MAX_AGE_MS_) return null;
    var sh = _ss_('개별지원_SS_ID').getSheetByName(CDS_SHEET_); if (!sh) return null;
    var head = sh.getRange(1, 1, 1, CDS_HEAD_.length).getValues()[0].map(function (x) { return String(x).trim(); });
    if (head.join('|') !== CDS_HEAD_.join('|')) return null;
    var n = sh.getLastRow(), vals = n >= 2 ? sh.getRange(2, 1, n - 1, CDS_HEAD_.length).getValues() : [], seen = {}, rows = [];
    vals.forEach(function (v) {
      var k = String(v[0] || ''); if (!k) return;
      var it = _cdsFromVals_(v), at2 = seen[k];
      if (at2 != null) rows[at2] = it; else { seen[k] = rows.length; rows.push(it); }          // 같은 열쇠가 겹치면 뒤의 것(드문 경쟁 — 새벽 재구성이 정리)
    });
    return { at: at, rows: rows };
  } catch (e) { return null; }
}

// 통째로 다시 만든다(새벽). 훑는 동안은 잠그지 않고, 쓰는 순간만 저장 잠금 안에서(그 사이 낮 저장이 한 줄 더한 것을 덮어쓰지 않게).
function _cdsRebuild_() {
  var list = [];
  _scanApprovals_(function (e, r) { var it = _cdsItem_(e, r); if (it) list.push(it); return null; }, { registry: _approvableAll_(), includeNoJson: true });
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), CDS_SHEET_, CDS_HEAD_), lock = LockService.getScriptLock(), H = CDS_HEAD_.length;
  lock.waitLock(60000);
  try {
    var last = sh.getLastRow();
    if (last >= 2) sh.getRange(2, 1, last - 1, H).clearContent();
    if (list.length) {
      if (sh.getMaxRows() < list.length + 1) sh.insertRowsAfter(sh.getMaxRows(), list.length + 1 - sh.getMaxRows());
      sh.getRange(2, 1, list.length, H).setNumberFormat('@').setValues(list.map(_cdsVals_));
    }
    var at = _nowStr_(); PropertiesService.getScriptProperties().setProperty(CDS_PROP_, at);
    return { 건수: list.length, 기준: at };
  } finally { lock.releaseLock(); }
}
function 동기화_완료문서요약() {
  _ownerOnly_(arguments[0]);
  var out = _cdsRebuild_(); Logger.log('완료문서요약 ' + out.건수 + '건 — ' + out.기준); return out;
}

// 낮 — 문서 한 건만 더하거나 고치거나 지운다. 요약을 아직 안 만들었으면 아무것도 안 한다(처음 만들 때 전부 들어간다). 호출하는 쪽은 safe_ 로 감싼다.
function _cdsEntry_(sheetName) {
  var all = _approvableAll_(); for (var i = 0; i < all.length; i++) if (all[i].sheet === sheetName) return all[i]; return null;
}
function _cdsSyncRow_(sheetName, keyVal) {
  if (!_cdsBuiltAt_()) return;
  var e = _cdsEntry_(sheetName); if (!e || keyVal == null || keyVal === '') return;
  var src = _ss_(e.ssKey).getSheetByName(e.sheet), rows = src ? _rowsByKey_(src, e.keyCol, keyVal) : [];
  var it = rows.length ? _cdsItem_(e, rows[0]) : null;
  var sh = _ss_('개별지원_SS_ID').getSheetByName(CDS_SHEET_); if (!sh) return;
  var key = e.sheet + '|' + keyVal, n = sh.getLastRow(), at = [], H = CDS_HEAD_.length;
  if (n >= 2) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function (v, i) { if (String(v[0]) === key) at.push(i + 2); });
  if (it) {
    var same = function (rn) { return String(sh.getRange(rn, 1).getValue()) === key; };          // 쓰기·지우기 직전에 그 줄이 아직 이 문서인지 다시 본다(동시에 다른 사람이 줄을 지운 경우 엉뚱한 줄을 건드리지 않게 — 어긋나면 새벽 재구성에 맡김)
    if (at.length) { if (same(at[0])) sh.getRange(at[0], 1, 1, H).setNumberFormat('@').setValues([_cdsVals_(it)]); }
    else sh.getRange(n + 1, 1, 1, H).setNumberFormat('@').setValues([_cdsVals_(it)]);          // shortcut: 줄이 시트 끝을 넘으면 오류 → safe_ 가 삼키고 새벽 재구성이 채운다
    at = at.slice(1);
  }
  at.reverse().forEach(function (rn) { if (String(sh.getRange(rn, 1).getValue()) === key) sh.deleteRow(rn); });
}
