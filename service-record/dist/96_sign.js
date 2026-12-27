// ─────────────────────────────────────────────────────────────────────────────
// 서명 (월별기록·재사정·중간평가·연말평가, 2026-10)
//   직원과 회원이 화면의 서명패드로 직접 서명한다. 서명은 PNG 를 base64 글자("data:image/png;base64,…")로
//   그 문서 행의 칸에 그대로 저장한다(드라이브 파일을 따로 만들지 않아 권한 문제가 없고, 인쇄(PDF)에도 바로 넣는다).
//   · 회원 서명 방식은 '화면'(서명패드) 또는 '불가'(사유: 취업 중 온라인 상담 / 거부 / 기타(내용)) 두 가지뿐이다.
//     종이 서명·직원 대리 서명은 없다.
//   · **등록 서명**(직원서명 시트, 직원당 한 줄)은 **인사급여 앱 인사정보 › 직원상세정보**에서 인사 담당자가 등록한다(2026-11-28, sunrising-hr 43_signature.js 가 이 시트에 쓴다 — 시트 위치·머리글을 바꾸지 말 것). 직원이 직접 등록하지 않는다. 결재칸과 자원봉사 피드백에 쓰인다.
//     (아래 saveStaffSignature(s)·getStaffSignatureStatus 는 예전 서비스기록 화면용 — 지금 화면에서는 부르지 않는다)
//   · **월별기록·재사정·중간평가·연말평가(ISP)** 의 직원 서명란은 직원이 그 자리에서 직접 서명해도 되고(그 문서에만 남음), 서명하지 않으면 등록 서명이 자동으로 쓰인다.
//   · 회원이 서명한 뒤 내용을 고치면 그 서명은 무효가 된다 — 서명할 때의 내용 요약(해시)을 같이 저장해 두고,
//     다시 저장할 때 내용이 달라졌으면 서명을 지운다(연말평가는 서명 없이 제출이 안 되므로 다시 받아야 한다).
//   · 서명 방식·시각·입회 직원(작성 직원)을 문서에 같이 남긴다.
//   · 연말평가는 직원 서명 + (회원 서명 또는 서명 불가 사유)가 있어야 제출된다. 나머지 셋은 서명 없이도 제출할 수 있다.
// ─────────────────────────────────────────────────────────────────────────────
// (_SIG_CODES_ · _SIG_COLS_ 는 96_isp.js 맨 위에 있다 — 시트 머리글 목록을 파일이 로드될 때 바로 만들어서, 이 파일보다 먼저 있어야 한다)
var _SIG_MAX_ = 45000;   // 시트 셀 한 칸 한도(5만 자) 아래로
var _SIG_REASONS_ = ['취업 중 온라인 상담', '거부', '기타'];

function _validSigUrl_(s) {
  return typeof s === 'string' && s.length > 40 && s.length <= _SIG_MAX_ && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(s);
}

// ── 직원 서명 등록 ──────────────────────────────────────────────────────────
// 직원명부에 없는 옛 직원(앱시트 때 일지를 쓴 사람) — 이전한 일지의 작성자 칸에만 나오므로 서명도 이 코드로 등록할 수 있게 한다.
var _SIG_OLD_STAFF_ = {}; // 공용판: 기관 고유 옛 직원 목록은 넣지 않는다(필요하면 기관이 직접 채움)
function _staffSigSheet_() { return _ensureSheet_(_ss_('기초정보_SS_ID'), '직원서명', ['직원ID', '서명', '등록일시']); }
function _staffSigOf_(직원ID) {
  if (!직원ID) return '';
  var rows = _rows_(_staffSigSheet_());
  for (var i = 0; i < rows.length; i++) if (String(rows[i]['직원ID']) === String(직원ID)) return String(rows[i]['서명'] || '');
  return '';
}
// 내 서명 불러오기 — 직원명부에 매칭된 본인 것만. (최고관리자 중 직원명부에 없는 계정은 화면이 넘긴 직원ID 를 쓴다)
function getMySignature(직원ID) {
  var g = _requireStaff_();
  var id = g.employee ? g.employee.직원ID : String(직원ID || '');
  return { success: true, 서명: _staffSigOf_(id) };
}
// 서명 한 건 저장(직원서명 시트 — 직원당 한 줄). 본인 등록과 관리자 대리 등록이 같이 쓴다.
function _saveStaffSig_(id, 서명) {
  if (!id) return { success: false, message: '직원 정보를 확인할 수 없습니다.' };
  if (!_validSigUrl_(서명)) return { success: false, message: '서명 이미지가 올바르지 않거나 너무 큽니다. 다시 서명해주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _staffSigSheet_(), rows = _rows_(sh), hit = null;
    for (var i = 0; i < rows.length; i++) if (String(rows[i]['직원ID']) === String(id)) { hit = rows[i]; break; }
    var vals = [id, 서명, _nowStr_()];
    if (hit) sh.getRange(hit._row, 1, 1, 3).setValues([vals]); else sh.appendRow(vals);
  } finally { lock.releaseLock(); }
  return { success: true };
}
// 직원이 직접 등록하는 길은 닫았다(서명은 관리자가 일괄 등록). 예전 화면(캐시)이 부르면 안내만 돌려준다.
function saveMySignature(서명, 직원ID) {
  _requireStaff_();
  return { success: false, message: '서명은 인사급여(인사정보 › 직원상세정보)에서 등록합니다. 등록이나 변경은 인사 담당자에게 요청해 주세요.' };
}

// ── 관리자(데이터 계정)용 — 직원이 종이에 쓴 서명을 스캔·촬영한 이미지를 대신 등록하고, 등록 현황을 본다 ──
function saveStaffSignature(직원ID, 서명) {
  _requireSuperAdmin_();
  var emp = safe_(function () { return _getEmployeeById_(String(직원ID || '')); });
  if (!emp || emp._error || !emp.직원ID) { if (_SIG_OLD_STAFF_[String(직원ID || '')]) return _saveStaffSig_(String(직원ID), 서명); return { success: false, message: '직원명부에서 직원을 찾을 수 없습니다.' }; }
  return _saveStaffSig_(String(emp.직원ID), 서명);
}
// 여러 직원 서명을 한 번에 등록 — items: [{직원ID, 서명}]. 한 번에 최대 8건(요청 크기), 건별 결과를 돌려준다.
function saveStaffSignatures(items) {
  _requireSuperAdmin_();
  var list = Array.isArray(items) ? items.slice(0, 8) : [];
  return { success: true, 결과: list.map(function (it) {
    var id = String((it && it.직원ID) || '');
    var emp = safe_(function () { return _getEmployeeById_(id); });
    var oldOk = (!emp || emp._error || !emp.직원ID) && !!_SIG_OLD_STAFF_[id];
    if ((!emp || emp._error || !emp.직원ID) && !oldOk) return { 직원ID: id, success: false, message: '직원명부에서 직원을 찾을 수 없습니다.' };
    var r = _saveStaffSig_(oldOk ? id : String(emp.직원ID), it.서명);
    return { 직원ID: id, success: !!r.success, message: r.message || '' };
  }) };
}
function getStaffSignature(직원ID) {
  _requireSuperAdmin_();
  return { success: true, 서명: _staffSigOf_(String(직원ID || '')) };
}
// 직원별 등록 여부와 등록일시(이미지는 싣지 않는다 — 용량)
function getStaffSignatureStatus() {
  _requireSuperAdmin_();
  var out = {};
  _rows_(_staffSigSheet_()).forEach(function (r) {
    if (String(r['서명'] || '').length > 40) {
      var v = r['등록일시'];
      out[String(r['직원ID'])] = v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (String(v || '').slice(0, 16) || '등록됨');   // Date 가 응답에 섞이면 화면으로 못 간다
    }
  });
  return { success: true, 상태: out, 옛직원: Object.keys(_SIG_OLD_STAFF_).map(function (k) { return { 직원ID: k, 이름: _SIG_OLD_STAFF_[k], 팀: '옛 직원' }; }) };
}

// 저장된 문서에 서명이 빠졌는지(2026-11-11) — '' = 갖췄음 / '회원 서명' / '직원 서명' / '회원·직원 서명'. 서명 불가 표시는 회원 서명을 받은 것으로 본다. 월별기록·연말평가 목록 표시와 내 대시보드 알림이 쓴다.
function _sigMissing_(r) {
  var img = function (v) { return v === _SIG_MARK_ || String(v == null ? '' : v).length > 40; };          // _SIG_MARK_ = 목록용 가벼운 읽기의 '서명 있음' 표시(96_isp.js)
  var m = img(r['회원서명']) || String(r['회원서명방식'] || '') === '불가', s = img(r['직원서명']);
  return (m && s) ? '' : (!m && !s) ? '회원·직원 서명' : (m ? '직원 서명' : '회원 서명');
}

// ── 저장 때 서명 반영 ───────────────────────────────────────────────────────
// 문서 내용의 요약(해시) — 저장된 칸 값(서버가 합친 최종 글자)과 목표 목록의 핵심 칸으로 만든다.
//   noCats=true 면 '구분'(자동 판정 칸 — 저장할 때마다 그때의 회원 정보로 다시 계산되어, 고치지 않아도 값이 바뀔 수 있다)을 뺀다(2026-11-11). 예전에 저장된 해시는 구분을 넣어 만든 것이라 비교는 두 방식 모두 한다.
function _sigHash_(T, rowObj, data, noCats) {
  var skip = ['section', 'member', 'meds', 'admissions', 'family', 'goals', 'monthgoals', 'midgoals', 'matrix', 'evalgoals', 'icfcompare', 'memberinfo', 'signature'];
  if (noCats) skip.push('categories');
  var parts = [];
  T.fields.forEach(function (f) {
    if (skip.indexOf(f.t) !== -1) return;
    if (f.t === 'recovery' && !String(rowObj[f.k] == null ? '' : rowObj[f.k]).trim()) return;          // 2026-12-10 새 칸 — 비어 있으면 예전 문서의 요약값이 그대로 같게
    parts.push(f.k + '=' + String(rowObj[f.k] == null ? '' : rowObj[f.k]).trim());
  });
  ['목표', '목표세트', '목표재수립', '신규목표'].forEach(function (k) {
    (data[k] || []).forEach(function (g) {
      parts.push(k + ':' + [g.순위, g.목표, g.목표기존, g.계획, g.지원필요, g.평가결과, g.달성도, g.달성률]
        .map(function (x) { return String(x == null ? '' : x).trim(); }).join('|'));
      var ag = [g.회원달성도, g.회원달성률, g.합의이유].map(function (x) { return String(x == null ? '' : x).trim(); });
      if (ag.join('')) parts.push(k + '합의:' + ag.join('|'));          // 2026-12-18 회원 점수·합의 이유 — 비어 있으면 넣지 않아 예전 문서의 요약값이 그대로 같게
    });
  });
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, parts.join('\n'), Utilities.Charset.UTF_8);
  return d.map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}

// rowObj 에 서명 칸을 채운다. { err: 막아야 할 문제 문구(없으면 ''), notice: 알려줄 안내(없으면 '') } 를 돌려준다.
//   existing = 이미 저장돼 있던 같은 일지 행(없으면 null)
// 서명 뒤 내용 수정 시 회원 서명을 유지하는 해(2026-11-12 사용자 결정) — 2027년부터는 지운다. 화면(index.html _ispSet)도 같은 해를 쓴다.
function _sigKeepOnEdit_() { return new Date().getFullYear() <= 2026; }
function _applySignature_(code, T, data, existing, authorId, authorName, rowObj) {
  var hashOld = _sigHash_(T, rowObj, data), hash = _sigHash_(T, rowObj, data, true);          // hash = 앞으로 저장하는 해시(구분 제외), hashOld = 예전 방식(구분 포함) — 저장돼 있던 해시와 비교할 때 둘 다 본다
  var prev = existing || {};
  var inMember = String(data.회원서명 || ''), method = String(data.회원서명방식 || ''), reason = String(data.서명불가사유 || '').trim(), msg = '';
  var 일시 = String(prev['회원서명일시'] || ''), 입회 = String(prev['서명입회직원'] || ''), 해시 = String(prev['서명내용해시'] || '');
  // 옛 앱시트에서 옮겨 온 문서(이전ID 있음)는 올해(2026년)까지 직원이 고쳐도 회원 서명을 지우지 않는다(2026-11-11 사용자 결정). 화면이 서명을 비워 보내도 되살린다.
  var migrated = !!String(prev['이전ID'] || '').trim() && new Date().getFullYear() <= 2026;
  if (!inMember && migrated && !method && !reason && _validSigUrl_(String(prev['회원서명'] || ''))) inMember = String(prev['회원서명']);
  // 원격 서명(86_remote_sign.js, 2026-12-02): 회원이 폰으로 한 서명을 요청 시트에서 가져온다. 서버가 요청ID·회원·달·내용 해시를 직접 대조하고, 직원은 회원에게 서명 사실을 확인했다는 체크가 필요하다.
  var rsId = _RS_CODES_.indexOf(code) >= 0 ? String(data.원격서명요청ID || '') : '', remote = false;          // 재사정·중간평가·연말평가도(2026-12-11)
  if (rsId) {
    if (!data.원격확인) return { err: '회원에게 서명했는지 확인(전화 또는 대면)한 뒤 확인 칸을 체크해 주세요.', notice: '' };
    var rv = _rsVerifyForSubmit_(rsId, data.회원ID, data.기록월, _rsHash_(T, rowObj, data), code);          // 원격 서명은 목표 수정 칸까지 대조(86_remote_sign.js _rsHash_)
    if (rv.err) return { err: rv.err, notice: '' };
    inMember = rv.서명; method = '원격'; reason = ''; 일시 = rv.서명일시 || _nowStr_(); 입회 = rv.요청직원명 || authorName || ''; 해시 = hash; remote = true;
  }
  if (inMember && !remote) {
    if (!_validSigUrl_(inMember)) return { err: '회원 서명 이미지가 올바르지 않거나 너무 큽니다. 다시 서명해주세요.', notice: '' };
    var wasRemote = String(prev['회원서명방식'] || '') === '원격' && inMember === String(prev['회원서명'] || '');
    method = wasRemote ? '원격' : '화면'; reason = '';
    var isNew = inMember !== String(prev['회원서명'] || '');
    if (isNew) { 일시 = _nowStr_(); 입회 = authorName || ''; 해시 = hash; }
    // 서명 뒤에 내용을 고치면 그 서명은 지운다 — 단 **2026년은 예외**(2026-11-12 사용자 결정: 올해는 앱시트에서 앱스스크립트로 넘어온 해라 일시적으로 허용, **2027년부터는 지운다**).
    //   예외인 해에는 지우지 않고, 서명 때의 내용 해시를 지금 내용으로 갱신해 둔다(2027년이 되어 처음 고칠 때 올해 고친 것까지 소급해 지우지 않도록).
    if (!isNew && 해시 && 해시 !== hash && 해시 !== hashOld && !migrated) {
      if (_sigKeepOnEdit_() && !wasRemote) { 해시 = hash; }          // 원격 서명은 2026년에도 내용이 바뀌면 바로 무효(2026-12-02 사용자 결정)
      else { inMember = ''; method = ''; 일시 = ''; 입회 = ''; 해시 = ''; msg = '내용이 바뀌어 회원 서명이 지워졌습니다. 다시 서명을 받아주세요.'; }
    }
  }
  if (!inMember) {
    if (method === '불가') {
      if (_SIG_REASONS_.indexOf(reason.replace(/\(.*\)$/, '')) === -1 && reason.indexOf('기타') !== 0) return { err: '서명 불가 사유를 선택하세요.', notice: '' };
      if (reason === '기타') return { err: '기타 사유의 내용을 적어주세요.', notice: '' };
      if (일시 === '' || String(prev['서명불가사유'] || '') !== reason || String(prev['회원서명방식'] || '') !== '불가') { 일시 = _nowStr_(); 입회 = authorName || ''; }
      해시 = '';
    } else { method = ''; reason = ''; 일시 = ''; 입회 = ''; 해시 = ''; }
  }

  // 직원 서명 — 이 문서에 직원이 직접 한 서명 > 관리자가 등록해 둔 서명 > 이미 저장돼 있던 문서의 서명. (직접 한 서명은 이 문서에만 남고 등록 서명을 바꾸지 않는다)
  var staff = String(data.직원서명 || '');
  if (!staff) staff = _staffSigOf_(authorId);
  if (!staff && _validSigUrl_(String(prev['직원서명'] || ''))) staff = String(prev['직원서명']);
  if (staff && !_validSigUrl_(staff)) return { err: '직원 서명 이미지가 올바르지 않거나 너무 큽니다. 다시 서명해주세요.', notice: '' };

  if (code === '연말평가' || (code === '중간평가' && (_mwYearOfRow_(code, data) || new Date().getFullYear()) >= 2027) || (code === '월별기록' && T.fields.some(function (f) { return f.t === 'signature'; }))) {          // 중간평가는 2027년 문서부터 서명 필수(2026-12-18 사용자 결정)          // 월별기록도 서명 필수(2026-11-11 사용자: 원래 필수) — 직원 서명 + (회원 서명 또는 서명 불가 사유). 임시저장에는 적용하지 않는다.
    if (!staff) return { err: '직원 서명이 필요합니다. 서명란에서 서명해주세요.', notice: '' };
    if (!inMember && method !== '불가') return { err: msg || '회원 서명이 필요합니다. 회원이 서명하거나 서명 불가 사유를 선택해주세요.', notice: '' };
  }

  rowObj['회원서명'] = inMember; rowObj['직원서명'] = staff; rowObj['회원서명방식'] = method;
  rowObj['서명불가사유'] = reason; rowObj['회원서명일시'] = 일시; rowObj['서명입회직원'] = 입회; rowObj['서명내용해시'] = 해시;
  rowObj['서명보유'] = _sigFlag_(inMember, staff);          // 목록이 그림 없이 서명 여부를 알게(2026-11-18)
  return { err: '', notice: msg };
}
