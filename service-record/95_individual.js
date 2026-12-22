// ============================================================================
// 개별형 일지 5종 (§5) — 1건 = 1명, 세션/참여기록 분리 불필요
//   공통 라벨: 회원명_일지종류_날짜
//   개별지원_SS_ID 에 종류별 시트. 조회권한 = 개별형(담당자+팀장+국장+원장).
//   위기개입·종결은 작성 시 회원변동이력에 사건 자동 생성.
// ============================================================================

// 종류별 스키마. type: text|date|time|textarea|number|select|member|worksite
var IND_TYPES = {
  가정방문: {
    code: '가정방문', 명: '가정방문일지', prefix: 'HV', sheet: '가정방문',
    fields: [
      { k: '일시', t: 'date' }, { k: '회원명', t: 'member', req: true }, { k: '장소', t: 'text' },
      { k: '방문목적', t: 'textarea' }, { k: '방문내용', t: 'textarea', req: true }, { k: '향후계획', t: 'textarea' },
      { k: '사진URL', t: 'file', accept: 'image/*' }
    ]
  },
  가족지원: {
    code: '가족지원', 명: '가족지원일지', prefix: 'FS', sheet: '가족지원',
    fields: [
      { k: '일시', t: 'date' }, { k: '회원명', t: 'member', req: true },
      { k: '가족관계', t: 'select', opts: ['모', '부', '배우자', '자녀', '형제자매', '기타'] },
      { k: '상담방법', t: 'select', opts: ['대면', '전화'] },
      { k: '장소', t: 'text' }, { k: '지원목적', t: 'textarea' }, { k: '지원내용', t: 'textarea', req: true }, { k: '향후계획', t: 'textarea' }
    ]
  },
  위기개입: {
    code: '위기개입', 명: '위기개입일지', prefix: 'CI', sheet: '위기개입',
    fields: [
      { k: '일시', t: 'date' }, { k: '회원명', t: 'member', req: true },
      { k: '위기유형', t: 'select', opts: ['자타해위험', '증상악화', '입원', '재정', '신체질환', '기타'], req: true },
      { k: '위기내용', t: 'textarea', req: true }, { k: '조치내용', t: 'textarea', req: true }, { k: '향후계획', t: 'textarea' }
    ],
    onSave: function (id, data, 회원ID, authorId) {
      logMemberEvent_(회원ID, '위기개입', data.일시 || _todayYmd_(), data.위기유형 || '', id, authorId);
    }
  },
  종결사후관리: {
    code: '종결사후관리', 명: '종결 및 사후관리일지', prefix: 'TC', sheet: '종결사후관리',
    fields: [
      { k: '회원명', t: 'member', req: true }, { k: '종결일', t: 'date', req: true },
      { k: '종결사유', t: 'textarea', req: true }, { k: '퇴소후계획', t: 'textarea' },
      { k: '1차지원일', t: 'date' }, { k: '1차지원내용', t: 'textarea' },
      { k: '2차지원일', t: 'date' }, { k: '2차지원내용', t: 'textarea' },
      { k: '3차지원일', t: 'date' }, { k: '3차지원내용', t: 'textarea' }
    ],
    onSave: function (id, data, 회원ID, authorId) { _closeByJournal_(id, data, 회원ID, authorId); }
  },
  // 2026-11-19 편지 양식으로 개편(97_doctor_letter.js) — '목적' 입력 칸은 없앴다(옛 기록의 목적 값은 시트에 그대로 남아 보기 화면에 나온다). 제출 때 편지 숫자를 '편지데이터JSON' 칸에 저장.
  // 2026-10-28 옛 앱시트 '주치의연락'(주치의의뢰서) 36건 이전과 함께 추가 — 주치의에게 연락·의뢰한 내용을 남기는 기록. 결재 없음(옛 앱에도 작성상태만 있었음), 제출하면 바로 완료.
  주치의연락: {
    code: '주치의연락', 명: '주치의 연락', prefix: 'DC', sheet: '주치의연락', 결재없음: true,
    fields: [
      { k: '일시', t: 'date' }, { k: '회원명', t: 'member', req: true },
      { k: '내용', t: 'textarea', req: true }, { k: '요청사항', t: 'textarea' }
    ]
  },
  취업장방문: {
    code: '취업장방문', 명: '취업장방문일지', prefix: 'WV', sheet: '취업장방문',
    결재상한: '최상',
    // 방문 1건 = 일지 1건 (모바일 현장 입력). 기존 양식은 월 1장이지만 앱은 방문마다 작성.
    fields: [
      { k: '취업장', t: 'worksite', req: true },
      { k: '방문일', t: 'date', req: true },
      { k: '방문시작시간', t: 'time' }, { k: '방문종료시간', t: 'time' },
      { k: '회원명', t: 'member', req: true },
      { k: '방문구분', t: 'radio', opts: ['정기방문', '적응기간', '대체근무'] },   // 하나만 선택(2026-10: 여러 개 고르던 것을 단독 선택으로)
      { k: '면담대상', t: 'radio', opts: ['회원', '고용주', '가족', '기타'] },
      { k: '_점검', t: 'section', label: '1. 회원 개인 및 근무 상황 점검' },   // 1~5 눈금 양끝의 뜻(매우 미흡/매우 양호)은 각 항목 줄에 붙는다
      { k: '신체건강', t: 'rate5' }, { k: '정신건강', t: 'rate5' }, { k: '근태관리', t: 'rate5' },
      { k: '위생관리', t: 'rate5' }, { k: '복장관리', t: 'rate5' }, { k: '근무숙달정도', t: 'rate5' },
      { k: '대인관계_동료', t: 'rate5' }, { k: '고용주만족도', t: 'rate5' },
      { k: '_목표', t: 'section', label: '2. 직업유지 실천목표 · 지원 및 면담내용' },
      { k: '취업목표', t: 'wjgoals' },
      { k: '[직원] 취업지원내용', t: 'textarea' },
      { k: '[고용주] 면담 및 지원내용', t: 'textarea' }
    ],
    onSave: function (id, data, 회원ID, authorId) {
      safe_(function () { _syncWorkVisitGoals_(회원ID, id, data.취업목표 || []); });
    }
  }
};

// 취업장방문일지 점검 8항목 (양식 순서)
var 취업장방문_점검항목 = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도'];

function getIndividualTypes() {
  return Object.keys(IND_TYPES).map(function (c) {
    var t = IND_TYPES[c];
    return { code: c, 명: t.명, fields: t.fields, 결재없음: _noAppr_(c, t), 결재상한: _capOf_(c, t) };
  });
}

function getIndividualConfig() {
  _requireStaff_();
  return {
    types: getIndividualTypes(),
    members: safe_(function () {
      return getMembers({ 이용상태: '등록' }).map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름 }; });
    }),
    // 종결 및 사후관리일지는 이미 종결한 회원도 고른다(2026-11-26)
    종결회원: safe_(function () {
      return getMembers({ 이용상태: '종결' }).map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름, 종결일: m.이용종결일 || '' }; });
    }),
    worksites: safe_(getWorksites)
  };
}

function getWorksites() {
  _requireStaff_();
  return _rows_(_sheet_('기초정보_SS_ID', '취업장목록'))
    .filter(function (r) { return r['취업장코드'] && String(r['활성']).toUpperCase() !== 'N'; })
    .map(function (r) { return { 코드: r['취업장코드'], 명: r['취업장명'], 주소: r['주소'] }; });
}

function _indSheet_(code) { return _sheet_('개별지원_SS_ID', IND_TYPES[code].sheet); }

// data: { 일지ID?(수정), 회원ID, ...fields, 작성자직원ID }
function saveIndividual(code, data, submit, draftId) {
  var _g = _requireStaff_();
  var T = IND_TYPES[code];
  if (!T) return { success: false, message: '일지 종류 오류: ' + code };
  data = data || {};
  var authorId = _authorIdFor_(_g, data);
  var author = authorId ? _getEmployeeById_(authorId) : null;
  var 회원ID = data.회원ID || '';
  var member = 회원ID ? getMember(회원ID) : null;
  _tm_('일지저장:권한·회원확인');
  if (!member) return { success: false, message: '회원을 선택하세요.' };

  if (!submit) {
    var dd = draftSave_(_draftOwnerId_(_g), 'ind:' + code, data, draftId);
    return { success: true, draft: true, draftId: dd.draftId, savedAt: dd.savedAt, note: dd.note, reused: !!dd.reused };
  }
  if (data.일지ID) { var denI = _editDenied_(_g, _rowAt_(_indSheet_(code), _indRowNum_(code, data.일지ID))); if (denI) return { success: false, message: denI }; }          // 남의 일지 덮어쓰기 막기(50_perm.js) — 취업장방문 월 일지도 같은 시트라 여기서 함께
  // 종결 일지로 회원을 종결하는 건 회원 수정 권한이 있는 사람만(2026-12-17 사용자 결정 — 담당자·팀장·행정담당자, 70_member.js). 이미 종결한 회원의 사후관리 기록은 누구나.
  if (code === '종결사후관리' && String(member.이용상태) !== '종결' && !_memberEditRight_(_g, String(member.담당자 || '')).edit) return { success: false, message: '회원 종결은 담당자·팀장·행정담당자만 할 수 있습니다. 임시저장해 두고 담당자에게 요청해 주세요.' };
  // 취업장방문 월 일지(2026-11-16) — 방문기록 배열이 있으면 월 일지 저장(95_workvisit_month.js)
  if (code === '취업장방문' && Array.isArray(data.방문기록)) return _wvmSave_(data, submit, draftId, _g, member, author, authorId);
  // 필수 체크
  for (var i = 0; i < T.fields.length; i++) {
    var f = T.fields[i];
    if (f.req && f.t !== 'member' && !String(data[f.k] || '').trim())
      return { success: false, message: f.k + ' 을(를) 입력하세요.' };
  }

  if (!_noAppr_(code, T)) {          // 직급 방식은 행을 쓰기 전에 막는다(상신은 행을 쓴 뒤 오류가 삼켜진다)
    var defP = getJournalDef(code) || { 일지종류코드: code };
    var pcI = approvalPrecheck_(authorId, _capStage_(defP, defP['결재상한'] || '시작'), data.picks); if (pcI) return pcI;
  }

  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  _tm_('일지저장:잠금');
  try {
    var sh = _indSheet_(code);
    var id = data.일지ID;
    var dateVal = data.일시 || data.방문일 || data.취업장방문일 || data.종결일 || _todayYmd_();
    var 라벨 = buildLabel('{회원명}_{일지종류}_{yyyymmdd}', {
      회원명: member.이름, 일지종류: T.명.replace(/\s+/g, '').replace(/일지$/, ''), date: dateVal
    });
    if (code !== '취업장방문') {          // 같은 문서는 하나(41_dup.js). 취업장방문 월 일지는 95_workvisit_month.js 가 막는다
      var dupD = _dupBlock_(_g, 'ind:' + code, _dupWith_(data, { 일시: dateVal }), id);
      if (dupD) return dupD;
    }
    var oldRow = id && _noAppr_(code, T) ? _rowAt_(sh, _indRowNum_(code, id)) : null;          // 결재 없는 일지를 고칠 때

    var rowObj = { 라벨: 라벨, 회원ID: 회원ID, 회원명: member.이름, 작성자: authorId || '', 작성자명: author ? author.이름 : '' };
    T.fields.forEach(function (f) {
      if (f.t === 'member' || f.t === 'section' || f.t === 'wjgoals') return;
      if (f.k === '취업장') { rowObj['취업장코드'] = data['취업장'] || ''; return; }
      rowObj[f.k] = data[f.k] != null ? data[f.k] : '';
    });
    if (code === '취업장방문') {
      if (data['취업장']) {
        var ws = getWorksites().filter(function (w) { return w.코드 === data['취업장']; })[0];
        rowObj['취업장명'] = ws ? ws.명 : '';
      }
      rowObj['취업목표기록JSON'] = JSON.stringify(data.취업목표 || []);
    }

    if (code === '주치의연락' && !(oldRow && String(oldRow['편지데이터JSON'] || '').length > 2 && String(oldRow['회원ID']) === String(회원ID))) {          // 보낸 편지의 숫자가 나중에 바뀌지 않게 제출 시점 값을 그대로 저장(고칠 때는 처음 값 유지 — 단 회원을 바꾸면 새로 계산, 2026-12-06)
      _addMissingCols_(sh, ['편지데이터JSON']);
      rowObj['편지데이터JSON'] = JSON.stringify(safe_(function () { return _dlBuild_(회원ID, authorId, dateVal); }) || {});
    }
    if (id) {
      _updateRow_(sh, _indRowNum_(code, id), rowObj);
    } else {
      id = nextSeq_(T.prefix);
      rowObj['일지ID'] = id;
      rowObj['결재JSON'] = ''; rowObj['결재상태'] = _noAppr_(code, T) ? '완료' : '작성'; rowObj['PDF_URL'] = ''; rowObj['생성일시'] = _nowStr_();
      _append_(sh, rowObj);
    }

    _tm_('일지저장:시트쓰기');
    if (T.onSave) safe_(function () { T.onSave(id, data, 회원ID, authorId); });
    _tm_('일지저장:후속처리(목표연동 등)');
    if (draftId) draftDelete_(draftId);
    _tm_('일지저장:임시저장지우기');

    if (_noAppr_(code, T)) {
      safe_(function () { _cdsSyncRow_(T.sheet, id); });          // 결재 없는 일지는 저장하는 순간 완료 — 문서함 완료 요약에 한 줄(92_inbox_done.js)
      if (oldRow && String(oldRow['PDF_URL'] || '')) { lock.releaseLock(); safe_(function () { renderPdfForRef_(_indRef_(code, id)); }); }          // 고쳤으면 PDF 도 새로(저장 잠금을 푼 뒤에)
      return { success: true, 일지ID: id, 라벨: 라벨, approval: { state: '완료', status: '완료' } };
    }
    var def = getJournalDef(code) || { 일지종류코드: code };
    var ref = _indRef_(code, id);
    _tm_('일지저장:상신준비');
    var appr = safe_(function () { return approvalSubmit_(ref, authorId, _capStage_(def, def['결재상한'] || '시작'), data.picks); });

    return { success: true, 일지ID: id, 라벨: 라벨, approval: appr };
  } finally { lock.releaseLock(); }
}

function _indRef_(code, id) {
  var member = null;
  try {
    var r = _rowsByKey_(_indSheet_(code), '일지ID', id)[0];          // 그 일지 한 줄만(예전엔 시트 전체, 2026-12-11 속도)
    member = r ? { 회원ID: r['회원ID'], 회원명: r['회원명'] } : null;
  } catch (e) {}
  return {
    ssKey: '개별지원_SS_ID', sheetName: IND_TYPES[code].sheet, keyCol: '일지ID', keyVal: id,
    jsonCol: '결재JSON', statusCol: '결재상태', journalCode: code,
    // 결재봇연동(일지정의 시트, 일지종류별 설정) 켜져 있으면 결재자에게 슬랙 DM+버튼으로 알린다.
    botEnabled: String((getJournalDef(code) || {})['결재봇연동'] || '').toUpperCase() === 'Y',
    pdfOpts: member ? { 회원명: member.회원명, 회원ID: member.회원ID, 일지ID: id } : { 일지ID: id }
  };
}
function _indRowNum_(code, id) {
  var sh = _indSheet_(code), hm = _headerMap_(sh);
  var col = sh.getRange(2, hm['일지ID'] + 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < col.length; i++) if (String(col[i][0]) === String(id)) return i + 2;
  throw new Error('일지를 찾을 수 없음: ' + id);
}

function getIndividuals(code, filter) {
  var _g = _requireStaff_();
  filter = filter || {};
  // viewer 는 서버가 세션에서 직접 판정 — client 가 보낸 filter.viewerEmpId 는 신뢰하지 않는다
  // (신뢰했을 때: 안 보내면 필터가 통째로 빠져 열람권한 밖 일지까지 노출됨).
  var rows = _rows_(_indSheet_(code)).filter(function (r) {
    if (!r['일지ID']) return false;
    if (filter.회원ID && String(r['회원ID']) !== String(filter.회원ID)) return false;
    if (filter.q && String(r['라벨']).indexOf(filter.q) === -1) return false;
    return true;
  });
  if (!_g.superAdmin) rows = filterViewableIndividual(_g.employee.직원ID, rows);
  rows = filterVisibleDocs_(_g, rows);
  return rows.map(function (r) {
    var o = {
      일지ID: r['일지ID'], 라벨: r['라벨'], 회원ID: r['회원ID'], 회원명: r['회원명'],
      작성자명: r['작성자명'], 일시: _ymd_(r['일시'] || r['방문일'] || r['취업장방문일'] || r['종결일']),
      결재상태: r['결재상태'], PDF_URL: r['PDF_URL']
    };
    if (code === '취업장방문' && _wvmIsMonth_(r)) {          // 월 일지 — 년월·취업장·방문 주차·점검 평균을 목록에 보여 준다
      var vs = _wvmVisitsOf_(r), nums = [];
      vs.forEach(function (v) { 취업장방문_점검항목.forEach(function (k) { var n = Number(v[k]); if (n >= 1 && n <= 5) nums.push(n); }); });
      o.월일지 = true; o.년월 = Number(r['년']) + '-' + ('0' + Number(r['월'])).slice(-2); o.취업장명 = r['취업장명'] || '';
      o.방문횟수 = vs.length; o.방문주차 = vs.map(function (v) { return String(v.방문주차 || '').replace('주차', ''); }).filter(String).join('·');
      o.점검평균 = nums.length ? Math.round(nums.reduce(function (a, b) { return a + b; }, 0) / nums.length * 10) / 10 : '';
    }
    return o;
  }).sort(function (a, b) { return (b.일시 || '').localeCompare(a.일시 || ''); });
}

function getIndividual(code, id) {
  var _g = _requireStaff_();
  try {
    if (!IND_TYPES[code]) return { _err: '알 수 없는 일지 종류: ' + code };
    var sh = _indSheet_(code);
    var r = _rowsByKey_(sh, '일지ID', id)[0];
    if (!r) return { _err: '일지를 찾을 수 없습니다: ' + id };
    _tm_('일지열기:줄찾기');
    if (!_g.superAdmin && r['회원ID'] &&
        !canViewIndividual(_g.employee.직원ID, r['회원ID']) &&
        !_canViewViaApproval_(_g.employee.직원ID, r['결재JSON'])) {
      return { _err: '이 기록을 열람할 권한이 없습니다. (담당자·담당 팀장·국장·원장 또는 결재선에 있는 사람만)' };
    }
    if (!docVisible_(_g, r)) return { _err: _DOC_HIDDEN_MSG_ };
    var out = { code: code, 명: IND_TYPES[code].명, fields: JSON.parse(JSON.stringify(IND_TYPES[code].fields)), row: {}, approval: null, 삭제: _docDeleteInfo_(_g, r) };
    try { out.approval = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) {}
    for (var k in r) {
      if (k === '_row') continue;
      var v = r[k];
      out.row[k] = (Object.prototype.toString.call(v) === '[object Date]') ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : v;
    }
    if (code === '주치의연락') out.row['_회원호칭'] = safe_(function () { return _dlHonor_(r['회원ID'], r['일시']); });          // 편지에서 부르는 법(97_doctor_letter.js)
    if (code === '취업장방문') {          // 목표 보완(95_workvisit_goals.js) — 목표가 비어 있으면 앞 일지의 목표를 채워 보이고, 결재 끝난 올해 일지는 목표를 고칠 수 있다
      var inh = safe_(function () { return _wvgOwn_(r).length ? null : _wvgInherit_(r, _rows_(sh)); });          // 목표가 비었을 때만 앞 일지를 찾으려고 시트를 통째로 읽는다
      if (inh) { out.row['취업목표기록JSON'] = JSON.stringify(inh.goals); out.row['_상속목표'] = { 일지ID: inh.fromId, 년: Math.floor(inh.fromYm / 100), 월: inh.fromYm % 100 }; }
      out.목표수정가능 = !!safe_(function () { return _wvgCanEdit_(_g, r); });
      out.목표수정이력 = safe_(function () { return _wvgLogRows_(id); }) || [];
    }
    return out;
  } catch (err) {
    return { _err: err.toString() };
  }
}

function actIndividualApproval(code, id, actorEmpId, action, opinion) {
  _requireStaff_();
  return approvalAct_(_indRef_(code, id), actorEmpId, action, opinion);
}

// ── 상신 취소(회수) — 결재가 끝나지 않은 일지를 작성자가 거두어 임시저장으로 되돌린다 (2026-10-30) ──────────
//   결재 중인 일지를 고쳐야 할 때 쓴다(닥스웨이브의 '결재 취소 → 임시저장'과 같은 흐름). 취업장방문일지에만 연다.
//   · 결재가 끝난(결재완료) 일지·반려된 일지는 대상이 아니다(반려는 '수정 후 재상신'이 이미 있다).
//   · 시트의 그 일지 줄은 지우지 않고 결재상태를 '회수(임시저장)'로 바꾼다(결재JSON.state='회수') → 결재자의 결재함에서 빠지고,
//     결재 처리(approvalAct)도 '결재 진행 상태가 아닙니다'로 막힌다. 알림·PDF 는 없다.
//   · 현재 내용을 작성자의 임시저장(ind:취업장방문)에 일지ID 와 함께 담는다 → 고쳐서 제출하면 saveIndividual 이 같은 줄을
//     갱신하고 새 결재선으로 다시 상신한다(일지ID·목표관리 연결 유지, 임시저장은 제출 때 지워진다).
var _WITHDRAWABLE_ = { 취업장방문: 1 };
function _timeText_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'HH:mm');
  return v == null ? '' : String(v);
}
function withdrawIndividual(code, id) {
  var g = _requireStaff_();
  if (!_WITHDRAWABLE_[code] || !IND_TYPES[code]) return { success: false, message: '이 일지는 상신을 취소할 수 없습니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _indSheet_(code);
    var r = _rows_(sh).filter(function (x) { return String(x['일지ID']) === String(id); })[0];
    if (!r) return { success: false, message: '일지를 찾을 수 없습니다: ' + id };
    var j = null; try { j = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) {}
    if (!j || !j.line) return { success: false, message: '상신된 일지가 아닙니다.' };
    if (j.state === '완료') return { success: false, message: '결재가 끝난 일지는 상신을 취소할 수 없습니다.' };
    if (j.state === '반려') return { success: false, message: '반려된 일지는 \'수정 후 재상신\'으로 고칠 수 있습니다.' };
    if (j.state === '회수') return { success: false, message: '이미 상신을 취소한 일지입니다. 임시저장에서 이어서 고치세요.' };
    if (j.state !== '진행' && j.state !== '상신') return { success: false, message: '결재 진행 중인 일지가 아닙니다.' };
    var authorId = String((j.line[0] || {}).empId || '');
    var me = String((g.employee || {}).직원ID || '');
    if (!g.superAdmin && authorId !== me) return { success: false, message: '작성자 본인만 상신을 취소할 수 있습니다.' };

    var T = IND_TYPES[code], data = { 일지ID: String(id), 회원ID: r['회원ID'], 회원명: r['회원명'] };
    if (code === '취업장방문' && _wvmIsMonth_(r)) data = _wvmDataFromRow_(r);
    else T.fields.forEach(function (f) {
      if (f.t === 'section' || f.t === 'member') return;
      if (f.t === 'wjgoals') { try { data.취업목표 = JSON.parse(r['취업목표기록JSON'] || '[]'); } catch (e) { data.취업목표 = []; } return; }
      if (f.t === 'worksite') { data['취업장'] = r['취업장코드'] || ''; return; }
      var v = r[f.k];
      data[f.k] = f.t === 'time' ? _timeText_(v) : f.t === 'date' ? _ymd_(v) : (v == null ? '' : v);
    });
    data.작성자직원ID = authorId;
    var dd = draftSave_(_draftOwnerId_(g), 'ind:' + code, data, null);

    var wdStep = j.cursor;
    j.state = '회수'; j.withdrawnAt = _nowStr_(); j.updatedAt = _nowStr_(); j.draftId = dd.draftId;
    _writeApproval_(_indRef_(code, id), j);
    _botResolve_(_indRef_(code, id), wdStep, '회수', '', '');          // 슬랙에 남아 있는 결재 요청 메시지를 '상신 취소됨'으로(30_approval.js)
    return { success: true, draftId: dd.draftId, note: dd.note };
  } finally { lock.releaseLock(); }
}

// ── 회원 변동 이력 (§7.3, 위기개입·종결에서 호출. P7 에서 UI 확장) ──────────
// 종결 및 사후관리일지 제출 뒤 처리(2026-11-26). 아직 이용 중인 회원이면 종결하고 변동이력에 '이용종결'을 남긴다.
//   · 이미 종결한 회원의 사후관리 기록은 이용상태·종결일·이력을 새로 만들지 않는다(종결일이 비어 있을 때만 채움).
//   · 이 일지로 종결한 뒤 종결일을 고쳐 다시 제출하면 그 날짜를 따라간다. 재이용(다시 등록)한 회원의 옛 종결 일지를 고쳐도 다시 종결하지 않는다.
function _closeByJournal_(id, data, 회원ID, authorId) {
  var day = _ymd_(data.종결일) || _todayYmd_(), m = _getMemberUnsafe_(회원ID); if (!m) return;
  var closed = String(m.이용상태) === '종결';
  var evSh = _ss_('개별지원_SS_ID').getSheetByName('회원변동이력');
  var mine = evSh ? _rows_(evSh).filter(function (e) { return String(e['일지ID']) === String(id) && e['사건유형'] === '이용종결' && String(e['회원ID']) === String(회원ID); })[0] : null;
  if (mine) {
    var before = _ymd_(mine['날짜']);
    if (before !== day) {
      _updateRow_(evSh, mine._row, { 날짜: day, 상세: data.종결사유 || '' });
      if (closed && m.이용종결일 === before) safe_(function () { _updateMemberCore_(null, 회원ID, { 이용종결일: day }); });
    }
    return;
  }
  if (closed) { if (!m.이용종결일) safe_(function () { _updateMemberCore_(null, 회원ID, { 이용종결일: day }); }); return; }
  logMemberEvent_(회원ID, '이용종결', day, data.종결사유 || '', id, authorId);
  safe_(function () { _updateMemberCore_(null, 회원ID, { 이용상태: '종결', 이용종결일: day }); });
}

function logMemberEvent_(회원ID, 사건유형, 날짜, 상세, 일지ID, 작성자) {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '회원변동이력',
    ['이력ID', '회원ID', '사건유형', '날짜', '상세', '일지ID', '작성자', '생성일시']);
  var id = nextSeq_('EV');
  _append_(sh, {
    이력ID: id, 회원ID: 회원ID, 사건유형: 사건유형, 날짜: _ymd_(날짜) || _todayYmd_(),
    상세: 상세 || '', 일지ID: 일지ID || '', 작성자: 작성자 || '', 생성일시: _nowStr_()
  });
  // '상태 짝' 있는 사건유형이면 회원기초정보 현재값 갱신
  var et = getEventTypes().filter(function (e) { return e['사건유형명'] === 사건유형; })[0];
  if (et && et['상태변경대상컬럼'] && 상세) {
    safe_(function () {
      var p = {}; p[et['상태변경대상컬럼']] = 상세;
      _updateMemberCore_(null, 회원ID, p);          // 일지 저장 안에서 상태만 맞춤 — 회원 수정 권한과 상관없이
    });
  }
  return id;
}

function getMemberEvents(회원ID) {
  _requireMemberAccess_(회원ID);
  return _rows_(_sheet_('개별지원_SS_ID', '회원변동이력'))
    .filter(function (r) { return !회원ID || String(r['회원ID']) === String(회원ID); })
    .map(function (r) {
      return { 이력ID: r['이력ID'], 회원ID: r['회원ID'], 사건유형: r['사건유형'], 날짜: _ymd_(r['날짜']), 상세: r['상세'], 일지ID: r['일지ID'] };
    })
    .sort(function (a, b) { return (b.날짜 || '').localeCompare(a.날짜 || ''); });
}

// 월별기록·평가 화면에서 참고할 취업장방문 요약 (해당 연도)
//   · 반려·작성 중·상신 취소(회수)된 일지는 뺀다 — 결재가 진행 중이거나 끝난 일지만. (예전에는 전부 넣어서, 반려돼 고치는 중인
//     일지나 중복 일지의 점수가 '최근 방문'으로 잡혀 취업장방문일지에서 본 점수와 달랐다 — 2026-10-30)
//   · 같은 날 방문이 여럿이면 입력한 순서(생성일시)로 정렬한다.
//   · 목표기록 각 줄에는 그 목표의 '지금 상태'(상태: '' 진행 중 / '달성' / '삭제')를 붙인다 — 일지에 적어 둔 글은 나중에
//     중간평가에서 달성·삭제해도 그대로라, 그대로 보이면 끝난 목표가 아직 목표인 것처럼 보였다.
function getWorkVisitDigest(회원ID, year) {
  _requireMemberAccess_(회원ID);
  return safe_(function () {
    var y = String(year || new Date().getFullYear());
    var rows = [];
    _rows_(_indSheet_('취업장방문')).forEach(function (r) {
      if (String(r['회원ID']) !== String(회원ID)) return;
      if (/^(반려|작성|회수)/.test(String(r['결재상태'] || ''))) return;
      if (_wvmIsMonth_(r)) {          // 월 일지(2026-11-16) — 방문마다 한 건으로 풀어 넣는다(점수·방문일은 그 방문 것, 글은 그 달 누적 글)
        _wvmVisitsOf_(r).forEach(function (v) { if ((v.방문일 || '').indexOf(y) === 0) { var o = {}; for (var k in r) o[k] = r[k]; o['방문일'] = v.방문일; o['방문구분'] = v.방문구분; 취업장방문_점검항목.forEach(function (kk) { o[kk] = v[kk]; }); rows.push(o); } });
      } else if ((_ymd_(r['방문일']) || '').indexOf(y) === 0) rows.push(r);
    });
    rows.sort(function (a, b) {
      return String(_ymd_(a['방문일'])).localeCompare(String(_ymd_(b['방문일']))) ||
        String(a['생성일시'] || '').localeCompare(String(b['생성일시'] || ''));
    });
    var goalRows = _rows_(_goalSheet_()), idx = _goalIndex_(goalRows);
    var endOfEntry = function (g, 일지ID) {
      var row = null;
      if (g && g.목표행ID) row = idx.byId[String(g.목표행ID)];
      else if (g && g.목표) row = goalRows.filter(function (r) {
        return String(r['생성출처ID']) === String(일지ID) && _goalNorm_(r['목표']) === _goalNorm_(g.목표);
      })[0];
      return row ? _goalEndOf_(_goalFinalRow_(idx, row['목표행ID'])) : '';
    };
    var visits = rows.map(function (r) {
      var sc = {}; 취업장방문_점검항목.forEach(function (k) { sc[k] = r[k]; });
      var 목표기록 = []; try { 목표기록 = JSON.parse(r['취업목표기록JSON'] || '[]'); } catch (e) {}
      목표기록 = (목표기록 || []).map(function (g) {
        var o = {}; for (var k in g) o[k] = g[k];
        o.상태 = endOfEntry(g, r['일지ID']);
        return o;
      });
      return {
        일지ID: r['일지ID'], 방문일: _ymd_(r['방문일']), 취업장명: r['취업장명'],
        방문구분: r['방문구분'], 결재상태: r['결재상태'] || '', scores: sc, 목표기록: 목표기록,
        취업지원내용: r['[직원] 취업지원내용'] || '', 면담및지원내용: r['[고용주] 면담 및 지원내용'] || ''
      };
    });
    return { 회원ID: 회원ID, year: Number(y), 항목: 취업장방문_점검항목, visits: visits };
  }) || { _error: true };
}

// ── 취업장방문 재설계 반영 (편집기에서 1회 실행) ─────────────────────────────
//   · 취업장방문 시트에 신규 컬럼 보강 (기존 데이터 보존)
//   · 일지정의 결재상한 팀장 → 원장 (양식: 담당·팀장·원장)
function 취업장방문_정비() {
  _requireSuperAdmin_();
  var head = ['일지ID', '라벨', '회원ID', '회원명', '작성자', '작성자명',
    '취업장코드', '취업장명', '방문일', '방문시작시간', '방문종료시간', '방문구분', '면담대상',
    '신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도',
    '약물복용변화', '취업목표기록JSON', '종합의견', '결재JSON', '결재상태', 'PDF_URL', '생성일시'];
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '취업장방문', head);
  var added = _addMissingCols_(sh, head);
  var jd = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(jd);
  var row = _rows_(jd).filter(function (x) { return x['일지종류코드'] === '취업장방문'; })[0];
  var capMsg = '행 없음';
  if (row) {
    capMsg = String(row['결재상한'] || '');
    var 최상 = _srCapName_('최상'); if (capMsg !== 최상) { jd.getRange(row._row, hm['결재상한'] + 1).setValue(최상); capMsg = (capMsg || '(빈칸)') + ' → ' + 최상; }
  }
  var out = { 추가컬럼: added, 결재상한: capMsg, 다음단계: '양식_전체생성(true) 실행 → 취업장방문 양식 새로 생성' };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-14 취업장방문: 목표별 '이달의 실천내용·특이사항' → 방문 전체 단위
//   '[직원] 취업지원내용'·'[고용주] 면담 및 지원내용'으로 개편 (편집기에서 1회 실행).
//   기존 '종합의견' 칸은 지우지 않고 그대로 둔다(저장된 데이터가 있을 수 있어 보존,
//   새 코드는 더 이상 이 칸을 쓰지 않는다). 여러 번 실행해도 안전하다.
function 취업장방문_지원내용개편() {
  _requireSuperAdmin_();
  var sh = _sheet_('개별지원_SS_ID', '취업장방문');
  var added = _addMissingCols_(sh, ['[직원] 취업지원내용', '[고용주] 면담 및 지원내용']);
  var out = { 추가컬럼: added, 다음단계: '양식_생성_취업장방문() 실행 → 취업장방문 양식 새로 생성' };
  console.log(JSON.stringify(out, null, 2));
  return out;
}


// 2026-10-28 주치의연락일지 추가 — 편집기에서 1회 실행(여러 번 실행해도 안전). 개별지원 시트에 '주치의연락' 탭을 만들고 일지정의에 한 줄 추가한다. 결재 없음이라 결재상한·결재봇연동은 비운다.
function 설정_주치의연락추가() {
  _requireSuperAdmin_();
  var 공통헤드 = ['일지ID', '라벨', '회원ID', '회원명', '작성자', '작성자명'], 결재헤드 = ['결재JSON', '결재상태', 'PDF_URL', '생성일시'];
  _ensureSheet_(_ss_('개별지원_SS_ID'), '주치의연락', 공통헤드.concat(['일시', '목적', '내용', '요청사항'], 결재헤드));
  var 정의 = _sheet_('기초정보_SS_ID', '일지정의'), have = _rows_(정의).some(function (r) { return r['일지종류코드'] === '주치의연락'; });
  if (!have) _append_(정의, { 일지종류코드: '주치의연락', 일지종류명: '주치의연락일지', 접두사: 'DC', 유형: '개별', 라벨포맷: '{회원명}_주치의연락_{yyyymmdd}', 결재상한: '', 저장SS: '개별지원_SS_ID', 저장시트: '주치의연락', PDF양식DocID: '', 활성: 'Y', 결재봇연동: 'N' });
  var msg = '주치의연락 탭' + (have ? ' 확인(일지정의에는 이미 있음)' : ' + 일지정의 한 줄 추가') + ' 완료';
  Logger.log(msg); return msg;
}
