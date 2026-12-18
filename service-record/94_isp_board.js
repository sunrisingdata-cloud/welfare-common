// ============================================================================
// 재사정 기록지 PDF 양식 — 자기점검 보드 배치 (2026-10-27)
//   재사정 입력 화면과 같이 가운데 '나'를 두고 11시 활동과 참여 · 1시 환경요인 · 7시 정신건강 · 5시 진단 이 둘러싼다(옛 양식은 위에 '나', 아래 2×2 표였다).
//   칸을 세로로 합쳐야 해서 워드(.docx)를 코드로 만들어 구글 문서로 변환한다(94_forms.js _dx* 도구). 토큰은 기존 재사정 양식과 같다 — {{나}} {{활동과참여_강점}} … {{진단}} {{삶의목표}} {{회복요인}} {{목표N_c1~c4}} {{직원서명}} {{회원서명}} {{서명표기}} + 결재칸.
//   만들기: 편집기에서 양식_재사정보드생성()  — 재사정 일지정의의 PDF양식DocID 를 새 문서로 바꾸고 옛 양식 문서는 휴지통으로 보낸다.
// ============================================================================
// 큰 제목(1. 2. …) — 11pt 검정 굵게(2026-11-02 사용자: 녹색 12pt 는 본문과 차이가 너무 큼). 질문 10pt 굵게, 답 10pt 보통.
function _dxSec_(t, gap) { return (gap ? _dxPara_('', 20) : '') + '<w:p><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="40"/></w:pPr>' + _dxRun_(t, 22, true) + '</w:p>'; }          // gap: 제목 앞에 빈 줄 한 줄(2026-11-03 재사정 1~4번)
function _reassessDocXml_() {
  var FILL = String(_FORM_LABEL_BG_).replace('#', ''), BLUE = 'DCE8FB', TOTAL = 9840, out = '', ap = _apprLabelsFor_('재사정');
  if (ap.라벨들.length >= 2) {          // 결재란 — 바깥 표 [여백 | 결재 표] (PDF 만들기가 이 구조를 찾는다)
    var cw = 1120, innerW = ap.라벨들.length * cw, padW = TOTAL - innerW - 40;
    var innerRows = _dxRow_(480, ap.라벨들.map(function (l) { return _dxCell_(l, { w: cw, fill: FILL, size: 18, align: 'center', mh: 40 }); }).join('')) + _dxRow_(880, ap.토큰들.map(function (t) { return _dxCell_(t, { w: cw, size: 18, align: 'center', mh: 40, mv: 40 }); }).join(''));
    out += _dxTable_([padW, innerW + 40], _dxRow_(300, _dxCell_('', { w: padW, mh: 0, mv: 0 }) + _dxCell_('', { w: innerW + 40, mh: 20, mv: 20, inner: _dxTable_(ap.라벨들.map(function () { return cw; }), innerRows, true, null, null, null, true) })), false);
  }
  out += _dxPara_('', 20) + _dxPara_('재사정 기록지', 34, true, 'center') + _dxPara_('', 20);
  var hw = [1100, 2000, 1100, 2300, 1100, 2240];          // 머리: 작성일 | 회원명 | 작성자
  var lab = function (t, w) { return _dxCell_(t, { w: w, fill: FILL, size: 20, bold: true, align: 'center' }); };
  out += _dxTable_(hw, _dxRow_(440, lab('작성일', hw[0]) + _dxCell_('{{재사정일}}', { w: hw[1], size: 20 }) + lab('회원명', hw[2]) + _dxCell_('{{회원명}}', { w: hw[3], size: 20 }) + lab('작성자', hw[4]) + _dxCell_('{{작성자명}}', { w: hw[5], size: 20 })), true);
  out += _dxSec_('1. 나의 강점과 도움이 필요한 점', true);
  // (안내 문구 '* 기록 형식은 하이픈…' 은 가이드 글이라 PDF 에 넣지 않는다 — 2026-11-03)
  // 자기점검 보드: 위 줄 = 왼쪽 활동과 참여 · 오른쪽 환경요인(칸을 넓게), 가운데 줄 = '나' 상자(가운데 정렬), 아래 줄 = 왼쪽 정신건강 · 오른쪽 진단(넓게).
  //   입력 화면의 11시·1시·7시·5시 배치는 그대로 두고, 한 영역에 글이 많아도 문서가 좁고 길게 늘어나지 않도록 위·아래 상자를 본문 폭의 절반씩 쓴다. 상자 사이는 빈 칸으로 띄운다.
  var GAP = 300, HW = (TOTAL - GAP) / 2, CW = 3600, HEAD = 'F1F5F9', LINE = '94A3B8';
  // 보드 전체가 한 쪽에 들어가도록 줄 높이·여백을 작게 잡는다(내용이 늘면 칸이 알아서 커진다). 모든 문단에 '다음 문단과 같은 쪽'을 걸어 쪽 중간에서 끊기지 않게 한다.
  // 한 장의 큰 표로 만든다(2026-11-03): 위 표 = 활동과 참여 | 환경요인, 가운데 = '나', 아래 표 = 정신건강 | 진단. 예전엔 칸 안에 상자(표)를 넣어서 구글 문서가 두 상자의 시작 높이를 다르게 그렸다.
  //   같은 표의 같은 줄에 제목 칸을 두면 시작선이 반드시 같다. 진단 값 칸은 두 줄을 세로로 합친다. 칸마다 얇은 선(0.5pt)을 직접 지정한다.
  var LW = 1060, VW = HW - LW, BD = _dxBd_(LINE, 4), BDME = _dxBd_('3F6FE3', 6);
  var ttl = function (t2) { return _dxCell_(t2, { w: HW, span: 2, fill: HEAD, size: 20, bold: true, align: 'center', keep: true, mv: 40, bd: BD }); };
  var lb = function (t2) { return _dxCell_(t2, { w: LW, fill: 'F8FAFC', size: 20, bold: true, align: 'center', mv: 40, bd: BD }); };
  var vl = function (tok) { return _dxCell_(tok, { w: VW, size: 20, mv: 40, bd: BD }); };
  var gp = function (k) { return _dxCell_('', { w: GAP, mh: 0, mv: 0, keep: !!k, size: 2 }); };
  var spacer = _dxPara_('', 6, false, 'left', true);
  var topTable = _dxTable_([LW, VW, GAP, LW, VW],
    _dxRow_(340, ttl('활동과 참여') + gp(true) + ttl('환경요인')) +
    _dxRow_(520, lb('강점') + vl('{{활동과참여_강점}}') + gp() + lb('긍정요인') + vl('{{환경요인_촉진요인}}'), true) +
    _dxRow_(520, lb('도움필요') + vl('{{활동과참여_도움필요}}') + gp() + lb('부정요인') + vl('{{환경요인_방해요인}}'), true), false);
  var meTable = _dxTable_([CW], _dxRow_(340, _dxCell_('나', { w: CW, fill: BLUE, size: 20, bold: true, align: 'center', keep: true, mv: 40, bd: BDME })) + _dxRow_(760, _dxCell_('{{나}}', { w: CW, size: 20, mv: 40, bd: BDME }), true), false, null, null, 'center');
  var dxVal = function (vm) { return _dxCell_(vm === 'restart' ? '{{진단}}' : '', { w: HW, span: 2, size: 20, mv: 40, bd: BD, vm: vm }); };
  var bottomTable = _dxTable_([LW, VW, GAP, LW, VW],
    _dxRow_(340, ttl('정신건강') + gp(true) + ttl('진단')) +
    _dxRow_(520, lb('강점') + vl('{{정신건강_강점}}') + gp() + dxVal('restart'), true) +
    _dxRow_(520, lb('도움필요') + vl('{{정신건강_도움필요}}') + gp() + dxVal('cont'), true), false);
  out += topTable + spacer + meTable + spacer + bottomTable;
  var secBox = function (title, tok) { return _dxSec_(title, true) + _dxP2_(tok, 20, false, 20, 80); };          // 2·3번은 글상자 없이 제목 아래에 글만
  out += secBox('2. 내가 디자인하고 싶은 삶의 모습', '{{삶의목표}}');
  out += secBox('3. 클럽하우스에서 나의 회복에 도움이 된다고 생각하는 요인은 무엇인가요?', '{{회복요인__체크}}');
  out += _dxSec_('4. 올해의 목표 및 계획', true);
  var gw = [1100, 2700, 4000, 2040], gr = _dxRow_(420, ['욕구', '목표', '계획', '지원필요'].map(function (h, i) { return _dxCell_(h, { w: gw[i], fill: FILL, size: 20, bold: true, align: 'center' }); }).join(''));
  for (var g = 1; g <= 5; g++) gr += _dxRow_(520, [1, 2, 3, 4].map(function (c, i) { return _dxCell_('{{목표' + g + '_c' + c + '}}', { w: gw[i], size: 20, align: i === 0 ? 'center' : 'left' }); }).join(''), true);
  out += _dxTable_(gw, gr, true);
  out += _dxSign3_('{{재사정일}}');          // 서명 한 줄(작성일 | 회원 서명 | 직원 서명) — 94_isp_forms2.js
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="760" w:right="1000" w:bottom="760" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
// 워드 문서 XML → 구글 문서로 변환해 올리고 {docId,url} 반환 (_makeFormDocx_ 와 같은 방식)
function _dxUploadDoc_(documentXml, name) {
  var types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  var zip = Utilities.zip([Utilities.newBlob(types, 'application/xml', '[Content_Types].xml'), Utilities.newBlob(rels, 'application/xml', '_rels/.rels'), Utilities.newBlob(documentXml, 'application/xml', 'word/document.xml')], 'form.docx');
  var DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', boundary = 'dx' + Date.now();
  var pre = Utilities.newBlob('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name: name, mimeType: 'application/vnd.google-apps.document' }) + '\r\n--' + boundary + '\r\nContent-Type: ' + DOCX + '\r\n\r\n').getBytes();
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true', { method: 'post', contentType: 'multipart/related; boundary=' + boundary, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: pre.concat(zip.getBytes()).concat(Utilities.newBlob('\r\n--' + boundary + '--').getBytes()), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('올리기 ' + res.getResponseCode() + ' ' + String(res.getContentText()).slice(0, 200));
  var id = JSON.parse(res.getContentText()).id; return { docId: id, url: 'https://docs.google.com/document/d/' + id + '/edit' };
}
function 양식_재사정보드생성() {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh), def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === '재사정'; })[0];
  if (!def) { var e = '일지정의에 재사정 행이 없습니다.'; Logger.log(e); return e; }
  var old = String(def['PDF양식DocID'] || ''), r = _dxUploadDoc_(_reassessDocXml_(), '[일지 양식] 재사정 기록지(보드 배치)');
  sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
  if (old && old !== r.docId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e2) {} }
  var msg = '재사정 양식(보드 배치)을 만들었습니다 → ' + r.url; Logger.log(msg); return msg;
}
