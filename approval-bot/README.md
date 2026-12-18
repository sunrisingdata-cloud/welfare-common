# 결재 봇 (공용 인사·회계 슬랙 결재)

공용 인사·회계 앱(`../hr`)의 휴가·외근·시간외·시간외 확인서·휴가취소·출근부 확정 결재를 **슬랙에서** 주고받는 봇입니다. Node 로 만들었고 Google Cloud Run 에 올립니다.

> ⚠ **기관마다 따로 설치합니다.** 다른 기관의 봇 주소·비밀값을 쓰면 우리 기관 결재 문서가 그 기관 슬랙으로 갑니다. 봇을 설치하기 전에는 인사·회계 스크립트 속성 `SLACK_ON` 을 켜지 마세요(꺼져 있으면 앱 안 결재함으로 결재합니다).

## 무엇을 하나
- 슬랙 명령: `/휴가신청` `/외근신청` `/시간외신청` `/휴가취소` `/myline`(내 결재선 보기) `/내휴가`(내 잔여 휴가)
- 결재자에게 슬랙으로 승인·반려 단추를 보내고, 결과를 인사·회계 스프레드시트에 적습니다.
- 결재선은 인사·회계 `조직설정` 탭을 그대로 따릅니다. 직급 기준(`체계/결재시작` 줄이 있을 때)과 사람 지정 둘 다 됩니다. 같은 직급 결재자가 여럿이면 신청 창에서 직원이 고릅니다.
- 결재자가 하루 종일 휴가면 위임받은 사람 또는 윗사람에게 넘깁니다(부재 규칙, `line.js`).
- 휴가가 승인되면 직원 구글 캘린더에 일정을 넣습니다(구글 워크스페이스 '도메인 전체 위임'이 필요 — 없으면 이 부분만 실패 알림이 관리자에게 갑니다).

## 설치 순서 (설치 담당자)
1. **구글 클라우드 프로젝트**를 기관 계정으로 만들고 Cloud Run·Secret Manager·Google Sheets API·Google Calendar API 를 켭니다.
2. **서비스 계정**을 만들고 키(JSON)를 받아 Secret Manager 비밀로 넣습니다. 인사·회계 스프레드시트를 이 서비스 계정 이메일에 **편집자**로 공유합니다. 키 파일은 이 폴더에 두지 말고 절대 저장소에 올리지 마세요.
3. **슬랙 앱**을 만듭니다(api.slack.com → Create New App).
   - Bot Token Scopes: `chat:write`, `commands`, `users:read`, `users:read.email`
   - Interactivity 와 Slash Commands 의 Request URL: `https://<봇 주소>/slack/events` (주소는 5번 배포 뒤에 알게 됩니다 — 배포 후 넣으세요)
   - Slash Commands: 위 '무엇을 하나'의 명령 이름을 그대로 추가
   - 워크스페이스에 설치하고 Bot Token(`xoxb-…`)과 Signing Secret 을 받습니다.
4. **비밀값** `JOURNAL_BOT_SECRET` 을 직접 만듭니다(긴 무작위 글자, 예: `openssl rand -hex 32`). 인사·회계가 봇에 결재를 넘길 때 씁니다.
5. **배포** (이 폴더에서, PowerShell 은 값 전체를 작은따옴표로):
   ```
   gcloud run deploy <서비스 이름> --source . --region asia-northeast3 --project <프로젝트 ID> --max-instances=1 \
     --update-secrets=/secrets/key.json=<키 비밀 이름>:latest \
     --update-env-vars=KEY_FILE=/secrets/key.json,SPREADSHEET_ID=<인사·회계 스프레드시트 ID>,ADMIN_SLACK_ID=<관리자 슬랙 사용자 ID>,SLACK_BOT_TOKEN=<xoxb-…>,SLACK_SIGNING_SECRET=<…>,JOURNAL_BOT_SECRET=<…>
   ```
   - `--max-instances=1` 은 꼭 넣습니다(두 서버가 같은 결재를 동시에 처리하지 않게).
   - 환경변수는 늘 `--update-env-vars` 로만 바꿉니다(`--set-env-vars` 는 다른 값을 전부 지웁니다).
   - 윈도우는 Git Bash 말고 **PowerShell** 에서 배포합니다(Git Bash 는 `/secrets/key.json` 경로를 바꿔 버립니다).
   - 토큰·비밀값은 가능하면 Secret Manager 비밀로 만들어 `--update-secrets=SLACK_BOT_TOKEN=<비밀>:latest` 식으로 붙이는 게 더 안전합니다.
6. **인사·회계 앱 스크립트 속성**(편집기 › 프로젝트 설정 › 스크립트 속성):
   - `SUNRISING_BOT_URL` = `https://<봇 주소>/external/journal-submit`
   - `SUNRISING_BOT_SECRET` = 4번의 `JOURNAL_BOT_SECRET` 값
   - 마지막으로 `SLACK_ON` = `Y`
7. 슬랙에서 `/myline` 을 쳐서 내 결재선이 나오면 연결된 것입니다.

## 환경변수
| 이름 | 꼭 | 뜻 |
|---|---|---|
| `SPREADSHEET_ID` | ✔ | 인사·회계 스프레드시트 ID(주소의 `/d/` 와 `/edit` 사이). 없으면 봇이 시작하지 않습니다. |
| `ADMIN_SLACK_ID` | ✔ | 오류 알림을 받을 관리자의 슬랙 사용자 ID(`U…`). 없으면 시작하지 않습니다. |
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` | ✔ | 슬랙 앱 값 |
| `KEY_FILE` | ✔ | 서비스 계정 키 경로(위 예시처럼 `/secrets/key.json`) |
| `JOURNAL_BOT_SECRET` | ✔ | 인사·회계와 나눠 갖는 비밀값 |
| `SUNRISING_DECIDE_SECRET` | | 앱 문서함에서 슬랙 결재 문서를 처리하는 통로용. 공용 인사·회계는 아직 이 통로를 쓰지 않으니 비워 둡니다(비면 그 통로는 모두 거절). |
| `ATTEND_NOTIFY_EMAILS` | | 근태 미기입 '본인 알림'을 받을 직원 이메일(여러 개면 쉼표). 비우면 아무에게도 안 보냅니다. 쉼표가 든 값을 gcloud 에 넣을 때는 `--update-env-vars=^;^ATTEND_NOTIFY_EMAILS=a@x.org,b@x.org;ADMIN_SLACK_ID=U123` 처럼 구분자를 바꿉니다. |
| `SR_JOURNAL_SS_ID`, `ANTHROPIC_API_KEY` | | `/사업요약` 명령용(공용 서비스기록 일지 시트 ID, AI 요약 키). 안 쓰면 비워 둡니다. |

## 시험
```
npm install
SPREADSHEET_ID=TEST ADMIN_SLACK_ID=UTEST node test/line.test.js   # 다른 test/*.test.js 도 같은 방식
```
시험은 테스트 슬랙·테스트 시트로 돌아가며 실제 슬랙이나 시트를 건드리지 않습니다. `test/line.test.js` 는 같은 저장소의 `../hr/48_org.js` 와 결재자 계산이 같은지도 확인합니다.

## 업데이트
이 폴더가 바뀌면 같은 5번 명령으로 다시 배포합니다(환경변수는 유지됩니다). 직원이 근무하는 시간에는 배포하지 마세요.
