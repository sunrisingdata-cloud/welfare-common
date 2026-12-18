// =========================================================================
// 업무 분장 (2026-11-29) — 연도별로 담당자 칸 › 사업 카드 › 세부업무. 화면에서 끌어 옮기고 고쳐 한꺼번에 저장한다.
//   보기 = 재직 직원 모두 · 고치기 = 팀장·결재선에 있는 직원(조직 설정)·전체 권한.
//   시트 `업무분장` 한 줄 = 사업 카드 하나(카드가 없는 담당자 칸은 사업명이 빈 줄). 번호는 저장하지 않고 순서대로 매긴다.
//   담당자·업무 내용은 코드에 적지 않는다 — 화면의 '파일에서 가져오기'나 직접 입력.
// =========================================================================

const DUTY_SHEET = '업무분장';
const DUTY_HEADERS = ['연도', '칸순서', '직원ID', '이름', '팀', '카드순서', '사업명', '세부업무JSON', '수정일시', '수정자'];

function _dutyCanEdit_() { return isAdmin_() || _dutyLeads_((_rosterPerson_() || {}).id); }
// 팀장이거나 결재선에 있는 직원. 직급 방식 기관은 '결재 시작 직급 이상'(2026-12-18 사용자 결정)
function _dutyLeads_(empId) {
  const org = _orgRules_();
  if (org.rank.on) return !!empId && _orgRankAtLeast_(_apEmployees_()).indexOf(String(empId)) !== -1;
  return !!empId && (org.ledTeams(empId).length > 0 || org.line.indexOf(empId) !== -1);
}

function _dutyRows_() { return _pcRows_(DUTY_SHEET, DUTY_HEADERS); }

// 그 해의 줄 → 담당자 칸 목록
function _dutyColumns_(rows) {
  const cols = {};
  rows.slice().sort(function (a, b) { return (a['칸순서'] - b['칸순서']) || (a['카드순서'] - b['카드순서']); }).forEach(function (r) {
    const k = r['칸순서'];
    const c = cols[k] || (cols[k] = { empId: String(r['직원ID'] || ''), name: String(r['이름'] || ''), team: String(r['팀'] || ''), cards: [] });
    const biz = String(r['사업명'] || '');
    if (!biz) return;
    let subs = [];
    try { subs = JSON.parse(r['세부업무JSON'] || '[]'); } catch (e) {}
    c.cards.push({ name: biz, subs: subs });
  });
  return Object.keys(cols).sort(function (a, b) { return a - b; }).map(function (k) { return cols[k]; });
}

// 저장할 때마다 바뀌는 표시 — 두 사람이 동시에 고치면 나중 저장을 막는다
function _dutyVersion_(rows) { return rows.length ? String(_pcStr_(rows[0]['수정일시'])) + '|' + String(rows[0]['수정자']) : ''; }

function getDuties(year, asId) {
  if (!isBudgetViewer_()) throw new Error('업무 분장은 재직 중인 직원만 볼 수 있습니다.' + _whoForError_());
  const all = _dutyRows_(), now = new Date().getFullYear();
  const years = {}; all.forEach(function (r) { years[parseInt(r['연도'], 10)] = true; }); years[now] = true;
  const y = parseInt(year, 10) || now;
  const rows = all.filter(function (r) { return parseInt(r['연도'], 10) === y; });
  const as = asId ? _myEmp_(asId) : null;          // 직원 화면 미리보기
  const canEdit = as ? (as.role === 'admin' || _dutyLeads_(as.id)) : _dutyCanEdit_();
  return {
    year: y, years: Object.keys(years).map(Number).sort(function (a, b) { return b - a; }),
    columns: _dutyColumns_(rows), version: _dutyVersion_(rows), canEdit: canEdit,
    staff: canEdit ? _dbEmployees_().filter(function (e) { return e.active; }).map(function (e) { return { id: e.id, name: e.name, team: e.team }; }) : []
  };
}

function saveDuties(year, columns, version) {
  if (!_dutyCanEdit_()) throw new Error((_orgRules_().rank.on ? '업무 분장은 팀장과 결재 시작 직급 이상인 직원만' : '업무 분장은 팀장과 결재선에 있는 직원만') + ' 고칠 수 있습니다.' + _whoForError_());
  const y = parseInt(year, 10);
  if (!(y >= 2000 && y <= 2100)) return { success: false, message: '연도를 확인하세요.' };
  if (!Array.isArray(columns)) return { success: false, message: '저장할 내용이 없습니다.' };
  const cut = function (v) { return String(v == null ? '' : v).trim().slice(0, 200); };
  const stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), who = _pcUser_();
  const out = [];
  columns.forEach(function (c, i) {
    const head = [y, i + 1, cut(c.empId), cut(c.name), cut(c.team)];
    if (!head[3]) return;
    const cards = (c.cards || []).filter(function (k) { return cut(k.name); });
    if (!cards.length) { out.push(head.concat([0, '', '[]', stamp, who])); return; }
    cards.forEach(function (k, j) {
      out.push(head.concat([j + 1, cut(k.name), JSON.stringify((k.subs || []).map(cut).filter(String)), stamp, who]));
    });
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = _dutyRows_();
    const mine = all.filter(function (r) { return parseInt(r['연도'], 10) === y; });
    if (_dutyVersion_(mine) !== String(version || '')) return { success: false, message: '그 사이에 다른 사람이 저장했습니다. 새로 불러온 뒤 다시 고쳐 주세요.' };
    if (!out.length && mine.length) return { success: false, message: '담당자 칸이 하나도 없으면 저장하지 않습니다.' };
    // 다른 연도는 그대로 두고 이 연도만 바꿔 한 번에 다시 쓴다(새 내용을 쓴 뒤 남는 줄만 비운다)
    const keep = all.filter(function (r) { return parseInt(r['연도'], 10) !== y; })
      .map(function (r) { return DUTY_HEADERS.map(function (h) { return h === '수정일시' ? _pcStr_(r[h]) : r[h]; }); });
    const next = keep.concat(out);
    const sh = _pcSheet_(DUTY_SHEET, DUTY_HEADERS);
    if (next.length) sh.getRange(2, 1, next.length, DUTY_HEADERS.length).setNumberFormat('@').setValues(next);          // 글자 그대로(=로 시작해도 수식이 되지 않게)
    const extra = sh.getLastRow() - 1 - next.length;
    if (extra > 0) sh.getRange(next.length + 2, 1, extra, DUTY_HEADERS.length).clearContent();
    return { success: true, version: _dutyVersion_(out.map(function (r) { return { '수정일시': r[8], '수정자': r[9] }; })) };
  } finally { lock.releaseLock(); }
}
