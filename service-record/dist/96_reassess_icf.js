// ─────────────────────────────────────────────────────────────────────────────
// 재사정 "1. 나의 강점과 도움이 필요한 점" → 분석용 세로 표 (재사정_ICF 시트)
//
// 입력 화면은 박스 8칸(나·활동과참여 강점/도움필요·환경요인 촉진/방해·정신건강 강점/도움필요·진단)에
// "- ICF 키워드 : 내용" 줄글로 쓴다. 재사정 시트에는 그 8칸이 그대로(칸당 한 열) 저장되고,
// 분석하기 쉽게 같은 내용을 한 줄에 항목 하나씩 풀어 이 시트에 따로 쌓는다(저장할 때마다 그 일지 것을 갈아끼움).
//   재사정_ICF: 일지ID | 회원ID | 회원명 | 재사정일 | 연도 | 영역 | 구분 | 순번 | ICF키워드 | 내용 | 기록일시
//   예) 영역=활동과 참여, 구분=강점, ICF키워드=기본적인 경제적 거래, 내용=필요할 때 마트에 가서 스스로 물품을 구입한다.
// 원본(재사정 시트)은 건드리지 않는다 — 이 시트가 틀어져도 입력 기록은 안전하다.
// ─────────────────────────────────────────────────────────────────────────────
var _REASSESS_ICF_HEADERS_ = ['일지ID', '회원ID', '회원명', '재사정일', '연도', '영역', '구분', '순번', 'ICF키워드', '내용', '기록일시'];
var _REASSESS_ICF_BOXES_ = [
  ['나', '나', ''],
  ['활동과참여_강점', '활동과 참여', '강점'], ['활동과참여_도움필요', '활동과 참여', '도움필요'],
  ['환경요인_촉진요인', '환경요인', '촉진요인'], ['환경요인_방해요인', '환경요인', '방해요인'],
  ['정신건강_강점', '정신건강', '강점'], ['정신건강_도움필요', '정신건강', '도움필요'],
  ['진단', '진단', '']
];

function _reassessIcfSheet_() {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '재사정_ICF', _REASSESS_ICF_HEADERS_);
  _addMissingCols_(sh, _REASSESS_ICF_HEADERS_);
  return sh;
}

// 줄글 → [{키워드, 내용}]. "- 키워드 : 내용" 한 줄이 한 항목. 하이픈 없이 이어진 줄은 앞 항목의 내용에 붙인다.
function _parseIcfLines_(text) {
  var out = [];
  String(text || '').split(/\r?\n/).forEach(function (raw) {
    var line = raw.trim();
    if (!line) return;
    var isBullet = /^[-·•*]/.test(line);
    line = line.replace(/^[-·•*]+\s*/, '');
    if (!line) return;
    if (!isBullet && out.length) { out[out.length - 1].내용 = (out[out.length - 1].내용 + ' ' + line).trim(); return; }
    var m = line.match(/^([^:：]+)[:：]\s*([\s\S]*)$/);
    out.push(m ? { 키워드: m[1].trim(), 내용: m[2].trim() } : { 키워드: '', 내용: line });
  });
  return out.filter(function (x) { return x.키워드 || x.내용; });
}

// 한 재사정 일지를 세로 표로 풀어 저장 (이미 있던 그 일지 행은 지우고 다시 씀)
function _saveReassessIcf_(일지ID, 회원ID, 회원명, 재사정일, data) {
  var sh = _reassessIcfSheet_();
  var hm = _headerMap_(sh), last = sh.getLastRow();
  if (last > 1) {
    var ids = sh.getRange(2, hm['일지ID'] + 1, last - 1, 1).getValues();
    for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(일지ID)) sh.deleteRow(i + 2);
  }
  var now = _nowStr_(), ymd = String(재사정일 || '').slice(0, 10), year = Number(ymd.slice(0, 4)) || '';
  var n = 0;
  _REASSESS_ICF_BOXES_.forEach(function (b) {
    var seq = 0;
    _parseIcfLines_(data[b[0]]).forEach(function (it) {
      if (!it.내용) return;  // "- 성격 및 특성 :" 처럼 칸만 있고 안 쓴 줄은 제외
      seq++; n++;
      _append_(sh, { 일지ID: 일지ID, 회원ID: 회원ID, 회원명: 회원명, 재사정일: ymd, 연도: year, 영역: b[1], 구분: b[2],
        순번: seq, ICF키워드: it.키워드, 내용: it.내용, 기록일시: now });
    });
  });
  // 목표별 지원요청사항(선택형) — 영역='목표 지원요청', 구분=목표 영역, ICF키워드=지원 항목, 내용=목표
  var seq3 = 0;
  (data['목표'] || []).forEach(function (g) {
    if (!g || !String(g.목표 || '').trim()) return;
    String(g.지원필요 || '').split(/\s*,\s*/).filter(Boolean).forEach(function (sup) {
      seq3++; n++;
      _append_(sh, { 일지ID: 일지ID, 회원ID: 회원ID, 회원명: 회원명, 재사정일: ymd, 연도: year, 영역: '목표 지원요청', 구분: g.순위 || '',
        순번: seq3, ICF키워드: sup, 내용: g.목표, 기록일시: now });
    });
  });
  // 3. 클럽하우스 회복 요인(체크박스) — 선택한 항목마다 한 행 (영역='클럽하우스 회복요인', ICF키워드=항목, 내용=기타 입력)
  var f = (ISP_TYPES['재사정'].fields || []).filter(function (x) { return x.k === '회복요인'; })[0];
  if (f) {
    var etc = String(data['회복요인_기타'] || '').trim(), seq2 = 0;
    _checksSelected_(f, data['회복요인']).forEach(function (o) {
      seq2++; n++;
      _append_(sh, { 일지ID: 일지ID, 회원ID: 회원ID, 회원명: 회원명, 재사정일: ymd, 연도: year, 영역: '클럽하우스 회복요인', 구분: '',
        순번: seq2, ICF키워드: o, 내용: o === '기타' ? etc : '', 기록일시: now });
    });
  }
  return n;
}

// 편집기 실행용 — 이미 저장된 재사정 전부를 세로 표로 다시 만든다(과거 기록 소급·표가 틀어졌을 때)
function rebuildReassessIcf() {
  _ownerOnly_(arguments[0]);
  var rows = _rows_(_ispSheet_('재사정')), total = 0;
  rows.forEach(function (r) {
    if (!r['일지ID']) return;
    total += _saveReassessIcf_(r['일지ID'], r['회원ID'], r['회원명'], _ymd_(r['재사정일']), r);
  });
  var msg = '재사정 ' + rows.length + '건 → 재사정_ICF ' + total + '행';
  Logger.log(msg);
  return msg;
}

// 재사정 보드 칸 이어붙이기 (회원 상세·애뉴얼 화면의 '강점'·'도움필요' 표시용)
function _reassessJoin_(r, 새열들) {
  return 새열들.map(function (k) { return String(r[k] || '').trim(); }).filter(Boolean).join('\n');
}

// 편집기 1회 실행 — 재사정 시트의 옛 '강점'·'도움필요' 열을 지운다(보드 칸으로 대체됨, 2026-10).
// 열 안의 값은 함께 사라진다. 여러 번 실행해도 안전(이미 없으면 아무것도 안 함).
function removeLegacyReassessCols() {
  _ownerOnly_(arguments[0]);
  var sh = _ispSheet_('재사정'), removed = [];
  ['강점', '도움필요'].forEach(function (name) {
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var i = head.indexOf(name);
    if (i !== -1) { sh.deleteColumn(i + 1); removed.push(name); }
  });
  var msg = removed.length ? '삭제한 열: ' + removed.join(', ') : '지울 옛 열이 없습니다.';
  Logger.log(msg);
  return msg;
}
