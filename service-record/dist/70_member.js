// ============================================================================
// 회원 (§2.6)
//   회원기초정보 시트: 회원ID | 이름 | 생년월일 | 성별 | 연락처 | 주소 |
//     이용구분(정원회원/정원외) | 담당자(직원ID) | 이용상태(등록/종결 — 2026-10-31 '이용중'에서 이름 변경) |
//     이용시작일 | 이용종결일 | 신체질환 | 정신질환 | 주치의 | 병원 | 복지카드 |
//     수급자격 | 장애등급 | 비고
//   · 담당자 변경 시 과거 일지는 자동 승계 (일지가 담당자를 저장하지 않고 여기서 조회)
//   · 이용종결은 상태 컬럼으로만 (행 삭제 금지)
// ============================================================================

// '정원외' 는 2026-09-23 추가 — 앱시트 "기초정보" 스프레드시트의 회원기초정보를 마이그레이션하면서
// (정원/정원외 구분이 있었음) 필요해져서 넣었다.
// 이용구분은 정원회원·정원외 둘뿐이다. 어느 사업에 참여하는지는 '참여 사업' 칸으로 따로 둔다.
// 화면에서는 '정원외'를 '정원외회원'으로 보여 준다(저장 값은 '정원외' 그대로 — 옛 앱 이전·집계 코드가 이 값을 쓰므로 이름만 바꿔 보인다).
var 이용구분_LIST = _listOverride_('이용구분', ['정원회원', '정원외']);
// 소속 팀(부서운영일지의 팀별 참여 회원 목록 기준, 2026-10-31) — 회원 한 명이 여러 팀에 속할 수 있다(체험기간 회원은 세 팀 모두). '소속팀' 열에 "A팀, B팀" 처럼 쉼표로 적는다.
var 소속팀_LIST = _listOverride_('소속팀', []);          // 기본은 빈 목록(팀 구분 안 씀) — 기관이 LIST_OVERRIDES 로 채운다
// 참여 사업(2026-11-10) — 이용구분(정원회원/정원외)과 별개로, 어느 사업에 참여하는지. 이용구분 한 칸으로는 둘을 같이 표시할 수 없어서 따로 둔다. 값은 쉼표로 여러 개 가능.
var 참여사업_LIST = _listOverride_('참여사업', []);
function _teamsNorm_(v) {
  var a = String(v == null ? '' : v).split(/\s*[,、;\/]\s*/).map(function (x) { return x.trim(); }).filter(function (x) { return !소속팀_LIST.length || 소속팀_LIST.indexOf(x) !== -1; });
  return a.filter(function (x, i) { return a.indexOf(x) === i; }).join(', ');
}
function _memberTeamCol_() { _addMissingCols_(_memberSheet_(), ['소속팀', '의료보장', '정원등록일', '참여사업', '긴급연락처', '가족구성원', '학력', '결혼상태']); }          // 새 항목 열을 한꺼번에 보장(이름은 옛 함수 그대로)

// 회원 등록·수정 화면에서 입력할 수 있는 항목 = 회원기초정보 시트의 열 전부(2026-10-31, 사용자: 시트에 있는 정보를 다 입력할 수 있게).
//   알려진 열(아래)은 전용 입력칸으로, 그 밖에 시트에 있는 열은 '기타 항목'으로 그대로 입력한다. 회원ID(자동 발급)와 이전 작업용 열(이전…)은 뺀다.
var 회원항목_ = ['이름', '생년월일', '성별', '연락처', '주소', '이용구분', '담당자', '이용상태', '이용시작일', '이용종결일',
  '신체질환', '정신질환', '주치의', '병원', '복지카드', '수급자격', '장애등급', '의료보장', '비고', '근태기기ID', '소속팀', '정원등록일', '참여사업',
  '긴급연락처', '가족구성원', '학력', '결혼상태'];
// 주민등록번호는 받지 않는다(2026-12-10 사용자 결정 — 수합하지 않음). 앱 입력·화면·엑셀 양식에서 뺐다.
//   시트에 예전 '주민등록번호' 열이 남아 있어도 기타 항목으로 보이거나 저장되지 않게 아래 _memberExtraCols_ 에서 뺀다.
var 회원제외열_ = /^주민/;
function _memberExtraCols_() {
  var sh = _memberSheet_(), last = sh.getLastColumn(); if (!last) return [];
  return sh.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h || '').trim(); })
    .filter(function (h) { return h && h !== '회원ID' && !/^이전/.test(h) && !회원제외열_.test(h) && 회원항목_.indexOf(h) === -1; });
}
// 수정 화면용 — 기본 항목 + 기타 항목 값. (명단 목록에는 기타 항목을 싣지 않는다)
function getMemberForEdit(회원ID) {
  var g = _requireStaff_();
  var r = _rows_(_memberSheet_()).filter(function (x) { return String(x['회원ID']) === String(회원ID); })[0];
  if (!r) return null;
  var v = _memberView_(r), extra = {};
  _memberExtraCols_().forEach(function (c) { var x = r[c]; extra[c] = Object.prototype.toString.call(x) === '[object Date]' ? _ymd_(x) : (x == null ? '' : String(x)); });
  v.추가 = extra;
  v._권한 = _memberEditRight_(g, String(r['담당자'] || ''));          // 화면이 저장·담당자 칸을 막는 데 쓴다(서버도 updateMember 에서 다시 확인)
  return v;
}
var 성별_LIST = ['남', '여'];
var 이용상태_LIST = ['등록', '종결'];
// 이용상태 '이용중' → '등록' 이름 변경(2026-10-31, 사용자 요청). 시트 값을 한꺼번에 바꾸기 전·후 모두 안전하도록, 읽는 쪽은 '등록'과 옛 값 '이용중'(그리고 빈칸)을 같은 '등록 중'으로 본다.
function _isActive_(st) { var s = String(st == null ? '' : st).trim(); return s === '' || s === '등록' || s === '이용중'; }
function _statusNorm_(st) { var s = String(st == null ? '' : st).trim(); return _isActive_(s) ? '등록' : s; }
function _statusIs_(rowStatus, want) {
  if (!want) return true;
  if (want === '등록' || want === '이용중') return _isActive_(rowStatus);
  return String(rowStatus == null ? '' : rowStatus).trim() === String(want);
}

// 회원 등록·수정 화면의 선택 목록(2026-10-31). 정신질환은 선택 + 직접 입력(수기)을 함께 쓴다 — 시트에는 "조현병, 우울증, 직접 적은 내용" 처럼 쉼표로 이어 한 칸에 저장한다. 목록은 여기서 고치면 화면에 그대로 반영된다.
var 정신질환_LIST = ['조현병', '조현정동장애', '양극성장애(조울증)', '우울증', '불안장애', '공황장애', '강박장애', '외상후스트레스장애(PTSD)', '인격장애', '지적장애', '자폐스펙트럼장애', '알코올·물질 사용장애', '기타', '해당 없음'];
var 복지카드_LIST = ['유', '무'];
var 수급자격_LIST = ['국민기초생활수급권', '차상위계층'];
var 장애등급_LIST = ['심하지 않은 장애', '심한 장애'];
// 의료보장 — 의료보험 / 의료급여 1종 / 의료급여 2종 중 하나를 한 열에서 고른다(2026-10-31, 사용자 요청). 열은 처음 저장할 때 자동으로 만든다.
var 의료보장_LIST = ['의료보험', '의료급여 1종', '의료급여 2종'];
// 초기면담(96_isp.js)의 학력·결혼상태 선택지와 같다 — 회원 정보에서 고른 값이 초기면담에 그대로 채워진다. '기타'는 직접 입력("기타(내용)"로 저장).
var 학력_LIST = ['중졸 이하', '고졸', '대학(재직/중퇴)', '대졸', '대학원(석사)', '대학원(박사)', '기타'];
var 결혼상태_LIST = ['미혼', '기혼', '이혼', '사별', '별거', '재혼', '기타'];
var 가족구성원_LIST = ['모', '부', '형제자매', '기타'];

function _memberSheet_() { return _sheet_('기초정보_SS_ID', '회원기초정보'); }

// ── 회원 이용이력 (2026-11-16, 사용자 결정: 종결했다가 다시 이용하는 사람도 회원ID 하나로 합친다) ─────────────────
//   회원기초정보는 한 사람 = 한 줄 = 회원ID 하나이고, 이용상태·이용시작일·이용종결일은 '지금(가장 최근) 이용' 기준이다(이용기간 = 지금 이용 시작일부터).
//   지난 이용은 이 시트에 한 줄씩 쌓는다(종결된 이용만 — 지금 이용은 회원기초정보에 있다). 재이용하면 앱이 지난 이용을 여기로 옮긴다(updateMember).
var _USE_HIST_HEAD_ = ['회원ID', '이용시작일', '이용종결일', '이용구분', '출처', '비고', '기록일시'];
function _useHistSheet_() { return _ensureSheet_(_ss_('기초정보_SS_ID'), '회원이용이력', _USE_HIST_HEAD_); }
function _useHistRows_(회원ID) {
  var sh = _useHistSheet_();
  return _rows_(sh).filter(function (r) { return r['회원ID'] && (!회원ID || String(r['회원ID']) === String(회원ID)); }).map(function (r) {
    return { 회원ID: String(r['회원ID']), 이용시작일: _ymd_(r['이용시작일']), 이용종결일: _ymd_(r['이용종결일']), 이용구분: r['이용구분'] || '', 출처: r['출처'] || '', 비고: r['비고'] || '' };
  });
}
// 같은 (회원ID, 시작일, 종결일)이 이미 있으면 다시 넣지 않는다 — 병합을 두 번 돌려도 같은 결과. 넣었으면 true.
function _useHistAdd_(회원ID, start, end, kind, source, note, existing) {
  var rows = existing || _useHistRows_(회원ID), s = String(start || ''), e = String(end || '');
  if (rows.some(function (r) { return String(r.회원ID) === String(회원ID) && String(r.이용시작일) === s && String(r.이용종결일) === e; })) return false;
  _append_(_useHistSheet_(), { 회원ID: 회원ID, 이용시작일: s, 이용종결일: e, 이용구분: kind || '', 출처: source || '', 비고: note || '', 기록일시: _nowStr_() });
  if (existing) existing.push({ 회원ID: String(회원ID), 이용시작일: s, 이용종결일: e });
  return true;
}
function getMemberUseHistory(회원ID) {
  _requireMemberAccess_(회원ID);
  return safe_(function () { return _useHistRows_(회원ID).sort(function (a, b) { return String(b.이용시작일).localeCompare(String(a.이용시작일)); }); }) || [];
}

// 회원 관리 조회·검색 — 전 직원 공통(2026-09-23, 사용자 요청으로 개별 열람권한 필터 제거).
//   명단 자체(이름·연락처·담당자 등)는 전 직원이 찾아볼 수 있어야 신규 등록 전 중복 확인,
//   다른 팀 회원 문의 응대, 담당자 재배정 등이 가능하다는 판단. 다만 초기면담·ISP·개별지원 같은 더 민감한 개별 기록은
//   getMemberDetail()/개별형 일지가 여전히 _requireMemberAccess_(담당자·팀장·국장·원장만)로
//   따로 막혀 있다 — 이 목록 개방이 그 보호까지 풀어주지는 않는다.
function getMembers(opts) {
  _requireStaff_();
  opts = opts || {};
  var rows = _rows_(_memberSheet_());
  var q = (opts.q || '').toString().trim();
  return rows.filter(function (r) {
    if (!r['회원ID']) return false;
    if (!_statusIs_(r['이용상태'], opts.이용상태)) return false;
    if (opts.이용구분 && String(r['이용구분']) !== opts.이용구분) return false;
    if (opts.참여사업 && String(r['참여사업'] || '').indexOf(opts.참여사업) < 0) return false;
    if (q && String(r['이름']).indexOf(q) === -1 && String(r['회원ID']).indexOf(q) === -1) return false;
    return true;
  }).map(_memberView_);
}

function getMember(회원ID) {
  _requireMemberAccess_(회원ID);
  var r = _rowsByKey_(_memberSheet_(), '회원ID', 회원ID)[0];          // 회원 한 명만 읽는다(예전엔 회원 시트 전체, 2026-12-11 속도)
  return r ? _memberView_(r) : null;
}
// 권한 검사 없이 회원기초정보 그대로 조회 — registerMember/updateMember/deleteMember 처럼
// "지금 로그인한 직원이 방금 한 동작의 결과를 확인"하는 내부 용도 전용. getMember() 는
// _requireMemberAccess_(담당자·팀장·국장·원장만)로 막혀 있어서, 담당자를 자기 자신이 아닌
// 다른 사람으로 등록/변경하면(전 직원 개방이니 흔한 상황) 방금 성공한 동작의 확인 응답을
// 만들다가 그 가드에 걸려 전체 요청이 실패한 것처럼 보인다 — 절대 화면에 직접 노출하지 말 것.
function _getMemberUnsafe_(회원ID) {
  var r = _rowsByKey_(_memberSheet_(), '회원ID', 회원ID)[0];
  return r ? _memberView_(r) : null;
}

function _memberView_(r) {
  return {
    회원ID: String(r['회원ID']),
    이름: r['이름'] || '',
    생년월일: _ymd_(r['생년월일']),
    성별: r['성별'] || '',
    연락처: r['연락처'] || '',
    주소: r['주소'] || '',
    이용구분: r['이용구분'] || '',
    참여사업: String(r['참여사업'] || '').trim(),
    담당자: String(r['담당자'] || ''),
    이용상태: _statusNorm_(r['이용상태']),
    이용시작일: _ymd_(r['이용시작일']),
    정원등록일: _ymd_(r['정원등록일']),          // 정원외로 시작했다가 정원회원이 된 날(2026-10-31) — 등록일(이용시작일)은 처음 등록한 날 그대로
    이용종결일: _ymd_(r['이용종결일']),
    신체질환: r['신체질환'] || '',
    정신질환: r['정신질환'] || '',
    주치의: r['주치의'] || '',
    병원: r['병원'] || '',
    복지카드: r['복지카드'] || '',
    수급자격: r['수급자격'] || '',
    장애등급: r['장애등급'] || '',
    의료보장: r['의료보장'] || '',
    비고: r['비고'] || '',
    소속팀: _teamsNorm_(r['소속팀']),
    긴급연락처: r['긴급연락처'] || '', 가족구성원: r['가족구성원'] || '', 학력: r['학력'] || '', 결혼상태: r['결혼상태'] || '',          // 보호자 긴급연락처·가족구성원(그 연락처의 주인)·학력·결혼상태(2026-11-10) — 초기면담에 자동으로 채워진다
    근태기기ID: r['근태기기ID'] || '',          // 근태 기기 번호(회원은 1~999번) — 출근 요약 연결용(76_attend.js, 비어 있으면 이름으로 자동 연결)
    _row: r._row
  };
}

// 회원 등록 — 이름 필수. 회원ID 발급, 이용상태 기본 '등록', 이용시작일(화면 이름: 등록일) 기본 today.
// 정원회원(종결 아님)은 소속 팀을 꼭 정해야 한다(2026-11-18, 사용자 요청) — 부서운영일지의 통합지원·지역연대·자립지원 팀별 참여 회원 명단은 소속팀 칸으로 만들어져서,
//   비어 있으면 그 회원이 어느 팀에도 나오지 않는다(2026-11-18 점검: 등록 정원회원 3명이 그랬다). 정원외는 이용구분으로 따로 나오므로 필수가 아니다. 반환: 안내 문구('' = 통과)
function _teamRequiredMsg_(이용구분, 이용상태, 소속팀) {
  if (!소속팀_LIST.length) return '';          // 팀 목록을 안 쓰는 기관
  if (String(이용구분 || '') !== '정원회원' || String(이용상태 || '등록') === '종결') return '';
  return String(소속팀 == null ? '' : 소속팀).trim() ? '' : '정원회원은 소속 팀을 골라 주세요. (부서운영일지의 팀별 참여 회원 명단에 나오려면 필요합니다.)';
}
function registerMember(data, opts) {          // opts.필수검사생략 = 편집기 자체 점검(93_test.js)이 임시 회원을 만들 때만
  _requireStaff_();
  data = data || {};
  var name = (data.이름 || '').toString().trim();
  if (!name) return { success: false, message: '이름은 필수입니다.' };
  if (data.이용구분 && 이용구분_LIST.indexOf(data.이용구분) === -1)
    return { success: false, message: '이용구분 값이 올바르지 않습니다.' };
  if (data.참여사업 && String(data.참여사업).split(/\s*,\s*/).some(function (x) { return x && 참여사업_LIST.indexOf(x) === -1; }))
    return { success: false, message: '참여 사업 값이 올바르지 않습니다.' };

  if (data.이용상태) data.이용상태 = _statusNorm_(data.이용상태);
  if (data.이용상태 && 이용상태_LIST.indexOf(data.이용상태) === -1)
    return { success: false, message: '이용상태 값이 올바르지 않습니다.' };

  // 등록할 때 꼭 넣어야 하는 항목 — 적응기간 회원 등록에 필요한 정보(2026-11-10, 사용자 결정으로 목록을 완전히 교체): 이름·생년월일·성별·전화번호(연락처)·주소·진단명(정신질환)·학력·결혼상태·장애등록(복지카드)·보호자 긴급연락처.
  //   이용구분·담당자·이용상태·등록일은 필수에서 뺐다(화면이 이용구분·이용상태·등록일의 기본값을 채워 준다). 이미 있는 회원의 수정에는 적용하지 않는다.
  var 필수 = ['이름', '생년월일', '성별', '연락처', '주소', '정신질환', '학력', '결혼상태', '복지카드', '긴급연락처'];
  var 라벨 = { 연락처: '전화번호', 정신질환: '진단명', 복지카드: '장애등록(복지카드)', 긴급연락처: '보호자 긴급연락처' };
  var 빈 = 필수.filter(function (k) { return !String(data[k] == null ? '' : data[k]).trim(); }).map(function (k) { return 라벨[k] || k; });
  if (빈.length && !(opts && opts.필수검사생략)) return { success: false, message: '회원 등록에 꼭 필요한 항목이 비어 있습니다: ' + 빈.join(', ') };

  if (!(opts && opts.필수검사생략)) { var tm = _teamRequiredMsg_(data.이용구분, data.이용상태, _teamsNorm_(data.소속팀)); if (tm) return { success: false, message: tm }; }
  if (opts && opts.검사만) return { success: true };          // 엑셀 일괄 등록의 미리보기(checkMemberUpload) — 검사만 하고 쓰지 않는다
  var id = nextMemberId_();
  _memberTeamCol_();
  var sh = _memberSheet_();
  var row = { 회원ID: id };
  회원항목_.forEach(function (k) { row[k] = data[k] == null ? '' : data[k]; });
  _memberExtraCols_().forEach(function (k) { if (data[k] != null) row[k] = data[k]; });
  row.이름 = name;
  row.이용상태 = data.이용상태 || '등록';
  row.이용시작일 = data.이용시작일 || _todayYmd_();
  row.이용종결일 = (row.이용상태 === '종결') ? (data.이용종결일 || _todayYmd_()) : (data.이용종결일 || '');
  row.소속팀 = _teamsNorm_(data.소속팀);
  // 정원회원으로 바로 등록하면 정원 등록일 = 등록일(정원외로 시작한 게 아니므로). 정원회원이 아니면 비운다.
  row.정원등록일 = row.이용구분 === '정원회원' ? (data.정원등록일 || row.이용시작일) : '';
  _append_(sh, row);
  // getMember(id) 는 _requireMemberAccess_(담당자·팀장·국장·원장만)로 막혀 있어서, 담당자를
  // 자기 자신이 아닌 다른 사람으로 지정해 등록하면(회원 관리이 전 직원에게 열려 있으니 흔한
  // 상황) 방금 성공한 등록의 확인 응답을 만들다가 그 가드에 막혀 전체 요청이 실패한 것처럼
  // 보였다(행은 이미 추가됐는데 화면엔 실패로 뜸) — 권한 검사 없이 방금 쓴 행을 그대로 반환.
  return { success: true, 회원ID: id, member: _getMemberUnsafe_(id) };
}

// 엑셀로 여러 명 등록(2026-12-05, 사용자 요청) — 화면에서 파일을 올리면 줄마다 registerMember 와 같은 규칙으로 검사한다.
//   checkMemberUpload = 미리보기(아무것도 쓰지 않음), registerMemberUpload = '등록 가능'인 줄만 등록(서버가 검사를 한 번 더 한다).
//   중복 = 같은 이름+생년월일이 회원기초정보에 이미 있거나 같은 파일 안에서 먼저 나온 줄.
function _bulkDate_(v) {
  var m = String(v == null ? '' : v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : String(v == null ? '' : v).trim();
}
// 엑셀 양식 열(2026-12-05 사용자 요청) — 회원 정보 화면에 보이는 이름 그대로, 화면 순서대로. [시트 열, 엑셀 제목, 안내].
//   올릴 때는 엑셀 제목과 시트 열 이름을 둘 다 알아본다(띄어쓰기 무시) — 예전 양식으로 올려도 된다.
var 회원엑셀열_ = [
  ['이름', '이름', ''], ['생년월일', '생년월일', '1990-05-05 형식'], ['성별', '성별', ''],
  ['연락처', '전화번호', '맨 앞 0이 빠지지 않게 셀을 문자 형식으로 두세요'], ['주소', '주소', ''],
  ['학력', '학력', '없으면 없음'], ['결혼상태', '결혼상태', '없으면 없음'], ['긴급연락처', '보호자 긴급연락처', '없으면 없음'],
  ['가족구성원', '가족구성원', '긴급연락처의 주인'],
  ['이용구분', '이용구분', '비우면 정원회원'], ['정원등록일', '정원등록일', '1990-05-05 형식 (정원회원은 비우면 등록일)'],
  ['소속팀', '소속 팀', '쉼표로 여러 개 가능, 정원회원은 필수'], ['참여사업', '참여 사업', ''],
  ['담당자', '담당자', '직원 이름 또는 직원ID'], ['이용상태', '이용상태', '비우면 등록'],
  ['이용시작일', '등록일', '1990-05-05 형식 (비우면 오늘)'], ['이용종결일', '종결일', '종결일 때만, 1990-05-05 형식'],
  ['근태기기ID', '근태기기ID', '회원은 1~999번'],
  ['신체질환', '신체질환', ''], ['정신질환', '진단명', '없으면 없음'], ['병원', '병원', ''], ['주치의', '주치의', ''],
  ['복지카드', '장애등록(복지카드)', '없으면 해당 없음'], ['장애등급', '장애등급', ''], ['수급자격', '수급자격', ''], ['의료보장', '의료보장', ''],
  ['비고', '비고', '']
];
// 필수 항목은 registerMember 의 목록과 같아야 한다(바꾸면 두 곳 모두).
var 회원필수_ = ['이름', '생년월일', '성별', '연락처', '주소', '정신질환', '학력', '결혼상태', '복지카드', '긴급연락처'];
// 위 목록 + 목록에 없는 회원 항목 + 시트에만 있는 기타 항목(제목 = 열 이름)
function _memberXlsCols_() {
  var have = 회원엑셀열_.map(function (c) { return c[0]; });
  return 회원엑셀열_.concat(회원항목_.filter(function (k) { return have.indexOf(k) < 0; }).concat(_memberExtraCols_())
    .map(function (k) { return [k, k, '기타 항목']; }));
}
function getMemberUploadColumns() {
  _requireStaff_();
  var opts = getMemberFormOptions(), cols = _memberXlsCols_();
  return {
    열: cols.map(function (c) { return c[1]; }),
    안내: cols.map(function (c) {
      var sel = (c[0] !== '직원' && Array.isArray(opts[c[0]])) ? opts[c[0]].filter(function (x) { return x; }) : [];
      return [c[1], 회원필수_.indexOf(c[0]) >= 0 ? '필수' : '', [c[2], sel.length ? '선택: ' + sel.join(', ') : ''].filter(function (x) { return x; }).join(' · ')];
    })
  };
}
function _bulkNorm_(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
// 엑셀 한 줄 → 시트 열 이름으로. 담당자는 직원ID 또는 직원 이름(같은 이름이 한 명일 때만)을 받는다. 못 정하면 d.__err.
function _bulkRow_(r, cols, emps) {
  var m = {}; Object.keys(r || {}).forEach(function (k) { m[_bulkNorm_(k)] = r[k]; });
  var d = {};
  cols.forEach(function (c) {
    var v = m[_bulkNorm_(c[1])];
    if (v == null || String(v).trim() === '') { var v2 = m[_bulkNorm_(c[0])]; if (v2 != null && String(v2).trim() !== '') v = v2; }
    if (v != null) d[c[0]] = String(v).trim();
  });
  d.생년월일 = _bulkDate_(d.생년월일);
  ['이용시작일', '이용종결일', '정원등록일'].forEach(function (k) { if (d[k]) d[k] = _bulkDate_(d[k]); });
  if (d.담당자 && emps) {
    var t = d.담당자;
    if (!emps.some(function (e) { return String(e.직원ID) === t; })) {
      var by = emps.filter(function (e) { return _bulkNorm_(e.이름) === _bulkNorm_(t); });
      if (by.length === 1) d.담당자 = String(by[0].직원ID);
      else d.__err = by.length > 1 ? '담당자와 같은 이름의 직원이 여러 명입니다. 직원ID로 적어 주세요.' : '담당자를 직원 명단에서 찾지 못했습니다. 직원 이름이나 직원ID를 확인해 주세요.';
    }
  }
  return d;
}
function _bulkKey_(d) { return String(d.이름 || '').replace(/\s/g, '') + '|' + String(d.생년월일 || ''); }
function _bulkPlan_(rows) {
  _requireStaff_();
  var seen = {};
  _rows_(_memberSheet_()).forEach(function (m) { if (m['회원ID'] && m['생년월일']) seen[_bulkKey_({ 이름: m['이름'], 생년월일: _bulkDate_(m['생년월일']) })] = true; });
  var cols = _memberXlsCols_(), emps = safe_(_getEmployees_); if (!Array.isArray(emps)) emps = null;          // 직원 명단을 못 읽으면 담당자는 적힌 그대로
  return (rows || []).map(function (r, i) {
    var d = _bulkRow_(r || {}, cols, emps), key = _bulkKey_(d), out = { 행: i + 1, 이름: d.이름 || '', 생년월일: d.생년월일 || '', d: d };
    if (d.__err) { out.결과 = '오류'; out.안내 = d.__err; delete d.__err; return out; }
    // 시트가 수식으로 해석하는 글자(= + @ 탭 · 줄바꿈, - 뒤에 글자)로 시작하면 막는다 — 그대로 쓰면 수식이 실행될 수 있다(보안 검토 2026-12-05)
    var bad = Object.keys(d).filter(function (k) { return /^([=+@\t\r]|-.)/.test(d[k]); });
    if (bad.length) { out.결과 = '오류'; out.안내 = bad.map(function (k) { var c = cols.filter(function (x) { return x[0] === k; })[0]; return c ? c[1] : k; }).join(', ') + ' 칸은 = + @ - 글자로 시작할 수 없습니다. 맨 앞 글자를 지워 주세요.'; return out; }
    var chk = registerMember(Object.assign({}, d), { 검사만: true });
    if (!chk.success) { out.결과 = '오류'; out.안내 = chk.message; return out; }
    if (seen[key]) { out.결과 = '중복'; out.안내 = '같은 이름·생년월일의 회원이 이미 있거나 파일 안에 먼저 나옵니다.'; return out; }
    seen[key] = true; out.결과 = '등록 가능'; return out;
  });
}
function checkMemberUpload(rows) {
  return _bulkPlan_(rows).map(function (p) { delete p.d; return p; });
}
function registerMemberUpload(rows) {
  var plan = _bulkPlan_(rows), 등록 = [], 건너뜀 = 0;
  plan.forEach(function (p) {
    if (p.결과 !== '등록 가능') { 건너뜀++; return; }
    var r = registerMember(Object.assign({}, p.d));
    if (r.success) 등록.push({ 행: p.행, 이름: p.이름, 회원ID: r.회원ID }); else { 건너뜀++; p.결과 = '오류'; p.안내 = r.message; }
  });
  return { 등록: 등록.length, 건너뜀: 건너뜀, 결과: plan.map(function (p) { delete p.d; return p; }) };
}

// 회원 정보 수정 (부분).
//   · 로그인한 직원이면 누구나 전 항목(담당자 변경, 의료·복지 정보 포함)을 수정할 수 있다
//     (2026-09-23, 사용자 요청 — 회원 관리 개방과 같은 원칙을 담당자·의료정보까지 확대).
//   · 예전엔 담당자 변경과 의료·복지 정보(신체질환·정신질환·주치의·병원·복지카드·수급자격·장애등급)를
//     담당자 본인·행정담당자만 바꿀 수 있게 막아뒀었다 — 담당자가 곧 개별 기록 열람 권한
//     (canViewIndividual)의 기준이라, 이걸 열면 사실상 누구나 자신을 담당자로 지정해 어느
//     회원의 개별기록이든 열람할 수 있게 된다는 점을 사용자에게 설명하고 확인받았다
//     (병원 인트라넷처럼 타 부서 정보도 볼 수 있는 협업 목적 — 개인정보 문제로 보지 않는다는 판단).
//   · 예전엔 클라이언트가 보낸 행위자ID 를 그대로 믿었다 — 이제 행위자는 로그인한 세션에서 정한다
//     (actorEmpId 인자는 더 안 씀, 남겨둔 건 프론트 호출부 호환용).
// 회원 정보 수정 권한(2026-12-17 사용자 결정) — 보기는 전 직원 그대로, 고치기는 담당자 본인·팀장 이상·행정담당자·최고관리자.
//   담당자가 비어 있는 회원은 누구나 고칠 수 있다(담당자 칸만 빼고). 담당자 바꾸기는 팀장 이상·행정담당자·최고관리자만 —
//   담당자가 곧 그 회원 기록의 책임자라, 직원이 스스로 담당자가 되어 남의 회원 정보를 고치지 못하게.
// 팀장 이상인지 — 조직 설정을 못 읽으면 아니라고 본다(_isLeadUp_ 는 그때 true 라 권한을 넓힐 때는 못 쓴다)
function _leadSure_(emp) { var r = _srRoleFor_(Object.assign({}, emp, { 행정담당자: false })); return !(r && r._error) && _isLeadUp_(emp); }
function _memberEditRight_(g, owner) {
  if (!g) return { edit: false, owner: false };
  var emp = g.employee;
  if (g.superAdmin || (emp && (emp.행정담당자 || _leadSure_(emp)))) return { edit: true, owner: true };
  var me = emp ? String(emp.직원ID || '') : '';
  return { edit: !!me && (!owner || String(owner) === me), owner: false };
}
function updateMember(회원ID, patch, actorEmpId) {
  var g = _requireStaff_();
  var m = _getMemberUnsafe_(회원ID);   // getMember 는 열람 권한이 없으면 던지므로 쓰지 않는다
  if (!m) return { success: false, message: '회원을 찾을 수 없습니다.' };
  var right = _memberEditRight_(g, String(m.담당자 || ''));
  if (!right.edit) return { success: false, message: '이 회원의 정보는 담당자·팀장·행정담당자만 고칠 수 있습니다. 담당자에게 요청해 주세요.' };
  if (patch && '담당자' in patch && String(patch.담당자 || '') !== String(m.담당자 || '') && !right.owner) return { success: false, message: '담당자는 팀장이나 행정담당자만 바꿀 수 있습니다.' };
  return _updateMemberCore_(m, 회원ID, patch);
}
// 권한 확인 없이 고치기 — 일지 저장 등 서버 안에서 상태만 맞출 때(종결일·사건 상태). 화면에서 부를 수 없다(이름이 _ 로 끝남).
function _updateMemberCore_(m, 회원ID, patch) {
  if (!m) m = _getMemberUnsafe_(회원ID);
  if (!m) return { success: false, message: '회원을 찾을 수 없습니다.' };
  var allow = 회원항목_.concat(_memberExtraCols_());
  var obj = {};
  Object.keys(patch || {}).forEach(function (k) { if (allow.indexOf(k) !== -1) obj[k] = patch[k]; });
  if ('이용상태' in obj) obj['이용상태'] = _statusNorm_(obj['이용상태']);
  if (obj['이용상태'] === '종결' && !obj['이용종결일'] && !m.이용종결일) obj['이용종결일'] = _todayYmd_();
  // 종결했던 회원을 다시 '등록'으로 바꾸면 재이용 — 지난 이용(시작~종결)을 이용이력에 남기고, 이용시작일은 새로(화면에서 다른 날짜를 고르지 않았으면 오늘), 종결일은 비운다.
  if (obj['이용상태'] === '등록' && m.이용상태 === '종결') {
    _useHistAdd_(m.회원ID, m.이용시작일, m.이용종결일, m.이용구분, '앱 재이용', '');
    var ns = String(obj['이용시작일'] || '').trim();
    if (!ns || ns === String(m.이용시작일 || '')) obj['이용시작일'] = _todayYmd_();
    obj['이용종결일'] = '';
  }
  _memberTeamCol_();
  if ('소속팀' in obj) {
    obj['소속팀'] = _teamsNorm_(obj['소속팀']);
    var tm2 = _teamRequiredMsg_('이용구분' in obj ? obj['이용구분'] : m.이용구분, '이용상태' in obj ? obj['이용상태'] : m.이용상태, obj['소속팀']);          // 화면이 소속팀을 보내는 수정에서만 막는다(일지 저장 등 안에서 부르는 부분 수정은 그대로)
    if (tm2) return { success: false, message: tm2 };
  }
  // 이용구분이 정원회원으로 바뀌는 날이 정원 등록일(2026-10-31, 사용자 요청) — 화면에서 값을 안 보내도 서버가 오늘로 채운다. 이미 있는 값은 덮어쓰지 않는다.
  if (obj['이용구분'] === '정원회원' && m.이용구분 !== '정원회원' && !String(obj['정원등록일'] || m.정원등록일 || '').trim()) obj['정원등록일'] = _todayYmd_();
  _updateRow_(_memberSheet_(), m._row, obj);
  return { success: true, member: _getMemberUnsafe_(회원ID) };   // 수정 직후 응답에서 권한 가드에 막히지 않게
}

// 회원 삭제 — 2026-09-23 전 직원에게 열었다가 2026-11-10 관리자만으로 좁혔다(아래 deleteMember).
// 이 회원과 연결된 일지·참여기록·약물/증상/변동이력·취업기록·목표가 하나라도 있으면 삭제
// 불가(대신 이용상태 "종결" 권장) — 과거 일지가 회원ID 를 참조하므로 행을 지우면 그 기록들이
// 깨진다(§2.6 "이용종결은 상태 컬럼으로만, 행 삭제 금지" 원칙과 같은 이유). 이 안전장치는 그대로 둔다.
function deleteMember(회원ID) {
  // 삭제는 행정담당자(직원명부 권한 '관리자' 이상)와 최고관리자(데이터 계정)만(2026-11-10, 사용자 결정 — 담당자가 직접 등록·수정하게 되면서 삭제만 따로 제한). 일반 직원은 이용상태를 '종결'로 바꾸면 된다.
  var g; try { g = _requireStaff_(); } catch (e) { return { success: false, message: String(e.message || e) }; }
  if (!g.superAdmin && !(g.employee && g.employee.행정담당자))
    return { success: false, message: '회원 삭제는 행정담당자만 할 수 있습니다. 더 이용하지 않는 회원은 이용상태를 \'종결\'로 바꿔 주세요.' };
  if (!회원ID) return { success: false, message: '회원ID가 없습니다.' };
  var sh = _memberSheet_(), rows = _rows_(sh);
  var m = rows.filter(function (r) { return String(r['회원ID']) === String(회원ID); })[0];
  if (!m) return { success: false, message: '회원을 찾을 수 없습니다.' };

  var used = 0;
  function count(ssKey, sheetName) {
    try { used += _rows_(_sheet_(ssKey, sheetName)).filter(function (r) { return String(r['회원ID']) === String(회원ID); }).length; }
    catch (e) {}
  }
  Object.keys(IND_TYPES).forEach(function (c) { count('개별지원_SS_ID', IND_TYPES[c].sheet); });
  Object.keys(ISP_TYPES).forEach(function (c) { count('개별지원_SS_ID', ISP_TYPES[c].sheet); });
  count('일지_SS_ID', '참여기록');
  count('개별지원_SS_ID', '약물이력');
  count('개별지원_SS_ID', '증상관찰');
  count('개별지원_SS_ID', '회원변동이력');
  count('개별지원_SS_ID', '취업기록');
  count('개별지원_SS_ID', '목표관리');

  if (used > 0) {
    return { success: false, message: '이 회원과 연결된 기록이 ' + used + '건 있어 삭제할 수 없습니다. 대신 이용상태를 "종결"로 바꾸세요.' };
  }
  sh.deleteRow(m._row);
  return { success: true, deleted: 회원ID };
}

// 초기면담/초기상담 자동완성 picker.
//   kind: '초기면담' → 정원회원. 등록 회원만.
function pickerMembers(kind, q) {
  _requireStaff_();
  var 구분 = kind === '초기면담' ? '정원회원' : '';
  return getMembers({ 이용상태: '등록', 이용구분: 구분 || undefined, q: q })
    .map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름, 생년월일: m.생년월일, 담당자: m.담당자 }; });
}

// 폼 옵션
function getMemberFormOptions() {
  _requireStaff_();
  return { 이용구분: 이용구분_LIST, 참여사업: 참여사업_LIST, 성별: 성별_LIST, 이용상태: 이용상태_LIST, 소속팀: 소속팀_LIST, 정신질환: 정신질환_LIST, 복지카드: 복지카드_LIST, 수급자격: 수급자격_LIST, 장애등급: 장애등급_LIST, 의료보장: 의료보장_LIST, 학력: 학력_LIST, 결혼상태: 결혼상태_LIST, 가족구성원: 가족구성원_LIST, 추가항목: safe_(_memberExtraCols_) || [], 직원: safe_(_getEmployees_) };
}

// ── 이용상태 '이용중' → '등록' 시트 값 일괄 변경 (2026-10-31, 편집기에서 실행) ──────────────────────────────────────
//   먼저 시트의 수식·피벗·다른 파일이 '이용중' 글자를 쓰는지 확인하세요(스프레드시트에서 찾기 → 모든 시트, 수식 안에서도 검색).
//   · 미리보기_이용상태등록변경() — 아무것도 쓰지 않고 몇 건이 바뀔지 세어 본다.
//   · 실행_이용상태등록변경() — 회원기초정보 이용상태 칸의 '이용중'을 '등록'으로 바꾼다(종결·빈칸은 그대로). 여러 번 실행해도 안전.
//   이 앱·부서운영일지·ICF 자기점검은 새 값과 옛 값을 둘 다 받으므로 바꾸기 전후 모두 동작한다. 실행 뒤에는 잔여 캐시·현황 캐시가 새 값으로 다시 계산된다.
function _statusMigrate_(commit) {
  _requireSuperAdmin_();
  var sh = _memberSheet_(), hm = _headerMap_(sh), rows = _rows_(sh), cnt = { 이용중: 0, 등록: 0, 종결: 0, 빈칸: 0, 기타: {} };
  rows.forEach(function (r) {
    if (!r['회원ID']) return;
    var st = String(r['이용상태'] == null ? '' : r['이용상태']).trim();
    if (st === '이용중') { cnt.이용중++; if (commit) sh.getRange(r._row, hm['이용상태'] + 1).setNumberFormat('@').setValue('등록'); }
    else if (st === '등록') cnt.등록++;
    else if (st === '종결') cnt.종결++;
    else if (st === '') cnt.빈칸++;
    else cnt.기타[st] = (cnt.기타[st] || 0) + 1;
  });
  var out = ['■ 이용상태 이용중 → 등록 ' + (commit ? '실행' : '미리보기(아무것도 쓰지 않음)'),
    '  ' + (commit ? '바꿈 ' : '바꿀 것 ') + cnt.이용중 + '건 · 이미 등록 ' + cnt.등록 + ' · 종결 ' + cnt.종결 + ' · 빈칸 ' + cnt.빈칸 + (Object.keys(cnt.기타).length ? ' · 그 밖의 값 ' + JSON.stringify(cnt.기타) : '')];
  if (!commit) out.push('  ※ 아무것도 쓰지 않았습니다. 시트 수식 확인 후 실행_이용상태등록변경 을 실행하세요.');
  else out.push('  ※ 현황 대시보드의 저장된 요약은 다음 자동 갱신 때(또는 갱신 버튼) 새 값으로 다시 계산됩니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
function 미리보기_이용상태등록변경() { return _statusMigrate_(false); }
function 실행_이용상태등록변경() { return _statusMigrate_(true); }

// ── 중복 등록된 회원 합치기 (2026-10-31, 사용자: 같은 사람이 두 번 들어간 데이터 정리) ───────────────────────────────
//   같은 사람이 회원기초정보에 두 줄(두 회원ID)로 있을 때, 지울 쪽 줄에 연결된 모든 기록(일지·ISP·목표·약물·증상·취업·출력·임시저장 등)을 남길 쪽으로 옮기고 지울 줄을 삭제한다.
//   · 기록이 하나라도 연결돼 있으면 deleteMember 는 삭제를 막으므로, 이 함수가 기록을 먼저 옮긴 뒤 삭제한다. 기록은 하나도 사라지지 않는다.
//   · 남길 쪽에 비어 있는 항목(연락처·성별·근태기기ID 등)은 지울 쪽 값으로 채운다(남길 쪽에 값이 있으면 그대로).
//   · 두 줄의 정보가 서로 다르면(이름·생년월일·연락처·담당자 등) 그냥 합친다 — 남길 쪽 값을 그대로 두고, 지울 쪽에서 값이 달랐던 항목은 남길 쪽 '비고'에 적어 둔다(담당자가 보고 고친다. 사용자 결정 2026-10-31).
//   · 먼저 미리보기_회원병합('남길ID','지울ID') 로 누가 어떻게 합쳐지는지 보고(아무것도 쓰지 않음), 맞으면 실행_회원병합('남길ID','지울ID').
//     ID 는 'M0021' 처럼 쓰거나 숫자만(392) 써도 된다. 이름은 첫 글자만 보인다. 되돌릴 수 없으니 실행 전에 스프레드시트 사본을 만들어 두길 권한다.
function _sgMask_(name) { var s = String(name || ''); return s ? s.charAt(0) + new Array(s.length).join('*') : ''; }          // 로그에 이름 대신 첫 글자만
function _mid_(v) { var t = String(v == null ? '' : v).trim(); return /^\d+$/.test(t) ? 'M' + ('0000' + t).slice(-4) : t.toUpperCase(); }
function _mergeMembers_(keepIn, dropIn, commit, force) {
  _requireSuperAdmin_();
  var keep = _mid_(keepIn), drop = _mid_(dropIn), out = [];
  if (!keep || !drop || keep === drop) { var m0 = '남길ID 와 지울ID 를 서로 다르게 넣으세요. 예) 미리보기_회원병합("M0021", "M0022")'; Logger.log(m0); return m0; }
  var sh = _memberSheet_(), hm = _headerMap_(sh), rows = _rows_(sh);
  var K = rows.filter(function (r) { return String(r['회원ID']).trim() === keep; })[0], D = rows.filter(function (r) { return String(r['회원ID']).trim() === drop; })[0];
  if (!K || !D) { var m1 = '회원을 찾지 못했습니다: ' + (!K ? keep + ' ' : '') + (!D ? drop : ''); Logger.log(m1); return m1; }
  function desc(r) { return r['회원ID'] + ' · ' + _sgMask_(String(r['이름'] || '')) + ' · ' + (r['성별'] || '-') + ' · ' + ((_ymd_(r['생년월일']) || '').slice(2, 4) || '--') + '년생 · ' + (r['이용구분'] || '-') + ' · ' + _statusNorm_(r['이용상태']) + ' · 담당 ' + (r['담당자'] || '-') + ' · 근태기기ID ' + (r['근태기기ID'] || '-'); }
  out.push('■ 회원 합치기 ' + (commit ? '실행' : '미리보기(아무것도 쓰지 않음)'));
  out.push('  남길 쪽: ' + desc(K)); out.push('  지울 쪽: ' + desc(D));
  // 값이 서로 다른 항목(둘 다 값이 있는데 다름) — 합친 뒤 남길 쪽 비고에 적어 담당자가 확인·수정하게 한다
  var diffs = []; 회원항목_.forEach(function (k) {
    if (k === '비고' || k === '이용상태') return;
    var a = String(_ymd_(K[k]) || K[k] || '').trim(), b = String(_ymd_(D[k]) || D[k] || '').trim();
    if (a && b && a !== b) diffs.push(k + ' ' + b);
  });
  out.push('  값이 서로 다른 항목: ' + (diffs.length ? diffs.map(function (x) { return x.split(' ')[0]; }).join(', ') + ' — 남길 쪽 값을 유지하고, 지울 쪽 값은 비고에 적어 둡니다(담당자가 확인)' : '없음'));
  // 연결된 기록 — 회원ID 칸이 있는 모든 시트
  var ss = _ss_('기초정보_SS_ID'), moved = {}, total = 0, work = [];
  ss.getSheets().forEach(function (s) {
    var name = s.getName(); if (name === '회원기초정보' || s.getLastRow() < 2) return;
    var head = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(function (x) { return String(x || '').trim(); }), ci = head.indexOf('회원ID');
    if (ci < 0) return;
    var col = s.getRange(2, ci + 1, s.getLastRow() - 1, 1).getValues(), hit = [];
    for (var i = 0; i < col.length; i++) if (String(col[i][0]).trim() === drop) hit.push(i + 2);
    if (hit.length) { moved[name] = hit.length; total += hit.length; work.push({ sh: s, col: ci + 1, rows: hit }); }
  });
  // 임시저장(JSON 안의 회원ID)
  var drafts = [], dsh = ss.getSheetByName('임시저장');
  if (dsh && dsh.getLastRow() > 1) {
    var dh = dsh.getRange(1, 1, 1, dsh.getLastColumn()).getValues()[0].map(function (x) { return String(x || '').trim(); }), di = dh.indexOf('데이터JSON');
    if (di >= 0) { var dv = dsh.getRange(2, di + 1, dsh.getLastRow() - 1, 1).getValues(); for (var j = 0; j < dv.length; j++) if (String(dv[j][0]).indexOf('"회원ID":"' + drop + '"') >= 0) drafts.push({ row: j + 2, col: di + 1, text: String(dv[j][0]) }); }
  }
  if (drafts.length) { moved['임시저장'] = drafts.length; total += drafts.length; }
  out.push('  옮길 기록: ' + (total ? Object.keys(moved).map(function (k) { return k + ' ' + moved[k]; }).join(' · ') + ' (합계 ' + total + '건)' : '없음'));
  var fill = []; 회원항목_.forEach(function (k) { if (k === '이용상태') return; var kv = K[k], dv2 = D[k]; if ((kv === '' || kv == null) && dv2 !== '' && dv2 != null && hm[k] != null) fill.push(k); });
  out.push('  남길 쪽 빈칸을 채울 항목: ' + (fill.length ? fill.join(', ') : '없음'));
  if (!commit) { out.push('  ※ 아무것도 쓰지 않았습니다. 맞으면 실행_회원병합("' + keep + '", "' + drop + '") 을 실행하세요.'); var t1 = out.join('\n'); Logger.log(t1); return t1; }

  work.forEach(function (w) { w.rows.forEach(function (r) { w.sh.getRange(r, w.col).setNumberFormat('@').setValue(keep); }); });
  drafts.forEach(function (d) { dsh.getRange(d.row, d.col).setValue(d.text.split('"회원ID":"' + drop + '"').join('"회원ID":"' + keep + '"')); });
  fill.forEach(function (k) { sh.getRange(K._row, hm[k] + 1).setValue(D[k]); });
  if (diffs.length && hm['비고'] != null) {
    var note = '[' + _todayYmd_() + ' 중복 회원 ' + drop + ' 합침 — 그 줄의 값: ' + diffs.join(', ') + ' · 확인 후 이 메모는 지우세요]';
    var old = String(K['비고'] || '').trim();
    sh.getRange(K._row, hm['비고'] + 1).setValue(old ? old + '\n' + note : note);
  }
  sh.deleteRow(D._row);
  out.push('  ✔ 기록 ' + total + '건을 ' + keep + ' 로 옮기고, ' + drop + ' 줄을 삭제했습니다.');
  out.push('  ※ 잔여 캐시·현황 요약은 다음 갱신 때 반영됩니다.');
  var t2 = out.join('\n'); Logger.log(t2); return t2;
}
function 미리보기_회원병합(남길ID, 지울ID) { return _mergeMembers_(남길ID, 지울ID, false); }
function 실행_회원병합(남길ID, 지울ID) { return _mergeMembers_(남길ID, 지울ID, true); }

// ── 기존 정원회원의 정원 등록일 채우기 (2026-10-31, 편집기에서 실행) ──────────────────────────────────────────────
//   지금까지 정원회원으로 등록된 사람은 등록일(이용시작일 열)에 정원회원이 된 날이 적혀 있다. 새로 만든 '정원등록일' 열에 그 날짜를 복사한다.
//   · 이용구분이 정원회원이고 등록일이 있고 정원등록일이 비어 있는 회원만 채운다. 정원외 회원은 건드리지 않는다. 정원등록일이 이미 있으면 그대로 둔다.
//   · ⚠ 정원외로 시작했다가 이미 정원회원이 된 회원은 등록일이 '정원외로 시작한 날'이라 정원등록일이 틀리게 채워진다 — 그런 회원은 실행 뒤 회원 관리에서 정원 등록일을 직접 고쳐야 한다.
//   · 미리보기_정원등록일채우기() 는 아무것도 쓰지 않고 인원만 센다. 실행_정원등록일채우기() 가 열을 만들고 값을 채운다. 여러 번 실행해도 안전.
function _jwDateFill_(commit) {
  _requireSuperAdmin_();
  if (commit) _memberTeamCol_();
  var sh = _memberSheet_(), hm = _headerMap_(sh), rows = _rows_(sh), c = { 채움: 0, 등록일없음: 0, 이미있음: 0, 정원외: 0, 청년: 0, 그밖: 0 };
  rows.forEach(function (r) {
    if (!r['회원ID']) return;
    var g = String(r['이용구분'] || '').trim();
    if (g === '정원외') { c.정원외++; return; }
    if (g !== '정원회원') { c.그밖++; return; }
    if (hm['정원등록일'] != null && String(r['정원등록일'] || '').trim()) { c.이미있음++; return; }
    var d = _ymd_(r['이용시작일']);
    if (!d) { c.등록일없음++; return; }
    c.채움++;
    if (commit) sh.getRange(r._row, hm['정원등록일'] + 1).setNumberFormat('@').setValue(d);
  });
  var out = ['■ 정원 등록일 채우기 ' + (commit ? '실행' : '미리보기(아무것도 쓰지 않음)'),
    '  ' + (commit ? '채움 ' : '채울 것 ') + c.채움 + '명(정원회원의 등록일 → 정원 등록일) · 이미 있음 ' + c.이미있음 + ' · 등록일이 비어 못 채움 ' + c.등록일없음,
    '  건드리지 않음: 정원외 ' + c.정원외 + '명' + (c.그밖 ? ' · 이용구분 없음·기타 ' + c.그밖 + '명' : ''),
    '  ※ 정원외로 시작했다가 이미 정원회원이 된 회원은 정원 등록일이 처음 등록한 날로 채워지니, 실행 뒤 회원 관리에서 직접 고쳐 주세요.'];
  if (!commit) out.push('  ※ 아무것도 쓰지 않았습니다. 괜찮으면 실행_정원등록일채우기 를 실행하세요.');
  var text = out.join('\n'); Logger.log(text); return text;
}
function 미리보기_정원등록일채우기() { return _jwDateFill_(false); }
function 실행_정원등록일채우기() { return _jwDateFill_(true); }

