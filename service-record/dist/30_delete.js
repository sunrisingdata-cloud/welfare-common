// ============================================================================
// 문서 삭제 (2026-11-11, 사용자 요청 — 테스트로 만든 문서를 직원이 직접 지우게)
//   · 본인이 새 앱에서 만든 문서만 지운다. 앱시트에서 옮겨 온 문서(이전ID 있음)는 못 지운다(최고관리자만 가능).
//   · 개방 기간(기본 2026-11-25 까지, 속성 DOC_DELETE_OPEN_UNTIL 로 바꿈 — 편집기 설정_삭제개방기간('yyyy-MM-dd')): 결재가 끝난 문서도 지울 수 있다.
//     기간이 지나면 결재가 끝나기 전(임시저장·작성 중·반려·상신 취소·결재 진행 중) 문서만 본인이 지운다. 끝난 문서는 행정담당자·최고관리자에게 요청.
//   · 지우기 전에 문서 행과 딸린 데이터를 '삭제된문서백업' 탭(일지_SS_ID)에 통째로 복사한다 — 삭제 이력이자 복구 자료. 사유는 필수.
//   · 딸린 데이터 정리: 참여기록·전체회의 건의(진행 이력 없는 것)·문서가 만든 목표(활성 끔, 문서가 고쳤던 이전 목표는 되살림)·
//     문서가 적은 약물이력·증상관찰·결재 PDF 파일(휴지통)·결재 슬랙 메시지. 결재함은 행이 없어지므로 자동으로 빠진다. 문서가 회원 정보(주소 등) 자체를 바꾼 것은 되돌리지 않는다.
//   · 복구: 백업 탭에서 그 줄의 '복구요청' 칸에 Y 를 적고 편집기에서 실행_삭제문서복구().
// ============================================================================
var DOC_DELETE_OPEN_UNTIL_DEFAULT_ = '2026-11-25';
function _docDeleteOpenUntil_() { var p = String(_prop_('DOC_DELETE_OPEN_UNTIL', '')).trim(); return /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : DOC_DELETE_OPEN_UNTIL_DEFAULT_; }
function _docDeleteOpen_() { return _todayYmd_() <= _docDeleteOpenUntil_(); }
function 설정_삭제개방기간(날짜) {
  _requireSuperAdmin_();
  var d = String(날짜 || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { var m = '날짜를 yyyy-MM-dd 로 넣어 실행하세요. 예: 설정_삭제개방기간("2026-12-09")'; Logger.log(m); return m; }
  PropertiesService.getScriptProperties().setProperty('DOC_DELETE_OPEN_UNTIL', d);
  var msg = '결재 끝난 문서 삭제 개방 기간을 ' + d + ' 까지로 정했습니다.'; Logger.log(msg); return msg;
}

// 이 사람이 이 문서를 지울 수 있나 — 화면(삭제 버튼 표시)과 서버(실제 삭제)가 같은 판단을 쓴다. row = 문서 행(작성자·이전ID·결재상태).
function _docDeleteInfo_(g, row) {
  var until = _docDeleteOpenUntil_(), open = _docDeleteOpen_();
  if (g && g.superAdmin) return { ok: true, why: '', until: until, open: open, admin: true };
  var me = g && g.employee ? String(g.employee.직원ID || '') : '';
  if (!me || String(row['작성자'] == null ? '' : row['작성자']) !== me) return { ok: false, why: '본인이 작성한 문서만 삭제할 수 있습니다.', until: until, open: open };
  if (String(row['이전ID'] == null ? '' : row['이전ID']).trim()) return { ok: false, why: '앱시트에서 옮겨 온 문서는 삭제할 수 없습니다.', until: until, open: open };
  var done = ['결재완료', '완료'].indexOf(String(row['결재상태'] || '').trim()) >= 0;
  if (done && !open) return { ok: false, why: '결재가 끝난 문서는 삭제 개방 기간(' + until + '까지)이 지나 직접 지울 수 없습니다. 행정담당자에게 삭제를 요청해 주세요.', until: until, open: open };
  return { ok: true, why: '', until: until, open: open };
}

function _delBackupSheet_() {
  var head = ['삭제ID', '삭제일시', '삭제자ID', '삭제자명', '종류', '코드', '문서ID', '라벨', '결재상태', '사유', '저장SS', '시트', '연결JSON', '복구요청', '복구일시', '행JSON_1', '행JSON_2', '행JSON_3', '행JSON_4', '행JSON_5', '행JSON_6', '연결JSON_2', '연결JSON_3', '연결JSON_4', '연결JSON_5', '연결JSON_6'];          // 연결JSON 이 45,000자를 넘으면 _2.. 칸에 나눠 싣는다(2026-12-08, 계획평가서 반복 줄)
  var sh = _ensureSheet_(_ss_('일지_SS_ID'), '삭제된문서백업', head); _addMissingCols_(sh, head); return sh;
}
function _delRowDict_(sh, rn) {
  var last = sh.getLastColumn(), h = sh.getRange(1, 1, 1, last).getValues()[0], v = sh.getRange(rn, 1, 1, last).getValues()[0], o = {};
  for (var i = 0; i < h.length; i++) { var x = v[i]; o[String(h[i])] = (Object.prototype.toString.call(x) === '[object Date]') ? Utilities.formatDate(x, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : x; }
  return o;
}
function _delCollect_(sh, filterFn, deleteThem) {          // 시트에서 조건에 맞는 줄을 사전 목록으로 모으고(필요하면 지운다)
  var out = [], rows = _rows_(sh);
  rows.forEach(function (r) { if (filterFn(r)) { var d = {}; Object.keys(r).forEach(function (k) { if (k !== '_row') { var x = r[k]; d[k] = (Object.prototype.toString.call(x) === '[object Date]') ? Utilities.formatDate(x, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : x; } }); d.__row = r._row; out.push(d); } });
  if (deleteThem) out.slice().sort(function (a, b) { return b.__row - a.__row; }).forEach(function (d) { sh.deleteRow(d.__row); });
  return out;
}

function deleteMyDocument(kind, code, id, reason) {
  var g = _requireStaff_();
  reason = String(reason == null ? '' : reason).trim();
  if (!reason) return { success: false, message: '삭제 사유를 적어 주세요. (예: 테스트 문서)' };
  var ref; try { ref = _withdrawRef_(kind, code, id); } catch (e) { return { success: false, message: '문서 종류를 알 수 없습니다.' }; }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _refSheet_(ref), rn; try { rn = _refRowNum_(ref); } catch (e) { return { success: false, message: '문서를 찾을 수 없습니다. 이미 지워졌을 수 있습니다.' }; }
    var row = _delRowDict_(sh, rn), info = _docDeleteInfo_(g, row);
    if (!info.ok) return { success: false, message: info.why };
    var me = g.employee || {}, link = {}, docId = String(id);
    // ── 딸린 데이터 ──
    if (kind === 'session' || kind === 'meeting') {
      link.참여 = _delCollect_(_partSheet_(), function (p) { return String(p['세션ID']) === docId; }, true);
    }
    if (kind === 'meeting' && code === '전체') {
      link.건의 = _delCollect_(_sgSheet_(), function (s) { return String(s['발의회의ID']) === docId && !_sgHist_(s).length; }, true);
    }
    var gsh = _goalSheet_(), goalRows = _rows_(gsh), byId = {}; goalRows.forEach(function (r) { byId[String(r['목표행ID'])] = r; });
    var gChanges = [];          // [{id, 활성, 상태}] 바꾸기 전 값 — 복구 때 되돌린다
    goalRows.forEach(function (r) {
      if (String(r['생성출처ID']) !== docId) return;
      gChanges.push({ id: r['목표행ID'], 활성: r['활성'], 상태: r['상태'] });
      _updateRow_(gsh, r._row, { 활성: 'N', 상태: '삭제', 최종수정일: _nowStr_() });
      var prev = r['이전목표행ID'] ? byId[String(r['이전목표행ID'])] : null;          // 이 문서가 고쳐 쓰면서 꺼 둔 이전 목표는 다시 켠다(다른 후속 행이 활성이면 그대로)
      if (prev && String(prev['활성']).toUpperCase() !== 'Y') {
        var other = goalRows.some(function (x) { return String(x['이전목표행ID']) === String(prev['목표행ID']) && String(x['목표행ID']) !== String(r['목표행ID']) && String(x['활성']).toUpperCase() === 'Y'; });
        if (!other) { gChanges.push({ id: prev['목표행ID'], 활성: prev['활성'], 상태: prev['상태'] }); _updateRow_(gsh, prev._row, { 활성: 'Y', 최종수정일: _nowStr_() }); }
      }
    });
    if (gChanges.length) link.목표 = gChanges;
    var med = safe_(function () { return _delCollect_(_medSheet_(), function (r) { return String(r['등록경로']) === docId; }, true); }); if (med && med.length) link.약물 = med;
    var sym = safe_(function () { return _delCollect_(_symSheet_(), function (r) { return String(r['등록경로']) === docId; }, true); }); if (sym && sym.length) link.증상 = sym;
    var dr = safe_(function () { return _delCollect_(_draftSheet_(), function (r) { try { return String(JSON.parse(r['데이터JSON'] || '{}').일지ID || '') === docId; } catch (e) { return false; } }, true); }); if (dr && dr.length) link.임시저장 = dr;
    var peFiles = [];
    if (kind === 'plan') {          // 사업 계획서·평가서(2026-12-03) — 목표 줄을 백업하고 지우고, 올린 파일은 다른 판이 안 쓰는 것만 휴지통(복구는 드라이브 휴지통)
      var pg = safe_(function () { return _delCollect_(_peGoalSheet_(), function (x) { return String(x['문서ID']) === docId; }, true); }); if (pg && pg.length) link.계획목표 = pg;
      peFiles = _peFilesOf_(row).map(function (f) { return String(f.id); }); if (peFiles.length) link.파일 = peFiles;
    }
    // ── 결재 슬랙·PDF ──
    var j = null; try { j = row['결재JSON'] ? JSON.parse(row['결재JSON']) : null; } catch (e) {}
    if (j && (j.state === '진행' || j.state === '상신')) safe_(function () { _botResolve_(ref, j.cursor, '회수', '', ''); });
    var pdfId = _driveIdFromUrl_(row['PDF_URL']); if (pdfId) { safe_(function () { DriveApp.getFileById(pdfId).setTrashed(true); }); link.PDF = pdfId; }
    // ── 백업 → 문서 줄 삭제 ──
    var rj = JSON.stringify(row), parts = []; for (var i = 0; i < rj.length; i += 45000) parts.push(rj.slice(i, i + 45000));
    if (parts.length > 6) return { success: false, message: '문서가 너무 커서 백업할 수 없습니다(서명 이미지 등). 관리자에게 알려 주세요.' };
    var bk = _delBackupSheet_(), delId = 'DEL-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
    var obj = { 삭제ID: delId, 삭제일시: _nowStr_(), 삭제자ID: me.직원ID || '(관리자)', 삭제자명: me.이름 || '(관리자)', 종류: kind, 코드: code || '', 문서ID: docId, 라벨: row['라벨'] || '', 결재상태: row['결재상태'] || '', 사유: reason, 저장SS: ref.ssKey, 시트: ref.sheetName, 연결JSON: JSON.stringify(link) };
    parts.forEach(function (p, k) { obj['행JSON_' + (k + 1)] = p; });
    var lj = obj.연결JSON; if (lj.length > 45000) {          // 잘라 버리면 복구 때 연결 줄을 잃는다 — 칸을 나눠 싣고, 그래도 넘치면 지우지 않는다
      obj.연결JSON = lj.slice(0, 45000); var more = [];          // 연결 줄은 이미 지웠으므로 여기서 멈추면 안 된다 — 칸이 모자라면 칸을 늘린다
      for (var q = 1; q * 45000 < lj.length; q++) { obj['연결JSON_' + (q + 1)] = lj.slice(q * 45000, (q + 1) * 45000); more.push('연결JSON_' + (q + 1)); }
      _addMissingCols_(bk, more);
    }
    _append_(bk, obj);
    sh.deleteRow(rn);
    safe_(function () { _cdsSyncRow_(ref.sheetName, docId); });          // 문서함 완료 요약에서도 뺀다(92_inbox_done.js)
    if (peFiles.length) { var peRest = _rows_(sh); peFiles.forEach(function (fid) { if (!_peFileUsed_(peRest, fid, docId)) safe_(function () { DriveApp.getFileById(fid).setTrashed(true); }); }); }
    var mwN = (kind === 'isp' && _MW_CODES_.indexOf(code) >= 0) ? (safe_(function () { return _mwOnDocDelete_(row, docId, code); }) || 0) : 0;
    if (kind === 'session') safe_(function () { return _sgmOnSessionDelete_(row, docId); });          // 회원이 쓰던 소감 요청도 취소(89_member_sogam.js)
    if (kind === 'isp' && _RS_CODES_.indexOf(code) >= 0) safe_(function () { return _rsOnDocDelete_(row, docId, code); });          // 원격 서명 요청도 취소(월별기록·재사정·중간평가·연말평가)
    return { success: true, 삭제ID: delId, 회원앱취소: Number(mwN) || 0 };
  } finally { lock.releaseLock(); }
}

// 복구 — 백업 탭에서 되살릴 줄의 '복구요청' 칸에 Y 를 적고 편집기에서 실행한다. 문서 줄·참여기록·목표 상태를 되돌린다(PDF 는 드라이브 휴지통에서 직접 복원).
function 실행_삭제문서복구() {
  _requireSuperAdmin_();
  var bk = _delBackupSheet_(), out = [], n = 0;
  _rows_(bk).forEach(function (r) {
    if (String(r['복구요청']).toUpperCase() !== 'Y' || String(r['복구일시'] || '').trim()) return;
    var rj = ''; for (var k = 1; k <= 6; k++) rj += String(r['행JSON_' + k] || '');
    var row; try { row = JSON.parse(rj); } catch (e) { out.push(r['삭제ID'] + ' — 백업을 읽지 못했습니다.'); return; }
    var lj = String(r['연결JSON'] || ''); for (var q = 2; r['연결JSON_' + q] != null; q++) lj += String(r['연결JSON_' + q] || '');
    var link = {}; try { link = JSON.parse(lj || '{}'); } catch (e) { out.push(r['삭제ID'] + ' — 연결 백업을 읽지 못했습니다(문서 줄만 복구).'); }
    var sh = _sheet_(r['저장SS'], r['시트']); _addMissingCols_(sh, Object.keys(row));
    _append_(sh, row);
    var re = function (name, getSheet) { (link[name] || []).forEach(function (d) { var o = {}; Object.keys(d).forEach(function (k) { if (k !== '__row') o[k] = d[k]; }); _append_(getSheet(), o); }); };
    re('참여', _partSheet_); re('건의', _sgSheet_); re('약물', _medSheet_); re('증상', _symSheet_); re('임시저장', _draftSheet_); re('계획목표', _peGoalSheet_);
    if ((link.목표 || []).length) { var gsh = _goalSheet_(), gr = _rows_(gsh); link.목표.forEach(function (c) { var t = gr.filter(function (x) { return String(x['목표행ID']) === String(c.id); })[0]; if (t) _updateRow_(gsh, t._row, { 활성: c.활성, 상태: c.상태, 최종수정일: _nowStr_() }); }); }
    _updateRow_(bk, r._row, { 복구일시: _nowStr_() });
    out.push(r['삭제ID'] + ' — ' + (row['라벨'] || r['문서ID']) + ' 복구함'); n++;
  });
  var text = '■ 삭제 문서 복구 ' + n + '건' + (out.length ? '\n  ' + out.join('\n  ') : '') + (n ? '\n※ 앱을 새로고침해 목록을 확인하세요. 결재 PDF 는 드라이브 휴지통에서 복원하세요.' : '\n※ 복구요청 칸에 Y 가 적힌 줄이 없습니다.');
  Logger.log(text); return text;
}
// 삭제 이력(읽기 전용) — 누가 언제 무엇을 왜 지웠는지
function 점검_삭제된문서() {
  _requireSuperAdmin_();
  var rows = _rows_(_delBackupSheet_()), lines = ['■ 삭제된 문서 ' + rows.length + '건'];
  rows.forEach(function (r) { lines.push('  ' + String(r['삭제일시']).slice(0, 16) + ' · ' + r['삭제자명'] + ' · ' + r['코드'] + '(' + r['종류'] + ') ' + r['문서ID'] + ' · ' + r['결재상태'] + ' · 사유: ' + r['사유'] + (String(r['복구일시'] || '').trim() ? ' · 복구됨' : '')); });
  lines.push('※ 읽기만 했습니다.'); var text = lines.join('\n'); Logger.log(text); return text;
}
