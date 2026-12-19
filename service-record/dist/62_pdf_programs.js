// ============================================================================
// 프로그램별 PDF 양식 (2026-10-27) — 옛 앱시트 일지 양식 샘플에 맞춤
//   소그룹 세션은 지금까지 양식 하나를 모든 프로그램이 공유했다. 프로그램마다 다른 제목·항목 구성을 쓰려고, 양식 종류 4개(활동·건강·행사·교육)를 만들고
//   프로그램코드마다 어느 종류·어떤 제목을 쓸지 아래 표(_PF_PROGRAMS_)로 정한다. 표에 없는 프로그램(자조모임 3종 등)은 예전 공용 양식을 그대로 쓴다.
//   · 양식 문서(구글 문서)는 편집기에서 양식_프로그램양식생성() 으로 만든다. DocID 는 기초정보 파일의 'PDF양식' 시트(양식코드·DocID)에 적힌다 — 시트에 없으면 예전 양식으로 만든다.
//   · 선택 항목(값이 비면 행 제거): 주제·참석자 소감·평가·향후계획. 사진은 첨부된 사진이 있으면 그림으로 넣고 없으면 행을 뺀다.
//   · 참석자 소감 행은 프로그램이 개인 소감을 받는 경우(F_개인소감=Y)에만 나온다 — 소감을 쓰지 않은 참석자는 소감 행에서 빼고 '참석자' 행에만 둔다.
// ============================================================================

var _PF_KINDS_ = {
  활동: { 이름: '소그룹-활동일지',
    행: [['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석자요약'], ['주제', '주제'], ['활동내용', '세부내용'], ['참석자 소감', '참석자소감'], ['사진', '사진'], ['평가', '평가'], ['향후계획', '향후계획']],
    선택: ['주제', '평가', '향후계획'] },
  건강: { 이름: '소그룹-건강지원사업일지',
    행: [['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석자요약'], ['활동내용', '세부내용'], ['사진', '사진'], ['향후계획', '향후계획']],
    선택: ['향후계획'] },
  행사: { 이름: '소그룹-외부행사일지',
    행: [['행사명', '제목'], ['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석자요약'], ['내용', '세부내용'], ['평가', '평가'], ['사진', '사진']],
    선택: ['평가'] },
  // 직원회의 일지(2026-11-10) — 참석 대상에 '직원'이 있는 프로그램(간담회·TF 회의 등, 프로그램 관리에서 사용자가 추가). 프로그램 설정에서 켠 칸만 값이 채워지고, 꺼 둔(빈) 칸은 PDF 에서 행째 빠진다.
  //   일시 뒤에 시간(14:00~15:30)이 붙고, 결재가 없는 문서는 빈 결재란을 뺀다(60_pdf.js).
  회의: { 이름: '소그룹-직원회의록',
    행: [['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석자요약'], ['주제', '주제'], ['안건', '안건'], ['회의 내용', '논의내용'], ['세부내용', '세부내용'], ['결정사항', '결정사항'], ['추후계획', '향후계획'], ['회의자료', '회의자료']],
    선택: ['주제', '안건', '회의 내용', '세부내용', '결정사항', '추후계획', '회의자료'] },
  교육: { 이름: '소그룹-교육모임일지',
    행: [['일시', '일시'], ['장소', '장소', '작성자', '작성자명'], ['참석자', '참석인원'], ['주제', '주제'], ['내용', '세부내용'], ['평가', '평가'], ['향후계획', '향후계획']],
    선택: ['주제', '평가', '향후계획'] }
};
// 프로그램코드 → 양식 종류·제목({프로그램명} 은 프로그램 이름으로 바뀐다). 자조모임(PGM01·12·13)은 처음엔 뺐다가 2026-11-03 에 활동 양식으로 넣었다.
var _PF_PROGRAMS_ = {
  PGM02: { 종류: '활동', 제목: '동아리 일지' },
  PGM15: { 종류: '활동', 제목: '{프로그램명} 동아리 일지' }, PGM16: { 종류: '활동', 제목: '{프로그램명} 동아리 일지' },
  PGM17: { 종류: '활동', 제목: '{프로그램명} 동아리 일지' }, PGM18: { 종류: '활동', 제목: '{프로그램명} 동아리 일지' },
  PGM14: { 종류: '활동', 제목: '부서업무내려놓는날 일지' },
  PGM05: { 종류: '활동', 제목: '취업지원사업 일지' }, PGM06: { 종류: '활동', 제목: '취업지원사업 일지' }, PGM29: { 종류: '활동', 제목: '취업지원사업 일지' },
  PGM23: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM24: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM25: { 종류: '활동', 제목: '{프로그램명} 일지' },
  PGM26: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM27: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM28: { 종류: '활동', 제목: '{프로그램명} 일지' },
  PGM09: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM30: { 종류: '활동', 제목: '각종 기타모임 일지' },
  PGM10: { 종류: '건강', 제목: '건강지원사업 일지' }, PGM11: { 종류: '건강', 제목: '건강지원사업 일지' }, PGM19: { 종류: '건강', 제목: '건강지원사업 일지' },
  PGM20: { 종류: '건강', 제목: '건강지원사업 일지' }, PGM21: { 종류: '건강', 제목: '건강지원사업 일지' }, PGM22: { 종류: '건강', 제목: '건강지원사업 일지' },
  PGM08: { 종류: '행사', 제목: '외부행사 참여일지' },
  PGM04: { 종류: '교육', 제목: '가족교육 및 모임일지' }, PGM03: { 종류: '교육', 제목: '{프로그램명} 일지' },
  // 2026-11-03 자조모임 3종도 다른 소그룹과 같은 양식(활동)으로 — 예전엔 일부러 뺐지만 사용자가 같은 방식으로 맞추라고 함
  PGM01: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM12: { 종류: '활동', 제목: '{프로그램명} 일지' }, PGM13: { 종류: '활동', 제목: '{프로그램명} 일지' }
};
// 표에 없는 프로그램 코드는 프로그램 설정으로 판단한다.
function _pfFormFor_(code) {
  var f = _PF_PROGRAMS_[String(code || '')]; if (f) return f;
  try {
    var p = getPrograms().filter(function (x) { return String(x['프로그램코드']) === String(code); })[0];
    if (p && String(p['참석대상'] || '').split(',').some(function (x) { return x.trim() === '직원'; })) return { 종류: '회의', 제목: '{프로그램명} 회의록' };          // 직원회의 — 프로그램 설정으로 판단(코드에 회의 종류를 고정하지 않는다)
  } catch (e) {}
  return null;
}

// 'PDF양식' 시트(기초정보 파일): 양식코드 | 양식이름 | DocID | 갱신일시
function _pfSheet_() { return _ensureSheet_(_ss_('기초정보_SS_ID'), 'PDF양식', ['양식코드', '양식이름', 'DocID', '갱신일시']); }
var _pfDocCache_ = null;
function _pfDocId_(kind) {
  if (!_pfDocCache_) { _pfDocCache_ = {}; try { _rows_(_pfSheet_()).forEach(function (r) { if (r['양식코드'] && r['DocID']) _pfDocCache_[String(r['양식코드'])] = String(r['DocID']); }); } catch (e) {} }
  return _pfDocCache_[kind] || '';
}

// 직원회의 양식 하나만 만든다(편집기에서 1회) — 다른 양식 종류는 건드리지 않는다.
function 양식_회의양식생성() { return _pfMakeKinds_(['회의']); }
// 편집기에서 한 번 실행: 양식 종류 전부를 만들고 PDF양식 시트에 DocID 를 적는다(다시 실행하면 새로 만들고 옛 문서는 휴지통).
function 양식_프로그램양식생성() { return _pfMakeKinds_(Object.keys(_PF_KINDS_)); }
function _pfMakeKinds_(kinds) {
  _requireSuperAdmin_();
  var sh = _pfSheet_(), hm = _headerMap_(sh), out = [];
  kinds.forEach(function (k) {
    var kd = _PF_KINDS_[k], r = _makeFormDocx_('소그룹세션', { 제목: '{{양식제목}}', 이름: kd.이름, 행: kd.행, 선택: kd.선택 });
    var rows = _rows_(sh).filter(function (x) { return String(x['양식코드']) === k; });
    var vals = [k, kd.이름, r.docId, _nowStr_()];
    if (rows.length) { var old = String(rows[0]['DocID'] || ''); sh.getRange(rows[0]._row, 1, 1, 4).setValues([vals]); if (old && old !== r.docId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) {} } }
    else sh.appendRow(vals);
    out.push(k + ' → ' + r.url);
  });
  _pfDocCache_ = null;
  var msg = '■ 프로그램별 양식 ' + out.length + '종 만듦\n  ' + out.join('\n  '); Logger.log(msg); return msg;
}

// ── PDF 만들 때 쓰는 부분 ─────────────────────────────────────────────────────────────
function _pfPrepare_(rowObj, opts, pf) {
  var d = rowObj['일시'], ymd = Object.prototype.toString.call(d) === '[object Date]' ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : String(d == null ? '' : d).slice(0, 10);
  var m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) rowObj['일시'] = m[1] + '. ' + m[2] + '. ' + m[3] + ' (' + '일월화수목금토'.charAt(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()) + ')';
  var name = String(opts.프로그램명 || rowObj['프로그램명'] || '').trim();
  rowObj['양식제목'] = String(pf.제목).replace('{프로그램명}', name);
  var n = (opts.participants || []).length;
  rowObj['참석인원'] = n ? n + '명' : '';
  if (pf.종류 === '회의') {          // 일시 뒤에 시간 · 회의자료는 파일 이름 목록으로
    var t1 = _hhmm_(rowObj['시작시간']), t2 = _hhmm_(rowObj['종료시간']);
    if (t1 || t2) rowObj['일시'] = rowObj['일시'] + ' ' + (t1 && t2 ? t1 + '~' + t2 : (t1 || '~' + t2));
    rowObj['회의자료'] = parseFiles(rowObj['자료URL']).map(function (f) { return '· ' + (f.name || f.url || ''); }).join('\n');
  }
}
// 본문 표 — '일시'(또는 외부행사의 '행사명')가 첫 줄인 표
function _pfMainTable_(body) {
  var main = null;
  body.getTables().forEach(function (t) {
    if (main || t.getNumRows() < 3) return;
    var lb = t.getRow(0).getCell(0).getText().trim();
    if (lb === '일시' || lb === '행사명') main = t;
  });
  return main;
}
function _pfFindRow_(body, label) {
  var main = _pfMainTable_(body); if (!main) return null;
  for (var i = 0; i < main.getNumRows(); i++) if (main.getRow(i).getCell(0).getText().trim() === label) return { table: main, index: i, row: main.getRow(i) };
  return null;
}
function _pfRemoveRow_(body, label) { var f = _pfFindRow_(body, label); if (f && f.table.getNumRows() > 1) f.table.removeRow(f.index); }

// '참석자 소감' 행 — 소감을 쓴 참석자만: 소감 목록(점 + 걸어 들여쓰기). 소감을 받지 않는 프로그램(emptyText 없음)이거나 소감 쓴 사람이 없으면 행을 뺀다.
//   소감이 없는 참석자는 여기서 빼고 '참석자' 행에만 둔다(2026-12-17 사용자 요청 — '기록하지 않음'을 되풀이하지 않게).
function _pfFillOpinions_(body, participants, emptyText) {
  try {
    var f = _pfFindRow_(body, '참석자 소감'); if (!f) return;
    var said = (participants || []).filter(function (p) { return String(p.개인소감 || '').trim(); });
    if (!emptyText || !said.length) { _pfRemoveRow_(body, '참석자 소감'); return; }
    _bulletParagraphs_(f.row.getCell(1), said.map(function (p) {
      var nm = String(p.회원명 || p.회원ID || ''), op = String(p.개인소감 || '').trim();
      return { head: '• ' + nm + ':', text: op };
    }), 2);
  } catch (e) {}
}
// '사진' 행 — {{사진}} 자리에 첨부 사진을 그림으로 넣는다(한 장이면 크게, 여러 장이면 두 장씩). 넣은 사진 수를 돌려준다.
function _pfFillPhotos_(body, cell) {
  var files = parseFiles(cell), n = 0;
  var found = body.findText('\\{\\{사진\\}\\}'); if (!found) return 0;
  var el = found.getElement().asText();
  el.deleteText(found.getStartOffset(), found.getEndOffsetInclusive());
  var par = el.getParent().asParagraph(), usable = files.filter(function (f) { return f.id || (f.url && _driveIdFromUrl_(f.url)); });
  var maxW = usable.length === 1 ? 400 : 194, maxH = usable.length === 1 ? 400 : 200;          // 칸 안쪽 폭이 약 400pt — 한 장이면 300pt 의 1.4배(420)가 칸을 넘어 칸 폭(400pt)까지, 두 장 이상이면 한 줄에 두 장씩 폭에 맞게
  par.setAlignment(DocumentApp.HorizontalAlignment.CENTER);          // 가운데 정렬
  usable.forEach(function (f) {
    try {
      var pf = DriveApp.getFileById(f.id || _driveIdFromUrl_(f.url));
      if (!_isAttachFile_(pf)) return;          // 첨부 폴더 밖 파일은 PDF 에 넣지 않는다(61_files.js)
      var blob = pf.getBlob();
      if (!/^image\//.test(blob.getContentType() || '')) return;
      var img = par.appendInlineImage(blob), w = img.getWidth(), h = img.getHeight(), k = Math.min(maxW / w, maxH / h, 1.5);          // 작은 사진은 최대 1.5배까지만 키운다(더 키우면 흐려진다)
      img.setWidth(Math.max(1, Math.round(w * k))).setHeight(Math.max(1, Math.round(h * k)));
      par.appendText(' '); n++;
    } catch (e) {}
  });
  return n;
}

function _sgPdfOf_(r) {
  return renderPdfForRef_({ ssKey: '일지_SS_ID', sheetName: '세션', keyCol: '세션ID', keyVal: r['세션ID'], jsonCol: '결재JSON', statusCol: '결재상태', journalCode: '소그룹세션',
    pdfOpts: { 프로그램명: r['프로그램명'], 프로그램코드: r['프로그램코드'], 일지ID: r['세션ID'] } });
}
// 확인용: 양식 종류마다 이전한 세션 한 건씩 PDF 를 만든다(그 세션의 PDF_URL 이 새 PDF 로 바뀐다). 링크를 로그로 돌려준다.
function 테스트_프로그램양식PDF() {
  _ownerOnly_(arguments[0]);
  var rows = _rows_(_sessionSheet_()).filter(function (x) { return x['이전ID']; }), out = [], seen = {};
  rows.forEach(function (r) {
    var pf = _pfFormFor_(r['프로그램코드']); if (!pf || seen[pf.종류 + '|' + pf.제목] || Object.keys(seen).length >= 8) return;
    if (!_pfDocId_(pf.종류)) { out.push('✗ ' + pf.종류 + ' 양식이 아직 없습니다(양식_프로그램양식생성 을 먼저)'); seen[pf.종류 + '|' + pf.제목] = 1; return; }
    seen[pf.종류 + '|' + pf.제목] = 1;
    var res = _sgPdfOf_(r);
    out.push((res && res.url ? '✓ ' : '✗ ') + r['프로그램명'] + ' (' + _ymd_(r['일시']) + ') → ' + pf.종류 + ' · ' + (res && res.url ? res.url : JSON.stringify(res)));
  });
  var msg = '■ 프로그램별 양식 테스트 ' + out.length + '건\n  ' + out.join('\n  '); Logger.log(msg); return msg;
}

// 읽기 전용 점검(2026-11-16) — 일지 PDF 의 사진이 엉뚱한 그림으로 나올 때, 그 세션에 어떤 사진 파일이 걸려 있는지 보여 준다(이름·종류·크기·만든 날·옛 앱시트 경로).
//   인자 없이 실행하면 정기모임 2026-08-28. 아무것도 고치지 않는다.
function 진단_세션사진(프로그램명, 일자) {
  _ownerOnly_(arguments[0]);
  프로그램명 = 프로그램명 || '정기모임'; 일자 = 일자 || '2026-08-28';
  var all = _rows_(_sessionSheet_()), base = new Date(일자 + 'T00:00:00+09:00').getTime();
  var near = function (r) { var d = String(_ymd_(r['일시']) || ''); if (!d) return false; var t = new Date(d + 'T00:00:00+09:00').getTime(); return Math.abs(t - base) <= 86400000 * 3; };
  var rows = all.filter(function (r) { return String(r['프로그램명']).indexOf(프로그램명) >= 0 && near(r); });
  Logger.log('이름에 "%s"가 들어가고 %s 앞뒤 3일 이내인 세션 %s건 (전체 세션 %s건)', 프로그램명, 일자, rows.length, all.length);
  if (!rows.length) {          // 못 찾으면 이름이 비슷한 프로그램과 그 날짜들, 그 날짜 주변의 모든 세션을 보여 준다
    var byName = {}; all.forEach(function (r) { var n = String(r['프로그램명'] || ''); if (n.indexOf(프로그램명.slice(0, 2)) >= 0) (byName[n] = byName[n] || []).push(String(_ymd_(r['일시']))); });
    Object.keys(byName).forEach(function (n) { Logger.log('  비슷한 프로그램 "%s" %s건 — 날짜 예: %s', n, byName[n].length, byName[n].sort().slice(-5).join(', ')); });
    all.filter(near).forEach(function (r) { Logger.log('  그 무렵 세션: %s · %s · %s', _ymd_(r['일시']), r['프로그램명'], r['세션ID']); });
  }
  rows.forEach(function (r) {
    Logger.log('■ %s · %s %s · 이전ID %s · 이전사진경로 [%s] · 사진URL 칸 %s자', r['세션ID'], r['프로그램명'], _ymd_(r['일시']), r['이전ID'] || '(앱에서 작성)', r['이전사진경로'] || '', String(r['사진URL'] || '').length);
    parseFiles(r['사진URL']).forEach(function (f) {
      var id = f.id || _driveIdFromUrl_(f.url || ''), info = '';
      try { var fl = DriveApp.getFileById(id); info = fl.getMimeType() + ' · ' + fl.getSize() + 'B · 만든 날 ' + Utilities.formatDate(fl.getDateCreated(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') + ' · 폴더 ' + (fl.getParents().hasNext() ? fl.getParents().next().getName() : '-'); } catch (e) { info = '열 수 없음: ' + e.message; }
      Logger.log('    · %s (id %s) — %s', f.name, id, info);
    });
  });
  var names = {};
  all.filter(function (r) { return String(r['프로그램명']).indexOf(프로그램명) >= 0; }).forEach(function (r) { parseFiles(r['사진URL']).forEach(function (f) { names[f.name] = (names[f.name] || 0) + 1; }); });
  var dup = Object.keys(names).filter(function (k) { return names[k] > 1; });
  Logger.log('같은 파일 이름이 여러 세션에 걸린 것: ' + (dup.length ? dup.map(function (k) { return k + ' ×' + names[k]; }).join(', ') : '없음'));
}
