// =========================================================================
// 기관 규칙(공용판 묶음 7, 2026-12-01) — 태화 코드에 박혀 있던 날짜·기준을 기관마다 정하는 값으로 옮겼다.
//   시트 `기관설정`(03_profile.js 와 같은 '항목 | 값' 시트)에 함께 저장한다. 화면: 설정 › 기초 설정 › 기관 규칙(마스터 관리자만 저장).
//   **빈 값 = 그 기능을 쓰지 않음** — 새 기관이 아무것도 정하지 않아도 안전하게 돌아가는 쪽으로 정했다.
//   태화에서 쓰던 값(참고): 회계연도휴가입사일 2017-07-01 · 개관기념일 04-05 · 개관기념일사용기한 06-30 ·
//                          출근부급여조건시작월 2027-01 · 대체휴무시작월 2027-01 · 12월시간외직접입력시작연도 2026 · 회원기기번호최대 999
// =========================================================================

var INST_RULES = [
  { key: '회계연도휴가입사일', kind: 'date' },          // 이 날짜 전 입사자는 휴가를 회계연도(1/1)로 부여·리셋. 비면 전원 입사일 기준
  { key: '개관기념일', kind: 'md' },                    // 해마다 이 날(평일일 때) 전 직원에게 개관기념일 휴가 1일. 비면 자동 부여 안 함
  { key: '개관기념일사용기한', kind: 'md' },            // 개관기념일 휴가를 쓸 수 있는 마지막 날. 비면 12-31
  { key: '출근부급여조건시작월', kind: 'ym' },          // 이 달 출근부부터 결재 완료가 다음 달 급여 확정의 조건. 비면 조건 없음
  { key: '대체휴무시작월', kind: 'ym' },                // 이 근무월부터 월 한도를 넘는 시간외를 대체휴무로. 비면 전부 수당
  { key: '12월시간외직접입력시작연도', kind: 'y' },     // 이 연도부터 12월 급여의 12월 시간외를 급여대장에서 직접 입력. 비면 근태로 자동 계산
  { key: '회원기기번호최대', kind: 'n' }                // 근태 CSV 기기 번호 1~이 값 = 회원(회원근태기록에 저장). 비면 회원 줄 없음(명부에 없는 번호는 모두 '직원 매칭 실패')
];
var INST_RULES_CACHE_KEY = 'org:rules:v1';
var INST_RULE_OFF_YM = '9999-12';          // '쓰지 않음'을 뜻하는 월(어떤 실제 달보다 뒤)

function _instRuleOk_(kind, v) {
  if (v === '') return true;
  var m;
  if (kind === 'date') { m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return false; var d = new Date(+m[1], +m[2] - 1, +m[3]); return +m[1] >= 1900 && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]; }
  if (kind === 'md') { m = /^(\d{2})-(\d{2})$/.exec(v); if (!m) return false; var d2 = new Date(2001, +m[1] - 1, +m[2]); return d2.getMonth() === +m[1] - 1 && d2.getDate() === +m[2]; }          // 2001년(평년) — 2/29 는 받지 않는다
  if (kind === 'ym') { m = /^(\d{4})-(\d{2})$/.exec(v); return !!m && +m[1] >= 2000 && +m[1] <= 2100 && +m[2] >= 1 && +m[2] <= 12; }
  if (kind === 'y') { return /^\d{4}$/.test(v) && +v >= 2000 && +v <= 2100; }
  if (kind === 'n') { return /^\d{1,6}$/.test(v) && +v >= 1; }
  return false;
}

var _INST_RULES_MEMO_ = null;          // 한 번 실행하는 동안 기억(시트를 여러 번 읽지 않게)
function _instRules_() {
  if (_INST_RULES_MEMO_) return _INST_RULES_MEMO_;
  var cache = null; try { cache = CacheService.getScriptCache(); } catch (e) {}
  var hit = null; try { hit = cache && cache.get(_ck_(INST_RULES_CACHE_KEY)); } catch (e) {}
  if (hit) { try { return (_INST_RULES_MEMO_ = JSON.parse(hit)); } catch (e) {} }
  var kv = _profileRead_();          // 읽기에 실패하면 그대로 오류 — '모두 끔'으로 잘못 돌아가는 것보다 낫다(캐시에도 넣지 않는다)
  var out = {}, badKeys = [];
  INST_RULES.forEach(function (r) {
    var v = _instRuleNorm_(r.kind, String(kv[r.key] == null ? '' : kv[r.key]).trim());
    if (_instRuleOk_(r.kind, v)) out[r.key] = v; else { out[r.key] = ''; badKeys.push(r.key); }          // 모양이 틀린 값은 쓰지 않고 화면에 경고(_bad)
  });
  out._bad = badKeys;
  try { if (cache) cache.put(_ck_(INST_RULES_CACHE_KEY), JSON.stringify(out), 300); } catch (e) {}
  return (_INST_RULES_MEMO_ = out);
}
function _instRule_(k) { return _instRules_()[k] || ''; }
// 사람이 시트에 2017-07-01·04-05 를 직접 치면 시트가 날짜로 바꿔 'Sat Jul 01 2017 …' 같은 글자가 된다 — 모양(kind)에 맞춰 되돌린다.
function _instRuleNorm_(kind, v) {
  if (!v || _instRuleOk_(kind, v) || kind === 'y') return v;
  var d = new Date(v); if (isNaN(d.getTime())) return v;
  return Utilities.formatDate(d, 'Asia/Seoul', kind === 'date' ? 'yyyy-MM-dd' : kind === 'md' ? 'MM-dd' : 'yyyy-MM');
}
function _instRulesForget_() { _INST_RULES_MEMO_ = null; try { CacheService.getScriptCache().remove(_ck_(INST_RULES_CACHE_KEY)); } catch (e) {} }

// ── 쓰는 곳에서 부르는 값 ──
function _leaveCutoff_() { return _instRule_('회계연도휴가입사일') || '1900-01-01'; }          // 이 날짜 '전' 입사 = 회계연도 기준(비면 해당자 없음)
function _foundationDay_() { return _instRule_('개관기념일'); }                                  // 'MM-DD' | ''
function _foundationEnd_() { return _instRule_('개관기념일사용기한') || '12-31'; }               // 'MM-DD'
function _acRequireFrom_() { return _instRule_('출근부급여조건시작월') || INST_RULE_OFF_YM; }     // 'YYYY-MM'
function _ocFrom_() { return _instRule_('대체휴무시작월') || INST_RULE_OFF_YM; }                 // 'YYYY-MM'
function _memberDevMax_() { var n = _instRule_('회원기기번호최대'); return n ? +n : 0; }          // 0 = 회원 줄 없음
function _oiFromYear_() { var y = _instRule_('12월시간외직접입력시작연도'); return y ? +y : 9999; }

// 시트 `기관설정` 의 항목 몇 개만 고친다(다른 줄 — 기관 이름·로고 — 은 그대로). 글자로 저장.
function _profileSetKeys_(upd) {
  var sh = _ensureSheet_(PROFILE_SHEET, PROFILE_HEADERS);
  var last = sh.getLastRow(), vals = last > 1 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
  Object.keys(upd).forEach(function (k) {
    var row = 0;
    for (var i = 0; i < vals.length; i++) if (String(vals[i][0]).trim() === k) { row = i + 2; break; }
    if (!row) { sh.appendRow([k, '']); row = sh.getLastRow(); vals.push([k, '']); }
    sh.getRange(row, 2).setNumberFormat('@').setValue(upd[k]);
  });
}

// 규칙끼리 맞지 않으면 안내 문구('' = 괜찮음). 대체휴무는 출근부 결재가 끝난 달에만 부여되므로 출근부 조건이 먼저 켜져 있어야 하고,
//   12월 근무분은 급여대장의 12월 직접 입력이 수당 기준이므로 그것도 켜져 있어야 한다(아니면 수당은 줄고 휴가는 안 생기거나, 1월에 다시 나눌 때 어긋난다).
function _instRulesConflict_(f) {
  if (f['개관기념일사용기한'] && !f['개관기념일']) return '개관기념일 날짜 없이 사용 기한만 둘 수 없습니다.';
  if (f['개관기념일'] && f['개관기념일사용기한'] && f['개관기념일사용기한'] < f['개관기념일']) return '개관기념일 사용 기한이 기념일보다 앞섭니다.';
  if (f['대체휴무시작월']) {
    if (!f['출근부급여조건시작월'] || f['출근부급여조건시작월'] > f['대체휴무시작월']) return '대체휴무를 쓰려면 ‘출근부 결재를 급여 확정 조건으로’를 대체휴무 시작 월과 같거나 더 이른 달로 먼저 정해야 합니다(대체휴무는 출근부 결재가 끝난 달에만 부여됩니다).';
    if (!f['12월시간외직접입력시작연도'] || +f['12월시간외직접입력시작연도'] > +f['대체휴무시작월'].slice(0, 4)) return '대체휴무를 쓰려면 ‘12월 시간외 직접 입력’ 시작 연도를 대체휴무 시작 연도와 같거나 더 이른 해로 정해야 합니다(12월 근무분은 그 입력이 수당 기준입니다).';
  }
  return '';
}

// 저장(마스터 관리자만). r = { 항목: 값 } — 빈 값은 '쓰지 않음'.
function saveOrgRules(r) {
  requireMaster_();
  r = r || {};
  var upd = {}, bad = [];
  INST_RULES.forEach(function (x) {
    if (!(x.key in r)) return;
    var v = String(r[x.key] == null ? '' : r[x.key]).trim();
    if (!_instRuleOk_(x.kind, v)) bad.push(x.key); else upd[x.key] = v;
  });
  if (bad.length) return { success: false, message: '모양이 맞지 않는 값이 있습니다: ' + bad.join(', ') };
  var cur = _instRules_(), fin = {};
  INST_RULES.forEach(function (x) { fin[x.key] = (x.key in upd) ? upd[x.key] : (cur[x.key] || ''); });          // 저장 뒤 최종 값으로 서로 맞는지 본다
  var why = _instRulesConflict_(fin);
  if (why) return { success: false, message: why };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { success: false, message: '다른 저장이 진행 중입니다. 잠시 뒤 다시 해 주세요.' };
  try {
    var who = ''; try { who = _whoEmail_() || ''; } catch (e) {}
    upd['규칙수정일시'] = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); upd['규칙수정자'] = who;
    _profileSetKeys_(upd);
    SpreadsheetApp.flush();
    _instRulesForget_();
    try { CacheService.getScriptCache().remove(_ck_(PROFILE_CACHE_KEY)); } catch (e) {}
    return { success: true, rules: _instRules_() };
  } finally { lock.releaseLock(); }
}
