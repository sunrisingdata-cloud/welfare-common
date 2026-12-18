// ============================================================================
// 자원봉사 일지 — 작성은 봉사자 본인(로그인 없음), 담당직원코멘트는 이 앱에서
//   쓰지 않는다(서비스기록 쪽 새 화면에서 직원이 작성 — 그쪽은 이미 직원 로그인
//   이 있으니까). 여기서는 코멘트를 읽기만 한다.
// ============================================================================

var _VJ_HEADERS_ = ['일지ID', '봉사자ID', '봉사자명', '활동부서', '활동일자', '활동시간',
  '봉사내용', '봉사소감', '담당직원코멘트', '코멘트작성자', '코멘트작성일시', '제출일시',
  '지원직원', 'VMS입력', 'VMS입력자', 'VMS입력일시', '피드백메일발송일시', '서명', '서명일시', '슬랙알림',
  '직원서명', '직원서명일시', '직원서명자'];
function _vjSheet_() {
  var s = _ensureSheet_('자원봉사일지', _VJ_HEADERS_);
  _ensureCols_(s, _VJ_HEADERS_);
  return s;
}

// 시트는 '2026-10-12', '2026-10-12 10:00:00' 같은 글자를 쓰는 순간 날짜로 바꿔 버린다. 날짜(Date) 객체가 하나라도
//   섞이면 google.script.run 응답 전체가 null 이 되므로(= 두 번째 일지부터 "최근 일지"가 통째로 안 뜸) 글자로 되돌려 보낸다.
function _txt_(v, fmt) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'Asia/Seoul', fmt);
  return String(v);
}

function _myJournals_(봉사자ID) {
  return _rows_(_vjSheet_())
    .filter(function (r) { return String(r['봉사자ID']) === String(봉사자ID); })
    .map(function (r) {
      return {
        일지ID: String(r['일지ID']), 활동부서: _txt_(r['활동부서'], 'yyyy-MM-dd'), 활동일자: _txt_(r['활동일자'], 'yyyy-MM-dd'),
        활동시간: _txt_(r['활동시간'], 'HH:mm'),
        봉사내용: _txt_(r['봉사내용'], 'yyyy-MM-dd'), 봉사소감: _txt_(r['봉사소감'], 'yyyy-MM-dd'),
        담당직원코멘트: _txt_(r['담당직원코멘트'], 'yyyy-MM-dd HH:mm:ss'), 코멘트작성자: _txt_(r['코멘트작성자'], 'yyyy-MM-dd'),
        코멘트작성일시: _txt_(r['코멘트작성일시'], 'yyyy-MM-dd HH:mm:ss'),
        제출일시: _txt_(r['제출일시'], 'yyyy-MM-dd HH:mm:ss')
      };
    })
    .sort(function (a, b) { return String(b.제출일시).localeCompare(String(a.제출일시)); });
}

// 본인 일지 목록 새로고침용(피드백이 나중에 달릴 수 있어서 다시 조회하는 용도). 입장권(token)이 있어야 한다.
function getMyVolunteerJournals(token) {
  var id = _volIdFromToken_(token);
  if (!id) return { _expired: true };
  return _myJournals_(id);
}

// 글자 수 상한(2026-12-18): 긴 글 칸 2,000자, 짧은 칸 50자. 넘으면 저장하지 않고 칸 이름이 든 문구를 돌려준다.
function _tooLong_(pairs) {
  for (var i = 0; i < pairs.length; i++) {
    var max = pairs[i][2] || 2000;
    if (String(pairs[i][1] || '').trim().length > max) return { success: false, message: pairs[i][0] + ((pairs[i][0].charCodeAt(pairs[i][0].length - 1) - 0xAC00) % 28 ? '은 ' : '는 ') + (max === 50 ? '50' : '2,000') + '자까지 쓸 수 있어요.' };
  }
  return null;
}

// data = { token, 활동부서, 활동일자, 활동시간, 봉사내용, 봉사소감 }
function submitVolunteerJournal(data) {
  data = data || {};
  var 봉사자ID = _volIdFromToken_(data.token);
  if (!봉사자ID) return { success: false, expired: true, message: '입장 시간이 지났습니다. 처음 화면에서 다시 본인 확인을 해주세요.' };
  var tl = _tooLong_([['활동부서', data.활동부서, 50], ['활동시간', data.활동시간, 50], ['봉사내용', data.봉사내용], ['봉사소감', data.봉사소감]]);
  if (tl) return tl;
  var v = _rows_(_volSheet_()).filter(function (r) { return String(r['봉사자ID']) === 봉사자ID && String(r['활성'] || 'Y').toUpperCase() !== 'N'; })[0];
  if (!v) return { success: false, message: '봉사자를 찾을 수 없습니다.' };

  var 활동일자 = String(data.활동일자 || '').trim() || _todayYmd_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(활동일자)) return { success: false, message: '날짜를 다시 골라 주세요.' };
  var 봉사내용 = String(data.봉사내용 || '').trim();
  if (!봉사내용) return { success: false, message: '봉사내용을 입력하세요.' };
  // 서명(손가락·마우스로 그린 PNG 그림, data URL). 시트 한 칸 한도(5만 자)보다 작게 4.5만 자까지만 받는다.
  var 서명 = String(data.서명 || '');
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(서명)) return { success: false, message: '마지막에 서명을 해주세요.' };
  if (서명.length > 45000) return { success: false, message: '서명 그림이 너무 큽니다. 서명을 지우고 다시 해주세요.' };

  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _vjSheet_();
    // 같은 날짜·같은 활동시간의 일지는 하나(2026-11-27)
    var norm = function (x) { return String(x == null ? '' : x).replace(/\s+/g, ''); };
    if (_rows_(sh).some(function (x) { return String(x['봉사자ID']) === 봉사자ID && _txt_(x['활동일자'], 'yyyy-MM-dd') === 활동일자 && norm(x['활동시간']) === norm(data.활동시간); }))
      return { success: false, message: '같은 날짜·활동시간의 일지를 이미 제출했습니다. 내 일지 목록을 확인해 주세요.' };
    // 같은 초에 여러 사람이 제출해도 겹치지 않게 임의 문자 4자리를 붙인다
    var 일지ID = 'VJ-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 4);
    _appendByHeader_(sh, {
      일지ID: 일지ID,
      봉사자ID: 봉사자ID, 봉사자명: v['이름'] || '',
      활동부서: String(data.활동부서 || '').trim(), 활동일자: 활동일자, 활동시간: String(data.활동시간 || '').trim(),
      봉사내용: 봉사내용, 봉사소감: String(data.봉사소감 || '').trim(),
      담당직원코멘트: '', 코멘트작성자: '', 코멘트작성일시: '',
      제출일시: _nowStr_(),
      지원직원: String(v['담당직원명'] || ''),      // 제출 당시 담당 직원을 일지에 남긴다(나중에 담당이 바뀌어도 기록 유지)
      서명: 서명, 서명일시: _nowStr_()
    });
    // 담당 직원에게 슬랙 알림(실패해도 일지 제출은 이미 끝난 것으로 본다) — 결과는 일지에 남긴다
    var noti = safe_(function () {
      return _notifySlack_({ 일지ID: 일지ID, 봉사자명: v['이름'] || '', 활동일자: 활동일자, 활동시간: String(data.활동시간 || '').trim(),
        활동부서: String(data.활동부서 || '').trim(), 봉사내용: 봉사내용, 봉사소감: String(data.봉사소감 || '').trim(),
        담당직원ID: String(v['담당직원ID'] || ''), 담당직원명: String(v['담당직원명'] || '') });
    });
    var notiText = noti && noti._error ? '실패: ' + String(noti._error).slice(0, 80) : (noti && noti.text) || '';
    var r2 = _rows_(sh).filter(function (x) { return String(x['일지ID']) === 일지ID; })[0];
    if (r2 && _headerMap_(sh)['슬랙알림'] != null) sh.getRange(r2._row, _headerMap_(sh)['슬랙알림'] + 1).setValue(notiText);
    return { success: true, 봉사자명: v['이름'] || '' };
  } finally { lock.releaseLock(); }
}
