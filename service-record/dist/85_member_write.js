// ============================================================================
// 회원 앱 '일지 작성하기' — 직원 쪽 (2026-11-26, 사용자 확정: 직원이 요청 · 회원이 쓰는 칸 + 목표 점수)
//   2026-12-18 월별기록만 → 재사정·중간평가·연말평가로도 넓힘(사용자 승인). 회원작성 시트의 '문서종류'(비면 월별기록)로 가른다.
//   흐름: 직원 요청 → 회원이 앱에서 작성(중간 저장) → [직원에게 보내기] → 직원이 그 문서 작성 화면에서 [작성 칸에 넣기] → 확인·보완 → 만나서 서명 → 제출(반영)
//   요청 단위: 월별기록 = 회원+연도+월 / 재사정·중간평가·연말평가 = 회원+종류+연도(월 0, 연도는 문서 날짜의 해).
//   두 앱은 '회원작성' 시트 한 장으로만 만난다(머리글은 ~/sunrising-member/02_write.js 와 같아야 함 — 바꿀 땐 두 곳).
//   질문(양식JSON)은 요청할 때 그 문서 양식(96_isp.js ISP_TYPES, member:true 칸)과 월별기록은 그 달 목표를 그대로 복사해 둔다 — 회원 앱은 목표 계산·양식 규칙을 따로 갖지 않는다.
//   상태: 요청 → 작성중 → 보냄 → 반영(직원이 그 글을 넣어 문서를 제출) / 취소. 회원이 보내기 전 글은 직원에게도 보여 주지 않는다.
//   권한은 회원 앱 관리와 같다(담당자·그 팀 팀장·국장 이상·관리자). 로그에 회원 이름을 찍지 않는다.
// ============================================================================
var _MW_HEAD_ = ['요청ID', '회원ID', '연도', '월', '상태', '요청직원ID', '요청일시', '양식JSON', '답변JSON', '저장일시', '보낸일시', '반영일시', '반영일지ID', '취소일시', '문서종류', '알림일시'];
var _MW_CODES_ = ['월별기록', '재사정', '중간평가', '연말평가'];
// 한 화면에 묻는 묶음 [화면 제목, 칸 키들, 참고로 보여 줄 활동] — 여기 없는 member 칸은 뒤에 한 화면씩 붙는다(월별기록만. 나머지 종류는 칸마다 한 화면)
var _MW_STEPS_ = [
  ['이번 달 감정', ['감정'], ''], ['감정과 상황', ['주요감정상황'], ''], ['관계', ['관계만족', '관계만족이유'], ''], ['내 의지로 참여', ['자발적참여', '자발적참여이유'], ''],
  ['일중심의일과', ['일중심소감'], '일과'], ['소그룹 활동', ['소그룹소감'], '소그룹'], ['아쉬웠던 점', ['아쉬운점', '가장아쉬운점'], ''], ['나누고 싶은 고민', ['개인적고민'], '']
];

// 목표 점수를 함께 묻는 문서(2026-12-18, 사용자 확정: 회원이 먼저 달성도를 매기고 직원과 함께 합의) — [직원 양식의 목표 칸 종류, 눈금('10' = 0~10점 · '%' = 0~100% 10단위), 점수 물음의 이름(직원 작성 화면 문구 그대로)]
//   중간평가는 2027년 중간평가부터 달성률을 쓴다(index.html _midGoalsWidget 과 같은 기준) — 그 전 해에는 목표를 싣지 않는다.
var _MW_GOAL_ = { 월별기록: ['monthgoals', '10', '목표 달성도'], 연말평가: ['monthgoals', '%', '연간 목표 달성도'], 중간평가: ['midgoals', '%', '달성률'] };

var _MW_COLS_OK_ = false;
function _mwSheet_() {
  var s = _ensureSheet_(_ss_('개별지원_SS_ID'), '회원작성', _MW_HEAD_);
  if (!_MW_COLS_OK_) { _addMissingCols_(s, _MW_HEAD_); _MW_COLS_OK_ = true; }          // 예전 시트에 '문서종류' 칸이 없으면 붙인다(없으면 그 값이 버려져 월별기록으로 읽힌다)
  return s;
}
function _mwStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }
function _mwCode_(v) { var c = String(v == null ? '' : v).trim(); return c || '월별기록'; }          // 문서종류가 빈 옛 줄 = 월별기록
function _mwRowCode_(r) { return _mwCode_(r['문서종류']); }
function _mwTag_(r) { var c = _mwRowCode_(r); return c === '월별기록' ? r['연도'] + '-' + r['월'] : r['연도'] + '-' + c; }          // 로그용(이름 없음)
function _mwMonthOk_(y, m) {
  var f = ISP_TYPES['월별기록'] && ISP_TYPES['월별기록'].fields.filter(function (x) { return x.k === '기록월'; })[0];
  if (!f || (f.opts || []).indexOf(String(m)) < 0) return '월별기록을 쓰는 달(2~6월, 8~11월)을 골라 주세요.';
  if (_mrVerNew_({ 기록연도: y, 기록월: m }) !== 'v2') return '새 양식(2026년 10월 기록부터)만 회원에게 요청할 수 있습니다.';
  return '';
}
// 종류별 요청 가능 검사 — 월별기록은 달까지, 나머지는 연도만(올해와 지난해, 12월에는 다음 해 재사정도)
function _mwOk_(code, y, m) {
  if (_MW_CODES_.indexOf(code) < 0) return '요청할 수 없는 문서 종류입니다.';
  if (code === '월별기록') return _mwMonthOk_(y, m);
  var now = new Date(), cur = now.getFullYear(), max = (code === '재사정' && now.getMonth() === 11) ? cur + 1 : cur;
  if (!(y >= 2026 && y >= cur - 1 && y <= max)) return '요청할 수 없는 연도입니다.';
  return '';
}
// 회원 화면에 보일 문구 — 앞의 번호 "(1) " "1) " "3. " 는 뗀다
function _mwText_(t) { return String(t || '').replace(/^\s*(\(\d+\)|\d+\)|\d+\.)\s*/, ''); }
function _mwForm_(회원ID, 연도, 월, code) {
  code = code || '월별기록';
  var T = ISP_TYPES[code], byKey = {}, used = {}, sec = {}, cur = '';
  (T.fields || []).forEach(function (f) { if (f.t === 'section') { cur = String(f.k || ''); return; } if (f.member && f.ver !== 'v1') { byKey[f.k] = f; sec[f.k] = cur; } });
  if (!Object.keys(byKey).length) return null;
  // 회원에게 보이는 제목 = 직원 양식에 보이는 그대로(label, 비어 있으면 그 칸 위의 소제목). 새 문구를 만들지 않는다
  var item = function (f) {
    var o = { k: f.k, t: f.t, label: _mwText_(f.label || (code === '월별기록' ? '' : sec[f.k]) || f.k), guide: f.guide || '' };
    ['opts', 'desc', 'min', 'max', 'low', 'high', 'only', 'other', 'none'].forEach(function (p) { if (f[p] != null) o[p] = f[p]; });
    return o;
  };
  var steps = [];
  if (code !== '월별기록') (T.fields || []).forEach(function (f) { if (byKey[f.k]) { var it = item(f); steps.push({ 제목: it.label, 참고: '', 항목: [it] }); } });
  else {
    _MW_STEPS_.forEach(function (s) {
      var items = s[1].filter(function (k) { return byKey[k]; }).map(function (k) { used[k] = 1; return item(byKey[k]); });
      if (items.length) steps.push({ 제목: s[0], 참고: s[2], 항목: items });
    });
    Object.keys(byKey).forEach(function (k) { if (!used[k]) steps.push({ 제목: _mwText_(byKey[k].label || k), 참고: '', 항목: [item(byKey[k])] }); });
  }
  var out = { 단계: steps, 목표: _mwGoalList_(code, 회원ID, 연도, 월) }, G = _MW_GOAL_[code];
  if (G && out.목표.length) {          // 목표 점수 화면 — 눈금·물음 문구·직원 양식에서 목표 칸이 놓인 자리(그 앞에 오는 화면 수)
    var idx = {}, gi = -1; (T.fields || []).forEach(function (f, i) { idx[f.k] = i; if (gi < 0 && f.t === G[0]) gi = i; });
    out.목표눈금 = G[1]; out.목표문구 = G[2];
    out.목표위치 = steps.filter(function (s) { return idx[s.항목[0].k] < gi; }).length;
  }
  return out;
}
// 그 문서에 올릴 목표(회원 앱에 복사) — 목표·계획·영역·지원필요와 목표행ID 만. 직원 메모·평가결과는 싣지 않는다.
function _mwGoalList_(code, 회원ID, 연도, 월) {
  var g = null;
  if (code === '월별기록') g = safe_(function () { return goalsForMonth_(회원ID, Number(월), Number(연도)); });
  else if (code === '연말평가') g = safe_(function () { return goalsForMonth_(회원ID, 12, Number(연도)); });
  else if (code === '중간평가' && Number(연도) >= 2027) g = safe_(function () { return _reassessGoals_(회원ID); });
  if (!Array.isArray(g)) g = [];
  return g.map(function (x) {
    return { 목표행ID: String(x.목표행ID || ''), 순위: String(x.순위 || ''), 목표: String(x.목표 || ''), 계획: String(x.계획 || ''), 지원필요: String(x.지원필요 || '') };
  });
}
function _mwRows_() { return _rows_(_mwSheet_()).filter(function (r) { return r['요청ID']; }); }
// 그 회원·그 달(연 단위 종류는 그 해)의 취소되지 않은 마지막 요청. only(선택) = 이 상태만
function _mwFind_(rows, 회원ID, 연도, 월, code, only) {
  code = code || '월별기록';
  var hit = null;
  rows.forEach(function (r) {
    if (String(r['회원ID']).trim() !== 회원ID || _mwRowCode_(r) !== code || Number(r['연도']) !== Number(연도) || String(r['상태']) === '취소') return;
    if (code === '월별기록' && Number(r['월']) !== Number(월)) return;
    if (only && String(r['상태']) !== only) return;
    hit = r;
  });
  return hit;
}
function _mwById_(요청ID) { var id = String(요청ID || ''), hit = null; _mwRows_().forEach(function (r) { if (String(r['요청ID']) === id) hit = r; }); return hit; }
// 연 단위 종류에서 이미 제출된 문서 — 날짜의 해가 같은 같은 회원 문서(41_dup.js 와 같은 기준)
function _mwYearFormal_(code, 회원ID, 연도, R) {
  var data = { 회원ID: 회원ID }; data[ISP_TYPES[code].dateKey] = Number(연도) + '-01-01';
  return _dupFormal_('isp:' + code, data, '', R);
}

// 요청 화면 — 앱 사용 중인 회원 가운데 내가 관리할 수 있는 회원과 그 달(또는 그 해)의 상태
function getMemberWriteBoard(연도, 월, code) {
  var g = _requireStaff_(); code = _mwCode_(code);
  var y = Number(연도) || new Date().getFullYear(), m = code === '월별기록' ? (Number(월) || 0) : 0;
  var why = _mwOk_(code, y, m); if (why) return { success: false, message: why };
  var on = {}, linked = {};
  _rows_(_maApp_()).forEach(function (r) { on[String(r['회원ID']).trim()] = String(r['상태']) === '사용'; });
  _rows_(_maDev_()).forEach(function (r) { if (String(r['활성']).toUpperCase() === 'Y') linked[String(r['회원ID']).trim()] = true; });
  var reqs = _mwRows_(), formal = {};
  if (code === '월별기록') (safe_(function () { return _ispRows_('월별기록', true); }) || []).forEach(function (r) { var x = _mrYmOfRow_(r); if (r['일지ID'] && x.m === m && (!x.y || x.y === y)) formal[String(r['회원ID']).trim()] = true; });
  var R = code === '월별기록' ? null : _dupRows_('isp:' + code);
  var owners = {}, list = [];
  _rows_(_memberSheet_()).forEach(function (mb) {
    var id = String(mb['회원ID'] || '').trim(); if (!id || !on[id]) return;
    var oid = String(mb['담당자'] || ''), owner = owners[oid];
    if (owner === undefined) { owner = safe_(function () { return _getEmployeeById_(oid); }); if (!owner || owner._error) owner = null; owners[oid] = owner; }
    if (!_mdocCanEdit_(g, mb, _mdocTeamOf_(mb, owner))) return;
    var q = _mwFind_(reqs, id, y, m, code), has = code === '월별기록' ? !!formal[id] : _mwYearFormal_(code, id, y, R).length > 0;
    list.push({ 회원ID: id, 이름: String(mb['이름'] || ''), 담당자ID: oid, 담당자명: (owner && owner.이름) || '', 연결됨: !!linked[id], 일지있음: has,
      요청ID: q ? String(q['요청ID']) : '', 상태: q ? String(q['상태']) : '', 보낸일시: q ? _mwStr_(q['보낸일시']) : '', 저장일시: q ? _mwStr_(q['저장일시']) : '' });
  });
  list.sort(function (a, b) { return a.이름.localeCompare(b.이름, 'ko'); });
  return { success: true, 종류: code, 연도: y, 월: m, 내직원ID: g.employee ? String(g.employee.직원ID || '') : '', 회원: list };
}

function requestMemberWrite(회원ID목록, 연도, 월, code) {
  _requireStaff_(); code = _mwCode_(code);
  var y = Number(연도) || new Date().getFullYear(), m = code === '월별기록' ? (Number(월) || 0) : 0;
  var why = _mwOk_(code, y, m); if (why) return { success: false, message: why };
  var ids = (Array.isArray(회원ID목록) ? 회원ID목록 : [회원ID목록]).map(function (x) { return String(x || '').trim(); }).filter(String);
  if (!ids.length) return { success: false, message: '회원을 골라 주세요.' };
  if (ids.length > 60) return { success: false, message: '한 번에 60명까지 요청할 수 있습니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _mwSheet_(), rows = _mwRows_(), made = 0, skipped = [], R = code === '월별기록' ? null : _dupRows_('isp:' + code);
    ids.forEach(function (raw) {
      var gt = _maGate_(raw); if (gt.error) { skipped.push({ 회원ID: raw, 이유: gt.error }); return; }
      var app = _maAppRow_(gt.id); if (!app || String(app['상태']) !== '사용') { skipped.push({ 회원ID: gt.id, 이유: '앱 사용을 시작하지 않은 회원' }); return; }
      if (_mwFind_(rows, gt.id, y, m, code)) { skipped.push({ 회원ID: gt.id, 이유: '이미 요청함' }); return; }
      if (code === '월별기록' ? _mrFormalSame_(gt.id, { y: y, m: m }).length : _mwYearFormal_(code, gt.id, y, R).length) { skipped.push({ 회원ID: gt.id, 이유: code === '월별기록' ? '이 달 월별기록이 이미 있음' : y + '년 ' + code + ' 문서가 이미 있음' }); return; }
      var form = _mwForm_(gt.id, y, m, code); if (!form) { skipped.push({ 회원ID: gt.id, 이유: '회원이 쓰는 칸이 없는 양식' }); return; }
      var rid = 'MW' + Utilities.getUuid().replace(/-/g, '').slice(0, 14);
      var row = { 요청ID: rid, 회원ID: gt.id, 연도: y, 월: m, 상태: '요청', 요청직원ID: gt.직원ID, 요청일시: _nowStr_(), 양식JSON: JSON.stringify(form), 문서종류: code };
      _append_(sh, row); rows.push(row); made++;
      _maLogAdd_(gt.id, '작성요청', gt.직원ID, '', _mwTag_(row));
    });
    return { success: true, 요청: made, 건너뜀: skipped };
  } finally { lock.releaseLock(); }
}
// 요청 한 건을 바꾸는 공통 — 권한 확인 + 잠금
function _mwChange_(요청ID, from, patch, 동작) {
  _requireStaff_();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _mwById_(요청ID); if (!r) return { success: false, message: '요청을 찾을 수 없습니다.' };
    var gt = _maGate_(r['회원ID']); if (gt.error) return { success: false, message: gt.error };
    if (from.indexOf(String(r['상태'])) < 0) return { success: false, message: '지금 상태(' + r['상태'] + ')에서는 할 수 없습니다. 목록을 새로 불러와 주세요.' };
    _updateRow_(_mwSheet_(), r._row, patch);
    _maLogAdd_(gt.id, 동작, gt.직원ID, '', _mwTag_(r));
    return { success: true };
  } finally { lock.releaseLock(); }
}
function cancelMemberWrite(요청ID) { return _mwChange_(요청ID, ['요청', '작성중', '보냄'], { 상태: '취소', 취소일시: _nowStr_() }, '작성요청취소'); }
function returnMemberWrite(요청ID) { return _mwChange_(요청ID, ['보냄'], { 상태: '작성중', 보낸일시: '' }, '작성돌려보냄'); }

// 문서 작성 화면용 — 그 회원·달(연 단위 종류는 그 해)의 요청. 회원이 쓴 글은 '보냄'·'반영'일 때만 돌려준다.
//   연 단위 종류는 그 해 요청이 없으면 앞 해에 요청해 '보냄'으로 와 있는 것도 본다(12월에 요청하고 1월 날짜로 쓰는 경우)
function getMemberWrite(회원ID, 연도, 월, code) {
  _requireStaff_(); _requireMemberAccess_(회원ID); code = _mwCode_(code);
  var y = Number(연도) || new Date().getFullYear(), m = code === '월별기록' ? (Number(String(월 == null ? '' : 월).replace(/\D/g, '')) || 0) : 0, id = String(회원ID).trim(), rows = _mwRows_();
  var r = _mwFind_(rows, id, y, m, code);
  if (!r && code !== '월별기록') r = _mwFind_(rows, id, y - 1, 0, code, '보냄');
  if (!r) return { 요청: null };
  var st = String(r['상태']), out = { 요청ID: String(r['요청ID']), 종류: code, 연도: Number(r['연도']), 상태: st, 보낸일시: _mwStr_(r['보낸일시']), 저장일시: _mwStr_(r['저장일시']) };
  if (st === '보냄' || st === '반영') {
    try { var fm = JSON.parse(r['양식JSON'] || '{}'); out.답변 = JSON.parse(r['답변JSON'] || '{}'); out.목표 = fm.목표 || []; out.목표눈금 = fm.목표눈금 || ''; } catch (e) { out.답변 = {}; out.목표 = []; out.목표눈금 = ''; }
  }
  return { 요청: out };
}
// 회원이 보냈는데 아직 문서에 넣지 않은 것 — 목록 위 안내(내가 관리할 수 있는 회원만)
function getMemberWriteWaiting() {
  var g = _requireStaff_(), sent = _mwRows_().filter(function (r) { return String(r['상태']) === '보냄'; });
  if (!sent.length) return { 목록: [] };
  var mem = {}; _rows_(_memberSheet_()).forEach(function (m) { mem[String(m['회원ID']).trim()] = m; });
  var me = g.employee ? String(g.employee.직원ID || '') : '';
  var list = sent.map(function (r) {
    var mb = mem[String(r['회원ID']).trim()]; if (!mb) return null;
    var owner = safe_(function () { return _getEmployeeById_(mb['담당자']); }); if (owner && owner._error) owner = null;
    if (!_mdocCanEdit_(g, mb, _mdocTeamOf_(mb, owner))) return null;
    return { 요청ID: String(r['요청ID']), 종류: _mwRowCode_(r), 회원ID: String(r['회원ID']).trim(), 이름: String(mb['이름'] || ''), 연도: Number(r['연도']), 월: Number(r['월']), 보낸일시: _mwStr_(r['보낸일시']), 내담당: !!me && String(mb['담당자']) === me };
  }).filter(Boolean);
  return { 목록: list };
}
// ── 회원이 [직원에게 보내기]를 누르면 담당 직원에게 알린다(2026-12-18): 슬랙 DM(꺼져 있으면 메일) + 내 대시보드 카드(index.html). 30_approval.js _nqRun_ 끝에서 1분마다 부른다.
//   회원 앱(다른 프로젝트)이 이 시트에 동시에 쓰므로 큰 JSON 칸은 읽지 않고 필요한 칸만 읽으며, 알림일시 한 칸만 쓴다. 알림에는 답변 내용을 넣지 않는다.
function _mwNotifyRun_() {
  var sh = _mwSheet_(), n = sh.getLastRow() - 1; if (n < 1) return;
  var hm = _headerMap_(sh), col = {};
  ['요청ID', '회원ID', '상태', '요청직원ID', '보낸일시', '알림일시', '문서종류', '연도', '월'].forEach(function (k) { col[k] = hm[k] == null ? null : sh.getRange(2, hm[k] + 1, n, 1).getValues(); });
  if (!col['상태'] || !col['보낸일시'] || !col['알림일시']) return;
  var T = function (v) { return v instanceof Date ? v.getTime() : (v ? new Date(String(v).replace(' ', 'T') + '+09:00').getTime() : 0); };
  var now = Date.now(), hits = [], mem = {}, groups = {}, order = [];
  for (var i = 0; i < n; i++) {
    var sent = T(col['보낸일시'][i][0]);
    if (String(col['상태'][i][0]) !== '보냄' || !sent) continue;
    var seen = T(col['알림일시'][i][0]); if (seen && seen >= sent) continue;
    hits.push({ row: i + 2, old: now - sent > 86400000, i: i });          // 하루 넘은 것(첫 배포 때 쌓인 것)은 알리지 않고 표시만
  }
  if (!hits.length) return;
  _rows_(_memberSheet_()).forEach(function (m) { mem[String(m['회원ID']).trim()] = m; });
  var ids = [], sentN = 0;
  hits.forEach(function (h) {
    var i = h.i, rid = String(col['요청ID'][i][0]); ids.push(rid);
    if (h.old) return;
    var mb = mem[String(col['회원ID'][i][0]).trim()] || {}, req = String(col['요청직원ID'] ? col['요청직원ID'][i][0] : '').trim();
    var to = String(mb['담당자'] || '').trim() || req, code = _mwCode_(col['문서종류'] ? col['문서종류'][i][0] : ''), y = col['연도'][i][0], m = col['월'][i][0];
    if (!to) return;
    if (!groups[to]) { groups[to] = { lines: [], req: req }; order.push(to); }
    groups[to].lines.push(String(mb['이름'] || '회원') + ' · ' + (code === '월별기록' ? m + '월 월별기록' : y + '년 ' + code));
  });
  order.forEach(function (to) {
    var g = groups[to], text = g.lines.join('\n') + '\n앱에서 확인하고 작성 칸에 넣어 주세요.';
    var ok;
    if (!_slackOn_()) {          // 슬랙이 꺼진 기관은 메일 — 개인정보라 회원 이름·글 내용은 넣지 않고 '새 글이 있다'와 앱 주소만(_mailTo_ 가 주소를 붙인다)
      var mail = '회원이 보낸 새 글이 ' + g.lines.length + '건 있습니다. 앱에서 확인하고 작성 칸에 넣어 주세요.', sub = '[회원이 보낸 글] 새 글이 있습니다';
      ok = _mailTo_(to, sub, mail);
      if (!ok && g.req && g.req !== to) ok = _mailTo_(g.req, sub, mail);
    } else {
    ok = _botDm_(to, '회원이 보낸 글', text, _webAppUrl_(), '일지 열기');
    if (!ok && g.req && g.req !== to) ok = _botDm_(g.req, '회원이 보낸 글', text, _webAppUrl_(), '일지 열기');          // 담당자에게 못 보내면 요청한 직원에게 한 번
    }          // 담당자에게 못 보내면 요청한 직원에게 한 번
    if (ok) sentN++;
  });
  hits.forEach(function (h) { _updateRow_(sh, h.row, { 알림일시: _nowStr_() }); });          // 보냈든 못 보냈든 다시 보내지 않는다(그 칸만 쓴다)
  Logger.log('회원글 알림: 대상 ' + hits.length + '건, 받는 직원 ' + order.length + '명 중 ' + sentN + '명 보냄, 요청ID ' + ids.join(','));
}

// saveISP 가 문서를 제출한 뒤 부른다 — 직원이 그 회원 글을 넣어 제출했을 때만(회원·종류가 맞아야 하고, 월별기록은 달도 맞아야 함)
function _mwMarkApplied_(요청ID, 회원ID, 일지ID, 월, code, 문서연도) {
  code = code || '월별기록';
  var r = _mwById_(요청ID);
  if (!r || String(r['회원ID']).trim() !== String(회원ID).trim() || String(r['상태']) !== '보냄' || _mwRowCode_(r) !== code) return false;
  if (code === '월별기록' && Number(r['월']) !== Number(월)) return false;
  if (code !== '월별기록' && 문서연도) { var ry = Number(r['연도']) || 0; if (ry && 문서연도 !== ry && 문서연도 !== ry + 1) return false; }          // 연 단위: 요청한 해 또는 다음 해(12월 요청·1월 문서) 문서에만 반영
  _updateRow_(_mwSheet_(), r._row, { 상태: '반영', 반영일시: _nowStr_(), 반영일지ID: 일지ID });
  return true;
}

// ── 회원 목표 점수 붙이기(2026-12-18, 사용자 확정: 회원이 먼저 달성도를 매기고 직원과 함께 합의 → 서명으로 확정) ──
//   문서의 목표 줄(월별기록·연말평가 = 목표세트, 중간평가 = 목표재수립)에 회원달성도(0~10)·회원달성률(%)·합의이유를 둔다 — 새 시트 칸 없이 기존 JSON 안에만.
//   회원 점수는 화면이 보낸 값을 믿지 않는다: 먼저 모두 지우고, ① 이미 저장된 그 문서의 같은 목표 줄(목표행ID) ② 이 문서에 넣은 회원 요청(보냄·반영)의 답에서 서버가 다시 붙인다.
//   합의이유는 회원 점수가 있는 줄에만, 한 줄 200자까지.
function _mwGoalArr_(code, data) { return code === '중간평가' ? data.목표재수립 : ((code === '월별기록' || code === '연말평가') ? data.목표세트 : null); }
function _mwAttach_(code, data, exRow) {
  var arr = _mwGoalArr_(code, data); if (!Array.isArray(arr) || !arr.length) return;
  var T = function (v) { return String(v == null ? '' : v).trim(); }, trust = {}, answers = [], pct = false;
  if (exRow) {
    var old = []; try { old = code === '중간평가' ? (JSON.parse(exRow['목표평가JSON'] || '{}').evals || []) : JSON.parse(exRow['목표세트JSON'] || '[]'); } catch (e) { old = []; }
    old.forEach(function (g) { var id = g && T(g.목표행ID); if (id && (T(g.회원달성도) || T(g.회원달성률))) trust[id] = { 회원달성도: T(g.회원달성도), 회원달성률: T(g.회원달성률) }; });
  }
  var req = data.회원작성ID ? _mwById_(data.회원작성ID) : null;
  if (req && String(req['회원ID']).trim() === T(data.회원ID) && _mwRowCode_(req) === code && ['보냄', '반영'].indexOf(String(req['상태'])) >= 0
      && (String(req['상태']) === '보냄' || (data.일지ID && String(req['반영일지ID']) === T(data.일지ID)))
      && (code === '월별기록' ? Number(req['월']) === Number(data.기록월) : (function (y, ry) { return !y || !ry || y === ry || y === ry + 1; })(_mwYearOfRow_(code, data), Number(req['연도']) || 0))) {
    try { var fm = JSON.parse(req['양식JSON'] || '{}'), an = JSON.parse(req['답변JSON'] || '{}'); pct = fm.목표눈금 === '%'; answers = Array.isArray(an.목표) ? an.목표 : []; } catch (e) { answers = []; }
  }
  var hit = arr.map(function () { return null; }), used = {};
  arr.forEach(function (g, i) {          // 화면이 보낸 값은 버린다
    if (!g || typeof g !== 'object') return;
    g._why = T(g.합의이유); delete g.회원달성도; delete g.회원달성률; delete g.합의이유;
  });
  var pick = function (i, byText) {
    var g = arr[i]; if (!g || typeof g !== 'object') return;
    for (var j = 0; j < answers.length; j++) {
      var a = answers[j] || {};
      if (used[j] || (byText ? !(T(g.목표) && T(a.목표) === T(g.목표)) : !(T(g.목표행ID) && T(a.목표행ID) === T(g.목표행ID)))) continue;
      used[j] = 1; hit[i] = a; return;
    }
  };
  arr.forEach(function (g, i) { pick(i, false); });
  if (code === '월별기록') arr.forEach(function (g, i) { if (!hit[i]) pick(i, true); });          // 월별기록만 같은 글로도 짝을 찾는다(직원 화면 _mwApply 와 같음)
  arr.forEach(function (g, i) {
    if (!g || typeof g !== 'object') return;
    var t = T(g.목표행ID) && trust[T(g.목표행ID)] ? { 회원달성도: trust[T(g.목표행ID)].회원달성도, 회원달성률: trust[T(g.목표행ID)].회원달성률 } : null, a = hit[i];
    if (a) {
      var r = pct ? T(a.달성률) : T(a.달성도);
      if (pct ? /^(0|[1-9]0|100)$/.test(r) : /^([0-9]|10)$/.test(r)) t = pct ? { 회원달성도: String(Number(r) / 10), 회원달성률: r } : { 회원달성도: r, 회원달성률: '' };
    }
    if (t) {
      if (t.회원달성도) g.회원달성도 = t.회원달성도;
      if (t.회원달성률) g.회원달성률 = t.회원달성률;
      if (g._why) g.합의이유 = g._why.replace(/\s+/g, ' ').slice(0, 200);
    }
    delete g._why;
  });
}

// ── 직원이 문서를 지우면 회원 앱의 작성 요청도 함께 취소한다(2026-11-27, 사용자 요청: 지운 시험 일지가 회원 폰과 직원 화면 안내에 남음) ──
function _mwCancel_(r, 사유) { _updateRow_(_mwSheet_(), r._row, { 상태: '취소', 취소일시: _nowStr_() }); _maLogAdd_(String(r['회원ID']).trim(), '작성요청취소', '', '', 사유); }
// 문서의 연도 — 날짜 칸의 해, 없으면 평가연도
function _mwYearOfRow_(code, row) {
  var T = ISP_TYPES[code] || {}, d = String(_ymd_(row[T.dateKey]) || '');
  return Number(d.slice(0, 4)) || Number(row['평가연도']) || 0;
}
// 제출된 문서를 지웠을 때 — 그 회원·그 달(연 단위 종류는 그 해)의 진행 중 요청(요청·작성중·보냄)과, 지운 문서로 '반영'된 요청. 돌려주는 값: 취소한 수
function _mwOnDocDelete_(row, 일지ID, code) {
  code = code || '월별기록';
  var 회원ID = String(row['회원ID'] || '').trim(), n = 0; if (!회원ID) return 0;
  var x = code === '월별기록' ? _mrYmOfRow_(row) : { y: _mwYearOfRow_(code, row), m: 1 }; if (!x.m || (code !== '월별기록' && !x.y)) return 0;
  _mwRows_().forEach(function (r) {
    if (String(r['회원ID']).trim() !== 회원ID || _mwRowCode_(r) !== code) return;
    var st = String(r['상태']), same = String(r['반영일지ID']) === String(일지ID);
    var where = code === '월별기록' ? (Number(r['월']) === x.m && (!x.y || Number(r['연도']) === x.y)) : Number(r['연도']) === x.y;
    if ((where && ['요청', '작성중', '보냄'].indexOf(st) >= 0) || (st === '반영' && same)) { _mwCancel_(r, code + ' 삭제'); n++; }
  });
  return n;
}
// 임시저장을 지웠을 때 — 회원 글을 넣었던 임시저장이면 그 요청을, 아니면 회원이 이미 보낸(보냄) 요청 가운데 그 달(그 해) 제출 문서가 없는 것을 취소한다.
//   회원이 아직 쓰는 중인 요청은 건드리지 않는다(자동 저장으로 생긴 임시저장을 지웠다고 회원이 쓰던 글이 사라지지 않게).
function _mwOnDraftDelete_(data, code) {
  data = data || {}; code = code || '월별기록';
  var 회원ID = String(data.회원ID || '').trim(), n = 0; if (!회원ID) return 0;
  var x, formal;
  if (code === '월별기록') { x = _mrYmOfData_(data); if (!x.m) return 0; formal = _mrFormalSame_(회원ID, x).length > 0; }
  else { x = { y: _mwYearOfRow_(code, data) || Number(data.평가연도) || 0 }; formal = x.y ? _mwYearFormal_(code, 회원ID, x.y).length > 0 : false; }          // 날짜가 아직 없으면 이 화면에 넣은 요청만 취소
  _mwRows_().forEach(function (r) {
    if (String(r['회원ID']).trim() !== 회원ID || String(r['상태']) === '취소' || _mwRowCode_(r) !== code) return;
    var mine = data.회원작성ID && String(r['요청ID']) === String(data.회원작성ID);
    var sent = !formal && x.y && String(r['상태']) === '보냄' && Number(r['연도']) === x.y && (code !== '월별기록' || Number(r['월']) === x.m);
    if ((mine && String(r['상태']) !== '반영') || sent) { _mwCancel_(r, code + ' 임시저장 삭제'); n++; }
  });
  return n;
}

