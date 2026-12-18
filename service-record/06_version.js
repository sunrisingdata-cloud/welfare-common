// =========================================================================
// 버전·업데이트 설정 (앱 안 업데이트 — 07_update.js, 구조 업데이트 — 08_migrate.js)
//   APP_VERSION 은 tools/build_manifest.cjs 가 업데이트 목록을 만들 때 그 버전으로 바꿔 적는다(저장소의 값은 개발용).
//   UPDATE_PUBKEY_N: 업데이트 목록 서명을 확인하는 공개 열쇠(RSA 2048, 16진). tools/make_key.cjs 가 써 넣는다.
//                    비어 있으면 업데이트를 적용하지 않는다(서명을 확인할 수 없으므로).
// =========================================================================
var APP_NAME_ID = 'sunrising-common-service-record';
var APP_VERSION = '0.1.0';
var UPDATE_PUBKEY_N = '';
var UPD_ALLOWED_PREFIX = 'https://raw.githubusercontent.com/sunrisingdata-cloud/welfare-common/main/service-record/dist/';
var UPD_MANIFEST_URL = UPD_ALLOWED_PREFIX + 'manifest.json';
var UPD_PROP = {
  SCHEMA_VERSION: 'SCHEMA_VERSION',            // 지금 시트 구조 버전(08_migrate.js)
  PREV_VERSION_NUMBER: 'PREV_VERSION_NUMBER',  // 되돌리기용: 업데이트 직전 코드로 만든 Apps Script 버전 번호
  RUNNING: 'UPDATE_RUNNING',                   // 업데이트 진행 표시(시각) — 10분이 지나면 무효
  LAST: 'UPDATE_LAST'                          // 마지막 업데이트 기록(버전·시각)
};
