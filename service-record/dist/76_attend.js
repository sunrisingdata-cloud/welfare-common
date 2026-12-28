// ============================================================================
// 회원 출근 요약 (2026-10-29) — 월별만남 때 "이번 달 몇 번 출근했는지, 출근하면 평균 몇 시간 머무는지"를 보여 주려고.
//   · 원본: 인사급여(ERP_SS_ID) 스프레드시트의 '회원근태기록' 탭(기기ID·이름·연월일·출근·퇴근). 인사급여 근태 CSV 를 올릴 때 직원명부에 없는 1~999번 기기ID(회원, 직원은 1000번대)가 거기 쌓인다.
//     매월 첫 평일에 전월 파일을 올리면 다음 날 이 앱이 가져간다(매일 새벽 트리거 — 날짜 계산 필요 없음).
//   · 기기ID ↔ 회원: 회원기초정보의 '근태기기ID' 칸. 비어 있으면 CSV 이름이 새 명부에서 한 명만 맞을 때(동명이인이면 이용중인 회원 한 명) 자동으로 채운다. 못 정한 번호는 점검 함수가 알려 준다(칸에 직접 적으면 됨).
//   · 요약은 '회원출근월별' 탭(개별지원 파일)에 회원 × 월 한 줄로 미리 계산해 둔다 — 화면은 이 작은 탭만 읽는다(원본 전체를 읽지 않아 느려지지 않는다).
//     출근일수 = 그날 출근 또는 퇴근 기록이 있는 날, 체류 = 퇴근 - 출근(둘 다 있고 퇴근이 늦은 날만), 평균체류분 = 총체류분 ÷ 체류일수.
// ============================================================================
var ATT_SUM_SHEET_ = '회원출근월별';
var ATT_SUM_HEAD_ = ['회원ID', '연월', '출근일수', '체류일수', '총체류분', '평균체류분', '갱신일시', '요일별출근'];   // 요일별출근 = 월~일 출근 횟수 7개를 쉼표로(2026-11-03)

function _attKey_(v) { var t = String(v == null ? '' : v).trim(); return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t; }
function _attMin_(v) {
  if (v instanceof Date) return v.getHours() * 60 + v.getMinutes();
  var m = String(v == null ? '' : v).match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function _attMask_(n) { var t = String(n || ''); return t ? t.charAt(0) + '*'.repeat(Math.max(1, t.length - 1)) : '(없음)'; }
function _attSumSheet_() { var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), ATT_SUM_SHEET_, ATT_SUM_HEAD_); _addMissingCols_(sh, ['요일별출근']); return sh; }

// 인사급여 '회원근태기록' → 기기ID·날짜별 하루 한 줄 {dev, name, date, cin, cout}
function _attReadDays_() {
  if (!_erpLinked_()) return { days: [], rows: 0, missing: true };          // 인사·회계 연동 기관만 — 자체 직원명부 기관은 출근 기능 없음
  var sh = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('회원근태기록');
  if (!sh || sh.getLastRow() < 2) return { days: [], rows: 0, missing: !sh };
  var v = sh.getDataRange().getValues(), by = {};
  for (var i = 1; i < v.length; i++) {
    var dev = _attKey_(v[i][0]), date = _ymd_(v[i][2]); if (!dev || !date) continue;
    var cin = _attMin_(v[i][3]), cout = _attMin_(v[i][4]), k = dev + '|' + date, d = by[k] || (by[k] = { dev: dev, name: '', date: date, cin: null, cout: null });
    if (String(v[i][1] || '').trim()) d.name = String(v[i][1]).trim();
    if (cin != null && (d.cin == null || cin < d.cin)) d.cin = cin;
    if (cout != null && (d.cout == null || cout > d.cout)) d.cout = cout;
  }
  return { days: Object.keys(by).map(function (k) { return by[k]; }), rows: v.length - 1 };
}

// 기기ID → 회원ID. 회원기초정보 '근태기기ID'(쉼표로 여러 개 가능) 기준, 비어 있는 번호는 이름으로 한 명만 맞을 때 칸을 채운다.
function _attLink_(days, commit) {
  var sh = _memberSheet_(); _addMissingCols_(sh, ['근태기기ID']);
  var rows = _rows_(sh).filter(function (r) { return r['회원ID']; }), map = {}, byName = {}, linked = [], unresolved = [];
  rows.forEach(function (r) {
    String(r['근태기기ID'] || '').split(/[\s,/]+/).filter(String).forEach(function (x) { map[_attKey_(x)] = String(r['회원ID']); });
    var n = String(r['이름'] || '').trim(); if (n) (byName[n] = byName[n] || []).push(r);
  });
  var names = {}; days.forEach(function (d) { if (d.name) names[d.dev] = d.name; else if (!(d.dev in names)) names[d.dev] = ''; });
  Object.keys(names).forEach(function (dev) {
    if (map[dev]) return;
    var c = byName[names[dev]] || [];
    if (c.length > 1) { var act = c.filter(function (r) { return _isActive_(r['이용상태']); }); if (act.length === 1) c = act; }
    if (c.length === 1) {
      map[dev] = String(c[0]['회원ID']); linked.push({ dev: dev, 회원ID: String(c[0]['회원ID']) });
      if (commit) { var cur = String(c[0]['근태기기ID'] || '').trim(); _updateRow_(sh, c[0]._row, { 근태기기ID: cur ? cur + ', ' + dev : dev }); }
    } else unresolved.push({ dev: dev, 이름: names[dev], 후보: c.length });
  });
  return { map: map, linked: linked, unresolved: unresolved };
}

// 회원 × 월 요약을 다시 계산해 '회원출근월별' 탭에 쓴다(통째로 교체). 인사급여 시트를 한 번만 읽는다.
function 동기화_회원출근() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  var t0 = Date.now(), r = _attReadDays_();
  if (r.missing) { var m0 = '인사급여 스프레드시트에 "회원근태기록" 탭이 아직 없습니다(근태 CSV 를 한 번 올리면 만들어집니다).'; Logger.log(m0); return { ok: false, message: m0 }; }
  var lk = _attLink_(r.days, true), agg = {};
  r.days.forEach(function (d) {
    var id = lk.map[d.dev]; if (!id) return;
    var k = id + '|' + d.date.slice(0, 7), a = agg[k] || (agg[k] = { 회원ID: id, 연월: d.date.slice(0, 7), 출근일수: 0, 체류일수: 0, 총체류분: 0, 요일: [0, 0, 0, 0, 0, 0, 0] });
    a.출근일수++;
    a.요일[(new Date(Number(d.date.slice(0, 4)), Number(d.date.slice(5, 7)) - 1, Number(d.date.slice(8, 10))).getDay() + 6) % 7]++;      // 월=0 … 일=6
    if (d.cin != null && d.cout != null && d.cout > d.cin) { a.체류일수++; a.총체류분 += d.cout - d.cin; }
  });
  var now = _nowStr_(), out = Object.keys(agg).sort().map(function (k) { var a = agg[k]; return [a.회원ID, a.연월, a.출근일수, a.체류일수, a.총체류분, a.체류일수 ? Math.round(a.총체류분 / a.체류일수) : '', now, a.요일.join(',')]; });
  var sh = _attSumSheet_(), last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, ATT_SUM_HEAD_.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, ATT_SUM_HEAD_.length).setNumberFormat('@').setValues(out.map(function (x) { return x.map(String); }));
  var res = { ok: true, 원본줄: r.rows, 일수: r.days.length, 요약줄: out.length, 새로연결: lk.linked.length, 못정한번호: lk.unresolved.length, 초: Math.round((Date.now() - t0) / 100) / 10 };
  Logger.log(JSON.stringify(res)); return res;
}
function 시작_회원출근자동동기화() {
  _ownerOnly_(arguments[0]);
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '동기화_회원출근') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('동기화_회원출근').timeBased().everyDays(1).atHour(5).create();
  Logger.log('매일 새벽 5시대에 인사급여 회원근태기록을 가져오는 트리거를 만들었습니다(이전 ' + removed + '개 교체).');
}

// 월별기록 참고창용 — 이 회원의 최근 12개월 출근 요약(최신순)
function getMemberAttendance(회원ID) {
  _requireMemberAccess_(회원ID);
  var sh = _ss_('개별지원_SS_ID').getSheetByName(ATT_SUM_SHEET_);
  var dev = ''; try { var mm = _getMemberUnsafe_(회원ID); dev = mm ? String(mm.근태기기ID || '') : ''; } catch (e) {}
  var list = [];
  if (sh && sh.getLastRow() >= 2) {
    list = _rows_(sh).filter(function (r) { return String(r['회원ID']) === String(회원ID); }).map(function (r) {
      return { 연월: String(r['연월']).slice(0, 7), 출근일수: Number(r['출근일수']) || 0, 체류일수: Number(r['체류일수']) || 0, 총체류분: Number(r['총체류분']) || 0, 평균체류분: r['평균체류분'] === '' ? null : Number(r['평균체류분']), 요일별: (function (x) { return x.length === 7 && x.every(function (n) { return !isNaN(n); }) ? x : null; })(String(r['요일별출근'] || '').split(',').map(Number)) };
    }).sort(function (a, b) { return b.연월.localeCompare(a.연월); }).slice(0, 12);
  }
  return { 미연동: !_erpLinked_(), 목록: list, 기기연결: !!String(dev).trim(), 갱신: sh && sh.getLastRow() >= 2 ? String(sh.getRange(2, 7).getValue()) : '' };
}

// 점검(읽기 전용) — 인사급여 회원근태기록의 번호가 회원에 얼마나 연결되는지. 이름은 첫 글자만.
function 점검_회원출근연결() {
  _ownerOnly_(arguments[0]);
  var r = _attReadDays_(); if (r.missing) { Logger.log('인사급여에 "회원근태기록" 탭이 없습니다.'); return; }
  var lk = _attLink_(r.days, false), devs = {}, months = {};
  r.days.forEach(function (d) { devs[d.dev] = (devs[d.dev] || 0) + 1; months[d.date.slice(0, 7)] = (months[d.date.slice(0, 7)] || 0) + 1; });
  var ids = Object.keys(devs), linked = ids.filter(function (x) { return lk.map[x]; }).length;
  Logger.log('원본 ' + r.rows + '줄 → 날짜별 ' + r.days.length + '일 · 기기번호 ' + ids.length + '개 (회원에 연결 ' + linked + ' · 못 정함 ' + lk.unresolved.length + ') · 월별 ' + Object.keys(months).sort().map(function (m) { return m + ' ' + months[m]; }).join(', '));
  Logger.log('  ※ 이름으로 새로 연결될 번호 ' + lk.linked.length + '개(실제 동기화를 돌릴 때 근태기기ID 칸에 적힘)');
  lk.unresolved.forEach(function (u) { Logger.log('  ✗ 번호 ' + u.dev + ' · 이름 ' + _attMask_(u.이름) + ' · 새 명부 후보 ' + u.후보 + '명 → 회원기초정보 근태기기ID 칸에 직접 적어 주세요'); });
}
function 점검_회원출근요약(회원ID) {
  _ownerOnly_(arguments[0]);
  var sh = _ss_('개별지원_SS_ID').getSheetByName(ATT_SUM_SHEET_); if (!sh) { Logger.log('회원출근월별 탭이 아직 없습니다(동기화_회원출근 을 먼저 실행).'); return; }
  var id = String(회원ID || '').trim(), rows = _rows_(sh).filter(function (r) { return !id || String(r['회원ID']) === id; });
  Logger.log('회원출근월별 ' + rows.length + '줄' + (id ? ' (' + id + ')' : '') + ' — 앞 15줄:');
  rows.slice(0, 15).forEach(function (r) { Logger.log('  ' + r['회원ID'] + ' · ' + r['연월'] + ' · 출근 ' + r['출근일수'] + '일 · 체류 ' + r['체류일수'] + '일 · 평균 ' + r['평균체류분'] + '분'); });
}
