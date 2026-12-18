// ============================================================================
// 약물사전 (참고자료) — 2026-09-23 신설
//   회원별 복용 이력(96_isp.js 약물이력)과는 다르다. 그쪽은 "이 회원이 언제부터 무슨 약을
//   얼마나 먹었는지"고, 이건 "그 약 자체가 뭐고 부작용·관리팁이 뭔지" 설명하는 사전이다.
//   앱시트 "기초정보" 스프레드시트의 약물기초정보(94건)를 그대로 옮겨왔다. 원본의 "이미지파일명"
//   열은 앱시트 자체 저장소의 파일명이라 실제 이미지 파일은 안 옮겨왔다 — 그대로 남겨두되
//   화면에 이미지로 보여주지는 않는다(파일 자체가 없어서).
//   회원 개인정보가 아니라 참고자료라 프로그램 설정과 같은 원칙으로 전 직원이 조회·수정 가능.
// ============================================================================

var _MEDDICT_HEADERS_ = ['약물ID', '대표질환', '약물구분', '약물명', '성분명', '효능효과', '주요부작용', '생활관리팁', '이미지파일명'];

function _medDictSheet_() {
  return _ensureSheet_(_ss_('기초정보_SS_ID'), '약물사전', _MEDDICT_HEADERS_);
}

// 약물 기록의 약물명 칸에 약물사전 번호(M001 등)가 들어간 경우 약물사전의 약물명으로 바꿔 준다(2026-11-24 — 월별기록에서 약이 번호로 보였다).
//   시트 값은 바꾸지 않고 보여 줄 때만 바꾼다. 실행 1번에 약물사전을 한 번만 읽는다. 번호가 사전에 없으면 그대로.
var _MEDNAME_MAP_ = null;
function _medNameOf_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!/^M0*\d+$/i.test(s)) return v == null ? '' : v;
  if (!_MEDNAME_MAP_) {
    _MEDNAME_MAP_ = {};
    try { _rows_(_medDictSheet_()).forEach(function (r) { var id = String(r['약물ID'] || '').trim().toUpperCase(); if (id && r['약물명']) _MEDNAME_MAP_[id] = String(r['약물명']).trim(); }); } catch (e) {}
  }
  var hit = _MEDNAME_MAP_[s.toUpperCase()];
  if (!hit) { var n = s.match(/^M0*(\d+)$/i); if (n) Object.keys(_MEDNAME_MAP_).some(function (k) { var m = k.match(/^M0*(\d+)$/); if (m && m[1] === n[1]) { hit = _MEDNAME_MAP_[k]; return true; } return false; }); }          // M1 ↔ M001 처럼 0 개수가 달라도
  return hit || s;
}
function getMedDict() {
  _requireStaff_();
  return _rows_(_medDictSheet_())
    .filter(function (r) { return r['약물ID']; })
    .map(function (r) {
      return {
        약물ID: r['약물ID'], 대표질환: r['대표질환'] || '', 약물구분: r['약물구분'] || '',
        약물명: r['약물명'] || '', 성분명: r['성분명'] || '', 효능효과: r['효능효과'] || '',
        주요부작용: r['주요부작용'] || '', 생활관리팁: r['생활관리팁'] || ''
      };
    });
}

function saveMedDictEntry(data) {
  _requireStaff_();
  data = data || {};
  var name = String(data.약물명 || '').trim();
  if (!name) return { success: false, message: '약물명은 필수입니다.' };

  var sh = _medDictSheet_();
  var rows = _rows_(sh), id = String(data.약물ID || '').trim();
  var existing = id ? rows.filter(function (r) { return String(r['약물ID']) === id; })[0] : null;
  var obj = {
    대표질환: data.대표질환 || '', 약물구분: data.약물구분 || '', 약물명: name,
    성분명: data.성분명 || '', 효능효과: data.효능효과 || '', 주요부작용: data.주요부작용 || '',
    생활관리팁: data.생활관리팁 || ''
  };
  if (existing) {
    _updateRow_(sh, existing._row, obj);
    return { success: true, 약물ID: id, updated: true };
  }
  var mx = 0;
  rows.forEach(function (r) {
    var m = String(r['약물ID'] || '').match(/^M0*(\d+)$/i);
    if (m) mx = Math.max(mx, parseInt(m[1], 10));
  });
  id = 'M' + ('000' + (mx + 1)).slice(-3);
  obj['약물ID'] = id;
  _append_(sh, obj);
  return { success: true, 약물ID: id };
}

function deleteMedDictEntry(약물ID) {
  _requireStaff_();
  if (!약물ID) return { success: false, message: '약물ID가 없습니다.' };
  var sh = _medDictSheet_(), rows = _rows_(sh);
  var row = rows.filter(function (r) { return String(r['약물ID']) === String(약물ID); })[0];
  if (!row) return { success: false, message: '약물을 찾을 수 없습니다.' };
  sh.deleteRow(row._row);
  return { success: true, deleted: 약물ID };
}

// 약물 기록 중 약물명 칸에 약물사전 번호가 들어간 기록을 센다(읽기 전용, 2026-11-24) — 사전에서 이름을 찾은 번호와 못 찾은 번호를 나눠 보여 준다(회원 이름은 찍지 않음).
function 진단_약물번호기록() {
  _ownerOnly_(arguments[0]);
  var rows = _rows_(_medSheet_()), ids = {}, n = 0;
  rows.forEach(function (r) { var s = String(r['약물명'] || '').trim(); if (/^M0*\d+$/i.test(s)) { n++; ids[s.toUpperCase()] = (ids[s.toUpperCase()] || 0) + 1; } });
  var found = [], miss = [];
  Object.keys(ids).sort().forEach(function (k) { var nm = _medNameOf_(k); (nm && nm !== k ? found : miss).push(k + (nm && nm !== k ? '→' + nm : '') + ' ' + ids[k] + '건'); });
  var msg = '■ 약물명 칸에 번호가 든 기록 ' + n + '건 (전체 ' + rows.length + '건)\n  사전에서 찾음: ' + (found.join(', ') || '없음') + '\n  사전에 없는 번호: ' + (miss.join(', ') || '없음');
  Logger.log(msg); return msg;
}
