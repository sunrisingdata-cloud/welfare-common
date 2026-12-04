// =========================================================================
// 교육판 — 회차·교육 담당자·정리 (2026-12-02, 설계 1·3·10장). 교육판 목록에만 들어간다.
//   교육 회차 = 한 번의 교육(교육 코드·기간·정원). 운영자(편집기)가 만들고, 기관의 교육 담당자는 '관리 코드'로 현황을 보고 막힌 연습자를
//   대신 처음 상태로 돌리거나 내보낸다. 연습자 파일은 마지막 사용 30일 뒤 자동으로 휴지통으로 간다.
// =========================================================================

var EDU_KEEP_DAYS = 30;          // 마지막 사용 뒤 이만큼 지나면 연습 파일을 지운다(결정 5)
var EDU_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';          // 헷갈리는 글자(0·O·1·I) 뺌

// 운영자(편집기): 교육 회차 만들기 → 교육 코드와 관리 코드를 로그에 한 번 보여 준다(관리 코드는 해시만 저장).
function 교육_회차만들기(이름, 시작, 끝, 정원, 코드) {
  var s = String(시작 || '').trim(), e = String(끝 || '').trim(), cap = Number(정원 || 25);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e) || s > e) throw new Error('기간은 2027-01-10 처럼 쓰고 시작이 끝보다 늦지 않아야 합니다.');
  if (!(cap >= 1 && cap <= 60)) throw new Error('정원은 1~60명입니다(동시에 누르는 사람이 많으면 구글 한도에 걸립니다).');
  var ss = _eduAdminSs_(), sh = _eduSheet_(ss, '회차', EDU_ROUND_HEAD);
  var code = String(코드 || '').trim().toUpperCase() || ('GA-' + _eduRand_(4, EDU_CODE_CHARS));
  if (!/^[A-Z0-9\-]{3,20}$/.test(code)) throw new Error('교육 코드는 영문 대문자·숫자·하이픈 3~20자로 해 주세요.');
  if (_eduRoundOf_(ss, code)) throw new Error('이미 있는 교육 코드입니다: ' + code);
  var admin = _eduRand_(8, EDU_CODE_CHARS), salt = _eduRand_(12, 'abcdefghijklmnopqrstuvwxyz0123456789');
  _eduAppend_(sh, EDU_ROUND_HEAD, { 교육코드: code, 이름: String(이름 || code), 시작: s, 끝: e, 정원: cap, 상태: '진행', 관리코드해시: _eduHash_(salt, admin), 관리솔트: salt, 만든일시: _eduNowStr_() });
  var msg = '교육 회차를 만들었습니다 — 교육 코드: ' + code + ' · 관리 코드(교육 담당자용, 지금만 보입니다): ' + admin + ' · 기간 ' + s + '~' + e + ' · 정원 ' + cap;
  console.log(msg);
  return { 교육코드: code, 관리코드: admin };
}
// 편집기 ▶ 실행 버튼용(인수 없이): 오늘부터 90일간, 정원 25명, 교육 코드 DEMO2026 인 시연 회차를 만든다. 이미 있으면 그 사실만 알려 준다.
function 교육_시연회차만들기() {
  var tz = Session.getScriptTimeZone() || 'Asia/Seoul', now = new Date();
  var s = Utilities.formatDate(now, tz, 'yyyy-MM-dd'), e = Utilities.formatDate(new Date(now.getTime() + 90 * 86400000), tz, 'yyyy-MM-dd');
  try { return 교육_회차만들기('시연', s, e, 25, 'DEMO2026'); }
  catch (err) { if (/이미 있는 교육 코드/.test(err.message)) { console.log('교육 코드 DEMO2026 회차가 이미 있습니다(관리 코드는 만들 때만 보입니다).'); return { 교육코드: 'DEMO2026' }; } throw err; }
}
function 교육_회차끝내기(코드) {
  var ss = _eduAdminSs_(), r = _eduRoundOf_(ss, 코드);
  if (!r) throw new Error('그 교육 코드가 없습니다.');
  _eduSet_(_eduSheet_(ss, '회차', EDU_ROUND_HEAD), EDU_ROUND_HEAD, r._row, { 상태: '종료' });
  return '종료했습니다(새로 들어올 수 없고, 기존 연습 파일은 마지막 사용 ' + EDU_KEEP_DAYS + '일 뒤 정리됩니다).';
}

// 교육 담당자 확인: 교육 코드 + 관리 코드. 5번 틀리면 10분 잠금.
function _eduAdminCheck_(ss, code, adminCode) {
  code = String(code || '').trim().toUpperCase();
  var lockName = 'admin:' + code;
  _eduLockCheck_(lockName);
  var r = _eduRoundOf_(ss, code);
  if (!r || !_eduSame_(_eduHash_(r.관리솔트, String(adminCode || '').trim().toUpperCase()), r.관리코드해시)) { _eduLockFail_(lockName); throw new Error('교육 코드 또는 관리 코드가 맞지 않습니다.'); }
  _eduLockClear_(lockName);
  return r;
}

// 회차 현황(교육 담당자): 들어온 별명·마지막 사용 시각·처음 상태로 횟수. 연습 파일 번호·연습번호는 보여 주지 않는다.
function eduRoundStatus(code, adminCode) {
  var ss = _eduAdminSs_(), r = _eduAdminCheck_(ss, code, adminCode);
  var list = _eduRows_(_eduSheet_(ss, '연습자', EDU_PRAC_HEAD)).filter(function (x) { return x.교육코드 === r.교육코드 && x.상태 !== '실패'; }).map(function (x) {
    return { nick: x.별명, status: x.상태, madeAt: x.만든일시, lastUse: x.마지막사용, resets: Number(x.처음상태횟수 || 0) };
  });
  return { code: r.교육코드, name: String(r.이름), start: String(r.시작), end: String(r.끝), capacity: Number(r.정원), state: String(r.상태), count: list.filter(function (x) { return x.status === '사용'; }).length, people: list };
}
function _eduPracByNick_(ss, round, nick) {
  return _eduRows_(_eduSheet_(ss, '연습자', EDU_PRAC_HEAD)).filter(function (x) { return x.교육코드 === round.교육코드 && String(x.별명).toLowerCase() === String(nick || '').trim().toLowerCase() && x.상태 === '사용'; })[0] || null;
}
// 막힌 연습자의 연습 파일을 대신 처음 상태로
function eduResetFor(code, adminCode, nick) {
  var ss = _eduAdminSs_(), r = _eduAdminCheck_(ss, code, adminCode), p = _eduPracByNick_(ss, r, nick);
  if (!p) throw new Error('그 별명의 연습자를 찾을 수 없습니다.');
  _eduLog_(p.연습자ID, '담당자초기화', r.교육코드);
  return _eduResetRow_(p);
}
// 모르는 별명(코드가 퍼진 경우)을 내보낸다 — 연습 파일은 휴지통으로, 그 사람은 다시 들어올 수 없다(별명은 그대로 막힘)
function eduRemove(code, adminCode, nick) {
  var ss = _eduAdminSs_(); _eduAdminCheck_(ss, code, adminCode);
  var r = _eduRoundOf_(ss, code), p = _eduPracByNick_(ss, r, nick);
  if (!p) throw new Error('그 별명의 연습자를 찾을 수 없습니다.');
  _eduSet_(_eduSheet_(ss, '연습자', EDU_PRAC_HEAD), EDU_PRAC_HEAD, p._row, { 상태: '삭제' });
  _eduTrash_(p.연습파일ID);
  _eduLog_(p.연습자ID, '내보냄', r.교육코드);
  return { success: true };
}

// 정리: 마지막 사용 EDU_KEEP_DAYS 일이 지난 연습 파일은 휴지통으로, 하루 넘게 '만드는중'인 줄은 실패 처리. 매일 새벽 트리거가 부른다.
function 교육_정리() {
  var ss = _eduAdminSs_(), sh = _eduSheet_(ss, '연습자', EDU_PRAC_HEAD), now = _eduNow_().getTime(), out = { 정리: 0, 실패처리: 0 };
  var ms = function (s) { return s ? new Date(String(s).replace(' ', 'T') + '+09:00').getTime() : 0; };
  _eduRows_(sh).forEach(function (x) {
    if (x.상태 === '사용') {
      var last = ms(x.마지막사용) || ms(x.만든일시);
      if (last && now - last > EDU_KEEP_DAYS * 86400000) { _eduTrash_(x.연습파일ID); _eduSet_(sh, EDU_PRAC_HEAD, x._row, { 상태: '삭제' }); out.정리++; }
    } else if (x.상태 === '만드는중') {
      if (now - ms(x.만든일시) > 86400000) { _eduSet_(sh, EDU_PRAC_HEAD, x._row, { 상태: '실패' }); out.실패처리++; }
    }
  });
  console.log('교육 정리: ' + out.정리 + '개 휴지통, ' + out.실패처리 + '개 실패 처리');
  return out;
}
function eduDailyCleanup() { return 교육_정리(); }          // 트리거가 부르는 영문 이름
function 교육_정리트리거설치() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'eduDailyCleanup') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('eduDailyCleanup').timeBased().everyDays(1).atHour(4).create();
  return '매일 새벽 4시 정리 트리거를 걸었습니다.';
}

// 운영자(편집기): 인사·회계에서 직원을 고른 뒤 열어 줄 두 앱의 웹앱 주소(…/exec)를 등록한다. 한 번만.
//   예: 교육_SSO주소설정('https://script.google.com/macros/s/…/exec', 'https://script.google.com/macros/s/…/exec')   (서비스기록, 성과관리 순서)
function 교육_SSO주소설정(서비스기록주소, 성과관리주소) {
  var p = PropertiesService.getScriptProperties(), a = String(서비스기록주소 || '').trim(), b = String(성과관리주소 || '').trim();
  if (a && !/^https:\/\/script\.google\.com\/.*\/exec$/.test(a)) throw new Error('서비스기록 주소는 …/exec 로 끝나는 웹앱 주소여야 합니다(/dev 주소 안 됨).');
  if (b && !/^https:\/\/script\.google\.com\/.*\/exec$/.test(b)) throw new Error('성과관리 주소는 …/exec 로 끝나는 웹앱 주소여야 합니다(/dev 주소 안 됨).');
  if (a) p.setProperty('EDU_SSO_URL_SVC', a);
  if (b) p.setProperty('EDU_SSO_URL_PERF', b);
  Logger.log('연동 주소 저장 — 서비스기록: ' + (p.getProperty('EDU_SSO_URL_SVC') ? '있음' : '없음') + ' / 성과관리: ' + (p.getProperty('EDU_SSO_URL_PERF') ? '있음' : '없음'));
}

// 편집기 ▶ 실행 버튼용(인수 없이): 시연(edu 계정)의 서비스기록·성과관리 웹앱 주소를 등록한다. 배포를 '새 버전'으로 바꿔도 주소는 그대로라 한 번이면 된다.
//   다른 계정에 새로 배포했으면 아래 두 주소를 그 배포 관리의 웹 앱 URL(…/exec)로 바꾼다.
var EDU_DEMO_SVC_URL = 'https://script.google.com/macros/s/AKfycbyO_rj-h6cL6LFGR5yNYfsv1HA6Gd3CeHx4F5ZfFOlLQiRVKmnxv20gaAO6Jkmakxw5wg/exec';
var EDU_DEMO_PERF_URL = 'https://script.google.com/macros/s/AKfycbzhGYOiA2CWpafHvzS_nkvyG9Hh32WMsO6kfCb5B5g1a_CpsznbBsp1YdGqIpOw4Kww/exec';
function 교육_시연주소등록() { 교육_SSO주소설정(EDU_DEMO_SVC_URL, EDU_DEMO_PERF_URL); }
