// ============================================================================
// 회의록 2종 (§4) — 소그룹 세션 통합 구조에서 제외, 완전 분리
//   전체회의록: 회원 참석 정기회의 전용 (직원 전체회의는 기록 안 함). 결재 받음.
//   기타회의록: 회의명 자유입력. 결재상한 = 공통 기본값 + 상신 시 건별 override.
//   참여기록 시트를 공통 사용(개인소감 없음, 요약용).
// ============================================================================

var _MEET_ = {
  전체: { sheet: '전체회의록', code: '전체회의록', prefix: 'MT' },
  기타: { sheet: '기타회의록', code: '기타회의록', prefix: 'MO' }
};
function _meetSheet_(kind) { return _sheet_('일지_SS_ID', _MEET_[kind].sheet); }

// ── 전체회의록 건의 및 논의사항 이어가기 (2026-11-04) ───────────────────────────────
//   건의를 한 건씩 '건의사항' 시트에 두고, 다음 전체회의에서 "지난 주 건의사항 진행상황 보고"로 다시 불러온다.
//   보고에서 처리결과를 '처리완료'·'처리불가'로 하면 더 안 뜨고, '미처리'·'진행중'이면 다음 회의에 또 뜬다.
//   진행이력 = [{회의ID, 일시, 결과(글), 처리결과}] — 회의마다 한 건씩 남는다(같은 회의를 다시 저장하면 그 회의 칸만 바뀜).
var _SG_HEAD_ = ['건의ID', '발의회의ID', '발의일시', '내용', '상태', '진행이력', '최종수정'];
var _SG_STATES_ = ['미처리', '진행중', '처리완료', '처리불가'];
function _sgSheet_() { return _ensureSheet_(_ss_('일지_SS_ID'), '건의사항', _SG_HEAD_); }
function _sgIsOpen_(st) { st = String(st || '').trim(); return !st || st === '미처리' || st === '진행중'; }
function _sgHist_(r) { try { var h = JSON.parse(r['진행이력'] || '[]'); return Array.isArray(h) ? h : []; } catch (e) { return []; } }

// 이 일시의 전체회의에서 보고할 지난 건의 = 이 날짜 이전에 나온 건의 중 아직 안 끝난 것(+ 이 회의에서 이미 보고한 것 — 다시 열어 고칠 수 있게)
function getOpenSuggestions(일시, 현재회의ID) {
  _requireStaff_();
  var d = _ymd_(일시) || _todayYmd_(), cur = String(현재회의ID || '');
  return _rows_(_sgSheet_()).filter(function (r) {
    if (!r['건의ID'] || String(r['발의회의ID']) === cur || !(_ymd_(r['발의일시']) < d)) return false;
    return _sgIsOpen_(r['상태']) || (cur && _sgHist_(r).some(function (x) { return String(x.회의ID) === cur; }));
  }).map(function (r) {
    var h = _sgHist_(r), mine = cur ? h.filter(function (x) { return String(x.회의ID) === cur; })[0] : null,
      last = h.filter(function (x) { return String(x.회의ID) !== cur; }).pop() || null;
    return {
      건의ID: r['건의ID'], 발의일시: _ymd_(r['발의일시']), 내용: r['내용'], 상태: r['상태'] || '미처리',
      최근보고: last ? { 일시: last.일시, 결과: last.결과, 처리결과: last.처리결과 } : null,
      이번보고: mine ? { 결과: mine.결과, 처리결과: mine.처리결과 } : null
    };
  }).sort(function (a, b) { return String(a.발의일시).localeCompare(String(b.발의일시)); });
}

// 회의록 칸에 남길 글(PDF·화면 보기용)
function _sgCompose_(건의목록, 진행목록) {
  var n = 0, 건의 = (건의목록 || []).map(function (x) { return String(x && x.내용 || '').trim(); }).filter(String)
    .map(function (t) { return (++n) + '. ' + t; }).join('\n');
  var byId = {}; _rows_(_sgSheet_()).forEach(function (r) { byId[r['건의ID']] = r; });
  var k = 0, 진행 = (진행목록 || []).map(function (p) {
    var r = byId[p && p.건의ID]; if (!r) return '';
    var st = _SG_STATES_.indexOf(p.처리결과) >= 0 ? p.처리결과 : (r['상태'] || '미처리'), res = String(p.결과 || '').trim();
    return (++k) + '. [' + st + '] ' + r['내용'] + ' (' + _ymd_(r['발의일시']) + ' 건의)' + (res ? '\n   → ' + res : '');
  }).filter(String).join('\n');
  return { 건의: 건의, 진행: 진행 };
}

// 회의가 저장될 때 건의사항 시트에 반영 — 새 건의는 추가, 고친 건의는 갱신, 뺀 건의는 (아직 보고된 적 없을 때만) 삭제, 지난 건의 보고는 상태·이력 갱신
function _sgSync_(회의ID, 일시, 건의목록, 진행목록) {
  var sh = _sgSheet_(), rows = _rows_(sh), now = _nowStr_(), ymd = _ymd_(일시) || _todayYmd_(), byId = {}, keep = {};
  rows.forEach(function (r) { byId[r['건의ID']] = r; });
  (건의목록 || []).forEach(function (x) {
    var text = String(x && x.내용 || '').trim(); if (!text) return;
    var ex = x.건의ID && byId[x.건의ID] && String(byId[x.건의ID]['발의회의ID']) === String(회의ID) ? byId[x.건의ID] : null;
    if (ex) { _updateRow_(sh, ex._row, { 발의일시: ymd, 내용: text, 최종수정: now }); keep[ex['건의ID']] = 1; }
    else { var id = nextSeq_('SG'); _append_(sh, { 건의ID: id, 발의회의ID: 회의ID, 발의일시: ymd, 내용: text, 상태: '미처리', 진행이력: '[]', 최종수정: now }); keep[id] = 1; }
  });
  (진행목록 || []).forEach(function (p) {
    var r = byId[p && p.건의ID]; if (!r || String(r['발의회의ID']) === String(회의ID)) return;
    var st = _SG_STATES_.indexOf(p.처리결과) >= 0 ? p.처리결과 : (r['상태'] || '미처리');
    var h = _sgHist_(r).filter(function (x) { return String(x.회의ID) !== String(회의ID); });
    h.push({ 회의ID: 회의ID, 일시: ymd, 결과: String(p.결과 || ''), 처리결과: st });
    _updateRow_(sh, r._row, { 상태: st, 진행이력: JSON.stringify(h), 최종수정: now });
  });
  rows.filter(function (r) { return String(r['발의회의ID']) === String(회의ID) && !keep[r['건의ID']] && _sgIsOpen_(r['상태']) && !_sgHist_(r).length; })
    .sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { sh.deleteRow(r._row); });
}

function getMeetingConfig() {
  _requireStaff_();
  return {
    places: safe_(getPlaces),
    ranks: safe_(function () { return getRankSystem().map(function (r) { return { 코드: r.직급코드, 명: r.직급명 }; }); }),
    members: safe_(function () {
      return getMembers({ 이용상태: '등록' }).map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름 }; });
    }),
    기본결재상한: safe_(function () { var d = getJournalDef('전체회의록'); return d ? d['결재상한'] : _srCapName_('최상'); }),
    기타기본상한: safe_(function () { var d = getJournalDef('기타회의록'); return d ? d['결재상한'] : _srCapName_('시작'); })
  };
}

// data 공통: 일시, 장소, 참여:[{회원ID,회원명}|{직원ID,회원명}|{회원명}(수기)], 작성자직원ID
//   전체: 업무보고및계획URL, 공지사항, 협조사항, 건의및논의사항, 첨부파일URL, 기타
//   기타: 회의명, 주제, 토론내용, 향후계획, 회의자료URL, 결재상한(override)
function saveMeeting(kind, data, submit, draftId) {
  var _g = _requireStaff_();
  if (!_MEET_[kind]) return { success: false, message: '회의록 종류 오류' };
  data = data || {};
  if (kind === '전체' && submit) _addMissingCols_(_meetSheet_('전체'), ['지난주건의진행']);
  var authorId = _authorIdFor_(_g, data);
  var author = authorId ? _getEmployeeById_(authorId) : null;

  if (kind === '기타' && !(data.회의명 || '').trim()) return { success: false, message: '회의명을 입력하세요.' };

  if (!submit) {
    var d = draftSave_(_draftOwnerId_(_g), 'meeting:' + kind, data, draftId);
    return { success: true, draft: true, draftId: d.draftId, savedAt: d.savedAt, note: d.note, reused: !!d.reused };
  }

  // 문서마다 보낸 결재상한은 팀장·국장·원장만 받는다(그 밖의 값은 결재선이 비어 결재 없이 완료되는 길이었다) — 결재단계가 정해져 있으면 그것만 쓴다
  var cap = kind === '전체'
    ? _capStage_(getJournalDef('전체회의록') || { 일지종류코드: '전체회의록' }, safe_(function () { return getJournalDef('전체회의록')['결재상한']; }) || '최상')
    : (function () {
      var d = getJournalDef('기타회의록'), stage = _capStage_(d, '');
      if (stage) return stage;
      return _SR_LINE_BOXES_.indexOf(String(data.결재상한)) >= 0 ? data.결재상한 : (safe_(function () { return d['결재상한']; }) || _srCapName_('시작'));
    })();
  var pc = approvalPrecheck_(authorId, cap, data.picks); if (pc) return pc;          // 직급 방식은 행을 쓰기 전에 막는다(상신은 행을 쓴 뒤 오류가 삼켜진다)

  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _meetSheet_(kind);
    var id = data.회의ID;
    if (id) { var denM = _editDenied_(_g, _rowAt_(sh, _meetRowNum_(kind, id))); if (denM) return { success: false, message: denM }; }          // 남의 회의록 덮어쓰기 막기(50_perm.js)
    var dupM = _dupBlock_(_g, 'meeting:' + kind, _dupWith_(data, { 일시: _todayYmd_() }), id);          // 같은 날 같은 회의록은 하나(41_dup.js)
    if (dupM) return dupM;
    var names = (data.참여 || []).map(function (p) { return p.회원명 || p.회원ID || p.직원ID; });
    var 라벨 = kind === '전체'
      ? buildLabel('전체회의록_{yyyymmdd}', { date: data.일시 })
      : buildLabel('{회의명}_{yyyymmdd}', { 회의명: data.회의명, date: data.일시 });

    var rowObj = {
      일시: data.일시 || _todayYmd_(),
      작성자: authorId || '', 작성자명: author ? author.이름 : '',
      장소: data.장소 || '', 참석자요약: names.join(', '), 라벨: 라벨
    };
    if (kind === '전체') {
      rowObj['업무보고및계획URL'] = data.업무보고및계획URL || '';
      rowObj['공지사항'] = data.공지사항 || '';
      rowObj['협조사항'] = data.협조사항 || '';
      rowObj['건의및논의사항'] = data.건의및논의사항 || '';
      rowObj['지난주건의진행'] = '';
      if (Array.isArray(data.건의목록)) {          // 새 화면 — 건의를 한 건씩 받는다
        var sgText = _sgCompose_(data.건의목록, data.건의진행);
        rowObj['건의및논의사항'] = sgText.건의; rowObj['지난주건의진행'] = sgText.진행;
      }
      rowObj['첨부파일URL'] = data.첨부파일URL || '';
      rowObj['기타'] = data.기타 || '';
    } else {
      rowObj['회의명'] = data.회의명;
      rowObj['주제'] = data.주제 || '';
      rowObj['토론내용'] = data.토론내용 || '';
      rowObj['향후계획'] = data.향후계획 || '';
      rowObj['회의자료URL'] = data.회의자료URL || '';
      rowObj['결재상한'] = data.결재상한 || '';
    }

    if (id) {
      _updateRow_(sh, _meetRowNum_(kind, id), rowObj);
    } else {
      id = nextSeq_(_MEET_[kind].prefix);
      rowObj['회의ID'] = id;
      rowObj['결재JSON'] = ''; rowObj['결재상태'] = '작성'; rowObj['PDF_URL'] = ''; rowObj['생성일시'] = _nowStr_();
      _append_(sh, rowObj);
    }

    _saveMeetingParticipants_(id, data.참여 || []);
    if (kind === '전체' && Array.isArray(data.건의목록)) _sgSync_(id, rowObj.일시, data.건의목록, data.건의진행);
    if (draftId) draftDelete_(draftId);

    var ref = _meetRef_(kind, id);
    var appr = safe_(function () { return approvalSubmit_(ref, authorId, cap, data.picks); });

    if (data.회원업무ID) safe_(function () { _wkwMarkApplied_(data.회원업무ID, kind, id, authorId); });          // 회원 업무 앱 글 '반영'(88_member_work.js) — 종류(전체·기타)가 맞아야 한다
    return { success: true, 회의ID: id, 라벨: 라벨, approval: appr };
  } finally { lock.releaseLock(); }
}

function _meetRef_(kind, id) {
  var code = _MEET_[kind].code;
  return {
    ssKey: '일지_SS_ID', sheetName: _MEET_[kind].sheet, keyCol: '회의ID', keyVal: id,
    jsonCol: '결재JSON', statusCol: '결재상태', journalCode: code,
    // 결재봇연동(일지정의 시트, 일지종류별 설정) 켜져 있으면 결재자에게 슬랙 DM+버튼으로 알린다.
    botEnabled: String((getJournalDef(code) || {})['결재봇연동'] || '').toUpperCase() === 'Y',
    pdfOpts: { 일지ID: id }
  };
}
function _meetRowNum_(kind, id) {
  var sh = _meetSheet_(kind), hm = _headerMap_(sh);
  var col = sh.getRange(2, hm['회의ID'] + 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < col.length; i++) if (String(col[i][0]) === String(id)) return i + 2;
  throw new Error('회의록을 찾을 수 없음: ' + id);
}
// 참여: [{회원ID,회원명} | {직원ID,회원명} | {회원명}(회원도 직원도 아닌 수기 참석자)]
function _saveMeetingParticipants_(id, 참여) {
  var sh = _sheet_('일지_SS_ID', '참여기록');
  _addMissingCols_(sh, ['세션ID', '회원ID', '회원명', '개인소감', '직원ID', '관계', '가족회원ID', '구분']);
  var hm = _headerMap_(sh);
  if (sh.getLastRow() > 1) {
    var c = sh.getRange(2, hm['세션ID'] + 1, sh.getLastRow() - 1, 1).getValues();
    _deleteRowsGrouped_(sh, c.map(function (v, i) { return String(v[0]) === String(id) ? i + 2 : 0; }).filter(Boolean));
  }
  var rows = (참여 || []).filter(function (p) { return p.회원ID || p.직원ID || p.회원명; }).map(function (p) {
    var row = new Array(sh.getLastColumn()); for (var k = 0; k < row.length; k++) row[k] = '';
    row[hm['세션ID']] = id; row[hm['회원ID']] = p.회원ID || ''; row[hm['회원명']] = p.회원명 || ''; row[hm['직원ID']] = p.직원ID || '';
    row[hm['구분']] = p.구분 || (!p.회원ID && !p.직원ID ? '외부' : '');          // 회원도 직원도 아닌 회의 참석자는 '외부'
    return row;
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, sh.getLastColumn()).setValues(rows);
}

function getMeetings(kind, filter) {
  var _g = _requireStaff_();
  filter = filter || {};
  return _rows_(_meetSheet_(kind))
    .filter(function (r) {
      if (!r['회의ID']) return false;
      if (!docVisible_(_g, r)) return false;                 // 팀장·국장·원장은 다른 직원의 미완료 문서를 못 본다(50_perm.js)
      var d = _ymd_(r['일시']);
      if (filter.from && d < filter.from) return false;
      if (filter.to && d > filter.to) return false;
      if (filter.q && String(r['라벨']).indexOf(filter.q) === -1) return false;
      return true;
    })
    .map(function (r) {
      return {
        회의ID: r['회의ID'], 라벨: r['라벨'], 회의명: r['회의명'] || '',
        일시: _ymd_(r['일시']), 작성자명: r['작성자명'], 장소: r['장소'],
        참석자요약: r['참석자요약'], 결재상태: r['결재상태'], PDF_URL: r['PDF_URL']
      };
    })
    .sort(function (a, b) { return (b.일시 || '').localeCompare(a.일시 || ''); });
}

function getMeeting(kind, id) {
  var _g = _requireStaff_();
  try {
    if (!_MEET_[kind]) return { _err: '회의록 종류 오류: ' + kind };
    var r = _rowsByKey_(_meetSheet_(kind), '회의ID', id)[0];
    if (!r) return { _err: '회의록을 찾을 수 없습니다: ' + id };
    if (!docVisible_(_g, r)) return { _err: _DOC_HIDDEN_MSG_ };
    var parts = _rowsByKey_(_sheet_('일지_SS_ID', '참여기록'), '세션ID', id)
      .map(function (p) { return { 회원ID: p['회원ID'] || '', 회원명: p['회원명'], 직원ID: p['직원ID'] || '', 구분: p['구분'] || '' }; });
    var j = null; try { j = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) {}
    var row = {};
    for (var k in r) {
      if (k === '_row') continue;
      var v = r[k];
      row[k] = (Object.prototype.toString.call(v) === '[object Date]') ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : v;
    }
    var out = { kind: kind, 회의: row, 참여: parts, approval: j, 삭제: _docDeleteInfo_(_g, r) };
    if (kind === '전체') {          // 수정 후 재상신 때 건의를 한 건씩 다시 열 수 있게
      out.건의목록 = _rows_(_sgSheet_()).filter(function (s) { return s['건의ID'] && String(s['발의회의ID']) === String(id); })
        .map(function (s) { return { 건의ID: s['건의ID'], 내용: s['내용'] }; });
    }
    return out;
  } catch (err) { return { _err: err.toString() }; }
}

// 회의록에 첨부된 파일 1개를 앱 안에서 바로 내려받게 base64 로 돌려준다.
//   드라이브 링크는 폴더 공유 권한이 없는 직원에겐 안 열리므로, 앱(배포자 권한)이 대신 읽어 준다.
//   그 회의록의 첨부 열(업무보고및계획·첨부파일·회의자료)에 실제로 적힌 파일만 내보낸다(임의 파일ID 요청 방지).
function _driveIdFromUrl_(url) {
  var m = String(url || '').match(/\/d\/([-\w]{20,})/) || String(url || '').match(/[?&]id=([-\w]{20,})/);
  return m ? m[1] : '';
}
function downloadMeetingFile(kind, 회의ID, 파일ID) {
  var _g = _requireStaff_();
  try {
    if (!_MEET_[kind]) return { success: false, message: '회의록 종류 오류' };
    var r = _rows_(_meetSheet_(kind)).filter(function (x) { return String(x['회의ID']).trim() === String(회의ID).trim(); })[0];
    if (!r) return { success: false, message: '회의록을 찾을 수 없습니다.' };
    if (!docVisible_(_g, r)) return { success: false, message: _DOC_HIDDEN_MSG_ };
    var fid = String(파일ID || '').trim(), hit = null;
    ['업무보고및계획URL', '첨부파일URL', '회의자료URL'].forEach(function (c) {
      parseFiles(r[c]).forEach(function (f) { if (!hit && fid && (String(f.id || '') === fid || _driveIdFromUrl_(f.url) === fid)) hit = f; });
    });
    if (!hit) return { success: false, message: '이 회의록에 첨부된 파일이 아닙니다.' };
    var file = DriveApp.getFileById(fid);
    if (!_isAttachFile_(file)) return { success: false, message: _NOT_ATTACH_MSG_ };
    var size = file.getSize();
    if (size > 20 * 1024 * 1024) {
      return { success: false, message: '파일이 커서(' + Math.round(size / 1048576) + 'MB) 앱에서 바로 받을 수 없습니다. "열기"로 드라이브에서 받아 주세요.' };
    }
    var blob = file.getBlob();
    return { success: true, name: file.getName(), mime: blob.getContentType() || 'application/octet-stream', b64: Utilities.base64Encode(blob.getBytes()), size: size };
  } catch (err) { return { success: false, message: '파일을 가져오지 못했습니다: ' + (err.message || err) }; }
}

function actMeetingApproval(kind, id, actorEmpId, action, opinion) {
  _requireStaff_();
  return approvalAct_(_meetRef_(kind, id), actorEmpId, action, opinion);
}
