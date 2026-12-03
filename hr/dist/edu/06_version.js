// =========================================================================
// 버전·업데이트 설정 (공용판 묶음 8, 2026-12-01 — 시험판 sunrising-common-proto 의 00_version.js 를 합침)
//   APP_VERSION 은 tools/build_manifest.js 가 업데이트 목록을 만들 때 그 버전으로 바꿔 적는다(저장소의 값은 개발용).
//   기관마다 다른 값(업데이트 주소·배포 ID)은 코드가 아니라 스크립트 속성에만 둔다.
// =========================================================================
var APP_NAME_ID = 'sunrising-common-hr';     // 업데이트 목록의 app 과 같아야 받는다(다른 앱 목록을 잘못 넣는 것 방지)
var APP_VERSION = '0.1.0';                   // 코드 버전(목록 만들 때 찍힌다)
var UPD_PROP = {
  MANIFEST_URL: 'UPDATE_MANIFEST_URL',       // 이 기관이 받을 업데이트 목록(manifest.json) 주소 — 판(basic/slack)도 이 주소로 정해진다
  DEPLOYMENT_ID: 'DEPLOYMENT_ID',            // 웹앱 배포 ID(업데이트 때 이 배포를 새 버전으로 옮긴다 — 주소는 그대로)
  SCHEMA_VERSION: 'SCHEMA_VERSION',          // 지금 시트 구조 버전(08_migrate.js)
  PREV_VERSION_NUMBER: 'PREV_VERSION_NUMBER',// 되돌리기용: 업데이트 직전 배포 버전 번호
  BACKUP_FILE_ID: 'BACKUP_FILE_ID'           // 되돌리기용: 업데이트 직전 코드 사본 ID(시트 '업데이트스냅샷')
};
// 업데이트 목록을 받을 수 있는 주소의 앞부분(배포처를 정하면 넣는다 — 예: 'https://아이디.github.io/저장소/'). 비어 있으면 https 이기만 하면 받는다.
//   넣어 두면 누가 속성에 엉뚱한 주소를 넣게 해도(사회공학) 받지 않는다. 이 주소를 바꾸려면 새 주소를 넣은 버전을 옛 주소로 먼저 배포한다.
var UPD_ALLOWED_PREFIXES = ['https://raw.githubusercontent.com/sunrisingdata-cloud/welfare-common/main/hr/dist/'];          // 배포처(2026-12-01): 해샘 데이터 GitHub 공개 저장소 welfare-common 의 hr 폴더
function _updProps_() { return PropertiesService.getScriptProperties(); }
