# welfare-common — 사회복지기관 공용 앱

구글 스프레드시트 + Apps Script 로 돌아가는 사회복지기관 업무 앱 모음입니다. 기관마다 자기 구글 계정에 사본을 설치해 쓰고, 이 저장소에서 업데이트를 받습니다.

| 폴더 | 앱 | 상태 |
|---|---|---|
| `hr/` | 인사·회계 (직원·호봉·근태·휴가·급여·예산, 앱 안 결재) | 시범 설치 중 |
| `volunteer/` | 자원봉사자 일지 (이름+생년월일 본인 확인, 서명 제출) | 준비 중 |
| `submit/` | 서류 제출 (가족협약서·개인정보 동의서·재등록 신청서, 링크로 작성·서명) | 준비 중 |
| `service-record/` | 서비스기록 | 준비 중 |
| `performance/` | 성과관리 | 준비 중 |

## 판(edition)
- **기본판(basic)**: 슬랙 없이 앱 안 결재함 + 메일 알림
- **슬랙판(slack)**: 슬랙 결재 봇과 함께 쓰는 기관용

## 업데이트 받는 주소
기관의 스크립트 속성 `UPDATE_MANIFEST_URL` 에 아래 중 하나를 넣습니다(판에 맞게).
- 인사·회계 기본판: `https://raw.githubusercontent.com/sunrisingdata-cloud/welfare-common/main/hr/dist/basic/manifest.json`
- 인사·회계 슬랙판: `https://raw.githubusercontent.com/sunrisingdata-cloud/welfare-common/main/hr/dist/slack/manifest.json`

앱은 이 저장소의 `hr/dist/` 아래에서만 업데이트를 받습니다. 각 앱 폴더의 README 에 자세한 구조와 규칙이 있습니다.

## 주의
- 이 저장소에는 코드만 있습니다. 기관의 직원·급여 자료는 각 기관의 구글 드라이브에만 있습니다.
- 업데이트 목록(`dist/`)은 `node hr/tools/build_manifest.js <basic|slack> <버전>` 으로 만듭니다.
