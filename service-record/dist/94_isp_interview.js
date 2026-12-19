// ============================================================================
// 초기면담지 PDF 양식 (2026-10-27) — 옛 양식에 맞춤: 1. 개인신상만 표(4칸, 한 줄로 쓰는 항목은 칸을 합침), 2. 병력부터는 표 없이 '제목 + 아래 글'.
//   이전 양식은 모든 항목이 표라서 오른쪽이 쪽 밖으로 나가고(칸 폭 합이 본문보다 넓음) 빈 칸 때문에 쪽 수가 늘었다. 값이 비어 있는 항목은 제목째 지운다(_pruneItemPairs_).
//   토큰은 기존 초기면담 양식과 같다 — 60_pdf.js 가 Onset표기·복용약물·병력이력·가족구성원 등을 채운다. 장애는 {{장애등록여부}} {{장애정도}} 를 한 칸에.
//   만들기: 편집기에서 양식_초기면담생성()
// ============================================================================
var _IM_ITEMS_ = [          // [섹션 제목 또는 null, [[항목 제목, 토큰]...]]
  ['2. 병력', [['Onset 시기', '{{Onset표기}}'], ['첫 치료 시기', '{{첫치료시기}}'], ['전구기 (주요 스트레스 요인 및 달라진 모습)', '{{전구기}}'], ['입원력 (입원 년월 / 병원 / 유형 / 기간)', '{{병력이력}}'], ['총 입원 횟수', '{{총입원횟수}}'],
    ['재발 유발 요인 및 패턴', '{{재발유발요인}}'], ['재발 전조 증상', '{{재발전조증상}}'], ['보호요인 및 지지체계', '{{보호요인및지지체계}}'], ['Insight Level', '{{병식수준}}'], ['약물 순응도', '{{약물순응도}}']]],
  ['3. 물질장애 및 행위중독 / 자살시도력', [['자살시도력', '{{자살시도력__요약}}'], ['자살사고', '{{자살사고__요약}}'], ['자살계획', '{{자살계획__요약}}'], ['물질장애 및 행위중독', '{{물질장애및행위중독__요약}}'], ['자살위험도에 관한 전반적인 평가', '{{자살위험도__요약}}']]],
  ['4. 개인력', [['가족 구성 / 형제 관계', '{{가족구성형제관계}}'], ['주요 양육 환경', '{{주요양육환경}}'], ['학령기 적응 수준', '{{학령기적응수준}}'], ['성인기 적응 수준', '{{성인기적응수준}}'], ['직업력 / 경제활동 상태 (현재 또는 최근 기준)', '{{직업력경제활동}}'], ['주요 생애 스트레스 사건', '{{주요생애스트레스사건}}'], ['문제상황 대처방식', '{{문제상황대처방식}}']]],
  ['5. 가족력', [['가족구성원 (관계 / 성별 / 나이 / 직업 / 동거 / 관계질 / 지지도 / 기타)', '{{가족구성원}}'], ['정신과적 가족력', '{{정신과적가족력__요약}}'], ['가족체계 및 특성 요약', '{{가족체계특성요약}}']]]
];
function _imItemLabels_() { var set = {}; _IM_ITEMS_.forEach(function (s) { s[1].forEach(function (it) { set[it[0]] = 1; }); }); return set; }
function _dxP2_(text, size, bold, before, after, color, keep) {          // keep: 다음 문단과 같은 쪽에(질문·제목이 쪽 맨 아래에 혼자 남지 않게)
  var run = _dxRun_(text, size, bold); if (color) run = run.replace('<w:b/>', '<w:b/><w:color w:val="' + color + '"/>');
  return '<w:p><w:pPr>' + (keep ? '<w:keepNext/>' : '') + '<w:spacing w:before="' + before + '" w:after="' + after + '"/></w:pPr>' + run + '</w:p>';
}
function _interviewDocXml_() {
  var FILL = String(_FORM_LABEL_BG_).replace('#', ''), TOTAL = 9840, out = '', ap = _apprLabelsFor_('초기면담');
  if (ap.라벨들.length >= 2) {
    var cw = 1120, innerW = ap.라벨들.length * cw, padW = TOTAL - innerW - 40;
    var innerRows = _dxRow_(480, ap.라벨들.map(function (l) { return _dxCell_(l, { w: cw, fill: FILL, size: 18, align: 'center', mh: 40 }); }).join('')) + _dxRow_(880, ap.토큰들.map(function (t) { return _dxCell_(t, { w: cw, size: 18, align: 'center', mh: 40, mv: 40 }); }).join(''));
    out += _dxTable_([padW, innerW + 40], _dxRow_(300, _dxCell_('', { w: padW, mh: 0, mv: 0 }) + _dxCell_('', { w: innerW + 40, mh: 20, mv: 20, inner: _dxTable_(ap.라벨들.map(function () { return cw; }), innerRows, true, null, null, null, true) })), false);
  }
  out += _dxPara_('', 20) + _dxPara_('초기면담지', 34, true, 'center') + _dxPara_('', 20);
  var hw = [1100, 2000, 1100, 2300, 1100, 2240], lab = function (t, w) { return _dxCell_(t, { w: w, fill: FILL, size: 20, bold: true, align: 'center' }); };
  out += _dxTable_(hw, _dxRow_(440, lab('작성일', hw[0]) + _dxCell_('{{면담일}}', { w: hw[1], size: 20 }) + lab('회원명', hw[2]) + _dxCell_('{{회원명}}', { w: hw[3], size: 20 }) + lab('작성자', hw[4]) + _dxCell_('{{작성자명}}', { w: hw[5], size: 20 })), true);
  // 모든 표를 같은 4칸 바탕(라벨·값·라벨·값)에 칸 합치기로 짠다(2026-11-02 사용자 공유 양식 모양). 표 두 개를 이어 놓으면 구글 문서가 한 표로 합쳐 칸 수가 어긋나므로,
  //   칸 수가 다른 것은 한 표 안에서 칸을 합치거나, 표 사이에 작은 빈 문단을 둔다.
  var LW = 1900, VW = 3020, G4 = [LW, VW, LW, VW];
  var pair = function (l1, t1, l2, t2) { return _dxRow_(440, lab(l1, LW) + _dxCell_(t1, { w: VW, size: 20 }) + lab(l2, LW) + _dxCell_(t2, { w: VW, size: 20 })); };
  var full = function (l, t) { return _dxRow_(440, lab(l, LW) + _dxCell_(t, { w: VW * 2 + LW, span: 3, size: 20 })); };
  var gap = _dxP2_('', 4, false, 0, 0);
  out += _dxSec_('1. 개인신상', true);
  out += _dxTable_(G4, pair('성명', '{{회원명}}', '함께 방문한 사람', '{{함께방문한사람}}') + pair('성별', '{{회원_성별}}', '생년월일', '{{회원_생년월일}}') + full('주소', '{{회원_주소}}') +
    pair('전화번호', '{{전화번호}}', '긴급 연락처', '{{긴급연락처}}') + full('신체질환', '{{신체질환}}') + pair('진단명', '{{진단명}}', '장애등록 여부', '{{장애등록여부}} {{장애정도}}') +
    pair('병원명', '{{병원명}}', '외래빈도', '{{외래빈도}}') + full('복용약물', '{{복용약물}}') + full('학력', '{{학력__체크}}') + full('결혼상태', '{{결혼상태__체크}}') + full('경제력', '{{경제력__체크}}') +
    pair('주거상황 / 동거인', '{{주거상황__체크}}', '주거 형태', '{{주거형태__체크}}') + full('가족구성원', '{{주보호자}}') + full('의뢰경위', '{{의뢰경위}}'), true);
  out += _dxSec_('2. 병력', true);
  out += _dxTable_(G4, full('Onset 시기', '{{Onset표기}}') + full('전구기 (주요 스트레스 요인 및 달라진 모습)', '{{전구기}}') + full('첫 치료 시기', '{{첫치료시기}}') +
    full('입원력 (기간, 입원유형)', '{{병력이력}}') + full('총 입원 횟수', '{{총입원횟수}}') + full('재발 유발 요인 및 패턴', '{{재발유발요인}}') + full('재발 전조 증상', '{{재발전조증상}}') +
    full('보호요인 및 지지체계', '{{보호요인및지지체계}}') + pair('Insight Level', '{{병식수준__체크}}', '약물 순응도', '{{약물순응도__체크}}'), true);
  out += _dxSec_('3. 물질장애 및 행위중독 / 자살시도력', true);
  // 2열(라벨 | 값) — 값 칸에 선택(☑/☐)과 내용을 함께 쓴다(2026-11-02: 4열이면 내용이 좁아 줄을 너무 많이 차지)
  out += _dxTable_(G4, full('자살시도력', '{{자살시도력__체크내용}}') + full('자살사고', '{{자살사고__체크내용}}') + full('자살계획', '{{자살계획__체크내용}}') +
    full('물질장애 및 행위중독', '{{물질장애및행위중독__체크내용}}') + full('자살위험도에 관한 전반적인 평가', '{{자살위험도__체크내용}}'), true);
  out += _dxSec_('4. 개인력', true);
  out += _dxTable_(G4, full('가족 구성 / 형제 관계', '{{가족구성형제관계}}') + full('주요 양육 환경', '{{주요양육환경}}') + full('학령기 적응 수준', '{{학령기적응수준}}') + full('성인기 적응 수준', '{{성인기적응수준}}') +
    full('직업력 / 경제활동 상태 (현재 또는 최근 기준)', '{{직업력경제활동}}') + full('주요 생애 스트레스 사건', '{{주요생애스트레스사건}}') + full('문제상황 대처방식', '{{문제상황대처방식}}'), true);
  out += _dxSec_('5. 가족력', true);
  // 가족 구성원 표 — 양식 안에 칸으로 넣어 두고(6줄) PDF 만들 때 값을 채우고 빈 줄을 지운다. 구글 문서로 나중에 끼워 넣은 표는 다른 표보다 왼쪽으로 나와서 바꿨다(2026-11-03). 60_pdf_isp.js _pdfFamilyTable_
  var fm = [1040, 700, 760, 1500, 1060, 1060, 1060, 2660], fk = ['구분', '성별', '연령', '직업', '동거', '관계질', '지지도', '기타'], fh = ['구분', '성별', '연령', '직업', '동거 여부', '관계 질', '지지도', '기타 정보'];
  var frows = _dxRow_(420, fh.map(function (h, i) { return _dxCell_(h, { w: fm[i], fill: FILL, size: 20, bold: true, align: 'center' }); }).join(''));
  for (var fi = 1; fi <= 6; fi++) frows += _dxRow_(420, fk.map(function (k, i) { return _dxCell_('{{가족' + fi + '_' + k + '}}', { w: fm[i], size: 20, align: i === 7 ? 'left' : 'center' }); }).join(''));
  out += _dxTable_(fm, frows, true) + _dxP2_('', 4, false, 0, 0);
  var fw = [2000, 1800, 800, 1800, 800, 2640], fcell = function (t, w) { return _dxCell_(t, { w: w, size: 20 }); };
  out += _dxTable_(fw, _dxRow_(440, lab('정신과적 가족력', fw[0]) + fcell('{{정신과적가족력유무__체크}}', fw[1]) + lab('대상', fw[2]) + fcell('{{정신과적가족력대상}}', fw[3]) + lab('진단', fw[4]) + fcell('{{정신과적가족력진단}}', fw[5])) +
    _dxRow_(400, _dxCell_('가족체계 및 특성 요약', { w: 9840, span: 6, fill: String(_FORM_LABEL_BG_).replace('#', ''), size: 20, bold: true, align: 'center' })) +
    _dxRow_(900, _dxCell_('{{가족체계특성요약}}', { w: 9840, span: 6, size: 20 })), true);          // 한 표 안에서 칸 6개 → 한 칸으로 합쳐 요약을 쓴다
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="760" w:right="1000" w:bottom="760" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
function 양식_초기면담생성() {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh), def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === '초기면담'; })[0];
  if (!def) { var e = '일지정의에 초기면담 행이 없습니다.'; Logger.log(e); return e; }
  var old = String(def['PDF양식DocID'] || ''), r = _dxUploadDoc_(_interviewDocXml_(), '[일지 양식] 초기면담지');
  sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
  if (old && old !== r.docId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e2) {} }
  var msg = '초기면담 양식을 만들었습니다 → ' + r.url; Logger.log(msg); return msg;
}
// 값이 비어 있는 항목(제목 문단 + 빈 글 문단)을 둘 다 지운다 — PDF 만들기에서 초기면담에 쓴다
function _pruneItemPairs_(body, labelSet) {
  try {
    var set = labelSet || _imItemLabels_();
    for (var i = body.getNumChildren() - 2; i >= 0; i--) {
      var a = body.getChild(i), b = body.getChild(i + 1);
      if (a.getType() !== DocumentApp.ElementType.PARAGRAPH || b.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
      if (set[a.asParagraph().getText().trim()] && !b.asParagraph().getText().trim()) { body.removeChild(b); body.removeChild(a); }
    }
  } catch (e) {}
}


// 초기면담은 원장까지 결재한다(2026-10-27) — 일지정의 시트의 결재상한을 '원장'으로 바꾼다. 이미 올라간 결재선은 그대로, 앞으로 상신하는 초기면담부터 팀장→국장→원장.
function 설정_초기면담결재상한원장() {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh), def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === '초기면담'; })[0];
  if (!def) { var e = '일지정의에 초기면담 행이 없습니다.'; Logger.log(e); return e; }
  var before = String(def['결재상한'] || ''); sh.getRange(def._row, hm['결재상한'] + 1).setValue('원장');
  var msg = '초기면담 결재상한: ' + (before || '(빈칸)') + ' → 원장'; Logger.log(msg); return msg;
}


// 국장까지만 결재가 끝난 초기면담을 원장 결재 단계로 되돌린다(2026-11-17) — 결재 상한이 국장이던 때 상신된 문서를, 지금 규칙(원장까지)에 맞춰 원장 차례를 하나 더한다.
//   · 대상: 작성자명이 '고?진' 이고 결재완료 상태이며 원장 단계가 없는 초기면담(여러 건이면 오늘 국장이 승인한 것으로 좁힌다). 딱 한 건일 때만 고친다 — 아니면 후보만 로그에 보이고 아무것도 바꾸지 않는다.
//   · 고치는 일: 결재선 끝에 원장 단계 추가 → 상태 '진행', 차례는 원장. 옛 PDF 는 비운다(원장이 승인하면 새로 만들어진다). 원장에게 결재 알림이 간다.
function 설정_초기면담원장결재추가() {
  _requireSuperAdmin_();
  var code = '초기면담', ranks = getRankSystem(), rk = ranks.filter(function (r) { return String(r.직급코드) === '원장' || String(r.직급명) === '원장'; })[0];
  if (!rk) { var m0 = '직급체계에서 원장을 찾을 수 없습니다.'; Logger.log(m0); return m0; }
  var cand = [];
  _rows_(_ispSheet_(code)).forEach(function (r) {
    var j; try { j = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) { j = null; }
    if (!j || j.state !== '완료' || !j.line || !/^고.진$/.test(String(r['작성자명'] || ''))) return;
    if (j.line.some(function (s) { return String(s.직급코드) === String(rk.직급코드); })) return;
    cand.push({ r: r, j: j });
  });
  var today = _nowStr_().slice(0, 10);
  var todays = cand.filter(function (c) { return c.j.line.some(function (s) { return s.act === '승인' && String(s.at || '').slice(0, 10) === today; }); });
  var pick = cand.length === 1 ? cand : todays;
  var info = cand.map(function (c) { return c.r['일지ID'] + ' · ' + c.r['라벨'] + ' · ' + c.r['작성자명'] + ' · 결재 ' + c.j.line.map(function (s) { return s.name + '(' + s.act + ' ' + (s.at || '') + ')'; }).join(' → '); });
  if (pick.length !== 1) { var m1 = '후보 ' + cand.length + '건(오늘 승인 ' + todays.length + '건) — 한 건으로 정해지지 않아 아무것도 바꾸지 않았습니다.\n' + info.join('\n'); Logger.log(m1); return m1; }
  var c = pick[0], j = c.j, author = c.r['작성자'] ? _getEmployeeById_(c.r['작성자']) : null;
  var approver = _firstByRank_(rk.위계순위);
  if (!approver) { var m2 = '원장 직원을 찾을 수 없습니다(공석).'; Logger.log(m2); return m2; }
  var entry = { step: j.line.length, 직급코드: rk.직급코드, empId: approver.직원ID, name: approver.이름, act: '대기', at: '', opinion: '', 추가: _nowStr_() + ' 결재 상한 변경(국장→원장)으로 원장 결재 추가' };
  var 최종 = safe_(function () { return _resolveDelegate_(approver.직원ID, author ? author.직원ID : ''); });
  if (최종 && 최종.empId && 최종.empId !== String(approver.직원ID)) { entry.원결재자ID = String(approver.직원ID); entry.원결재자명 = approver.이름; entry.empId = 최종.empId; entry.name = (최종.name || 최종.empId) + ' (대결)'; }
  j.line.push(entry); j.state = '진행'; j.cursor = j.line.length - 1; j.cap = '원장'; j.updatedAt = _nowStr_();
  var ref = _ispRef_(code, c.r['일지ID']);
  _writeApproval_(ref, j, true); SpreadsheetApp.flush(); _apBump_();          // 결재함 기억도 새로(쓴 것을 먼저 반영)
  if (!_nqPut_({ ref: ref, j: j, notify: 'next' })) _notifyNext_(ref, j);
  var msg = '원장 결재 추가: ' + c.r['라벨'] + ' (' + c.r['작성자명'] + ') → 결재자 ' + entry.name + '. 상태 ' + approvalStatusText(j);
  Logger.log(msg); return msg;
}
