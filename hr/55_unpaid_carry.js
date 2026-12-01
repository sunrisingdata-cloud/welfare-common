// =========================================================================
// 무급휴가 다음 달 정산(공용판, 2026-12-01 사용자 결정 '1번 방식' + Opus 검토 반영)
//   문제: 급여는 25일에 주려고 그 달 급여를 미리 확정(잠금)한다. 확정한 뒤에 같은 달 무급휴가가 승인되면 그 공제가 어느 달 급여에도 들어가지 않았다.
//   방식: ① 급여를 확정할 때 그 급여에 들어간 무급휴가 문서를 시트 `무급휴가정산`에 남긴다(+ 이 기능으로 확정했다는 '확정표시' 줄).
//         ② 확정된 달의 무급휴가 중 그 기록에 없는 것(확정 뒤 승인)은, 그 달 다음부터 처음으로 확정되지 않은 달의 급여대장에 '이월 무급휴가'로 들어간다.
//         ③ 이미 공제한(확정 기록에 있는) 무급휴가가 나중에 취소되면, 같은 방식으로 다음 열린 달에 '무급휴가 환급'(+)으로 돌려준다.
//         ④ 그 달을 확정하면 '이월'·'환급'으로 기록 → 원래 달을 나중에 풀고 다시 계산해도 두 번 빼거나 두 번 돌려주지 않는다.
//         ⑤ 그 달 급여가 없는 직원(퇴사·휴직 등)은 자동으로 뺄 곳이 없으므로 '직접정산'·'직접환급'으로 기록하고 화면이 알린다(담당자가 조정으로 처리).
//         ⑥ 급여대장을 연 뒤 확정 전에 무급휴가가 바뀌면 확정을 멈춘다.
//   '확정표시'가 없는 달(이 기능 이전에 확정했거나 '저장값 그대로 잠금')은 건드리지 않는다 — 옛 달을 소급해 두 번 빼지 않기 위해.
//   무급 판정은 월급 계산과 같다(유급구분 '무급' · 항목명에 '(무급)' · 보건휴가). 기간이 두 달에 걸치면 시작일이 속한 달(지금 계산과 같음).
// =========================================================================

var UP_SHEET = '무급휴가정산';
var UP_HEADERS = ['연', '월', '원문서ID', '직원ID', '원래월', '일수', '구분', '기록일시'];
var UP_DEDUCTED = { '당월': true, '이월': true };          // 확정한 급여에서 실제로 뺀 기록
var UP_SETTLED = { '이월': true, '직접정산': true };        // 다른 달에서 이월 처리가 끝난 기록
var UP_REFUNDED = { '환급': true, '직접환급': true };       // 돌려주기가 끝난 기록

function _upYm_(y, m) { return y + '-' + ('0' + m).slice(-2); }
function _upNext_(ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) + 1; if (m > 12) { m = 1; y++; } return _upYm_(y, m); }

// 결재문서의 무급휴가 → { approved: [...], cancelled: [...] }, 각 항목 { docId, empId, ym, period, days }
function _upDocs_() {
  var out = { approved: [], cancelled: [] };
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('결재문서');
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 16).getValues().forEach(function (r) {
    var res = String(r[11] || '');
    if (String(r[6] || '') !== '휴가' || (res !== '승인' && res !== '취소') || !String(r[2] || '')) return;
    var d = {}; try { d = JSON.parse(r[15] || '{}'); } catch (e) { return; }
    var item = String(d.leaveType || '');
    if (!(String(r[7] || '') === '무급' || item.indexOf('(무급)') !== -1 || item === '보건휴가')) return;
    var m = String(d.period || '').match(/\d{4}-\d{2}-\d{2}/);
    if (!m) return;
    (res === '승인' ? out.approved : out.cancelled).push({ docId: String(r[0]), empId: String(r[2]), ym: m[0].slice(0, 7), period: String(d.period || ''), days: (parseFloat(d.usedHours) || 0) / 8 });
  });
  return out;
}
function _upRecords_() {
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName(UP_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, UP_HEADERS.length).getValues().map(function (r, i) {
    return { row: i + 2, ym: _upYm_(parseInt(r[0], 10), parseInt(r[1], 10)), docId: String(r[2] || ''), empId: String(r[3] || ''), kind: String(r[6] || '') };
  }).filter(function (x) { return /^\d{4}-\d{2}$/.test(x.ym); });
}

// 이 달(year, month) 급여에 넣을 무급휴가.
//   → { same: {직원ID: 일수}(그 달 무급휴가), carry: {직원ID: [항목]}(이월 공제), refund: {직원ID: [항목]}(환급), key: 확정 때 대조할 값 }
//   항목 = { docId, from: 'YYYY-MM'(휴가가 속한 달), period, days }
function _upForMonth_(year, month) {
  var N = _upYm_(year, month), recs = _upRecords_();
  var settledIn = {}, refundedIn = {}, deductedIn = {}, marked = {};
  recs.forEach(function (r) {
    if (r.kind === '확정표시') { marked[r.ym] = true; return; }
    if (UP_SETTLED[r.kind]) settledIn[r.docId] = r.ym;
    if (UP_REFUNDED[r.kind]) refundedIn[r.docId] = r.ym;
    if (UP_DEDUCTED[r.kind]) deductedIn[r.docId] = r.ym;
  });
  var lockMemo = {};
  var locked = function (ym) { if (!(ym in lockMemo)) lockMemo[ym] = _pcLockState_(+ym.slice(0, 4), +ym.slice(5, 7)).locked; return lockMemo[ym]; };
  var firstOpenAfter = function (ym) { var t = _upNext_(ym); while (t <= N && locked(t)) t = _upNext_(t); return t; };          // 보고 있는 달이 확정돼 있으면 그 달도 건너뜀
  var same = {}, carry = {}, refund = {}, ids = [];
  var put = function (map, x, tag) { (map[x.empId] = map[x.empId] || []).push({ docId: x.docId, from: x.ym, period: x.period, days: x.days }); ids.push(tag + x.docId); };
  var docs = _upDocs_();
  docs.approved.forEach(function (x) {
    if (settledIn[x.docId] && settledIn[x.docId] !== N) return;          // 다른 달에서 이미 이월 처리함
    if (x.ym === N) { same[x.empId] = (same[x.empId] || 0) + x.days; ids.push(x.docId); return; }
    if (x.ym > N) return;
    if (settledIn[x.docId] === N) { put(carry, x, 'C:'); return; }        // 이 달에 이월하기로 기록된 것(다시 계산할 때)
    if (!marked[x.ym] || !locked(x.ym)) return;                           // 옛 방식으로 확정했거나 지금 풀려 있음(그 달을 다시 계산할 때 들어간다)
    if (deductedIn[x.docId] === x.ym) return;                             // 그 달 확정에 이미 들어감
    if (firstOpenAfter(x.ym) === N) put(carry, x, 'C:');
  });
  docs.cancelled.forEach(function (x) {
    if (refundedIn[x.docId] && refundedIn[x.docId] !== N) return;        // 다른 달에서 이미 돌려줌
    var K = deductedIn[x.docId];
    if (!K) return;                                                       // 확정한 급여에서 뺀 적이 없음(돌려줄 것 없음)
    if (refundedIn[x.docId] === N) { put(refund, x, 'R:'); return; }
    if (!locked(K)) return;                                               // 뺀 달이 풀려 있음(그 달을 다시 계산하면 빠진다)
    if (firstOpenAfter(K) === N) put(refund, x, 'R:');
  });
  return { same: same, carry: carry, refund: refund, key: ids.sort().join(',') };
}

// 확정할 때 기록(잠금 안에서 부른다). paidIds = 이번 확정 급여에 들어간 직원ID 모음 — 그 밖의 직원은 자동으로 뺄 수 없어 '직접'으로 기록.
//   이 달 줄을 지우고 지금 계산을 다시 쓴다(풀었다 다시 확정해도 같은 결과).
function _upWriteConfirm_(year, month, up, paidIds) {
  paidIds = paidIds || {};
  var sh = _ensureSheet_(UP_SHEET, UP_HEADERS), N = _upYm_(year, month);
  var mine = _upRecords_().filter(function (r) { return r.ym === N; }).map(function (r) { return r.row; });
  mine.sort(function (a, b) { return b - a; }).forEach(function (n) { sh.deleteRow(n); });          // 이 시트는 이 앱만 쓴다
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  var rows = [[year, month, '', '', '', 0, '확정표시', now]];
  var keySet = {}; up.key.split(',').forEach(function (k) { keySet[k] = true; });
  _upDocs_().approved.forEach(function (x) { if (x.ym === N && keySet[x.docId] && paidIds[x.empId]) rows.push([year, month, x.docId, x.empId, x.ym, x.days, '당월', now]); });
  Object.keys(up.carry).forEach(function (id) { up.carry[id].forEach(function (c) { rows.push([year, month, c.docId, id, c.from, c.days, paidIds[id] ? '이월' : '직접정산', now]); }); });
  Object.keys(up.refund || {}).forEach(function (id) { up.refund[id].forEach(function (c) { rows.push([year, month, c.docId, id, c.from, c.days, paidIds[id] ? '환급' : '직접환급', now]); }); });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, UP_HEADERS.length).setNumberFormat('@').setValues(rows.map(function (r) { return r.map(String); }));
}
