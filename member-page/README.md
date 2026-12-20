# 내 기록 접속 페이지 (기관용 틀)

회원 휴대폰에서 내 기록 앱을 여는 페이지와 홈 화면 아이콘입니다. 회원 정보는 들어 있지 않습니다.
내 기록은 회원 기기의 연결 정보를 이 페이지에 저장하므로, 기관마다 이 페이지가 꼭 있어야 합니다.

## 기관이 할 일 (처음 한 번)

1. GitHub 계정을 만들고 이 틀 저장소에서 **Use this template → Create a new repository** 를 누릅니다.
   - 저장소 이름을 `계정이름.github.io` 로 하면 주소가 `https://계정이름.github.io/` 가 됩니다.
   - 공개(Public)로 만듭니다.
2. **Settings → Pages → Source** 를 **GitHub Actions** 로 바꿉니다.
3. `설정.json` 을 열어 연필 단추로 고칩니다.
   - `앱주소`: 내 기록 웹 앱 주소(`https://script.google.com/…/exec`)
   - `이름`: 홈 화면 아이콘 아래 보일 이름(12글자 이하)
   - `배경색`: 아이콘 바탕색(로고가 투명할 때 보임). 모르면 그대로 둡니다.
4. `logo.png` 를 기관 로고로 바꿉니다. **Add file → Upload files** 로 같은 이름(`logo.png`)의 PNG 파일을 올립니다.
   - 정사각형, 512×512 이상이면 가장 깨끗합니다. 가로로 긴 로고도 가운데에 맞춰 넣어 줍니다.
5. 1~2분 뒤 **Actions** 탭에 초록 체크가 뜨면 완료입니다. 아이콘 5장(48·180·192·512·안드로이드용)은 자동으로 만들어집니다.
   - 빨간 X 가 뜨면 눌러서 빨간 글씨 안내를 보고 `설정.json` 을 고칩니다.
6. 페이지 주소를 내 기록의 스크립트 속성 `접속페이지_URL` 과 서비스기록의 `MEMBER_APP_URL` 에 넣습니다.

## 바꿀 때

로고나 이름을 바꾸려면 `logo.png` 나 `설정.json` 만 다시 올리면 됩니다. 나머지 파일은 고치지 않습니다.
⚠ 페이지 주소(저장소 이름·계정)를 바꾸면 회원 폰에 저장된 연결이 모두 끊겨 다시 연결해야 합니다.

## 구조 (관리자용)

- `tools/index.template.html`: 페이지 틀. `{{…}}` 칸을 `tools/build.py` 가 채웁니다.
- `tools/build.py`: 설정 검사 + 로고로 아이콘 만들기 + `_site/` 에 결과. 직접 시험: `pip install pillow && python3 tools/build.py`
- `.github/workflows/pages.yml`: 올릴 때마다 위 스크립트를 돌려 GitHub Pages 로 내보냅니다.
- 원본: `welfare-common/member-page` (서초 `sunrising-member-page` 에서 기관 이름·주소·로고를 칸으로 바꾼 것).
