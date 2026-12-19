// ============================================================================
// 사회복지 자원봉사활동일지(개인용) 출력 — VMS 제출용 양식 (2026-10-15)
//   봉사자 한 명의 기간별 활동 일지를 [서식] VMS 사회복지 자원봉사 활동일지(개인용) 모양으로 만든다.
//   · 표는 한 페이지에 끝내지 않고 기록이 많으면 쭉 이어서 여러 페이지로 나간다(열 머리글은 쪽마다 반복).
//   · 맨 마지막에 기관 이름(속성 INST_NAME) 글자만 나온다(비어 있으면 줄이 없다). 직인은 출력 뒤 종이에 직접 찍는다(직인 이미지는 넣지 않음).
//   · 서명 칸: 자원봉사자 = 봉사자가 일지에서 한 서명, 프로그램 담당자 = 직원이 피드백을 저장할 때 함께 저장된 서명.
//   · VMS 등록 칸: 서비스기록에서 'VMS 입력 완료'를 체크한 일지는 ☑등록.
//   · 양식 안내문·개인정보보호책임자 문구는 서식 원문 그대로이며 아래 상수만 고치면 된다.
// ============================================================================

var VMS_양식_ = {
  제목: '사회복지 자원봉사활동일지',
  부제: '(개인용)',
};
// 기관마다 다른 값은 스크립트 속성에서 — 책임자 VMS_MANAGER · 기관 이름 INST_NAME · 로고 LOGO_URL · VMS 아이디 QR 이미지 VMS_QR_URL (주소 또는 data: 그림). 비어 있으면 그 줄·그림은 나오지 않는다.

function _vmsEsc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function _vmsNl_(s) { return _vmsEsc_(s).replace(/\n/g, '<br>'); }
// '2026-10-15' → '26. 10. 15.'
function _vmsDate_(ymd) {
  var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1].slice(2) + '. ' + Number(m[2]) + '. ' + Number(m[3]) + '.' : '';
}
function _vmsBirth_(b) {
  var m = String(b || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + '.' + m[2] + '.' + m[3] : '';
}
function _vmsSigImg_(s) {
  s = String(s || '');
  return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(s) ? '<img class="sig" src="' + s + '" alt="서명">' : '';
}

var _VMS_CSS_ = '@page{size:A4 portrait;margin:11mm 10mm 14mm}'
  + 'html,body{margin:0;padding:0}'
  + 'body{font-family:"Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;font-size:9.5pt;line-height:1.4}'
  + '.head{display:flex;align-items:center;gap:10px;margin-bottom:8px}'
  + '.head .logo{width:19mm;height:19mm;object-fit:contain}'
  + '.head h1{flex:1;font-size:20pt;margin:0;padding-left:6mm;text-decoration:underline;text-underline-offset:4px;font-weight:800}'
  + '.head h1 small{font-size:11pt;font-weight:800}'
  + '.head .qr{width:24mm;height:auto}'
  + '.notice{border:1.2px solid #111;border-radius:3px;padding:5px 8px;font-size:8.2pt;line-height:1.45;margin-bottom:6px}'
  + '.notice p{margin:0 0 2px}.notice .r{text-align:right;margin:0}'
  + 'table.log{width:100%;border-collapse:collapse;table-layout:fixed}'
  + 'table.log th,table.log td{border:1px solid #111;padding:3px 4px;vertical-align:middle;font-size:9pt;text-align:center}'
  + 'table.log th{background:#f3f4f6;font-weight:700;font-size:8.8pt;line-height:1.25}'
  + 'table.log td.left{text-align:left}'
  + 'table.log td.gray{background:#d8d8d8}'
  + 'table.log thead{display:table-header-group}'
  + 'table.log tr{page-break-inside:avoid}'
  + 'table.log tbody tr{height:11.5mm}'
  + '.sig{max-width:100%;max-height:9mm;display:block;margin:0 auto}'
  + '.foot{margin-top:9mm;text-align:right;padding-right:6mm;page-break-inside:avoid;min-height:30mm}'
  + '.foot b{font-size:15pt;letter-spacing:.02em}';

// 봉사자 1명 · 기간(from~to, 포함). 직원 전용.
function getVolunteerActivityPrint(봉사자ID, from, to) {
  _requireStaff_();
  var vol = _rows_(_volSheet_()).filter(function (r) { return String(r['봉사자ID']) === String(봉사자ID); })[0];
  if (!vol) return { success: false, message: '봉사자를 찾을 수 없습니다.' };
  var f = _ymd_(from), t = _ymd_(to);
  if (!f || !t) return { success: false, message: '시작일과 종료일을 입력하세요.' };
  if (f > t) return { success: false, message: '시작일이 종료일보다 늦습니다.' };
  var rows = _rows_(_vjSheet_()).filter(function (r) {
    if (String(r['봉사자ID']) !== String(봉사자ID)) return false;
    var d = _ymd_(r['활동일자']);
    return d && d >= f && d <= t;
  }).sort(function (a, b) {
    var x = _ymd_(a['활동일자']), y = _ymd_(b['활동일자']);
    return x !== y ? (x < y ? -1 : 1) : String(_volText_(a['제출일시'], 'yyyy-MM-dd HH:mm:ss')).localeCompare(String(_volText_(b['제출일시'], 'yyyy-MM-dd HH:mm:ss')));
  });
  if (!rows.length) return { success: false, message: f + ' ~ ' + t + ' 사이에 이 봉사자의 일지가 없습니다.' };

  var name = _volText_(vol['이름'], 'yyyy-MM-dd');
  var vms = String(vol['VMS아이디'] || '').trim();
  var idCell = vms ? _vmsEsc_(vms) : _vmsEsc_(_vmsBirth_(_volBirth_(vol['생년월일'])));
  var tel = _vmsEsc_(_volPhone_(vol['연락처']));
  var body = rows.map(function (r, i) {
    var done = String(r['VMS입력'] || '').toUpperCase() === 'Y';
    var time = _volText_(r['활동시간'], 'HH:mm');
    return '<tr><td>' + (i + 1) + '</td>'
      + '<td>' + _vmsEsc_(_vmsDate_(_ymd_(r['활동일자']))) + '</td><td>' + _vmsEsc_(time) + '</td>'
      + '<td>' + _vmsEsc_(name) + '</td><td>' + idCell + '</td>'
      + '<td class="gray">' + tel + '</td>'
      + '<td class="left">' + _vmsNl_(_volText_(r['봉사내용'], 'yyyy-MM-dd')) + '</td>'
      + '<td>' + _vmsSigImg_(r['서명']) + '</td><td>' + _vmsSigImg_(r['직원서명']) + '</td>'
      + '<td>' + (done ? '☑' : '☐') + '등록</td></tr>';
  }).join('');

  var q = Object.assign({}, VMS_양식_, { 책임자: _prop_('VMS_MANAGER'), 기관: _prop_('INST_NAME'), 로고: _prop_('LOGO_URL'), QR: _prop_('VMS_QR_URL') });
  var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + _vmsEsc_(q.제목 + '_' + name + '_' + f + '~' + t) + '</title><style>' + _VMS_CSS_ + '</style></head><body>'
    + '<div class="head">' + (q.로고 ? '<img class="logo" src="' + _vmsEsc_(q.로고) + '" alt="">' : '') + '<h1>' + _vmsEsc_(q.제목) + '<small>' + _vmsEsc_(q.부제) + '</small></h1>' + (q.QR ? '<img class="qr" src="' + _vmsEsc_(q.QR) + '" alt="VMS 아이디 찾기">' : '') + '</div>'
    + '<div class="notice">'
    + '<p>※ 본 활동일지는「개인정보 보호법」제15조에 의거하여 자원봉사자의 봉사실적 등록을 위한 용도로만 활용되며, www.vms.or.kr 홈페이지에 회원 가입이 되어 있는 자원봉사자 중 봉사실적 등록을 원하는 자원봉사자만 작성하시기 바랍니다. VMS 아이디를 모르는 경우, 홈페이지를 방문하시어 아이디를 검색 후 기관으로 연락주시기 바랍니다. 아이디 검색이 어려우신 경우 생년월일을 작성하여 주시기 바랍니다. 본 활동일지에 작성된 내용은 <u>3년 후 자동 폐기될 수 있음을 알려드립니다.</u></p>'
    + '<p>※ 활동일지는 자원봉사자 본인이 직접 자필로 작성하여야 그 효력이 인정되며, 봉사실적으로 등록됩니다. 봉사실적은 「<u>사회복지 자원봉사 관리규정</u>」에 의거하여 봉사실적이 있는 날로부터 30일 이내에 등록됩니다.(본인의 봉사실적은 홈페이지 로그인하여 수시로 조회가 가능하며, 자원봉사자 본인이 동의한 경우 실적 입력 즉시 알림톡으로도 발송됩니다.)</p>'
    + (q.책임자 ? '<p class="r">※ 개인정보보호책임자 : ' + _vmsEsc_(q.책임자) + '</p>' : '') + '</div>'
    + '<table class="log"><colgroup><col style="width:7%"><col style="width:10%"><col style="width:11%"><col style="width:9%"><col style="width:13%"><col style="width:10%">'
    + '<col style="width:20%"><col style="width:7%"><col style="width:7%"><col style="width:6%"></colgroup>'
    + '<thead><tr><th rowspan="2">순번</th><th colspan="2">활동일시</th><th rowspan="2">이름</th><th rowspan="2">VMS<br>아이디<br>(생년월일)</th>'
    + '<th rowspan="2">연락처<br>(선택)</th><th rowspan="2">활동 내용</th><th colspan="2">서명</th><th rowspan="2">VMS 등록<br><span style="font-weight:400;font-size:7pt">(인증관리 요청 작성 후 체크)</span></th></tr>'
    + '<tr><th>일자</th><th>시간</th><th>자원<br>봉사자</th><th>프로그램<br>담당자</th></tr></thead>'
    + '<tbody>' + body + '</tbody></table>'
    + (q.기관 ? '<div class="foot"><b>' + _vmsEsc_(q.기관) + '</b></div>' : '')
    + '</body></html>';
  return { success: true, html: html, 건수: rows.length, 제목: q.제목 + '_' + name + '_' + f + '~' + t };
}
