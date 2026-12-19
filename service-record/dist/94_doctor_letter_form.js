// ============================================================================
// 주치의 연락 편지 PDF (2026-11-19, 사용자 확정 양식 두 가지)
//   · 간단한 편지(2026년 작성분): 직원 글만 — "○○○ 선생님께 / 인사 / [연도]년 활동 내용 / 요청사항 / 날짜·드림(오른쪽)".
//   · 인포그래픽 편지(2027년 이후): 위 구성 + 올해 회복 활동 카드(이용 시간·일중심의일과·소그룹·재사정 목표 달성률) + 신체건강 카드(인바디·혈압·혈액) + 자동 요약 글 + 직원 글(소제목 없음).
//   양식 문서를 미리 만들어 두고 글자를 바꿔 끼우는 방식이 아니라, **PDF 를 만들 때마다 그 편지의 숫자로 문서 XML 을 직접 조립해 임시 구글 문서로 올린 뒤 PDF 로 바꾸고 임시 문서를 지운다**
//   (막대 길이·칸 색이 편지마다 달라서). 그래서 편집기에서 만들어 둘 양식 문서가 없다. 막대는 60_pdf_isp.js 의 달성도 막대처럼 글자 '▬' 의 색 두 가지로 그린다.
//   renderPdf_(60_pdf.js)가 주치의연락이면 _dlRenderPdf_ 로 넘긴다. 값은 제출 때 저장한 편지데이터JSON(없으면 지금 계산 — 옛 기록은 간단한 편지).
// ============================================================================
var _DLF_W_ = 9180, _DLF_INK_ = '2B3350', _DLF_SUB_ = '6B7491', _DLF_ACC_ = '3F6FE3', _DLF_CARD_ = 'F2F6FD';
function _dlfRun_(text, o) {
  o = o || {};
  var f = typeof _DX_FONT_ !== 'undefined' ? _DX_FONT_ : 'Malgun Gothic';
  return '<w:r><w:rPr><w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:eastAsia="' + f + '" w:cs="' + f + '"/>' + (o.bold ? '<w:b/>' : '') + '<w:color w:val="' + (o.color || _DLF_INK_) + '"/><w:sz w:val="' + (o.size || 21) + '"/><w:szCs w:val="' + (o.size || 21) + '"/></w:rPr><w:t xml:space="preserve">' + _dxEsc_(text) + '</w:t></w:r>';
}
// 문단. runs = 이미 만든 run XML(또는 글자). o: align, before, after, line(240=한 줄), keep, bar(왼쪽 파란 막대), left
function _dlfPR_(runs, o) {          // runs = 이미 만든 run XML(_dlfRun_ 결과)만 — 직원 글은 _dlfP_ 로(늘 글자로 처리)
  o = o || {};
  return '<w:p><w:pPr>' + (o.keep ? '<w:keepNext/>' : '') + (o.bar ? '<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="' + _DLF_ACC_ + '"/></w:pBdr>' : '') +
    '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after || 0) + '"' + (o.line ? ' w:line="' + o.line + '" w:lineRule="auto"' : '') + '/>' + (o.left ? '<w:ind w:left="' + o.left + '"/>' : '') + '<w:jc w:val="' + (o.align || 'left') + '"/></w:pPr>' +
    runs + '</w:p>';
}
function _dlfP_(text, o) { return _dlfPR_(_dlfRun_(text, o), o); }          // 2026-12-06 보안 — 글이 '<w:r>'로 시작해도 XML 로 넣지 않는다
function _dlfLines_(text) { return String(text == null ? '' : text).split(/\n+/).map(function (x) { return x.trim(); }).filter(String); }
function _dlfBody_(text) { return _dlfLines_(text).map(function (t) { return _dlfP_(t, { size: 21, after: 0, line: 384 }); }).join(''); }
function _dlfHead_(t) { return _dlfP_(t, { size: 22, bold: true, bar: true, before: 300, after: 120, keep: true, left: 160 }); }
// 칸 하나(테두리 없음) — raw 안에 문단·표 XML
function _dlfCell_(w, raw, o) {
  o = o || {};
  if (raw && /<\/w:tbl>$/.test(raw)) raw += _dlfP_('', { size: 4 });          // 칸은 문단으로 끝나야 한다(표로 끝나면 변환이 틀어질 수 있다)
  return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (o.span ? '<w:gridSpan w:val="' + o.span + '"/>' : '') + (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : '') + '<w:vAlign w:val="' + (o.va || 'top') + '"/>' +
    '<w:tcMar><w:top w:w="' + (o.mt == null ? 0 : o.mt) + '" w:type="dxa"/><w:left w:w="' + (o.ml == null ? 0 : o.ml) + '" w:type="dxa"/><w:bottom w:w="' + (o.mb == null ? 0 : o.mb) + '" w:type="dxa"/><w:right w:w="' + (o.mr == null ? 0 : o.mr) + '" w:type="dxa"/></w:tcMar></w:tcPr>' + (raw || _dlfP_('', { size: 4 })) + '</w:tc>';
}
function _dlfRow_(cells, h) { return '<w:tr><w:trPr><w:cantSplit/>' + (h ? '<w:trHeight w:val="' + h + '" w:hRule="atLeast"/>' : '') + '</w:trPr>' + cells + '</w:tr>'; }
function _dlfTable_(widths, rows) {
  var total = widths.reduce(function (a, c) { return a + c; }, 0);
  return '<w:tbl><w:tblPr><w:tblW w:w="' + total + '" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (k) { return '<w:' + k + ' w:val="nil"/>'; }).join('') + '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
    widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>' + rows + '</w:tbl>';
}
function _dlfSp_(h) { return _dlfP_('', { size: 4, after: h || 0 }); }
// '▬' 막대 — 채운 칸은 color, 나머지는 rest
function _dlfBar_(filled, total, color, rest) {
  var k = Math.max(0, Math.min(total, Math.round(filled * total))), a = new Array(k + 1).join('▬'), b = new Array(total - k + 1).join('▬');
  return '<w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr>' + (a ? _dlfRun_(a, { size: 18, color: color }) : '') + (b ? _dlfRun_(b, { size: 18, color: rest }) : '') + '</w:p>';
}
function _dlfFmt_(n) { return n == null ? '' : String(Math.round(n * 10) / 10); }
function _dlfMd_(ymd) { var p = String(ymd || '').split('-'); return p.length >= 3 ? Number(p[1]) + '월 ' + Number(p[2]) + '일' : ''; }
function _dlfMix_(a, b, t) { var A = [0, 2, 4].map(function (i) { return parseInt(a.substr(i, 2), 16); }), B = [0, 2, 4].map(function (i) { return parseInt(b.substr(i, 2), 16); }); return A.map(function (x, i) { var v = Math.round(x + (B[i] - x) * t).toString(16); return v.length < 2 ? '0' + v : v; }).join('').toUpperCase(); }
function _dlfDate_(ymd) { var p = String(ymd || '').slice(0, 10).split('-'); return p.length === 3 && p[0] ? p[0] + '년 ' + Number(p[1]) + '월 ' + Number(p[2]) + '일' : ''; }

// ── 요약 문장(정해진 틀, 화면 index.html _dlSummary 와 같은 문장) ───────────────────────────────
function _dlJosa_(word, a, b) { var c = String(word).trim().slice(-1).charCodeAt(0); return (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0) ? a : b; }
function _dlSummaryText_(d) {
  var out = [];
  if (d.목표 && d.목표.목록.length) {
    var g = d.목표.목록;
    out.push('재사정에서 세운 올해 목표 ' + g.length + '가지의 평균 달성도는 ' + d.목표.평균 + '%입니다. ' + g.map(function (x) { return '‘' + x.목표 + '’' + _dlJosa_(x.목표.replace(/[’\'”"]/g, ''), '은', '는') + ' ' + x.달성률 + '%'; }).join(', ') + '까지 이루었습니다.');
  }
  var h = d.건강;
  if (h) {
    var part = [], mo = function (y) { return Number(String(y).slice(5, 7)); };
    if (h.측정횟수 > 1) {
      var eu = function (m) { return m.단위 === 'kg' ? '으로' : m.단위 === '%' ? '로' : ('036'.indexOf(String(_dlfFmt_(m.최근값)).slice(-1)) !== -1 ? '으로' : '로'); };
      var bits = h.체성분.map(function (m) {
        var w = m.명 + _dlJosa_(m.명, '은', '는'), a = _dlfFmt_(m.첫값) + m.단위, b = _dlfFmt_(m.최근값) + m.단위;
        if (m.차이 === 0) return w + ' ' + a + '에서 변하지 않았고';
        return w + ' ' + a + '에서 ' + b + eu(m) + ' ' + _dlfFmt_(Math.abs(m.차이)) + m.단위 + ' ' + (m.차이 < 0 ? '줄었고' : '늘었고');
      });
      bits[bits.length - 1] = bits[bits.length - 1].replace(/고$/, '습니다.');
      part.push('신체 건강은 올해 ' + mo(h.첫측정일) + '월부터 ' + mo(h.최근측정일) + '월까지 인바디를 ' + h.측정횟수 + '차례 측정하였습니다. ' + bits.join(', '));
    } else part.push('올해 ' + _dlfMd_(h.최근측정일) + '에 인바디를 측정하였고, ' + h.체성분.map(function (m) { return m.명 + ' ' + _dlfFmt_(m.최근값) + m.단위; }).join(', ') + '였습니다.');
    if (h.혈압) part.push(_dlfMd_(h.혈압.일) + ' 혈압은 ' + h.혈압.수축 + '/' + h.혈압.이완 + 'mmHg' + (h.혈압.맥박 != null ? ', 맥박은 분당 ' + h.혈압.맥박 + '회' : '') + '입니다.');
    if (h.혈액) part.push(_dlfMd_(h.혈액.일) + ' 혈액검사 결과는 ' + h.혈액.항목.map(function (x) { return x.명 + ' ' + _dlfFmt_(x.값) + (x.단위 ? (x.단위 === '%' ? '%' : x.단위) : ''); }).join(', ') + '입니다.');
    out.push(part.join(' '));
  }
  return out;
}

function _dlfWrap_(body) {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1361" w:bottom="1000" w:left="1361" w:header="0" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
// 맺음(2026-12-05 사용자 요청) — 줄 간격은 글 길이와 상관없이 그대로. 날짜·보내는 사람은
//   foot: 쪽 맨 아래(바닥글, _dlfFooter_)에 둔다 — 본문과 사이는 빈 공간. body: 한 쪽을 넘을 때 본문 끝에서 빈 줄 5개 뒤에 이어 쓴다.
function _dlfBy_(who) { return _instName_() + ' ' + (who.이름 || '○○○') + ' ' + (who.호칭 || '') + ' 드림'; }
function _dlfClose_(who, dateTxt, rightAlign, mode) {
  var al = rightAlign ? 'right' : 'left', out = _dlfP_('늘 건강하시기를 바랍니다.', { size: 21, after: 0, line: 384 });
  if (mode !== 'body') return out;
  for (var i = 0; i < 5; i++) out += _dlfP_('', { size: 21, line: 384, keep: true });
  return out + (dateTxt ? _dlfP_(dateTxt, { size: 20, color: _DLF_SUB_, after: 0, align: al, keep: true }) : '') + _dlfP_(_dlfBy_(who), { size: 22, bold: true, before: dateTxt ? 40 : 0, after: 0, align: al });
}
// 한 쪽짜리 편지 — 날짜·보내는 사람을 바닥글(쪽 아래 고정)에 쓴다. 바닥글은 업로드한 문서에 DocumentApp 으로 붙인다(문서 XML 만 올리는 방식이라).
function _dlfFooter_(docId, who, dateTxt, rightAlign) {
  var doc = DocumentApp.openById(docId), ft = doc.addFooter(), f = typeof _DX_FONT_ !== 'undefined' ? _DX_FONT_ : 'Malgun Gothic';
  var al = rightAlign ? DocumentApp.HorizontalAlignment.RIGHT : DocumentApp.HorizontalAlignment.LEFT;
  var put = function (p, text, size, bold, color, before) {
    p.setText(text); p.setAlignment(al).setSpacingBefore(before).setSpacingAfter(0).setLineSpacing(1);
    p.editAsText().setFontFamily(f).setFontSize(size).setBold(bold).setForegroundColor(color);
  };
  var first = ft.getParagraphs()[0] || ft.appendParagraph('');
  if (dateTxt) { put(first, dateTxt, 10, false, '#' + _DLF_SUB_, 0); put(ft.appendParagraph(' '), _dlfBy_(who), 11, true, '#' + _DLF_INK_, 2); }
  else put(first, _dlfBy_(who), 11, true, '#' + _DLF_INK_, 0);
  doc.saveAndClose();
}
// PDF 쪽 수(쪽 객체 수 — 못 세면 0 → 본문 끝에 이어 쓰는 방식으로)
function _dlfPages_(blob) {
  try { var m = blob.getDataAsString('ISO-8859-1').match(/\/Type\s*\/Page(?![a-zA-Z])/g); return m ? m.length : 0; } catch (e) { return 0; }
}

// ── 간단한 편지 ────────────────────────────────────────────────────────────────────────────
function _dlPlainDocXml_(d, 내용, 요청, 일시, mode) {
  var name = _dlPlainName_(d.회원명) || '○○○', ho = d.회원호칭 || '님', yr = String(일시 || '').slice(0, 4) || d.연도, who = d.작성자 || {};
  var out = _dlfP_((d.주치의 || '주치의') + ' 선생님께', { size: 23, bold: true, after: 200 }) +
    _dlfP_('안녕하세요.', { size: 21, line: 384 }) +
    _dlfPR_(_dlfRun_(_instName_() + '입니다. ', { size: 21 }) + _dlfRun_(name, { size: 21, bold: true }) + _dlfRun_(ho + '과 관련하여 아래와 같이 연락드립니다.', { size: 21 }), { line: 384, after: 60 }) +
    _dlfHead_(yr + '년 활동 내용') + _dlfBody_(내용);
  if (_dlfLines_(요청).length) out += _dlfHead_('요청사항') + _dlfBody_(요청);
  out += _dlfClose_(who, _dlfDate_(일시), true, mode);
  return _dlfWrap_(out);
}

// ── 인포그래픽 편지 ─────────────────────────────────────────────────────────────────────────
function _dlfCard_(title, blocks) {          // blocks: 문단·표 XML 문자열 배열. 카드 = 바탕색 한 칸짜리 표(블록마다 한 줄 — 쪽 중간에서 끊기지 않게)
  var rows = _dlfRow_(_dlfCell_(_DLF_W_, _dlfP_(title, { size: 19, bold: true, color: _DLF_ACC_, keep: true }), { fill: _DLF_CARD_, ml: 300, mr: 300, mt: 240, mb: 80 }));
  blocks.forEach(function (b, i) { rows += _dlfRow_(_dlfCell_(_DLF_W_, b, { fill: _DLF_CARD_, ml: 300, mr: 300, mt: 60, mb: i === blocks.length - 1 ? 220 : 100 })); });
  return _dlfTable_([_DLF_W_], rows) + _dlfSp_(160);
}
function _dlfLabel_(t, sub) { return _dlfPR_(_dlfRun_(t, { size: 19, bold: true }) + (sub ? _dlfRun_('   ' + sub, { size: 17, color: _DLF_SUB_ }) : ''), { after: 70, keep: true }); }
function _dlfBig_(val, unit, cap) { return _dlfPR_(_dlfRun_(val, { size: 36, bold: true, color: _DLF_ACC_ }) + (unit ? _dlfRun_(unit, { size: 19 }) : ''), { after: 0 }) + _dlfP_(cap, { size: 16, color: _DLF_SUB_ }); }
function _dlfRankCol_(arr, barColor) {
  var mx = Math.max.apply(null, arr.map(function (x) { return x.횟수; }).concat([1])), W = [380, 2600, 780];
  return _dlfTable_(W, arr.map(function (x, i) {
    return _dlfRow_(_dlfCell_(W[0], _dlfP_(String(i + 1), { size: 19, bold: true, color: barColor })) + _dlfCell_(W[1], _dlfP_(x.명, { size: 19, after: 0 }) + _dlfBar_(x.횟수 / mx, 18, barColor, 'E3E8F1')) + _dlfCell_(W[2], _dlfP_(x.횟수 + '회', { size: 18, color: _DLF_SUB_, align: 'right' })));
  }).join(''));
}
function _dlRichDocXml_(d, 내용, 요청, 일시, mode) {
  var name = _dlPlainName_(d.회원명) || '○○○', ho = d.회원호칭 || '님', who = d.작성자 || {}, out = '';
  out += _dlfP_((d.주치의 || '주치의') + ' 선생님께', { size: 23, bold: true, after: 200 }) +
    _dlfP_('안녕하세요.', { size: 21, line: 384 }) +
    _dlfPR_(_dlfRun_('선생님께서 의뢰해 주신 ', { size: 21 }) + _dlfRun_(name, { size: 21, bold: true }) + _dlfRun_(ho + '의 회복의 과정을, ', { size: 21 }) + _dlfRun_(name, { size: 21, bold: true }) + _dlfRun_(ho + '의 ', { size: 21 }) + _dlfRun_(d.연도 + '년', { size: 21, bold: true }) + _dlfRun_(' 회복 목표와 ' + _instName_() + '에서의 활동 내용을 요약하여 알려 드립니다.', { size: 21 }), { line: 384, after: 120 });
  var at = d.이용, bizs = d.일과 || [], sgs = d.소그룹 || [], g = d.목표, h = d.건강, curMo = Number(String(d.기준일 || '').slice(5, 7)) || 12, blocks = [];
  if (at) {
    var hm = at.하루평균분 != null ? { v: Math.floor(at.하루평균분 / 60) + '시간 ' + (at.하루평균분 % 60) + '분' } : null;
    var sw = [1900, 2700, 1900, 2000];
    var stats = _dlfTable_(sw, _dlfRow_(_dlfCell_(sw[0], _dlfBig_(String(at.주평균일), '일', '주 평균 이용')) + _dlfCell_(sw[1], hm ? _dlfBig_(hm.v, '', '하루 평균') : '') + _dlfCell_(sw[2], _dlfBig_(String(at.누적시간), '시간', '올해 누적')) + _dlfCell_(sw[3], '')));
    var mx = Math.max.apply(null, at.월별시간.concat([1])), cw = 640, mw = []; for (var i = 0; i < 12; i++) mw.push(cw);
    var lab = '', val = '';
    for (var k = 0; k < 12; k++) {
      var v = at.월별시간[k] || 0, on = (k + 1 === curMo), fill = on ? _DLF_ACC_ : (v ? _dlfMix_('E8EEFB', '8FB0EE', v / mx) : 'F5F7FB');
      lab += _dlfCell_(cw, _dlfP_(String(k + 1), { size: 14, color: _DLF_SUB_, align: 'center' }));
      val += _dlfCell_(cw, _dlfP_(k + 1 > curMo ? '' : String(Math.round(v)), { size: 15, align: 'center', color: on ? 'FFFFFF' : _DLF_INK_ }), { fill: fill, mt: 50, mb: 50 });
    }
    blocks.push(_dlfLabel_(_instName_() + ' 이용 시간', String(at.기간시작).replace(/-0?/g, '.') + ' ~ ' + String(at.기간끝).slice(5).replace(/-0?/g, '.').replace(/^\./, '') + ' · 월별 이용 시간(시간)') + stats + _dlfSp_(80) + _dlfTable_(mw, _dlfRow_(lab) + _dlfRow_(val)));
  }
  if (bizs.length || sgs.length) {
    blocks.push(_dlfTable_([4150, 480, 3950], _dlfRow_(
      _dlfCell_(4150, bizs.length ? _dlfLabel_('주로 참여한 일중심의일과', '참여 횟수') + _dlfRankCol_(bizs, '7FA6E6') : '') + _dlfCell_(480, '') + _dlfCell_(3950, sgs.length ? _dlfLabel_('주로 참여한 소그룹 활동', '참여 횟수') + _dlfRankCol_(sgs, '5DBDB3') : ''))));
  }
  if (g) {
    var gw = [2000, 6280], gl = '';
    g.목록.forEach(function (x) {
      gl += _dlfTable_([5300, 980], _dlfRow_(_dlfCell_(5300, _dlfP_(x.목표, { size: 18, after: 0 })) + _dlfCell_(980, _dlfP_(x.달성률 + '%', { size: 18, color: _DLF_SUB_, align: 'right' })))) + _dlfBar_(x.달성률 / 100, 36, 'B9AFF0', 'E6E3FA');
    });
    blocks.push(_dlfLabel_('재사정 목표 달성률', d.연도 + '년 재사정 기준') + _dlfTable_(gw, _dlfRow_(_dlfCell_(gw[0], _dlfBig_(g.평균 + '%', '', '평균 달성도'), { va: 'center' }) + _dlfCell_(gw[1], gl))));
  }
  if (blocks.length) out += _dlfCard_(d.연도 + '년 회복 활동 한눈에 보기', blocks);
  if (h) {
    var hb = [], tw = [2070, 2070, 2070, 2070];
    var mo = function (y) { return Number(String(y).slice(5, 7)); };
    var tiles = h.체성분.map(function (m) {
      var ch = m.값들.length > 1 ? mo(h.첫측정일) + '월 ' + _dlfFmt_(m.첫값) + ' · ' + (m.차이 > 0 ? '+' : m.차이 < 0 ? '−' : '') + _dlfFmt_(Math.abs(m.차이)) : '';
      return _dlfCell_(2070, _dlfP_(m.명, { size: 17, color: _DLF_SUB_ }) + _dlfPR_(_dlfRun_(_dlfFmt_(m.최근값), { size: 30, bold: true, color: _DLF_ACC_ }) + (m.단위 ? _dlfRun_(m.단위, { size: 17 }) : ''), { after: 0 }) + _dlfP_(ch, { size: 16, color: _DLF_SUB_ }));
    });
    while (tiles.length < 4) tiles.push(_dlfCell_(2070, ''));
    hb.push(_dlfLabel_('체성분 변화', '인바디 · 올해 ' + h.측정횟수 + '회 측정' + (h.측정횟수 > 1 ? ' · ' + mo(h.첫측정일) + '월 → ' + mo(h.최근측정일) + '월' : '')) + _dlfTable_(tw, _dlfRow_(tiles.join(''))));
    if (h.혈압 || h.혈액) {
      var bp = h.혈압 ? _dlfLabel_('혈압 · 맥박', String(h.혈압.일).replace(/-0?/g, '.')) + _dlfPR_(_dlfRun_(h.혈압.수축 + '/' + h.혈압.이완, { size: 32, bold: true, color: _DLF_ACC_ }) + _dlfRun_(' mmHg', { size: 17 }), { after: 0 }) + (h.혈압.맥박 != null ? _dlfP_('맥박 ' + h.혈압.맥박 + ' bpm', { size: 18 }) : '') : '';
      var bl = h.혈액 ? _dlfLabel_('혈액검사', String(h.혈액.일).replace(/-0?/g, '.') + ' · 측정된 항목만') + _dlfP_(h.혈액.항목.map(function (x) { return x.명 + ' ' + _dlfFmt_(x.값) + (x.단위 ? (x.단위 === '%' ? '%' : ' ' + x.단위) : ''); }).join('  ·  '), { size: 18, line: 380 }) : '';
      hb.push(_dlfTable_([3700, 4880], _dlfRow_(_dlfCell_(3700, bp) + _dlfCell_(4880, bl))));
    }
    out += _dlfCard_(d.연도 + '년 신체건강 한눈에 보기', hb);
  }
  _dlSummaryText_(d).forEach(function (t) { out += _dlfP_(t, { size: 21, after: 0, line: 384 }); });
  out += _dlfBody_(내용) + _dlfBody_(요청);
  out += _dlfClose_(who, '', false, mode);
  return _dlfWrap_(out);
}

// PDF — 편지 XML → 임시 구글 문서 → PDF(폴더에 저장) → 임시 문서 삭제. 60_pdf.js renderPdf_ 가 주치의연락이면 이리 넘긴다.
function _dlRenderPdf_(rowObj, opts) {
  opts = opts || {};
  var snap = null; try { snap = rowObj['편지데이터JSON'] ? JSON.parse(rowObj['편지데이터JSON']) : null; } catch (e) {}
  if (!snap || !snap.연도) snap = safe_(function () { return _dlBuild_(rowObj['회원ID'], rowObj['작성자'] || '', rowObj['일시']); });
  if (!snap || snap._error) return { skipped: true, reason: '편지 데이터를 만들지 못함' };
  if (snap.plain === undefined) snap.plain = Number(snap.연도) < DL_RICH_FROM_;
  if (!snap.회원호칭) snap.회원호칭 = _dlHonor_(rowObj['회원ID'], rowObj['일시']);          // 예전에 저장한 편지 숫자에는 호칭이 없다
  var 일시 = _ymd_(rowObj['일시']) || _todayYmd_();
  var build = function (mode) { return snap.plain ? _dlPlainDocXml_(snap, rowObj['내용'], rowObj['요청사항'], 일시, mode) : _dlRichDocXml_(snap, rowObj['내용'], rowObj['요청사항'], 일시, mode); };
  var who = snap.작성자 || {}, dateTxt = snap.plain ? _dlfDate_(일시) : '';
  var folder = _subFolder_(_pdfRootFolder_(), (opts.회원명 || rowObj['회원명'] || '미상') + '(' + (opts.회원ID || rowObj['회원ID'] || '') + ')');
  var base = (rowObj['라벨'] || '주치의연락') + (opts.일지ID || rowObj['일지ID'] ? '_' + (opts.일지ID || rowObj['일지ID']) : '');
  var made = [], pdfBlob, pdfFile;
  try {
    var up = _dxUploadDoc_(build('foot'), base); made.push(up.docId);          // 먼저 한 쪽(보내는 사람은 쪽 맨 아래)으로 만들어 보고
    _dlfFooter_(up.docId, who, dateTxt, !!snap.plain);
    pdfBlob = DriveApp.getFileById(up.docId).getAs('application/pdf');
    if (_dlfPages_(pdfBlob) !== 1) {          // 넘치면 본문 끝에서 다섯 줄 띄고 보내는 사람
      var up2 = _dxUploadDoc_(build('body'), base); made.push(up2.docId);
      pdfBlob = DriveApp.getFileById(up2.docId).getAs('application/pdf');
    }
    pdfFile = folder.createFile(pdfBlob).setName(base + '.pdf');
    _pdfShareDomain_(pdfFile);
  } finally { made.forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e2) {} }); }
  return { url: pdfFile.getUrl(), fileId: pdfFile.getId() };
}
// 편집기 시험(읽기 전용에 가까움 — 임시 문서를 만들었다가 PDF 한 개를 폴더에 남긴다) — 회원ID 를 넣으면 올해 숫자로 인포그래픽 편지 PDF 를 한 번 만들어 본다.
function 시험_주치의편지PDF(회원ID, 풍부) {
  _requireSuperAdmin_();
  var d = _dlBuild_(회원ID, '', '', !!풍부);
  var row = { 회원ID: 회원ID, 회원명: d.회원명, 라벨: '시험_주치의연락', 일지ID: 'TEST', 일시: _todayYmd_(), 내용: '(시험) 올해 활동 내용을 적는 칸입니다.\n두 번째 문단입니다.', 요청사항: '(시험) 요청사항을 적는 칸입니다.', 편지데이터JSON: JSON.stringify(d) };
  var r = _dlRenderPdf_(row, {}); Logger.log(JSON.stringify(r)); return r;
}
