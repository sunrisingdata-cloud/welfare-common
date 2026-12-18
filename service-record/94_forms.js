// ============================================================================
// PDF 양식 자동 생성 — 구글 문서를 코드로 만든다 (.docx 변환 이슈 회피)
//   가정방문일지 스타일: 우측 결재란 + 가운데 제목 + 라벨/값 2열 표
//   편집기에서  양식_전체생성()  실행 → 문서 생성 + 일지정의에 DocID 자동 입력
// ============================================================================

// 종류별 [라벨, 토큰] 행 정의. 토큰은 저장 시트의 컬럼명.
var _FORM_SPEC_ = {
  가정방문: {
    제목: '가정방문일지',
    행: [['일시', '일시'], ['장소', '장소'], ['작성자', '작성자명'], ['회원명', '회원명'],
    ['방문목적', '방문목적'], ['방문내용', '방문내용'], ['향후계획', '향후계획']]
  },
  가족지원: {
    제목: '가족지원일지',
    행: [['일시', '일시'], ['회원명', '회원명'], ['가족관계', '가족관계'], ['상담방법', '상담방법'],
    ['장소', '장소'], ['작성자', '작성자명'], ['지원목적', '지원목적'], ['지원내용', '지원내용'], ['향후계획', '향후계획']]
  },
  위기개입: {
    제목: '위기개입일지',
    행: [['일시', '일시'], ['회원명', '회원명'], ['위기유형', '위기유형'], ['작성자', '작성자명'],
    ['위기내용', '위기내용'], ['조치내용', '조치내용'], ['향후계획', '향후계획']]
  },
  종결사후관리: {
    제목: '종결 및 사후관리일지',
    행: [['회원명', '회원명'], ['작성자', '작성자명'], ['종결일', '종결일'], ['종결사유', '종결사유'],
    ['퇴소후계획', '퇴소후계획'],
    ['1차 지원일', '1차지원일'], ['1차 지원내용', '1차지원내용'],
    ['2차 지원일', '2차지원일'], ['2차 지원내용', '2차지원내용'],
    ['3차 지원일', '3차지원일'], ['3차 지원내용', '3차지원내용']]
  },
  취업장방문: { 제목: '취업장 방문 일지', 커스텀: '_makeWorkVisitDoc_' },
  // 회의록 2종 — 2026-10-27 옛 앱시트 양식 샘플에 맞춤: 일시 / 장소·작성자(한 줄) / 참석자 / 본문 항목. 4칸짜리 행(라벨·토큰 2쌍)은 한 줄에 둘을 나란히 둔다.
  //   선택 = 값이 비면 행을 뺀다(첨부 파일이 있을 때만 나오는 행). 파일은 이름 목록으로 적는다.
  전체회의록: {
    제목: '전체회의록',
    행: [['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석자요약'],
    ['업무보고 및 계획', '업무보고및계획'], ['공지사항', '공지사항'], ['협조사항', '협조사항'], ['지난 주 건의사항 진행상황 보고', '지난주건의진행'], ['건의 및 논의사항', '건의및논의사항'], ['5분 발언대', '기타'],
    ['첨부파일', '첨부파일']],
    선택: ['첨부파일', '지난 주 건의사항 진행상황 보고']
  },
  기타회의록: {
    제목: '{{회의제목}}',          // 회의명이 '…회의록'이면 그대로, 아니면 '회의명 회의록'(60_pdf.js _prepareMeetingPdfValues_)
    행: [['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석자요약'],
    ['주제', '주제'], ['토론내용', '토론내용'], ['향후계획', '향후계획'], ['회의자료', '회의자료']],
    선택: ['회의자료']
  },
  소그룹세션: {
    제목: '소그룹 세션 일지',
    // 목표/안건/논의내용/결정사항 — 2026-09-28 추가(주제·평가·향후계획과 같은 원칙: 프로그램
    // 설정에서 켠 프로그램만 값이 채워지고, 안 쓰는 프로그램은 빈 칸으로 남는다 — PDF는
    // 소그룹세션 전체가 공유하는 한 양식이라 프로그램별로 행 자체를 없애지는 못한다).
    행: [['프로그램', '프로그램명'], ['일시', '일시'], ['장소', '장소'], ['작성자', '작성자명'], ['참석자', '참석자요약'],
    ['세부내용', '세부내용'], ['주제', '주제'], ['평가', '평가'], ['향후계획', '향후계획'],
    ['목표', '목표'], ['안건', '안건'], ['논의내용', '논의내용'], ['결정사항', '결정사항']],
    참여기록: true
  }
};

var _FORM_LABEL_BG_ = '#edf0fa';
var _FORM_FONT_ = 'Malgun Gothic';

function _makeFormDoc_(code) {
  var spec = _FORM_SPEC_[code];
  if (!spec) throw new Error('양식 정의 없음: ' + code);
  if (spec.커스텀 === '_makeWorkVisitDoc_') return _makeWorkVisitDoc_();
  var paired = spec.행.some(function (r) { return r.length === 4; }), 대체사유 = '';
  if (paired) { try { return _makeFormDocx_(code, spec); } catch (e) { 대체사유 = '한 줄 배치 문서를 만들지 못해 두 줄 표로 만듦: ' + e.message; } }          // 구글 문서 API 없이 칸을 합친 문서를 만든다(워드 문서를 올려 변환)
  var doc = DocumentApp.create('[일지 양식] ' + spec.제목);
  var body = doc.getBody();
  body.setMarginTop(42).setMarginBottom(42).setMarginLeft(50).setMarginRight(50);
  var first = body.getParagraphs()[0];

  // 1) 결재란 — 결재상한(팀장/국장/원장)에 맞춰 칸 개수 조절. 오른쪽 정렬.
  //    결재칸엔 결재자 이름 자동 표시 + 아래 도장/서명 공간.
  var cap = '';
  try { cap = String((getJournalDef(code) || {})['결재상한'] || ''); } catch (e) {}
  var 단계 = ['팀장', '국장', '원장'];
  var upto = (code === '기타회의록') ? 2 : 단계.indexOf(cap);   // 기타회의록은 건별 상한이라 4칸 고정
  var 라벨들 = ['담당'], 토큰들 = ['{{결재담당}}'];
  var 토큰맵 = { 팀장: '{{결재팀장}}', 국장: '{{결재국장}}', 원장: '{{결재원장}}' };
  for (var k = 0; k <= upto; k++) { 라벨들.push(단계[k]); 토큰들.push(토큰맵[단계[k]]); }

  if (라벨들.length >= 2) {   // 결재 있는 경우만 결재란 표시
    var innerW = 라벨들.length * 56;
    var wrap = body.appendTable([['', '']]);
    wrap.setBorderWidth(0).setBorderColor('#ffffff');
    wrap.setColumnWidth(0, Math.max(60, 492 - innerW));
    wrap.setColumnWidth(1, innerW);
    var wc0 = wrap.getCell(0, 0), rc = wrap.getCell(0, 1);
    [wc0, rc].forEach(function (c) { c.setPaddingTop(0).setPaddingBottom(0).setPaddingLeft(0).setPaddingRight(0); });

    var appr = rc.appendTable([라벨들, 토큰들]);
    _styleTable_(appr);
    for (var i = 0; i < 라벨들.length; i++) {
      appr.setColumnWidth(i, 56);
      var hc = appr.getCell(0, i);
      hc.setBackgroundColor(_FORM_LABEL_BG_);
      _cellText_(hc, true, 9);
      var vc = appr.getCell(1, i);
      vc.setPaddingTop(2).setPaddingBottom(2).setPaddingLeft(3).setPaddingRight(3);
      vc.getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER);
      vc.editAsText().setFontFamily(_FORM_FONT_).setFontSize(9).setBold(false).setForegroundColor('#000000');
    }
    appr.getRow(1).setMinimumHeight(44);
    rc.appendParagraph('').editAsText().setFontSize(2);
    var lead = rc.getChild(0);
    if (lead && lead.getType() === DocumentApp.ElementType.PARAGRAPH && lead.asParagraph().getText() === '') lead.removeFromParent();
  }

  // 2) 제목
  var title = body.appendParagraph(spec.제목);
  title.setHeading(DocumentApp.ParagraphHeading.TITLE);
  title.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(18);
  body.appendParagraph('');

  // 3) 본문 2열 표 — 4칸짜리 행([라벨, 토큰, 라벨, 토큰])은 두 줄로 나눈다. (옛 샘플은 장소·작성자를 한 줄에 두지만, 구글 문서에서 칸을 합치려면 문서 API 가 필요하고
  //    표 안에 작은 표를 넣는 방식은 보기에 어색해 2026-10-27 사용자 요청으로 두 줄 방식으로 되돌렸다)
  var t = _appendSimpleTable_(body, spec);          // (위 한 줄 배치가 안 될 때만 여기로 온다)

  // 4) 참여기록 (회의록·세션)
  if (spec.참여기록) {
    body.appendParagraph('');
    var p = body.appendParagraph('참여 기록');
    p.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(11);
    var pt = body.appendParagraph('{{참여기록}}');
    pt.editAsText().setFontFamily(_FORM_FONT_).setFontSize(10);
  }

  if (first) first.removeFromParent();  // 맨 앞 빈 문단 제거
  doc.saveAndClose();
  return { code: code, 제목: spec.제목, docId: doc.getId(), url: doc.getUrl(), 참고: 대체사유 };
}

// 2열 표(라벨 | 값) — 기본
function _appendSimpleTable_(body, spec) {
  var rows = [];
  spec.행.forEach(function (r) {
    rows.push([r[0], '{{' + r[1] + '}}']);
    if (r.length === 4) rows.push([r[2], '{{' + r[3] + '}}']);          // 나란히 둘 수 없으면 두 줄로
  });
  var t = body.appendTable(rows);
  _styleTable_(t);
  t.setColumnWidth(0, 110);
  for (var r = 0; r < t.getNumRows(); r++) {
    var c0 = t.getCell(r, 0);
    c0.setBackgroundColor(_FORM_LABEL_BG_);
    _cellText_(c0, true, 10);
    _cellText_(t.getCell(r, 1), false, 10);
    t.getRow(r).setMinimumHeight(24);
  }
  return t;
}
// ── 칸을 합친 양식 문서 만들기 — 워드(.docx) 파일을 코드로 만들어 드라이브에 올리면서 구글 문서로 변환한다 ──
//   구글 문서 API 없이도 '한 줄에 장소 | 작성자' 처럼 칸 폭을 나눠 쓸 수 있다(옛 양식 샘플 모양). 결재란(바깥 표 [여백 | 결재 표])과 토큰({{…}})은 기존 양식과 같은 구조라 PDF 만들기는 그대로 동작한다.
var _DX_FONT_ = 'Malgun Gothic';
function _dxEsc_(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function _dxRun_(text, size, bold) {
  return '<w:r><w:rPr><w:rFonts w:ascii="' + _DX_FONT_ + '" w:hAnsi="' + _DX_FONT_ + '" w:eastAsia="' + _DX_FONT_ + '" w:cs="' + _DX_FONT_ + '"/>' + (bold ? '<w:b/>' : '') + '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/></w:rPr><w:t xml:space="preserve">' + _dxEsc_(text) + '</w:t></w:r>';
}
function _dxPara_(text, size, bold, align, keep) {          // keep: 다음 문단과 같은 쪽에 두기(상자 한 덩어리가 쪽 중간에서 끊기지 않게)
  var mark = (text === '' && size <= 8) ? '<w:rPr><w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/></w:rPr>' : '';          // 아주 작은 빈 문단은 문단 표시(¶) 글자 크기도 작게 — 안 그러면 빈 문단이 한 줄 높이를 차지해 상자 사이가 벌어진다
  return '<w:p><w:pPr>' + (keep ? '<w:keepNext/>' : '') + '<w:spacing w:before="0" w:after="0"/><w:jc w:val="' + (align || 'left') + '"/>' + mark + '</w:pPr>' + (text === '' ? '' : _dxRun_(text, size, bold)) + '</w:p>';
}
// 칸 하나. opt: {w 폭(twip), span 합칠 칸 수, fill 배경색, size 글자(half-pt), bold, align, mv/mh 위아래·좌우 여백(twip), inner 안에 넣을 표 XML}
function _dxCell_(text, opt) {
  var mv = opt.mv == null ? 60 : opt.mv, mh = opt.mh == null ? 120 : opt.mh;
  var tc = '<w:tcW w:w="' + opt.w + '" w:type="dxa"/>' + (opt.span ? '<w:gridSpan w:val="' + opt.span + '"/>' : '') + (opt.bd || '') +
    (opt.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + opt.fill + '"/>' : '') + '<w:vAlign w:val="' + (opt.va || 'center') + '"/>' +
    '<w:tcMar><w:top w:w="' + mv + '" w:type="dxa"/><w:left w:w="' + mh + '" w:type="dxa"/><w:bottom w:w="' + mv + '" w:type="dxa"/><w:right w:w="' + mh + '" w:type="dxa"/></w:tcMar>';
  if (opt.vm) tc = tc.replace('<w:vAlign', (opt.vm === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') + '<w:vAlign');          // 세로로 칸 합치기(재사정 보드의 가운데 '나' 칸)
  var body = opt.raw != null ? opt.raw : (opt.inner ? opt.inner + _dxPara_('', 4, false, 'left', opt.keep) : _dxPara_(text, opt.size || 20, !!opt.bold, opt.align, opt.keep));
  return '<w:tc><w:tcPr>' + tc + '</w:tcPr>' + body + '</w:tc>';
}
function _dxTable_(widths, rowsXml, borders, color, sz, jc, nested, cellLines) {          // nested: 칸 안에 넣는 표(들여쓰기 보정 안 함)
  var kinds = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
  var b = '<w:tblBorders>' + kinds.map(function (k) { return borders ? '<w:' + k + ' w:val="single" w:sz="' + (sz || 8) + '" w:space="0" w:color="' + (color || '9aa5b1') + '"/>' : '<w:' + k + ' w:val="nil"/>'; }).join('') + '</w:tblBorders>';
  var total = widths.reduce(function (a, c) { return a + c; }, 0);
  // cellLines: 구글 문서 변환이 표 전체 테두리(tblBorders)를 무시하는 경우가 있어(재사정 보드 상자에 선이 안 나왔다), 칸마다 테두리를 직접 지정한다. 안에 표가 든 표에는 쓰지 않는다.
  if (borders && cellLines && String(rowsXml).indexOf('<w:tbl>') === -1) {
    var bd = '<w:tcBorders>' + ['top', 'left', 'bottom', 'right'].map(function (k) { return '<w:' + k + ' w:val="single" w:sz="' + (sz || 4) + '" w:space="0" w:color="' + (color || '94A3B8') + '"/>'; }).join('') + '</w:tcBorders>';
    rowsXml = String(rowsXml).replace(/(<w:tcPr><w:tcW [^>]*\/>(?:<w:gridSpan [^>]*\/>)?)/g, '$1' + bd);
  }
  // 구글 문서는 표의 '첫 칸 왼쪽 여백'만큼 표를 왼쪽으로 밀어 그린다(칸 안 글이 본문 시작선에 맞도록). 첫 칸 여백이 표마다 달라(0 또는 120) 표마다 시작 위치가 달라지므로,
  //   그 여백만큼 표 들여쓰기(tblInd)를 더해 모든 표의 테두리 왼쪽이 본문 시작선에 오게 한다(가운데 정렬 표는 제외). 오른쪽 끝은 표 폭이 본문 폭이라 자동으로 맞는다.
  var m0 = String(rowsXml).match(/<w:tcMar>[\s\S]*?<w:left w:w="(\d+)"/), ind = (!jc && !nested && m0) ? Number(m0[1]) : 0;
  return '<w:tbl><w:tblPr><w:tblW w:w="' + total + '" w:type="dxa"/>' + (jc ? '<w:jc w:val="' + jc + '"/>' : '') + (ind ? '<w:tblInd w:w="' + ind + '" w:type="dxa"/>' : '') + b + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    '<w:tblGrid>' + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' + rowsXml + '</w:tbl>';
}
// 칸 테두리(얇은 선) — _dxCell_ 의 bd 옵션에 넣는다. 구글 문서 변환은 표 전체 테두리를 무시하는 경우가 있어 칸마다 지정한다.
function _dxBd_(color, sz) { return '<w:tcBorders>' + ['top', 'left', 'bottom', 'right'].map(function (k) { return '<w:' + k + ' w:val="single" w:sz="' + (sz || 4) + '" w:space="0" w:color="' + (color || '94A3B8') + '"/>'; }).join('') + '</w:tcBorders>'; }
function _dxRow_(h, cellsXml, split) { return '<w:tr><w:trPr>' + (split ? '' : '<w:cantSplit/>') + '<w:trHeight w:val="' + h + '" w:hRule="atLeast"/></w:trPr>' + cellsXml + '</w:tr>'; }          // split: 줄 한가운데서 쪽이 넘어가도 끊길 수 있게(재사정 보드 본문 줄 — 줄 단위로만 나누면 쪽 아래가 너무 비었다, 2026-11-03)
function _apprLabelsFor_(code) {
  var cap = ''; try { cap = String((getJournalDef(code) || {})['결재상한'] || ''); } catch (e) {}
  var 단계 = ['팀장', '국장', '원장'], upto = (code === '기타회의록') ? 2 : 단계.indexOf(cap);
  var 토큰맵 = { 팀장: '{{결재팀장}}', 국장: '{{결재국장}}', 원장: '{{결재원장}}' }, 라벨들 = ['담당'], 토큰들 = ['{{결재담당}}'];
  for (var k = 0; k <= upto; k++) { 라벨들.push(단계[k]); 토큰들.push(토큰맵[단계[k]]); }
  return { 라벨들: 라벨들, 토큰들: 토큰들 };
}
function _formDocxXml_(code, spec) {
  var FILL = String(_FORM_LABEL_BG_).replace('#', '');
  var LW = 1600, VW = 3320, TOTAL = 9840;                    // 라벨 칸·값 칸 폭(twip, 1pt=20) — 장소·작성자 라벨은 같은 폭·같은 배경색
  var out = '', ap = _apprLabelsFor_(code);
  if (ap.라벨들.length >= 2) {                               // 결재란: 바깥 표 [여백 | 결재 표] (기존 양식과 같은 구조)
    var cw = 1120, innerW = ap.라벨들.length * cw, padW = TOTAL - innerW - 40;
    var innerRows = _dxRow_(480, ap.라벨들.map(function (l) { return _dxCell_(l, { w: cw, fill: FILL, size: 18, align: 'center', mh: 40 }); }).join('')) +
      _dxRow_(880, ap.토큰들.map(function (t) { return _dxCell_(t, { w: cw, size: 18, align: 'center', mh: 40, mv: 40 }); }).join(''));
    var inner = _dxTable_(ap.라벨들.map(function () { return cw; }), innerRows, true, null, null, null, true);
    out += _dxTable_([padW, innerW + 40], _dxRow_(300, _dxCell_('', { w: padW, mh: 0, mv: 0 }) + _dxCell_('', { w: innerW + 40, mh: 20, mv: 20, inner: inner })), false);
  }
  out += _dxPara_('', 20) + _dxPara_(spec.제목, 36, true, 'center') + _dxPara_('', 20);
  var rows = spec.행.map(function (r) {
    var lab = function (t) { return _dxCell_(t, { w: LW, fill: FILL, bold: true, align: 'center' }); };
    if (r.length === 4) return _dxRow_(480, lab(r[0]) + _dxCell_('{{' + r[1] + '}}', { w: VW }) + lab(r[2]) + _dxCell_('{{' + r[3] + '}}', { w: VW }));
    return _dxRow_(480, lab(r[0]) + _dxCell_('{{' + r[1] + '}}', { w: TOTAL - LW, span: 3 }));
  }).join('');
  out += _dxTable_([LW, VW, LW, VW], rows, true) + _dxPara_('', 20);
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="840" w:right="1000" w:bottom="840" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
function _makeFormDocx_(code, spec) {
  var types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  var zip = Utilities.zip([
    Utilities.newBlob(types, 'application/xml', '[Content_Types].xml'),
    Utilities.newBlob(rels, 'application/xml', '_rels/.rels'),
    Utilities.newBlob(_formDocxXml_(code, spec), 'application/xml', 'word/document.xml')], 'form.docx');
  var DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', boundary = 'dx' + Date.now();
  var meta = JSON.stringify({ name: '[일지 양식] ' + String(spec.이름 || spec.제목).replace(/\{\{|\}\}/g, ''), mimeType: 'application/vnd.google-apps.document' });
  var pre = Utilities.newBlob('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary + '\r\nContent-Type: ' + DOCX + '\r\n\r\n').getBytes();
  var post = Utilities.newBlob('\r\n--' + boundary + '--').getBytes();
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: pre.concat(zip.getBytes()).concat(post), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('올리기 ' + res.getResponseCode() + ' ' + String(res.getContentText()).slice(0, 200));
  var id = JSON.parse(res.getContentText()).id;
  return { code: code, 제목: spec.제목, docId: id, url: 'https://docs.google.com/document/d/' + id + '/edit', 참고: '한 줄 배치(칸 합침) 문서' };
}
function 양식_재생성_전체회의록() { return 양식_한종류('전체회의록'); }
function 양식_재생성_기타회의록() { return 양식_한종류('기타회의록'); }

function _styleTable_(t) {
  t.setBorderColor('#9aa5b1');
  t.setBorderWidth(1);
}
function _cellText_(cell, isLabel, size) {
  var p = cell.getChild(0).asParagraph();
  p.setAlignment(isLabel ? DocumentApp.HorizontalAlignment.CENTER : DocumentApp.HorizontalAlignment.LEFT);
  var txt = cell.editAsText();
  txt.setFontFamily(_FORM_FONT_).setFontSize(size).setBold(!!isLabel).setForegroundColor('#000000');
  cell.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(6).setPaddingRight(6);
}

// ── 결재란 블록 (재사용) ─────────────────────────────────────────────────
function _apprBlock_(body, code) {
  var cap = '';
  try { cap = String((getJournalDef(code) || {})['결재상한'] || ''); } catch (e) {}
  var 단계 = ['팀장', '국장', '원장'];
  var upto = (code === '기타회의록') ? 2 : 단계.indexOf(cap);
  var 라벨들 = ['담당'], 토큰들 = ['{{결재담당}}'];
  var 토큰맵 = { 팀장: '{{결재팀장}}', 국장: '{{결재국장}}', 원장: '{{결재원장}}' };
  for (var k = 0; k <= upto; k++) { 라벨들.push(단계[k]); 토큰들.push(토큰맵[단계[k]]); }
  if (라벨들.length < 2) return;
  var innerW = 라벨들.length * 56;
  var wrap = body.appendTable([['', '']]);
  wrap.setBorderWidth(0).setBorderColor('#ffffff');
  wrap.setColumnWidth(0, Math.max(60, 492 - innerW));
  wrap.setColumnWidth(1, innerW);
  var wc0 = wrap.getCell(0, 0), rc = wrap.getCell(0, 1);
  [wc0, rc].forEach(function (c) { c.setPaddingTop(0).setPaddingBottom(0).setPaddingLeft(0).setPaddingRight(0); });
  var appr = rc.appendTable([라벨들, 토큰들]);
  _styleTable_(appr);
  for (var i = 0; i < 라벨들.length; i++) {
    appr.setColumnWidth(i, 56);
    var hc = appr.getCell(0, i);
    hc.setBackgroundColor(_FORM_LABEL_BG_); _cellText_(hc, true, 9);
    var vc = appr.getCell(1, i);
    vc.setPaddingTop(2).setPaddingBottom(2).setPaddingLeft(3).setPaddingRight(3);
    vc.getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    vc.editAsText().setFontFamily(_FORM_FONT_).setFontSize(9).setBold(false).setForegroundColor('#000000');
  }
  appr.getRow(1).setMinimumHeight(44);
  rc.appendParagraph('').editAsText().setFontSize(2);
  var lead = rc.getChild(0);
  if (lead && lead.getType() === DocumentApp.ElementType.PARAGRAPH && lead.asParagraph().getText() === '') lead.removeFromParent();
}

// ── ISP 5종 양식 (섹션 + 라벨/값 + 목표 표) ─────────────────────────────
var _ISP_FORM_ = {
  재사정: {
    제목: '재사정 기록지', dateTok: '{{재사정일}}',
    블록: [
      { sec: '1. 나의 강점과 도움이 필요한 점 (자기점검 보드 참고)' },
      {
        kv: [['나', '{{나}}'], ['활동과 참여 · 강점', '{{활동과참여_강점}}'], ['활동과 참여 · 도움필요', '{{활동과참여_도움필요}}'],
        ['환경요인 · 긍정요인', '{{환경요인_촉진요인}}'], ['환경요인 · 부정요인', '{{환경요인_방해요인}}'],
        ['정신건강 · 강점', '{{정신건강_강점}}'], ['정신건강 · 도움필요', '{{정신건강_도움필요}}'], ['진단', '{{진단}}']]
      },
      { sec: '2. 내가 디자인하고 싶은 삶의 모습' },
      { kv: [['나는 어떤 사람이 되고 싶나요?', '{{삶의목표}}']] },
      { sec: '3. 클럽하우스 회복 요인' },
      { kv: [['클럽하우스에서 나의 회복에 도움이 된다고 생각하는 요인', '{{회복요인}}']] },
      { sec: '4. 올해의 목표 및 계획' },
      { goals: ['욕구', '목표', '계획', '지원필요'] },
      { signature: true }
    ]
  },
  중간평가: {
    제목: '중간평가 기록지', dateTok: '{{평가일}}',
    블록: [
      { sec: '1. 연간 목표 및 계획 점검 (*개인목표 달성률 보드 참고)' },
      {
        kv: [['1) 상반기 동안 목표를 실천하면서 나의 노력으로 잘 해낸 점은 무엇인가요?', '{{상반기잘한점}}'],
        ['2) 상반기 동안 목표를 실천하는 과정에서 방해가 되었거나 어려움을 느낀 점은 무엇인가요?', '{{상반기어려운점}}']]
      },
      { sec: '2. 내가 디자인해온 삶의 모습 돌아보기' },
      {
        kv: [['1) 상반기를 보낸 지금, 나는 나 자신에 대해 어떻게 생각하고 있나요? (10점 척도)\n1 = 부정적 (나는 부족한 점이 많은 사람이다) ~ 10 = 긍정적 (나는 꽤 괜찮은 사람이다)', '{{자기평가눈금}}'],
        ['2) 지금 내가 생각하는 \u2018나\u2019는 어떤 사람인가요?', '{{지금의나}}'],
        ['3) 연초에 바랐던 나의 모습에 얼마나 가까이 도달했나요?\n* 연초에 내가 바랐던 삶의 모습', '{{연초삶의모습}}\n{{연초모습도달체크}}'],
        ['4) 그렇게 생각하는 이유는 무엇인가요?', '{{도달이유}}']]
      },
      { sec: '3. 연간 목표 및 계획 재수립' },
      { goalList: true },
      { kv: [['1) 하반기 목표 달성을 위해 지원이 필요한 점은 무엇인가요?', '{{하반기지원필요}}']] },
      { sec: '4. 직원 피드백' },
      { kv: [['상반기 동안 관찰된 변화, 회원의 의견을 바탕으로 향후 지원 계획 등', '{{직원피드백}}']] },
      { signature: true }
    ]
  },
  월별기록: {
    제목: '월별기록지', dateTok: '{{기록일}}',
    블록: [
      { kv: [['구분', '{{구분}}']] },
      { sec: '1. ' + _instName_() + ' 활동 소감' },
      {
        kv: [['1) 부서활동·일중심일과 소감', '{{활동소감1}}'], ['2) 소그룹 활동 소감', '{{활동소감2}}'],
        ['3) 직원 또는 회원과의 관계 소감', '{{활동소감3}}'], ['4) 아쉬웠던 점', '{{활동소감4}}']]
      },
      { sec: '2. 목표 점검 및 실천 계획' },
      { goals: ['욕구순위', '목표', '계획', '목표 달성도(0~10점)'] },
      { kv: [['이번 달 실천·노력한 점', '{{이번달실천노력}}'], ['다음 달 노력·보완할 점', '{{다음달보완점}}']] },
      { sec: '3. 개인 생활의 변화' },
      { kv: [['일상생활의 변화(증상·약물·주치의·이사·가족 등) / 월별만남에서 나누고 싶은 주제', '{{개인생활변화}}']] },
      { sec: '4. 직원 피드백' },
      { kv: [['회원의 목표 실천 과정에서 관찰된 강점·아쉬운 점·지원 계획 등', '{{직원피드백}}']] },
      { signature: true }
    ]
  },
  연말평가: {
    제목: '연말평가 기록지', dateTok: '{{평가일}}',
    블록: [
      { sec: '1. 자기점검 보드 살펴보기' },
      { kv: [['1) 자기점검 보드를 보며, 올해 나에게 어떤 변화가 있었는지 자유롭게 적어보세요.\n예시 : 올해는 [대인관계, 취업] 영역에서 필요했던 부분들이 잘 채워졌고, [자립] 영역은 부족했어요. 주변의 [취업 서비스] 가 늘어나면서 취업을 유지하는데 도움이 되었습니다.', '{{올해변화}}']] },
      { sec: '2. 내가 디자인해온 삶의 모습 돌아보기' },
      {
        kv: [['1) 올 한 해를 보낸 지금, 나는 나 자신에 대해 어떻게 생각하고 있나요? (10점 척도)\n1 = 부정적 (나는 부족한 점이 많은 사람이다) ~ 10 = 긍정적 (나는 꽤 괜찮은 사람이다)', '{{자기평가눈금}}'],
        ['2) 지금 내가 생각하는 \u2018나\u2019는 어떤 사람인가요?', '{{지금의나}}'],
        ['3) 연초에 바랐던 나의 모습에 얼마나 가까이 도달했나요?\n* 연초에 내가 바랐던 삶의 모습', '{{연초바랐던모습}}\n{{연초모습도달체크}}'],
        ['4) 그렇게 생각하는 이유는 무엇인가요?', '{{도달이유}}']]
      },
      { sec: '3. 연간 목표 및 계획 점검' },
      { goalList: true, title: '1) 연간 목표 달성도 (*개인목표 달성률 보드 참고)' },
      {
        kv: [['2) 회원 종합 소감\n올해를 돌아보며 나의 종합적인 소감이나 느낀 점을 작성해주세요.', '{{회원종합소감}}'],
        ['3) 직원 종합 소감\n올해 회원의 회복 과정을 돌아보며 종합적인 의견을 작성해주세요.', '{{직원종합소감}}']]
      },
      { sec: '4. 미래 희망 계획 (선택)' },
      { kv: [['앞으로 내가 더 이루고 싶거나 도전하고 싶은 것이 있다면 작성해주세요.', '{{미래희망계획}}']] },
      { signature: true }
    ]
  },
  초기면담: {
    제목: '초기면담지', dateTok: '{{면담일}}',
    블록: [
      { sec: 'I. 정보수집 · 1. 개인신상' },
      {
        kv4: [['회원명', '{{회원명}}'], ['함께 방문한 사람', '{{함께방문한사람}}'],
        ['성별', '{{회원_성별}}'], ['생년월일', '{{회원_생년월일}}'],
        ['주소', '{{회원_주소}}', 1],
        ['전화번호', '{{전화번호}}'], ['긴급 연락처', '{{긴급연락처}}'],
        ['신체질환', '{{신체질환}}', 1],
        ['진단명', '{{진단명}}'], ['장애등록 여부', '{{장애등록여부}}'],
        ['병원명', '{{병원명}}'], ['외래빈도', '{{외래빈도}}'],
        ['복용약물', '{{복용약물}}', 1],
        ['학력', '{{학력}}'], ['결혼상태', '{{결혼상태}}'],
        ['경제력', '{{경제력}}'], ['주거상황', '{{주거상황}}'],
        ['주택형태', '{{주택형태}}'], ['가족구성원', '{{주보호자}}'],
        ['의뢰경위', '{{의뢰경위}}', 1]]
      },
      { sec: '2. 병력' },
      {
        kv4: [['Onset 시기', '{{Onset표기}}'], ['첫 치료 시기', '{{첫치료시기}}'],
        ['전구기 (주요 스트레스 요인 및 달라진 모습)', '{{전구기}}', 1],
        ['총 입원 횟수', '{{총입원횟수}}'], ['Insight Level (병식수준)', '{{병식수준}}'],
        ['약물 순응도', '{{약물순응도}}', 1],
        ['재발 유발 요인 및 패턴', '{{재발유발요인}}', 1],
        ['재발 전조 증상', '{{재발전조증상}}', 1],
        ['보호요인 및 지지체계', '{{보호요인및지지체계}}', 1]]
      },
      { kv: [['입원력 (입원 년월 / 병원 / 유형 / 기간)', '{{병력이력}}']] },
      { sec: '3. 물질장애 및 행위중독 / 자살시도력' },
      {
        kv: [['자살시도력 내용', '{{자살시도력내용}}'], ['자살사고 및 계획 내용', '{{자살사고및계획내용}}'],
        ['물질장애 및 행위중독 내용', '{{물질장애및행위중독내용}}'], ['자살위험도에 관한 전반적인 평가', '{{자살위험도평가}}']]
      },
      { sec: '4. 개인력' },
      {
        kv: [['가족 구성 / 형제 관계', '{{가족구성형제관계}}'], ['주요 양육 환경', '{{주요양육환경}}'], ['학령기 적응 수준', '{{학령기적응수준}}'], ['성인기 적응 수준', '{{성인기적응수준}}'],
        ['직업력 / 경제활동 상태 (현재 또는 최근 기준)', '{{직업력경제활동}}'], ['주요 생애 스트레스 사건', '{{주요생애스트레스사건}}'], ['문제상황 대처방식', '{{문제상황대처방식}}']]
      },
      { sec: '5. 가족력' },
      {
        kv: [['가족구성원 (관계 / 성별 / 나이 / 직업 / 동거 / 관계질 / 지지도 / 기타)', '{{가족구성원}}'],
        ['정신과적 가족력 (대상 / 진단)', '{{정신과적가족력}}'], ['가족체계 및 특성 요약', '{{가족체계특성요약}}']]
      }
    ]
  }
};

function _makeIspFormDoc_(code) {
  var spec = _ISP_FORM_[code];
  if (!spec) throw new Error('ISP 양식 정의 없음: ' + code);
  var doc = DocumentApp.create('[일지 양식] ' + spec.제목);
  var body = doc.getBody();
  body.setMarginTop(40).setMarginBottom(40).setMarginLeft(48).setMarginRight(48);
  var first = body.getParagraphs()[0];

  _apprBlock_(body, code);

  var title = body.appendParagraph(spec.제목);
  title.setHeading(DocumentApp.ParagraphHeading.TITLE).setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(17);

  // 머리말 (작성일/회원명/작성자)
  var head = body.appendTable([
    ['작성일', spec.dateTok, '회원명', '{{회원명}}', '작성자', '{{작성자명}}']
  ]);
  _styleTable_(head);
  [0, 2, 4].forEach(function (i) { head.getCell(0, i).setBackgroundColor(_FORM_LABEL_BG_); _cellText_(head.getCell(0, i), true, 9); });
  [1, 3, 5].forEach(function (i) { _cellText_(head.getCell(0, i), false, 9); });
  body.appendParagraph('');

  spec.블록.forEach(function (blk) {
    if (blk.sec) {
      var s = body.appendParagraph(blk.sec);
      s.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(11).setForegroundColor('#000000');
      s.setSpacingBefore(8).setSpacingAfter(2);
    } else if (blk.kv) {
      var t = body.appendTable(blk.kv.map(function (r) { return [r[0], r[1]]; }));
      _styleTable_(t);
      t.setColumnWidth(0, 150);
      for (var r = 0; r < t.getNumRows(); r++) {
        t.getCell(r, 0).setBackgroundColor(_FORM_LABEL_BG_);
        _cellText_(t.getCell(r, 0), true, 9.5);
        _cellText_(t.getCell(r, 1), false, 10);
        t.getRow(r).setMinimumHeight(26);
      }
    } else if (blk.kv4) {
      // 4열 표: [L,V,L,V] 2쌍/행. 세 번째 원소가 1 이면 전폭(L,V,'','')
      var rows4 = [], pend = null;
      blk.kv4.forEach(function (it) {
        if (it[2] === 1) { if (pend) { rows4.push([pend[0], pend[1], '', '']); pend = null; } rows4.push([it[0], it[1], '', '']); }
        else if (!pend) { pend = it; }
        else { rows4.push([pend[0], pend[1], it[0], it[1]]); pend = null; }
      });
      if (pend) rows4.push([pend[0], pend[1], '', '']);
      var t4 = body.appendTable(rows4);
      _styleTable_(t4);
      t4.setColumnWidth(0, 95); t4.setColumnWidth(1, 175); t4.setColumnWidth(2, 95); t4.setColumnWidth(3, 175);
      for (var r4 = 0; r4 < t4.getNumRows(); r4++) {
        [0, 2].forEach(function (ci) {
          var lc = t4.getCell(r4, ci);
          if (lc.getText()) { lc.setBackgroundColor(_FORM_LABEL_BG_); _cellText_(lc, true, 9); }
          else _cellText_(lc, false, 9);
        });
        _cellText_(t4.getCell(r4, 1), false, 9.5);
        _cellText_(t4.getCell(r4, 3), false, 9.5);
        t4.getRow(r4).setMinimumHeight(24);
      }
    } else if (blk.signature) {
      // 서명란 — 직원·회원 서명 이미지(60_pdf.js 가 {{직원서명}} {{회원서명}} 자리에 그림으로 넣는다). 회원이 서명 불가면 그 사유가 글로 들어간다.
      var sgs = body.appendParagraph('서명'); sgs.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(11).setForegroundColor('#000000');
      sgs.setSpacingBefore(10).setSpacingAfter(2);
      var sgt = body.appendTable([['직원 서명', '회원 서명'], ['{{직원서명}}', '{{회원서명}}']]);
      _styleTable_(sgt);
      sgt.setColumnWidth(0, 246); sgt.setColumnWidth(1, 246);
      for (var sc2 = 0; sc2 < 2; sc2++) {
        sgt.getCell(0, sc2).setBackgroundColor(_FORM_LABEL_BG_); _cellText_(sgt.getCell(0, sc2), true, 9.5);
        _cellText_(sgt.getCell(1, sc2), false, 9.5);
        sgt.getCell(1, sc2).getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER);
      }
      sgt.getRow(1).setMinimumHeight(64);
      var sgn = body.appendParagraph('{{서명표기}}');
      sgn.setAlignment(DocumentApp.HorizontalAlignment.RIGHT).setSpacingBefore(2);
      sgn.editAsText().setFontFamily(_FORM_FONT_).setFontSize(8).setForegroundColor('#6b7280');
    } else if (blk.goalList) {
      // 표가 아니라 글머리 목록 — 목표가 있는 만큼만(1~5개) 목표/계획/평가 결과를 풀어쓴다 ({{목표목록}} 은 60_pdf.js 가 채움)
      if (blk.title) { var gt0 = body.appendParagraph(blk.title); gt0.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(10); gt0.setSpacingAfter(2); }
      var gl = body.appendParagraph('{{목표목록}}');
      gl.editAsText().setFontFamily(_FORM_FONT_).setFontSize(10);
      gl.setSpacingAfter(6);
    } else if (blk.goals) {
      var hdr = blk.goals.slice();
      var gr = [hdr];
      for (var gi = 1; gi <= 5; gi++) gr.push([gi + '순위', '{{목표' + gi + '_c2}}', '{{목표' + gi + '_c3}}', '{{목표' + gi + '_c4}}']);
      // c1 은 욕구영역 — 1열에 표시
      for (var gj = 1; gj <= 5; gj++) gr[gj][0] = '{{목표' + gj + '_c1}}';
      var gt = body.appendTable(gr);
      _styleTable_(gt);
      gt.setColumnWidth(0, 90); gt.setColumnWidth(1, 160); gt.setColumnWidth(2, 160); gt.setColumnWidth(3, 80);
      for (var c = 0; c < 4; c++) { gt.getCell(0, c).setBackgroundColor(_FORM_LABEL_BG_); _cellText_(gt.getCell(0, c), true, 9); }
      for (var rr = 1; rr <= 5; rr++) for (var cc = 0; cc < 4; cc++) { _cellText_(gt.getCell(rr, cc), false, 9.5); gt.getRow(rr).setMinimumHeight(24); }
    }
  });

  if (first) first.removeFromParent();
  doc.saveAndClose();
  return { code: code, 제목: spec.제목, docId: doc.getId(), url: doc.getUrl() };
}

// ── 취업장 방문 일지 양식 (방문 1건) ────────────────────────────────────────
function _makeWorkVisitDoc_() {
  var 제목 = '취업장 방문 일지';
  var doc = DocumentApp.create('[일지 양식] ' + 제목);
  var body = doc.getBody();
  body.setMarginTop(40).setMarginBottom(40).setMarginLeft(48).setMarginRight(48);
  var first = body.getParagraphs()[0];

  _apprBlock_(body, '취업장방문');

  var title = body.appendParagraph(제목);
  title.setHeading(DocumentApp.ParagraphHeading.TITLE).setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  title.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(17);
  body.appendParagraph('');

  // 1) 상단 정보 (4열)
  var info = body.appendTable([
    ['취업장', '{{취업장명}}', '취업회원', '{{회원명}}'],
    ['방문일', '{{방문일}}', '방문시간', '{{방문시간}}'],
    ['작성자', '{{작성자명}}', '방문구분', '{{방문구분}}'],
    ['면담대상', '{{면담대상}}', '', '']
  ]);
  _styleTable_(info);
  info.setColumnWidth(0, 85); info.setColumnWidth(1, 175); info.setColumnWidth(2, 90); info.setColumnWidth(3, 145);
  for (var r = 0; r < info.getNumRows(); r++) {
    [0, 2].forEach(function (ci) { info.getCell(r, ci).setBackgroundColor(_FORM_LABEL_BG_); _cellText_(info.getCell(r, ci), true, 9); });
    [1, 3].forEach(function (ci) { _cellText_(info.getCell(r, ci), false, 9.5); });
    info.getRow(r).setMinimumHeight(24);
  }
  body.appendParagraph('');

  // 2) 회원 개인 및 근무 상황 점검 (8항목 × 5점 척도)
  var s1 = body.appendParagraph('1. 회원 개인 및 근무 상황 점검  (1 매우 미흡 … 5 매우 양호)');
  s1.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(11).setForegroundColor('#000000');
  s1.setSpacingAfter(3);
  var 항목 = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계(동료)', '고용주만족도'];
  var 토큰키 = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도'];
  var scRows = [['항 목', '1', '2', '3', '4', '5']];
  항목.forEach(function (nm, i) {
    var k = 토큰키[i];
    scRows.push([nm, '{{척도_' + k + '_1}}', '{{척도_' + k + '_2}}', '{{척도_' + k + '_3}}', '{{척도_' + k + '_4}}', '{{척도_' + k + '_5}}']);
  });
  var sc = body.appendTable(scRows);
  _styleTable_(sc);
  sc.setColumnWidth(0, 150);
  for (var c = 1; c <= 5; c++) sc.setColumnWidth(c, 68);
  for (var rr = 0; rr < sc.getNumRows(); rr++) {
    var lab = rr === 0;
    var c0 = sc.getCell(rr, 0);
    c0.setBackgroundColor(_FORM_LABEL_BG_); _cellText_(c0, true, 9);
    for (var cc = 1; cc <= 5; cc++) {
      var cell = sc.getCell(rr, cc);
      if (rr === 0) { cell.setBackgroundColor(_FORM_LABEL_BG_); _cellText_(cell, true, 9); }
      else { _cellText_(cell, false, 10); cell.getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER); }
    }
    sc.getRow(rr).setMinimumHeight(22);
  }
  body.appendParagraph('');

  // 3) 직업유지 실천목표
  var s2 = body.appendParagraph('2. 직업유지 실천목표');
  s2.editAsText().setFontFamily(_FORM_FONT_).setBold(true).setFontSize(11).setForegroundColor('#000000');
  s2.setSpacingAfter(3);
  var gRows = [['목표 · 계획 · 지원요청사항']];
  for (var gi = 1; gi <= 5; gi++) gRows.push(['{{취업목표' + gi + '_목표}}']);
  var gt = body.appendTable(gRows);
  _styleTable_(gt);
  gt.getCell(0, 0).setBackgroundColor(_FORM_LABEL_BG_); _cellText_(gt.getCell(0, 0), true, 9);
  for (var r2 = 1; r2 <= 5; r2++) { _cellText_(gt.getCell(r2, 0), false, 9.5); gt.getRow(r2).setMinimumHeight(40); }
  body.appendParagraph('');

  // 4) 취업지원내용 · 면담내용
  var s3 = body.appendTable([
    ['[직원] 취업지원내용', '{{[직원] 취업지원내용}}'],
    ['[고용주] 면담 및 지원내용', '{{[고용주] 면담 및 지원내용}}']
  ]);
  _styleTable_(s3);
  s3.setColumnWidth(0, 110);
  for (var r3 = 0; r3 < 2; r3++) {
    s3.getCell(r3, 0).setBackgroundColor(_FORM_LABEL_BG_); _cellText_(s3.getCell(r3, 0), true, 9.5);
    _cellText_(s3.getCell(r3, 1), false, 10); s3.getRow(r3).setMinimumHeight(50);
  }

  if (first) first.removeFromParent();
  doc.saveAndClose();
  return { code: '취업장방문', 제목: 제목, docId: doc.getId(), url: doc.getUrl() };
}

// ISP 5종 양식 생성(항상 최신 코드로 새로 만들고 일지정의 DocID 갱신).
//   코드로 생성하는 초안이라 매번 덮어쓴다. 손으로 다듬은 양식을 쓰려면 다른 DocID 로 교체하면 됨.
// ⚠ 옛 범용 표 양식(_makeIspFormDoc_)으로 5종을 만든다 — 지금 쓰는 새 구조 양식이 아니다. 다시 만들 때는 양식_ISP개편생성()(94_isp_forms2.js)을 쓸 것.
function 양식_ISP생성() {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh), rows = _rows_(sh);
  var out = [];
  Object.keys(_ISP_FORM_).forEach(function (code) {
    var def = rows.filter(function (x) { return x['일지종류코드'] === code; })[0];
    if (!def) { out.push({ code: code, 결과: '일지정의 행 없음' }); return; }
    var 옛 = def['PDF양식DocID'] || '';
    var r = _makeIspFormDoc_(code);
    sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
    if (옛) { try { DriveApp.getFileById(옛).setTrashed(true); } catch (e) {} }  // 옛 초안 정리
    out.push({ code: code, 제목: r.제목, docId: r.docId, url: r.url });
  });
  console.log(JSON.stringify(out, null, 2));
  return out;
}
// 중간평가·연말평가 양식만 다시 만든다(2026-10 양식 개편용 — 다른 ISP 양식은 그대로 둔다). 편집기에서 1회씩 실행.
function _regenIspForm_(code) {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh);
  var def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === code; })[0];
  if (!def) { console.log('일지정의에 ' + code + ' 행이 없습니다.'); return null; }
  var 옛 = def['PDF양식DocID'] || '';
  var r = _makeIspFormDoc_(code);
  sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
  if (옛) { try { DriveApp.getFileById(옛).setTrashed(true); } catch (e) {} }  // 옛 양식은 휴지통으로(복구 가능)
  console.log(JSON.stringify(r, null, 2));
  return r;
}
// ⚠ 2026-11-10: 아래 '…재생성' 이름들은 예전에 _regenIspForm_ → _makeIspFormDoc_(옛 범용 표 양식: 모든 항목이 표라 오른쪽이 쪽 밖으로 나가고 제목 없는 빈 칸 쌍이 남는다)을 불렀다.
//   그 뒤 ISP 양식을 새 구조로 다시 짰는데(94_isp_interview.js·94_isp_cards.js·94_isp_board.js·94_isp_forms2.js) 이 이름들은 그대로 옛 양식을 만들어 새 양식을 덮어쓰는 함정이었다.
//   그래서 같은 이름을 새 양식 생성 함수로 연결했다(이름만 기억하고 실행해도 안전).
function 양식_중간평가재생성() { return 양식_중간평가생성(); }          // 94_isp_forms2.js
function 양식_연말평가재생성() { return 양식_연말평가생성(); }          // 94_isp_forms2.js
function 양식_초기면담재생성() { return 양식_초기면담생성(); }          // 94_isp_interview.js
// 서명란이 들어간 네 양식(월별기록 V1·V2·재사정·중간평가·연말평가)을 새 구조로 한꺼번에 다시 만든다. 편집기에서 1회 실행.
function 양식_서명양식재생성() {
  _requireSuperAdmin_();
  return [양식_재사정보드생성(), 양식_중간평가생성(), 양식_월별기록생성(), 양식_월별기록V2생성(), 양식_연말평가생성()];
}
function 양식_ISP재생성() {
  _requireSuperAdmin_();
  return 양식_ISP개편생성();          // 94_isp_forms2.js — 재사정·중간평가·월별기록 V1/V2·연말평가·초기면담 6종(새 구조)
}

// 하나만 생성 (테스트용). 예: 양식_생성('가정방문')
function 양식_생성(code) {
  _requireSuperAdmin_();
  var r = _makeFormDoc_(code);
  console.log(JSON.stringify(r, null, 2));
  return r;
}

// 편집기 Run 은 인자를 못 넘기므로 무인자 래퍼 제공
function 양식_생성_가정방문() {
  _requireSuperAdmin_();
  var r = _makeFormDoc_('가정방문');
  // 일지정의 가정방문 행에 자동 입력
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh);
  var def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === '가정방문'; })[0];
  if (def) sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
  var res = { docId: r.docId, url: r.url, 일지정의입력: !!def };
  console.log(JSON.stringify(res, null, 2));
  return res;
}


// ============================================================================
// 개별지원 5종 양식을 소그룹 양식과 같은 방식(_makeFormDocx_)으로 다시 만든다 (2026-11-03)
//   소그룹 양식이 보기 좋다는 평가에 맞춰: 칸 제목은 가운데(가로·세로)·굵게·본문과 같은 크기, 일시는 요일 포함, 비어 있는 선택 행은 PDF 에서 지운다.
//   4칸짜리 행(라벨·토큰 2쌍)은 한 줄에 둘을 나란히 둔다. 취업장방문은 구조가 달라 따로(_makeWorkVisitDoc_).
//   편집기에서 양식_개별지원재생성() — 일지정의의 PDF양식DocID 를 새 문서로 바꾸고 옛 문서는 휴지통으로. 최고관리자만. 이미 만든 PDF 는 그대로(새 PDF 부터 새 양식).
// ============================================================================
var _FORM_SPEC2_ = {
  가정방문: { 제목: '가정방문일지', 이름: '가정방문일지',
    행: [['일시', '일시', '작성자', '작성자명'], ['회원명', '회원명', '장소', '장소'], ['방문목적', '방문목적'], ['방문내용', '방문내용'], ['향후계획', '향후계획']],
    선택: ['향후계획'] },
  가족지원: { 제목: '가족지원일지', 이름: '가족지원일지',
    행: [['일시', '일시', '작성자', '작성자명'], ['회원명', '회원명', '가족관계', '가족관계'], ['상담방법', '상담방법', '장소', '장소'], ['지원목적', '지원목적'], ['지원내용', '지원내용'], ['향후계획', '향후계획']],
    선택: ['지원목적', '향후계획'] },
  위기개입: { 제목: '위기개입일지', 이름: '위기개입일지',
    행: [['일시', '일시', '작성자', '작성자명'], ['회원명', '회원명', '위기유형', '위기유형'], ['위기내용', '위기내용'], ['조치내용', '조치내용'], ['향후계획', '향후계획']],
    선택: ['향후계획'] },
  종결사후관리: { 제목: '종결 및 사후관리일지', 이름: '종결 및 사후관리일지',
    행: [['회원명', '회원명', '작성자', '작성자명'], ['종결일', '종결일'], ['종결사유', '종결사유'], ['퇴소후계획', '퇴소후계획'],
      ['1차 지원일', '1차지원일'], ['1차 지원내용', '1차지원내용'], ['2차 지원일', '2차지원일'], ['2차 지원내용', '2차지원내용'], ['3차 지원일', '3차지원일'], ['3차 지원내용', '3차지원내용']],
    선택: ['퇴소후계획', '1차 지원일', '1차 지원내용', '2차 지원일', '2차 지원내용', '3차 지원일', '3차 지원내용'] }
};

// 취업장 방문 일지 — 소그룹 양식과 같은 모양(칸 제목 가운데·굵게·본문과 같은 크기). 점검 제목의 안내 문구는 없앴다(2026-11-03).
function _workVisitDocxXml_() {
  var FILL = String(_FORM_LABEL_BG_).replace('#', ''), LW = 1600, VW = 3320, TOTAL = 9840, out = '', ap = _apprLabelsFor_('취업장방문');
  if (ap.라벨들.length >= 2) {
    var cw = 1120, innerW = ap.라벨들.length * cw, padW = TOTAL - innerW - 40;
    var innerRows = _dxRow_(480, ap.라벨들.map(function (l) { return _dxCell_(l, { w: cw, fill: FILL, size: 18, align: 'center', mh: 40 }); }).join('')) +
      _dxRow_(880, ap.토큰들.map(function (t) { return _dxCell_(t, { w: cw, size: 18, align: 'center', mh: 40, mv: 40 }); }).join(''));
    var inner = _dxTable_(ap.라벨들.map(function () { return cw; }), innerRows, true, null, null, null, true);
    out += _dxTable_([padW, innerW + 40], _dxRow_(300, _dxCell_('', { w: padW, mh: 0, mv: 0 }) + _dxCell_('', { w: innerW + 40, mh: 20, mv: 20, inner: inner })), false);
  }
  out += _dxPara_('', 20) + _dxPara_('취업장 방문 일지', 36, true, 'center') + _dxPara_('', 20);
  var lab = function (t, w) { return _dxCell_(t, { w: w || LW, fill: FILL, bold: true, align: 'center' }); };
  var val = function (t, w, span) { return _dxCell_(t, { w: w || VW, span: span }); };
  var info = _dxRow_(480, lab('취업장') + val('{{취업장명}}') + lab('회원') + val('{{회원명}}')) +
    _dxRow_(480, lab('방문일') + val('{{방문일}}') + lab('방문시간') + val('{{방문시간}}')) +
    _dxRow_(480, lab('작성자') + val('{{작성자명}}') + lab('방문구분') + val('{{방문구분}}')) +
    _dxRow_(480, lab('면담대상') + val('{{면담대상}}', TOTAL - LW, 3));
  out += _dxTable_([LW, VW, LW, VW], info, true) + _dxSec_('1. 회원 개인 및 근무 상황 점검', true);
  var keys = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도'], names = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계(동료)', '고용주만족도'];
  // 점검 8항목 — 한 줄에 두 항목(왼쪽 4개 · 오른쪽 4개)씩 놓아 줄 수를 절반으로. 1~5 칸 중 고른 칸에만 ●.
  var LB = 1500, NW = 684, half = [LB].concat([1, 2, 3, 4, 5].map(function () { return NW; })), scW = half.concat(half);
  var head5 = function () { return lab('항목', LB) + [1, 2, 3, 4, 5].map(function (n) { return lab(String(n), NW); }).join(''); };
  var item5 = function (i) { return lab(names[i], LB) + [1, 2, 3, 4, 5].map(function (n) { return _dxCell_('{{척도_' + keys[i] + '_' + n + '}}', { w: NW, align: 'center' }); }).join(''); };
  var sc = _dxRow_(440, head5() + head5());
  for (var i = 0; i < 4; i++) sc += _dxRow_(440, item5(i) + item5(i + 4));
  out += _dxTable_(scW, sc, true) + _dxSec_('2. 직업유지 실천목표', true);
  // 실천목표 — 재사정·중간평가처럼 목표 · 계획 · 지원요청사항 3열
  var GW = [2100, 5752, 1988], gr = _dxRow_(440, ['목표', '계획', '지원요청사항'].map(function (h, i) { return lab(h, GW[i]); }).join(''));
  for (var g = 1; g <= 5; g++) gr += _dxRow_(560, [['목표', GW[0]], ['계획', GW[1]], ['지원', GW[2]]].map(function (c) { return _dxCell_('{{취업목표' + g + '_' + c[0] + '}}', { w: c[1], align: c[0] === '지원' ? 'center' : 'left' }); }).join(''));
  out += _dxTable_(GW, gr, true) + _dxPara_('', 20);
  var tx = _dxRow_(900, lab('[직원] 취업지원내용', 2000) + val('{{[직원] 취업지원내용}}', TOTAL - 2000)) + _dxRow_(900, lab('[고용주] 면담 및 지원내용', 2000) + val('{{[고용주] 면담 및 지원내용}}', TOTAL - 2000));
  out += _dxTable_([2000, TOTAL - 2000], tx, true) + _dxPara_('', 20);
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="840" w:right="1000" w:bottom="840" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
function 양식_개별지원재생성() {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh), rows = _rows_(sh), out = ['■ 개별지원 양식 다시 만들기'];
  Object.keys(_FORM_SPEC2_).concat(['취업장방문']).forEach(function (code) {
    try {
      var def = rows.filter(function (x) { return x['일지종류코드'] === code; })[0];
      if (!def) { out.push('  ✗ ' + code + ' — 일지정의에 행이 없습니다(건너뜀)'); return; }
      var 옛 = String(def['PDF양식DocID'] || ''), r = code === '취업장방문' ? _dxUploadDoc_(_workVisitDocxXml_(), '[일지 양식] 취업장 방문 일지') : _makeFormDocx_(code, _FORM_SPEC2_[code]);
      sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
      if (옛 && 옛 !== r.docId) { try { DriveApp.getFileById(옛).setTrashed(true); } catch (e2) {} }
      out.push('  ✓ ' + code + ' — ' + r.url);
    } catch (e) { out.push('  ✗ ' + code + ' — ' + e.message); }
  });
  out.push('※ 이미 만든 PDF 는 그대로이고, 새로 만드는 PDF 부터 새 양식입니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}

// 전부 다시 생성 (기존 DocID 덮어쓰기)
function 양식_재생성_전체() {
  _requireSuperAdmin_();
  return 양식_전체생성(true);
}

// 한 종류만 다시 생성 + 일지정의 DocID 갱신 (옛 초안 휴지통). 예: 양식_한종류('취업장방문')
function 양식_한종류(code) {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh);
  var def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === code; })[0];
  if (!def) { var e = { code: code, 결과: '일지정의 행 없음' }; console.log(JSON.stringify(e)); return e; }
  var 옛 = def['PDF양식DocID'] || '';
  var r = _makeFormDoc_(code);
  sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
  if (옛 && 옛 !== r.docId) { try { DriveApp.getFileById(옛).setTrashed(true); } catch (e2) {} }
  console.log(JSON.stringify(r, null, 2));
  return r;
}
function 양식_생성_취업장방문() {
  _requireSuperAdmin_();
  return 양식_한종류('취업장방문');
}

// 전부 생성 + 일지정의 시트 PDF양식DocID 자동 입력
function 양식_전체생성(덮어쓰기) {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의');
  var hm = _headerMap_(sh);
  var rows = _rows_(sh);
  var out = [];
  Object.keys(_FORM_SPEC_).forEach(function (code) {
    var def = rows.filter(function (x) { return x['일지종류코드'] === code; })[0];
    if (!def) { out.push({ code: code, 결과: '일지정의에 행 없음 — 건너뜀' }); return; }
    if (def['PDF양식DocID'] && !덮어쓰기) { out.push({ code: code, 결과: '이미 DocID 있음 — 건너뜀 (양식_전체생성(true) 로 덮어쓰기)' }); return; }
    var r = _makeFormDoc_(code);
    sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
    out.push({ code: code, 제목: r.제목, docId: r.docId, url: r.url, 결과: '생성 + 일지정의 입력 완료' });
  });
  console.log(JSON.stringify(out, null, 2));
  return out;
}
