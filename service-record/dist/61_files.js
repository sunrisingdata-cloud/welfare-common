// ============================================================================
// 파일 첨부 — 프론트에서 base64 로 보내면 구글 드라이브에 저장하고 링크를 돌려준다.
//   저장 위치: PDF 루트 아래 "첨부/<힌트폴더>/"
//   시트에는 JSON 배열 문자열로 저장: [{"url":"...","name":"...","id":"..."}]
// ============================================================================

function _attachFolder_(hint) {
  var root = _pdfRootFolder_();          // 60_pdf.js
  var att = _subFolder_(root, '첨부');
  return hint ? _subFolder_(att, String(hint).replace(/[\\/:*?"<>|]/g, '_')) : att;
}

// 파일이 첨부 폴더(첨부/… 아래, 몇 단계든) 안에 있는지 — 일지 칸에 아무 파일ID 를 적어 넣고 받아 가는 길을 막는다(2026-12-05 보안 점검).
//   앱의 첨부는 전부 uploadFiles·이전 함수가 이 폴더에 만든다. 폴더 밖 파일(옛 링크 등)은 앱이 대신 읽어 주지 않는다 — "열기"로 드라이브에서 연다.
function _isAttachFile_(file) {
  var attId = _attachFolder_().getId(), level = [], it = file.getParents();
  while (it.hasNext()) level.push(it.next());
  for (var d = 0; d < 6 && level.length; d++) {
    var next = [];
    for (var i = 0; i < level.length; i++) {
      if (level[i].getId() === attId) return true;
      var p = level[i].getParents(); while (p.hasNext()) next.push(p.next());
    }
    level = next;
  }
  return false;
}
var _NOT_ATTACH_MSG_ = '앱의 첨부 폴더에 있는 파일이 아니라 앱에서 바로 받을 수 없습니다. "열기"로 드라이브에서 열어 주세요.';

// items: [{ name, mime, b64 }]  (b64 = data URL 접두사 제거된 순수 base64)
// return: [{ url, id, name }]
function uploadFiles(items, hint) {
  _requireStaff_();
  items = items || [];
  var folder = _attachFolder_(hint || '');
  return items.map(function (it) {
    var bytes = Utilities.base64Decode(it.b64);
    var blob = Utilities.newBlob(bytes, it.mime || 'application/octet-stream', it.name || ('file_' + Date.now()));
    var f = folder.createFile(blob);
    return { url: f.getUrl(), id: f.getId(), name: f.getName() };
  });
}

// 시트에 저장된 첨부 JSON → 배열
function parseFiles(cell) {
  if (!cell) return [];
  try {
    var v = JSON.parse(cell);
    if (Array.isArray(v)) return v;
  } catch (e) {
    // 예전 데이터: 콤마/줄바꿈 구분 URL
    return String(cell).split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(String)
      .map(function (u) { return { url: u, name: u }; });
  }
  return [];
}


// ── 일지 PDF 내려받기 — 결재완료 일지의 PDF 를 앱이 드라이브에서 읽어 브라우저로 보낸다(2026-10-27) ──
//   드라이브 링크는 폴더 공유 권한이 없는 직원에겐 안 열리므로 앱(배포자 권한)이 대신 읽는다(downloadMeetingFile 과 같은 방식).
//   kind: '세션' | '전체' | '기타'. PDF 가 아직 없으면(결재완료인데 자동 생성이 안 된 경우) 지금 만든다.
// 열쇠 칸으로 그 줄 하나를 찾는다 — 시트를 한 번에 읽어(호출 1번) 메모리에서 찾는다. 예전엔 헤더·마지막 행·열쇠 열·그 줄·헤더를 따로 읽어 7번 호출했고 그것만 3~5초였다(2026-11-24 실측).
function _findRowByKey_(sh, keyCol, id) {
  var vals = sh.getDataRange().getValues(); if (vals.length < 2) return null;
  var head = vals[0].map(function (h) { return String(h == null ? '' : h).trim(); }), ki = head.indexOf(keyCol); if (ki < 0) return null;
  var key = String(id).trim();
  for (var i = 1; i < vals.length; i++) if (String(vals[i][ki]).trim() === key) {
    var o = { _row: i + 1 }; head.forEach(function (h, c) { if (h) o[h] = vals[i][c]; }); return o;
  }
  return null;
}
// 시트 열기만(헤더 보강 같은 부가 작업 없이) — PDF 받기는 읽기만 하므로
function _plainSheet_(ssKey, name) { var s = _ss_(ssKey).getSheetByName(name); if (!s) throw new Error('시트 없음: ' + name); return s; }
// 일지 한 건의 PDF 정보(결재상태·PDF 주소)를 5분 기억한다 — 한 번 찾은 뒤(마우스를 올려 미리 받을 때) 누르면 시트를 다시 읽지 않는다. PDF 를 새로 만들면 지운다(renderPdfForRef_).
function _pdfMetaKey_(id) { return 'pdfmeta:' + String(id).trim(); }
function downloadJournalPdf(kind, id, code) {
  _requireStaff_();
  _tm_('PDF:권한확인');
  try {
    var cache = CacheService.getScriptCache(), mk = _pdfMetaKey_(id), meta = null;
    try { meta = JSON.parse(cache.get(mk) || 'null'); } catch (e) {}
    if (meta && meta.k === kind + '|' + (code || '') && meta.url) _tm_('PDF:기억에서찾음');
    else {
      meta = null;
      var row, ref;
      if (kind === '세션') {
        row = _findRowByKey_(_plainSheet_('일지_SS_ID', '세션'), '세션ID', id);
        if (row) ref = { ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: row['세션ID'], jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '소그룹세션',
          pdfOpts: { 프로그램명: row['프로그램명'], 프로그램코드: row['프로그램코드'], 일지ID: row['세션ID'] } };
      } else if (kind === '전체' || kind === '기타') {
        row = _findRowByKey_(_plainSheet_('일지_SS_ID', _MEET_[kind].sheet), '회의ID', id);
        if (row) ref = _meetRef_(kind, row['회의ID']);
      } else if (kind === '개별' || kind === 'ISP') {          // 개별지원 일지·기록지(ISP) — 목록에서도 받을 수 있게(2026-11-02)
        var T = kind === '개별' ? IND_TYPES[code] : ISP_TYPES[code];
        if (!T) return { success: false, message: '일지 종류를 알 수 없습니다.' };
        row = _findRowByKey_(_plainSheet_('개별지원_SS_ID', T.sheet), '일지ID', id);
        if (row) ref = (kind === '개별' ? _indRef_ : _ispRef_)(code, row['일지ID']);
      } else return { success: false, message: '일지 종류를 알 수 없습니다.' };
      _tm_('PDF:일지찾기');
      if (!row) return { success: false, message: '일지를 찾을 수 없습니다.' };
      if (['결재완료', '완료'].indexOf(String(row['결재상태'])) === -1) return { success: false, message: '결재가 끝난 일지만 PDF 를 받을 수 있습니다.' };
      var url0 = String(row['PDF_URL'] || '').trim();
      if (!url0) {
        var res = renderPdfForRef_(ref);
        if (!res || !res.url) return { success: false, message: res && res.reason ? 'PDF 를 만들 수 없습니다: ' + res.reason : 'PDF 를 만들지 못했습니다. 관리자에게 알려 주세요.' };
        url0 = res.url; _tm_('PDF:새로만들기');
      }
      meta = { k: kind + '|' + (code || ''), url: url0 };
      try { cache.put(mk, JSON.stringify(meta), 300); } catch (e) {}
    }
    var fid = _driveIdFromUrl_(meta.url);
    if (!fid) return { success: false, message: 'PDF 파일 주소를 읽지 못했습니다.' };
    var file = DriveApp.getFileById(fid), size = file.getSize();
    if (size > 20 * 1024 * 1024) return { success: false, message: 'PDF 가 커서(' + Math.round(size / 1048576) + 'MB) 앱에서 바로 받을 수 없습니다. 관리자에게 알려 주세요.' };
    _tm_('PDF:드라이브파일열기');
    var blob = file.getBlob(), bytes = blob.getBytes(); _tm_('PDF:내용읽기');
    var b64 = Utilities.base64Encode(bytes); _tm_('PDF:base64');
    return { success: true, name: file.getName(), mime: 'application/pdf', b64: b64, size: size };
  } catch (err) { return { success: false, message: 'PDF 를 가져오지 못했습니다: ' + (err.message || err) }; }
}

// 여러 일지 PDF 를 한 번에 — 앱이 4건씩 나눠 이 함수를 여러 번(동시에) 부르고, 받은 것을 한 ZIP 으로 묶어 저장한다(2026-11-03).
//   PDF 가 아직 없는 일지는 이 안에서 만든다(downloadJournalPdf 와 같은 방식). 시간이 오래 걸리면 남은 건 '시간 초과'로 돌려 앱이 다시 시도하게 한다.
function downloadJournalPdfBatch(kind, ids, code) {
  _requireStaff_();
  var out = [], t0 = Date.now();
  (ids || []).slice(0, 6).forEach(function (id) {
    if (Date.now() - t0 > 240000) { out.push({ id: id, success: false, message: '시간 초과 — 다시 시도해 주세요.' }); return; }
    var r = downloadJournalPdf(kind, id, code);
    out.push({ id: id, success: !!(r && r.success), name: r && r.name, b64: r && r.b64, message: r && r.message });
  });
  return out;
}

// ── 소그룹 일지 보기 화면의 사진 미리보기 (2026-11-16, 사용자 요청: 첨부한 사진이 화면에 보이게) ─────────────────────────────────────
//   일지를 여는 속도에 영향이 없게, 화면이 먼저 뜬 뒤 사진마다 따로(한 장에 약 1초) 불러온다. 그 세션의 사진URL 에 든 파일만 줄 수 있다(드라이브의 아무 파일이나 읽는 통로가 되지 않게).
//   작은 미리보기 이미지(가로 480px, JPEG)를 글자(data URL)로 돌려주고 6시간 동안 서버에 기억한다 — 원본은 링크를 눌러 연다.
function getSessionPhoto(세션ID, 파일ID) {
  var _g = _requireStaff_();
  var fid = String(파일ID || '').trim();
  if (!/^[\w-]{20,}$/.test(fid)) return { success: false };
  var r = _rowsByKey_(_sessionSheet_(), '세션ID', 세션ID)[0];
  if (!r) return { success: false, message: '세션을 찾을 수 없습니다.' };
  if (!docVisible_(_g, r)) return { success: false, message: _DOC_HIDDEN_MSG_ };
  var ok = parseFiles(r['사진URL']).some(function (f) { return String(f.id || _driveIdFromUrl_(f.url || '')) === fid; });
  if (!ok) return { success: false, message: '이 일지의 사진이 아닙니다.' };
  return _photoThumb_(fid);
}

// 파일ID → 미리보기 data URL (6시간 캐시). 권한 확인은 부르는 쪽에서 끝낸 뒤에만 호출할 것.
function _photoThumb_(fid) {
  var cache = CacheService.getScriptCache(), hit = cache.get('ph:' + fid);
  if (hit) return { success: true, 데이터: hit };
  try { if (!_isAttachFile_(DriveApp.getFileById(fid))) return { success: false, message: _NOT_ATTACH_MSG_ }; } catch (e0) { return { success: false, message: '미리보기를 만들지 못했습니다.' }; }
  var data = '';
  try {
    var res = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=' + fid + '&sz=w480', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    var ct = String(res.getHeaders()['Content-Type'] || res.getHeaders()['content-type'] || '');
    if (res.getResponseCode() === 200 && /^image\//.test(ct)) data = 'data:' + ct.split(';')[0] + ';base64,' + Utilities.base64Encode(res.getContent());
  } catch (e) {}
  if (!data) { try { var th = DriveApp.getFileById(fid).getThumbnail(); if (th) data = 'data:' + th.getContentType() + ';base64,' + Utilities.base64Encode(th.getBytes()); } catch (e2) {} }
  if (!data) return { success: false, message: '미리보기를 만들지 못했습니다.' };
  if (data.length < 95000) { try { cache.put('ph:' + fid, data, 21600); } catch (e3) {} }
  return { success: true, 데이터: data };
}


// 개별지원(IND) 일지의 사진 미리보기 — 그 일지의 사진URL 칸에 있는 파일만 허용.
// 열람 권한은 getIndividual 과 같은 기준(담당자·담당 팀장·국장·원장·결재선, 완료 문서 규칙).
function getJournalPhoto(종류, 코드, 일지ID, 파일ID) {
  var _g = _requireStaff_();
  var fid = String(파일ID || '').trim();
  if (!/^[\w-]{20,}$/.test(fid)) return { success: false };
  var sh;
  if (종류 === 'ind') { if (!IND_TYPES[코드]) return { success: false }; sh = _indSheet_(코드); }
  else return { success: false };
  var r = _rowsByKey_(sh, '일지ID', 일지ID)[0];
  if (!r) return { success: false, message: '일지를 찾을 수 없습니다.' };
  if (!_g.superAdmin && r['회원ID'] && !canViewIndividual(_g.employee.직원ID, r['회원ID']) && !_canViewViaApproval_(_g.employee.직원ID, r['결재JSON'])) return { success: false, message: '열람 권한이 없습니다.' };
  if (!docVisible_(_g, r)) return { success: false, message: _DOC_HIDDEN_MSG_ };
  var ok = parseFiles(r['사진URL']).some(function (f) { return String(f.id || _driveIdFromUrl_(f.url || '')) === fid; });
  if (!ok) return { success: false, message: '이 일지의 사진이 아닙니다.' };
  return _photoThumb_(fid);
}
