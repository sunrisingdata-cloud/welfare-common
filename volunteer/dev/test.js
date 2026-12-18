// node dev/test.js — 자원봉사자 앱 서버 시험(서명 필수, 슬랙 알림, 슬랙 피드백 저장)
var fs = require('fs'), path = require('path'), vm = require('vm');
var pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log('  ✗ FAIL: ' + m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + ' — 기대 ' + JSON.stringify(b) + ' / 실제 ' + JSON.stringify(a)); }
var g = { console: console }; vm.createContext(g); g.globalThis = g;
vm.runInContext(fs.readFileSync(path.join(__dirname, 'emu.js'), 'utf8'), g);
var emu = vm.runInContext('installEmu(globalThis)', g);
emu.addSpreadsheet('SSID', '데이터');
emu.setProp('데이터_SS_ID', 'SSID');
emu.setProp('기관명', '시험복지관');
fs.readdirSync(path.join(__dirname, '..')).filter(function (f) { return /^\d\d_.*\.js$/.test(f); }).sort().forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), g, { filename: f });
});
var R = function (c) { return vm.runInContext(c, g); };
var fetches = [];
g.UrlFetchApp = { fetch: function (url, opt) { fetches.push({ url: url, opt: opt }); return { getResponseCode: function () { return g.__botCode || 200; }, getContentText: function () { return JSON.stringify(g.__botBody || { ok: true, notified: 'dm' }); } }; } };
emu.setNow('2026-10-15 10:00:00');

// 명부에 봉사자 2명(담당직원 있음/없음), 이메일 등록
var vol = R('_volSheet_()');
vol.appendRow(['V0001', '김봉사', '', '2026-10-01 09:00:00', '관리자', 'Y', '1990-01-02', 'kim@x.com', 'E03', '이팀장']);
vol.appendRow(['V0002', '이봉사', '', '2026-10-01 09:00:00', '관리자', 'Y', '1985-05-05', '', '', '']);
var SIG = 'data:image/png;base64,' + 'iVBORw0' + 'KGgo'.repeat(40);

console.log('● 서명');
var t = R("verifyVolunteer('김봉사','19900102')").token;
var r = R('submitVolunteerJournal')({ token: t, 봉사내용: '배식', 활동일자: '2026-10-15' });
ok(!r.success && /서명/.test(r.message), '서명이 없으면 제출 불가: ' + r.message);
r = R('submitVolunteerJournal')({ token: t, 봉사내용: '배식', 서명: 'data:text/html;base64,AAAA' });
ok(!r.success && /서명/.test(r.message), 'PNG 가 아닌 값은 거부');
r = R('submitVolunteerJournal')({ token: t, 봉사내용: '배식', 서명: 'data:image/png;base64,' + 'A'.repeat(46000) });
ok(!r.success && /너무 큽니다/.test(r.message), '45,000자 초과 서명은 거부');
g.__a = { token: t, 봉사내용: '점심 배식 보조', 봉사소감: '다음엔?', 활동일자: '2026-10-15', 활동시간: '10:00~13:00', 활동부서: '프로그램팀', 서명: SIG };
r = R('submitVolunteerJournal(__a)');
ok(r.success, '서명하면 제출됨');
var row = R('_rows_(_vjSheet_())')[0];
eq(row['서명'], SIG, '서명이 일지에 저장됨'); ok(/2026-10-15/.test(row['서명일시']), '서명 일시 기록');
eq(row['지원직원'], '이팀장', '담당(지원) 직원 기록');

console.log('● 슬랙 알림');
eq(row['슬랙알림'], '', '슬랙이 꺼져 있으면 알림만 건너뜀(제출은 성공)');
eq(fetches.length, 0, '봇을 호출하지 않음');
// 꺼짐: 봇 주소·비밀값이 다 있어도 SLACK_APPROVAL_ON 이 Y 가 아니면 호출 0건, doPost 거부, 재전송·점검도 봇을 안 부름
emu.setProp('SUNRISING_BOT_URL', 'https://bot.example/external/volunteer-journal');
emu.setProp('SUNRISING_BOT_SECRET', 'sec123');
g.__a = { token: t, 봉사내용: '꺼짐 시험', 활동일자: '2026-10-14', 서명: SIG };
ok(R('submitVolunteerJournal(__a)').success, '슬랙 꺼짐에서도 제출 성공');
eq(fetches.length, 0, 'SLACK_APPROVAL_ON 없으면 UrlFetch 0건');
emu.setProp('SLACK_APPROVAL_ON', 'y'); eq(R('_slackOn_()'), false, "SLACK_APPROVAL_ON 은 정확히 'Y' 여야 함(소문자 y 는 꺼짐)");
var offDp = JSON.parse(R('doPost')({ postData: { contents: JSON.stringify({ secret: 'sec123', action: 'slackFeedback', 일지ID: 'x', 피드백: 'x' }) } }).getContent());
eq(offDp.ok, false, '꺼짐: 시크릿이 맞아도 doPost 거부'); ok(/꺼져/.test(offDp.message), '꺼짐 안내 문구');
eq(R('doPost')({ postData: { contents: '{깨진' } }).getContent().indexOf('꺼져') > 0, true, '꺼짐: 본문을 읽기 전에 거부');
eq(R('_resendNotice_')().대상, 0, '꺼짐: 다시 보내기는 아무것도 안 함');
ok(/꺼짐/.test(R('_slackCheck_')().슬랙), '꺼짐: 점검이 꺼짐으로 표시'); eq(fetches.length, 0, '꺼짐: 점검도 봇을 안 부름');
emu.setProp('SLACK_APPROVAL_ON', 'Y');
emu.setProp('SERVICE_RECORD_URL', 'https://script.google.com/a/macros/example.org/s/ABC/exec');
t = R("verifyVolunteer('김봉사','19900102')").token;
g.__a = { token: t, 봉사내용: '청소', 활동일자: '2026-10-16', 서명: SIG };
r = R('submitVolunteerJournal(__a)'); ok(r.success, '두 번째 일지 제출');
eq(fetches.length, 1, '봇을 한 번 호출');
var f = fetches[0], body = JSON.parse(f.opt.payload);
eq(f.url, 'https://bot.example/external/volunteer-journal', '봇 주소');
eq(f.opt.headers['X-Journal-Secret'], 'sec123', '시크릿 헤더');
ok(body.일지ID && body.봉사자명 === '김봉사' && body.담당직원ID === 'E03' && body.봉사내용 === '청소', '봇에 일지 정보·담당 직원ID 전달');
ok(body.callbackUrl === 'https://script.google.com/macros/s/emu/exec' || /script/.test(body.callbackUrl || 'script'), '(콜백 주소는 이 웹앱 주소) ' + body.callbackUrl);
ok(JSON.stringify(body).indexOf('data:image') < 0, '서명 그림은 슬랙으로 보내지 않음');
var row2 = R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '청소'; })[0];
eq(row2['슬랙알림'], '담당 직원에게 발송', '발송 결과 기록');
g.__botBody = { ok: true, notified: 'fallback' };
t = R("verifyVolunteer('이봉사','19850505')").token;
g.__a = { token: t, 봉사내용: '정리', 서명: SIG };
R('submitVolunteerJournal(__a)');
eq(R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '정리'; })[0]['슬랙알림'], '관리자에게 발송(담당 직원 슬랙 계정 없음)', '담당자 없으면 관리자에게 갔다고 기록');
g.__botCode = 500; g.__botBody = { ok: false, message: 'boom' };
t = R("verifyVolunteer('김봉사','19900102')").token;
g.__a = { token: t, 봉사내용: '실패 시험', 서명: SIG };
r = R('submitVolunteerJournal(__a)'); ok(r.success, '봇이 실패해도 일지 제출은 성공 ' + JSON.stringify(r));
ok(/실패/.test(R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '실패 시험'; })[0]['슬랙알림']), '실패 내용 기록');
g.__botCode = 200; g.__botBody = null;

console.log('● 관리자에게 갔던 알림 다시 보내기');
var rs0 = fetches.length;
g.__botBody = { ok: true, notified: 'dm' };
var rs = R('_resendNotice_')();
ok(rs.대상 >= 1 && fetches.length === rs0 + rs.대상, '관리자에게 갔던 일지만 봇을 다시 부름(' + rs.대상 + '건)');
var resent = R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '정리'; })[0];
ok(/^\(다시 보냄 .*\) 담당 직원에게 발송$/.test(resent['슬랙알림']), '결과가 슬랙알림 칸에 "(다시 보냄 …)"으로 남음: ' + resent['슬랙알림']);
var rsBody = JSON.parse(fetches[fetches.length - 1].opt.payload); ok(rsBody.봉사내용 === '정리' && rsBody.일지ID === resent['일지ID'] && JSON.stringify(rsBody).indexOf('data:image') < 0, '일지 내용을 다시 싣고 서명 그림은 보내지 않음');
var rs2 = fetches.length; R('_resendNotice_')(); eq(fetches.length, rs2, '이미 담당 직원에게 간 일지는 다시 보내지 않음');
R('_resendNotice_')(resent['일지ID']); eq(fetches.length, rs2 + 1, '일지ID 를 지정하면 그 일지는 다시 보냄');
g.__botBody = null;

console.log('● 슬랙에서 입력한 피드백(doPost)');
var id1 = R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '점심 배식 보조'; })[0]['일지ID'];
function post(o) { return JSON.parse(R('doPost')({ postData: { contents: JSON.stringify(o) } }).getContent()); }
eq(post({ secret: 'wrong', action: 'slackFeedback', 일지ID: id1, 피드백: 'x' }).ok, false, '시크릿이 틀리면 거부');
ok(/인증/.test(post({ secret: 'wrong', action: 'slackFeedback' }).message), '인증 실패 문구');
eq(post({ secret: 'sec123', action: 'slackFeedback', 일지ID: 'VJ-없음', 피드백: 'x' }).message, '일지를 찾을 수 없습니다.', '없는 일지');
eq(post({ secret: 'sec123', action: 'slackFeedback', 일지ID: id1, 피드백: ' ' }).ok, false, '빈 피드백 거부');
emu.clearMail();
var out = post({ secret: 'sec123', action: 'slackFeedback', 일지ID: id1, 피드백: '수고 많으셨어요. 다음 주에 안내드릴게요.', 작성자명: '이팀장' });
ok(out.ok && out.mail.status === 'sent', '피드백 저장 + 메일 발송: ' + JSON.stringify(out));
eq(emu.mails.length, 1, '메일 1통'); eq(emu.mails[0].to, 'kim@x.com', '봉사자 이메일로');
ok(/시험복지관 자원봉사 일지/.test(emu.mails[0].body) && /^\[시험복지관\]/.test(emu.mails[0].subject) && /시험복지관/.test(emu.mails[0].name), '메일에 기관명이 들어감');
ok(/수고 많으셨어요/.test(emu.mails[0].body) && /이팀장/.test(emu.mails[0].body) && /점심 배식 보조/.test(emu.mails[0].body), '메일 본문(봉사 내용·피드백·작성자)');
var saved = R('_rows_(_vjSheet_())').filter(function (x) { return x['일지ID'] === id1; })[0];
eq(saved['담당직원코멘트'], '수고 많으셨어요. 다음 주에 안내드릴게요.', '피드백이 일지에 저장됨');
ok(/이팀장/.test(saved['코멘트작성자']) && /슬랙/.test(saved['코멘트작성자']), '작성자 표시(슬랙)');
ok(/2026-10-15/.test(saved['피드백메일발송일시']), '메일 발송 시각 기록');
var again = post({ secret: 'sec123', action: 'slackFeedback', 일지ID: id1, 피드백: '수고 많으셨어요. 다음 주에 안내드릴게요.', 작성자명: '이팀장' });
eq(again.mail.status, 'unchanged', '같은 내용 재저장은 메일 안 보냄');
var id2 = R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '정리'; })[0]['일지ID'];
eq(post({ secret: 'sec123', action: 'slackFeedback', 일지ID: id2, 피드백: '확인했습니다' }).mail.status, 'no-email', '메일 주소 없는 봉사자는 저장만');
eq(post({ secret: 'sec123', action: '다른것' }).message, '알 수 없는 요청', '모르는 요청');
// 직원(프로그램 담당자) 서명 — 서비스기록이 등록한 '직원서명' 탭의 서명을 직원ID 로 찾아 함께 저장
var sigSheet = R("_ss_().insertSheet('직원서명')");
sigSheet.appendRow(['직원ID', '서명', '등록일시']);
sigSheet.appendRow(['E03', 'data:image/png;base64,' + 'STAFFSIG'.repeat(10), '2026-10-01 09:00:00']);
var id3 = R('_rows_(_vjSheet_())').filter(function (x) { return x['봉사내용'] === '청소'; })[0]['일지ID'];
out = post({ secret: 'sec123', action: 'slackFeedback', 일지ID: id3, 피드백: '청소 고마워요', 작성자명: '이팀장', 작성자ID: 'E03' });
eq(out.직원서명, '있음', '등록된 직원 서명을 찾음');
var saved3 = R('_rows_(_vjSheet_())').filter(function (x) { return x['일지ID'] === id3; })[0];
ok(/STAFFSIG/.test(saved3['직원서명']) && saved3['직원서명자'] === '이팀장' && /2026-10-15/.test(saved3['직원서명일시']), '직원 서명·서명자·일시가 일지에 저장됨');
out = post({ secret: 'sec123', action: 'slackFeedback', 일지ID: id3, 피드백: '청소 고마워요(수정)', 작성자명: '서팀원', 작성자ID: 'E09' });
eq(out.직원서명, '없음', '등록된 서명이 없으면 서명 없음으로 알림');
emu.setProp('SUNRISING_BOT_SECRET', '');
eq(post({ secret: '', action: 'slackFeedback', 일지ID: id1, 피드백: 'x' }).ok, false, '시크릿이 설정되지 않으면 전부 거부');
emu.setProp('SUNRISING_BOT_SECRET', 'sec123');

console.log('● 보안: 수식 방지·날짜 형식');
g.__a = { token: t, 봉사내용: '=IMPORTRANGE("x","y")', 봉사소감: '보통 글', 활동일자: '2026-10-20', 서명: SIG };
ok(R('submitVolunteerJournal(__a)').success, '수식 모양 글도 제출은 됨');
var rr = R('_rows_(_vjSheet_())').filter(function (x) { return x['활동일자'] === '2026-10-20' || String(x['활동일자']).indexOf('2026-10-20') === 0; })[0];
ok(rr && !/^=/.test(rr['봉사내용']) && rr['봉사내용'].slice(1) === '=IMPORTRANGE("x","y")', '= 로 시작하는 글은 앞에 보이지 않는 글자가 붙음');
eq(rr['봉사소감'], '보통 글', '보통 글은 그대로');
g.__a = { token: t, 봉사내용: '청소', 활동일자: '=1+1', 서명: SIG };
ok(/날짜/.test(R('submitVolunteerJournal(__a)').message), 'yyyy-MM-dd 가 아닌 날짜는 거부');

console.log('● 글자 수 상한·생년월일 빈 사람·전체 제한');
var big = function (n) { return new Array(n + 1).join('가'); };
var before = R('_rows_(_vjSheet_())').length;
g.__a = Object.assign({ token: t, 봉사내용: '배식', 활동일자: '2026-10-25', 서명: SIG }, { 봉사내용: big(2001) });
r = R('submitVolunteerJournal(__a)');
ok(!r.success && r.message === '봉사내용은 2,000자까지 쓸 수 있어요.', '2,001자는 거부: ' + r.message);
g.__a = Object.assign({ token: t, 봉사내용: '배식', 활동일자: '2026-10-25', 서명: SIG }, { 활동부서: big(51) });
r = R('submitVolunteerJournal(__a)');
ok(!r.success && r.message === '활동부서는 50자까지 쓸 수 있어요.', '짧은 칸 51자는 거부: ' + r.message);
eq(R('_rows_(_vjSheet_())').length, before, '상한 넘으면 저장 안 됨');
g.__a = { token: t, 봉사내용: big(2000), 활동일자: '2026-10-25', 서명: SIG };
ok(R('submitVolunteerJournal(__a)').success, '2,000자는 통과');
vol.appendRow(['V0099', '빈생일', '', '2026-10-01 09:00:00', '관리자', 'Y', '', '', '', '']);
r = R("verifyVolunteer('빈생일','19950505')");
ok(!r.success && !r.token && r.message === '담당 직원에게 생년월일 등록을 요청해 주세요.', '생년월일 빈 사람은 입장 거부: ' + r.message);
eq(String(R('_rows_(_volSheet_())').filter(function (x) { return x['이름'] === '빈생일'; })[0]['생년월일'] || ''), '', '빈 칸에 입력값이 저장되지 않음');
for (var i = 0; i < 70; i++) r = R("verifyVolunteer('아무개" + i + "','19900101')");
ok(!/시도가 너무/.test(r.message), '전체 시도 제한이 없어짐: ' + r.message);
eq(R("typeof _volTryGuard_"), 'undefined', '전체 제한 함수 삭제됨');

console.log('● 하루 20번 제한');
emu.clearCache();
for (var j = 0; j < 20; j++) { r = R("verifyVolunteer('김봉사','19000101')"); ok(!r.success, '틀린 생년월일 거부 ' + j); emu.clearCache(); }  // 10분 5번 제한은 매번 풀어 하루 제한만 시험
r = R("verifyVolunteer('김봉사','19900102')");
ok(!r.success && /잠시 잠겼/.test(r.message), '20번 틀린 이름은 맞는 생년월일도 잠김: ' + r.message);
ok(R("verifyVolunteer('이봉사','19850505')").success, '다른 이름은 영향 없음(한 사람이 모두를 막지 못함)');
emu.setNow('2026-10-16 10:00:00');
ok(R("verifyVolunteer('김봉사','19900102')").success, '다음 날에는 다시 입장 가능');
eq(R("verifyVolunteer.toString().indexOf('waitLock')"), -1, 'verifyVolunteer 에 waitLock 없음');

console.log('● 기관명·화면 템플릿·로그');
var ev = R('doGet')(); eq(ev.tpl.orgName, '시험복지관', 'doGet 이 기관명을 화면에 넣음'); eq(ev.title, '시험복지관 자원봉사자 일지', '앱 제목');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
ok(!/hs-logo|base64,iVBOR/.test(html), '화면에 로고 그림 없음');
var rendered = html.replace(/<\?=([\s\S]*?)\?>/g, function (m, ex) { return String(new Function('orgName', 'return ' + ex)('시험복지관')); });
ok(/<title>시험복지관 자원봉사자 일지<\/title>/.test(rendered) && /name="org" content="시험복지관"/.test(rendered), '<title>·meta 에 기관명');
eq(R('CONFIG.APP_TITLE'), '시험복지관 자원봉사자 일지', 'APP_TITLE');
var logs = []; g.Logger = { log: function (x) { logs.push(String(x)); } };
g.Session = { getActiveUser: function () { return { getEmail: function () { return 'o@x'; } }; }, getEffectiveUser: function () { return { getEmail: function () { return 'o@x'; } }; } };
emu.setProp('SUNRISING_BOT_URL', 'https://bot.example/external/volunteer-journal'); g.__botBody = { ok: true, notified: 'dm' };
R('설정_초기화')(); R('설정_점검')(); R('슬랙연결_점검')(); R('점검_생년월일빈사람')();
R('설정_일지알림다시보내기')(R('_rows_(_vjSheet_())')[0]['일지ID']);
var all = logs.join('\n'); ok(all.length > 50, '로그가 남음(' + logs.length + '건)');
ok(!/김봉사|이봉사|빈생일|아무개/.test(all), '로그에 봉사자 이름이 없음'); ok(/VJ-/.test(all), '로그에 일지ID 는 있음');

console.log('\n통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
