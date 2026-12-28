// ============================================================================
// 회원·서비스 현황 — 위젯 대시보드 (2026-11-12, 사용자 요청: 본사 앱처럼 직접 설정할 수 있게. 처음 만든 날 2026-10-30)
//   예전 고정 카드 11개를 **위젯**으로 바꿨다. 직원이 [화면 편집]에서 위젯을 추가·수정·복제·삭제·이동·크기 조절하고, 모양(표·막대·선·원·숫자 카드·명단·구역 제목)과
//   **가로·세로 기준**(성별·연령대·소그룹 참여 여부·출근 요일·재사정·취업·의료복지·건강 기록 …)을 같은 목록에서 직접 고른다(본사 앱과 같은 교차 집계 방식).
//   · 위젯 구성 = **공용 + 개인**(사용자 결정): 관리자(최고관리자)가 정한 '공용 화면'은 모든 직원에게 보이고(직원은 수정·삭제 못 함, [복제]해서 내 위젯으로 가져갈 수는 있음),
//     직원이 추가한 '내 위젯'은 본인에게만 보인다(공용 아래에 이어서). '현황위젯' 탭에 키 '공용' 한 줄 + 직원ID별 한 줄(JSON)로 저장한다. 공용을 저장한 적 없으면 기본 위젯 묶음이 공용이다.
//   · 작은 숫자 숨김은 하지 않는다(사용자 결정, 예전엔 1~4명 칸을 '5명 미만'으로 숨겼다). 이름이 나가는 건 '명단' 위젯뿐(회원 명단은 어차피 전 직원이 보는 정보).
//   · 계산: 원본(회원·소그룹 세션·참여기록, 그리고 위젯이 쓸 때만 취업기록·약물·증상·건강측정·재사정·월별기록·출근 기록)을 한 번만 읽어 모든 위젯이 같이 쓴다.
//     기본 조건(올해·전체)의 공용 위젯 결과는 매일 새벽 계산해 '현황캐시' 탭에 저장해 두고(서명이 같을 때만 사용), 직원이 조건을 바꾸거나 개인 위젯이 있으면 그 부분만 그 자리에서 계산한다.
//   · 정의(사용자 확인 유지): 소그룹 참여 = 조회기간의 결재완료(또는 완료) 소그룹 일지 참여기록에 이름이 있는 회원 / 취업 = 취업기록의 재직상태가 재직·휴직(지금 기준) /
//     재사정 = 조회기간에 결재완료 재사정이 있는 회원 / 월별기록 = 조회기간이 속한 해의 작성 대상월(2·3·4·5·6·8·9·10·11월) 중 지금까지 지난 달 가운데 결재완료 기록이 있는 달 수 /
//     출근 = 인사급여 '회원근태기록'(76_attend.js 와 같은 원본)에서 근태기기ID 가 회원에 연결된 날 — 출근 파일을 올리기 전에는 비어 있다.
// ============================================================================
var INSIGHT_AGES_ = ['10대 이하', '20대', '30대', '40대', '50대', '60대 이상'];
var INSIGHT_SEX_ = ['남', '여'];
var INSIGHT_SHEET_ = '현황캐시';
var INSIGHT_WSHEET_ = '현황위젯';
var INSIGHT_DOW_ = ['월', '화', '수', '목', '금', '토', '일'];
var INSIGHT_TENURE_ = ['1년 미만', '1~3년', '3~5년', '5~10년', '10년 이상'];
var INSIGHT_KINDS_ = ['정원회원', '정원외회원'];          // 이용구분 — 저장 값 '정원외' 는 화면용 '정원외회원'으로 보인다(그 밖의 값은 '기타')
var INSIGHT_MONTHLY_MONTHS_ = _listOverride_('기록월', [2, 3, 4, 5, 6, 8, 9, 10, 11]).map(Number);          // 월별기록을 쓰는 달(7월=중간평가·1월=재사정·12월=연말평가 자리는 그대로)
var INSIGHT_VER_ = 4;
var INSIGHT_SHARED_ = '공용';

// 위젯 모양 — cross = 표, xheat = 색칠한 표, xbar = 묶은 막대, xstack = 누적 막대, xhbar = 가로 막대, xline = 꺾은선, xdonut = 원, xcard = 숫자 카드, list = 명단 표, section = 구역 제목
var IN_CHARTS_ = ['list', 'section', 'cross', 'xheat', 'xbar', 'xstack', 'xhbar', 'xline', 'xdonut', 'xcard'];
var IN_CROSS_K_ = ['cross', 'xheat', 'xbar', 'xstack', 'xhbar', 'xline', 'xdonut', 'xcard'];
var IN_MULTI_K_ = ['cross', 'xheat', 'xbar', 'xhbar', 'xline'];          // 값을 여러 개 넣을 수 있는 모양
// 기준 후보. kind: member = 회원 속성 / period = 조회기간 활동으로 정해지는 회원 상태 / event = 소그룹 참여 기록(회원×일지) 기준 / att = 출근 기록(회원×날짜) 기준.
//   event·att 기준이 하나라도 있으면 그 기록 단위로 센다(둘을 함께 쓸 수는 없다). open = 값이 많아 많이 나온 15개 + '그 외', multi = 한 회원이 여러 칸에 들어갈 수 있음.
var IN_X_ = {
  '성별': { label: '성별', kind: 'member' }, '연령대': { label: '연령대', kind: 'member' }, '회원구분': { label: '이용 구분(정원회원·정원외회원)', kind: 'member' },
  '참여사업': { label: '참여 사업', kind: 'member', open: true, multi: true }, '소속팀': { label: '소속 팀', kind: 'member', open: true, multi: true },
  '이용기간': { label: '이용기간(이용시작일부터)', kind: 'member' }, '정원기간': { label: '정원 유지기간(정원등록일부터)', kind: 'member' },
  '담당자': { label: '담당자', kind: 'member', open: true }, '거주지': { label: '거주지(주소의 구·군)', kind: 'member', open: true },
  '학력': { label: '학력', kind: 'member', open: true }, '결혼상태': { label: '결혼상태', kind: 'member', open: true }, '의료보장': { label: '의료보장', kind: 'member', open: true },
  '참여여부': { label: '소그룹 참여 여부', kind: 'period' }, '참여횟수': { label: '소그룹 참여 횟수', kind: 'period' },
  '출근여부': { label: '출근 여부(조회기간)', kind: 'period' }, '출근횟수': { label: '출근 일수(조회기간)', kind: 'period' },
  '재사정여부': { label: '재사정 여부(조회기간)', kind: 'period' }, '월별기록': { label: '월별기록 작성 현황(조회기간이 속한 해)', kind: 'period' },
  '취업여부': { label: '취업 여부(재직·휴직, 지금 기준)', kind: 'member' }, '재직상태': { label: '재직 상태(취업기록)', kind: 'member' },
  '고용유형': { label: '고용 유형(재직 중, 취업기록)', kind: 'member', open: true }, '근무형태': { label: '근무 형태(재직 중, 취업기록)', kind: 'member', open: true },
  '신체질환': { label: '신체질환(진단명별)', kind: 'member', open: true, multi: true }, '정신질환': { label: '정신질환(진단명별)', kind: 'member', open: true, multi: true },
  '주치의': { label: '주치의', kind: 'member', open: true }, '병원': { label: '병원', kind: 'member', open: true },
  '복지카드': { label: '복지카드', kind: 'member', open: true }, '수급자격': { label: '수급자격', kind: 'member', open: true }, '장애등급': { label: '장애등급', kind: 'member', open: true },
  '약물복용': { label: '약물 복용 여부(현재)', kind: 'member' }, '복용약물': { label: '복용 중인 약물(약물명별)', kind: 'member', open: true, multi: true },
  '증상': { label: '증상(조회기간 관찰)', kind: 'period', open: true, multi: true },
  '고혈압위험군': { label: '고혈압 위험군(최근 건강측정)', kind: 'member' }, '고지혈증위험군': { label: '고지혈증 위험군(최근 건강측정)', kind: 'member' }, '당뇨병위험군': { label: '당뇨병 위험군(최근 건강측정)', kind: 'member' },
  '신장간질환위험군': { label: '신장·간질환 위험군(최근 건강측정)', kind: 'member' }, '심뇌혈관위험군': { label: '심뇌혈관 위험군(최근 건강측정)', kind: 'member' },
  '프로그램': { label: '프로그램', kind: 'event', open: true }, '프로그램대분류': { label: '프로그램 대분류', kind: 'event' }, '요일': { label: '소그룹 요일', kind: 'event' }, '월': { label: '소그룹 월', kind: 'event' },
  '출근요일': { label: '출근 요일', kind: 'att' }, '출근월': { label: '출근 월', kind: 'att' }
};
// 기록 고르기(원본, 2026-12-15 사용자: "컬럼이 여러개인데 그걸 다 담아내지 못하고 있어") — 위젯에 원본(시트 키)을 두면 그 기록의 칸 이름으로 나누고(칸:약물명, 날짜는 칸:날짜:연/월/연월) 값을 센다.
//   칸은 허용 목록만(메모·작성자·ID 같은 칸은 뺀다 — 콘솔로 보내도 _inDimDef_ 가 거부). t=글자(나누기) n=숫자(값·나누기) d=날짜(연·월로 나누기)
//   per = 조회기간 거르기: span(시작~끝이 기간과 겹침) · day(그 날짜가 기간 안) · none(기간 무관). latest = 회원마다 기간 안 최근 한 줄만
var IN_SRC_ = {
  '약물이력': { label: '약물이력', sheet: '약물이력', per: 'span', from: '시작일', to: '종료일', cols: function () { return [['약물명', 't'], ['성분명', 't'], ['약물역할', 't'], ['복용법', 't'], ['복용시기', 't'], ['변경유형', 't'], ['복용상태', 't'], ['기록구분', 't'], ['지금 복용 중', 't'], ['용량', 'n'], ['시작일', 'd'], ['종료일', 'd']]; } },
  '병력이력': { label: '병력이력 (입원력)', sheet: '병력이력', per: 'none', cols: function () { return [['연도', 'd'], ['입원병원', 't'], ['입원유형', 't'], ['입원기간', 't']]; } },
  '회원변동이력': { label: '회원변동이력 (입원·퇴원 등)', sheet: '회원변동이력', per: 'day', from: '날짜', cols: function () { return [['사건유형', 't'], ['날짜', 'd']]; } },
  '건강측정': { label: '건강측정', sheet: '건강측정', per: 'day', from: '측정일', latest: true, cols: function () {
    var skip = { 측정일시: 1, 표준범위JSON: 1, 인바디상세JSON: 1 };
    return [['측정경로', 't']].concat(_건강_수치키_().map(function (k) { return [k, 'n']; })).concat(건강_위험군_필드.map(function (k) { return [k, 't']; }))
      .concat(_HEALTH_INBODY_EXTRA_.filter(function (k) { return !skip[k]; }).map(function (k) { return [k, 'n']; })).concat([['측정일', 'd']]);
  } },
  '취업기록': { label: '취업기록', sheet: '취업기록', per: 'span', from: '입사일', to: '퇴사일', cols: function () { return [['취업장명', 't'], ['고용유형', 't'], ['직무명', 't'], ['근무형태', 't'], ['급여형태', 't'], ['사대보험', 't'], ['고용지원금', 't'], ['재직상태', 't'], ['주당근무일수', 'n'], ['주당근로시간', 'n'], ['급여액', 'n'], ['입사일', 'd'], ['퇴사일', 'd']]; } },
  '증상관찰': { label: '증상관찰', sheet: '증상관찰', per: 'day', from: '발생일자', cols: function () { return [['증상', 't'], ['증상변화내용', 't'], ['발생일자', 'd']]; } },
  '일과': { label: '일중심의 일과 (부서운영일지)', load: function () { return _inWodRows_(); }, per: 'day', from: '날짜', cols: function () { return [['업무', 't'], ['오전/오후', 't'], ['날짜', 'd']]; } },
  // 출근 파일이 아직 없어(2026-12-16 사용자) 일과 기록이 하루에 한 줄이라도 있으면 그날 나온 것으로 본다 — 회원×날짜 한 줄. 명 = 실인원, 건 = 연인원(출근 일수)
  '일과출근': { label: '출근 (일중심의 일과 기록 기준)', load: function () { var seen = {}; return _inWodRows_().filter(function (r) { var k = r['회원ID'] + '|' + _inDateOf_(r['날짜']); return seen[k] ? false : (seen[k] = 1); }); }, per: 'day', from: '날짜', cols: function () { return [['날짜', 'd']]; } }
};
// 일중심의 일과(2026-12-16 사용자 요청) — 부서운영일지 파일(CONFIG.부서운영일지_SS_ID)의 '데이터수합' [날짜, 오전/오후, 업무, 회원이름] 한 줄 = 한 번 참여.
//   회원ID 칸이 없어 이름으로 잇는다: 이용 중 회원 중 이름이 하나뿐인 사람만(동명이인·직원 이름은 빠진다). 파일을 못 열면 빈 목록.
function _inWodRows_() {
  var idOf = {}, dup = {};
  _rows_(_memberSheet_()).forEach(function (r) { var n = String(r['이름'] || '').trim(), id = String(r['회원ID'] || ''); if (!n || !id || !_isActive_(r['이용상태'])) return; if (idOf[n] && idOf[n] !== id) dup[n] = 1; idOf[n] = id; });
  var sh; try { sh = SpreadsheetApp.openById(CONFIG.부서운영일지_SS_ID).getSheetByName('데이터수합'); } catch (e) { Logger.log('부서운영일지 열기 실패: ' + e.message); return []; }
  if (!sh || sh.getLastRow() < 2) return [];
  return _rows_(sh).map(function (r) { var n = String(r['회원이름'] || '').trim(); return n && idOf[n] && !dup[n] ? { '회원ID': idOf[n], '날짜': r['날짜'], '오전/오후': r['오전/오후'], '업무': r['업무'] } : null; }).filter(Boolean);
}
var IN_MADE_COLS_ = { '지금 복용 중': 1 };          // 시트에 없는 만든 칸
// 소그룹·출근도 '데이터'로 고른다(피벗 방식, 2026-12-15) — 시트를 따로 읽지 않고 참여·출근 기록의 날짜만 칸으로 둔다(칸:날짜:요일 등)
var IN_PSEUDO_ = { '소그룹': { label: '소그룹 참여', cols: function () { return [['날짜', 'd']]; } }, '출근': { label: '출근', cols: function () { return [['날짜', 'd']]; } } };
function _inSrcCol_(src, k) { var s = IN_SRC_[src] || IN_PSEUDO_[src]; if (!s) return ''; var c = s.cols().filter(function (x) { return x[0] === k; })[0]; return c ? c[1] : ''; }
function _inDateOf_(v) {          // 'YYYY-MM-DD' · '2019년 3월'→'2019-03' · '2019'→'2019' · 없으면 ''
  if (!v) return ''; var y = _ymd_(v); if (/^\d{4}-\d{2}-\d{2}$/.test(y)) return y;
  var m = /(\d{4})\D*(\d{1,2})?/.exec(String(v)); if (!m) return '';
  return m[2] && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? m[1] + '-' + ('0' + Number(m[2])).slice(-2) : m[1];
}
function _inNum_(v) { if (typeof v === 'number') return isFinite(v) ? v : null; var m = /-?\d+(\.\d+)?/.exec(String(v == null ? '' : v).replace(/,/g, '')); return m ? Number(m[0]) : null; }
function _inDimDef_(d, src) {          // 나누기 기준 정의 — IN_X_ 이거나, 원본이 있을 때 허용된 칸
  if (IN_X_[d]) return IN_X_[d];
  var m = /^칸:([^:]+)(?::(연|월|연월|요일))?$/.exec(String(d || '')); if (!m || !src) return null;
  var t = _inSrcCol_(src, m[1]); if (!t || (m[2] ? t !== 'd' : t === 'd')) return null;
  return { label: m[1] + (m[2] ? ' (' + (m[2] === '연' ? '연도' : m[2] === '월' ? '월' : m[2] === '요일' ? '요일' : '연-월') + ')' : ''), kind: 'rec', open: !m[2], col: m[1], part: m[2] || '' };
}
function _inColLabel_(dim, f) {
  var m = /^칸:([^:]+)(?::(연|월|연월|요일))?$/.exec(dim), v = f && f.v ? f.v[m[1]] : '';
  if (m[2]) {
    var d = String(v || ''); if (!d) return '(날짜 없음)'; if (m[2] === '요일') return d.length === 10 ? INSIGHT_DOW_[_inDow_(d)] : '(날짜 없음)';
    if (m[2] === '연') return d.slice(0, 4) + '년'; if (d.length < 7) return m[2] === '월' ? '(월 없음)' : d.slice(0, 4) + '년'; return m[2] === '월' ? Number(d.slice(5, 7)) + '월' : d.slice(0, 7);
  }
  var s = String(v == null ? '' : v).trim(); return !s ? '(미입력)' : s.length > 30 ? '(긴 글)' : s;          // 긴 글은 나누기 라벨로 내보내지 않는다(메모 노출 방지)
}
function _inColNum_(v, src) { var m = /^(합계|평균|최대|최소):칸:(.+)$/.exec(String(v || '')); return m && src && _inSrcCol_(src, m[2]) === 'n' ? { agg: m[1], col: m[2] } : null; }
// 피벗 축 읽기 — 옛 모양(열축 하나·거르기 하나)과 새 모양(열축들·거르기 목록)을 같은 식으로 읽는다. 저장된 위젯은 고쳐 쓰지 않는다(캐시 서명 그대로).
function _inAxes_(w) {
  var o = String(w['원본'] || ''), g = w['거르기'];
  var cols = Array.isArray(w['열축들']) && w['열축들'].length ? w['열축들'].map(String) : w['열축'] ? [String(w['열축'])] : [];
  var fl = (Array.isArray(g) ? g : g && g.칸 ? [g] : []).map(function (x) {
    var k = String(x && x.칸 || ''), v = String(x && x.값 != null ? x.값 : '');
    if (k && !IN_X_[k] && k.indexOf('칸:') !== 0) k = '칸:' + k;          // 옛 거르기는 칸 이름만 적었다
    return { 칸: k, 값: v === '' ? '(미입력)' : v };
  }).filter(function (x) { return x.칸; });
  return { 원본: o, src: IN_SRC_[o] ? o : '', pseudo: IN_PSEUDO_[o] ? o : '', cols: cols, rows: (w['행축'] || []).map(String), flts: fl };
}
function _inCart_(lists) { var out = [[]]; lists.forEach(function (ls) { var nx = []; out.forEach(function (c) { ls.forEach(function (l) { nx.push(c.concat([l])); }); }); out = nx; }); return out; }
function _inSrcRows_(S, src) {          // 원본 시트를 한 번만 읽어 {id, v:{칸:값}, d0, d1} 로 — 이용 중 회원 줄만
  var key = 'src:' + src; if (S.lazy[key]) return S.lazy[key];
  var def = IN_SRC_[src], cols = def.cols(), out = [];
  (def.load ? def.load() : _inRowsOf_(def.sheet)).forEach(function (r) {
    var id = String(r['회원ID'] || ''); if (!id || !S.byId[id]) return;
    var v = {};
    cols.forEach(function (c) { var k = c[0], raw = r[k]; if (IN_MADE_COLS_[k]) return; v[k] = c[1] === 'd' ? _inDateOf_(raw) : c[1] === 'n' ? raw : String(raw == null ? '' : raw).trim(); });
    if (src === '약물이력') { v['약물명'] = String(_medNameOf_(r['약물명']) || '').trim(); v['지금 복용 중'] = !v['종료일'] || v['종료일'] >= S.today ? '예' : '아니오'; }
    if (src === '취업기록') v['재직상태'] = String(r['재직상태'] || (String(r['퇴사일'] || '').trim() ? '퇴사' : '재직')).trim();
    out.push({ id: id, v: v, d0: def.from ? v[def.from] || '' : '', d1: def.to ? v[def.to] || '' : '' });
  });
  return (S.lazy[key] = out);
}
function _inSrcRecs_(S, src, ctx) {          // 기간 거르기 → (건강측정) 회원마다 최근 한 줄. 줄 거르기는 _inEvalCross1_ 에서 라벨로
  var def = IN_SRC_[src], rows = _inSrcRows_(S, src).filter(function (r) {
    if (def.per === 'span' && !((r.d0 || '0000') <= ctx.to && (r.d1 || '9999') >= ctx.from)) return false;
    return !(def.per === 'day' && !(r.d0 && r.d0 >= ctx.from && r.d0 <= ctx.to));
  });
  if (!def.latest) return rows;
  var best = {}; rows.forEach(function (r) { if (!best[r.id] || r.d0 >= best[r.id].d0) best[r.id] = r; });
  return Object.keys(best).map(function (k) { return best[k]; });
}
// 숫자 값(합계·평균, 2026-12-15 사용자: "피벗처럼 개수와 합계·평균까지") — 값목록에 '평균:나이'처럼 적는다. 칸에 든 회원(중복 없이)의 숫자를 더하거나 평균 낸다.
//   aggs = 고를 수 있는 셈, member = 회원 정보로만 나눌 때만(프로그램·출근 기록으로 나누면 그 칸이 아닌 기간 전체 숫자라 헷갈리므로 연인원·출근 일수를 쓴다)
var IN_NUM_ = {
  '나이': { label: '나이', u: '세', aggs: ['평균', '최대', '최소'] }, '이용연수': { label: '이용기간', u: '년', aggs: ['평균', '최대', '최소'] },
  '참여횟수': { label: '소그룹 참여 횟수', u: '회', aggs: ['합계', '평균'], member: true }, '출근일수': { label: '출근 일수', u: '일', aggs: ['합계', '평균'], member: true }
};
function _inNumSpec_(v) { var m = /^(합계|평균|최대|최소):(.+)$/.exec(String(v || '')), d = m && IN_NUM_[m[2]]; return d && d.aggs.indexOf(m[1]) >= 0 ? { agg: m[1], key: m[2], d: d } : null; }
function _inNumOf_(key, m, S, ctx) {
  if (key === '나이') return m.나이 == null || m.나이 === '' ? null : Number(m.나이);
  if (key === '이용연수') { if (!m.시작일) return null; var y = (_inUtc_(S.today) - _inUtc_(m.시작일)) / 86400000 / 365.25; return isNaN(y) || y < 0 ? null : y; }
  if (key === '참여횟수') return ctx.joined[m.id] || 0;
  if (key === '출근일수') return _inAttCtx_(S, ctx).days[m.id] || 0;
  return null;
}
function _inNumAgg_(spec, ids, S, ctx) {
  var xs = ids.map(function (id) { return _inNumOf_(spec.key, S.byId[id], S, ctx); }).filter(function (x) { return x != null && isFinite(x); });
  if (spec.agg === '합계') return Math.round(xs.reduce(function (a, b) { return a + b; }, 0) * 10) / 10;
  if (spec.agg === '최대' || spec.agg === '최소') return xs.length ? Math.round(Math[spec.agg === '최대' ? 'max' : 'min'].apply(null, xs) * 10) / 10 : null;
  return xs.length ? Math.round(xs.reduce(function (a, b) { return a + b; }, 0) / xs.length * 10) / 10 : null;
}
var IN_PART_BUCKETS_ = ['0회', '1~2회', '3~5회', '6~10회', '11회 이상'];
var IN_DAY_BUCKETS_ = ['0일', '1~4일', '5~9일', '10~19일', '20일 이상'];
var IN_LISTS_ = ['비참여', '참여', '취업', '미취업'];

// ── 기본 위젯 묶음(= 공용 화면의 처음 모양). 예전 고정 화면의 내용을 가로·세로 기준 위젯으로 옮겼다 ───────────────────
function _inDefaultWidgets_() {
  var n = 0, W = [];
  var add = function (o) { n++; o.id = 'd' + (n < 10 ? '0' : '') + n; o.가로 = o.가로 || 1; o.세로 = o.세로 || 1; W.push(o); };
  var sec = function (t, sub) { add({ 종류: 'section', 제목: t, 부제: sub || '', 가로: 4, 세로: 1 }); };
  var X = function (kind, title, col, rows, o) { o = o || {}; var w = { 종류: kind, 제목: title, 열축: col || '', 행축: rows || [], 열선택: o.pick || '', 교차표시: o.show || '인원', 세는것: o.unit || '명', 가로: o.w || 1, 세로: o.h || 1 }; add(w); };
  X('xcard', '이용 중 회원', '', []);
  X('xcard', '소그룹 참여율', '참여여부', [], { pick: '참여', show: '전체' });
  X('xcard', '취업률', '취업여부', [], { pick: '취업', show: '전체' });
  X('xcard', '재사정 진행률', '재사정여부', [], { pick: '재사정 있음', show: '전체' });
  sec('회원 구성', '이용 중 회원의 성별·이용구분·연령대');
  X('xdonut', '성별', '', ['성별']); X('xdonut', '이용 구분', '', ['회원구분']); X('xbar', '연령대', '', ['연령대']); X('xbar', '성별 × 연령대', '성별', ['연령대']);
  sec(_instName_() + ' 유지기간', '이용시작일부터 / 정원등록일부터 오늘까지');
  X('xbar', '이용시작일부터', '', ['이용기간']); X('xbar', '정원등록일부터', '', ['정원기간']);
  sec('요일별 출근', '인사급여 회원근태기록 기준(근태기기ID 가 회원에 연결된 날) · 출근 일수');
  X('xbar', '요일별 출근 일수', '출근요일', [], { unit: '건' }); X('cross', '성별 × 요일', '출근요일', ['성별'], { unit: '건' }); X('cross', '연령대 × 요일', '출근요일', ['연령대'], { unit: '건', w: 2 });
  sec('소그룹 참여', '조회기간에 한 번이라도 참여한 회원(소그룹 일지 결재완료)');
  X('xbar', '참여율 · 성별', '참여여부', ['성별'], { pick: '참여', show: '행' }); X('xbar', '참여율 · 연령대', '참여여부', ['연령대'], { pick: '참여', show: '행' });
  X('xbar', '참여 횟수 분포', '참여횟수', [], { w: 1 }); X('xbar', '참여율 · 이용 구분', '참여여부', ['회원구분'], { pick: '참여', show: '행' });
  sec('취업자 비율', '취업기록의 재직상태가 재직·휴직인 회원');
  X('xdonut', '취업자 · 비취업자', '', ['취업여부']); X('xbar', '취업률 · 성별', '취업여부', ['성별'], { pick: '취업', show: '행' }); X('xbar', '취업률 · 연령대', '취업여부', ['연령대'], { pick: '취업', show: '행' });
  sec('소그룹 비참여', '조회기간에 한 번도 참여하지 않은 회원');
  X('xdonut', '성별', '참여여부', ['성별'], { pick: '비참여' }); X('xbar', '연령대', '참여여부', ['연령대'], { pick: '비참여' }); add({ 종류: 'list', 제목: '비참여 회원 명단', 명단: '비참여', 가로: 2, 세로: 2 });
  sec('진행률', '재사정·월별기록');
  X('xbar', '재사정 진행률 · 성별', '재사정여부', ['성별'], { pick: '재사정 있음', show: '행' }); X('xbar', '재사정 진행률 · 연령대', '재사정여부', ['연령대'], { pick: '재사정 있음', show: '행' });
  X('xbar', '월별기록 작성 현황', '월별기록', [], { w: 1 }); X('xbar', '월별기록 모두 작성 · 성별', '월별기록', ['성별'], { pick: '모두 작성', show: '행' });
  sec('서비스 활용도', '프로그램별 조회기간 참여 회원 수');
  X('cross', '서비스 × 연령대', '연령대', ['프로그램'], { w: 2 }); X('cross', '서비스 × 성별', '성별', ['프로그램']);
  return W;
}

// ── 위젯 설정 검사·정리 ─────────────────────────────────────────────────────────────────
function _inCheck_(w) {
  var k = w['종류'];
  if (IN_CHARTS_.indexOf(k) < 0) return '모양을 고르세요.';
  if (k === 'section') return '';
  if (k === 'list') return IN_LISTS_.indexOf(w['명단']) >= 0 ? '' : '명단 종류를 고르세요.';
  var A = _inAxes_(w), cx = A.cols.concat(A.rows), seenX = {}, def = function (d) { return _inDimDef_(d, A.원본); };
  if (A.원본 && !A.src && !A.pseudo) return '알 수 없는 데이터입니다: ' + A.원본;
  if (!cx.length && k !== 'xcard') return '행이나 열에 칸을 하나 이상 넣으세요.';
  if (A.rows.length > 3) return '행에는 칸을 3개까지 넣을 수 있습니다.';
  if (A.cols.length > 2) return '열에는 칸을 2개까지 넣을 수 있습니다.';
  if (A.flts.length > 5) return '거르기는 5개까지 넣을 수 있습니다.';
  for (var q = 0; q < cx.length; q++) { if (!def(cx[q])) return '알 수 없는 칸입니다: ' + cx[q]; if (seenX[cx[q]]) return '같은 칸을 두 번 넣을 수 없습니다: ' + def(cx[q]).label; seenX[cx[q]] = 1; }
  for (var p = 0; p < A.flts.length; p++) if (!def(A.flts[p].칸)) return '알 수 없는 거르기 칸입니다: ' + A.flts[p].칸;
  var kinds = cx.concat(A.flts.map(function (f) { return f.칸; })).map(function (d) { return def(d).kind; }), hasE = kinds.indexOf('event') >= 0, hasA = kinds.indexOf('att') >= 0;
  if (A.src && (hasE || hasA)) return '소그룹·출근 칸은 다른 데이터를 고른 위젯에서 쓸 수 없습니다.';
  if ((A.pseudo === '소그룹' && hasA) || (A.pseudo === '출근' && hasE) || (hasE && hasA)) return '소그룹 참여 칸(프로그램·소그룹 요일·월)과 출근 칸(출근 요일·월)은 한 위젯에서 함께 쓸 수 없습니다.';
  if (w['열선택'] && !A.cols.length) return '“그중 하나만 보기”는 열에 칸을 넣을 때만 쓸 수 있습니다.';
  var vals = w['값목록'] || [], nRow = A.rows.length, nCol = A.cols.length;
  if (vals.length > 4) return '값은 4개까지 넣을 수 있습니다.';
  if (vals.length > 1 && IN_MULTI_K_.indexOf(k) < 0) return '값을 여러 개 넣으려면 표·색칠한 표·묶은 막대·가로 막대·꺾은선 모양을 쓰세요.';
  if (k === 'xstack' && !nCol) return '누적 막대는 열에 칸을 하나 이상 넣으세요(열 칸이 막대 안에 쌓입니다).';
  if (k === 'xstack' && ['명', '건', '일지'].indexOf(String(vals[0] || w['세는것'] || '명')) < 0) return '누적 막대는 사람 수·건수만 쌓을 수 있습니다.';
  if (k === 'xdonut' && !(nCol <= 1 && ((nCol && !nRow) || (!nCol && nRow === 1) || (nCol && nRow === 1 && w['열선택'])))) return '원 그래프는 행이나 열에 칸 하나만 넣거나, 열의 한 항목을 골라 행으로 나눠 주세요.';
  if (k === 'xcard' && (nRow || nCol > 1)) return '숫자 카드는 열에 칸 하나까지만 쓸 수 있습니다.';
  return '';
}
function _inCleanWidget_(w, used) {
  w = w || {};
  var isYmd = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); };
  var o = { id: String(w.id || '').replace(/[^\w-]/g, '').slice(0, 24), 종류: String(w['종류'] || ''), 제목: String(w['제목'] || '').slice(0, 40), 부제: String(w['부제'] || '').slice(0, 80),
    명단: String(w['명단'] || ''), 가로: Math.max(1, Math.min(4, Number(w['가로']) || 1)), 세로: Math.max(1, Math.min(3, Number(w['세로']) || 1)), 기간: null, 구분: null };
  if (!o.id || used[o.id]) o.id = 'w' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  used[o.id] = 1;
  if (w['기간'] && isYmd(w['기간'].from) && isYmd(w['기간'].to)) o.기간 = { from: w['기간'].from <= w['기간'].to ? w['기간'].from : w['기간'].to, to: w['기간'].from <= w['기간'].to ? w['기간'].to : w['기간'].from };
  if (w['구분'] && (INSIGHT_KINDS_.indexOf(w['구분']) >= 0 || w['구분'] === '기타')) o.구분 = w['구분'];
  if (o['종류'] === 'section') { o['가로'] = 4; o['세로'] = 1; }
  if (IN_CROSS_K_.indexOf(o['종류']) >= 0) {          // 피벗 — 열 최대 둘, 행 최대 셋, 값 최대 넷, 거르기 최대 다섯
    var A = _inAxes_(w), real = A.src, src = A.src || A.pseudo, def = function (d) { return _inDimDef_(d, src); };
    if (src) o['원본'] = src;          // 원본이 없으면 필드도 만들지 않는다(옛 위젯 모양·캐시 서명 그대로)
    var fl = A.flts.filter(function (f) { return def(f.칸); }).slice(0, 5).map(function (f) { return { 칸: f.칸, 값: f.값.slice(0, 60) }; });
    if (fl.length) o['거르기'] = fl;
    var cols = A.cols.filter(function (d) { return def(d); }).slice(0, 2);
    o['열축'] = cols[0] || ''; if (cols.length > 1) o['열축들'] = cols;          // 열축 = 첫 열(숫자 카드·원 그래프가 읽는다), 둘 이상일 때만 열축들
    o['행축'] = A.rows.filter(function (d) { return def(d); }).slice(0, 3);
    o['교차표시'] = ['인원', '전체', '행', '열'].indexOf(w['교차표시']) >= 0 ? w['교차표시'] : '인원';
    // 값목록 = 한 위젯에 나란히 셀 값(최대 4). 세는것 = 첫 값 — 값목록이 없던 예전 위젯도 그대로 열린다(2026-12-15)
    var okV = function (v) { return v === '명' || v === '건' || v === '일지' || !!_inNumSpec_(v) || (!!real && (v === '비율' || !!_inColNum_(v, real))); };
    var vl = (Array.isArray(w['값목록']) ? w['값목록'] : []).map(String).filter(function (v, i, a) { return okV(v) && a.indexOf(v) === i; }).slice(0, 4);
    if (!vl.length) vl = [okV(w['세는것']) ? w['세는것'] : '명'];
    var dk = cols.concat(o['행축']).concat(fl.map(function (f) { return f.칸; })).map(function (d) { return def(d).kind; });          // 나눈 기준으로 셀 수 없는 값은 뺀다(예전에도 조용히 '명'으로 셌다)
    var recDim = !!A.pseudo || dk.indexOf('event') >= 0 || dk.indexOf('att') >= 0;
    vl = vl.filter(function (v) {
      var sp = _inNumSpec_(v); if (sp) return o['종류'] !== 'xdonut' && !(sp.d.member && recDim);
      if (v === '비율' || _inColNum_(v, real)) return o['종류'] !== 'xdonut';
      return v === '명' || (v === '일지' ? !real && (A.pseudo === '소그룹' || dk.indexOf('event') >= 0) : recDim || !!real);
    });
    if (!vl.length) vl = ['명'];
    o['값목록'] = vl; o['세는것'] = vl[0];
    if (vl.some(function (v) { return ['명', '건', '일지'].indexOf(v) < 0; })) o['교차표시'] = '인원';          // 숫자·비율 값은 비율(%) 보기와 섞지 않는다
    o['열선택'] = o['열축'] ? String(w['열선택'] || '').slice(0, 40) : '';
    if (w['합계줄'] === false) o['합계줄'] = false;
    if (o['종류'] === 'xcard') { o['행축'] = []; }
    if (['xdonut', 'xcard'].indexOf(o['종류']) >= 0) { o['값목록'] = [o['세는것']]; }
  }
  return o;
}

// ── 원본 읽기(한 번) · 조회기간별 집계 ────────────────────────────────────────────────────
function _inDone_(r) { return ['결재완료', '완료'].indexOf(String(r['결재상태'] || '').trim()) >= 0; }
function _inUtc_(ymd) { var p = String(ymd).split('-'); return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
function _inKind_(v) { v = String(v || '').trim(); if (v === '정원외') v = '정원외회원'; return INSIGHT_KINDS_.indexOf(v) >= 0 ? v : '기타'; }
function _inAgeBucket_(age) { if (age == null || !isFinite(age)) return '나이 미상'; return age < 20 ? '10대 이하' : age >= 60 ? '60대 이상' : (Math.floor(age / 10) * 10) + '대'; }
function _inSex_(s) { s = String(s || '').trim(); return s === '남' || s === '여' ? s : '성별 미상'; }
function _inTenureKey_(start, today) {
  if (!start) return null; var t0 = _inUtc_(start), t1 = _inUtc_(today); if (isNaN(t0) || t0 > t1) return null;
  var y = (t1 - t0) / 86400000 / 365.25; return INSIGHT_TENURE_[y < 1 ? 0 : y < 3 ? 1 : y < 5 ? 2 : y < 10 ? 3 : 4];
}
function _inDow_(ymd) { var p = ymd.split('-'); return (new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay() + 6) % 7; }
function _inSource_() {
  var today = _todayYmd_();
  var empName = {}; safe_(function () { _getEmployees_().forEach(function (e) { empName[String(e.직원ID)] = e.이름; }); });
  var M = _rows_(_memberSheet_()).filter(function (r) { return r['회원ID'] && _isActive_(r['이용상태']); }).map(function (r) {
    var bd = _ymd_(r['생년월일']), age = bd ? _ageFrom_(bd) : null, st = _ymd_(r['이용시작일']), jo = _ymd_(r['정원등록일']);
    var addr = String(r['주소'] || ''), gu = (addr.match(/([가-힣]{1,6}[구군])(?=[\s\d]|$)/) || [])[1] || (addr.trim() ? '그 밖의 지역' : '주소 없음');
    var s = function (k) { return String(r[k] == null ? '' : r[k]).trim(); };
    return { id: String(r['회원ID']), 이름: s('이름'), 나이: age === '' ? null : age, 성별: _inSex_(r['성별']), 연령대: _inAgeBucket_(age === '' ? null : age),
      회원구분: _inKind_(r['이용구분']), 원문: s('이용구분'), 시작일: st, 이용기간: _inTenureKey_(st, today) || '날짜 없음', 정원기간: _inTenureKey_(jo, today) || '날짜 없음',
      참여사업: s('참여사업'), 소속팀: s('소속팀'), 학력: s('학력'), 결혼상태: s('결혼상태'), 의료보장: s('의료보장'),
      신체질환: s('신체질환'), 정신질환: s('정신질환'), 주치의: s('주치의'), 병원: s('병원'), 복지카드: s('복지카드'), 수급자격: s('수급자격'), 장애등급: s('장애등급'),
      담당자명: r['담당자'] ? (empName[String(r['담당자'])] || String(r['담당자'])) : '담당자 미지정', 거주지: gu };
  });
  var byId = {}; M.forEach(function (m) { byId[m.id] = m; });
  var pcat = {}; safe_(function () { _rows_(_sheet_('기초정보_SS_ID', '프로그램')).forEach(function (r) { pcat[String(r['프로그램코드'])] = { c1: String(r['대분류'] || '').trim() || '(미분류)' }; }); });
  var sess = []; _rows_(_sessionSheet_()).forEach(function (r) {
    if (!_inDone_(r)) return; var pc = pcat[String(r['프로그램코드'])] || { c1: '(미분류)' };
    sess.push({ sid: String(r['세션ID']), date: _ymd_(r['일시']), prog: String(r['프로그램명'] || '').trim() || '(이름 없음)', c1: pc.c1 });
  });
  var parts = []; _rows_(_partSheet_()).forEach(function (r) { var id = String(r['회원ID'] || ''); if (id && byId[id]) parts.push({ sid: String(r['세션ID']), id: id }); });
  return { today: today, M: M, byId: byId, sess: sess, parts: parts, ctxCache: {}, lazy: {} };
}
function _inCtx_(S, from, to) {
  var key = from + '|' + to; if (S.ctxCache[key]) return S.ctxCache[key];
  var sm = {}; S.sess.forEach(function (s) { if (s.date >= from && s.date <= to) sm[s.sid] = { prog: s.prog, c1: s.c1, w: _inDow_(s.date), mo: Number(s.date.slice(5, 7)), v: { 날짜: s.date } }; });
  var facts = [], joined = {}; S.parts.forEach(function (p) { var e = sm[p.sid]; if (!e) return; facts.push({ id: p.id, sid: p.sid, prog: e.prog, c1: e.c1, w: e.w, mo: e.mo, v: e.v }); joined[p.id] = (joined[p.id] || 0) + 1; });
  return (S.ctxCache[key] = { facts: facts, joined: joined, from: from, to: to });
}

// 위젯이 쓸 때만 읽는 시트(기본 화면 속도를 안 늦추려고)
function _inRowsOf_(name) { var sh = _ss_('개별지원_SS_ID').getSheetByName(name); return sh && sh.getLastRow() > 1 ? _rows_(sh) : []; }
function _inLazy_(S, name) {
  if (S.lazy[name]) return S.lazy[name];
  var out = {}, today = S.today;
  if (name === 'meds') _inRowsOf_('약물이력').forEach(function (r) { var id = String(r['회원ID'] || ''), nm = String(_medNameOf_(r['약물명']) || '').trim(), end = String(_ymd_(r['종료일']) || ''); if (id && nm && (!end || end >= today)) (out[id] = out[id] || []).push(nm); });
  else if (name === 'syms') _inRowsOf_('증상관찰').forEach(function (r) { var id = String(r['회원ID'] || ''), sy = String(r['증상'] || '').trim(); if (id && sy) (out[id] = out[id] || []).push({ d: String(_ymd_(r['발생일자']) || ''), s: sy }); });
  else if (name === 'health') _inRowsOf_('건강측정').forEach(function (r) { var id = String(r['회원ID'] || ''), d = String(_ymd_(r['측정일']) || ''); if (id && (!out[id] || d >= out[id].d)) out[id] = { d: d, row: r }; });
  else if (name === 'jobs') _inRowsOf_('취업기록').forEach(function (r) {
    var id = String(r['회원ID'] || ''); if (!id) return;
    var st = String(r['재직상태'] || (String(r['퇴사일'] || '').trim() ? '퇴사' : '재직')).trim();
    (out[id] = out[id] || []).push({ st: st, type: String(r['고용유형'] || '').trim() || '(미입력)', form: String(r['근무형태'] || '').trim() || '(미입력)' });
  });
  else if (name === 're') safe_(function () { _ispRows_('재사정', true).forEach(function (r) { if (!_inDone_(r)) return; var id = String(r['회원ID'] || ''), d = _ymd_(r['재사정일']); if (id && d) (out[id] = out[id] || []).push(d); }); });
  else if (name === 'monthly') safe_(function () {
    _ispRows_('월별기록', true).forEach(function (r) {
      if (!_inDone_(r)) return; var id = String(r['회원ID'] || ''), d = _ymd_(r['기록일']), mo = Number(String(r['기록월'] || '').replace(/\D/g, '')) || Number((d || '').slice(5, 7)), y = (d || '').slice(0, 4);
      if (id && mo && y) (out[id] = out[id] || {})[Number(y) * 100 + mo] = 1;
    });
  });
  else if (name === 'att') {
    out = { days: [], 있음: false };
    try {
      var rd = _attReadDays_();
      if (!rd.missing && rd.days.length) {
        var lk = _attLink_(rd.days, false);
        rd.days.forEach(function (d) { var id = lk.map[d.dev]; if (!id || !S.byId[id]) return; out.days.push({ id: id, date: d.date, w: _inDow_(d.date), mo: Number(d.date.slice(5, 7)) }); });
        out.있음 = out.days.length > 0;
      }
    } catch (e) { out.오류 = String(e && e.message || e).slice(0, 120); }
  }
  return (S.lazy[name] = out);
}
function _inTokens_(v, empty) { var t = String(v || '').split(/[,，、;·\/\n]+/).map(function (x) { return x.trim(); }).filter(String); return t.length ? t : [empty || '(미입력)']; }
function _inAttCtx_(S, ctx) {          // 조회기간의 출근 기록
  if (ctx.att) return ctx.att;
  var A = _inLazy_(S, 'att'), facts = [], days = {};
  A.days.forEach(function (d) { if (d.date >= ctx.from && d.date <= ctx.to) { facts.push({ id: d.id, date: d.date, w: d.w, mo: d.mo, v: { 날짜: d.date } }); days[d.id] = (days[d.id] || 0) + 1; } });
  return (ctx.att = { facts: facts, days: days, 있음: A.있음, 오류: A.오류 });
}
function _inXNeeds_(S, dims) {          // 이 위젯이 쓰는 추가 시트만 미리 읽어 둔다
  dims.forEach(function (d) {
    if (d === '약물복용' || d === '복용약물') _inLazy_(S, 'meds'); else if (d === '증상') _inLazy_(S, 'syms');
    else if (/위험군$/.test(d)) _inLazy_(S, 'health'); else if (d === '재직상태' || d === '고용유형' || d === '근무형태' || d === '취업여부') _inLazy_(S, 'jobs');
    else if (d === '재사정여부') _inLazy_(S, 're'); else if (d === '월별기록') _inLazy_(S, 'monthly');
    else if (d === '출근여부' || d === '출근횟수' || d === '출근요일' || d === '출근월') _inLazy_(S, 'att');
  });
}
function _inEmployed_(S, id) { var jb = _inLazy_(S, 'jobs')[id]; return !!(jb && jb.some(function (x) { return x.st === '재직' || x.st === '휴직'; })); }
function _inXLabels_(dim, m, f, ctx, S) {
  if (dim.indexOf('칸:') === 0) return [_inColLabel_(dim, f)];
  switch (dim) {
    case '성별': return [m.성별]; case '연령대': return [m.연령대]; case '회원구분': return [m.회원구분]; case '이용기간': return [m.이용기간]; case '정원기간': return [m.정원기간];
    case '참여사업': return _inTokens_(m.참여사업, '(해당 없음)'); case '소속팀': return _inTokens_(m.소속팀, '(미지정)');
    case '담당자': return [m.담당자명]; case '거주지': return [m.거주지];
    case '학력': return [m.학력 || '(미입력)']; case '결혼상태': return [m.결혼상태 || '(미입력)']; case '의료보장': return [m.의료보장 || '(미입력)'];
    case '참여여부': return [ctx.joined[m.id] ? '참여' : '비참여'];
    case '참여횟수': { var n = ctx.joined[m.id] || 0; return [IN_PART_BUCKETS_[n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : 4]]; }
    case '출근여부': return [(_inAttCtx_(S, ctx).days[m.id] || 0) > 0 ? '출근 있음' : '출근 없음'];
    case '출근횟수': { var d0 = _inAttCtx_(S, ctx).days[m.id] || 0; return [IN_DAY_BUCKETS_[d0 === 0 ? 0 : d0 <= 4 ? 1 : d0 <= 9 ? 2 : d0 <= 19 ? 3 : 4]]; }
    case '재사정여부': return [(_inLazy_(S, 're')[m.id] || []).some(function (d) { return d >= ctx.from && d <= ctx.to; }) ? '재사정 있음' : '재사정 없음'];
    case '월별기록': {
      var yr = Number(ctx.to.slice(0, 4)), nowY = Number(S.today.slice(0, 4)), nowM = Number(S.today.slice(5, 7)), lim = yr < nowY ? 12 : yr === nowY ? nowM : 0;
      var passed = INSIGHT_MONTHLY_MONTHS_.filter(function (x) { return x <= lim; }); if (!passed.length) return ['대상월 없음'];
      var mm = _inLazy_(S, 'monthly')[m.id] || {}, done = passed.filter(function (x) { return mm[yr * 100 + x]; }).length;
      return [done === passed.length ? '모두 작성' : done > 0 ? '일부 작성' : '미작성'];
    }
    case '취업여부': return [_inEmployed_(S, m.id) ? '취업' : '비취업'];
    case '재직상태': { var jb = _inLazy_(S, 'jobs')[m.id]; if (!jb) return ['(기록 없음)']; return [jb.some(function (x) { return x.st === '재직'; }) ? '재직' : jb.some(function (x) { return x.st === '휴직'; }) ? '휴직' : '퇴사']; }
    case '고용유형': case '근무형태': { var jr = (_inLazy_(S, 'jobs')[m.id] || []).filter(function (x) { return x.st === '재직'; }); return jr.length ? jr.map(function (x) { return dim === '고용유형' ? x.type : x.form; }).filter(function (x, i, a) { return a.indexOf(x) === i; }) : ['(재직 기록 없음)']; }
    case '신체질환': return _inTokens_(m.신체질환); case '정신질환': return _inTokens_(m.정신질환);
    case '주치의': return [m.주치의 || '(미입력)']; case '병원': return [m.병원 || '(미입력)']; case '복지카드': return [m.복지카드 || '(미입력)']; case '수급자격': return [m.수급자격 || '(미입력)']; case '장애등급': return [m.장애등급 || '(미입력)'];
    case '약물복용': return [(_inLazy_(S, 'meds')[m.id] || []).length ? '복용 중' : '복용 약물 없음'];
    case '복용약물': { var ml = _inLazy_(S, 'meds')[m.id]; return ml && ml.length ? ml.filter(function (x, i, a) { return a.indexOf(x) === i; }) : ['(복용 없음)']; }
    case '증상': { var sl = (_inLazy_(S, 'syms')[m.id] || []).filter(function (x) { return x.d >= ctx.from && x.d <= ctx.to; }).map(function (x) { return x.s; }); return sl.length ? sl.filter(function (x, i, a) { return a.indexOf(x) === i; }) : ['(관찰 없음)']; }
    case '고혈압위험군': case '고지혈증위험군': case '당뇨병위험군': case '신장간질환위험군': case '심뇌혈관위험군': { var h = _inLazy_(S, 'health')[m.id]; return [h ? (String(h.row[dim] || '').trim() || '(미입력)') : '(측정 없음)']; }
    case '프로그램': return [f.prog]; case '프로그램대분류': return [f.c1];
    case '요일': case '출근요일': return [INSIGHT_DOW_[f.w]]; case '월': case '출근월': return [f.mo + '월'];
  }
  return [''];
}
function _inXOrder_(dim, keys, freq) {
  var has = {}; keys.forEach(function (k) { has[k] = 1; });
  var fixed = function (list) { var o = list.filter(function (k) { return has[k]; }); keys.forEach(function (k) { if (o.indexOf(k) < 0) o.push(k); }); return o; };
  if (dim === '성별') return fixed(INSIGHT_SEX_); if (dim === '연령대') return fixed(INSIGHT_AGES_); if (dim === '회원구분') return fixed(INSIGHT_KINDS_.concat(['기타']));
  if (dim === '이용기간' || dim === '정원기간') return fixed(INSIGHT_TENURE_.concat(['날짜 없음'])); if (dim === '요일' || dim === '출근요일' || /^칸:.+:요일$/.test(dim)) return fixed(INSIGHT_DOW_);
  if (dim === '참여여부') return fixed(['참여', '비참여']); if (dim === '취업여부') return fixed(['취업', '비취업']); if (dim === '참여횟수') return fixed(IN_PART_BUCKETS_); if (dim === '출근횟수') return fixed(IN_DAY_BUCKETS_);
  if (dim === '출근여부') return fixed(['출근 있음', '출근 없음']); if (dim === '재사정여부') return fixed(['재사정 있음', '재사정 없음']); if (dim === '월별기록') return fixed(['모두 작성', '일부 작성', '미작성', '대상월 없음']);
  if (dim === '월' || dim === '출근월' || /^칸:.+:월$/.test(dim)) return keys.slice().sort(function (a, b) { return (parseInt(a, 10) || 99) - (parseInt(b, 10) || 99); });
  if (/^칸:.+:(연|연월)$/.test(dim)) return keys.slice().sort(function (a, b) { var ta = a.charAt(0) === '(' ? 1 : 0, tb = b.charAt(0) === '(' ? 1 : 0; return ta - tb || (a < b ? -1 : a > b ? 1 : 0); });
  return keys.slice().sort(function (a, b) {
    var ta = /^\(|^그 외$|미지정|없음/.test(a) ? 1 : 0, tb = /^\(|^그 외$|미지정|없음/.test(b) ? 1 : 0;          // '(미분류)'·'그 외'·'미지정' 류는 맨 뒤
    return ta !== tb ? ta - tb : ((freq[b] || 0) - (freq[a] || 0)) || String(a).localeCompare(String(b), 'ko');
  });
}

// 값을 여러 개 고른 위젯(예: 프로그램별 실인원·연인원·회기 수) — 값마다 한 번씩 세서 값이 가장 바깥 열이 되도록 합친다(값 › 열 칸). 열이 없으면 값마다 한 열.
function _inEvalCross_(w, S, M, ctx, out) {
  var vals = w['값목록'] || [];
  if (vals.length < 2) return _inEvalCross1_(w, S, M, ctx, out);
  var SEP = '\u0001', parts = vals.map(function (u) { var o = {}; _inEvalCross1_(Object.assign({}, w, { 세는것: u, 열선택: '', 교차표시: '인원' }), S, M, ctx, o); return o; });
  var b = parts[0].교차, nc = (b.열이름들 || []).length, idx = parts.map(function (p) { var m = {}; p.교차.행.forEach(function (r) { m[r.라벨.join(SEP)] = r; }); return m; });
  var cols = [], labs = [], units = [], ct = [], from = [], MAXC = 60, cutC = false;
  parts.forEach(function (p, vi) {
    var X = p.교차, nm = p.값이름[0];
    (nc ? X.열 : [null]).forEach(function (c, j) { if (cols.length >= MAXC) { cutC = true; return; } cols.push(nc ? nm + ' › ' + c : nm); labs.push([nm].concat(nc ? X.열라벨[j] : [])); units.push(X.단위); ct.push(nc ? X.열합계[j] : X.전체); from.push([vi, j]); });
  });
  out.교차 = {
    열이름: '값', 값열: true, 열이름들: ['값'].concat(b.열이름들 || []), 열라벨: labs, 행이름: b.행이름, 열: cols, 단위: b.단위, 단위목록: units, 세는것: vals[0], 표시: '인원',
    행: b.행.map(function (r) {
      var k = r.라벨.join(SEP), hs = idx.map(function (m) { return m[k]; });
      return { 라벨: r.라벨, 값: from.map(function (f) { var x = hs[f[0]], v = !x ? undefined : nc ? x.값[f[1]] : x.합계; return v === undefined ? 0 : v; }), 합계: r.합계, 합계들: hs.map(function (x) { return x ? x.합계 : 0; }) };
    }),
    열합계: ct, 전체: b.전체, 전체들: parts.map(function (p) { return p.교차.전체; }), 겹침: b.겹침, 잘림: b.잘림, 잘림열: cutC || parts.some(function (p) { return p.교차.잘림열; })
  };
  out.값이름 = parts.map(function (p) { return p.값이름[0]; }); var nt = parts.map(function (p) { return p.안내; }).filter(Boolean); if (nt.length) out.안내 = nt.filter(function (x, i, a) { return a.indexOf(x) === i; }).join(' ');
  return out;
}
// 교차표(피벗): 열 칸 최대 둘 × 행 칸 최대 셋 — 칸 = 회원 수(또는 참여 건수·출근 일수·숫자 값). 거르기: 회원 정보 칸은 회원을, 기록 칸은 기록 줄을 거른다.
function _inEvalCross1_(w, S, M, ctx, out) {
  var A = _inAxes_(w), colDims = A.cols, nc = colDims.length, rowDims = A.rows, dims = colDims.concat(rowDims), SEP = '\u0001', TOP = 15;
  var src = A.src, pseudo = A.pseudo, DEF = function (d) { return _inDimDef_(d, src || pseudo); };
  var isMem = function (d) { var x = DEF(d).kind; return x === 'member' || x === 'period'; }, flMem = A.flts.filter(function (f) { return isMem(f.칸); }), flRec = A.flts.filter(function (f) { return !isMem(f.칸); });
  var allD = dims.concat(A.flts.map(function (f) { return f.칸; }));
  var hasEvent = !src && (pseudo === '소그룹' || allD.some(function (d) { return DEF(d).kind === 'event'; })), hasAtt = !src && (pseudo === '출근' || allD.some(function (d) { return DEF(d).kind === 'att'; }));
  var unit = ((hasEvent || hasAtt || src) && (w['세는것'] === '건' || (hasEvent && w['세는것'] === '일지'))) ? w['세는것'] : '명';
  var cnum = _inColNum_(w['세는것'], src), rate = !!src && w['세는것'] === '비율', bad = 0;          // cnum = 기록의 숫자 칸(줄마다), rate = 기록 있는 회원 ÷ 전체 회원
  var num = _inNumSpec_(w['세는것']);          // 숫자 값이면 칸마다 회원(중복 없이)을 모아 두었다가 그 회원들의 숫자를 더하거나 평균 낸다
  if (num && num.key === '출근일수') _inLazy_(S, 'att');          // 건 = 참여 기록 수(출근 기준이면 출근 일수), 일지 = 소그룹 일지 수(중복 없이), 명 = 회원 수
  _inXNeeds_(S, allD);
  var hit = function (f, m, fact) { return _inXLabels_(f.칸, m, fact, ctx, S).indexOf(f.값) >= 0; };
  if (flMem.length) M = M.filter(function (m) { return flMem.every(function (f) { return hit(f, m, null); }); });          // 비율의 분모도 같이 줄어든다
  var inM = {}; M.forEach(function (m) { inM[m.id] = 1; });
  var recs = src ? _inSrcRecs_(S, src, ctx).filter(function (f) { return inM[f.id]; }).map(function (f) { return { m: S.byId[f.id], f: f }; })
    : hasEvent ? ctx.facts.filter(function (f) { return inM[f.id]; }).map(function (f) { return { m: S.byId[f.id], f: f }; })
    : hasAtt ? _inAttCtx_(S, ctx).facts.filter(function (f) { return inM[f.id]; }).map(function (f) { return { m: S.byId[f.id], f: f }; })
    : M.map(function (m) { return { m: m, f: null }; });
  if (flRec.length) recs = recs.filter(function (r) { return flRec.every(function (f) { return hit(f, r.m, r.f); }); });
  var topSet = {}, freqs = {};
  dims.forEach(function (d, di) {          // 값이 많은 기준은 많이 나온 것만 따로 — 열 칸은 15개, 행 칸은 80개(프로그램별 보고에서 '그 외'로 묶이지 않게, 2026-12-15)
    var fr = {}, lim = di < nc ? TOP : 80, who = {};          // 기록을 고르면 많은 순 = 중복 없는 회원 수 순(약물 복용 인원 순위)
    recs.forEach(function (r) { _inXLabels_(d, r.m, r.f, ctx, S).forEach(function (l) { if (src) { var wk = l + SEP + r.m.id; if (who[wk]) return; who[wk] = 1; } fr[l] = (fr[l] || 0) + 1; }); }); freqs[d] = fr;
    if (DEF(d).open) { var ks = Object.keys(fr).sort(function (a, b) { return fr[b] - fr[a]; }).slice(0, lim), t = {}; ks.forEach(function (k) { t[k] = 1; }); topSet[d] = t; }
  });
  var labelsOf = function (d, r) { return _inXLabels_(d, r.m, r.f, ctx, S).map(function (l) { return topSet[d] && !topSet[d][l] ? '그 외' : l; }).filter(function (l, i, a) { return a.indexOf(l) === i; }); };
  var cells = {}, rowT = {}, colT = {}, grand = {}, keysBy = dims.map(function () { return {}; }), rowLabels = {}, colSeen = {};
  var bump = function (store, key, r) {
    if (cnum) { if (r.x != null) (store[key] = store[key] || []).push(r.x); return; }
    if (unit === '건') store[key] = (store[key] || 0) + 1; else (store[key] = store[key] || {})[unit === '일지' ? r.f.sid : r.m.id] = 1;
  };
  var val = function (store, key) {
    var v = store[key];
    if (cnum) {
      var xs = v || []; if (!xs.length) return cnum.agg === '합계' ? 0 : null;
      var t = cnum.agg === '최대' ? Math.max.apply(null, xs) : cnum.agg === '최소' ? Math.min.apply(null, xs) : xs.reduce(function (a, b) { return a + b; }, 0) / (cnum.agg === '평균' ? xs.length : 1);
      return Math.round(t * 10) / 10;
    }
    if (num) return _inNumAgg_(num, v ? Object.keys(v) : [], S, ctx); return v == null ? 0 : unit === '건' ? v : Object.keys(v).length;
  };
  if (cnum) recs.forEach(function (r) { r.x = _inNum_(r.f.v[cnum.col]); if (r.x == null) bad++; });
  recs.forEach(function (r) {
    var per = dims.map(function (d, i) { var ls = labelsOf(d, r); ls.forEach(function (l) { keysBy[i][l] = 1; }); return ls; });
    var cols = nc ? _inCart_(per.slice(0, nc)).map(function (c) { return c.join(SEP); }) : ['합계'], combos = rowDims.length ? _inCart_(per.slice(nc)) : [['전체']];
    cols.forEach(function (cl) { colSeen[cl] = 1; });
    var seenRow = {}, seenCol = {};
    combos.forEach(function (c) {
      var rk = c.join(SEP); rowLabels[rk] = c;
      if (!seenRow[rk]) { seenRow[rk] = 1; bump(rowT, rk, r); }
      cols.forEach(function (cl) { bump(cells, cl + SEP + rk, r); if (!seenCol[cl]) { seenCol[cl] = 1; bump(colT, cl, r); } });
    });
    bump(grand, 'all', r);
  });
  var ordOf = function (d, i) { var o = _inXOrder_(d, Object.keys(keysBy[i]), freqs[d]); if (topSet[d] && keysBy[i]['그 외']) o = o.filter(function (l) { return l !== '그 외'; }).concat(['그 외']); return o; };
  var colOrder = nc ? _inCart_(colDims.map(ordOf)).map(function (c) { return c.join(SEP); }).filter(function (k) { return colSeen[k]; }) : ['합계'];
  var cutC = colOrder.length > 40; if (cutC) colOrder = colOrder.slice(0, 40);          // 열 칸을 둘 넣으면 곱해서 늘어난다 — 40칸까지만
  var rowOrders = rowDims.map(function (d, i) { return ordOf(d, i + nc); });
  var rowKeys = Object.keys(rowLabels).sort(function (a, b) {
    var la = rowLabels[a], lb = rowLabels[b];
    for (var i = 0; i < la.length; i++) { var ia = rowOrders[i] ? rowOrders[i].indexOf(la[i]) : 0, ib = rowOrders[i] ? rowOrders[i].indexOf(lb[i]) : 0; if (ia !== ib) return ia - ib; }
    return 0;
  });
  var cut = rowKeys.length > 80; if (cut) rowKeys = rowKeys.slice(0, 80);
  out.교차 = {
    열이름: colDims[0] || '', 열이름들: colDims, 열라벨: colOrder.map(function (k) { return k.split(SEP); }), 잘림열: cutC, 행이름: rowDims, 열: colOrder.map(function (k) { return k.split(SEP).join(' › '); }), 단위: num ? num.d.u : unit === '일지' ? '회' : unit === '건' && hasAtt ? '일' : '명', 세는것: num ? w['세는것'] : unit, 표시: num ? '인원' : (w['교차표시'] || '인원'), 숫자값: !!num,
    행: rowKeys.map(function (rk) { return { 라벨: rowLabels[rk], 값: colOrder.map(function (cl) { return val(cells, cl + SEP + rk); }), 합계: val(rowT, rk) }; }),
    열합계: colOrder.map(function (cl) { return val(colT, cl); }), 전체: val(grand, 'all'),
    겹침: !num && !cnum && unit !== '건' && (!!src || dims.some(function (d) { return DEF(d).kind === 'event' || DEF(d).multi; })), 잘림: cut
  };
  if (src) {          // 기록을 고른 위젯 — 단위·이름을 기록 기준으로
    var X = out.교차; X.세는것 = w['세는것'];
    if (cnum || rate) { X.단위 = rate ? '%' : ''; X.표시 = '인원'; X.숫자값 = true; X.겹침 = false; }
    else if (!num) X.단위 = unit === '건' ? '건' : '명';
    if (rate) {          // shortcut: 분모는 지금 이용 중인 회원(종결 회원 제외), 연도별로 정확한 분모가 필요해지면 S.M 에 종결 회원과 이용 기간을 넣어 다시 센다
      var memDims = dims.map(function (d) { var k = DEF(d).kind; return k === 'member' || k === 'period'; }), mLab = M.map(function (m) { return dims.map(function (d, i) { return memDims[i] ? labelsOf(d, { m: m, f: null }) : null; }); }), memo = {};
      var den = function (pat) { var k = pat.join(SEP); if (memo[k] != null) return memo[k]; var n = 0; mLab.forEach(function (ls) { if (pat.every(function (p, i) { return p === '*' || !memDims[i] || ls[i].indexOf(p) >= 0; })) n++; }); return (memo[k] = n); };
      var pct = function (a, d) { return d ? Math.round(a / d * 1000) / 10 : 0; }, star = rowDims.map(function () { return '*'; }), starC = colDims.map(function () { return '*'; });
      X.행.forEach(function (r) {
        r.값 = r.값.map(function (a, j) { return pct(a, den(colOrder[j].split(SEP).slice(0, nc).concat(rowDims.length ? r.라벨 : []))); });
        r.합계 = pct(r.합계, den(starC.concat(rowDims.length ? r.라벨 : [])));
      });
      X.열합계 = X.열합계.map(function (a, j) { return pct(a, den(colOrder[j].split(SEP).slice(0, nc).concat(star))); });
      X.전체 = pct(X.전체, den(starC.concat(star)));
    }
    out.값이름 = [rate ? '비율' : cnum ? cnum.col + ' ' + cnum.agg : num ? num.d.label + ' ' + num.agg : unit === '건' ? '건수' : '사람 수'];
    if (bad) out.안내 = cnum.col + ' 숫자를 읽지 못한 줄 ' + bad + '개는 뺐습니다.';
    if (rate) out.안내 = (out.안내 ? out.안내 + ' ' : '') + '비율은 지금 이용 중인 회원 기준입니다.';
    return out;
  }
  out.값이름 = [num ? num.d.label + ' ' + num.agg : unit === '건' ? (hasAtt ? '출근 일수' : '연인원') : unit === '일지' ? '회기 수' : hasEvent ? '실인원' : hasAtt ? '출근한 사람 수' : '회원 수'];
  if (hasAtt || dims.indexOf('출근여부') >= 0 || dims.indexOf('출근횟수') >= 0) { var A = _inLazy_(S, 'att'); if (!A.있음) out.안내 = A.오류 ? '출근 기록을 읽지 못했습니다: ' + A.오류 : '출근 기록(회원근태기록)이 아직 올라오지 않았거나, 근태기기ID 가 연결된 회원이 없습니다.'; }
  return out;
}

// ── 위젯 하나 계산 ────────────────────────────────────────────────────────────────────────
function _inEvalWidget_(w, S, opts) {
  var per = w['기간'] || { from: opts.from, to: opts.to }, ctx = _inCtx_(S, per.from, per.to);
  var kindSel = w['구분'] ? [w['구분']] : (opts.구분 && opts.구분.length ? opts.구분 : null);
  var M = kindSel ? S.M.filter(function (m) { return kindSel.indexOf(m.회원구분) >= 0; }) : S.M;
  var out = { id: w.id, 기간: per, 구분: kindSel || [] };
  if (w['종류'] === 'section') return out;
  if (w['종류'] === 'list') {
    var c = w['명단']; if (c === '취업' || c === '미취업') _inLazy_(S, 'jobs');
    var rows = M.filter(function (m) { return c === '비참여' ? !ctx.joined[m.id] : c === '참여' ? !!ctx.joined[m.id] : c === '취업' ? _inEmployed_(S, m.id) : !_inEmployed_(S, m.id); })
      .map(function (m) { return { 이름: m.이름, 성별: m.성별, 나이: m.나이, 이용구분: m.원문 === '정원외' ? '정원외회원' : (m.원문 || m.회원구분), 이용시작일: m.시작일, 참여횟수: ctx.joined[m.id] || 0 }; })
      .sort(function (a, b) { return String(a.이름).localeCompare(String(b.이름), 'ko'); });
    out.명단 = rows.slice(0, 500); out.개수 = rows.length; return out;
  }
  return _inEvalCross_(w, S, M, ctx, out);
}

// ── 화면 전체(위젯 묶음) 계산 ─────────────────────────────────────────────────────────────
function _inOpts_(o) {
  o = o || {}; var today = _todayYmd_(), isYmd = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); };
  var from = isYmd(o.from) ? o.from : today.slice(0, 4) + '-01-01', to = isYmd(o.to) ? o.to : today; if (from > to) { var t = from; from = to; to = t; }
  var kinds = (o.구분 || []).filter(function (k) { return INSIGHT_KINDS_.indexOf(k) >= 0 || k === '기타'; });
  return { from: from, to: to, 구분: kinds };
}
function _inBoard_(widgets, opts, S) {
  S = S || _inSource_(); opts = _inOpts_(opts);
  var seen = {}; S.M.forEach(function (m) { seen[m.회원구분] = (seen[m.회원구분] || 0) + 1; });
  var keys = INSIGHT_KINDS_.concat(['기타']).filter(function (k) { return seen[k]; });
  var results = {}, errs = {};
  widgets.forEach(function (w) { var e = _inCheck_(w); if (e) { errs[w.id] = e; return; } try { results[w.id] = _inEvalWidget_(w, S, opts); } catch (x) { errs[w.id] = String(x && x.message || x); } });
  return { 버전: INSIGHT_VER_, 갱신: _nowStr_(), 기준일: S.today, 기간: { 시작: opts.from, 끝: opts.to }, 선택: opts.구분, 이용중: S.M.length,
    구분목록: [{ 키: '전체', 인원: S.M.length }].concat(keys.map(function (k) { return { 키: k, 인원: seen[k] }; })), 결과: results, 오류: errs };
}

// ── 위젯 구성 저장('현황위젯' 탭: 키·갱신일시·JSON) — 키 '공용' = 관리자가 정한 공용 화면, 직원ID = 그 직원의 개인 위젯 ───────────────
function _inUserKey_(g) {
  if (g && g.employee && g.employee.직원ID) return String(g.employee.직원ID);
  var w = safe_(whoAmI), em = w && w.email ? String(w.email) : ''; return '관리자:' + em;
}
function _inWSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), INSIGHT_WSHEET_, ['직원ID', '갱신일시', 'JSON']); }
function _inLayoutGet_(key) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(INSIGHT_WSHEET_); if (!sh || sh.getLastRow() < 2) return null;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
  for (var i = 0; i < rows.length; i++) if (String(rows[i][0]) === key) { try { var a = JSON.parse(rows[i][2]); return Array.isArray(a) ? a : null; } catch (e) { return null; } }
  return null;
}
function _inLayoutSave_(key, arr) {
  var sh = _inWSheet_(), json = JSON.stringify(arr), n = sh.getLastRow(), now = _nowStr_();
  if (n >= 2) { var ids = sh.getRange(2, 1, n - 1, 1).getValues(); for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === key) { sh.getRange(i + 2, 2, 1, 2).setNumberFormat('@').setValues([[now, json]]); return; } }
  sh.getRange(n + 1, 1, 1, 3).setNumberFormat('@').setValues([[key, now, json]]);
}
// 옛 위젯 모양(값×기준 방식: card·bar·donut·heat·gbar)은 이 앱에 없다 — 혹시 남아 있으면 걸러 낸다.
function _inUsable_(arr) { return (arr || []).filter(function (w) { return w && IN_CHARTS_.indexOf(w['종류']) >= 0; }); }
function _inSharedWidgets_() { var s = _inUsable_(_inLayoutGet_(INSIGHT_SHARED_)); return s.length ? s : _inDefaultWidgets_(); }
function _inMarkScope_(arr, scope) { return arr.map(function (w) { var o = {}; Object.keys(w).forEach(function (k) { o[k] = w[k]; }); o['범위'] = scope; return o; }); }
function _inSig_(widgets) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(widgets.map(function (w) { var o = {}; Object.keys(w).forEach(function (k) { if (k !== '범위') o[k] = w[k]; }); return o; })))); }

// ── 캐시('현황캐시' 탭): 키 'insight' = 공용 위젯의 기본 조건 결과, 키 '개인:<직원ID>' = 그 직원 개인 위젯의 기본 조건 결과(서명 포함) ─────────────
//   키마다 자기 줄만 바꾼다(2026-12-18 — 예전엔 탭 전체를 지워서 공용을 저장하면 개인 것이 같이 사라지는 모양이었다). 새벽 트리거와 낮의 화면 호출이 겹치지 않게 저장 잠금 안에서.
//   결과는 보는 사람의 권한에 따라 달라지지 않는다(_inSource_·_inEvalWidget_ 에 직원 판정 없음 — 이름이 나가는 '명단'도 모든 직원이 같은 값) — 그래서 새벽에 직원마다 미리 계산해 둘 수 있다.
var INSIGHT_PKEY_ = '개인:';
function _inSheet_() { return _ensureSheet_(_ss_('개별지원_SS_ID'), INSIGHT_SHEET_, ['키', '순번', '갱신일시', 'JSON']); }
// map = { 키: 데이터 }. prune(키 하나를 받아 지울지 답하는 함수, 선택)는 map 에 없는 옛 줄을 정리할 때. 잠금을 못 잡으면 저장하지 않는다(캐시일 뿐).
function _inSaveMany_(map, prune) {
  var sh = _inSheet_(), lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return false; }
  try {
    var last = sh.getLastRow(), keep = last >= 2 ? sh.getRange(2, 1, last - 1, 4).getValues().filter(function (r) { var k = String(r[0]); return !(k in map) && !(prune && prune(k)); }) : [];
    var CH = 40000, add = [];
    Object.keys(map).forEach(function (k) {
      var s = JSON.stringify(map[k]), n = 0;
      for (var i = 0; i < s.length; i += CH) add.push([k, ++n, map[k].갱신, s.slice(i, i + CH)]);
    });
    var rows = keep.concat(add).map(function (p) { return p.map(String); });
    if (last >= 2) sh.getRange(2, 1, last - 1, 4).clearContent();
    if (rows.length) {
      if (sh.getMaxRows() < rows.length + 1) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 1 - sh.getMaxRows());
      sh.getRange(2, 1, rows.length, 4).setNumberFormat('@').setValues(rows);
    }
    return true;
  } finally { lock.releaseLock(); }
}
function _inSave_(data, key) { var m = {}; m[key || 'insight'] = data; return _inSaveMany_(m); }
function _inLoad_(key) {
  key = key || 'insight';
  var sh = _ss_('개별지원_SS_ID').getSheetByName(INSIGHT_SHEET_); if (!sh || sh.getLastRow() < 2) return null;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().filter(function (r) { return String(r[0]) === key; }).sort(function (a, b) { return Number(a[1]) - Number(b[1]); });
  if (!v.length) return null;
  try { var d = JSON.parse(v.map(function (r) { return r[3]; }).join('')); return d && d.버전 === INSIGHT_VER_ && d.결과 ? d : null; } catch (e) { return null; }          // 예전 모양의 캐시는 버린다
}
function _inCustom_(o) { return !!(o && (o.from || o.to || (o.구분 && o.구분.length))); }

// ── 화면이 부르는 함수 ──────────────────────────────────────────────────────────────────────
// 이 직원이 볼 화면 = 공용 위젯 + 내 위젯. 조건이 기본(올해·전체)이면 공용 위젯은 새벽에 계산해 둔 값(구성이 그대로일 때)을 읽고, 내 위젯만 그 자리에서 계산한다. force = [지금 다시 계산].
function getInsightBoard(opts, force) {
  var g = _requireStaff_(), key = _inUserKey_(g), isAdmin = !!g.superAdmin;
  var shared = _inMarkScope_(_inSharedWidgets_(), '공용'), mineSaved = _inLayoutGet_(key), mine = _inMarkScope_(_inUsable_(mineSaved), '개인'), widgets = shared.concat(mine);
  var plain = !_inCustom_(opts), sig = _inSig_(shared), cached = plain ? _inLoad_() : null, out, note = '';
  var young = function (c) { var age = c && c.갱신 ? new Date().getTime() - new Date(String(c.갱신).replace(' ', 'T') + '+09:00').getTime() : Infinity; return age < 5 * 60 * 1000; };
  if (cached && cached.서명 !== sig) cached = null;
  if (cached && force) { if (young(cached)) note = '5분 안에 계산한 결과라 그대로 보여 드립니다.'; else cached = null; }
  // 내 위젯도 같은 방식: 새벽에(또는 그날 처음 열 때) 계산해 둔 결과가 있고 내 위젯 구성(서명)과 기준일이 같으면 그것을 쓴다. 위젯을 저장하면 서명이 바뀌어 저절로 안 쓰인다.
  var mineKey = INSIGHT_PKEY_ + key, mineSig = mine.length ? _inSig_(mine) : '', mineC = plain && mine.length ? _inLoad_(mineKey) : null;
  if (mineC && (mineC.서명 !== mineSig || mineC.기준일 !== _todayYmd_())) mineC = null;
  if (mineC && force && !young(mineC)) mineC = null;
  var saveMine = function (b) {
    var o = { 버전: b.버전, 갱신: b.갱신, 기준일: b.기준일, 기간: b.기간, 선택: b.선택, 이용중: b.이용중, 구분목록: b.구분목록, 서명: mineSig, 결과: {}, 오류: {} };
    mine.forEach(function (w) { if (b.결과[w.id]) o.결과[w.id] = b.결과[w.id]; if (b.오류[w.id]) o.오류[w.id] = b.오류[w.id]; });
    _inSave_(o, mineKey);
  };
  if (cached) {
    var extra = !mine.length ? { 결과: {}, 오류: {} } : mineC || _inBoard_(mine, null);
    if (mine.length && !mineC && plain) saveMine(extra);
    cached.결과 = Object.assign({}, cached.결과, extra.결과); cached.오류 = Object.assign({}, cached.오류, extra.오류); out = cached;
  } else {
    out = _inBoard_(widgets, opts);
    if (plain) {
      var sharedOnly = { 버전: out.버전, 갱신: out.갱신, 기준일: out.기준일, 기간: out.기간, 선택: out.선택, 이용중: out.이용중, 구분목록: out.구분목록, 서명: sig, 결과: {}, 오류: {} };
      shared.forEach(function (w) { if (out.결과[w.id]) sharedOnly.결과[w.id] = out.결과[w.id]; if (out.오류[w.id]) sharedOnly.오류[w.id] = out.오류[w.id]; });
      _inSave_(sharedOnly);
      if (mine.length) saveMine(out);
    }
  }
  out.위젯 = widgets; out.개인설정 = !!(mineSaved && mineSaved.length); out.관리자 = isAdmin; if (note) out.안내 = note;
  return out;
}
// 위젯 구성 저장 — payload = { 공용: [...](관리자만 보낼 수 있음), 개인: [...] }. 보내는 쪽은 그 목록 전체를 보낸다.
function saveInsightWidgets(payload) {
  var g = _requireStaff_(); payload = payload || {};
  var check = function (list, label) {
    if (!Array.isArray(list) || list.length > 80) return { message: label + ' 위젯은 80개까지 둘 수 있습니다.' };
    var used = {}, clean = list.map(function (w) { return _inCleanWidget_(w, used); });
    for (var i = 0; i < clean.length; i++) { var e = _inCheck_(clean[i]); if (e) return { message: '“' + (clean[i].제목 || '위젯 ' + (i + 1)) + '”: ' + e }; }
    return { clean: clean };
  };
  if (payload.공용 != null) {
    if (!g.superAdmin) return { success: false, message: '공용 화면은 관리자만 바꿀 수 있습니다.' };
    var s = check(payload.공용, '공용'); if (s.message) return { success: false, message: s.message };
    _inLayoutSave_(INSIGHT_SHARED_, s.clean);
  }
  if (payload.개인 != null) {
    var m = check(payload.개인, '내'); if (m.message) return { success: false, message: m.message };
    _inLayoutSave_(_inUserKey_(g), m.clean);
  }
  var shared = _inMarkScope_(_inSharedWidgets_(), '공용'), mine = _inMarkScope_(_inUsable_(_inLayoutGet_(_inUserKey_(g))), '개인');
  return { success: true, 위젯: shared.concat(mine) };
}
// 위젯 하나(편집 중인 것)만 계산 — 미리보기·저장 직후 갱신용
function getInsightWidgetResult(widget, opts) {
  _requireStaff_(); var w = _inCleanWidget_(widget, {}), e = _inCheck_(w); if (e) return { success: false, message: e };
  return { success: true, 위젯: w, 결과: _inEvalWidget_(w, _inSource_(), _inOpts_(opts)) };
}
// 설정 창이 여는 기록별 칸 목록 — 시트에 실제로 있는 칸만, 짧은 글자 칸은 고를 값(40개까지)도 같이. 편집 창을 열 때 한 번만 부른다(첫 화면은 안 늦춘다).
function getInsightSources() {
  _requireStaff_();
  var cache = CacheService.getScriptCache(), hit = cache.get('insSrc1'); if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var S = { today: _todayYmd_(), byId: {}, lazy: {} };
  _rows_(_memberSheet_()).forEach(function (r) { if (r['회원ID'] && _isActive_(r['이용상태'])) S.byId[String(r['회원ID'])] = 1; });
  var out = Object.keys(IN_SRC_).map(function (key) {
    var def = IN_SRC_[key], sh = def.load ? null : _ss_('개별지원_SS_ID').getSheetByName(def.sheet), head = {};
    if (def.load) def.cols().forEach(function (c) { head[c[0]] = 1; });
    if (sh && sh.getLastColumn()) sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].forEach(function (h) { head[String(h).trim()] = 1; });
    var rows = def.load || (sh && sh.getLastRow() > 1) ? _inSrcRows_(S, key) : [];
    var cols = def.cols().filter(function (c) { return head[c[0]] || IN_MADE_COLS_[c[0]]; }).map(function (c) {
      var o = { k: c[0], 종류: c[1] };
      if (c[1] === 't') {
        var seen = {}, list = []; rows.forEach(function (r) { var v = String(r.v[c[0]] == null ? '' : r.v[c[0]]); if (v && !seen[v]) { seen[v] = 1; list.push(v); } });
        if (list.length <= 40 && list.every(function (v) { return v.length <= 30; })) o.값들 = list.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
      }
      return o;
    });
    return { 키: key, 이름: def.label, 기간: def.per, 줄수: rows.length, 칸: cols };
  });
  try { cache.put('insSrc1', JSON.stringify(out), 600); } catch (e) {}
  return out;
}
function 동기화_현황대시보드() {
  _ownerOnly_(arguments[0]);
  if (_migPending_()) return;
  if (_empLinkGate_()) return;          // 직원ID가 인사·회계와 어긋나 있으면 쉰다(13_emp_align.js)
  var t0 = Date.now(), S = _inSource_(), shared = _inMarkScope_(_inSharedWidgets_(), '공용'), b = _inBoard_(shared, null, S); b.서명 = _inSig_(shared); _inSave_(b);
  safe_(_cdsRebuild_);          // 같은 새벽 트리거에서 문서함 '완료' 탭 요약도 다시 만든다(92_inbox_done.js — 새 트리거 설치 필요 없음)
  var pn = safe_(function () { return _inNightlyPersonal_(S, t0); });          // 개인 위젯을 저장한 직원마다 기본 조건 결과도 미리 계산(회원 자료는 위에서 읽은 것을 같이 쓴다)
  Logger.log('현황 대시보드 계산 완료 — 이용중 ' + b.이용중 + '명, 공용 위젯 ' + shared.length + '개, 개인 위젯 ' + JSON.stringify(pn)); return { ok: true, 이용중: b.이용중, 개인: pn };
}
// '현황위젯' 탭의 직원별 줄마다 개인 위젯 결과(기본 조건)를 계산해 '현황캐시' 에 '개인:<키>' 로 저장. 트리거 한도(6분)를 넘기지 않게 4분 안에서만 — 남은 직원은 그날 처음 열 때 계산한다.
function _inNightlyPersonal_(S, t0) {
  var sh = _ss_('개별지원_SS_ID').getSheetByName(INSIGHT_WSHEET_), done = {}, skipped = 0, timeUp = false;
  var rows = sh && sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues() : [];
  for (var i = 0; i < rows.length; i++) {
    var k = String(rows[i][0]); if (!k || k === INSIGHT_SHARED_) continue;
    if (Date.now() - t0 > 240000) { timeUp = true; skipped++; continue; }
    var arr = null; try { arr = JSON.parse(rows[i][2]); } catch (e) {}
    var mine = _inMarkScope_(_inUsable_(arr), '개인'); if (!mine.length) continue;
    var b = _inBoard_(mine, null, S);
    done[INSIGHT_PKEY_ + k] = { 버전: b.버전, 갱신: b.갱신, 기준일: b.기준일, 기간: b.기간, 선택: b.선택, 이용중: b.이용중, 구분목록: b.구분목록, 서명: _inSig_(mine), 결과: b.결과, 오류: b.오류 };
  }
  // 시간이 모자라 건너뛴 직원이 있으면 옛 개인 캐시 줄을 지우지 않는다(어차피 기준일이 달라 안 쓰이지만 다시 계산하기 전까지 그대로 둔다)
  _inSaveMany_(done, timeUp ? null : function (k) { return k.indexOf(INSIGHT_PKEY_) === 0 && !(k in done); });
  return { 계산: Object.keys(done).length, 건너뜀: skipped };
}
function 시작_현황대시보드자동계산() {
  _ownerOnly_(arguments[0]);
  var removed = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === '동기화_현황대시보드') { ScriptApp.deleteTrigger(t); removed++; } });
  ScriptApp.newTrigger('동기화_현황대시보드').timeBased().everyDays(1).atHour(6).create();
  Logger.log('매일 새벽 6시대에 회원·서비스 현황(공용 화면)을 계산하는 트리거를 만들었습니다(이전 ' + removed + '개 교체).');
}
