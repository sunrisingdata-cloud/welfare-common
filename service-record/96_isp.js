// ============================================================================
// ISP 5탭 (§6) — 초기면담 · 재사정 · 월별기록 · 중간평가 · 연말평가
//   공통: 회원정보(이름·성별·나이·질환 등)는 시트에 저장하지 않고 회원ID만 저장,
//         화면·PDF 시점에 회원기초정보를 조회해 채운다.
//   ★ 목표는 재사정 하위가 아니라 독립 "목표관리" 시트. 수정 시 덮어쓰지 않고
//      기존 행 비활성화 + 새 행 추가(이력 보존). 월별기록·중간평가·연말평가가 참조.
//
//   화면 항목은 실제 양식(재사정·중간평가·월별기록·연말평가·초기면담 PDF)에 맞춰 구성.
//   회원 기본정보(성명·성별·생년월일·주소·연락처 등)는 시트에 저장 안 하고 회원ID로 조회.
// ============================================================================

var _ISP_공통_ = ['일지ID', '라벨', '회원ID', '회원명', '작성자', '작성자명'];
var _ISP_결재_ = ['결재JSON', '결재상태', 'PDF_URL', '생성일시'];

// 목표 '순위' 칸 = 욕구영역 (취업·주거 등, 우선순위 숫자 아님).
var 목표영역_LIST = _listOverride_('욕구영역', ['증상관리', '일상과제, 스트레스 관리', '대인관계', '자기관리', '건강관리',
  '학업', '평생교육', '여가문화', '종교', '취업', '주거', '금전관리', '권익옹호']);

// 월별기록 활동소감 4문항 (실제 양식)
var 활동소감_문항 = [
  { label: '1) 이번 달 부서활동과 일중심일과에 대한 소감을 작성해주세요.', guide: '예. 가장 기억에 남는 일, 이유. 일중심의일과 데이터 참조' },
  { label: '2) 이번 달 소그룹 활동에 대한 소감을 작성해주세요.', guide: '예. 가장 기억에 남는 활동, 이유. 소그룹활동 데이터 참조' },
  { label: '3) 이번 달 ' + _instName_() + '에서 직원 또는 회원과의 관계에 대한 소감을 작성해주세요.', guide: '예. 좋았던 점, 의미 있었던 점' },
  { label: '4) 이번 달 ' + _instName_() + ' 활동에서 아쉬웠던 점은 무엇인가요?', guide: '' }
];
function _sec_(t, guide) { return guide ? { t: 'section', k: t, guide: guide } : { t: 'section', k: t }; }
// 작은 제목(1) 2) …) — 저장하지 않는다. guide 는 화면에만 보이는 안내(빨간 글씨, PDF 에는 안 나옴).
function _sub_(t, guide) { return guide ? { t: 'sub', k: t, guide: guide } : { t: 'sub', k: t }; }
// 2026-11-02 양식 개편(사용자 docx 기준): 필드의 guide = 양식의 빨간 글씨 → 앱 화면에만 보이고 PDF 에는 나오지 않는다.
//   ver: 'v1'|'v2' — 월별기록은 2026년 11월 기록부터 V2 양식(_mrVer_). appOnly: 화면 전용(PDF 양식에 넣지 않음). legacy: 값이 있을 때만 보이는 옛 칸.
var 감정_LIST = ['기쁜', '즐거운', '설레는', '뿌듯한', '활기찬', '평온한', '감사한', '친밀한', '홀가분한', '담담한',
  '불안한', '답답한', '짜증스러운', '화난', '억울한', '슬픈', '외로운', '지친', '무기력한', '막막한'];
var 아쉬운점_LIST = ['컨디션', '동기·의욕', '사람 관계', '개인 사정', '지원 부족', '기타', '아쉬운 점 없음'];          // 저장 값은 짧은 이름(쉼표 없이) — 설명은 아래 _DESC
var 아쉬운점_DESC = { 컨디션: '신체 건강, 증상, 수면·피로 등', '동기·의욕': '적극성, 집중, 시작의 어려움 등', '사람 관계': '대화·친밀감 부족, 다가가기 어려움, 갈등 등',
  '개인 사정': '취업·근무, 병원, 가족, 이사, 경제 상황 등', '지원 부족': '원하는 프로그램·업무, 직원과 대화할 시간, 안내·정보, 공간·물품 등', 기타: '직접 입력' };
// 월별기록 양식 판(V1: 2026년 10월까지 / V2: 2026년 11월부터). 연도·월은 기록연도·기록월(없으면 기록일)로 본다.
//   2026-11-04: 새 양식(V2)을 10월 기록부터 쓰되, 이미 써 둔 10월 기록은 예전 양식(V1) 그대로 둔다 — 저장할 때 '양식판' 열에 v1/v2 를 적어 두고 그 값을 우선한다.
//   '양식판' 이 없는 기록(이 기능 전에 저장한 것)은 옛 규칙(11월부터 V2)으로 본다. 새로 쓰는 기록의 판은 _mrVerNew_(10월부터 V2).
function _mrVerNew_(data) {
  data = data || {};
  var y = Number(data.기록연도) || new Date().getFullYear(), m = Number(data.기록월) || (new Date().getMonth() + 1);
  return (y > 2026 || (y === 2026 && m >= 10)) ? 'v2' : 'v1';
}
function _mrVer_(row) {
  row = row || {};
  var fixed = String(row['양식판'] || '').toLowerCase();
  if (fixed === 'v1' || fixed === 'v2') return fixed;
  var y = Number(row['기록연도']) || Number(String(_ymd_(row['기록일']) || '').slice(0, 4)) || new Date().getFullYear();
  var m = Number(row['기록월']) || Number(String(_ymd_(row['기록일']) || '').slice(5, 7)) || (new Date().getMonth() + 1);
  return (y > 2026 || (y === 2026 && m >= 11)) ? 'v2' : 'v1';
}
// 중간평가 PDF 양식판(2026-12-03): 2026년 중간평가는 예전 양식(직원 피드백 한 칸)으로 이미 진행했으므로 예전 양식으로, 2027년 평가부터 새 양식(객관·사정·지원 계획 세 칸).
//   행에 '양식판' 이 v1/v2 로 적혀 있으면 그것이 우선. 없으면 평가연도(없으면 평가일의 해)로 판정.
function _meVer_(row) {
  row = row || {};
  var fixed = String(row['양식판'] || '').toLowerCase();
  if (fixed === 'v1' || fixed === 'v2') return fixed;
  var y = Number(row['평가연도']) || Number(String(_ymd_(row['평가일']) || '').slice(0, 4)) || new Date().getFullYear();
  return y > 2026 ? 'v2' : 'v1';
}

var _SIG_CODES_ = ['월별기록', '재사정', '중간평가', '연말평가'];
var _SIG_COLS_ = ['회원서명', '직원서명', '회원서명방식', '서명불가사유', '회원서명일시', '서명입회직원', '서명내용해시', '서명보유'];          // 서명보유(2026-11-18) = '회원·직원'/'회원'/'직원'/'없음' — 목록이 서명 그림을 읽지 않고도 서명 여부를 알게 하는 칸

var ISP_TYPES_STANDARD = {
  // ── 초기면담지 (I. 정보수집: 개인신상/병력/물질·자살/개인력/가족력) ──
  초기면담: {
    code: '초기면담', 명: '초기면담일지', prefix: 'IM', sheet: '초기면담',
    dateKey: '면담일', 라벨: '{회원명}_초기면담_{yyyymmdd}', 결재상한: '원장',          // 2026-10-27 사용자 확인: 초기면담은 원장까지 결재
    fields: [
      { k: '면담일', t: 'date', req: true }, { k: '회원명', t: 'member', req: true },
      _sec_('1. 개인신상'),
      { k: '회원기본정보', t: 'memberinfo' },   // 화면 전용(저장 안 함) — 회원 기본정보의 성별·생년월일·주소를 보여준다
      { k: '함께방문한사람', t: 'text' },
      { k: '전화번호', t: 'text', ph: '010-0000-0000 형식으로 기록' }, { k: '긴급연락처', t: 'text', ph: '010-0000-0000 형식으로 기록' },
      { k: '신체질환', t: 'text' },
      { k: '진단명', t: 'text' }, { k: '장애등록여부', t: 'select', opts: ['등록', '미등록', '신청중', '해당없음'] },
      { k: '장애정도', t: 'select', opts: ['심한 장애', '심하지 않은 장애', '해당없음'], label: '장애정도 (등록인 경우)' },          // 2026-10-27 '중증·경증' 용어를 쓰지 않는다(장애 정도가 심한/심하지 않은 장애로 구분)
      { k: '병원명', t: 'text' },
      { k: '외래빈도', t: 'radio', opts: ['주 2회 이상', '주 1회', '2주에 1회', '월 1회', '2~3개월에 1회', '비정기적'] },
      { k: '복용약물', t: 'meds' },
      { k: '학력', t: 'radio', other: true, opts: ['중졸 이하', '고졸', '대학(재직/중퇴)', '대졸', '대학원(석사)', '대학원(박사)', '기타'] },
      { k: '결혼상태', t: 'select', opts: ['미혼', '기혼', '이혼', '사별', '별거', '재혼', '기타'] },
      { k: '경제력', t: 'select', opts: ['상', '중', '하', '국민기초생활수급권자'] },
      { k: '주거상황', t: 'radio', other: true, opts: ['가족과 동거', '혼자 거주', '공동생활가정', '기타'], label: '주거상황 (동거인)' },          // 2026-11-02 주거상황·동거인은 같은 내용이라 하나로
      { k: '주거형태', t: 'radio', other: true, opts: ['자가', '전월세', '영구임대', '공동생활가정', '자립생활주택', '자립지원주택', '기타'], label: '주거 형태' },          // 주택형태는 쓰지 않는다 — 예전 값은 아래 legacy 칸과 PDF 에서 주거 형태로 보여 준다
      { k: '주택형태', t: 'text', legacy: true, label: '주택형태 (예전 기록 — 주거 형태로 옮겨 적어 주세요)' },
      { k: '주보호자', t: 'checks', other: true, opts: ['모', '부', '형제자매', '기타'], label: '가족구성원' }, { k: '의뢰경위', t: 'textarea' },          // 2026-11-10 이름을 '가족구성원'으로 바꾸고 모·부·형제자매·기타(직접 입력) — 2026-12-02 중복 선택(체크)으로(저장 열 이름은 예전 '주보호자' 그대로 — 기존 기록·양식 토큰 호환)
      _sec_('2. 병력'),
      { k: 'Onset시기', t: 'onset', label: 'Onset 시기' },   // 년(4자리) 입력 → 회원 생년월일로 '만 N세' 자동 계산
      _sub_('전구기 (주요 스트레스 요인 및 달라진 모습)'),
      { k: '전구기시작시기', t: 'text', label: '시작 시기' },
      { k: '전구기촉발사건', t: 'textarea', label: '촉발 스트레스 사건' },
      { k: '전구기일상변화', t: 'textarea', label: '일상생활의 변화 (수면·식사·행동, 대인관계 등)' },
      { k: '전구기', t: 'textarea', label: '전구기 (예전 기록)', legacy: true },          // 2026-11-04 위 세 칸으로 나눔 — 예전에 한 칸으로 쓴 글은 있을 때만 보인다
      { k: '첫치료시기', t: 'text', label: '첫 치료 시기' },
      { k: '입원력', t: 'admissions', guide: '첫 입원, 마지막 입원에 대한 정보는 필수 입력하도록 하며, 중간 입원력은 확인되는 정보 안에서 입력하세요. (입원 시기는 년·월까지 입력)' },
      { k: '총입원횟수', t: 'count', unit: '회', label: '총 입원 횟수', guide: '(입원력 건수로 자동 계산 · 입원력을 다 적지 못했으면 숫자를 직접 고치세요)' },
      { k: '재발유발요인', t: 'textarea', label: '재발 유발 요인 및 패턴', ph: '단약, 계절 변화, 스트레스 요인 등' },
      { k: '재발전조증상', t: 'textarea', label: '재발 전조 증상', ph: '수면패턴 변화, 과민함, 감정기복 심화, 인상착의 변화 등' },
      { k: '보호요인및지지체계', t: 'textarea', label: '보호요인 및 지지체계', ph: '가족, 친구, 약물, 취미, 종교, 지역사회기관 등' },
      { k: '병식수준', t: 'radio', opts: ['1단계: 완전한 부정', '2단계: 약간의 인식과 부정', '3단계: 인식 시작', '4단계: 치료 협조', '5단계: 자기 관리', '6단계: 정서적 통찰'], label: 'Insight Level' },
      { k: '약물순응도', t: 'radio', opts: ['완전 이행', '대체로 이행', '간헐적 복용', '불량'], label: '약물 순응도' },
      _sec_('3. 물질장애 및 행위중독 / 자살시도력'),
      // 2026-11-04 구조 수정: 각 항목 유/무 체크 → '유'일 때만 상세 내용, 전반적 평가는 고/중/저/해당없음 → 고·중·저일 때만 구체적인 내용. when = 이 값이 아닐 때만 보인다.
      { k: '자살시도력', t: 'radio', opts: ['유', '무'], label: '자살시도력' },
      { k: '자살시도력내용', t: 'textarea', label: '자살시도력 — 상세 내용', when: { k: '자살시도력', not: ['', '무'] } },
      { k: '자살사고', t: 'radio', opts: ['유', '무'], label: '자살사고' },
      { k: '자살사고내용', t: 'textarea', label: '자살사고 — 상세 내용', when: { k: '자살사고', not: ['', '무'] } },
      { k: '자살계획', t: 'radio', opts: ['유', '무'], label: '자살계획' },
      { k: '자살계획내용', t: 'textarea', label: '자살계획 — 상세 내용', when: { k: '자살계획', not: ['', '무'] } },
      { k: '자살사고및계획', t: 'radio', opts: ['유', '무'], label: '자살사고 및 계획 (예전 기록)', legacy: true },
      { k: '자살사고및계획내용', t: 'textarea', label: '자살사고 및 계획 — 내용 (예전 기록)', legacy: true },
      { k: '물질장애및행위중독', t: 'radio', opts: ['유', '무'], label: '물질장애 및 행위중독' },
      { k: '물질장애및행위중독내용', t: 'textarea', label: '물질장애 및 행위중독 — 상세 내용', when: { k: '물질장애및행위중독', not: ['', '무', '해당없음'] } },
      { k: '자살위험도', t: 'radio', opts: ['고', '중', '저', '해당없음'], label: '자살위험도에 관한 전반적인 평가' },
      { k: '자살위험도평가', t: 'textarea', label: '자살위험도 — 구체적인 내용', when: { k: '자살위험도', not: ['', '해당없음'] } },
      _sec_('4. 개인력'),
      // 2026-12-02 개인력 7개 항목 — 제목을 누르면 안내(*)와 예시(ex.)가 펼쳐진다(tip). 성인기 적응 수준 추가.
      { k: '가족구성형제관계', t: 'textarea', label: '가족 구성 / 형제 관계', tip: { note: '부모·형제 관계, 출생 순위 등', ex: '1남 1녀 중 막내로 태어남.' } },
      { k: '주요양육환경', t: 'textarea', label: '주요 양육 환경', tip: { note: '주 양육자, 양육태도, 주거환경, 경제상황 등', ex: '맞벌이 부모 대신 조부모 손에 자랐으며, 엄격한 분위기였음.' } },
      { k: '학령기적응수준', t: 'textarea', label: '학령기 적응 수준', tip: { note: '초중고 시절 학습 / 학교생활 / 또래관계 등', ex: '중학교 때 전학 후 또래관계에 다소 어려움이 있었으나 무난히 졸업함.' } },
      { k: '성인기적응수준', t: 'textarea', label: '성인기 적응 수준', tip: { note: '대학생활 / 군복무 / 결혼 및 독립 여부 등', ex: '대학 졸업 후 현역 군복무를 마쳤으며, 30세에 결혼하여 현재 배우자 및 자녀 1명과 거주 중임.' } },
      { k: '직업력경제활동', t: 'textarea', label: '직업력 / 경제활동 상태 (현재 또는 최근 기준)', tip: { note: '직업력의 경우 구직경로, 연도, 나이를 포함', ex: '2022년(27세) 지인 추천으로 중소기업 사무직 입사 후 현재 재직 중.' } },
      { k: '주요생애스트레스사건', t: 'textarea', label: '주요 생애 스트레스 사건', tip: { note: '가장 영향력 컸던 사건 위주 1~2개', ex: '20대 초반 부친의 사업 실패로 인한 경제적 위기 경험.' } },
      { k: '문제상황대처방식', t: 'textarea', label: '문제상황 대처방식', tip: { note: '회피/공격/감정/억제/물질의존 및 중독/도움요청 등', ex: '힘든 일이 생기면 혼자 참고 회피하다가 한계에 다다르면 주변에 도움을 요청함.' } },
      _sec_('5. 가족력'),
      { k: '가족력', t: 'family' },
      { k: '정신과적가족력유무', t: 'radio', opts: ['유', '무'], label: '정신과적 가족력' },
      { k: '정신과적가족력대상', t: 'text', label: '정신과적 가족력 대상', when: { k: '정신과적가족력유무', not: ['', '무'] } },
      { k: '정신과적가족력진단', t: 'text', label: '정신과적 가족력 진단명', when: { k: '정신과적가족력유무', not: ['', '무'] } },
      { k: '정신과적가족력', t: 'textarea', label: '정신과적 가족력 (예전 기록)', legacy: true },
      { k: '가족체계특성요약', t: 'textarea', label: '가족체계 및 특성 요약', guide: '부모체계, 형제체계 중 회원에게 명확히 영향(긍/부)을 미치는 과거 또는 현재 관계 요약 정리하여 기술' }
    ]
  },
  // ── 재사정 기록지 ──
  재사정: {
    code: '재사정', 명: '재사정', prefix: 'RA', sheet: '재사정',
    dateKey: '재사정일', 라벨: '{회원명}_재사정_{yyyymmdd}', 결재상한: '원장', 목표: '생성',
    fields: [
      { k: '재사정일', t: 'date', req: true }, { k: '회원명', t: 'member', req: true },
      _sec_('1. 나의 강점과 도움이 필요한 점', '작성 지침: 자기점검 보드를 보고 각 영역별 자신의 강점과 도움이 필요한 점을 서술하세요. 기록 형식은 하이픈 기호(-)를 사용하여 간결하게 서술하며, \u2018ICF 키워드 : 내용 서술식\u2019으로 3개 이내 작성합니다. (예. 기본적인 경제적 거래 : 필요할 때 마트에 가서 스스로 물품을 구입한다.) \u2018나\u2019와 \u2018진단\u2019은 회원 정보에서 자동으로 채워지며 직접 고칠 수 있습니다.'),
      { k: '나', t: 'textarea', label: '나' },
      { k: '활동과참여_강점', t: 'textarea', label: '활동과 참여 — 강점' },
      { k: '활동과참여_도움필요', t: 'textarea', label: '활동과 참여 — 도움필요' },
      { k: '환경요인_촉진요인', t: 'textarea', label: '환경요인 — 긍정요인' },
      { k: '환경요인_방해요인', t: 'textarea', label: '환경요인 — 부정요인' },
      { k: '정신건강_강점', t: 'textarea', label: '정신건강 — 강점' },
      { k: '정신건강_도움필요', t: 'textarea', label: '정신건강 — 도움필요' },
      { k: '진단', t: 'textarea', label: '진단' },
      _sec_('2. 내가 디자인하고 싶은 삶의 모습'),
      { k: '삶의목표', member: true, t: 'textarea', label: '', guide: '나는 어떤 사람으로 살아가고 싶나요? 내가 중요하게 생각하는 삶의 모습, 태도, 관계 등을 자유롭게 기술해주세요.' },
      _sec_('3. 클럽하우스에서 나의 회복에 도움이 된다고 생각하는 요인은 무엇인가요?', '(중복체크 가능)'),
      { k: '회복요인', member: true, t: 'checks', other: true, label: '',
        opts: ['관계', '일중심의일과', '자율성', '공간', '소그룹활동', '취업', '기타'] },
      _sec_('4. 올해의 목표 및 계획', '우선 순위에 따라 \u201c욕구-목표-계획\u201d을 작성해주세요. 1~3순위까지 작성을 권장드리며, 필요 시 최대 5순위까지 가능합니다. 욕구는 <보기>를 참고하여 작성해주세요.'),
      { k: '목표', t: 'goals' },
      _sec_('서명'),
      { k: '서명', t: 'signature' }
    ]
  },
  // ── 월별기록지 ──
  월별기록: {
    code: '월별기록', 명: '월별기록', prefix: 'MR', sheet: '월별기록',
    dateKey: '기록일', 라벨: '{회원명}_월별기록_{yyyymm}', 결재상한: '', 목표: '월간', 결재없음: true,          // 2026-10-31 결재 없음(연말평가와 같이 서명으로 완료) — 사용자 결정, 예전엔 팀장 결재
    fields: [
      { k: '기록월', t: 'select', opts: ['2', '3', '4', '5', '6', '8', '9', '10', '11'], req: true },
      { k: '회원명', t: 'member', req: true },
      { k: '기록일', t: 'date' },
      { k: '만남방식', t: 'radio', opts: ['대면', '유선', '무응답'], label: '만남 방식', ver: 'v2', guide: '* 대면 원칙, 유선 3회 이상, 무응답 가능 (무응답이면 회원이 쓰는 칸은 비워도 저장됩니다)' },
      { k: '구분', t: 'categories', label: '구분 (자동 판정 — 회원 변화 기록의 취업기록·주거이력과 나이로 정해집니다)' },
      _sec_('1. ' + _instName_() + ' 활동 소감'),
      // V1 (2026년 10월까지)
      { k: '활동소감1', t: 'textarea', ver: 'v1', label: 활동소감_문항[0].label, guide: 활동소감_문항[0].guide },
      { k: '활동소감2', t: 'textarea', ver: 'v1', label: 활동소감_문항[1].label, guide: 활동소감_문항[1].guide },
      { k: '활동소감3', t: 'textarea', ver: 'v1', label: 활동소감_문항[2].label, guide: 활동소감_문항[2].guide },
      { k: '활동소감4', t: 'textarea', ver: 'v1', label: 활동소감_문항[3].label, guide: 활동소감_문항[3].guide },
      // V2 (2026년 11월부터)
      Object.assign(_sub_('1) 전반적인 소감'), { ver: 'v2' }),
      { k: '감정', t: 'emotions', ver: 'v2', opts: 감정_LIST, min: 3, max: 10, member: true,
        label: '(1) 이번 달 전반적인 감정 상태는 어땠나요?', guide: '(3~10개 선택)' },
      { k: '주요감정상황', t: 'textarea', ver: 'v2', member: true,
        label: '(2) 선택한 감정 중 주로 느낀 감정과 어떤 상황에서 그러한 감정을 느꼈는지 적어주세요.', guide: '예) 뿌듯한 : 처음으로 맡은 업무를 스스로 마무리 했을 때' },
      Object.assign(_sub_('2) 관계'), { ver: 'v2' }),
      { k: '관계만족', t: 'scale10', min: 0, ver: 'v2', member: true, label: '(1) 이번 달 ' + _instName_() + ' 사람들과의 관계에 만족한다.', low: '전혀 만족하지 않는다', high: '매우 만족한다' },
      { k: '관계만족이유', t: 'textarea', ver: 'v2', member: true, label: '(2) 그렇게 점수를 준 이유는 무엇인가요? 떠오르는 사람과의 순간이 있다면 함께 적어주세요.', guide: '(좋았던, 불편했던)' },
      Object.assign(_sub_('3) 자발적 참여'), { ver: 'v2' }),
      { k: '자발적참여', t: 'scale10', min: 0, ver: 'v2', member: true, label: '(1) 이번 달 나는 ' + _instName_() + ' 활동에 내 의지로 참여했다.', guide: '(출근, 일중심의일과, 소그룹 활동 등)', low: '전혀 아니다', high: '매우 그렇다' },
      { k: '자발적참여이유', t: 'textarea', ver: 'v2', member: true, label: '(2) 그렇게 점수를 준 이유는 무엇인가요? 내 의지로 참여했다고 느낀 때나 그렇지 않았다고 느낀 때가 있다면 함께 적어주세요.' },
      Object.assign(_sub_('4) 활동별 소감'), { ver: 'v2' }),
      { k: '일중심소감', t: 'textarea', ver: 'v2', member: true, label: '(1) 일중심의일과', guide: '이번 달 일중심의일과 데이터를 참고하여, 이번 달 가장 기억에 남는 장면과 그 때의 내 감정을 적어주세요. (좋았던 힘들었던 괜찮습니다.)' },
      { k: '소그룹소감', t: 'textarea', ver: 'v2', member: true, label: '(2) 소그룹활동', guide: '이번 달 소그룹 활동 데이터를 참고하여, 이번 달 가장 기억에 남는 장면과 그 때의 내 감정을 적어주세요. (좋았던 힘들었던 괜찮습니다.)' },
      Object.assign(_sub_('5) 기타'), { ver: 'v2' }),
      { k: '아쉬운점', t: 'checks', ver: 'v2', other: true, only: '아쉬운 점 없음', member: true, opts: 아쉬운점_LIST, desc: 아쉬운점_DESC,
        label: '(1) 이번 달 ' + _instName_() + '에서 활동하며 아쉬웠던 점을 체크해주세요.', guide: '(중복 선택 · \u2018아쉬운 점 없음\u2019은 다른 항목과 함께 고를 수 없습니다)' },
      { k: '가장아쉬운점', t: 'textarea', ver: 'v2', member: true, label: '(2) 가장 아쉬웠던 한 가지와, 그 때 필요했던 것은 무엇인가요?' },
      _sec_('2. 목표 점검 및 실천 계획'),
      { k: '목표세트', t: 'monthgoals' },
      { k: '이번달실천노력', t: 'textarea', ver: 'v1', label: '이번 달 목표 달성을 위해 실천했거나 노력한 점은 무엇인가요?' },
      { k: '다음달보완점', t: 'textarea', ver: 'v1', label: '다음 달 목표 달성을 위해 노력하거나 보완할 점은 무엇인가요?' },
      _sec_('3. 개인 생활의 변화'),
      { k: '개인생활변화', t: 'textarea', ver: 'v1', label: '일상생활의 변화(증상·약물·주치의·이사·가족 등) 또는 월별만남에서 나누고 싶은 개별 주제' },
      // 2026-11-02 '회원 부가 정보'는 회원 변화 기록과 같은 내용이라 없애고, 회원 변화 기록을 1) 로 — 저장은 회원 변화 기록(증상·약물·취업·주거·기타)에 되고, PDF 에는 이 달에 기록한 변화가 나온다(60_pdf_isp.js)
      { k: '회원변화기록', t: 'personalchange', ver: 'v2', label: '1) 회원 변화 기록', guide: '변화가 있는 항목(증상·약물·취업·주거·기타)을 눌러 입력하세요. 입력한 내용은 회원 변화 기록에 저장되고, 이 달에 기록한 변화가 월별기록 PDF 에도 나옵니다. 이번 달 변화가 없으면 \u2018변화 없음\u2019을 선택하세요.' },
      { k: '개인적고민', t: 'textarea', ver: 'v2', member: true, none: '해당 없음',
        label: '2) 앞의 내용과 관련이 없더라도 직원과 나누고 싶은 개인적 고민이 있다면 편하게 적어주세요.' },
      _sec_('4. 직원 피드백', '본 피드백은 회원과 함께 검토하는 기록입니다.'),
      { k: '직원피드백', t: 'textarea', ver: 'v1', label: '회원의 목표 실천 과정에서 관찰된 강점·아쉬운 점·지원 계획 등' },
      { k: '직원피드백_객관', t: 'textarea', ver: 'v2', label: '1) 객관적 정보',
        guide: '이번 달 관찰하거나 확인한 사실을 2~3문장으로 적습니다.\n포함 정보: 회원의 활동, 직접 한 말(따옴표), 확인된 변화, 지난달 계획의 이행 여부\n유의사항: 평가·판단 표현(소극적, 의욕 없음, 성실함 등)은 기재하지 않으며, 해석은 2) 사정에 기재합니다.\n예) 지난달에 이어 매일 출근함. 일중심의일과를 스스로 선택하여 하루 평균 3개씩 수행했고, 그중 주로 행정업무를 수행함. “일을 마치고 나면 보람되고 뿌듯해요.”라고 표현하며 사무보조 취업 의사를 밝힘.' },
      { k: '직원피드백_사정', t: 'textarea', ver: 'v2', label: '2) 사정', guide: '(강점 및 변화)\n객관적 정보를 근거로 회원의 강점과 변화, 원하는 지원에 대한 직원의 이해를 1~3문장으로 적습니다.\n포함 정보: 확인된 강점, 행동·태도의 변화, 회원이 원하는 지원 욕구\n유의사항: 회원과 함께 확인한 내용을 우선 기재하며, 진단이나 증상에 대한 해석은 기재하지 않습니다.\n예) 행정업무에 대한 흥미와 강점을 바탕으로 관련 일중심의일과에 참여하며 성취감과 자신감을 얻는 것으로 이해함. 사무보조 취업을 희망하여 단계적인 취업 지원이 필요함을 회원과 확인함.' },
      { k: '직원피드백_계획', t: 'textarea', ver: 'v2', label: '3) 지원 계획', guide: '다음 달 지원 계획을 1~3문장으로 적습니다.\n포함 정보: 회원이 할 일, 직원이 할 일, 회원의 목표와의 연결점\n유의사항: 일방적인 지시나 목표가 아닌, 회원과 합의한 실행 가능한 계획을 역할별로 구분하여 기재합니다.\n예) 회원: 취업신청서를 작성하기로 함. 직원: 작성 과정을 함께 검토하며 지원하기로 함.' },
      _sec_('서명'),
      { k: '서명', t: 'signature' }
    ]
  },
  // ── 중간평가 기록지 ──
  중간평가: {
    code: '중간평가', 명: '중간평가', prefix: 'ME', sheet: '중간평가',
    dateKey: '평가일', 라벨: '중간평가_{회원명}_{yyyy}', 결재상한: '', 목표: '재수립', 결재없음: true,          // 2026-11-16 결재 없음(월별기록·연말평가와 같이 저장하면 바로 완료)
    fields: [
      { k: '평가일', t: 'date', req: true }, { k: '회원명', t: 'member', req: true },
      _sec_('1. 연간 목표 및 계획 점검'),
      { k: '상반기잘한점', member: true, t: 'textarea', label: '1) 상반기 동안 목표를 실천하면서 나의 노력으로 잘 해낸 점은 무엇인가요?' },
      { k: '상반기어려운점', member: true, t: 'textarea', label: '2) 상반기 동안 목표를 실천하는 과정에서 방해가 되었거나 어려움을 느낀 점은 무엇인가요?' },
      _sec_('2. 내가 디자인해온 삶의 모습 돌아보기'),
      { k: '자기평가점수', member: true, t: 'scale10', min: 0, label: '1) 상반기를 보낸 지금, 나는 나 자신에 대해 어떻게 생각하고 있나요?', guide: '(10점 척도)',
        low: '부정적 (나는 부족한 점이 많은 사람이다.)', high: '긍정적 (나는 꽤 괜찮은 사람이다.)' },
      { k: '도달이유', member: true, t: 'textarea', label: '2) 그렇게 생각하는 이유는 무엇인가요?' },
      { k: '지금의나', member: true, t: 'textarea', label: '3) 지금 내가 생각하는 \u2018나\u2019는 어떤 사람인가요?',
        guide: '예) 나의 속도에 맞게 회복해가는 / 나를 알아가고 있는 중인 / 주변 사람들과 함께 살아가고 싶은' },
      { k: '연초삶의모습', t: 'textarea', appOnly: true, label: '참고 — 연초에 내가 바랐던 삶의 모습 (재사정의 \'내가 디자인하고 싶은 삶의 모습\'에서 불러옵니다 · PDF 에는 나오지 않습니다)' },
      { k: '연초모습도달', member: true, t: 'radio', label: '4) 지금 나의 삶은 연초에 내가 바라던 모습과 얼마나 가까운가요?', opts: ['매우 가깝다', '어느정도 가깝다', '아직은 과정 중이다'] },
      _sec_('3. 연간 목표 및 계획 재수립'),
      { k: '목표재수립', t: 'midgoals' },
      { k: '하반기지원필요', member: true, t: 'textarea', label: '1) 하반기 목표 달성을 위해 지원이 필요한 점은 무엇인가요?' },
      _sec_('4. 직원 피드백'),
      // 2026-12-02 객관적 정보·사정·지원 계획 3칸으로(담당자 요청). 예전 한 칸 '직원피드백'은 값이 있는 기록에서만 보인다(legacy).
      { k: '직원피드백_객관', t: 'textarea', label: '1) 객관적 정보', guide: '상반기 동안 관찰하거나 확인한 사실을 3~4문장으로 적습니다.\n포함 정보: 상반기 주요 활동 추이, 직접 한 말(따옴표), 확인된 변화, 상반기 목표·계획의 이행 여부\n유의사항: 평가·판단 표현(소극적, 의욕 없음, 성실함 등)은 기재하지 않으며, 해석은 2) 사정에 기재합니다.\n예) 1~2월에는 주 2회 출근했으나 4월부터 주 4회 이상 꾸준히 출근함. 행정업무와 카페 일과에 주로 참여했으며, “이제는 동료들과 일하는 게 한결 편해졌어요.”라고 말함. 상반기 목표로 세웠던 이력서 초안 작성을 완료함.' },
      { k: '직원피드백_사정', t: 'textarea', label: '2) 사정', guide: '(강점 및 변화)\n객관적 정보를 근거로 상반기 동안 드러난 회원의 강점과 변화, 원하는 지원에 대한 직원의 이해를 2~3문장으로 적습니다.\n포함 정보: 상반기 동안 발휘된 강점, 회복 과정의 주요 변화, 하반기에 필요한 지원 욕구\n유의사항: 회원과 함께 확인한 내용을 우선 기재하며, 진단이나 증상에 대한 해석은 기재하지 않습니다.\n예) 규칙적인 일과 참여를 통해 대인관계의 안정감과 직무 자신감이 향상된 것으로 이해함. 하반기에는 실제 취업 연계를 위한 구체적인 준비가 필요함을 회원과 확인함.' },
      { k: '직원피드백_계획', t: 'textarea', label: '3) 지원 계획', guide: '하반기(7~12월) 지원 계획을 2~3문장으로 적습니다.\n포함 정보: 회원이 할 일, 직원이 할 일, 연간 목표와의 연결점(수정·보완 사항 포함)\n유의사항: 일방적인 지시나 목표가 아닌, 회원과 합의한 실행 가능한 계획을 역할별로 구분하여 기재합니다.\n예) 회원: 주 1회 모의면접 연습에 참여하고 희망 직무를 구체화하기로 함. 직원: 관련 채용 정보를 함께 탐색하고 모의면접을 지원하기로 함.' },
      { k: '직원피드백', t: 'textarea', label: '직원 피드백 (예전 기록)', legacy: true },
      _sec_('서명'),
      { k: '서명', t: 'signature' }
    ]
  },
  // ── 연말평가 기록지 ──
  연말평가: {
    code: '연말평가', 명: '연말평가', prefix: 'YE', sheet: '연말평가',
    dateKey: '평가일', 라벨: '연말평가_{회원명}_{yyyy}', 결재상한: '', 목표: '월간', 결재없음: true,
    fields: [
      { k: '평가일', t: 'date', req: true }, { k: '회원명', t: 'member', req: true },
      _sec_('1. 자기점검 보드 살펴보기'),
      { k: '자기점검비교', t: 'icfcompare' },   // 화면 전용(저장 안 함) — 최근·직전 ICF 자기점검 영역별 변화 레이더
      { k: '올해변화', member: true, t: 'textarea', label: '1) 자기점검 보드를 보며, 올해 나에게 어떤 변화가 있었는지 자유롭게 적어보세요.', guide: '예시 : 올해는 [대인관계, 취업] 영역에서 필요했던 부분들이 잘 채워졌고, [자립] 영역은 부족했어요. 주변의 [취업 서비스] 가 늘어나면서 취업을 유지하는데 도움이 되었습니다.' },
      _sec_('2. 내가 디자인해온 삶의 모습 돌아보기'),
      { k: '자기평가점수', member: true, t: 'scale10', min: 0, label: '1) 올 한 해를 보낸 지금, 나는 나 자신에 대해 어떻게 생각하고 있나요?', guide: '(10점 척도)',
        low: '부정적 (나는 부족한 점이 많은 사람이다.)', high: '긍정적 (나는 꽤 괜찮은 사람이다.)' },
      { k: '도달이유', member: true, t: 'textarea', label: '2) 그렇게 생각하는 이유는 무엇인가요?' },
      { k: '지금의나', member: true, t: 'textarea', label: '3) 지금 내가 생각하는 \u2018나\u2019는 어떤 사람인가요?',
        guide: '예) 나의 속도에 맞게 회복해가는 / 나를 알아가고 있는 중인 / 주변 사람들과 함께 살아가고 싶은' },
      { k: '연초바랐던모습', t: 'textarea', appOnly: true, label: '참고 — 연초에 내가 바랐던 삶의 모습 (재사정의 \'내가 디자인하고 싶은 삶의 모습\'에서 불러옵니다 · PDF 에는 나오지 않습니다)' },
      { k: '도달정도', member: true, t: 'radio', label: '4) 지금 나의 삶은 연초에 내가 바라던 모습과 얼마나 가까운가요?', opts: ['매우 가깝다', '어느정도 가깝다', '아직은 과정 중이다'] },
      _sec_('3. 연간 목표 및 계획 점검'),
      { k: '목표세트', t: 'monthgoals' },
      { k: '회원종합소감', member: true, t: 'textarea', label: '2) 회원 종합 소감', guide: '올해를 돌아보며 가장 기억에 남는 장면과, 그때의 내 감정을 적어주세요. (좋았던 힘들었던 괜찮습니다.)' },
      // 2026-12-02 직원 종합 소감을 객관적 정보·사정·지원 계획 3칸으로(담당자 요청). 예전 한 칸 '직원종합소감'은 값이 있는 기록에서만 보인다(legacy).
      _sub_('3) 직원 종합 소감'),
      { k: '직원종합소감_객관', t: 'textarea', label: '① 객관적 정보', guide: '올해 한 해 동안 관찰하거나 확인한 사실을 3~5문장으로 적습니다.\n포함 정보: 연간 주요 활동 및 참여 변화, 회원의 의미 있는 말(따옴표), 확인된 변화, 연간 목표의 달성 결과\n유의사항: 평가·판단 표현(소극적, 의욕 없음, 성실함 등)은 기재하지 않으며, 해석은 ② 사정에 기재합니다.\n예) 연초 목표였던 주 4회 출근을 하반기 내내 유지했으며, 부서 내 신규 회원 안내 역할을 자발적으로 맡음. 10월에는 사무보조 단기 인턴십을 수료하며 “나도 사회에서 내 몫을 할 수 있다는 걸 느꼈어요.”라고 표현함.' },
      { k: '직원종합소감_사정', t: 'textarea', label: '② 사정', guide: '(강점 및 변화)\n객관적 정보를 근거로 올해 확인된 회원의 강점과 변화, 앞으로 원하는 방향에 대한 직원의 이해를 2~4문장으로 적습니다.\n포함 정보: 한 해 동안 확인된 주요 강점, 회복 및 성장의 변화, 내년 목표 수립을 위한 지원 욕구\n유의사항: 회원과 함께 확인한 내용을 우선 기재하며, 진단이나 증상에 대한 해석은 기재하지 않습니다.\n예) 동료와의 협력 경험과 인턴십 수료를 통해 직장 생활에 대한 효능감과 주도성이 크게 강화된 것으로 이해함. 내년에는 단기 인턴십을 넘어 안정적인 시간제 취업을 희망함을 회원과 확인함.' },
      { k: '직원종합소감_계획', t: 'textarea', label: '③ 지원 계획', guide: '내년 지원 방향과 초기 계획을 2~3문장으로 적습니다.\n포함 정보: 회원이 할 일, 직원이 할 일, 내년도 새 목표 수립과의 연결점\n유의사항: 일방적인 지시나 목표가 아닌, 회원과 합의한 실행 가능한 계획을 역할별로 구분하여 기재합니다.\n예) 회원: 내년 1월 연간 목표 수립 시 구체적인 취업 목표와 근무 조건을 설정하기로 함. 직원: 적합한 외부 일자리 자원을 연계하고 초기 적응 지원 계획을 함께 수립하기로 함.' },
      { k: '직원종합소감', t: 'textarea', label: '3) 직원 종합 소감 (예전 기록)', legacy: true },
      _sec_('4. 미래 희망 계획(선택)'),
      { k: '미래희망계획', member: true, t: 'textarea', label: '', guide: '앞으로 내가 더 이루고 싶거나 도전하고 싶은 것이 있다면 작성해주세요.' },
      _sec_('서명'),
      { k: '서명', t: 'signature' }
    ]
  }
};

var ISP_TYPES = ISP_TYPES_STANDARD;

// 시트 헤더 — fields 의 실제 저장 항목(section·widget 제외) + 특수 컬럼
function _ispHeaderList_(code) {
  var T = ISP_TYPES[code];
  var skip = { section: 1, sub: 1, member: 1, meds: 1, admissions: 1, family: 1, goals: 1, monthgoals: 1, midgoals: 1, matrix: 1, evalgoals: 1, icfcompare: 1, memberinfo: 1, signature: 1 };
  var cols = _ISP_공통_.slice();
  T.fields.forEach(function (f) {
    if (f.t === 'matrix') { (f.rows || []).forEach(function (r, ri) { (f.cols || []).forEach(function (c, ci) { cols.push(f.k + '_' + (ri + 1) + '_' + (ci + 1)); }); }); return; }
    if (f.t === 'evalgoals') { cols.push(f.k + 'JSON'); return; }
    if (!skip[f.t]) cols.push(f.k);
    if ((f.t === 'checks' || f.t === 'radio' || f.t === 'select') && f.other) cols.push(f.k + '_기타');  // '기타' 직접 입력 내용(분석용으로 따로)
    if (f.t === 'emotions') cols.push(f.k + '_기타');                                 // 감정 표에 없는 감정(직접 입력)
    if (f.t === 'signature') _SIG_COLS_.forEach(function (c) { cols.push(c); });   // 서명 칸 7개(96_sign.js)
    if (f.t === 'onset') cols.push('Onset연령');                                     // 생년월일로 계산한 만 나이(분석용)
  });
  cols.push('작성주체');
  if (code === '월별기록') cols.push('기록연도', '목표세트JSON', '양식판');
  if (code === '연말평가') cols.push('평가연도', '목표세트JSON');
  if (code === '중간평가') cols.push('평가연도', '목표평가JSON');
  return cols.concat(_ISP_결재_);
}
var _ISP_HEADERS_ = {};
Object.keys(ISP_TYPES).forEach(function (c) { _ISP_HEADERS_[c] = _ispHeaderList_(c); });

// 체크박스 항목의 저장 문자열("관계, 자율성, 기타(내용)")에서 선택된 옵션만 옵션 순서대로 뽑는다
function _checksSelected_(f, raw) {
  var toks = String(raw || '').split(/\s*,\s*/);
  return (f.opts || []).filter(function (o) {
    return toks.some(function (t) { return t === o || (o === '기타' && t.indexOf('기타(') === 0); });
  });
}

function _ispSheet_(code) {
  var T = ISP_TYPES[code];
  if (!T) throw new Error('ISP 종류 오류: ' + code);
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), T.sheet, _ISP_HEADERS_[code]);
  // 이미 만들어진 시트에 나중에 추가된 항목 열이 없으면 _append_/_updateRow_ 가 그 값을 조용히 버린다 —
  // (재사정 보드 칸 8개가 그랬다) 시트를 열 때마다 모자란 열을 오른쪽에 보강한다.
  _addMissingCols_(sh, _ISP_HEADERS_[code]);
  return sh;
}
// ── 목록 읽기 속도(2026-11-18) ───────────────────────────────────────────────────────
//   서명이 있는 종류(월별기록·재사정·중간평가·연말평가)는 목록·집계에서 서명 그림 칸(회원서명·직원서명)을 읽지 않는다.
//   대신 '서명보유' 칸으로 서명 여부만 알고, 그림이 필요한 곳(문서 열기·저장·PDF)은 그 문서 한 줄만 읽는다(_ispRowById_ · _refRowObj_).
//   가벼운 목록의 회원서명·직원서명 칸에는 그림 대신 _SIG_MARK_ 표시가 들어간다 — 이 값을 시트에 다시 쓰면 안 된다(쓰기는 늘 한 줄 읽기를 쓴다).
//   서명보유 칸이 빈 줄(이 변경 전 저장된 줄)이 있으면 처음 한 번 서명 칸을 읽어 채운다(_ispHealSigFlags_).
var _ISP_HEAVY_ = ['회원서명', '직원서명'];
var _SIG_MARK_ = '[서명 있음 — 목록에서는 그림을 읽지 않음, 문서를 열면 보임]';
var _ISP_LITE_CACHE_ = {};
function _sigFlag_(member, staff) {
  var m = String(member == null ? '' : member).length > 40, s = String(staff == null ? '' : staff).length > 40;
  return m && s ? '회원·직원' : m ? '회원' : s ? '직원' : '없음';
}
function _ispHasSig_(code) { var T = ISP_TYPES[code]; return !!(T && T.fields.some(function (f) { return f.t === 'signature'; })); }
function _ispHealSigFlags_(sh) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) return false;
  try {
    var hm = _headerMap_(sh), lr = sh.getLastRow();
    if (lr < 2 || hm['회원서명'] == null || hm['직원서명'] == null || hm['서명보유'] == null) return false;
    var m = sh.getRange(2, hm['회원서명'] + 1, lr - 1, 1).getValues(), st = sh.getRange(2, hm['직원서명'] + 1, lr - 1, 1).getValues();
    var fc = sh.getRange(2, hm['서명보유'] + 1, lr - 1, 1), cur = fc.getValues();
    var next = cur.map(function (v, i) { return [String(v[0] || '') || _sigFlag_(m[i][0], st[i][0])]; });
    fc.setValues(next);
    return true;
  } finally { lock.releaseLock(); }
}
// 목록·집계용 읽기 — 서명 그림 칸 없이. cached=true 면 한 실행 안에서 다시 읽지 않는다(읽기 전용 경로에서만).
function _ispRows_(code, cached) {
  if (cached && _ISP_LITE_CACHE_[code]) return _ISP_LITE_CACHE_[code];
  var sh = _ispSheet_(code), rows;
  if (!_ispHasSig_(code)) rows = _rowsRead_(sh);
  else {
    rows = _rowsSkip_(sh, _ISP_HEAVY_);
    if (rows.some(function (r) { return r['일지ID'] && !String(r['서명보유'] || ''); }) && _ispHealSigFlags_(sh)) rows = _rowsSkip_(sh, _ISP_HEAVY_);
    rows.forEach(function (r) {
      var f = String(r['서명보유'] || '');
      r['회원서명'] = f.indexOf('회원') !== -1 ? _SIG_MARK_ : '';
      r['직원서명'] = f.indexOf('직원') !== -1 ? _SIG_MARK_ : '';
    });
  }
  if (cached) _ISP_LITE_CACHE_[code] = rows;
  return rows;
}
// 문서 한 건 — 그 줄만(서명 그림 포함). 없으면 null.
function _ispRowById_(code, id) {
  if (!id) return null;
  var n = null; try { n = _ispRowNum_(code, id); } catch (e) { return null; }
  return _rowAt_(_ispSheet_(code), n);
}
function _ispRowNum_(code, id) {
  var sh = _ispSheet_(code), hm = _headerMap_(sh);
  var col = sh.getRange(2, hm['일지ID'] + 1, Math.max(0, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < col.length; i++) if (String(col[i][0]) === String(id)) return i + 2;
  throw new Error('일지를 찾을 수 없음: ' + id);
}
function _ispRef_(code, id) {
  var T = ISP_TYPES[code], member = null;
  try {
    var r = _ispRowById_(code, id);
    member = r ? { 회원ID: r['회원ID'], 회원명: r['회원명'] } : null;
  } catch (e) {}
  return {
    ssKey: '개별지원_SS_ID', sheetName: T.sheet, keyCol: '일지ID', keyVal: id,
    jsonCol: '결재JSON', statusCol: '결재상태', journalCode: code,
    // 결재봇연동(일지정의 시트, 일지종류별 설정) 켜져 있으면 결재자에게 슬랙 DM+버튼으로 알린다.
    botEnabled: String((getJournalDef(code) || {})['결재봇연동'] || '').toUpperCase() === 'Y',
    pdfOpts: member ? { 회원명: member.회원명, 회원ID: member.회원ID, 일지ID: id } : { 일지ID: id }
  };
}
function _pdfSafe_(v) {
  return (Object.prototype.toString.call(v) === '[object Date]')
    ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : v;
}

// ── 목표관리 시트 (§6.2 ★) ────────────────────────────────────────────────
function _goalSheet_() {
  return _ensureSheet_(_ss_('개별지원_SS_ID'), '목표관리', [
    '목표행ID', '회원ID', '회원명', '생성출처유형', '생성출처ID', '순번',
    '순위', '목표', '계획', '지원필요', '상태', '이전목표행ID', '활성', '생성일시', '최종수정일']);
}
function _goalView_(r) {
  return {
    목표행ID: r['목표행ID'], 회원ID: r['회원ID'], 회원명: r['회원명'],
    생성출처유형: r['생성출처유형'], 생성출처ID: r['생성출처ID'], 순번: r['순번'],
    순위: r['순위'], 목표: r['목표'], 계획: r['계획'], 지원필요: r['지원필요'],
    상태: r['상태'], 이전목표행ID: r['이전목표행ID'], 활성: r['활성'],
    최종수정일: _pdfSafe_(r['최종수정일'])
  };
}
// 새 목표 1건. 상태=진행중, 활성=Y
function goalCreate_(회원ID, 회원명, 출처유형, 출처ID, g, 순번) {
  g = g || {};
  var id = nextSeq_('GL');
  _append_(_goalSheet_(), {
    목표행ID: id, 회원ID: 회원ID, 회원명: 회원명 || '',
    생성출처유형: 출처유형 || '', 생성출처ID: 출처ID || '', 순번: 순번 || '',
    순위: g.순위 || '', 목표: g.목표 || '', 계획: g.계획 || '', 지원필요: g.지원필요 || '',
    상태: '진행중', 이전목표행ID: '', 활성: 'Y', 생성일시: _nowStr_(), 최종수정일: _nowStr_()
  });
  return id;
}
// 상태만 갱신 (달성→완료, 삭제→삭제 등). 이력 새 행 만들지 않음.
function goalSetStatus_(목표행ID, 상태) {
  var rows = _rows_(_goalSheet_());
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['목표행ID']) === String(목표행ID)) {
      _updateRow_(_goalSheet_(), rows[i]._row, { 상태: 상태, 최종수정일: _nowStr_() });
      return true;
    }
  }
  return false;
}
// 수정: 기존 행 활성=N (이력 보존) + 새 행 추가. 반환 = 새 목표행ID
function goalReviseRow_(oldId, 출처유형, 출처ID, patch) {
  patch = patch || {};
  var rows = _rows_(_goalSheet_()), old = null;
  for (var i = 0; i < rows.length; i++) if (String(rows[i]['목표행ID']) === String(oldId)) { old = rows[i]; break; }
  if (!old) return null;
  _updateRow_(_goalSheet_(), old._row, { 활성: 'N', 최종수정일: _nowStr_() });
  function pick(k) { return patch._exact ? (patch[k] != null ? patch[k] : old[k]) : ((patch[k] != null && patch[k] !== '') ? patch[k] : old[k]); }          // _exact: 빈 값도 그대로 쓴다(월별기록에서 계획·지원요청을 비우는 경우)
  var id = nextSeq_('GL');
  _append_(_goalSheet_(), {
    목표행ID: id, 회원ID: old['회원ID'], 회원명: old['회원명'],
    생성출처유형: 출처유형 || old['생성출처유형'], 생성출처ID: 출처ID || '', 순번: old['순번'],
    순위: pick('순위'), 목표: pick('목표'), 계획: pick('계획'), 지원필요: pick('지원필요'),
    상태: patch.상태 || '진행중', 이전목표행ID: oldId, 활성: 'Y',
    생성일시: _nowStr_(), 최종수정일: _nowStr_()
  });
  return id;
}
// 활성 목표 조회. 출처유형/상태들 필터.
function goalsActive(회원ID, 출처유형, 상태들) {
  _requireMemberAccess_(회원ID);
  return _rows_(_goalSheet_()).filter(function (r) {
    if (!r['목표행ID']) return false;
    if (String(r['회원ID']) !== String(회원ID)) return false;
    if (String(r['활성']).toUpperCase() !== 'Y') return false;
    if (출처유형 && String(r['생성출처유형']) !== 출처유형) return false;
    if (상태들 && 상태들.indexOf(String(r['상태'])) === -1) return false;
    return true;
  }).map(_goalView_).sort(function (a, b) { return String(a.순위 || a.순번).localeCompare(String(b.순위 || b.순번)); });
}
// 월별기록·연말평가에서 평가할 목표 풀
//   · 2~6월 = 재사정 출처 + 취업장방문 출처(아직 재사정으로 승계 전인 취업 목표), 상태 진행중/유지
//   · 8~11월·12월(연말평가) = 출처를 가리지 않고 그 회원의 '진행 중' 목표 전부 (2026-10 변경).
//     예전에는 중간평가 출처만 봐서 중간평가를 안 한 회원은 목표가 통째로 안 보였다. 목표 하나는 수정될 때
//     이전 행이 활성=N 으로 바뀌고 새 행만 활성이라 같은 목표가 두 번 나오지 않으며, 중간평가에서 '달성'(완료)·
//     '삭제' 한 목표는 상태 때문에 빠지고 '수정'한 목표는 수정된 내용으로, '유지'는 그대로 들어온다.
//   2026-11-12 사용자 결정: **올해(2026)는 취업장방문일지에서 세운 목표(생성출처유형 '취업장방문')를 월별기록·연말평가에 연동하지 않는다**(내년부터 연동).
//   그 목표는 목표관리에 그대로 있고 취업장방문일지는 계속 쓴다. 일지 목표를 재사정·중간평가에서 승계·수정해 출처가 바뀐 것은 일반 목표로 나온다.
function _linkWorkGoals_() { return new Date().getFullYear() >= 2027; }
function goalsForMonth_(회원ID, month, year) {
  if (Number(month) >= 8) return goalsActive(회원ID, null, ['진행중', '유지']).filter(function (g) { return _linkWorkGoals_() || String(g.생성출처유형) !== '취업장방문'; });
  return _goalsAsOf_(회원ID, Number(month), Number(year) || new Date().getFullYear());          // 2~6월은 '그 달 시점'의 목표(2026-11-17)
}
// 2~6월 월별기록이 불러올 목표 — **그 달 시점의 재사정 목표**(2026-11-17, 사용자 신고: 상반기 월별기록을 안 쓴 회원이 재사정 목표를 못 불러온다).
//   예전엔 '지금 활성이고 진행중·유지인 재사정 출처 목표'만 불러왔다. 중간평가 결과(달성·삭제·수정)를 옮기면 원래 재사정 목표 줄이 활성=N 이 되거나(수정) 상태가 끝나서(달성·삭제)
//   상반기 월별기록에 쓸 목표가 0개가 됐다. 이제 목표 하나가 수정될 때마다 이어진 줄(이전목표행ID 사슬)을 따라가, 출처 문서 날짜(재사정일·평가일·기록일)가 그 달 말일 이하인
//   가장 나중 줄을 그 달의 목표로 쓴다. 그 달 전에 이미 끝난 목표(상태 완료·삭제이고 수정일이 그 달 말일 이하)와 그 달보다 뒤에 세운 목표는 뺀다.
//   뿌리 줄의 출처가 재사정인 사슬만(올해 2027부터는 취업장방문 출처도, _linkWorkGoals_).
function _goalsAsOf_(회원ID, month, year) {
  var end = year + '-' + ('0' + month).slice(-2) + '-31';
  var rows = _rows_(_goalSheet_()).filter(function (r) { return r['목표행ID'] && String(r['회원ID']) === String(회원ID); });
  if (!rows.length) return [];
  var byId = {}, nextOf = {};
  rows.forEach(function (r) { byId[String(r['목표행ID'])] = r; var p = String(r['이전목표행ID'] || ''); if (p) nextOf[p] = String(r['목표행ID']); });
  var docs = {};          // 출처 문서 날짜 — 필요한 시트만 한 번씩 읽는다
  var docDate = function (r) {
    var t = String(r['생성출처유형'] || ''), id = String(r['생성출처ID'] || ''), cfg = { 재사정: ['재사정', '재사정일'], 중간평가: ['중간평가', '평가일'], 월별기록: ['월별기록', '기록일'], 연말평가: ['연말평가', '평가일'] }[t];
    if (cfg) {
      if (!docs[t]) { docs[t] = {}; safe_(function () { _ispRows_(cfg[0], true).forEach(function (x) { if (x['일지ID']) docs[t][String(x['일지ID'])] = _ymd_(x[cfg[1]]); }); }); }
      if (docs[t][id]) return docs[t][id];
    }
    return String(_ymd_(r['생성일시']) || '');
  };
  var out = [];
  rows.forEach(function (root) {
    var rid = String(root['이전목표행ID'] || '');
    if (rid && byId[rid]) return;          // 사슬의 뿌리만
    var src = String(root['생성출처유형'] || '');
    if (src !== '재사정' && !(src === '취업장방문' && _linkWorkGoals_())) return;
    var pick = null, cur = root, n = 0;
    while (cur && n++ < 50) {
      var d = docDate(cur);
      if (!d || d <= end) pick = cur; else break;          // 이 줄이 그 달 이후에 생긴 것이면 거기서 멈춘다(앞 줄이 그 달의 목표)
      cur = byId[nextOf[String(cur['목표행ID'])]];
    }
    if (!pick) return;
    var st = String(pick['상태'] || ''), mod = String(_ymd_(pick['최종수정일']) || '');
    if ((st === '완료' || st === '삭제') && mod && mod <= end) return;          // 그 달 전에 이미 끝난 목표
    out.push(_goalView_(pick));
  });
  return out.sort(function (a, b) { return String(a.순위 || a.순번).localeCompare(String(b.순위 || b.순번)); });
}

// ── 월별기록에서 목표·계획 고치기/추가 (2026-11-12, 사용자 요청 — 올해 하반기에 한함) ──────────────────────────
//   원 데이터 문제로 중간평가 결과가 하반기 월별만남 목표에 반영되지 않아, 직원이 8~11월 월별기록에서 목표·계획·지원요청을 직접 고치고
//   새 목표를 추가할 수 있게 한다. 제출(정식 저장)할 때만 목표관리에 반영한다 — 고친 목표는 기존 줄을 활성=N 으로 두고 새 줄을 만들며(goalReviseRow_),
//   새 목표는 새 줄(goalCreate_). 다음 달 월별기록과 연말평가는 '진행 중 목표 전부'를 읽으므로 따로 손볼 것이 없다(goalsForMonth_ 8월 이상).
//   · 올해(2026)·기록월 8~11 만. 내년부터는 이 기능이 꺼진다(_MR_GOAL_EDIT_YEAR_).
//   · 취업 목표(순위 '취업')는 올해는 고치지 못한다 — 취업장방문일지의 목표 글과 이어져 있어 내년부터 반영하기로 함(사용자 결정). 새 목표도 '취업' 영역은 못 만든다.
//   · 목표세트 한 건에 수정됨:true 가 있어야 수정으로 본다(풀이 새로 불려와 글이 달라 보이는 것과 구분). 신규:true 는 새 목표.
//   · 달성·삭제는 여기서 하지 않는다(중간평가·연말평가에서).
var _MR_GOAL_EDIT_YEAR_ = 2026;
function _mrGoalEditOpen_(year, month) { return Number(year) === _MR_GOAL_EDIT_YEAR_ && Number(month) >= 8 && Number(month) <= 11; }
function _applyMonthlyGoalEdits_(회원ID, 회원명, mrId, set) {
  var rows = _rows_(_goalSheet_()), byId = {};
  rows.forEach(function (r) { var k = String(r['목표행ID'] || ''); if (k) byId[k] = r; });
  var N = _goalNorm_, out = { changed: 0, added: 0, dropped: 0, notes: [] };
  (set || []).forEach(function (g) {
    if (!g || !(g.수정됨 || g.신규)) return;
    var 목표 = String(g.목표 || '').trim();
    if (g.목표행ID) {
      var r = byId[String(g.목표행ID)];
      if (!r || String(r['활성']).toUpperCase() !== 'Y') { out.notes.push('"' + 목표.slice(0, 15) + '" 목표는 이미 다른 내용으로 바뀌어 있어 이번 수정은 목표 목록에 반영하지 않았습니다.'); return; }
      if (!목표) return;
      // 영역(순위) 변경(2026-11-17, 담당자 요청) — 목록에 있는 영역만, 올해는 '취업'으로는 못 바꾼다(취업 목표는 내년 연동). 잘못된 값이면 원래 영역 유지.
      var 영역 = String(g.순위 == null ? r['순위'] : g.순위).trim();
      if (!영역 || 목표영역_LIST.indexOf(영역) === -1 || (영역 === '취업' && String(r['순위']) !== '취업')) {
        if (영역 !== String(r['순위'])) out.notes.push('"' + 목표.slice(0, 15) + '" 의 영역 "' + 영역 + '" 은(는) 쓸 수 없어 원래 영역을 유지했습니다.');
        영역 = String(r['순위'] || '');
      }
      g.순위 = 영역;          // 저장본에도 실제 반영된 영역이 남게
      if (N(목표) === N(r['목표']) && N(g.계획) === N(r['계획']) && N(g.지원필요) === N(r['지원필요']) && 영역 === String(r['순위'] || '')) return;
      var nid = goalReviseRow_(g.목표행ID, '월별기록', mrId, { _exact: true, 순위: 영역, 목표: 목표, 계획: String(g.계획 || '').trim(), 지원필요: String(g.지원필요 || '').trim(), 상태: '진행중' });
      if (nid) { g.목표행ID = nid; out.changed++; }
    } else if (g.신규) {
      if (!목표) return;
      if (String(g.순위 || '').trim() === '취업') { out.notes.push('"' + 목표.slice(0, 15) + '" 은(는) 취업 목표라 올해는 월별기록에서 추가하지 못합니다.'); return; }
      g.목표행ID = goalCreate_(회원ID, 회원명, '월별기록', mrId, { 순위: g.순위, 목표: 목표, 계획: String(g.계획 || '').trim(), 지원필요: String(g.지원필요 || '').trim() }, '');
      g.신규 = false; out.added++;
    }
  });
  for (var k = set.length - 1; k >= 0; k--) if (set[k] && set[k].신규 === true && !set[k].목표행ID) { set.splice(k, 1); out.dropped++; }          // 반영하지 못한 새 목표(비었거나 취업)는 저장본에서도 뺀다
  return out;
}

// ── 목표 이력 따라가기 (2026-10-30) ─────────────────────────────────────────
//   목표 하나는 고쳐 쓸 때마다 이전 행이 활성=N, 새 행이 활성=Y 로 이어진다(이전목표행ID). 같은 목표를 끝까지 따라가
//   '지금 어떤 상태인가'를 알려면 이 사슬을 타야 한다. 취업장방문일지에 적어 둔 목표 글은 승계·수정·달성 뒤에도 그대로 남아
//   있으므로, 그 글이 가리키는 목표가 지금 살아 있는지 판단할 때 쓴다.
function _goalIndex_(rows) {
  var byId = {}, nextOf = {};
  rows.forEach(function (r) {
    var id = String(r['목표행ID'] || ''); if (!id) return;
    byId[id] = r;
    var p = String(r['이전목표행ID'] || ''); if (p) nextOf[p] = id;
  });
  return { byId: byId, nextOf: nextOf };
}
function _goalFinalRow_(idx, id) {
  id = String(id); var n = 0;
  while (idx.nextOf[id] && n++ < 50) id = idx.nextOf[id];
  return idx.byId[id] || null;
}
// 사슬 끝 행의 상태: '' = 진행 중(진행중·유지), '달성' = 완료, '삭제' = 삭제 또는 일지를 고치면서 지워 활성=N 으로 끝난 것
function _goalEndOf_(row) {
  if (!row) return '';
  var st = String(row['상태']);
  if (st === '완료') return '달성';
  if (st === '삭제') return '삭제';
  if (String(row['활성']).toUpperCase() !== 'Y') return '삭제';
  return '';
}
function _goalNorm_(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }

// 취업장방문일지용 — 회원의 활성 '취업' 목표 (출처 무관)
//   일지ID 를 함께 주면(수정·재상신) 그 일지에서 세웠다가 이미 달성·삭제로 끝난 목표도 {ended:true} 로 같이 돌려준다 —
//   화면이 일지에 적혀 있던 같은 글을 '신규 목표'로 다시 올리지 않도록 걸러내는 데 쓴다.
function getWorkGoals(회원ID, 일지ID) {
  _requireMemberAccess_(회원ID);
  return safe_(function () {
    var out = goalsActive(회원ID, null, ['진행중', '유지']).filter(function (g) {
      return String(g.순위) === '취업';
    }).map(function (g) {
      return { 목표행ID: g.목표행ID, 순위: '취업', 목표: g.목표, 계획: g.계획, 지원필요: g.지원필요, 출처ID: g.생성출처ID };
    });
    if (일지ID) {
      var rows = _rows_(_goalSheet_()), idx = _goalIndex_(rows), seen = {};
      rows.forEach(function (r) {
        if (String(r['생성출처ID']) !== String(일지ID) || String(r['회원ID']) !== String(회원ID)) return;
        var f = _goalFinalRow_(idx, r['목표행ID']);
        var end = _goalEndOf_(f);
        if (!end || !f || seen[f['목표행ID']]) return;
        seen[f['목표행ID']] = 1;
        out.push({ ended: true, 상태: end, 목표: r['목표'], 출처ID: String(일지ID) });
      });
    }
    return out;
  }) || [];
}

// 취업장방문일지 제출 시 — 새로 세운 직업유지 실천목표를 목표관리 시트에 반영
//   기존 목표(목표행ID 있음)는 그대로 둔다. 같은 방문일지를 다시 제출하는 경우(반려·상신 취소 뒤 수정·재상신)에도 다시 맞춘다:
//   · 이번 제출에 있는 새 목표 — 이미 이 방문일지에서 만든 같은 글의 목표면 계획·지원요청만 갱신, 없으면 새로 만든다
//   · 그 회원에게 같은 글의 진행 중 목표가 이미 있으면(다른 출처 포함) 중복으로 만들지 않는다
//   · 이 방문일지에서 만든 같은 글의 목표가 이미 재사정 등으로 승계됐거나, 중간평가에서 달성·삭제로 끝났다면 다시 만들지 않는다
//     (예전에는 '진행 중인 것'만 찾아서, 끝난 목표를 일지 수정·재상신 때 새 목표로 또 만들어 하반기 월별기록에 되살아났다 — 2026-10-30 수정)
//   · 이 방문일지에서 만들었는데 이번 제출에는 없는 목표(지우거나 글을 바꿈)는 지운 것으로 돌린다(활성=N, 상태=삭제).
//     활성=N 으로 두는 이유: 평가에서 '삭제'한 목표(활성=Y)와 구분하기 위해서다. 같은 글을 다시 적으면 새로 올라간다.
function _syncWorkVisitGoals_(회원ID, 일지ID, goals) {
  var sh = _goalSheet_(), all = _rows_(sh);
  var norm = _goalNorm_;
  var isY = function (r) { return String(r['활성']).toUpperCase() === 'Y'; };
  var live = function (r) { return isY(r) && ['삭제', '완료'].indexOf(String(r['상태'])) === -1; };
  var idx = _goalIndex_(all);
  var mine = all.filter(function (r) { return String(r['생성출처ID']) === String(일지ID); });
  var mineIds = {}; mine.forEach(function (r) { mineIds[String(r['목표행ID'])] = 1; });
  var memberLive = all.filter(function (r) { return r['목표행ID'] && String(r['회원ID']) === String(회원ID) && live(r); });
  var m = getMember(회원ID); var 회원명 = (m && !m._error) ? m.이름 : '';
  var created = 0, updated = 0, removed = 0, kept = {};
  (goals || []).forEach(function (g, i) {
    if (!g || !norm(g.목표)) return;                    // 빈 칸은 건너뜀
    if (g.목표행ID) { if (mineIds[String(g.목표행ID)]) kept[String(g.목표행ID)] = 1; return; }   // 기존 목표는 그대로(이 일지에서 만든 것이면 지우지 않고 유지)
    var hit = mine.filter(function (r) { return live(r) && norm(r['목표']) === norm(g.목표); })[0];
    if (hit) {
      kept[hit['목표행ID']] = 1;
      if (norm(hit['계획']) !== norm(g.계획) || norm(hit['지원필요']) !== norm(g.지원필요)) {
        _updateRow_(sh, hit._row, { 계획: g.계획 || '', 지원필요: g.지원필요 || '', 최종수정일: _nowStr_() });
        updated++;
      }
      return;
    }
    // 이 일지에서 이미 올렸던 같은 글 — 활성 행이거나(달성·삭제로 끝남) 뒤 행으로 이어졌으면(승계·수정) 다시 만들지 않는다
    var done = mine.some(function (r) {
      if (norm(r['목표']) !== norm(g.목표)) return false;
      return isY(r) || !!idx.nextOf[String(r['목표행ID'])];
    });
    if (done) return;
    if (memberLive.some(function (r) { return norm(r['목표']) === norm(g.목표); })) return;   // 이미 같은 목표가 진행 중
    goalCreate_(회원ID, 회원명, '취업장방문', 일지ID,
      { 순위: '취업', 목표: g.목표, 계획: g.계획 || '', 지원필요: g.지원필요 || '' }, i + 1);
    created++;
  });
  mine.forEach(function (r) {
    if (live(r) && !kept[r['목표행ID']] && String(r['생성출처유형']) === '취업장방문') {
      _updateRow_(sh, r._row, { 상태: '삭제', 활성: 'N', 최종수정일: _nowStr_() }); removed++;
    }
  });
  return { created: created, updated: updated, removed: removed };
}
function goalHistory(회원ID) {
  _requireMemberAccess_(회원ID);
  return _rows_(_goalSheet_())
    .filter(function (r) { return r['목표행ID'] && (!회원ID || String(r['회원ID']) === String(회원ID)); })
    .map(_goalView_)
    .sort(function (a, b) { return String(b.최종수정일 || '').localeCompare(String(a.최종수정일 || '')); });
}
// 재사정 화면 초기값 — 현재 진행 중인 모든 활성 목표 (취업장방문 등 다른 출처 포함)
//   재사정에서 이걸 검토·수정하고, 제출 시 재사정 출처로 승계됨
function getReassessInitialGoals(회원ID) {
  _requireMemberAccess_(회원ID);
  return safe_(function () {
    return goalsActive(회원ID, null, ['진행중', '유지']).map(function (g) {
      return { 목표행ID: g.목표행ID, 순위: g.순위, 목표: g.목표, 계획: g.계획, 지원필요: g.지원필요, 출처: g.생성출처유형 };
    });
  }) || [];
}

// 재사정 저장 시 목표 반영
//   · 목표행ID 있음 = 기존 목표 → 재사정 출처로 승계(goalReviseRow, 이력 보존)
//   · 목표행ID 없음 = 신규 → goalCreate
//   이미 저장된 재사정을 고쳐 다시 저장하면 _resyncReassessmentGoals_ 로 고친 내용을 반영한다(2026-12-14 — 예전엔 건너뛰어 PDF·목표 목록에 옛 목표가 남았다).
function _syncReassessmentGoals_(회원ID, 회원명, raId, goals) {
  var all = _rows_(_goalSheet_()), exist = all.filter(function (r) { return String(r['생성출처ID']) === String(raId); });
  if (exist.length) return _resyncReassessmentGoals_(회원ID, 회원명, raId, goals, all, exist);
  var created = 0, adopted = 0;
  (goals || []).slice(0, 8).forEach(function (g, i) {
    if (!g || !String(g.목표 || '').trim()) return;
    if (g.목표행ID) {
      goalReviseRow_(g.목표행ID, '재사정', raId, {
        상태: '진행중', 순위: g.순위, 목표: g.목표, 계획: g.계획, 지원필요: g.지원필요
      });
      adopted++;
    } else {
      goalCreate_(회원ID, 회원명, '재사정', raId, g, i + 1); created++;
    }
  });
  return { created: created, adopted: adopted };
}
// 고친 재사정의 목표 반영 — 이 재사정의 목표 줄(mine)은 그 자리에서 고친다(같은 문서의 고침이라 이력 줄을 새로 만들지 않음).
//   · 화면의 목표가 이 재사정 줄이면 글·순번 갱신 · 다른 출처의 목표면 승계 · 목표행ID 없으면 새로 만든다
//   · 화면에서 뺀 줄은 생성출처ID 를 '<재사정ID>:빠짐' 으로 바꿔 이 문서(PDF·고치기 화면)에서 떼고, 끄고, 이 줄이 꺼 둔 이전 목표를 다시 켠다(30_delete.js 와 같은 방식)
//     단 뒤에 중간평가 등이 이어 쓴 줄(후속 줄 있음)은 건드리지 않는다. shortcut: 그 경우 PDF 에 남음 — 실제로 생기면 후속 줄까지 정리하는 규칙을 정한다.
function _resyncReassessmentGoals_(회원ID, 회원명, raId, goals, all, mine) {
  var gsh = _goalSheet_(), byId = {}, mineIds = {}, keep = {}, out = { updated: 0, created: 0, adopted: 0, removed: 0 };
  all.forEach(function (r) { byId[String(r['목표행ID'])] = r; });
  mine.forEach(function (r) { mineIds[String(r['목표행ID'])] = true; });
  var T = function (v) { return String(v == null ? '' : v).trim(); };
  (goals || []).slice(0, 8).forEach(function (g, i) {
    if (!g || !T(g.목표)) return;
    var gid = String(g.목표행ID || '');
    if (gid && mineIds[gid]) {
      keep[gid] = true;
      var r = byId[gid], patch = { 순위: T(g.순위), 목표: T(g.목표), 계획: T(g.계획), 지원필요: T(g.지원필요), 순번: i + 1 };
      if (Object.keys(patch).some(function (k) { return T(r[k]) !== String(patch[k]); })) { patch.최종수정일 = _nowStr_(); _updateRow_(gsh, r._row, patch); out.updated++; }
    } else if (gid && byId[gid]) { keep[goalReviseRow_(gid, '재사정', raId, { 상태: '진행중', 순위: g.순위, 목표: g.목표, 계획: g.계획, 지원필요: g.지원필요 })] = true; out.adopted++; }
    else { goalCreate_(회원ID, 회원명, '재사정', raId, g, i + 1); out.created++; }
  });
  mine.forEach(function (r) {
    var id = String(r['목표행ID']); if (keep[id]) return;
    if (all.some(function (x) { return String(x['이전목표행ID']) === id; })) return;          // 뒤에 이어 쓴 줄이 있으면 그대로
    _updateRow_(gsh, r._row, { 생성출처ID: raId + ':빠짐', 활성: 'N', 상태: '삭제', 최종수정일: _nowStr_() }); out.removed++;
    var prev = r['이전목표행ID'] ? byId[String(r['이전목표행ID'])] : null;
    if (prev && String(prev['활성']).toUpperCase() !== 'Y' && !all.some(function (x) { return String(x['이전목표행ID']) === String(prev['목표행ID']) && String(x['목표행ID']) !== id && String(x['활성']).toUpperCase() === 'Y'; }))
      _updateRow_(gsh, prev._row, { 활성: 'Y', 최종수정일: _nowStr_() });
  });
  return out;
}
// 중간평가: 재사정 목표 평가결과 반영 + 신규 목표 추가 (이 중간평가ID로 이미 처리했으면 건너뜀)
//   이미 처리한 중간평가를 반려 뒤 고쳐 다시 제출한 경우, 새로 '달성'·'삭제'로 바뀐 목표만 뒤늦게 끝낸다(2026-10-30).
//   예전에는 통째로 건너뛰어서, 첫 제출 때 '유지'로 둔 목표를 재제출에서 '달성'으로 바꿔도 목표가 그대로 살아 있었다.
//   (달성→유지처럼 다시 살리는 변경은 반영하지 않는다 — 끝난 목표는 새 목표로 다시 세운다.)
function _processMidEvalGoals_(회원ID, 회원명, meId, evals, news, 출처유형) {
  출처유형 = 출처유형 || '중간평가';
  var already = _rows_(_goalSheet_()).filter(function (r) { return String(r['생성출처ID']) === String(meId); });
  if (already.length) {
    var all = _rows_(_goalSheet_()), idx = _goalIndex_(all), ended = 0;
    (evals || []).forEach(function (e) {
      if (!e || !e.목표행ID || (e.평가결과 !== '달성' && e.평가결과 !== '삭제')) return;
      var f = _goalFinalRow_(idx, e.목표행ID);
      if (!f || _goalEndOf_(f)) return;                       // 이미 끝났으면 그대로
      goalSetStatus_(f['목표행ID'], e.평가결과 === '달성' ? '완료' : '삭제'); ended++;
    });
    return { skipped: true, ended: ended };
  }
  (evals || []).forEach(function (e) {
    if (!e || !e.목표행ID) return;
    if (e.평가결과 === '달성') goalSetStatus_(e.목표행ID, '완료');
    else if (e.평가결과 === '삭제') goalSetStatus_(e.목표행ID, '삭제');
    else if (e.평가결과 === '유지') goalReviseRow_(e.목표행ID, 출처유형, meId, { 상태: '유지' });
    else if (e.평가결과 === '수정') goalReviseRow_(e.목표행ID, 출처유형, meId, {
      상태: '진행중', 순위: e.순위, 목표: e.목표, 계획: e.계획, 지원필요: e.지원필요
    });
  });
  var base = (evals || []).length;
  (news || []).forEach(function (g, i) {
    if (!g || !String(g.목표 || '').trim()) return;
    goalCreate_(회원ID, 회원명, 출처유형, meId, g, base + i + 1);
  });
  return { ok: true };
}

// 연말평가: 목표마다 고른 결과(유지·달성·수정·삭제)를 중간평가와 똑같이 목표관리에 반영한다 (2026-10-30).
//   목표세트 한 건 = { 목표행ID, 순위, 목표, 계획, 지원필요, 달성도, 달성률, 평가결과, 수정목표, 수정계획, 수정지원필요 }.
//   평가결과를 고르지 않았으면 '유지' — 중간평가 기본값과 같다. 수정이면 수정목표·수정계획·수정지원필요가 새 내용이 된다.
function _processYearEndGoals_(회원ID, 회원명, yeId, set) {
  var evals = (set || []).filter(function (g) { return g && g.목표행ID; }).map(function (g) {
    return { 목표행ID: g.목표행ID, 평가결과: g.평가결과 || '유지', 순위: g.순위,
      목표: g.수정목표 || '', 계획: g.수정계획 || '', 지원필요: g.수정지원필요 || '' };
  });
  return _processMidEvalGoals_(회원ID, 회원명, yeId, evals, [], '연말평가');
}

// ── 약물이력 (§7.1) / 증상관찰 (§7.2) — 최소 구현. UI 확장은 P7 ─────────────
function _medSheet_() {
  return _ensureSheet_(_ss_('개별지원_SS_ID'), '약물이력', [
    '약물이력ID', '회원ID', '약물명', '용량', '복용법', '시작일', '종료일', '변경유형', '등록경로', '작성자', '생성일시']);
}
function medAdd(회원ID, m, 등록경로, 작성자) {
  _requireMemberAccess_(회원ID);
  m = m || {};
  var id = nextSeq_('MD');
  _append_(_medSheet_(), {
    약물이력ID: id, 회원ID: 회원ID, 약물명: m.약물명 || '', 용량: m.용량 || '', 복용법: m.복용법 || '',
    시작일: _ymd_(m.시작일) || _todayYmd_(), 종료일: '', 변경유형: m.변경유형 || '신규',
    등록경로: 등록경로 || '', 작성자: 작성자 || '', 생성일시: _nowStr_()
  });
  return id;
}
function getMemberMeds(회원ID, 현재만) {
  _requireMemberAccess_(회원ID);
  return _rows_(_medSheet_()).filter(function (r) {
    return r['약물이력ID'] && String(r['회원ID']) === String(회원ID) && (!현재만 || !String(r['종료일']).trim());
  }).map(function (r) {
    return {
      약물이력ID: r['약물이력ID'], 약물명: _medNameOf_(r['약물명']), 용량: r['용량'], 복용법: r['복용법'],
      시작일: _ymd_(r['시작일']), 종료일: _ymd_(r['종료일']), 변경유형: r['변경유형'], 등록경로: r['등록경로']
    };
  });
}
// ── 초기면담의 '복용약물' — 면담일 시점에 복용 중이던 약만, 약 하나에 한 줄 (2026-11-15, 사용자 요청) ──────────────────────────
//   예전엔 그 회원의 약물이력 전체(이후에 생긴 것·종료된 것 포함)를 보여 줘서 7월 면담에 10월에 시작한 약이 나왔다.
//   · 면담일에 복용 중 = 시작일이 면담일 이후가 아니고, 종료일이 없거나 면담일 이전이 아님.
//   · 옛 앱시트에서 옮길 때 한 줄에 여러 약이 붙은 기록('인베가주(…) 발프로산나트륨 900mg (Valproate) …')은 약 하나씩 나눈다(')' 뒤 공백 기준, ')' 가 3개 이상일 때만 — 한 약 안의 괄호는 건드리지 않음).
function _medSplitBlob_(text) {
  var out = [];
  // 전각 괄호·특수 공백을 보통 괄호·공백으로 맞춘 뒤 센다(옛 앱시트 글에 섞여 있을 수 있음)
  var norm = String(text == null ? '' : text).replace(/\uFF09/g, ')').replace(/\uFF08/g, '(').replace(/[\u00a0\u3000\u2000-\u200b\u202f\u205f]/g, ' ').replace(/\r/g, '\n');
  norm.split(/\n+/).forEach(function (line) {
    var t = line.trim(); if (!t) return;
    if ((t.match(/\)/g) || []).length >= 3) {          // ')' 로 끝나는 약이 여러 개 붙은 글 — ')' 바로 뒤에 글자가 이어지면 다음 약
      t.split(/\)\s*(?=[가-힣A-Za-z0-9])/).forEach(function (p, i, arr) { p = (i < arr.length - 1 ? p + ')' : p).trim(); if (p) out.push(p); });
      return;
    }
    var gap = t.split(/\s{2,}/).map(function (x) { return x.trim(); }).filter(String);          // 괄호가 없으면 공백 두 칸 이상으로 구분된 3개 이상만
    if (gap.length >= 3) { gap.forEach(function (p) { out.push(p); }); return; }
    out.push(t);
  });
  return out;
}
function _medsAsOf_(회원ID, 날짜) {
  var d = _ymd_(날짜), list = getMemberMeds(회원ID, false).filter(function (m) {
    var s = String(m.시작일 || '').trim(), e = String(m.종료일 || '').trim();
    if (!d) return !e;                       // 면담일을 모르면 지금 복용 중인 것
    if (s && s > d) return false;            // 면담 뒤에 시작한 약
    if (e && e < d) return false;            // 면담 전에 끝난 약
    return true;
  }), out = [];
  list.forEach(function (m) {
    var nm = String(m.약물명 == null ? '' : m.약물명), dose = String(m.용량 || '').trim(), how = String(m.복용법 || '').trim();
    // 옛 앱시트에서 옮길 때 괄호 안의 쉼표('인베가주(장기지속형 주사제, 4주 간격) …')에서 잘못 잘려 약물명은 '인베가주(장기지속형 주사제', 나머지는 용량 칸에 들어간 기록 —
    //   여는 괄호가 닫는 괄호보다 많으면 원래 글로 되붙여서 나눈다.
    if ((nm.match(/\(/g) || []).length > (nm.match(/\)/g) || []).length) { nm = [nm, dose, how].filter(String).join(', '); dose = ''; how = ''; }
    var pieces = _medSplitBlob_(nm);
    if (pieces.length > 1) {          // 한 줄에 여러 약이 붙은 기록 — 약 하나씩. 용량·복용법이 따로 적혀 있으면 마지막 약에 붙인다.
      pieces.forEach(function (p, i) { out.push({ 약물이력ID: m.약물이력ID, 약물명: p, 용량: i === pieces.length - 1 ? dose : '', 복용법: i === pieces.length - 1 ? how : '' }); });
    } else out.push({ 약물이력ID: m.약물이력ID, 약물명: pieces[0] || '', 용량: dose, 복용법: how });
  });
  return out.filter(function (x) { return x.약물명 || x.용량 || x.복용법; });
}
// 편집기 진단: 초기면담 문서의 복용약물이 왜 나뉘지 않는지 볼 때 — 그 회원 약물이력의 약물명 원문을 글자 코드까지 보여 준다. 읽기 전용.
//   인자를 안 넣고 실행하면 면담일이 2026-07-22 인 초기면담 전부(이름 없이 회원번호만)를, 일지ID 를 넣으면 그 문서 하나를 본다.
function 진단_복용약물원문(초기면담ID) {
  _requireSuperAdmin_();
  var all = _rows_(_ispSheet_('초기면담')), id = (typeof 초기면담ID === 'string') ? 초기면담ID.trim() : '';
  var docs = id ? all.filter(function (x) { return String(x['일지ID']) === id; }) : all.filter(function (x) { return _ymd_(x['면담일']) === '2026-07-22'; });
  if (!docs.length) { Logger.log(id ? '초기면담을 찾을 수 없습니다: ' + id : '면담일이 2026-07-22 인 초기면담이 없습니다. 일지ID 를 넣어 실행하세요(예: 진단_복용약물원문(\'IM0001\') 은 편집기 실행 칸에서 코드로 부를 수 없으니, 아래 목록의 일지ID 를 쓰는 대신 이 함수 안의 날짜를 바꿔 쓰세요).'); return; }
  docs.forEach(function (r) {
    var meds = getMemberMeds(r['회원ID'], false);
    Logger.log('■ ' + r['일지ID'] + ' · ' + r['회원ID'] + ' · 면담일 ' + _ymd_(r['면담일']) + ' · 약물이력 ' + meds.length + '줄');
    meds.forEach(function (m) {
      var raw = String(m.약물명 == null ? '' : m.약물명);
      Logger.log('  ' + m.시작일 + ' ~ ' + m.종료일 + ' | 용량[' + m.용량 + '] 복용법[' + m.복용법 + '] | 약물명(' + raw.length + '자) ' + JSON.stringify(raw).replace(/[^\x20-\x7e]/g, function (c) { return /[가-힣]/.test(c) ? c : '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); }));
    });
    Logger.log('  → 화면에 나오는 약: ' + JSON.stringify(_medsAsOf_(r['회원ID'], r['면담일']).map(function (x) { return x.약물명; })));
  });
}
function _symSheet_() {
  return _ensureSheet_(_ss_('개별지원_SS_ID'), '증상관찰', [
    '관찰ID', '회원ID', '발생일자', '증상', '증상변화내용', '상세내용', '등록경로', '작성자', '생성일시']);
}
function symptomAdd(회원ID, 발생일자, 증상, 변화, 상세, 등록경로, 작성자) {
  _requireMemberAccess_(회원ID);
  var id = nextSeq_('SY');
  _append_(_symSheet_(), {
    관찰ID: id, 회원ID: 회원ID, 발생일자: _ymd_(발생일자) || _todayYmd_(),
    증상: 증상 || '', 증상변화내용: 변화 || '', 상세내용: 상세 || '',
    등록경로: 등록경로 || '', 작성자: 작성자 || '', 생성일시: _nowStr_()
  });
  return id;
}

// ── 초기면담 하위시트: 병력이력 / 가족구성원 ──────────────────────────────
function _admSheet_() {
  return _ensureSheet_(_ss_('개별지원_SS_ID'), '병력이력', [
    '이력ID', '회원ID', '초기면담ID', '연도', '입원병원', '입원유형', '입원기간', '생성일시']);
}
function _famSheet_() {
  return _ensureSheet_(_ss_('개별지원_SS_ID'), '가족구성원', [
    '구성원ID', '회원ID', '초기면담ID', '가족관계', '성별', '나이', '직업', '동거여부', '관계질', '지지도', '기타정보', '생성일시']);
}
function _deleteBy_(sh, colIdx, val) {
  if (colIdx == null || sh.getLastRow() < 2) return;
  var c = sh.getRange(2, colIdx + 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = c.length - 1; i >= 0; i--) if (String(c[i][0]) === String(val)) sh.deleteRow(i + 2);
}
// 입원 시기(년·월) — 화면의 month 입력("2019-03")을 "2019년 3월" 글자로 남긴다. 그대로 쓰면 구글시트가
//   날짜로 바꿔버려 읽을 때 Date 가 섞여 나온다(예전 연도만 적던 값 "2019" 는 그대로 둔다).
function _admYm_(v) {
  var m = String(v || '').match(/^(\d{4})-(\d{1,2})$/);
  return m ? m[1] + '년 ' + Number(m[2]) + '월' : (v || '');
}
function _saveAdmissions_(회원ID, imId, rows) {
  var sh = _admSheet_(), hm = _headerMap_(sh);
  _deleteBy_(sh, hm['초기면담ID'], imId);
  (rows || []).forEach(function (x) {
    if (!x || !String((x.연도 || '') + (x.입원병원 || '')).trim()) return;
    _append_(sh, {
      이력ID: nextSeq_('AD'), 회원ID: 회원ID, 초기면담ID: imId,
      연도: _admYm_(x.연도), 입원병원: x.입원병원 || '', 입원유형: x.입원유형 || '', 입원기간: x.입원기간 || '',
      생성일시: _nowStr_()
    });
  });
}
function _saveFamily_(회원ID, imId, rows) {
  var sh = _famSheet_(), hm = _headerMap_(sh);
  _deleteBy_(sh, hm['초기면담ID'], imId);
  (rows || []).forEach(function (x) {
    if (!x || !String((x.가족관계 || '') + (x.직업 || '')).trim()) return;
    _append_(sh, {
      구성원ID: nextSeq_('FM'), 회원ID: 회원ID, 초기면담ID: imId,
      가족관계: x.가족관계 || '', 성별: x.성별 || '', 나이: x.나이 || '', 직업: x.직업 || '',
      동거여부: x.동거여부 || '', 관계질: x.관계질 || '', 지지도: x.지지도 || '', 기타정보: x.기타정보 || '',
      생성일시: _nowStr_()
    });
  });
}
function _subRows_(name, keyCol, keyVal) {
  return _rows_(_sheet_('개별지원_SS_ID', name))
    .filter(function (r) { return String(r[keyCol]) === String(keyVal); })
    .map(function (r) { var o = {}; for (var k in r) { if (k === '_row') continue; o[k] = _pdfSafe_(r[k]); } return o; });
}

// ── 저장 ─────────────────────────────────────────────────────────────────
// data = { 일지ID?(수정), 회원ID, ...fields, 작성자직원ID,
//          입원력?:[], 가족력?:[], 복용약물?:[], 목표?:[], 목표세트?:[], 목표재수립?:[], 신규목표?:[] }
// 월별기록을 제출(저장)하면 같은 회원·같은 달의 임시저장은 정식 기록으로 바뀐 것이므로 남기지 않는다(2026-11-10, 사용자: 임시저장한 게 저장으로 바뀌어야 한다).
//   임시저장에서 '이어쓰기'로 제출하면 그 임시저장은 draftId 로 이미 지워진다. 이 함수는 임시저장을 다시 열지 않고 새 작성창에서 같은 회원·같은 달을 또 써서 제출한 경우를 정리한다 —
//   그대로 두면 목록에 임시저장과 저장이 둘 다 남는다. 같은 회원·같은 기록월·같은 연도의 월별기록 임시저장만 지운다(다른 달·다른 해·다른 회원은 그대로).
function _sweepMonthlyDrafts_(회원ID, month, year, 기록일) {
  var sh = _draftSheet_(), hm = _headerMap_(sh), last = sh.getLastRow(); if (last < 2) return 0;
  var vals = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues(), n = 0;
  for (var i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][hm['일지종류']]) !== 'isp:월별기록') continue;
    var d = {}; try { d = JSON.parse(vals[i][hm['데이터JSON']] || '{}'); } catch (e) { continue; }
    if (String(d.회원ID || '') !== String(회원ID)) continue;
    if (Number(String(d.기록월 || '').replace(/\D/g, '')) !== Number(month)) continue;
    var dd = String(_ymd_(d.기록일) || ''), sd = String(_ymd_(기록일) || '');
    if (dd && sd && dd !== sd) continue;          // 같은 달이라도 기록일이 다르면 별개 기록이라 남긴다(2026-11-11 사용자: 같은 달 여러 건은 작성일이 다르니 따로 두고 나중에 고치면 된다)
    var y = Number(d.기록연도) || Number(String(d.기록일 || '').slice(0, 4)) || Number(String(_nowLike_(vals[i][hm['생성일시']]) || '').slice(0, 4));
    if (y && y !== Number(year)) continue;
    // 지우기 전에 '삭제된임시저장백업' 탭에 그대로 복사해 둔다(2026-11-11) — 같은 회원·같은 달이라도 날짜가 다른 별개 기록(예: 10월 만남을 기록월 11로 잡아 둔 임시저장)일 수 있어서, 잘못 지워도 되살릴 수 있게.
    safe_(function () {
      var bk = _ensureSheet_(_ss_('개별지원_SS_ID'), '삭제된임시저장백업', ['삭제일시', '사유', '임시ID', '작성자', '일지종류', '데이터JSON', '생성일시', '수정일시']);
      _append_(bk, { 삭제일시: _nowStr_(), 사유: '같은 회원·같은 달 월별기록을 정식으로 제출해 정리(_sweepMonthlyDrafts_)', 임시ID: vals[i][hm['임시ID']], 작성자: vals[i][hm['작성자']], 일지종류: vals[i][hm['일지종류']], 데이터JSON: vals[i][hm['데이터JSON']], 생성일시: _nowLike_(vals[i][hm['생성일시']]), 수정일시: _nowLike_(vals[i][hm['수정일시']]) });
    });
    safe_(function () { _draftSigDelete_(vals[i][hm['임시ID']]); });
    sh.deleteRow(i + 2); n++;
  }
  return n;
}
// 월별기록 문서의 (연도, 월) — 기록월·기록연도가 있으면 그것, 없으면 기록일에서
function _mrYmOfRow_(r) {
  var d = String(_ymd_(r['기록일']) || '');
  var m = Number(String(r['기록월'] == null ? '' : r['기록월']).replace(/\D/g, '')) || Number(d.slice(5, 7)) || 0;
  var y = Number(r['기록연도']) || Number(d.slice(0, 4)) || 0;
  return { y: y, m: m };
}
function _mrYmOfData_(data) { return _mrYmOfRow_({ 기록일: data.기록일, 기록월: data.기록월, 기록연도: data.기록연도 || new Date().getFullYear() }); }
// 같은 회원·같은 연도·같은 달의 정식 월별기록(시트에 있는 문서) — 기록일 최근순. ym = {y, m}
function _mrFormalSame_(회원ID, ym, exceptId) {
  if (!회원ID || !ym || !ym.m) return [];
  return (safe_(function () { return _ispRows_('월별기록', true); }) || []).filter(function (r) {
    if (!r['일지ID'] || String(r['회원ID']).trim() !== String(회원ID).trim()) return false;
    if (exceptId && String(r['일지ID']) === String(exceptId)) return false;
    var x = _mrYmOfRow_(r); return x.m === ym.m && (!ym.y || !x.y || x.y === ym.y);
  }).map(function (r) {
    return { 일지ID: String(r['일지ID']), 기록일: String(_ymd_(r['기록일']) || ''), 월: _mrYmOfRow_(r).m, 결재상태: String(r['결재상태'] || ''), 작성자: String(r['작성자'] == null ? '' : r['작성자']), raw: r };
  }).sort(function (a, b) { return a.기록일 < b.기록일 ? 1 : a.기록일 > b.기록일 ? -1 : 0; });
}
// 화면용 — 회원·달을 고르면 이미 작성한 월별기록이 있는지(있으면 불러와 고치게). 수정가능 = 작성자 본인이거나 최고관리자(열람 화면의 [✏️ 수정] 과 같은 규칙).
function findMonthlyRecord(회원ID, 연도, 월) {
  var g = _requireStaff_();
  _requireMemberAccess_(회원ID);
  var ym = { y: Number(연도) || new Date().getFullYear(), m: Number(String(월 == null ? '' : 월).replace(/\D/g, '')) || 0 };
  var me = g.employee ? String(g.employee.직원ID || '') : '';
  var list = _mrFormalSame_(회원ID, ym).filter(function (x) { return docVisible_(g, x.raw); }).map(function (x) {
    var e = x.작성자 ? safe_(function () { return _getEmployeeById_(x.작성자); }) : null;
    return { 일지ID: x.일지ID, 기록일: x.기록일, 월: x.월, 결재상태: x.결재상태, 작성자명: (e && e.이름) || '', 수정가능: !!(g.superAdmin || (me && x.작성자 === me)) };
  });
  return { list: list };
}

// 월별기록 등 ISP 한 건의 저장 줄(rowObj)을 조립한다 — saveISP 와 원격 서명 요청(86_remote_sign.js)이 같은 줄·같은 서명 해시를 내게 분리(2026-12-02). 시트에는 쓰지 않는다.
//   id = 이미 저장된 일지ID(없으면 새 문서). 돌려주는 값: { rowObj, 라벨 }
function _ispRowFor_(code, T, data, member, authorId, author, id, exRowArg) {          // exRowArg(선택): 이미 읽은 그 문서 행(없는 문서면 null) — 주면 다시 읽지 않는다
  var 회원ID = member.회원ID || data.회원ID || '';
  var year = new Date().getFullYear();
  var dateVal = data[T.dateKey] || _todayYmd_();
  var labelDate;
  if (code === '월별기록') {
    var mm = Number(data.기록월) || (new Date().getMonth() + 1);
    labelDate = new Date(year, mm - 1, 1);
  } else if (['중간평가', '연말평가'].indexOf(code) !== -1) {
    labelDate = new Date(year, 0, 1);
  } else {
    labelDate = dateVal;
  }
  var 라벨 = buildLabel(T.라벨, { 회원명: member.이름, date: labelDate });

  var 작성주체 = data.작성주체 || T.작성주체 || '직원';
  var rowObj = {
    라벨: 라벨, 회원ID: 회원ID, 회원명: member.이름,
    작성자: authorId || '', 작성자명: author ? author.이름 : (작성주체 === '회원' ? member.이름 : ''),
    작성주체: 작성주체
  };
  var 스킵타입 = ['section', 'member', 'meds', 'admissions', 'family', 'goals', 'monthgoals', 'midgoals', 'matrix', 'evalgoals', 'icfcompare', 'memberinfo', 'signature'];
  T.fields.forEach(function (ff) {
    if (ff.t === 'matrix') {
      (ff.rows || []).forEach(function (r, ri) {
        (ff.cols || []).forEach(function (c, ci) {
          var key = ff.k + '_' + (ri + 1) + '_' + (ci + 1);
          rowObj[key] = data[key] != null ? data[key] : '';
        });
      });
      return;
    }
    if (ff.t === 'evalgoals') { rowObj[ff.k + 'JSON'] = JSON.stringify(data[ff.k] || []); return; }
    if (ff.t === 'recovery') { rowObj[ff.k] = _recoveryClean_(data[ff.k]); return; }          // 72_annual.js
    if (스킵타입.indexOf(ff.t) !== -1) return;
    if (ff.t === 'categories') {
      // 직원이 고르는 칸이 아니다 — 저장 시점에 기록월 기준으로 서버가 판정한 값을 "취업회원, 청년회원" 식으로 남긴다.
      var cm = Number(data.기록월) || (new Date().getMonth() + 1);
      var cEnd = year + '-' + ('0' + cm).slice(-2) + '-' + ('0' + new Date(year, cm, 0).getDate()).slice(-2);
      var cats = safe_(function () { return _calcCategories_(member, safe_(function () { return getEmploymentRecords(회원ID); }), safe_(function () { return getResidenceRecords(회원ID); }), year, cm, safe_(function () { return _건강요약_(회원ID, cEnd); })); });
      rowObj[ff.k] = Array.isArray(cats) ? cats.map(function (c) { return c.구분; }).join(', ') : '';
      return;
    }
    if ((ff.t === 'radio' || ff.t === 'select') && ff.other) {
      // 한 가지 선택 + '기타' 직접 입력 — "기타(내용)" 로 한 칸에 남기고 내용은 _기타 열에도 따로 둔다
      var rv = String(data[ff.k] || ''), re2 = String(data[ff.k + '_기타'] || '').trim();
      var isEtc = rv === '기타' || rv.indexOf('기타(') === 0;
      if (!isEtc) re2 = '';
      rowObj[ff.k] = isEtc ? (re2 ? '기타(' + re2 + ')' : '기타') : rv;
      rowObj[ff.k + '_기타'] = re2;
      return;
    }
    if (ff.t === 'onset') {
      // 발병(Onset) 연도(4자리) — 회원 생년월일의 연도와의 차이로 '만 N세'를 서버에서 계산해 Onset연령 열에 남긴다
      var oy = String(data[ff.k] == null ? '' : data[ff.k]).trim();
      var by = String(_ymd_(member && member.생년월일) || '').slice(0, 4);
      rowObj[ff.k] = oy;
      rowObj['Onset연령'] = (/^\d{4}$/.test(oy) && /^\d{4}$/.test(by)) ? Math.max(0, Number(oy) - Number(by)) : '';
      return;
    }
    if (ff.t === 'checks') {
      // 선택 항목을 옵션 순서대로 ", " 로 이어 한 칸에 저장 — '기타'는 "기타(입력 내용)". 입력 내용은 _기타 열에도 따로 둔다.
      var sel = _checksSelected_(ff, data[ff.k]), etc = String(data[ff.k + '_기타'] || '').trim();
      if (sel.indexOf('기타') === -1) etc = '';
      rowObj[ff.k] = sel.map(function (o) { return (o === '기타' && etc) ? '기타(' + etc + ')' : o; }).join(', ');
      if (ff.other) rowObj[ff.k + '_기타'] = etc;
      return;
    }
    rowObj[ff.k] = data[ff.k] != null ? data[ff.k] : '';
  });
  if (code === '월별기록') {
    rowObj['기록연도'] = year;
    rowObj['목표세트JSON'] = JSON.stringify(data.목표세트 || []);
  }
  if (code === '연말평가') {
    rowObj['평가연도'] = year;
    rowObj['목표세트JSON'] = JSON.stringify(data.목표세트 || []);
  }
  if (code === '중간평가') {
    rowObj['평가연도'] = year;
    rowObj['목표평가JSON'] = JSON.stringify({ evals: data.목표재수립 || [], news: data.신규목표 || [] });
  }

  if (code === '월별기록') {          // 어느 양식으로 쓴 기록인지 고정 — 이미 저장된 기록은 그 판을 유지(없으면 옛 규칙으로 판정해 고정), 새 기록은 화면에서 쓴 판(없으면 10월부터 V2)
    var exMr = id ? (exRowArg !== undefined ? exRowArg : _ispRowById_(code, id)) : null;
    var nv = String(data.양식판 || '').toLowerCase();
    if (exMr) { var ev = String(exMr['양식판'] || '').toLowerCase(); rowObj['양식판'] = (ev === 'v1' || ev === 'v2') ? ev : _mrVer_(exMr); }
    else rowObj['양식판'] = (nv === 'v1' || nv === 'v2') ? nv : _mrVerNew_(data);
  }
  return { rowObj: rowObj, 라벨: 라벨 };
}

function saveISP(code, data, submit, draftId) {
  var _g = _requireStaff_();
  var T = ISP_TYPES[code];
  if (!T) return { success: false, message: 'ISP 종류 오류: ' + code };
  data = data || {};
  var authorId = _authorIdFor_(_g, data);
  var author = authorId ? _getEmployeeById_(authorId) : null;
  var 회원ID = data.회원ID || '';
  var member = 회원ID ? getMember(회원ID) : null;
  if (!member) return { success: false, message: '회원을 선택하세요.' };

  if (!submit) {
    // 이미 저장된 문서를 고치다 임시저장할 땐 문서 행에 이미 있는 서명 이미지는 임시저장에 넣지 않는다(2026-11-11) — 서명 두 장이 칸 한도(5만 자)를 넘겨 임시저장에서 '서명 이미지가 빠졌습니다' 로 사라지던 문제.
    //   이어 쓸 때 화면이 문서 행에서 다시 채운다. 이 편집에서 새로 한 서명(행과 다른 값)은 그대로 둔다.
    if (data.일지ID) {
      var exDraft = _ispRowById_(code, data.일지ID);
      if (exDraft) ['회원서명', '직원서명'].forEach(function (k) { if (String(data[k] || '') && String(data[k]) === String(exDraft[k] || '')) data[k] = ''; });
    }
    var dd = draftSave_(_draftOwnerId_(_g), 'isp:' + code, data, draftId);
    return { success: true, draft: true, draftId: dd.draftId, savedAt: dd.savedAt, note: dd.note, reused: !!dd.reused };
  }
  for (var i = 0; i < T.fields.length; i++) {
    var f = T.fields[i];
    if (f.req && f.t !== 'member' && !String(data[f.k] || '').trim())
      return { success: false, message: f.k + ' 을(를) 입력하세요.' };
  }

  if (!_noAppr_(code, T)) {          // 직급 방식은 행을 쓰기 전에 막는다(상신은 행을 쓴 뒤 오류가 삼켜진다)
    var capP = getJournalDef(code) || { 일지종류코드: code };
    var pcP = approvalPrecheck_(authorId, _capStage_(capP, capP['결재상한'] || T.결재상한 || '팀장'), data.picks); if (pcP) return pcP;
  }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = _ispSheet_(code);
    var id = data.일지ID;
    var exRow = id ? _ispRowById_(code, id) : null;          // 잠금 안에서 한 번만 읽고 아래에서 재사용(행 번호는 exRow._row)
    if (id) { var denP = _editDenied_(_g, exRow); if (denP) return { success: false, message: denP }; }          // 남의 문서 덮어쓰기 막기(50_perm.js)
    var year = new Date().getFullYear();
    var dateVal = data[T.dateKey] || _todayYmd_();
    // 같은 문서는 하나(41_dup.js) — 월별기록은 회원·월, 재사정·평가·초기면담은 회원·연도. 이미 있으면 그 문서를 열어 고친다.
    var dupPatch = { 기록월: new Date().getMonth() + 1, 기록연도: year }; dupPatch[T.dateKey] = _todayYmd_();
    if (code !== '월별기록') delete dupPatch.기록연도;
    var dupI = _dupBlock_(_g, 'isp:' + code, _dupWith_(data, dupPatch), id);
    if (dupI) return dupI;
    _mwAttach_(code, data, exRow);          // 회원이 앱에서 매긴 목표 점수를 서버가 요청 시트에서 직접 붙인다(화면 값은 버림) — 서명 해시·저장 줄보다 먼저(85_member_write.js)
    var built = _ispRowFor_(code, T, data, member, authorId, author, id, exRow);
    var rowObj = built.rowObj, 라벨 = built.라벨;
    var sigNotice = '';
    if (_SIG_CODES_.indexOf(code) !== -1) {
      var sg = _applySignature_(code, T, data, exRow, authorId, author ? author.이름 : '', rowObj);
      if (sg.err) return { success: false, message: sg.err };
      sigNotice = sg.notice;
    }
    if (id) {
      _updateRow_(sh, exRow ? exRow._row : _ispRowNum_(code, id), rowObj);          // 행이 없으면 _ispRowNum_ 이 예전처럼 오류를 낸다
    } else {
      id = nextSeq_(T.prefix);
      rowObj['일지ID'] = id;
      rowObj['결재JSON'] = '';
      rowObj['결재상태'] = _noAppr_(code, T) ? '완료' : '작성';
      rowObj['PDF_URL'] = ''; rowObj['생성일시'] = _nowStr_();
      _append_(sh, rowObj);
    }

    // ── 하위시트 / 목표 ──
    if (code === '초기면담') {
      safe_(function () { _saveAdmissions_(회원ID, id, data.입원력 || []); });
      safe_(function () { _saveFamily_(회원ID, id, data.가족력 || []); });
      (data.복용약물 || []).forEach(function (mm2) {
        if (mm2 && String(mm2.약물명 || '').trim())
          safe_(function () { medAdd(회원ID, { 약물명: mm2.약물명, 용량: mm2.용량, 복용법: mm2.복용법, 시작일: dateVal, 변경유형: '신규' }, id, authorId); });
      });
    }
    if (code === '재사정') safe_(function () { _syncReassessmentGoals_(회원ID, member.이름, id, data.목표 || []); });
    if (code === '재사정') safe_(function () { _saveReassessIcf_(id, 회원ID, member.이름, dateVal, data); });
    if (code === '중간평가') safe_(function () { _processMidEvalGoals_(회원ID, member.이름, id, data.목표재수립 || [], data.신규목표 || []); });
    if (code === '연말평가') safe_(function () { _processYearEndGoals_(회원ID, member.이름, id, data.목표세트 || []); });
    var goalNotice = '';
    if (code === '월별기록' && _mrGoalEditOpen_(year, data.기록월)) {          // 올해 8~11월 — 고친·추가한 목표를 목표관리에 반영하고 저장본의 목표행ID 를 새 줄로 바꿔 둔다
      var ge = safe_(function () { return _applyMonthlyGoalEdits_(회원ID, member.이름, id, data.목표세트 || []); });
      if (ge && (ge.changed || ge.added || ge.dropped)) safe_(function () { _updateRow_(sh, _ispRowNum_(code, id), { 목표세트JSON: JSON.stringify(data.목표세트 || []) }); });
      if (ge) goalNotice = (ge.changed || ge.added ? '목표 ' + (ge.changed ? '수정 ' + ge.changed + '건' : '') + (ge.changed && ge.added ? ', ' : '') + (ge.added ? '추가 ' + ge.added + '건' : '') + '을 목표 목록에 반영했습니다(다음 달 월별기록과 연말평가부터 나옵니다). ' : '') + (ge.notes || []).join(' ');
    }
    if (draftId) draftDelete_(draftId);
    if (code === '월별기록') safe_(function () { _sweepMonthlyDrafts_(회원ID, Number(data.기록월) || (new Date().getMonth() + 1), year, data.기록일); });
    if (_RS_CODES_.indexOf(code) >= 0 && data.원격서명요청ID) safe_(function () { _rsMarkSubmitted_(data.원격서명요청ID, id); });
    if (_RS_CODES_.indexOf(code) >= 0) safe_(function () { _rsCancelActiveFor_(회원ID, Number(data.기록월), data.원격서명요청ID, code); });          // 패드·화면 서명·서명 불가로 제출했으면 남은 원격 서명 요청은 닫는다          // 원격 서명 요청을 '제출'로 닫는다(86_remote_sign.js)
    if (_MW_CODES_.indexOf(code) >= 0 && data.회원작성ID) safe_(function () { _mwMarkApplied_(data.회원작성ID, 회원ID, id, Number(data.기록월), code, _mwYearOfRow_(code, data)); });          // 회원 앱에서 보낸 글을 넣어 제출한 요청은 '반영'(85_member_write.js, 월별기록·재사정·중간평가·연말평가)

    _ISP_LITE_CACHE_ = {};          // 이 실행에서 기억해 둔 가벼운 목록은 이제 옛 값
    var res = { success: true, 일지ID: id, 라벨: 라벨 };
    if (sigNotice || goalNotice) res.notice = (sigNotice ? sigNotice + ' ' : '') + goalNotice;
    var ref = safe_(function () { return _ispRef_(code, id); });          // 저장 뒤 한 번만(회원이 바뀌었을 수 있어 저장 뒤 값으로)
    if (_noAppr_(code, T)) {
      if (data.일지ID && authorId) safe_(function () { approvalSubmit_(ref, authorId, ''); });
      safe_(function () { _cdsSyncRow_(T.sheet, id); });          // 문서함 완료 요약에 한 줄(92_inbox_done.js)          // 회수(임시저장)로 돌려 둔 문서를 고쳐 다시 제출하면 결재 상태를 '결재완료'로 되돌린다(예전엔 회수 상태가 그대로 남았다, 2026-11-11)
      _pdfAfterSave_(ref, lock);
      res.approval = { state: '완료', status: '완료' };
    } else {
      var capDef = getJournalDef(code) || { 일지종류코드: code }, cap = _capStage_(capDef, capDef['결재상한'] || T.결재상한 || '팀장');
      res.approval = safe_(function () { return approvalSubmit_(ref, authorId, cap, data.picks); });
    }
    return res;
  } finally { lock.releaseLock(); }
}

// ── 조회 ─────────────────────────────────────────────────────────────────
function getISPTypes() {
  return Object.keys(ISP_TYPES).map(function (c) {
    var t = ISP_TYPES[c];
    return { code: c, 명: t.명, prefix: t.prefix, dateKey: t.dateKey, 결재없음: _noAppr_(c, t), 결재상한: _capOf_(c, t), 작성주체: t.작성주체 || '직원', fields: t.fields };
  });
}
function getISPConfig() {
  _requireStaff_();
  return {
    types: getISPTypes(),
    목표영역: 목표영역_LIST,
    members: safe_(function () {
      var mm = getMembers({ 이용상태: '등록' });
      var 정원 = mm.filter(function (m) { return String(m.이용구분 || '') === '정원회원'; });
      return (정원.length ? 정원 : mm).map(function (m) { return { 회원ID: m.회원ID, 이름: m.이름 }; });
    })
  };
}
function getISPList(code, filter) {
  var _g = _requireStaff_();
  filter = filter || {};
  if (!ISP_TYPES[code]) return [];
  var dk = ISP_TYPES[code].dateKey;
  var rows = _ispRows_(code).filter(function (r) {
    if (!r['일지ID']) return false;
    if (filter.회원ID && String(r['회원ID']) !== String(filter.회원ID)) return false;
    if (filter.q && String(r['라벨']).indexOf(filter.q) === -1) return false;
    return true;
  });
  // viewer 는 서버가 세션에서 직접 판정 — client 가 보낸 filter.viewerEmpId 는 신뢰하지 않는다.
  if (!_g.superAdmin) rows = filterViewableIndividual(_g.employee.직원ID, rows);
  rows = filterVisibleDocs_(_g, rows);
  var needSig = (code === '월별기록' || code === '연말평가') && ISP_TYPES[code].fields.some(function (f) { return f.t === 'signature'; });          // 서명이 필수인 종류만 서명 빠짐을 알려 준다
  var isMonthly = code === '월별기록';
  return rows.map(function (r) {
    var o = {
      일지ID: r['일지ID'], 라벨: r['라벨'], 회원ID: r['회원ID'], 회원명: r['회원명'],
      작성자명: r['작성자명'], 작성자: r['작성자'], 일시: _ymd_(r[dk] || r['생성일시']),
      결재상태: r['결재상태'], PDF_URL: r['PDF_URL'],
      서명빠짐: needSig ? _sigMissing_(r) : ''
    };
    if (isMonthly) {          // 월별기록 목록은 기록일(대개 쓴 날)이 아니라 '어느 달 기록인가'(기록월)로 보여 준다(2026-11-16 사용자 요청)
      var ymd = String(_ymd_(r['기록일']) || ''), mo = Number(r['기록월']) || Number(ymd.slice(5, 7)) || 0;
      var yr = Number(r['기록연도']) || Number(ymd.slice(0, 4)) || Number(String(_ymd_(r['생성일시']) || '').slice(0, 4)) || 0;
      if (mo) o.기록월키 = (yr || '') + '-' + ('0' + mo).slice(-2);
    }
    return o;
  }).sort(function (a, b) { return isMonthly ? String(b.기록월키 || '').localeCompare(String(a.기록월키 || '')) || (b.일시 || '').localeCompare(a.일시 || '') : (b.일시 || '').localeCompare(a.일시 || ''); });
}
function getISP(code, id) {
  var _g = _requireStaff_();
  try {
    var T = ISP_TYPES[code];
    if (!T) return { _err: '알 수 없는 ISP 종류: ' + code };
    var r = _ispRowById_(code, String(id).trim());
    if (!r) return { _err: '일지를 찾을 수 없습니다: ' + id };
    if (!_g.superAdmin && r['회원ID'] &&
        !canViewIndividual(_g.employee.직원ID, r['회원ID']) &&
        !_canViewViaApproval_(_g.employee.직원ID, r['결재JSON'])) {
      return { _err: '이 기록을 열람할 권한이 없습니다. (담당자·담당 팀장·국장·원장 또는 결재선에 있는 사람만)' };
    }
    if (!docVisible_(_g, r)) return { _err: _DOC_HIDDEN_MSG_ };

    var out = { code: code, 명: T.명, fields: JSON.parse(JSON.stringify(T.fields)), row: {}, approval: null, sub: {}, 삭제: _docDeleteInfo_(_g, r) };
    try { out.approval = r['결재JSON'] ? JSON.parse(r['결재JSON']) : null; } catch (e) {}
    for (var k in r) { if (k === '_row') continue; out.row[k] = _pdfSafe_(r[k]); }

    var 회원ID = r['회원ID'];
    out.member = safe_(function () { return getMember(회원ID); });
    if (code === '초기면담') {
      out.sub.입원력 = safe_(function () { return _subRows_('병력이력', '초기면담ID', id); });
      out.sub.가족력 = safe_(function () { return _subRows_('가족구성원', '초기면담ID', id); });
      out.sub.복용약물 = safe_(function () { return _medsAsOf_(회원ID, r['면담일']); });          // 면담일 시점에 복용 중이던 약만(약 하나씩)
    }
    if (code === '재사정') {
      out.sub.목표 = safe_(function () {
        return _rows_(_goalSheet_()).filter(function (g) { return String(g['생성출처ID']) === String(id); }).map(_goalView_);
      });
    }
    if (code === '월별기록' || code === '연말평가') {
      try { out.sub.목표세트 = JSON.parse(r['목표세트JSON'] || '[]'); } catch (e) { out.sub.목표세트 = []; }
      // 새 양식(2026-11~) 월별기록 보기의 '회원 변화 기록' — PDF 와 같은 글(이 달에 기록한 증상·약물·취업·주거·기타 변화)
      if (code === '월별기록' && _mrVer_(r) === 'v2' && String(r['회원변화기록'] || '').trim() !== '변화 없음') out.sub.변화기록 = safe_(function () { return _mrChangeText_(r); }) || '';
    }
    if (code === '중간평가') {
      try { out.sub.목표평가 = JSON.parse(r['목표평가JSON'] || '{}'); } catch (e) { out.sub.목표평가 = {}; }
    }
    // evalgoals 위젯 값 복원
    (T.fields || []).forEach(function (f) {
      if (f.t === 'evalgoals') { try { out.sub[f.k] = JSON.parse(r[f.k + 'JSON'] || '[]'); } catch (e) { out.sub[f.k] = []; } }
    });
    return out;
  } catch (err) { return { _err: err.toString() }; }
}
function actISPApproval(code, id, actorEmpId, action, opinion) {
  _requireStaff_();
  return approvalAct_(_ispRef_(code, id), actorEmpId, action, opinion);
}

// ── 화면 보조 ────────────────────────────────────────────────────────────
function getMonthGoals(회원ID, month) { _requireMemberAccess_(회원ID); return safe_(function () { return goalsForMonth_(회원ID, month); }); }
// 연말평가 '연간 목표 점검'에 보기 전용으로 덧붙일 목록 — 그 해에 세웠다가 '달성'(완료)·'삭제'로 끝난 목표.
//   진행 중·유지 목표는 getMonthGoals(회원ID, 12) 가 주므로 여기에는 없다. 한 목표를 고쳐 쓴 이력은 활성 행만 남아 중복이 없다.
//   그 해에 생성됐거나 그 해에 상태가 바뀐 것만(재작년에 끝난 목표는 제외). 달성도 입력·저장과 무관하다.
function getYearEndedGoals(회원ID, year) {
  _requireMemberAccess_(회원ID);
  return safe_(function () {
    var Y = String(year || new Date().getFullYear());
    return _rows_(_goalSheet_()).filter(function (r) {
      if (!r['목표행ID'] || String(r['회원ID']) !== String(회원ID)) return false;
      if (String(r['활성']).toUpperCase() !== 'Y') return false;
      var st = String(r['상태']);
      if (st !== '완료' && st !== '삭제') return false;
      return _yr_(r['생성일시']) === Y || _yr_(r['최종수정일']) === Y;
    }).map(function (r) {
      var v = _goalView_(r);
      return { 목표행ID: v.목표행ID, 순위: v.순위, 목표: v.목표, 계획: v.계획, 지원필요: v.지원필요,
        결과: String(r['상태']) === '완료' ? '달성' : '삭제', 일자: _ymd_(r['최종수정일']) };
    }).sort(function (a, b) { return String(a.일자).localeCompare(String(b.일자)); });
  }) || [];
}
// 중간평가에서 평가할 목표 — 재사정 목표 + 취업장방문일지에서 세운 목표(아직 재사정으로 승계 전인 것). 2026-10 확대.
function getReassessGoals(회원ID) {
  _requireMemberAccess_(회원ID);
  return safe_(function () { return _reassessGoals_(회원ID); });
}
function _reassessGoals_(회원ID) {          // 권한 확인 없는 같은 목록 — 회원 앱 작성 요청(85_member_write.js)도 쓴다
  var seen = {};
  return goalsActive(회원ID, '재사정', ['진행중', '유지']).concat(goalsActive(회원ID, '취업장방문', ['진행중', '유지']))
    .filter(function (g) { if (seen[g.목표행ID]) return false; seen[g.목표행ID] = 1; return true; });
}
function getGoalHistory(회원ID) { _requireMemberAccess_(회원ID); return safe_(function () { return goalHistory(회원ID); }); }

// ── 월별기록 결재 없음 전환 (2026-10-31, 사용자 결정: 월별기록은 결재받는 문서가 아님) ─────────────────────
//   새로 쓰는 월별기록은 ISP_TYPES.월별기록.결재없음 으로 바로 완료된다(연말평가와 같음). 아래는 이미 결재 중이던 문서와 일지정의 시트를 맞추는 편집기용 함수.
//   ① 미리보기_월별기록결재없음전환() — 아무것도 쓰지 않고 결재 중인 월별기록이 몇 건인지만 본다.
//   ② 실행_월별기록결재없음전환() — 결재 중인 월별기록을 완료로 바꾸고(결재선은 그대로, 알림 없음) PDF 가 없으면 만든다. 일지정의 시트의 월별기록 결재상한도 비운다. 여러 번 실행해도 안전.
function _mrPendingRows_() {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '월별기록', _ISP_HEADERS_['월별기록']);
  return _rows_(sh).filter(function (r) {
    if (!r['일지ID'] || !r['결재JSON']) return false;
    var j; try { j = JSON.parse(r['결재JSON']); } catch (e) { return false; }
    return j && (j.state === '진행' || j.state === '상신');
  });
}
function 미리보기_월별기록결재없음전환() {
  _requireSuperAdmin_();
  var rows = _mrPendingRows_(), by = {};
  rows.forEach(function (r) { var k = String(r['결재상태'] || '-'); by[k] = (by[k] || 0) + 1; });
  var text = '■ 결재 중인 월별기록 ' + rows.length + '건' + (rows.length ? ' — ' + Object.keys(by).map(function (k) { return k + ' ' + by[k]; }).join(' / ') : '') +
    '\n※ 읽기만 했습니다. 이 문서들을 완료로 바꾸려면 실행_월별기록결재없음전환 을 실행하세요.';
  Logger.log(text); return text;
}
function 실행_월별기록결재없음전환() {
  _requireSuperAdmin_();
  var t0 = Date.now(), n = 0, pdf = 0, left = 0, rows = _mrPendingRows_();
  var jd = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(jd), jr = _rows_(jd).filter(function (x) { return x['일지종류코드'] === '월별기록'; })[0], cap = '(행 없음)';
  if (jr && hm['결재상한'] != null) { cap = String(jr['결재상한'] || '') || '(이미 비어 있음)'; jd.getRange(jr._row, hm['결재상한'] + 1).setValue(''); }
  rows.forEach(function (r) {
    if (Date.now() - t0 > 240000) { left++; return; }
    var j = JSON.parse(r['결재JSON']);
    j.state = '완료'; j.cursor = j.line.length; j.updatedAt = _nowStr_(); j.전환 = '2026-10-31 월별기록 결재 없음 전환';
    var ref = _ispRef_('월별기록', r['일지ID']);
    _writeApproval_(ref, j);
    n++;
    if (!r['PDF_URL']) { var p = safe_(function () { return renderPdfForRef_(ref); }); if (p) pdf++; }
  });
  var text = '■ 월별기록 결재 없음 전환 — 완료로 바꾼 문서 ' + n + '건(PDF 새로 만든 것 ' + pdf + '건)' + (left ? ' · 시간 부족으로 남음 ' + left + '건 — 같은 함수를 다시 실행하세요' : '') + ' · 일지정의 월별기록 결재상한 ' + cap + ' → 비움';
  Logger.log(text); return text;
}

// 읽기 전용 점검(2026-11-16) — 같은 회원·같은 기록월 월별기록이 둘 이상인 경우와, 이미 저장된 문서와 같은 내용으로 남은 임시저장(자동 저장이 제출 뒤에 늦게 들어온 흔적)을 로그로 보여 준다.
//   아무것도 고치지 않는다. 같은 회원·같은 달 여러 건은 기록일이 다르면 정상(별개 기록)이라 '기록일까지 같은 것'을 따로 표시한다.
function 진단_월별기록중복() {
  _ownerOnly_(arguments[0]);
  var rows = (safe_(function () { return _rows_(_ispSheet_('월별기록')); }) || []).filter(function (r) { return r['일지ID']; });
  var key = function (r) {
    var ymd = String(_ymd_(r['기록일']) || ''), mo = Number(r['기록월']) || Number(ymd.slice(5, 7)) || 0, yr = Number(r['기록연도']) || Number(ymd.slice(0, 4)) || 0;
    return String(r['회원ID']) + '|' + yr + '-' + ('0' + mo).slice(-2);
  };
  var groups = {};
  rows.forEach(function (r) { (groups[key(r)] = groups[key(r)] || []).push(r); });
  var n = 0;
  Object.keys(groups).forEach(function (k) {
    var g = groups[k]; if (g.length < 2) return;
    n++;
    var sameDay = {}; g.forEach(function (r) { var d = String(_ymd_(r['기록일']) || ''); sameDay[d] = (sameDay[d] || 0) + 1; });
    Logger.log('▶ %s %s — %s건', g[0]['회원ID'], k.split('|')[1], g.length);
    g.forEach(function (r) {
      Logger.log('    %s · 기록일 %s · 생성 %s · 작성자 %s · %s%s', r['일지ID'], _ymd_(r['기록일']), String(r['생성일시'] || '').slice(0, 16), r['작성자'], r['결재상태'] || '', sameDay[String(_ymd_(r['기록일']) || '')] > 1 ? ' ← 기록일까지 같음(중복 의심)' : '');
    });
  });
  Logger.log('같은 회원·같은 기록월이 둘 이상인 경우: ' + n + '묶음');
  var saved = {}; rows.forEach(function (r) { saved[key(r) + '|' + String(_ymd_(r['기록일']) || '')] = 1; });
  var stale = 0;
  (safe_(function () { return _rows_(_draftSheet_()); }) || []).forEach(function (r) {
    if (String(r['일지종류']) !== 'isp:월별기록') return;
    var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) { return; }
    if (d.일지ID) return;
    var ymd = String(_ymd_(d.기록일) || ''), mo = Number(d.기록월) || 0, yr = Number(d.기록연도) || Number(ymd.slice(0, 4)) || 0;
    var k = String(d.회원ID) + '|' + yr + '-' + ('0' + mo).slice(-2) + '|' + ymd;
    if (saved[k]) { stale++; Logger.log('임시저장 %s · %s · %s · 수정 %s — 같은 회원·월·기록일의 저장본이 이미 있음(남은 자동 저장 의심)', r['임시ID'], d.회원ID, yr + '-' + mo, String(_nowLike_(r['수정일시']) || '').slice(0, 16)); }
  });
  Logger.log('저장본이 이미 있는데 남은 임시저장: ' + stale + '건');
}

// 읽기 전용 점검(2026-11-16) — 지금 남아 있는 월별기록 임시저장을 회원별로 묶어, 같은 회원의 임시저장이 둘 이상이면 표시한다
//   (자동 저장과 [임시저장] 버튼이 겹쳐 같은 글이 임시저장 두 줄로 생겼는지 확인). 아무것도 고치지 않는다.
function 진단_월별기록임시저장() {
  _ownerOnly_(arguments[0]);
  var by = {}, total = 0;
  (safe_(function () { return _rows_(_draftSheet_()); }) || []).forEach(function (r) {
    if (String(r['일지종류']) !== 'isp:월별기록') return;
    var d = {}; try { d = JSON.parse(r['데이터JSON'] || '{}'); } catch (e) { return; }
    total++;
    var k = String(d.회원ID || '(회원 없음)');
    (by[k] = by[k] || []).push({ id: r['임시ID'], 회원명: d.회원ID, 월: d.기록월, 기록일: _ymd_(d.기록일), 일지ID: d.일지ID || '', 수정: String(_nowLike_(r['수정일시']) || '').slice(0, 16), 생성: String(_nowLike_(r['생성일시']) || '').slice(0, 16), 작성자: r['작성자'] });
  });
  Object.keys(by).forEach(function (k) {
    var g = by[k];
    Logger.log('%s %s — 임시저장 %s건', g.length > 1 ? '▶▶' : '▶', k, g.length);
    g.forEach(function (x) { Logger.log('    %s · 기록월 %s · 기록일 %s · 생성 %s · 수정 %s · 작성자 %s%s', x.id, x.월, x.기록일, x.생성, x.수정, x.작성자, x.일지ID ? ' · (저장된 일지 ' + x.일지ID + ' 수정 중)' : ''); });
  });
  Logger.log('월별기록 임시저장 전체 ' + total + '건');
}


// ── 중간평가 결재 없음 전환 (2026-11-16, 사용자 결정: 월별기록·연말평가처럼 결재 없이 저장하면 완료) ─────────────────────
//   새로 쓰는 중간평가는 ISP_TYPES.중간평가.결재없음 으로 바로 완료된다. 아래는 이미 결재 중이던 중간평가를 완료로 바꾸는 편집기용 함수(월별기록 전환과 같은 방식).
//   ① 미리보기_중간평가결재없음전환() — 아무것도 바꾸지 않고 결재 중인 중간평가가 몇 건인지만 본다.
//   ② 실행_중간평가결재없음전환() — 결재 중인 중간평가를 완료로 바꾸고(결재선은 그대로, 알림 없음) PDF 가 없으면 만든다. 일지정의 시트의 중간평가 결재상한도 비운다. 여러 번 실행해도 안전.
function _mePendingRows_() {
  var sh = _ensureSheet_(_ss_('개별지원_SS_ID'), '중간평가', _ISP_HEADERS_['중간평가']);
  return _rows_(sh).filter(function (r) {
    if (!r['일지ID'] || !r['결재JSON']) return false;
    var j; try { j = JSON.parse(r['결재JSON']); } catch (e) { return false; }
    return j && (j.state === '진행' || j.state === '상신');
  });
}
function 미리보기_중간평가결재없음전환() {
  _requireSuperAdmin_();
  var rows = _mePendingRows_(), by = {};
  rows.forEach(function (r) { var k = String(r['결재상태'] || '-'); by[k] = (by[k] || 0) + 1; });
  var text = '■ 결재 중인 중간평가 ' + rows.length + '건' + (rows.length ? ' — ' + Object.keys(by).map(function (k) { return k + ' ' + by[k]; }).join(' / ') : '') +
    '\n※ 읽기만 했습니다. 이 문서들을 완료로 바꾸려면 실행_중간평가결재없음전환 을 실행하세요.';
  Logger.log(text); return text;
}
function 실행_중간평가결재없음전환() {
  _requireSuperAdmin_();
  var t0 = Date.now(), n = 0, pdf = 0, left = 0, rows = _mePendingRows_();
  var jd = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(jd), jr = _rows_(jd).filter(function (x) { return x['일지종류코드'] === '중간평가'; })[0], cap = '(행 없음)';
  if (jr && hm['결재상한'] != null) { cap = String(jr['결재상한'] || '') || '(이미 비어 있음)'; jd.getRange(jr._row, hm['결재상한'] + 1).setValue(''); }
  rows.forEach(function (r) {
    if (Date.now() - t0 > 240000) { left++; return; }
    var j = JSON.parse(r['결재JSON']);
    j.state = '완료'; j.cursor = j.line.length; j.updatedAt = _nowStr_(); j.전환 = '2026-11-16 중간평가 결재 없음 전환';
    var ref = _ispRef_('중간평가', r['일지ID']);
    _writeApproval_(ref, j);
    n++;
    if (!r['PDF_URL']) { var p = safe_(function () { return renderPdfForRef_(ref); }); if (p) pdf++; }
  });
  var text = '■ 중간평가 결재 없음 전환 — 완료로 바꾼 문서 ' + n + '건(PDF 새로 만든 것 ' + pdf + '건)' + (left ? ' · 시간 부족으로 남음 ' + left + '건 — 같은 함수를 다시 실행하세요' : '') + ' · 일지정의 결재상한: ' + cap;
  Logger.log(text); return text;
}

// 읽기 전용 점검(2026-11-17) — 한 회원의 목표관리 줄·재사정·중간평가·월별기록 현황을 보여 주고, 월별기록이 그 달에 불러올 목표가 몇 개인지 계산해 본다.
//   '상반기 월별기록에 재사정 목표가 안 불러와진다'는 신고 원인을 찾을 때 쓴다. 예: 진단_회원목표('M0001'). 이름은 적지 않고(회원번호만), 목표는 앞 14자만 적는다.
function 진단_회원목표(회원ID) {
  _ownerOnly_(arguments[0]);
  회원ID = String(회원ID || '').trim(); if (!회원ID) { Logger.log("회원번호를 넣어 실행하세요. 예: 진단_회원목표('M0001')"); return; }
  var m = safe_(function () { return _getMemberUnsafe_(회원ID); });
  Logger.log('■ %s · %s', 회원ID, m ? (m.이용상태 || '') : '(회원기초정보에 없음)');
  var goals = _rows_(_goalSheet_()).filter(function (r) { return String(r['회원ID']) === 회원ID && r['목표행ID']; });
  Logger.log('— 목표관리 %s줄', goals.length);
  goals.forEach(function (g) {
    Logger.log('  %s · 출처 %s(%s) · 상태 %s · 활성 %s · 이전 %s · 생성 %s · 수정 %s · [%s] %s', g['목표행ID'], g['생성출처유형'], g['생성출처ID'], g['상태'], g['활성'], g['이전목표행ID'] || '-', String(g['생성일시'] || '').slice(0, 10), String(_ymd_(g['최종수정일']) || ''), g['순위'], String(g['목표'] || '').slice(0, 14));
  });
  [['재사정', '재사정일'], ['중간평가', '평가일'], ['월별기록', '기록일'], ['연말평가', '평가일']].forEach(function (t) {
    var rows = _rows_(_ispSheet_(t[0])).filter(function (r) { return r['일지ID'] && String(r['회원ID']) === 회원ID; });
    Logger.log('— %s %s건: %s', t[0], rows.length, rows.map(function (r) { return r['일지ID'] + '(' + (_ymd_(r[t[1]]) || '') + (t[0] === '월별기록' ? ' ' + (r['기록월'] || '') + '월' : '') + ',' + (r['결재상태'] || '') + (r['이전ID'] ? ',옛' : '') + ')'; }).join(' '));
  });
  var drafts = _rows_(_draftSheet_()).filter(function (r) { return /^isp:(재사정|중간평가|월별기록)$/.test(String(r['일지종류'])) && String(r['데이터JSON']).indexOf('"회원ID":"' + 회원ID + '"') >= 0; });
  Logger.log('— 임시저장(재사정·중간평가·월별기록) %s건: %s', drafts.length, drafts.map(function (r) { return String(r['일지종류']).slice(4) + '(' + String(_nowLike_(r['수정일시']) || '').slice(0, 10) + ')'; }).join(' '));
  [2, 5, 6, 8, 9].forEach(function (mo) {
    var n = safe_(function () { return goalsForMonth_(회원ID, mo).length; });
    Logger.log('— 월별기록 %s월이 불러올 목표: %s개', mo, n == null ? '(계산 실패)' : n);
  });
}

