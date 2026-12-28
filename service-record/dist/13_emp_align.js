// ============================================================================
// 인사·회계 연결 확인 + 직원ID 맞추기 (2026-12-24)
//
//   왜: 인사·회계와 서비스기록은 직원을 등록할 때 각자 자기 명부의 다음 번호(EMP01, EMP02 …)를 붙인다. 서비스기록만 먼저 쓰던 기관이
//     나중에 인사·회계를 연결하면 같은 번호가 다른 사람일 수 있고, 그대로 연결하면 옛 기록의 작성자·담당자·결재자·서명이 다른 직원으로 바뀐다.
//
//   ① 연결 확인 — 스크립트 속성 ERP_SS_ID 를 어떤 길로 넣었든(속성 화면에 직접, 설정_옵션, 앱 설정, 첫 설정) 첫 요청 때 두 명부를 비교한다.
//     맞으면 EMP_LINK_STATE 에 적어 두고 다시 비교하지 않는다. 다르면 앱의 저장·조회와 시간 트리거를 멈추고 무엇을 할지 알려 준다.
//     이 앱에 직원을 등록한 적이 없는 기관(자체 직원명부 탭이 없거나 비어 있음)은 비교할 것이 없어 바로 통과한다.
//   ② 편집기에서 실행하는 함수 세 개(값을 넣을 필요 없음, 데이터 계정으로):
//     직원ID_1_확인  — 비교하고, 다르면 데이터 파일에 '직원ID맞추기' 표(미리보기)를 만든다. 기록은 바꾸지 않는다.
//     직원ID_2_맞추기 — 백업 사본을 만든 뒤 서비스기록 쪽 번호를 인사·회계 번호로 바꾼다. 인사·회계 파일은 읽기만 한다.
//     직원ID_3_취소하고_연결끊기 — 맞추는 중이면 원래 번호로 되돌리고, ERP_SS_ID 를 지워 연결 전으로 돌린다.
//
//   중간에 멈춰도 안전한 까닭: 새 값은 늘 '백업 사본의 값'에서 만든다. 지금 시트의 값에서 만들지 않으므로 EMP01↔EMP02 를 서로 바꾸다 멈춘 뒤
//     다시 실행해도 두 번 뒤집히지 않는다. 한 칸 안의 번호는 한꺼번에 바꾼다(EMP01→EMP02→EMP01 이 되지 않게).
//   바꾸는 자리: 데이터 파일 모든 탭에서 칸 전체가 직원ID 인 것, 직원ID 목록(EMP01,EMP02), JSON 안의 "EMP01"(결재선·임시저장 등), '직원 EMP01 · …' 기록.
//     글 속에 섞여 나온 번호는 바꾸지 않는다(서명한 글의 요약값이 달라지면 회원 서명이 지워진다 — 96_sign.js).
// ============================================================================

var EMP_LINK_PROP = 'EMP_LINK_STATE';          // { erp, data, ok, at, msg, job }
var EMP_JOB_PROP = 'EMP_ALIGN_JOB';            // 맞추는 중의 진행 상태
var EMP_PLAN_PROP = 'EMP_ALIGN_PREVIEW';       // 미리보기의 요약 — 미리보기와 다르면 실행하지 않는다
var EMP_ALIGN_SHEET = '직원ID맞추기';
var EMP_ALIGN_HEAD = ['서비스기록 직원ID', '이름', '이메일', '재직', '기록 수', '인사·회계 직원ID', '인사·회계 이름', '상태', '직접 적는 직원ID'];
var _EL_RECHECK_MS_ = 300000;                  // 막힌 뒤 다시 비교하는 간격
var _EL_BUDGET_MS_ = 240000;                   // 한 번 실행에 쓰는 시간(6분 한도 안쪽)
var _EL_DRAIN_MS_ = 20000;                     // 막기 전에 들어온 저장이 끝나기를 기다리는 시간
var _EL_JOBMSG_ = '직원ID를 맞추는 중이라 서비스기록을 잠시 멈췄습니다. 오래 이어지면 데이터 계정으로 편집기에서 직원ID_2_맞추기 함수를 한 번 더 실행해 주세요.';
var _EL_SAME_ = '  · 그 번호의 기록이 이미 인사·회계 쪽 직원의 것이면(연결한 채로 써 온 기관): 같은 번호를 그대로 적기';
var _EL_HOWTO_ = '데이터 계정으로 서비스기록 편집기에서 13_emp_align 파일의 직원ID_1_확인 함수를 실행해 주세요.';

// ── 명부 읽기 ───────────────────────────────────────────────────────────────
function _elKey_(v) { return String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase(); }
function _elDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  var m = String(v == null ? '' : v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
}
// 직원명부 탭 → [{id, 이름, 이메일, 생일, 재직}] (퇴사자 포함). 탭이 없으면 null
function _elRoster_(ss) {
  var sh = ss.getSheetByName('직원명부'); if (!sh) return null;
  if (sh.getLastRow() < 2) return [];
  return sh.getDataRange().getValues().slice(1).map(function (r) {
    return { id: String(r[0] == null ? '' : r[0]).trim(), 이름: String(r[1] == null ? '' : r[1]).trim(), 이메일: String(r[11] == null ? '' : r[11]).trim().toLowerCase(),
      생일: _elDate_(r[7]), 재직: String(r[23] || '').toUpperCase() !== 'N' };
  }).filter(function (e) { return e.id; });
}

// ── 글에서 직원ID 자리 찾기 ─────────────────────────────────────────────────
//   fn(번호) 가 돌려준 글로 바꾼다. 찾기(세기)와 바꾸기가 이 함수 하나를 같이 써서, 미리보기에서 센 칸과 실제로 바꾸는 칸이 어긋나지 않는다.
var _EL_TOK_ = '[A-Za-z][A-Za-z0-9_-]{0,20}\\d';
var _EL_LIST_ = _EL_TOK_ + '(?:\\s*[,;|]\\s*' + _EL_TOK_ + ')*';
var _EL_RE_CELL_ = new RegExp('^\\s*' + _EL_LIST_ + '\\s*$'), _EL_RE_TOK_ = new RegExp(_EL_TOK_, 'g');
var _EL_RE_QUOTE_ = new RegExp('(?<=")' + _EL_LIST_ + '(?=\\\\*")', 'g'), _EL_RE_LOG_ = new RegExp('^(직원 )(' + _EL_TOK_ + ')(?= ·|$)'), _EL_RE_VOID_ = new RegExp('(?<=:\\d\\d · )' + _EL_TOK_ + '(?=\\) — 제출 내용)', 'g');
function _elMapText_(s, fn) {
  if (!/\d/.test(s)) return s;
  var each = function (t) { return t.replace(_EL_RE_TOK_, fn); };
  if (s.length < 400 && _EL_RE_CELL_.test(s)) return each(s);
  if (s.indexOf('"') !== -1) return s.replace(_EL_RE_QUOTE_, each);
  if (s.indexOf('제출 무효: ') === 0) return s.replace(_EL_RE_VOID_, fn);          // 84_member_submit.js 처리메모
  return s.replace(_EL_RE_LOG_, function (m, a, id) { return a + fn(id); });
}
// 직원명부: 번호 칸은 마지막에 따로 맞춘다. 직원서명: 인사·회계의 직원상세정보가 인사·회계 번호로 써 넣는 탭(hr/43_signature.js)이라 이미 맞다 — 바꾸면 남의 서명이 된다
function _elSkipSheet_(name) { return name === '직원명부' || name === '직원서명' || name.indexOf(EMP_ALIGN_SHEET) === 0; }

// 기록에 남은 직원ID 세기 → { use: {번호: 칸 수}, names: {번호: {기록된 이름: 수}} }. 번호 칸 옆의 이름 칸(작성자·작성자명 등)과 결재선의 이름도 모은다.
function _elScan_(ss, isId) {
  var out = { use: {}, names: {} };
  var name_ = function (id, nm) { nm = String(nm || '').replace(/\s*\(.*\)\s*$/, '').trim(); if (!nm) return; var o = out.names[id] || (out.names[id] = {}); o[nm] = (o[nm] || 0) + 1; };
  ss.getSheets().forEach(function (sh) {
    var sn = sh.getName(); if (_elSkipSheet_(sn) || sn === '조직설정' || sh.getLastRow() < 2) return;          // 조직설정: 연결하면 인사·회계 것을 읽는다
    var v = sh.getDataRange().getValues(), head = v[0].map(function (h) { return String(h == null ? '' : h).trim(); });
    var pair = head.map(function (h) {
      var c = h === '직원ID' ? ['직원명', '이름'] : /ID$/.test(h) ? [h.replace(/ID$/, '명'), h.replace(/직원ID$/, '명'), h.replace(/ID$/, '')] : [h + '명'];
      for (var i = 0; i < c.length; i++) if (c[i] && c[i] !== h && head.indexOf(c[i]) >= 0) return head.indexOf(c[i]);
      return -1;
    });
    for (var r = 1; r < v.length; r++) for (var c = 0; c < head.length; c++) {
      var s = v[r][c]; if (typeof s !== 'string' || !s) continue;
      var hit = {};
      _elMapText_(s, function (t) { if (isId(t)) hit[t] = 1; return t; });
      Object.keys(hit).forEach(function (id) { out.use[id] = (out.use[id] || 0) + 1; if (pair[c] >= 0 && s.trim() === id) name_(id, v[r][pair[c]]); });
      if (s.indexOf('"empId"') !== -1) s.replace(/"empId"\s*:\s*"([^"]+)"\s*,\s*"name"\s*:\s*"([^"]*)"/g, function (m, id, nm) { if (isId(id)) name_(id, nm); return m; });
    }
  });
  return out;
}

// ── 짝 찾기 ─────────────────────────────────────────────────────────────────
//   확실한 것만 짝으로 본다: ① 이메일이 양쪽에서 한 명씩이고 이름도 같음 ② 번호와 이름이 같음 ③ 이름과 생년월일이 같은 사람이 한 명씩.
//   이름만 같거나 이메일만 같으면 '확인 필요'로 두고 바꾸지 않는다. manual = 표의 '직접 적는 직원ID'(사람이 확인해 적은 것)는 그대로 따른다.
function _elMatch_(own, hr, manual) {
  var idx = function (list, f) { var m = {}; list.forEach(function (e) { var k = f(e); if (k) (m[k] = m[k] || []).push(e); }); return m; };
  var mail = function (e) { return e.이메일; }, nm = function (e) { return _elKey_(e.이름); }, nb = function (e) { return e.이름 && e.생일 ? _elKey_(e.이름) + '|' + e.생일 : ''; };
  var hId = idx(hr, function (e) { return e.id; }), hM = idx(hr, mail), hN = idx(hr, nm), hB = idx(hr, nb), oM = idx(own, mail), oN = idx(own, nm), oB = idx(own, nb);
  var one = function (o, om, hm, f) { var k = f(o); return k && (om[k] || []).length === 1 && (hm[k] || []).length === 1 ? hm[k][0] : null; };
  var res = own.map(function (o) {
    var r = { o: o, h: null, sure: false, 까닭: '' }, m = manual && manual[o.id], h;
    if (m) {
      h = (hId[m] || [])[0]; r.h = h || null; r.sure = !!h; r.까닭 = h ? '직접 적음' : '직접 적은 번호 ' + m + ' 이(가) 인사·회계 직원명부에 없음';
      return r;
    }
    var same = (hId[o.id] || [])[0]; h = one(o, oM, hM, mail);
    if (h) {
      r.h = h; r.sure = nm(h) === nm(o);          // 번호까지 같아도 이름이 다르면 확실하지 않다 — 대표 이메일을 첫 직원에게 넣은 기관이면 둘 다 EMP01 인 다른 사람이다
      r.까닭 = r.sure ? '이메일이 같음' : '이메일은 같은데 이름이 다름';
      return r;
    }
    if (same && nm(same) && nm(same) === nm(o)) { r.h = same; r.sure = true; r.까닭 = '번호와 이름이 같음'; return r; }
    h = one(o, oB, hB, nb); if (h) { r.h = h; r.sure = true; r.까닭 = '이름과 생년월일이 같음'; return r; }
    h = one(o, oN, hN, nm); if (h) { r.h = h; r.까닭 = '이름만 같음(이메일이 다르거나 비어 있음)'; return r; }
    r.까닭 = (hN[nm(o)] || []).length > 1 || (oN[nm(o)] || []).length > 1 && hN[nm(o)] ? '같은 이름이 여러 명' : '인사·회계 직원명부에 없음';
    return r;
  });
  var cnt = {}; res.forEach(function (r) { if (r.sure) cnt[r.h.id] = (cnt[r.h.id] || 0) + 1; });
  res.forEach(function (r) { if (r.sure && cnt[r.h.id] > 1) { r.sure = false; r.까닭 = '두 명이 인사·회계의 같은 직원(' + r.h.id + ')과 짝이 됨'; } });
  return res;
}
function _elDup_(list) { var s = {}, d = {}; list.forEach(function (e) { if (s[e.id]) d[e.id] = 1; s[e.id] = 1; }); return Object.keys(d); }

// 두 명부와 기록을 비교한 결과. ok = 이대로 연결해도 됨, canAlign = 맞추기 함수로 풀 수 있음
//   map: 바꿀 번호 {옛:새}, 필요: 그중 기록이 있어 꼭 맞춰야 하는 사람 수, roster: 자체 명부의 번호 칸을 맞출 때 쓰는 {옛:새}(짝을 못 찾았지만 기록이 없는 사람까지)
function _elPlan_(erpId, dataSs, useManual) {
  var own = _elRoster_(dataSs);
  var plan = { ok: true, canAlign: false, 필요: 0, 미정: 0, map: {}, roster: {}, rows: [], 막힘: [], 이름다름: [], own: own || [] };
  var hr = _elRoster_(SpreadsheetApp.openById(erpId));
  if (!hr) throw new Error('인사·회계 파일에 "직원명부" 시트가 없습니다. ERP_SS_ID 값을 확인해 주세요.');
  if (!own || !own.length) return _elPlanNoRoster_(plan, hr, dataSs);
  var dupO = _elDup_(own), dupH = _elDup_(hr);
  if (dupO.length) plan.막힘.push('서비스기록 직원 등록에 같은 직원ID가 두 줄 있습니다: ' + dupO.join(', '));
  if (dupH.length) plan.막힘.push('인사·회계 직원명부에 같은 직원ID가 두 줄 있습니다: ' + dupH.join(', '));
  var known = {}; own.concat(hr).forEach(function (e) { known[e.id] = 1; });
  var scan = _elScan_(dataSs, function (t) { return known[t] === 1 || /^EMP\d+$/i.test(t); });
  var ownIds = {}; own.forEach(function (e) { ownIds[e.id] = 1; });
  // 직원 등록에 없는데 기록에는 남은 번호(줄을 지운 직원) — 이름은 기록에서 가져온다. 짝은 사람이 적어야 한다
  var lost = Object.keys(scan.use).filter(function (id) { return !ownIds[id]; }).sort().map(function (id) { return { id: id, 이름: Object.keys(scan.names[id] || {})[0] || '', 이메일: '', 생일: '', 재직: false, 없음: true }; });
  var manual = useManual ? _elManual_(dataSs) : {}, all = _elMatch_(own.concat(lost), hr, manual);
  var hrBy = {}; hr.forEach(function (e) { hrBy[e.id] = e; });
  var allSame = all.every(function (r) { return r.o.없음 || r.sure && r.h.id === r.o.id; });
  all.forEach(function (r) {
    if (!r.o.없음 || r.까닭 === '직접 적음') return;
    var h = hrBy[r.o.id];          // 연결한 뒤 인사·회계에만 등록한 직원의 기록 — 이름까지 같거나, 이름이 안 남았어도 나머지 번호가 모두 맞으면 그대로 본다
    r.sure = !!h && (r.o.이름 ? _elKey_(h.이름) === _elKey_(r.o.이름) : allSame); r.h = r.sure ? h : r.h;
    if (!r.sure) r.까닭 = '직원 등록에서 지워진 번호';
  });
  // 처음부터 연결해 쓴 기관에 옛 자체 명부 줄(시험용 등)이 남은 경우 — 번호가 다른 기록에 남은 이름이 하나라도 있고 모두 인사·회계 쪽과 같으면 기록은 이미 맞다
  var diff = all.filter(function (r) { return !(r.sure && r.h.id === r.o.id) && scan.use[r.o.id]; });
  var hrSide = function (r) { return Object.keys(scan.names[r.o.id] || {}).map(function (n) { return !!hrBy[r.o.id] && _elKey_(n) === _elKey_(hrBy[r.o.id].이름); }); };
  var already = diff.every(function (r) { return hrBy[r.o.id] && hrSide(r).every(Boolean); }) && diff.some(function (r) { return !r.o.없음 && _elKey_(hrBy[r.o.id].이름) !== _elKey_(r.o.이름) && hrSide(r).length; });
  if (already) diff.forEach(function (r) { scan.use[r.o.id] = 0; scan.names[r.o.id] = {}; });
  // 기록에 적힌 이름이 이 앱 명부의 그 번호가 아니라 다른 직원의 이름이면, 번호가 이미 손으로 바뀌었거나 연결한 채로 쓴 기록이 섞인 것이다
  var people = {}; own.concat(hr).forEach(function (e) { if (e.이름) people[_elKey_(e.이름)] = 1; });
  all.forEach(function (r) {
    if (r.o.없음) return;
    Object.keys(scan.names[r.o.id] || {}).forEach(function (n) { var k = _elKey_(n); if (k !== _elKey_(r.o.이름) && people[k] && !(r.sure && k === _elKey_(r.h.이름))) plan.이름다름.push({ id: r.o.id, 명부: r.o.이름, 기록: n, 수: scan.names[r.o.id][n] }); });
  });
  // 인사·회계에 없는 직원(퇴사자 등)의 번호를 인사·회계도 쓰지 않으면 겹칠 일이 없다 — 인사·회계는 늘 가장 큰 번호의 다음을 붙이므로 그보다 작은 번호는 다시 나오지 않는다
  var num = function (id) { return Number(id.replace(/\D/g, '')) || 0; }, top = hr.reduce(function (m, e) { return Math.max(m, num(e.id)); }, 0);
  all.forEach(function (r) { if (!r.sure && !r.h && !hrBy[r.o.id] && num(r.o.id) < top && /없음$|지워진 번호$/.test(r.까닭)) r.빈번호 = true; });
  // 인사·회계에만 있는 직원의 기록이 이미 있으면(연결해 쓴 기관) 연결을 끊은 뒤 그 번호를 새 직원에게 줄 수 있다
  plan.섞임 = plan.이름다름.length > 0 || already || all.some(function (r) { return r.o.없음 && r.sure && r.까닭 !== '직접 적음'; });
  var taken = {}; all.forEach(function (r) { if (r.sure) taken[r.h.id] = 1; });
  all.forEach(function (r) {
    var u = scan.use[r.o.id] || 0, st;
    if (r.빈번호 || r.sure && r.h.id === r.o.id) { st = '그대로'; if (r.빈번호) r.까닭 += '(번호가 겹치지 않음)'; }
    else if (r.sure) { st = '바꿈'; plan.map[r.o.id] = plan.roster[r.o.id] = r.h.id; if (u) plan.필요++; }
    else if (!u) { st = '기록 없음(그대로 둠)'; if (hrBy[r.o.id] || taken[r.o.id]) plan.roster[r.o.id] = '미사용-' + r.o.id; }
    else { st = '확인 필요'; plan.미정++; }
    plan.rows.push({ o: r.o, h: r.h, 수: u, 상태: st, 까닭: r.까닭 });
  });
  Object.keys(plan.map).forEach(function (k) { if (!_elIdOk_(k) || !_elIdOk_(plan.map[k])) plan.막힘.push('이 함수가 바꿀 수 없는 모양의 직원ID입니다: ' + k + ' → ' + plan.map[k]); });
  if (plan.이름다름.length) plan.막힘.push(_elNameMsg_(plan.이름다름));
  plan.ok = !plan.필요 && !plan.미정 && !plan.막힘.length;
  plan.canAlign = plan.필요 > 0 && !plan.미정 && !plan.막힘.length;
  return plan;
}
// 자체 명부가 없거나 빈 기관(처음부터 연결) — 명부를 지우고 연결한 경우를 거르려고, 기록의 이름이 인사·회계의 '다른' 직원 이름인지만 본다
function _elPlanNoRoster_(plan, hr, dataSs) {
  var by = {}, people = {}; hr.forEach(function (e) { by[e.id] = e; if (e.이름) people[_elKey_(e.이름)] = 1; });
  var names = _elScan_(dataSs, function (t) { return !!by[t]; }).names, bad = [];
  Object.keys(names).forEach(function (id) { Object.keys(names[id]).forEach(function (n) { var k = _elKey_(n); if (k !== _elKey_(by[id].이름) && people[k]) bad.push({ id: id, 명부: by[id].이름, 기록: n, 수: names[id][n] }); }); });
  if (bad.length) { plan.ok = false; plan.섞임 = true; plan.이름다름 = bad; plan.막힘.push(_elNameMsg_(bad)); }
  return plan;
}
function _elNameMsg_(list) {
  return '기록에 적힌 이름이 직원 명부의 이름과 다른 번호가 있습니다(명부의 번호만 바꿨거나 지웠거나, 어긋난 채 연결해 쓴 기록): ' + list.slice(0, 5).map(function (x) { return x.id + ' 명부 ' + x.명부 + ' / 기록 ' + x.기록 + ' ' + x.수 + '칸'; }).join(', ');
}
function _elIdOk_(id) { return new RegExp('^' + _EL_TOK_ + '$').test(id); }
function _elManual_(ss) {
  var sh = ss.getSheetByName(EMP_ALIGN_SHEET), m = {}; if (!sh || sh.getLastRow() < 2) return m;
  _rowsRead_(sh).forEach(function (r) { var a = String(r[EMP_ALIGN_HEAD[0]] || '').trim(), b = String(r[EMP_ALIGN_HEAD[8]] || '').trim(); if (a && b) m[a] = b; });
  return m;
}

// ── 연결 상태 ───────────────────────────────────────────────────────────────
function _elState_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(EMP_LINK_PROP) || '{}') || {}; } catch (e) { return {}; } }
function _elSave_(o) { o.at = Date.now(); PropertiesService.getScriptProperties().setProperty(EMP_LINK_PROP, JSON.stringify(o)); return o; }
function _elJob_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(EMP_JOB_PROP) || 'null'); } catch (e) { return null; } }
function _elJobSave_(j) { PropertiesService.getScriptProperties().setProperty(EMP_JOB_PROP, JSON.stringify(j)); }
function _elBlockMsg_(plan) {
  return '인사·회계와 서비스기록의 직원ID가 서로 달라, 기록의 작성자가 바뀌지 않도록 서비스기록을 잠시 멈췄습니다. ' + _EL_HOWTO_ +
    (plan && plan.미정 ? ' (확인이 필요한 직원 ' + plan.미정 + '명)' : '');
}
// 비교해 보고 괜찮으면 연결을 확정한다(자체 명부의 남은 번호도 정리)
function _elConfirm_(erpId, dataSs, plan) {
  if (Object.keys(plan.roster).length) _elRosterFix_(dataSs, _elRosterIds_(dataSs), plan.roster);
  _elSave_({ erp: erpId, data: dataSs.getId(), ok: true });
  safe_(_empCacheClear_); safe_(_srOrgCacheClear_);
}
function _elRosterIds_(ss) { var sh = ss.getSheetByName('직원명부'); return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : []; }
function _elRosterFix_(ss, ids, map) {
  var sh = ss.getSheetByName('직원명부'); if (!sh || !ids.length) return;
  sh.getRange(2, 1, ids.length, 1).setValues(ids.map(function (r) { var k = String(r[0] == null ? '' : r[0]).trim(); return [map.hasOwnProperty(k) ? map[k] : r[0]]; }));
}

// 요청·트리거가 지나는 문. 막을 까닭이 있으면 그 글을, 없으면 '' 를 돌려준다. 확인이 끝난 기관은 속성 하나만 읽고 지나간다.
var _EL_GATE_ = null;
function _empLinkGate_() { if (_EL_GATE_ === null) _EL_GATE_ = _empLinkGateRun_(); return _EL_GATE_; }
function _empLinkGateRun_() {
  var st = _elState_(), e = _prop_('ERP_SS_ID', ''), d = _dataSsId_() || '';
  if (st.job) return _EL_JOBMSG_;
  if (!e || e === d || !d) {          // 연결하지 않은 기관, 아직 데이터 파일이 없는 첫 설치
    if (st.ok !== undefined) PropertiesService.getScriptProperties().deleteProperty(EMP_LINK_PROP);          // 연결을 끊었다 — 그 사이 자체 명부에 새 번호가 생길 수 있으니 다시 연결할 때 새로 비교한다
    return '';
  }
  if (st.ok && st.erp === e && st.data === d) return '';
  if (st.ok === false && st.erp === e && st.data === d && Date.now() - st.at < _EL_RECHECK_MS_) return st.msg;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return '인사·회계와 직원ID가 맞는지 확인하고 있습니다. 1분 뒤에 다시 열어 주세요.';
  try {
    st = _elState_(); if (st.job || _elJob_()) return _EL_JOBMSG_;          // 기다리는 사이 맞추기가 시작됐을 수 있다
    if (st.ok && st.erp === e && st.data === d) return '';
    var ss, plan;
    try { ss = SpreadsheetApp.openById(d); plan = _elPlan_(e, ss, false); }
    catch (x) { return '인사·회계 직원명부를 읽지 못해 직원ID를 확인할 수 없습니다. ERP_SS_ID 값과 파일 권한을 확인해 주세요. (' + String(x && x.message || x).slice(0, 120) + ')'; }
    if (plan.ok) { _elConfirm_(e, ss, plan); return ''; }
    return _elSave_({ erp: e, data: d, ok: false, 섞임: !!plan.섞임, msg: _elBlockMsg_(plan) }).msg;
  } finally { lock.releaseLock(); }
}

// ERP_SS_ID 를 넣는 앱 안의 길이 모두 지나는 곳. 맞지 않으면 넣지 않고 까닭을 돌려준다('' = 넣음)
function _empLinkSet_(erpId) {
  var p = PropertiesService.getScriptProperties(), id = String(erpId || '').trim(), d = _dataSsId_() || '';
  if (_elState_().job || _elJob_()) return '직원ID를 맞추는 중입니다. 끝난 뒤에 연결을 바꿔 주세요.';
  if (id && d && id !== d) {
    var ss = SpreadsheetApp.openById(d), plan = _elPlan_(id, ss, false);
    if (!plan.ok) return '인사·회계와 직원ID가 서로 달라 연결하지 않았습니다. 스크립트 속성 ERP_SS_ID 에 인사·회계 파일 ID를 넣은 뒤, ' + _EL_HOWTO_;
    _elConfirm_(id, ss, plan);
  }
  if (!id) p.deleteProperty(EMP_LINK_PROP);
  p.setProperty('ERP_SS_ID', id);
  return '';
}

// ── 편집기에서 실행하는 함수 ────────────────────────────────────────────────
function _elLog_(lines) { var m = lines.join('\n'); Logger.log(m); return m; }
function _elTarget_() {
  var e = _prop_('ERP_SS_ID', ''), d = _dataSsId_() || '';
  if (!d) throw new Error('데이터 파일이 아직 없습니다. 설정_스프레드시트생성 함수를 먼저 실행해 주세요.');
  if (!e || e === d) throw new Error('인사·회계가 연결되어 있지 않습니다. ⚙ 프로젝트 설정 › 스크립트 속성에 ERP_SS_ID(인사·회계 파일 ID)를 넣은 뒤 다시 실행해 주세요.');
  return { e: e, d: d };
}
function _elSig_(plan) { return JSON.stringify(Object.keys(plan.map).sort().map(function (k) { return [k, plan.map[k]]; })); }

function 직원ID_1_확인() {
  _ownerOnly_(arguments[0]);
  var t = _elTarget_(), st = _elState_();
  if (_elJob_()) return _elLog_(['직원ID를 맞추는 중에 멈춰 있습니다. 직원ID_2_맞추기 함수를 한 번 더 실행하면 이어서 하고, 직원ID_3_취소하고_연결끊기 함수를 실행하면 원래대로 되돌립니다.']);
  if (st.ok && st.erp === t.e && st.data === t.d) return _elLog_(['인사·회계와 이미 바르게 연결되어 있습니다. 더 할 일이 없습니다.']);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.openById(t.d), plan = _elPlan_(t.e, ss, true);
    if (plan.ok) { _elConfirm_(t.e, ss, plan); return _elLog_(['직원ID가 맞습니다. 인사·회계와 연결했습니다. 서비스기록을 새로 고쳐 쓰시면 됩니다.']); }
    _elSave_({ erp: t.e, data: t.d, ok: false, 섞임: !!plan.섞임, msg: _elBlockMsg_(plan) });
    _elSheet_(ss, plan);
    PropertiesService.getScriptProperties().setProperty(EMP_PLAN_PROP, _elSig_(plan));
    return _elLog_(_elReport_(ss, plan));
  } finally { lock.releaseLock(); }
}
function _elReport_(ss, plan) {
  var L = ['인사·회계와 서비스기록의 직원ID가 다릅니다. 맞출 때까지 서비스기록은 멈춰 있습니다.', '아직 아무 기록도 바꾸지 않았습니다.', ''];
  plan.rows.forEach(function (r) {
    if (r.상태 === '바꿈') L.push('  ' + r.o.id + ' ' + r.o.이름 + ' → ' + r.h.id + ' (' + r.까닭 + ', 기록 ' + r.수 + '칸)');
    if (r.상태 === '확인 필요') L.push('  ✗ ' + r.o.id + ' ' + (r.o.이름 || '(이름 모름)') + ' — ' + r.까닭 + ' (기록 ' + r.수 + '칸)');
  });
  L.push('', '표로 보기: ' + ss.getUrl() + ' 의 "' + EMP_ALIGN_SHEET + '" 탭');
  if (plan.막힘.length) L.push('', '이 함수로 맞출 수 없는 문제가 있습니다. 해샘에 알려 주세요.', '  ' + plan.막힘.join('\n  '));
  if (plan.이름다름.length) return L.concat(['', '해샘과 함께 볼 때:', _EL_SAME_]);          // 어긋난 채 쓴 기록이 섞였을 수 있어 연결을 끊는 것도 권하지 않는다
  if (plan.미정) L.push('', '✗ 표시된 직원은 두 가지 가운데 하나로 풀고 이 함수를 다시 실행해 주세요.',
    '  · 인사·회계에 있는 직원이면: 표의 "' + EMP_ALIGN_HEAD[8] + '" 칸에 인사·회계 직원ID를 적기',
    '  · 인사·회계에 없는 직원이면(퇴사자 포함): 인사·회계에 등록하고 이메일이나 생년월일을 같게 적기', _EL_SAME_);
  if (plan.canAlign && _slackOn_()) L.push('', '슬랙으로 결재하는 기관은 진행 중인 결재를 먼저 끝내 주세요. 이미 보낸 슬랙 단추에는 옛 번호가 들어 있습니다.');
  if (plan.canAlign) L.push('', '위 내용이 맞으면 직원ID_2_맞추기 함수를 실행해 주세요. 직원들이 쓰지 않는 시간이 좋습니다.');
  if (!plan.섞임) L.push('오늘은 연결하지 않고 전처럼 쓰려면 직원ID_3_취소하고_연결끊기 함수를 실행해 주세요.');
  return L;
}
// 미리보기 표 — '직접 적는 직원ID' 는 사람이 적은 값을 살린다
function _elSheet_(ss, plan) {
  var manual = _elManual_(ss), sh = ss.getSheetByName(EMP_ALIGN_SHEET) || ss.insertSheet(EMP_ALIGN_SHEET), H = EMP_ALIGN_HEAD;
  sh.clear();
  var rows = plan.rows.map(function (r) {
    return [r.o.id, r.o.이름, r.o.이메일, r.o.없음 ? '등록 없음' : r.o.재직 ? '재직' : '퇴직', r.수, r.h ? r.h.id : '', r.h ? r.h.이름 : '', r.상태 + (r.까닭 ? ' — ' + r.까닭 : ''), manual[r.o.id] || ''].map(_formulaSafe_);
  });
  sh.getRange(1, 1, 1, H.length).setValues([H]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff'); sh.setFrozenRows(1);
  if (rows.length) sh.getRange(2, 1, rows.length, H.length).setValues(rows).setBackgrounds(plan.rows.map(function (r) { var c = r.상태 === '확인 필요' ? '#fde2e2' : r.상태 === '바꿈' ? '#fff6d6' : '#ffffff'; return H.map(function () { return c; }); }));
}

function 직원ID_2_맞추기() {
  _ownerOnly_(arguments[0]);
  var t0 = Date.now(), P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('다른 작업이 실행 중입니다. 1분 뒤에 다시 실행해 주세요.');
  try {
    var st = _elState_(), job = _elJob_();
    if (job && job.data !== _dataSsId_()) throw new Error('맞추던 데이터 파일과 지금 연결된 데이터 파일이 다릅니다. 해샘에 알려 주세요.');
    if (!job) {
      var t = _elTarget_();
      if (st.ok && st.erp === t.e && st.data === t.d) return _elLog_(['이미 맞춰져 있습니다. 더 할 일이 없습니다.']);
      job = _elStart_(t, P);
    }
    if (job.undo) throw new Error('되돌리는 중이었습니다. 직원ID_3_취소하고_연결끊기 함수를 한 번 더 실행해 주세요.');
    if (!_elRun_(job, t0)) return _elLog_(['시간이 모자라 여기까지 했습니다. 직원ID_2_맞추기 함수를 한 번 더 실행하면 이어서 합니다.', '끝날 때까지 서비스기록은 멈춰 있습니다.']);
    return _elFinish_(job, P);
  } finally { lock.releaseLock(); }
}

// 막기 → 들어온 저장이 끝나기를 기다림 → 다시 비교 → 백업. 여기까지는 기록을 바꾸지 않는다(실패하면 막은 것을 원래대로).
function _elStart_(t, P) {
  var before = P.getProperty(EMP_LINK_PROP), sig = P.getProperty(EMP_PLAN_PROP);
  if (!sig) throw new Error('직원ID_1_확인 함수를 먼저 실행해 바뀔 내용을 봐 주세요.');
  _elSave_({ erp: t.e, data: t.d, ok: false, job: true });
  try {
    Utilities.sleep(_EL_DRAIN_MS_); SpreadsheetApp.flush();
    var ss = SpreadsheetApp.openById(t.d), plan = _elPlan_(t.e, ss, true);
    if (!plan.canAlign) throw new Error(plan.ok ? '바꿀 번호가 없습니다. 직원ID_1_확인 함수를 실행해 연결을 마쳐 주세요.' : '아직 확인이 필요한 직원이 있습니다. 직원ID_1_확인 함수를 실행해 내용을 봐 주세요.');
    if (_elSig_(plan) !== sig) throw new Error('확인한 뒤에 명부가 바뀌었습니다. 직원ID_1_확인 함수를 다시 실행해 내용을 봐 주세요.');
    var bk = ss.copy(ss.getName() + ' · 직원ID 맞추기 전 백업 ' + _nowStr_().slice(0, 16));
    var a = ss.getSheets(), b = bk.getSheets();
    if (a.length !== b.length || a.some(function (s, i) { return s.getName() !== b[i].getName() || s.getLastRow() !== b[i].getLastRow(); })) throw new Error('백업 사본이 원본과 달라 멈췄습니다. 잠시 뒤 다시 실행해 주세요.');
    var job = { data: t.d, erp: t.e, backup: bk.getId(), map: plan.map, roster: plan.roster, i: 0, n: 0, 새줄: 0, 못함: 0, at: _nowStr_() };
    if (JSON.stringify(job).length > 8500) throw new Error('직원이 너무 많아 한 번에 맞출 수 없습니다. 해샘에 알려 주세요.');
    _elJobSave_(job);
    return job;
  } catch (e) { before && !JSON.parse(before).job ? P.setProperty(EMP_LINK_PROP, before) : P.deleteProperty(EMP_LINK_PROP); throw e; }
}

// 탭마다 백업의 값에서 새 값을 만들어 쓴다. 다 했으면 true, 시간이 모자라면 false
function _elRun_(job, t0) {
  var src = SpreadsheetApp.openById(job.backup).getSheets(), dst = SpreadsheetApp.openById(job.data), conv = _elConv_(job.map);
  while (job.i < src.length) {
    if (Date.now() - t0 > _EL_BUDGET_MS_) return false;
    if (!_elSkipSheet_(src[job.i].getName())) {
      var r = _elSheetRun_(src[job.i], dst, conv, !!job.undo); job.n += r.n; job.새줄 += r.새줄; job.못함 += r.못함;
      SpreadsheetApp.flush();
    }
    job.i++; _elJobSave_(job);          // 여기 적힌 순서는 속도용이다. 적기 전에 끊겨 같은 탭을 다시 해도 결과는 같다
  }
  return Date.now() - t0 <= _EL_BUDGET_MS_;          // 마무리(다시 읽어 확인)는 시간이 남았을 때만
}
function _elConv_(map) { return function (s) { return _elMapText_(s, function (t) { return map.hasOwnProperty(t) ? map[t] : t; }); }; }
function _elSheetRun_(bs, dst, conv, undo) {
  var name = bs.getName(), out = { n: 0, 새줄: 0, 못함: 0 }; if (bs.getLastRow() < 2) return out;
  var B = bs.getDataRange().getValues(), todo = [];          // todo = [행, 열, 옛 글, 새 글] (0부터)
  for (var r = 1; r < B.length; r++) for (var c = 0; c < B[r].length; c++) {
    var s = B[r][c]; if (typeof s !== 'string' || !s) continue;
    var n = conv(s); if (n !== s) todo.push([r, c, s, n]);
  }
  var ls = dst.getSheetByName(name), stop = function (why) { if (undo) { out.못함++; return; } throw new Error('"' + name + '" 탭이 맞추는 사이에 바뀌었습니다(' + why + '). 직원ID_3_취소하고_연결끊기 함수를 실행하거나 해샘에 알려 주세요. 백업 사본은 드라이브에 있습니다.'); };
  if (!ls) { if (todo.length) stop('탭이 없음'); return out; }
  var rng = ls.getDataRange(), L = rng.getValues();
  for (var k = B.length; k < L.length; k++) if (L[k].some(function (v) { return typeof v === 'string' && v && conv(v) !== v; })) out.새줄++;          // 다른 앱(회원 앱 등)이 그 사이 더한 줄 — 어느 쪽 번호인지 알 수 없어 세기만 한다
  if (!todo.length) return out;
  if (L.length < B.length && !undo) stop('줄이 줄어듦');
  var fx = rng.getFormulas(), puts = [];
  todo.forEach(function (x) {
    var r = x[0], c = x[1], to = undo ? x[2] : x[3], at = (r + 1) + '행 ' + String(B[0][c]) + ' 칸';
    if (r >= L.length) return stop(at);
    for (var k = 0; k < 2 && k < B[r].length; k++) {          // 앞 두 칸이 백업과 같은 줄인지 — 줄이 밀렸으면 다른 사람의 줄을 고치게 된다
      var a = B[r][k], b = L[r][k];
      if (!_elSame_(a, b) && !(typeof a === 'string' && conv(a) === b)) return stop(at);
    }
    var cur = L[r][c];
    if (cur !== x[2] && cur !== x[3]) return stop(at);
    if (fx[r][c]) return stop(at + '에 수식');
    if (to.length > 50000) return stop(at + '이 너무 김');
    if (cur !== to) puts.push([c, r, to]);
  });
  puts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });          // 같은 열의 이어진 칸끼리 한 번에 쓴다
  for (var i = 0; i < puts.length;) {
    var j = i + 1; while (j < puts.length && puts[j][0] === puts[i][0] && puts[j][1] === puts[j - 1][1] + 1) j++;
    ls.getRange(puts[i][1] + 1, puts[i][0] + 1, j - i, 1).setValues(puts.slice(i, j).map(function (p) { return [_formulaSafe_(p[2])]; }));
    i = j;
  }
  out.n = puts.length;
  return out;
}
function _elSame_(a, b) { return a === b || (Object.prototype.toString.call(a) === '[object Date]' && Object.prototype.toString.call(b) === '[object Date]' && a.getTime() === b.getTime()); }

// 백업에서 만든 값과 지금 값이 모두 같은지 다시 읽어 확인한다 → 다른 칸 수
function _elVerify_(job) {
  var conv = _elConv_(job.map), dst = SpreadsheetApp.openById(job.data), bad = 0;
  SpreadsheetApp.openById(job.backup).getSheets().forEach(function (bs) {
    if (_elSkipSheet_(bs.getName()) || bs.getLastRow() < 2) return;
    var B = bs.getDataRange().getValues(), L = null;
    for (var r = 1; r < B.length; r++) for (var c = 0; c < B[r].length; c++) {
      var s = B[r][c]; if (typeof s !== 'string' || !s) continue;
      var n = conv(s); if (n === s) continue;
      if (!L) L = dst.getSheetByName(bs.getName()).getDataRange().getValues();
      if ((L[r] || [])[c] !== n) bad++;
    }
  });
  return bad;
}

// 직원ID가 든 스크립트 속성(관리자 보기, 자원봉사 담당자, 보내기를 기다리는 알림)을 바꾼다. 진행 표시와 한 번에 써서, 끊겨도 두 번 바뀌지 않는다.
function _elProps_(job, P, back) {
  if (!!job.p === !back) return;
  var inv = {}; Object.keys(job.map).forEach(function (k) { back ? inv[job.map[k]] = k : inv[k] = job.map[k]; });
  var conv = _elConv_(inv), all = P.getProperties(), set = {};
  Object.keys(all).forEach(function (k) {
    if (!/^SR_ACTAS:|^nq:/.test(k) && k !== 'DEV_LOGIN_AS' && k !== 'VOLUNTEER_MANAGER_IDS') return;
    var n = conv(String(all[k])); if (n !== all[k]) set[k] = n;
  });
  job.p = !back; set[EMP_JOB_PROP] = JSON.stringify(job);
  P.setProperties(set);
}
function _elFinish_(job, P) {
  var bad = _elVerify_(job);
  if (bad) { job.i = 0; _elJobSave_(job); throw new Error('다시 읽어 보니 ' + bad + '칸이 바뀌지 않았습니다. 직원ID_2_맞추기 함수를 한 번 더 실행하고, 그래도 같으면 해샘에 알려 주세요.'); }          // 다음 실행에서 처음 탭부터 다시 본다
  var ss = SpreadsheetApp.openById(job.data), sh = ss.getSheetByName(EMP_ALIGN_SHEET);
  _elProps_(job, P, false);
  _elRosterFix_(ss, _elRosterIds_(SpreadsheetApp.openById(job.backup)), job.roster);
  P.setProperty('SESS_EPOCH', String(Date.now()));          // 확인번호로 로그인해 둔 접속은 옛 번호를 기억하므로 모두 다시 로그인하게 한다(51_auth.js)
  if (sh) sh.setName((EMP_ALIGN_SHEET + ' 완료 ' + _nowStr_().slice(0, 19)).replace(/:/g, ''));
  SpreadsheetApp.flush();
  _elSave_({ erp: job.erp, data: job.data, ok: true });
  P.deleteProperty(EMP_JOB_PROP); P.deleteProperty(EMP_PLAN_PROP);
  safe_(_empCacheClear_); safe_(_srOrgCacheClear_); safe_(_apBump_);
  var L = ['직원ID를 맞췄습니다. 직원 ' + Object.keys(job.map).length + '명의 기록 ' + job.n + '칸을 바꾸고 다시 읽어 확인했습니다.', '서비스기록이 다시 열렸습니다. 화면을 새로 고쳐 쓰시면 됩니다.',
    '바꾸기 전 백업: ' + SpreadsheetApp.openById(job.backup).getUrl(), '백업에는 회원 기록이 모두 들어 있으니 다른 사람과 공유하지 말고, 한 달쯤 문제가 없으면 지워 주세요.',
    '인사·회계의 직원상세정보에서 직원마다 서명이 본인 것인지 한 번 봐 주세요. 맞추기 전에 만든 문서에 이미 들어간 서명은 바뀌지 않습니다.'];
  if (job.새줄) L.push('※ 맞추는 사이에 다른 앱에서 들어온 줄 ' + job.새줄 + '개에 직원ID가 있습니다. 그 줄은 바꾸지 않았으니 해샘에 알려 주세요.');
  return _elLog_(L);
}

function 직원ID_3_취소하고_연결끊기() {
  _ownerOnly_(arguments[0]);
  var t0 = Date.now(), P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('다른 작업이 실행 중입니다. 1분 뒤에 다시 실행해 주세요.');
  try {
    var st = _elState_(), job = _elJob_(), L = [];
    if (!job && st.ok) return _elLog_(['이미 인사·회계 번호로 맞춰 연결되어 있어 여기서는 끊지 않습니다. 끊어야 하면 해샘에 알려 주세요.']);
    if (!job && st.섞임) return _elLog_(['기록에 적힌 이름과 직원 등록의 이름이 다른 번호가 있어, 연결을 끊으면 기록이 더 섞일 수 있습니다. 해샘에 알려 주세요.']);
    if (job) {
      if (!job.undo) { job.undo = true; job.i = 0; job.못함 = 0; _elJobSave_(job); }
      if (!_elRun_(job, t0)) return _elLog_(['시간이 모자라 여기까지 되돌렸습니다. 직원ID_3_취소하고_연결끊기 함수를 한 번 더 실행하면 이어서 합니다.']);
      _elProps_(job, P, true);
      var ss = SpreadsheetApp.openById(job.data); _elRosterFix_(ss, _elRosterIds_(SpreadsheetApp.openById(job.backup)), {});
      SpreadsheetApp.flush();
      L.push('바꾸던 직원ID를 원래대로 되돌렸습니다.');
      if (job.못함) L.push('※ 그 사이 내용이 바뀐 ' + job.못함 + '칸은 되돌리지 못했습니다. 해샘에 알려 주세요. 백업: ' + SpreadsheetApp.openById(job.backup).getUrl());
    }
    P.deleteProperty('ERP_SS_ID');
    [EMP_LINK_PROP, EMP_JOB_PROP, EMP_PLAN_PROP].forEach(function (k) { P.deleteProperty(k); });
    safe_(_empCacheClear_); safe_(_srOrgCacheClear_); safe_(_apBump_);
    L.push('인사·회계 연결을 끊었습니다. 서비스기록은 연결 전처럼 자체 직원 명단으로 쓰시면 됩니다.', '다시 연결하려면 스크립트 속성 ERP_SS_ID 를 넣고 직원ID_1_확인 함수부터 실행해 주세요.');
    return _elLog_(L);
  } finally { lock.releaseLock(); }
}
