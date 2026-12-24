// ============================================================================
// 애뉴얼 리포트 자동 만들기 · 목록 (2026-11-28, 사용자 결정)
//   · 연말평가 때 회원과 함께 보는 자료. 그 해 11월 월별기록을 쓰면(임시저장 아님) **다음 날 새벽**에 만들어 목록에 쌓는다.
//   · 새벽 실행: 동기화_내대시보드(매일 6시대)가 끝에 `_arAfterNightly_` 로 1분 뒤 한 번만 도는 트리거를 만든다(새 트리거 설정 불필요).
//     시간이 모자라면 자동_애뉴얼리포트가 스스로 1분 뒤 트리거를 다시 만들어 이어서 만든다.
//   · 저장: 데이터 파일의 `애뉴얼리포트` 탭(회원ID·연도·생성일시·만든방식·자료1~3 = 만든 시점의 내용 JSON). 회원·연도마다 한 줄.
//     만든 뒤에 바뀐 기록(연말평가 점수 등)은 보고서의 [다시 만들기]로 반영한다.
// ============================================================================

var _AR_SHEET_ = '애뉴얼리포트', _AR_HEAD_ = ['회원ID', '연도', '생성일시', '만든방식', '자료1', '자료2', '자료3'];
var _AR_CHUNK_ = 45000, _AR_FROM_ = 2026, _AR_JOB_ = '자동_애뉴얼리포트';

function _arSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), _AR_SHEET_, _AR_HEAD_); }
function _arNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
// 앞 네 칸만 읽는다(내용 칸은 무겁다)
function _arIndex_(sh) {
  sh = sh || _arSheet_();
  var last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 4).getDisplayValues().map(function (v, i) { return { 회원ID: String(v[0]).trim(), 연도: Number(v[1]) || 0, 생성일시: String(v[2]), 만든방식: String(v[3]), _row: i + 2 }; });
}
function _arFind_(sh, 회원ID, year) { return _arIndex_(sh).filter(function (x) { return x.회원ID === String(회원ID) && x.연도 === Number(year); })[0] || null; }

// 그 해 11월 월별기록을 쓴 회원 → { 회원ID: 기록일 }. 임시저장은 시트에 없고, 옛 이전 자료의 '임시저장·반려·회수' 줄은 뺀다.
function _arNovDone_(year) {
  var out = {};
  (safe_(function () { return _ispRows_('월별기록', true); }) || []).forEach(function (r) {
    var id = String(r['회원ID'] || '').trim(); if (!r['일지ID'] || !id) return;
    if (/임시|반려|회수/.test(String(r['결재상태'] || ''))) return;
    var ym = _mrYmOfRow_(r);
    if (ym.m !== 11 || ym.y !== Number(year)) return;
    out[id] = String(_ymd_(r['기록일']) || '');
  });
  return out;
}

function _arSave_(회원ID, year, data, how) {
  var json = JSON.stringify(data);
  if (json.length > _AR_CHUNK_ * 3) throw new Error('리포트 내용이 너무 커서 저장할 수 없습니다.');
  var row = [String(회원ID), String(year), _arNow_(), how];
  for (var i = 0; i < 3; i++) row.push(json.slice(i * _AR_CHUNK_, (i + 1) * _AR_CHUNK_));
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _arSheet_(), old = _arFind_(sh, 회원ID, year), n = old ? old._row : sh.getLastRow() + 1;
    sh.getRange(n, 1, 1, row.length).setNumberFormat('@').setValues([row]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return row[2];
}
function _arMake_(회원ID, year, how) {
  var d = getMemberAnnual(회원ID, year);
  if (!d || d._err) throw new Error((d && d._err) || '리포트를 만들지 못했습니다.');
  d = JSON.parse(JSON.stringify(d));          // 날짜 값 등을 글자로 맞춘다
  return { data: d, 생성일시: _arSave_(회원ID, year, d, how), 만든방식: how };
}

// ── 새벽 자동 만들기 ──
function _arYears_(now) {          // 11·12월은 올해, 1·2월은 지난해(늦게 쓴 11월 기록)
  var y = now.getFullYear(), m = now.getMonth() + 1, out = [];
  if (m >= 11) out.push(y);
  if (m <= 2) out.push(y - 1);
  return out.filter(function (x) { return x >= _AR_FROM_; });
}
function _arClearJobs_() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === _AR_JOB_) ScriptApp.deleteTrigger(t); }); }
function _arScheduleSoon_() { _arClearJobs_(); ScriptApp.newTrigger(_AR_JOB_).timeBased().after(60000).create(); }
function _arAfterNightly_() { if (_arYears_(new Date()).length) _arScheduleSoon_(); }          // 75_mydash.js 동기화_내대시보드 끝에서 부른다

function 자동_애뉴얼리포트() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  _arClearJobs_();
  _SYSTEM_RUN_ = true;          // 트리거에는 로그인한 직원이 없다 — 위의 문(_ownerOnly_)을 지난 이 실행에서만 전 회원을 읽는다
  var t0 = Date.now(), made = 0, failed = 0, left = 0;
  var done = {}; _arIndex_().forEach(function (x) { done[x.회원ID + '|' + x.연도] = true; });
  var members = {}; _rows_(_memberSheet_()).forEach(function (m) { if (m['회원ID']) members[String(m['회원ID']).trim()] = true; });
  var prev = _ROWS_ALWAYS_CACHE_; _ROWS_ALWAYS_CACHE_ = true;          // 같은 시트를 회원마다 다시 읽지 않게(리포트 탭은 따로 직접 읽고 쓴다)
  try {
    _arYears_(new Date()).forEach(function (year) {
      Object.keys(_arNovDone_(year)).forEach(function (id) {
        if (!members[id] || done[id + '|' + year]) return;
        if (Date.now() - t0 > 240000) { left++; return; }
        try { _arMake_(id, year, '자동'); made++; }
        catch (e) { failed++; Logger.log('애뉴얼 리포트 실패 ' + id + ' ' + year + ': ' + (e.message || e)); }          // 이름은 찍지 않는다
      });
    });
  } finally { _ROWS_ALWAYS_CACHE_ = prev; }
  if (left && made) _arScheduleSoon_();          // 하나도 못 만든 채 되풀이하지 않게
  var msg = '애뉴얼 리포트 — 만듦 ' + made + ', 실패 ' + failed + ', 남음 ' + left + ' (' + Math.round((Date.now() - t0) / 1000) + '초)';
  PropertiesService.getScriptProperties().setProperty('ar_last', _arNow_() + ' · ' + msg);
  Logger.log(msg);
  return { ok: true, 만듦: made, 실패: failed, 남음: left };
}

// ── 화면 ──
// 목록(첫 화면) — 만들어진 리포트 + 11월 월별기록을 써서 곧 만들어질 회원. 보는 범위는 ISP 진행 현황과 같다(직원=담당, 팀장=팀, 국장 이상·관리자=전체).
function getAnnualList(year) {
  var g = _requireStaff_(), scope = _mdocScope_(_mdocLevel_(g)), me = g.employee || {};
  var idx = _arIndex_(), years = {};
  idx.forEach(function (x) { if (x.연도) years[x.연도] = 1; });
  var cy = new Date().getFullYear(); years[cy] = 1;
  year = Number(year) || cy;
  var made = {}; idx.forEach(function (x) { if (x.연도 === year) made[x.회원ID] = x; });
  var nov = _arNovDone_(year), emps = {}, rows = [];
  (safe_(_getEmployees_) || []).forEach(function (e) { emps[String(e.직원ID)] = e; });
  _rows_(_memberSheet_()).forEach(function (m) {
    var id = String(m['회원ID'] || '').trim(); if (!id || (!made[id] && !(id in nov))) return;
    var owner = emps[String(m['담당자'] || '')] || null, team = _mdocTeamOf_(m, owner);
    if (!_mdocSees_(scope, me, { 담당자ID: String(m['담당자'] || ''), 팀: team })) return;
    rows.push({ 회원ID: id, 이름: String(m['이름'] || ''), 팀: team, 담당자명: owner ? owner.이름 : '', 월별일: nov[id] || '', 생성일시: made[id] ? made[id].생성일시 : '' });
  });
  rows.sort(function (a, b) { return String(a.팀).localeCompare(String(b.팀), 'ko') || String(a.담당자명).localeCompare(String(b.담당자명), 'ko') || String(a.이름).localeCompare(String(b.이름), 'ko'); });
  return { year: year, years: Object.keys(years).map(Number).sort(function (a, b) { return b - a; }), 보기범위: scope, 범위: scope === 'own' ? '내 담당 회원' : scope === 'team' ? String(me.팀 || '') + ' 팀' : '전 시설', rows: rows };
}
// 한 회원의 저장된 리포트 → { data, 생성일시, 만든방식 } 또는 { none:true }
function getAnnualReport(회원ID, year) {
  _requireMemberAccess_(회원ID);
  year = Number(year) || new Date().getFullYear();
  var sh = _arSheet_(), at = _arFind_(sh, 회원ID, year);
  if (!at) return { none: true, 회원ID: String(회원ID), year: year };
  var json = sh.getRange(at._row, 5, 1, 3).getDisplayValues()[0].join('');
  var d = null; try { d = JSON.parse(json); } catch (e) {}
  if (!d) return { none: true, 회원ID: String(회원ID), year: year };
  return { 회원ID: String(회원ID), year: year, data: d, 생성일시: at.생성일시, 만든방식: at.만든방식 };
}
// [다시 만들기]·[지금 만들기] — 지금 기록으로 만들어 바꿔 넣는다
function remakeAnnualReport(회원ID, year) {
  _requireMemberAccess_(회원ID);
  year = Number(year) || new Date().getFullYear();
  var r = _arMake_(회원ID, year, '직접');
  return { success: true, 회원ID: String(회원ID), year: year, data: r.data, 생성일시: r.생성일시, 만든방식: r.만든방식 };
}
