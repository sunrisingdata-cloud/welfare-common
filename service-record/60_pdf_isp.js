// ============================================================================
// ISP PDF 인포그래픽(2026-11-02 양식 개편) — 60_pdf.js renderPdf_ 가 부른다.
//   양식(94_isp_forms2.js·94_isp_board.js·94_isp_interview.js)에 넣어 둔 특별 토큰을 그림처럼 바꾼다:
//     {{키__눈금}}  0~10 점수 막대(고른 칸까지 차오르고 고른 칸은 진한 파랑, 끝에 'N / 10')
//     {{감정__표}}  감정 20개 표(고른 감정만 칠함) + 기타
//     {{목표표}}    목표 표 — 월별기록 달성도(0~10)·중간/연말 달성도(%) 막대 + 평가 결과(유지·수정·달성·삭제)
//     {{목표실천표}} 월별기록 V2 목표별 '이번 달 실천 · 다음 달 보완'
//     {{키__체크}}  체크·하나 고르기 항목을 ☑/☐ 로, {{구분__체크}} 월별기록 구분 4가지
//     {{키__요약}}  초기면담 유무 + 내용 한 줄
//   값이 없으면 토큰을 지워(빈 문단) 질문째 지워지게 한다(_pruneItemPairs_). 화면 전용 안내(빨간 글씨)는 양식에 애초에 없다.
// ============================================================================
var _PDF_W_ = 495;          // 본문 폭(pt) — A4 에서 좌우 여백 50pt 씩

function _ispPdfInfographics_(body, code, rowObj, isV2) {
  var T = ISP_TYPES[code]; if (!T) return;
  if (code === '월별기록' || code === '중간평가' || code === '연말평가') safe_(function () { _pdfCards_(body, code, rowObj); });          // 문서형 양식(94_isp_cards.js) — 점수 막대·감정 한 줄·목표별 실천 글·목표 표 달성도 채우기
  (T.fields || []).forEach(function (f) {
    if (f.t === 'scale10') _pdfGauge_(body, '{{' + f.k + '__눈금}}', rowObj[f.k], f.min == null ? 1 : f.min, 10, f.low, f.high);
    if (f.t === 'emotions') _pdfEmotionGrid_(body, '{{' + f.k + '__표}}', rowObj[f.k], rowObj[f.k + '_기타'], f.opts);
    if (f.t === 'checks' || f.t === 'radio' || (f.t === 'select' && f.opts)) {
      var long = (f.opts || []).some(function (o) { return String(o).length > 12; });
      body.replaceText(_escRe_('{{' + f.k + '__체크}}'), _pdfChecks_(f.opts, rowObj[f.k], rowObj[f.k + '_기타'], long || !!f.desc, f.desc));
    }
  });
  if (code === '월별기록') {
    var cats = String(rowObj['구분'] || ''), CAT = [['취업회원', /취업/], ['독립회원', /독립/], ['신체건강 고위험군', /신체건강/], ['청년', /청년/]];
    body.replaceText(_escRe_('{{구분__체크}}'), CAT.map(function (c) { return (c[1].test(cats) ? '■ ' : '□ ') + c[0]; }).join('  '));
  }
  if (code === '초기면담') {
    _pdfFamilyTable_(body, rowObj);
    _pdfBoldChecks_(body);          // 3번 표의 무/유·선택 줄과 정신과적 가족력 유무를 굵게
    // 선택(☑/☐)과 내용을 한 칸에 — 선택은 줄 하나, 내용이 있으면 아래 줄
    [['자살시도력', '자살시도력내용'], ['자살사고', '자살사고내용'], ['자살계획', '자살계획내용'], ['물질장애및행위중독', '물질장애및행위중독내용'], ['자살위험도', '자살위험도평가']].forEach(function (pr) {
      var f = (T.fields || []).filter(function (x) { return x.k === pr[0]; })[0] || {}, txt = String(rowObj[pr[1]] == null ? '' : rowObj[pr[1]]).trim();
      if (['무', '해당없음'].indexOf(String(rowObj[pr[0]] == null ? '' : rowObj[pr[0]]).trim()) >= 0) txt = '';          // '무'·'해당없음'이면 남아 있는 상세 내용은 내보내지 않는다
      var chk = _pdfChecks_(f.opts, rowObj[pr[0]], rowObj[pr[0] + '_기타'], false, f.desc);
      body.replaceText(_escRe_('{{' + pr[0] + '__체크내용}}'), chk && txt ? chk + '\n' + txt : (chk || txt));
    });
    var J = function (a) { return a.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(String).join(' — '); };
    body.replaceText(_escRe_('{{자살시도력__요약}}'), J([rowObj['자살시도력'], rowObj['자살시도력내용']]));
    body.replaceText(_escRe_('{{자살사고__요약}}'), J([rowObj['자살사고'], rowObj['자살사고내용']]));
    body.replaceText(_escRe_('{{자살계획__요약}}'), J([rowObj['자살계획'], rowObj['자살계획내용']]));
    body.replaceText(_escRe_('{{물질장애및행위중독__요약}}'), J([rowObj['물질장애및행위중독'], rowObj['물질장애및행위중독내용']]));
    body.replaceText(_escRe_('{{자살위험도__요약}}'), J([rowObj['자살위험도'], rowObj['자살위험도평가']]));
    body.replaceText(_escRe_('{{정신과적가족력__요약}}'), J([rowObj['정신과적가족력유무'],
      rowObj['정신과적가족력대상'] ? '대상: ' + rowObj['정신과적가족력대상'] : '', rowObj['정신과적가족력진단'] ? '진단: ' + rowObj['정신과적가족력진단'] : '', rowObj['정신과적가족력']]));
  }
  if (['월별기록', '중간평가', '연말평가'].indexOf(code) !== -1) _pdfGoalTable_(body, code, rowObj);
  if (code === '월별기록') _pdfPracticeTable_(body, rowObj);
  if (code === '월별기록') body.replaceText(_escRe_('{{회원변화기록}}'), String(rowObj['__견본변화'] || safe_(function () { return _mrChangeText_(rowObj); }) || (String(rowObj['회원변화기록'] || '').trim() === '변화 없음' ? '변화 없음' : '')));
  if (['월별기록', '중간평가', '연말평가'].indexOf(code) !== -1) _ddSplitAnswers_(body);          // 답의 줄바꿈을 문단으로(색을 입히기 전에 — 나눈 문단이 앞 글자의 색을 물려받지 않게)
  _pdfColorBars_(body);
}


// 초기면담 — 선택(☑/☐) 줄을 굵게: 3번 표 값 칸의 첫 줄(내용은 보통 굵기), 정신과적 가족력 유무 칸 전체
function _pdfBoldChecks_(body) {
  try {
    var L = { '자살시도력': 1, '자살사고 및 계획': 1, '물질장애 및 행위중독': 1, '자살위험도에 관한 전반적인 평가': 1 };
    body.getTables().forEach(function (tbl) {
      for (var r = 0; r < tbl.getNumRows(); r++) {
        var row = tbl.getRow(r), lb = row.getCell(0).getText().trim();
        if (L[lb] && row.getNumCells() >= 2) {
          var tx = row.getCell(1).editAsText(), t = tx.getText(); if (!t) continue;
          var i = t.search(/[\n\r\u000b]/); tx.setBold(0, (i < 0 ? t.length : i) - 1, true);
        }
        if (lb === '정신과적 가족력' && row.getNumCells() >= 2) { var t2 = row.getCell(1).editAsText(); if (t2.getText()) t2.setBold(true); }
      }
    });
  } catch (e) {}
}


// ── 표·글상자(카드) 양식 채우기 (94_isp_cards.js) ──────────────────────────────────────
function _plan1_(t) { return String(t == null ? '' : t).replace(/[ \t]+-(?=\s*\S)/g, '\n-'); }          // "- 가 - 나" → 줄마다 하이픈
function _pdfCards_(body, code, rowObj) {
  var T = ISP_TYPES[code] || { fields: [] };
  (T.fields || []).forEach(function (f) {
    if (f.t === 'scale10') {          // 0~10 점수 — 문서형: 한 줄 막대(`{{키__막대}}`) / 예전 표 양식: 고른 칸 아래에만 ●
      _pdfScaleLine_(body, f.k, rowObj[f.k], f.min == null ? 1 : f.min, f.low, f.high);
      var s = String(rowObj[f.k] == null ? '' : rowObj[f.k]).trim(), has = s !== '' && !isNaN(Number(s)), min = f.min == null ? 1 : f.min;
      for (var n = min; n <= 10; n++) body.replaceText('\\{\\{' + _escRe_(f.k) + '__' + n + '\\}\\}', has && Number(s) === n ? '●' : '');
    }
    if (f.t === 'emotions') {          // 감정 — 문서형: 고른 것만 한 줄(`{{키__선택}}`) / 예전 표 양식: 고른 칸은 '✓ '
      _pdfEmotionLine_(body, f.k, rowObj[f.k], rowObj[f.k + '_기타'], f.opts);
      var sel = String(rowObj[f.k] || '').split(/\s*,\s*/).filter(String), opts = f.opts || [];
      opts.forEach(function (o) { body.replaceText('\\{\\{' + _escRe_(f.k) + '__' + _escRe_(o) + '\\}\\}', sel.indexOf(o) !== -1 ? '✓ ' : ''); });
      var etc = String(rowObj[f.k + '_기타'] || '').trim(), extra = sel.filter(function (x) { return opts.indexOf(x) === -1; });
      body.replaceText('\\{\\{' + _escRe_(f.k) + '__요약\\}\\}', sel.length ? '고른 감정 ' + sel.length + '개' + (etc ? '  ·  기타 : ' + etc : '') + (extra.length ? '  ·  ' + extra.join(', ') : '') : '');
    }
  });
  var arr = []; try { arr = JSON.parse(rowObj['목표세트JSON'] || '[]'); } catch (e) {}
  if (rowObj['__견본목표']) arr = arr.length ? arr : [];
  var pa = arr.filter(function (g) { return g && String(g.실천노력 || '').trim(); }), pb = arr.filter(function (g) { return g && String(g.보완점 || '').trim(); });
  _pdfPracticeParas_(body, '{{목표실천글}}', arr, '실천노력');          // 문서형 월별기록 V2 — 목표 이름(굵게) + '- ' 줄
  _pdfPracticeParas_(body, '{{목표보완글}}', arr, '보완점');
  for (var i = 1; i <= 6; i++) {          // (예전 표 양식) 목표별 실천 표 · 보완 표(V2) — 두 표를 따로 채운다
    var ga = pa[i - 1] || {}, gb = pb[i - 1] || {};
    body.replaceText('\\{\\{실천' + i + '_목표\\}\\}', _pdfVal_(ga.목표));
    body.replaceText('\\{\\{실천' + i + '_실천\\}\\}', _pdfVal_(_plan1_(ga.실천노력)));
    body.replaceText('\\{\\{보완' + i + '_목표\\}\\}', _pdfVal_(gb.목표));
    body.replaceText('\\{\\{보완' + i + '_보완\\}\\}', _pdfVal_(_plan1_(gb.보완점)));
  }
  if (code === '중간평가' || code === '연말평가') {          // 목표 표의 달성도('70%')·평가 결과 — 목표·계획은 renderPdf_ 가 이미 채웠다(_ispPdfGoals_ 와 같은 순서)
    var ex = [], jp = {};
    if (code === '연말평가') {
      arr.forEach(function (g) { g = g || {}; var v = (g.달성률 !== undefined && g.달성률 !== '' && g.달성률 != null) ? g.달성률 : ((g.달성도 !== undefined && g.달성도 !== '' && g.달성도 != null) ? Number(g.달성도) * 10 : ''); ex.push([v === '' || isNaN(Number(v)) ? '' : Number(v) + '%', g.평가결과 || '유지']); });
    } else {
      try { jp = JSON.parse(rowObj['목표평가JSON'] || '{}'); } catch (e) {}
      (jp.evals || []).forEach(function (e) { ex.push([(e.달성률 !== undefined && e.달성률 !== '' && e.달성률 != null && !isNaN(Number(e.달성률))) ? Number(e.달성률) + '%' : '', e.평가결과 || '유지']); });
      (jp.news || []).forEach(function () { ex.push(['-', '신규']); });
    }
    for (var xi = 1; xi <= 8; xi++) { var xe = ex[xi - 1] || ['', '']; body.replaceText('\\{\\{달성' + xi + '\\}\\}', xe[0]); body.replaceText('\\{\\{결과' + xi + '\\}\\}', xe[1]); }
  }
  _pdfShadeBars_(body);
}


// ── 문서형 양식(94_isp_cards.js) 채우기 — 2026-11-23 ─────────────────────────────────────
// 답 문단 글꼴·간격(새로 끼우는 문단용) — 양식의 답 문단과 같게: 10pt · 줄 간격 1.4 · 왼쪽 20pt(hang: 줄이 바뀌면 글 시작 위치에 맞춤)
function _ddStyleAns_(np, o) {
  o = o || {};
  try {
    np.setAlignment(DocumentApp.HorizontalAlignment.LEFT).setSpacingBefore(o.gap ? 4 : 0).setSpacingAfter(2).setLineSpacing(1.4).setIndentFirstLine(20).setIndentStart(20 + (o.hang ? 6 : 0));
    np.editAsText().setFontFamily(_FORM_FONT_).setFontSize(10).setBold(!!o.bold).setItalic(false).setForegroundColor('#111827');
  } catch (e) {}
}
// 점수 한 줄 — '■■■■■■□□□□   6 / 10' + 양끝 뜻 작은 회색 줄. 점수가 없으면 문단을 비워 질문째 지워지게 한다(_pruneItemPairs_)
function _pdfScaleLine_(body, k, val, min, low, high) {
  var p = _pdfTokPara_(body, '{{' + k + '__막대}}'); if (!p) return;
  var para = p.asParagraph(), s = String(val == null ? '' : val).trim();
  if (s === '' || isNaN(Number(s))) { para.setText(''); return; }
  // 막대는 네모 10개를 두 칸씩 띄우고 12pt 로 — 아래 양끝 뜻 줄만큼 넓게(2026-11-23 사용자: 막대가 너무 좁다)
  var n = Number(s), nt = String(n), bar = _bar10_(n).split('').join('  '), head = bar + '    ' + nt + ' / 10';
  para.setText(head);
  var tx = para.editAsText(), st = bar.length + 4;
  tx.setFontSize(0, head.length - 1, 10).setBold(false).setForegroundColor(0, head.length - 1, '#64748b');
  tx.setFontSize(0, bar.length - 1, 12).setForegroundColor(0, bar.length - 1, '#3f6fe3');
  tx.setBold(st, st + nt.length - 1, true).setFontSize(st, st + nt.length - 1, 11).setForegroundColor(st, st + nt.length - 1, '#1b2b66');
  if (low || high) {
    var c = para.getParent(), note = c.insertParagraph(c.getChildIndex(para) + 1, min + ' · ' + (low || '') + '   ↔   10 · ' + (high || ''));
    note.setSpacingBefore(0).setSpacingAfter(3).setIndentFirstLine(20).setIndentStart(20).setLineSpacing(1.2);
    note.editAsText().setFontFamily(_FORM_FONT_).setFontSize(8.5).setBold(false).setForegroundColor('#64748b');
  }
}
// 감정 — 고른 것만 한 줄('✓ 즐거운   ✓ 뿌듯한 …  (고른 감정 7개)'). 하나도 안 골랐으면 비운다.
function _pdfEmotionLine_(body, k, val, etc, opts) {
  var p = _pdfTokPara_(body, '{{' + k + '__선택}}'); if (!p) return;
  var para = p.asParagraph(), sel = String(val == null ? '' : val).split(/\s*,\s*/).filter(String), etcT = String(etc == null ? '' : etc).trim();
  if (!sel.length && !etcT) { para.setText(''); return; }
  opts = opts || [];
  var ordered = opts.filter(function (o) { return sel.indexOf(o) !== -1; }).concat(sel.filter(function (x) { return opts.indexOf(x) === -1; }));          // 양식(감정 표) 순서대로
  var line = ordered.map(function (o) { return '✓ ' + o; }).join('   '), tail = (line ? '   ' : '') + '(고른 감정 ' + sel.length + '개' + (etcT ? ' · 기타 : ' + etcT : '') + ')', full = line + tail;
  para.setText(full);
  var tx = para.editAsText();
  tx.setFontSize(0, full.length - 1, 10).setBold(false).setForegroundColor(0, full.length - 1, '#111827');
  tx.setFontSize(line.length, full.length - 1, 8.5).setForegroundColor(line.length, full.length - 1, '#64748b');
}
// 목표별 실천·보완 글(월별기록 V2) — 목표 이름(굵게) 아래 '- ' 줄을 문단마다(줄이 바뀌어도 내어쓰기). 쓴 목표가 없으면 문단을 비워 질문째 지운다.
function _pdfPracticeParas_(body, token, arr, field) {
  var p = _pdfTokPara_(body, token); if (!p) return;
  var para = p.asParagraph(), rows = (arr || []).filter(function (g) { return g && String(g[field] || '').trim(); });
  if (!rows.length) { para.setText(''); return; }
  var c = para.getParent(), at = c.getChildIndex(para), items = [];
  rows.forEach(function (g, gi) {
    items.push({ t: String(g.목표 == null ? '' : g.목표).trim() || '(목표)', bold: true, gap: gi > 0 });
    _plan1_(g[field]).split(/[\n\r\u000b]+/).forEach(function (l) { l = l.trim(); if (l) items.push({ t: l, hang: /^[-–·]/.test(l) }); });
  });
  items.forEach(function (it, i) { _ddStyleAns_(c.insertParagraph(at + i, it.t), it); });
  try { para.removeFromParent(); } catch (e) { para.setText(''); try { para.setSpacingBefore(0).setSpacingAfter(0); para.editAsText().setFontSize(1); } catch (e2) {} }
}
// 답 문단(왼쪽 20pt) 안의 줄바꿈을 문단으로 나눈다 — 그래야 '- ' 로 시작하는 줄마다 내어쓰기가 먹는다(_hangListParagraphs_). 본문 바로 아래 문단만(표 칸·질문·소제목 제외).
function _ddSplitAnswers_(body) {
  try {
    for (var i = body.getNumChildren() - 1; i >= 0; i--) {
      var el = body.getChild(i); if (el.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
      var p = el.asParagraph(), t = p.getText();
      if (!/[\n\r\u000b]/.test(t) || Math.abs((p.getIndentStart() || 0) - 20) > 0.6) continue;
      var lines = t.split(/[\n\r\u000b]/).filter(function (x) { return x.trim() !== ''; });          // 글 사이 빈 줄은 빈 문단(큰 틈)이 되지 않게 버린다
      if (lines.length < 2) { if (lines.length === 1) p.setText(lines[0]); continue; }
      p.setText(lines[0]);
      for (var j = 1; j < lines.length; j++) { var np = p.copy(); np.setText(lines[j]); body.insertParagraph(i + j, np); }
    }
  } catch (e) {}
}
// 질문이 다 지워진 뒤 정리 — ① 아래가 또 소제목·큰 제목이면 그 소제목을 지운다 ② 큰 제목 아래에 내용이 하나도 없으면(다음이 큰 제목이거나 빈 줄뿐) '작성한 내용 없음' 한 줄을 넣는다(번호가 비지 않게)
function _ddPruneLonelySubs_(body, subSet, secSet) {
  try {
    for (var i = body.getNumChildren() - 2; i >= 0; i--) {
      var a = body.getChild(i), b = body.getChild(i + 1);
      if (a.getType() !== DocumentApp.ElementType.PARAGRAPH || !subSet[a.asParagraph().getText().trim()]) continue;
      if (b.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
      var bt = b.asParagraph().getText().trim();
      if (subSet[bt] || secSet[bt]) body.removeChild(a);
    }
    for (var k = body.getNumChildren() - 1; k >= 0; k--) {
      var s0 = body.getChild(k);
      if (s0.getType() !== DocumentApp.ElementType.PARAGRAPH || !secSet[s0.asParagraph().getText().trim()]) continue;
      var nx = k + 1 < body.getNumChildren() ? body.getChild(k + 1) : null;
      var empty = !nx || (nx.getType() === DocumentApp.ElementType.PARAGRAPH && (!nx.asParagraph().getText().trim() || secSet[nx.asParagraph().getText().trim()]));
      if (!empty) continue;
      if (/\(선택\)/.test(s0.asParagraph().getText())) { body.removeChild(s0); continue; }          // 선택 항목이 비었으면 제목째 뺀다
      var np = body.insertParagraph(k + 1, '작성한 내용 없음');
      np.setAlignment(DocumentApp.HorizontalAlignment.LEFT).setSpacingBefore(2).setSpacingAfter(2).setLineSpacing(1.2).setIndentFirstLine(20).setIndentStart(20);
      np.editAsText().setFontFamily(_FORM_FONT_).setFontSize(9).setBold(false).setForegroundColor('#94a3b8');
    }
  } catch (e) {}
}

// 문서형 양식 마무리(2026-11-23, 사용자: 글꼴이 섞이고 줄 간격이 일정하지 않다) — 채우는 중에 글자를 바꿔 넣은 문단(점수 줄·감정 줄·나눈 답 등)은 글꼴·간격이 기본값(바탕·Times, 1줄)으로 돌아가므로,
//   마지막에 한꺼번에 같은 규칙으로 맞춘다. 2026-11-23 밤 다시 정함(사용자: 1.6배는 너무 넓고 조악하다, 구글 독스·애플 페이지스 문서처럼):
//   글꼴은 굴림 대신 굵은 글씨가 제대로 나오는 나눔고딕(구글 문서에 있는 글꼴). 구글 문서에서 직접 재 본 10pt 줄 높이(2026-11-23): 나눔고딕 1.0배 = 16.3pt(글자의 163% ≈ 한글 160%) ·
//   1.15배 = 18.7pt · 노토산스 1.0배 18.8pt · 맑은고딕(굴림 대체) 1.15배 19.9pt / 1.4배 24.2pt / 1.6배 약 27.7pt. 그래서 본문 줄 간격은 나눔고딕 1.0배(16.3pt).
//   위계는 문단 사이 간격으로만: 큰 제목 앞 22pt/뒤 8 · 소제목 앞 16/뒤 4 · 질문(=그 아래 답의 제목) 앞 12/뒤 0 · 답 줄 사이 0 — 질문은 위 글과 멀고 아래 답과 붙는다.
var _DD_LINE_ = 1.0, _DD_FONT_ = 'Nanum Gothic';
function _ddNormalize_(body, secSet, subSet, itemSet) {
  try {
    var AL = DocumentApp.HorizontalAlignment.LEFT;
    for (var i = 0; i < body.getNumChildren(); i++) {
      var el = body.getChild(i); if (el.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
      var p = el.asParagraph(), t = p.getText().trim(), ind = p.getIndentStart() || 0;
      if (!t) continue;
      if (secSet[t]) p.setSpacingBefore(22).setSpacingAfter(8).setLineSpacing(1.0);
      else if (subSet[t]) p.setSpacingBefore(16).setSpacingAfter(4).setLineSpacing(1.0);
      else if (itemSet[t]) p.setSpacingBefore(12).setSpacingAfter(0).setLineSpacing(_DD_LINE_);
      else if (ind >= 19 && ind <= 27) {          // 답 문단(왼쪽 20pt, 내어쓰기는 26pt)
        var sz = Number(p.editAsText().getFontSize(0)) || 10;
        if (sz < 9.5) p.setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(1.0);          // 점수 아래 양끝 뜻·'작성한 내용 없음' 같은 작은 글
        else p.setSpacingBefore(p.editAsText().isBold(0) ? 9 : 0).setSpacingAfter(0).setLineSpacing(_DD_LINE_);          // 목표별 실천·보완의 굵은 목표 이름 줄(소제목 아래 작은 제목)은 앞 글과 9pt 띄운다(2026-11-23 사용자: 5pt 는 좁다)
      }
    }
    body.getTables().forEach(function (tbl) {          // 목표 표 본문 칸도 같은 줄 간격(달성도·평가 결과 칸은 막대 모양 때문에 그대로)
      if (tbl.getNumRows() < 2 || tbl.getRow(0).getCell(0).getText().trim() !== '목표') return;
      var skip = {}; for (var c = 0; c < tbl.getRow(0).getNumCells(); c++) { var h = tbl.getRow(0).getCell(c).getText().trim(); if (h === '목표 달성도' || h === '평가 결과') skip[c] = 1; }
      for (var r = 1; r < tbl.getNumRows(); r++) for (var k = 0; k < tbl.getRow(r).getNumCells(); k++) {
        if (skip[k]) continue;
        var cell = tbl.getRow(r).getCell(k);
        for (var q = 0; q < cell.getNumChildren(); q++) if (cell.getChild(q).getType() === DocumentApp.ElementType.PARAGRAPH) cell.getChild(q).asParagraph().setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(_DD_LINE_);
      }
    });
  } catch (e) {}
}
// 문서 전체 글꼴을 양식 글꼴 하나로 — 글자를 바꿔 넣은 문단이 기본 글꼴(바탕·Times)로 보이던 것 방지
function _ddUnifyFont_(body) {
  try { body.editAsText().setFontFamily(_DD_FONT_); } catch (e) {}
  try {          // 표 칸 안 글도(달성도 칸처럼 글자를 바꿔 넣은 칸) 한 번 더
    body.getTables().forEach(function (tbl) { for (var r = 0; r < tbl.getNumRows(); r++) for (var c = 0; c < tbl.getRow(r).getNumCells(); c++) { try { tbl.getRow(r).getCell(c).editAsText().setFontFamily(_DD_FONT_); } catch (e1) {} } });
  } catch (e2) {}
}

// 점수 막대 색 — 취업장 방문 점검 타일과 같은 계열(8~10 초록 · 5~7 노랑 · 0~4 주황, 0~10 을 5점 척도 절반으로 본다)
function _pdfBarColor_(n) { return n >= 8 ? '#3f9a90' : n >= 5 ? '#5d86d6' : '#8f7ee8'; }          // 청록·파랑·보라 (신호등색 대신 파스텔 팔레트)
// 목표 표('목표|계획|목표 달성도')의 달성도 칸을 '점수 / 10' + 얇은 10칸 막대로 — 점수만큼 점수 색(8~10 초록·5~7 노랑·0~4 주황), 나머지는 연한 회색. 취업장 방문 점검 타일과 같은 모양(2026-11-03).
function _pdfShadeBars_(body) {
  try {
    body.getTables().forEach(function (tbl) {
      var c0 = tbl.getRow(0).getNumCells();
      if (tbl.getNumRows() < 2 || c0 < 3 || tbl.getRow(0).getCell(1).getText().trim() !== '계획' || tbl.getRow(0).getCell(2).getText().trim() !== '목표 달성도') return;
      for (var r = 1; r < tbl.getNumRows(); r++) {
        var cell = tbl.getRow(r).getCell(2), st = cell.getText().trim(), pct = /%$/.test(st), num = Number(st.replace('%', ''));
        if (st === '' || isNaN(num)) continue;
        var n10 = Math.max(0, Math.min(10, Math.round(pct ? num / 10 : num))), color = _pdfBarColor_(n10), nt = String(num), tail = pct ? ' / 100%' : ' / 10', head = nt + tail, bar = '', k;
        for (k = 0; k < 10; k++) bar += k < n10 ? '■' : '□';
        cell.setText(head + '\n' + bar);
        var tx = cell.editAsText(), nl = nt.length, start = head.length + 1;          // 샘플처럼 앞 숫자는 크게·점수 색, 뒤 ' / 10' 은 작게·회색
        tx.setBold(0, nl - 1, true).setFontSize(0, nl - 1, 14).setForegroundColor(0, nl - 1, color);
        tx.setBold(nl, head.length - 1, false).setFontSize(nl, head.length - 1, 9).setForegroundColor(nl, head.length - 1, '#64748b');
        tx.setBold(start, start + bar.length - 1, false).setFontSize(start, start + bar.length - 1, 7);
        for (k = 0; k < 10; k++) tx.setForegroundColor(start + k, start + k, k < n10 ? color : '#cbd5e1');
        for (k = 0; k < cell.getNumChildren(); k++) if (cell.getChild(k).getType() === DocumentApp.ElementType.PARAGRAPH) cell.getChild(k).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER).setSpacingBefore(0).setSpacingAfter(0);
      }
    });
  } catch (e) {}
}

// 값이 비어 있는 카드를 질문째 지운다 — 맨 위 줄이 질문(한 칸·labelSet)인 표: 글 표(2줄)는 답이 비면, 점수 표는 ● 가, 감정 표는 ✓ 가 없으면, 실천·보완 표는 머리 줄만 남으면 지운다.
function _pruneEmptyCards_(body, labelSet) {
  try {
    var tables = body.getTables();
    for (var t = tables.length - 1; t >= 0; t--) {
      var tbl = tables[t], n = tbl.getNumRows();
      if (n < 2 || tbl.getRow(0).getNumCells() !== 1 || !labelSet[tbl.getRow(0).getCell(0).getText().trim()]) continue;
      var c1 = tbl.getRow(1).getNumCells(), text = tbl.getText(), empty;
      if (n === 2 && c1 === 1) empty = !tbl.getRow(1).getText().trim();
      else if (c1 >= 6) empty = text.indexOf('●') < 0;
      else if (c1 === 5) empty = text.indexOf('✓') < 0;
      else if (c1 === 2 && tbl.getRow(1).getCell(0).getText().trim() === '목표') {
        for (var r = n - 1; r >= 2; r--) if (!tbl.getRow(r).getText().trim()) tbl.removeRow(r);
        empty = tbl.getNumRows() === 2;
      } else continue;
      if (empty) tbl.removeFromParent();
    }
  } catch (e) {}
}

// 토큰이 든 문단 — 표를 그 자리(바로 앞)에 넣고 문단은 지운다(지울 수 없으면 비운다)
function _pdfTokPara_(body, token) {
  var r = body.findText(_escRe_(token)); if (!r) return null;
  var p = r.getElement().getParent();
  while (p && p.getType() !== DocumentApp.ElementType.PARAGRAPH && p.getType() !== DocumentApp.ElementType.LIST_ITEM) p = p.getParent();
  return p;
}
function _pdfInsertTableAt_(body, token, cells) {
  var p = _pdfTokPara_(body, token); if (!p) return null;
  var c = p.getParent(), t = c.insertTable(c.getChildIndex(p), cells);
  // 토큰 문단은 지우지 않고 아주 작은 빈 문단으로 둔다 — 지우면 뒤에 오는 표와 이어 붙어 한 표로 합쳐진다(초기면담 가족력)
  try { p.asParagraph().setText(' '); p.asParagraph().setSpacingBefore(0).setSpacingAfter(0); p.editAsText().setFontSize(3); } catch (e) { try { p.removeFromParent(); } catch (e2) {} }
  return t;
}
function _pdfCell_(cell, text, o) {
  o = o || {};
  cell.setText(String(text == null ? '' : text));
  if (o.bg) cell.setBackgroundColor(o.bg);
  cell.setPaddingTop(o.pv == null ? 3 : o.pv).setPaddingBottom(o.pv == null ? 3 : o.pv).setPaddingLeft(o.pl != null ? o.pl : (o.ph == null ? 5 : o.ph)).setPaddingRight(o.ph == null ? 5 : o.ph);
  for (var i = 0; i < cell.getNumChildren(); i++) {
    var ch = cell.getChild(i); if (ch.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
    var pa = ch.asParagraph(); pa.setSpacingBefore(0).setSpacingAfter(0);
    if (o.align) pa.setAlignment(o.align === 'center' ? DocumentApp.HorizontalAlignment.CENTER : DocumentApp.HorizontalAlignment.LEFT);
  }
  var tx = cell.editAsText(); if (!tx.getText()) return;
  tx.setFontFamily(_FORM_FONT_).setFontSize(o.size || 9.5).setBold(!!o.bold).setForegroundColor(o.color || '#000000');
}
function _pdfNote_(container, index, text) {          // 표 아래 작은 회색 한 줄(양끝 뜻·기타)
  var p = container.insertParagraph(index, text);
  p.setSpacingBefore(2).setSpacingAfter(4);
  p.editAsText().setFontFamily(_FORM_FONT_).setFontSize(8.5).setBold(false).setForegroundColor('#4f6189');
  return p;
}

// 0~10 점수 — 한 줄 눈금(2026-11-03 다시 만듦): 칸은 흰 바탕에 얇은 회색 선, 고른 점수 한 칸만 파랑으로 채운다. 예전의 '고른 칸까지 채우는 막대 + n / 10 상자'는 무거워 보여 뺐다.
function _pdfGauge_(body, token, val, min, max, low, high) {
  var s = String(val == null ? '' : val).trim();
  if (s === '' || isNaN(Number(s))) { body.replaceText(_escRe_(token), ''); return; }
  var n = Number(s), row = [];
  for (var x = min; x <= max; x++) row.push(String(x));
  var t = _pdfInsertTableAt_(body, token, [row]); if (!t) return;
  t.setBorderColor('#cbd5e1'); t.setBorderWidth(0.5);
  var segs = max - min + 1, cw = Math.min(40, Math.floor(_PDF_W_ / segs));
  for (var i = 0; i < segs; i++) {
    var v = min + i, on = v === n;
    t.setColumnWidth(i, cw);
    _pdfCell_(t.getCell(0, i), String(v), { align: 'center', size: 10, bold: on, pv: 4, ph: 1, pl: i === 0 ? 0 : null, bg: on ? '#3f6fe3' : '#ffffff', color: on ? '#ffffff' : '#64748b' });
  }
  if (low || high) { var c = t.getParent(); _pdfNote_(c, c.getChildIndex(t) + 1, min + ' · ' + (low || '') + '      ↔      ' + max + ' · ' + (high || '')); }
}

// 감정 표 — 양식처럼 5칸 × 4줄, 고른 감정만 칠한다
function _pdfEmotionGrid_(body, token, val, etc, opts) {
  var sel = String(val || '').split(/\s*,\s*/).filter(String);
  if (!sel.length && !String(etc || '').trim()) { body.replaceText(_escRe_(token), ''); return; }
  opts = opts || [];
  var rows = [];
  for (var r = 0; r < Math.ceil(opts.length / 5); r++) rows.push(opts.slice(r * 5, r * 5 + 5).map(function (o) { return (sel.indexOf(o) !== -1 ? '✓ ' : '') + o; }));
  var t = _pdfInsertTableAt_(body, token, rows); if (!t) return;
  t.setBorderColor('#ffffff'); t.setBorderWidth(2);
  for (var c = 0; c < 5; c++) t.setColumnWidth(c, Math.floor(_PDF_W_ / 5));
  for (var i = 0; i < rows.length; i++) for (var j = 0; j < rows[i].length; j++) {
    var on = sel.indexOf(opts[i * 5 + j]) !== -1;
    _pdfCell_(t.getCell(i, j), rows[i][j], { align: 'center', size: 9.5, bold: on, bg: on ? '#c9d8f7' : '#f6f8fb', color: on ? '#1f2a4a' : '#94a3b8', pv: 4, pl: j === 0 ? 0 : null });
  }
  var ctn = t.getParent(), extra = sel.filter(function (x) { return opts.indexOf(x) === -1; });
  var note = [String(etc || '').trim() ? '기타 : ' + String(etc).trim() : '', extra.length ? extra.join(', ') : ''].filter(String).join('  ');
  _pdfNote_(ctn, ctn.getChildIndex(t) + 1, '고른 감정 ' + sel.length + '개' + (note ? '  ·  ' + note : ''));
}

// 체크 표시 — "■ 관계   □ 자율성 …" (■ □ 는 같은 글꼴의 한 쌍이라 크기가 같다 — ☑ ☐ 는 달랐다) (기타는 적은 내용과 함께). 아무것도 안 골랐으면 빈칸.
function _pdfChecks_(opts, val, etc, perLine, desc) {
  var v = String(val == null ? '' : val).trim(); if (!v) return '';
  var toks = v.split(/\s*,\s*/), etcTxt = String(etc || '').trim();
  var m = v.match(/기타\(([^)]*)\)/); if (m && !etcTxt) etcTxt = m[1];
  var out = (opts || []).map(function (o) {
    var on = toks.indexOf(o) !== -1 || (o === '기타' && /^기타/.test(v.split(/\s*,\s*/).filter(function (t) { return /^기타/.test(t); })[0] || ''));
    return (on ? '■ ' : '□ ') + (o === '기타' && on && etcTxt ? '기타(' + etcTxt + ')' : o + (desc && desc[o] && o !== '기타' ? ' (' + desc[o] + ')' : ''));
  });
  var legacy = toks.filter(function (t) { return t && (opts || []).indexOf(t) === -1 && !/^기타/.test(t); });          // 선택지가 바뀌기 전 값
  if (legacy.length) out.push('(기존 입력: ' + legacy.join(', ') + ')');
  return out.join(perLine ? '\n' : '   ');
}

function _bar10_(n) {          // 0~10 → ■■■■■■■□□□ (색은 _pdfColorBars_)
  n = Math.max(0, Math.min(10, Math.round(Number(n) || 0)));
  return new Array(n + 1).join('■') + new Array(10 - n + 1).join('□');
}
function _pdfColorBars_(body) {
  [['■+', '#3f6fe3'], ['□+', '#cbd5e1']].forEach(function (pc) {
    var r = null;
    while ((r = body.findText(pc[0], r))) {
      var el = r.getElement().asText();
      el.setForegroundColor(r.getStartOffset(), r.getEndOffsetInclusive(), pc[1]);
    }
  });
}

// 목표 표 — 목표가 있는 만큼만. 월별기록: 달성도 0~10 / 중간평가·연말평가: 달성도(%) + 평가 결과(유지·수정·달성·삭제)
function _pdfGoalTable_(body, code, rowObj) {
  var token = '{{목표표}}'; if (!body.findText(_escRe_(token))) return;
  var head, widths, rows = [];
  var sc = function (v) { var s = String(v == null ? '' : v).trim(); return s === '' || isNaN(Number(s)) ? '-' : Number(s) + '점\n' + _bar10_(Number(s)); };
  var pct = function (v) { var s = String(v == null ? '' : v).trim(); return s === '' || isNaN(Number(s)) ? '-' : Number(s) + '%\n' + _bar10_(Number(s) / 10); };
  if (code === '월별기록') {
    head = ['우선순위', '목표', '계획', '목표 달성도 (0~10점)']; widths = [70, 165, 165, 95];
    var arr = []; try { arr = JSON.parse(rowObj['목표세트JSON'] || '[]'); } catch (e) {}
    if (rowObj['__견본목표']) arr = rowObj['__견본목표'].map(function (g) { return { 순위: g[0], 목표: g[1], 계획: g[2], 달성도: g[3] }; });
    arr.forEach(function (g) { if (g && (g.목표 || g.계획)) rows.push([g.순위 || '', g.목표 || '', g.계획 || '', sc(g.달성도)]); });
  } else {
    head = ['우선순위', '목표', '계획', '목표 달성도', '평가 결과']; widths = [62, 148, 148, 82, 55];
    if (code === '연말평가') {
      var ya = []; try { ya = JSON.parse(rowObj['목표세트JSON'] || '[]'); } catch (e) {}
      ya.forEach(function (g) {
        if (!g || !(g.목표 || g.계획)) return;
        var res = g.평가결과 || '유지', 목표 = g.목표 || '', 계획 = g.계획 || '';
        if (res === '수정' && (g.수정목표 || g.수정계획)) { 목표 += g.수정목표 ? '\n→ ' + g.수정목표 : ''; 계획 += g.수정계획 ? '\n→ ' + g.수정계획 : ''; }
        rows.push([g.순위 || '', 목표, 계획, pct(g.달성률 !== undefined && g.달성률 !== '' ? g.달성률 : (g.달성도 !== undefined && g.달성도 !== '' ? Number(g.달성도) * 10 : '')), res]);
      });
    } else {
      var jp = {}; try { jp = JSON.parse(rowObj['목표평가JSON'] || '{}'); } catch (e) {}
      (jp.evals || []).forEach(function (e) {
        var res = e.평가결과 || '유지', 목표 = e.목표기존 || e.목표 || '', 계획 = e.계획기존 || e.계획 || '';
        if (res === '수정' && (e.목표 || e.계획)) { 목표 += e.목표 && e.목표 !== 목표 ? '\n→ ' + e.목표 : ''; 계획 += e.계획 && e.계획 !== 계획 ? '\n→ ' + e.계획 : ''; }
        if (목표 || 계획) rows.push([e.순위 || '', 목표, 계획, pct(e.달성률), res]);
      });
      (jp.news || []).forEach(function (g) { if (g.목표 || g.계획) rows.push([g.순위 || '', g.목표 || '', g.계획 || '', '-', '신규']); });
    }
  }
  if (!rows.length) { body.replaceText(_escRe_(token), code === '중간평가' ? '(재수립한 목표 없음)' : '(점검할 목표 없음)'); return; }
  var t = _pdfInsertTableAt_(body, token, [head].concat(rows)); if (!t) return;
  _styleTable_(t);
  widths.forEach(function (w, i) { t.setColumnWidth(i, w); });
  head.forEach(function (h, i) { _pdfCell_(t.getCell(0, i), h, { align: 'center', bold: true, size: 9, bg: _FORM_LABEL_BG_, pl: i === 0 ? 0 : null }); });
  rows.forEach(function (r, ri) {
    r.forEach(function (v, ci) {
      var last = ci >= 3;
      _pdfCell_(t.getCell(ri + 1, ci), v, { align: last || ci === 0 ? 'center' : 'left', size: last ? 9 : 10, bold: last && ci === 4, pl: ci === 0 ? 0 : null });
      if (last && ci === 3) _pdfShrinkBar_(t.getCell(ri + 1, ci));
    });
  });
}

// 막대(■□ 10개)는 칸 폭에 한 줄로 들어가게 작은 글자로(2026-11-02: 좁은 칸에서 두 줄이 되면 표가 망가진다)
function _pdfShrinkBar_(cell) {
  try { var tx = cell.editAsText(), s = tx.getText(), i = s.search(/[■□]/); if (i >= 0) tx.setFontSize(i, s.length - 1, 6); } catch (e) {}
}

// 월별기록 V2 — 목표별 '이번 달 실천·노력 / 다음 달 보완'
function _pdfPracticeTable_(body, rowObj) {
  var token = '{{목표실천표}}'; if (!body.findText(_escRe_(token))) return;
  var arr = []; try { arr = JSON.parse(rowObj['목표세트JSON'] || '[]'); } catch (e) {}
  var rows = arr.filter(function (g) { return g && (String(g.실천노력 || '').trim() || String(g.보완점 || '').trim()); })
    .map(function (g) { return [g.목표 || '', g.실천노력 || '', g.보완점 || '']; });
  if (!rows.length) { body.replaceText(_escRe_(token), ''); return; }
  var head = ['목표', '1) 이번 달 실천·노력한 점', '2) 다음 달 노력·보완할 점'], t = _pdfInsertTableAt_(body, token, [head].concat(rows)); if (!t) return;
  _styleTable_(t);
  [135, 180, 180].forEach(function (w, i) { t.setColumnWidth(i, w); });
  head.forEach(function (h, i) { _pdfCell_(t.getCell(0, i), h, { align: 'center', bold: true, size: 9, bg: _FORM_LABEL_BG_, pl: i === 0 ? 0 : null }); });
  rows.forEach(function (r, ri) { r.forEach(function (v, ci) { _pdfCell_(t.getCell(ri + 1, ci), ci === 0 ? '\u00a0\u00a0' + v : v, { size: 10, bold: ci === 0, pl: ci === 0 ? 0 : null }); }); });          // 첫 열은 왼쪽 여백 0(표 선을 다른 표와 맞춤) + 공백 두 칸으로 글자를 띄운다
}

// 초기면담 5. 가족력 — 가족 구성원 표(양식 그대로 8칸). 값이 하나도 없으면 한 줄 안내.
function _pdfFamilyTable_(body, rowObj) {
  var in1 = '\\{\\{가족1_구분\\}\\}';
  if (body.findText(in1)) {          // 새 양식: 표가 양식 안에 있다(다른 표와 왼쪽 선이 맞는다) — 값을 채우고 빈 줄을 지운다
    var fam0 = rowObj['__견본가족'] || (rowObj['일지ID'] ? (safe_(function () { return _subRows_('가족구성원', '초기면담ID', rowObj['일지ID']); }) || []) : []);
    fam0 = (fam0 && !fam0._error ? fam0 : []).filter(function (f) { return f && (f['가족관계'] || f['직업'] || f['기타정보']); });
    var KEYS = ['구분', '성별', '연령', '직업', '동거', '관계질', '지지도', '기타'];
    for (var i = 1; i <= 6; i++) {
      var f = fam0[i - 1] || {}, vals = [f['가족관계'] || '', f['성별'] || '', f['나이'] ? f['나이'] + '세' : '', f['직업'] || '', f['동거여부'] || '', f['관계질'] || '', f['지지도'] || '', f['기타정보'] || ''];
      KEYS.forEach(function (k, ki) { body.replaceText('\\{\\{가족' + i + '_' + k + '\\}\\}', _pdfVal_(vals[ki])); });
    }
    try {
      body.getTables().forEach(function (tbl) {
        if (tbl.getNumRows() < 2 || tbl.getRow(0).getNumCells() !== 8 || tbl.getRow(0).getCell(0).getText().trim() !== '구분') return;
        for (var r = tbl.getNumRows() - 1; r >= 1; r--) if (!tbl.getRow(r).getText().trim()) tbl.removeRow(r);
        if (tbl.getNumRows() === 1) tbl.removeFromParent();          // 가족을 하나도 안 적었으면 표째 뺀다
      });
    } catch (e) {}
    return;
  }
  var token = '{{가족구성원표}}'; if (!body.findText(_escRe_(token))) return;
  var fam = rowObj['__견본가족'] || (rowObj['일지ID'] ? (safe_(function () { return _subRows_('가족구성원', '초기면담ID', rowObj['일지ID']); }) || []) : []);
  fam = (fam && !fam._error ? fam : []).filter(function (f) { return f && (f['가족관계'] || f['직업'] || f['기타정보']); });
  if (!fam.length) { body.replaceText(_escRe_(token), '(기재한 가족 구성원 없음)'); return; }
  var head = ['구분', '성별', '연령', '직업', '동거 여부', '관계 질', '지지도', '기타 정보'];
  var rows = fam.map(function (f) { return [f['가족관계'] || '', f['성별'] || '', f['나이'] ? f['나이'] + '세' : '', f['직업'] || '', f['동거여부'] || '', f['관계질'] || '', f['지지도'] || '', f['기타정보'] || '']; });
  var t = _pdfInsertTableAt_(body, token, [head].concat(rows)); if (!t) return;
  _styleTable_(t);
  [58, 36, 40, 74, 54, 54, 54, 125].forEach(function (w, i) { t.setColumnWidth(i, w); });          // 촘촘한 표 — 9pt
  head.forEach(function (h, i) { _pdfCell_(t.getCell(0, i), h, { align: 'center', bold: true, size: 9, bg: _FORM_LABEL_BG_, ph: 2 }); });
  rows.forEach(function (r, ri) { r.forEach(function (v, ci) { _pdfCell_(t.getCell(ri + 1, ci), v, { align: ci === 7 ? 'left' : 'center', size: 9, ph: 2 }); }); });
}

// 월별기록 V2 '1) 회원 변화 기록' — 그 달(기록월)에 회원 변화 기록(증상·약물·취업·주거·기타)에 입력된 내용을 모아 한 줄씩. 하나도 없으면 빈칸(질문째 빠짐).
function _mrChangeText_(rowObj) {
  var id = String(rowObj['회원ID'] || ''); if (!id) return '';
  var d0 = _ymd_(rowObj['기록일']), y = String(rowObj['기록연도'] || '') || d0.slice(0, 4), m = Number(String(rowObj['기록월'] || '').replace(/\D/g, '')) || Number(d0.slice(5, 7));
  if (!y || !m) return '';
  var pre = y + '-' + ('0' + m).slice(-2), md = function (d) { return d.slice(5, 7) + '/' + d.slice(8, 10); }, inM = function (d) { return String(d || '').slice(0, 7) === pre; }, L = [];
  safe_(function () { _rows_(_medSheet_()).forEach(function (r) {
    if (String(r['회원ID']) !== id) return; var a = _ymd_(r['시작일']), b = _ymd_(r['종료일']), nm = [_medNameOf_(r['약물명']), r['용량'], r['복용법']].filter(String).join(' ');
    if (inM(a)) L.push([a, '약물(' + (r['변경유형'] || '신규') + ')', nm]);
    if (inM(b) && r['변경유형'] !== undefined) L.push([b, '약물(종료)', _medNameOf_(r['약물명'])]);
  }); });
  safe_(function () { _rows_(_symSheet_()).forEach(function (r) {
    if (String(r['회원ID']) !== id) return; var a = _ymd_(r['발생일자']); if (!inM(a)) return;
    L.push([a, '증상', [r['증상'], r['증상변화내용'], r['상세내용']].filter(String).join(' — ')]);
  }); });
  safe_(function () { _empRecsOf_(id).forEach(function (r) {
    if (inM(r['입사일'])) L.push([r['입사일'], '취업(입사)', [r['취업장명'], r['직무명']].filter(String).join(' · ')]);
    if (inM(r['퇴사일'])) L.push([r['퇴사일'], '취업(퇴사)', [r['취업장명'], r['퇴사사유']].filter(String).join(' · ')]);
  }); });
  safe_(function () { _resRecsOf_(id).forEach(function (r) {
    if (inM(r['변경일'])) L.push([r['변경일'], '주거', [r['주거형태'], r['동거인'] ? '동거인 ' + r['동거인'] : '', r['비고']].filter(String).join(' · ')]);
  }); });
  safe_(function () { _rows_(_sheet_('개별지원_SS_ID', '회원변동이력')).forEach(function (r) {
    if (String(r['회원ID']) !== id) return; var a = _ymd_(r['날짜']); if (!inM(a)) return;
    L.push([a, '기타', [r['사건유형'], r['상세']].filter(String).join(' — ')]);
  }); });
  L.sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])); });
  return L.map(function (x) { return '· ' + md(String(x[0])) + '  ' + x[1] + ' : ' + x[2]; }).join('\n');
}
