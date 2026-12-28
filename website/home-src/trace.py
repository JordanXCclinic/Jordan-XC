"""Trace the three-runner mark into compact path strings for the 3D hero."""
import json, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import potrace

SRC, OUT = sys.argv[1], sys.argv[2]
SCALE = 2
im = Image.open(SRC).convert('RGBA')
a = np.asarray(im).astype(float) / 255
R, G, B, A = a[..., 0], a[..., 1], a[..., 2], a[..., 3]

# Soft masks from colour distance, so anti-aliased edges trace smoothly once upscaled.
def near(rgb, tol):
    d = np.sqrt((R - rgb[0]) ** 2 + (G - rgb[1]) ** 2 + (B - rgb[2]) ** 2)
    return np.clip(1 - d / tol, 0, 1) * A

red_soft = near((201 / 255, 16 / 255, 46 / 255), 0.55)
navy_soft = near((6 / 255, 42 / 255, 116 / 255), 0.55)
white_soft = near((1, 1, 1), 0.35)

def up(m):
    img = Image.fromarray((m * 255).astype(np.uint8)).resize((im.width * SCALE, im.height * SCALE), Image.BICUBIC)
    soft = ndi.gaussian_filter(np.asarray(img).astype(float) / 255, sigma=1.2 * SCALE)
    return soft > 0.5

red, navy, white = up(red_soft), up(navy_soft), up(white_soft)

def _edge(shape):
    e = np.zeros(shape, bool); e[0, :] = e[-1, :] = e[:, 0] = e[:, -1] = True
    return e

# The logo file has a thin white border around every runner, so "white" is
# both that border and the white runner's body. The body is the white that
# cannot be reached from the edge of the picture without crossing colour.
solid = red | navy
outside = ndi.binary_propagation(np.zeros_like(solid) | _edge(solid.shape), mask=~solid)
inner = white & ~outside
lab, n = ndi.label(inner)
sizes = ndi.sum(inner, lab, range(1, n + 1))
print('unreached white pieces', sorted([int(x) for x in sizes], reverse=True)[:12])
white = np.isin(lab, [i + 1 for i, s_ in enumerate(sizes) if s_ > 0.02 * sizes.max()])

# The white runner's outline: an even stroke all the way round its body, as
# thick as the drawn one. (Drawn, it thins out where it crosses the red runner.)
dist_to_white = ndi.distance_transform_edt(~white)
drawn = navy & (dist_to_white <= 14 * SCALE)
stroke = float(np.percentile(dist_to_white[drawn], 75))
print('outline stroke at 1x', round(stroke / SCALE, 1))
ring = (dist_to_white <= stroke) & ~white
# The little loop between the white runner's legs is all outline.
lab, n = ndi.label(navy)
sizes = ndi.sum(navy, lab, range(1, n + 1))
for i, size in enumerate(sizes, start=1):
    if 0 < size < 0.05 * sizes.max():
        ring |= lab == i
# Anything navy hugging the body is old outline, not the third runner.
runner = navy & ~ring & (dist_to_white > stroke + 5 * SCALE)
runner = ndi.binary_opening(runner, iterations=2 * SCALE)
lab, n = ndi.label(runner)
sizes = ndi.sum(runner, lab, range(1, n + 1))
runner = lab == (int(np.argmax(sizes)) + 1)
# The body runs a little under the outline, so no seam shows between them.
white = ndi.binary_dilation(white, iterations=2 * SCALE) & ndi.binary_fill_holes(ring | white)

def trace(mask):
    mask = ndi.binary_opening(mask, iterations=1)
    path = potrace.Bitmap(~mask).trace(turdsize=40 * SCALE, alphamax=1.15, opttolerance=float(__import__('os').environ.get('TOL', '1.5')))
    out = []
    for curve in path:
        f = lambda p: f'{p.x / SCALE:.1f} {p.y / SCALE:.1f}'.replace('.0 ', ' ')
        d = [f'M{f(curve.start_point)}']
        for seg in curve.segments:
            if seg.is_corner:
                d.append(f'L{f(seg.c)}L{f(seg.end_point)}')
            else:
                d.append(f'C{f(seg.c1)} {f(seg.c2)} {f(seg.end_point)}')
        out.append(''.join(d) + 'Z')
    return out

parts = {
    'red': trace(red),
    'white': trace(white),
    'ring': trace(ring),
    'navy': trace(runner),
}
json.dump({'width': im.width, 'height': im.height, 'parts': parts}, open(OUT, 'w'))
for k, v in parts.items():
    print(k, len(v), 'curves', sum(len(s) for s in v), 'chars')

# A flat SVG to check the trace by eye.
fills = {'red': '#c9102e', 'white': '#ffffff', 'ring': '#062a74', 'navy': '#062a74'}
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {im.width} {im.height}" width="{im.width*2}" height="{im.height*2}"><rect width="100%" height="100%" fill="#9aa"/>']
for k in ['red', 'navy', 'white', 'ring']:
    svg.append(f'<path fill="{fills[k]}" fill-rule="evenodd" d="{"".join(parts[k])}"/>')
svg.append('</svg>')
open(OUT.replace('.json', '.svg'), 'w').write('\n'.join(svg))
