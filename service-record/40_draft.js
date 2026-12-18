// ============================================================================
// 임시저장 (§2.4, A안 = 서버 임시저장)
//   개별지원_SS_ID / '임시저장' 시트: 임시ID | 작성자 | 일지종류 | 데이터JSON | 생성일시 | 수정일시
//   자동저장(수 초 간격) + 수동 버튼 둘 다 이 함수를 부른다.
//   draftId 없이 부르면 새 행, 있으면 그 행 갱신(2026-10-12 변경 — 예전엔 같은 작성자+일지종류면 덮어썼다).
//   제출 시: draftPromote_ 로 데이터 꺼내고 임시행 삭제 → 호출부가 정식 시트에 기록.
// ============================================================================

function _draftSheet_() {
  return _ensureSheet_(_ss_('개별지원_SS_ID'), '임시저장',
    ['임시ID', '작성자', '일지종류', '데이터JSON', '생성일시', '수정일시']);
}

// 임시저장의 '주인' — 지금 로그인한 사람. 직원이면 직원ID, 직원명부에 없는 최고관리자면 'admin:이메일'.
//   예전엔 일지 작성자(직원ID)가 비면 'anon' 으로 저장했는데, 임시저장 목록은 본인 직원ID 로만 찾으므로
//   직원명부에 없는 관리자 계정은 저장해도 목록에 영영 안 떴다(= "임시저장이 안 된다").
function _draftOwnerId_(g) {
  if (g && g.employee && g.employee.직원ID) return String(g.employee.직원ID);
  var w = safe_(whoAmI);
  if (w && !w._error && w.employee && w.employee.직원ID) return String(w.employee.직원ID);
  var email = (w && w.email) ? String(w.email) : '';
  if (!email) { try { email = String(Session.getActiveUser().getEmail() || ''); } catch (e) {} }
  return email ? 'admin:' + email.toLowerCase() : 'anon';
}
// 이 사람이 열람·삭제할 수 있는 임시저장 주인 값들 — 본인 + (직원명부에 없는 관리자라면) 예전에 'anon' 으로 쌓인 것
function _draftOwnerIds_(g) {
  var ids = [_draftOwnerId_(g)];
  if (g && g.superAdmin && ids[0].indexOf('admin:') === 0) ids.push('anon');
  return ids;
}

// 시트 한 칸은 5만 자까지 — 서명 이미지(base64)가 들어간 ISP 는 임시저장이 통째로 실패했다.
var _DRAFT_MAX_CHARS_ = 48000;
function _draftTrim_(jsonStr) {
  if (jsonStr.length <= _DRAFT_MAX_CHARS_) return { json: jsonStr, note: '' };
  var obj; try { obj = JSON.parse(jsonStr); } catch (e) { obj = null; }
  var dropped = [];
  if (obj && typeof obj === 'object') {
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (typeof v === 'string' && v.length > 3000 && /^data:image\//.test(v)) { obj[k] = ''; dropped.push(k); }
    });
    jsonStr = JSON.stringify(obj);
  }
  if (jsonStr.length > _DRAFT_MAX_CHARS_) {
    throw new Error('임시저장 내용이 너무 커서(' + jsonStr.length + '자) 저장할 수 없습니다. 첨부 이미지·긴 글을 줄이거나 제출해 주세요.');
  }
  return { json: jsonStr, note: dropped.length ? '서명 이미지(' + dropped.join('·') + ')는 용량이 커서 임시저장에서 빠졌습니다. 이어 작성할 때 서명을 다시 받아주세요.' : '' };
}

// 서명 이미지는 임시저장 본문(데이터JSON, 한 칸 5만 자)에 넣지 않고 '임시저장서명' 시트에 항목마다 한 칸씩 따로 둔다(2026-11-16).
//   중간평가·연말평가는 글이 길고 서명 이미지(직원·회원 각 최대 45,000자)가 둘이라 합치면 한도를 넘어, 예전에는 서명이 임시저장에서 통째로 빠졌다(_draftTrim_).
//   불러올 때(draftLoad_) 본문에 다시 끼워 넣고, 지울 때(draftDelete_) 같이 지운다. 한 장이 49,000자를 넘는 이미지만 예전처럼 빠진다.
var _DRAFT_SIG_MAX_ = 49000;
function _draftSigSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '임시저장서명', ['임시ID', '항목', '이미지', '수정일시']); }
function _draftSigSplit_(jsonStr) {
  var obj; try { obj = JSON.parse(jsonStr); } catch (e) { return { json: jsonStr, sigs: {} }; }
  if (!obj || typeof obj !== 'object') return { json: jsonStr, sigs: {} };
  var sigs = {}, n = 0;
  Object.keys(obj).forEach(function (k) {
    var v = obj[k];
    if (typeof v === 'string' && v.length > 3000 && v.length <= _DRAFT_SIG_MAX_ && /^data:image\//.test(v)) { sigs[k] = v; obj[k] = ''; n++; }
  });
  return n ? { json: JSON.stringify(obj), sigs: sigs } : { json: jsonStr, sigs: {} };
}
function _draftSigSave_(draftId, sigs) {
  var keys = Object.keys(sigs || {}), ss = _ss_('개별지원_SS_ID'), sh = ss.getSheetByName('임시저장서명');
  if (!sh && !keys.length) return;
  sh = sh || _draftSigSheet_();
  var last = sh.getLastRow(), have = {}, now = _nowStr_();
  if (last > 1) sh.getRange(2, 1, last - 1, 2).getValues().forEach(function (v, i) { if (String(v[0]) === String(draftId)) have[String(v[1])] = i + 2; });
  keys.forEach(function (k) {
    if (have[k]) { sh.getRange(have[k], 3, 1, 2).setValues([[sigs[k], now]]); delete have[k]; }
    else sh.appendRow([draftId, k, sigs[k], now]);
  });
  Object.keys(have).map(function (k) { return have[k]; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });          // 서명을 지운 항목
}
function _draftSigLoad_(draftId, data) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName('임시저장서명'); if (!sh || sh.getLastRow() < 2) return;
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (v) { if (String(v[0]) === String(draftId) && v[1]) data[String(v[1])] = String(v[2] || ''); });
}
function _draftSigDelete_(draftId) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName('임시저장서명'); if (!sh || sh.getLastRow() < 2) return;
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) if (String(vals[i][0]) === String(draftId)) sh.deleteRow(i + 2);
}

// 임시ID 로 행 번호 찾기 — 임시ID 열 하나만 읽는다. 없으면 -1.
function _draftRowOf_(sh, hm, draftId) {
  var last = sh.getLastRow(); if (last < 2) return -1;
  var ids = sh.getRange(2, hm['임시ID'] + 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(draftId)) return i + 2;
  return -1;
}

// 저장/갱신. draftId 있으면 그 행, 없으면 새로 만든다.
//   작성자 자리에는 _draftOwnerId_(_g) 값(로그인한 사람)을 넘긴다.
function draftSave_(작성자, 일지종류, data, draftId) {
  _requireStaff_();
  var sh = _draftSheet_();
  var hm = _headerMap_(sh);
  var now = _nowStr_();

  // draftId 없이 부르면 새 임시저장 — 예전엔 (작성자+일지종류)가 같으면 덮어써서, 다른 회원 일지를
  // 새로 쓰며 임시저장하면 먼저 임시저장해 둔 다른 회원 일지가 말없이 사라졌다. 이어쓰기·재저장은 draftId 로 한다.
  // (2026-11-11) 자동 저장이 1분마다 부르므로 행을 찾을 때 임시ID 열만 읽는다(예전엔 모든 임시저장의 내용 JSON 까지 통째로 읽었다).
  var targetRow = draftId ? _draftRowOf_(sh, hm, draftId) : -1;
  // 같은 문서의 임시저장은 하나만(2026-11-24 월별기록 → 2026-11-27 모든 일지, 기준은 41_dup.js): 새 행을 만들려는데 같은 사람의 같은 문서가
  //   이미 임시저장돼 있으면 새로 만들지 않고 그 행에 합쳐 저장한다. 고치던 임시저장의 회원·날짜를 바꿔 다른 임시저장과 겹치게 된 경우도 합친다.
  //   글이 사라지지 않게 합치고(_draftMerge_), 합쳐지는 옛 원본은 늘 백업한다.
  var reused = null, absorbed = '';
  var obj0 = null; try { obj0 = (typeof data === 'string') ? JSON.parse(data) : (data || {}); } catch (e) { obj0 = null; }
  var key = obj0 ? (safe_(function () { return _draftKeyOf_(일지종류, obj0); }) || '') : '';
  if (typeof key === 'string' && key) {
    var owner = 작성자, ownKind = 일지종류, moved = true;
    if (targetRow !== -1) {
      owner = String(sh.getRange(targetRow, hm['작성자'] + 1).getValue()); ownKind = String(sh.getRange(targetRow, hm['일지종류'] + 1).getValue());
      var prev = {}; try { prev = JSON.parse(sh.getRange(targetRow, hm['데이터JSON'] + 1).getValue() || '{}'); } catch (e) {}
      moved = safe_(function () { return _draftKeyOf_(ownKind, prev); }) !== key;          // 문서가 그대로면 다른 행을 찾을 필요가 없다(자동 저장이 1분마다 부른다)
    }
    var same = moved ? _draftFindSame_(sh, hm, owner, 일지종류, key, targetRow) : null;
    if (same) {
      var oldD = same.data; safe_(function () { _draftSigLoad_(same.id, oldD); });          // 옛 임시저장의 서명 이미지도 합치는 대상
      var mg = _draftMerge_(oldD, obj0);
      _draftBackupRow_(sh, hm, same.row, '같은 문서 임시저장에 합치기 전 원본(draftSave_)');
      data = mg.data; reused = mg.data;
      if (targetRow === -1) { draftId = same.id; targetRow = same.row; } else absorbed = same.id;
    }
  }
  var sp = _draftSigSplit_((typeof data === 'string') ? data : JSON.stringify(data || {}));          // 서명 이미지는 따로 둔다(_draftSigSave_)
  var tr = _draftTrim_(sp.json);
  var jsonStr = tr.json;
  if (targetRow === -1) {
    draftId = _uuid_();
    _append_(sh, { 임시ID: draftId, 작성자: 작성자, 일지종류: 일지종류, 데이터JSON: jsonStr, 생성일시: now, 수정일시: now });
  } else {
    sh.getRange(targetRow, hm['데이터JSON'] + 1).setValue(jsonStr);
    sh.getRange(targetRow, hm['수정일시'] + 1).setValue(now);
    sh.getRange(targetRow, hm['일지종류'] + 1).setValue(일지종류);          // 프로그램을 바꿔 쓴 경우 목록 분류가 따라가게
  }
  _draftSigSave_(draftId, sp.sigs);
  if (absorbed) draftDelete_(absorbed);          // 합친 다른 행은 지운다(위에서 백업함)
  var out = { draftId: draftId, savedAt: now, note: tr.note };
  if (reused) { out.reused = true; out.data = _draftLight_(reused); }          // 화면이 합쳐진 내용을 이어받게(서명 이미지는 뺀다)
  return out;
}

// ── 같은 문서 임시저장은 하나 (2026-11-24) ──────────────────────────────────────────────
//   문서 열쇠 = 저장된 문서를 고치는 중이면 그 문서 번호, 새 문서면 41_dup.js 의 _dupKey_. 같은 '사람'의 임시저장끼리만 합친다(남의 임시저장은 건드리지 않는다).
function _draftKeyOf_(kind, data) {
  kind = String(kind || ''); var d = data || {};
  var doc = String(d.일지ID || d.세션ID || d.회의ID || '').trim();
  if (doc) return 'doc|' + kind + '|' + doc;
  var x = d;
  if (kind === 'isp:월별기록' && !d.기록연도) x = _dupWith_(d, { 기록연도: Number(String(_ymd_(d.기록일) || '').slice(0, 4)) || Number(String(_nowStr_()).slice(0, 4)) });
  if (kind === 'isp:월별기록' && !String(d.기록월 || '').replace(/\D/g, '')) return '';          // 월을 고르기 전에는 합치지 않는다
  return _dupKey_(kind, x);
}
function _draftEmpty_(v) { return v == null || v === '' || (Array.isArray(v) && !v.length); }
function _draftGoalHas_(g) {
  if (!g) return false;
  var has = function (k) { return String(g[k] == null ? '' : g[k]).trim() !== ''; };
  return has('달성도') || has('달성률') || has('평가결과') || has('실천노력') || has('보완점') || has('수정목표') || has('수정계획') || !!g.수정됨 || (!!g.신규 && has('목표'));
}
// 월별기록 목표세트 합치기 — 목표행ID(없으면 목표 글)가 같은 줄끼리 칸마다 합치고, 새 쪽에 없는 옛 줄은 글·점수가 있으면 남긴다
function _draftMergeGoals_(oldA, newA) {
  var used = {}, conflict = false, T = function (v) { return String(v == null ? '' : v).trim(); };
  var list = newA.map(function (g) {
    g = g || {}; var idx = -1;
    for (var i = 0; i < oldA.length; i++) {
      if (used[i] || !oldA[i]) continue; var o = oldA[i];
      if ((T(g.목표행ID) && T(o.목표행ID) === T(g.목표행ID)) || (!T(g.목표행ID) && T(g.목표) && T(o.목표) === T(g.목표))) { idx = i; break; }
    }
    if (idx < 0) return g;
    used[idx] = 1;
    var o2 = oldA[idx], m = {};
    Object.keys(o2).forEach(function (k) { m[k] = o2[k]; });
    Object.keys(g).forEach(function (k) {
      var nv = g[k]; if (_draftEmpty_(nv)) return;
      if (!_draftEmpty_(o2[k]) && JSON.stringify(o2[k]) !== JSON.stringify(nv)) conflict = true;
      m[k] = nv;
    });
    return m;
  });
  oldA.forEach(function (o, i) { if (!used[i] && _draftGoalHas_(o)) list.push(o); });
  return { list: list, conflict: conflict };
}
// 참석자·방문기록 합치기 — 같은 사람(방문일)끼리 칸마다 합치고, 새 쪽에 없는 옛 줄도 남긴다
function _draftMergeList_(oldA, newA, idOf) {
  var used = {}, conflict = false;
  var list = newA.map(function (n) {
    n = n || {}; var id = idOf(n), at = -1;
    for (var i = 0; id && i < oldA.length; i++) if (!used[i] && oldA[i] && idOf(oldA[i]) === id) { at = i; break; }
    if (at < 0) return n;
    used[at] = 1;
    var m = {}; Object.keys(oldA[at]).forEach(function (k) { m[k] = oldA[at][k]; });
    Object.keys(n).forEach(function (k) { if (_draftEmpty_(n[k])) return; if (!_draftEmpty_(m[k]) && JSON.stringify(m[k]) !== JSON.stringify(n[k])) conflict = true; m[k] = n[k]; });
    return m;
  });
  oldA.forEach(function (o, i) { if (!used[i] && o && idOf(o)) list.push(o); });
  return { list: list, conflict: conflict };
}
// 임시저장 내용 합치기: 새 값이 비어 있으면 옛 값을 지키고, 새 값에 글이 있으면 새 값이 이긴다(다르면 conflict — 덮어쓰기 전 원본을 백업). 기록일은 옛 값을 지킨다
//   (새 작성 화면은 기록일이 '오늘'로 미리 채워져 있어, 직원이 고른 날짜가 아닌 오늘로 옛 임시저장의 날짜를 바꾸지 않게).
function _draftMerge_(oldD, newD) {
  oldD = oldD || {}; newD = newD || {};
  var out = {}, conflict = false;
  Object.keys(oldD).forEach(function (k) { out[k] = oldD[k]; });
  Object.keys(newD).forEach(function (k) {
    var nv = newD[k], ov = oldD[k];
    if (_draftEmpty_(nv)) return;
    if (k === '기록일' && !_draftEmpty_(ov)) return;
    if ((k === '참여' || k === '방문기록') && Array.isArray(nv) && Array.isArray(ov)) {
      var l = _draftMergeList_(ov, nv, k === '참여' ? function (x) { return String(x.회원ID || x.직원ID || x.회원명 || ''); } : function (x) { return String(x.방문일 || x.방문주차 || ''); });
      out[k] = l.list; if (l.conflict) conflict = true; return;
    }
    if (k === '목표세트' && Array.isArray(nv) && Array.isArray(ov)) { var g = _draftMergeGoals_(ov, nv); out[k] = g.list; if (g.conflict) conflict = true; return; }
    if (!_draftEmpty_(ov) && JSON.stringify(ov) !== JSON.stringify(nv)) conflict = true;
    out[k] = nv;
  });
  return { data: out, conflict: conflict };
}
// 같은 사람·같은 종류·같은 열쇠의 임시저장 한 줄 찾기 → { row, id, data } 또는 null. 후보(종류·작성자가 같은 줄)만 내용 JSON 을 읽는다.
function _draftFindSame_(sh, hm, owner, kind, key, skipRow) {
  var last = sh.getLastRow(); if (last < 2) return null;
  var n = last - 1;
  var kinds = sh.getRange(2, hm['일지종류'] + 1, n, 1).getValues(), owners = sh.getRange(2, hm['작성자'] + 1, n, 1).getValues();
  var best = null;
  for (var i = 0; i < n; i++) {
    if (i + 2 === skipRow || String(kinds[i][0]) !== String(kind) || String(owners[i][0]) !== String(owner)) continue;
    var d = {}; try { d = JSON.parse(sh.getRange(i + 2, hm['데이터JSON'] + 1).getValue() || '{}'); } catch (e) { continue; }
    if (_draftKeyOf_(kind, d) !== key) continue;
    var at = String(_nowLike_(sh.getRange(i + 2, hm['수정일시'] + 1).getValue()) || '');
    if (!best || at >= best.at) best = { row: i + 2, id: String(sh.getRange(i + 2, hm['임시ID'] + 1).getValue()), data: d, at: at };          // 겹쳐 쌓인 게 있으면 가장 최근에 고친 것
  }
  return best;
}
function _draftBackupRow_(sh, hm, rowNo, reason) {
  safe_(function () {
    var v = sh.getRange(rowNo, 1, 1, sh.getLastColumn()).getValues()[0];
    var bk = _ensureSheet_(_ss_('개별지원_SS_ID'), '삭제된임시저장백업', ['삭제일시', '사유', '임시ID', '작성자', '일지종류', '데이터JSON', '생성일시', '수정일시']);
    _append_(bk, { 삭제일시: _nowStr_(), 사유: reason, 임시ID: v[hm['임시ID']], 작성자: v[hm['작성자']], 일지종류: v[hm['일지종류']], 데이터JSON: v[hm['데이터JSON']], 생성일시: v[hm['생성일시']], 수정일시: v[hm['수정일시']] });
  });
}
// 화면으로 돌려보낼 내용 — 서명 이미지(큰 글자열)는 뺀다
function _draftLight_(d) {
  var o = {}; Object.keys(d || {}).forEach(function (k) { var v = d[k]; if (typeof v === 'string' && v.length > 3000 && /^data:image\//.test(v)) return; o[k] = v; });
  return o;
}

// 이어쓰기용 로드. draftId 우선, 없으면 (작성자+일지종류)
function draftLoad_(작성자, 일지종류, draftId) {
  _requireStaff_();
  var rows = _rows_(_draftSheet_());
  var hit = rows.filter(function (r) {
    return draftId ? String(r['임시ID']) === String(draftId)
      : (String(r['작성자']) === String(작성자) && String(r['일지종류']) === String(일지종류));
  })[0];
  if (!hit) return null;
  var data = {};
  try { data = JSON.parse(hit['데이터JSON'] || '{}'); } catch (e) {}
  safe_(function () { _draftSigLoad_(hit['임시ID'], data); });
  return { draftId: hit['임시ID'], 일지종류: hit['일지종류'], data: data, 수정일시: _nowLike_(hit['수정일시']) };
}

function draftList_(작성자) {
  _requireStaff_();
  return _rows_(_draftSheet_())
    .filter(function (r) { return !작성자 || String(r['작성자']) === String(작성자); })
    .map(function (r) { return { draftId: r['임시ID'], 일지종류: r['일지종류'], 수정일시: _nowLike_(r['수정일시']) }; });
}

function draftDelete_(draftId) {
  _requireStaff_();
  var sh = _draftSheet_(), hm = _headerMap_(sh);
  var vals = sh.getLastRow() > 1 ? sh.getRange(2, hm['임시ID'] + 1, sh.getLastRow() - 1, 1).getValues() : [];
  for (var i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]) === String(draftId)) { sh.deleteRow(i + 2); safe_(function () { _draftSigDelete_(draftId); }); return true; }
  }
  return false;
}

// 제출 시: 데이터 반환 + 임시행 삭제. 호출부가 반환 데이터를 정식 시트에 기록한다.
function draftPromote_(draftId) {
  _requireStaff_();
  var d = draftLoad_(null, null, draftId);
  if (!d) return null;
  draftDelete_(draftId);
  return d.data;
}

// ── 결재 화면 "임시저장" 탭용 — 로그인한 본인 것만. 작성자ID는 클라이언트가 아니라 세션에서 판정
//   (draftList_/draftLoad_/draftDelete_ 자체는 draftId 로 찾을 때 소유자 검증을 안 해서, 그대로
//   RPC 로 노출하면 남의 임시저장도 draftId만 알면 열람/삭제할 수 있다 — 여기서 막는다).
//   최고관리자는 _requireStaff_ 가 employee 를 비워 주지만(_authorIdFor_ 와 같은 이유),
//   그 계정이 직원명부에도 있으면 임시저장도 그 직원 본인 걸로 찾아야 한다 — 안 그러면
//   직원이면서 관리자이기도 한 사람(원장·국장 등)은 자기가 쓴 임시저장을 영영 못 찾는다.
function getMyDrafts() {
  var g = _requireStaff_();
  var owners = _draftOwnerIds_(g);
  return _draftSummaries_(function (r) { return owners.indexOf(String(r['작성자'])) !== -1; });
}
// 일지 목록에 함께 보여 줄 임시저장 — 관리자(최고관리자)는 모든 직원의 임시저장이, 그 밖의 직원은 본인 것만 나온다(2026-10-31).
//   옛 앱에서 옮긴 월별기록처럼 '작성자의 임시저장'에 있는 문서를 관리자가 목록·검색에서 찾을 수 있게 한다. 열어서 고쳐 제출하면 작성자 이름으로 올라간다(_authorIdFor_).
function getListDrafts() {
  var g = _requireStaff_();
  if (!g.superAdmin) return getMyDrafts();
  var mine = _draftOwnerIds_(g);
  return _draftSummaries_(function () { return true; }, mine);
}
function _draftSummaries_(keep, mineOwners) {
  var memberName = null, empName = {};
  var out = [];
  _rows_(_draftSheet_()).forEach(function (r) {
    if (!keep(r)) return;
    // 어느 회원·어느 날짜 일지인지 한눈에 — 같은 종류를 여러 개 임시저장해 둘 수 있으므로
    var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) {}
    var name = d.회원명 || d.회의명 || d.제목 || '';
    if (!name && d.회원ID) {
      if (!memberName) {
        memberName = {};
        safe_(function () { _rows_(_memberSheet_()).forEach(function (m) { memberName[String(m['회원ID'])] = m['이름'] || ''; }); });
      }
      name = memberName[String(d.회원ID)] || '';
    }
    var date = d.일시 || d.평가일 || d.작성일 || d.면담일 || d.방문일 || d.날짜 || d.기록월 || '';
    if (d.기록월 && !(d.일시 || d.평가일 || d.작성일 || d.면담일 || d.방문일 || d.날짜)) date = d.기록월 + '월';
    var owner = String(r['작성자']), item = { draftId: r['임시ID'], 일지종류: r['일지종류'], 수정일시: _nowLike_(r['수정일시']),
      일지ID: String(d.일지ID || ''),          // 상신을 취소해 임시저장으로 돌아온 일지면 원래 일지ID (목록에서 같은 일지를 두 번 보이지 않게)
      회원ID: String(d.회원ID || ''), 기록월: String(d.기록월 || ''), 기록연도: String(d.기록연도 || String(_ymd_(d.기록일) || '').slice(0, 4) || ''),          // 월별기록을 제출하면 같은 회원·같은 달 임시저장을 목록에서 바로 빼는 데 쓴다
      회원명: String(name || ''), 일자: String(_ymd_(date) || date || ''),          // 일지 목록에 임시저장을 함께 보여 줄 때 쓴다(2026-10-29)
      요약: [String(name || ''), String(_ymd_(date) || date || '')].filter(Boolean).join(' · ') };
    if (mineOwners && mineOwners.indexOf(owner) === -1) {      // 관리자가 보는 남의 임시저장 — 작성자 이름을 붙인다
      if (!(owner in empName)) empName[owner] = (safe_(function () { return _getEmployeeById_(owner); }) || {}).이름 || owner;
      item.작성자명 = empName[owner]; item.남의 = true;
    }
    out.push(item);
  });
  return out.sort(function (a, b) { return String(b.수정일시).localeCompare(String(a.수정일시)); });
}
// 시트는 '2026-10-12 12:00:00' 같은 글자를 쓰는 순간 날짜로 바꿔 저장한다. Date 객체가 하나라도 섞이면
//   google.script.run 응답 전체가 null 이 되어 임시저장 목록이 통째로 비고(getMyDrafts), 이어쓰기도
//   "찾을 수 없는 임시저장"이 된다(draftLoad_) — 반드시 글자로 되돌려 보낸다.
function _nowLike_(v) {
  if (v == null) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  return String(v);
}
function _draftOwnerRow_(draftId) {
  return _rows_(_draftSheet_()).filter(function (r) { return String(r['임시ID']) === String(draftId); })[0] || null;
}
function loadMyDraft(draftId) {
  var g = _requireStaff_();
  var row = _draftOwnerRow_(draftId);
  if (!row) return null;
  if (!g.superAdmin && _draftOwnerIds_(g).indexOf(String(row['작성자'])) === -1) {
    throw new Error('본인이 작성한 임시저장만 열 수 있습니다.');
  }
  return draftLoad_(null, null, draftId);
}
function deleteMyDraft(draftId, opts) {          // opts.중복정리 = 같은 회원·같은 달 겹친 임시저장 정리(남은 임시저장이 이어지므로 회원 앱 요청·원격 서명은 그대로 둔다, 2026-12-18)
  var g = _requireStaff_();
  var row = _draftOwnerRow_(draftId);
  if (!row) return { success: false, message: '이미 삭제됐거나 없는 임시저장입니다.' };
  if (!g.superAdmin && _draftOwnerIds_(g).indexOf(String(row['작성자'])) === -1) {
    throw new Error('본인이 작성한 임시저장만 삭제할 수 있습니다.');
  }
  var mwCode = String(row['일지종류']).replace(/^isp:/, ''), mwData = null; if (/^isp:(월별기록|재사정|중간평가|연말평가)$/.test(String(row['일지종류']))) { try { mwData = JSON.parse(row['데이터JSON'] || '{}'); } catch (e) {} }
  draftDelete_(draftId);
  if (opts && opts.중복정리) return { success: true, 회원앱취소: 0 };
  var mwN = mwData ? (safe_(function () { return _mwOnDraftDelete_(mwData, mwCode); }) || 0) : 0;          // 회원 앱 작성 요청도 맞춘다
  if (/^isp:(월별기록|재사정|중간평가|연말평가)$/.test(String(row['일지종류']))) safe_(function () { return _rsOnDraftDelete_(draftId); });          // 원격 서명 요청(86_remote_sign.js)도
  return { success: true, 회원앱취소: Number(mwN) || 0 };
}


// 작성 중 자동 저장(2026-11-11) — 화면이 1분마다 바뀐 내용만 이 함수로 보낸다. 임시저장 버튼(saveXxx(..., false, draftId))과
//   같은 시트·같은 방식이라 이어쓰기·목록·삭제가 그대로 통한다. 다른 점은 ① 일지종류를 화면이 정하되 허용된 종류만 받고
//   ② 남의 임시저장 번호를 보내면 덮어쓰지 않고 거절하며(관리자 제외) ③ 검증 없이 조용히 저장한다는 것.
function autoSaveDraft(일지종류, data, draftId) {
  var g = _requireStaff_();
  일지종류 = String(일지종류 || '');
  if (!/^(session|meeting|isp|short|ind):[^:\s]+$/.test(일지종류)) throw new Error('허용되지 않은 일지 종류입니다: ' + 일지종류);
  var owner = _draftOwnerId_(g);
  if (draftId && !g.superAdmin) {
    var sh = _draftSheet_(), hm = _headerMap_(sh), rowNo = _draftRowOf_(sh, hm, draftId);
    if (rowNo > 0 && _draftOwnerIds_(g).indexOf(String(sh.getRange(rowNo, hm['작성자'] + 1).getValue())) === -1) {
      throw new Error('본인이 작성한 임시저장만 수정할 수 있습니다.');
    }
  }
  var d = draftSave_(owner, 일지종류, data, draftId);
  var out = { success: true, draftId: d.draftId, savedAt: d.savedAt, note: d.note };
  if (d.reused) { out.reused = true; out.data = d.data; }
  return out;
}


// 읽기 전용 점검(2026-11-16) — 임시저장 중간평가·연말평가 등에서 회원 서명이 용량 때문에 빠진 것을 찾는다(서명 방식은 '화면'인데 서명 그림이 없는 임시저장).
//   이미 빠진 서명은 되살릴 수 없으니 회원에게 다시 서명을 받아야 한다. 이 수정 뒤에 저장하는 임시저장은 서명이 빠지지 않는다.
function 진단_서명빠진임시저장() {
  _ownerOnly_(arguments[0]);
  var sigSh = _ss_('개별지원_SS_ID').getSheetByName('임시저장서명'), hasSig = {};
  if (sigSh && sigSh.getLastRow() > 1) sigSh.getRange(2, 1, sigSh.getLastRow() - 1, 2).getValues().forEach(function (v) { hasSig[String(v[0]) + '|' + String(v[1])] = 1; });
  var emp = {}, n = 0, total = 0;
  _rows_(_draftSheet_()).forEach(function (r) {
    var kind = String(r['일지종류'] || ''); if (!/^isp:(월별기록|재사정|중간평가|연말평가)$/.test(kind)) return;
    var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) { return; }
    total++;
    var lostMember = d.회원서명방식 === '화면' && !d.회원서명 && !hasSig[String(r['임시ID']) + '|회원서명'];
    if (!lostMember) return;
    n++;
    var owner = String(r['작성자']);
    Logger.log('%s · %s · %s · 작성자 %s · 수정 %s · 임시ID %s', kind.slice(4), d.회원ID, d.평가일 || d.기록월 || d.재사정일 || '', owner, String(_nowLike_(r['수정일시']) || '').slice(0, 16), r['임시ID']);
  });
  Logger.log('회원 서명이 빠진 임시저장: ' + n + '건 (월별기록·재사정·중간평가·연말평가 임시저장 ' + total + '건 중)');
}


// ── 가족모임 임시저장이 목록에 안 보인다는 확인용(2026-11-26, 읽기 전용) — 이름은 찍지 않는다(직원ID·프로그램·날짜·인원수만) ──
function 점검_가족모임일지() {
  _ownerOnly_(arguments[0]);
  var D = '2026-11-25', out = ['■ 가족모임 일지 확인 — ' + D + ' (읽기만 함)'];
  var progs = getPrograms(), pname = {}, fam = {};
  progs.forEach(function (p) { var c = String(p['프로그램코드']); pname[c] = p['프로그램명']; if (/가족/.test(String(p['프로그램명']) + String(p['대분류'] || ''))) fam[c] = p; });
  out.push('\n[1] 가족 프로그램 설정');
  Object.keys(fam).forEach(function (c) { var p = fam[c]; out.push('  ' + c + ' ' + p['프로그램명'] + ' · 대분류 ' + (p['대분류'] || '-') + ' · 참석대상 ' + (p['참석대상'] || '(없음)') + ' · 사업 ' + (p['사업'] || '-') + ' · 활성 ' + (p['활성'] || '-') + ' · 개인소감 ' + (p['F_개인소감'] || '-')); });
  var who = function (v) { var s = String(v || ''); return s.indexOf('admin:') === 0 ? 'admin(관리자 계정)' : s; };
  var count = function (list) { var c = { 회원: 0, 가족: 0, 직원: 0, 이름만: 0 }; (list || []).forEach(function (p) { if (!p) return; if (p.구분 === '가족' || p.가족회원ID) c.가족++; else if (p.회원ID) c.회원++; else if (p.직원ID) c.직원++; else c.이름만++; }); return '회원 ' + c.회원 + ' · 가족 ' + c.가족 + ' · 직원 ' + c.직원 + ' · 이름만 ' + c.이름만; };
  var near = function (a) { return a.some(function (v) { return String(_nowLike_(v) || '').slice(0, 10) === D || String(_ymd_(v) || '') === D; }); };
  var drafts = function (title, sheetName) {
    out.push('\n' + title); var sh = _ss_('개별지원_SS_ID').getSheetByName(sheetName), n = 0;
    (sh ? _rows_(sh) : []).forEach(function (r) {
      var kind = String(r['일지종류'] || ''); if (kind.indexOf('session:') !== 0) return;
      var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) {}
      var code = kind.slice(8); if (!(fam[code] || fam[d.프로그램코드]) && !near([d.일시, r['생성일시'], r['수정일시']])) return;
      n++; out.push('  ' + (pname[code] || code) + ' · 일지 날짜 ' + (d.일시 || '-') + ' · 작성자 ' + who(r['작성자']) + ' · 만든 때 ' + String(_nowLike_(r['생성일시'])).slice(0, 16) + ' · 고친 때 ' + String(_nowLike_(r['수정일시'])).slice(0, 16) +
        (r['삭제일시'] ? ' · 지운 때 ' + String(_nowLike_(r['삭제일시'])).slice(0, 16) + ' (' + r['사유'] + ')' : '') + '\n      참석 ' + count(d.참여) + ' · 글자수 ' + String(r['데이터JSON'] || '').length);
    });
    if (!n) out.push('  없음');
  };
  drafts('[2] 임시저장(소그룹)', '임시저장');
  drafts('[3] 지워진 임시저장 백업', '삭제된임시저장백업');
  out.push('\n[4] 제출된 소그룹 일지(가족 프로그램이거나 ' + D + ' 에 만든 것)');
  var parts = {}; _rows_(_partSheet_()).forEach(function (p) { var k = String(p['세션ID']); (parts[k] = parts[k] || []).push(p); });
  var m = 0;
  _rows_(_sessionSheet_()).forEach(function (s) {
    var isFam = !!fam[String(s['프로그램코드'])];
    if (!((isFam && near([s['일시'], s['생성일시']])) || near([s['생성일시']]) && isFam || (isFam && String(_ymd_(s['일시'])) >= '2026-11-01'))) return;
    m++; out.push('  ' + s['세션ID'] + ' · ' + s['프로그램명'] + ' · 일시 ' + _ymd_(s['일시']) + ' · ' + (s['결재상태'] || '-') + ' · 작성자 ' + who(s['작성자']) + ' · 만든 때 ' + String(_nowLike_(s['생성일시'])).slice(0, 16) + '\n      참석 ' + count(parts[String(s['세션ID'])]) + ' · 참석자요약 글자수 ' + String(s['참석자요약'] || '').length);
  });
  if (!m) out.push('  없음');
  var text = out.join('\n'); Logger.log(text); return text;
}
