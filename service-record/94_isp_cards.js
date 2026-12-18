// ============================================================================
// 월별기록·중간평가·연말평가 PDF 양식 — 문서형(2026-11-23 개편)
//   표·상자(카드)는 질문마다 상자가 겹쳐 쪽만 길어진다는 평가에 따라, 입력 화면과 같은 글 위계로 바꿨다(표는 목표 표·서명·맨 위 정보 표만 남김):
//     · 큰 제목 = 굵은 진남색 + 파란 밑줄 · 소제목 = 왼쪽 파란 막대 + 굵은 파랑 · 질문 = 굵은 진남색(번호 없이) · 답 = 질문보다 안으로 들여 쓴 본문
//     · 점수(0~10) = 한 줄 막대 '■■■■■■□□□□  6 / 10' + 양끝 뜻 한 줄(`{{키__막대}}`) · 감정 = 고른 것만 한 줄(`{{감정__선택}}`)
//     · 목표별 실천·보완(월별기록 V2) = 목표 이름(굵게) 아래 '- ' 줄(`{{목표실천글}}`·`{{목표보완글}}`)
//   답이 빈 질문은 질문째 지운다(_pruneItemPairs_) · 채우는 쪽: 60_pdf_isp.js `_pdfCards_` · 만들기: 양식_월별기록생성 · 양식_월별기록V2생성 · 양식_중간평가생성 · 양식_연말평가생성
// ============================================================================
var _CD_FILL_ = 'DCE6F7', _CD_LINE_ = '7B8DA8', _CD_IND_ = 200, _CD_T_ = 9840 - 200;          // 표는 질문 글(왼쪽 200twip)의 시작점에 맞춰 안으로 들이고 오른쪽 끝은 본문 끝에 그대로 둔다(2026-11-03)          // 2026-11-03 사용자: 선·색·글자색이 너무 옅다 → 더 진하게
function _cdBd_() { return _dxBd_(_CD_LINE_, 6); }
function _cdGap_(sz) { return _dxPara_('', sz || 12); }          // 표와 표 사이의 작은 빈 문단(없으면 구글 문서가 두 표를 한 표로 합친다)
function _cdTbl_(ws, rows) { return _dxTable_(ws, rows, true).replace('<w:tblInd w:w="160" w:type="dxa"/>', '<w:tblInd w:w="' + (160 + _CD_IND_) + '" w:type="dxa"/>'); }          // 표 시작점을 질문 시작점에 맞춘다
function _cdGoals_(code) {          // 목표 표 — 목표 · 계획 · 목표 달성도(칸 하나에 '점수' + 얇은 10칸 막대, PDF 만들 때 _pdfShadeBars_ 가 채움) [+ 중간·연말평가는 평가 결과 열]. 우선순위 열은 없다.
  //   토큰: {{목표N_c2}} {{목표N_c3}} (목표·계획 — 60_pdf.js 가 채움), {{달성N}} (월별 {{목표N_c4}}), {{결과N}} (중간·연말). 빈 줄은 _pruneEmptyGoalRows_ 가 지운다.
  var eval4 = code === '중간평가' || code === '연말평가', w = eval4 ? [2500, 4040, 2000, 1100] : [2800, 4840, 2000], rows = eval4 ? 8 : 6;
  var hd = eval4 ? ['목표', '계획', '목표 달성도', '평가 결과'] : ['목표', '계획', '목표 달성도'];
  var r = _dxRow_(420, hd.map(function (h, i) { return _dxCell_('', { w: w[i], fill: _CD_FILL_, bd: _cdBd_(), mv: 70, mh: i === 0 ? 160 : 100, raw: _dxP3_(h, { size: 20, bold: true, color: '111827', align: 'center', keep: true }) }); }).join(''));
  for (var g = 1; g <= rows; g++) {
    var toks = ['{{목표' + g + '_c2}}', '{{목표' + g + '_c3}}', eval4 ? '{{달성' + g + '}}' : '{{목표' + g + '_c4}}'].concat(eval4 ? ['{{결과' + g + '}}'] : []);
    r += _dxRow_(560, toks.map(function (t, i) { return _dxCell_('', { w: w[i], bd: _cdBd_(), mv: 90, mh: i === 0 ? 160 : 120, raw: _dxP3_(t, { size: 20, before: 20, after: 80, bold: eval4 && i === 3, align: i >= 2 ? 'center' : 'left' }) }); }).join(''));
  }
  return _cdTbl_(w, r) + _cdGap_();
}
function _cdSign_(dateTok) {          // 작성일 | 회원 서명 | 직원 서명 — 다른 카드 표와 같은 시작점(안쪽 200)·폭
  var w = [2300, 3670, 3670], lab = function (t, wd, first) { return _dxCell_('', { w: wd, fill: String(_FORM_LABEL_BG_).replace('#', ''), bd: _cdBd_(), mv: 80, mh: first ? 160 : 120, raw: _dxP3_(t, { size: 20, bold: true, color: '111827', align: 'center', keep: true }) }); };
  var val = function (t, wd, first, sz) { return _dxCell_('', { w: wd, bd: _cdBd_(), mv: 60, mh: first ? 160 : 120, raw: _dxP3_(t, { size: sz || 20, align: 'center' }) }); };
  return _dxPara_('', 20) + _cdTbl_(w, _dxRow_(400, lab('작성일', w[0], true) + lab('회원 서명', w[1]) + lab('직원 서명', w[2])) + _dxRow_(1100, val(dateTok, w[0], true, 20) + val('{{회원서명}}', w[1]) + val('{{직원서명}}', w[2])));
}

// 문서형 글 조각 — 큰 제목·소제목·질문·답. o: {size(half-pt), bold, color, before, after, left(twip), keep, bdBottom(색), bdLeft(색), line}
function _ddP_(text, o) {
  var run = _dxRun_(text, o.size, !!o.bold); if (o.color) run = run.replace('<w:sz ', '<w:color w:val="' + o.color + '"/><w:sz ');
  var bd = (o.bdBottom ? '<w:bottom w:val="single" w:sz="10" w:space="2" w:color="' + o.bdBottom + '"/>' : '') + (o.bdLeft ? '<w:left w:val="single" w:sz="18" w:space="6" w:color="' + o.bdLeft + '"/>' : '');
  return '<w:p><w:pPr>' + (o.keep ? '<w:keepNext/>' : '') + (bd ? '<w:pBdr>' + bd + '</w:pBdr>' : '') +
    '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after || 0) + '"' + (o.line ? ' w:line="' + o.line + '" w:lineRule="auto"' : '') + '/>' + (o.left ? '<w:ind w:left="' + o.left + '"/>' : '') + '</w:pPr>' + (text === '' ? '' : run) + '</w:p>';
}
function _ddNoNum_(t) { return String(t == null ? '' : t).replace(/^\s*(?:\(\d+\)|\d+\))\s*/, ''); }          // 질문·소제목 앞 번호('1)'·'(1)')는 입력 화면처럼 뺀다(큰 제목 '1.' 은 남김)
function _ddSec_(t) { return _ddP_(t, { size: 22, bold: true, color: '1B2B66', before: 320, after: 100, keep: true, bdBottom: '3F6FE3' }); }
function _ddSub_(t, afterSec) { return _ddP_(_ddNoNum_(t), { size: 21, bold: true, color: '2F55C4', before: afterSec ? 100 : 200, after: 60, keep: true, left: 240, bdLeft: '3F6FE3' }); }
function _ddQ_(t) { return _ddP_(_ddNoNum_(t), { size: 20, bold: true, color: '1B2B66', before: 150, after: 30, keep: true, left: 200 }); }
function _ddA_(tok) { return _ddP_(tok, { size: 20, before: 0, after: 40, left: 400, line: 336 }); }
function _ispCardXml_(code) {          // code: '월별기록'(V1) | '월별기록V2' | '중간평가' | '연말평가'
  var cfg = _ISP_DOC2_[code], FILL = String(_FORM_LABEL_BG_).replace('#', ''), out = _dxPara_('', 20) + _dxPara_(cfg.title, 34, true, 'center') + _dxPara_('', 20);
  var lab = function (t, w) { return _dxCell_(t, { w: w, fill: FILL, size: 20, bold: true, align: 'center' }); }, LW = 1300, VW = 3620;
  out += _dxTable_([LW, VW, LW, VW], cfg.header.map(function (h) { return _dxRow_(440, lab(h[0], LW) + _dxCell_(h[1], h[2] ? { w: VW, size: 20 } : { w: VW + LW + VW, span: 3, size: 20 }) + (h[2] ? lab(h[2], LW) + _dxCell_(h[3], { w: VW, size: 20 }) : '')); }).join(''), true);
  var prevSec = false;
  cfg.blocks.forEach(function (b) {
    var wasSec = prevSec; prevSec = !!b.sec;
    if (b.sec) out += _ddSec_(b.sec);
    else if (b.sub) out += _ddSub_(b.sub, wasSec);
    else if (b.goalsDyn) out += _cdGoals_(code);
    else if (b.sign3) out += _cdSign_(b.sign3);
    else if (b.signature) out += _ddSec_('서명');
    else if (b.items) b.items.forEach(function (it) {
      var q = it[0], tok = it[1], m;
      if ((m = tok.match(/^\{\{(.+?)__눈금\}\}$/))) tok = '{{' + m[1] + '__막대}}';          // 점수 — 한 줄 막대
      else if (/^\{\{(.+?)__표\}\}$/.test(tok)) tok = tok.replace('__표}}', '__선택}}');          // 감정 — 고른 것만 한 줄
      else if (tok === '{{목표실천표}}') tok = '{{목표실천글}}';
      else if (tok === '{{목표보완표}}') tok = '{{목표보완글}}';
      out += (q ? _ddQ_(q) : '') + (q ? _ddA_(tok) : _ddP_(tok, { size: 20, before: 60, after: 40, left: 200, line: 336 }));
    });
  });
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="760" w:right="1000" w:bottom="760" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
