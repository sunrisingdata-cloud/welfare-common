// ============================================================================
// 패드 서버 — rpc 허용목록 + 등록·대기 요청 확인·서명·거부
//   access:ANYONE 이라 브라우저 콘솔에서 google.script.run 으로 전역 함수를 직접 부를 수 있다 → 밖에 노출되는 이름은 여기 허용목록에만.
// ============================================================================
var _RPC_ALLOW_LIST_ = ['padPair', 'padPoll', 'padSubmit', 'padDecline'];
function rpc(fn, args) {
  var name = String(fn || '');
  if (!name || name.charAt(0) === '_' || _RPC_ALLOW_LIST_.indexOf(name) < 0) throw new Error('허용되지 않은 요청입니다: ' + name);
  var f = globalThis[name];
  if (typeof f !== 'function') throw new Error('알 수 없는 요청입니다: ' + name);
  return f.apply(null, args || []);
}

var _SIG_MAX_ = 45000;          // 서명 이미지 글자 수 한도(서비스기록 96_sign.js 와 같게)
function _validSigUrl_(s) { return typeof s === 'string' && s.length > 40 && s.length <= _SIG_MAX_ && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(s); }

// 시도 횟수 제한 — 스크립트 캐시에 (키별) 횟수를 센다.
function _throttle_(key, max, sec) {
  var c = CacheService.getScriptCache(), n = Number(c.get(key) || 0) + 1;
  c.put(key, String(n), sec);
  if (n > max) throw new Error('시도가 너무 많습니다. 잠시 뒤 다시 해 주세요.');
}

// 토큰 → 패드 행 { _row, 패드ID, 이름 } (없거나 꺼졌으면 null). 60초 동안 기억한다(패드를 끄면 최대 1분 안에 막힘).
function _padByToken_(token) {
  token = String(token || '');
  if (token.length < 30 || token.length > 100) return null;
  var fp = _sha_(token), cache = CacheService.getScriptCache(), hit = cache.get('pad:' + fp);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var sh = _padSheet_(); if (sh.getLastRow() < 2) return null;
  var hm = _headerMap_(sh), vals = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][hm['토큰지문']]) === fp && String(vals[i][hm['활성']]).toUpperCase() !== 'N') {
      var pad = { _row: i + 2, 패드ID: String(vals[i][hm['패드ID']]), 이름: String(vals[i][hm['이름']]) };
      cache.put('pad:' + fp, JSON.stringify(pad), 60);
      return pad;
    }
  }
  return null;
}
function _touchPad_(pad) {          // 최종접속 — 4초마다 쓰면 느려서 45초에 한 번만
  var c = CacheService.getScriptCache();
  if (c.get('seen:' + pad.패드ID)) return;
  c.put('seen:' + pad.패드ID, '1', 45);
  try { var sh = _padSheet_(), hm = _headerMap_(sh); sh.getRange(pad._row, hm['최종접속'] + 1).setValue(_nowStr_()); } catch (e) {}
}

// 등록 — 서비스기록(관리자)이 발급한 6자리 코드를 한 번 입력하면 패드 전용 열쇠를 돌려준다. 코드는 15분·1회용.
function padPair(code) {
  code = String(code == null ? '' : code).replace(/\D/g, '');          // 입력한 그대로 6자리여야 한다(짧은 입력을 0으로 채우지 않음)
  if (code.length !== 6) throw new Error('6자리 숫자를 입력해 주세요.');
  _throttle_('pair:all', 30, 600);
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _padSheet_(); if (sh.getLastRow() < 2) throw new Error('등록 코드가 맞지 않거나 만료되었습니다.');
    var hm = _headerMap_(sh), vals = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues(), now = Date.now();
    for (var i = 0; i < vals.length; i++) {
      var v = vals[i];
      if (_code6_(v[hm['등록코드']]) === code && Number(v[hm['코드만료']]) > now && String(v[hm['활성']]).toUpperCase() !== 'N') {
        var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16), row = i + 2;
        sh.getRange(row, hm['토큰지문'] + 1).setValue(_sha_(token));
        sh.getRange(row, hm['등록코드'] + 1).setValue('');
        sh.getRange(row, hm['코드만료'] + 1).setValue('');
        sh.getRange(row, hm['최종접속'] + 1).setValue(_nowStr_());
        return { success: true, token: token, 이름: String(v[hm['이름']]), 패드ID: String(v[hm['패드ID']]) };
      }
    }
    throw new Error('등록 코드가 맞지 않거나 만료되었어요. 직원에게 새 번호를 받아 주세요.');
  } finally { lock.releaseLock(); }
}

// 대기 요청 확인 — 패드가 4~8초마다 부른다. 내가 지금 보고 있는 요청(currentReqId)이 취소·만료됐는지도 알려 준다.
function padPoll(token, currentReqId) {
  var pad = _padByToken_(token); if (!pad) return { revoked: true };
  _touchPad_(pad);
  var sh = _reqSheet_(), n = sh.getLastRow(), cur = String(currentReqId || '');
  if (n < 2) return { ok: true, 이름: pad.이름, request: null, cancelled: !!cur };
  var hm = _headerMap_(sh), W = Math.max(hm['만료일시'], hm['상태'], hm['패드ID'], hm['요청ID']) + 1;
  var vals = sh.getRange(2, 1, n - 1, W).getValues(), now = Date.now(), hit = -1, curOk = false;
  for (var i = vals.length - 1; i >= 0; i--) {
    var v = vals[i];
    if (String(v[hm['패드ID']]) !== pad.패드ID) continue;
    var live = String(v[hm['상태']]) === '대기' && Number(v[hm['만료일시']]) > now;
    if (cur && String(v[hm['요청ID']]) === cur) curOk = live;
    if (live && hit < 0) hit = i;
  }
  if (cur && !curOk) return { ok: true, 이름: pad.이름, request: null, cancelled: true };          // 보고 있던 요청이 취소·만료·이미 처리됨
  if (hit < 0) return { ok: true, 이름: pad.이름, request: null };
  var id = String(vals[hit][hm['요청ID']]);
  if (cur && cur === id) return { ok: true, 이름: pad.이름, same: true };
  var row = hit + 2, content = '';
  try { content = String(sh.getRange(row, hm['내용JSON'] + 1).getValue() || ''); } catch (e) {}
  return { ok: true, 이름: pad.이름, request: { 요청ID: id, 제목: String(vals[hit][hm['문서제목']] || ''), 회원명: String(vals[hit][hm['회원명']] || ''), 요청직원명: String(vals[hit][hm['요청직원명']] || ''), 내용: content, 만료: Number(vals[hit][hm['만료일시']]) } };
}

function _finish_(token, reqId, status, extra) {
  var pad = _padByToken_(token); if (!pad) throw new Error('이 패드는 등록이 해제되었어요. 직원에게 문의해 주세요.');
  _throttle_('act:' + pad.패드ID, 40, 600);
  reqId = String(reqId || '');
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var sh = _reqSheet_(), n = sh.getLastRow(); if (n < 2) throw new Error('서명 요청을 찾을 수 없습니다.');
    var hm = _headerMap_(sh), ids = sh.getRange(2, hm['요청ID'] + 1, n - 1, 1).getValues(), row = -1;
    for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === reqId) { row = i + 2; break; }
    if (row < 0) throw new Error('서명 요청을 찾을 수 없습니다.');
    var cur = sh.getRange(row, 1, 1, hm['만료일시'] + 1).getValues()[0];
    if (String(cur[hm['패드ID']]) !== pad.패드ID) throw new Error('이 패드로 온 요청이 아닙니다.');
    if (String(cur[hm['상태']]) !== '대기') throw new Error('이미 처리되었거나 취소된 요청입니다.');
    if (Number(cur[hm['만료일시']]) <= Date.now()) throw new Error('요청 시간이 지났어요. 직원에게 다시 요청해 달라고 말해 주세요.');
    if (status === '서명완료') {
      if (!_validSigUrl_(extra.서명)) throw new Error('서명 이미지가 올바르지 않거나 너무 큽니다. 지우고 다시 서명해 주세요.');
      sh.getRange(row, hm['서명'] + 1).setValue(extra.서명);
      sh.getRange(row, hm['서명일시'] + 1).setValue(_nowStr_());
    } else if (extra.메모) sh.getRange(row, hm['처리메모'] + 1).setValue(String(extra.메모).slice(0, 200));
    sh.getRange(row, hm['상태'] + 1).setValue(status);
    return { success: true };
  } finally { lock.releaseLock(); }
}
function padSubmit(token, reqId, 서명) { return _finish_(token, reqId, '서명완료', { 서명: 서명 }); }
function padDecline(token, reqId, memo) { return _finish_(token, reqId, '거부', { 메모: memo || '회원이 서명하지 않음' }); }
