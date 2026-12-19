// =========================================================================
// ICF 함께 점검하기(합의) — 2026-12-01 사용자 요청
//   회원이 별도 앱에서 한 자기점검(ICF자기점검 시트, 74_icf.js)은 최종 결과가 아니다. 직원과 회원이 그 결과를 함께 보며
//   이야기하고 **합의한 결과**를 확정하는 단계. 중요한 것은 '수정'이 아니라 '합의'라는 개념이다(사용자).
//   · 회원의 원래 답(ICF자기점검 행)은 절대 바꾸지 않는다. 합의는 시트 `ICF합의` 에 따로 한 줄로 쌓인다.
//   · 문항마다 회원 답 그대로 합의하거나 함께 조정한다. 조정한 문항의 '합의 이유'는 선택(사용자 결정 ②).
//     바꾸지 않은 문항은 회원 답 그대로 합의한 것으로 본다(③ 권장값).
//   · 상태: 작성중(중간 저장) → 확정(회원 서명 또는 서명 불가 사유 + 직원 서명 필요, 사용자 결정 ①) → 이전 합의(다시 합의하기로 새 합의가 생기면).
//     확정된 합의는 고치지 않는다 — [다시 합의하기]로 새 합의를 만들고, 이전 합의는 기록으로 남는다.
//   · 다른 화면(재사정·연말평가 참고창, 레이더)은 getMemberIcf 를 통해 합의 결과가 있으면 그것을 최종으로 쓴다(사용자 결정 ④: 참고창에는 합의 결과만).
//   · 서명 규칙은 ISP 서명(96_sign.js)과 같다: 회원 = 화면/패드 서명 또는 '불가'(사유), 직원 = 이 합의에 직접 서명 또는 등록 서명.
//     회원 서명은 확정 호출에 합의 내용과 함께 실려 온다. 서명 뒤 내용을 바꾸면 화면이 서명을 지운다(ISP 와 같은 방식).
//     패드 서명은 요청ID 를 함께 보내 서버가 '이 회원의 ICF합의 요청에서 실제로 받은 서명'인지 대조한다. 서명 때의 내용 요약(해시)은 시트에 남긴다.
//   · 같은 작성중 합의를 두 직원이 동시에 고치면, 화면이 불러온 때의 수정일시와 다르면 저장을 거절한다(말없이 덮어쓰지 않게).
// =========================================================================
// 합의 대상 = 이 날짜 이후에 한 자기점검(사용자 결정 2026-12-01 '2027년부터', 2026-12-09 '2026년 12월부터'로 앞당김 — 그 전 것은 합의하지 않아도 된다).
//   그 전 자기점검은 회원 답이 그대로 최종이고 '합의 전' 표시·함께 점검하기 버튼이 없다.
var ICFA_FROM_ = '2026-12-01';
function _icfaTarget_(작성일) { return String(_pdfSafe_(작성일) || '').slice(0, 10) >= ICFA_FROM_; }
var ICFA_NOT_TARGET_ = '2026년 11월까지 한 자기점검은 합의 대상이 아닙니다(2026년 12월 자기점검부터 함께 점검합니다).';
var ICFA_SHEET_ = 'ICF합의';
var ICFA_HEAD_ = ['합의ID', '원본기록ID', '회원ID', '회원명', '점검일', '상태', '합의응답JSON', '합의이유JSON', '합의메모',
  '함께한직원ID', '함께한직원명', '시작일시', '수정일시', '확정일시', '이전합의ID',
  '회원서명', '회원서명방식', '서명불가사유', '회원서명일시', '직원서명', '서명내용해시', '합의일'];          // 합의일 = 직원과 회원이 합의한 날(yyyy-MM-dd, 기본 오늘·직원이 고를 수 있음 — 2026-12-02 사용자 요청). 확정일시(실제 누른 시각)와 따로 둔다
var ICFA_IMG_COLS_ = ['회원서명', '직원서명'];          // 서명 그림 칸(한 칸 최대 45KB) — 목록·판단용 읽기에서는 뺀다(필요할 때 그 줄만 읽는다)

function _icfaSheet_() {          // 쓰기용 — 없으면 만든다
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), ICFA_SHEET_, ICFA_HEAD_);
  _addMissingCols_(sh, ICFA_HEAD_);
  return sh;
}
// 읽기용 — 시트가 없으면 만들지 않고 [] (조회 때 쓰기가 일어나지 않게). full=false 면 앞 열만.
function _icfaRead_(full) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(ICFA_SHEET_);
  if (!sh || sh.getLastRow() < 2) return [];
  var lastC = sh.getLastColumn(), lastR = sh.getLastRow();
  var head = sh.getRange(1, 1, 1, lastC).getValues()[0].map(function (t) { return String(t == null ? '' : t).trim(); });
  // 읽을 열 덩어리(서명 그림 칸은 건너뛴다 — 열 위치가 시트마다 달라도 머리글 이름으로 가른다)
  var segs = [], start = -1;
  for (var c = 0; c <= head.length; c++) {
    var skip = c === head.length || (!full && ICFA_IMG_COLS_.indexOf(head[c]) !== -1);
    if (!skip && start < 0) start = c; else if (skip && start >= 0) { segs.push([start, c - 1]); start = -1; }
  }
  var data = segs.map(function (s) { return sh.getRange(1, s[0] + 1, lastR, s[1] - s[0] + 1).getValues(); }), out = [];
  for (var r = 1; r < lastR; r++) {
    var o = { _row: r + 1 };
    segs.forEach(function (s, i) { for (var k = s[0]; k <= s[1]; k++) if (head[k]) o[head[k]] = data[i][r][k - s[0]]; });
    out.push(o);
  }
  return out;
}
function _icfaKeys_() {          // 합의 대상 칸: Q01 … (환경 문항은 Q39·Q39_neg 처럼 긍정·부정 둘)
  var out = [];
  ICF_문항_.forEach(function (q) { out.push('Q' + q.No); if (q.유형 === '환경') out.push('Q' + q.No + '_neg'); });
  return out;
}
function _icfaVal_(v) { var s = String(v == null ? '' : v).trim(); return /^[0-3]$/.test(s) ? s : ''; }
function _icfaJson_(s) { try { return s ? JSON.parse(String(s)) : {}; } catch (e) { return {}; } }
function _icfaStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : (v == null ? '' : String(v)); }

// 원본 자기점검 한 건(기록ID) — { row, 답: {Q01:'2', …} }
function _icfaOriginal_(기록ID) {
  var r = _rows_(_icfResultSheet_()).filter(function (x) { return String(x['기록ID']) === String(기록ID); })[0];
  if (!r) return null;
  var 답 = {};
  _icfaKeys_().forEach(function (k) { 답[k] = _icfaVal_(r[k]); });
  return { row: r, 답: 답 };
}
function _icfaRowsOf_(기록ID) { return _icfaRead_(false).filter(function (x) { return String(x['원본기록ID']) === String(기록ID); }); }
function _icfaCurrent_(rows) {          // 지금 살아 있는 합의(작성중 또는 확정) — 없으면 null
  for (var i = rows.length - 1; i >= 0; i--) { var st = String(rows[i]['상태']); if (st === '작성중' || st === '확정') return rows[i]; }
  return null;
}
function _icfaOut_(r, sigs) {
  if (!r) return null;
  var o = { 합의ID: String(r['합의ID']), 상태: String(r['상태']), 응답: _icfaJson_(r['합의응답JSON']), 이유: _icfaJson_(r['합의이유JSON']), 메모: String(r['합의메모'] || ''),
    직원ID: String(r['함께한직원ID'] || ''), 직원명: String(r['함께한직원명'] || ''), 시작일시: _icfaStr_(r['시작일시']), 수정일시: _icfaStr_(r['수정일시']), 확정일시: _icfaStr_(r['확정일시']),
    이전합의ID: String(r['이전합의ID'] || ''), 합의일: _ymd_(r['합의일']) };
  if (sigs) { o.회원서명 = sigs.회원서명; o.직원서명 = sigs.직원서명; o.회원서명방식 = sigs.회원서명방식; o.서명불가사유 = sigs.서명불가사유; }
  return o;
}
// 합의 내용 요약(해시) — 서명할 때의 내용. 응답·이유·메모로 만든다.
function _icfaHash_(응답, 이유, 메모) {
  var parts = _icfaKeys_().map(function (k) { return k + '=' + (응답[k] || '') + '|' + String(이유[k] || '').trim(); });
  parts.push('메모=' + String(메모 || '').trim());
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, parts.join('\n'), Utilities.Charset.UTF_8);
  return d.map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}

// 합의일 확인 → { ymd } | { err }. 비면 지금 합의에 저장된 날짜, 그것도 없으면 오늘. 점검일보다 앞서거나 오늘로부터 1년 뒤를 넘으면 거절(직원이 시험·소급 입력으로 고를 수 있게 앞날도 허용).
function _icfaAgreeDate_(raw, 점검일, 저장된) {
  var f0 = String(_pdfSafe_(점검일) || '').slice(0, 10), today = _todayYmd_();
  var v = String(raw == null ? '' : raw).trim() || _ymd_(저장된) || (f0 && today < f0 ? f0 : today);          // 기본값 = 오늘, 단 점검일이 앞날(시험용 2027년 기록)이면 그 점검일
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return { err: '합의일 형식이 맞지 않습니다.' };
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return { err: '없는 날짜입니다.' };
  var from = String(_pdfSafe_(점검일) || '').slice(0, 10), max = new Date(); max.setFullYear(max.getFullYear() + 1);
  if (from && v < from) return { err: '합의일은 자기점검일(' + from + ')보다 앞설 수 없습니다.' };
  if (d > max) return { err: '합의일은 오늘로부터 1년 뒤까지만 고를 수 있습니다.' };
  return { ymd: v };
}

// 함께 점검하기 화면 — 원본 자기점검·문항·지금 합의(작성중이거나 확정)·이전 합의 목록
function getIcfAgreement(기록ID) {
  var o = _icfaOriginal_(기록ID);
  if (!o) return { success: false, message: '자기점검 기록을 찾을 수 없습니다.' };
  _requireMemberAccess_(String(o.row['회원ID']));
  if (!_icfaTarget_(o.row['작성일'])) return { success: false, message: ICFA_NOT_TARGET_ };
  var rows = _icfaRowsOf_(기록ID), cur = _icfaCurrent_(rows), sigs = null;
  if (cur && String(cur['상태']) === '확정') {
    var sh = _ss_('개별지원_SS_ID').getSheetByName(ICFA_SHEET_), hm = _headerMap_(sh), v = sh.getRange(cur._row, 1, 1, sh.getLastColumn()).getValues()[0];
    sigs = { 회원서명: String(v[hm['회원서명']] || ''), 직원서명: String(v[hm['직원서명']] || ''), 회원서명방식: String(v[hm['회원서명방식']] || ''), 서명불가사유: String(v[hm['서명불가사유']] || '') };
  }
  return {
    success: true, 기록ID: String(기록ID), 회원ID: String(o.row['회원ID']), 회원명: String(o.row['회원명'] || ''), 점검일: _pdfSafe_(o.row['작성일']), 회원메모: String(o.row['메모'] || ''),
    원본: o.답,
    문항: ICF_문항_.map(function (q) { return { No: q.No, 구분: q.구분, 키워드: q.항목 || '', 문항: q.문항, 유형: q.유형, 필수: !!q.필수 }; }),
    척도능력: ICF_척도_능력_, 척도환경: ICF_척도_환경_,
    합의: _icfaOut_(cur, sigs),
    이전: rows.filter(function (r) { return String(r['상태']) === '이전 합의'; }).map(function (r) { return _icfaOut_(r, null); }).reverse()
  };
}

// 패드 서명이 이 회원의 ICF 합의 요청에서 실제로 받은 것인지(97_signpad.js 서명요청 시트) — '' 이면 맞음
function _icfaPadCheck_(요청ID, 회원ID, 서명) {
  var sh = _sreqSheet_(), hit = _rows_(sh).filter(function (r) { return String(r['요청ID']) === String(요청ID); })[0];
  if (!hit) return '패드 서명 요청을 찾을 수 없습니다. 다시 서명을 받아 주세요.';
  if (String(hit['상태']) !== '서명완료' || String(hit['문서종류']) !== 'ICF합의' || String(hit['회원ID']) !== String(회원ID) || String(hit['서명'] || '') !== String(서명)) return '패드에서 받은 서명이 이 합의와 맞지 않습니다. 다시 서명을 받아 주세요.';
  return '';
}

// 저장 — mode 'draft'(중간 저장) | 'confirm'(합의 확정).
//   data = { 응답:{Q01:'2',…}, 이유:{Q01:'…'}, 메모, 기준수정일시(불러온 때의 수정일시 — 다르면 거절), 회원서명, 회원서명방식('화면'|'불가'), 서명불가사유, 패드요청ID, 직원서명, 등록서명사용(true면 직원 등록 서명을 쓴다) }
function saveIcfAgreement(기록ID, data, mode) {
  data = data || {}; mode = mode === 'confirm' ? 'confirm' : 'draft';
  var o = _icfaOriginal_(기록ID);
  if (!o) return { success: false, message: '자기점검 기록을 찾을 수 없습니다.' };
  var g = _requireMemberAccess_(String(o.row['회원ID'])), emp = g.employee || {};
  if (!_icfaTarget_(o.row['작성일'])) return { success: false, message: ICFA_NOT_TARGET_ };
  // 응답: 0~3 만 받는다. 회원이 답하지 않은 칸도 함께 정해 넣을 수 있다.
  var 응답 = {}, 이유 = {}, inA = data.응답 || {}, inR = data.이유 || {};
  _icfaKeys_().forEach(function (k) {
    응답[k] = (k in inA) ? _icfaVal_(inA[k]) : o.답[k];
    var why = String(inR[k] == null ? '' : inR[k]).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (why && 응답[k] !== o.답[k]) 이유[k] = why;          // 이유는 조정한 문항에만 남는다(선택)
  });
  var 메모 = String(data.메모 == null ? '' : data.메모).trim().slice(0, 2000);
  if (mode === 'confirm') {          // 회원이 답한 칸을 '응답 없음'으로 합의할 수는 없다(옛 코어셋에서 옮겨 온 기록은 빈 필수 칸이 있을 수 있어 필수 여부로는 막지 않는다)
    var blank = _icfaKeys_().filter(function (k) { return 응답[k] === '' && o.답[k] !== ''; });
    if (blank.length) return { success: false, message: '답이 비어 있는 문항이 ' + blank.length + '개 있습니다(' + blank.slice(0, 5).join(', ') + '). 함께 정한 답을 골라 주세요.' };
  }
  // 새 합의 번호는 잠금 밖에서 미리 받는다(nextSeq_ 도 같은 스크립트 잠금을 쓴다 — 잠금 안에서 부르면 겹친다). 이미 합의가 있으면 받지 않는다.
  var newId = _icfaCurrent_(_icfaRowsOf_(기록ID)) ? '' : nextSeq_('ICFA');
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _icfaSheet_(), rows = _icfaRowsOf_(기록ID), cur = _icfaCurrent_(rows);
    if (cur && String(cur['상태']) === '확정') return { success: false, message: '이미 합의가 확정된 자기점검입니다. 바꾸려면 [다시 합의하기]를 눌러 새 합의를 시작하세요.' };
    if (cur && String(data.기준수정일시 || '') !== _icfaStr_(cur['수정일시'])) return { success: false, 충돌: true, message: (String(cur['함께한직원명'] || '다른 직원') + ' 님이 ' + _icfaStr_(cur['수정일시']).slice(0, 16) + '에 먼저 저장했습니다. 화면을 다시 불러온 뒤 이어서 해 주세요.') };
    if (!cur && !newId) return { success: false, 충돌: true, message: '그 사이 다른 직원이 이 자기점검의 함께 점검하기를 시작했습니다. 화면을 다시 불러와 주세요.' };
    var 합의일 = _icfaAgreeDate_(data.합의일, o.row['작성일'], cur && cur['합의일']); if (합의일.err) return { success: false, message: 합의일.err };
    var now = _nowStr_(), obj = { 합의응답JSON: JSON.stringify(응답), 합의이유JSON: JSON.stringify(이유), 합의메모: 메모, 수정일시: now,
      함께한직원ID: String(emp.직원ID || (cur && cur['함께한직원ID']) || ''), 함께한직원명: String(emp.이름 || (cur && cur['함께한직원명']) || '') };
    if (mode === 'confirm') {
      var m = String(data.회원서명 || ''), method = String(data.회원서명방식 || ''), reason = String(data.서명불가사유 || '').trim().slice(0, 120);
      if (m) {
        if (!_validSigUrl_(m)) return { success: false, message: '회원 서명 이미지가 올바르지 않거나 너무 큽니다. 다시 서명해 주세요.' };
        if (data.패드요청ID) { var pc = _icfaPadCheck_(data.패드요청ID, o.row['회원ID'], m); if (pc) return { success: false, message: pc }; }
        method = '화면'; reason = '';
      } else if (method === '불가') {
        if (_SIG_REASONS_.indexOf(reason.replace(/\(.*\)$/, '')) === -1 && reason.indexOf('기타') !== 0) return { success: false, message: '서명 불가 사유를 선택하세요.' };
        if (reason === '기타') return { success: false, message: '기타 사유의 내용을 적어 주세요.' };
      } else return { success: false, message: '합의를 확정하려면 회원 서명(또는 서명 불가 사유)이 필요합니다.' };
      var staff = String(data.직원서명 || '') || (data.등록서명사용 ? _staffSigOf_(emp.직원ID) : '');
      if (!staff) return { success: false, message: '직원 서명이 필요합니다. 서명란에서 서명해 주세요.' };
      if (!_validSigUrl_(staff)) return { success: false, message: '직원 서명 이미지가 올바르지 않거나 너무 큽니다. 다시 서명해 주세요.' };
      obj.상태 = '확정'; obj.확정일시 = now; obj.회원서명 = m; obj.회원서명방식 = method; obj.서명불가사유 = method === '불가' ? reason : '';
      obj.회원서명일시 = now; obj.직원서명 = staff; obj.서명내용해시 = _icfaHash_(응답, 이유, 메모);
    } else obj.상태 = '작성중';
    var id, rn = 0;
    if (cur) { id = String(cur['합의ID']); _updateRow_(sh, cur._row, obj); }
    else {
      id = newId;
      obj.합의ID = id; obj.원본기록ID = String(기록ID); obj.회원ID = String(o.row['회원ID']); obj.회원명 = String(o.row['회원명'] || ''); obj.점검일 = _pdfSafe_(o.row['작성일']); obj.시작일시 = now;
      rn = _append_(sh, obj);
      sh.getRange(rn, 1, 1, 6).setNumberFormat('@').setValues([[id, String(기록ID), String(o.row['회원ID']), String(o.row['회원명'] || ''), _pdfSafe_(o.row['작성일']), obj.상태]]);          // 날짜·번호가 시트에서 바뀌지 않게
    }
    var rowNo = cur ? cur._row : rn;          // 합의일은 글자로 저장(시트가 날짜로 바꾸지 않게)
    var hmA = _headerMap_(sh); if ('합의일' in hmA) sh.getRange(rowNo, hmA['합의일'] + 1).setNumberFormat('@').setValue(합의일.ymd);
    var changed = _icfaKeys_().filter(function (k) { return 응답[k] !== o.답[k]; }).length;
    return { success: true, 합의ID: id, 상태: obj.상태, 조정: changed, 수정일시: now, 합의일: 합의일.ymd };
  } finally { lock.releaseLock(); }
}

// 다시 합의하기 — 확정된 합의를 '이전 합의'로 남기고, 그 합의 내용으로 새 합의(작성중)를 시작한다. 사유는 이전 합의의 메모 끝에 남긴다.
function reopenIcfAgreement(기록ID, 사유) {
  var o = _icfaOriginal_(기록ID);
  if (!o) return { success: false, message: '자기점검 기록을 찾을 수 없습니다.' };
  var g = _requireMemberAccess_(String(o.row['회원ID'])), emp = g.employee || {};
  if (!_icfaTarget_(o.row['작성일'])) return { success: false, message: ICFA_NOT_TARGET_ };
  var why = String(사유 || '').replace(/\s+/g, ' ').trim();
  if (why.length < 2) return { success: false, message: '다시 합의하는 이유를 적어 주세요.' };
  var id = nextSeq_('ICFA');          // 잠금 밖에서 미리(위 saveIcfAgreement 와 같은 이유)
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _icfaSheet_(), rows = _icfaRowsOf_(기록ID), cur = _icfaCurrent_(rows);
    if (!cur || String(cur['상태']) !== '확정') return { success: false, message: '확정된 합의가 없습니다(그 사이 다른 직원이 다시 합의를 시작했을 수 있습니다). 화면을 다시 불러와 주세요.' };
    var now = _nowStr_();
    _updateRow_(sh, cur._row, { 상태: '이전 합의', 수정일시: now, 합의메모: (String(cur['합의메모'] || '') + '\n[다시 합의 ' + now.slice(0, 10) + ' ' + String(emp.이름 || '') + '] ' + why.slice(0, 300)).trim() });
    var rn = _append_(sh, { 합의ID: id, 원본기록ID: String(기록ID), 회원ID: String(o.row['회원ID']), 회원명: String(o.row['회원명'] || ''), 점검일: _pdfSafe_(o.row['작성일']), 상태: '작성중',
      합의응답JSON: String(cur['합의응답JSON'] || '{}'), 합의이유JSON: String(cur['합의이유JSON'] || '{}'), 합의메모: '',
      함께한직원ID: String(emp.직원ID || ''), 함께한직원명: String(emp.이름 || ''), 시작일시: now, 수정일시: now, 이전합의ID: String(cur['합의ID']) });
    sh.getRange(rn, 1, 1, 6).setNumberFormat('@').setValues([[id, String(기록ID), String(o.row['회원ID']), String(o.row['회원명'] || ''), _pdfSafe_(o.row['작성일']), '작성중']]);
    return { success: true, 합의ID: id };
  } finally { lock.releaseLock(); }
}

// getMemberIcf(74_icf.js)가 쓴다 — 회원의 자기점검마다 지금 합의 {기록ID: 합의 줄}. 앞 열만 읽고, 시트가 없으면 {}.
function _icfaByRecord_(회원ID) {
  var out = {};
  _icfaRead_(false).forEach(function (r) {
    if (String(r['회원ID']) !== String(회원ID)) return;
    var st = String(r['상태']); if (st !== '작성중' && st !== '확정') return;
    out[String(r['원본기록ID'])] = r;
  });
  return out;
}
