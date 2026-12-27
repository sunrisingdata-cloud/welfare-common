// ============================================================================
// 일지 PDF 양식 '내용이 채워진' 견본 — ISP 말고 나머지 일지 전부 (2026-11-03)
//   ISP 5종은 94_isp_sample.js 의 양식_ISP견본PDF만들기 가 이미 한다. 여기는 같은 방식으로 개별지원·소그룹·회의록을 만든다.
//   · 실제와 같은 만들기 경로(renderPdf_)로 가상 내용을 채워 PDF 를 만든다. 회원·직원·참석자는 전부 가상 — 실제 일지·회원 정보는 읽지도 쓰지도 않는다.
//   · 분량 두 가지: '보통'(칸마다 3줄) · '많이 쓴 경우'(칸마다 7줄) — 쪽이 어디서 넘어가는지 비교.
//   · 결과 폴더: PDF 루트 아래 '양식 검토용' > '견본 yyyy-MM-dd HH:mm 종류'. 최고관리자만. 시간이 모자라면(4분 30초) 만든 데까지만 하고 안내 — 다시 실행하면 처음부터.
//   · 편집기 함수: 양식_개별견본PDF만들기 / 양식_소그룹견본PDF만들기 / 양식_회의록견본PDF만들기 / 양식_전체견본PDF만들기(셋을 차례로 — 시간이 모자랄 수 있어 따로 실행 권장)
// ============================================================================
function _견본폴더_(이름) {
  return _subFolder_(_subFolder_(_pdfRootFolder_(), '양식 검토용'), '견본 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') + ' ' + 이름);
}
// 만든 PDF 를 검토 폴더로 옮기고, 비게 된 임시 폴더(예: '견본 회원()')는 휴지통으로 — 로그 줄을 돌려준다.
function _견본옮기기_(r, 파일이름, folder) {
  var f = DriveApp.getFileById(r.fileId), parents = f.getParents(), parent = parents.hasNext() ? parents.next() : null;
  f.setName(파일이름 + '.pdf'); f.moveTo(folder);
  try { if (parent && !parent.getFiles().hasNext() && !parent.getFolders().hasNext()) parent.setTrashed(true); } catch (e) {}
  return f.getUrl();
}
function _견본개별행_(code, n) {
  var T = IND_TYPES[code], row = { 일지ID: '', 회원ID: '', 회원명: '견본 회원', 작성자명: '견본 직원', 라벨: '견본 회원_' + code + '_20261020' };
  (T.fields || []).forEach(function (f, idx) {
    var k = f.k, t = f.t, opts = f.opts || [];
    if (['member', 'section', 'file', 'wjgoals', 'worksite'].indexOf(t) >= 0) return;
    if (t === 'date') row[k] = '2026-10-20';
    else if (t === 'textarea') row[k] = _견본글_(n, idx);
    else if (t === 'select' || t === 'radio') row[k] = opts[0] || '';
    else if (t === 'rate5') row[k] = String(3 + (idx % 3));
    else if (t === 'time') row[k] = idx % 2 ? '11:00' : '10:00';
    else if (t === 'text') row[k] = /목적/.test(k) ? '견본 방문 목적' : '견본 입력 내용';
  });
  if (code === '취업장방문') {
    row['취업장명'] = '견본 취업장'; row['방문일'] = '2026-10-20'; row['방문시작시간'] = '10:00'; row['방문종료시간'] = '11:00';
    row['방문구분'] = '정기방문'; row['면담대상'] = '고용주'; row['약물복용변화'] = n > 3 ? _견본글_(2, 1) : '';
    row['취업목표기록JSON'] = JSON.stringify([{ 목표: '주 5일 출근하기', 계획: _견본글_(2, 2), 지원필요: '출근 길 동행 안내' }, { 목표: '근무 중 휴식 시간 지키기', 계획: _견본글_(1, 4), 지원필요: '' }]);
    row['[직원] 취업지원내용'] = _견본글_(n, 1); row['[고용주] 면담 및 지원내용'] = _견본글_(n, 3);
  }
  return row;
}
function _견본결재2_() {          // 개별·소그룹·회의록 결재선(담당 → 팀장 → 원장) — 가상 이름
  return _견본결재_();
}
function 양식_개별견본PDF만들기() {
  _requireSuperAdmin_();
  var t0 = Date.now(), out = ['■ 개별지원 일지 견본 PDF(가상 내용)'], folder = _견본폴더_('개별지원');
  [['보통', 3], ['많이 쓴 경우', 7]].forEach(function (v) {
    ['가정방문', '가족지원', '위기개입', '종결사후관리', '주치의연락', '취업장방문'].forEach(function (code) {
      if (Date.now() - t0 > 270000) { out.push('  … 시간이 모자라 ' + v[0] + ' ' + code + ' 부터는 만들지 못했습니다.'); return; }
      try {
        var r = renderPdf_(code, _견본개별행_(code, v[1]), { 회원명: '__견본', 회원ID: '', 일지ID: (v[0] === '보통' ? 'a' : 'b'), approval: _견본결재2_() });
        if (r.skipped) { out.push('  ✗ ' + code + ' ' + v[0] + ' — ' + r.reason); return; }
        out.push('  ✓ ' + code + ' ' + v[0] + ' — ' + _견본옮기기_(r, code + ' 견본(' + v[0] + ')', folder));
      } catch (e) { out.push('  ✗ ' + code + ' ' + v[0] + ' — ' + e.message); }
    });
  });
  out.push('\n폴더: ' + folder.getUrl() + '\n※ 회원·직원은 모두 가상이고, 실제 일지는 읽지도 쓰지도 않았습니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
// 소그룹 — 양식 종류(활동·건강·행사·교육) 하나씩 + 자조모임(PGM01). 프로그램은 대표 코드 하나씩(없으면 가상 이름).
var _견본소그룹_ = [['PGM02', '활동'], ['PGM10', '건강'], ['PGM08', '행사'], ['PGM04', '교육'], ['PGM01', '자조모임']];
function 양식_소그룹견본PDF만들기() {
  _requireSuperAdmin_();
  var t0 = Date.now(), out = ['■ 소그룹 일지 견본 PDF(가상 내용)'], folder = _견본폴더_('소그룹');
  [['보통', 3, 3], ['많이 쓴 경우', 7, 8]].forEach(function (v) {
    _견본소그룹_.forEach(function (p) {
      var nm = p[1] + ' ' + p[0];
      if (Date.now() - t0 > 270000) { out.push('  … 시간이 모자라 ' + v[0] + ' ' + nm + ' 부터는 만들지 못했습니다.'); return; }
      try {
        var prog = safe_(function () { return getProgram(p[0]); }), pname = (prog && !prog._error && prog['프로그램명']) || ('견본 ' + p[1] + ' 프로그램');
        var row = { 프로그램코드: p[0], 프로그램명: pname, 제목: '견본 행사 제목', 일시: '2026-10-20', 작성자명: '견본 직원', 장소: '견본 장소(2층 프로그램실)',
          참석자요약: '견본 회원1, 견본 회원2, 견본 회원3', 세부내용: _견본글_(v[1], 0), 주제: '견본 주제 — 규칙적인 참여 이어가기', 평가: _견본글_(v[1], 2), 향후계획: _견본글_(v[1], 4),
          목표: _견본글_(2, 1), 안건: _견본글_(2, 2), 논의내용: _견본글_(v[1], 3), 결정사항: _견본글_(2, 5), 사진URL: '', 라벨: pname + '_20261020', 세션ID: (v[0] === '보통' ? 'a' : 'b') + p[0] };
        var parts = []; for (var i = 1; i <= v[2]; i++) parts.push({ 회원명: '견본 회원' + i, 개인소감: i % 3 === 0 ? '' : '견본 소감 ' + i + ' — 모임에서 즐거웠고 다음에도 참여하고 싶음' });
        var r = renderPdf_('소그룹세션', row, { 프로그램코드: p[0], 프로그램명: pname, 일지ID: row.세션ID, participants: parts, emptyOpinionText: '참여소감 기록하지 않음.', approval: _견본결재2_() });
        if (r.skipped) { out.push('  ✗ ' + nm + ' ' + v[0] + ' — ' + r.reason); return; }
        out.push('  ✓ ' + nm + ' ' + v[0] + ' — ' + _견본옮기기_(r, '소그룹 ' + nm + ' 견본(' + v[0] + ')', folder));
      } catch (e) { out.push('  ✗ ' + nm + ' ' + v[0] + ' — ' + e.message); }
    });
  });
  out.push('\n폴더: ' + folder.getUrl() + '\n※ 참석자·직원은 모두 가상이고, 실제 일지는 읽지도 쓰지도 않았습니다. 프로그램별 양식(활동·건강·행사·교육)은 양식_프로그램양식생성 으로 만든 문서가 있어야 합니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
function 양식_회의록견본PDF만들기() {
  _requireSuperAdmin_();
  var t0 = Date.now(), out = ['■ 회의록 견본 PDF(가상 내용)'], folder = _견본폴더_('회의록');
  var files = JSON.stringify([{ name: '견본_업무계획.pdf', url: '' }, { name: '견본_회의자료_긴 파일 이름 예시 2026년 11월 부서 업무계획 및 프로그램 운영 점검.xlsx', url: '' }]);
  [['보통', 3], ['많이 쓴 경우', 7]].forEach(function (v) {
    ['전체회의록', '기타회의록'].forEach(function (code) {
      if (Date.now() - t0 > 270000) { out.push('  … 시간이 모자라 ' + v[0] + ' ' + code + ' 부터는 만들지 못했습니다.'); return; }
      try {
        var row = { 라벨: '견본 ' + code + '_20261020', 일시: '2026-10-20', 작성자명: '견본 직원', 장소: '견본 회의실', 참석자요약: '견본 직원1, 견본 직원2, 견본 직원3, 견본 직원4, 견본 직원5, 견본 직원6, 견본 직원7, 견본 직원8' };
        if (code === '전체회의록') { row['업무보고및계획URL'] = files; row['공지사항'] = _견본글_(v[1], 0); row['협조사항'] = _견본글_(v[1], 2); row['건의및논의사항'] = _견본글_(v[1], 4); row['첨부파일URL'] = files; row['기타'] = _견본글_(2, 6); }
        else { row['회의명'] = '견본 부서회의'; row['주제'] = '견본 주제 — 11월 프로그램 운영 점검'; row['토론내용'] = _견본글_(v[1], 1); row['향후계획'] = _견본글_(v[1], 3); row['회의자료URL'] = files; row['결재상한'] = _srCapName_('최상'); }
        var r = renderPdf_(code, row, { 일지ID: (v[0] === '보통' ? 'a' : 'b'), approval: _견본결재2_() });
        if (r.skipped) { out.push('  ✗ ' + code + ' ' + v[0] + ' — ' + r.reason); return; }
        out.push('  ✓ ' + code + ' ' + v[0] + ' — ' + _견본옮기기_(r, code + ' 견본(' + v[0] + ')', folder));
      } catch (e) { out.push('  ✗ ' + code + ' ' + v[0] + ' — ' + e.message); }
    });
  });
  out.push('\n폴더: ' + folder.getUrl() + '\n※ 참석자·직원은 모두 가상이고, 실제 회의록은 읽지도 쓰지도 않았습니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
// ISP 5종은 양식_ISP견본PDF만들기(94_isp_sample.js). 이 함수는 셋을 이어서 부른다 — 합쳐서 6분을 넘기기 쉬우니 시간이 모자라면 따로 실행.
function 양식_전체견본PDF만들기() {
  _requireSuperAdmin_();
  var parts = [양식_개별견본PDF만들기(), 양식_소그룹견본PDF만들기(), 양식_회의록견본PDF만들기()];
  var text = parts.join('\n\n'); Logger.log(text); return text;
}

// ============================================================================
// 미리보기 — 운영 중인 양식 문서(일지정의 DocID)는 건드리지 않고, '지금 올라간 코드'로 양식을 임시로 만들어 견본 PDF 를 만든다 (2026-11-03)
//   배포도 필요 없다(편집기는 최신 저장 코드로 돈다). 임시 양식 문서는 끝나면 휴지통으로 보낸다. 양식을 고칠 때마다 이 함수만 다시 실행해 PDF 를 받아 본다.
//   양식_미리보기_ISP() — ISP 6종(초기면담·재사정·월별기록 V1·V2·중간평가·연말평가) / 양식_미리보기_개별() — 가정방문·가족지원·위기개입·종결사후관리·주치의연락·취업장방문
//   소그룹·회의록 양식은 바뀐 게 없어 운영 양식 그대로 보면 된다(양식_소그룹견본PDF만들기·양식_회의록견본PDF만들기).
// ============================================================================
function _미리보기양식_(code, ver) {          // 임시 양식 문서 id (운영 양식은 건드리지 않는다)
  if (code === '재사정') return _dxUploadDoc_(_reassessDocXml_(), '[미리보기 임시] 재사정').docId;
  if (code === '초기면담') return _dxUploadDoc_(_interviewDocXml_(), '[미리보기 임시] 초기면담').docId;
  if (code === '월별기록') return _dxUploadDoc_(_ispDoc2Xml_(ver === 'v2' ? '월별기록V2' : '월별기록'), '[미리보기 임시] 월별기록 ' + ver).docId;
  if (code === '중간평가' || code === '연말평가') return _dxUploadDoc_(_ispDoc2Xml_(code), '[미리보기 임시] ' + code).docId;
  if (code === '취업장방문') return _dxUploadDoc_(_workVisitDocxXml_(), '[미리보기 임시] 취업장방문').docId;
  return _makeFormDocx_(code, _FORM_SPEC2_[code]).docId;
}
function _미리보기실행_(제목, 폴더이름, 항목, 만들기) {          // 항목: [[code, ver], …] — 만들기(code, ver, n, 분량이름) → renderPdf_ 결과
  _requireSuperAdmin_();
  var t0 = Date.now(), out = ['■ ' + 제목 + ' 미리보기(가상 내용 · 운영 양식은 그대로)'], folder = _견본폴더_(폴더이름), temp = [];
  try {
    항목.forEach(function (cv) {
      var code = cv[0], ver = cv[1] || '', nm = code + (ver ? ' ' + ver.toUpperCase() : ''), tid = '';
      try { tid = _미리보기양식_(code, ver); temp.push(tid); } catch (e) { out.push('  ✗ ' + nm + ' — 양식 만들기 실패: ' + e.message); return; }
      [['보통', 3], ['많이 쓴 경우', 7]].forEach(function (v) {
        if (Date.now() - t0 > 270000) { out.push('  … 시간이 모자라 ' + nm + ' ' + v[0] + ' 는 만들지 못했습니다. 다시 실행하면 처음부터 만듭니다.'); return; }
        try {
          var r = 만들기(code, ver, v[1], v[0], tid);
          if (r.skipped) { out.push('  ✗ ' + nm + ' ' + v[0] + ' — ' + r.reason); return; }
          out.push('  ✓ ' + nm + ' ' + v[0] + ' — ' + _견본옮기기_(r, nm + ' 견본(' + v[0] + ')', folder));
        } catch (e) { out.push('  ✗ ' + nm + ' ' + v[0] + ' — ' + e.message); }
      });
    });
  } finally { temp.forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }); }
  out.push('\n폴더: ' + folder.getUrl() + '\n※ 회원·직원은 모두 가상이고, 운영 양식·실제 일지는 건드리지 않았습니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
function 양식_미리보기_ISP() {
  return _미리보기실행_('ISP', 'ISP 미리보기', [['초기면담'], ['재사정'], ['월별기록', 'v1'], ['월별기록', 'v2'], ['중간평가'], ['연말평가']], function (code, ver, n, 분량, tid) {
    return renderPdf_(code, _견본행_(code, n, ver), { 회원명: '__견본', 회원ID: '', 일지ID: (분량 === '보통' ? 'a' : 'b') + ver, approval: _견본결재_(), templateId: tid });
  });
}
function 양식_미리보기_개별() {
  return _미리보기실행_('개별지원', '개별지원 미리보기', [['가정방문'], ['가족지원'], ['위기개입'], ['종결사후관리'], ['취업장방문']], function (code, ver, n, 분량, tid) {
    return renderPdf_(code, _견본개별행_(code, n), { 회원명: '__견본', 회원ID: '', 일지ID: (분량 === '보통' ? 'a' : 'b'), approval: _견본결재2_(), templateId: tid });
  });
}
