// ============================================================================
// 취업장방문 월 일지 PDF 양식 (2026-11-16) — 월 일지(95_workvisit_month.js)는 방문이 한 달에 여러 건이라 방문 1건짜리 양식으로 그릴 수 없다.
//   편집기에서 양식_생성_취업장방문월() 을 1회 실행하면 아래 구조의 구글 문서 양식을 만들어 스크립트 속성 PDF_취업장방문월_DocID 에 넣는다(일지정의 시트는 건드리지 않음).
//   renderPdf_(60_pdf.js)가 월 일지 행이면 이 양식을 쓰고, 값은 _prepareWorkVisitMonthPdf_ 가 토큰으로 만들어 넣는다.
//   구조: 결재란 → 제목(년·월) → 정보 표(취업장·회원·취업형태·작성자·계약기간) → 1. 방문 기록(주차별 날짜·시간·구분·면담대상, 최대 6건) →
//         2. 점검 점수 표(방문마다 한 줄 × 8항목 + 평균, 마지막 줄 '첫 방문 대비') → 3. 직업유지 실천목표(목표·계획·지원요청 5줄) → 4. 이달의 취업지원내용·면담내용.
//   빈 줄(방문이 6건보다 적을 때)은 PDF 만들 때 지운다(_pruneWorkVisitMonthRows_).
// ============================================================================
var _WVM_PDF_PROP_ = 'PDF_취업장방문월_DocID';
var _WVM_PDF_KEYS_ = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도'];
var _WVM_PDF_NAMES_ = ['신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달', '동료관계', '고용주만족'];          // 머리 글자가 두 줄로 꺾이지 않게 짧게

function _workVisitMonthDocxXml_() {
  var FILL = String(_FORM_LABEL_BG_).replace('#', ''), LW = 1600, VW = 3320, TOTAL = 9840, out = '', ap = _apprLabelsFor_('취업장방문');
  if (ap.라벨들.length >= 2) {          // 결재란 — 바깥 표 [여백 | 결재 표] (PDF 만들기가 이 구조를 찾는다)
    var cw = 1120, innerW = ap.라벨들.length * cw, padW = TOTAL - innerW - 40;
    var innerRows = _dxRow_(480, ap.라벨들.map(function (l) { return _dxCell_(l, { w: cw, fill: FILL, size: 18, align: 'center', mh: 40 }); }).join('')) +
      _dxRow_(880, ap.토큰들.map(function (t) { return _dxCell_(t, { w: cw, size: 18, align: 'center', mh: 40, mv: 40 }); }).join(''));
    var inner = _dxTable_(ap.라벨들.map(function () { return cw; }), innerRows, true, null, null, null, true);
    out += _dxTable_([padW, innerW + 40], _dxRow_(300, _dxCell_('', { w: padW, mh: 0, mv: 0 }) + _dxCell_('', { w: innerW + 40, mh: 20, mv: 20, inner: inner })), false);
  }
  out += _dxPara_('', 20) + _dxPara_('취업장 방문 일지 ({{년}}년 {{월}}월)', 36, true, 'center') + _dxPara_('', 20);
  var lab = function (t, w, sz) { return _dxCell_(t, { w: w, fill: FILL, bold: true, align: 'center', size: sz || 20 }); };
  var val = function (t, w, span, al) { return _dxCell_(t, { w: w, span: span, align: al }); };
  var info = _dxRow_(480, lab('취업장', LW) + val('{{취업장명}}', VW) + lab('회원', LW) + val('{{회원명}}', VW)) +
    _dxRow_(480, lab('취업형태', LW) + val('{{취업형태}}', VW) + lab('작성자', LW) + val('{{작성자명}}', VW)) +
    _dxRow_(480, lab('계약기간', LW) + val('{{계약기간}}', TOTAL - LW, 3));
  out += _dxTable_([LW, VW, LW, VW], info, true) + _dxSec_('1. 방문 기록', true);
  var AW = [1200, 2000, 2400, 2120, 2120], arows = _dxRow_(440, ['주차', '방문일', '방문시간', '방문구분', '면담대상'].map(function (h, i) { return lab(h, AW[i]); }).join(''));
  for (var n = 1; n <= 6; n++) arows += _dxRow_(440, [['주차', 'center'], ['일', 'center'], ['시간', 'center'], ['구분', 'center'], ['대상', 'center']].map(function (c, i) { return _dxCell_('{{방문' + n + '_' + c[0] + '}}', { w: AW[i], align: c[1] }); }).join(''));
  out += _dxTable_(AW, arows, true) + _dxSec_('2. 회원 개인 및 근무 상황 점검 (1 매우 미흡 ~ 5 매우 양호)', true);
  var BW = [1180].concat(_WVM_PDF_KEYS_.map(function () { return 970; })).concat([900]);          // 주차 | 8항목 | 평균
  var hl = function (t, w, sz) { return _dxCell_(t, { w: w, fill: FILL, bold: true, align: 'center', size: sz, mh: 30 }); };          // 머리 칸은 좌우 여백을 줄여 글자가 꺾이지 않게
  var brows = _dxRow_(500, hl('주차', BW[0], 18) + _WVM_PDF_NAMES_.map(function (h, i) { return hl(h, BW[i + 1], 17); }).join('') + hl('평균', BW[9], 18));
  for (var m = 1; m <= 6; m++) brows += _dxRow_(500, _dxCell_('{{점수' + m + '_주차}}', { w: BW[0], align: 'center', size: 18 }) + _WVM_PDF_KEYS_.map(function (k, i) { return _dxCell_('{{점수' + m + '_' + k + '}}', { w: BW[i + 1], align: 'center', size: 20 }); }).join('') + _dxCell_('{{점수' + m + '_평균}}', { w: BW[9], align: 'center', size: 20 }));
  brows += _dxRow_(500, lab('첫 방문 대비', BW[0], 17) + _WVM_PDF_KEYS_.map(function (k, i) { return _dxCell_('{{대비_' + k + '}}', { w: BW[i + 1], align: 'center', size: 18 }); }).join('') + _dxCell_('{{대비_평균}}', { w: BW[9], align: 'center', size: 18 }));
  out += _dxTable_(BW, brows, true) + _dxSec_('3. 직업유지 실천목표', true);
  var GW = [2100, 5752, 1988], gr = _dxRow_(440, ['목표', '계획', '지원요청사항'].map(function (h, i) { return lab(h, GW[i]); }).join(''));
  for (var g = 1; g <= 5; g++) gr += _dxRow_(560, [['목표', GW[0]], ['계획', GW[1]], ['지원', GW[2]]].map(function (c) { return _dxCell_('{{취업목표' + g + '_' + c[0] + '}}', { w: c[1], align: c[0] === '지원' ? 'center' : 'left' }); }).join(''));
  out += _dxTable_(GW, gr, true) + _dxSec_('4. 이달의 취업지원내용 · 면담내용', true);
  var tx = _dxRow_(900, lab('[직원] 취업지원내용', 2000) + val('{{[직원] 취업지원내용}}', TOTAL - 2000)) + _dxRow_(900, lab('[고용주] 면담 및 지원내용', 2000) + val('{{[고용주] 면담 및 지원내용}}', TOTAL - 2000));
  out += _dxTable_([2000, TOTAL - 2000], tx, true) + _dxPara_('', 20);
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="840" w:right="1000" w:bottom="840" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}

// 편집기에서 1회 — 월 일지 PDF 양식을 만들어 스크립트 속성에 넣는다(다시 실행하면 새로 만들고 옛 양식은 휴지통).
function 양식_생성_취업장방문월() {
  _requireSuperAdmin_();
  var p = PropertiesService.getScriptProperties(), 옛 = p.getProperty(_WVM_PDF_PROP_) || '';
  var r = _dxUploadDoc_(_workVisitMonthDocxXml_(), '[일지 양식] 취업장 방문 일지 (월)');
  p.setProperty(_WVM_PDF_PROP_, r.docId);
  if (옛 && 옛 !== r.docId) { try { DriveApp.getFileById(옛).setTrashed(true); } catch (e) {} }
  Logger.log('만들었습니다: ' + r.url + '\n이제 결재가 끝나는 월 일지부터 이 양식으로 PDF 가 만들어집니다(이미 결재가 끝난 월 일지는 목록에서 PDF 만들기로).');
  return r;
}

// 월 일지 행 → PDF 토큰 값(방문N_*, 점수N_*, 대비_*, 계약기간)
function _prepareWorkVisitMonthPdf_(rowObj) {
  var vs = _wvmVisitsOf_(rowObj), WD = ['일', '월', '화', '수', '목', '금', '토'];
  var md = function (s) { return s ? String(s).slice(5).replace('-', '/') : ''; };
  var dayText = function (s) { if (!s) return ''; var p = String(s).split('-'), d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); return s + '(' + WD[d.getDay()] + ')'; };
  var num = function (x) { var n = Number(x); return n >= 1 && n <= 5 ? n : null; };
  var avg = function (v) { var a = _WVM_PDF_KEYS_.map(function (k) { return num(v[k]); }).filter(function (x) { return x != null; }); return a.length ? String(Math.round(a.reduce(function (s, x) { return s + x; }, 0) / a.length * 10) / 10) : ''; };
  var live = String(rowObj['현재재직중'] || '').toUpperCase() === 'Y';
  rowObj['계약기간'] = (_ymd_(rowObj['계약시작일']) || '') + ' ~ ' + (live ? '현재(재직중)' : (_ymd_(rowObj['계약종료일']) || ''));
  for (var n = 1; n <= 6; n++) {
    var v = vs[n - 1] || null;
    rowObj['방문' + n + '_주차'] = v ? v.방문주차 : ''; rowObj['방문' + n + '_일'] = v ? dayText(v.방문일) : '';
    rowObj['방문' + n + '_시간'] = v && v.방문시작시간 ? v.방문시작시간 + (v.방문종료시간 ? ' ~ ' + v.방문종료시간 : '') : (v ? '' : '');
    rowObj['방문' + n + '_구분'] = v ? v.방문구분 : ''; rowObj['방문' + n + '_대상'] = v ? v.면담대상 : '';
    rowObj['점수' + n + '_주차'] = v ? (v.방문주차 || '') + (v.방문일 ? ' ' + md(v.방문일) : '') : '';
    _WVM_PDF_KEYS_.forEach(function (k) { rowObj['점수' + n + '_' + k] = v ? String(v[k] || '') : ''; });
    rowObj['점수' + n + '_평균'] = v ? avg(v) : '';
  }
  var first = vs[0], last = vs[vs.length - 1];
  var diff = function (a, b) { return a == null || b == null || vs.length < 2 ? '' : (b > a ? '▲ +' + (Math.round((b - a) * 10) / 10) : b < a ? '▼ ' + (Math.round((b - a) * 10) / 10) : '―'); };
  _WVM_PDF_KEYS_.forEach(function (k) { rowObj['대비_' + k] = first ? diff(num(first[k]), num(last[k])) : ''; });
  rowObj['대비_평균'] = first ? diff(avg(first) === '' ? null : Number(avg(first)), avg(last) === '' ? null : Number(avg(last))) : '';
  return vs.length;
}

// 방문이 6건보다 적으면 빈 줄을 지운다 — 방문 기록 표·점수 표의 데이터 줄 중 첫 칸이 빈 줄. 방문이 한 건이면 '첫 방문 대비' 줄도 지운다.
function _pruneWorkVisitMonthRows_(body, visitCount) {
  try {
    body.getTables().forEach(function (tbl) {
      if (tbl.getNumRows() < 3) return;
      var head = tbl.getRow(0).getText();
      var isA = head.indexOf('방문일') >= 0 && head.indexOf('면담대상') >= 0, isB = head.indexOf('신체건강') >= 0 && head.indexOf('평균') >= 0;
      if (!isA && !isB) return;
      for (var r = tbl.getNumRows() - 1; r >= 1; r--) {
        var row = tbl.getRow(r), first = row.getCell(0).getText().trim();
        if (isB && first.indexOf('첫 방문 대비') === 0) { if (visitCount < 2) tbl.removeRow(r); continue; }
        if (!first) tbl.removeRow(r);
      }
    });
  } catch (e) {}
}
