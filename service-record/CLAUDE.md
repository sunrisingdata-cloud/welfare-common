# CLAUDE.md — 공용 서비스기록 (기관 중립 템플릿)

사회복지시설 일지 전반(회원 개별지원·소그룹·ISP·회의록 등)을 다루는 Google Apps Script 웹앱 템플릿이다.
다른 기관용으로 갈라낸 공용판이며, **기관 이름·스프레드시트 ID·배포 주소·연락처를 코드에 넣지 않는다**(스크립트 속성·기관 설정으로 지정).

> 이 파일은 공용판 정리(묶음 A) 중 임시로 짧게 둔 것이다. 묶음 I 에서 공용판 기준으로 다시 쓴다.

## 구조
- 서버: 번호 접두사 붙은 `*.js` (Apps Script 가 알파벳 순으로 합침 — `00_config.js` 먼저).
- 프론트: `index.html` (LitElement + SheetJS). 화면 기준은 `DESIGN.md`.
- 데이터: `데이터_SS_ID` 한 파일에 회원·프로그램·일지·ISP 등 전부. 직원명부는 스크립트 속성 `ERP_SS_ID` 로 지정(기본값 없음).
- 컬럼은 열 번호가 아니라 1행 제목으로 찾는다(`_rows_`, `_headerMap_` in `01_lib.js`).
- **직원ID**: 인사·회계와 이 앱은 직원 번호를 따로 붙인다. `ERP_SS_ID` 를 새로 넣는 코드는 반드시 `_empLinkSet_` 을 거치고(직접 `setProperty` 금지), rpc 와 시간 트리거는 `_empLinkGate_` 을 지난다(`13_emp_align.js`). 새 시간 트리거에도 `if (_empLinkGate_()) return;` 을 넣을 것. 직원ID를 스크립트 속성에 새로 저장하면 `_elProps_` 의 목록에도, 시트에 새 모양으로 저장하면 `_elMapText_` 에도 더할 것. 시험: `node tools/emp_align.test.cjs`.
- 기관 유형 기본값은 `standard`(`99_main.js` `_INST_PROFILES_`).
- 직원용 Q&A 안내문은 `docs/staff-guide.md`·`docs/qna-faq-seed.md` → `node tools/gen-qna-guide.cjs` 로 `56_qna_guide.js` 를 만든다. 도움말·질문 창은 한 번에 한 단계만(`qa.step`: find·ask·check·answer·report), 검색어(`qa.q`)는 AI 질문(`qa.ask`)으로 보내거나 미리 채우지 않는다.

## 앱 안 업데이트 (06_version.js · 07_update.js · 08_migrate.js, 화면: 설정 › 업데이트)
- 방식: GitHub raw 의 `dist/manifest.json` + `dist/manifest.sig`(RSA-SHA256 서명) → 앱에 든 공개 열쇠(`UPDATE_PUBKEY_N`)로 목록 서명 확인 → 파일 지문(SHA-256) 확인 → Apps Script API 로 코드 교체·새 버전·웹앱 배포 이동. 자동 적용 없음. 업데이트·되돌리기는 앱을 배포한 계정 본인만, 목록 보기는 최고관리자.
- 되돌리기 = 적용 직전 코드로 만든 Apps Script 버전 'pre-update <버전>'(번호는 속성 PREV_VERSION_NUMBER). 기관이 직접 더한 파일이 있으면 지우지 않고 멈춘다.
- 시트 구조 변경은 `08_migrate.js` MIGRATIONS 끝에 단계 추가(추가만, 멱등). 남아 있으면 시간 트리거 9곳과 rpc 가 쉰다.
- 제작 쪽 순서: `06_version.js` APP_VERSION 올리기(참고용) → `node tools/build_manifest.cjs 0.2.0 "변경 안내"` → `node tools/sign_manifest.cjs`(비밀번호)(함께 쓰는 앱 목록까지 있으면 `node tools/sign_all.cjs` 로 비밀번호 한 번에 모두) → `dist/` 커밋·push. 열쇠는 처음 한 번 `node tools/make_key.cjs`(저장소 밖에 비밀번호로 암호화해 저장, 06_version.js 에 공개 열쇠 기록 — 열쇠를 만든 버전이 기관 첫 설치본이어야 함). 열쇠 도구는 비밀번호를 숨겨 묻기 때문에 **PowerShell(또는 cmd)에서** 실행한다(Git Bash 창은 거절됨). 시험: `node tools/update.test.cjs`.
- 판 기록: 0.1.0(12-18 첫 판) → 0.1.1(12-27, 태화 속도 개선: 결재함 요약·직원 명단·기준표 미리 채우기 `92_inbox.js _apWarmIfMissing_`, 새벽 내 대시보드 연도별 1회 계산 `75_mydash.js _mdMemo_`). 태화의 `_tm_` 단계 측정 코드는 옮기지 않음.
- 알아 둘 것(보안 검토 12-18): 구조 업데이트 대기 중 차단은 rpc 를 거치는 호출만 막는다(구조 변경은 "추가만" 규칙을 지킬 것). 배포가 여럿이면 `getUrl()` 이 다른 배포를 줄 수 있어 실제 계정 확인 필요. 업데이트마다 Apps Script 버전이 2개 생긴다(한도 200).
- 기관 쪽: 첫 설치는 손으로(clasp·붙여넣기) → 편집기에서 함수 하나(예: `설정_시트생성`)를 실행해 새 권한 승인 → 표준 GCP 프로젝트 연결 + 그 프로젝트에서 Apps Script API 사용 설정(앱을 배포한 계정은 script.google.com/home/usersettings 도 켬) → 웹앱을 /exec 주소로 열어 업데이트.
- 아직 실제 구글 계정에서 시험하지 않았다(hr·서초판은 확인됨).
- **함께 쓰는 앱(자원봉사자 일지·업무 PC·내 기록)도 이 화면에서 업데이트한다**(`09_update_apps.js`): 배포 계정의 드라이브에서 사본을 찾아 `<앱>/dist` 의 서명된 목록으로 코드를 바꾸고 배포를 옮긴다. 세 앱은 익명 웹앱이라 자기 코드를 바꾸는 권한을 주지 않는다. 사본은 `06_version.js` 의 `APP_NAME_ID` 로, 표시가 없는 첫 설치본(0.1.0)은 `00_config` 지문으로만 알아본다(기관이 따로 만든 비슷한 앱은 건드리지 않음). 만들기·서명 `tools/apps_manifest.cjs`, 버전별 지문 `tools/apps_history.json`(지우지 말 것), 시험 `node tools/apps_update.test.cjs`. 실제 구글 계정 시험은 아직.
