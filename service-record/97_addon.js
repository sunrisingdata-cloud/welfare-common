// ============================================================================
// 부가 영역 (§7) — 약물이력 · 증상관찰 · 회원변동이력 · 취업
//   약물이력/증상관찰 시트와 append 함수(medAdd/symptomAdd/getMemberMeds)는
//   96_isp.js 에 이미 있음. 여기서는 조회/수정/UI 지원 함수를 추가한다.
//   전부 결재 없음 — 기록만.
// ============================================================================

// ── 약물 이력 (§7.1) ─────────────────────────────────────────────────────
//   약물 하나 = 한 행. 변경(증량·감량·변경·중단) 시 기존 행에 종료일 기록 + 새 행 추가.
//   종료일 공란 = 현재 유효.
var 약물변경유형_LIST = ['신규', '증량', '감량', '변경', '중단', '재개'];

function medFullList(회원ID) {
  _requireMemberAccess_(회원ID);
  safe_(_delReqReconcile_);          // 승인됐는데 아직 지우지 못한 삭제 요청이 있으면 먼저 처리(97_med_delete.js)
  var delSt = safe_(function () { return _delReqStates_((safe_(whoAmI) || {}).employee); }) || {};
  if (delSt._error) delSt = {};
  return _rows_(_medSheet_())
    .filter(function (r) { return r['약물이력ID'] && (!회원ID || String(r['회원ID']) === String(회원ID)); })
    .map(function (r) {
      return {
        약물이력ID: r['약물이력ID'], 회원ID: r['회원ID'], 약물명: _medNameOf_(r['약물명']), 용량: r['용량'], 복용법: r['복용법'],
        시작일: _ymd_(r['시작일']), 종료일: _ymd_(r['종료일']), 변경유형: r['변경유형'],
        등록경로: r['등록경로'], 작성자: r['작성자'], 삭제요청: delSt[String(r['약물이력ID'])] || null
      };
    })
    .sort(function (a, b) { return String(b.시작일 || '').localeCompare(String(a.시작일 || '')); });
}

// 신규 약물 추가
function medRegister(회원ID, data) { // 작성자는 화면 값을 받지 않고 항상 로그인한 직원
  data = data || {};
  if (!회원ID || !String(data.약물명 || '').trim()) return { success: false, message: '회원과 약물명을 입력하세요.' };
  _requireMemberAccess_(회원ID);
  var id = medAdd(회원ID, {
    약물명: data.약물명, 용량: data.용량, 복용법: data.복용법,
    시작일: data.시작일 || _todayYmd_(), 변경유형: '신규'
  }, data.등록경로 || '수동', (safe_(whoAmI).employee || {}).직원ID || '');
  return { success: true, 약물이력ID: id };
}

// 잘못 저장한 약물 기록을 그 줄에서 바로 고친다(새 줄·종료일 처리 없음). 실제로 약이 바뀐 건 medChange.
function medUpdate(약물이력ID, data) {
  _requireStaff_();
  data = data || {};
  var sh = _medSheet_(), rows = _rows_(sh), old = null;
  for (var i = 0; i < rows.length; i++) if (String(rows[i]['약물이력ID']) === String(약물이력ID)) { old = rows[i]; break; }
  if (!old) return { success: false, message: '약물 행을 찾을 수 없습니다.' };
  var _g = _requireMemberAccess_(old['회원ID']);
  if (!_memberEditRight_(_g, String((getMember(old['회원ID']) || {}).담당자 || '')).edit) return { success: false, message: '약물·주거이력 고치기는 회원 담당자·팀장·행정담당자만 할 수 있습니다.' };          // 2026-12-17 사용자 결정
  var 명 = String(data.약물명 == null ? old['약물명'] : data.약물명).trim();
  if (!명) return { success: false, message: '약물명을 입력하세요.' };
  var 시작 = _ymd_(data.시작일) || _ymd_(old['시작일']), 종료 = data.종료일 == null ? _ymd_(old['종료일']) : (_ymd_(data.종료일) || '');
  if (!시작) return { success: false, message: '시작일을 입력하세요.' };
  if (종료 && 종료 < 시작) return { success: false, message: '종료일이 시작일보다 앞섭니다.' };
  _updateRow_(sh, old._row, {
    약물명: 명, 용량: data.용량 == null ? old['용량'] : data.용량, 복용법: data.복용법 == null ? old['복용법'] : data.복용법,
    시작일: 시작, 종료일: 종료
  });
  return { success: true, 약물이력ID: 약물이력ID };
}

// 기존 약물 변경: 기존 행 종료일 기록 + (중단이 아니면) 새 행 추가
function medChange(약물이력ID, 변경유형, data) {
  _requireStaff_();
  data = data || {};
  var sh = _medSheet_(), rows = _rows_(sh), old = null;
  for (var i = 0; i < rows.length; i++) if (String(rows[i]['약물이력ID']) === String(약물이력ID)) { old = rows[i]; break; }
  if (!old) return { success: false, message: '약물 행을 찾을 수 없습니다.' };
  _requireMemberAccess_(old['회원ID']);
  var 변경일 = data.변경일 || _todayYmd_();
  _updateRow_(sh, old._row, { 종료일: 변경일 });
  if (변경유형 === '중단') return { success: true, stopped: true };
  var id = medAdd(old['회원ID'], {
    약물명: old['약물명'],  // 약물명 고정 — 다른 약이면 '신규 약물 추가'로
    용량: data.용량 != null && data.용량 !== '' ? data.용량 : old['용량'],
    복용법: data.복용법 != null && data.복용법 !== '' ? data.복용법 : old['복용법'],
    시작일: 변경일, 변경유형: 변경유형 || '변경'
  }, data.등록경로 || '수동', (safe_(whoAmI).employee || {}).직원ID || '');
  return { success: true, 약물이력ID: id };
}

// ── 증상 관찰 (§7.2) ─────────────────────────────────────────────────────
function symptomFullList(회원ID) {
  _requireMemberAccess_(회원ID);
  return _rows_(_symSheet_())
    .filter(function (r) { return r['관찰ID'] && (!회원ID || String(r['회원ID']) === String(회원ID)); })
    .map(function (r) {
      return {
        관찰ID: r['관찰ID'], 회원ID: r['회원ID'], 발생일자: _ymd_(r['발생일자']),
        증상: r['증상'], 증상변화내용: r['증상변화내용'], 상세내용: r['상세내용'],
        등록경로: r['등록경로'], 작성자: r['작성자']
      };
    })
    .sort(function (a, b) { return String(b.발생일자 || '').localeCompare(String(a.발생일자 || '')); });
}
function symptomRegister(회원ID, data) {
  data = data || {};
  if (!회원ID || !String(data.증상 || '').trim()) return { success: false, message: '회원과 증상을 입력하세요.' };
  _requireMemberAccess_(회원ID);
  var id = symptomAdd(회원ID, data.발생일자 || _todayYmd_(), data.증상, data.증상변화내용, data.상세내용,
    data.등록경로 || '수동', (safe_(whoAmI).employee || {}).직원ID || '');
  return { success: true, 관찰ID: id };
}

// ── 회원 변동 이력 (§7.3) ────────────────────────────────────────────────
//   logMemberEvent / getMemberEvents 는 95_individual.js. 여기선 수동입력 + 사건유형 관리.
function addMemberEventManual(회원ID, 사건유형, 날짜, 상세, 일지ID) {
  var g = _requireMemberAccess_(회원ID);
  if (!회원ID || !사건유형) return { success: false, message: '회원과 사건유형을 선택하세요.' };
  // 회원 정보 칸을 바꾸는 사건유형이면 회원 수정 권한과 같게(담당자·팀장·행정담당자, 70_member.js _memberEditRight_)
  var et = getEventTypes().filter(function (e) { return e['사건유형명'] === 사건유형; })[0];
  if (et && et['상태변경대상컬럼'] && 상세) {
    var m = _getMemberUnsafe_(회원ID);
    if (!m || !_memberEditRight_(g, String(m.담당자 || '')).edit) return { success: false, message: '이 회원의 정보는 담당자·팀장·행정담당자만 고칠 수 있습니다. 담당자에게 요청해 주세요.' };
  }
  var actor = (safe_(whoAmI).employee || {}).직원ID || '';
  var id = logMemberEvent_(회원ID, 사건유형, 날짜 || _todayYmd_(), 상세 || '', 일지ID || '', actor);
  return { success: true, 이력ID: id };
}
// 설정 메뉴용: 사건유형 자유 추가 ('상태변경대상컬럼' = 회원기초정보 컬럼명 or 공란)
var 회원기초정보_컬럼_LIST = ['주치의', '병원', '복지카드', '수급자격', '장애등급', '주소', '연락처', '이용상태'];
function getEventTypesFull() {
  _requireStaff_();
  return _rows_(_sheet_('기초정보_SS_ID', '사건유형')).map(function (r) {
    return {
      사건유형명: r['사건유형명'], 상태변경대상컬럼: r['상태변경대상컬럼'] || '',
      일지연결: r['일지연결'] || '', 활성: r['활성'] || 'Y'
    };
  });
}
function addEventType(명, 상태변경대상컬럼, 일지연결) {
  _requireSuperAdmin_();
  if (!String(명 || '').trim()) return { success: false, message: '사건유형명을 입력하세요.' };
  var sh = _sheet_('기초정보_SS_ID', '사건유형');
  var exist = _rows_(sh).filter(function (r) { return r['사건유형명'] === 명; })[0];
  if (exist) return { success: false, message: '이미 있는 사건유형입니다.' };
  _append_(sh, { 사건유형명: 명, 상태변경대상컬럼: 상태변경대상컬럼 || '', 일지연결: 일지연결 || 'N', 활성: 'Y' });
  return { success: true };
}

// ── 취업 영역 (§7.4) ─────────────────────────────────────────────────────
//   취업장 목록 = 기초정보/취업장목록 (취업장방문일지가 이미 참조).
//   취업 기록 = 개별지원/취업기록. **한 취업 건 = 한 행** (입사~퇴사). 회원×취업장×입사일 upsert.
var 취업_고용유형_LIST = _listOverride_('고용유형', ['지원고용', '과도기고용', '독립고용', '일반고용', '기타']);
var 취업_근무형태_LIST = ['상용직', '기간제', '일용직', '일시취업', '일경험', '기타'];
var 취업_근무형태_설명_ = {
  '상용직': '기한의 정함이 없는 일반적인 정규직(전일제·단시간 모두 포함 가능)',
  '기간제': '계약 기간의 정함이 있는 근로 형태',
  '일용직': '하루 단위 또는 단기 기간으로 고용되는 형태',
  '일시취업': '짧은 기간 동안 일회성이나 단발성으로 참여하는 근로 형태',
  '일경험': '본격적인 취업 전 단계의 훈련, 현장 실습, 일 경험 프로그램 참여 형태',
  '기타': '위 유형에 해당하지 않는 경우'
};
var 취업_급여형태_LIST = ['시급', '일급', '월급', '연봉'];
var 취업_사대보험_LIST = ['가입', '일부가입', '미가입'];
var 취업_재직상태_LIST = ['재직', '휴직', '퇴사'];

var _EMPREC_HEADERS_ = ['기록ID', '회원ID', '회원명', '취업장코드', '취업장명',
  '고용유형', '직무명', '근무형태', '주당근무일수', '주당근로시간',
  '급여형태', '급여액', '사대보험', '입사일', '퇴사일', '재직상태', '퇴사사유',
  '고용지원금', '비고', '작성자', '생성일시', '최종수정일'];

function _empRecSheet_() {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '취업기록', _EMPREC_HEADERS_);
  safe_(function () { _addMissingCols_(sh, _EMPREC_HEADERS_); });
  return sh;
}
function getEmploymentConfig() {
  return {
    고용유형: 취업_고용유형_LIST, 근무형태: 취업_근무형태_LIST, 근무형태설명: 취업_근무형태_설명_, 급여형태: 취업_급여형태_LIST,
    사대보험: 취업_사대보험_LIST, 재직상태: 취업_재직상태_LIST
  };
}
function getWorksitesFull() {
  _requireStaff_();
  return _rows_(_sheet_('기초정보_SS_ID', '취업장목록')).map(function (r) {
    return {
      취업장코드: r['취업장코드'], 취업장명: r['취업장명'], 주소: r['주소'], 담당자: r['담당자'],
      연락처: r['연락처'], 일자리특성: r['일자리특성'], 기준급여: r['기준급여'], 활성: r['활성'] || 'Y'
    };
  });
}
function saveWorksite(data) {
  _requireStaff_();
  data = data || {};
  if (!String(data.취업장명 || '').trim()) return { success: false, message: '취업장명을 입력하세요.' };
  var sh = _sheet_('기초정보_SS_ID', '취업장목록');
  var code = data.취업장코드;
  var obj = {
    취업장명: data.취업장명, 주소: data.주소 || '', 담당자: data.담당자 || '', 연락처: data.연락처 || '',
    일자리특성: data.일자리특성 || '', 기준급여: data.기준급여 || '', 활성: data.활성 || 'Y'
  };
  if (code) {
    var rows = _rows_(sh);
    for (var i = 0; i < rows.length; i++) if (String(rows[i]['취업장코드']) === String(code)) { _updateRow_(sh, rows[i]._row, obj); return { success: true, 취업장코드: code }; }
  }
  code = 'W' + ('000' + (Math.max(0, sh.getLastRow() - 1) + 1)).slice(-4);
  obj['취업장코드'] = code;
  _append_(sh, obj);
  return { success: true, 취업장코드: code };
}
function getEmploymentRecords(회원ID) {
  _requireMemberAccess_(회원ID);
  return _empRecsOf_(회원ID);
}
// 권한 확인 없이 읽기 — 이미 확인한 호출(getMemberCategories)과 새벽 일괄 계산(동기화_회원구분) 전용
function _empRecsOf_(회원ID) {
  return _rows_(_empRecSheet_())
    .filter(function (r) { return r['기록ID'] && (!회원ID || String(r['회원ID']) === String(회원ID)); })
    .map(function (r) {
      var o = {}; for (var k in r) { if (k === '_row') continue; o[k] = _pdfSafe_(r[k]); }
      o.입사일 = _ymd_(o.입사일) || o.입사일 || '';
      o.퇴사일 = _ymd_(o.퇴사일) || o.퇴사일 || '';
      return o;
    })
    .sort(function (a, b) { return String(b.입사일 || b.연월 || '').localeCompare(String(a.입사일 || a.연월 || '')); });
}
function saveEmploymentRecord(data) {
  _requireStaff_();
  data = data || {};
  if (data.회원ID) _requireMemberAccess_(data.회원ID);
  if (!data.회원ID || !data.취업장코드) return { success: false, message: '회원·취업장은 필수입니다.' };
  if (!String(data.입사일 || '').trim()) return { success: false, message: '입사일을 입력하세요.' };
  var member = getMember(data.회원ID);
  var ws = getWorksitesFull().filter(function (w) { return w.취업장코드 === data.취업장코드; })[0];
  var sh = _empRecSheet_();
  var 재직 = data.재직상태 || (String(data.퇴사일 || '').trim() ? '퇴사' : '재직');
  var obj = {
    회원ID: data.회원ID, 회원명: member ? member.이름 : '',
    취업장코드: data.취업장코드, 취업장명: ws ? ws.취업장명 : '',
    고용유형: data.고용유형 || '', 직무명: data.직무명 || '',
    근무형태: data.근무형태 || '', 주당근무일수: data.주당근무일수 || '', 주당근로시간: data.주당근로시간 || '',
    급여형태: data.급여형태 || '', 급여액: data.급여액 || '', 사대보험: data.사대보험 || '',
    입사일: _ymd_(data.입사일), 퇴사일: _ymd_(data.퇴사일), 재직상태: 재직, 퇴사사유: data.퇴사사유 || '',
    고용지원금: data.고용지원금 || '', 비고: data.비고 || '', 최종수정일: _nowStr_()
  };
  // upsert: 기록ID 있으면 그 행, 없으면 같은 회원+취업장+입사일
  var rows = _rows_(sh);
  for (var i = 0; i < rows.length; i++) {
    var hit = data.기록ID ? (String(rows[i]['기록ID']) === String(data.기록ID))
      : (String(rows[i]['회원ID']) === String(data.회원ID) &&
        String(rows[i]['취업장코드']) === String(data.취업장코드) &&
        String(_ymd_(rows[i]['입사일'])) === String(_ymd_(data.입사일)));
    if (hit) { _updateRow_(sh, rows[i]._row, obj); return { success: true, 기록ID: rows[i]['기록ID'], updated: true }; }
  }
  var id = nextSeq_('EM');
  obj['기록ID'] = id; obj['작성자'] = (safe_(whoAmI).employee || {}).직원ID || ''; obj['생성일시'] = _nowStr_();
  _append_(sh, obj);
  return { success: true, 기록ID: id };
}

// ── 프론트 부팅 묶음 ─────────────────────────────────────────────────────
function getAddonConfig() {
  _requireStaff_();
  return {
    members: safe_(function () {
      return getMembers({ 이용상태: '등록' }).map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름, 이용구분: m.이용구분, 참여사업: m.참여사업 || '' }; });
    }),
    약물변경유형: 약물변경유형_LIST,
    사건유형: safe_(getEventTypesFull),
    회원기초정보컬럼: 회원기초정보_컬럼_LIST,
    worksites: safe_(getWorksitesFull),
    health: safe_(getHealthConfig),
    취업: getEmploymentConfig(),
    주거: { 동거인: 주거_동거인_LIST, 주거형태: 주거_형태_LIST }
  };
}

// 회원 1명 부가정보 한 번에 (약물·증상·변동이력·취업기록)
function getMemberAddon(회원ID) {
  _requireMemberAccess_(회원ID);
  return {
    회원: safe_(function () { return getMember(회원ID); }),
    약물: safe_(function () { return medFullList(회원ID); }),
    증상: safe_(function () { return symptomFullList(회원ID); }),
    변동이력: safe_(function () { return getMemberEvents(회원ID); }),
    취업기록: safe_(function () { return getEmploymentRecords(회원ID); }),
    주거이력: safe_(function () { return getResidenceRecords(회원ID); }),
    구분: safe_(function () { return getMemberCategories(회원ID); }),
    건강: safe_(function () { return getHealthList(회원ID); }),
    목표이력: safe_(function () { return goalHistory(회원ID); })
  };
}
