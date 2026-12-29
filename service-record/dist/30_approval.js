// ============================================================================
// 결재 엔진 (§2.2)
//   · 결재정보는 일지 행의 JSON 한 칸(결재JSON)에 저장 — state + line + 이력 겸함
//   · 표시용 결재상태 컬럼은 별도로 갱신
//   · 결재상한(직급코드)은 일지정의/프로그램에서 지정, 상신 시 작성자→위로 자동 조립
//   · 팀장은 작성자 소속 팀 기준 자동. 작성자가 그 직급 이상이거나 공석이면 건너뜀
//   · 알림: 슬랙(켜진 기관만)·메일
//
// journalRef = { ssKey, sheetName, keyCol, keyVal, jsonCol:'결재JSON', statusCol:'결재상태' }
// ============================================================================

// 결재라인 조립. cap = 직급코드(상한). 반환: {state, cap, line:[...], cursor, updatedAt}
function approvalBuild_(authorEmpId, cap, picks) {
  cap = _srCapName_(cap);
  if (cap && cap !== '없음') {
    var org = _srOrg_();
    if (org.rankOn) return approvalBuildRank_(authorEmpId, cap, picks);          // 직급 방식(31_org_approval.js)
    if (!org.configured) throw new Error(_SR_NO_ORG_MSG_);
  }
  if (/^L:/.test(String(cap))) return approvalBuildOrg_(authorEmpId, cap);          // 조직설정 방식(31_org_approval.js)
  var ranks = getRankSystem();                       // [{직급코드,직급명,위계순위}] 오름차순
  var byCode = {}; ranks.forEach(function (r) { byCode[r.직급코드] = r; });
  var author = _getEmployeeById_(authorEmpId);
  if (!author) throw new Error('작성자 직원을 찾을 수 없습니다: ' + authorEmpId);
  var authorRank = _rankOf_(author, byCode);
  var capRank = cap && byCode[cap] ? byCode[cap].위계순위 : null;

  var line = [{
    step: 0, 직급코드: author.직급코드 || '', empId: author.직원ID, name: author.이름,
    act: '작성', at: _nowStr_(), opinion: ''
  }];

  if (capRank != null && authorRank != null) {
    var teamLeads = safe_(getTeamLeads_) || {};
    var addApprover = function (r) {          // 그 직급의 결재자를 결재선에 넣는다. 공석이거나 작성자 본인이면 넣지 않고 false
      var approver = null;
      if (String(r.직급명).indexOf('팀장') !== -1) {
        approver = teamLeads[author.팀] || null;                 // 팀 기준 팀장
      } else {
        approver = _firstByRank_(r.위계순위);                    // 국장·원장 등 조직 1인
      }
      if (!approver) return false;                               // 공석 → 건너뜀
      if (approver.직원ID === author.직원ID) return false;       // 작성자 본인 → 건너뜀
      var entry = {
        step: line.length, 직급코드: r.직급코드, empId: approver.직원ID, name: approver.이름,
        act: '대기', at: '', opinion: ''
      };
      // 대결(위임) — 이 결재자가 위임 중이면 대결자로 치환. 대결자도 위임 중이면 연쇄(최대 5단계, 순환 방지).
      var 최종 = _resolveDelegate_(approver.직원ID, author.직원ID);
      if (최종 && 최종.empId && 최종.empId !== String(approver.직원ID)) {
        entry.원결재자ID = String(approver.직원ID);
        entry.원결재자명 = approver.이름;
        entry.empId = 최종.empId;
        entry.name = (최종.name || 최종.empId) + ' (대결)';
      }
      line.push(entry);
      return true;
    };
    ranks.forEach(function (r) { if (r.위계순위 > authorRank && r.위계순위 <= capRank) addApprover(r); });
    // 상한 안에 결재할 사람이 한 명도 없으면(팀장이 쓴 상한 팀장 일지, 팀장이 빈 팀의 팀원 일지, 국장이 쓴 상한 국장 일지 등)
    //   바로 윗직급(팀장·국장·원장) 한 사람에게 올린다(2026-11-27 사용자 결정). 원장이 쓴 것은 위가 없어 바로 완료. 결재 없는 일지(상한 없음)·결재자 직접 지정은 해당 없음.
    if (line.length === 1) {
      for (var i = 0; i < ranks.length; i++) {
        var nm = String(ranks[i].직급명);
        if (ranks[i].위계순위 > authorRank && /팀장|국장|원장/.test(nm) && nm.indexOf('부팀장') === -1 && addApprover(ranks[i])) break;
      }
    }
  }

  return {
    state: line.length > 1 ? '상신' : '완료',
    cap: cap || '',
    line: line,
    cursor: line.length > 1 ? 1 : line.length,
    updatedAt: _nowStr_()
  };
}

// 결재자를 직접 지정해 결재선을 만든다(2026-11-10, 직원회의 일지 — 프로그램의 결재상한이 '직접'일 때, 문서마다 고른다).
//   picks = { 팀장: 직원ID, 국장: 직원ID, 원장: 직원ID } — 비워 둔 단계는 건너뛴다(모두 비면 결재 없이 바로 완료). 순서는 팀장 → 국장 → 원장 고정,
//   단계마다 한 명(PDF 결재란이 직급 칸 4개라서). 팀장은 작성자 팀이 아니어도 된다(다른 팀 팀장도 지정 가능). 대결(위임)은 기존 결재와 같게 적용한다.
function approvalBuildCustom_(authorEmpId, picks) {
  if (!_srOrg_().configured) throw new Error(_SR_NO_ORG_MSG_);
  var cands = _srCustomCands_();          // 후보 = 팀장(각 팀)·결재선에 있는 사람(31_org_approval.js)
  var author = _getEmployeeById_(authorEmpId);
  if (!author) throw new Error('작성자 직원을 찾을 수 없습니다: ' + authorEmpId);
  var line = [{ step: 0, 직급코드: author.직급코드 || '', empId: author.직원ID, name: author.이름, act: '작성', at: _nowStr_(), opinion: '' }];
  picks = picks || {};
  _SR_LINE_BOXES_.forEach(function (code) {
    var id = String(picks[code] == null ? '' : picks[code]).trim();
    if (!id) return;
    var emp = _getEmployeeById_(id);
    if (!emp) throw new Error(code + ' 결재자를 찾을 수 없습니다: ' + id);
    if (!(cands[code] || []).some(function (c) { return c.직원ID === String(emp.직원ID); })) throw new Error(emp.이름 + ' 님은 ' + code + ' 결재자로 지정할 수 없습니다.');
    if (String(emp.직원ID) === String(author.직원ID)) return;          // 작성자 본인이면 건너뜀(기존 결재선과 같은 규칙)
    var entry = { step: line.length, 직급코드: code, empId: emp.직원ID, name: emp.이름, act: '대기', at: '', opinion: '' };
    var 최종 = _resolveDelegate_(emp.직원ID, author.직원ID);
    if (최종 && 최종.empId && 최종.empId !== String(emp.직원ID)) {
      entry.원결재자ID = String(emp.직원ID); entry.원결재자명 = emp.이름; entry.empId = 최종.empId; entry.name = (최종.name || 최종.empId) + ' (대결)';
    }
    line.push(entry);
  });
  return { state: line.length > 1 ? '상신' : '완료', cap: '직접', line: line, cursor: line.length > 1 ? 1 : line.length, updatedAt: _nowStr_() };
}
function approvalSubmitCustom_(ref, authorEmpId, picks) {
  var j = approvalBuildCustom_(authorEmpId, picks);
  _writeApproval_(ref, j);
  if (j.state === '상신') { j.state = '진행'; _writeApproval_(ref, j); if (!_nqPut_({ ref: ref, j: j, notify: 'next' })) _notifyNext_(ref, j); }
  return { state: j.state, status: approvalStatusText(j) };
}

function _rankOf_(emp, byCode) {
  if (emp.직급코드 && byCode[emp.직급코드]) return byCode[emp.직급코드].위계순위;
  if (emp.위계순위 != null && emp.위계순위 !== '') return Number(emp.위계순위);
  return 1; // 미지정 → 최하
}
function _firstByRank_(rank) {
  var list = safe_(_getEmployees_) || [];
  for (var i = 0; i < list.length; i++) if (Number(list[i].위계순위) === rank) return list[i];
  return null;
}

// 표시용 상태 문자열
function approvalStatusText(j) {
  if (!j) return '';
  if (j.state === '완료') return '결재완료';
  if (j.state === '반려') return '반려';
  if (j.state === '회수') return '회수(임시저장)';          // 작성자가 상신을 취소해 임시저장으로 되돌린 상태 (2026-10-30)
  var cur = j.line[j.cursor];
  return cur ? ('결재대기(' + (cur.name || cur.직급코드) + ')') : '진행중';
}

// ── 행에 결재 읽기/쓰기 ──────────────────────────────────────────────────
function _refSheet_(ref) { return _sheet_(ref.ssKey, ref.sheetName); }
function _refRowNum_(ref, sh, hm) {          // sh·hm 을 이미 읽었으면 넘겨받아 머리글을 다시 읽지 않는다(2026-12-11 속도)
  sh = sh || _refSheet_(ref);
  hm = hm || _headerMap_(sh);
  var col = hm[ref.keyCol];
  if (col == null) throw new Error('키 컬럼 없음: ' + ref.keyCol);
  var vals = sh.getRange(2, col + 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(ref.keyVal)) return i + 2;
  throw new Error('행을 찾을 수 없음: ' + ref.keyVal);
}
function _readApproval_(ref) {
  var sh = _refSheet_(ref), hm = _headerMap_(sh), row = _refRowNum_(ref, sh, hm);
  var raw = sh.getRange(row, hm[ref.jsonCol || '결재JSON'] + 1).getValue();
  try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function _writeApproval_(ref, j, clearPdf) {
  var sh = _refSheet_(ref), hm = _headerMap_(sh), row = _refRowNum_(ref, sh, hm);
  sh.getRange(row, hm[ref.jsonCol || '결재JSON'] + 1).setValue(JSON.stringify(j));
  if (clearPdf && hm['PDF_URL'] != null) sh.getRange(row, hm['PDF_URL'] + 1).setValue('');          // 결재가 끝난 문서를 고쳐 다시 상신하면 옛 PDF 는 지금 내용이 아니다 — 다시 결재가 끝나면 새로 만든다(2026-11-16)
  var sc = ref.statusCol || '결재상태';
  if (hm[sc] != null) sh.getRange(row, hm[sc] + 1).setValue(approvalStatusText(j));
  safe_(function () { _cdsSyncRow_(ref.sheetName, ref.keyVal); });          // 문서함 완료 요약(92_inbox_done.js) — 완료가 되면 그 한 줄을 더하고, 회수·반려·재상신이면 지운다
}

// 상신: 이미 저장된 행에 결재라인을 세팅하고 첫 결재자에게 알림
function approvalSubmit_(ref, authorEmpId, cap, picks) {
  var j = approvalBuild_(authorEmpId, cap, picks);
  if (_actAsMute_()) j.대행 = '대리(데이터 계정)';          // 직원명부에 없는 최고관리자가 고른 직원 이름으로 올린 문서 표시
  _tm_('상신:결재선만들기');
  // 예전엔 '상신'으로 한 번 쓰고 곧바로 '진행'으로 다시 썼다 — 결과는 같으니 '진행'으로 한 번만 쓴다(2026-12-11 속도)
  var wasSubmit = j.state === '상신';
  if (wasSubmit) j.state = '진행';
  _writeApproval_(ref, j, wasSubmit);
  _tm_('상신:시트쓰기');
  if (wasSubmit) {
    if (!_nqPut_({ ref: ref, j: j, notify: 'next' })) _notifyNext_(ref, j);          // 알림은 대기열에(1분 안에 나감), 대기열을 안 쓰면 그 자리에서
    _tm_('상신:첫결재자알림');
  }
  return { state: j.state, status: approvalStatusText(j) };
}

// 결재 처리: action = '승인' | '반려'
function approvalAct_(ref, actorEmpId, action, opinion) {
  // 행위자는 서버가 세션에서 판정한다. client 가 보낸 actorEmpId 는 신뢰하지 않는다
  // (예전엔 이 값만으로 '현재 차례인가' 를 확인해서, 현재 결재자의 직원ID 를 넣어 보내면
  //  누구든 그 사람 대신 승인·반려할 수 있었다). 대리 지정은 최고관리자만.
  var _g = _requireStaff_();
  var actor = _g.superAdmin ? String(actorEmpId || '') : String((_g.employee || {}).직원ID || '');
  _tm_('결재:권한확인');
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  _tm_('결재:잠금');
  try {
    var j = _readApproval_(ref);
    _tm_('결재:결재JSON읽기');
    if (!j || (j.state !== '진행' && j.state !== '상신')) throw new Error('결재 진행 상태가 아닙니다.');
    var cur = j.line[j.cursor];
    if (!cur) throw new Error('결재 단계 오류');
    if (String(cur.empId) !== String(actor)) throw new Error('현재 결재 차례가 아닙니다.');
    var stepIdx = j.cursor;          // 슬랙 메시지를 정리할 단계(아래에서 cursor 가 넘어가기 전 값)
    cur.at = _nowStr_();
    cur.opinion = opinion || '';
    // 최고관리자가 다른 직원 대신 결재했으면 누가 대행했는지 남긴다(2026-11-15)
    var _w = safe_(whoAmI) || {};
    if (_g.superAdmin && (_w.actAs || actor !== String((_w.employee || {}).직원ID || ''))) { if (_w.actAs) cur.대행 = '대리(데이터 계정)'; else { try { cur.대행 = Session.getActiveUser().getEmail() || '최고관리자'; } catch (e) { cur.대행 = '최고관리자'; } } }
    if (action === '반려') {
      cur.act = '반려';
      j.state = '반려';
    } else {
      cur.act = '승인';
      j.cursor += 1;
      if (j.cursor >= j.line.length) j.state = '완료';
    }
    j.updatedAt = _nowStr_();
    _writeApproval_(ref, j);
    _tm_('결재:시트쓰기');
    // 슬랙 버튼 정리·다음 결재자 알림·완료 알림·메일·PDF 는 시간이 오래 걸려(성능 측정: 승인 9.5초 중 7초) 대기열에 넣고 바로 돌려보낸다 — 1분마다 도는 트리거가 처리한다(아래 '알림 대기열').
    //   대기열이 꺼져 있으면(NOTIFY_QUEUE 속성이 on 이 아니면) 예전처럼 그 자리에서 처리한다.
    var qjob = { ref: ref, j: j, resolve: { step: stepIdx, result: action === '반려' ? '반려' : '승인', by: cur.name, opinion: opinion || '' },
      notify: j.state === '진행' ? 'next' : j.state === '완료' ? 'done' : j.state === '반려' ? 'reject' : '', pdf: j.state === '완료' };
    if (_nqPut_(qjob)) { _tm_('결재:알림은 대기열에 넣음'); }
    else {
      _botResolve_(ref, stepIdx, action === '반려' ? '반려' : '승인', cur.name, opinion);          // 슬랙에 남아 있는 이 단계 메시지의 버튼 정리
      _tm_('결재:슬랙버튼정리');

      if (j.state === '진행') { _notifyNext_(ref, j); _tm_('결재:다음결재자알림'); }
      else if (j.state === '완료') { _notifyDone_(ref, j); _tm_('결재:완료알림'); safe_(function () { onApprovalComplete_(ref); }); _tm_('결재:PDF만들기'); }
      else if (j.state === '반려') { _notifyReject_(ref, j); _tm_('결재:반려알림'); }
    }

    return { state: j.state, status: approvalStatusText(j) };
  } finally { lock.releaseLock(); }
}

// ── 상신 취소(회수) — 모든 문서 (2026-11-05) ─────────────────────────────────────
//   결재가 아직 끝나지 않은 문서(진행·상신)를 작성자(또는 최고관리자)가 거두어 '회수(임시저장)' 상태로 되돌린다.
//   · 결재자의 결재함에서 빠지고, 결재 처리도 서버에서 막힌다(approvalAct 가 '결재 진행 상태가 아닙니다').
//   · 내용은 그대로 남는다. 화면이 바로 수정 화면을 열고, 고쳐서 제출하면 같은 문서가 새 결재선으로 다시 상신된다
//     (반려 후 '수정 후 재상신'과 같은 길 — 저장 함수가 문서 ID 로 같은 줄을 갱신하고 approvalSubmit_ 로 결재선을 다시 만든다).
//   · 결재가 끝난(완료) 문서·반려된 문서·이미 회수한 문서는 대상이 아니다. 결재 없는 문서(월별기록·연말평가)는 결재선이 없어 해당 없음.
//   · 취업장방문일지는 예전 방식(임시저장으로 옮김, 95_individual.js withdrawIndividual)을 그대로 쓴다.
//   kind: session | meeting | ind | isp | short, code: meeting 이면 '전체'/'기타', ind·isp·short 이면 일지 종류, session 이면 비움.
function _withdrawRef_(kind, code, id) {
  if (kind === 'session') {
    var ref = { ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: id, jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '소그룹세션' };
    try {
      var r = _rowsByKey_(_sessionSheet_(), '세션ID', id)[0];
      var prog = r ? getProgram(r['프로그램코드']) : null;
      if (prog) ref.botEnabled = String(prog['결재봇연동'] || '').toUpperCase() === 'Y';
    } catch (e) {}
    return ref;
  }
  if (kind === 'meeting') return _meetRef_(code, id);
  if (kind === 'ind') return _indRef_(code, id);
  if (kind === 'isp') return _ispRef_(code, id);
  if (kind === 'plan') return _peRef_(id);          // 사업 계획서·평가서(87_plan_eval.js, 2026-12-03)
  throw new Error('문서 종류 오류: ' + kind);
}
function withdrawApproval(kind, code, id) {
  var g = _requireStaff_();
  var ref = _withdrawRef_(kind, code, id);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var j = _readApproval_(ref);
    if (!j || !j.line) return { success: false, message: '상신된 문서가 아닙니다.' };
    if (j.state === '완료') return { success: false, message: '결재가 끝난 문서는 상신을 취소할 수 없습니다.' };
    if (j.state === '반려') return { success: false, message: '반려된 문서는 \'수정 후 재상신\'으로 고칠 수 있습니다.' };
    if (j.state === '회수') return { success: false, message: '이미 상신을 취소한 문서입니다. \'수정 후 재상신\'으로 이어서 고치세요.' };
    if (j.state !== '진행' && j.state !== '상신') return { success: false, message: '결재 진행 중인 문서가 아닙니다.' };
    var authorId = String((j.line[0] || {}).empId || ''), me = String((g.employee || {}).직원ID || '');
    if (!g.superAdmin && authorId !== me) return { success: false, message: '작성자 본인(또는 최고관리자)만 상신을 취소할 수 있습니다.' };
    var step = j.cursor;
    j.state = '회수'; j.withdrawnAt = _nowStr_(); j.updatedAt = _nowStr_();
    _writeApproval_(ref, j);
    _botResolve_(ref, step, '회수', '', '');          // 슬랙에 남아 있는 결재 요청 메시지를 '상신 취소됨'으로
    return { success: true };
  } finally { lock.releaseLock(); }
}

// 결재 없이 저장이 끝난 일지의 PDF(2026-11-28) — 만드는 데 몇 초가 걸려 저장이 늦고, 그동안 저장 잠금 때문에 다른 직원의 저장도 기다렸다.
//   옛 PDF 주소를 비우고 알림 대기열에 넣는다(1분 안에 만들어지고, 그 전에 [PDF 받기] 를 누르면 그 자리에서 만든다). 대기열이 꺼져 있으면 잠금을 푼 뒤 바로 만든다.
function _pdfAfterSave_(ref, lock) {
  safe_(function () {
    var sh = _refSheet_(ref), hm = _headerMap_(sh);
    if (hm['PDF_URL'] != null) sh.getRange(_refRowNum_(ref), hm['PDF_URL'] + 1).setValue('');
    CacheService.getScriptCache().remove(_pdfMetaKey_(ref.keyVal));
  });
  if (_nqPut_({ ref: ref, pdf: 'force' })) return;
  if (lock) { safe_(function () { SpreadsheetApp.flush(); }); lock.releaseLock(); }
  safe_(function () { renderPdfForRef_(ref); });
}

// 완료 훅 (PDF 등). P1 에서는 stub — P5/PDF 단계에서 채움.
function onApprovalComplete_(ref) {
  if (ref && ref.sheetName === '계획평가서') { safe_(function () { return _peSettle_(ref.keyVal); }); return; }          // 계획서·평가서는 PDF 가 아니라 완료일시·파일 기관 공유·옛 판 대체(87_plan_eval.js)
  safe_(function () { return renderPdfForRef_(ref); });
}

// ── 슬랙 알림 ───────────────────────────────────────────────────────────
var _SLACK_MUTE_ = false;  // 자동검증 중 알림 억제용
function _slack_(text) {
  if (_SLACK_MUTE_ || _actAsMute_()) return;
  if (!_slackOn_() || !CONFIG.SLACK_WEBHOOK_URL) return;  // 슬랙을 안 쓰는 기관(기본)은 조용히 건너뛴다
  try {
    UrlFetchApp.fetch(CONFIG.SLACK_WEBHOOK_URL, {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify({ text: text }), muteHttpExceptions: true
    });
  } catch (e) {}
}
// 직원ID → "<@슬랙ID>" (없으면 이름). 당사자만 알림 뜨게.
function _mention_(empId, fallbackName) {
  var e = empId ? safe_(function () { return _getEmployeeById_(empId); }) : null;
  if (e && e.슬랙ID) return '<@' + e.슬랙ID + '>';
  return (e && e.이름) || fallbackName || '';
}
// 문서 바로가기 링크 — 앱 주소 + ?doc=<일지종류>&id=<문서ID>. 앱이 열리면(로그인 뒤) 그 문서를 바로 보여준다
//   (99_main.js doGet 이 파라미터를 화면에 넘기고, index.html _openDeepLink_ 가 결재함과 같은 _gotoJournal 로 연다).
//   일지종류를 못 찾으면 앱 첫 화면 주소를 그대로 돌려준다.
function _docLink_(ref) {
  var base = _webAppUrl_();
  if (!base || !ref) return base;
  var a = _APPROVABLE_.filter(function (x) { return x.sheet === ref.sheetName; })[0];
  if (!a) return base;
  return base + (base.indexOf('?') === -1 ? '?' : '&') + 'doc=' + encodeURIComponent(a.code) + '&id=' + encodeURIComponent(ref.keyVal);
}
// 결재 알림 맨 아래 링크 (슬랙 링크 문법) — 문서 바로 열기 + 결재함
function _inboxLink_(ref) {
  var url = _webAppUrl_();
  if (!url) return '';
  var doc = ref ? _docLink_(ref) : '';
  return '\n👉 ' + (doc && doc !== url ? '<' + doc + '|문서 바로 열기> · ' : '') + '<' + url + '|' + _instName_() + ' 문서함 열기>';
}
// ── 이메일 알림 (직원명부 이메일 참조) ──────────────────────────────────────
var _MAIL_MUTE_ = false;
function _emailOn_() {
  if (_MAIL_MUTE_ || _SLACK_MUTE_) return false;
  var p = _prop_('EMAIL_NOTIFY', '');
  if (p) return String(p).toLowerCase() !== 'off';                 // 명시 설정 우선
  return safe_(function () { return getFeatures().이메일알림; }) === true;
}
// 직원에게 보낼 앱 주소. 시간 트리거(알림 대기열 _nqRun_)에서 부르면 ScriptApp.getService().getUrl() 이
//   직원이 못 여는 /dev(편집자 전용) 주소를 줄 수 있어(2026-11-24 슬랙 '문서 바로 열기'가 안 열린 원인),
//   ① 사람이 정한 WEBAPP_URL ② 웹으로 열릴 때 doGet 이 익혀 둔 WEBAPP_URL_AUTO ③ getUrl() 순으로 쓰되 /dev 는 쓰지 않는다.
function _isDevUrl_(u) { return /\/dev(\?.*)?$/.test(String(u || '')); }
function _webAppUrl_() {
  var manual = _prop_('WEBAPP_URL', '');
  if (manual && !_isDevUrl_(manual)) return manual;
  var auto = _prop_('WEBAPP_URL_AUTO', '');
  if (auto && !_isDevUrl_(auto)) return auto;
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  return (url && !_isDevUrl_(url)) ? url : '';
}
// 화면의 [화면 새로 열기]·로그아웃이 창 전체를 다시 열 때 쓰는 앱 주소(로그인 전에도 부른다 — 주소뿐이라 가드 없음)
function getAppUrl() { return _webAppUrl_(); }
// 직원이 /exec 로 앱을 열 때마다 호출 — 주소가 바뀐 경우에만 속성에 적는다.
function _learnWebAppUrl_() {
  try {
    var u = ScriptApp.getService().getUrl() || '';
    if (!u || _isDevUrl_(u)) return;
    var p = PropertiesService.getScriptProperties();
    if (p.getProperty('WEBAPP_URL_AUTO') !== u) p.setProperty('WEBAPP_URL_AUTO', u);
  } catch (e) {}
}
function _refRowObj_(ref) {
  try {
    var sh = _refSheet_(ref), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var vals = sh.getRange(_refRowNum_(ref), 1, 1, sh.getLastColumn()).getValues()[0];
    var o = {}; head.forEach(function (h, i) { if (h) o[h] = vals[i]; });
    return o;
  } catch (e) { return {}; }
}
function _mailTo_(empId, subject, body, ref) {          // 보냈으면 true(받는 사람 메일이 없거나 꺼져 있으면 false)
  if (_actAsMute_() || !_emailOn_() || !empId) return false;
  var e = safe_(function () { return _getEmployeeById_(empId); });
  var to = e && e.이메일 ? String(e.이메일).trim() : '';
  if (!to || to.indexOf('@') === -1) return false;
  var url = _webAppUrl_(), doc = ref ? _docLink_(ref) : '';
  var full = body + (doc && doc !== url ? '\n\n문서 바로 열기: ' + doc : '') + (url ? '\n\n문서함 열기: ' + url : '');
  try { MailApp.sendEmail({ to: to, subject: subject, body: full, name: CONFIG.APP_TITLE || '서비스기록' }); return true; } catch (err) { return false; }
}

// 슬랙 결재 봇 연동 (2026-09-22, 샘플: 소그룹세션) ─────────────────────────
//   ref.botEnabled 인 문서는 여기서만 알림을 봇에게 넘기고, 이 앱 자체의 슬랙 웹훅·메일
//   알림은 보내지 않는다(중복 알림 방지). 봇은 슬랙 버튼으로 직접 이 시트의 결재JSON·
//   결재상태 칸을 다시 써서 다음 결재자에게 스스로 알림을 이어간다 — 이 앱은 상신
//   시점에 한 번만 봇을 불러주면 된다(approvalAct 로 다음 단계가 넘어갈 때도 이
//   함수가 다시 불리므로, 봇이 못 보낸 경우 등 재시도 성격으로도 동작).
//   결재문서 시트(인사급여)에는 아무것도 남기지 않는다 — 그 시트는 휴가·시간외·
//   외근·근태 전용 컬럼 구조라, 다른 문서 종류를 섞으면 그 로직들이 깨질 위험이 있다.
function _botNotify_(ref, j) {
  if (_actAsMute_() || !_slackOn_()) return;
  var url = CONFIG.SUNRISING_BOT_URL, secret = CONFIG.SUNRISING_BOT_SECRET;
  if (!url || !secret) { _slack_('[결재봇 미설정] SUNRISING_BOT_URL/SUNRISING_BOT_SECRET 스크립트 속성을 채워주세요. (' + ref.sheetName + ' · ' + ref.keyVal + ')'); return; }
  var r = _refRowObj_(ref);
  var payload = {
    sheetId: _ss_(ref.ssKey).getId(), sheetName: ref.sheetName, keyCol: ref.keyCol, keyVal: String(ref.keyVal),
    jsonCol: ref.jsonCol || '결재JSON', statusCol: ref.statusCol || '결재상태',
    docLabel: r['라벨'] || (ref.sheetName + ' ' + ref.keyVal),
    url: _docLink_(ref),   // 슬랙 메시지의 "문서 바로 열기" 버튼용 — 그 문서를 바로 여는 링크(?doc=&id=)
    inboxUrl: _webAppUrl_() // "결재함 열기" 버튼용 — 앱 첫 화면(결재함)
  };
  if (ref.title) payload.title = String(ref.title);          // 슬랙 메시지 제목·요약(예: 약물 기록 삭제 요청 — 사유 포함, 2026-11-12)
  if (ref.summary) payload.summary = String(ref.summary);
  try {
    var res = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', headers: { 'X-Journal-Secret': secret },
      payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    if (res.getResponseCode() >= 300) _slack_('[결재봇 알림 실패 ' + res.getResponseCode() + '] ' + payload.docLabel + '\n' + res.getContentText().slice(0, 200));
  } catch (e) { _slack_('[결재봇 알림 오류] ' + payload.docLabel + '\n' + e.toString()); }
}

// 앱에서 결재(승인·반려)하거나 상신을 취소(회수)했을 때 — 그 단계의 슬랙 메시지를 '앱에서 처리됨'으로 바꿔 [승인][반려] 버튼을 없앤다(2026-11-02).
//   봇이 결재 요청을 보낼 때 메시지 위치를 결재JSON 의 그 단계(line[].slack)에 적어 두므로, 여기서는 어느 단계를 어떻게 처리했는지만 알린다.
//   실패해도 결재는 이미 끝난 상태라 조용히 넘어간다(슬랙 메시지에 버튼이 남을 뿐, 눌러도 '이미 처리됨'으로 막힌다).
function _botResolve_(ref, step, result, by, opinion) {
  if (_actAsMute_() || !_slackOn_()) return;
  try {
    var base = String(CONFIG.SUNRISING_BOT_URL || ''), secret = CONFIG.SUNRISING_BOT_SECRET;
    if (!_botOn_(ref) || !base || !secret) return;
    var url = base.replace(/\/external\/journal-submit\/?$/, '/external/journal-resolve');
    if (url === base) return;
    var r = _refRowObj_(ref);
    UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', headers: { 'X-Journal-Secret': secret }, muteHttpExceptions: true,
      payload: JSON.stringify({ sheetId: _ss_(ref.ssKey).getId(), sheetName: ref.sheetName, keyCol: ref.keyCol, keyVal: String(ref.keyVal), jsonCol: ref.jsonCol || '결재JSON',
        docLabel: r['라벨'] || (ref.sheetName + ' ' + ref.keyVal), step: step, result: result, by: by || '', opinion: opinion || '' })
    });
  } catch (e) {}
}

// 이 문서의 결재 알림을 슬랙 결재 봇(개인 DM)으로 보낼지. 2026-11-24 사용자 결정: 채널에 관련 없는 알림이 계속 올라온다 —
//   봇 주소·비밀값이 설정돼 있으면 일지 종류별 '결재봇연동' 체크와 상관없이 모든 결재를 DM 으로 보내고 공용 채널에는 올리지 않는다.
//   예전 방식(채널)으로 되돌리려면 스크립트 속성 BOT_ALL 을 'off' 로 둔다(그러면 문서별 '결재봇연동' 체크만 따름).
function _botOn_(ref) {
  if (!_slackOn_()) return false;
  if (!CONFIG.SUNRISING_BOT_URL || !CONFIG.SUNRISING_BOT_SECRET) return false;
  if (ref && ref.botEnabled) return true;
  return _prop_('BOT_ALL', '') !== 'off';
}
// 직원 한 명에게 봇으로 개인 DM(/external/notify). 보냈으면 true. 슬랙 계정을 못 찾았으면 false(공용 채널에는 올리지 않는다).
function _botDm_(empId, title, text, url, buttonLabel) {
  if (_actAsMute_() || !_slackOn_()) return false;
  try {
    var base = String(CONFIG.SUNRISING_BOT_URL || ''), secret = CONFIG.SUNRISING_BOT_SECRET;
    if (!empId || !base || !secret) return false;
    var u = base.replace(/\/external\/journal-submit\/?$/, '/external/notify');
    if (u === base) return false;
    var body = { recipients: [String(empId)], title: title, text: text };
    if (url) { body.url = url; body.buttonLabel = buttonLabel || '문서함 열기'; }
    var res = UrlFetchApp.fetch(u, { method: 'post', contentType: 'application/json', headers: { 'X-Journal-Secret': secret }, payload: JSON.stringify(body), muteHttpExceptions: true });
    if (res.getResponseCode() >= 300) return false;
    var out = JSON.parse(res.getContentText() || '{}');
    return !!(out && out.sent > 0);
  } catch (e) { return false; }
}
function _notifyNext_(ref, j) {
  if (_botOn_(ref)) { _botNotify_(ref, j); return; }
  var cur = j.line[j.cursor];
  var who = cur ? _mention_(cur.empId, cur.name) : '?';
  _slack_('[결재요청] ' + ref.sheetName + ' · ' + ref.keyVal + '\n→ ' + who + ' 결재 대기' + _inboxLink_(ref));
  if (cur) {
    var r = _refRowObj_(ref);
    _mailTo_(cur.empId, '[결재 대기] ' + (r['라벨'] || ref.keyVal),
      (r['라벨'] || ref.keyVal) + '\n회원: ' + (r['회원명'] || '-') + ' · 작성자: ' + (r['작성자명'] || (j.line[0] || {}).name || '-') +
      '\n\n' + (cur.name || '') + ' 님의 결재 차례입니다.', ref);
  }
}
function _notifyDone_(ref, j) {
  var author = j.line[0];
  var who = author ? _mention_(author.empId, author.name) : '';
  if (_botOn_(ref)) {
    var rd = author ? _refRowObj_(ref) : {};
    if (author) _botDm_(author.empId, '결재 완료', '문서: ' + (rd['라벨'] || ref.keyVal) + '\n결재가 모두 완료되었습니다.', _docLink_(ref) || _webAppUrl_(), '문서 열기');
  } else {
    _slack_('[결재완료] ' + ref.sheetName + ' · ' + ref.keyVal + (who ? '\n작성자 ' + who : '') + _inboxLink_(ref));
  }
  if (author) {
    var r = _refRowObj_(ref);
    _mailTo_(author.empId, '[결재 완료] ' + (r['라벨'] || ref.keyVal),
      (r['라벨'] || ref.keyVal) + '\n회원: ' + (r['회원명'] || '-') + '\n\n결재가 모두 완료되었습니다.', ref);
  }
}
function _notifyReject_(ref, j) {
  var author = j.line[0];
  var who = author ? _mention_(author.empId, author.name) : '?';
  if (_botOn_(ref)) {
    if (author) {
      var rj = j.line[j.cursor] || {}, rr = _refRowObj_(ref);
      _botDm_(author.empId, '결재 반려', '문서: ' + (rr['라벨'] || ref.keyVal) + '\n반려: ' + (rj.name || '-') + (rj.opinion ? '\n사유: ' + rj.opinion : '') + '\n내용을 확인하고 수정 후 다시 상신하세요.', _docLink_(ref) || _webAppUrl_(), '문서 열기');
    }
  } else {
    _slack_('[반려] ' + ref.sheetName + ' · ' + ref.keyVal + '\n→ 작성자 ' + who + ' 확인 요망' + _inboxLink_(ref));
  }
  if (author) {
    var r = _refRowObj_(ref);
    var rej = j.line[j.cursor] || {};
    _mailTo_(author.empId, '[반려] ' + (r['라벨'] || ref.keyVal),
      (r['라벨'] || ref.keyVal) + '\n회원: ' + (r['회원명'] || '-') +
      '\n반려: ' + (rej.name || '-') + (rej.opinion ? '\n의견: ' + rej.opinion : '') +
      '\n\n내용을 확인하고 수정 후 다시 상신하세요.', ref);
  }
}

// ── 슬랙 결재 봇 완료 보정(설치형 트리거) ────────────────────────────────
//   슬랙 버튼 클릭으로 결재가 완료되면, 봇이 이 시트의 결재상태 칸을 직접 '결재완료'로
//   바꿔 쓴다 — 그 편집은 이 앱 코드를 전혀 거치지 않으므로 onApprovalComplete_(PDF
//   생성 등)이 트리거될 기회가 없다. 설치형 onEdit 트리거로 그 편집을 감지해 보정한다.
//   * 설치형이어야 하는 이유: 단순 트리거(onEdit(e))는 남(서비스 계정 등)이 편집했을 때
//     "제한된 권한"으로 실행돼 DriveApp 등 PDF 생성에 필요한 서비스를 쓸 수 없다.
//   * 1회 설치: 편집기에서 설정_결재봇완료트리거설치() 실행.
function _onBotEdit_(e) {
  try {
    if (!e || !e.range || !_slackOn_()) return;
    if (_empLinkGate_()) return;          // 직원ID를 맞추는 중이거나 어긋나 있으면 쉰다(13_emp_align.js)
    _apBump_();          // 봇(슬랙 버튼)이 일지 스프레드시트를 고쳤다 — 결재함 기억(92_inbox.js)을 무효로 한다
    var sh = e.range.getSheet();
    var cdsE = _cdsEntry_(sh.getName());          // 슬랙에서 결재가 끝났거나 바뀐 문서도 문서함 완료 요약에 맞춘다(92_inbox_done.js)
    if (cdsE) {
      var hc = _headerMap_(sh);
      if (hc['결재상태'] != null && hc[cdsE.keyCol] != null && e.range.getColumn() === hc['결재상태'] + 1) { var kc = sh.getRange(e.range.getRow(), hc[cdsE.keyCol] + 1).getValue(); if (kc) safe_(function () { _cdsSyncRow_(sh.getName(), String(kc)); }); }
    }
    if (sh.getName() === DELREQ_SHEET_) {                // 약물 기록 삭제 요청이 승인되면 실제로 지운다(97_med_delete.js)
      var hd = _headerMap_(sh);
      if (hd['결재상태'] == null || e.range.getColumn() !== hd['결재상태'] + 1) return;
      if (String(e.value || sh.getRange(e.range.getRow(), hd['결재상태'] + 1).getValue() || '') !== '결재완료') return;
      var rid = sh.getRange(e.range.getRow(), hd['요청ID'] + 1).getValue();
      if (rid) _delReqApply_(String(rid));
      return;
    }
    if (sh.getName() === PE_SHEET_) {                    // 사업 계획서·평가서(87_plan_eval.js) — 슬랙에서 마지막 승인이 끝나면 바로 완료 뒤처리(안 돌아도 누가 열 때 맞춰진다)
      var hp = _headerMap_(sh);
      if (hp['결재상태'] == null || hp['문서ID'] == null || e.range.getColumn() !== hp['결재상태'] + 1) return;
      if (String(e.value || sh.getRange(e.range.getRow(), hp['결재상태'] + 1).getValue() || '') !== '결재완료') return;
      var pid = sh.getRange(e.range.getRow(), hp['문서ID'] + 1).getValue();
      if (pid) _peSettle_(String(pid));
      return;
    }
    if (sh.getName() !== '세션') return;                 // 샘플 단계 — 소그룹세션만
    var hm = _headerMap_(sh);
    if (hm['결재상태'] == null || e.range.getColumn() !== hm['결재상태'] + 1) return;
    if (String(e.value || '') !== '결재완료') return;
    var row = e.range.getRow();
    var 세션ID = sh.getRange(row, hm['세션ID'] + 1).getValue();
    if (!세션ID) return;
    var r = _rows_(sh).filter(function (x) { return String(x['세션ID']) === String(세션ID); })[0];
    if (!r || r['PDF_URL']) return;                       // 이미 만들어져 있으면 다시 안 만든다
    var prog = safe_(function () { return getProgram(r['프로그램코드']); });
    var ref = { ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: 세션ID,
      jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '소그룹세션' };
    if (prog) ref.pdfOpts = { 프로그램명: prog['프로그램명'], 프로그램코드: prog['프로그램코드'], 일지ID: 세션ID };
    onApprovalComplete_(ref);
  } catch (err) {}
}

// 편집기에서 1회 실행 — 일지 스프레드시트에 설치형 onEdit 트리거를 건다. 여러 번 실행해도
// 안전하다(기존 동명 트리거를 지우고 다시 건다).
function 설정_결재봇완료트리거설치() {
  _requireSuperAdmin_();
  if (!_slackOn_()) return { success: false, message: '슬랙이 꺼져 있습니다(스크립트 속성 SLACK_ON=Y 와 봇 주소·비밀값이 필요).' };
  var ssId = _ss_('일지_SS_ID').getId();
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === '_onBotEdit_') { ScriptApp.deleteTrigger(triggers[i]); removed++; }
  }
  ScriptApp.newTrigger('_onBotEdit_').forSpreadsheet(ssId).onEdit().create();
  var out = { success: true, 기존트리거제거: removed, message: '설치 완료 — 세션 시트의 결재상태가 결재봇에 의해 "결재완료"로 바뀌면 PDF를 자동 생성합니다.' };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// ── 알림 대기열 (2026-11-15, 사용자 결정: 결재 직후 PDF 가 바로 안 열려도, 슬랙·메일 알림이 1분 늦어도 괜찮다) ───────────────
//   결재(승인·반려)·상신 때 슬랙 버튼 정리, 다음 결재자/완료/반려 알림(슬랙·메일·결재봇), 완료 PDF 만들기를 그 자리에서 하지 않고 스크립트 속성
//   'nq:…' 에 작업으로 적어 두면, 1분마다 도는 시간 트리거(_nqRun_)가 처리한다. 승인 한 번이 9.5초 → 2~3초.
//   · 켜는 법: 편집기에서 설정_알림대기트리거설치() 1회. 속성 NOTIFY_QUEUE=on 이 있어야만 대기열을 쓴다(트리거가 없는데 작업만 쌓이는 일이 없게).
//     끄는 법: 설정_알림대기끄기() — 트리거를 지우고 남은 작업을 바로 처리한다.
//   · 직원이 쓰는 고정(/exec) 배포는 새 코드를 배포하기 전까지 예전 방식(그 자리에서 처리)이다. 트리거는 항상 최신 코드로 돈다.
//   · 처리 시점에 다시 확인한다: 다음 결재자 알림은 그 사이 이미 결재됐거나 회수·반려됐으면 보내지 않는다(이미 처리한 사람에게 버튼 달린 알림이 가지 않게). 완료 PDF 는 이미 있으면 다시 안 만든다.
//   · 실패하면 3번까지 다시 시도하고, 그래도 안 되면 슬랙에 알린다.
var _NQ_PREFIX_ = 'nq:';
function _nqOn_() { try { return PropertiesService.getScriptProperties().getProperty('NOTIFY_QUEUE') === 'on'; } catch (e) { return false; } }
function _nqPut_(job) {
  if (_actAsMute_()) { delete job.notify; delete job.resolve; if (!job.pdf) return true; }          // 대리 중에는 알림 작업을 대기열에 넣지 않는다(화면 호출에서만 대리로 판정 — 트리거는 대리 아님. 원래 주석: 트리거는 대리 여부를 모른다) — PDF 만 남김
  if (!_nqOn_()) return false;
  try {
    job.t = _nowStr_();
    var s = JSON.stringify(job); if (s.length > 8000) return false;          // 속성 값 한도(9KB) — 너무 크면 예전 방식으로
    PropertiesService.getScriptProperties().setProperty(_NQ_PREFIX_ + Date.now() + ':' + Math.floor(Math.random() * 1000000), s);
    return true;
  } catch (e) { return false; }
}
// 한 작업 처리 — 예외를 밖으로 내지 않는다. 모든 단계를 시도했으면 true.
function _nqDo_(job) {
  var ok = true, ref = job.ref;
  if (job.resolve) { try { _botResolve_(ref, job.resolve.step, job.resolve.result, job.resolve.by, job.resolve.opinion); } catch (e) { ok = false; } }
  if (job.notify) {
    try {
      if (job.notify === 'next') {
        var cur = _readApproval_(ref);          // 그 사이 이미 처리됐으면 알리지 않는다
        if (cur && cur.state === '진행' && cur.cursor === job.j.cursor) _notifyNext_(ref, cur);
      } else if (job.notify === 'done') _notifyDone_(ref, job.j);
      else if (job.notify === 'reject') _notifyReject_(ref, job.j);
    } catch (e) { ok = false; }
  }
  if (job.pdf) {
    try {
      var r = _refRowObj_(ref);
      if (job.pdf === 'force') { if (r[ref.keyCol]) renderPdfForRef_(ref); }          // 저장 뒤 PDF(_pdfAfterSave_) — 늘 새로 만든다. 그 사이 지운 문서는 건너뛴다
      else if (!r['PDF_URL']) onApprovalComplete_(ref);
    } catch (e) { ok = false; }
  }
  return ok;
}
function _nqRun_() {
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  var props = PropertiesService.getScriptProperties(), all = props.getProperties();
  var keys = Object.keys(all).filter(function (k) { return k.indexOf(_NQ_PREFIX_) === 0; }).sort();
  var t0 = Date.now();
  for (var i = 0; i < keys.length; i++) {
    if (Date.now() - t0 > 240000) break;          // 한 번에 4분까지(다음 트리거가 이어서)
    var k = keys[i], job = null, lock = LockService.getScriptLock();
    try { lock.waitLock(5000); } catch (e) { break; }
    try {
      var cur = props.getProperty(k); if (!cur) continue;
      try { job = JSON.parse(cur); } catch (e) { props.deleteProperty(k); continue; }
      if (job.claimed && Date.now() - job.claimed < 300000) { job = null; continue; }          // 다른 실행이 처리 중
      job.claimed = Date.now(); job.tries = (job.tries || 0) + 1;
      props.setProperty(k, JSON.stringify(job));
    } finally { lock.releaseLock(); }
    if (!job) continue;
    var ok = _nqDo_(job);
    if (ok || job.tries >= 3) {
      props.deleteProperty(k);
      if (!ok) _slack_('[알림 처리 실패] ' + (job.ref ? job.ref.sheetName + ' · ' + job.ref.keyVal : '') + ' — 3번 시도했지만 일부 알림·PDF 를 처리하지 못했습니다.');
    } else { delete job.claimed; props.setProperty(k, JSON.stringify(job)); }
  }
  try { _mwNotifyRun_(); } catch (e) {}          // 회원이 보낸 글 알림(85_member_write.js) — 새로 보낸 게 있을 때만 일한다
  try { _apWarmIfMissing_(); } catch (e) {}          // 결재함 요약·직원 명단·기준표 기억이 비었으면 미리 채운다(92_inbox.js)
}
function 설정_알림대기트리거설치() {
  _requireSuperAdmin_();
  var triggers = ScriptApp.getProjectTriggers(), removed = 0;
  triggers.forEach(function (t) { if (t.getHandlerFunction() === '_nqRun_') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('_nqRun_').timeBased().everyMinutes(1).create();
  PropertiesService.getScriptProperties().setProperty('NOTIFY_QUEUE', 'on');
  return { success: true, 기존트리거제거: removed, message: '설치 완료 — 이제 결재·상신의 알림·PDF 는 1분 안에 처리됩니다(새 코드를 쓰는 화면부터).' };
}
function 설정_알림대기끄기() {
  _requireSuperAdmin_();
  PropertiesService.getScriptProperties().setProperty('NOTIFY_QUEUE', 'off');
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '_nqRun_') { ScriptApp.deleteTrigger(t); removed++; } });
  _nqRun_();          // 남은 작업은 바로 처리
  return { success: true, 트리거제거: removed, message: '대기열을 껐습니다. 이제 알림·PDF 는 그 자리에서 처리됩니다.' };
}
function 진단_알림대기현황() {
  _ownerOnly_(arguments[0]);
  var all = PropertiesService.getScriptProperties().getProperties(), n = 0;
  Object.keys(all).sort().forEach(function (k) {
    if (k.indexOf(_NQ_PREFIX_) !== 0) return; n++;
    var j = {}; try { j = JSON.parse(all[k]); } catch (e) {}
    Logger.log(k + '  ' + (j.ref ? j.ref.sheetName + ' ' + j.ref.keyVal : '?') + '  등록 ' + (j.t || '?') + '  시도 ' + (j.tries || 0) + '회  ' + [j.resolve ? '슬랙정리' : '', j.notify ? '알림:' + j.notify : '', j.pdf ? 'PDF' : ''].filter(String).join(' + '));
  });
  Logger.log('대기 중인 작업 ' + n + '건 · 대기열 ' + (_nqOn_() ? '켜짐' : '꺼짐') + ' · 트리거 ' + ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === '_nqRun_'; }).length + '개');
}
