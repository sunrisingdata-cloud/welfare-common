// ============================================================================
// 최초 세팅 — 편집기에서 순서대로 실행 (코드 편집 불필요)
//   1) 설정_스프레드시트생성()  → 통합 데이터 파일 1개 준비 + ID 를 스크립트 속성에 저장
//   2) (구 3-파일 설치만) 데이터_통합_이관()  → 옛 3개 파일 데이터를 통합 파일로 복사
//   3) 설정_시트생성()          → 탭 생성 + 누락 컬럼 보강 + 기본값 시드
//   4) 설정_점검()              → 연결 확인
//   (선택) 설정_옵션({dev:'EMP01', slack:'https://...'})
// ============================================================================

// 데이터 파일 이름 — 기관마다 달라야 한다. 데이터 계정 하나로 여러 기관을
// 배포하므로 이름이 겹치면 드라이브에서 서로 구분되지 않는다.
// (기관 유형은 템플릿에서 '표준형' 으로 고정될 수 있으므로 APP_TITLE 을 우선 쓴다.)
function _dataSsName_() {
  var n = '';
  try { n = String(_prop_('APP_TITLE', '') || '').trim(); } catch (e) {}
  if (!n) { try { n = String((getFeatures() || {}).기관명 || '').trim(); } catch (e) {} }
  return (n || '서비스기록') + ' · 데이터';
}

function 설정_스프레드시트생성() {
  _bootstrapAdmin_();
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('데이터_SS_ID');
  var msg;
  if (id) {
    try { SpreadsheetApp.openById(id).getName(); msg = '기존 연결: ' + id; }
    catch (e) { id = ''; }
  }
  if (!id) {
    // 이름으로 드라이브를 뒤져 기존 파일을 가져다 쓰지 않는다. 데이터 계정 한 곳에
    // 여러 기관 파일이 함께 있어서, 이름이 같다는 이유만으로 다른 기관 데이터에
    // 연결될 수 있기 때문이다. 이미 만들어 둔 파일이 있으면 설정_ID수동('파일ID') 로 지정한다.
    var name = _dataSsName_();
    id = SpreadsheetApp.create(name).getId();
    msg = '새로 생성: ' + name + ' (' + id + ')';
    props.setProperty('데이터_SS_ID', id);
  }
  CONFIG.데이터_SS_ID = id;  // 같은 실행 안에서 이어지는 설정_시트생성() 이 바로 보도록
  var 옛 = ['기초정보_SS_ID', '일지_SS_ID', '개별지원_SS_ID']
    .map(function (k) { return props.getProperty(k); }).filter(function (x) { return x && x !== id; });
  Logger.log(JSON.stringify({ 데이터_SS_ID: msg, 옛_파일: 옛 }, null, 2));
  Logger.log(옛.length
    ? '→ 옛 3-파일 데이터가 있습니다. 다음: 데이터_통합_이관() → 설정_시트생성()'
    : '→ 다음: 설정_시트생성() 실행');
  return { 데이터_SS_ID: id, 옛_파일: 옛 };
}

// 특정 파일을 통합 데이터 파일로 지정할 때
function 설정_ID수동(데이터_SS_ID) {
  _bootstrapAdmin_();
  var p = PropertiesService.getScriptProperties();
  if (데이터_SS_ID) p.setProperty('데이터_SS_ID', 데이터_SS_ID);
  return 설정_점검();
}

// 옛 3-파일 → 통합 데이터 파일로 시트 복사. 인자 없으면 스크립트 속성의 옛 ID 3개 자동.
//   대상에 같은 이름 시트가 이미 "데이터까지" 있으면 건너뜀 (덮어쓰지 않음).
function 데이터_통합_이관(원본ID) {
  _requireSuperAdmin_();
  if (!원본ID) {
    var p = PropertiesService.getScriptProperties();
    var out0 = [];
    ['기초정보_SS_ID', '일지_SS_ID', '개별지원_SS_ID'].forEach(function (k) {
      var id = p.getProperty(k);
      if (id && id !== CONFIG.데이터_SS_ID) out0.push({ 원본: k, 결과: 데이터_통합_이관(id) });
      else out0.push({ 원본: k, 결과: '없음/동일' });
    });
    Logger.log(JSON.stringify(out0, null, 2));
    return out0;
  }
  var dst = _ss_('데이터_SS_ID');
  var src = SpreadsheetApp.openById(원본ID);
  if (src.getId() === dst.getId()) return '동일 파일 — 건너뜀';
  var out = [];
  src.getSheets().forEach(function (sh) {
    var name = sh.getName();
    var data = sh.getDataRange().getValues();
    var 비었나 = data.length < 2 && (!data[0] || !data[0].join(''));
    if (비었나) { out.push(name + ': 빈 시트 건너뜀'); return; }
    var t = dst.getSheetByName(name);
    if (t && t.getLastRow() >= 2) { out.push(name + ': 대상에 데이터 있음 — 건너뜀'); return; }
    if (!t) t = dst.insertSheet(name);
    t.clearContents();
    t.getRange(1, 1, data.length, data[0].length).setValues(data);
    out.push(name + ': ' + (data.length - 1) + '행 복사');
  });
  return out;
}

// 개발옵션 / 슬랙 웹훅·켜기. 예: 설정_옵션({dev:'EMP01'})  설정_옵션({slack:'https://hooks...', slackOn:true})
function 설정_옵션(opts) {
  _requireSuperAdmin_();
  opts = opts || {};
  var p = PropertiesService.getScriptProperties();
  if ('dev' in opts) p.setProperty('DEV_LOGIN_AS', opts.dev || '');
  if ('slack' in opts) p.setProperty('SLACK_WEBHOOK_URL', opts.slack || '');
  if ('slackOn' in opts) p.setProperty('SLACK_ON', opts.slackOn ? 'Y' : '');          // 슬랙 켜기(봇 주소·비밀값도 필요) — 기본 꺼짐
  if ('title' in opts) p.setProperty('APP_TITLE', opts.title || '');
  if ('기관' in opts) p.setProperty('INSTITUTION', opts.기관 || 'standard');
  if ('erp' in opts) { var linkStop = _empLinkSet_(opts.erp); if (linkStop) throw new Error(linkStop); }          // 직원ID가 다르면 연결하지 않는다(13_emp_align.js)
  if ('admin' in opts) p.setProperty('SUPER_ADMIN_EMAILS', opts.admin || '');
  if ('url' in opts) p.setProperty('WEBAPP_URL', opts.url || '');       // 이메일·슬랙 알림 링크용
  if ('email' in opts) p.setProperty('EMAIL_NOTIFY', opts.email || ''); // 'on' / 'off'
  return { success: true, 설정된항목: Object.keys(p.getProperties()) };          // 값은 돌려주지 않는다 — 비밀값(AI 키·봇 비밀값 등)이 콘솔로 새지 않게(2026-12-17)
}

function 설정_시트생성() {
  _requireSuperAdmin_();
  // 통합 파일 하나 — 아래 3개 변수는 모두 같은 스프레드시트를 가리킨다 (탭만 분류용)
  var 기초 = _ss_('데이터_SS_ID');
  var 일지 = 기초, 개별 = 기초;

  // 인사급여 시스템이 없는 기관: 데이터 파일 안에 직원명부 탭 (직원 직접 입력)
  if (_selfHostEmp_()) {
    _ensureSheet_(기초, '직원명부', ['직원ID', '이름', '연락처', '긴급연락처', '주소', 'DISC', 'MBTI', '생년월일',
      '팀이름', '직급', '권한', '이메일', '서명', '급수', '현재호봉', '다음승급예정월', '자격증', '자격증급수',
      '자격증취득일', '운전면허증', '운전가능여부', '입사일', '퇴사일', '재직중']);
    // 결재선 기본값(직급 방식) — 기관에 맞게 탭을 직접 고친다. 전체열람 줄은 넣지 않는다
    var 조직 = _ensureSheet_(기초, '조직설정', ['구분', '이름', '직원ID']);
    if (조직.getLastRow() < 2) {
      조직.getRange(2, 1, 5, 3).setValues([['직급', '원장', ''], ['직급', '국장', ''], ['직급', '팀장', ''], ['직급', '팀원', ''], ['체계', '결재시작', '팀장']]);
      _srOrgCacheClear_();
    }
  }

  // ── 기초정보: 마스터 ──────────────────────────────────────────────
  _ensureSheet_(기초, '직급체계', ['직급코드', '직급명', '위계순위', '비고']);
  // 직원부가정보 — 2026-09-23 이후 실제로 쓰는 값은 슬랙ID 뿐이다(10_employee.js 참고).
  //   직급코드·행정담당자여부 열은 예전 값 보존용으로 남겨두지만 더 이상 읽지 않는다
  //   (직급·권한은 인사급여 직원명부 J열·K열이 원본).
  _ensureSheet_(기초, '직원부가정보', ['직원ID', '직급코드', '행정담당자여부', '비고', '슬랙ID']);
  _ensureSheet_(기초, '결재위임', ['위임ID', '위임자직원ID', '위임자명', '대결자직원ID', '대결자명', '시작일', '종료일', '사유', '활성', '생성일시']);
  _ensureSheet_(기초, '회원기초정보', [
    '회원ID', '이름', '생년월일', '성별', '연락처', '주소',
    '이용구분', '담당자', '이용상태', '이용시작일', '이용종결일',
    '신체질환', '정신질환', '주치의', '병원', '복지카드', '수급자격', '장애등급', '비고', '근태기기ID']);
  _ensureSheet_(기초, '프로그램', [
    '프로그램코드', '프로그램명', '대분류', '유형', '라벨포맷', '결재상한',
    'F_개인소감', 'F_주제', 'F_평가', 'F_향후계획', 'F_목표', 'F_안건', 'F_논의내용', 'F_결정사항',
    '인턴십여부', '제목여부', '사업', '활성', '결재봇연동', '참석대상']);
  _ensureSheet_(기초, '일지정의', [
    '일지종류코드', '일지종류명', '접두사', '유형', '라벨포맷',
    '결재상한', '저장SS', '저장시트', 'PDF양식DocID', '활성', '결재봇연동']);
  _ensureSheet_(기초, '사건유형', ['사건유형명', '상태변경대상컬럼', '일지연결', '활성']);
  _ensureSheet_(기초, '장소', ['장소명']);
  _ensureSheet_(기초, '공지사항', ['공지ID', '제목', '내용', '고정', '작성자', '작성자명', '생성일시', '수정일시']);

  // ── 일지: 소그룹 세션 ─────────────────────────────────────────────
  _ensureSheet_(일지, '세션', [
    '세션ID', '라벨', '프로그램코드', '프로그램명', '제목', '일시', '작성자', '작성자명',
    '장소', '참석자요약', '세부내용', '주제', '평가', '향후계획', '목표', '안건', '논의내용', '결정사항',
    '체험직무', '주요업무', '실무자평가', '사진URL',
    '결재JSON', '결재상태', 'PDF_URL', '생성일시']);
  // 직원ID = 회의록 참석자가 직원일 때만(2026-10 추가, 회원ID 와 둘 중 하나만 채워짐 — 소그룹
  // 세션은 회원ID만 쓰고 비워둔다). _addMissingCols_ 가 기존 시트에도 열을 보강해준다.
  _ensureSheet_(일지, '참여기록', ['세션ID', '회원ID', '회원명', '개인소감', '직원ID']);
  _addMissingCols_(일지.getSheetByName('참여기록'), ['세션ID', '회원ID', '회원명', '개인소감', '직원ID']);
  _ensureSheet_(일지, '전체회의록', [
    '회의ID', '라벨', '일시', '작성자', '작성자명', '장소', '참석자요약',
    '업무보고및계획URL', '공지사항', '협조사항', '건의및논의사항', '지난주건의진행', '첨부파일URL', '기타',
    '결재JSON', '결재상태', 'PDF_URL', '생성일시']);
  _ensureSheet_(일지, '기타회의록', [
    '회의ID', '회의명', '라벨', '일시', '작성자', '작성자명', '장소', '참석자요약',
    '주제', '토론내용', '향후계획', '회의자료URL', '결재상한',
    '결재JSON', '결재상태', 'PDF_URL', '생성일시']);

  // ── 개별지원: 개별형 일지 (§5) ───────────────────────────────────
  var 공통헤드 = ['일지ID', '라벨', '회원ID', '회원명', '작성자', '작성자명'];
  var 결재헤드 = ['결재JSON', '결재상태', 'PDF_URL', '생성일시'];
  _ensureSheet_(개별, '가정방문', 공통헤드.concat(['일시', '장소', '방문목적', '방문내용', '향후계획', '사진URL'], 결재헤드));
  _ensureSheet_(개별, '가족지원', 공통헤드.concat(['일시', '가족관계', '상담방법', '장소', '지원목적', '지원내용', '향후계획'], 결재헤드));
  _ensureSheet_(개별, '위기개입', 공통헤드.concat(['일시', '위기유형', '위기내용', '조치내용', '향후계획'], 결재헤드));
  _ensureSheet_(개별, '주치의연락', 공통헤드.concat(['일시', '목적', '내용', '요청사항'], 결재헤드));
  _ensureSheet_(개별, '종결사후관리', 공통헤드.concat([
    '종결일', '종결사유', '퇴소후계획',
    '1차지원일', '1차지원내용', '2차지원일', '2차지원내용', '3차지원일', '3차지원내용'], 결재헤드));
  var 취업장방문헤드 = 공통헤드.concat([
    '취업장코드', '취업장명', '방문일', '방문시작시간', '방문종료시간', '방문구분', '면담대상',
    '신체건강', '정신건강', '근태관리', '위생관리', '복장관리', '근무숙달정도', '대인관계_동료', '고용주만족도',
    '약물복용변화', '취업목표기록JSON', '[직원] 취업지원내용', '[고용주] 면담 및 지원내용',
    '월일지', '년', '월', '취업형태', '계약시작일', '계약종료일', '현재재직중', '방문기록JSON', '특이사항직원', '특이사항고용주'], 결재헤드);          // 뒤 10칸 = 월 일지(95_workvisit_month.js)
  _ensureSheet_(개별, '취업장방문', 취업장방문헤드);
  _addMissingCols_(개별.getSheetByName('취업장방문'), 취업장방문헤드);  // 구 스키마 시트에 신 컬럼 보강

  // ── 개별지원: ISP (§6) — 기관별 종류 ────────────────────────────
  Object.keys(_ISP_HEADERS_).forEach(function (code) {
    _ensureSheet_(개별, ISP_TYPES[code].sheet, _ISP_HEADERS_[code]);
    _addMissingCols_(개별.getSheetByName(ISP_TYPES[code].sheet), _ISP_HEADERS_[code]);
  });
  _ensureSheet_(개별, '목표관리', [
    '목표행ID', '회원ID', '회원명', '생성출처유형', '생성출처ID', '순번',
    '순위', '목표', '계획', '지원필요', '상태', '이전목표행ID', '활성', '생성일시', '최종수정일']);
  _ensureSheet_(개별, '병력이력', ['이력ID', '회원ID', '초기면담ID', '연도', '입원병원', '입원유형', '입원기간', '생성일시']);
  _ensureSheet_(개별, '가족구성원', [
    '구성원ID', '회원ID', '초기면담ID', '가족관계', '성별', '나이', '직업', '동거여부', '관계질', '지지도', '기타정보', '생성일시']);

  // ── 개별지원: 부가 (일부는 P7 에서 확장) ─────────────────────────
  _ensureSheet_(개별, '회원변동이력', ['이력ID', '회원ID', '사건유형', '날짜', '상세', '일지ID', '작성자', '생성일시']);
  _ensureSheet_(개별, '약물이력', [
    '약물이력ID', '회원ID', '약물명', '용량', '복용법', '시작일', '종료일', '변경유형', '등록경로', '작성자', '생성일시']);
  _ensureSheet_(개별, '증상관찰', [
    '관찰ID', '회원ID', '발생일자', '증상', '증상변화내용', '상세내용', '등록경로', '작성자', '생성일시']);
  _ensureSheet_(개별, '건강측정', _HEALTH_HEADERS_);
  _ensureSheet_(개별, '취업기록', _EMPREC_HEADERS_);
  _addMissingCols_(개별.getSheetByName('취업기록'), _EMPREC_HEADERS_);
  // 2026-09-23 개편으로 'ICF기록'(직원 입력, 문항당 1행) → 'ICF자기점검'(회원이 별도 앱에서
  // 제출, 제출당 1행 + Q01~Q56 열)로 바뀌었다 — 여기도 같이 고쳐야 했는데 빠져 있었다.
  // _ICF_HEADERS_ 는 정의돼 있지도 않아 이 줄까지 오면 이 함수 전체가 멈춰서, 설정_시트생성()을
  // 다시 돌릴 때마다 이 아래(취업장목록·채번·임시저장·시드)가 조용히 하나도 안 만들어졌다.
  _ensureSheet_(개별, 'ICF자기점검', _icfHeaders_());
  _ensureSheet_(기초, '취업장목록', ['취업장코드', '취업장명', '주소', '담당자', '연락처', '일자리특성', '기준급여', '활성']);

  // ── 개별지원: 시스템 공통 영역 ────────────────────────────────────
  _ensureSheet_(개별, '채번', ['접두사', '연도', '마지막번호']);
  _ensureSheet_(개별, '임시저장', ['임시ID', '작성자', '일지종류', '데이터JSON', '생성일시', '수정일시']);

  _시드기본값_(기초);
  _PROPS_.setProperty(UPD_PROP.SCHEMA_VERSION, String(_migTarget_()));          // 새로 만든 시트는 최신 구조다(08_migrate.js)
  return { success: true, message: '기본 시트 생성 + 기본값 시드 완료. (일지/개별지원 상세 탭은 P3~ 에서 추가)' };
}

// 비어 있는 마스터 시트에만 기본값을 넣는다. 이미 값이 있으면 건드리지 않음.
function _시드기본값_(기초) {
  var 직급 = 기초.getSheetByName('직급체계');
  if (직급 && 직급.getLastRow() < 2) {
    직급.getRange(2, 1, 4, 4).setValues([
      ['팀원', '팀원', 1, ''],
      ['팀장', '팀장', 2, ''],
      ['국장', '국장', 3, ''],
      ['원장', '원장', 4, '결재 최상한'],
    ]);
  }

  var 사건 = 기초.getSheetByName('사건유형');
  if (사건 && 사건.getLastRow() < 2) {
    // [사건유형명, 상태변경대상컬럼(회원기초정보 컬럼명 or 공란), 일지연결, 활성]
    사건.getRange(2, 1, 13, 4).setValues([
      ['입원', '', 'Y', 'Y'],
      ['퇴원', '', 'Y', 'Y'],
      ['주치의변경', '주치의', 'N', 'Y'],
      ['병원변경', '병원', 'N', 'Y'],
      ['복지카드', '복지카드', 'N', 'Y'],
      ['주소이전', '주소', 'N', 'Y'],
      ['연락처변경', '연락처', 'N', 'Y'],
      ['수급자격취득', '수급자격', 'N', 'Y'],
      ['수급자격탈락', '수급자격', 'N', 'Y'],
      ['장애등급변경', '장애등급', 'N', 'Y'],
      ['취업', '', 'N', 'Y'],
      ['위기개입', '', 'Y', 'Y'],
      ['이용종결', '이용상태', 'Y', 'Y'],
    ]);
  }

  var 프로 = 기초.getSheetByName('프로그램');
  if (프로 && 프로.getLastRow() < 2) {
    // [프로그램코드,프로그램명,유형,라벨포맷,결재상한,F_개인소감,F_주제,F_평가,F_향후계획,인턴십여부,제목여부,사업,활성]
    프로.getRange(2, 1, 6, 13).setValues([
      ['PGM01', '자조모임', '그룹', '{프로그램명}_{yyyymmdd}', '팀장', 'Y', 'N', 'Y', 'Y', 'N', 'N', '', 'Y'],
      ['PGM02', '동아리', '그룹', '{프로그램명}_{yyyymmdd}', '팀장', 'Y', 'N', 'Y', 'Y', 'N', 'N', '', 'Y'],
      ['PGM03', '의무교육', '그룹', '{프로그램명}_{yyyymmdd}', '팀장', 'N', 'Y', 'N', 'Y', 'N', 'N', '', 'Y'],
      ['PGM04', '가족모임', '그룹', '{프로그램명}_{yyyymmdd}', '팀장', 'Y', 'N', 'Y', 'Y', 'N', 'N', '', 'Y'],
      ['PGM08', '행사', '그룹', '{제목}_{yyyymmdd}', '팀장', 'N', 'N', 'N', 'N', 'N', 'Y', '', 'Y'],
      ['PGM09', '가사관리서비스', '그룹', '{프로그램명}_{yyyymmdd}', '팀장', 'N', 'N', 'N', 'N', 'N', 'N', '', 'Y'],
    ]);
  }

  var 정의 = 기초.getSheetByName('일지정의');
  if (정의 && 정의.getLastRow() < 2) {
    // [일지종류코드,일지종류명,접두사,유형,라벨포맷,결재상한,저장SS,저장시트,PDF양식DocID,활성]
    var G = '개별지원_SS_ID', J = '일지_SS_ID';
    정의.getRange(2, 1, 13, 10).setValues([
      ['초기면담', '초기면담일지', 'IM', '개별', '{회원명}_초기면담_{yyyymmdd}', '원장', G, '초기면담', '', 'Y'],
      ['재사정', '재사정', 'RA', '개별', '{회원명}_재사정_{yyyymmdd}', '원장', G, '재사정', '', 'Y'],
      ['월별기록', '월별기록', 'MR', '개별', '{회원명}_월별기록_{yyyymm}', '', G, '월별기록', '', 'Y'],
      ['중간평가', '중간평가', 'ME', '개별', '중간평가_{회원명}_{yyyy}', '원장', G, '중간평가', '', 'Y'],
      ['연말평가', '연말평가', 'YE', '개별', '연말평가_{회원명}_{yyyy}', '', G, '연말평가', '', 'Y'],
      ['가정방문', '가정방문일지', 'HV', '개별', '{회원명}_가정방문_{yyyymmdd}', '팀장', G, '가정방문', '', 'Y'],
      ['가족지원', '가족지원일지', 'FS', '개별', '{회원명}_가족지원_{yyyymmdd}', '팀장', G, '가족지원', '', 'Y'],
      ['위기개입', '위기개입일지', 'CI', '개별', '{회원명}_위기개입_{yyyymmdd}', '국장', G, '위기개입', '', 'Y'],
      ['종결사후관리', '종결 및 사후관리일지', 'TC', '개별', '{회원명}_종결_{yyyymmdd}', '원장', G, '종결사후관리', '', 'Y'],
      ['취업장방문', '취업장방문일지', 'WV', '개별', '{회원명}_취업장방문_{yyyymmdd}', '원장', G, '취업장방문', '', 'Y'],
      ['소그룹세션', '소그룹 세션(통합)', 'SG', '그룹', '{프로그램명}_{yyyymmdd}', '팀장', J, '세션', '', 'Y'],
      ['전체회의록', '전체회의록', 'MT', '그룹', '전체회의록_{yyyymmdd}', '원장', J, '전체회의록', '', 'Y'],
      ['기타회의록', '기타회의록', 'MO', '그룹', '{회의명}_{yyyymmdd}', '팀장', J, '기타회의록', '', 'Y'],
    ]);
  }
}

// 2026-09-14 행사일지·가사관리서비스일지 추가 — 편집기에서 1회 실행.
//   둘 다 소그룹(프로그램) 구조에 얹는다. 가사관리서비스는 기존 고정 필드(일시·장소·
//   활동내용·참여회원)만으로 충분하지만, 행사일지는 "행사명"처럼 매번 달라지는
//   자유 입력 제목이 필요해서 '제목여부' 플래그 + 세션 시트 '제목' 칸을 새로 추가했다.
//   여러 번 실행해도 안전하다(이미 있으면 건너뛴다).
function 설정_행사가사관리프로그램추가() {
  _requireSuperAdmin_();
  var 기초 = _ss_('데이터_SS_ID'), out = {};

  var 세션시트 = 기초.getSheetByName('세션');
  if (세션시트) out.세션_제목칸 = _addMissingCols_(세션시트, ['제목']);

  var 프로 = 기초.getSheetByName('프로그램');
  if (프로) {
    _addMissingCols_(프로, ['제목여부']);
    var names = _rows_(프로).map(function (r) { return String(r['프로그램명']).trim(); });
    out.행사 = names.indexOf('행사') !== -1 ? '이미 있음'
      : saveProgram({ 프로그램명: '행사', 결재상한: '팀장', 제목여부: true, 라벨포맷: '{제목}_{yyyymmdd}' });
    out.가사관리서비스 = names.indexOf('가사관리서비스') !== -1 ? '이미 있음'
      : saveProgram({ 프로그램명: '가사관리서비스', 결재상한: '팀장' });
  }

  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-16 공지사항(게시판) 추가 — 편집기에서 1회 실행. 여러 번 실행해도 안전.
function 설정_공지사항추가() {
  _requireSuperAdmin_();
  var 기초 = _ss_('데이터_SS_ID');
  var sh = _ensureSheet_(기초, '공지사항', ['공지ID', '제목', '내용', '고정', '작성자', '작성자명', '생성일시', '수정일시']);
  var added = _addMissingCols_(sh, ['공지ID', '제목', '내용', '고정', '작성자', '작성자명', '생성일시', '수정일시']);
  var out = { 공지사항시트: sh.getName(), 추가컬럼: added };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-22 결재봇 연동(샘플: 소그룹세션) — 프로그램 시트에 '결재봇연동' 열 추가.
//   2026-09-23 회의록·개별지원·ISP 로 확장하면서 일지정의 시트에도 같은 열 추가.
//   (소그룹세션은 '프로그램' 시트 기준, 나머지는 '일지정의' 시트 기준으로 켠다 — 그룹형
//   일지는 프로그램별 설정이 이미 있고, 개별형·ISP·회의록은 프로그램 개념이 없어서
//   일지종류(일지정의) 기준으로 켜는 게 자연스럽다.)
//   편집기에서 1회 실행. 여러 번 실행해도 안전.
function 설정_결재봇연동컬럼추가() {
  _requireSuperAdmin_();
  var 프로 = _sheet_('기초정보_SS_ID', '프로그램');
  var 정의 = _sheet_('기초정보_SS_ID', '일지정의');
  var out = {
    프로그램시트_추가컬럼: _addMissingCols_(프로, ['결재봇연동']),
    일지정의시트_추가컬럼: _addMissingCols_(정의, ['결재봇연동'])
  };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-23 결재봇연동을 프로그램(소그룹세션) + 회의록·개별지원·ISP 전체에 일괄 켠다.
//   슬랙 결재 알림이 고정 채널에 공개로 뜨는 대신(결재 건이 작성자 본인에게도
//   보인다는 지적) 결재자에게만 DM+버튼으로 가게. saveProgram()/일지정의를
//   통째로 다시 쓰는 함수는 안 씀 — 그러면 넘기지 않은 다른 필드가 기본값으로
//   덮어써진다. 여기서는 _updateRow_ 로 결재봇연동 컬럼 한 칸만 건드린다.
//   단기사업(초기상담·온라인상담)·인턴십은 이번 확장 대상이 아니라 건드리지 않는다.
//   편집기에서 1회 실행, 여러 번 실행해도 안전.
function 설정_결재봇연동_전체켜기() {
  _requireSuperAdmin_();
  var 프로 = _sheet_('기초정보_SS_ID', '프로그램');
  var 정의 = _sheet_('기초정보_SS_ID', '일지정의');
  if (!('결재봇연동' in _headerMap_(프로)) || !('결재봇연동' in _headerMap_(정의))) {
    return { success: false, message: '결재봇연동 컬럼이 없습니다. 설정_결재봇연동컬럼추가() 먼저 실행하세요.' };
  }
  var changed = [], skipped = [];
  var turnOn = function (sh, codeCol, nameCol) {
    _rows_(sh).forEach(function (r) {
      if (!r[codeCol]) return;
      if (String(r['활성'] || 'Y').toUpperCase() === 'N') { skipped.push(r[nameCol] + '(비활성)'); return; }
      if (String(r['결재봇연동'] || '').toUpperCase() === 'Y') { skipped.push(r[nameCol] + '(이미 켜짐)'); return; }
      _updateRow_(sh, r._row, { 결재봇연동: 'Y' });
      changed.push(r[nameCol]);
    });
  };
  turnOn(프로, '프로그램코드', '프로그램명');
  var 대상코드 = ['전체회의록', '기타회의록', '가정방문', '가족지원', '위기개입', '종결사후관리', '취업장방문',
    '초기면담', '재사정', '월별기록', '중간평가', '연말평가'];
  _rows_(정의).filter(function (r) { return 대상코드.indexOf(r['일지종류코드']) !== -1; })
    .forEach(function (r) {
      if (String(r['활성'] || 'Y').toUpperCase() === 'N') { skipped.push(r['일지종류명'] + '(비활성)'); return; }
      if (String(r['결재봇연동'] || '').toUpperCase() === 'Y') { skipped.push(r['일지종류명'] + '(이미 켜짐)'); return; }
      _updateRow_(정의, r._row, { 결재봇연동: 'Y' });
      changed.push(r['일지종류명']);
    });
  var out = { 켬: changed, 건너뜀: skipped };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-24 프로그램 대분류(자조모임/동아리/교육프로그램 등) 도입 — 프로그램 시트에
//   '대분류' 열 추가. 대/중/소 3단계로 안 가고 2단계(대분류+프로그램명)만 둔다
//   — 중분류는 통계용 주제분류일 뿐이라 지금 필요한 "카테고리 아래 여러 개
//   프로그램(A/B/C/D자조모임 등)"엔 과함. 기존 프로그램들의 대분류는 비워둔다 — 관리
//   화면에서 직접 채워 넣을 것(자동 추측은 오배정 위험이 더 큼). 편집기에서 1회 실행.
function 설정_프로그램대분류컬럼추가() {
  _requireSuperAdmin_();
  var 프로 = _sheet_('기초정보_SS_ID', '프로그램');
  var out = { 프로그램시트_추가컬럼: _addMissingCols_(프로, ['대분류']) };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-28 세션 시트 '활동내용' 컬럼명을 '세부내용'으로 변경 — 헤더 셀 텍스트만
// 바꾸고 그 열의 기존 데이터는 그대로 둔다(_rows_/_headerMap_ 이 열 위치가 아니라
// 헤더 글자로 읽으므로, 셀 하나만 고치면 이전에 쓴 값도 전부 그대로 '세부내용'으로
// 읽힌다). 코드 쪽(saveSession/getSession/getSessions, index.html, PDF 양식)도 같이
// '세부내용'을 쓰도록 맞춰놨다. 편집기에서 1회 실행. 여러 번 실행해도 안전.
function 설정_세션활동내용명칭변경() {
  _requireSuperAdmin_();
  var sh = _sheet_('일지_SS_ID', '세션');
  var hm = _headerMap_(sh);
  if ('세부내용' in hm) return { success: true, message: '이미 "세부내용" 입니다. 변경 없음.' };
  if (!('활동내용' in hm)) return { success: false, message: '"활동내용" 컬럼을 찾을 수 없습니다.' };
  sh.getRange(1, hm['활동내용'] + 1).setValue('세부내용');
  var out = { success: true, message: '"활동내용" → "세부내용" 으로 변경했습니다(데이터는 그대로).' };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-28 소그룹모임 일지 입력칸 확장 — 회의(안건·논의내용·결정사항)·목표 관리형
// 프로그램까지 소그룹세션 하나로 커버하려고 프로그램별 토글을 4개 더 둔다. 프로그램명·
// 일시·장소·작성자·참석자·세부내용(옛 활동내용)은 이미 항상 나오는 필수 항목이라 손 안 댔고(이미
// 있는 건 그대로), 새로 필요해진 목표·안건·논의내용·결정사항만 F_개인소감 등과 같은
// on/off 체크박스로 추가한다. 프로그램 시트에 컬럼 4개, 세션 시트에 값 컬럼 4개.
// 편집기에서 1회 실행. 여러 번 실행해도 안전.
function 설정_세션입력칸확장() {
  _requireSuperAdmin_();
  var 프로 = _sheet_('기초정보_SS_ID', '프로그램');
  var 세션 = _sheet_('일지_SS_ID', '세션');
  var out = {
    프로그램시트_추가컬럼: _addMissingCols_(프로, ['F_목표', 'F_안건', 'F_논의내용', 'F_결정사항']),
    세션시트_추가컬럼: _addMissingCols_(세션, ['목표', '안건', '논의내용', '결정사항'])
  };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-28 정정 — 세부내용(옛 활동내용)이 모든 소그룹세션에 항상 필요한 건 아니라는
// 피드백. 위 설정_세션입력칸확장()의 "세부내용은 항상 나온다"는 전제가 틀렸던 것 —
// F_개인소감 등과 같은 프로그램별 on/off 토글로 바꾼다. 편집기에서 1회 실행.
function 설정_세부내용토글추가() {
  _requireSuperAdmin_();
  var 프로 = _sheet_('기초정보_SS_ID', '프로그램');
  var out = { 프로그램시트_추가컬럼: _addMissingCols_(프로, ['F_세부내용']) };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 3개 데이터 스프레드시트 주소 (일지정의·프로그램·회원 등 편집할 때)
function 설정_주소() {
  _requireSuperAdmin_();
  function u(id) { return id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '(미설정)'; }
  var r = {
    데이터: u(CONFIG.데이터_SS_ID),
    인사급여_ERP: u(CONFIG.ERP_SS_ID),
    PDF폴더: 'Drive 에서 "' + PDF_ROOT_FOLDER_NAME + '" 검색'
  };
  Logger.log(JSON.stringify(r, null, 2));
  return r;
}

// 연결 상태 점검용
function 설정_점검() {
  _requireSuperAdmin_();
  var r = {};
  var eid = (typeof _erpSsId_ === 'function') ? _erpSsId_() : CONFIG.ERP_SS_ID;
  try { r.직원명부_원본 = SpreadsheetApp.openById(eid).getName() + '  (' + eid + ')'; } catch (e) { r.직원명부_원본 = e.toString(); }
  try { var ss = _ss_('데이터_SS_ID'); r.데이터 = ss.getName() + ' (' + ss.getSheets().length + '탭)'; } catch (e) { r.데이터 = e.toString(); }
  r.기관 = safe_(function () { return getFeatures().기관명; });
  r.관리자 = _prop_('SUPER_ADMIN_EMAILS', '(미지정 → 최초 설정 실행자)');
  Logger.log(JSON.stringify(r, null, 2));
  return r;
}

// 2026-09-24 개별지원·ISP는 빨라졌는데 소그룹·회의록만 여전히 느리다는 신고 — 넷 다
// 코드 구조가 거의 같아서(회원목록·장소 등 비슷한 크기의 조회) 짐작만으론 원인을 못
// 짚겠어서, 편집기에서 실제 소요시간을 재본다. 개별지원·ISP를 먼저 불러서 캐시를 데운
// 뒤에 세션·회의를 재도 여전히 느리면(불리한 순서가 아닌데도) 진짜 그 두 함수 안에
// 병목이 있다는 뜻. 편집기에서 실행 후 로그(보기 → 로그) 확인.
function 진단_설정로딩시간() {
  _requireSuperAdmin_();
  var out = {};
  function time(label, fn) {
    var t0 = Date.now();
    try { fn(); out[label] = Date.now() - t0; }
    catch (e) { out[label] = '에러(' + (Date.now() - t0) + 'ms): ' + e.message; }
  }
  time('1_getIndividualConfig', getIndividualConfig);
  time('2_getISPConfig', getISPConfig);
  time('3_getSessionConfig', getSessionConfig);
  time('4_getMeetingConfig', getMeetingConfig);
  // 세션·회의가 여전히 느리면, 그 안의 조각 중 뭐가 느린지 마저 잰다(이미 위에서 한 번씩
  // 불러서 캐시가 데워진 상태라 여기선 더 빨라 보일 수 있음 — 그래도 상대 비교는 유효).
  time('5_getPrograms', getPrograms);
  time('6_getPlaces', getPlaces);
  time('7_getMembers(등록)', function () { return getMembers({ 이용상태: '등록' }); });
  time('8_getRankSystem', getRankSystem);
  time('9_getJournalDef x2', function () { getJournalDef('전체회의록'); getJournalDef('기타회의록'); });
  out._단위 = 'ms';
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-09-29 회원 상세정보·애뉴얼 리포트가 느리다는 신고 — 편집기에서 실제 소요시간을
// 잰다. 회원ID 하나를 넣어서 실행. 예: 진단_회원상세로딩시간('M0001')
// getMemberAnnual 안에서 _memberJournals_(13개 시트 조회)가 getMemberAnnualYears
// 경유로 한 번, 직접 한 번 — 총 2번 불리고 있었고 _yearGoalMap_(월별기록·연말평가)도
// 올해/작년 두 번 불려서 01_lib.js _rowsCached_() 로 캐시 처리함(getMemberEvents 등
// 나머지는 이 화면 밖에서도 널리 쓰이는 함수라 손 안 댐 — 안전 범위만 고쳤다).
function 진단_회원상세로딩시간(회원ID) {
  _requireSuperAdmin_();
  if (!회원ID) return { success: false, message: "회원ID를 인자로 넣어 실행하세요. 예: 진단_회원상세로딩시간('M0001')" };
  var out = {};
  function time(label, fn) {
    var t0 = Date.now();
    try { fn(); out[label] = Date.now() - t0; }
    catch (e) { out[label] = '에러(' + (Date.now() - t0) + 'ms): ' + e.message; }
  }
  time('1_getMemberDetail', function () { return getMemberDetail(회원ID); });
  time('2_getMemberAnnual', function () { return getMemberAnnual(회원ID, new Date().getFullYear()); });
  out._단위 = 'ms';
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 서비스기록 데이터 스프레드시트의 이름·ID·주소를 보여 준다(읽기 전용, 2026-10-31). 이음벗·자원봉사자·ICF 자기점검·인재육성 같은 별도 앱의
//   스크립트 속성 '데이터_SS_ID' 에 넣을 값이 이것이다 — 이 앱의 일지·회원·ISP 는 전부 이 한 파일에 있다(기초정보_SS_ID 등 옛 이름은 모두 이 파일을 가리킨다).
function 설정_데이터스프레드시트확인() {
  _ownerOnly_(arguments[0]);
  var ss = _ss_('기초정보_SS_ID');
  var out = { 이름: ss.getName(), 데이터_SS_ID: ss.getId(), 주소: ss.getUrl() };
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// 2026-10-31 화면별 로딩 시간 점검 — 편집기에서 실행 후 로그(보기 → 로그)를 그대로 붙여 주면 느린 곳부터 고친다.
//   직원이 화면에서 한 번 부르는 것과 같게, 항목마다 실행 1회용 기억(_ROWS_CACHE_ 등)을 비우고 잰다. 읽기만 하고 아무것도 쓰지 않는다
//   (내 대시보드 '다시 계산'만 내대시보드캐시 탭의 관리자 줄을 새로 씀). 실제 화면은 여기에 서버 왕복 1초 안팎이 더 붙는다.
//   회원 관련 항목은 회원ID 를 넣으면 그 회원으로, 비우면 등록 회원 중 첫 번째로 잰다. 예: 진단_화면로딩시간('M0001')
function 진단_화면로딩시간(회원ID) {
  _requireSuperAdmin_();
  function reset() {
    try { _ROWS_CACHE_ = {}; } catch (e) {} try { _SS_CACHE_ = {}; } catch (e) {} try { _EMP_CACHE_ = null; } catch (e) {}
    try { _JOURNALDEF_CACHE_ = null; } catch (e) {} try { _RANK_CACHE_ = null; } catch (e) {} try { _PLACES_CACHE_ = null; } catch (e) {}
    try { _MEMBER_OWNER_CACHE_ = null; } catch (e) {} try { _LEADUP_CACHE_ = {}; } catch (e) {} try { _MJ_SHEETS_ = null; } catch (e) {}
  }
  var rows = [], t00 = Date.now();
  function time(label, fn) {
    if (Date.now() - t00 > 300000) { rows.push({ 이름: label, 초: null, 비고: '시간 초과로 건너뜀' }); return; }
    reset();
    var t0 = Date.now(), note = '';
    try {
      var r = fn();
      if (Array.isArray(r)) note = r.length + '건';
      else if (r && r._err) note = '오류: ' + r._err;
      else if (r && r._error) note = '오류: ' + r._error;
    } catch (e) { note = '오류: ' + e.message; }
    rows.push({ 이름: label, 초: Math.round((Date.now() - t0) / 100) / 10, 비고: note });
  }
  if (!회원ID) safe_(function () {
    var m = _rows_(_memberSheet_()).filter(function (r) { return r['회원ID'] && _isActive_(r['이용상태']); })[0];
    회원ID = m ? m['회원ID'] : '';
  });
  var 올해 = new Date().getFullYear();

  // 로그인·첫 화면
  time('로그인 첫 설정 (getBootstrap)', getBootstrap);
  time('  ㄴ첫 설정: 직원 명단 (_getEmployees_)', _getEmployees_);
  time('  ㄴ첫 설정: 기능 (getFeatures)', getFeatures);
  time('  ㄴ첫 설정: 관리자 확인 (isSuperAdmin)', isSuperAdmin);
  time('  ㄴ첫 설정: 내 정보 (whoAmI)', whoAmI);
  time('  ㄴ첫 설정: 기준정보 (getMasters)', getMasters);
  time('  ㄴ첫 설정: 기관 선택지 (institutionOptions)', institutionOptions);
  // 내 대시보드는 담당 회원이 가장 많은 직원 기준으로 잰다(관리자 계정은 담당 회원이 없어 빨리 끝나므로)
  var busiest = safe_(function () {
    var cnt = {}; _rows_(_memberSheet_()).forEach(function (r) { if (r['회원ID'] && r['담당자'] && _isActive_(r['이용상태'])) cnt[r['담당자']] = (cnt[r['담당자']] || 0) + 1; });
    var id = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0];
    return id ? { emp: _getEmployeeById_(id), n: cnt[id] } : null;
  });
  if (busiest && busiest.emp && busiest.emp.직원ID) {
    time('내 대시보드 — 새로 계산 (담당 ' + busiest.n + '명인 직원)', function () { return _myDashCompute_(busiest.emp); });
    time('내 대시보드 — 미리 계산한 값 읽기', function () { return _mdLoad_(busiest.emp.직원ID); });
  }
  time('결재함 요약 (getApprovalSummary)', getApprovalSummary);
  time('내 임시저장 (getMyDrafts)', getMyDrafts);
  time('공지 (getNotices)', getNotices);
  time('설정: 소그룹 (getSessionConfig)', getSessionConfig);
  time('설정: 회의 (getMeetingConfig)', getMeetingConfig);
  time('설정: 개별지원 (getIndividualConfig)', getIndividualConfig);
  time('설정: ISP (getISPConfig)', getISPConfig);
  time('설정: 회원 부가 (getAddonConfig)', getAddonConfig);
  // 목록
  time('회원 목록 (getMembers 등록)', function () { return getMembers({ 이용상태: '등록' }); });
  time('소그룹 목록 (getSessions)', function () { return getSessions({}); });
  time('전체회의록 목록 (getMeetings)', function () { return getMeetings('전체', {}); });
  time('기타회의록 목록 (getMeetings)', function () { return getMeetings('기타', {}); });
  Object.keys(ISP_TYPES).forEach(function (c) { time('ISP ' + c + ' 목록 (getISPList)', function () { return getISPList(c, {}); }); });
  Object.keys(IND_TYPES).forEach(function (c) { time('개별지원 ' + c + ' 목록 (getIndividuals)', function () { return getIndividuals(c, {}); }); });
  // 문서 하나 열기(재사정 목록의 첫 문서)
  var first = safe_(function () { return (getISPList('재사정', {}) || [])[0]; });
  if (first && first.일지ID) time('재사정 문서 하나 열기 (getISP)', function () { return getISP('재사정', first.일지ID); });
  // 회원 한 명
  if (회원ID) {
    time('회원 상세 (getMemberDetail)', function () { return getMemberDetail(회원ID); });
    // 회원 상세 안의 조각별(어디가 느린지)
    time('  ㄴ회원 상세: 회원 정보 (getMember)', function () { return getMember(회원ID); });
    time('  ㄴ회원 상세: 회원 구분 판정 — 저장값 읽기 (getMemberCategories)', function () { return getMemberCategories(회원ID); });
    time('  ㄴ회원 상세: 회원 구분 판정 — 새로 계산(_catCompute_)', function () { var n = new Date(); return _catCompute_(회원ID, n.getFullYear(), n.getMonth() + 1); });
    time('  ㄴ회원 상세: 최근 초기면담·재사정', function () { _latestIspRow_('초기면담', 회원ID, '면담일'); return _latestIspRow_('재사정', 회원ID, '재사정일'); });
    time('  ㄴ회원 상세: 약물 (getMemberMeds ×2)', function () { getMemberMeds(회원ID, true); return getMemberMeds(회원ID, false); });
    time('  ㄴ회원 상세: 증상 (symptomFullList)', function () { return symptomFullList(회원ID); });
    time('  ㄴ회원 상세: 변동이력 (getMemberEvents)', function () { return getMemberEvents(회원ID); });
    time('  ㄴ회원 상세: 취업기록 (getEmploymentRecords)', function () { return getEmploymentRecords(회원ID); });
    time('  ㄴ회원 상세: 목표', function () { return _rows_(_goalSheet_()); });
    time('  ㄴ회원 상세: 소그룹 참여(참여기록+세션 시트)', function () { _rows_(_sheet_('일지_SS_ID', '참여기록')); return _rows_(_sessionSheet_()); });
    time('  ㄴ회원 상세: 일지 목록 (_memberJournals_)', function () { return _memberJournals_(회원ID); });
    time('애뉴얼 리포트 만들기 (getMemberAnnual)', function () { return getMemberAnnual(회원ID, 올해); });
    time('참고창: 취업장방문 요약 (getWorkVisitDigest)', function () { return getWorkVisitDigest(회원ID, 올해); });
    time('참고창: 건강 (getMemberHealth)', function () { return getMemberHealth(회원ID); });
    time('참고창: 출근 (getMemberAttendance)', function () { return getMemberAttendance(회원ID); });
    time('참고창: ICF (getMemberIcf)', function () { return getMemberIcf(회원ID); });
  }
  // 현황·관리자
  time('회원·서비스 현황 (getInsightBoard)', getInsightBoard);
  time('전체 결재 현황 (getAllApprovals)', getAllApprovals);

  rows.sort(function (a, b) { return (b.초 || 0) - (a.초 || 0); });
  var lines = ['[화면별 로딩 시간 — 느린 순, 회원 ' + (회원ID || '없음') + ', 전체 ' + Math.round((Date.now() - t00) / 1000) + '초]'];
  rows.forEach(function (r) { lines.push((r.초 == null ? '  -  ' : (r.초.toFixed(1) + '초')) + '  ' + r.이름 + (r.비고 ? '  — ' + r.비고 : '')); });
  lines.push('※ 실제 화면에서는 각 항목에 서버 왕복 1초 안팎이 더 붙습니다.');
  Logger.log(lines.join('\n'));
  return lines.join('\n');
}
