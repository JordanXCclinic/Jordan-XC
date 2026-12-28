"""Build website/home-page.html: the whole jordanxcclinic.com homepage, as one paste-in Code block.

    python3 website/home-src/build.py

home.template.html is the hero (the 3D logo under studio lights) and the page shell;
page.css styles the sections below it, and sections.html holds their words.
There are no scripts, so Squarespace shows it in the editor like any other block.

mark-compact.json holds the three-runner logo outlines (red, white, navy).
They come from trace.py (numpy, scipy, Pillow, potracer) and compact.py:

    python3 website/home-src/trace.py <logo.png> website/home-src/mark.json
    python3 website/home-src/compact.py website/home-src/mark.json 0 website/home-src/mark-compact.json
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SLICES = 8  # layers behind each runner's face; more is thicker-looking but heavier
IMG = 'https://images.squarespace-cdn.com/content/v1/6984b64b3b7b13554eaf8b0f'

# Average 2-mile time-trial improvement each summer, in seconds, and how many athletes ran it.
RESULTS = [(2022, 70, 17), (2023, 115, 13), (2024, 82, 17), (2025, 68, 20), (2026, 85, 40)]

ICONS = {  # 24x24 line icons
    'CAL': '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    'PHONE': '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    'BOOK': '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
    'WATCH': '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5v-4M10 2.5h4M18.5 6.5 20 5"/>',
    'SHIRT': '<path d="M8.5 3.5 4 5.5 2.5 10l3 1.5 1-2v11h11v-11l1 2 3-1.5L20 5.5l-4.5-2c-.5 1.5-1.8 2.5-3.5 2.5s-3-1-3.5-2.5z"/>',
    'GIFT': '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8M12 8.5v12M12 8.5C10.5 5 7 4.5 7 6.5s3 2 5 2zm0 0c1.5-3.5 5-4 5-2s-3 2-5 2z"/>',
    'NEWS': '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M7.5 9h9M7.5 12.5h9M7.5 16h5"/>',
}
ARROW = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11m-4-4 4 4-4 4"/></svg>'
ARROW_BTN = ('<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11m-4-4 4 4-4 4" fill="none" '
             'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>')


def read(name):
    return open(os.path.join(HERE, name)).read()


def photo(path, w, h, alt, sizes, widths, default):
    src = f'{IMG}/{path}'
    srcset = ', '.join(f'{src}?format={x}w {x}w' for x in widths)
    return (f'<img src="{src}?format={default}w" srcset="{srcset}" sizes="{sizes}" width="{w}" height="{h}" '
            f'loading="lazy" decoding="async" alt="{alt}">')


def mmss(seconds):
    return f'{seconds // 60}:{seconds % 60:02d}'


def runner(key):
    use = f'<use href="#jxs-{key}"/>'
    # The slice right behind the face is lighter: the edge where the light catches.
    slices = ''.join(f'<svg style="--z:{z}">{use}</svg>' for z in range(SLICES, 1, -1))
    slices += f'<svg class="jx-lip" style="--z:1">{use}</svg>'
    return (f'<div class="jx-r jx-r--{key}"><div class="jx-in"><div class="jx-bob">'
            f'{slices}<svg class="jx-face">{use}</svg><svg class="jx-sheen">{use}</svg>'
            f'</div></div></div>')


out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'home-page.html')
paths = json.load(open(os.path.join(HERE, 'mark-compact.json')))
symbols = '\n'.join(
    f'<symbol id="jxs-{k[0]}" viewBox="0 0 928 540" overflow="visible"><path fill-rule="evenodd" d="{paths[k]}"/></symbol>'
    for k in ('red', 'white', 'navy')
)
runners = '\n'.join(runner(k) for k in ('r', 'w', 'n'))  # back to front, so the slices paint in order

coach_sizes = '(max-width:700px) 90vw, (max-width:1000px) 40vw, 240px'
sections = read('sections.html')
for name, svg in ICONS.items():
    sections = sections.replace('{{I_' + name + '}}', f'<svg viewBox="0 0 24 24" aria-hidden="true">{svg}</svg>')
sections = (sections
    .replace('{{BARS}}', '\n'.join(
        f'<li style="--v:{s}"><span class="jx-yr">{y}<small>{n} athletes</small></span>'
        f'<span class="jx-track"><span class="jx-bar"></span><b>{mmss(s)}</b></span></li>'
        for y, s, n in RESULTS))
    .replace('{{PHOTO_WILL}}', photo('40b1e22a-1a07-498b-97b9-7594f27fc549/Untitled+design+%282%29.png', 1080, 1350,
                                     'Will Jordan', '(max-width:700px) 90vw, 40vw', (500, 750, 1000), 750))
    .replace('{{PHOTO_BELA}}', photo('344645e5-6a63-44ab-9493-249be3c20b81/Untitled+design+%283%29.png', 902, 1128,
                                     'Bela Doss', coach_sizes, (300, 500, 750), 500))
    .replace('{{PHOTO_BRODY}}', photo('738d00ea-bef9-4ac6-a0de-1c6cad00ac40/Untitled+design+%282%29.png', 778, 973,
                                      'Brody Ahlemeyer', coach_sizes, (300, 500, 750), 500))
    .replace('{{PHOTO_GROUP}}', photo('b6464747-38bd-4142-b535-388a31f98552/IMG_3778.JPEG', 4272, 2848,
                                      '', '100vw', (1000, 1500, 2500), 1500))
    .replace('{{PHOTO_RESULTS}}', photo('bc517598-21fb-453c-85c5-66fd35dd7b76/jx-results-bg.jpg', 1600, 1067,
                                        '', '100vw', (750, 1000, 1500), 1500))
    .replace('{{IMG}}', IMG)
    .replace('{{ARROW_BTN}}', ARROW_BTN)
    .replace('{{ARROW}}', ARROW))

html = (read('home.template.html')
        .replace('{{SYMBOLS}}', symbols)
        .replace('{{RUNNERS}}', runners)
        .replace('{{PAGE_CSS}}', read('page.css').strip())
        .replace('{{SECTIONS}}', sections.strip()))
assert '{{' not in html, html[html.index('{{'):][:40]
with open(out, 'w') as f:
    f.write(html)
print(os.path.normpath(out), len(html), 'characters')
