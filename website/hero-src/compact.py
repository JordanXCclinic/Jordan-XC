"""Rewrite traced paths as short relative commands, rounded to a given precision."""
import json, re, sys

def compact(d, prec):
    out = []
    cx = cy = 0.0          # current point, as rounded
    sx = sy = 0.0
    q = lambda v: round(v, prec) if prec else round(v)
    def num(v):
        v = q(v)
        s = (f'{v:.{prec}f}' if prec else str(int(v))).rstrip('0').rstrip('.') if prec else str(int(v))
        if s in ('-0', ''): s = '0'
        if s.startswith('0.'): s = s[1:]
        elif s.startswith('-0.'): s = '-' + s[2:]
        return s
    def join(nums):
        txt = ''
        for n in nums:
            if txt and not n.startswith('-') and not (n.startswith('.') and ('.' in re.split(r'[ -]', txt)[-1])):
                txt += ' '
            txt += n
        return txt
    for cmd, args in re.findall(r'([MLCZ])([^MLCZ]*)', d):
        n = [float(x) for x in args.replace(',', ' ').split()]
        if cmd == 'M':
            x, y = q(n[0]), q(n[1])
            out.append('M' + join([num(x), num(y)])) if not out else out.append('m' + join([num(x - cx), num(y - cy)]))
            cx, cy = x, y; sx, sy = x, y
        elif cmd == 'L':
            x, y = q(n[0]), q(n[1]); out.append('l' + join([num(x - cx), num(y - cy)])); cx, cy = x, y
        elif cmd == 'C':
            pts = [(q(n[i]), q(n[i + 1])) for i in (0, 2, 4)]
            out.append('c' + join([num(v) for p in pts for v in (p[0] - cx, p[1] - cy)])); cx, cy = pts[2]
        elif cmd == 'Z':
            out.append('z'); cx, cy = sx, sy
    # drop repeated command letters
    s, last = '', ''
    for part in out:
        letter, rest = part[0], part[1:]
        if letter == last and letter in 'lc':
            s += ('' if rest.startswith('-') else ' ') + rest
        else:
            s += part
        last = letter
    return s

if __name__ == '__main__':
    m = json.load(open(sys.argv[1])); prec = int(sys.argv[2])
    out = {k: compact(''.join(v), prec) for k, v in m['parts'].items() if k != 'ring'}
    json.dump(out, open(sys.argv[3], 'w'))
    print({k: len(v) for k, v in out.items()}, sum(len(v) for v in out.values()))
