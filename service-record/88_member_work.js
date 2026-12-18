// ============================================================================
// 회원 업무 앱('회원 업무', 별도 앱 ~/sunrising-member-work) — 직원 쪽 (2026-12-07, 사용자 확정)
//   회원이 기관 PC 에서 소그룹 일지·전체회의록·기타회의록을 직접 써 보내면(로그인·비밀번호 없음 — 직원이 등록해 둔 PC 면 누구나 쓴다, 나중에 바뀔 수 있음)
//   직원이 서비스기록의 소그룹모임 일지·회의록 목록 위 안내에서 열어 평소 작성 화면에 채우고, 확인·보완해 제출하면 '반영'이 된다.
//   두 앱은 같은 스프레드시트의 시트 3장으로만 만난다(머리글은 ~/sunrising-member-work/00_config.js 와 같아야 함 — 바꿀 땐 두 곳):
//     업무PC(등록된 PC: 토큰 지문만) · 업무PC코드(PC 등록용 1회용 6자리 코드, 15분) · 회원업무작성(회원이 쓴 글: 쓰는 중 → 보냄 → 반영 / 취소)
//   직원이 하는 일(전 직원 — 사용자 결정): PC 등록 코드 만들기 · 등록된 PC 보기(최종 접속) · 즉시 끊기 · 받은 글 열기 · 취소. 이용 시간은 평일 08~19시(회원 업무 앱 서버가 거절).
//   로그에 회원 이름을 찍지 않는다(ID 만).
// ============================================================================
var _WKP_HEAD_ = ['기기ID', '이름', '토큰지문', '등록일시', '등록직원ID', '최종접속', '활성', '끊은일시', '끊은직원ID'];
var _WKC_HEAD_ = ['코드ID', '코드', '만료', '사용여부', '발급직원ID', '발급일시', 'PC이름'];
var _WKW_HEAD_ = ['작성ID', '종류', '프로그램코드', '일시', '작성회원ID', '작성회원명', '내용JSON', '상태', '기기ID', '생성일시', '저장일시', '보낸일시', '처리직원ID', '반영일시', '반영일지ID'];
var _WK_CODE_MIN_ = 15;          // PC 등록 코드 유효 시간(분)
var _WK_SES_FIELDS_ = ['제목', '시작시간', '종료시간', '세부내용', '주제', '목표', '안건', '논의내용', '결정사항', '평가', '향후계획'];

function _wkpSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '업무PC', _WKP_HEAD_); }
function _wkcSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '업무PC코드', _WKC_HEAD_); }
function _wkwSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), '회원업무작성', _WKW_HEAD_); }
function _wkStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : (v == null ? '' : String(v)); }
function _wkStaffId_(g) { return g && g.employee ? String(g.employee.직원ID || '') : 'admin'; }
function _wkJson_(v, dflt) { try { var o = JSON.parse(String(v || '')); return o == null ? dflt : o; } catch (e) { return dflt; } }
function _wkwById_(작성ID) { var id = String(작성ID || ''), hit = null; _rows_(_wkwSheet_()).forEach(function (r) { if (String(r['작성ID']) === id) hit = r; }); return hit; }

// ── PC 관리 ─────────────────────────────────────────────────────────────
// PC 등록 코드 — 6자리, 15분, 1회용. 그 PC 에서 '회원 업무' 앱을 열고 이 코드를 넣으면 등록된다.
// 코드는 안전한 난수(Utilities.getUuid)로 — Math.random 은 추측될 수 있다(2026-12-07)
function issueWorkPcCode(이름) {
  var g = _requireStaff_(), name = String(이름 == null ? '' : 이름).replace(/\s+/g, ' ').replace(/^[\s=+\-@]+/, '').trim().slice(0, 30);          // 시트에서 수식이 되지 않게 앞의 = + - @ 를 뗀다
  if (!name) return { success: false, message: 'PC 이름(위치)을 적어 주세요. 예: 1층 사무실 PC' };
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _wkcSheet_(), now = Date.now(), live = {}, n = 0;
    _rows_(sh).forEach(function (r) {
      var st = String(r['사용여부']).toUpperCase();
      if (st !== 'Y' && st !== 'X' && Number(r['만료']) > now) { live[('000000' + String(r['코드']).replace(/\D/g, '')).slice(-6)] = 1; n++; }
    });
    if (n >= 20) return { success: false, message: '쓰지 않은 코드가 너무 많습니다. 15분 뒤에 다시 만들어 주세요.' };
    var code = ''; for (var i = 0; i < 60; i++) { var c = ('000000' + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 1000000)).slice(-6); if (!live[c]) { code = c; break; } }
    if (!code) return { success: false, message: '코드를 만들지 못했습니다. 다시 눌러 주세요.' };
    sh.appendRow([Utilities.getUuid().replace(/-/g, '').slice(0, 16), '', now + _WK_CODE_MIN_ * 60000, '', _wkStaffId_(g), _nowStr_(), name]);
    sh.getRange(sh.getLastRow(), 2).setNumberFormat('@').setValue(code);          // 앞의 0 이 시트에서 사라지지 않게 글자로
    return { success: true, 코드: code, 유효분: _WK_CODE_MIN_, 이름: name };
  } finally { lock.releaseLock(); }
}
// 등록된 PC(끊긴 것 포함, 최근 등록 순)와 쓰지 않은 코드. 토큰 지문은 내보내지 않는다.
function getWorkPcs() {
  _requireStaff_();
  var now = Date.now(), pcs = _rows_(_wkpSheet_()).filter(function (r) { return r['기기ID']; }).map(function (r) {
    return { 기기ID: String(r['기기ID']), 이름: String(r['이름'] || ''), 등록일시: _wkStr_(r['등록일시']), 등록직원ID: String(r['등록직원ID'] || ''), 최종접속: _wkStr_(r['최종접속']), 활성: String(r['활성']).toUpperCase() === 'Y', 끊은일시: _wkStr_(r['끊은일시']), 끊은직원ID: String(r['끊은직원ID'] || '') };
  }).reverse();
  var codes = [];
  _rows_(_wkcSheet_()).forEach(function (r) {
    var st = String(r['사용여부']).toUpperCase();
    if (st !== 'Y' && st !== 'X' && Number(r['만료']) > now) codes.push({ 코드: ('000000' + String(r['코드']).replace(/\D/g, '')).slice(-6), 이름: String(r['PC이름'] || ''), 남은분: Math.max(1, Math.ceil((Number(r['만료']) - now) / 60000)) });
  });
  return { success: true, PC: pcs, 코드: codes };
}
// 즉시 끊기 — 그 PC 의 토큰은 바로 쓸 수 없다(회원 업무 앱이 요청마다 활성을 다시 본다)
function revokeWorkPc(기기ID) {
  var g = _requireStaff_(), id = String(기기ID || '').trim();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = null; _rows_(_wkpSheet_()).forEach(function (x) { if (String(x['기기ID']) === id) r = x; });
    if (!r) return { success: false, message: 'PC 를 찾을 수 없습니다.' };
    if (String(r['활성']).toUpperCase() !== 'Y') return { success: false, message: '이미 끊어진 PC 입니다.' };
    _updateRow_(_wkpSheet_(), r._row, { 활성: 'N', 끊은일시: _nowStr_(), 끊은직원ID: _wkStaffId_(g) });
    return { success: true };
  } finally { lock.releaseLock(); }
}

// ── 받은 글 ─────────────────────────────────────────────────────────────
// 회원이 보냈고 아직 반영하지 않은 글 — 소그룹·회의록 목록 위 안내용(전 직원). 내용은 열 때(getMemberWork)만 준다.
function getMemberWorkInbox() {
  _requireStaff_();
  var pc = {}; _rows_(_wkpSheet_()).forEach(function (r) { pc[String(r['기기ID'])] = String(r['이름'] || ''); });
  var list = _rows_(_wkwSheet_()).filter(function (r) { return r['작성ID'] && String(r['상태']) === '보냄'; }).map(function (r) {
    var code = String(r['프로그램코드'] || '').trim(), p = code ? safe_(function () { return getProgram(code); }) : null;
    return { 작성ID: String(r['작성ID']), 종류: String(r['종류']), 프로그램코드: code, 프로그램명: p && !p._error ? String(p['프로그램명'] || '') : '', 일시: _ymd_(r['일시']), 작성회원명: String(r['작성회원명'] || ''), 보낸일시: _wkStr_(r['보낸일시']), PC: pc[String(r['기기ID'])] || '' };
  });
  list.sort(function (a, b) { return b.보낸일시.localeCompare(a.보낸일시); });
  return { 목록: list };
}
// 한 건 열기 — 평소 작성 화면(소그룹 일지·전체회의록·기타회의록)에 그대로 합쳐 넣을 값으로 바꿔 준다. 회원ID 는 회원 명단에 있는 것만, 이름은 서버가 명단에서 다시 맞춘다. 작성자는 서버가 이 직원으로 정한다(saveSession·saveMeeting).
function getMemberWork(작성ID) {
  _requireStaff_();
  var r = _wkwById_(작성ID);
  if (!r || String(r['상태']) !== '보냄') return { success: false, message: '열 수 있는 글이 아닙니다. 이미 처리했거나 취소된 글일 수 있습니다. 목록을 새로 불러와 주세요.' };
  var c = _wkJson_(r['내용JSON'], {}), kind = String(r['종류']), names = {};
  _rows_(_memberSheet_()).forEach(function (m) { names[String(m['회원ID']).trim()] = String(m['이름'] || '').trim(); });
  var ids = (Array.isArray(c.참석) ? c.참석 : []).map(function (x) { return String(x || '').trim(); }).filter(function (x, i, a) { return names[x] && a.indexOf(x) === i; });
  var sogam = c.소감 && typeof c.소감 === 'object' ? c.소감 : {};
  var data = { 일시: _ymd_(r['일시']), 장소: String(c.장소 || ''), 회원업무ID: String(r['작성ID']) };
  if (kind === '소그룹') {
    data.프로그램코드 = String(r['프로그램코드']);
    _WK_SES_FIELDS_.forEach(function (k) { data[k] = String(c[k] == null ? '' : c[k]); });
    data.참여 = ids.map(function (id) { return { 회원ID: id, 회원명: names[id], 개인소감: String(sogam[id] || '') }; });
  } else if (kind === '전체') {
    ['공지사항', '협조사항', '기타'].forEach(function (k) { data[k] = String(c[k] == null ? '' : c[k]); });
    data.건의목록 = (Array.isArray(c.건의) ? c.건의 : []).map(function (t) { return { 내용: String(t || '') }; }).filter(function (x) { return x.내용.trim(); });
    if (!data.건의목록.length) data.건의목록 = [{ 내용: '' }];
    data.참여 = ids.map(function (id) { return { 회원ID: id, 회원명: names[id] }; });
  } else if (kind === '기타') {
    ['회의명', '주제', '토론내용', '향후계획'].forEach(function (k) { data[k] = String(c[k] == null ? '' : c[k]); });
    data.참여 = ids.map(function (id) { return { 회원ID: id, 회원명: names[id] }; });
  } else return { success: false, message: '알 수 없는 글 종류입니다.' };
  return { success: true, 작성ID: String(r['작성ID']), 종류: kind, 작성회원명: String(r['작성회원명'] || ''), data: data };
}
function cancelMemberWork(작성ID) {
  _requireStaff_();
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var r = _wkwById_(작성ID); if (!r) return { success: false, message: '글을 찾을 수 없습니다.' };
    if (['작성중', '보냄'].indexOf(String(r['상태'])) < 0) return { success: false, message: '지금 상태(' + r['상태'] + ')에서는 취소할 수 없습니다. 목록을 새로 불러와 주세요.' };
    _updateRow_(_wkwSheet_(), r._row, { 상태: '취소' });
    return { success: true };
  } finally { lock.releaseLock(); }
}
// saveSession·saveMeeting 이 제출에 성공한 뒤 부른다 — 직원이 그 글을 열어 제출했을 때만(종류가 맞아야 함)
function _wkwMarkApplied_(작성ID, 종류, 일지ID, 직원ID) {
  var r = _wkwById_(작성ID);
  if (!r || String(r['상태']) !== '보냄' || String(r['종류']) !== String(종류)) return false;
  _updateRow_(_wkwSheet_(), r._row, { 상태: '반영', 반영일시: _nowStr_(), 반영일지ID: 일지ID, 처리직원ID: 직원ID || '' });
  return true;
}
