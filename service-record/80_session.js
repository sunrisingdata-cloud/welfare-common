// ============================================================================
// 소그룹 세션 통합 (§3)
//   자조모임·동아리·프로그램일지·의무교육·가족모임·커리어디자인(취업기초/실무역량/인턴십)을
//   세션 시트 1개 + 참여기록 시트 1개로 전부 처리.
//   프로그램마다 노출 항목(F_개인소감/F_주제/F_평가/F_향후계획)·라벨포맷·인턴십여부가 다르다.
//   그룹형 → 전 직원 조회.
// ============================================================================

function _sessionSheet_() { return _sheet_('일지_SS_ID', '세션'); }
function _partSheet_() { return _sheet_('일지_SS_ID', '참여기록'); }

// 세션 작성 화면 설정 — 프로그램 선택하면 이걸 받아 폼을 그린다.
function getSessionConfig() {
  _requireStaff_();
  return {
    programs: safe_(function () {
      return getPrograms().map(function (p) {
        return {
          코드: p['프로그램코드'], 명: p['프로그램명'], 대분류: p['대분류'] || '', 사업: p['사업'] || '',
          라벨포맷: p['라벨포맷'] || '{프로그램명}_{yyyymmdd}',
          참석대상: String(p['참석대상'] || '').split(',').map(function (x) { return x.trim(); }).filter(String),
          결재상한: _srRankCapHide_(p['결재상한'] || ''),
          flags: {
            개인소감: String(p['F_개인소감']).toUpperCase() === 'Y',
            주제: String(p['F_주제']).toUpperCase() === 'Y',
            평가: String(p['F_평가']).toUpperCase() === 'Y',
            향후계획: String(p['F_향후계획']).toUpperCase() === 'Y',
            세부내용: String(p['F_세부내용']).toUpperCase() === 'Y',
            목표: String(p['F_목표']).toUpperCase() === 'Y',
            안건: String(p['F_안건']).toUpperCase() === 'Y',
            논의내용: String(p['F_논의내용']).toUpperCase() === 'Y',
            결정사항: String(p['F_결정사항']).toUpperCase() === 'Y',
            시간: String(p['F_시간']).toUpperCase() === 'Y',
            첨부: String(p['F_첨부']).toUpperCase() === 'Y',
            제목: String(p['제목여부']).toUpperCase() === 'Y'
          },
          인턴십: String(p['인턴십여부']).toUpperCase() === 'Y'
        };
      });
    }),
    places: safe_(getPlaces),
    members: safe_(function () {
      return getMembers({ 이용상태: '등록' }).map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름, 이용구분: m.이용구분 || '' }; });
    }),
    // 결재상한이 '직접'인 프로그램(직원회의 등)에서 문서마다 고를 수 있는 결재자 — 직급별로 한 단계씩(팀장 → 국장 → 원장)
    결재자후보: safe_(function () {
      var byOrg = _srCustomCands_(); if (byOrg) return byOrg;          // 조직설정 기준(팀장·결재선에 있는 사람) — 없으면 예전 직급 이름 기준
      var out = { 팀장: [], 국장: [], 원장: [] };
      (safe_(_getEmployees_) || []).forEach(function (e) { if (out[e.직급코드]) out[e.직급코드].push({ 직원ID: e.직원ID, 이름: e.이름, 팀: e.팀 || '' }); });
      return out;
    })
  };
}

// 저장. data = {
//   세션ID?(수정), 프로그램코드, 일시, 장소, 세부내용, 주제, 평가, 향후계획,
//   체험직무, 주요업무, 실무자평가, 사진URL,
//   제목(프로그램이 제목여부=Y 일 때만 — 예: 행사명),
//   참여: [{회원ID, 회원명, 개인소감}],
//   작성자직원ID
// }
// submit=false → 임시저장(draft). submit=true → 정식 저장 + 결재 상신.
function saveSession(data, submit, draftId) {
  var _g = _requireStaff_();
  data = data || {};
  var prog = getProgram(data.프로그램코드);
  if (!prog) return { success: false, message: '프로그램을 선택하세요.' };
  if (String(prog['제목여부']).toUpperCase() === 'Y' && !String(data.제목 || '').trim()) {
    return { success: false, message: '제목을 입력하세요.' };
  }
  var authorId = _authorIdFor_(_g, data);
  var author = authorId ? _getEmployeeById_(authorId) : null;
  var staffProg = String(prog['참석대상'] || '').split(',').map(function (x) { return x.trim(); }).indexOf('직원') >= 0;          // 참석 대상에 '직원'이 있으면 직원만 참석하는 일지(직원회의 등)
  if (staffProg) data.참여 = (data.참여 || []).filter(function (p) { return p && (p.직원ID || (p.구분 === '외부' && String(p.회원명 || '').trim())); });          // 직원회의: 직원 + 외부 참석자(이름 직접 입력, 2026-11-25)
  data.참여 = _normParts_(data.참여 || []);          // 가족 참석자는 회원 연결·표시 이름을 서버가 다시 맞춘다

  if (!submit) {
    var d = draftSave_(_draftOwnerId_(_g), 'session:' + data.프로그램코드, data, draftId);
    safe_(function () { _sgmSync_(prog, data, authorId); });          // 참석 회원에게 소감 쓰기 요청(89_member_sogam.js) — 실패해도 임시저장은 그대로
    return { success: true, draft: true, draftId: d.draftId, savedAt: d.savedAt, note: d.note, reused: !!d.reused };
  }

  var capPre = _capStage_(prog, String(prog['결재상한'] || '팀장')), pcS = approvalPrecheck_(authorId, capPre === '없음' ? '' : capPre, data.picks);          // 직급 방식은 행을 쓰기 전에 막는다(상신은 행을 쓴 뒤 오류가 삼켜진다)
  if (pcS) return pcS;
  if (_capStage_(prog, String(prog['결재상한'] || '')) === '직접') { try { approvalBuildCustom_(authorId, data.결재선); } catch (e) { return { success: false, message: String(e.message || e) }; } }          // 결재자 지정이 잘못됐으면 저장 전에 알린다

  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _sessionSheet_();
    _addMissingCols_(sh, ['시작시간', '종료시간', '자료URL']);          // 직원회의 일지 칸(프로그램 설정에서 켤 때만 쓴다)
    var hmS = _headerMap_(sh); sh.getRange(2, hmS['시작시간'] + 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('@'); sh.getRange(2, hmS['종료시간'] + 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('@');          // 14:00 을 시각 값으로 바꾸지 않게
    var 세션ID = data.세션ID;
    if (세션ID) { var denS = _editDenied_(_g, _rowAt_(sh, _sessionRowNum_(세션ID))); if (denS) return { success: false, message: denS }; }          // 남의 일지 덮어쓰기 막기(50_perm.js)
    var dupS = _dupBlock_(_g, 'session:' + prog['프로그램코드'], _dupWith_(data, { 일시: _todayYmd_() }), 세션ID);          // 같은 모임·같은 날 일지는 하나(41_dup.js)
    if (dupS) return dupS;
    var 회원명 = (data.참여 && data.참여[0]) ? data.참여[0].회원명 : '';
    var 라벨 = buildLabel(prog['라벨포맷'], {
      프로그램명: prog['프로그램명'], 회원명: 회원명, 제목: data.제목 || '', date: data.일시 || new Date()
    });
    var 참석요약 = _attendeeSummary_(data);

    var rowObj = {
      프로그램코드: prog['프로그램코드'], 프로그램명: prog['프로그램명'], 제목: data.제목 || '',
      일시: data.일시 || _todayYmd_(),
      작성자: authorId || '', 작성자명: author ? author.이름 : '',
      장소: data.장소 || '', 참석자요약: 참석요약,
      세부내용: data.세부내용 || '', 주제: data.주제 || '', 평가: data.평가 || '', 향후계획: data.향후계획 || '',
      목표: data.목표 || '', 안건: data.안건 || '', 논의내용: data.논의내용 || '', 결정사항: data.결정사항 || '',
      체험직무: data.체험직무 || '', 주요업무: data.주요업무 || '', 실무자평가: data.실무자평가 || '',
      사진URL: data.사진URL || '', 라벨: 라벨,
      시작시간: data.시작시간 || '', 종료시간: data.종료시간 || '', 자료URL: data.자료URL || ''
    };

    if (세션ID) {
      var rn = _sessionRowNum_(세션ID);
      _updateRow_(sh, rn, rowObj);
    } else {
      세션ID = nextSeq_('SG');
      rowObj.세션ID = 세션ID;
      rowObj.결재JSON = ''; rowObj.결재상태 = '작성'; rowObj.PDF_URL = ''; rowObj.생성일시 = _nowStr_();
      _append_(sh, rowObj);
    }

    _saveParticipants_(세션ID, data.참여 || []);
    safe_(function () { _sgmSync_(prog, data, authorId, true); _sgmApplied_(prog['프로그램코드'], rowObj.일시, 세션ID); });          // 소감 요청 맞추기 + 회원이 보낸 소감은 '반영'(89_member_sogam.js)
    if (draftId) draftDelete_(draftId);

    // 결재 상신
    var ref = { ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: 세션ID,
      jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '소그룹세션',
      // 결재봇연동(프로그램별 설정) 켜져 있으면 다음 결재자에게 슬랙 버튼으로 알린다(30_approval.js _botNotify_).
      botEnabled: String(prog['결재봇연동'] || '').toUpperCase() === 'Y',
      pdfOpts: { 프로그램명: prog['프로그램명'], 프로그램코드: prog['프로그램코드'], 일지ID: 세션ID } };
    var capRaw = _capStage_(prog, String(prog['결재상한'] || '팀장')), appr;
    if (capRaw === '직접') appr = approvalSubmitCustom_(ref, authorId, data.결재선);          // 문서마다 결재자를 고른다(오류는 화면에 그대로 알린다)
    else appr = safe_(function () { return approvalSubmit_(ref, authorId, capRaw === '없음' ? '' : capRaw, data.picks); });
    if (appr && appr.state === '완료') _pdfAfterSave_(ref, lock);          // 결재 없이 바로 완료되면 PDF 를 만든다(저장은 기다리지 않는다)

    if (data.회원업무ID) safe_(function () { _wkwMarkApplied_(data.회원업무ID, '소그룹', 세션ID, authorId); });          // 회원 업무 앱에서 보낸 글을 열어 제출했으면 '반영'(88_member_work.js)
    return { success: true, 세션ID: 세션ID, 라벨: 라벨, approval: appr };
  } finally { lock.releaseLock(); }
}

function _hhmm_(v) { return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, 'Asia/Seoul', 'HH:mm') : String(v == null ? '' : v).trim(); }
function _attendeeSummary_(data) {
  return (data.참여 || []).map(function (p) { return p.회원명 || p.회원ID; }).join(', ');
}

// 참여기록 upsert: 세션ID 의 기존 행 삭제 후 재기록. 회원ID 없이 이름만 있는 행(회원
// 아닌 참석자 — 가족 등 수기 입력)도 그대로 저장한다.
function _saveParticipants_(세션ID, 참여) {
  var sh = _partSheet_();
  _addMissingCols_(sh, ['세션ID', '회원ID', '회원명', '개인소감', '직원ID', '관계', '가족회원ID', '구분']);
  var hm = _headerMap_(sh);
  if (sh.getLastRow() > 1) {
    var col = sh.getRange(2, hm['세션ID'] + 1, sh.getLastRow() - 1, 1).getValues();
    _deleteRowsGrouped_(sh, col.map(function (v, i) { return String(v[0]) === String(세션ID) ? i + 2 : 0; }).filter(Boolean));
  }
  var n = sh.getLastColumn();
  var rows = (참여 || []).filter(function (p) { return p.회원ID || p.직원ID || p.회원명; }).map(function (p) {
    var row = new Array(n); for (var k = 0; k < n; k++) row[k] = '';
    row[hm['세션ID']] = 세션ID; row[hm['회원ID']] = p.회원ID || ''; row[hm['회원명']] = p.회원명 || ''; row[hm['개인소감']] = p.개인소감 || ''; row[hm['직원ID']] = p.직원ID || '';
    row[hm['관계']] = p.관계 || ''; row[hm['가족회원ID']] = p.가족회원ID || ''; row[hm['구분']] = p.구분 || '';
    return row;
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, n).setValues(rows);
}

function _sessionRowNum_(세션ID) {
  var sh = _sessionSheet_(), hm = _headerMap_(sh);
  var col = sh.getRange(2, hm['세션ID'] + 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < col.length; i++) if (String(col[i][0]) === String(세션ID)) return i + 2;
  throw new Error('세션을 찾을 수 없음: ' + 세션ID);
}

// 목록 (그룹형 → 전 직원). filter = { 프로그램코드, from, to, q }
function getSessions(filter) {
  var _g = _requireStaff_();
  filter = filter || {};
  return _rows_(_sessionSheet_())
    .filter(function (r) {
      if (!r['세션ID']) return false;
      if (!docVisible_(_g, r)) return false;                 // 팀장·국장·원장은 다른 직원의 미완료 문서를 못 본다(50_perm.js)
      if (filter.프로그램코드 && String(r['프로그램코드']) !== filter.프로그램코드) return false;
      var d = _ymd_(r['일시']);
      if (filter.from && d < filter.from) return false;
      if (filter.to && d > filter.to) return false;
      if (filter.q && String(r['라벨']).indexOf(filter.q) === -1 && String(r['세부내용']).indexOf(filter.q) === -1) return false;
      return true;
    })
    .map(function (r) {
      return {
        세션ID: r['세션ID'], 라벨: r['라벨'], 프로그램코드: r['프로그램코드'], 프로그램명: r['프로그램명'],
        일시: _ymd_(r['일시']), 작성자명: r['작성자명'], 장소: r['장소'],
        참석자요약: r['참석자요약'], 결재상태: r['결재상태'], PDF_URL: r['PDF_URL']
      };
    })
    .sort(function (a, b) { return (b.일시 || '').localeCompare(a.일시 || ''); });
}

function getSession(세션ID) {
  var _g = _requireStaff_();
 try {
  var r = _rowsByKey_(_sessionSheet_(), '세션ID', 세션ID)[0];
  if (!r) return { _err: '세션을 찾을 수 없습니다: ' + 세션ID };
  if (!docVisible_(_g, r)) return { _err: _DOC_HIDDEN_MSG_ };
  var parts = _rowsByKey_(_partSheet_(), '세션ID', 세션ID)
    .map(function (p) { return { 회원ID: p['회원ID'], 회원명: p['회원명'], 개인소감: p['개인소감'], 직원ID: p['직원ID'] || '', 관계: p['관계'] || '', 가족회원ID: p['가족회원ID'] || '', 구분: p['구분'] || '' }; });
  var j = null; try { j = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) {}
  return {
    세션: {
      세션ID: r['세션ID'], 라벨: r['라벨'], 프로그램코드: r['프로그램코드'], 프로그램명: r['프로그램명'], 제목: r['제목'],
      일시: _ymd_(r['일시']), 작성자: r['작성자'], 작성자명: r['작성자명'], 장소: r['장소'],
      세부내용: r['세부내용'], 주제: r['주제'], 평가: r['평가'], 향후계획: r['향후계획'],
      목표: r['목표'], 안건: r['안건'], 논의내용: r['논의내용'], 결정사항: r['결정사항'],
      체험직무: r['체험직무'], 주요업무: r['주요업무'], 실무자평가: r['실무자평가'],
      사진URL: r['사진URL'], 결재상태: r['결재상태'], PDF_URL: r['PDF_URL'],
      시작시간: _hhmm_(r['시작시간']), 종료시간: _hhmm_(r['종료시간']), 자료URL: r['자료URL'] || ''
    },
    참여: parts,
    approval: j,
    삭제: _docDeleteInfo_(_g, r)          // 이 사람이 이 일지를 지울 수 있는지(30_delete.js)
  };
 } catch (err) { return { _err: err.toString() }; }
}

// 소그룹·회의 일지에 첨부된 파일(회의자료·사진) 1개를 앱 안에서 바로 내려받게 base64 로 돌려준다 — 드라이브 링크는 폴더 공유 권한이 없는 직원에겐 안 열린다.
//   그 일지의 자료URL·사진URL 칸에 실제로 적힌 파일만 내보낸다(임의 파일ID 요청 방지). downloadMeetingFile(90_meeting.js)과 같은 방식.
function downloadSessionFile(세션ID, 파일ID) {
  var _g = _requireStaff_();
  try {
    var r = _rowsByKey_(_sessionSheet_(), '세션ID', 세션ID)[0];
    if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
    if (!docVisible_(_g, r)) return { success: false, message: _DOC_HIDDEN_MSG_ };
    var fid = String(파일ID || '').trim(), hit = null;
    ['자료URL', '사진URL'].forEach(function (c) {
      parseFiles(r[c]).forEach(function (f) { if (!hit && fid && (String(f.id || '') === fid || _driveIdFromUrl_(f.url) === fid)) hit = f; });
    });
    if (!hit) return { success: false, message: '이 일지에 첨부된 파일이 아닙니다.' };
    var file = DriveApp.getFileById(fid);
    if (!_isAttachFile_(file)) return { success: false, message: _NOT_ATTACH_MSG_ };
    var size = file.getSize();
    if (size > 20 * 1024 * 1024) return { success: false, message: '파일이 커서(' + Math.round(size / 1048576) + 'MB) 앱에서 바로 받을 수 없습니다. "열기"로 드라이브에서 받아 주세요.' };
    var blob = file.getBlob();
    return { success: true, name: file.getName(), mime: blob.getContentType() || 'application/octet-stream', b64: Utilities.base64Encode(blob.getBytes()), size: size };
  } catch (err) { return { success: false, message: '파일을 가져오지 못했습니다: ' + (err.message || err) }; }
}

// 결재 처리 (세션)
function actSessionApproval(세션ID, actorEmpId, action, opinion) {
  _requireStaff_();
  var ref = { ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: 세션ID,
    jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '소그룹세션' };
  var prog = null;
  try {
    var r = _rowsByKey_(_sessionSheet_(), '세션ID', 세션ID)[0];          // 그 세션 한 줄만(2026-12-11 속도)
    prog = r ? getProgram(r['프로그램코드']) : null;
    if (prog) {
      ref.pdfOpts = { 프로그램명: prog['프로그램명'], 프로그램코드: prog['프로그램코드'], 일지ID: 세션ID };
      ref.botEnabled = String(prog['결재봇연동'] || '').toUpperCase() === 'Y';
    }
  } catch (e) {}
  return approvalAct_(ref, actorEmpId, action, opinion);
}


// ── 가족·외부 참석자 (2026-11-25, 사용자 요청: 가족교육·가족자조모임 참석자를 '회원이름 모/부/이모' 로, 직원회의에는 외부 참석자를) ──────────────────
//   참여기록 새 칸: 관계('모'·'부'…) / 가족회원ID(이 가족이 속한 회원) / 구분('가족'·'외부'). 가족 줄은 회원ID 를 **비워 둔다** — 그래야 회원 본인의 소그룹 참여 횟수·통계(전부 회원ID 기준)에 세어지지 않는다.
//   회원명 칸에는 화면에 보일 이름('홍길동 모')을 그대로 둔다 → 참석자 요약·PDF·목록은 고칠 곳이 없다.
var _FAM_REL_MAX_ = 12;
function _normParts_(parts) {
  var members = null, out = [];
  (parts || []).forEach(function (p) {
    if (!p) return;
    var q = {}; Object.keys(p).forEach(function (k) { q[k] = p[k]; });
    if (q.구분 === '가족') {
      var rel = String(q.관계 == null ? '' : q.관계).trim().slice(0, _FAM_REL_MAX_), mid = String(q.가족회원ID || '').trim();
      if (mid) {
        if (!members) { members = {}; (safe_(function () { return _rows_(_memberSheet_()); }) || []).forEach(function (m) { members[String(m['회원ID']).trim()] = String(m['이름'] || '').trim(); }); }
        var nm = members[mid];
        if (nm && rel) { q.가족회원ID = mid; q.관계 = rel; q.회원명 = nm + ' ' + rel; q.회원ID = ''; q.직원ID = ''; out.push(q); return; }
      }
      // 회원과 연결할 수 없거나 관계가 비었으면 그냥 이름만 있는 참석자로 둔다
      q.구분 = ''; q.가족회원ID = ''; q.관계 = '';
    }
    if (q.구분 === '외부') { q.회원ID = ''; q.직원ID = ''; q.회원명 = String(q.회원명 || '').trim().slice(0, 60); if (!q.회원명) return; }
    out.push(q);
  });
  return out;
}
// 이 회원의 가족이 참석한 소그룹 모임(애뉴얼 리포트의 '가족 참석' 카드). year 가 있으면 그 해만.
function _familyAttend_(회원ID, year) {
  var id = String(회원ID || '').trim(), Y = year ? String(year) : '';
  var part = _rows_(_partSheet_()).filter(function (p) { return String(p['가족회원ID'] || '').trim() === id && p['세션ID']; });
  if (!part.length) return { total: 0, list: [] };
  var byId = {}; _rows_(_sessionSheet_()).forEach(function (s) { byId[String(s['세션ID'])] = s; });
  var list = [];
  part.forEach(function (p) {
    var s = byId[String(p['세션ID'])]; if (!s || !s['프로그램명']) return;
    if (Y && String(_ymd_(s['일시'])).slice(0, 4) !== Y) return;
    list.push({ 세션ID: String(p['세션ID']), 일시: _ymd_(s['일시']), 프로그램명: String(s['프로그램명']), 관계: String(p['관계'] || '') });
  });
  list.sort(function (a, b) { return String(b.일시).localeCompare(String(a.일시)); });
  return { total: list.length, list: list.slice(0, 12) };
}
