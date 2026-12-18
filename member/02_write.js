// ============================================================================
// 첫 화면(memHome) · 일지 작성하기(memTasks·memTask·memTaskSave) · 내 활동 보기(memActivity) — 2026-11-26
//   작성: 직원이 서비스기록에서 요청한 월별기록·재사정·중간평가·연말평가(2026-12-18 넓힘, '문서종류' 칸 — 비면 월별기록. 연 단위 종류는 월 0)(서비스기록 85_member_write.js 가 '회원작성' 시트에 질문과 목표를 담아 둔다 — 머리글은 두 곳이 같아야 함).
//   안전: 회원ID 는 세션에서만 · 내 요청만 읽고 쓴다 · 답변은 질문에 있는 칸만, 정해진 모양으로 걸러 저장 · 보낸 뒤에는 고칠 수 없다(직원이 '다시 쓰게 하기'를 눌러야 함).
//   활동: 소그룹 참여 · 일중심의일과 · 내 목표 점수(작성이 끝난 월별기록·연말평가) · 건강 측정값. 약물·진단·위험군·개별지원(가정방문·위기개입 등)은 읽지 않는다.
// ============================================================================
var WRITE_SHEET_ = '회원작성', WRITE_HEAD_ = ['요청ID', '회원ID', '연도', '월', '상태', '요청직원ID', '요청일시', '양식JSON', '답변JSON', '저장일시', '보낸일시', '반영일시', '반영일지ID', '취소일시', '문서종류', '알림일시'];
var TEXT_MAX_ = 2000, ANSWER_MAX_ = 45000;
function _writeSheet_() { return _ensureSheet_(WRITE_SHEET_, WRITE_HEAD_); }
function _myTasks_(회원ID) {
  // 질문·답변이 든 큰 칸이 있어, 회원ID·상태 칸에서 내 줄을 찾은 뒤 그 줄만 읽는다(2026-11-28)
  var sh = _writeSheet_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  var hm = _headerMap_(sh), mem = _colVals_(sh, hm, '회원ID', n), st = _colVals_(sh, hm, '상태', n), width = sh.getLastColumn(), out = [];
  for (var i = 0; i < n; i++) {
    if (String(mem[i][0]).trim() !== 회원ID || ['요청', '작성중', '보냄'].indexOf(String(st[i][0])) < 0) continue;
    var v = sh.getRange(i + 2, 1, 1, width).getValues()[0], o = { _row: i + 2 };
    Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; }); out.push(o);
  }
  return out;
}
function _myTask_(회원ID, 요청ID) { var id = String(요청ID || ''), hit = null; _myTasks_(회원ID).forEach(function (r) { if (String(r['요청ID']) === id) hit = r; }); return hit; }
function _kind_(r) { return String(r['문서종류'] || '').trim() || '월별기록'; }          // 문서종류가 빈 옛 줄 = 월별기록
function _json_(v, dflt) { try { var o = JSON.parse(String(v || '')); return o == null ? dflt : o; } catch (e) { return dflt; } }
function _bad_(s) { return { success: false, 잠김세션: true, message: s.bad, 끊김: !!s.revoked, 중지: !!s.stopped }; }
var MSG_NOTASK_ = '이 일지는 지금 쓸 수 없어요. 직원에게 문의해 주세요.';

// 첫 화면 — 문서 수와 쓸 일지 수. 읽은 목록도 함께 보내, 화면이 [일지 보기]·[일지 작성하기]를 누르는 즉시 보여 줄 수 있게 한다
function memHome(session) {
  var s = _sess_(session); if (s.bad) return _bad_(s);
  var signs = _signEntries_(s.m), tasks = _taskList_(s.m), sogam = []; try { sogam = _sogamList_(s.m); } catch (e) {}          // 소감을 못 읽어도 첫 화면은 열린다(05_sogam.js)
  return { success: true, 쓸일지: tasks.filter(function (t) { return t.상태 !== '보냄'; }).length, 서명할일지: signs.length, 서명: signs, 일지: tasks, 소감: sogam, 쓸소감: sogam.filter(function (x) { return x.상태 !== '보냄'; }).length };
}
function _taskList_(회원ID) {
  var list = _myTasks_(회원ID).map(function (r) { return { id: String(r['요청ID']), 종류: _kind_(r), 연도: Number(r['연도']), 월: Number(r['월']), 상태: String(r['상태']) }; });
  return list.sort(function (a, b) { return b.연도 - a.연도 || b.월 - a.월; });
}
function memTasks(session) {
  var s = _sess_(session); if (s.bad) return _bad_(s);
  return { success: true, 일지: _taskList_(s.m) };
}
// 참고로 보여 줄 활동은 직원 작성 화면 참고창과 같이 '기록월의 지난달'
function _prevMonth_(y, m) { return m > 1 ? { y: y, m: m - 1 } : { y: y - 1, m: 12 }; }
function memTask(session, 요청ID) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var r = _myTask_(s.m, 요청ID); if (!r) return { success: false, message: MSG_NOTASK_ };
  var form = _json_(r['양식JSON'], null); if (!form || !form.단계) return { success: false, message: MSG_NOTASK_ };
  var y = Number(r['연도']), m = Number(r['월']);
  var kind = _kind_(r);
  return { success: true, id: String(r['요청ID']), 종류: kind, 연도: y, 월: m, 상태: String(r['상태']), 양식: form, 답변: _json_(r['답변JSON'], {}), 참고: kind === '월별기록' ? { 월: _prevMonth_(y, m).m } : {} };
}
// 참고 활동 — 시트를 여러 장 읽어 느리므로 일지가 열린 뒤에 화면이 따로 부른다(2026-11-28)
function memTaskRef(session, 요청ID) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var r = _myTask_(s.m, 요청ID); if (!r) return { success: false, message: MSG_NOTASK_ };
  if (_kind_(r) !== '월별기록') return { success: true, 참고: {} };          // 지난달 활동 참고는 월별기록만
  var p = _prevMonth_(Number(r['연도']), Number(r['월'])), ref = { 월: p.m };
  ['소그룹', '일과'].forEach(function (k) { try { ref[k] = _actPart_(s.m, p.y, p.m, k); } catch (e) {} });
  return { success: true, 참고: ref };
}

// ── 답변 거르기 — 질문에 있는 칸만, 정해진 모양으로. 시트 수식으로 읽힐 수 있는 첫 글자(= + @)는 앞에 보이지 않는 글자를 붙인다 ──
function _cleanText_(v, max) {
  var t = String(v == null ? '' : v).replace(/\r\n?/g, '\n').slice(0, max || TEXT_MAX_);
  return /^(\s*[=+\-@]|[\t\r])/.test(t) ? '\u200B' + t.replace(/^\s+/, '') : t;          // 시트 수식으로 읽힐 첫 글자(= + - @ 와 탭·CR) 앞에 보이지 않는 글자(2026-12-07 보안 검토: - 추가)
}
function _cleanScore_(v, min) {
  var t = String(v == null ? '' : v).trim(); if (t === '') return '';
  var n = Number(t); return (Math.floor(n) === n && n >= min && n <= 10) ? String(n) : '';
}
function _cleanPct_(v) {          // 달성률(%) — 0~100 의 10 단위 정수만(2026-12-18 중간·연말평가)
  var t = String(v == null ? '' : v).trim(); if (!/^\d{1,3}$/.test(t)) return '';
  var n = Number(t); return (n >= 0 && n <= 100 && n % 10 === 0) ? String(n) : '';
}
function _cleanPicks_(v, opts, max, only) {
  var arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/\s*,\s*/);
  var out = (opts || []).filter(function (o) { return arr.indexOf(o) >= 0; });
  if (only && out.indexOf(only) >= 0) out = [only];
  if (max) out = out.slice(0, max);
  return out.join(', ');
}
function _cleanAnswers_(form, raw) {
  raw = raw || {}; var out = {};
  (form.단계 || []).forEach(function (step) {
    (step.항목 || []).forEach(function (f) {
      var v = raw[f.k];
      if (f.t === 'emotions') { out[f.k] = _cleanPicks_(v, f.opts, f.max || 10); out[f.k + '_기타'] = _cleanText_(raw[f.k + '_기타'], 60).replace(/\n/g, ' '); }
      else if (f.t === 'checks') {
        out[f.k] = _cleanPicks_(v, f.opts, 0, f.only);
        if (f.other) out[f.k + '_기타'] = out[f.k].split(', ').indexOf('기타') >= 0 ? _cleanText_(raw[f.k + '_기타'], 200).replace(/\n/g, ' ') : '';
      }
      else if (f.t === 'scale10') out[f.k] = _cleanScore_(v, f.min != null ? f.min : 1);
      else if (f.t === 'radio') out[f.k] = (f.opts || []).indexOf(String(v == null ? '' : v)) >= 0 ? String(v) : '';          // 고르기 칸은 정해진 값만
      else { var t = _cleanText_(v); out[f.k] = t; }
    });
  });
  var at = Math.floor(Number(raw.위치)); out.위치 = at >= 0 && at <= 99 ? at : 0;          // 쓰던 화면 — 다시 열면 이 화면부터
  var g = Array.isArray(raw.목표) ? raw.목표 : [];
  out.목표 = (form.목표 || []).map(function (goal, i) {
    var a = g[i] || {};          // 목표ID·글은 서버가 담아 둔 것을 쓴다(화면이 보낸 것은 믿지 않는다)
    if (form.목표눈금 === '%') return { 목표행ID: goal.목표행ID, 목표: goal.목표, 달성률: _cleanPct_(a.달성률) };          // 중간·연말평가는 달성률만 — 실천·보완 글과 0~10점은 월별기록만
    return { 목표행ID: goal.목표행ID, 목표: goal.목표, 달성도: _cleanScore_(a.달성도, 0), 실천노력: _cleanText_(a.실천노력, 1000), 보완점: _cleanText_(a.보완점, 1000) };
  });
  return out;
}
// 중간 저장(보내기=false) · 직원에게 보내기(true)
function memTaskSave(session, 요청ID, 답변, 보내기) {
  var s = _sess_(session, true); if (s.bad) return _bad_(s);
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _myTask_(s.m, 요청ID); if (!r) return { success: false, message: MSG_NOTASK_ };
    if (String(r['상태']) === '보냄') return { success: false, 보냄: true, message: '이미 직원에게 보낸 일지예요. 고치려면 직원에게 말씀해 주세요.' };
    var form = _json_(r['양식JSON'], null); if (!form) return { success: false, message: MSG_NOTASK_ };
    var clean = _cleanAnswers_(form, 답변), json = JSON.stringify(clean);
    if (json.length > ANSWER_MAX_) return { success: false, message: '글이 너무 길어요. 조금 줄여 주세요.' };
    var now = _nowStr_(), patch = { 답변JSON: json, 저장일시: now, 상태: 보내기 === true ? '보냄' : '작성중' };
    if (보내기 === true) patch.보낸일시 = now;
    _setCells_(_writeSheet_(), r._row, patch);
    if (보내기 === true) _log_(s.m, '일지보냄', String(r['요청ID']), s.d, '');
    return { success: true, 상태: patch.상태 };
  } finally { lock.releaseLock(); }
}

// ── 내 활동 ─────────────────────────────────────────────────────────────
function _ym_(v) { var s = _str_(v), m = s.match(/(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/); return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null; }
function _cols_(sheetName, names, ssOpt) {          // 필요한 칸만 읽는다 → [{이름: 값}]
  var sh = (ssOpt || _ss_()).getSheetByName(sheetName); if (!sh || sh.getLastRow() < 2) return [];
  var n = sh.getLastRow() - 1, hm = _headerMap_(sh), cols = {};
  names.forEach(function (k) { cols[k] = _colVals_(sh, hm, k, n); });
  var out = [];
  for (var i = 0; i < n; i++) { var o = {}; names.forEach(function (k) { o[k] = cols[k] ? cols[k][i][0] : ''; }); out.push(o); }
  return out;
}
function _top_(map) { return Object.keys(map).map(function (k) { return { 이름: k, 횟수: map[k] }; }).sort(function (a, b) { return b.횟수 - a.횟수 || a.이름.localeCompare(b.이름); }).slice(0, 8); }
function _groupsOf_(회원ID, y, m) {
  var mine = {}; _cols_('참여기록', ['세션ID', '회원ID']).forEach(function (p) { if (String(p.회원ID).trim() === 회원ID && String(p.세션ID)) mine[String(p.세션ID)] = 1; });
  var map = {}, total = 0;
  if (Object.keys(mine).length) _cols_('세션', ['세션ID', '일시', '프로그램명']).forEach(function (s) {
    var d = mine[String(s.세션ID)] ? _ym_(s.일시) : null; if (!d || d.y !== y || d.m !== m || !String(s.프로그램명)) return;
    map[String(s.프로그램명)] = (map[String(s.프로그램명)] || 0) + 1; total++;
  });
  return { 총: total, 목록: _top_(map) };
}
// 일중심의일과 기록(부서운영일지 파일)은 이름으로만 저장돼 있다 → 같은 이름의 회원이 둘 이상이면 남의 것이 섞이지 않게 보여 주지 않는다
function _dailyOf_(회원ID, y, m) {
  if (!CONFIG.부서운영일지_SS_ID) return { 숨김: true };          // 기관이 부서운영일지 파일을 연결하지 않았으면 기능 숨김
  var name = '', same = 0, rows = _cols_('회원기초정보', ['회원ID', '이름']);
  rows.forEach(function (r) { if (String(r.회원ID).trim() === 회원ID) name = String(r.이름).trim(); });
  if (!name) return { 숨김: true };
  rows.forEach(function (r) { if (String(r.이름).trim() === name) same++; });
  if (same > 1) return { 숨김: true };
  // 부서운영일지 기록은 줄이 많다 → 날짜 칸을 먼저 읽어 그 달이 있는 줄 범위만 이름·업무를 읽는다
  var sh = SpreadsheetApp.openById(CONFIG.부서운영일지_SS_ID).getSheetByName('데이터수합');
  var days = {}, map = {};
  if (sh && sh.getLastRow() >= 2) {
    var n = sh.getLastRow() - 1, hm = _headerMap_(sh), dates = _colVals_(sh, hm, '날짜', n), hit = [], first = -1, last = -1;
    if (dates && hm['회원이름'] != null) {
      for (var i = 0; i < n; i++) { var d = _ym_(dates[i][0]); if (d && d.y === y && d.m === m) { hit.push([i, d.d]); if (first < 0) first = i; last = i; } }
      if (hit.length) {
        var len = last - first + 1, names = sh.getRange(first + 2, hm['회원이름'] + 1, len, 1).getValues(), works = hm['업무'] != null ? sh.getRange(first + 2, hm['업무'] + 1, len, 1).getValues() : null;
        hit.forEach(function (h) {
          var k = h[0] - first; if (String(names[k][0]).trim() !== name) return;
          days[h[1]] = 1; var w = works ? String(works[k][0]).trim() : ''; if (w) map[w] = (map[w] || 0) + 1;
        });
      }
    }
  }
  return { 날수: Object.keys(days).length, 목록: _top_(map) };
}
function _goalScores_(회원ID, y) {
  var prev = {}; _cols_('목표관리', ['목표행ID', '이전목표행ID']).forEach(function (g) { if (g.목표행ID && g.이전목표행ID) prev[String(g.목표행ID)] = String(g.이전목표행ID); });
  var root = function (id) { var n = 0; while (prev[id] && n++ < 50) id = prev[id]; return id; };
  var map = {}, order = [];
  var take = function (sheet, yearCol, monthOf) {
    _cols_(sheet, ['회원ID', '결재상태', yearCol, '기록월', '기록일', '목표세트JSON']).forEach(function (r) {
      if (String(r.회원ID).trim() !== 회원ID || _docStatus_(r.결재상태) !== '완료' || Number(r[yearCol]) !== y) return;
      var mo = monthOf(r); if (!mo) return;
      _json_(r.목표세트JSON, []).forEach(function (g) {
        var v = Number(g.달성도); if (g.달성도 === '' || g.달성도 == null || isNaN(v)) return;
        if (v > 10) v = v / 10;
        var key = g.목표행ID ? 'G' + root(String(g.목표행ID)) : 'T' + String(g.목표 || g.순위 || '');
        if (!map[key]) { map[key] = { 목표: '', 점수: {}, 마지막: 0 }; order.push(key); }
        if (mo >= map[key].마지막) { map[key].마지막 = mo; map[key].목표 = String(g.수정목표 || g.목표 || ''); }
        map[key].점수[mo] = Math.round(v * 10) / 10;
      });
    });
  };
  take('월별기록', '기록연도', function (r) { var d = _ym_(r.기록일); return Number(String(r.기록월).replace(/\D/g, '')) || (d ? d.m : 0); });
  take('연말평가', '평가연도', function () { return 12; });
  return order.map(function (k) {
    var g = map[k];
    return { 목표: g.목표, 점수: Object.keys(g.점수).map(Number).sort(function (a, b) { return a - b; }).map(function (mo) { return { 월: mo, 점: g.점수[mo] }; }) };
  });
}
var HEALTH_ITEMS_ = [['체중', 'kg'], ['골격근량', 'kg'], ['체지방률', '%'], ['BMI', ''], ['수축기혈압', 'mmHg'], ['이완기혈압', 'mmHg']];
function _healthOf_(회원ID) {
  var rows = _cols_('건강측정', ['회원ID', '측정일'].concat(HEALTH_ITEMS_.map(function (h) { return h[0]; }))).filter(function (r) { return String(r.회원ID).trim() === 회원ID && _ym_(r.측정일); });
  rows.sort(function (a, b) { return _str_(b.측정일).localeCompare(_str_(a.측정일)); });
  // 항목마다 가장 최근 값과 그 바로 앞 값(측정마다 잰 항목이 다를 수 있다)
  return HEALTH_ITEMS_.map(function (h) {
    var vals = rows.filter(function (r) { return String(r[h[0]]).trim() !== ''; });
    if (!vals.length) return null;
    var o = { 이름: h[0], 단위: h[1], 값: String(vals[0][h[0]]), 날짜: _str_(vals[0].측정일).slice(0, 10) };
    if (vals[1]) { o.이전값 = String(vals[1][h[0]]); o.이전날짜 = _str_(vals[1].측정일).slice(0, 10); }
    return o;
  }).filter(Boolean);
}
// 'yyyy-MM' (비우면 이번 달). 최근 12개월만.
function _months_(now) {
  var y = Number(now.slice(0, 4)), m = Number(now.slice(5, 7)), out = [];
  for (var i = 0; i < 12; i++) { out.push(y + '-' + ('0' + m).slice(-2)); m--; if (!m) { m = 12; y--; } }
  return out;
}
// 부분 = '소그룹'·'일과'·'목표'·'건강' 하나만(화면이 네 가지를 한꺼번에 따로 불러 먼저 온 것부터 보여 준다). 비우면 전부.
//   한 번 읽은 값은 10분 동안 기억해 다시 열 때 바로 보여 준다(회원·달·부분별).
var ACT_CACHE_S_ = 600;
function _actPart_(회원ID, y, m, k) {
  var fns = {
    소그룹: function () { return _groupsOf_(회원ID, y, m); }, 일과: function () { return _dailyOf_(회원ID, y, m); },
    목표: function () { return _goalScores_(회원ID, y); }, 건강: function () { return _healthOf_(회원ID); }
  };
  var cache = CacheService.getScriptCache(), key = 'mact:' + 회원ID + ':' + y + '-' + ('0' + m).slice(-2) + ':' + k, raw = null;
  try { raw = cache.get(key); } catch (e) {}
  if (raw) { var hit = _json_(raw, null); if (hit != null) return hit; }
  var out = fns[k]();
  try { cache.put(key, JSON.stringify(out), ACT_CACHE_S_); } catch (e2) {}
  return out;
}
function memActivity(session, 달, 부분) {
  var s = _sess_(session); if (s.bad) return _bad_(s);
  var list = _months_(_nowStr_()), pick = list.indexOf(String(달 || '')) >= 0 ? String(달) : list[0];
  var y = Number(pick.slice(0, 4)), m = Number(pick.slice(5, 7)), out = { success: true, 달: pick, 달목록: list };
  ['소그룹', '일과', '목표', '건강'].forEach(function (k) {
    if (부분 && k !== String(부분)) return;
    try { out[k] = _actPart_(s.m, y, m, k); }
    catch (e) { out[k] = { 오류: true }; }          // 한 가지를 못 읽어도 나머지는 보여 준다(오류는 기억하지 않는다)
  });
  return out;
}
