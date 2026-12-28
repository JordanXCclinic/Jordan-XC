"""Build website/home-hero.html from the template and the traced logo.

    python3 website/hero-src/build.py

mark.json holds the three-runner logo as outlines. To redo it from a new logo
image, run trace.py (needs numpy, scipy, Pillow and potracer):

    python3 website/hero-src/trace.py <logo.png> website/hero-src/mark.json
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js'

url = sys.argv[1] if len(sys.argv) > 1 else THREE_URL
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', 'home-hero.html')

mark = json.load(open(os.path.join(HERE, 'mark.json')))
fills = {'red': '#c9102e', 'navy': '#062a74', 'white': '#ffffff', 'ring': '#062a74'}
paths = '\n'.join(
    f'      <path data-part="{k}" fill="{fills[k]}" fill-rule="evenodd" d="{"".join(mark["parts"][k])}"/>'
    for k in ['red', 'navy', 'white', 'ring']
)
html = open(os.path.join(HERE, 'hero.template.html')).read()
html = html.replace('{{SVG_PATHS}}', paths).replace('{{THREE_URL}}', url)
with open(out, 'w') as f:
    f.write(html)
print(os.path.normpath(out), len(html), 'characters')
