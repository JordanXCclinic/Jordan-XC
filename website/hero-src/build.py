"""Build website/home-hero.html: the homepage hero, as one paste-in Code block.

    python3 website/hero-src/build.py

mark-compact.json holds the three-runner logo outlines (red, white, navy).
They come from trace.py (numpy, scipy, Pillow, potracer) and compact.py:

    python3 website/hero-src/trace.py <logo.png> website/hero-src/mark.json
    python3 website/hero-src/compact.py website/hero-src/mark.json 0 website/hero-src/mark-compact.json
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SLICES = 8  # layers behind each runner's face; more is thicker-looking but heavier

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'home-hero.html')
paths = json.load(open(os.path.join(HERE, 'mark-compact.json')))

symbols = '\n'.join(
    f'<symbol id="jxs-{k[0]}" viewBox="0 0 928 540" overflow="visible"><path fill-rule="evenodd" d="{paths[k]}"/></symbol>'
    for k in ('red', 'white', 'navy')
)

def runner(key):
    use = f'<use href="#jxs-{key}"/>'
    # The slice right behind the face is lighter: the edge where the light catches.
    slices = ''.join(f'<svg style="--z:{z}">{use}</svg>' for z in range(SLICES, 1, -1))
    slices += f'<svg class="jx-lip" style="--z:1">{use}</svg>'
    return (f'<div class="jx-r jx-r--{key}"><div class="jx-in"><div class="jx-bob">'
            f'{slices}<svg class="jx-face">{use}</svg><svg class="jx-sheen">{use}</svg>'
            f'</div></div></div>')

# Back to front, so the slices paint in order.
runners = '\n'.join(runner(k) for k in ('r', 'w', 'n'))
html = open(os.path.join(HERE, 'hero.template.html')).read()
html = html.replace('{{SYMBOLS}}', symbols).replace('{{RUNNERS}}', runners)
with open(out, 'w') as f:
    f.write(html)
print(os.path.normpath(out), len(html), 'characters')
