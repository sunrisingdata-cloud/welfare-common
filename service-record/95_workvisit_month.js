// ============================================================================
// 취업장방문일지 — 월 일지 (2026-11-16, 사용자 요청: 본사 앱과 같은 방식 · 한 달에 한 번 결재)
//   예전: 방문 1건 = 일지 1건(방문마다 원장까지 결재). 이제: **회원 × 취업장 × 월 = 일지 1건**, 안에 방문을 주차로 쌓고(방문기록JSON) 결재는 그 일지 한 건에 한 번.
//   · 같은 '취업장방문' 시트·같은 결재 엔진(결재JSON·결재상태·결재함·상신 취소)을 그대로 쓴다. 월 일지 행은 `월일지='Y'` 로 구분하고, 예전 방문 1건짜리 행은 그대로 둔다(보기·수정은 예전 방식).
//   · **호환 칸**: 월 일지 행의 예전 칸(방문일·방문시작/종료시간·방문구분·면담대상·점검 8항목·[직원] 취업지원내용·[고용주] 면담 및 지원내용)에는 **가장 나중 방문**의 값을 같이 써 둔다 — 그 칸을 읽는 옛 코드(근태·참고창·위젯 등)가 깨지지 않게.
//     방문 건수를 세는 곳(주간 실적표·캘린더 대조·월별기록 참고창)은 방문기록JSON 을 풀어서 방문마다 센다(`_wvmVisitsOf_`).
//   · 점수는 앞 주차 값을 복사해 시작하고(화면), 직원·고용주 글은 그 달 한 칸에 주차별로 이어 쓴다. 취업목표 위젯·목표관리 연동(`_syncWorkVisitGoals_`)은 그대로.
//   · 방문 한 건: { 방문주차, 방문일, 방문시작시간, 방문종료시간, 방문구분, 면담대상, 신체건강…고용주만족도(1~5) }
//   · 월 일지 데이터(화면↔서버): { 일지ID?, 회원ID, 취업장, 년, 월, 취업형태, 계약시작일, 계약종료일, 현재재직중, 취업목표[], 방문기록[], 특이사항직원, 특이사항고용주, 작성자직원ID }
// ============================================================================
var _WVM_COLS_ = ['월일지', '년', '월', '취업형태', '계약시작일', '계약종료일', '현재재직중', '방문기록JSON', '특이사항직원', '특이사항고용주'];
var _WVM_ENSURED_ = false;
function _wvmSheet_() {
  var sh = _indSheet_('취업장방문');
  if (!_WVM_ENSURED_) { _addMissingCols_(sh, _WVM_COLS_); _WVM_ENSURED_ = true; }
  return sh;
}
function _wvmIsMonth_(r) { return String(r['월일지'] || '').toUpperCase() === 'Y'; }
function _wvmTrim_(x) { return String(x == null ? '' : x).trim(); }
function _wvmHHmm_(v) { var t = typeof _timeText_ === 'function' ? _timeText_(v) : String(v == null ? '' : v); var m = String(t).match(/(\d{1,2}):(\d{2})/); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; }

// 월 일지 행의 방문 목록(방문일 순, 같은 날은 입력 순) — 예전 방문 1건 행이면 그 한 건을 방문으로 돌려준다.
function _wvmVisitsOf_(r) {
  var out = [];
  if (_wvmIsMonth_(r)) {
    var arr = []; try { arr = JSON.parse(r['방문기록JSON'] || '[]'); } catch (e) { arr = []; }
    (Array.isArray(arr) ? arr : []).forEach(function (v, i) {
      var o = { _i: i, 방문주차: _wvmTrim_(v.방문주차), 방문일: _ymd_(v.방문일), 방문시작시간: _wvmHHmm_(v.방문시작시간), 방문종료시간: _wvmHHmm_(v.방문종료시간), 방문구분: _wvmTrim_(v.방문구분), 면담대상: _wvmTrim_(v.면담대상) };
      취업장방문_점검항목.forEach(function (k) { o[k] = _wvmTrim_(v[k]); });
      out.push(o);
    });
    out.sort(function (a, b) { return String(a.방문일).localeCompare(String(b.방문일)) || a._i - b._i; });
  } else {
    var o2 = { _i: 0, 방문주차: '', 방문일: _ymd_(r['방문일']), 방문시작시간: _wvmHHmm_(r['방문시작시간']), 방문종료시간: _wvmHHmm_(r['방문종료시간']), 방문구분: _wvmTrim_(r['방문구분']), 면담대상: _wvmTrim_(r['면담대상']) };
    취업장방문_점검항목.forEach(function (k) { o2[k] = _wvmTrim_(r[k]); });
    out.push(o2);
  }
  return out;
}

// 저장 — saveIndividual 이 취업장방문이고 방문기록 배열이 있으면 여기로 온다.
function _wvmSave_(data, submit, draftId, g, member, author, authorId) {
  var T = IND_TYPES['취업장방문'], 회원ID = member.회원ID || data.회원ID;
  var 년 = Number(data.년), 월 = Number(data.월);
  if (!data['취업장']) return { success: false, message: '취업장을 선택하세요.' };
  if (!(년 >= 2000 && 년 <= 2100) || !(월 >= 1 && 월 <= 12)) return { success: false, message: '년·월을 확인하세요.' };
  var visits = (data.방문기록 || []).filter(function (v) { return v && (v.방문일 || v.방문시작시간 || v.방문종료시간); });
  if (!visits.length) return { success: false, message: '방문 기록(방문일)을 한 건 이상 입력하세요.' };
  var ymPrefix = 년 + '-' + ('0' + 월).slice(-2);
  for (var i = 0; i < visits.length; i++) {
    if (!_ymd_(visits[i].방문일)) return { success: false, message: (visits[i].방문주차 || (i + 1) + '번째 방문') + '의 방문일을 입력하세요.' };
    if (_ymd_(visits[i].방문일).indexOf(ymPrefix) !== 0) return { success: false, message: (visits[i].방문주차 || (i + 1) + '번째 방문') + '의 방문일(' + _ymd_(visits[i].방문일) + ')이 이 일지의 ' + 년 + '년 ' + 월 + '월이 아닙니다. 방문일 또는 년·월을 고치세요.' };
  }
  var defW = getJournalDef('취업장방문') || { 일지종류코드: '취업장방문' };
  var pcW = approvalPrecheck_(authorId, _capStage_(defW, defW['결재상한'] || '원장'), data.picks); if (pcW) return pcW;          // 직급 방식은 행을 쓰기 전에 막는다(상신은 행을 쓴 뒤 오류가 삼켜진다)
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _wvmSheet_(), id = data.일지ID, all = _rows_(sh), prev = id ? all.filter(function (r) { return String(r['일지ID']) === String(id); })[0] : null;
    if (id && !prev) return { success: false, message: '일지를 찾을 수 없습니다: ' + id };
    if (prev) {
      var pj = null; try { pj = prev['결재JSON'] ? JSON.parse(prev['결재JSON']) : null; } catch (e) {}
      if (pj && (pj.state === '진행' || pj.state === '상신')) return { success: false, message: '결재 중인 일지는 고칠 수 없습니다. 상신을 취소한 뒤 수정하세요.' };
      if (pj && pj.state === '완료' && data.재수정확인 !== true) return { success: false, message: '결재가 끝난 일지는 상세 화면의 [그래도 수정하기]로만 고칠 수 있습니다(고치면 다시 결재를 거칩니다).' };          // 2026-11-16 결재완료 문서 수정 허용
    }
    var dup = all.filter(function (r) {
      return _wvmIsMonth_(r) && String(r['일지ID']) !== String(id || '') && String(r['회원ID']) === String(회원ID) && String(r['취업장코드']) === String(data['취업장']) &&
        Number(r['년']) === 년 && Number(r['월']) === 월 && !/^회수/.test(String(r['결재상태'] || ''));
    })[0];
    if (dup) return { success: false, message: '같은 회원·같은 취업장의 ' + 년 + '년 ' + 월 + '월 일지가 이미 있습니다(' + dup['일지ID'] + ', ' + (dup['결재상태'] || '작성') + '). 그 일지를 열어 방문 주차를 추가하세요.' };

    var clean = visits.map(function (v) {
      var o = { 방문주차: _wvmTrim_(v.방문주차), 방문일: _ymd_(v.방문일), 방문시작시간: _wvmHHmm_(v.방문시작시간), 방문종료시간: _wvmHHmm_(v.방문종료시간), 방문구분: _wvmTrim_(v.방문구분), 면담대상: _wvmTrim_(v.면담대상) };
      취업장방문_점검항목.forEach(function (k) { o[k] = _wvmTrim_(v[k]); });
      return o;
    });
    var sorted = clean.map(function (v, i) { return { v: v, i: i }; }).sort(function (a, b) { return String(a.v.방문일).localeCompare(String(b.v.방문일)) || a.i - b.i; }), last = sorted[sorted.length - 1].v;
    var ws = getWorksites().filter(function (w) { return w.코드 === data['취업장']; })[0];
    var 라벨 = member.이름 + '_취업장방문_' + 년 + ('0' + 월).slice(-2);
    var rowObj = { 라벨: 라벨, 회원ID: 회원ID, 회원명: member.이름, 작성자: authorId || '', 작성자명: author ? author.이름 : '',
      취업장코드: data['취업장'], 취업장명: ws ? ws.명 : '', 월일지: 'Y', 년: 년, 월: 월, 취업형태: _wvmTrim_(data.취업형태), 계약시작일: _ymd_(data.계약시작일), 계약종료일: data.현재재직중 ? '' : _ymd_(data.계약종료일),
      현재재직중: data.현재재직중 ? 'Y' : 'N', 방문기록JSON: JSON.stringify(clean), 특이사항직원: String(data.특이사항직원 == null ? '' : data.특이사항직원), 특이사항고용주: String(data.특이사항고용주 == null ? '' : data.특이사항고용주),
      취업목표기록JSON: JSON.stringify(data.취업목표 || []),
      // 호환 칸 — 가장 나중 방문
      방문일: last.방문일, 방문시작시간: last.방문시작시간, 방문종료시간: last.방문종료시간, 방문구분: last.방문구분, 면담대상: last.면담대상,
      '[직원] 취업지원내용': String(data.특이사항직원 == null ? '' : data.특이사항직원), '[고용주] 면담 및 지원내용': String(data.특이사항고용주 == null ? '' : data.특이사항고용주) };
    취업장방문_점검항목.forEach(function (k) { rowObj[k] = last[k]; });

    if (id) _updateRow_(sh, _indRowNum_('취업장방문', id), rowObj);
    else {
      id = nextSeq_(T.prefix);
      rowObj['일지ID'] = id; rowObj['결재JSON'] = ''; rowObj['결재상태'] = '작성'; rowObj['PDF_URL'] = ''; rowObj['생성일시'] = _nowStr_();
      _append_(sh, rowObj);
    }
    safe_(function () { _syncWorkVisitGoals_(회원ID, id, data.취업목표 || []); });
    if (draftId) draftDelete_(draftId);
    var def = defW, ref = _indRef_('취업장방문', id);
    var appr = safe_(function () { return approvalSubmit_(ref, authorId, _capStage_(def, def['결재상한'] || '원장'), data.picks); });
    return { success: true, 일지ID: id, 라벨: 라벨, approval: appr };
  } finally { lock.releaseLock(); }
}

// 월 일지 행 → 화면 데이터(상신 취소로 임시저장에 담을 때·수정 재상신)
function _wvmDataFromRow_(r) {
  var 목표 = []; try { 목표 = JSON.parse(r['취업목표기록JSON'] || '[]'); } catch (e) {}
  return { 일지ID: String(r['일지ID']), 회원ID: r['회원ID'], 회원명: r['회원명'], 취업장: r['취업장코드'] || '', 년: Number(r['년']) || 0, 월: Number(r['월']) || 0, 취업형태: r['취업형태'] || '',
    계약시작일: _ymd_(r['계약시작일']), 계약종료일: _ymd_(r['계약종료일']), 현재재직중: String(r['현재재직중']).toUpperCase() === 'Y', 취업목표: 목표,
    방문기록: _wvmVisitsOf_(r).map(function (v) { var o = {}; for (var k in v) if (k !== '_i') o[k] = v[k]; return o; }), 특이사항직원: r['특이사항직원'] || '', 특이사항고용주: r['특이사항고용주'] || '' };
}

// 새 일지를 시작할 때 화면이 부른다 — ① 이 회원(·취업장)의 가장 나중 방문 점수(앞 방문 점수 이어받기) ② 같은 회원·취업장·년월의 월 일지가 이미 있는지(있으면 그 일지를 열어 이어 쓴다).
function getLatestWorkVisitInfo(회원ID, 취업장코드, 년, 월) {
  _requireStaff_();
  var out = { 최근점수: {}, 마지막방문일: '', 기존일지: null };
  var rows = _rows_(_wvmSheet_()).filter(function (r) { return String(r['회원ID']) === String(회원ID) && !/^회수/.test(String(r['결재상태'] || '')); });
  var best = null;
  rows.forEach(function (r) {
    if (취업장코드 && String(r['취업장코드']) !== String(취업장코드)) return;
    _wvmVisitsOf_(r).forEach(function (v) { if (v.방문일 && (!best || v.방문일 > best.방문일)) best = v; });
  });
  if (best) { 취업장방문_점검항목.forEach(function (k) { if (best[k]) out.최근점수[k] = best[k]; }); out.마지막방문일 = best.방문일; }
  if (취업장코드 && 년 && 월) {
    var ex = rows.filter(function (r) { return _wvmIsMonth_(r) && String(r['취업장코드']) === String(취업장코드) && Number(r['년']) === Number(년) && Number(r['월']) === Number(월); })[0];
    if (ex) out.기존일지 = { 일지ID: ex['일지ID'], 결재상태: ex['결재상태'] || '작성' };
  }
  return out;
}
