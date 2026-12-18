// ============================================================================
// rpc 허용목록
//   로그인 없음(ICF 자기점검과 같은 설계 — 이름 검색 후 바로 진입, 코드 확인
//   단계 없음. 다른 사람 이름으로 대신 쓰는 것 자체를 막지는 못한다 — 간단함을
//   우선한 의도적 선택). 봉사자 등록은 이 앱에서 안 함(서비스기록 쪽으로 이전,
//   2026-09-23 — Session.getActiveUser() 로 직원 여부를 판정하던 방식이
//   access:ANYONE 환경에서 안정적으로 안 잡혀서 등록 화면 자체가 안 뜨는
//   문제가 났다. 자세한 경위는 02_volunteer.js 상단 주석 참고).
//   access:ANYONE 이라 구글 계정만 있으면 누구든 브라우저 콘솔에서
//   google.script.run 으로 전역 함수를 직접 부를 수 있다. rpc() 를 거치는
//   호출만 허용목록으로 막을 수 있으므로, 밖으로 노출되는 이름은 전부 여기 등록.
// ============================================================================

var _RPC_ALLOW_LIST_ = [
  'getWebAppUrl',
  'verifyVolunteer', 'submitVolunteerJournal', 'getMyVolunteerJournals',
];
var _RPC_ALLOW_ = null;
function _rpcAllowed_(name) {
  if (!_RPC_ALLOW_) { _RPC_ALLOW_ = {}; for (var i = 0; i < _RPC_ALLOW_LIST_.length; i++) _RPC_ALLOW_[_RPC_ALLOW_LIST_[i]] = true; }
  return _RPC_ALLOW_[name] === true;
}
function rpc(fn, args) {
  var name = String(fn || '');
  if (!name || name.charAt(0) === '_') throw new Error('허용되지 않은 요청입니다: ' + name);
  if (!_rpcAllowed_(name)) throw new Error('허용되지 않은 요청입니다: ' + name);
  var f = globalThis[name];
  if (typeof f !== 'function') throw new Error('알 수 없는 요청입니다: ' + name);
  return f.apply(null, args || []);
}

function getWebAppUrl() {
  try { return ScriptApp.getService().getUrl(); } catch (e) { return ''; }
}
