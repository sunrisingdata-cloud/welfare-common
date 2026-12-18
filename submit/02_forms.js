// ============================================================================
// 서류 문구 — 공용 기본 문구(가족협약서·개인정보 수집 및 이용 동의서·재등록 신청서). 특정 기관의 원문이 아니다.
//   화면(index.html)과 PDF(01_submit.js·05_pdf.js)가 둘 다 여기서 읽는다 — 문구를 고치면 한 곳만. {기관명} 은 기관명으로, {회원명} 은 요청의 회원 이름으로 바뀐다.
//   기관마다 문구를 바꾸려면 코드를 고치지 않고 데이터 스프레드시트의 `서류양식` 시트(서류 | 칸 | 순서 | 문구)를 쓴다 — 아래 _overrides_ 와 README 참고.
// ============================================================================
// 서류 맨 아래 안내 — 기관명 + 선택 속성 기관주소·기관전화. 비어 있는 줄은 뺀다.
function _formFoot_() {
  var addr = _prop_('기관주소'), tel = _prop_('기관전화'), out = [_orgName_() + (addr ? ' · ' + addr : '')];
  if (tel) out.push('전화 ' + tel);
  return out;
}
var _REL_LIST_ = ['부', '모', '배우자', '자녀', '형제·자매', '기타(직접 입력)'];
var _CHG_ITEMS_ = ['주치의/병원', '결혼유무', '거주지/연락처', '취업여부', '신체건강', '기 타'];

var _FORMS_ = {
  '가족협약서': {
    제목: '협약서', 부제: '{기관명} 가족협약서', 인사: '{회원명} 회원 가족께', 인사작게: '내용을 읽고 동의하시면 서명해 주세요.',
    서문: '저는 {회원명} 님의 가족으로서, {회원명} 님이 {기관명}에서 회복을 위한 활동을 이어 갈 수 있도록 다음 사항에 협조하겠습니다.',
    조항: [
      '회원이 정신과 치료와 약 복용을 꾸준히 이어 가도록 가족으로서 함께 돕겠습니다.',
      '입원, 약 변경, 위기 상황처럼 회원의 건강이나 생활에 큰 변화가 있으면 기관에 알리겠습니다.',
      '회원의 상태가 본인이나 다른 회원의 안전에 영향을 줄 수 있어, 기관이 주치의·가족과 의논한 뒤 일정 기간 활동을 쉬자고 요청하면 함께 의논하고 협조하겠습니다.',
      '가족 모임과 가족 상담 같은 기관의 가족 지원에 가능한 범위에서 참여하겠습니다.'
    ],
    동의문: '위 내용을 모두 읽었고 동의합니다'
  },
  '개인정보동의서': {
    제목: '개인정보 수집 및 이용 동의서', 부제: '{기관명}', 인사: '{회원명} 님', 인사작게: '내용을 읽고 세 가지 질문에 답한 뒤 서명해 주세요.',
    서문: '{기관명}은 회원의 개인정보를 「개인정보 보호법」에 따라 처리하며, 아래 내용을 알려 드리고 동의를 받습니다.',
    항목: [
      { 제목: '1. 수집·이용 목적', 줄: ['가. 회원 등록, 서비스 제공, 회복 지원', '나. 회원·가족·주치의·관련 기관과의 연락', '다. 프로그램 기록, 행정 보고, 시설 평가, 사회복지시설정보시스템 등록'] },
      { 제목: '2. 수집 항목', 줄: ['가. 필수: 성명, 생년월일, 성별, 주소, 연락처, 보호자·긴급연락처, 가족관계, 수급 여부, 장애 등록 여부, 주거 형태', '나. 선택: 학력, 결혼 상태, 종교, 취미'] },
      { 제목: '3. 민감정보(건강 정보)', 줄: ['진단명, 약 복용, 치료 병원, 입원 경험, 신체 건강, 음주·약물 사용, 자해·타해 위험. 회복 지원에 필요한 범위에서만 씁니다.'] },
      { 제목: '4. 보유 기간', 줄: ['관련 법령과 {기관명}의 지침에 따른 기간 동안 보관하고, 기간이 지나면 지체 없이 파기합니다.'] },
      { 제목: '5. 제3자 제공', 줄: ['회원이 다른 기관으로 옮길 때 본인이 동의하면 새 기관에 필요한 정보를 제공합니다. 그 밖에는 법령에 정해진 경우에만 제공합니다.'] },
      { 제목: '6. 동의를 거부할 권리', 줄: ['동의하지 않을 수 있습니다. 필수 항목에 동의하지 않으면 서비스 이용이 제한될 수 있고, 선택 항목은 동의하지 않아도 이용에 제한이 없습니다.'] }
    ],
    질문1: { 제목: '7. 개인정보 수집·이용', 문장: '위 1·2번의 개인정보 수집·이용에 동의하십니까?' },
    질문2: { 제목: '8. 민감정보 처리', 문장: '위 3번의 민감정보(건강 정보) 처리에 동의하십니까?' },
    질문3: { 제목: '9. 제3자 제공', 문장: '위 5번의 개인정보 제3자 제공에 동의하십니까?' }
  },
  '재등록신청서': {
    제목: '{기관명} 재등록 신청서', 부제: '', 인사: '{회원명} 님', 인사작게: '내용을 읽고 신청해 주세요.',
    서문: '{기관명}은 회원이 1년마다 지난 활동을 돌아보고, 앞으로도 함께할지 스스로 정하도록 재등록 신청을 받습니다. 기관 이용 여부는 회원 본인이 선택합니다.',
    신청문: '위와 같이 {기관명} 재등록을 신청합니다.'
  }
};

// ── 기관별 문구 바꾸기: 데이터 스프레드시트의 `서류양식` 시트(없으면 기본 문구 그대로) ─────────────────────────────
//   열: 서류 | 칸 | 순서 | 문구. 적은 칸만 바꾸고 안 적은 칸은 기본 문구. 빈 문구는 기본 문구 그대로. 문구는 글자로만 쓴다(화면은 이스케이프, PDF 는 글자 그대로), 한 칸 600자까지.
//   칸: 제목·부제·인사·인사작게·서문, 동의문(가족협약서), 신청문(재등록신청서) — 순서 비움
//       질문1~질문3(질문 문장)·질문1제목~질문3제목(개인정보동의서) — 순서 비움
//       조항(가족협약서): 한 줄에 한 조항, 순서=번호(1,2,3…). 조항 줄을 하나라도 적으면 기본 조항 전체를 이 줄들로 바꾼다.
//       항목제목·항목줄(개인정보동의서): 항목제목 줄의 순서=항목 번호, 그 항목의 내용은 같은 번호를 순서에 적은 항목줄들(시트에 적은 차례대로). 항목제목을 하나라도 적으면 기본 항목 전체를 바꾼다.
//   시트는 편집기에서 설정_서류양식시트()(04_setup.js)로 만든다 — 지금 기본 문구가 미리 채워진다. 읽을 때 시트를 새로 만들지는 않는다.
var _OVR_SHEET_ = '서류양식', _OVR_DOCS_ = ['가족협약서', '개인정보동의서', '재등록신청서'], _OVR_MAX_ = 600, _OVR_ROWS_ = 150, _OVR_KEY_ = 'formovr';
function _overrides_() {
  var cache = CacheService.getScriptCache(), hit = cache.get(_OVR_KEY_);
  if (hit != null) { try { return JSON.parse(hit); } catch (e) {} }
  var out = {};
  try {
    var sh = _ss_().getSheetByName(_OVR_SHEET_);
    if (sh && sh.getLastRow() > 1) {
      sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, _OVR_ROWS_), 4).getValues().forEach(function (r) {
        var d = String(r[0]).trim(), k = String(r[1]).trim(), t = _txt_(r[3], _OVR_MAX_);
        if (_OVR_DOCS_.indexOf(d) < 0 || !k || !t) return;
        (out[d] = out[d] || []).push({ k: k, n: Number(r[2]) || 0, t: t });
      });
    }
  } catch (e) { out = {}; }          // 시트를 못 읽어도 기본 문구로 서류는 열린다
  try { cache.put(_OVR_KEY_, JSON.stringify(out), 60); } catch (e) {}
  return out;
}
function _applyOverride_(f, rows) {
  if (!rows) return f;
  var by = function (k) { return rows.filter(function (r) { return r.k === k; }); }, num = function (a, b) { return a.n - b.n; };
  Object.keys(f).forEach(function (k) { if (typeof f[k] === 'string') { var r = by(k)[0]; if (r) f[k] = r.t; } });
  ['질문1', '질문2', '질문3'].forEach(function (q) { if (f[q]) { var a = by(q)[0], b = by(q + '제목')[0]; if (a) f[q].문장 = a.t; if (b) f[q].제목 = b.t; } });
  if (f.조항) { var c = by('조항').sort(num).slice(0, 10); if (c.length) f.조항 = c.map(function (r) { return r.t; }); }
  if (f.항목) {
    var ts = by('항목제목').sort(num).slice(0, 12), ls = by('항목줄');
    if (ts.length) f.항목 = ts.map(function (t) { return { 제목: t.t, 줄: ls.filter(function (l) { return l.n === t.n; }).slice(0, 12).map(function (l) { return l.t; }) }; });
  }
  return f;
}
// 편집기용 시트의 처음 채움 — 지금 기본 문구를 [서류, 칸, 순서, 문구] 줄로 펼친다(빈 문구는 뺌).
function _formDefaultRows_() {
  var out = [];
  _OVR_DOCS_.forEach(function (d) {
    var f = _FORMS_[d], add = function (k, n, t) { if (t) out.push([d, k, n, t]); };
    Object.keys(f).forEach(function (k) {
      var v = f[k];
      if (typeof v === 'string') add(k, '', v);
      else if (k === '조항') v.forEach(function (t, i) { add('조항', i + 1, t); });
      else if (k === '항목') v.forEach(function (s, i) { add('항목제목', i + 1, s.제목); s.줄.forEach(function (x) { add('항목줄', i + 1, x); }); });
      else if (/^질문\d$/.test(k)) { add(k, '', v.문장); add(k + '제목', '', v.제목); }
    });
  });
  return out;
}

function _orgName_() { return CONFIG.기관명 || '기관'; }
// '{기관명}은' 은 마지막 글자의 받침에 따라 은/는
function _fillOrg_(t) {
  var org = _orgName_(), c = org.charCodeAt(org.length - 1), josa = (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 === 0) ? '는' : '은';
  return String(t == null ? '' : t).replace(/\{기관명\}은/g, org + josa).replace(/\{기관명\}/g, org);
}
function _fillName_(t, 이름) { return _fillOrg_(t).replace(/\{회원명\}/g, function () { return String(이름 || ''); }); }
function _mapDeep_(v, fn) {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map(function (x) { return _mapDeep_(x, fn); });
  if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = _mapDeep_(v[k], fn); }); return o; }
  return v;
}
// 화면·PDF 가 읽는 서류 문구 — 기본 문구 + 기관 시트 덮어쓰기, {기관명} 을 채워 내보낸다. 이름을 주면 {회원명} 도 채운다
//   (가족협약서 서문만 남긴다 — 화면·PDF 가 회원 이름을 굵게 따로 그리려고 직접 채움).
function _formOf_(서류, 이름) {
  var base = _FORMS_[String(서류)]; if (!base) return null;
  var f = _mapDeep_(_applyOverride_(JSON.parse(JSON.stringify(base)), _overrides_()[String(서류)]), _fillOrg_);
  if (이름 == null) return f;
  var keep = f.서문; f = _mapDeep_(f, function (t) { return t.replace(/\{회원명\}/g, function () { return String(이름); }); });
  if (String(서류) === '가족협약서') f.서문 = keep;
  return f;
}
