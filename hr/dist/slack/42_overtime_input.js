// =========================================================================
// 12월 시간외 직접 입력 (2026-11-24, 사용자 요청)
//   급여는 전월 시간외 실적으로 계산한다(11월 급여 = 11월 급여대장 + 10월 시간외). 12월만 예외 — 12월 급여대장은
//   12월 급여 + 11월 시간외 + 12월 시간외를 합해서 책정하고, 12월 시간외는 12월 20일 즈음 마무리하므로
//   출근부 확정(월말 이후)을 기다릴 수 없다. 그래서 12월 시간외 시간(1배·1.5배)은 급여대장에서 직접 입력한다.
//   · 2026년 12월 급여는 11월 시간외도 직접 입력한다 — 11월 시간외는 닥스웨이브 전자결재로 처리해 `시간외근로` 시트에 없기 때문(2027년부터 슬랙 결재 → 시트 값 사용).
//   · 저장 위치: `시간외직접입력` 시트(연·월·직원ID·이름·1배시간·1.5배시간·입력자·입력일시). 그 연도 12월 줄이 있으면 '입력함'(2026년은 11월 줄도 함께 저장).
//   · 12월 급여 확정은 이 입력을 저장해야 가능하다(`_acPayrollGate_`). 2026년 이전 연도는 예전처럼 근태 자동 계산값을 쓴다.
// =========================================================================

var OI_SHEET = '시간외직접입력';
var OI_HEADERS = ['연', '월', '직원ID', '이름', '1배시간', '1.5배시간', '입력자', '입력일시'];
// 12월 직접 입력을 쓰는 첫 연도는 기관 규칙(05_org_rules.js _oiFromYear_, 비면 쓰지 않음 = 근태 자동 계산)
var OI_PREV_MANUAL_YEAR = 0;              // 이 연도 12월 급여의 11월 시간외도 직접 입력한다(전환하던 해에 시간외가 시트에 없던 경우용). 공용판은 쓰지 않음(0).

function _oiSheet_() {
  const ss = SpreadsheetApp.openById(SS_ID);
  let sh = ss.getSheetByName(OI_SHEET);
  if (!sh) {
    sh = ss.insertSheet(OI_SHEET);
    sh.getRange(1, 1, 1, OI_HEADERS.length).setValues([OI_HEADERS]);
    sh.getRange(1, 1, 1, OI_HEADERS.length).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
// 직접 입력한 줄 → { saved, at, by, map:{직원ID:{overtime10, overtime15}} }
function _oiMap_(year, month) {
  const sh = _oiSheet_(), out = { saved: false, at: '', by: '', map: {} };
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, OI_HEADERS.length).getValues().forEach(function (r) {
    if (parseInt(r[0], 10) !== year || parseInt(r[1], 10) !== month) return;
    const id = String(r[2] || '').trim(); if (!id) return;
    out.saved = true; out.at = String(r[7] || ''); out.by = String(r[6] || '');
    out.map[id] = { overtime10: Number(r[4]) || 0, overtime15: Number(r[5]) || 0 };
  });
  return out;
}
function _oiRequired_(year, month) { return month === 12 && year >= _oiFromYear_(); }
function _oiPrevManual_(year) { return year === OI_PREV_MANUAL_YEAR; }

// 급여대장 12월 화면용 — 저장된 입력 + 참고값(근태 자동 계산 12월분, 11월 실적). 2026년은 11월분(prevInput)도 직접 입력한다.
function getOvertimeInput(year, month) {
  requireAdmin_();
  year = parseInt(year, 10); month = parseInt(month, 10);
  const saved = _oiMap_(year, month), prevManual = _oiRequired_(year, month) && _oiPrevManual_(year);
  const prevSaved = prevManual ? _oiMap_(year, month - 1) : { saved: false, map: {} };
  const round = function (src) { const o = {}; Object.keys(src || {}).forEach(function (id) { o[id] = { overtime10: src[id].overtime10 || 0, overtime15: src[id].overtime15 || 0 }; }); return o; };
  return { required: _oiRequired_(year, month), prevManual: prevManual, saved: saved.saved, at: saved.at, by: saved.by, input: saved.map, prevInput: prevSaved.map,
    auto: round(_ocPay_(year, month, {}, true)), prev: round(month > 1 ? _ocPay_(year, month - 1) : {}) };
}

// rows = [{ empId, name, overtime10, overtime15, prev10, prev15 }] — 그 달 줄을 통째로 바꿔 쓴다(0도 적어 '입력함'으로 남김).
//   2026년 12월은 11월분(prev10·prev15)도 같이 받아 11월 줄로 저장한다.
function saveOvertimeInput(year, month, rows) {
  requireAdmin_();
  year = parseInt(year, 10); month = parseInt(month, 10);
  if (!_oiRequired_(year, month)) return { success: false, message: _oiFromYear_() === 9999 ? '12월 시간외 직접 입력을 쓰지 않는 기관입니다(설정 › 기초 설정 › 기관 규칙).' : '시간외 직접 입력은 ' + _oiFromYear_() + '년 이후 12월 급여에만 씁니다.' };
  if (!rows || !rows.length) return { success: false, message: '입력한 직원이 없습니다.' };
  const prevManual = _oiPrevManual_(year), clean = [], cleanPrev = [];
  const num = function (v) { const n = Number(v || 0); return (isFinite(n) && n >= 0 && n <= 200) ? Math.round(n * 100) / 100 : null; };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {}, id = String(r.empId || '').trim(); if (!id) continue;
    const a = num(r.overtime10), b = num(r.overtime15), pa = num(r.prev10), pb = num(r.prev15);
    if (a == null || b == null || (prevManual && (pa == null || pb == null))) return { success: false, message: String(r.name || id) + '님의 시간외 시간을 확인하세요(0~200시간).' };
    clean.push([year, month, id, String(r.name || ''), a, b]);
    if (prevManual) cleanPrev.push([year, month - 1, id, String(r.name || ''), pa, pb]);
  }
  if (!clean.length) return { success: false, message: '입력한 직원이 없습니다.' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (_pcLockState_(year, month).locked) return { success: false, message: year + '년 ' + month + '월 급여가 확정되어 시간외를 바꿀 수 없습니다. 확정을 해제한 뒤 고치세요.' };
    const sh = _oiSheet_(), now = Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm');
    let by = ''; try { by = Session.getActiveUser().getEmail() || ''; } catch (e) {}
    // 같은 연·월 줄을 지우고 새로 쓴다(아래에서 위로 지워 줄 번호가 밀리지 않게)
    const months = prevManual ? [month, month - 1] : [month];
    if (sh.getLastRow() >= 2) {
      const v = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
      for (let i = v.length - 1; i >= 0; i--) if (parseInt(v[i][0], 10) === year && months.indexOf(parseInt(v[i][1], 10)) >= 0) sh.deleteRow(i + 2);
    }
    const all = clean.concat(cleanPrev), start = sh.getLastRow() + 1;
    sh.getRange(start, 1, all.length, 8).setValues(all.map(function (c) { return c.concat([by, now]); }));
    return { success: true, count: clean.length, message: year + '년 ' + (prevManual ? (month - 1) + '·' : '') + month + '월 시간외 ' + clean.length + '명분을 저장했습니다.' };
  } finally { lock.releaseLock(); }
}
