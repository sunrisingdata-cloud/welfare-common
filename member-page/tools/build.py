# 접속 페이지 만들기 — 설정.json 과 logo.png 로 _site/ 에 페이지·아이콘을 만든다.
# GitHub Actions(.github/workflows/pages.yml)가 실행한다. 직접 돌려 볼 때: python3 tools/build.py
import html, json, re, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / '_site'
APP_RE = re.compile(r'^https://script\.google\.com/(a/macros/[A-Za-z0-9.-]+/|macros/)s/[A-Za-z0-9_-]{20,}/exec$')
NAME_RE = re.compile(r'^[0-9A-Za-z가-힣 ·()-]{1,12}$')
COLOR_RE = re.compile(r'^#[0-9a-fA-F]{6}$')


def fail(msg):
    print('::error::' + msg)          # Actions 화면에 빨간 글씨로 보인다
    sys.exit(1)


def load_config():
    try:
        c = json.loads((ROOT / '설정.json').read_text(encoding='utf-8'))
    except Exception as e:
        fail('설정.json 을 읽지 못했습니다. 따옴표·쉼표가 빠지지 않았는지 확인해 주세요. (' + str(e) + ')')
    app = str(c.get('앱주소', '')).strip()
    name = str(c.get('이름', '') or '내 기록').strip()
    bg = str(c.get('배경색', '') or '#eef3ff').strip()
    if app and not APP_RE.match(app):
        fail('앱주소가 내 기록 웹 앱 주소 모양이 아닙니다. https://script.google.com/ 으로 시작하고 /exec 로 끝나는 주소를 그대로 붙여 넣어 주세요.')
    if not NAME_RE.match(name):
        fail('이름은 12글자 이하의 한글·영문·숫자로 적어 주세요.')
    if not COLOR_RE.match(bg):
        fail('배경색은 #eef3ff 처럼 # 다음 여섯 글자로 적어 주세요.')
    return app, name, bg


def square(logo, size, pad, bg):
    # 로고를 정사각형 바탕 가운데에 둔다. 아이폰은 투명한 곳을 검게 칠하므로 바탕색을 깐다.
    canvas = Image.new('RGBA', (size, size), bg)
    inner = max(1, round(size * (1 - 2 * pad)))
    im = logo.copy()
    im.thumbnail((inner, inner), Image.LANCZOS)
    if im.width < inner and im.height < inner:          # 작은 로고는 키운다(흐려질 수 있음)
        r = inner / max(im.width, im.height)
        im = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))), Image.LANCZOS)
    canvas.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return canvas.convert('RGB')


def make_icons(bg):
    src = ROOT / 'logo.png'
    try:
        logo = Image.open(src).convert('RGBA')
    except Exception:
        fail('logo.png 를 열지 못했습니다. PNG 그림 파일을 logo.png 라는 이름으로 올려 주세요.')
    if max(logo.size) < 192:
        print('::warning::로고 그림이 작아서(' + 'x'.join(map(str, logo.size)) + ') 아이콘이 흐릴 수 있습니다. 512x512 이상을 권합니다.')
    bbox = logo.getbbox()          # 둘레의 투명한 여백은 잘라 낸다
    if bbox:
        logo = logo.crop(bbox)
    for size in (48, 180, 192, 512):
        square(logo, size, 0.08, bg).save(OUT / f'icon-{size}.png', optimize=True)
    # 안드로이드는 아이콘을 동그랗게 잘라 쓰므로 가운데 안전 구역(지름 80%) 안에 들어가게 여백을 더 준다
    square(logo, 512, 0.2, bg).save(OUT / 'icon-maskable-512.png', optimize=True)


def main():
    app, name, bg = load_config()
    OUT.mkdir(exist_ok=True)
    make_icons(bg)
    tpl = (ROOT / 'tools' / 'index.template.html').read_text(encoding='utf-8')
    page = (tpl.replace('{{앱주소_JS}}', json.dumps(app))
               .replace('{{이름_JS}}', json.dumps(name, ensure_ascii=False))
               .replace('{{이름}}', html.escape(name))
               .replace('{{배경색}}', bg))
    if '{{' in page:
        fail('틀에 채우지 못한 칸이 남았습니다: ' + re.search(r'\{\{[^}]*\}\}', page).group(0))
    (OUT / 'index.html').write_text(page, encoding='utf-8')
    manifest = {
        'name': name, 'short_name': name, 'start_url': './', 'scope': './', 'display': 'standalone',
        'background_color': bg, 'theme_color': bg, 'lang': 'ko',
        'icons': [
            {'src': 'icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
            {'src': 'icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
            {'src': 'icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
        ],
    }
    (OUT / 'manifest.webmanifest').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    if not app:
        print('::warning::설정.json 의 앱주소가 비어 있습니다. 페이지는 "앱 주소가 아직 없어요" 안내만 보여 줍니다.')
    print('완료: _site/ 에 페이지와 아이콘 5장을 만들었습니다.')


if __name__ == '__main__':
    main()
