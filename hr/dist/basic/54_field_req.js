// =========================================================================
// 외근 신청 — 앱 안 결재(공용판 묶음 4, 2026-12-01). 슬랙 결재 봇 field_submit·field_approve 와 같은 기록:
//   승인되면 ① 외근대장 한 줄(같은 직원·날짜·시각 줄이 이미 있으면 건너뜀) ② 결재문서 한 줄(외근정보 J = '날짜 시작~종료 장소',
//   상세JSON { date, start, end, place, work, companion }) ③ 근태기록의 빈 출근·퇴근 칸 채우기(외근 시간대 규칙, 34_attendance_upload.js).
//   캘린더 일정·첨부는 3단계라 아직 없다.
// =========================================================================

var FR_SHEET = '외근대장';
var FR_HEADERS = ['직원ID', '이름', '날짜', '시작', '종료', '장소', '업무', '동행'];

function _frBuild_(f) {
  f = f || {};
  var date = _lvYmd_(f.date), st = _lvTime_(f.start), et = _lvTime_(f.end);
  var place = String(f.place || '').trim().slice(0, 200), work = String(f.work || '').trim().slice(0, 500), companion = String(f.companion || '').trim().slice(0, 200);
  if (!date) return { error: '날짜를 골라 주세요(없는 날짜는 고를 수 없습니다).' };
  if (!_lvYearOk_(date)) return { error: '올해 앞뒤 1년 안의 날짜만 신청할 수 있습니다.' };
  if (!st || !et || et <= st) return { error: '시작·종료 시각을 확인해 주세요(종료가 시작보다 늦어야 합니다).' };
  if (!place) return { error: '행선지(장소)를 적어 주세요.' };
  if (!work) return { error: '업무 내용을 적어 주세요.' };
  return { content: { date: date, start: st, end: et, place: place, work: work, companion: companion } };
}
function _frExists_(empId, date, st, et) {
  var sh = _apSs_().getSheetByName(FR_SHEET);
  if (!sh || sh.getLastRow() < 2) return false;
  return sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().some(function (r) {
    return String(r[0]) === String(empId) && _lvYmd_(r[2]) === date && _lvTime_(_frHm_(r[3])) === st && _lvTime_(_frHm_(r[4])) === et;
  });
}
function _frHm_(v) { return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, 'Asia/Seoul', 'HH:mm') : String(v == null ? '' : v).trim(); }

AP_KINDS['외근'] = {
  doc: '외근', label: '외근',
  summary: function (c) { return (c.date + ' ' + c.start + '~' + c.end + ' ' + (c.place || '') + ' ' + (c.work || '')).trim(); },          // 봇 결재대기와 같은 문구
  mailSummary: function (c) { return c.date + ' ' + c.start + '~' + c.end + ' ' + (c.place || ''); },          // 메일에는 업무 내용 없이
  detail: function (c) { return c.date + ' ' + c.start + '~' + c.end + '\n행선지: ' + c.place + '\n업무: ' + c.work + (c.companion ? '\n동행: ' + c.companion : ''); },
  onDone: function (rec) {
    var c = rec.content;
    if (!_frExists_(rec.applicantId, c.date, c.start, c.end)) {
      var sh = _ensureSheet_(FR_SHEET, FR_HEADERS);
      sh.appendRow([rec.applicantId, rec.applicantName, c.date, c.start, c.end, _apSafeCell_(c.place), _apSafeCell_(c.work), _apSafeCell_(c.companion || '')]);
    }
    _apAppendDocRows_([Object.assign(_apDocBase_(rec, '승인'), {
      docType: '외근', fieldwork: c.date + ' ' + c.start + '~' + c.end + ' ' + c.place,
      detailJson: JSON.stringify({ date: c.date, start: c.start, end: c.end, place: c.place, work: c.work, companion: c.companion || '' })
    })]);
    try { _attFillFieldWork_(c.date, c.date); } catch (e) {}          // 근태 채우기가 실패해도 승인은 끝난 것(근태 파일을 올릴 때 다시 채운다)
  },
  onReject: function (rec) {
    var c = rec.content;
    _apAppendDocRows_([Object.assign(_apDocBase_(rec, '반려'), {
      docType: '외근', fieldwork: c.date + ' ' + c.start + '~' + c.end + ' ' + c.place,
      detailJson: JSON.stringify({ date: c.date, start: c.start, end: c.end, place: c.place, work: c.work, companion: c.companion || '' })
    })]);
  }
};

function submitFieldRequest(f) {
  var me = _myEmp_();
  var b = _frBuild_(f);
  if (b.error) return { success: false, message: b.error };
  return _apStart_('외근', me, b.content, f && f.picks);          // f.picks = {직급: 직원ID}(직급 방식에서 고를 결재자)
}
