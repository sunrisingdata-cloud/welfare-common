// ============================================================================
// 서류 제출 서버 — rpc 허용목록 + 열기(subOpen) + 제출(subSubmit) + PDF 만들기
//   access:ANYONE 이라 브라우저 콘솔에서 google.script.run 으로 전역 함수를 직접 부를 수 있다 → 밖에 노출되는 이름은 아래 허용목록(subOpen·subSubmit)뿐.
//   열쇠 = 요청ID(12자 영소문자·숫자, 첫 글자는 영문 — 시트가 숫자로 바꾸지 않게 / 예전 32자도 유효. 62비트라 추측 불가 + 틀린 열쇠는 10분에 300번까지만). 요청 하나로 서류 하나를 한 번만 낼 수 있고(제출하면 링크가 닫힘), 기한이 지나면 열리지 않는다.
//   받는 사람 정보(연락처·생성자 등)는 화면에 돌려주지 않는다 — 회원 이름과 그 서류에 필요한 표시 정보만.
// ============================================================================
var _RPC_ALLOW_LIST_ = ['subOpen', 'subSubmit'];
function rpc(fn, args) {
  var name = String(fn || '');
  if (!name || name.charAt(0) === '_' || _RPC_ALLOW_LIST_.indexOf(name) < 0) throw new Error('허용되지 않은 요청입니다: ' + name);
  var f = globalThis[name];
  if (typeof f !== 'function') throw new Error('알 수 없는 요청입니다: ' + name);
  return f.apply(null, args || []);
}

var _SIG_MAX_ = 45000;          // 서명 이미지 글자 수 한도(시트 한 칸 5만 자 아래)
function _validSigUrl_(s) { return typeof s === 'string' && s.length > 40 && s.length <= _SIG_MAX_ && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(s); }
function _tokenOk_(t) { return /^([0-9a-f]{32}|[a-z][a-z0-9]{11})$/.test(String(t || '')); }          // 새 열쇠는 12자(문자나라 {내용} 칸이 약 20자까지만 받아서 — 문자 링크의 앞부분은 문구에 고정하고 이 열쇠만 {내용}으로 넣는다). 예전 32자 열쇠도 그대로 열린다.

// 요청ID → 요청 줄 { _row, <머리글>: 값 } (없으면 null). 첫 열만 읽어 줄을 찾고 그 줄만 통째로 읽는다.
function _findReq_(token) {
  if (!_tokenOk_(token)) return null;
  var sh = _reqSheet_(), n = sh.getLastRow(); if (n < 2) return null;
  var ids = sh.getRange(2, 1, n - 1, 1).getValues(), row = -1;
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === token) { row = i + 2; break; }
  if (row < 0) return null;
  var hm = _headerMap_(sh), v = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0], o = { _row: row };
  Object.keys(hm).forEach(function (k) { o[k] = v[hm[k]]; });
  return o;
}
function _setReq_(row, obj) {
  var sh = _reqSheet_(), hm = _headerMap_(sh);
  Object.keys(obj).forEach(function (k) { if (hm[k] != null) sh.getRange(row, hm[k] + 1).setValue(obj[k]); });
}
function _jsonOf_(s) { try { return JSON.parse(String(s || '')) || {}; } catch (e) { return {}; } }
function _expired_(req) { var e = Number(req['만료일시']); return !(e > Date.now()); }

// ── 열기 ───────────────────────────────────────────────────────────────────
function subOpen(token) {
  var req = _findReq_(token);
  if (!req || !_formOf_(req['서류'])) { _throttle_('subbad', 300, 600); return { 상태: '없음' }; }
  var st = String(req['상태']);
  if (st === '제출') return { 상태: '제출됨', 서류: String(req['서류']), 제출일: _str_(req['제출일시']).slice(0, 10) };
  if (st === '취소') return { 상태: '취소' };
  if (_expired_(req)) return { 상태: '만료' };
  var disp = _jsonOf_(req['표시JSON']), show = {};
  if (disp.활동기간 != null) show.활동기간 = String(disp.활동기간);
  if (disp.담당직원 != null || disp.월별만남직원 != null) show.담당직원 = String(disp.담당직원 != null ? disp.담당직원 : disp.월별만남직원);          // 옛 서비스기록이 채운 월별만남직원도 담당 직원 칸에 미리 보여 준다
  return { 상태: '열림', 서류: String(req['서류']), 연도: String(req['연도']), 회원명: String(req['회원명']), 표시: show, 양식: _formOf_(req['서류'], req['회원명']), 관계목록: _REL_LIST_, 변동항목: _CHG_ITEMS_, 오늘: _todayStr_(), 푸터: _formFoot_() };
}

// ── 확인(검사) — 서류마다 필요한 칸만 받는다. 모르는 칸은 버린다. ───────────────────────────────
function _txt_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max); }
function _validDate_(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return false;
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]); if (y < 1900 || y > new Date().getFullYear()) return false;
  var dt = new Date(Date.UTC(y, mo - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
function _validate_(서류, a) {
  a = a || {};
  if (서류 === '가족협약서') {
    if (a.동의 !== true) return { msg: '동의에 체크해 주세요.' };
    var name = _txt_(a.보호자성명, 30); if (!name) return { msg: '보호자 성명을 적어 주세요.' };
    var rel = _txt_(a.관계, 20); if (_REL_LIST_.indexOf(rel) < 0) return { msg: '회원과의 관계를 골라 주세요.' };
    var relx = '';
    if (rel === '기타(직접 입력)') { relx = _txt_(a.관계기타, 20); if (!relx) return { msg: '회원과의 관계를 직접 적어 주세요.' }; }
    return { clean: { 동의: true, 보호자성명: name, 관계: rel, 관계기타: relx } };
  }
  if (서류 === '개인정보동의서') {
    var b = _txt_(a.생년월일, 10); if (!_validDate_(b)) return { msg: '생년월일을 올바르게 입력해 주세요.' };
    var c1 = _txt_(a.수집이용, 4), c2 = _txt_(a.민감정보, 4), c3 = _txt_(a.제3자제공, 4), yn = function (x) { return x === '예' || x === '아니오'; };
    if (!yn(c1)) return { msg: '개인정보 수집·이용 동의 여부를 골라 주세요.' };
    if (!yn(c2)) return { msg: '민감정보 처리 동의 여부를 골라 주세요.' };
    if (!yn(c3)) return { msg: '제3자 제공 동의 여부를 골라 주세요.' };
    return { clean: { 생년월일: b, 수집이용: c1, 민감정보: c2, 제3자제공: c3 } };
  }
  if (서류 === '재등록신청서') {
    var purpose = _txt_(a.활동목적, 1500); if (!purpose) return { msg: '활동 목적 및 요청사항을 적어 주세요.' };
    var list = Array.isArray(a.변동) ? a.변동 : [], out = [], last = _CHG_ITEMS_.length - 1;
    for (var i = 0; i < _CHG_ITEMS_.length; i++) {
      var it = list[i] || {}, cg = _txt_(it.변경, 4), text = _txt_(it.내용, 300);
      if (i === last) { out.push({ 항목: _CHG_ITEMS_[i], 변경: text ? '있음' : '없음', 내용: text }); continue; }          // '기 타' 는 한글 양식처럼 예·아니요 없이 글만 — 적었으면 변동 있음
      if (cg !== '있음' && cg !== '없음') return { msg: '변동사항 "' + _CHG_ITEMS_[i] + '" 을(를) 골라 주세요.' };
      if (cg === '있음' && !text) return { msg: '"' + _CHG_ITEMS_[i] + '" 바뀐 내용을 적어 주세요.' };
      out.push({ 항목: _CHG_ITEMS_[i], 변경: cg, 내용: cg === '있음' ? text : '' });
    }
    var clean = { 활동목적: purpose, 변동: out };
    if (a.활동기간 !== undefined) clean.활동기간 = _txt_(a.활동기간, 60); if (a.담당직원 !== undefined) clean.담당직원 = _txt_(a.담당직원, 40);          // 화면이 보내지 않은 칸은 요청 때 채워 둔 기관 기록을 그대로 쓴다
    return { clean: clean };
  }
  return { msg: '알 수 없는 서류예요.' };
}
function _summary_(서류, 이름, c, 일) {
  var ymd = function (s) { var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Number(m[1]) + '년 ' + Number(m[2]) + '월 ' + Number(m[3]) + '일' : String(s); };
  if (서류 === '가족협약서') return ['회원: ' + 이름, '보호자: ' + c.보호자성명 + ' (' + (c.관계 === '기타(직접 입력)' ? c.관계기타 : c.관계) + ')', '작성일: ' + ymd(일), '서명: 받음'];
  if (서류 === '개인정보동의서') return ['동의자: ' + 이름, '수집·이용: ' + c.수집이용, '민감정보: ' + c.민감정보, '제3자 제공: ' + c.제3자제공, '작성일: ' + ymd(일), '서명: 받음'];
  var ch = c.변동.filter(function (x) { return x.변경 === '있음'; }).map(function (x) { return x.항목; });
  return ['신청인: ' + 이름, '달라진 점: ' + (ch.length ? ch.join(', ') : '없음'), '신청일: ' + ymd(일), '서명: 받음'];
}

// ── 제출 ───────────────────────────────────────────────────────────────────
function subSubmit(token, answers, sig) {
  if (!_tokenOk_(token)) return { success: false, message: '링크가 맞지 않아요.' };
  if (!_validSigUrl_(sig)) return { success: false, message: '서명이 맞지 않거나 너무 커요. 지우고 다시 서명해 주세요.' };
  var lock = LockService.getScriptLock(), req, v, now, day;
  lock.waitLock(20000);
  try {
    req = _findReq_(token);
    if (!req || !_formOf_(req['서류'])) { _throttle_('subpost', 200, 600); return { success: false, message: '링크가 맞지 않아요.' }; }          // 없는 열쇠만 센다(subOpen 과 같이) — 올바른 링크의 제출은 남이 막을 수 없다
    var st = String(req['상태']);
    if (st === '제출') return { success: false, 이미: true, message: '이미 낸 서류예요.' };
    if (st === '취소') return { success: false, message: '취소된 링크예요. 담당 사회사업가에게 새 링크를 요청해 주세요.' };
    if (_expired_(req)) return { success: false, message: '기한이 지난 링크예요. 담당 사회사업가에게 새 링크를 요청해 주세요.' };
    v = _validate_(String(req['서류']), answers);
    if (!v.clean) return { success: false, message: v.msg };
    now = _nowStr_(); day = now.slice(0, 10);
    var saved = JSON.stringify(v.clean);
    if (saved.length > 20000) return { success: false, message: '입력한 내용이 너무 길어요. 줄여서 다시 보내 주세요.' };
    _setReq_(req._row, { 상태: '제출', 제출JSON: saved, 서명: sig, 제출일시: now, 제출방식: String(req['받는방식'] || ''), 처리메모: '' });
  } finally { lock.releaseLock(); }
  // 저장은 끝났다 — PDF 는 따로 만들고, 실패해도 제출은 그대로(매시간 다시 시도).
  var pdf = _tryPdf_(token);
  return { success: true, 요약: _summary_(String(req['서류']), String(req['회원명']), v.clean, day), PDF: !!pdf };
}

// ── PDF — 구글 문서로 짜서 PDF 로 내보낸다(서명 그림이 확실히 들어가는 방식). 폴더: 서비스기록_PDF/회원서류/회원명(회원ID)/ ──
var PDF_ROOT_FOLDER_NAME = '서비스기록_PDF';
function _subFolder_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function _pdfFolder_(req) {
  var it = DriveApp.getFoldersByName(PDF_ROOT_FOLDER_NAME), root = it.hasNext() ? it.next() : DriveApp.createFolder(PDF_ROOT_FOLDER_NAME);
  var safe = function (s) { return String(s).replace(/[\\/:*?"<>|]/g, '_'); };
  return _subFolder_(_subFolder_(root, '회원서류'), safe(req['회원명']) + '(' + safe(req['회원ID']) + ')');
}
function _ymdKo_(s) { var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Number(m[1]) + '년 ' + Number(m[2]) + '월 ' + Number(m[3]) + '일' : String(s); }

// 재등록 신청서의 활동기간·담당 직원 — 회원이 화면에서 적거나 고친 값, 없으면 요청 때 채워 둔 기관 기록(옛 월별만남직원 포함)
function _rereg2_(c, disp) { return { 활동기간: c.활동기간 != null ? c.활동기간 : disp.활동기간, 담당직원: c.담당직원 != null ? c.담당직원 : (disp.담당직원 != null ? disp.담당직원 : disp.월별만남직원) }; }
// 서류별 본문 줄 [{t, b(굵게), s(작게), c(가운데)}] — 화면과 같은 문구(02_forms.js)에서 만든다.
function _pdfLines_(req, c, 일) {
  var f = _formOf_(req['서류'], req['회원명']), 이름 = String(req['회원명']), 서류 = String(req['서류']), disp = _jsonOf_(req['표시JSON']), L = [];
  var kv = function (k, v) { L.push({ t: k + ': ' + v }); };
  if (서류 === '가족협약서') {
    L.push({ t: _fillName_(f.서문, 이름) });
    f.조항.forEach(function (t, i) { L.push({ t: (i + 1) + '. ' + t }); });
    L.push({ t: '☑ ' + f.동의문, b: true });
    L.push({ t: '' }); kv('보호자 성명', c.보호자성명); kv('회원과의 관계', c.관계 === '기타(직접 입력)' ? c.관계기타 : c.관계); kv('작성일', _ymdKo_(일));
  } else if (서류 === '개인정보동의서') {
    kv('동의자 성명', 이름); kv('생년월일', c.생년월일); L.push({ t: '' });
    L.push({ t: f.서문 });
    f.항목.forEach(function (s) { L.push({ t: s.제목, b: true }); s.줄.forEach(function (x) { L.push({ t: x }); }); });
    L.push({ t: '' });
    [['질문1', c.수집이용], ['질문2', c.민감정보], ['질문3', c.제3자제공]].forEach(function (q) { L.push({ t: f[q[0]].제목, b: true }); L.push({ t: f[q[0]].문장 + '  → ' + (q[1] || '답 없음') }); });
    L.push({ t: '' }); kv('작성일', _ymdKo_(일));
  } else {
    L.push({ t: f.서문 }); L.push({ t: '' });
    var d2 = _rereg2_(c, disp);
    kv('성명', 이름); if (d2.활동기간) kv('활동기간', d2.활동기간); if (d2.담당직원) kv('담당 직원', d2.담당직원);
    L.push({ t: '' }); L.push({ t: '▷ 활동목적 및 요청사항', b: true }); L.push({ t: c.활동목적 }); L.push({ t: '' });
    L.push({ t: '변동사항', b: true });
    c.변동.forEach(function (x) { L.push({ t: '· ' + x.항목 + ': ' + (x.변경 === '있음' ? '예 — ' + x.내용 : '아니요') }); });
    L.push({ t: '' }); L.push({ t: f.신청문 }); kv('신청일', _ymdKo_(일));
  }
  return L;
}
// 예전 단순 양식(05_pdf.js 의 새 양식이 실패했을 때 대신 쓴다)
function _pdfLayoutSimple_(doc, req, c, f, 일) {
  var body = doc.getBody(); body.clear();
  body.setMarginTop(54).setMarginBottom(54).setMarginLeft(62).setMarginRight(62);
  var title = body.appendParagraph(f.제목); title.setHeading(DocumentApp.ParagraphHeading.NORMAL).setAlignment(DocumentApp.HorizontalAlignment.CENTER).setBold(true).setFontSize(18).setSpacingAfter(4);
  var sub = (f.부제 ? f.부제 + ' · ' : '') + req['연도'] + '년';
  body.appendParagraph(sub).setAlignment(DocumentApp.HorizontalAlignment.CENTER).setBold(false).setFontSize(10).setForegroundColor('#666666').setSpacingAfter(14);
  _pdfLines_(req, c, 일).forEach(function (l) {
    var p = body.appendParagraph(l.t); p.setBold(!!l.b).setFontSize(l.s ? 9 : 11).setForegroundColor(l.s ? '#555555' : '#000000').setLineSpacing(1.35).setSpacingAfter(l.t === '' ? 2 : 5);
  });
  var sigP = body.appendParagraph(''); sigP.setSpacingBefore(10);
  var capP = sigP.appendText('서명: '); capP.setBold(true).setFontSize(11);
  var b64 = String(req['서명']).replace(/^data:image\/png;base64,/, '');
  var img = sigP.appendInlineImage(Utilities.newBlob(Utilities.base64Decode(b64), 'image/png', 'sign.png')); img.setWidth(200).setHeight(80);
  body.appendParagraph('제출: ' + _str_(req['제출일시']) + ' · 방식: ' + (req['제출방식'] || '링크')).setFontSize(8).setForegroundColor('#888888').setSpacingBefore(12);
  var fp = body.getParagraphs(); for (var i = 0; i < fp.length; i++) fp[i].editAsText().setFontFamily('Nanum Gothic');
}
// PDF 쪽 수 세기 — 구글이 내보낸 PDF 안의 '/Type /Page' 개수. 세지 못하면(압축되어 보이지 않으면) 0.
function _pdfPages_(blob) {
  try { var m = blob.getDataAsString('ISO-8859-1').match(/\/Type\s*\/Page(?![A-Za-z])/g); return m ? m.length : 0; } catch (e) { return 0; }
}
function _buildPdf_(req, folderOverride) {
  var c = _jsonOf_(req['제출JSON']), f = _formOf_(req['서류'], req['회원명']); if (!f || !c || !Object.keys(c).length) throw new Error('제출 내용이 없습니다.');
  var 일 = _str_(req['제출일시']).slice(0, 10), tmpName = '서류_' + String(req['요청ID']).slice(0, 8);
  var doc = DocumentApp.create(tmpName), docId = doc.getId();
  try {
    var how = '', pdfBlob = null, zs = [1, 0.6, 0.3, 0], pages = 0, used = -1;
    for (var zi = 0; zi < zs.length; zi++) {
      if (zi > 0) doc = DocumentApp.openById(docId);
      try { _pdfLayout_(doc, req, c, f, zs[zi]); how = '새 양식'; used = zs[zi]; }
      catch (e) { Logger.log('새 PDF 양식 실패 — 단순 양식으로 대신: ' + (e && e.message || e)); _pdfLayoutSimple_(doc, req, c, f, 일); how = '단순 양식(' + String(e && e.message || e).slice(0, 80) + ')'; doc.saveAndClose(); pdfBlob = DriveApp.getFileById(docId).getAs('application/pdf'); break; }
      doc.saveAndClose(); pdfBlob = DriveApp.getFileById(docId).getAs('application/pdf'); pages = _pdfPages_(pdfBlob);
      if (pages <= 1) break;          // 한 쪽(또는 세지 못함)이면 끝 — 2쪽 이상이면 간격을 줄여 다시
    }
    if (used >= 0) how += ' 간격 ' + used + (pages ? ' · ' + pages + '쪽' : '');
    var safe = function (s) { return String(s).replace(/[\\/:*?"<>|]/g, '_'); };
    pdfBlob.setName(safe(req['서류']) + '_' + req['연도'] + '_' + safe(req['회원명']) + '(' + safe(req['회원ID']) + ')_' + String(req['요청ID']).slice(0, 6) + '.pdf');
    var file = (folderOverride || _pdfFolder_(req)).createFile(pdfBlob);
    try { file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}          // 기관 계정으로 링크 보기(워크스페이스가 아니면 건너뜀)
    return { id: file.getId(), url: file.getUrl(), how: how };
  } finally { try { DriveApp.getFileById(docId).setTrashed(true); } catch (e) {} }
}
// 제출한 줄의 PDF 를 만들어 시트에 연결한다. 실패하면 사유를 처리메모에 남기고 null.
function _tryPdf_(token) {
  try {
    var req = _findReq_(token); if (!req || String(req['상태']) !== '제출') return null;
    if (String(req['PDF파일ID'] || '').trim()) return { id: String(req['PDF파일ID']), url: String(req['PDF주소'] || '') };
    var r = _buildPdf_(req); _setReq_(req._row, { PDF파일ID: r.id, PDF주소: r.url, 처리메모: '' }); return r;
  } catch (e) {
    try { var rq = _findReq_(token); if (rq) _setReq_(rq._row, { 처리메모: 'PDF 만들기 실패 — ' + String(e && e.message || e).slice(0, 150) }); } catch (e2) {}
    return null;
  }
}
