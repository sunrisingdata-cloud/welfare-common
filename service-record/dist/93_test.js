// ============================================================================
// 결재 엔진 전 과정 자동 검증
//   편집기에서  결재_풀검증()  실행 → 로그 확인.
//   가정방문 일지(부작용 없음)로 테스트 문서 3~4건을 만들어 결재를 태우고,
//   끝나면 테스트 행을 모두 삭제한다. 슬랙 알림은 억제.
//   임시 회원이 필요하면 만들고 지운다.
// ============================================================================

function _refStatus_(ref) {
  var sh = _refSheet_(ref), hm = _headerMap_(sh), row = _refRowNum_(ref);
  var sc = ref.statusCol || '결재상태';
  return hm[sc] != null ? sh.getRange(row, hm[sc] + 1).getValue() : '';
}
function _deleteRowByKey_(sh, keyCol, val) {
  var hm = _headerMap_(sh);
  if (hm[keyCol] == null || sh.getLastRow() < 2) return false;
  var c = sh.getRange(2, hm[keyCol] + 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = c.length - 1; i >= 0; i--) if (String(c[i][0]) === String(val)) { sh.deleteRow(i + 2); return true; }
  return false;
}

// 편집기에서 이 함수를 실행하세요. 실행 로그에 전체 결과가 출력됩니다.
// ── PDF 양식 검증 ──────────────────────────────────────────────────────
//   편집기에서  PDF_양식검증()  실행 → 가정방문일지 1건 만들고 결재까지 태워
//   PDF가 생성되는지 확인. 검증용 일지는 남겨두니 확인 후 PDF_양식검증_정리(...)로 삭제.
function PDF_양식검증(회원ID) {
  _requireSuperAdmin_();
  var out = {};
  _SLACK_MUTE_ = true;
  try {
    var def = getJournalDef('가정방문');
    if (!def) return { _err: '일지정의에 가정방문 행이 없습니다.' };
    if (!def['PDF양식DocID']) return { _err: '일지정의 · 가정방문 행의 PDF양식DocID 가 비어 있습니다. 먼저 구글 문서 ID를 넣으세요.' };
    out.양식DocID = def['PDF양식DocID'];
    try { out.양식문서 = DriveApp.getFileById(def['PDF양식DocID']).getName(); }
    catch (e) { return { _err: '양식 문서를 열 수 없습니다 (배포계정에게 공유 필요): ' + e.toString() }; }

    var leads = safe_(getTeamLeads_) || {};
    var author = _getEmployees_().filter(function (e) { return e.팀 && leads[e.팀] && String(leads[e.팀].직원ID) !== String(e.직원ID); })
      .sort(function (a, b) { return (a.위계순위 || 0) - (b.위계순위 || 0); })[0];
    if (!author) return { _err: '작성자 후보 없음 (팀장 지정된 팀의 팀원 필요)' };

    var mem = 회원ID ? getMember(회원ID) : (getMembers({ 이용상태: '등록' })[0] || null);
    var tempMem = false;
    if (!mem) { var rr = registerMember({ 이름: '__PDF검증용', 이용구분: '정원회원' }, { 필수검사생략: true }); mem = rr.member; tempMem = true; }
    out.작성자 = author.이름; out.회원 = mem.이름 + ' (' + mem.회원ID + ')';

    var r = saveIndividual('가정방문', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 일시: _todayYmd_(),
      장소: '검증용 장소', 방문목적: 'PDF 양식 검증', 방문내용: '자동 생성된 검증용 일지입니다. 확인 후 삭제하세요.', 향후계획: '삭제 예정'
    }, true);
    out.일지ID = r.일지ID; out.라벨 = r.라벨;

    var ref = _indRef_('가정방문', r.일지ID);
    var j = _readApproval_(ref);
    out.결재선 = j.line.map(function (l) { return l.name + '/' + (l.직급코드 || '-') + '[' + l.act + ']'; }).join(' → ');
    for (var i = 1; i < j.line.length; i++) {
      approvalAct_(ref, j.line[i].empId, '승인', 'PDF검증 자동승인');
    }
    out.결재state = _readApproval_(ref).state;

    var sh = _indSheet_('가정방문'), hm = _headerMap_(sh), row = _indRowNum_('가정방문', r.일지ID);
    out.PDF_URL = hm['PDF_URL'] != null ? String(sh.getRange(row, hm['PDF_URL'] + 1).getValue() || '') : '';

    if (!out.PDF_URL) {
      out.재시도 = safe_(function () { return renderPdfForRef_(ref); });
      out.PDF_URL = hm['PDF_URL'] != null ? String(sh.getRange(row, hm['PDF_URL'] + 1).getValue() || '') : '';
    }

    out.판정 = out.PDF_URL
      ? '✅ PDF 생성됨. 아래 PDF_URL 열어서 토큰(회원명·결재란 등)이 채워졌는지 확인하세요. 웹앱 상세에도 PDF 버튼이 뜹니다.'
      : '❌ PDF 미생성. out.재시도 의 reason 확인 (보통 양식 문서 권한 / 토큰 오타).';
    out.정리방법 = 'PDF_양식검증_정리("' + r.일지ID + '"' + (tempMem ? ', "' + mem.회원ID + '"' : '') + ')  ← 확인 후 실행';
    console.log(JSON.stringify(out, null, 2));
    return out;
  } catch (err) {
    return { _err: err.toString() };
  } finally { _SLACK_MUTE_ = false; }
}

// ── ISP 5종 PDF 양식 검증 (편집기에서 PDF_ISP검증_전체() 실행) ──────────
//   임시회원 1명으로 재사정→월별기록→중간평가→연말평가→초기면담 을 만들고
//   결재까지 태워 PDF 생성. 끝나면 전부 삭제.
function PDF_ISP검증_전체(회원ID) {
  _requireSuperAdmin_();
  var out = { 결과: [], log: [] }, cleanup = { isp: [], goals: [], sub: [], member: null };
  _SLACK_MUTE_ = true;
  try {
    for (var c in _ISP_FORM_) {
      var def = getJournalDef(c);
      if (!def || !def['PDF양식DocID']) return { _err: c + ' 의 PDF양식DocID 가 비어 있습니다. 먼저 양식_ISP재생성() 실행하세요.' };
    }
    var leads = safe_(getTeamLeads_) || {};
    var emps = _getEmployees_();
    var author = emps.filter(function (e) { return e.팀 && leads[e.팀] && String(leads[e.팀].직원ID) !== String(e.직원ID); })
      .sort(function (a, b) { return (a.위계순위 || 0) - (b.위계순위 || 0); })[0];
    if (!author) return { _err: '작성자 후보 없음 (팀장 지정된 팀의 팀원 필요)' };

    var mem = 회원ID ? getMember(회원ID) : null, tempMem = false;
    if (!mem) { var rr = registerMember({ 이름: '__ISP양식검증', 이용구분: '정원회원', 생년월일: '1990-05-05', 성별: '남', 주소: '서울시 검증구' }, { 필수검사생략: true }); mem = rr.member; tempMem = true; cleanup.member = mem.회원ID; }
    out.회원 = mem.이름 + ' (' + mem.회원ID + ')';

    function 결재완료(code, id) {
      var ref = _ispRef_(code, id);
      var j = safe_(function () { return _readApproval_(ref); });
      if (j && j.line) for (var i = 1; i < j.line.length; i++) safe_(function () { approvalAct_(ref, j.line[i].empId, '승인', 'ISP양식검증'); });
    }
    // PDF 명시적으로 재시도하며 결과/오류 캡처
    function pdfInfo(code, id) {
      var r = null, err = '';
      try { r = renderPdfForRef_(_ispRef_(code, id)); } catch (e) { err = e.toString(); }
      var sh = _ispSheet_(code), hm = _headerMap_(sh), row = _ispRowNum_(code, id);
      var url = hm['PDF_URL'] != null ? String(sh.getRange(row, hm['PDF_URL'] + 1).getValue() || '') : '';
      return { PDF: url || (r && r.url) || '', renderPdf결과: r, 오류: err };
    }
    function pdfUrl(code, id) { var i = pdfInfo(code, id); return i.PDF; }

    // 1) 재사정 (목표 3개)
    var A = saveISP('재사정', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 재사정일: _todayYmd_(),
      '나': '검증', 활동과참여_강점: '성실', 정신건강_강점: '자기이해', 진단: '조현병', 삶의목표: '독립생활',
      회복요인: '동료지지',
      목표: [{ 순위: '증상관리', 목표: '수면 규칙', 계획: '10시 취침', 지원필요: '알람 지원' },
      { 순위: '대인관계', 목표: '대화 늘리기', 계획: '주1회', 지원필요: '' },
      { 순위: '취업', 목표: '이행고용', 계획: '주3일', 지원필요: '출퇴근' }]
    }, true);
    if (!A.success) return { _err: '재사정 저장 실패: ' + A.message };
    cleanup.isp.push(['재사정', A.일지ID]); 결재완료('재사정', A.일지ID);
    out.결과.push(Object.assign({ 종류: "재사정", id: A.일지ID }, pdfInfo("재사정", A.일지ID)));

    // 2) 월별기록 (3월) — 재사정 목표 불러와 달성도
    var goals = safe_(function () { return goalsForMonth_(mem.회원ID, 3); }) || [];
    var 목표세트 = goals.map(function (g, i) { return { 목표행ID: g.목표행ID, 순위: g.순위, 목표: g.목표, 계획: g.계획, 지원필요: g.지원필요, 달성도: String(4 + i) }; });
    var B = saveISP('월별기록', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 기록월: '3', 기록일: _todayYmd_(), 구분: '취업회원',
      활동소감1: '부서활동 좋았음', 활동소감4: '없음', 목표세트: 목표세트,
      이번달실천노력: '매일 알람', 다음달보완점: '취침시간 앞당기기', 개인생활변화: '없음', 직원피드백: '성실함'
    }, true);
    cleanup.isp.push(['월별기록', B.일지ID]); 결재완료('월별기록', B.일지ID);
    out.결과.push(Object.assign({ 종류: '월별기록', id: B.일지ID }, pdfInfo('월별기록', B.일지ID)));

    // 3) 중간평가 — 목표 재수립
    var ract = (safe_(function () { return goalsActive(mem.회원ID, '재사정', ['진행중', '유지']); }) || []);
    var C = saveISP('중간평가', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 평가일: _todayYmd_(),
      회원자기평가: '좋았음', 하반기지원필요: '지속 지원', 직원피드백: '강점 유지',
      목표재수립: ract.map(function (g, i) {
        return { 목표행ID: g.목표행ID, 순위: g.순위, 목표기존: g.목표, 계획기존: g.계획, 평가결과: i === 0 ? '달성' : '유지' };
      }),
      신규목표: [{ 순위: '금전관리', 목표: '용돈기입장', 계획: '매주', 지원필요: '' }]
    }, true);
    cleanup.isp.push(['중간평가', C.일지ID]); 결재완료('중간평가', C.일지ID);
    out.결과.push(Object.assign({ 종류: '중간평가', id: C.일지ID }, pdfInfo('중간평가', C.일지ID)));

    // 4) 연말평가 (결재 없음)
    var g12 = safe_(function () { return goalsForMonth_(mem.회원ID, 12); }) || [];
    var D = saveISP('연말평가', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 평가일: _todayYmd_(),
      올해변화: '전반적 호전', 연초바랐던모습: '독립', 도달정도: '많이 도달', 도달이유: '취업 유지',
      목표세트: g12.map(function (g) { return { 목표행ID: g.목표행ID, 순위: g.순위, 목표: g.목표, 계획: g.계획, 달성도: '7' }; }),
      회원종합소감: '보람됨', 직원종합소감: '큰 성장', 미래희망계획: '정규직'
    }, true);
    cleanup.isp.push(['연말평가', D.일지ID]);
    out.결과.push(Object.assign({ 종류: '연말평가', id: D.일지ID }, pdfInfo('연말평가', D.일지ID)));

    // 5) 초기면담 (병력·가족)
    var E = saveISP('초기면담', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 면담일: _todayYmd_(),
      전화번호: '010-0000-0000', 긴급연락처: '010-1111-1111', 신체질환: '고혈압',
      진단명: '조현병', 장애등록여부: '등록', 병원명: 'OO병원', 병식수준: '부분적병식', 약물순응도: '보통',
      Onset시기: '2015', 전구기: '불면', 자살위험도평가: '낮음',
      가족구성형제관계: '2남 중 장남', 문제상황대처방식: '회피',
      정신과적가족력: '부 - 우울', 가족체계특성요약: '지지적',
      입원력: [{ 연도: '2016', 입원병원: 'OO병원', 입원유형: '자의', 입원기간: '3개월' }],
      가족력: [{ 가족관계: '모', 성별: '여', 나이: '60', 직업: '주부', 동거여부: '동거', 관계질: '좋음', 지지도: '높음', 기타정보: '' }]
    }, true);
    cleanup.isp.push(['초기면담', E.일지ID]);
    cleanup.sub.push(['병력이력', '초기면담ID', E.일지ID], ['가족구성원', '초기면담ID', E.일지ID]);
    결재완료('초기면담', E.일지ID);
    out.결과.push(Object.assign({ 종류: '초기면담', id: E.일지ID }, pdfInfo('초기면담', E.일지ID)));

    var 미생성 = out.결과.filter(function (x) { return !x.PDF; }).map(function (x) { return x.종류; });
    out.판정 = 미생성.length ? ('❌ PDF 미생성: ' + 미생성.join(', ') + ' — 양식 문서 권한/토큰 확인') : '✅ 5종 모두 PDF 생성. 각 PDF 열어서 항목·목표표 확인';
    console.log(JSON.stringify(out, null, 2));
    return out;
  } catch (err) {
    return { _err: err.toString(), 진행: out };
  } finally {
    try {
      cleanup.sub.forEach(function (s) { _deleteRowsBy_(_sheet_('개별지원_SS_ID', s[0]), s[1], s[2]); });
      cleanup.isp.forEach(function (p) { _deleteRowByKey_(_ispSheet_(p[0]), '일지ID', p[1]); });
      if (cleanup.member) {
        _rows_(_goalSheet_()).forEach(function (g) { if (String(g['회원ID']) === String(cleanup.member)) _deleteRowByKey_(_goalSheet_(), '목표행ID', g['목표행ID']); });
        _deleteRowByKey_(_memberSheet_(), '회원ID', cleanup.member);
      }
    } catch (e) {}
    _SLACK_MUTE_ = false;
  }
}
function _deleteRowsBy_(sh, col, val) {
  var hm = _headerMap_(sh);
  if (hm[col] == null || sh.getLastRow() < 2) return;
  var c = sh.getRange(2, hm[col] + 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = c.length - 1; i >= 0; i--) if (String(c[i][0]) === String(val)) sh.deleteRow(i + 2);
}

// 양식 문서에 토큰이 "찾을 수 있는 텍스트"로 들어있는지 진단
function PDF_토큰진단() {
  _requireSuperAdmin_();
  var def = getJournalDef('가정방문');
  if (!def || !def['PDF양식DocID']) return { _err: '가정방문 PDF양식DocID 없음' };
  var doc, body;
  try { doc = DocumentApp.openById(def['PDF양식DocID']); body = doc.getBody(); }
  catch (e) { return { _err: '문서 열기 실패: ' + e.toString() }; }
  var full = body.getText();
  var toks = ['{{일시}}', '{{장소}}', '{{작성자명}}', '{{회원명}}', '{{방문목적}}', '{{방문내용}}', '{{향후계획}}'].concat(_apprLabelsFor_('가정방문').토큰들);
  var 결과 = {};
  toks.forEach(function (t) {
    var re = t.replace(/[{}]/g, '\\$&');
    var plain = full.indexOf(t) !== -1;
    var find = null; try { find = body.findText(re); } catch (e) {}
    결과[t] = plain ? 'OK(본문에 있음)' : (find ? 'findText로만 발견' : '❌ 못 찾음');
  });
  // 실제 치환 테스트 (사본에)
  var testReplace = safe_(function () {
    var copy = DriveApp.getFileById(def['PDF양식DocID']).makeCopy('__토큰진단_임시');
    var d2 = DocumentApp.openById(copy.getId()), b2 = d2.getBody();
    var before = b2.getText().length;
    var cnt = 0;
    toks.forEach(function (t) { var el = b2.replaceText(t.replace(/[{}]/g, '\\$&'), '★' + t + '★'); });
    d2.saveAndClose();
    var after = DocumentApp.openById(copy.getId()).getBody().getText();
    DriveApp.getFileById(copy.getId()).setTrashed(true);
    return { 치환후_별표포함: (after.indexOf('★') !== -1), 미리보기: after.slice(0, 500) };
  });
  var out = { 문서길이: full.length, 본문: full.slice(0, 600), 토큰상태: 결과, 치환테스트: testReplace };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

// ── 검증용 데이터 일괄 정리 (인자 없음 — 편집기에서 바로 Run) ──────────────
//   결재_풀검증 / PDF_양식검증 이 만든 가정방문 검증행 + __로 시작하는 임시회원 삭제
function 배포_검증데이터정리() {
  _requireSuperAdmin_();
  var out = { 삭제된_일지: [], 삭제된_회원: [] };
  var sh = _indSheet_('가정방문');
  var rows = _rows_(sh);
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    var blob = String(r['방문목적'] || '') + '|' + String(r['장소'] || '') + '|' + String(r['방문내용'] || '');
    if (blob.indexOf('PDF 양식 검증') !== -1 || blob.indexOf('검증용 장소') !== -1 ||
      blob.indexOf('검증용 일지') !== -1 || blob.indexOf('결재검증') !== -1) {
      out.삭제된_일지.push(r['일지ID'] + ' (' + (r['라벨'] || '') + ')');
      sh.deleteRow(r._row);
    }
  }
  var msh = _memberSheet_();
  var mrows = _rows_(msh);
  for (var j = mrows.length - 1; j >= 0; j--) {
    var m = mrows[j];
    if (String(m['이름'] || '').indexOf('__') === 0) {
      out.삭제된_회원.push(m['회원ID'] + ' ' + m['이름']);
      msh.deleteRow(m._row);
    }
  }
  out.요약 = '일지 ' + out.삭제된_일지.length + '건, 임시회원 ' + out.삭제된_회원.length + '명 삭제';
  console.log(JSON.stringify(out, null, 2));
  return out;
}

function PDF_양식검증_정리(일지ID, 회원ID) {
  _requireSuperAdmin_();
  var a = _deleteRowByKey_(_indSheet_('가정방문'), '일지ID', 일지ID);
  var b = 회원ID ? _deleteRowByKey_(_memberSheet_(), '회원ID', 회원ID) : false;
  var res = { 일지삭제: a, 회원삭제: b };
  console.log(JSON.stringify(res));
  return res;
}

function 결재_풀검증(작성자ID, 회원ID) {
  _requireSuperAdmin_();
  var out = _결재_풀검증_(작성자ID, 회원ID);
  console.log(JSON.stringify(out, null, 2));
  return out;
}

// ── 대결(위임) 검증 ────────────────────────────────────────────────────
//   편집기에서 대결_검증() 실행. 팀장을 다른 직원에게 위임 → 가정방문 상신 →
//   결재선의 팀장 단계가 대결자로 바뀌는지 확인 후 정리.
function 대결_검증(회원ID) {
  _ownerOnly_();
  var out = {}, made = [], degId = '';
  _SLACK_MUTE_ = true;
  try {
    var leads = safe_(getTeamLeads_) || {};
    var emps = _getEmployees_();
    var author = emps.filter(function (e) { return e.팀 && leads[e.팀] && String(leads[e.팀].직원ID) !== String(e.직원ID); })
      .sort(function (a, b) { return (a.위계순위 || 0) - (b.위계순위 || 0); })[0];
    if (!author) return { _err: '작성자 후보 없음 (팀장 지정된 팀의 팀원 필요)' };
    var 팀장 = leads[author.팀];
    var dd = _defaultDelegateFor_(팀장.직원ID);
    if (!dd) return { _err: '팀장의 자동 대결자를 찾지 못함 (국장 직급코드 미지정?)' };
    var 대결자ID = dd.대결자직원ID;
    out.시나리오 = author.이름 + ' 작성 → 팀장 ' + 팀장.이름 + ' 위임 → 자동 대결자 ' + dd.대결자명 + '(' + (dd.대결직급 || '') + ')';

    var 종료 = new Date(); 종료.setDate(종료.getDate() + 2);
    var dg = saveDelegation({
      위임자직원ID: 팀장.직원ID,
      시작일: _todayYmd_(), 종료일: Utilities.formatDate(종료, 'Asia/Seoul', 'yyyy-MM-dd'),
      사유: '대결검증 자동테스트'
    });
    if (!dg.success) return { _err: '위임 등록 실패: ' + dg.message };
    degId = dg.위임ID;

    var mem = 회원ID ? getMember(회원ID) : (getMembers({ 이용상태: '등록' })[0]);
    if (!mem) return { _err: '테스트할 회원이 없습니다.' };
    var r = saveIndividual('가정방문', {
      회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 일시: _todayYmd_(),
      장소: '대결검증', 방문목적: '대결검증', 방문내용: '자동 생성 — 확인 후 삭제', 향후계획: '삭제 예정'
    }, true);
    made.push(r.일지ID);
    var ref = _indRef_('가정방문', r.일지ID);
    var j = _readApproval_(ref);
    out.결재선 = j.line.map(function (l) {
      return l.name + '/' + (l.직급코드 || '-') + (l.원결재자명 ? ' [원결재자: ' + l.원결재자명 + ']' : '');
    }).join(' → ');
    var 팀장단계 = j.line.filter(function (l) { return String(l.직급코드).indexOf('팀장') !== -1; })[0];
    out.팀장단계_대결자ID = 팀장단계 ? String(팀장단계.empId) : '(없음)';
    out.기대_대결자ID = String(대결자ID);
    out.통과 = !!(팀장단계 && String(팀장단계.empId) === String(대결자ID) && String(팀장단계.원결재자ID) === String(팀장.직원ID));
    out.판정 = out.통과 ? '✅ 통과 — 팀장 결재가 대결자에게 감' : '❌ 실패';
    console.log(JSON.stringify(out, null, 2));
    return out;
  } catch (err) {
    return { _err: err.toString() };
  } finally {
    try { made.forEach(function (id) { _deleteRowByKey_(_indSheet_('가정방문'), '일지ID', id); }); } catch (e) {}
    try { if (degId) { _requireSuperAdmin_(); _deleteRowByKey_(_delegateSheet_(), '위임ID', degId); } } catch (e) { safe_(function () { endDelegation(degId); }); }
    _SLACK_MUTE_ = false;
  }
}

function _결재_풀검증_(작성자ID, 회원ID) {
  var log = [], results = {};
  _SLACK_MUTE_ = true;
  var sh, ids = [], tempMem = false, mem = null;
  try {
    var emps = _getEmployees_();
    var leads = safe_(getTeamLeads_) || {};

    var author = 작성자ID ? _getEmployeeById_(작성자ID) : null;
    if (!author) {
      var cand = emps.filter(function (e) {
        return e.팀 && leads[e.팀] && String(leads[e.팀].직원ID) !== String(e.직원ID);
      });
      cand.sort(function (a, b) { return (a.위계순위 || 0) - (b.위계순위 || 0); });
      author = cand[0];
    }
    if (!author) return { _err: '작성자 후보를 찾지 못했습니다. 팀장이 지정된 팀에 팀원이 1명 이상 있어야 합니다. (설정에서 직급코드 먼저 지정)' };
    log.push('작성자: ' + author.이름 + ' (' + author.팀 + ' / ' + (author.직급코드 || '코드없음') + ')');

    mem = 회원ID ? getMember(회원ID) : (getMembers({ 이용상태: '등록' })[0] || null);
    if (!mem) { var rr = registerMember({ 이름: '__결재검증용', 이용구분: '정원회원' }, { 필수검사생략: true }); mem = rr.member; tempMem = true; }
    log.push('회원: ' + mem.이름 + ' (' + mem.회원ID + ')' + (tempMem ? ' [임시생성]' : ''));

    sh = _indSheet_('가정방문');
    function mk(note) {
      var r = saveIndividual('가정방문', {
        회원ID: mem.회원ID, 작성자직원ID: author.직원ID, 일시: _todayYmd_(), 방문내용: note
      }, true);
      ids.push(r.일지ID);
      var ref = _indRef_('가정방문', r.일지ID);
      approvalSubmit_(ref, author.직원ID, '원장');  // 4단계까지 강제 조립
      return ref;
    }

    // ── A. 전원 승인 ─────────────────────────────────────────────
    var refA = mk('결재검증 A(승인)');
    var jA = _readApproval_(refA);
    log.push('A 결재선: ' + jA.line.map(function (l) { return l.name + '/' + (l.직급코드 || '-') + '[' + l.act + ']'; }).join(' → '));
    for (var i = 1; i < jA.line.length; i++) {
      var s = jA.line[i];
      var rz = approvalAct_(refA, s.empId, '승인', '자동승인' + i);
      log.push('  ' + i + '. ' + s.name + ' 승인 → state=' + rz.state + ' / ' + rz.status);
    }
    var jAf = _readApproval_(refA);
    results.A_전원승인 = {
      최종state: jAf.state, 결재상태: String(_refStatus_(refA)),
      단계수: jA.line.length, 통과: (jAf.state === '완료')
    };

    // ── B. 1단계에서 반려 ───────────────────────────────────────
    var refB = mk('결재검증 B(반려)');
    var jB = _readApproval_(refB);
    approvalAct_(refB, jB.line[1].empId, '반려', '자동반려');
    var jBf = _readApproval_(refB);
    results.B_반려 = { 최종state: jBf.state, 결재상태: String(_refStatus_(refB)), 통과: (jBf.state === '반려') };
    log.push('B ' + jB.line[1].name + ' 반려 → state=' + jBf.state);

    // ── C. 순서 위반 차단 (마지막 결재자가 1단계에 승인 시도) ───
    var refC = mk('결재검증 C(순서위반)');
    var jC = _readApproval_(refC);
    var cErr = '';
    if (jC.line.length > 2) {
      var last = jC.line[jC.line.length - 1];
      try { approvalAct_(refC, last.empId, '승인', ''); } catch (e) { cErr = e.toString(); }
      results.C_순서위반차단 = { 에러: cErr || '(차단 실패 ⚠)', 통과: !!cErr };
      log.push('C ' + last.name + '(마지막)이 1단계 승인 시도 → ' + (cErr || '차단 안 됨 ⚠'));
    } else {
      results.C_순서위반차단 = { 건너뜀: '결재 2단계 이하 — 테스트 불가', 통과: true };
    }

    // ── D. 작성자가 자기 문서 승인 시도 (차단돼야) ─────────────
    var refD = mk('결재검증 D(자가승인)');
    var dErr = '';
    try { approvalAct_(refD, author.직원ID, '승인', ''); } catch (e) { dErr = e.toString(); }
    results.D_자가승인차단 = { 에러: dErr || '(차단 실패 ⚠)', 통과: !!dErr };
    log.push('D 작성자 본인 승인 시도 → ' + (dErr || '차단 안 됨 ⚠'));

    var allPass = Object.keys(results).every(function (k) { return results[k].통과; });
    return { 판정: allPass ? '✅ 전부 통과' : '❌ 실패 항목 있음', 결과: results, 로그: log };
  } catch (err) {
    return { _err: err.toString(), 로그: log };
  } finally {
    try { if (sh) ids.forEach(function (id) { _deleteRowByKey_(sh, '일지ID', id); }); } catch (e) {}
    try { if (tempMem && mem) _deleteRowByKey_(_memberSheet_(), '회원ID', mem.회원ID); } catch (e) {}
    _SLACK_MUTE_ = false;
    log.push('정리: 테스트 행 ' + ids.length + '건 삭제' + (tempMem ? ' + 임시회원 삭제' : ''));
  }
}
