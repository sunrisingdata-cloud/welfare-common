// =========================================================================
// 조직 설정 (2026-11-30, 사용자 요청: 팀·직급·결재선을 화면에서 등록 — 코드는 어떤 팀·직급 이름도 알지 못한다)
//   시트 `조직설정` 한 줄 = 팀(이름·책임자ID) / 직급(이름) / 결재(팀장 다음 결재자, 줄 순서) / 체계(권한 체계 전환 표시).
//   직급별 수당 대상은 기본급·제수당 설정에 둔다(24_allowance_config.js).
//   권한·급여·결재 규칙은 `_orgRules_()` 로만 읽는다 — 직급 이름을 코드에 적지 말 것. 저장하기 전에는 급여 확정·출근부 상신이 막힌다.
//   이름을 바꾸면 직원명부 팀(I열)·직급(J열)과 업무 분장의 팀 이름도 함께 바꾼다.
//   다른 앱(서비스기록·결재 봇 등)도 이 시트를 읽게 될 예정 — 머리글을 바꾸지 말 것.
// =========================================================================

var ORG_SHEET = '조직설정';
var ORG_HEADERS = ['구분', '이름', '직원ID'];
// 문서별로 어느 단계를 거치는지. 1단계 = 팀장, 2단계부터 = 결재선 순서. 건너뛰어 고를 수 있다(예: 2·3단계만, 3단계만).
//   시트 '범위' 줄의 직원ID 칸에 'L:1,3' 처럼 적는다.
var ORG_DOCS = ['휴가', '외근', '시간외', '시간외 확인서', '출근부 확정'];
var ORG_FIRST_ONLY = ['휴가', '외근'];          // 정하지 않았을 때 1단계만(나머지는 모든 단계)
// 시트 값 → 단계 목록. null = 정하지 않음. (L: 이 없는 숫자는 하루 쓰인 옛 형식: 0 = 모두, N = N단계까지)
function _orgParseLevels_(v) {
  const s = _orgText_(v);
  if (s.indexOf('L:') === 0) return s.slice(2).split(',').map(Number).filter(function (n) { return n >= 1; });
  const n = parseInt(s, 10);
  return n > 0 ? Array.apply(null, Array(n)).map(function (_, i) { return i + 1; }) : null;
}
// 정한 값(없으면 기본)을 지금 결재선 길이에 맞춘 단계 목록으로
function _orgLevelList_(doc, saved, lineLength) {
  const all = Array.apply(null, Array(lineLength + 1)).map(function (_, i) { return i + 1; });
  const list = saved ? all.filter(function (n) { return saved.indexOf(n) !== -1; }) : (ORG_FIRST_ONLY.indexOf(doc) !== -1 ? [1] : all);
  return list.length ? list : all;
}

function _orgText_(v) { return String(v == null ? '' : v).trim(); }

// 직원명부 → [{id, name, team, position, active}]
function _orgRoster_() {
  return _dbEmployees_().map(function (e) { return { id: e.id, name: e.name, team: e.team === '기타' ? '' : e.team, position: e.position, active: e.active }; });
}

// 직원명부에서 만든 초안 — 팀·직급 이름만 모은다. 팀장·결재선·수당 대상은 사람이 정한다.
function _orgDraft_(roster) {
  const active = roster.filter(function (e) { return e.active; });
  const uniq = function (list) { return list.filter(function (v, i) { return v && list.indexOf(v) === i; }); };
  return {
    teams: uniq(active.map(function (e) { return e.team; })).map(function (t) { return { name: t, leaderId: '' }; }),
    positions: uniq(active.map(function (e) { return e.position; })).map(function (p) { return { name: p }; }),
    line: [], levels: {}
  };
}

// 다른 기능이 쓰는 규칙. 직원명부의 띄어쓰기 차이는 무시한다.
var _orgRulesCache_ = null;
function _orgKey_(v) { return _orgText_(v).replace(/\s+/g, ''); }
function _orgRules_() {
  if (_orgRulesCache_) return _orgRulesCache_;
  const d = _orgRead_() || { teams: [], positions: [], line: [], levels: {} };
  const lead = {}; d.teams.forEach(function (t) { if (t.leaderId) lead[_orgKey_(t.name)] = t.leaderId; });
  return (_orgRulesCache_ = {
    configured: d.positions.length > 0,
    leaderOf: function (team) { return lead[_orgKey_(team)] || ''; },
    ledTeams: function (empId) { return Object.keys(lead).filter(function (t) { return lead[t] === empId; }); },          // 이 직원이 팀장인 팀(띄어쓰기 없앤 이름)
    line: d.line.slice(),
    levels: function (doc) { return _orgLevelList_(doc, d.levels && d.levels[doc], d.line.length); }
  });
}
// 문서 한 건의 결재자 직원ID(순서대로) — 그 문서에서 고른 단계 중 작성자 위에 있는 사람. 한 명도 없으면 바로 윗사람 한 명.
//   작성자가 결재선에 있으면 그 뒤부터, 팀장 본인이면 1단계를 건너뛴다. valid = 결재할 수 있는(재직) 직원ID 모음.
function _orgApprovers_(authorId, team, doc, valid) {
  const org = _orgRules_(), chain = [org.leaderOf(team)].concat(org.line);
  const at = org.line.indexOf(authorId), start = at >= 0 ? at + 2 : (chain[0] === authorId ? 1 : 0);
  const cand = [];
  chain.forEach(function (id, i) { if (i >= start && id && id !== authorId && (!valid || valid[id])) cand.push({ id: id, step: i + 1 }); });
  const levels = org.levels(doc), picked = cand.filter(function (c) { return levels.indexOf(c.step) !== -1; });
  return (picked.length ? picked : cand.slice(0, 1)).map(function (c) { return c.id; }).filter(function (id, i, a) { return a.indexOf(id) === i; });
}

function _orgRead_() {
  const out = { teams: [], positions: [], line: [], levels: {} };
  const sh = SpreadsheetApp.openById(SS_ID).getSheetByName(ORG_SHEET);
  if (!sh || sh.getLastRow() < 2) return null;
  sh.getRange(2, 1, sh.getLastRow() - 1, ORG_HEADERS.length).getValues().forEach(function (r) {
    const kind = _orgText_(r[0]);
    if (kind === '팀') out.teams.push({ name: _orgText_(r[1]), leaderId: _orgText_(r[2]) });
    else if (kind === '직급') out.positions.push({ name: _orgText_(r[1]) });
    else if (kind === '결재') out.line.push(_orgText_(r[2]));
    else if (kind === '범위') out.levels[_orgText_(r[1])] = _orgParseLevels_(r[2]);
  });
  return (out.teams.length || out.positions.length || out.line.length) ? out : null;
}


// fresh = 저장한 값과 상관없이 직원명부에서 다시 만든 초안
function getOrgSettings(fresh) {
  requireStaff_();
  const roster = _orgRoster_(), saved = fresh ? null : _orgRead_(), data = saved || _orgDraft_(roster);
  return {
    saved: !!saved, editable: isMaster_(), line: data.line,
    levels: ORG_DOCS.reduce(function (o, n) { o[n] = _orgLevelList_(n, data.levels && data.levels[n], data.line.length); return o; }, {}),
    teams: data.teams.map(function (t) { return { name: t.name, orig: t.name, leaderId: t.leaderId }; }),
    positions: data.positions.map(function (p) { return { name: p.name, orig: p.name }; }),
    employees: roster.filter(function (e) { return e.active; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko') || a.team.localeCompare(b.team, 'ko'); })
  };
}

function saveOrgSettings(data) {
  requireMaster_();
  data = data || {};
  const active = _orgRoster_().filter(function (e) { return e.active; });
  const ids = {}; active.forEach(function (e) { ids[e.id] = true; });
  const fail = function (m) { return { success: false, message: m }; };
  const rows = [];
  const check = function (list, label, used) {          // 이름 목록 공통 검사
    const seen = {};
    for (let i = 0; i < list.length; i++) {
      const n = _orgText_(list[i].name);
      if (!n || n.length > 30) return label + ' 이름은 1~30자로 적어 주세요.';
      if (/^[=+\-@]/.test(n)) return label + ' 이름은 기호(= + - @)로 시작할 수 없습니다.';
      if (n.indexOf('|') !== -1) return label + " 이름에는 '|' 를 쓸 수 없습니다.";
      if (seen[n]) return label + " '" + n + "' 이(가) 두 번 있습니다.";
      seen[n] = true;
    }
    const kept = {}; list.forEach(function (x) { if (_orgText_(x.orig)) kept[_orgText_(x.orig)] = true; });          // 이름을 바꾼 줄은 orig 에 옛 이름
    const missing = used.filter(function (n) { return n && !kept[n] && !seen[n]; })[0] || used.filter(function (n) { return n && !kept[n] && list.some(function (x) { return _orgText_(x.orig) && _orgText_(x.name) === n; }); })[0];
    return missing ? label + " '" + missing + "' 은(는) 재직 직원이 쓰고 있어 지울 수 없습니다. 직원 정보에서 먼저 바꿔 주세요." : '';
  };
  const teams = data.teams || [], positions = data.positions || [], line = (data.line || []).map(_orgText_).filter(String);
  const err = check(teams, '팀', active.map(function (e) { return e.team; })) || check(positions, '직급', active.map(function (e) { return e.position; }));
  if (err) return fail(err);
  for (let i = 0; i < teams.length; i++) {
    const lead = _orgText_(teams[i].leaderId);
    if (lead && !ids[lead]) return fail("'" + _orgText_(teams[i].name) + "' 팀장는 재직 중인 직원이어야 합니다.");
    rows.push(['팀', _orgText_(teams[i].name), lead]);
  }
  positions.forEach(function (p) { rows.push(['직급', _orgText_(p.name), '']); });
  for (let i = 0; i < line.length; i++) {
    if (!ids[line[i]]) return fail('결재선에는 재직 중인 직원만 넣을 수 있습니다.');
    if (line.indexOf(line[i]) !== i) return fail('결재선에 같은 사람이 두 번 있습니다.');
    rows.push(['결재', '', line[i]]);
  }
  if (!rows.length) return fail('저장할 내용이 없습니다.');
  const old = (_orgRead_() || {}).levels || {}, levels = data.levels || {};
  for (let i = 0; i < ORG_DOCS.length; i++) {          // 화면이 보내지 않은 문서는 저장해 둔 값(없으면 기본)
    const n = ORG_DOCS[i], sent = levels[n];
    if (sent && !sent.some(function (v) { return v >= 1 && v <= line.length + 1; })) return fail("'" + n + "' 문서의 결재자를 한 단계 이상 골라 주세요.");
    rows.push(['범위', n, 'L:' + _orgLevelList_(n, sent || old[n], line.length).join(',')]);
  }
  if (_roleSwitched_()) rows.push(['체계', '권한체계', '2']);          // 전환 표시는 지우지 않는다
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    _orgRename_(_orgRenameMap_(teams), _orgRenameMap_(positions));
    const sh = _pcSheet_(ORG_SHEET, ORG_HEADERS);
    sh.getRange(2, 1, rows.length, ORG_HEADERS.length).setNumberFormat('@').setValues(rows);
    const extra = sh.getLastRow() - 1 - rows.length;
    if (extra > 0) sh.getRange(rows.length + 2, 1, extra, ORG_HEADERS.length).clearContent();
    _orgRulesCache_ = null;
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 바뀐 이름 {옛 이름: 새 이름}
function _orgRenameMap_(list) {
  const map = {};
  list.forEach(function (x) { const o = _orgText_(x.orig), n = _orgText_(x.name); if (o && o !== n) map[o] = n; });
  return map;
}
// 직원명부 I열(팀)·J열(직급)과 업무 분장의 팀 이름을 한 번에 바꾼다(서로 맞바꿔도 섞이지 않게 옛 값 기준)
function _orgRename_(teamMap, posMap) {
  if (!Object.keys(teamMap).length && !Object.keys(posMap).length) return;
  const ss = SpreadsheetApp.openById(SS_ID);
  const swap = function (sheetName, col, map) {
    const sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() < 2 || !Object.keys(map).length) return;
    const range = sh.getRange(2, col, sh.getLastRow() - 1, 1), v = range.getValues();
    let changed = false;
    v.forEach(function (r) { const k = _orgText_(r[0]); if (Object.prototype.hasOwnProperty.call(map, k)) { r[0] = map[k]; changed = true; } });
    if (changed) range.setValues(v);
  };
  swap('직원명부', 9, teamMap); swap('직원명부', 10, posMap); swap(DUTY_SHEET, DUTY_HEADERS.indexOf('팀') + 1, teamMap);
}
