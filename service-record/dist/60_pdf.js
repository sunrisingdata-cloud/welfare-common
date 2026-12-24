// ============================================================================
// PDF 엔진 (§2.3) — 결재완료 시 구글 Docs 양식 치환 → PDF
//   · 양식 DocID 는 일지정의.PDF양식DocID (없으면 건너뜀)
//   · 폴더: 개별 = 회원명(회원ID)/ , 소그룹 = 프로그램명(코드)/  (없으면 자동 생성)
//   · 파일명 끝에 일지ID 꼬리로 중복 방지
//   · 치환 토큰: {{컬럼제목}}  + 소그룹은 {{참여기록}} (회원:소감 조립)
//   P1 에서는 골격만. 실제 양식이 준비되면 토큰만 맞추면 동작.
// ============================================================================

var PDF_ROOT_FOLDER_NAME = '서비스기록_PDF';

function _pdfRootFolder_() {
  var it = DriveApp.getFoldersByName(PDF_ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PDF_ROOT_FOLDER_NAME);
}
function _subFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

// journalKind def + 행 데이터로 PDF 생성. rowObj = {컬럼제목: 값}. participants = [{회원명, 개인소감}]
function renderPdf_(journalCode, rowObj, opts) {
  opts = opts || {};
  if (journalCode === '주치의연락') return _dlRenderPdf_(rowObj, opts);          // 2026-11-19 편지 양식 — 문서 XML 을 편지마다 조립(94_doctor_letter_form.js)
  var def = getJournalDef(journalCode);
  var pf = (journalCode === '소그룹세션') ? _pfFormFor_(String(opts.프로그램코드 || rowObj['프로그램코드'] || '')) : null;          // 프로그램별 양식(62_pdf_programs.js) — 없으면 예전 공용 양식
  var pfDoc = pf ? _pfDocId_(pf.종류) : '', useForm = !!pfDoc;
  var templateId = useForm ? pfDoc : (def && def['PDF양식DocID']);
  // 월별기록은 2026년 11월 기록부터 V2 양식(2026-11-02) — 양식_월별기록V2생성()(94_isp_forms2.js)이 만든 문서. 아직 없으면 V1 양식으로.
  var mrV2 = journalCode === '월별기록' && _mrVer_(rowObj) === 'v2';
  if (mrV2) { var v2Doc = PropertiesService.getScriptProperties().getProperty('PDF_월별기록V2_DocID'); if (v2Doc) templateId = v2Doc; else mrV2 = false; }
  // 중간평가는 2027년 평가부터 새 양식(2026-12-03) — 양식_중간평가V2생성()(94_isp_forms2.js)이 만든 문서. 2026년 이전 평가나 새 양식이 아직 없으면 예전 양식(일지정의 PDF양식DocID)으로.
  if (journalCode === '중간평가' && _meVer_(rowObj) === 'v2') { var meDoc = PropertiesService.getScriptProperties().getProperty('PDF_중간평가V2_DocID'); if (meDoc) templateId = meDoc; }
  // 취업장방문 월 일지(2026-11-16)는 방문이 여러 건이라 월 일지 전용 양식(94_workvisit_month_form.js)을 쓴다. 양식을 아직 안 만들었으면 PDF 를 건너뛴다(방문 1건 양식으로 그리면 마지막 방문만 찍힌다).
  var wvMonth = journalCode === '취업장방문' && String(rowObj['월일지'] || '').toUpperCase() === 'Y', wvVisits = 0;
  if (wvMonth) { templateId = PropertiesService.getScriptProperties().getProperty('PDF_취업장방문월_DocID') || ''; if (!templateId) return { skipped: true, reason: '월 일지 PDF 양식 없음 — 편집기에서 양식_생성_취업장방문월() 실행' }; }
  if (opts.templateId) { templateId = opts.templateId; if (journalCode === '월별기록') mrV2 = _mrVer_(rowObj) === 'v2'; }          // 견본 미리보기(94_forms_sample.js): 운영 양식 대신 임시로 만든 양식을 쓴다
  if (!def || !templateId) return { skipped: true, reason: 'PDF양식DocID 없음' };

  var 유형 = String(def['유형'] || '개별');
  var root = _pdfRootFolder_();
  var folderName, fileBase, tail;
  if (유형 === '그룹') {
    folderName = (opts.프로그램명 || rowObj['프로그램'] || '기타') + '(' + (opts.프로그램코드 || '') + ')';
    fileBase = (rowObj['일지ID/라벨'] || rowObj['라벨'] || journalCode);
    tail = opts.일지ID || rowObj['세션ID'] || '';
  } else {
    folderName = (opts.회원명 || rowObj['회원명'] || '미상') + '(' + (opts.회원ID || rowObj['회원ID'] || '') + ')';
    fileBase = (rowObj['라벨'] || rowObj['일지ID/라벨'] || journalCode);
    tail = opts.일지ID || rowObj['일지ID'] || '';
  }
  var folder = _subFolder_(root, folderName);

  var copy = DriveApp.getFileById(templateId).makeCopy(fileBase + (tail ? '_' + tail : ''), folder);
  var doc = DocumentApp.openById(copy.getId());
  var body = doc.getBody();

  if (journalCode === '재사정' && !String(rowObj['나'] == null ? '' : rowObj['나']).trim() && rowObj['회원ID']) {          // '나' 칸이 비어 있으면(이전한 문서 등) 입력 화면처럼 회원 정보로 채운다
    var m0 = safe_(function () { return getMember(rowObj['회원ID']); });
    if (m0 && !m0._error) { var ag = safe_(function () { return typeof _ageFrom_ === 'function' ? _ageFrom_(m0.생년월일) : ''; }); rowObj['나'] = '- 이름 : ' + (m0.이름 || '') + '\n- 성별 : ' + (m0.성별 || '') + '\n- 나이 : ' + (ag ? ag + '세' : '') + '\n- 성격 및 특성 : '; }
  }
  if (['가정방문', '가족지원', '위기개입', '종결사후관리', '주치의연락'].indexOf(journalCode) >= 0) _prepareIndividualPdfValues_(rowObj);          // 날짜를 소그룹·회의록처럼 요일 포함으로
  if (journalCode === '전체회의록' || journalCode === '기타회의록') _prepareMeetingPdfValues_(rowObj, journalCode);          // 일시(요일 포함)·첨부 파일 이름 목록
  if (journalCode === '기타회의록') body.replaceText('\\{\\{회의명\\}\\} 회의록', _pdfVal_(rowObj['회의제목']));          // 이미 만들어 둔 양식(제목 '{{회의명}} 회의록')도 같은 규칙으로

  if (useForm) _pfPrepare_(rowObj, opts, pf);          // 일시(요일)·양식 제목·참석인원

  if (journalCode === '초기면담') {          // 2026-11-04: 전구기는 세 칸(시작 시기·촉발 사건·일상 변화)을 한 글로, 총 입원 횟수는 '회', 자살사고·계획은 둘로 나뉘기 전 기록도 나오게
    var _pro = []; [['전구기시작시기', '시작 시기'], ['전구기촉발사건', '촉발 스트레스 사건'], ['전구기일상변화', '일상생활의 변화']].forEach(function (x) { var t = String(rowObj[x[0]] == null ? '' : rowObj[x[0]]).trim(); if (t) _pro.push(x[1] + ': ' + t); });
    var _pro0 = String(rowObj['전구기'] == null ? '' : rowObj['전구기']).trim(); if (_pro0) _pro.push(_pro0);
    rowObj['전구기'] = _pro.join('\n');
    if (/^\d+$/.test(String(rowObj['총입원횟수'] == null ? '' : rowObj['총입원횟수']).trim())) rowObj['총입원횟수'] = String(rowObj['총입원횟수']).trim() + '회';
    if (!String(rowObj['자살사고'] || '').trim() && !String(rowObj['자살계획'] || '').trim() && (String(rowObj['자살사고및계획'] || '').trim() || String(rowObj['자살사고및계획내용'] || '').trim())) {
      rowObj['자살사고'] = rowObj['자살사고및계획']; rowObj['자살사고내용'] = (rowObj['자살사고및계획내용'] ? '(자살사고 및 계획) ' + rowObj['자살사고및계획내용'] : '');
    }
  }
  if (journalCode === '초기면담') {          // 2026-11-02 정리: 주택형태는 쓰지 않고 주거 형태만, 예전 한 칸 정신과적 가족력은 대상 칸에
    if (!String(rowObj['주거형태'] || '').trim() && String(rowObj['주택형태'] || '').trim()) rowObj['주거형태'] = rowObj['주택형태'];
    if (String(rowObj['정신과적가족력'] || '').trim() && !String(rowObj['정신과적가족력대상'] || '').trim() && !String(rowObj['정신과적가족력진단'] || '').trim()) rowObj['정신과적가족력대상'] = '(예전 기록) ' + String(rowObj['정신과적가족력']).trim();
  }
  if (wvMonth) wvVisits = _prepareWorkVisitMonthPdf_(rowObj);          // 월 일지: 방문N_*·점수N_*·대비_*·계약기간 토큰 값
  var 스킵 = { '__견본목표': 1, '결재JSON': 1, 'PDF_URL': 1, '취업목표기록JSON': 1, '회원서명': 1, '직원서명': 1, '서명내용해시': 1 };  // 서명은 아래에서 그림으로 넣는다(글자로 치환하면 base64 가 문서에 찍힘)
  Object.keys(rowObj).forEach(function (k) {
    if (스킵[k]) return;
    body.replaceText('\\{\\{' + _escRe_(k) + '\\}\\}', _pdfVal_(rowObj[k]));
  });
  if (journalCode === '소그룹세션' && rowObj['세부내용'] != null) body.replaceText('\\{\\{활동내용\\}\\}', _pdfVal_(rowObj['세부내용']));   // 옛 양식은 항목 이름이 '활동내용'
  if (journalCode === '소그룹세션' && !useForm) {          // 제목은 '소그룹 세션 일지'가 아니라 프로그램 이름으로("취업회원자조모임 일지")
    var progTitle = String(opts.프로그램명 || rowObj['프로그램명'] || '').trim();
    if (progTitle) body.replaceText('소그룹 세션 일지', progTitle + ' 일지');
  }
  if (useForm && pf.종류 === '회의') {          // 직원회의: 결재 없이 완료된(작성자만 있는) 문서는 빈 결재란을 뺀다
    var apprM = opts.approval || null; if (!apprM) { try { apprM = rowObj['결재JSON'] ? JSON.parse(rowObj['결재JSON']) : null; } catch (e) {} }
    if (!((apprM && apprM.line) || []).some(function (l) { return l.step !== 0; })) _removeApprovalBox_(body);
  }
  if (useForm) _pfFillOpinions_(body, opts.participants, opts.emptyOpinionText);          // 프로그램별 양식: '참석자 소감' 행
  else if (opts.participants) {          // 빈 배열이어도 토큰은 지운다(그대로 두면 {{참여기록}} 글자가 PDF 에 남는다)
    var partText = (opts.participants || []).map(function (p) {
      return '· ' + (p.회원명 || p.회원ID) + (p.개인소감 ? ': ' + p.개인소감 : '');
    }).join('\n');
    // 소그룹은 참여 기록을 표 맨 아래 행('참여 기록')으로 넣는다 — 표 밖 맨 아래에 따로 붙어 있으면 쪽 끝에서 어색하게 끊긴다. 표를 못 찾으면 예전처럼 토큰 자리에 넣는다.
    if (!(journalCode === '소그룹세션' && partText && _addParticipantsRow_(body, opts.participants, ''))) body.replaceText('\\{\\{참여기록\\}\\}', partText);
  }

  // 결재란 토큰: {{결재담당}} {{결재팀장}} {{결재국장}} {{결재원장}}
  //   담당 = 작성자(line[0]), 나머지는 직급코드로 매칭. 승인 완료 시 이름, 아니면 상태.
  var appr = opts.approval || null;
  if (!appr) { try { appr = rowObj['결재JSON'] ? JSON.parse(rowObj['결재JSON']) : null; } catch (e) {} }
  // 승인(작성)한 사람은 등록해 둔 서명 이미지가 칸에 들어가고(아래에 이름), 서명이 없으면 이름 글자, 승인 전·반려는 상태 글자.
  _fitApprovalCols_(body, appr);             // 결재란 칸 수를 결재선에 맞춘다
  _padApprovalBox_(body);                    // 결재란 왼쪽·오른쪽 테두리가 칸 경계에 잘려 가늘게 보이지 않게 1pt 여백을 준다
  _renameApprovalHeads_(body, appr);         // 직급 방식 — 결재란 칸 제목을 결재자의 직급 이름으로
  var 결재cells = _approvalCells_(appr, rowObj);
  Object.keys(결재cells).forEach(function (k) {
    var cell = 결재cells[k];
    if (cell.sig && _fillApprovalSig_(body, k, cell)) return;
    body.replaceText('\\{\\{결재' + k + '\\}\\}', cell.text);
  });
  body.replaceText('\\{\\{결재(담당|팀장|국장|원장|[0-9]+)\\}\\}', '');          // 결재선에 없는 칸의 토큰은 비운다

  // 회원 기본정보 토큰 (개별형·ISP) — {{회원_성별}} {{회원_생년월일}} {{회원_주소}} {{회원_연락처}} {{회원_나이}}
  if (rowObj['회원ID']) {
    var mm = safe_(function () { return getMember(rowObj['회원ID']); });
    if (mm && !mm._error) {
      body.replaceText('\\{\\{회원_성별\\}\\}', mm.성별 || '');
      body.replaceText('\\{\\{회원_생년월일\\}\\}', mm.생년월일 || '');
      body.replaceText('\\{\\{회원_주소\\}\\}', mm.주소 || '');
      body.replaceText('\\{\\{회원_연락처\\}\\}', mm.연락처 || '');
      body.replaceText('\\{\\{회원_나이\\}\\}', (typeof _ageFrom_ === 'function' ? (_ageFrom_(mm.생년월일) || '') : '') + '');
    }
  }

  // ISP 목표 표 토큰 {{목표1_c1}}..{{목표5_c4}} + 초기면담 하위표 텍스트 토큰
  if (['재사정', '중간평가', '월별기록', '연말평가'].indexOf(journalCode) !== -1) {
    var grows = safe_(function () { return _ispPdfGoals_(journalCode, rowObj); }) || [];
    for (var gi = 0; gi < 8; gi++) {          // 목표 줄 최대 8개(월별기록·연말평가 8, 중간평가 평가 5 + 신규 3)
      var gr = grows[gi] || ['', '', '', ''];
      for (var ci = 0; ci < 4; ci++) body.replaceText('\\{\\{목표' + (gi + 1) + '_c' + (ci + 1) + '\\}\\}', _pdfVal_(ci === 2 ? _plan1_(gr[ci]) : gr[ci]));
    }
  }
  if (['월별기록', '재사정', '중간평가', '연말평가'].indexOf(journalCode) !== -1) {
    // 서명란 — 직원·회원 서명 이미지 / 회원 서명 불가 사유 / 서명 일시·입회 직원
    _fillSignature_(body, '직원서명', rowObj['직원서명'], '');
    _fillSignature_(body, '회원서명', rowObj['회원서명'], rowObj['회원서명방식'] === '불가' ? '서명 불가 (' + (rowObj['서명불가사유'] || '') + ')' : '');
    var sgNote = rowObj['회원서명일시'] ? (rowObj['회원서명방식'] === '원격' ? '회원 서명(내 기록 앱 · 원격) ' + _pdfVal_(rowObj['회원서명일시']) + (rowObj['서명입회직원'] ? ' · 요청 직원 ' + rowObj['서명입회직원'] : '') : '회원 서명 ' + _pdfVal_(rowObj['회원서명일시']) + (rowObj['서명입회직원'] ? ' · 입회 직원 ' + rowObj['서명입회직원'] : '')) : '';
    body.replaceText('\\{\\{서명표기\\}\\}', sgNote);
  }
  if (journalCode === '중간평가' || journalCode === '연말평가') {
    // 목표 — 표 대신 목표가 있는 만큼만 "N. 목표 / 계획 / (평가 결과|목표 달성도)" 로 풀어쓴다
    var 결과라벨 = journalCode === '중간평가' ? '평가 결과' : '목표 달성도';
    var glist = (safe_(function () { return _ispPdfGoals_(journalCode, rowObj); }) || []).filter(function (g) { return g && (g[1] || g[2]); });
    body.replaceText('\\{\\{목표목록\\}\\}', glist.length ? glist.map(function (g, i) {
      return [(i + 1) + '. 목표: ' + _pdfVal_(g[1]), g[2] ? '   계획: ' + _pdfVal_(g[2]) : '', g[3] ? '   ' + 결과라벨 + ': ' + _pdfVal_(g[3]) : ''].filter(String).join('\n');
    }).join('\n\n') : (journalCode === '중간평가' ? '(재수립한 목표 없음)' : '(점검할 목표 없음)'));
    // 1) 10점 눈금(선택한 점수만 ●) · 도달 정도(선택한 것만 ☑)
    var sc = Number(rowObj['자기평가점수']), 눈금 = [];
    for (var n = 1; n <= 10; n++) 눈금.push((n === sc ? '●' : '○') + n);
    body.replaceText('\\{\\{자기평가눈금\\}\\}', 눈금.join('   '));
    var 도달 = String(rowObj[journalCode === '중간평가' ? '연초모습도달' : '도달정도'] || '');
    body.replaceText('\\{\\{연초모습도달체크\\}\\}', ['매우 가깝다', '어느정도 가깝다', '아직은 과정 중이다'].map(function (o) {
      return (도달 === o ? '☑ ' : '☐ ') + o;
    }).join('   '));
  }
  if (journalCode === '초기면담') {
    // Onset 시기 — "2008년 (만 18세)" (연도만 적었고 나이 계산이 안 되면 연도만, 비어 있으면 빈칸)
    var oy = String(rowObj['Onset시기'] == null ? '' : rowObj['Onset시기']).trim(), oa = rowObj['Onset연령'];
    body.replaceText('\\{\\{Onset표기\\}\\}', oy ? (/^\d{4}$/.test(oy) ? oy + '년' + ((oa !== '' && oa != null) ? ' (만 ' + oa + '세)' : '') : oy) : '');
  }
  if (journalCode === '초기면담' && rowObj['일지ID']) {
    var meds = safe_(function () { return _medsAsOf_(rowObj['회원ID'], rowObj['면담일']); }) || [];          // 면담일 시점에 복용 중이던 약만, 약 하나에 한 줄(2026-11-15)
    if (meds._error) meds = [];
    body.replaceText('\\{\\{복용약물\\}\\}', meds.length ? meds.map(function (x) {
      return [x.약물명, x.용량, x.복용법].filter(String).join(' ');
    }).join('\n') : '없음');
    var adm = safe_(function () { return _subRows_('병력이력', '초기면담ID', rowObj['일지ID']); }) || [];
    var ymKey = function (a) { var m = String(a['연도'] || '').match(/(\d{4})\D+(\d{1,2})/); return m ? Number(m[1]) * 100 + Number(m[2]) : (String(a['연도'] || '').match(/^\d{4}/) ? Number(String(a['연도']).slice(0, 4)) * 100 : 999999); };
    adm = adm.map(function (a, i) { return { a: a, i: i }; }).sort(function (x, y) { return ymKey(x.a) - ymKey(y.a) || x.i - y.i; }).map(function (x) { return x.a; });          // 시기 순으로 쌓는다
    body.replaceText('\\{\\{병력이력\\}\\}', adm.length ? adm.map(function (a, i) {
      var tag = adm.length === 1 ? '첫 입원' : i === 0 ? '첫 입원' : i === adm.length - 1 ? '마지막 입원' : '중간 입원';
      return tag + ' : ' + [a['연도'], a['입원병원'], a['입원유형'], a['입원기간']].filter(String).join(' / ');
    }).join('\n') : '');
    var fam = safe_(function () { return _subRows_('가족구성원', '초기면담ID', rowObj['일지ID']); }) || [];
    body.replaceText('\\{\\{가족구성원\\}\\}', fam.length ? fam.map(function (f) {
      return '· ' + [f['가족관계'], f['성별'], (f['나이'] ? f['나이'] + '세' : ''), f['직업'], f['동거여부'], '관계질 ' + (f['관계질'] || '-'), '지지도 ' + (f['지지도'] || '-'), f['기타정보']].filter(String).join(' / ');
    }).join('\n') : '없음');
  }

  if (journalCode === '취업장방문') {
    // 방문시간 조립
    var st = _pdfVal_(rowObj['방문시작시간']), en = _pdfVal_(rowObj['방문종료시간']);
    body.replaceText('\\{\\{방문시간\\}\\}', (st || en) ? (st + (en ? ' ~ ' + en : '')) : '');
    // 8항목 5점 척도 — 선택값 칸에만 ●
    var 척도키 = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도'];
    척도키.forEach(function (k) {
      var v = String(rowObj[k] == null ? '' : rowObj[k]).trim();
      for (var n = 1; n <= 5; n++) body.replaceText('\\{\\{척도_' + k + '_' + n + '\\}\\}', v === String(n) ? '●' : '');
    });
    // 취업 목표 표 — 새 양식은 목표 · 계획 · 지원요청사항 3열({{취업목표N_목표}} {{취업목표N_계획}} {{취업목표N_지원}}), 예전 양식은 한 칸에 이어 적는다
    var wg = [];
    var wgInh = safe_(function () { return _wvgPdfGoalsJson_(rowObj); });          // 일지에 목표가 비어 있으면 앞 일지의 목표를 채운다(95_workvisit_goals.js)
    if (wgInh) rowObj['취업목표기록JSON'] = wgInh;
    try { wg = JSON.parse(rowObj['취업목표기록JSON'] || '[]'); } catch (e) {}
    var wv3 = !!body.findText('\\{\\{취업목표1_계획\\}\\}');
    var plan1 = function (t) { return String(t == null ? '' : t).replace(/[ \t]+-(?=\s*\S)/g, '\n-'); };          // "- 가 - 나" → 줄마다 하이픈
    for (var gi = 0; gi < 5; gi++) {
      var g = wg[gi] || {};
      if (wv3) {
        body.replaceText('\\{\\{취업목표' + (gi + 1) + '_목표\\}\\}', _pdfVal_(g.목표));
        body.replaceText('\\{\\{취업목표' + (gi + 1) + '_계획\\}\\}', _pdfVal_(plan1(g.계획)));
        body.replaceText('\\{\\{취업목표' + (gi + 1) + '_지원\\}\\}', _pdfVal_(g.지원필요));
      } else {
        var 목표칸 = [g.목표, g.계획 ? '(계획) ' + g.계획 : '', g.지원필요 ? '(지원요청) ' + g.지원필요 : ''].filter(String).join('\n');
        body.replaceText('\\{\\{취업목표' + (gi + 1) + '_목표\\}\\}', _pdfVal_(목표칸));
      }
    }
  }

  // 점수 막대·감정 표·목표 표·체크 표시(2026-11-02, 60_pdf_isp.js) — 지우기 전에 그려야 값 있는 질문이 남는다
  if (['초기면담', '재사정', '중간평가', '월별기록', '연말평가'].indexOf(journalCode) !== -1) safe_(function () { _ispPdfInfographics_(body, journalCode, rowObj, mrV2); });
  if (['월별기록', '중간평가', '연말평가'].indexOf(journalCode) !== -1) safe_(function () { body.replaceText('\\{\\{[^{}]+\\}\\}', ''); });          // 값이 없어 채워지지 않은 {{토큰}} 글자가 PDF 에 그대로 남지 않게(2026-11-23 — '구분' 칸에 {{구분__체크}} 가 보였다)
  if (journalCode === '초기면담') _pruneItemPairs_(doc.getBody());          // 값이 빈 항목(병력 이하)은 제목째 지운다
  if (['중간평가', '월별기록', '연말평가'].indexOf(journalCode) !== -1) { _pruneItemPairs_(doc.getBody(), _ispItemLabels_(mrV2 ? '월별기록V2' : journalCode)); _pruneEmptyGoalRows_(doc.getBody()); }          // 답이 빈 질문·빈 목표 줄을 지운다
  if (journalCode === '재사정') _pruneEmptyGoalRows_(doc.getBody());
  if (['월별기록', '중간평가', '연말평가'].indexOf(journalCode) !== -1) _pruneEmptyCards_(doc.getBody(), _ispItemLabels_(mrV2 ? '월별기록V2' : journalCode));          // 표·글상자 양식: 값이 없는 질문 카드·빈 실천 줄 삭제
  if (journalCode === '취업장방문') _pruneEmptyWorkGoalRows_(doc.getBody());          // 실천목표 5줄 중 빈 줄은 지운다
  if (wvMonth) _pruneWorkVisitMonthRows_(doc.getBody(), wvVisits);          // 방문이 6건보다 적으면 빈 줄 삭제
  if (journalCode === '전체회의록' || journalCode === '기타회의록' || ['가정방문', '가족지원', '위기개입', '종결사후관리', '주치의연락'].indexOf(journalCode) >= 0) _pruneRowsByLabel_(doc.getBody(), (_FORM_SPEC2_[journalCode] || _FORM_SPEC_[journalCode] || {}).선택 || []);          // 첨부 파일이 없으면 그 행을 뺀다
  if (useForm) {          // 프로그램별 양식: 사진 넣기(없으면 행 제거) · 비어 있는 선택 항목 행 제거 · 평가/향후계획 점 목록
    if (_pfFindRow_(body, '사진') && !_pfFillPhotos_(body, rowObj['사진URL'])) _pfRemoveRow_(body, '사진');
    _pruneRowsByLabel_(body, (_PF_KINDS_[pf.종류] || {}).선택 || []);
    _bulletizeRows_(body, ['평가', '향후계획']);
  }
  if (journalCode === '소그룹세션' && !useForm) { _pruneEmptyRows_(doc.getBody()); _bulletizeRows_(doc.getBody(), ['평가', '향후계획']); }          // 값이 비어 있는 선택 항목(주제·평가…) 행은 PDF 에서 뺀다
  if (['월별기록', '중간평가', '연말평가'].indexOf(journalCode) !== -1) safe_(function () { var cd = mrV2 ? '월별기록V2' : journalCode; _ddPruneLonelySubs_(doc.getBody(), _ispSubLabels_(cd), _ispSecLabels_(cd)); _ddNormalize_(doc.getBody(), _ispSecLabels_(cd), _ispSubLabels_(cd), _ispItemLabels_(cd)); _ddUnifyFont_(doc.getBody()); });          // 문서형 양식: 질문이 다 지워진 소제목은 삭제, 내용이 하나도 없는 큰 제목 아래에는 '작성한 내용 없음'
  if (['월별기록', '중간평가', '연말평가'].indexOf(journalCode) === -1) safe_(function () { _pdfFinishAll_(doc.getBody()); });          // 그 밖의 모든 일지도 같은 글꼴(나눔고딕)·줄 간격(1.0배)으로(2026-11-24)
  safe_(function () { _pdfQuoteBlue_(doc.getBody()); });          // 큰따옴표 안 글은 파란색(모든 일지, 2026-11-23)
  _hangListParagraphs_(doc.getBody());          // '- ' 로 시작하는 줄은 줄이 바뀌어도 글 시작 위치에 맞춘다(내어쓰기)
  _trimTrailingBlank_(doc.getBody());          // 내용이 한 쪽을 거의 채울 때 맨 끝 빈 줄이 다음 쪽으로 밀려 빈 쪽이 생기는 것 방지(2026-11-03)
  doc.saveAndClose();

  var pdfBlob = DriveApp.getFileById(copy.getId()).getAs('application/pdf');
  var pdfFile = folder.createFile(pdfBlob).setName(copy.getName() + '.pdf');
  if (!opts.noShare) _pdfShareDomain_(pdfFile);          // (noShare = 서명용 미리보기 — 회원 앱만 읽는다, 86_remote_sign.js) 기관 계정이면 누구나 링크로 볼 수 있게 — 앱 PDF 버튼이 드라이브에서 바로 받는다(2026-11-24)
  DriveApp.getFileById(copy.getId()).setTrashed(true); // 중간 Docs 사본 정리

  return { url: pdfFile.getUrl(), fileId: pdfFile.getId() };
}
// 취업장 방문 일지의 '목표 · 계획 · 지원요청사항' 표에서 값이 빈 줄을 지운다(첫 줄은 남긴다).
function _pruneEmptyWorkGoalRows_(body) {
  try {
    body.getTables().forEach(function (tbl) {
      var h0 = tbl.getRow(0).getCell(0).getText().trim(); if (tbl.getNumRows() < 2 || (h0.indexOf('목표 · 계획') !== 0 && !(h0 === '목표' && tbl.getRow(0).getText().indexOf('지원요청사항') >= 0))) return;
      for (var r = tbl.getNumRows() - 1; r >= 2; r--) if (!tbl.getRow(r).getText().trim()) tbl.removeRow(r);
    });
  } catch (e) {}
}
// '- ' · '· ' 로 시작하는 문단은 줄이 바뀌면 하이픈이 아니라 글 시작 위치에서 이어지게 한다(내어쓰기, 2026-11-03). 점 목록(•)처럼 이미 들여쓴 문단은 그대로 둔다.
function _hangListParagraphs_(body) {
  try {
    var r = null;
    while ((r = body.findElement(DocumentApp.ElementType.PARAGRAPH, r))) {
      try {
        var p = r.getElement().asParagraph(), t = p.getText();
        var base = p.getIndentStart() || 0;
        if (!/^[-–·]\s/.test(t) || (p.getIndentFirstLine() || 0) !== base) continue;          // 이미 내어쓰기가 된 문단(점 목록 등)은 건너뜀
        var size = Number(p.editAsText().getFontSize(0)) || 10;
        p.setIndentFirstLine(base).setIndentStart(base + Math.round(size * 0.62 * 10) / 10);
      } catch (e1) {}
    }
  } catch (e) {}
}
// PDF 파일을 기관 계정 전체 '링크가 있으면 보기'로 공유한다(2026-11-24, 사용자 결정) — 앱의 PDF 버튼이 서버를 거치지 않고 드라이브에서 바로 받게.
//   링크는 앱 목록에만 있어 기관 계정이라도 앱 밖에서 찾을 수는 없다. 실패(도메인 정책 등)해도 PDF 만들기는 계속한다 — 그 파일은 앱이 예전처럼 서버로 받는다.
function _pdfShareDomain_(file) {
  if (!safe_(function () { return getFeatures().pdf드라이브받기; })) return false;          // 워크스페이스가 아닌 기관(개인 Gmail)은 '기관 계정 링크 보기'가 없다 — 공유하지 않고 서버로 받는다
  // 이미 기관 전체(또는 그 이상)에 열려 있으면 그대로 둔다 — 폴더에서 이어받은 공유(DOMAIN)는 파일 단위로 바꾸려 하면 '액세스가 거부됨' 이 나지만, 기관 계정이 열 수 있으니 앱 직접 받기에는 충분하다.
  var cur = safe_(function () { return file.getSharingAccess(); });
  if (cur === DriveApp.Access.DOMAIN || cur === DriveApp.Access.DOMAIN_WITH_LINK) return true;   // 외부 공개(ANYONE*)는 그대로 두지 않는다 — 아래에서 기관 전체로 좁힌다(2026-12-17)
  try { file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); return true; } catch (e) { return false; }
}
// 모든 일지 PDF 마무리(2026-11-24, 사용자 결정: ISP 문서형에서 정한 기준을 다른 문서에도) — 글꼴은 굴림(맑은 고딕 대체, 굵은 글씨가 흐림) 대신 나눔고딕,
//   표 칸 안 글까지 모든 문단 줄 간격 1.0배(나눔고딕 10pt = 16.3pt — 구글 문서 실측, 맑은 고딕 1.0배보다 조금 좁아 쪽 수가 늘지 않는다). 칸 여백·문단 앞뒤 간격은 양식 그대로.
function _pdfFinishAll_(body) {
  _ddUnifyFont_(body);
  try { var r = null; while ((r = body.findElement(DocumentApp.ElementType.PARAGRAPH, r))) { try { r.getElement().asParagraph().setLineSpacing(1.0); } catch (e) {} } } catch (e2) {}
}
// 큰따옴표(“…” "…") 안 글을 파란색으로 — 직원 피드백 등에 회원이 한 말을 따옴표로 적은 부분(2026-11-23, 사용자 요청, 작은따옴표는 적용하지 않음)
function _pdfQuoteBlue_(body) {
  // 문단 글자를 자바스크립트 정규식으로 직접 짚어 칠한다. (예전엔 body.findText 로 찾았는데 Docs 쪽 검색이 "A", "B" 처럼
  // 따옴표가 여러 쌍일 때 첫 여는 따옴표부터 마지막 닫는 따옴표까지를 한 덩어리로 잡아 쉼표·연결 글까지 파랗게 칠했다 — 2026-11-24)
  var re = /[“"][^”"]*[”"]/g;
  [DocumentApp.ElementType.PARAGRAPH, DocumentApp.ElementType.LIST_ITEM].forEach(function (type) {
    var r = null, n = 0;
    while ((r = body.findElement(type, r)) && n++ < 5000) {
      try {
        var t = r.getElement().editAsText(), txt = t.getText(), m;
        if (!/[“"]/.test(txt)) continue;
        re.lastIndex = 0;
        while ((m = re.exec(txt))) t.setForegroundColor(m.index, m.index + m[0].length - 1, '#2f55c4');
      } catch (e) {}
    }
  });
}
// 문서 맨 끝의 빈 문단을 정리한다 — 표 뒤에는 반드시 문단이 하나 있어야 해서 지울 수는 없으므로, 끝의 빈 문단은 하나만 남기고 그 글자 크기·간격을 아주 작게 해 빈 쪽을 만들지 않게 한다.
function _trimTrailingBlank_(body) {
  try {
    var isBlank = function (el) { return el.getType() === DocumentApp.ElementType.PARAGRAPH && !String(el.asParagraph().getText()).trim(); };
    var n = body.getNumChildren();
    while (n > 2 && isBlank(body.getChild(n - 1)) && isBlank(body.getChild(n - 2))) { body.getChild(n - 1).removeFromParent(); n = body.getNumChildren(); }
    var last = body.getChild(body.getNumChildren() - 1);
    if (last.getType() === DocumentApp.ElementType.PARAGRAPH) {
      var p = last.asParagraph();
      if (!String(p.getText()).trim()) { p.setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(1); p.editAsText().setFontSize(1); }
    }
  } catch (e) {}
}
// 개별지원 일지 PDF 값 준비 — 날짜 칸(일시·종결일·1~3차 지원일)을 "2026. 10. 20 (화)" 로(소그룹·회의록과 같은 모양).
function _prepareIndividualPdfValues_(rowObj) {
  ['일시', '종결일', '1차지원일', '2차지원일', '3차지원일'].forEach(function (k) {
    var d = rowObj[k]; if (d == null || d === '') return;
    var ymd = Object.prototype.toString.call(d) === '[object Date]' ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d).slice(0, 10);
    var m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) rowObj[k] = m[1] + '. ' + m[2] + '. ' + m[3] + ' (' + '일월화수목금토'.charAt(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()) + ')';
  });
}
// 회의록 PDF 값 준비 — 일시는 "2026. 10. 23 (금)", 업무보고 및 계획·첨부파일·회의자료는 파일 이름을 줄마다 점으로(2026-10-27, 옛 양식 샘플에 맞춤).
//   옛 앱시트에서 옮긴 회의록 중 '업무보고 및 계획'이 파일이 아닌 글자였던 건은 이전메모에 있어 그 글자를 적는다.
function _prepareMeetingPdfValues_(rowObj, code) {
  var d = rowObj['일시'], ymd = Object.prototype.toString.call(d) === '[object Date]' ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d == null ? '' : d).slice(0, 10);
  var m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) rowObj['일시'] = m[1] + '. ' + m[2] + '. ' + m[3] + ' (' + '일월화수목금토'.charAt(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()) + ')';
  function names(cell) { return parseFiles(cell).map(function (f) { return '· ' + (f.name || f.url || ''); }).join('\n'); }
  if (code === '전체회의록') {
    var rep = names(rowObj['업무보고및계획URL']);
    if (!rep) { var mm = String(rowObj['이전메모'] || '').match(/옛 업무보고 및 계획\(글자\): ([\s\S]*?)(?:\n옛 |$)/); if (mm) rep = mm[1].trim(); }
    rowObj['업무보고및계획'] = rep;
    rowObj['첨부파일'] = names(rowObj['첨부파일URL']);
  } else {
    rowObj['회의자료'] = names(rowObj['회의자료URL']);
    var nm = String(rowObj['회의명'] == null ? '' : rowObj['회의명']).trim();          // 제목: 회의명이 이미 '…회의록'이면 그대로, 없으면 '기타회의록', 아니면 '회의명 회의록'
    rowObj['회의제목'] = !nm ? '기타회의록' : (/회의록$/.test(nm) ? nm : nm + ' 회의록');
  }
}
// 라벨이 labels 에 있고 값 칸이 비어 있는 행을 지운다(결재란 표·다른 표는 건드리지 않는다)
function _pruneRowsByLabel_(body, labels) {
  try {
    var set = {}; labels.forEach(function (l) { set[l] = 1; });
    body.getTables().forEach(function (tbl) {
      for (var r = tbl.getNumRows() - 1; r >= 0; r--) {
        var row = tbl.getRow(r);
        if (row.getNumCells() < 2 || tbl.getNumRows() <= 1) continue;
        if (set[row.getCell(0).getText().trim()] && !row.getCell(1).getText().trim()) tbl.removeRow(r);
      }
    });
  } catch (e) {}
}
function participants_(opts) { return opts && opts.participants && opts.participants.length; }
function _pdfVal_(v) {
  if (v == null) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd');
  return String(v);
}
function _escRe_(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// ISP 목표 표 행 데이터 (최대 5). [c1,c2,c3,c4]
//   재사정: 욕구/목표/계획/지원필요 (목표관리 시트, 생성출처ID=일지ID)
//   중간평가: 욕구순위/목표/계획/평가 (목표평가JSON)
//   월별·연말: 욕구순위/목표/계획/달성도 (목표세트JSON)
function _ispPdfGoals_(code, rowObj) {
  if (rowObj && rowObj['__견본목표']) return rowObj['__견본목표'];          // 양식 견본 PDF(94_isp_sample.js) — 실제 목표 시트를 읽지 않고 견본 목표를 쓴다
  var rows = [];
  if (code === '재사정') {
    var id = rowObj['일지ID'];          // 이 재사정 문서가 만든 목표 전부 — 활성(Y)만 보면, 나중에 중간평가에서 수정·유지돼 이력(N)이 된 목표와 더 늦은 재사정이 생긴 문서의 목표가 PDF 에서 빠진다
    var mine = _rows_(_goalSheet_()).filter(function (g) { return String(g['생성출처ID']) === String(id); });
    mine.sort(function (a, b) { return Number(a['순번'] || 0) - Number(b['순번'] || 0); });
    mine.forEach(function (g) { rows.push([g['순위'], g['목표'], g['계획'], g['지원필요']]); });
  } else if (code === '중간평가') {
    var jp = {}; try { jp = JSON.parse(rowObj['목표평가JSON'] || '{}'); } catch (e) {}
    (jp.evals || []).forEach(function (e) {
      rows.push([e.순위 || '', e.목표 || e.목표기존 || '', e.계획 || e.계획기존 || '',
        [e.달성률 !== undefined && e.달성률 !== '' && e.달성률 != null ? '달성률 ' + e.달성률 + '%' : '', e.평가결과 || ''].filter(String).join(' · ')]);
    });
    (jp.news || []).forEach(function (g) { rows.push([g.순위 || '', g.목표 || '', g.계획 || '', '신규']); });
  } else if (code === '월별기록' || code === '연말평가') {
    var arr = []; try { arr = JSON.parse(rowObj['목표세트JSON'] || '[]'); } catch (e) {}
    arr.forEach(function (g) {
      var sc = (code === '연말평가' && g.달성률 !== undefined && g.달성률 !== '') ? g.달성률 + '%' : ((g.달성도 != null && g.달성도 !== '') ? g.달성도 : '');
      if (code === '연말평가' && g.평가결과) sc = [sc, g.평가결과].filter(String).join(' · ');          // 연말평가는 달성률과 함께 결과(유지·달성·수정·삭제)도 적는다
      rows.push([g.순위 || '', g.목표 || '', g.계획 || '', sc]);
    });
  }
  return rows;
}

// 일지종류별로 PDF 양식에 쓸 수 있는 치환 토큰 목록 (양식 Docs 만들 때 참고)
function getPdfTokenGuide() {
  _requireStaff_();
  return getJournalDefs().map(function (d) {
    var cols = [];
    try { cols = Object.keys(_headerMap_(_sheet_(d['저장SS'], d['저장시트']))); } catch (e) {}
    var skip = ['결재JSON'];
    var toks = cols.filter(function (c) { return skip.indexOf(c) === -1; }).map(function (c) { return '{{' + c + '}}'; });
    if (String(d['유형']) === '그룹') toks.push('{{참여기록}}');
    return {
      일지: d['일지종류명'], 코드: d['일지종류코드'], 유형: d['유형'],
      저장시트: d['저장시트'], 결재상한: d['결재상한'] || '(없음)',
      현재_양식DocID: d['PDF양식DocID'] || '', 토큰: toks
    };
  });
}

// 결재 완료 훅에서 부름 (ref → 행 조회 → renderPdf → PDF_URL 컬럼 갱신)
function renderPdfForRef_(ref) {
  var sh = _refSheet_(ref), hm = _headerMap_(sh), row = _refRowNum_(ref);
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var vals = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0];
  var obj = {}; head.forEach(function (h, i) { if (h) obj[h] = vals[i]; });

  var code = ref.journalCode || obj['일지종류코드'] || '';
  var opts = ref.pdfOpts || {};
  if (code === '소그룹세션' && !opts.participants) {          // 소그룹은 참여기록 시트의 참석자·개인소감을 PDF 의 {{참여기록}} 에 넣는다
    var sid = String(obj['세션ID'] || opts.일지ID || '');
    var copyOpts = {}; Object.keys(opts).forEach(function (k) { copyOpts[k] = opts[k]; });
    var prog0 = safe_(function () { return getProgram(opts.프로그램코드 || obj['프로그램코드']); });
    if (prog0 && !prog0._error && String(prog0['F_개인소감']).toUpperCase() === 'Y') copyOpts.emptyOpinionText = '참여소감 기록하지 않음.';          // 개인 소감을 받는 프로그램만
    copyOpts.participants = _rows_(_sheet_('일지_SS_ID', '참여기록')).filter(function (p) { return String(p['세션ID']) === sid; })
      .map(function (p) { return { 회원ID: p['회원ID'], 회원명: p['회원명'], 개인소감: p['개인소감'] }; });
    opts = copyOpts;
  }
  var res = renderPdf_(code, obj, opts);
  if (res && res.url && hm['PDF_URL'] != null) sh.getRange(_refRowNum_(ref), hm['PDF_URL'] + 1).setValue(res.url);          // 만드는 몇 초 사이에 줄이 밀렸을 수 있어 다시 찾는다
  try { CacheService.getScriptCache().remove(_pdfMetaKey_(ref.keyVal)); } catch (e) {}          // 받기 쪽 5분 기억(61_files.js)이 옛 PDF 주소를 주지 않게
  return res;
}

// ── 결재란 서명 ─────────────────────────────────────────────────────────────
//   결재칸({{결재담당}} {{결재팀장}} {{결재국장}} {{결재원장}}) 하나는 폭 56pt·높이 44pt 안팎이라, 서명 그림은 가로 48 × 세로 30pt 안에
//   비율을 유지한 채 넣는다(이름은 따로 적지 않는다). 서명을 등록하지 않은 사람은 이름 글자만 들어간다.
var _APPR_SIG_W_ = 48, _APPR_SIG_H_ = 30;

// 직원서명 시트를 한 번만 읽어 {직원ID: 서명} 로 돌려준다(필요한 직원만).
function _staffSigMapFor_(ids) {
  var want = {}; (ids || []).forEach(function (i) { want[String(i)] = true; });
  var out = {};
  if (!Object.keys(want).length) return out;
  _rows_(_staffSigSheet_()).forEach(function (r) {
    var id = String(r['직원ID']);
    if (want[id] && _validSigUrl_(String(r['서명'] || ''))) out[id] = String(r['서명']);
  });
  return out;
}

// 결재JSON → 결재칸별 { text(서명이 없을 때 넣을 글자), name, sig(서명 PNG data URL 또는 '') }
//   결재칸에는 모두 관리자가 등록한 서명을 쓴다(담당도). 등록 서명이 없는 담당만 그 문서에 직접 한 서명(직원서명 칸)으로 대신한다.
// 결재란 칸 제목(토큰 칸 바로 위 칸)을 결재자 직급 이름으로 바꾼다. 직급명이 없는 옛 결재는 그대로. 실패해도 PDF 는 계속 만든다.
function _renameApprovalHeads_(body, appr) {
  ((appr && appr.line) || []).forEach(function (l) {
    try {
      if (l.step === 0 || !l.직급명 || !l.직급코드) return;
      var found = body.findText('\\{\\{결재' + l.직급코드 + '\\}\\}');
      if (!found) return;
      var cell = found.getElement().getParent();
      while (cell && cell.getType() !== DocumentApp.ElementType.TABLE_CELL) cell = cell.getParent();
      if (!cell) return;
      var row = cell.getParent().asTableRow(), tbl = row.getParent().asTable(), r = tbl.getChildIndex(row), c = row.getChildIndex(cell);
      if (r > 0) tbl.getRow(r - 1).getCell(c).editAsText().setText(String(l.직급명));
    } catch (e) {}
  });
}

function _approvalCells_(appr, rowObj) {
  var cells = {}, n = 0;
  ['담당'].concat(_SR_LINE_BOXES_).forEach(function (k) { cells[k] = { text: '', name: '', sig: '' }; });
  var line = (appr && appr.line) || [];
  var isDone = function (l) { return l.act === '승인' || l.act === '작성'; };
  var sigs = _staffSigMapFor_(line.filter(isDone).map(function (l) { return l.empId; }));
  line.forEach(function (l) {
    // 결재자는 번호 칸('1','2'…)과 옛 직급 칸에 함께 넣는다 — 양식에 있는 토큰만 실제로 쓰인다
    var keys = l.step === 0 ? ['담당'] : [String(++n)].concat(_SR_LINE_BOXES_.indexOf(l.직급코드) >= 0 ? [l.직급코드] : []);
    var done = isDone(l);
    var own = (l.step === 0 && rowObj && _validSigUrl_(String(rowObj['직원서명'] || ''))) ? String(rowObj['직원서명']) : '';
    var cell = { text: done ? (l.name || '') : (l.act || ''), name: done ? (l.name || '') : '', sig: done ? (sigs[String(l.empId)] || own || '') : '' };
    keys.forEach(function (k) { cells[k] = cell; });
  });
  return cells;
}

// 결재칸 토큰 자리에 서명 그림 + 이름을 넣는다. 넣었으면 true.
function _fillApprovalSig_(body, key, cell) {
  var par = null;
  try {
    var found = body.findText('\\{\\{결재' + key + '\\}\\}');
    if (!found) return true;                       // 이 양식에는 그 칸이 없다 — 할 일 없음
    var el = found.getElement().asText();
    el.deleteText(found.getStartOffset(), found.getEndOffsetInclusive());
    par = el.getParent().asParagraph();
    var blob = Utilities.newBlob(Utilities.base64Decode(String(cell.sig).split(',')[1]), 'image/png', 'appr_' + key + '.png');
    var img = par.appendInlineImage(blob);
    var w = img.getWidth(), h = img.getHeight(), k = Math.min(_APPR_SIG_W_ / w, _APPR_SIG_H_ / h, 1);
    img.setWidth(Math.max(1, Math.round(w * k))).setHeight(Math.max(1, Math.round(h * k)));
    // 서명 그림만 넣는다(이름은 서명을 등록하지 않은 사람에게만 글자로 들어간다) — 2026-10-27 사용자 요청
    return true;
  } catch (e) {
    if (par && cell.text) { try { par.appendText(cell.text); } catch (e2) {} return true; }   // 그림을 못 넣으면 이름 글자로 대신한다
    return false;
  }
}

// {{키}} 토큰 자리에 서명 PNG(data URL)를 그림으로 넣는다. 그림이 없으면 대체 글자(서명 불가 사유 등)를 넣고, 둘 다 없으면 비워 둔다.
function _fillSignature_(body, key, dataUrl, fallbackText) {
  var found = body.findText('\\{\\{' + key + '\\}\\}');
  if (!found) return;
  var el = found.getElement().asText();
  el.deleteText(found.getStartOffset(), found.getEndOffsetInclusive());
  var par = el.getParent().asParagraph();
  if (dataUrl && /^data:image\/png;base64,/.test(String(dataUrl))) {
    try {
      var blob = Utilities.newBlob(Utilities.base64Decode(String(dataUrl).split(',')[1]), 'image/png', key + '.png');
      var img = par.appendInlineImage(blob);
      var w = img.getWidth(), h = img.getHeight(), k = Math.min(180 / w, 58 / h, 1);
      img.setWidth(Math.round(w * k)).setHeight(Math.round(h * k));
      return;
    } catch (e) {}
  }
  if (fallbackText) par.appendText(fallbackText);
}


// 결재란 안쪽 표는 바깥 표 칸에 여백 0 으로 꽉 끼어 있어 왼쪽·오른쪽 테두리가 반쯤 잘려 가늘게 보인다 → 그 칸에 1pt 여백을 주고 칸 폭을 2pt 늘려 안쪽 표가 밀리지 않게 한다. 실패해도 PDF 는 계속 만든다.
function _padApprovalBox_(body) {
  try {
    var done = false;
    body.getTables().forEach(function (t) {
      if (done) return;
      for (var r = 0; r < t.getNumRows() && !done; r++) {
        var row = t.getRow(r);
        for (var c = 0; c < row.getNumCells() && !done; c++) {
          var cell = row.getCell(c);
          for (var k = 0; k < cell.getNumChildren(); k++) {
            var ch = cell.getChild(k);
            if (ch.getType() === DocumentApp.ElementType.TABLE && /결재|담당/.test(ch.asTable().getText())) {
              var w = t.getColumnWidth(c);
              cell.setPaddingLeft(1).setPaddingRight(1).setPaddingTop(1).setPaddingBottom(1);
              if (w) t.setColumnWidth(c, w + 2);
              if (c > 0 && t.getColumnWidth(c - 1) > 70) t.setColumnWidth(c - 1, t.getColumnWidth(c - 1) - 2);
              done = true; break;
            }
          }
        }
      }
    });
  } catch (e) {}
}

// 결재란(바깥 표 + 안쪽 결재 표)을 통째로 지운다 — 결재 없이 완료되는 문서용. 못 찾거나 실패해도 PDF 만들기는 계속한다.
function _removeApprovalBox_(body) {
  try { body.getTables().forEach(function (t) { if (t.getText().indexOf('{{결재담당}}') >= 0) body.removeChild(t); }); } catch (e) {}
}
// 결재란 칸 맞추기. 직급 방식 결재(직급명)·세 칸을 넘는 결재선·번호 토큰 양식은 '담당 + 결재선 길이'로 늘리거나 줄이고,
//   그 밖(옛 결재 + 옛 양식)은 예전처럼 국장·원장 칸만 덧붙인다. 양식의 결재란은 [여백 칸 | 결재칸을 담은 바깥 표 칸] 구조(94_forms.js _makeFormDoc_)라서,
//   안쪽 결재 표의 칸을 바꾸면 바깥 표의 칸 폭도 같이 조정해야 쪽 밖으로 밀려나지 않는다. 실패해도 PDF 만들기는 계속한다.
function _fitApprovalCols_(body, appr) {
  try {
    if (!appr || !appr.line) return;          // 결재 정보가 없으면(빈 양식) 그대로
    var line = appr.line.filter(function (l) { return l.step !== 0; });
    var byLine = !!body.findText('\\{\\{결재[0-9]+\\}\\}') || line.some(function (l) { return l.직급명 || !l.직급코드; });
    var need = byLine ? [] : _SR_LINE_BOXES_.slice(1).filter(function (k) { return line.some(function (l) { return l.직급코드 === k; }); });
    if (!byLine && !need.length) return;
    var inner = null, wrap = null, wrapCol = -1;
    body.getTables().forEach(function (t) {
      if (inner) return;
      for (var r = 0; r < t.getNumRows() && !inner; r++) {
        var row = t.getRow(r);
        for (var c = 0; c < row.getNumCells() && !inner; c++) {
          var cell = row.getCell(c);
          for (var k = 0; k < cell.getNumChildren(); k++) {
            var ch = cell.getChild(k);
            if (ch.getType() === DocumentApp.ElementType.TABLE && ch.asTable().getText().indexOf('{{결재') >= 0) { inner = ch.asTable(); wrap = t; wrapCol = c; break; }
          }
        }
      }
      if (!inner && t.getText().indexOf('{{결재담당}}') >= 0 && t.getNumRows() >= 2 && t.getRow(0).getNumCells() <= 4) inner = t;   // 바깥 표 없이 결재 표만 있는 양식
    });
    if (!inner) return;
    var tokRow = -1;
    for (var r2 = 0; r2 < inner.getNumRows(); r2++) { var rw = inner.getRow(r2); for (var c2 = 0; c2 < rw.getNumCells(); c2++) if (rw.getCell(c2).getText().indexOf('{{결재') >= 0) tokRow = r2; }
    if (tokRow < 0) return;
    var add = function (head, token) {          // 오른쪽에 칸 하나 — 모양은 옆 칸을 따른다
      var nc = inner.getRow(tokRow).getNumCells(), w = 56;
      try { var lw = inner.getColumnWidth(nc - 1); if (lw) w = lw; } catch (e) {}
      for (var r4 = 0; r4 < inner.getNumRows(); r4++) {
        var rw4 = inner.getRow(r4), last = rw4.getCell(rw4.getNumCells() - 1);
        var cell2 = rw4.appendTableCell(r4 === tokRow ? token : (r4 === tokRow - 1 ? head : ''));
        try { cell2.setAttributes(last.getAttributes()); } catch (e) {}
        try { cell2.getChild(0).asParagraph().setAlignment(last.getChild(0).asParagraph().getAlignment()); } catch (e) {}
        try { var lt = last.editAsText(), nt = cell2.editAsText(); if (lt.getText().length) { var f = lt.getFontFamily(0), z = lt.getFontSize(0); if (f) nt.setFontFamily(f); if (z) nt.setFontSize(z); nt.setBold(!!lt.isBold(0)); } } catch (e) {}
      }
      try { inner.setColumnWidth(nc, w); } catch (e) {}
    };
    if (byLine) {
      var base = -1;          // '담당' 칸 — 그 오른쪽이 결재자 칸
      for (var c4 = 0; c4 < inner.getRow(tokRow).getNumCells(); c4++) if (inner.getRow(tokRow).getCell(c4).getText().indexOf('{{결재담당}}') >= 0) base = c4;
      if (base < 0) return;
      line.forEach(function (l, i) {
        var c = base + 1 + i, head = String(l.직급명 || l.직급코드 || '결재'), token = '{{결재' + (i + 1) + '}}';
        if (c >= inner.getRow(tokRow).getNumCells()) return add(head, token);
        inner.getRow(tokRow).getCell(c).editAsText().setText(token);
        if (tokRow > 0) inner.getRow(tokRow - 1).getCell(c).editAsText().setText(head);
      });
      for (var r5 = 0; r5 < inner.getNumRows(); r5++) { var rw5 = inner.getRow(r5); while (rw5.getNumCells() > base + 1 + line.length) rw5.removeCell(rw5.getNumCells() - 1); }
    } else {
      need.forEach(function (k) {
        if (inner.getText().indexOf('{{결재' + k + '}}') < 0) add(k, '{{결재' + k + '}}');
      });
    }
    if (wrap && wrapCol > 0) {          // 바깥 표: 결재칸 쪽 칸을 넓히고 여백 칸을 그만큼 줄인다(전체 폭 유지)
      var n = inner.getRow(0).getNumCells(), innerW = 0; for (var ci = 0; ci < n; ci++) { try { innerW += inner.getColumnWidth(ci) || 56; } catch (e) { innerW += 56; } }
      var total = wrap.getColumnWidth(wrapCol - 1) + wrap.getColumnWidth(wrapCol);
      wrap.setColumnWidth(wrapCol, innerW); wrap.setColumnWidth(wrapCol - 1, Math.max(40, total - innerW));
    }
  } catch (e) {}
}

// 소그룹 세션 PDF — '라벨 | 값' 표에서 값이 비어 있는 선택 항목 행을 지운다(주제·평가·향후계획 등). 참석자·일시 같은 기본 항목은 비어 있어도 남긴다.
function _pruneEmptyRows_(body) {
  try {
    var optional = { '주제': 1, '평가': 1, '향후계획': 1, '목표': 1, '안건': 1, '논의내용': 1, '결정사항': 1, '세부내용': 1, '활동내용': 1, '체험직무': 1, '주요업무': 1, '실무자평가': 1 };
    body.getTables().forEach(function (tbl) {
      for (var r = tbl.getNumRows() - 1; r >= 0; r--) {
        var row = tbl.getRow(r);
        if (row.getNumCells() !== 2 || tbl.getNumRows() <= 1) continue;
        if (optional[row.getCell(0).getText().trim()] && !row.getCell(1).getText().trim()) tbl.removeRow(r);
      }
    });
  } catch (e) {}
}


// ── 소그룹 PDF: 점 목록(걸어 들여쓰기) ────────────────────────────────────────────────────────────
//   한 칸 안에 문단을 줄마다 하나씩 만들고, '왼쪽 들여쓰기 = 첫 줄에서 글이 시작하는 자리, 첫 줄 들여쓰기 = 0' 으로 둔다 —
//   글이 두 줄 이상이 돼도 둘째 줄이 첫 줄의 글 첫 글자 자리에 맞는다. 글 시작 자리는 글자 폭으로 계산한다(굴림 10pt 기준 한글 한 글자 0.983em, 영문·기호는 아래 표).
function _charW_(ch) {
  var c = ch.charCodeAt(0);
  if (ch === ' ') return 0.278; if (ch === ':') return 0.333; if (ch === '\u2022') return 0.35; if (ch === '\u00b7') return 0.333;
  if ((c >= 0x1100 && c <= 0x11FF) || (c >= 0x3000 && c <= 0x318F) || (c >= 0xAC00 && c <= 0xD7AF) || (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0xFF00 && c <= 0xFFEF)) return 0.983;   // 한글·한자·전각
  if (c >= 48 && c <= 57) return 0.556;                    // 숫자
  if (c >= 65 && c <= 90) return 0.72;                     // 대문자
  if (c >= 97 && c <= 122) return 0.56;                    // 소문자
  return 0.6;
}
function _textW_(str, size) { var w = 0; for (var i = 0; i < str.length; i++) w += _charW_(str.charAt(i)); return w * size; }

// items: [{ head, text }] — 한 줄은 "head + 공백 + text". 칸의 글꼴·글자 크기는 원래 칸 것을 따른다. gapSpaces: head 와 글 사이 공백 수(기본 1).
function _bulletParagraphs_(cell, items, gapSpaces) {
  var fam = 'Malgun Gothic', size = 10, attrs = null;
  try { var tx = cell.editAsText(); if (tx.getText().length) { var f = tx.getFontFamily(0), z = tx.getFontSize(0); if (f) fam = f; if (z) size = z; } attrs = cell.getChild(0).asParagraph().getAttributes(); } catch (e) {}
  var gap = new Array((gapSpaces || 1) + 1).join(' ');
  cell.clear();
  items.forEach(function (it, idx) {
    var par = idx === 0 ? cell.getChild(0).asParagraph() : cell.appendParagraph('');
    var text = String(it.text || '').trim();
    par.setText(it.head + (text ? gap + text : ''));
    if (attrs) { try { par.setAttributes(attrs); } catch (e) {} }
    par.setIndentStart(Math.round(_textW_(it.head + gap, size) * 10) / 10).setIndentFirstLine(0);
    var t = par.editAsText(); t.setFontFamily(fam).setFontSize(size).setBold(false).setForegroundColor('#000000');
    t.setBold(0, 0, true);                                    // 맨 앞의 점은 굵게
  });
}
function _mainTable_(body) {
  var main = null;
  body.getTables().forEach(function (t) { if (!main && t.getNumRows() > 2 && t.getRow(0).getNumCells() === 2 && /프로그램/.test(t.getRow(0).getCell(0).getText())) main = t; });
  return main;
}

// '참여 기록'(참석자: 개인 소감) 행을 활동내용 행 바로 아래에 넣고, 표 밖에 있던 '참여 기록' 제목·토큰 문단은 지운다. 넣었으면 true.
//   개인 소감을 남기지 않은 참석자는 emptyText(예: '참여소감 기록하지 않음.')로 적는다 — 비어 있으면 이름만.
function _addParticipantsRow_(body, participants, emptyText) {
  try {
    var main = _mainTable_(body); if (!main) return false;
    var at = -1; for (var i = 0; i < main.getNumRows(); i++) { var lb = main.getRow(i).getCell(0).getText().trim(); if (lb === '활동내용' || lb === '세부내용') { at = i; break; } }
    var src = main.getRow(at >= 0 ? at : main.getNumRows() - 1).copy();
    var row = at >= 0 ? main.insertTableRow(at + 1, src) : main.appendTableRow(src);
    row.getCell(0).setText('참여 기록');
    _bulletParagraphs_(row.getCell(1), participants.map(function (p) {
      var nm = String(p.회원명 || p.회원ID || ''), op = String(p.개인소감 || '').trim();
      return { head: '• ' + nm + ((op || emptyText) ? ':' : ''), text: op || emptyText || '' };
    }), 2);
    for (var k = body.getNumChildren() - 1; k >= 0; k--) {
      var ch = body.getChild(k); if (ch.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
      var tx = ch.asParagraph().getText().replace(/\s+/g, ' ').trim();
      if (tx === '참여 기록' || tx.indexOf('{{참여기록}}') >= 0) { try { if (k === body.getNumChildren() - 1) ch.asParagraph().clear(); else ch.removeFromParent(); } catch (e) {} }
    }
    return true;
  } catch (e) { return false; }
}

// 평가·향후계획 칸: 줄마다 앞에 굵은 점을 붙이고, 둘째 줄부터는 첫 줄 글의 첫 글자 자리에 맞춘다.
//   입력한 글의 줄바꿈은 문단 나눔이 아니라 '줄 바꿈 문자'(\v 등)로 들어 있을 수 있어 그것도 줄 나눔으로 본다.
function _bulletizeRows_(body, labels) {
  try {
    var main = _mainTable_(body) || _pfMainTable_(body); if (!main) return;
    for (var i = 0; i < main.getNumRows(); i++) {
      var row = main.getRow(i), lb = row.getCell(0).getText().trim();
      if (labels.indexOf(lb) < 0) continue;
      var lines = row.getCell(1).getText().split(/[\r\n\u000b\u2028\u2029]+/).map(function (x) { return x.trim(); }).filter(String);
      if (!lines.length) continue;
      _bulletParagraphs_(row.getCell(1), lines.map(function (l) { return { head: '•', text: l.replace(/^[-–·•]\s*/, '') }; }), 1);
    }
  } catch (e) {}
}
