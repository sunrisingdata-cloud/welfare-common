// ============================================================================
// 조직설정 기반 결재선 (2026-11-30, 사용자 결정 — 인사·회계 조직 설정의 팀장·결재선을 따른다)
//   · 인사·회계 `48_org.js` 의 `_orgApprovers_` 와 같은 규칙(세 번째 사본: 인사·회계 / 결재 봇 line.js / 여기) — 바꿀 땐 셋 다.
//   · 결재단계 값: 'L:1,3'(1 = 팀장, 2부터 = 결재선 순서) / '없음' / '직접'. 칸이 비어 있으면 예전 결재상한 방식 그대로.
//   · 단계 번호는 '자리' 기준이다 — 인사·회계에서 결재선 순서·인원을 바꾸면 같은 값이 다른 사람을 가리킨다. 바꾼 뒤 설정을 다시 확인할 것.
//   · 조직설정이 비어 있으면 결재자를 알 수 없으므로 상신을 막는다(결재 없이 완료되는 것 방지).
// ============================================================================

// 결재단계 칸에 쓸 수 있는 값
function _srStageValid_(v) { return /^L:\d+(,\d+)*$/.test(String(v)) || /^까지:.+$/.test(String(v)) || v === '없음' || v === '직접'; }
// 일지정의·프로그램 한 줄의 결재 설정 — 결재단계가 있으면 그것, 없으면 예전 값(cap)
function _capStage_(row, cap) {
  cap = _srCapName_(cap);
  var s = row ? String(row['결재단계'] == null ? '' : row['결재단계']).trim() : '';
  var org = null; try { org = _srOrg_(); } catch (e) {}
  if (org && org.rankOn) {          // 직급 방식 — 옛 값(L:·직접·팀장…)은 기본 범위로 읽는다
    if (s === '없음' || (!s && cap === '없음')) return '없음';
    if (/^까지:.+$/.test(s)) return s;
    var first = ['초기면담', '재사정', '취업장방문', '전체회의록'].indexOf(String(row && row['일지종류코드'] || '')) >= 0;
    return '까지:' + (first ? org.ranks[0] : org.start);
  }
  return _srStageValid_(s) && !/^까지:/.test(s) ? s : cap;
}

// 직급 방식 기관은 '직접 지정'(문서마다 결재자 고르기)을 쓰지 않으므로 화면에는 빈 값으로 보낸다
function _srRankCapHide_(cap) {
  if (cap !== '직접') return cap;
  try { return _srOrg_().rankOn ? '' : cap; } catch (e) { return cap; }
}

// 조직설정이 아예 없을 때(직급 방식도 '결재' 줄도 아님) — 직급 이름으로 짐작하지 않고 상신은 막고 열람은 가장 좁게(2026-12-23, E-3)
var _SR_NO_ORG_MSG_ = '설정 › 조직설정을 먼저 채워 주세요.';
var _SR_LINE_BOXES_ = ['팀장', '국장', '원장'];          // 옛 '결재' 줄 방식의 결재란 칸·직접 지정 칸
// 코드 기본값 토큰 '시작'(결재 시작 직급)·'최상'(맨 위 직급) → 실제 값. 그 밖의 값은 그대로.
function _srCapName_(v) {
  if (v !== '시작' && v !== '최상') return v;
  var org = null; try { org = _srOrg_(); } catch (e) {}
  if (org && org.rankOn) return v === '시작' ? org.start : org.ranks[0];
  return v === '시작' ? _SR_LINE_BOXES_[0] : _SR_LINE_BOXES_[2];
}
// 직급 방식 빈 양식의 결재란 칸 이름 — '까지:X' 면 시작 직급부터 X 까지(낮은 직급부터), 그 밖에는 칸 없음
function _srRankBoxes_(org, stage) {
  var s = _srRankIdx_(org, org.start), m = /^까지:(.+)$/.exec(String(stage)), x = m ? _srRankIdx_(org, m[1]) : -1, out = [];
  if (s < 0 || x < 0) return out;
  for (var i = s; i >= Math.min(x, s); i--) out.push(org.ranks[i]);
  return out;
}

function _srText_(v) { return String(v == null ? '' : v).trim(); }
function _srKey_(v) { return _srText_(v).replace(/\s+/g, ''); }

// 인사·회계 조직설정 시트 → { configured, leaders:{팀:직원ID}, line:[직원ID] }. 10분 기억.
function _srOrg_() {
  var key = 'srorg_v3:' + _erpSsId_();
  try { var hit = CacheService.getScriptCache().get(key); if (hit) return JSON.parse(hit); } catch (e) {}
  var sh = SpreadsheetApp.openById(_erpSsId_()).getSheetByName('조직설정');
  var rows = sh && sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues() : [];
  var org = _srOrgParse_(rows);
  try { CacheService.getScriptCache().put(key, JSON.stringify(org), 600); } catch (e) {}
  return org;
}
function _srOrgCacheClear_() { try { CacheService.getScriptCache().remove('srorg_v3:' + _erpSsId_()); } catch (e) {} }
function _srOrgParse_(rows) {
  var org = { leaders: {}, line: [], ranks: [], start: '', viewAll: '' };
  rows.forEach(function (r) {
    var kind = _srText_(r[0]);
    if (kind === '팀' && _srText_(r[2])) org.leaders[_srKey_(r[1])] = _srText_(r[2]);
    else if (kind === '결재' && _srText_(r[2])) org.line.push(_srText_(r[2]));
    else if (kind === '직급' && _srText_(r[1])) org.ranks.push(_srText_(r[1]));
    else if (kind === '체계' && _srText_(r[1]) === '결재시작') org.start = _srText_(r[2]);
    else if (kind === '체계' && _srText_(r[1]) === '전체열람') org.viewAll = _srText_(r[2]);          // 파싱만 — 열람 권한에는 아직 쓰지 않음
    else if (kind === '체계' && _srText_(r[1]) === '권한체계' && _srText_(r[2]) === '2') org.switched = true;          // 인사·회계의 새 권한 체계 전환 표시
  });
  org.configured = !!(Object.keys(org.leaders).length && org.line.length);
  org.rankOn = !!org.start;
  return org;
}

// 'L:1,3' → [1,3]
function _srLevels_(stage) { return String(stage).slice(2).split(',').map(Number).filter(function (n) { return n >= 1; }); }

// 결재자 직원ID(순서대로) — 고른 단계 중 작성자 위에 있는 사람, 한 명도 없으면 바로 윗사람 한 명. valid = 재직 직원ID 모음.
function _srApprovers_(org, authorId, team, levels, valid) {
  var chain = [org.leaders[_srKey_(team)] || ''].concat(org.line);
  var at = org.line.indexOf(authorId), start = at >= 0 ? at + 2 : (chain[0] === authorId ? 1 : 0), cand = [];
  chain.forEach(function (id, i) { if (i >= start && id && id !== authorId && (!valid || valid[id])) cand.push({ id: id, step: i + 1 }); });
  var picked = cand.filter(function (c) { return levels.indexOf(c.step) !== -1; });
  return (picked.length ? picked : cand.slice(0, 1)).map(function (c) { return c.id; }).filter(function (id, i, a) { return a.indexOf(id) === i; });
}

// 결재선 조립(조직설정 방식). approvalBuild_ 와 같은 모양을 돌려준다.
function approvalBuildOrg_(authorEmpId, stage) {
  var author = _getEmployeeById_(authorEmpId);
  if (!author) throw new Error('작성자 직원을 찾을 수 없습니다: ' + authorEmpId);
  var org = _srOrg_();
  if (!org.configured) throw new Error(_SR_NO_ORG_MSG_);
  var emps = _getEmployees_(), byId = {}, valid = {};
  emps.forEach(function (e) { byId[e.직원ID] = e; valid[e.직원ID] = true; });
  var line = [{ step: 0, 직급코드: author.직급코드 || '', empId: author.직원ID, name: author.이름, act: '작성', at: _nowStr_(), opinion: '' }];
  var ids = _srApprovers_(org, author.직원ID, author.팀, _srLevels_(stage), valid);
  var boxes = _srBoxKeys_(ids.map(function (id) { return byId[id].직급코드; }));          // PDF 결재란 칸(팀장·국장·원장)에 차례로 배정
  ids.forEach(function (id, i) {
    var emp = byId[id];
    var entry = { step: line.length, 직급코드: boxes[i], empId: emp.직원ID, name: emp.이름, act: '대기', at: '', opinion: '' };
    var 최종 = _resolveDelegate_(emp.직원ID, author.직원ID);          // 대결(위임) — 기존 결재선과 같은 규칙
    if (최종 && 최종.empId && 최종.empId !== String(emp.직원ID)) {
      entry.원결재자ID = String(emp.직원ID); entry.원결재자명 = emp.이름;
      entry.empId = 최종.empId; entry.name = (최종.name || 최종.empId) + ' (대결)';
    }
    line.push(entry);
  });
  return { state: line.length > 1 ? '상신' : '완료', cap: stage, line: line, cursor: line.length > 1 ? 1 : line.length, updatedAt: _nowStr_() };
}

// ── 직급 방식 결재선 (2026-12-19) — 인사·회계 48_org.js 의 _orgRank*_ 와 같은 규칙(전역 대신 org 를 받는 순수 함수). 바꿀 땐 같이.
//   cap = '까지:직급'(시작 직급부터 그 직급까지 거친다). author = {id, team, position}, emp = {직원ID: {id, name, team, position, active}}
function _srRankIdx_(org, name) {
  var k = _srKey_(name);
  for (var i = 0; i < org.ranks.length; i++) if (_srKey_(org.ranks[i]) === k) return i;
  return -1;
}
function _srRankEmp_(emps) {
  var out = {};
  emps.forEach(function (e) { out[e.직원ID] = { id: e.직원ID, name: e.이름, team: e.팀 || '', position: e.직급 || '', active: true }; });          // 퇴사자는 _getEmployees_ 에서 이미 빠진다
  return out;
}
// 한 직급 단계의 사람 → null(건너뜀) | { rank, id, cands: [] }(정해짐) | { rank, id: '', cands: [{id, name, team}] }(직원이 고름)
function _srRankStep_(org, author, emp, rank, isStart) {
  var me = String(author.id), key = _srKey_(rank), team = _srKey_(author.team);
  if (isStart) {
    var lead = org.leaders[team] || '';
    if (lead === me) return null;          // 팀장 본인이면 이 단계는 건너뜀
    var low = org.ranks.length - 1, at = function (p) { var i = _srRankIdx_(org, p); return i < 0 ? low : i; };
    if (lead && emp[lead] && emp[lead].active && at(emp[lead].position) < at(author.position)) return { rank: rank, id: lead, cands: [] };          // 지정 팀장도 작성자보다 높은 직급일 때만
  }
  var pool = Object.keys(emp).map(function (id) { return emp[id]; }).filter(function (e) { return e.active && e.id !== me && _srKey_(e.position) === key; });
  var mine = team ? pool.filter(function (e) { return _srKey_(e.team) === team; }) : [];
  // 시작 단계는 같은 팀에서만 — 다른 팀 팀장을 골라 결재받는 길을 막는다
  var c = (mine.length || isStart ? mine : pool).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ko'); });
  if (!c.length) return null;
  if (c.length === 1) return { rank: rank, id: c[0].id, cands: [] };
  return { rank: rank, id: '', cands: c.map(function (e) { return { id: e.id, name: e.name, team: e.team }; }) };
}
// 거칠 직급 단계(낮은 직급부터). cap 이 틀렸거나 직급이 목록에 없으면 error — 조용히 기본값으로 가지 않고 막는다.
function _srRankPlan_(org, author, cap, emp) {
  var n = org.ranks.length, s = _srRankIdx_(org, org.start);
  if (s < 0) return { steps: [], error: '결재 시작 직급이 직급 목록에 없습니다. 설정 › 조직 설정을 확인해 주세요.' };
  var want = /^까지:(.+)$/.exec(String(cap || '')), x = want ? _srRankIdx_(org, want[1]) : -1;
  if (x < 0) return { steps: [], error: "일지 결재 범위의 직급 '" + (want ? want[1] : String(cap || '')) + "' 이(가) 조직설정 직급 목록에 없습니다. 설정 › 일지 결재선에서 다시 골라 주세요." };
  var a = _srRankIdx_(org, author.position); if (a < 0) a = n - 1;          // 목록에 없는 직급은 가장 낮은 직급
  var higher = []; for (var i = n - 1; i >= 0; i--) if (i < a) higher.push(i);          // 작성자보다 높은 직급, 낮은 쪽부터
  var fromStart = higher.filter(function (i) { return i <= s; });
  var scope = x > s ? higher.filter(function (i) { return i === s; }) : fromStart.filter(function (i) { return i >= x; });
  var mk = function (i) { return _srRankStep_(org, author, emp, org.ranks[i], i === s); };
  var steps = scope.map(mk).filter(Boolean);
  if (!steps.length) { for (var k = 0; k < fromStart.length && !steps.length; k++) { var st = mk(fromStart[k]); if (st) steps = [st]; } }          // 고른 단계에 사람이 없으면 바로 윗 직급 한 곳
  return { steps: steps, error: '' };
}
// → { ids, need: [{rank, candidates}], used: {직급: 직원ID}, rankOf: {직원ID: 직급}, error }. picks 는 화면 값이라 후보 안인지 여기서 다시 확인한다.
function _srRankLine_(org, author, cap, emp, picks) {
  var plan = _srRankPlan_(org, author, cap, emp), out = { ids: [], need: [], used: {}, rankOf: {}, error: plan.error };
  if (plan.error) return out;
  picks = picks && typeof picks === 'object' && !Array.isArray(picks) ? picks : {};
  plan.steps.forEach(function (st) {
    var id = st.id;
    if (!id) {
      out.need.push({ rank: st.rank, candidates: st.cands });
      var p = Object.prototype.hasOwnProperty.call(picks, st.rank) && picks[st.rank] != null ? String(picks[st.rank]) : '';
      if (!p) { out.error = out.error || "'" + st.rank + "' 직급의 결재자를 골라 주세요."; return; }
      if (!st.cands.some(function (c) { return c.id === p; })) { out.error = out.error || "'" + st.rank + "' 직급에서 고른 결재자가 후보에 없습니다. 다시 골라 주세요."; return; }
      id = p; out.used[st.rank] = p;
    }
    if (out.ids.indexOf(id) === -1) { out.ids.push(id); out.rankOf[id] = st.rank; }
  });
  return out;
}
// 위에 결재할 직급이 아예 없는 사람(맨 위 직급) — 본인 전결
function _srRankIsTop_(org, author) { return _srRankIdx_(org, author.position) === 0; }

// 결재선 조립(직급 방식). approvalBuild_ 와 같은 모양 + picks(검증된 고른 값)
function approvalBuildRank_(authorEmpId, cap, picks) {
  var a = _getEmployeeById_(authorEmpId);
  if (!a) throw new Error('작성자 직원을 찾을 수 없습니다: ' + authorEmpId);
  var org = _srOrg_(), author = { id: a.직원ID, team: a.팀 || '', position: a.직급 || '' };
  var emps = _getEmployees_(), byId = {};
  emps.forEach(function (e) { byId[e.직원ID] = e; });
  var ln = _srRankLine_(org, author, cap, _srRankEmp_(emps), picks);
  if (ln.error) throw new Error(ln.error);
  if (!ln.ids.length && !_srRankIsTop_(org, author)) throw new Error('결재자를 찾을 수 없습니다. 조직설정의 직급과 직원 정보(직급)를 확인해 주세요.');          // 결재 없이 완료되는 길 막기
  var line = [{ step: 0, 직급코드: a.직급코드 || '', empId: a.직원ID, name: a.이름, act: '작성', at: _nowStr_(), opinion: '' }];
  var boxes = _srBoxKeys_(ln.ids.map(function () { return ''; }));          // 결재란 칸은 왼쪽부터 차례로
  ln.ids.forEach(function (id, i) {
    var emp = byId[id];
    var entry = { step: line.length, 직급코드: boxes[i], 직급명: ln.rankOf[id], empId: emp.직원ID, name: emp.이름, act: '대기', at: '', opinion: '' };
    var 최종 = _resolveDelegate_(emp.직원ID, a.직원ID);          // 대결(위임) — 기존 결재선과 같은 규칙
    if (최종 && 최종.empId && 최종.empId !== String(emp.직원ID)) {
      entry.원결재자ID = String(emp.직원ID); entry.원결재자명 = emp.이름;
      entry.empId = 최종.empId; entry.name = (최종.name || 최종.empId) + ' (대결)';
    }
    line.push(entry);
  });
  return { state: line.length > 1 ? '상신' : '완료', cap: cap, line: line, cursor: line.length > 1 ? 1 : line.length, updatedAt: _nowStr_(), picks: ln.used };
}

// 저장 전 검사 — 통과면 null, 아니면 {success:false, message, needPick}. 상신은 행을 쓴 뒤 safe_ 로 불려 오류가 삼켜지므로 행을 쓰기 전에 반드시 부른다.
function approvalPrecheck_(authorEmpId, cap, picks) {
  if (!cap || cap === '없음') return null;
  var org; try { org = _srOrg_(); } catch (e) { return { success: false, message: '조직설정을 읽지 못해 결재를 올릴 수 없습니다. 잠시 뒤 다시 해 주세요.' }; }
  if (!org.rankOn) return org.configured ? null : { success: false, message: _SR_NO_ORG_MSG_ };
  var a = _getEmployeeById_(authorEmpId);
  if (!a) return { success: false, message: '작성자 직원을 찾을 수 없습니다: ' + authorEmpId };
  var author = { id: a.직원ID, team: a.팀 || '', position: a.직급 || '' };
  var ln = _srRankLine_(org, author, cap, _srRankEmp_(_getEmployees_()), picks);
  if (ln.error) return ln.need.length ? { success: false, message: ln.error, needPick: ln.need } : { success: false, message: ln.error };
  if (!ln.ids.length && !_srRankIsTop_(org, author)) return { success: false, message: '결재자를 찾을 수 없습니다. 조직설정의 직급과 직원 정보(직급)를 확인해 주세요.' };
  return null;
}

// PDF 결재란은 칸이 팀장·국장·원장 세 개(왼쪽부터)다 — 결재자마다 어느 칸에 넣을지. 그 사람의 직급이 이 셋 중 하나면 그 칸,
//   아니거나 이미 지나친 칸이면 다음 빈 칸. 세 칸을 넘으면 '' (결재는 하지만 결재란에는 안 나온다). shortcut: 결재란 양식이 3칸 고정이라, 양식을 칸 수 가변으로 만들 때 없앤다.
function _srBoxKeys_(codes) {
  var order = _SR_LINE_BOXES_, last = -1;
  return codes.map(function (c) {
    var at = order.indexOf(c), idx = at > last ? at : last + 1;
    if (idx > 2) return '';
    last = idx; return order[idx];
  });
}

// 옛 결재상한(팀장·국장·원장) → 같은 결과를 내는 단계 값. 매길 수 없으면 ''.
//   팀장 = 팀장까지, 국장·원장 = 결재선에서 그 직급(J열 직급코드)인 사람 자리까지.
function _srCapToStage_(org, emps, cap) {
  if (cap === '팀장') return 'L:1';
  var idx = -1;
  org.line.forEach(function (id, i) { var e = emps.filter(function (x) { return x.직원ID === id; })[0]; if (e && e.직급코드 === cap) idx = i; });
  if (idx < 0) return '';
  var l = []; for (var n = 1; n <= idx + 2; n++) l.push(n);
  return 'L:' + l.join(',');
}

// 편집기 확인용(읽기 전용, 이름은 찍지 않음) — 옛 방식과 조직설정 방식의 결재선이 다른 (작성자 직원ID × 상한)만 보여 준다.
function 점검_결재선비교() {
  _requireSuperAdmin_();
  var org = _srOrg_(), emps = _getEmployees_(), out = [], same = 0;
  if (!org.configured) { var m0 = '조직설정(팀장·결재선)이 아직 저장되지 않았습니다.'; Logger.log(m0); return m0; }
  var ids = function (j) { return j.line.slice(1).map(function (l) { return l.원결재자ID || l.empId; }).join('>') || '(결재 없음)'; };
  emps.forEach(function (e) {
    ['팀장', '국장', '원장'].forEach(function (cap) {
      var stage = _srCapToStage_(org, emps, cap);
      if (!stage) { out.push(e.직원ID + ' · ' + cap + ' — 결재선에 ' + cap + ' 직급인 사람이 없어 단계를 정할 수 없음'); return; }
      var a = safe_(function () { return approvalBuild_(e.직원ID, cap); }), b = safe_(function () { return approvalBuildOrg_(e.직원ID, stage); });
      if (a._error || b._error) { out.push(e.직원ID + ' · ' + cap + ' — 오류 ' + (a._error || b._error)); return; }
      if (ids(a) === ids(b)) same++; else out.push(e.직원ID + ' · ' + cap + ' — 지금 ' + ids(a) + ' / 조직설정 ' + ids(b));
    });
  });
  var m = '같음 ' + same + '건, 다름·확인 ' + out.length + '건' + (out.length ? '\n' + out.join('\n') : '');
  Logger.log(m); return m;
}

// ── 화면용: 드롭다운 선택지·지금 값·저장 ─────────────────────────────────────
//   선택지는 조직설정에서 만든다 — 단계 1 = 팀장, 2부터 = 결재선 순서(그 자리 사람의 직급 이름). 코드에 고정된 이름은 없다.
function _srStageLabels_(org, emps) {
  var n = Math.min(org.line.length + 1, 6), names = ['팀장'];
  org.line.forEach(function (id, i) { var e = emps.filter(function (x) { return x.직원ID === id; })[0]; names.push((e && e.직급) || ((i + 2) + '단계')); });
  names = names.slice(0, n);
  return names.map(function (t, i) { return names.indexOf(t) !== i || names.lastIndexOf(t) !== i ? t + '(' + (i + 1) + '단계)' : t; });
}
function getApprovalStageOptions() {
  _requireStaff_();
  var org = _srOrg_(), canEdit = true;          // 결재 순서는 전 직원이 바꿀 수 있다(2026-12-17 사용자 결정)
  if (org.rankOn) {          // 직급 방식 — 시작 직급부터 맨 위 직급까지 '○○까지'
    var s0 = _srRankIdx_(org, org.start), opts = [];
    if (s0 < 0) return { configured: false, options: [], canEdit: canEdit };
    for (var r = s0; r >= 0; r--) opts.push({ value: '까지:' + org.ranks[r], label: org.ranks[r] + '까지' });
    opts.push({ value: '없음', label: '없음 (제출하면 바로 완료)' });
    return { configured: true, options: opts, canEdit: canEdit };
  }
  if (!org.configured) return { configured: false, options: [], canEdit: canEdit };
  var names = _srStageLabels_(org, _getEmployees_()), n = names.length, subsets = [];
  for (var m = 1; m < (1 << n); m++) {
    var steps = []; for (var i = 0; i < n; i++) if (m & (1 << i)) steps.push(i + 1);
    subsets.push(steps);
  }
  subsets.sort(function (a, b) { return a.length - b.length || a[0] - b[0] || a[a.length - 1] - b[b.length - 1]; });
  var options = subsets.map(function (s) {
    var t = s.map(function (k) { return names[k - 1]; }).join(' → ');
    // 1단계만 고르면 작성자 위에 그 단계가 없을 때 바로 윗사람으로 올라가므로 '직속 상급자까지'가 실제 동작이다
    return { value: 'L:' + s.join(','), label: s.length === 1 ? (s[0] === 1 ? '직속 상급자까지 (' + t + ' 단계)' : t + '만') : t };
  });
  options.push({ value: '없음', label: '없음 (제출하면 바로 완료)' }, { value: '직접', label: '직접 지정 (일지마다 고름)' });
  return { configured: true, options: options, canEdit: canEdit };
}
// 지금 적용되는 값 — 결재단계가 있으면 그것, 없으면 예전 결재상한을 같은 결과의 단계로 바꾼 값
function _stageNow_(row, legacyCap) {
  var s = _capStage_(row, legacyCap === '없음' ? '없음' : '');
  if (s) return s;
  if (legacyCap === '없음' || legacyCap === '직접') return legacyCap;
  var org = _srOrg_();
  return org.configured ? _srCapToStage_(org, _getEmployees_(), legacyCap) : '';
}
// 결재단계를 저장할 때 옛 결재상한 칸에도 맞춰 두는 값(화면·PDF 결재란이 아직 이 칸을 읽는다) — 가장 높은 단계의 직급
function _srMirrorCap_(stage) {
  if (stage === '없음' || stage === '직접') return stage;
  if (/^까지:/.test(stage)) {
    var o = _srOrg_(), x = _srKey_(stage.slice(3));
    return x === _srKey_(o.ranks[0]) ? '원장' : x === _srKey_(o.start) ? '팀장' : '국장';
  }
  var top = _srLevels_(stage).pop();
  if (top <= 1) return '팀장';
  var org = _srOrg_(), e = _getEmployees_().filter(function (x) { return x.직원ID === org.line[top - 2]; })[0];
  return e && (e.직급코드 === '국장' || e.직급코드 === '원장') ? e.직급코드 : '원장';
}
// 저장 전 검사 — 오류 문구('' = 통과)
function _srStageCheck_(stage) {
  if (!_srStageValid_(stage)) return '결재 순서 값이 올바르지 않습니다.';
  var org = null; try { org = _srOrg_(); } catch (e) {}
  if (org && org.rankOn) {
    if (stage === '없음') return '';
    var m = /^까지:(.+)$/.exec(stage), x = m ? _srRankIdx_(org, m[1]) : -1, s = _srRankIdx_(org, org.start);
    return m && x >= 0 && s >= 0 && x <= s ? '' : '결재 범위는 시작 직급 이상의 직급 목록에서 골라 주세요.';
  }
  if (/^까지:/.test(stage)) return '직급 방식이 아닌 기관에서는 \'까지\' 결재 범위를 쓸 수 없습니다.';
  if (stage === '없음' || stage === '직접') return '';
  org = _srOrg_();
  if (!org.configured) return _SR_NO_ORG_MSG_;
  var max = org.line.length + 1;
  return _srLevels_(stage).some(function (k) { return k > max; }) ? '결재선에 없는 단계가 들어 있습니다. 인사·회계 조직 설정을 확인해 주세요.' : '';
}

// 전 직원 — 개별지원·ISP·단기상담 일지 한 종류의 결재 순서
function saveJournalApprovalStage(code, stage) {
  try { _requireStaff_(); } catch (e) { return { success: false, message: e.message }; }          // 전 직원(2026-12-17 사용자 결정)
  var bad = _srStageCheck_(String(stage)); if (bad) return { success: false, message: bad };
  var T = null;
  _journalCapGroups_().forEach(function (g) { if (g[1][code]) T = g[1][code]; });
  if (!T) return { success: false, message: '알 수 없는 일지 종류입니다: ' + code };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _sheet_('기초정보_SS_ID', '일지정의'); _addMissingCols_(sh, ['결재단계']);
    var hm = _headerMap_(sh), row = _rows_(sh).filter(function (x) { return x['일지종류코드'] === code; })[0];
    if (!row || hm['결재상한'] == null) return { success: false, message: '일지정의 시트에 ' + code + ' 행이 없습니다. 편집기에서 확인해 주세요.' };
    var beforeStage = String(row['결재단계'] || '') || String(row['결재상한'] || '');
    sh.getRange(row._row, hm['결재단계'] + 1).setValue(stage);
    sh.getRange(row._row, hm['결재상한'] + 1).setValue(_srMirrorCap_(stage));
    _JOURNALDEF_CACHE_ = null;
    _capLog_(code, T.명, '결재순서', beforeStage, stage);
    return { success: true, message: T.명 + ' 결재 순서를 바꿨습니다 (앞으로 제출하는 문서부터 적용)' };
  } finally { lock.releaseLock(); }
}

// 편집기 — 결재상한이 적혀 있는 프로그램·일지정의 줄의 결재단계를 같은 결과의 값으로 채운다. 미리보기 → 실행. 여러 번 실행해도 안전.
function _srFillStages_(apply) {
  var org = _srOrg_(), emps = _getEmployees_(), lines = [];
  if (!org.configured) return '조직설정이 저장되어 있지 않습니다.';
  [['프로그램', '프로그램코드'], ['일지정의', '일지종류코드']].forEach(function (t) {
    var sh = _sheet_('기초정보_SS_ID', t[0]);
    if (apply) _addMissingCols_(sh, ['결재단계']);
    var hm = _headerMap_(sh);
    _rows_(sh).forEach(function (r) {
      var cap = String(r['결재상한'] || '').trim(), has = String(r['결재단계'] || '').trim();
      if (!r[t[1]] || has || !cap) return;
      var stage = (cap === '없음' || cap === '직접') ? cap : _srCapToStage_(org, emps, cap);
      if (!stage) { lines.push(t[0] + ' ' + r[t[1]] + ': ' + cap + ' — 단계를 정할 수 없어 건너뜀'); return; }
      lines.push(t[0] + ' ' + r[t[1]] + ': ' + cap + ' → ' + stage);
      if (apply) sh.getRange(r._row, hm['결재단계'] + 1).setValue(stage);
    });
  });
  if (apply) _JOURNALDEF_CACHE_ = null;
  return lines.length ? lines.join('\n') : '채울 줄이 없습니다.';
}
function 미리보기_결재단계채우기() { _ownerOnly_(arguments[0]); var m = _srFillStages_(false); Logger.log(m); return m; }
function 실행_결재단계채우기() { _ownerOnly_(arguments[0]); var m = _srFillStages_(true); Logger.log(m); return m; }

// 편집기 확인용(읽기 전용, 저장·알림·PDF 없음, 이름은 찍지 않음) — 팀마다 그 팀 직원 한 명이 상신했다고 보고 결재자가 PDF 결재란 어느 칸에 들어가는지 보여 준다.
function 점검_결재란칸() {
  _requireSuperAdmin_();
  var emps = _getEmployees_(), seen = {}, out = [];
  var org = _srOrg_(), leads = {}; Object.keys(org.leaders).forEach(function (t) { leads[org.leaders[t]] = true; });
  emps.filter(function (e) { return !leads[e.직원ID] && org.line.indexOf(e.직원ID) < 0; }).concat(emps).forEach(function (e) {          // 팀장·결재선이 아닌 직원을 먼저(팀장 칸이 채워지는지 보려고)
    var t = e.팀 || '(무팀)'; if (seen[t]) return; seen[t] = true;
    ['L:1', 'L:1,2', 'L:1,2,3'].forEach(function (stage) {
      var j = safe_(function () { return approvalBuildOrg_(e.직원ID, stage); });
      if (j._error) { out.push(t + ' · ' + stage + ' — 오류 ' + j._error); return; }
      var cells = _approvalCells_(j, null), filled = Object.keys(cells).filter(function (k) { return k !== '담당'; });
      out.push(t + ' · 작성 ' + e.직원ID + ' · ' + stage + ' → ' + (j.line.slice(1).map(function (l) { return (l.empId) + '=' + (l.직급코드 || '칸없음'); }).join(', ') || '(결재 없음)'));
    });
  });
  var m = out.join('\n'); Logger.log(m); return m;
}

// "직접 지정" 후보 — PDF 결재란 칸(팀장·국장·원장)별로 고를 수 있는 사람. 팀장 칸 = 조직설정의 각 팀 팀장, 나머지 칸 = 결재선에 있는 사람(칸은 _srBoxKeys_ 와 같은 규칙).
//   '결재' 줄이 없으면 후보 없음. 결재선 사람이 세 칸을 넘으면 넘는 사람은 후보에 없다.
function _srCustomCands_() {
  var org = _srOrg_(), out = { 팀장: [], 국장: [], 원장: [] };
  if (!org.configured) return out;
  var emps = _getEmployees_(), byId = {};
  emps.forEach(function (e) { byId[e.직원ID] = e; });
  var add = function (slot, id) {
    var e = byId[id]; if (!e || !out[slot] || out[slot].some(function (c) { return c.직원ID === id; })) return;
    out[slot].push({ 직원ID: id, 이름: e.이름, 팀: e.팀 || '' });
  };
  Object.keys(org.leaders).forEach(function (t) { add('팀장', org.leaders[t]); });
  var keys = _srBoxKeys_(['팀장'].concat(org.line.map(function (id) { return byId[id] ? byId[id].직급코드 : ''; }))).slice(1);
  org.line.forEach(function (id, i) { if (keys[i]) add(keys[i], id); });
  return out;
}

// ── 열람 범위: 조직설정 기준 판정(순수 함수) ──────────────────────────────────
//   level: master(행정담당자) > dir(결재선에 있는 사람, 전체 범위) > lead(팀장, 맡은 팀 범위) > staff. teams = 맡은 팀(공백 뺀 이름).
function _srNewRole_(org, e) {
  var id = String(e.직원ID), teams = Object.keys(org.leaders).filter(function (t) { return org.leaders[t] === id; });
  return { level: e.행정담당자 ? 'master' : org.line.indexOf(id) >= 0 ? 'dir' : teams.length ? 'lead' : 'staff', teams: teams };
}

// 편집기 확인용(읽기 전용, 직원ID만) — 열람 범위를 조직설정 기준으로 바꿨을 때 지금(직급 이름 기준)과 달라지는 사람. 넓어짐은 반드시 하나씩 확인한 뒤에 다음 단계로.
function 점검_열람범위비교() {
  _requireSuperAdmin_();
  var org = _srOrg_(), emps = _getEmployees_(), out = [], rk = { staff: 0, lead: 1, dir: 2, master: 3 }, wide = 0;
  if (!org.configured) { var m0 = '조직설정(팀장·결재선)이 아직 저장되지 않았습니다.'; Logger.log(m0); return m0; }
  emps.forEach(function (e) {
    var oldL = _mdocLevel_({ employee: e }), nw = _srNewRole_(org, e), notes = [];
    if (oldL !== nw.level) { var w = rk[nw.level] > rk[oldL]; if (w) wide++; notes.push('서류·애뉴얼 등급 ' + oldL + ' → ' + nw.level + (w ? ' [넓어짐]' : ' [좁아짐]')); }
    var oldT = oldL === 'lead' ? [_srKey_(e.팀)] : [], newT = nw.level === 'lead' ? nw.teams : [];
    if (oldT.join(',') !== newT.join(',')) notes.push('팀 범위 ' + (oldT.join('·') || '없음') + ' → ' + (newT.join('·') || '없음'));
    var oldR = !e.행정담당자 && _isLeadUp_(e), newR = !e.행정담당자 && (nw.level === 'lead' || nw.level === 'dir');
    if (oldR !== newR) { if (oldR && !newR) wide++; notes.push('일지 열람 제한(남의 작성·결재 중 문서 숨김) ' + (oldR ? '있음' : '없음') + ' → ' + (newR ? '있음' : '없음') + (oldR && !newR ? ' [넓어짐]' : ' [좁아짐]')); }
    if (notes.length) out.push(e.직원ID + ' · ' + notes.join(' / '));
  });
  var teams = {}; emps.forEach(function (e) { if (e.팀) teams[_srKey_(e.팀)] = e.팀; });
  Object.keys(teams).forEach(function (k) {          // 팀별 알림 받는 팀장(서류 미수령 DM)
    var oldIds = emps.filter(function (e) { return _srKey_(e.팀) === k && e.직급코드 === '팀장'; }).map(function (e) { return e.직원ID; }), nid = org.leaders[k] || '';
    if (oldIds.join(',') !== nid) out.push('팀 알림 대상(팀 ' + k + ') 지금 ' + (oldIds.join(',') || '없음') + ' → 조직설정 ' + (nid || '없음'));
  });
  var m = '넓어짐 ' + wide + '건 · 다른 항목 ' + out.length + '건' + (out.length ? '\n' + out.join('\n') : '');
  Logger.log(m); return m;
}

// ── 열람 범위·알림 대상: 조직설정 기준(2026-11-30) — 직급·팀 이름이 아니라 조직설정의 팀장·결재선으로 판정한다 ──
//   조직설정이 없거나 읽기에 실패하면 {_error:true}(가장 좁게 처리). 직급 방식(결재시작 줄)이면 '팀'·'결재' 줄이 있어도 _srRankRole_(결재선에 있다고 전체열람이 되지 않게). 행정담당자 판정은 건드리지 않는다.
function _srRoleFor_(e) {
  var org = safe_(_srOrg_);
  if (org && org._error) return { _error: true };
  if (org.rankOn) return _srRankRole_(org, e);
  if (!org.configured) return { _error: true };
  return _srNewRole_(org, e);
}
// 직급 방식 — dir = 전체열람 직급 이상(줄이 없으면 아무도 아님), lead = 팀 줄 팀장인 팀 + 팀장 줄 없는 자기 팀의 결재 시작 직급,
//   그 밖에 결재 시작 직급 이상도 lead(맡은 팀 없음 — 남의 작성·결재 중 문서는 안 보이고 서류는 자기 담당만)
function _srRankRole_(org, e) {
  var id = String(e.직원ID), i = _srRankIdx_(org, e.직급 || ''), v = org.viewAll ? _srRankIdx_(org, org.viewAll) : -1, my = _srKey_(e.팀);
  var teams = Object.keys(org.leaders).filter(function (t) { return org.leaders[t] === id; });
  if (my && !org.leaders[my] && i >= 0 && i === _srRankIdx_(org, org.start) && teams.indexOf(my) < 0) teams.push(my);
  var s = _srRankIdx_(org, org.start);
  return { level: e.행정담당자 ? 'master' : (i >= 0 && v >= 0 && i <= v) ? 'dir' : (teams.length || (i >= 0 && s >= 0 && i <= s)) ? 'lead' : 'staff', teams: teams };
}
// 이 사람이 그 팀(회원 소속팀 등)을 맡은 팀장인가 — 팀 이름은 띄어쓰기를 무시하고 비교
function _srTeamIn_(me, team) {
  var nr = _srRoleFor_(me);
  if (!nr) return String(team || '') === String(me.팀 || '');          // 옛 규칙: 내 소속 팀
  return !nr._error && nr.teams.indexOf(_srKey_(team)) >= 0;
}
// 그 팀의 팀장 직원 — 조직설정이 없거나 못 찾거나 읽기 실패면 null. 직급 방식이면 팀 줄 팀장, 없으면 그 팀의 결재 시작 직급이 한 명일 때만
function _srLeaderOfTeam_(team) {
  var org = safe_(_srOrg_);
  if (org && org._error) return null;
  var key = _srKey_(team), id = org.leaders[key];
  if (!org.configured && !org.rankOn) return null;
  if (!id && org.rankOn) {          // 직급 방식: 팀장 줄이 없으면 그 팀의 결재 시작 직급이 한 명일 때만
    var st = _srKey_(org.start), c = _getEmployees_().filter(function (e) { return _srKey_(e.팀) === key && _srKey_(e.직급) === st; });
    return c.length === 1 ? c[0] : null;
  }
  return (id && _getEmployeeById_(id)) || null;
}
// 알림 글의 "(팀장 ○○)" 멘션용 — { 팀 이름: 팀장 직원 } (getTeamLeads_ 와 같은 모양)
function _srLeads_() {
  var org = safe_(_srOrg_);
  if (org && org._error) return {};
  if (!org.configured && !org.rankOn) return {};
  var map = {};
  _getEmployees_().forEach(function (e) { if (e.팀 && !map[e.팀]) { var l = _srLeaderOfTeam_(e.팀); if (l) map[e.팀] = l; } });
  return map;
}
