// ============================================================================
// 건강 데이터 (§10-2, 보류였으나 사용자 요청으로 도입)
//   건강측정 시트: 회원 1명의 1회 측정 = 1행. 인바디 + 혈압 + 혈액검사 + 5종 위험군.
//   위험군 판정은 지금은 수동 입력(자동계산은 추후). 결재 없음, 기록만.
// ============================================================================

var 건강_위험군_LIST = ['정상', '위험의심', '위험', '고위험'];
var 건강_위험군_필드 = ['고지혈증위험군', '고혈압위험군', '당뇨병위험군', '신장간질환위험군', '심뇌혈관위험군'];
var 건강_수치_그룹 = [
  {
    그룹: '인바디', 항목: [
      { k: '체중', u: 'kg' }, { k: '골격근량', u: 'kg' }, { k: '체지방량', u: 'kg' }, { k: '체지방률', u: '%' },
      { k: 'BMI', u: '' }, { k: '내장지방레벨', u: '' }, { k: '기초대사량', u: 'kcal' },
      { k: '인바디점수', u: '점' }, { k: '체수분', u: 'L' }, { k: '단백질', u: 'kg' }, { k: '무기질', u: 'kg' },
      { k: '복부지방률', u: '' }, { k: '위상각', u: '°' }, { k: 'SMI', u: 'kg/㎡' }]
  },
  { 그룹: '혈압·맥박', 항목: [{ k: '수축기혈압', u: 'mmHg' }, { k: '이완기혈압', u: 'mmHg' }, { k: '맥박', u: 'bpm' }] },
  {
    그룹: '혈액검사', 항목: [
      { k: '공복혈당', u: 'mg/dL' }, { k: '당화혈색소', u: '%' }, { k: '총콜레스테롤', u: 'mg/dL' },
      { k: 'LDL', u: 'mg/dL' }, { k: 'HDL', u: 'mg/dL' }, { k: '중성지방', u: 'mg/dL' },
      { k: 'AST', u: 'U/L' }, { k: 'ALT', u: 'U/L' }, { k: '크레아티닌', u: 'mg/dL' }, { k: 'eGFR', u: '' }]
  }
];
function _건강_수치키_() {
  var out = [];
  건강_수치_그룹.forEach(function (g) { g.항목.forEach(function (i) { out.push(i.k); }); });
  return out;
}
// 인바디 엑셀 업로드(2026-11-12)로 늘린 열 — 차트에 안 쓰는 값. 부위별은 값만(엑셀에 '표준이하/표준이상' 판정이 없다). 표준범위·나머지 측정값은 JSON 한 칸씩.
var _HEALTH_INBODY_EXTRA_ = ['측정일시', '신장', '근육량', '제지방량', '적정체중', '체중조절', '지방조절', '근육조절', '비만도', '골무기질량', '제지방량지수', '체지방량지수',
  '부위근육_오른팔', '부위근육_왼팔', '부위근육_몸통', '부위근육_오른다리', '부위근육_왼다리', '부위지방_오른팔', '부위지방_왼팔', '부위지방_몸통', '부위지방_오른다리', '부위지방_왼다리',
  '표준범위JSON', '인바디상세JSON'];
var _HEALTH_HEADERS_ = ['측정ID', '회원ID', '측정일', '측정경로']
  .concat(_건강_수치키_()).concat(건강_위험군_필드).concat(['비고', '작성자', '생성일시']).concat(_HEALTH_INBODY_EXTRA_);

function _healthSheet_() {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '건강측정', _HEALTH_HEADERS_);
  _addMissingCols_(sh, _HEALTH_HEADERS_);          // 이미 만들어진 시트에도 새 열 보강
  return sh;
}

function getHealthConfig() {
  return { 위험군: 건강_위험군_LIST, 위험군필드: 건강_위험군_필드, 수치그룹: 건강_수치_그룹 };
}

function healthAdd(회원ID, data, 작성자) {
  var _g = _requireStaff_();
  _requireMemberAccess_(회원ID);
  data = data || {};
  if (!회원ID || !String(data.측정일 || '').trim()) return { success: false, message: '회원과 측정일은 필수입니다.' };
  var obj = { 측정ID: nextSeq_('HL'), 회원ID: 회원ID, 측정일: _ymd_(data.측정일) || _todayYmd_(), 측정경로: data.측정경로 || '' };
  _건강_수치키_().forEach(function (k) { obj[k] = (data[k] != null && data[k] !== '') ? data[k] : ''; });
  건강_위험군_필드.forEach(function (k) { obj[k] = data[k] || ''; });
  obj['비고'] = data.비고 || '';
  obj['작성자'] = (_g.superAdmin && 작성자) ? 작성자 : ((_g.employee || {}).직원ID || '');
  obj['생성일시'] = _nowStr_();
  _append_(_healthSheet_(), obj);
  return { success: true, 측정ID: obj.측정ID };
}

// 인바디 상세 화면(_healthRich)이 쓰는 구조를 저장된 열에서 만든다 — 범위(표준범위 막대), 부위근육·부위지방([값, 평가]; 평가는 엑셀에 없어 빈 글자), 영양평가(표준범위와 비교해 계산).
function _healthDecorate_(o, r) {
  var rg = {}; try { rg = r['표준범위JSON'] ? JSON.parse(r['표준범위JSON']) : {}; } catch (e) { rg = {}; }
  if (o['내장지방레벨'] !== '' && o['내장지방레벨'] != null) rg['내장지방레벨'] = [1, 9];          // 인바디 표준(1~9)
  if (Object.keys(rg).length) o['범위'] = rg;
  ['부위근육', '부위지방'].forEach(function (g) {
    var m = {}, any = false;
    ['왼팔', '오른팔', '몸통', '왼다리', '오른다리'].forEach(function (p) { var v = r[g + '_' + p]; if (v !== '' && v != null && !isNaN(Number(v))) { m[p] = [Number(v), '']; any = true; } });
    if (any) o[g] = m;
  });
  var ev = {};
  [['단백질', '단백질'], ['무기질', '무기질'], ['체지방', '체지방량']].forEach(function (x) {
    var v = Number(r[x[1]]), rr = rg[x[1]];
    if (r[x[1]] === '' || r[x[1]] == null || isNaN(v) || !rr) return;
    ev[x[0]] = v < rr[0] ? (x[0] === '체지방' ? '부족' : '부족') : v > rr[1] ? '과다' : '정상';
  });
  if (Object.keys(ev).length) o['영양평가'] = ev;
}
function _hmDt_(v) {          // 시트가 날짜로 바꿔 둔 값도 'yyyy-MM-dd HH:mm:ss' 글자로
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  return String(v == null ? '' : v).trim();
}

// ── 인바디 엑셀 업로드(2026-11-12, 사용자 요청) ────────────────────────────────────────────
//   인바디 PC(LookinBody120)에서 내려받은 엑셀 — 회원 한 명, 한 행 = 측정 1회. 화면이 엑셀을 읽어(SheetJS) 건강측정 열 이름으로 바꾼 행들을 보낸다.
//   엑셀의 이름·연락처·주소·이메일·생년월일은 **저장하지 않는다** — 선택한 회원과 같은 사람인지 확인(previewInbody)하는 데만 쓴다.
//   같은 회원·같은 측정일시는 건너뛴다(같은 파일을 다시 올려도 중복 없음).
var _INBODY_MAX_ROWS_ = 400;
function _digits_(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
function previewInbody(회원ID, 신원, rows) {
  _requireMemberAccess_(회원ID);
  rows = Array.isArray(rows) ? rows : [];
  if (!rows.length) return { success: false, message: '읽은 측정 기록이 없습니다.' };
  if (rows.length > _INBODY_MAX_ROWS_) return { success: false, message: '한 번에 ' + _INBODY_MAX_ROWS_ + '행까지 올릴 수 있습니다.' };
  var m = _getMemberUnsafe_(회원ID) || {}, id = 신원 || {}, 확인 = [];
  function cmp(항목, ok, 비교가능) { 확인.push({ 항목: 항목, 결과: !비교가능 ? '비교불가' : ok ? '일치' : '다름' }); }
  var 성파일 = String(id.성명 || '').trim().charAt(0), 성회원 = String(m.이름 || '').trim().charAt(0);
  cmp('이름(성)', 성파일 === 성회원, !!성파일 && !!성회원);
  var sx = { F: '여', M: '남', 여: '여', 남: '남' }[String(id.성별 || '').trim().toUpperCase()] || String(id.성별 || '').trim();
  cmp('성별', sx === String(m.성별 || '').trim(), !!sx && !!m.성별);
  var bf = _digits_(id.생년월일).slice(0, 8), bm = _digits_(m.생년월일).slice(0, 8);
  cmp('생년월일', bf === bm, bf.length === 8 && bm.length === 8);
  var pf = _digits_(id.휴대전화 || id.회원번호), pm = _digits_(m.연락처);
  cmp('휴대전화', pf.slice(-8) === pm.slice(-8), pf.length >= 8 && pm.length >= 8);
  var have = {};
  _rows_(_healthSheet_()).forEach(function (r) { if (r['측정ID'] && String(r['회원ID']) === String(회원ID)) { var d = _hmDt_(r['측정일시']); if (d) have[d] = true; } });
  var seen = {}, 새 = 0, 중복 = 0, 잘못 = 0;
  rows.forEach(function (r) {
    var dt = String(r.측정일시 || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(dt)) { 잘못++; return; }
    if (have[dt] || seen[dt]) 중복++; else 새++;
    seen[dt] = true;
  });
  return { success: true, 회원명: m.이름 || '', 확인: 확인, 다름: 확인.filter(function (x) { return x.결과 === '다름'; }).length, 새측정수: 새, 중복수: 중복, 읽지못함: 잘못, 전체: rows.length };
}
function saveInbody(회원ID, rows, 경로) {
  var g = _requireStaff_();
  _requireMemberAccess_(회원ID);
  rows = Array.isArray(rows) ? rows : [];
  if (!rows.length) return { success: false, message: '저장할 측정 기록이 없습니다.' };
  if (rows.length > _INBODY_MAX_ROWS_) return { success: false, message: '한 번에 ' + _INBODY_MAX_ROWS_ + '행까지 올릴 수 있습니다.' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _healthSheet_(), head = _headerMap_(sh), cols = sh.getLastColumn(), names = Object.keys(head).sort(function (a, b) { return head[a] - head[b]; });
    var have = {};
    _rows_(sh).forEach(function (r) { if (r['측정ID'] && String(r['회원ID']) === String(회원ID)) { var d = _hmDt_(r['측정일시']); if (d) have[d] = true; } });
    var me = (g.employee || {}).직원ID || '', now = _nowStr_(), out = [], 건너뜀 = 0, 잘못 = 0;
    var num = function (v) { return (v === '' || v == null || isNaN(Number(v))) ? '' : Number(v); };
    var textCols = { 측정일시: 1, 표준범위JSON: 1, 인바디상세JSON: 1 };
    rows.forEach(function (r) {
      var dt = String(r.측정일시 || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(dt)) { 잘못++; return; }
      if (have[dt]) { 건너뜀++; return; }
      have[dt] = true;
      var obj = { 측정ID: nextSeq_('HL'), 회원ID: 회원ID, 측정일: dt.slice(0, 10), 측정경로: String(경로 || '인바디 엑셀'), 측정일시: dt, 작성자: me, 생성일시: now };
      Object.keys(r).forEach(function (k) {
        if (k === '측정일시' || k === '표준범위' || k === '상세' || head[k] == null) return;
        obj[k] = num(r[k]);
      });
      obj['표준범위JSON'] = r.표준범위 ? JSON.stringify(r.표준범위) : '';
      obj['인바디상세JSON'] = r.상세 ? JSON.stringify(r.상세) : '';
      out.push(names.map(function (n) { return obj[n] == null ? '' : obj[n]; }));
    });
    if (out.length) {
      var start = sh.getLastRow() + 1;
      Object.keys(textCols).forEach(function (n) { if (head[n] != null) sh.getRange(start, head[n] + 1, out.length, 1).setNumberFormat('@'); });          // 날짜·JSON 이 시트에서 다른 형식으로 바뀌지 않게 글자로
      sh.getRange(start, 1, out.length, cols).setValues(out);
    }
    return { success: true, 저장: out.length, 건너뜀: 건너뜀, 읽지못함: 잘못 };
  } finally { lock.releaseLock(); }
}

function getHealthList(회원ID) {
  _requireMemberAccess_(회원ID);
  return _healthListOf_(회원ID);
}
function _healthListOf_(회원ID) {       // 권한 확인 없이 — _건강요약_(부르는 쪽이 이미 확인)·새벽 계산 전용
  return _rows_(_healthSheet_())
    .filter(function (r) { return r['측정ID'] && String(r['회원ID']) === String(회원ID); })
    .map(function (r) {
      var o = {}; for (var k in r) { if (k === '_row') continue; o[k] = _pdfSafe_(r[k]); }
      o['측정일'] = _ymd_(r['측정일']);
      o['측정일시'] = _hmDt_(r['측정일시']);
      _healthDecorate_(o, r);
      return o;
    })
    .sort(function (a, b) { return String(b.측정일).localeCompare(String(a.측정일)); });
}

// 애뉴얼 리포트용: 해당 연도 말 기준 최신 측정 + 직전 측정 + 델타 + 위험군
function _healthForReport_(회원ID, year) {
  var Y = String(year);
  var all = getHealthList(회원ID);   // 최신순
  if (!all.length) return null;
  var uptoYear = all.filter(function (r) { return String(r.측정일).slice(0, 4) <= Y; });
  var latest = uptoYear[0] || all[0];
  var prev = uptoYear[1] || null;

  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }
  var key = ['체중', '체지방률', '골격근량', 'BMI'];
  var 지표 = key.map(function (k) {
    var cur = num(latest[k]), old = prev ? num(prev[k]) : null;
    return { k: k, 값: cur, 이전: old, 델타: (cur != null && old != null) ? Math.round((cur - old) * 10) / 10 : null };
  });
  var 보조 = [
    { k: '혈압', v: (latest['수축기혈압'] && latest['이완기혈압']) ? (latest['수축기혈압'] + '/' + latest['이완기혈압']) : '' },
    { k: '공복혈당', v: latest['공복혈당'] || '' },
    { k: '당화혈색소', v: latest['당화혈색소'] || '' },
    { k: '총콜레스테롤', v: latest['총콜레스테롤'] || '' },
    { k: 'LDL', v: latest['LDL'] || '' },
    { k: '중성지방', v: latest['중성지방'] || '' }
  ].filter(function (x) { return x.v !== '' && x.v != null; });

  var 위험군 = 건강_위험군_필드.map(function (k) {
    return { 명: k.replace('위험군', ''), 값: latest[k] || '' };
  }).filter(function (x) { return x.값; });

  return {
    측정일: latest.측정일, 이전측정일: prev ? prev.측정일 : '', 측정경로: latest.측정경로 || '',
    지표: 지표, 보조: 보조, 위험군: 위험군, 측정횟수: all.length
  };
}

// ── 건강관리 군 판정 (2026-10) ───────────────────────────────────────────────
//   체지방률(성별별)로 비만평가, 내장지방레벨로 내장지방 평가를 하고, 내과질환 유무와 합쳐 3개 군으로 나눈다.
//   월별기록 오른쪽 '건강 요약'과 월별기록 구분의 '신체건강집중지원군'이 같은 판정을 쓴다.
function _비만평가_(성별, 체지방률) {
  var v = Number(체지방률); if (체지방률 === '' || 체지방률 == null || isNaN(v)) return '';
  if (성별 === '여') return v < 18 ? '표준이하' : v < 28 ? '표준' : v < 33 ? '경도비만' : '비만';
  if (성별 === '남') return v < 10 ? '표준이하' : v < 20 ? '표준' : v < 25 ? '경도비만' : '비만';
  return '성별 확인';
}
function _내장지방평가_(레벨) {
  var v = Number(레벨); if (레벨 === '' || 레벨 == null || isNaN(v)) return '';
  return v >= 15 ? '위험' : v >= 10 ? '주의' : v >= 1 ? '정상' : '';
}
function _내과질환유무_(txt) {
  var t = String(txt || '').replace(/\s+/g, '');
  return !!t && ['없음', '무', '해당없음', '-', 'x', 'X', 'N', 'n', '없다'].indexOf(t) === -1;
}
// 판정: { 군: '집중지원군'|'중위험군'|'양호군'|'', 근거: [..], 해석 }  — 기준 밖 조합(예: 표준이하)은 군을 비우고 '확인 필요'.
function _건강군판정_(성별, 체지방률, 내장지방레벨, 내과질환) {
  var ob = _비만평가_(성별, 체지방률), vf = _내장지방평가_(내장지방레벨);
  var out = { 비만평가: ob, 내장지방: vf, 내과질환: !!내과질환, 군: '', 근거: [], 해석: '' };
  // 집중지원군 — 하나라도 해당
  if (내과질환) out.근거.push('내과질환 = 유');
  if (vf === '위험') out.근거.push('내장지방레벨 = 위험');
  if (ob === '비만' && vf === '주의') out.근거.push('체지방률 = 비만 AND 내장지방레벨 = 주의');
  if (out.근거.length) { out.군 = '집중지원군'; out.해석 = '대사질환·심혈관질환 위험 높음 — 의료적 모니터링 + 집중 관리 필요'; return out; }
  // 중위험군
  var 표준권 = (ob === '표준' || ob === '표준이하');   // 체지방률이 표준이하인 것은 표준과 같이 본다(2026-10 사용자 결정: 표준이하는 양호)
  if (ob === '경도비만' && vf === '주의') out.근거.push('체지방률 = 경도비만 AND 내장지방레벨 = 주의');
  if (ob === '비만' && vf === '정상') out.근거.push('체지방률 = 비만 AND 내장지방레벨 = 정상');
  if (ob === '경도비만' && vf === '정상') out.근거.push('체지방률 = 경도비만 AND 내장지방레벨 = 정상');
  if (표준권 && vf === '주의') out.근거.push('체지방률 = ' + ob + ' AND 내장지방레벨 = 주의');   // 사진 기준에 없던 조합 — 중위험군으로 결정
  if (out.근거.length) { out.군 = '중위험군'; out.해석 = '현재는 중증은 아니나 — 생활관리·관찰 필요'; return out; }
  // 양호군 — 체지방률이 표준(이하)이고 내장지방이 정상
  if (표준권 && vf === '정상') { out.군 = '양호군'; out.근거 = ['체지방률 = ' + ob, '내장지방레벨 = 정상']; out.해석 = '체성분과 내장지방이 모두 표준 범위 — 현재 상태 유지'; return out; }
  return out;
}
// 한 회원의 최신 측정(측정일 ≤ 기준일, 없으면 전체 최신)으로 판정. 내과질환은 최근 초기면담의 신체질환 → 없으면 회원 기본정보.
function _건강요약_(회원ID, 기준일) {
  var rows = _healthListOf_(회원ID);                      // 최신순 (부르는 쪽 getMemberHealth·getMemberCategories 가 권한을 이미 확인)
  var m = _getMemberUnsafe_(회원ID) || {};
  var im = safe_(function () { return _latestIspRow_('초기면담', 회원ID, '면담일'); });
  var 질환 = String((im && !im._error && im['신체질환']) || m['신체질환'] || '').trim();
  var row = null, prev = null;
  for (var i = 0; i < rows.length; i++) {
    if (!기준일 || String(rows[i].측정일) <= 기준일) { row = rows[i]; prev = rows[i + 1] || null; break; }
  }
  if (!row) return { 있음: false, 내과질환내용: 질환, 성별: m['성별'] || '' };
  var j = _건강군판정_(m['성별'], row['체지방률'], row['내장지방레벨'], _내과질환유무_(질환));
  j.있음 = true; j.측정일 = row.측정일; j.성별 = m['성별'] || ''; j.체지방률 = row['체지방률']; j.내장지방레벨 = row['내장지방레벨'];
  j.내과질환내용 = 질환;
  if (prev) { j.직전 = { 측정일: prev.측정일, 체지방률: prev['체지방률'], 내장지방레벨: prev['내장지방레벨'] }; }
  return j;
}

// 건강 메뉴(보는 화면)용 — 한 회원의 측정 기록 전체(최신순)와 항목 설정을 한 번에.
// 건강 첫 화면 — 측정(인바디 등)을 받은 회원 명단과 월별 측정 여부(2026-11-12, 사용자 요청: 누가 언제 인바디를 받았는지 한눈에).
//   year 를 안 주면 측정 기록이 있는 가장 최근 해. 돌려주는 것: years(기록이 있는 해 목록, 최신순), year, rows[{회원ID, 이름, 이용상태, 담당자ID, 담당자명, 내담당, 월:[12칸 각각 그 달 측정일(MM-DD) 배열], 횟수(그 해), 전체횟수, 최근측정일}].
//   열람 범위는 getMemberHealth 와 같다(현재 모든 직원이 열람 가능 — canViewIndividual).
function getHealthRoster(year) {
  var g = _requireStaff_(), me = g.employee, myId = me ? String(me.직원ID) : '';
  var by = {}, years = {};
  _rows_(_healthSheet_()).forEach(function (r) {
    if (!r['측정ID'] || !r['회원ID']) return;
    var d = _ymd_(r['측정일']); if (!d || d.length < 10) return;
    var id = String(r['회원ID']); (by[id] = by[id] || []).push(d); years[d.slice(0, 4)] = 1;
  });
  var yl = Object.keys(years).sort().reverse();
  var Y = String(year || '') && years[String(year)] ? String(year) : (yl[0] || String(new Date().getFullYear()));
  var mem = {};
  _rows_(_memberSheet_()).forEach(function (r) { if (r['회원ID']) mem[String(r['회원ID'])] = r; });
  var empName = {}, rows = [];
  Object.keys(by).forEach(function (id) {
    var dates = by[id].slice().sort(), months = [[], [], [], [], [], [], [], [], [], [], [], []], n = 0;
    dates.forEach(function (d) { if (d.slice(0, 4) === Y) { months[Number(d.slice(5, 7)) - 1].push(d.slice(5, 10)); n++; } });
    if (!n) return;
    var m = mem[id] || {}, ow = String(m['담당자'] || '');
    if (ow && empName[ow] === undefined) { var e = safe_(function () { return _getEmployeeById_(ow); }); empName[ow] = e ? (e.이름 || '') : ''; }
    rows.push({ 회원ID: id, 이름: m['이름'] || id, 이용상태: m['이용상태'] || '', 담당자ID: ow, 담당자명: ow ? (empName[ow] || '') : '', 내담당: !!(myId && ow === myId),
      월: months, 횟수: n, 전체횟수: dates.length, 최근측정일: dates[dates.length - 1] });
  });
  rows.sort(function (a, b) { return String(a.이름).localeCompare(String(b.이름), 'ko'); });
  return { year: Y, years: yl, rows: rows };
}

function getMemberHealth(회원ID) {
  _requireMemberAccess_(회원ID);
  return { list: getHealthList(회원ID), config: getHealthConfig(), risk: safe_(function () { return _건강요약_(회원ID, ''); }), 성별: String((_getMemberUnsafe_(회원ID) || {}).성별 || '') };
}
