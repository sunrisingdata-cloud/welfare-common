// ============================================================================
// 같은 문서는 하나 (2026-11-27, 사용자 요청: 모든 일지에서 같은 문서가 임시저장·제출로 두 개 생기지 않게)
//   '같은 문서'의 기준(열쇠)
//     · 연 단위   : 초기면담 · 재사정 · 중간평가 · 연말평가 · 종결 및 사후관리 · 주치의 연락(연 1회)   → 회원 + 연도
//     · 월 단위   : 월별기록(회원 + 월) · 취업장방문(회원 + 취업장 + 월)
//     · 시간 단위 : 시작 시간 칸을 쓰는 모임 일지 → 모임 + 날짜 + 시작 시간
//     · 날짜 단위 : 소그룹(모임 + 날짜, 제목을 쓰면 제목까지, 회원별 모임이면 회원까지) · 전체회의(날짜) · 기타회의(회의명 + 날짜)
//                   가정방문 · 위기개입 · 온라인/오프라인상담 · 인턴십(회원 + 날짜) · 가족지원(회원 + 날짜 + 가족관계)
//   임시저장: 같은 사람의 같은 문서는 한 줄에 합친다(40_draft.js draftSave_).
//   제출: 이미 있는데 새 문서로(또는 회원·날짜를 바꿔) 내려 하면 막는다(_dupBlock_). 정말 두 번인 경우만 최고관리자가 data.중복허용 으로.
//   화면: 회원·날짜를 고르면 findSameDoc 으로 알려 주고 열기·이어 쓰기를 보여 준다.
// ============================================================================
var _DUP_YEAR_ = { 'ind:주치의연락': 1, 'ind:종결사후관리': 1 };          // isp 는 월별기록(월)을 뺀 전부가 연 단위

function _dupText_(v) { return String(v == null ? '' : v).replace(/\s+/g, '').trim(); }
function _dupDay_(v) { var s = String(_ymd_(v) || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
var _DUP_PROG_ = null;
function _dupProg_(code) {
  if (!_DUP_PROG_) { _DUP_PROG_ = {}; (getPrograms() || []).forEach(function (p) { _DUP_PROG_[String(p['프로그램코드'])] = p; }); }
  return _DUP_PROG_[String(code)] || null;
}
function _dupYes_(v) { return String(v || '').toUpperCase() === 'Y'; }
// 회원 한 사람씩 쓰는 모임(라벨에 회원 이름이 들어가거나 인턴십)은 참석 회원까지 같아야 같은 문서
function _dupByMember_(p) { return !!p && (String(p['라벨포맷'] || '').indexOf('{회원명}') >= 0 || _dupYes_(p['인턴십여부'])); }
function _dupParts_(list) { return (list || []).map(function (x) { return x ? String(x.회원ID || (x.직원ID ? '' : _dupText_(x.회원명)) || '') : ''; }).filter(String).sort().join(','); }

// kind = 'session:<프로그램코드>' | 'meeting:<전체|기타>' | 'ind:<종류>' | 'isp:<종류>', d = 화면 내용 또는 시트 한 줄. 아직 정해지지 않았으면 ''.
function _dupKey_(kind, d) {
  kind = String(kind || ''); d = d || {};
  var i = kind.indexOf(':'); if (i < 0) return '';
  var pre = kind.slice(0, i), code = kind.slice(i + 1), member = String(d.회원ID || '').trim(), day, y;
  if (pre === 'session') {
    var p = _dupProg_(code); day = _dupDay_(d.일시); if (!p || !day) return '';
    var parts = [kind, day];
    if (_dupYes_(p['제목여부'])) { if (!_dupText_(d.제목)) return ''; parts.push(_dupText_(d.제목)); }
    if (_dupByMember_(p)) { var who = _dupParts_(d.참여); if (!who) return ''; parts.push(who); }
    if (_dupYes_(p['F_시간']) && _hhmm_(d.시작시간)) parts.push(_hhmm_(d.시작시간));
    return parts.join('|');
  }
  if (pre === 'meeting') {
    day = _dupDay_(d.일시); if (!day) return '';
    if (code === '기타') return _dupText_(d.회의명) ? [kind, day, _dupText_(d.회의명)].join('|') : '';
    return [kind, day].join('|');
  }
  if (pre === 'plan') {          // 사업 계획서·평가서 — 구분 + 연도 + 사업키(87_plan_eval.js, 2026-12-03). 새 판은 같은 열쇠의 다른 판이라 87 쪽 _peDupCheck_ 가 따로 판단한다
    y = Number(d.연도) || 0; var pk = String(d.사업키 || _peKey_(d.사업명)); return y && pk ? [kind, y, pk].join('|') : '';
  }
  if (!member) return '';
  if (pre === 'isp') {
    var def = ISP_TYPES[code]; if (!def) return '';
    day = _dupDay_(d[def.dateKey]);
    if (code === '월별기록') {
      var base = day || _dupDay_(d.기록일);
      var mo = Number(String(d.기록월 == null ? '' : d.기록월).replace(/\D/g, '')) || Number(base.slice(5, 7)) || 0;
      y = Number(d.기록연도) || Number(base.slice(0, 4)) || 0;
      return mo && y ? [kind, member, y, mo].join('|') : '';
    }
    y = Number(day.slice(0, 4)) || Number(d.평가연도) || 0;
    return y ? [kind, member, y].join('|') : '';
  }
  if (pre === 'ind') {
    if (code === '취업장방문') {
      var ws = String(d.취업장코드 || d.취업장 || ''), v = _dupDay_(d.방문일);
      var yy = Number(d.년) || Number(v.slice(0, 4)) || 0, mm = Number(d.월) || Number(v.slice(5, 7)) || 0;
      return ws && yy && mm ? [kind, member, ws, yy, mm].join('|') : '';
    }
    day = _dupDay_(code === '종결사후관리' ? d.종결일 : d.일시); if (!day) return '';
    if (_DUP_YEAR_[kind]) return [kind, member, day.slice(0, 4)].join('|');
    if (code === '가족지원') return [kind, member, day, _dupText_(d.가족관계)].join('|');
    return [kind, member, day].join('|');
  }
  return '';
}

// 그 종류의 제출 문서 줄들 → { idKey, rows }
function _dupRows_(kind) {
  var i = kind.indexOf(':'), pre = kind.slice(0, i), code = kind.slice(i + 1);
  if (pre === 'session') {
    var rows = _rows_(_sessionSheet_()).filter(function (r) { return r['세션ID'] && String(r['프로그램코드']) === code; });
    if (_dupByMember_(_dupProg_(code))) {
      var by = {}; _rows_(_partSheet_()).forEach(function (x) { var k = String(x['세션ID']); (by[k] = by[k] || []).push(x); });
      rows.forEach(function (r) { r.참여 = by[String(r['세션ID'])] || []; });
    }
    return { idKey: '세션ID', rows: rows };
  }
  if (pre === 'meeting') return { idKey: '회의ID', rows: _MEET_[code] ? _rows_(_meetSheet_(code)).filter(function (r) { return r['회의ID']; }) : [] };
  if (pre === 'isp') return { idKey: '일지ID', rows: ISP_TYPES[code] ? _rowsSkip_(_ispSheet_(code), _ISP_HEAVY_).filter(function (r) { return r['일지ID']; }) : [] };          // 서명 그림 칸은 읽지 않는다(_ispRows_ 는 저장 잠금을 건드릴 수 있어 쓰지 않는다)
  if (pre === 'ind') {
    var ind = IND_TYPES[code] ? _rows_(_indSheet_(code)).filter(function (r) { return r['일지ID']; }) : [];
    if (code === '취업장방문') ind = ind.filter(function (r) { return _wvmIsMonth_(r) && !/^회수/.test(String(r['결재상태'] || '')); });          // 옛 '방문 한 번 = 한 문서' 기록은 겹침 판단에서 뺀다
    return { idKey: '일지ID', rows: ind };
  }
  if (pre === 'plan') return { idKey: '문서ID', rows: _rows_(_peSheet_()).filter(function (r) { return r['문서ID'] && String(r['구분']) === code && String(r['대체됨']) !== 'Y'; }) };
  return { idKey: '일지ID', rows: [] };
}
function _dupDateText_(kind, r) {
  var i = kind.indexOf(':'), pre = kind.slice(0, i), code = kind.slice(i + 1);
  if (pre === 'plan') return r['연도'] + '년' + (Number(r['판']) > 1 ? ' 판 ' + r['판'] : '');
  if (kind === 'isp:월별기록') { var m = _mrYmOfRow_(r); return m.y + '년 ' + m.m + '월'; }
  if (kind === 'ind:취업장방문') return r['년'] + '년 ' + r['월'] + '월';
  var k = pre === 'isp' ? (ISP_TYPES[code] || {}).dateKey : code === '종결사후관리' ? '종결일' : '일시';
  var t = pre === 'session' && _hhmm_(r['시작시간']) ? ' ' + _hhmm_(r['시작시간']) : '';
  return (_dupDay_(r[k]) || '날짜 없음') + t;
}
// 같은 열쇠의 제출 문서들(최근 것부터)
//   rowsR(선택): 이미 읽은 _dupRows_(kind) 결과 — 주면 다시 읽지 않는다.
function _dupFormal_(kind, data, exceptId, rowsR) {
  var key = _dupKey_(kind, data); if (!key) return [];
  var R = rowsR || _dupRows_(kind);
  return R.rows.filter(function (r) { return String(r[R.idKey]) !== String(exceptId || '') && _dupKey_(kind, r) === key; })
    .map(function (r) { return { id: String(r[R.idKey]), 일자: _dupDateText_(kind, r), 결재상태: String(r['결재상태'] || ''), 작성자: String(r['작성자'] == null ? '' : r['작성자']), 작성자명: String(r['작성자명'] || ''), raw: r }; })
    .reverse();
}
// 제출 직전 검사(저장 잠금 안에서 부른다). 막아야 하면 화면에 돌려줄 객체, 아니면 null.
//   id 가 있으면(기존 문서 수정) 회원·날짜를 바꿔 다른 문서와 겹치게 된 경우만 막는다 — 이미 두 개 있는 옛 문서는 계속 고칠 수 있다.
function _dupBlock_(g, kind, data, id) {
  if (data && data.중복허용 === true && g && g.superAdmin) return null;
  var key = _dupKey_(kind, data); if (!key) return null;
  var R = null;
  if (id) {
    R = _dupRows_(kind); var old = R.rows.filter(function (r) { return String(r[R.idKey]) === String(id); })[0];
    if (old && _dupKey_(kind, old) === key) return null;
  }
  var list = _dupFormal_(kind, data, id, R); if (!list.length) return null;
  var x = list[0], name = x.작성자명 || ((safe_(function () { return _getEmployeeById_(x.작성자); }) || {}).이름) || '';
  return { success: false, existingId: x.id, message: '같은 일지가 이미 있습니다 (' + x.일자 + (x.결재상태 ? ' · ' + x.결재상태 : '') + (name ? ' · 작성 ' + name : '') + ').\n새 문서로 또 만들 수 없습니다. ' + (g && !g.superAdmin && g.employee && String(x.작성자 || '') !== String(g.employee.직원ID || '') ? '쓴 사람' + (name ? '(' + name + ')' : '') + '에게 고쳐 달라고 요청해 주세요.' : '목록에서 그 일지를 열어 고쳐 주세요.') };
}
function _dupWith_(data, patch) { var o = {}; Object.keys(data || {}).forEach(function (k) { o[k] = data[k]; }); Object.keys(patch).forEach(function (k) { if (o[k] == null || o[k] === '') o[k] = patch[k]; }); return o; }

// 화면용 — 지금 쓰려는 것과 같은 문서(제출한 것·임시저장)가 있는지
function findSameDoc(kind, data, draftId) {
  var g = _requireStaff_();
  kind = String(kind || ''); data = data || {};
  var out = { formal: [], drafts: [] };
  if (!/^(session|meeting|isp|short|ind|plan):[^:\s]+$/.test(kind)) return out;
  var key = _dupKey_(kind, data); if (!key) return out;
  var me = String((g.employee || {}).직원ID || ''), personal = /^(isp|short|ind):/.test(kind);
  out.formal = _dupFormal_(kind, data, '').slice(0, 5).map(function (x) {
    var see = kind.indexOf('plan:') === 0 ? _peVisible_(g, x.raw) : docVisible_(g, x.raw) && (g.superAdmin || !personal || canViewIndividual(me, x.raw['회원ID']));
    var name = x.작성자명 || ((safe_(function () { return _getEmployeeById_(x.작성자); }) || {}).이름) || '';
    return { id: x.id, 일자: x.일자, 결재상태: x.결재상태, 작성자명: name, 열람: !!see };
  });
  var mine = _draftOwnerIds_(g);
  _rows_(_draftSheet_()).forEach(function (r) {
    if (String(r['일지종류']) !== kind || String(r['임시ID']) === String(draftId || '') || out.drafts.length >= 5) return;
    var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) { return; }
    if (d.일지ID || d.세션ID || d.회의ID || _dupKey_(kind, d) !== key) return;
    var owner = String(r['작성자']), own = mine.indexOf(owner) >= 0;
    out.drafts.push({ draftId: own ? String(r['임시ID']) : '', 내것: own, 작성자명: own ? '' : (((safe_(function () { return _getEmployeeById_(owner); }) || {}).이름) || '다른 직원'), 수정일시: String(_nowLike_(r['수정일시']) || '').slice(0, 16) });
  });
  return out;
}

// 이미 생겨 있는 중복 찾기(읽기만 함). 로그에는 이름·제목을 찍지 않는다(종류·문서번호만).
function 점검_중복일지() {
  _requireSuperAdmin_();
  var kinds = [], out = ['■ 이미 두 개 이상 있는 같은 일지 — 읽기만 함(아무것도 지우지 않음)'], total = 0;
  (getPrograms() || []).forEach(function (p) { if (p['프로그램코드']) kinds.push('session:' + p['프로그램코드']); });
  kinds.push('meeting:전체', 'meeting:기타', 'plan:계획서', 'plan:평가서');
  Object.keys(ISP_TYPES).forEach(function (c) { kinds.push('isp:' + c); });
  Object.keys(IND_TYPES).forEach(function (c) { kinds.push('ind:' + c); });
  kinds.forEach(function (kind) {
    var R; try { R = _dupRows_(kind); } catch (e) { return; }
    var by = {}; R.rows.forEach(function (r) { var k = _dupKey_(kind, r); if (k) (by[k] = by[k] || []).push(r); });
    var dups = Object.keys(by).filter(function (k) { return by[k].length > 1; }); if (!dups.length) return;
    var label = kind.indexOf('session:') === 0 ? '소그룹 ' + kind.slice(8) + ' ' + ((_dupProg_(kind.slice(8)) || {})['프로그램명'] || '') : kind;
    out.push('', '· ' + label + ' — ' + dups.length + '묶음');
    dups.slice(0, 30).forEach(function (k) {
      total++;
      out.push('    ' + by[k].map(function (r) { return r[R.idKey] + '(' + _dupDateText_(kind, r) + ', ' + (r['결재상태'] || '-') + ', ' + r['작성자'] + ')'; }).join(' / ') + (r0_(by[k]) ? ' · ' + r0_(by[k]) : ''));
    });
    if (dups.length > 30) out.push('    … 외 ' + (dups.length - 30) + '묶음');
  });
  function r0_(list) { return list[0]['회원ID'] ? list[0]['회원ID'] : ''; }
  var dk = {}; _rows_(_draftSheet_()).forEach(function (r) { var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) { return; } var k = _draftKeyOf_(r['일지종류'], d); if (k) { k = r['작성자'] + '#' + k; dk[k] = (dk[k] || []); dk[k].push(r); } });
  var dd = Object.keys(dk).filter(function (k) { return dk[k].length > 1; });
  out.push('', '· 임시저장(같은 사람의 같은 문서가 두 줄 이상) — ' + dd.length + '묶음');
  dd.slice(0, 30).forEach(function (k) { out.push('    ' + dk[k][0]['일지종류'] + ' · 작성자 ' + dk[k][0]['작성자'] + ' · ' + dk[k].length + '줄 (' + dk[k].map(function (r) { return String(_nowLike_(r['수정일시'])).slice(0, 10); }).join(', ') + ')'); });
  out.push('', '합계: 제출 문서 ' + total + '묶음 · 임시저장 ' + dd.length + '묶음', '※ 지울 문서는 앱에서 열어 [삭제] 하세요.');
  var text = out.join('\n'); Logger.log(text); return text;
}
