// ============================================================================
// PDF 양식 — 한글(HWP) 원본 모양을 따라 구글 문서로 짠다(2026-11-25, 사용자: "pdf 양식 너무 별로야. 한글 양식을 참조해서 다시 만들어줘")
//   · 가족협약서 — 테두리 상자 안에 글자 사이를 띄운 제목 '협 약 서', 굵은 번호 항목, 가운데 날짜, 오른쪽 '보 호 자 성 명 :' 줄(서명 그림), 아래 로고. (기관 (인) 줄은 사용자 요청으로 없음)
//   · 개인정보 수집 및 이용 동의서 — 가로줄 표: 제목 / 동의자 성명·생년월일 / 안내 / 1·2·3 / 4(☑ 예 ☐ 아니오) / 5 / ※ / 날짜·동의인(서명), 아래 오른쪽 로고
//   · 재등록 신청서 — 제목, 안내(굵은 밑줄 두 곳), 1. 재등록 신청 표(활동기간·소속부서·월별만남직원 + 활동목적 칸), 2. 변동사항 표(예·아니요·변동내용), 상기와 같이…, 날짜·신청인(서명), 아래 가운데 로고
//   문구는 02_forms.js 에서 읽는다. 구글 문서 API 는 '빈 글자는 넣을 수 없다'(2026-11-25 첫 시험의 오류: "빈 텍스트 요소는 삽입할 수 없습니다") — 빈 칸은 공백 한 칸으로 만든다.
//   글 모양(크기·굵기·여백 등)을 주는 호출은 _pdfTry_ 로 감싸서 하나가 실패해도 PDF 는 만들어지고(건너뛴 곳은 로그), 내용을 넣는 호출(문단·표·그림)이 실패하면
//   01_submit.js 가 예전 단순 양식으로 대신 만든다(PDF 가 안 만들어지는 일은 없게). 문서 크기는 A4, 글꼴은 나눔고딕.
// ============================================================================
var PDF_FONT_ = 'Nanum Gothic';
var _PDF_INK_ = '#000000';
var _PDF_WARN_ = [];          // 모양 지정이 실패한 곳(한 번 만들 때마다 비움, 로그로 남김)

function _pdfTry_(name, fn) { try { return fn(); } catch (e) { _PDF_WARN_.push(name + ': ' + String(e && e.message || e).slice(0, 80)); return null; } }
// 로고는 기본 꺼짐 — 스크립트 속성 LOGO_FILE_ID(드라이브 그림 파일 ID)가 있고 읽을 수 있을 때만. 못 읽으면 로고만 빼고 PDF 는 만든다.
function _pdfBlobLogo_() {
  var id = _prop_('LOGO_FILE_ID'); if (!id) return null;
  try { return DriveApp.getFileById(id).getBlob(); } catch (e) { _PDF_WARN_.push('로고: ' + String(e && e.message || e).slice(0, 80)); return null; }
}
function _pdfBlobSig_(req) { return Utilities.newBlob(Utilities.base64Decode(String(req['서명']).replace(/^data:image\/png;base64,/, '')), 'image/png', 'sign.png'); }
function _pdfNE_(v) { v = v == null ? '' : String(v); return v === '' ? ' ' : v; }          // 빈 글자 → 공백 한 칸

// 문단에 글자 조각을 붙이고 서식을 준다. o = { size, b(굵게), u(밑줄), color }
function _pdfRun_(p, text, o) {
  o = o || {}; text = String(text == null ? '' : text); if (!text) return;
  var start = p.editAsText().getText().length; p.appendText(text); var t = p.editAsText(), end = start + text.length - 1;
  _pdfTry_('글꼴', function () { t.setFontFamily(start, end, PDF_FONT_); });
  _pdfTry_('크기', function () { t.setFontSize(start, end, o.size || 11); });
  _pdfTry_('굵기', function () { t.setBold(start, end, !!o.b); });
  _pdfTry_('밑줄', function () { t.setUnderline(start, end, !!o.u); });
  _pdfTry_('색', function () { t.setForegroundColor(start, end, o.color || _PDF_INK_); });
}
// 새 문단 — 몸통(body)이나 표 칸(cell) 어디든. opt = { align('C'|'R'|'L'), before, after, line, indent(왼쪽), first(첫 줄) }. reuseFirst 면 칸에 이미 있는 첫 문단을 비우고 쓴다.
function _pdfPara_(box, runs, opt, reuseFirst) {
  opt = opt || {};
  var p;
  if (reuseFirst) { p = box.getChild(0).asParagraph(); _pdfTry_('비우기', function () { p.clear(); }); }
  else { p = box.appendParagraph(' '); _pdfTry_('공백지우기', function () { p.editAsText().deleteText(0, 0); }); }          // 빈 문자열 문단이 칸 안에서 거부될 수 있어 공백 한 칸으로 만든 뒤 지운다
  (Array.isArray(runs) ? runs : [runs]).forEach(function (r) { if (typeof r === 'string') r = { t: r }; _pdfRun_(p, r.t, r); });
  _pdfTry_('정렬', function () { p.setAlignment(opt.align === 'C' ? DocumentApp.HorizontalAlignment.CENTER : opt.align === 'R' ? DocumentApp.HorizontalAlignment.RIGHT : DocumentApp.HorizontalAlignment.LEFT); });
  _pdfTry_('위여백', function () { p.setSpacingBefore(opt.before || 0); });
  _pdfTry_('아래여백', function () { p.setSpacingAfter(opt.after == null ? 0 : opt.after); });
  _pdfTry_('줄간격', function () { p.setLineSpacing(opt.line || 1.3); });
  if (opt.indent != null) _pdfTry_('들여쓰기', function () { p.setIndentStart(opt.indent); });
  if (opt.first != null) _pdfTry_('첫줄', function () { p.setIndentFirstLine(opt.first); });
  return p;
}
function _pdfImg_(p, blob, w, h) { var im = p.appendInlineImage(blob); _pdfTry_('그림크기', function () { im.setWidth(w); im.setHeight(h); }); return im; }
function _pdfLogo_(box, align, w, before) {
  var blob = _pdfBlobLogo_(); if (!blob) return null;
  var p = _pdfPara_(box, [''], { align: align, before: before || 0, after: 0 }), im = p.appendInlineImage(blob);
  _pdfTry_('그림크기', function () { var ow = Number(im.getWidth()), oh = Number(im.getHeight()); im.setWidth(w); im.setHeight(Math.round(ow > 0 && oh > 0 ? w * oh / ow : w * 0.4)); });
  return p;
}
// 문구(02_forms.js)를 읽어 marks 에 든 구절만 굵게·밑줄 조각으로 나눈다(문구는 한 곳에서만 고치도록).
function _pdfMarked_(text, marks, size) {
  var runs = [], rest = String(text);
  while (rest) {
    var best = -1, bm = '';
    marks.forEach(function (m) { var i = rest.indexOf(m); if (i >= 0 && (best < 0 || i < best)) { best = i; bm = m; } });
    if (best < 0) { runs.push({ t: rest, size: size }); break; }
    if (best > 0) runs.push({ t: rest.slice(0, best), size: size });
    runs.push({ t: bm, size: size, b: true, u: true }); rest = rest.slice(best + bm.length);
  }
  return runs;
}
function _pdfCell_(table, r, c, pad, padH) {
  var cell = table.getCell(r, c); pad = pad == null ? 6 : pad; padH = padH == null ? 8 : padH;
  _pdfTry_('칸여백', function () { cell.setPaddingTop(pad); cell.setPaddingBottom(pad); cell.setPaddingLeft(padH); cell.setPaddingRight(padH); });
  return cell;
}
// 표 — 빈 문자열 칸은 공백 한 칸으로(빈 글자는 못 넣는다)
function _pdfTable_(body, rows, widths, borderW) {
  var t = body.appendTable(rows.map(function (r) { return r.map(_pdfNE_); }));
  _pdfTry_('표선', function () { t.setBorderWidth(borderW == null ? 1 : borderW); t.setBorderColor('#000000'); });
  (widths || []).forEach(function (w, i) { _pdfTry_('칸너비', function () { t.setColumnWidth(i, w); }); });
  return t;
}
function _pdfGap_(body, pt) { var p = body.appendParagraph(' '); _pdfTry_('간격', function () { p.setSpacingBefore(0); p.setSpacingAfter(0); p.setLineSpacing(1); p.editAsText().setFontSize(pt || 4); }); return p; }
function _pdfDateKo_(ymd) { var m = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Number(m[1]) + '년 ' + Number(m[2]) + '월 ' + Number(m[3]) + '일' : String(ymd); }
// (맨 아래 회색 '제출 …·방식 …·확인번호 …' 줄은 2026-11-25 사용자 결정으로 뺐다 — 확인번호가 문자 링크의 열쇠와 같은 값이라 서류에 찍지 않는다. 제출 일시·방식은 서류 현황 화면과 서류요청 시트에 남는다.)
// 표 한 칸에 글 하나를 가운데/왼쪽으로 쓴다(칸의 첫 문단을 그대로 씀)
function _pdfCellText_(cell, text, o) {
  o = o || {}; var p = cell.getChild(0).asParagraph(); _pdfTry_('비우기', function () { p.clear(); });
  if (text !== '' && text != null) _pdfRun_(p, text, { size: o.size || 10, b: o.b, color: o.color });
  _pdfTry_('정렬', function () { p.setAlignment(o.left ? DocumentApp.HorizontalAlignment.LEFT : DocumentApp.HorizontalAlignment.CENTER); });
  if (o.bg) _pdfTry_('바탕', function () { cell.setBackgroundColor(o.bg); });
  if (o.mid) { _pdfTry_('세로가운데', function () { cell.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER); }); _pdfTry_('문단간격', function () { p.setSpacingBefore(0); p.setSpacingAfter(0); p.setLineSpacing(1.15); }); }          // 칸 안에서 위아래 가운데 + 문단 간격을 모두 같게(굵은 글자 칸과 보통 글자 칸이 높이가 달라 보이던 것)
}

// ── 한 쪽을 꽉 채우기(2026-11-25 사용자 요청: 글자를 키우고, 줄 간격이 아니라 문단과 문단 사이를 넓혀 위아래를 채운다) ──
//   _PDF_Z_ 는 0~1 — 0 이면 '한 쪽에 들어가는 것이 확인된 촘촘한 모양'(2026-11-25 시험), 1 이면 '꽉 채운 모양'. 모든 크기·간격이 이 둘 사이를 _Q_(촘촘값, 꽉찬값) 으로 오간다.
//   01_submit.js 가 먼저 1 로 만들고, PDF 가 2쪽 이상이면(긴 답변 등) 0.6 → 0.3 → 0 으로 줄여 다시 만든다.
var _PDF_Z_ = 1;
function _Q_(a0, a1) { return Math.round((a0 + (a1 - a0) * _PDF_Z_) * 10) / 10; }

// ── 가족협약서 ──
function _pdfFamily_(body, req, c, f) {
  var name = String(req['회원명']), t = _pdfTable_(body, [['']], [515], 1.5);
  if (_PDF_Z_ >= 0.99) _pdfTry_('높이', function () { t.getRow(0).setMinimumHeight(762); });          // 쪽 전체를 상자로 채움(위아래 여백을 뺀 높이)
  var cell = _pdfCell_(t, 0, 0, _Q_(18, 24), _Q_(26, 30));
  _pdfPara_(cell, [{ t: '협 약 서', size: _Q_(22, 27) }], { align: 'C', before: _Q_(6, 12), after: _Q_(20, 38), line: 1.1 }, true);
  var intro = _fillName_(f.서문, '\u0001').split('\u0001'), z = _Q_(12, 14);
  _pdfPara_(cell, [{ t: intro[0], size: z }, { t: name, size: z, b: true, u: true }, { t: intro[1] || '', size: z }], { line: _Q_(1.5, 1.15), after: _Q_(14, 30), first: 10 });
  f.조항.forEach(function (x, i) { _pdfPara_(cell, [{ t: (i + 1) + '. ' + x, size: _Q_(11.5, 13), b: true }], { line: _Q_(1.45, 1.15), after: _Q_(8, 22), indent: 24, first: 0 }); });
  _pdfPara_(cell, [{ t: '☑ ' + f.동의문, size: _Q_(11.5, 13), b: true }], { before: _Q_(4, 10), after: _Q_(10, 20), align: 'C', line: 1.15 });
  _pdfPara_(cell, [{ t: _pdfDateKo_(_str_(req['제출일시']).slice(0, 10)), size: _Q_(12, 14) }], { align: 'C', before: _Q_(8, 14), after: _Q_(12, 26), line: 1.15 });
  var rel = c.관계 === '기타(직접 입력)' ? c.관계기타 : c.관계;
  var p1 = _pdfPara_(cell, [{ t: '보 호 자 성 명 :  ', size: _Q_(12, 14) }, { t: c.보호자성명 + '   ', size: _Q_(12, 14), b: true }], { align: 'R', after: _Q_(2, 6), line: 1.15 }); _pdfImg_(p1, _pdfBlobSig_(req), _Q_(104, 122), _Q_(42, 49));
  _pdfPara_(cell, [{ t: '회원과의 관계 :  ', size: _Q_(12, 14) }, { t: rel, size: _Q_(12, 14), b: true }], { align: 'R', after: _Q_(12, 28), line: 1.15 });
  _pdfLogo_(cell, 'C', _Q_(150, 176), _Q_(8, 18));
}

// ── 개인정보 수집 및 이용 동의서 ──
function _pdfPriv_(body, req, c, f) {
  var name = String(req['회원명']), S = _Q_(9, 10), L = _Q_(1.2, 1.12), G = _Q_(0, 2), ymd = _pdfDateKo_(c.생년월일);
  var t = _pdfTable_(body, [[''], [''], [''], [''], [''], [''], [''], [''], [''], ['']], [515], 1);
  var yes = function (v) { return (v === '예' ? '☑' : '☐') + ' 예      ' + (v === '아니오' ? '☑' : '☐') + ' 아니오'; };
  var cl = function (r) { return _pdfCell_(t, r, 0, _Q_(2, 5), _Q_(7, 9)); };
  _pdfPara_(cl(0), [{ t: f.제목, size: _Q_(16, 19), b: true }], { align: 'C', before: _Q_(4, 8), after: _Q_(4, 8), line: 1.1 }, true);
  _pdfPara_(cl(1), [{ t: '☐ 동의자 성명 :  ', size: _Q_(10, 11), b: true }, { t: name, size: _Q_(10, 11) }, { t: '                        ☐ 생년월일 :  ', size: _Q_(10, 11), b: true }, { t: ymd, size: _Q_(10, 11) }], { before: _Q_(2, 5), after: _Q_(2, 5), line: L }, true);
  _pdfPara_(cl(2), [{ t: f.서문, size: S }], { line: L, first: 12, before: _Q_(2, 3), after: _Q_(2, 3) }, true);
  var sec = function (r, s) {
    var cell = cl(r); _pdfPara_(cell, [{ t: s.제목, size: S }], { line: L, after: G }, true);
    s.줄.forEach(function (x) { _pdfPara_(cell, [{ t: x, size: S }], { line: L, after: G, indent: x.charAt(0) === ':' ? 12 : 0, first: 0 }); }); return cell;
  };
  sec(3, f.항목[0]); sec(4, f.항목[1]); sec(5, f.항목[2]);
  var q1 = cl(6); _pdfPara_(q1, [{ t: f.질문1.제목, size: S }], { line: L, after: G }, true); _pdfPara_(q1, [{ t: '  ' + f.질문1.문장 + '            ', size: S }, { t: yes(c.수집이용), size: S, b: true }], { line: L });
  var q2 = sec(7, f.항목[3]); _pdfPara_(q2, [{ t: '  ' + f.질문2.문장 + '            ', size: S }, { t: yes(c.제3자제공), size: S, b: true }], { line: L });
  _pdfPara_(cl(8), [{ t: f.안내, size: S }], { line: L, before: _Q_(2, 3), after: _Q_(2, 3) }, true);
  var last = cl(9); _pdfPara_(last, [{ t: _pdfDateKo_(_str_(req['제출일시']).slice(0, 10)), size: _Q_(11, 12.5) }], { align: 'C', before: _Q_(4, 10), after: _Q_(6, 16), line: 1.15 }, true);
  var p = _pdfPara_(last, [{ t: '동의인 :  ', size: _Q_(10.5, 11.5) }, { t: name + '     ', size: _Q_(10.5, 11.5), b: true }, { t: '(서명)  ', size: _Q_(8.5, 9) }], { align: 'R', after: _Q_(2, 6), line: 1.15 }); _pdfImg_(p, _pdfBlobSig_(req), _Q_(96, 110), _Q_(38, 44));
  _pdfLogo_(body, 'R', _Q_(130, 150), _Q_(6, 12));
}

// ── 재등록 신청서 ──
function _pdfRereg_(body, req, c, f) {
  var disp0 = _jsonOf_(req['표시JSON']), name = String(req['회원명']), S = _Q_(10, 12);
  var disp = { 활동기간: c.활동기간 != null ? c.활동기간 : disp0.활동기간, 소속부서: c.소속부서 != null ? c.소속부서 : disp0.소속부서, 월별만남직원: c.월별만남직원 != null ? c.월별만남직원 : disp0.월별만남직원 };          // 회원이 화면에서 적거나 고친 값(없으면 요청 때 채워 둔 기관 기록)
  _pdfPara_(body, [{ t: f.제목, size: _Q_(19, 24), b: true }], { align: 'C', before: _Q_(2, 8), after: _Q_(10, 20), line: 1.1 });
  _pdfPara_(body, _pdfMarked_(f.서문, ['회원 스스로', '클럽하우스 멤버십 선택권이 당사자에게 있다'], S), { line: _Q_(1.4, 1.15), after: _Q_(8, 18), first: 6 });
  _pdfPara_(body, [{ t: '1. 재등록 신청', size: _Q_(12, 14), b: true }], { before: _Q_(0, 6), after: _Q_(4, 9), line: 1.2 });
  var v1 = ['활동기간', String(disp.활동기간 || ''), '소속부서', String(disp.소속부서 || ''), '월별만남직원', String(disp.월별만남직원 || '')];
  var t1 = _pdfTable_(body, [v1], [_Q_(56, 54), _Q_(158, 170), _Q_(56, 54), _Q_(84, 78), _Q_(76, 76), _Q_(85, 83)], 1);          // 칸 너비를 글자 길이에 맞춰 한 줄로
  for (var i = 0; i < 6; i++) { _pdfCell_(t1, 0, i, _Q_(4, 7), _Q_(4, 5)); _pdfCellText_(t1.getCell(0, i), v1[i], { size: _Q_(9, 10.5), b: i % 2 === 0, mid: true, bg: i % 2 === 0 ? '#f2f2f2' : null }); }          // 이 줄은 제목칸·값칸 모두 가운데 정렬(가로·세로)
  _pdfGap_(body, 1);
  var t2 = _pdfTable_(body, [['']], [515], 1); _pdfTry_('높이', function () { t2.getRow(0).setMinimumHeight(_Q_(64, 112)); }); var c2 = _pdfCell_(t2, 0, 0, _Q_(5, 8));
  _pdfPara_(c2, [{ t: '▷ 활동목적 및 요청사항', size: _Q_(9.5, 11), b: true }], { after: _Q_(3, 6), line: 1.2 }, true); _pdfPara_(c2, [{ t: c.활동목적, size: _Q_(10, 12) }], { line: _Q_(1.35, 1.15) });
  _pdfPara_(body, [{ t: '2. 변동사항', size: _Q_(12, 14), b: true }], { before: _Q_(10, 20), after: _Q_(4, 9), line: 1.2 });
  var rows = [['', '예', '아니요', '변동내용']]; c.변동.forEach(function (x) { rows.push([x.항목, x.변경 === '있음' ? '✔' : '', x.변경 === '없음' ? '✔' : '', x.변경 === '있음' ? x.내용 : '']); });
  var t3 = _pdfTable_(body, rows, [100, 50, 50, 315], 1);
  for (var r = 0; r < rows.length; r++) for (var k = 0; k < 4; k++) {
    _pdfCell_(t3, r, k, _Q_(3, 6), 6); _pdfCellText_(t3.getCell(r, k), rows[r][k], { size: _Q_(9.5, 11.5), b: r === 0 || ((k === 1 || k === 2) && !!rows[r][k]), left: k === 3 && r > 0, bg: r === 0 || k === 0 ? '#f2f2f2' : null });
  }
  _pdfPara_(body, [{ t: f.신청문, size: _Q_(11.5, 13.5), b: true }], { align: 'C', before: _Q_(14, 26), after: _Q_(8, 16), line: 1.2 });
  _pdfPara_(body, [{ t: _pdfDateKo_(_str_(req['제출일시']).slice(0, 10)), size: _Q_(10.5, 12) }], { align: 'R', after: _Q_(3, 8), line: 1.2 });
  var p = _pdfPara_(body, [{ t: '신청인 :  ', size: _Q_(10.5, 12) }, { t: name + '     ', size: _Q_(10.5, 12), b: true }], { align: 'R', after: _Q_(2, 6), line: 1.2 }); _pdfImg_(p, _pdfBlobSig_(req), _Q_(100, 116), _Q_(40, 46));
  _pdfLogo_(body, 'C', _Q_(150, 170), _Q_(8, 16));
}

function _pdfLayout_(doc, req, c, f, z) {
  _PDF_WARN_ = []; _PDF_Z_ = z == null ? 1 : z;
  var body = doc.getBody(); body.clear();
  _pdfTry_('쪽크기', function () { body.setPageWidth(595.28); body.setPageHeight(841.89); });
  _pdfTry_('쪽여백', function () { body.setMarginTop(30); body.setMarginBottom(24); body.setMarginLeft(40); body.setMarginRight(40); });
  var s = String(req['서류']);
  if (s === '가족협약서') _pdfFamily_(body, req, c, f); else if (s === '개인정보동의서') _pdfPriv_(body, req, c, f); else _pdfRereg_(body, req, c, f);
  _pdfTry_('첫문단지우기', function () { var first = body.getChild(0); if (first.getType() === DocumentApp.ElementType.PARAGRAPH && first.asParagraph().getText() === '' && body.getNumChildren() > 1) body.removeChild(first); });
  if (_PDF_WARN_.length) Logger.log('PDF 모양 지정 중 건너뛴 곳 ' + _PDF_WARN_.length + '개: ' + _PDF_WARN_.slice(0, 8).join(' | '));
}
