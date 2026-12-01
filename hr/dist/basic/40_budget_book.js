// ============================================================================
// 예산서 · 추경예산서 (2026-11-13, 사용자 요청) — 스프레드시트 + 피벗테이블로 하던 세입·세출 예산 업무를 앱에서
//   · 구조: 관 → 항 → 목 → 산출기초 줄(내역명 · 재원 · 산식 · 금액). 재원은 이름 끝 괄호가 아니라 **별도 칸**이다.
//   · 차수: 0 = 본예산, 1·2·3… = N차 추경. 추경은 늘 **직전 차수와 비교**(증감)하고, 새 차수는 직전 차수 금액을 복사해서 시작한다. 직전 차수가 확정돼야 새 차수를 만들 수 있다.
//   · 자금 출처(재원) 7개: 보조금 · 기타보조금 · 자부담 · 법인전입금 · 지정후원금 · 후원금 · 일자리창출. 재원별로 세입 합계와 세출 합계가 같아야 한다 — **확정은 이 점검을 모두 통과해야** 가능하다.
//   · 보는 사람: 재직 직원 전체 / 고치는 사람: 회계 직원·통합지원팀 팀장·국장·원장(01_admin.js `isBudgetEditor_`). 확정한 차수는 잠기고, 마지막 차수만 확정을 풀 수 있다.
//   · 시트(인사급여 스프레드시트): 예산차수 · 예산항목 · 예산금액(항목 × 차수 = 금액·산식). 소계는 저장하지 않고 줄 합계에서 계산한다.
//   · 엑셀(제본용 양식)에서 불러오기: 화면이 엑셀을 읽어 `importBudgetVersion` 으로 보낸다(관·항·목·산출기초 줄, 재원 포함).
// ============================================================================
var BB_SOURCES_ = ['보조금', '기타보조금', '자부담', '법인전입금', '지정후원금', '후원금', '일자리창출'];
var BB_VER_HEAD_ = ['연도', '차수', '이름', '상태', '확정일시', '확정자', '생성일시', '생성자', '개요내역JSON', '비고', '전년도JSON'];          // 전년도JSON = 본예산 엑셀에 적혀 있던 '전년도 예산액'(관·항·목별)
var BB_ITEM_HEAD_ = ['항목ID', '연도', '구분', '관', '항', '목', '묶음', '내역명', '재원', '순서'];
var BB_AMT_HEAD_ = ['항목ID', '연도', '차수', '금액', '산식'];

function _bbSheet_(name, head) {
  var ss = SpreadsheetApp.openById(SS_ID), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff'); sh.setFrozenRows(1); }
  else if (sh.getLastColumn() < head.length) {          // 예전에 만든 시트에 새 열이 생긴 경우 머리글을 덧붙인다
    var have = sh.getLastColumn(), add = head.slice(have);
    if (sh.getMaxColumns && sh.getMaxColumns() < head.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length - sh.getMaxColumns());
    sh.getRange(1, have + 1, 1, add.length).setValues([add]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
  }
  return sh;
}
function _bbRead_(sh, head) {
  var lr = sh.getLastRow(); if (lr < 2) return [];
  var v = sh.getRange(1, 1, lr, head.length).getValues(), h = v[0].map(function (x) { return String(x).trim(); }), out = [];
  for (var i = 1; i < v.length; i++) { var o = { _row: i + 1 }; h.forEach(function (k, j) { o[k] = v[i][j]; }); out.push(o); }
  return out;
}
function _bbWrite_(sh, head, objs) {                 // 시트를 이 목록으로 통째로 다시 쓴다(수백 줄 규모라 한 번에)
  var lr = sh.getLastRow(); if (lr > 1) sh.getRange(2, 1, lr - 1, head.length).clearContent();
  if (!objs.length) return;
  sh.getRange(2, 1, objs.length, head.length).setNumberFormat('@').setValues(objs.map(function (o) { return head.map(function (k) { var x = o[k]; return x == null ? '' : x; }); }));
}
function _bbNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function _bbWho_() { var p = _rosterPerson_(); if (p.name) return p.name; try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; } }
function _bbVerName_(n) { return Number(n) === 0 ? '본예산' : Number(n) + '차 추경'; }
function _bbNum_(v) { var n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; }
function _bbLoad_() {
  var vers = _bbRead_(_bbSheet_('예산차수', BB_VER_HEAD_), BB_VER_HEAD_), items = _bbRead_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_), amts = _bbRead_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_);
  return { vers: vers, items: items, amts: amts };
}

// ── 점검 — 세입·세출 합계, 재원별 세입·세출 ─────────────────────────────────────────────────
//   items: 그 연도 항목, amts: 그 연도·그 차수의 금액 행. 돌려주는 값: { 세입, 세출, 재원: [{재원, 세입, 세출, 차이}], 미분류, ok, 문제[] }
function _bbChecks_(items, amts) {
  var kind = {}, src = {}; items.forEach(function (it) { kind[it.항목ID] = String(it.구분); src[it.항목ID] = String(it.재원 || ''); });
  var tot = { 세입: 0, 세출: 0 }, by = {}, unk = 0;
  BB_SOURCES_.forEach(function (s) { by[s] = { 세입: 0, 세출: 0 }; });
  amts.forEach(function (a) {
    var k = kind[a.항목ID]; if (!k) return; var m = _bbNum_(a.금액); if (!m) return;
    tot[k] += m; var s = src[a.항목ID];
    if (by[s]) by[s][k] += m; else unk += m;
  });
  var rows = BB_SOURCES_.map(function (s) { return { 재원: s, 세입: by[s].세입, 세출: by[s].세출, 차이: by[s].세입 - by[s].세출 }; });
  var problems = [];
  if (tot.세입 !== tot.세출) problems.push('세입 합계(' + tot.세입.toLocaleString() + ')와 세출 합계(' + tot.세출.toLocaleString() + ')가 다릅니다.');
  rows.forEach(function (r) { if (r.차이 !== 0) problems.push(r.재원 + ': 세입 ' + r.세입.toLocaleString() + ' · 세출 ' + r.세출.toLocaleString() + ' (차이 ' + r.차이.toLocaleString() + ')'); });
  if (unk) problems.push('재원이 정해지지 않은 줄의 금액이 있습니다(' + unk.toLocaleString() + '원).');
  return { 세입: tot.세입, 세출: tot.세출, 재원: rows, 미분류: unk, ok: !problems.length, 문제: problems };
}

// ── 읽기 — 전 직원 ─────────────────────────────────────────────────────────────────────────
function getBudgetBook(year, asId) {
  requireBudgetViewer_();
  var as = asId ? _myEmp_(asId) : null;          // 직원 화면 미리보기(해샘 데이터 계정만)
  var L = _bbLoad_(), y = parseInt(year, 10), thisY = new Date().getFullYear(), ys = {};
  L.vers.forEach(function (v) { ys[Number(v.연도)] = 1; }); ys[thisY] = 1;
  var years = Object.keys(ys).map(Number).sort(function (a, b) { return b - a; });
  if (!y || !ys[y]) y = (L.vers.length ? Math.max.apply(null, L.vers.map(function (v) { return Number(v.연도); })) : thisY);
  var vers = L.vers.filter(function (v) { return Number(v.연도) === y; }).sort(function (a, b) { return Number(a.차수) - Number(b.차수); });
  var items = L.items.filter(function (i) { return Number(i.연도) === y; }).sort(function (a, b) { return Number(a.순서) - Number(b.순서); });
  var ok = {}; items.forEach(function (i) { ok[i.항목ID] = 1; });
  var amts = L.amts.filter(function (a) { return Number(a.연도) === y && ok[a.항목ID]; });
  var outV = vers.map(function (v) {
    var o = {}; try { o = v.개요내역JSON ? JSON.parse(v.개요내역JSON) : {}; } catch (e) { o = {}; }
    var chk = _bbChecks_(items, amts.filter(function (a) { return Number(a.차수) === Number(v.차수); }));
    return { 차수: Number(v.차수), 이름: v.이름 || _bbVerName_(v.차수), 상태: v.상태 || '작성중', 확정일시: v.확정일시 || '', 확정자: v.확정자 || '', 비고: v.비고 || '', 개요내역: o, 점검: chk };
  });
  // 전년도 예산액(본예산 화면의 '전년도 예산액' 칸) — 전년도의 마지막 차수 금액을 관·항·목 단위로 합친 것. 이름이 해마다 달라진 과목은 맞지 않아 0으로 보인다.
  var prev = { year: y - 1, 이름: '', sums: {}, 출처: '' }, v0 = vers.filter(function (v) { return Number(v.차수) === 0; })[0], recorded = null;
  try { recorded = v0 && v0.전년도JSON ? JSON.parse(v0.전년도JSON) : null; } catch (e) { recorded = null; }
  var pv = L.vers.filter(function (v) { return Number(v.연도) === y - 1; }).sort(function (a, b) { return Number(a.차수) - Number(b.차수); }).pop();
  if (recorded && Object.keys(recorded).length) { prev.sums = recorded; prev.이름 = '예산서에 적힌 전년도 예산액'; prev.출처 = '엑셀'; }
  else if (pv) {
    prev.출처 = '앱'; prev.이름 = pv.이름 || _bbVerName_(pv.차수);
    var pitems = {}; L.items.forEach(function (i) { if (Number(i.연도) === y - 1) pitems[i.항목ID] = i; });
    L.amts.forEach(function (a) {
      if (Number(a.연도) !== y - 1 || Number(a.차수) !== Number(pv.차수)) return; var it = pitems[a.항목ID]; if (!it) return; var m = _bbNum_(a.금액); if (!m) return;
      [[it.구분], [it.구분, it.관], [it.구분, it.관, it.항], [it.구분, it.관, it.항, it.목]].forEach(function (k) { var key = k.join('|'); prev.sums[key] = (prev.sums[key] || 0) + m; });
    });
  }
  return {
    success: true, year: y, years: years, sources: BB_SOURCES_, canEdit: !as && isBudgetEditor_(), versions: outV, prev: prev,
    items: items.map(function (i) { return { id: i.항목ID, 구분: i.구분, 관: i.관, 항: i.항, 목: i.목, 묶음: i.묶음 || '', 내역명: i.내역명, 재원: i.재원 || '', 순서: Number(i.순서) }; }),
    amounts: amts.map(function (a) { return [a.항목ID, Number(a.차수), _bbNum_(a.금액), String(a.산식 || '')]; })
  };
}

// ── 쓰기 — 편집 권한자 ─────────────────────────────────────────────────────────────────────
function _bbVersion_(L, year, ver) { return L.vers.filter(function (v) { return Number(v.연도) === Number(year) && Number(v.차수) === Number(ver); })[0] || null; }
function _bbLock_(fn) { var lock = LockService.getScriptLock(); lock.waitLock(30000); try { return fn(); } finally { lock.releaseLock(); } }
function _bbNewId_(used) { var id; do { id = 'B' + new Date().getTime().toString(36) + Math.floor(Math.random() * 46656).toString(36); } while (used[id]); used[id] = 1; return id; }
function _bbSaveVers_(vers) { _bbWrite_(_bbSheet_('예산차수', BB_VER_HEAD_), BB_VER_HEAD_, vers); }

// 새 차수 만들기 — 직전 차수가 확정돼 있어야 하고, 직전 차수의 금액을 그대로 복사해 시작한다(본예산이 없으면 본예산부터).
function addBudgetVersion(year) {
  requireBudgetEditor_(); year = parseInt(year, 10); if (!year) return { success: false, message: '연도를 확인하세요.' };
  return _bbLock_(function () {
    var L = _bbLoad_(), mine = L.vers.filter(function (v) { return Number(v.연도) === year; }), now = _bbNow_(), who = _bbWho_();
    if (!mine.length) {
      L.vers.push({ 연도: year, 차수: 0, 이름: '본예산', 상태: '작성중', 확정일시: '', 확정자: '', 생성일시: now, 생성자: who, 개요내역JSON: '', 비고: '' });
      _bbSaveVers_(L.vers); return { success: true, 차수: 0 };
    }
    var last = mine.sort(function (a, b) { return Number(a.차수) - Number(b.차수); })[mine.length - 1];
    if (last.상태 !== '확정') return { success: false, message: _bbVerName_(last.차수) + '이(가) 아직 확정되지 않았습니다. 확정한 뒤에 다음 추경을 만들 수 있습니다.' };
    var n = Number(last.차수) + 1;
    L.vers.push({ 연도: year, 차수: n, 이름: _bbVerName_(n), 상태: '작성중', 확정일시: '', 확정자: '', 생성일시: now, 생성자: who, 개요내역JSON: '', 비고: '' });
    var copy = L.amts.filter(function (a) { return Number(a.연도) === year && Number(a.차수) === Number(last.차수); }).map(function (a) { return { 항목ID: a.항목ID, 연도: year, 차수: n, 금액: a.금액, 산식: a.산식 }; });
    _bbSaveVers_(L.vers); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, L.amts.concat(copy));
    return { success: true, 차수: n };
  });
}
// 마지막 차수가 작성중이면 통째로 지운다(잘못 만들었을 때).
function deleteBudgetVersion(year, ver) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  return _bbLock_(function () {
    var L = _bbLoad_(), mine = L.vers.filter(function (v) { return Number(v.연도) === year; }), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '확정된 차수는 지울 수 없습니다. 먼저 확정을 풀어 주세요.' };
    if (Math.max.apply(null, mine.map(function (x) { return Number(x.차수); })) !== ver) return { success: false, message: '가장 마지막 차수만 지울 수 있습니다.' };
    var vers = L.vers.filter(function (x) { return !(Number(x.연도) === year && Number(x.차수) === ver); });
    var amts = L.amts.filter(function (a) { return !(Number(a.연도) === year && Number(a.차수) === ver); });
    var has = {}; amts.forEach(function (a) { if (Number(a.연도) === year) has[a.항목ID] = 1; });
    var items = L.items.filter(function (i) { return Number(i.연도) !== year || has[i.항목ID]; });          // 그 차수에서만 만들어진 항목은 함께 지운다
    _bbSaveVers_(vers); _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, items); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, amts);
    return { success: true };
  });
}
// 줄 하나 저장 — 새 줄(id 없음)이거나 기존 줄의 이름·재원·산식·금액. 확정된 차수에서 쓴 줄의 구분·관·항·목·재원은 바꿀 수 없다(이력 보호).
function saveBudgetLine(p) {
  requireBudgetEditor_(); p = p || {}; var year = parseInt(p.year, 10), ver = Number(p.ver);
  var 구분 = String(p.구분 || ''), 내역명 = String(p.내역명 || '').trim(), 재원 = String(p.재원 || '');
  if (['세입', '세출'].indexOf(구분) < 0) return { success: false, message: '세입·세출을 고르세요.' };
  if (!String(p.관 || '').trim() || !String(p.항 || '').trim() || !String(p.목 || '').trim()) return { success: false, message: '관·항·목을 입력하세요.' };
  if (!내역명) return { success: false, message: '내역명을 입력하세요.' };
  if (BB_SOURCES_.indexOf(재원) < 0) return { success: false, message: '재원을 고르세요.' };
  var 금액 = Math.round(_bbNum_(p.금액)); if (금액 < 0) return { success: false, message: '금액은 0 이상이어야 합니다.' };
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '확정된 차수는 고칠 수 없습니다.' };
    var items = L.items, it = p.id ? items.filter(function (x) { return x.항목ID === p.id; })[0] : null, used = {}; items.forEach(function (x) { used[x.항목ID] = 1; });
    if (p.id && !it) return { success: false, message: '줄을 찾을 수 없습니다.' };
    var fields = { 구분: 구분, 관: String(p.관).trim(), 항: String(p.항).trim(), 목: String(p.목).trim(), 묶음: String(p.묶음 || '').trim(), 내역명: 내역명, 재원: 재원 };
    if (it) {
      var locked = L.amts.some(function (a) { return a.항목ID === it.항목ID && Number(a.차수) !== ver && (_bbVersion_(L, year, a.차수) || {}).상태 === '확정'; });
      var idChanged = ['구분', '관', '항', '목', '재원'].some(function (k) { return String(it[k]) !== fields[k]; });
      if (locked && idChanged) return { success: false, message: '이미 확정된 차수에 들어 있는 줄이라 구분·관·항·목·재원은 바꿀 수 없습니다. (금액·내역명·산식은 고칠 수 있습니다.)' };
      Object.keys(fields).forEach(function (k) { it[k] = fields[k]; });
    } else {
      var same = items.filter(function (x) { return Number(x.연도) === year && x.구분 === 구분 && x.관 === fields.관 && x.항 === fields.항 && x.목 === fields.목; });
      var sameGrp = fields.묶음 ? same.filter(function (x) { return String(x.묶음 || '') === fields.묶음; }) : [];          // 묶음을 정했으면 그 묶음의 마지막 줄 바로 뒤에, 아니면 목의 맨 끝에
      var ord = sameGrp.length ? Math.max.apply(null, sameGrp.map(function (x) { return Number(x.순서); })) + 0.0001 : same.length ? Math.max.apply(null, same.map(function (x) { return Number(x.순서); })) + 0.001 : (items.length ? Math.max.apply(null, items.filter(function (x) { return Number(x.연도) === year; }).map(function (x) { return Number(x.순서); }).concat([0])) + 1 : 1);
      it = { 항목ID: _bbNewId_(used), 연도: year, 구분: 구분, 관: fields.관, 항: fields.항, 목: fields.목, 묶음: fields.묶음, 내역명: 내역명, 재원: 재원, 순서: ord };
      items.push(it);
    }
    var amts = L.amts, a = amts.filter(function (x) { return x.항목ID === it.항목ID && Number(x.차수) === ver; })[0];
    if (a) { a.금액 = 금액; a.산식 = String(p.산식 || ''); } else amts.push({ 항목ID: it.항목ID, 연도: year, 차수: ver, 금액: 금액, 산식: String(p.산식 || '') });
    _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, items); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, amts);
    return { success: true, id: it.항목ID };
  });
}
// 표에서 바로 고친 여러 줄의 산식·금액을 한 번에 저장 — 이미 있는 줄의 산식(단가×수량×횟수)과 금액만 바꾼다(관·항·목·재원·이름은 못 바꿈).
//   lines = [{ id, 산식, 금액 }]. 확정된 차수는 고칠 수 없다.
function saveBudgetLines(year, ver, lines) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  if (!Array.isArray(lines) || !lines.length || lines.length > 600) return { success: false, message: '저장할 줄이 없거나 너무 많습니다.' };
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '확정된 차수는 고칠 수 없습니다.' };
    var ids = {}; L.items.forEach(function (i) { if (Number(i.연도) === year) ids[i.항목ID] = 1; });
    var byId = {}; L.amts.forEach(function (a) { if (Number(a.연도) === year && Number(a.차수) === ver) byId[a.항목ID] = a; });
    var n = 0;
    for (var k = 0; k < lines.length; k++) {
      var ln = lines[k]; if (!ids[ln.id]) return { success: false, message: '줄을 찾을 수 없습니다(다른 화면에서 지워졌을 수 있습니다). 새로 불러온 뒤 다시 시도하세요.' };
      var amt = Math.round(_bbNum_(ln.금액)); if (amt < 0) return { success: false, message: '금액은 0 이상이어야 합니다.' };
      var a = byId[ln.id]; if (a) { a.금액 = amt; a.산식 = String(ln.산식 || ''); } else { var na = { 항목ID: ln.id, 연도: year, 차수: ver, 금액: amt, 산식: String(ln.산식 || '') }; L.amts.push(na); byId[ln.id] = na; }
      n++;
    }
    _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, L.amts);
    return { success: true, 저장: n };
  });
}
// 재원 바꾸기(예: 보조금 → 후원금) — 앞 차수에 금액이 있던 줄은 그 자리에서 재원을 바꾸지 않는다(앞 차수 기록이 달라지므로).
//   대신 이번 차수에서 **옛 줄은 0원, 새 재원의 같은 이름 줄을 새로 만들어 금액을 넣는다** — 추경 증감표에 '보조금 −N / 후원금 +N' 으로 그대로 나온다.
//   이미 같은 이름·같은 재원의 줄이 있으면 새로 만들지 않고 그 줄에 금액을 더한다(산식은 비움).
//   p = { year, ver, id(옛 줄), 재원(새 재원), 내역명, 산식, 금액 }
function changeBudgetLineSource(p) {
  requireBudgetEditor_(); p = p || {}; var year = parseInt(p.year, 10), ver = Number(p.ver), 재원 = String(p.재원 || ''), 내역명 = String(p.내역명 || '').trim();
  if (BB_SOURCES_.indexOf(재원) < 0) return { success: false, message: '바꿀 재원을 고르세요.' };
  if (!내역명) return { success: false, message: '내역명을 입력하세요.' };
  var 금액 = Math.round(_bbNum_(p.금액)); if (금액 < 0) return { success: false, message: '금액은 0 이상이어야 합니다.' };
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '확정된 차수는 고칠 수 없습니다.' };
    var old = L.items.filter(function (x) { return x.항목ID === p.id && Number(x.연도) === year; })[0];
    if (!old) return { success: false, message: '줄을 찾을 수 없습니다.' };
    if (old.재원 === 재원) return { success: false, message: '이미 같은 재원입니다.' };
    var earlier = L.amts.some(function (a) { return a.항목ID === old.항목ID && Number(a.차수) < ver && _bbNum_(a.금액) !== 0; });
    if (!earlier) return { success: false, message: '이번 차수에서 처음 만든 줄이라 재원을 바로 바꿀 수 있습니다.' };
    var amts = L.amts, oa = amts.filter(function (a) { return a.항목ID === old.항목ID && Number(a.차수) === ver; })[0];
    if (oa) { oa.금액 = 0; } else amts.push({ 항목ID: old.항목ID, 연도: year, 차수: ver, 금액: 0, 산식: '' });
    var dup = L.items.filter(function (x) { return Number(x.연도) === year && x.구분 === old.구분 && x.관 === old.관 && x.항 === old.항 && x.목 === old.목 && String(x.묶음 || '') === String(old.묶음 || '') && x.내역명 === 내역명 && x.재원 === 재원; })[0], newId;
    if (dup) {
      var da = amts.filter(function (a) { return a.항목ID === dup.항목ID && Number(a.차수) === ver; })[0];
      if (da) { da.금액 = _bbNum_(da.금액) + 금액; da.산식 = ''; } else amts.push({ 항목ID: dup.항목ID, 연도: year, 차수: ver, 금액: 금액, 산식: '' });
      newId = dup.항목ID;
    } else {
      var used = {}; L.items.forEach(function (x) { used[x.항목ID] = 1; });
      var it = { 항목ID: _bbNewId_(used), 연도: year, 구분: old.구분, 관: old.관, 항: old.항, 목: old.목, 묶음: old.묶음 || '', 내역명: 내역명, 재원: 재원, 순서: Math.round((Number(old.순서) + 0.0001) * 100000) / 100000 };
      L.items.push(it); amts.push({ 항목ID: it.항목ID, 연도: year, 차수: ver, 금액: 금액, 산식: String(p.산식 || '') }); newId = it.항목ID;
    }
    _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, L.items); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, amts);
    return { success: true, id: newId, 합침: !!dup };
  });
}
// ── 한꺼번에 저장(2026-11-13, 사용자 요청: 줄마다 저장하면 너무 오래 걸린다) ─────────────────────────────────────────
//   batch = { edits: [{ id, 산식, 금액 }], adds: [{ 구분, 관, 항, 목, 묶음, 내역명, 재원, 산식, 금액, 순서 }], dels: [id…] }
//   · 시트를 한 번만 읽고 한 번만 쓴다(줄마다 저장하던 것보다 훨씬 빠름). 확정된 차수는 못 고친다.
//   · edits = 이미 있는 줄의 산식·금액(+ 내역명·재원 변경: 앞 차수에 금액이 있던 줄의 재원을 바꾸면 옛 줄 0원 + 새 재원 줄) / adds = 새 줄(순서는 화면이 정한 값을 쓰되 없으면 같은 목 맨 끝) / dels = 줄 지우기(앞 차수에 금액이 있던 줄은 이번 차수 0원, 이번 차수에서 처음 만든 줄은 완전 삭제).
function saveBudgetBatch(year, ver, batch) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver); batch = batch || {};
  var edits = batch.edits || [], adds = batch.adds || [], dels = batch.dels || [];
  if (!edits.length && !adds.length && !dels.length) return { success: false, message: '저장할 변경이 없습니다.' };
  if (edits.length + adds.length + dels.length > 1500) return { success: false, message: '한 번에 저장할 수 있는 변경은 1500건까지입니다.' };
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '확정된 차수는 고칠 수 없습니다.' };
    var items = L.items, amts = L.amts, itemBy = {}, used = {}, amtBy = {};
    items.forEach(function (i) { used[i.항목ID] = 1; if (Number(i.연도) === year) itemBy[i.항목ID] = i; });
    amts.forEach(function (a) { if (Number(a.연도) === year && Number(a.차수) === ver) amtBy[a.항목ID] = a; });
    var setAmt = function (id, 금액, 산식) { var a = amtBy[id]; if (a) { a.금액 = 금액; a.산식 = 산식; } else { a = { 항목ID: id, 연도: year, 차수: ver, 금액: 금액, 산식: 산식 }; amts.push(a); amtBy[id] = a; } };
    var n = { 수정: 0, 추가: 0, 삭제: 0 }, i, e;
    for (i = 0; i < edits.length; i++) {
      e = edits[i]; var it0 = itemBy[e.id]; if (!it0) return { success: false, message: '고친 줄 중 앱에서 지워진 줄이 있습니다. 새로 불러온 뒤 다시 시도하세요.' };
      var m = Math.round(_bbNum_(e.금액)); if (m < 0) return { success: false, message: '금액은 0 이상이어야 합니다.' };
      var nm0 = e.내역명 != null ? String(e.내역명).trim() : it0.내역명, src0 = e.재원 != null ? String(e.재원) : it0.재원;
      if (!nm0) return { success: false, message: '내역명이 비어 있는 줄이 있습니다.' };
      if (BB_SOURCES_.indexOf(src0) < 0) return { success: false, message: '“' + nm0 + '” 줄의 재원을 고르세요.' };
      if (src0 !== it0.재원) {
        var earlier0 = amts.some(function (a) { return a.항목ID === it0.항목ID && Number(a.차수) < ver && _bbNum_(a.금액) !== 0; });
        if (earlier0) {          // 앞 차수에 금액이 있던 줄 — 재원을 제자리에서 바꾸지 않고 옛 줄 0원 + 새 재원 줄(같은 이름이 있으면 거기에 합산)
          setAmt(it0.항목ID, 0, '');
          var dup0 = items.filter(function (x) { return Number(x.연도) === year && x.구분 === it0.구분 && x.관 === it0.관 && x.항 === it0.항 && x.목 === it0.목 && String(x.묶음 || '') === String(it0.묶음 || '') && x.내역명 === nm0 && x.재원 === src0; })[0];
          if (dup0) { var da0 = amtBy[dup0.항목ID]; setAmt(dup0.항목ID, (da0 ? _bbNum_(da0.금액) : 0) + m, ''); }
          else { var ni = { 항목ID: _bbNewId_(used), 연도: year, 구분: it0.구분, 관: it0.관, 항: it0.항, 목: it0.목, 묶음: it0.묶음 || '', 내역명: nm0, 재원: src0, 순서: Math.round((Number(it0.순서) + 0.0001) * 100000) / 100000 }; items.push(ni); itemBy[ni.항목ID] = ni; setAmt(ni.항목ID, m, String(e.산식 || '')); }
          n.수정++; continue;
        }
        it0.재원 = src0;          // 이번 차수에서 처음 만든 줄은 재원을 그냥 바꾼다
      }
      if (nm0 !== it0.내역명) it0.내역명 = nm0;
      setAmt(e.id, m, String(e.산식 || '')); n.수정++;
    }
    for (i = 0; i < dels.length; i++) {
      var id = dels[i]; if (!itemBy[id]) continue;
      var earlier = amts.some(function (a) { return a.항목ID === id && Number(a.차수) < ver && _bbNum_(a.금액) !== 0; });
      if (earlier) setAmt(id, 0, '');
      else { amts = amts.filter(function (a) { return !(a.항목ID === id && Number(a.차수) === ver); }); delete amtBy[id]; if (!amts.some(function (a) { return a.항목ID === id; })) { items = items.filter(function (x) { return x.항목ID !== id; }); delete itemBy[id]; } }
      n.삭제++;
    }
    for (i = 0; i < adds.length; i++) {
      e = adds[i]; var nm = String(e.내역명 || '').trim(), 금액 = Math.round(_bbNum_(e.금액));
      if (['세입', '세출'].indexOf(e.구분) < 0 || !String(e.관 || '').trim() || !String(e.항 || '').trim() || !String(e.목 || '').trim()) return { success: false, message: '새 줄의 구분·관·항·목을 확인하세요.' };
      if (!nm) return { success: false, message: '새 줄의 내역명을 입력하세요.' };
      if (BB_SOURCES_.indexOf(e.재원) < 0) return { success: false, message: '“' + nm + '” 줄의 재원을 고르세요.' };
      if (금액 < 0) return { success: false, message: '금액은 0 이상이어야 합니다.' };
      var same = items.filter(function (x) { return Number(x.연도) === year && x.구분 === e.구분 && x.관 === e.관 && x.항 === e.항 && x.목 === e.목; });
      var ord = Number(e.순서) || (same.length ? Math.max.apply(null, same.map(function (x) { return Number(x.순서); })) + 0.001 : (Math.max.apply(null, items.filter(function (x) { return Number(x.연도) === year; }).map(function (x) { return Number(x.순서); }).concat([0])) + 1));
      var it = { 항목ID: _bbNewId_(used), 연도: year, 구분: e.구분, 관: String(e.관).trim(), 항: String(e.항).trim(), 목: String(e.목).trim(), 묶음: String(e.묶음 || '').trim(), 내역명: nm, 재원: e.재원, 순서: ord };
      items.push(it); itemBy[it.항목ID] = it; setAmt(it.항목ID, 금액, String(e.산식 || '')); n.추가++;
    }
    _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, items); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, amts);
    return { success: true, 수정: n.수정, 추가: n.추가, 삭제: n.삭제 };
  });
}

// ── 임시 저장(2026-11-13) — 여러 줄을 고치다가 예산에는 반영하지 않고 '나중에 이어서' 고칠 수 있게, 고치던 내용(초안)을 사용자·연도·차수별로 따로 보관한다. ──
//   예산 금액은 [저장]을 눌러야 바뀐다. 초안은 본인만 볼 수 있다. draft = { edits:[…], adds:[…], dels:[…] } (saveBudgetBatch 와 같은 모양, adds 에는 화면용 after·묶음 등 포함)
var BB_DRAFT_HEAD_ = ['사용자', '연도', '차수', '저장일시', 'JSON'];
function _bbMe_() { var e = ''; try { e = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (x) {} return e || 'unknown'; }
function saveBudgetDraft(year, ver, draft) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  var json = JSON.stringify(draft || {}); if (json.length > 90000) return { success: false, message: '임시 저장할 변경이 너무 많습니다. 먼저 [저장]으로 반영해 주세요.' };
  return _bbLock_(function () {
    var sh = _bbSheet_('예산임시저장', BB_DRAFT_HEAD_), rows = _bbRead_(sh, BB_DRAFT_HEAD_), me = _bbMe_(), now = _bbNow_(), hit = rows.filter(function (r) { return r.사용자 === me && Number(r.연도) === year && Number(r.차수) === ver; })[0];
    if (hit) sh.getRange(hit._row, 4, 1, 2).setNumberFormat('@').setValues([[now, json]]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setNumberFormat('@').setValues([[me, year, ver, now, json]]);
    return { success: true, 저장일시: now };
  });
}
function getBudgetDraft(year, ver) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('예산임시저장'); if (!sh || sh.getLastRow() < 2) return { success: true, draft: null };
  var me = _bbMe_(), hit = _bbRead_(sh, BB_DRAFT_HEAD_).filter(function (r) { return r.사용자 === me && Number(r.연도) === year && Number(r.차수) === ver; })[0];
  if (!hit) return { success: true, draft: null };
  var d = null; try { d = JSON.parse(hit.JSON); } catch (e) { d = null; }
  return { success: true, draft: d, 저장일시: String(hit.저장일시 || '') };
}
function clearBudgetDraft(year, ver) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  return _bbLock_(function () {
    var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('예산임시저장'); if (!sh || sh.getLastRow() < 2) return { success: true };
    var me = _bbMe_(), rows = _bbRead_(sh, BB_DRAFT_HEAD_).filter(function (r) { return !(r.사용자 === me && Number(r.연도) === year && Number(r.차수) === ver); });
    _bbWrite_(sh, BB_DRAFT_HEAD_, rows); return { success: true };
  });
}
// 줄 지우기 — 이전 차수에 금액이 있던 줄이면 이번 차수 금액을 0으로(= 전액 감액), 이번 차수에서 처음 만든 줄이면 아예 지운다.
function deleteBudgetLine(year, ver, id) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '확정된 차수는 고칠 수 없습니다.' };
    var earlier = L.amts.some(function (a) { return a.항목ID === id && Number(a.차수) < ver && _bbNum_(a.금액) !== 0; });
    var amts = L.amts, items = L.items;
    if (earlier) { var a = amts.filter(function (x) { return x.항목ID === id && Number(x.차수) === ver; })[0]; if (a) { a.금액 = 0; } else amts.push({ 항목ID: id, 연도: year, 차수: ver, 금액: 0, 산식: '' }); }
    else { amts = amts.filter(function (x) { return !(x.항목ID === id && Number(x.차수) === ver); }); if (!amts.some(function (x) { return x.항목ID === id; })) items = items.filter(function (x) { return x.항목ID !== id; }); }
    _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, items); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, amts);
    return { success: true };
  });
}
// 추경 개요의 '내역'(항마다 증감 사유 문구) 저장 — notes = { '세입|보조금수입|보조금수입': '문구', … }
function saveBudgetOutline(year, ver, notes) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver); if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    var clean = {}; Object.keys(notes || {}).forEach(function (k) { var s = String(notes[k] || '').trim().slice(0, 300); if (s) clean[String(k).slice(0, 120)] = s; });
    v.개요내역JSON = JSON.stringify(clean); _bbSaveVers_(L.vers); return { success: true };
  });
}
function confirmBudgetVersion(year, ver) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver);
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, ver); if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 === '확정') return { success: false, message: '이미 확정됐습니다.' };
    var items = L.items.filter(function (i) { return Number(i.연도) === year; }), chk = _bbChecks_(items, L.amts.filter(function (a) { return Number(a.연도) === year && Number(a.차수) === ver; }));
    if (!chk.ok) return { success: false, message: '확정은 되지 않았습니다. 입력한 내용은 모두 저장되어 있고(작성 중 상태), 아래 점검을 통과하면 확정할 수 있습니다.\n\n' + chk.문제.join('\n'), 점검: chk };
    v.상태 = '확정'; v.확정일시 = _bbNow_(); v.확정자 = _bbWho_(); _bbSaveVers_(L.vers); return { success: true };
  });
}
// 확정 풀기 — 마지막 차수만, 사유 필수. 사유는 비고에 이력으로 남는다.
function unlockBudgetVersion(year, ver, reason) {
  requireBudgetEditor_(); year = parseInt(year, 10); ver = Number(ver); reason = String(reason || '').trim();
  if (!reason) return { success: false, message: '확정을 푸는 사유를 입력하세요.' };
  return _bbLock_(function () {
    var L = _bbLoad_(), mine = L.vers.filter(function (x) { return Number(x.연도) === year; }), v = _bbVersion_(L, year, ver);
    if (!v) return { success: false, message: '차수를 찾을 수 없습니다.' };
    if (v.상태 !== '확정') return { success: false, message: '확정된 차수가 아닙니다.' };
    if (Math.max.apply(null, mine.map(function (x) { return Number(x.차수); })) !== ver) return { success: false, message: '가장 마지막 차수만 확정을 풀 수 있습니다. (뒤 차수가 있으면 먼저 지우세요.)' };
    v.비고 = (v.비고 ? v.비고 + '\n' : '') + _bbNow_() + ' ' + _bbWho_() + ' 확정 해제: ' + reason; v.상태 = '작성중'; v.확정일시 = ''; v.확정자 = '';
    _bbSaveVers_(L.vers); return { success: true };
  });
}

// ── 엑셀에서 불러오기 ───────────────────────────────────────────────────────────────────────
//   payload = { year, ver, name?, rows: [{구분, 관, 항, 목, 묶음, 내역명, 재원, 산식, 금액, 순서}] , replace }
//   · 그 차수가 없으면 만든다(본예산이 아니면 직전 차수가 있어야 한다). 확정된 차수에는 못 불러온다.
//   · 같은 줄 맞추기 키 = 구분·관·항·목·묶음·내역명·재원(+ 같은 키가 여러 개면 나온 순서). 직전 차수에 있었는데 이번 파일에 없는 줄은 이번 차수 금액 0.
//   · 불러온 뒤 점검 결과를 돌려준다(확정은 따로 누른다).
function importBudgetVersion(payload) {
  requireBudgetEditor_(); payload = payload || {}; var year = parseInt(payload.year, 10), ver = Number(payload.ver), rows = payload.rows || [];
  if (!year || isNaN(ver) || ver < 0) return { success: false, message: '연도와 차수를 확인하세요.' };
  if (!rows.length || rows.length > 1500) return { success: false, message: '불러올 줄이 없거나 너무 많습니다(최대 1500줄).' };
  var bad = rows.filter(function (r) { return ['세입', '세출'].indexOf(r.구분) < 0 || !r.관 || !r.항 || !r.목 || !String(r.내역명 || '').trim() || BB_SOURCES_.indexOf(r.재원) < 0; });
  if (bad.length) return { success: false, message: '재원·관·항·목·내역명이 빠진 줄이 ' + bad.length + '개 있습니다(예: ' + (bad[0].내역명 || '이름 없음') + ').' };
  return _bbLock_(function () {
    var L = _bbLoad_(), now = _bbNow_(), who = _bbWho_(), mine = L.vers.filter(function (v) { return Number(v.연도) === year; }), v = _bbVersion_(L, year, ver);
    if (v && v.상태 === '확정') return { success: false, message: _bbVerName_(ver) + '은(는) 확정돼 있어 불러올 수 없습니다. 확정을 먼저 풀어 주세요.' };
    if (!v) {
      if (ver > 0 && !_bbVersion_(L, year, ver - 1)) return { success: false, message: _bbVerName_(ver - 1) + '이(가) 먼저 있어야 합니다.' };
      v = { 연도: year, 차수: ver, 이름: _bbVerName_(ver), 상태: '작성중', 확정일시: '', 확정자: '', 생성일시: now, 생성자: who, 개요내역JSON: '', 비고: '' }; L.vers.push(v);
    }
    var key = function (r, n) { return [r.구분, r.관, r.항, r.목, r.묶음 || '', String(r.내역명).trim(), r.재원, n].join('\u0001'); };
    var byKey = {}, cnt = {};
    L.items.filter(function (i) { return Number(i.연도) === year; }).sort(function (a, b) { return Number(a.순서) - Number(b.순서); }).forEach(function (i) {
      var base = [i.구분, i.관, i.항, i.목, i.묶음 || '', i.내역명, i.재원].join('\u0001'); cnt[base] = (cnt[base] || 0) + 1; byKey[base + '\u0001' + cnt[base]] = i;
    });
    var used = {}; L.items.forEach(function (i) { used[i.항목ID] = 1; });
    var hadItems = L.items.some(function (i) { return Number(i.연도) === year; }), lastOrd = 0, eps = 0;          // 이미 줄이 있으면 새 줄을 파일 속 앞 줄 바로 뒤에 끼워 넣는다(순서가 뒤섞이지 않게)
    var seen = {}, newItems = 0, matched = 0, amtMap = {};
    L.amts.forEach(function (a) { if (!(Number(a.연도) === year && Number(a.차수) === ver)) amtMap[a.항목ID + '|' + a.차수] = a; });
    var verAmts = [], touched = {};
    rows.forEach(function (r, idx) {
      var base = [r.구분, r.관, r.항, r.목, r.묶음 || '', String(r.내역명).trim(), r.재원].join('\u0001'); seen[base] = (seen[base] || 0) + 1;
      var it = byKey[base + '\u0001' + seen[base]];
      if (it) { matched++; lastOrd = Number(it.순서); eps = 0; } else {
        eps += 0.0001;
        it = { 항목ID: _bbNewId_(used), 연도: year, 구분: r.구분, 관: r.관, 항: r.항, 목: r.목, 묶음: r.묶음 || '', 내역명: String(r.내역명).trim(), 재원: r.재원, 순서: hadItems ? Math.round((lastOrd + eps) * 100000) / 100000 : idx + 1 };
        L.items.push(it); byKey[base + '\u0001' + seen[base]] = it; newItems++; if (hadItems) lastOrd = it.순서, eps = 0;
      }
      touched[it.항목ID] = 1; verAmts.push({ 항목ID: it.항목ID, 연도: year, 차수: ver, 금액: Math.round(_bbNum_(r.금액)), 산식: String(r.산식 || '') });
    });
    // 직전 차수에 있었는데 이번 파일에 없는 줄은 0
    var prevAmt = {}; L.amts.forEach(function (a) { if (Number(a.연도) === year && Number(a.차수) === ver - 1) prevAmt[a.항목ID] = a; });
    var zeroed = 0; Object.keys(prevAmt).forEach(function (id) { if (!touched[id] && _bbNum_(prevAmt[id].금액) !== 0) { verAmts.push({ 항목ID: id, 연도: year, 차수: ver, 금액: 0, 산식: '' }); zeroed++; } });
    var keep = L.amts.filter(function (a) { return !(Number(a.연도) === year && Number(a.차수) === ver); });
    var allAmts = keep.concat(verAmts);
    if (ver === 0 && payload.전년도) { var pj = _bbCleanPrev_(payload.전년도); if (pj) v.전년도JSON = pj; }
    _bbSaveVers_(L.vers); _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, L.items); _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, allAmts);
    var chk = _bbChecks_(L.items.filter(function (i) { return Number(i.연도) === year; }), verAmts);
    return { success: true, 줄: rows.length, 맞춤: matched, 새줄: newItems, 감액삭제: zeroed, 점검: chk };
  });
}

// 편집기 비상용 — 잘못 불러온 한 해의 예산(차수·항목·금액)을 통째로 지운다. 화면의 [차수 지우기]로 안 지워질 때(확정된 차수 등)만 쓴다. 확인 칸에 '삭제'를 적어야 실행.
//   예: 정리_예산연도삭제(2025, '삭제')   (파일 40_budget_book.js)
function 정리_예산연도삭제(연도, 확인) {
  requireAdmin_();          // 편집기(전체 권한 계정)에서만 — 밑줄 없는 함수는 화면 밖에서도 부를 수 있다(2026-11-28)
  var y = parseInt(연도, 10); if (!y) { Logger.log('연도를 넣어 주세요. 예: 정리_예산연도삭제(2025, "삭제")'); return; }
  if (확인 !== '삭제') { Logger.log(y + '년 예산(차수·항목·금액)을 모두 지웁니다. 계속하려면 정리_예산연도삭제(' + y + ', "삭제") 로 실행하세요.'); return; }
  var L = _bbLoad_();
  _bbWrite_(_bbSheet_('예산차수', BB_VER_HEAD_), BB_VER_HEAD_, L.vers.filter(function (v) { return Number(v.연도) !== y; }));
  _bbWrite_(_bbSheet_('예산항목', BB_ITEM_HEAD_), BB_ITEM_HEAD_, L.items.filter(function (i) { return Number(i.연도) !== y; }));
  _bbWrite_(_bbSheet_('예산금액', BB_AMT_HEAD_), BB_AMT_HEAD_, L.amts.filter(function (a) { return Number(a.연도) !== y; }));
  Logger.log(y + '년 예산을 모두 지웠습니다.');
}

// 본예산 엑셀에 적혀 있던 '전년도 예산액'(관·항·목별) 정리 — { '세입|관': 금액, '세입|관|항': 금액, '세입|관|항|목': 금액 } → JSON 글자(없으면 null)
function _bbCleanPrev_(obj) {
  var out = {}, n = 0; Object.keys(obj || {}).forEach(function (k) { var m = Math.round(_bbNum_(obj[k])); if (m && /^(세입|세출)\|/.test(k) && n < 800) { out[String(k).slice(0, 160)] = m; n++; } });
  return n ? JSON.stringify(out) : null;
}
// 전년도 예산액만 반영 — 이미 확정된 본예산에도 쓸 수 있다(예산 금액은 건드리지 않는 참고 값이라서).
function saveBudgetPrevYear(year, sums) {
  requireBudgetEditor_(); year = parseInt(year, 10);
  return _bbLock_(function () {
    var L = _bbLoad_(), v = _bbVersion_(L, year, 0); if (!v) return { success: false, message: year + '년 본예산이 아직 없습니다.' };
    var pj = _bbCleanPrev_(sums); if (!pj) return { success: false, message: '반영할 전년도 예산액이 없습니다.' };
    v.전년도JSON = pj; _bbSaveVers_(L.vers); return { success: true, 개수: Object.keys(JSON.parse(pj)).length };
  });
}
