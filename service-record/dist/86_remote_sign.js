// ============================================================================
// 월별기록 원격 서명 — 직원 쪽 (2026-12-02, 사용자 확정)
//   배경: 직원이 상담하면서 '직원 피드백'까지 바로 쓰기 어렵다 → 피드백을 나중에 쓰고, 회원이 멀리서 폰(내 기록 앱)으로 서명한다.
//   흐름: 직원이 월별기록을 임시저장 → [회원 폰으로 서명 요청] → 회원이 내 기록 앱 '서명할 문서'에서 끝까지 읽고 서명(또는 서명하지 않겠다는 의사) →
//         직원이 그 임시저장을 열면 '서명 받음' → [제출](회원에게 서명 사실을 확인함 체크 필수).
//   사용자 결정: ① 비밀번호 재입력은 하지 않는다(앱에 들어올 때 이미 확인) ② 요청 7일 유효 ③ 원격 서명은 2026년에도 내용이 바뀌면 바로 무효
//     ④ 폰에는 문서 전체를 보여 준다 ⑤ 서명 거부는 쉽게 못 하게(회원 앱: 작은 링크·두 번 확인·이유 10자 이상, 서버: 거부는 '의사 접수'일 뿐 직원이 확인해 확정) ⑥ 월별기록만.
//   (2026-12-02 수정) 회원은 '일지 작성하기'(2026-12-09 일지 보기 메뉴 없어짐)에서 그 문서(서명용 미리보기 PDF)를 열어 **맨 아래**에서 서명한다 — 요청할 때 월별기록 양식 그대로 PDF 를 만들어 두고(`미리보기PDF_ID`, 회원 앱만 읽는다),
//     요청 취소·제출·정리 때 그 PDF 를 휴지통으로 보낸다. 직원 서명은 제출 때(미리보기에는 회원·직원 서명 모두 비어 있다).
//   (2026-12-11 사용자) 재사정·중간평가·연말평가도 같은 방식으로 받는다 — 결정 ⑥ '월별기록만'을 넓힘. 요청 한 줄에 '문서종류' 칸(빈 값 = 월별기록, 예전 줄).
//     월별기록은 회원·연도·월마다 하나, 나머지는 회원·연도·종류마다 하나(월 = 0) — 같은 문서는 해마다 하나(41_dup.js)라서.
//   기존 패드 서명(97_signpad.js '서명요청' 시트)과 별개의 시트 '원격서명요청' — 머리글은 ~/sunrising-member 와 같아야 한다(바꿀 땐 두 곳).
//   핵심 원칙: 서버가 제출 때 요청ID·회원·달·내용 해시를 직접 대조한다(패드 서명은 화면만 대조). 서명 해시는 saveISP 와 같은 _ispRowFor_ + _sigHash_ 로 만든다.
//   상태: 요청 → 서명완료 → 제출 / 거부의사(직원이 다시 열기 또는 서명 불가로 확정) / 취소 / 만료.
// ============================================================================
var _RS_HEAD_ = ['요청ID', '회원ID', '연도', '월', '상태', '요청직원ID', '요청직원명', '요청일시', '만료일시', '문서JSON', '내용해시', '서명', '서명일시', '거부이유', '거부일시', '임시ID', '제출일지ID', '취소일시', '취소사유', '미리보기PDF_ID', '문서종류'];
var _RS_DAYS_ = 7;
var _RS_CODE_ = '월별기록';
var _RS_CODES_ = ['월별기록', '재사정', '중간평가', '연말평가'];
function _rsCodeOf_(r) { return String(r['문서종류'] || '') || _RS_CODE_; }
function _rsMonthly_(code) { return String(code || _RS_CODE_) === _RS_CODE_; }

function _rsSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '원격서명요청', _RS_HEAD_); }
function _rsRows_() { return _rows_(_rsSheet_()).filter(function (r) { return r['요청ID']; }); }
function _rsById_(id) { id = String(id || ''); var hit = null; _rsRows_().forEach(function (r) { if (String(r['요청ID']) === id) hit = r; }); return hit; }
function _rsStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }
function _rsExpired_(r) { var e = _rsStr_(r['만료일시']); return !!e && e < _nowStr_(); }
// 아직 살아 있는 요청(요청·서명완료·거부의사 — 만료 전)
function _rsActive_(r) { var st = String(r['상태']); return ['요청', '서명완료', '거부의사'].indexOf(st) >= 0 && !_rsExpired_(r); }
// 같은 문서인가 — 회원·종류가 같고, 월별기록은 연도·월, 나머지는 연도까지 같으면(연도 null = 연도는 안 봄)
function _rsSameDoc_(r, 회원ID, 연도, 월, code) {
  code = String(code || _RS_CODE_);
  if (String(r['회원ID']).trim() !== String(회원ID).trim() || _rsCodeOf_(r) !== code) return false;
  if (연도 != null && Number(r['연도']) !== Number(연도)) return false;
  return !_rsMonthly_(code) || Number(r['월']) === Number(월);
}
// 원격 서명 대조용 해시 — 저장용 서명 해시(_sigHash_)에 PDF 에는 나오지만 그 해시에 빠진 목표 칸(수정목표·수정계획·수정지원필요·계획기존)을 더한다.
//   _sigHash_ 자체를 바꾸면 이미 저장된 문서의 해시가 달라져 2027년부터 서명이 지워지므로 원격 서명 요청·제출 대조에만 쓴다(2026-12-11 검토).
function _rsHash_(T, rowObj, data) {
  var parts = [_sigHash_(T, rowObj, data, true)];
  ['목표', '목표세트', '목표재수립', '신규목표'].forEach(function (k) {
    (data[k] || []).forEach(function (g) { if (g) parts.push(k + ':' + [g.수정목표, g.수정계획, g.수정지원필요, g.계획기존].map(function (x) { return String(x == null ? '' : x).trim(); }).join('|')); });
  });
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, parts.join('\n'), Utilities.Charset.UTF_8);
  return d.map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}
function _rsFind_(회원ID, 연도, 월, code) {
  var hit = null;
  _rsRows_().forEach(function (r) { if (_rsSameDoc_(r, 회원ID, 연도, 월, code) && _rsActive_(r)) hit = r; });
  return hit;
}

// 회원 폰에 보여 줄 문서 — 저장 줄(rowObj)과 목표에서 '이름 · 값' 쌍으로. 해시에 들어가는 내용과 같은 데서 만든다.
function _rsView_(T, rowObj, data) {
  var skip = ['member', 'meds', 'admissions', 'family', 'goals', 'monthgoals', 'midgoals', 'matrix', 'evalgoals', 'icfcompare', 'memberinfo', 'signature', 'categories'];
  var ver = String(rowObj['양식판'] || '').toLowerCase(), out = [];
  T.fields.forEach(function (f) {
    if (f.ver && ver && String(f.ver).toLowerCase() !== ver) return;
    if (f.t === 'section') { out.push({ 제목: String(f.label || f.k) }); return; }
    if (skip.indexOf(f.t) !== -1) return;
    var v = String(rowObj[f.k] == null ? '' : rowObj[f.k]).trim();
    if (!v) return;
    out.push({ 이름: String(f.label || f.k), 값: v, 회원: !!f.member, 피드백: /^직원피드백/.test(f.k) });          // 회원: 회원이 직접 쓴 칸(회원 앱이 '내가 쓴 내용'과 '직원이 정리한 내용'으로 나눠 보여 준다)
  });
  var goals = (data.목표세트 || []).filter(function (g) { return g && (String(g.목표 || '').trim() || String(g.계획 || '').trim()); }).map(function (g) {
    return { 영역: String(g.순위 || ''), 목표: String(g.목표 || ''), 계획: String(g.계획 || ''), 지원필요: String(g.지원필요 || ''), 달성도: String(g.달성도 == null ? '' : g.달성도) };
  });
  return { 칸: out, 목표: goals };
}

// 직원이 서명을 요청한다 — data = 작성 화면의 내용(저장 전 그대로). 요청할 때의 내용이 곧 회원이 읽고 서명하는 내용이다.
//   code = 문서 종류(월별기록·재사정·중간평가·연말평가, 없으면 월별기록 — 예전 화면 호환)
function requestRemoteSign(회원ID, data, draftId, code) {
  var g = _requireStaff_(); _requireMemberAccess_(회원ID);
  code = String(code || _RS_CODE_);
  if (_RS_CODES_.indexOf(code) < 0 || !ISP_TYPES[code]) return { success: false, message: '이 문서는 폰 서명을 받을 수 없습니다.' };
  data = data || {}; data.회원ID = String(회원ID || '').trim();
  var T = ISP_TYPES[code];
  if (!T.fields.some(function (f) { return f.t === 'signature'; })) return { success: false, message: '서명 칸이 없는 양식입니다.' };
  var gt = _maGate_(data.회원ID); if (gt.error) return { success: false, message: gt.error };
  var app = _maAppRow_(gt.id); if (!app || String(app['상태']) !== '사용') return { success: false, message: '내 기록 앱 사용을 시작한 회원에게만 요청할 수 있습니다.' };
  var member = getMember(data.회원ID); if (!member) return { success: false, message: '회원을 찾을 수 없습니다.' };
  var y = new Date().getFullYear(), m = _rsMonthly_(code) ? (Number(data.기록월) || 0) : 0;
  if (_rsMonthly_(code) && !m) return { success: false, message: '기록 월을 선택하세요.' };
  if (data.일지ID) {          // 이미 저장된 문서를 고쳐 서명받을 때 — 그 회원의 문서이고 내가 고칠 수 있어야 한다
    var exDoc = _ispRowById_(code, data.일지ID);
    if (!exDoc || String(exDoc['회원ID']).trim() !== data.회원ID) return { success: false, message: '문서를 찾을 수 없습니다.' };
    var den = _editDenied_(g, exDoc); if (den) return { success: false, message: den };
  } else if (!_rsMonthly_(code)) {          // 올해 같은 문서가 이미 있으면 그 문서를 열어 요청해야 한다(서명을 받고 나서 제출에서 막히지 않게)
    var dupP = {}; dupP[T.dateKey] = _todayYmd_();
    var dupR = _dupBlock_(g, 'isp:' + code, _dupWith_(data, dupP), ''); if (dupR) return dupR;
  }
  for (var i = 0; i < T.fields.length; i++) {
    var f = T.fields[i];
    if (f.req && f.t !== 'member' && f.t !== 'signature' && !String(data[f.k] || '').trim()) return { success: false, message: f.k + ' 을(를) 입력하세요. 서명할 내용이 다 쓰인 뒤에 요청합니다.' };
  }
  var authorId = _authorIdFor_(g, data), author = authorId ? _getEmployeeById_(authorId) : null;
  _mwAttach_(code, data, exDoc || null);          // 제출(saveISP)과 같은 값으로 해시를 만든다 — 회원 목표 점수는 서버가 요청 시트에서 붙인다
  var built = _ispRowFor_(code, T, data, member, authorId, author, data.일지ID || '');
  var hash = _rsHash_(T, built.rowObj, data);
  var doc = { 종류: code, 라벨: built.라벨, 회원명: member.이름, 연도: y, 월: m, 작성자명: author ? author.이름 : '', 내용: _rsView_(T, built.rowObj, data) };
  var docJson = JSON.stringify(doc);
  if (docJson.length > 45000) return { success: false, message: '문서가 너무 길어 원격 서명을 요청할 수 없습니다. 내용을 줄여 주세요.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var old = _rsFind_(gt.id, y, m, code);
    if (old) {          // 같은 회원·달의 살아 있는 요청은 하나 — 내용이 같으면 그대로 두고, 다르면 거절(취소 후 다시 요청)
      if (String(old['내용해시']) === hash && String(old['상태']) !== '거부의사') return { success: true, 요청ID: String(old['요청ID']), 상태: String(old['상태']), 이미있음: true };
      return { success: false, message: (_rsMonthly_(code) ? '이 달' : '올해 ' + code) + '에 이미 서명 요청이 있습니다(상태: ' + old['상태'] + '). 내용을 바꾸려면 먼저 그 요청을 취소하고 다시 요청하세요.' };
    }
    if (_rsMonthly_(code) && _mrFormalSame_(gt.id, { y: y, m: m }).length) return { success: false, message: '이 달 월별기록이 이미 제출되어 있습니다.' };
    var rid = 'RS' + Utilities.getUuid().replace(/-/g, '').slice(0, 14);
    // 서명용 미리보기 PDF — 그 문서 양식 그대로(서명 칸은 비워 둔다). 못 만들면 요청하지 않는다.
    var pv = null;
    try { var pobj = JSON.parse(JSON.stringify(built.rowObj)); pobj['일지ID'] = rid; pobj['회원서명'] = ''; pobj['직원서명'] = ''; pobj['회원서명방식'] = ''; pobj['회원서명일시'] = ''; pobj['서명입회직원'] = '';
      /* 재사정 목표는 저장 뒤에야 목표 시트에 생기므로 화면 목표를 그대로 싣는다 */ if (code === '재사정') pobj['__견본목표'] = (data.목표 || []).filter(function (x) { return x && (String(x.목표 || '').trim() || String(x.계획 || '').trim()); }).map(function (x) { return [x.순위 || '', x.목표 || '', x.계획 || '', x.지원필요 || '']; }); pv = renderPdf_(code, pobj, { noShare: true, 일지ID: rid, 회원명: member.이름, 회원ID: gt.id }); } catch (e) { pv = null; }
    if (!pv || !pv.fileId) return { success: false, message: '서명용 문서(PDF)를 만들지 못했습니다. 잠시 뒤에 다시 해 보세요.' };
    var exp = Utilities.formatDate(new Date(Date.now() + _RS_DAYS_ * 86400000), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    _addMissingCols_(_rsSheet_(), _RS_HEAD_);          // 예전 시트에 '문서종류' 칸이 없으면 붙인다(없으면 그 값이 버려져 월별기록으로 읽힌다)
    _append_(_rsSheet_(), { 요청ID: rid, 회원ID: gt.id, 연도: y, 월: m, 상태: '요청', 요청직원ID: gt.직원ID, 요청직원명: author ? author.이름 : '', 요청일시: _nowStr_(), 만료일시: exp, 문서JSON: docJson, 내용해시: hash, 임시ID: String(draftId || ''), 미리보기PDF_ID: pv.fileId, 문서종류: code });
    _maLogAdd_(gt.id, '원격서명요청', gt.직원ID, '', y + '-' + (_rsMonthly_(code) ? m : code));
    return { success: true, 요청ID: rid, 상태: '요청', 만료일시: exp };
  } finally { lock.releaseLock(); }
}

// 요청 상태 — 작성 화면이 그 회원·문서에 열려 있는 요청이 있는지 본다(서명 이미지는 싣지 않는다 — 용량)
function getRemoteSign(회원ID, 연도, 월, code) {
  _requireStaff_(); _requireMemberAccess_(회원ID);
  code = String(code || _RS_CODE_);
  var y = Number(연도) || new Date().getFullYear(), m = Number(String(월 == null ? '' : 월).replace(/\D/g, '')) || 0;
  var r = _rsFind_(회원ID, y, m, code); if (!r) return { 요청: null };
  return { 요청: { 요청ID: String(r['요청ID']), 상태: String(r['상태']), 요청일시: _rsStr_(r['요청일시']), 만료일시: _rsStr_(r['만료일시']), 서명일시: _rsStr_(r['서명일시']), 거부이유: String(r['거부이유'] || ''), 거부일시: _rsStr_(r['거부일시']), 요청직원명: String(r['요청직원명'] || '') } };
}

// 서명용 미리보기 PDF 를 휴지통으로(제출·취소·정리 때). 못 지워도 흐름을 막지 않는다.
function _rsTrashPreview_(r) { var id = String(r['미리보기PDF_ID'] || ''); if (id) safe_(function () { DriveApp.getFileById(id).setTrashed(true); }); }
function _rsChange_(요청ID, from, patch, 동작) {
  _requireStaff_();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _rsById_(요청ID); if (!r) return { success: false, message: '요청을 찾을 수 없습니다.' };
    var gt = _maGate_(r['회원ID']); if (gt.error) return { success: false, message: gt.error };
    if (from.indexOf(String(r['상태'])) < 0) return { success: false, message: '지금 상태(' + r['상태'] + ')에서는 할 수 없습니다. 새로 불러와 주세요.' };
    _updateRow_(_rsSheet_(), r._row, patch);
    if (patch['상태'] === '취소') _rsTrashPreview_(r);
    _maLogAdd_(gt.id, 동작, gt.직원ID, '', r['연도'] + '-' + (_rsMonthly_(_rsCodeOf_(r)) ? r['월'] : _rsCodeOf_(r)));
    return { success: true };
  } finally { lock.releaseLock(); }
}
function cancelRemoteSign(요청ID) { return _rsChange_(요청ID, ['요청', '서명완료', '거부의사'], { 상태: '취소', 취소일시: _nowStr_(), 취소사유: '직원 취소' }, '원격서명취소'); }
// 회원이 서명하지 않겠다는 의사를 남긴 요청을 직원이 다시 열어 회원이 서명할 수 있게 한다(내용은 그대로, 만료일 연장)
function reopenRemoteSign(요청ID) {
  var exp = Utilities.formatDate(new Date(Date.now() + _RS_DAYS_ * 86400000), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  return _rsChange_(요청ID, ['거부의사'], { 상태: '요청', 거부이유: '', 거부일시: '', 만료일시: exp }, '원격서명다시열기');
}

// ── 제출 때 서버가 대조 ─────────────────────────────────────────────────────────
// saveISP 가 제출 직전에 부른다. 맞으면 { 서명, 서명일시, 요청직원명 }, 아니면 { err }.
function _rsVerifyForSubmit_(요청ID, 회원ID, 월, hash, code) {
  code = String(code || _RS_CODE_);
  var r = _rsById_(요청ID);
  if (!r) return { err: '원격 서명 요청을 찾을 수 없습니다. 서명을 다시 받아 주세요.' };
  if (String(r['회원ID']).trim() !== String(회원ID).trim()) return { err: '다른 회원의 서명 요청입니다.' };
  if (_rsCodeOf_(r) !== code) return { err: '다른 문서의 서명 요청입니다.' };
  if (!_rsMonthly_(code) && Number(r['연도']) !== new Date().getFullYear()) return { err: '지난해에 받은 서명 요청입니다. 요청을 취소하고 다시 요청해 주세요.' };
  if (_rsMonthly_(code) && Number(r['월']) !== Number(월)) return { err: '다른 달의 서명 요청입니다.' };
  if (String(r['상태']) !== '서명완료') return { err: '회원이 아직 서명하지 않았거나 이미 처리된 요청입니다(상태: ' + r['상태'] + ').' };
  if (!_validSigUrl_(String(r['서명'] || ''))) return { err: '받은 서명 이미지가 올바르지 않습니다. 요청을 취소하고 다시 받아 주세요.' };
  if (String(r['내용해시']) !== hash) return { err: '서명을 받은 뒤 내용이 바뀌었습니다. 요청을 취소하고, 내용을 확인한 뒤 서명을 다시 요청해 주세요.' };
  return { 서명: String(r['서명']), 서명일시: _rsStr_(r['서명일시']), 요청직원명: String(r['요청직원명'] || '') };
}
// 다른 방식(패드·화면 서명·서명 불가)으로 제출됐을 때 — 그 회원·문서의 아직 살아 있는 요청(서명 전·거부의사)을 닫고 미리보기 PDF 를 지운다
function _rsCancelActiveFor_(회원ID, 월, exceptId, code) {
  var y = _rsMonthly_(code) ? null : new Date().getFullYear(), n = 0;
  _rsRows_().forEach(function (r) {
    if (_rsSameDoc_(r, 회원ID, y, 월, code) && String(r['요청ID']) !== String(exceptId || '') && _rsActive_(r)) { _rsCancel_(r, '다른 방식으로 제출'); n++; }
  });
  return n;
}
// 제출이 끝난 뒤 — 요청을 '제출'로 닫는다
function _rsMarkSubmitted_(요청ID, 일지ID) {
  var r = _rsById_(요청ID); if (!r) return false;
  _updateRow_(_rsSheet_(), r._row, { 상태: '제출', 제출일지ID: 일지ID }); _rsTrashPreview_(r);
  return true;
}

// ── 삭제 연결(85_member_write.js 와 같은 방식) ───────────────────────────────────
function _rsCancel_(r, 사유) { _updateRow_(_rsSheet_(), r._row, { 상태: '취소', 취소일시: _nowStr_(), 취소사유: 사유 }); _rsTrashPreview_(r); _maLogAdd_(String(r['회원ID']).trim(), '원격서명취소', '', '', 사유); }
// 제출된 문서를 지웠을 때 — 그 문서로 제출된 요청과 같은 문서(월별기록은 그 달, 나머지는 그 해)의 살아 있는 요청을 취소한다
function _rsOnDocDelete_(row, 일지ID, code) {
  code = String(code || _RS_CODE_);
  var 회원ID = String(row['회원ID'] || '').trim(), n = 0, y = null, m = 0; if (!회원ID) return 0;
  if (_rsMonthly_(code)) { var x = _mrYmOfRow_(row); if (!x.m) return 0; y = x.y || null; m = x.m; }
  else y = Number(row['평가연도']) || null;          // 재사정은 연도를 보지 않는다(재사정일과 요청한 해가 다를 수 있음)
  _rsRows_().forEach(function (r) {
    var mine = String(r['상태']) === '제출' && String(r['제출일지ID']) === String(일지ID) && _rsCodeOf_(r) === code;
    if (mine || ((y || !_rsMonthly_(code)) && _rsSameDoc_(r, 회원ID, y, m, code) && _rsActive_(r))) { _rsCancel_(r, code + ' 삭제'); n++; }
  });
  return n;
}
// 임시저장(월별기록·재사정·중간평가·연말평가)을 지웠을 때 — 그 임시저장으로 낸 요청(임시ID 일치)만 취소한다. 서명을 받은 요청이 임시저장 정리로 사라지지 않게 임시ID 가 있는 것만 본다.
function _rsOnDraftDelete_(draftId) {
  var id = String(draftId || ''), n = 0; if (!id) return 0;
  _rsRows_().forEach(function (r) { if (String(r['임시ID']) === id && _rsActive_(r)) { _rsCancel_(r, '임시저장 삭제'); n++; } });
  return n;
}

// 편집기용 — 만료·취소·제출된 요청의 서명용 미리보기 PDF 를 휴지통으로 보낸다(제출·취소 때 이미 지우지만 놓친 것 정리). 개인정보가 든 파일이 남지 않게 가끔 실행.
function 정리_원격서명미리보기() {
  _requireSuperAdmin_();
  var n = 0; _rsRows_().forEach(function (r) { if (String(r['미리보기PDF_ID']) && !_rsActive_(r)) { _rsTrashPreview_(r); n++; } });
  Logger.log('서명용 미리보기 PDF 정리: ' + n + '건'); return n;
}
