# A snow-laden mountain conifer (spruce, fir, pine or bare larch) with real boughs, in three grades of detail for near, middling and far.
#   Blender ... -P scripts/blender/spruce.py -- <out.glb> [preview.png|-] [seed] [metres tall] [spruce|fir|pine|larch] [photo of bark]
# First a picture of one bough is painted needle by needle (colour, cut-out and
# normals), then thousands of those boughs are hung on a trunk, drooping under their snow the way a spruce sheds it.
import sys, os, math, random, tempfile
sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'photos'))
from lib import *
import numpy as np

A = args()
OUT, PRE, SEED = A[0], (A[1] if len(A) > 1 else ''), int(A[2]) if len(A) > 2 else 1
TALL = float(A[3]) if len(A) > 3 else 24.0
KIND = A[4] if len(A) > 4 else 'spruce'
# reach: how far the boughs go, of its height; shape: how it narrows; clear: bare trunk; droop, rise: how they hang; step: between whorls
K = {
    'spruce': dict(reach=0.17, shape=0.8, clear=(0.05, 0.1), droop=0.34, rise=-0.32, top=0.5, step=0.52, from_=0.1, needle=25, trunk=0.0125),
    'fir': dict(reach=0.105, shape=0.72, clear=(0.02, 0.06), droop=0.26, rise=-0.3, top=0.35, step=0.42, from_=0.08, needle=23, trunk=0.0115),
    'pine': dict(reach=0.19, shape=0.5, clear=(0.3, 0.38), droop=0.12, rise=0.16, top=0.7, step=0.8, from_=0.42, needle=44, trunk=0.0135),
    'larch': dict(reach=0.16, shape=0.75, clear=(0.12, 0.2), droop=0.2, rise=-0.12, top=0.6, step=0.62, from_=0.15, needle=0, trunk=0.0125),  # it drops its needles for the winter
}[KIND]
FULL = 1.0
BARK = A[5] if len(A) > 5 else ''  # a photo of bark, used in place of the painted one
random.seed(SEED)
rng = np.random.default_rng(SEED)
TMP = tempfile.mkdtemp()
empty()

def bough_maps(N=1024):
    """Two boughs side by side, tip upward: the left one with snow on it, the right one nearly bare."""
    col, nor, alpha = np.zeros((N, N, 3), 'f4'), np.zeros((N, N, 3), 'f4'), np.zeros((N, N), 'f4')
    nor[:] = (0.5, 0.5, 1)
    top = np.full((N, N), -1e9, 'f4')
    def stroke(x0, y0, x1, y1, w0, w1, c, z, nx=0.0):
        L = math.hypot(x1 - x0, y1 - y0)
        if L < 1: return
        r = max(w0, w1) + 1.5
        xa, xb, ya, yb = int(max(0, min(x0, x1) - r)), int(min(N, max(x0, x1) + r + 1)), int(max(0, min(y0, y1) - r)), int(min(N, max(y0, y1) + r + 1))
        if xa >= xb or ya >= yb: return
        Y, X = np.mgrid[ya:yb, xa:xb]
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        t = np.clip(((X - x0) * ux + (Y - y0) * uy) / L, 0, 1)
        dx, dy = X - (x0 + ux * L * t), Y - (y0 + uy * L * t)
        w = w0 + (w1 - w0) * t
        d = np.hypot(dx, dy)
        side = (dx * -uy + dy * ux) / np.maximum(w, 0.5)
        m = (d < w) & (z > top[ya:yb, xa:xb])
        if not m.any(): return
        shade = 0.78 + 0.3 * t - 0.12 * np.abs(side)
        for k in range(3): col[ya:yb, xa:xb, k][m] = (c[k] * shade)[m]
        nx_, ny_ = np.clip(side, -1, 1) * -uy, np.clip(side, -1, 1) * ux
        nor[ya:yb, xa:xb, 0][m] = (0.5 + 0.42 * nx_)[m]
        nor[ya:yb, xa:xb, 1][m] = (0.5 + 0.42 * ny_)[m]
        nor[ya:yb, xa:xb, 2][m] = 0.86
        alpha[ya:yb, xa:xb][m] = 1
        top[ya:yb, xa:xb][m] = z
    def twig(x, y, ang, L, half, snow, depth):
        x0, y0, x1, y1 = x, y, x + math.cos(ang) * L, y + math.sin(ang) * L
        lim = lambda v: min(max(v, half * N / 2 + 6), (half + 1) * N / 2 - 6)
        x1 = lim(x1)
        stroke(x0, y0, x1, y1, 4.5 - depth + (0 if K["needle"] else 1.5), 1.6, (0.16, 0.1, 0.06), 5 - depth)
        if not K['needle']:  # bare: knobbly twigs
            for i in range(int(L / 11)):
                t = (i + rng.random()) / max(1, int(L / 11)); a = ang + (1 if i % 2 else -1) * rng.uniform(0.6, 1.1); l = rng.uniform(14, 40) * (1.1 - 0.6 * t)
                px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t; g = rng.uniform(0.8, 1.25)
                stroke(px, py, lim(px + math.cos(a) * l), py + math.sin(a) * l, 2.6, 1.3, (0.2 * g, 0.125 * g, 0.07 * g), rng.uniform(0, 4))
        n = int(L / 2.1) if K['needle'] else 0
        for i in range(n):
            t = i / n
            px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            for s in (-1, 1):
                a = ang + s * (0.85 - 0.35 * t + rng.normal(0, 0.16))
                l = (K['needle'] * (1 - 0.32 * t)) * rng.uniform(0.75, 1.15)
                g = rng.uniform(0.7, 1.3)
                new = 1 if t > 0.82 else 0
                c = (0.045 * g + 0.03 * new, 0.105 * g + 0.05 * new, 0.05 * g)
                stroke(px, py, lim(px + math.cos(a) * l), py + math.sin(a) * l, 1.7, 0.7, c, rng.uniform(0, 4))
        if snow:
            bare = not K['needle']
            for i in range(int(L / (16 if bare else 6.5))):
                t = rng.uniform(0.02, 0.95)
                r = rng.uniform(4, 8) if bare else (rng.uniform(14, 31) if rng.random() < 0.7 else rng.uniform(7, 13)) * (1.1 - 0.5 * t)
                blob(x0 + (x1 - x0) * t + rng.normal(0, 7), y0 + (y1 - y0) * t + rng.normal(0, 7), r, half)
    def blob(cx, cy, r, half):
        lo, hi = half * N // 2 + 4, (half + 1) * N // 2 - 4
        xa, xb, ya, yb = int(max(lo, cx - r)), int(min(hi, cx + r + 1)), int(max(0, cy - r)), int(min(N, cy + r + 1))
        if xa >= xb or ya >= yb: return
        Y, X = np.mgrid[ya:yb, xa:xb]
        ph = rng.uniform(0, 6.3, 2)
        an = np.arctan2(Y - cy, X - cx)
        R = r * (0.8 + 0.12 * np.sin(3 * an + ph[0]) + 0.08 * np.sin(5 * an + ph[1]))
        q = np.hypot(X - cx, Y - cy) / R
        h = 10 + r * np.sqrt(np.clip(1 - q * q, 0, 1))
        m = (q < 1) & (h > top[ya:yb, xa:xb])
        v = 0.87 + 0.05 * np.clip(1 - q, 0, 1)
        for k, tint in enumerate((0.97, 0.985, 1.0)): col[ya:yb, xa:xb, k][m] = (v * tint)[m]
        nor[ya:yb, xa:xb, 0][m] = (0.5 + 0.2 * (X - cx) / r * q)[m]
        nor[ya:yb, xa:xb, 1][m] = (0.5 + 0.2 * (Y - cy) / r * q)[m]
        nor[ya:yb, xa:xb, 2][m] = 0.9
        alpha[ya:yb, xa:xb][m] = 1
        top[ya:yb, xa:xb][m] = h[m]
    for half, snow in ((0, True), (1, False)):
        cx = (half + 0.5) * N / 2
        twig(cx, 6, math.pi / 2, N * 0.93, half, snow, 0)
        k = 15
        for i in range(k):
            t = 0.05 + 0.86 * i / k
            for s in (-1, 1):
                L = (N * 0.23) * (1 - 0.72 * t) * rng.uniform(0.85, 1.1) * (0.6 + 0.4 * min(1, t * 6))
                twig(cx, 6 + N * 0.93 * (t + rng.uniform(-0.01, 0.02)), math.pi / 2 - s * (0.98 - 0.25 * t), L * 1.12, half, snow, 1)
    # the colour runs on past the cut-out, so that no dark rim shows when it is drawn small
    fill = col.copy(); have = alpha > 0
    for _ in range(24):
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.roll(have, sh, ax) & ~have
            fill[r] = np.roll(fill, sh, ax)[r]
            have |= r
    return fill, nor, alpha

def bark_maps(N=512):
    def fb(u, v, f, seed):
        out = np.zeros_like(u)
        for o in range(4):
            p = 2 ** o
            g = np.random.default_rng(seed + o).random((f[1] * p, f[0] * p)).astype('f4')
            x, y = u * f[0] * p, v * f[1] * p
            i, j = np.floor(x).astype(int), np.floor(y).astype(int)
            a, b = x - i, y - j
            a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
            W, H = f[0] * p, f[1] * p
            out += ((g[j % H, i % W] * (1 - a) + g[j % H, (i + 1) % W] * a) * (1 - b) + (g[(j + 1) % H, i % W] * (1 - a) + g[(j + 1) % H, (i + 1) % W] * a) * b) / p
        return out / 1.875
    V, U = np.mgrid[0:N, 0:N].astype('f4') / N
    w = fb(U, V, (4, 4), 11)
    plates = np.abs(fb((U + w * 0.06) % 1, V, (14, 5), 21) - 0.5) * 2
    h = np.clip(plates * 2.2, 0, 1) * 0.75 + 0.25 * fb(U, V, (40, 30), 31)
    c = np.stack([0.075 + 0.2 * h, 0.058 + 0.155 * h, 0.048 + 0.125 * h], -1) * (0.8 + 0.4 * fb(U, V, (6, 6), 41))[..., None]
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 5, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 5
    l = np.sqrt(gx * gx + gy * gy + 1)
    return c, np.stack([0.5 - 0.5 * gx / l, 0.5 - 0.5 * gy / l, 0.5 + 0.5 / l], -1)

def rgba(rgb, a=None, srgb=True):
    if srgb: rgb = np.where(rgb < 0.0031308, rgb * 12.92, 1.055 * np.clip(rgb, 1e-6, 1) ** (1 / 2.4) - 0.055)
    return np.dstack([np.clip(rgb, 0, 1), np.ones(rgb.shape[:2]) if a is None else a])

c, n, a = bough_maps()
bough = pbr('bough', rough=0.82, color_map=image('bough', 1024, 1024, rgba(c, a), TMP, 'PNG'), normal_map=image('bough_n', 1024, 1024, rgba(n, srgb=False), TMP), cut=True)
if BARK:
    from photo import surface
    c, h = surface(BARK)
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 1.6, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 1.6
    l = np.sqrt(gx * gx + gy * gy + 1)
    n = np.stack([0.5 - 0.5 * gx / l, 0.5 - 0.5 * gy / l, 0.5 + 0.5 / l], -1)
else:
    c, n = bark_maps()
bark = pbr('bark', rough=0.92, color_map=image('bark', c.shape[1], c.shape[0], rgba(c), TMP), normal_map=image('bark_n', c.shape[1], c.shape[0], rgba(n, srgb=False), TMP))

V, F, UV, M = [], [], [], []
def tube(points, radii, sides, vlen=1.0):
    base, along = len(V), 0
    for i, (p, r) in enumerate(zip(points, radii)):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        x = d.orthogonal().normalized(); y = d.cross(x)
        if i: along += (p - points[i - 1]).length
        for k in range(sides + 1):
            t = 2 * math.pi * k / sides
            rr = r * (1 + (0.07 * math.sin(3 * t + i) if sides > 8 else 0))
            V.append(p + x * math.cos(t) * rr + y * math.sin(t) * rr); UV.append((k / sides * max(1, round(r * 5)), along / vlen))
        if i:
            for k in range(sides):
                q = base + (i - 1) * (sides + 1) + k
                F.append((q, q + 1, q + sides + 2, q + sides + 1)); M.append(0)

lean = Vector((random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), 0))
trunk_at = lambda h: Vector((lean.x * (h / TALL) ** 2 + 0.05 * math.sin(h * 0.7), lean.y * (h / TALL) ** 2 + 0.05 * math.cos(h * 0.6), h))
RAD = TALL * K['trunk']
rad = lambda h: max(0.012, RAD * (1 - h / TALL) ** 0.85 * (1 + 0.55 * math.exp(-h * 1.6)))
def card(p, d, up, length, wide, snow, curl):
    """One bough: a strip of 4 x 2 quads, bent down along its length and folded a little along its middle like a real one."""
    side = d.cross(up).normalized(); base = len(V); u0 = 0.0 if snow else 0.5; flip = random.random() < 0.5
    for i in range(SEG + 1):
        t = i / SEG
        q = p + d * (length * t) - up * (curl * length * t * t)
        for k in (-1, 0, 1):
            V.append(q + side * (k * wide / 2) - up * (abs(k) * wide * 0.14))
            UV.append((u0 + 0.25 + 0.245 * (k if not flip else -k), 0.005 + 0.985 * t))
    for i in range(SEG):
        for k in (0, 1):
            q = base + i * 3 + k
            F.append((q, q + 1, q + 4, q + 3)); M.append(1)

UP = Vector((0, 0, 1))
TREES = []
for GRADE in range(3):
    SEG = (4, 2, 1)[GRADE]
    V, F, UV, M = [], [], [], []
    random.seed(SEED + 5)  # the same tree each time
    cuts = (34, 14, 6)[GRADE]
    steps = [-0.5] + [TALL * (i / cuts) ** 1.15 for i in range(cuts + 1)]
    tube([trunk_at(max(0, h)) + Vector((0, 0, min(0, h))) for h in steps], [rad(max(0, h)) for h in steps], (18, 9, 5)[GRADE], 1.4)

    clear = TALL * random.uniform(*K['clear'])
    h, turn = clear, random.uniform(0, 6)
    while h < TALL * 0.985:
        t = (h - clear) / (TALL - clear)
        reach = TALL * K['reach'] * (1 - t) ** K['shape'] * (0.72 + 0.28 * min(1, t * 7)) + 0.16
        count = max(3, int((6 - 2 * t) * (0.6 + 0.4 * FULL)))
        turn += 2.4
        for b in range(count):
            az = turn + b * 2 * math.pi / count + random.uniform(-0.3, 0.3)
            L = reach * random.uniform(0.72, 1.14)
            if random.random() < 0.05: L *= 0.45  # one broke off under the snow
            rise = K['top'] * t ** 1.5 + K['rise'] * (1 - t) + random.uniform(-0.08, 0.08)
            out = Vector((math.cos(az), math.sin(az), 0))
            start = trunk_at(h + random.uniform(-0.12, 0.12) * (1 - t))
            pts = []
            n = 7 if GRADE == 0 else 4
            for i in range(n):
                s = i / (n - 1)
                pts.append(start + out * (L * s) + UP * (L * (rise * s - K['droop'] * (1 - t) * s * s + 0.2 * (1 - t) * s ** 3)))
            if GRADE == 2:  # far off a whole bough is two crossed cards
                card(pts[0], (pts[-1] - pts[0]).normalized(), UP, L * 1.08, L * 0.8 + 0.3, random.random() < 0.72, 0.12)
                card(pts[0].lerp(pts[-1], 0.25), ((pts[-1] - pts[0]).normalized() - UP * 0.35).normalized(), UP, L * 0.75, L * 0.62 + 0.25, random.random() < 0.5, 0.1)
                continue
            tube(pts, [max(0.006, 0.011 * L * (1 - s / n)) + 0.004 for s in range(n)], 5 if GRADE == 0 else 3, 0.8)
            # boughs along it, shorter towards the tip, and one on the end
            k = max(2, int((3 + L * 3.0) * (1 if GRADE == 0 else 0.42)))
            for i in range(k + 1):
                s = K['from_'] + (1 - K['from_']) * i / k
                j = min(n - 2, int(s * (n - 1))); f = s * (n - 1) - j
                p = pts[j].lerp(pts[j + 1], f); d = (pts[j + 1] - pts[j]).normalized()
                snowy = random.random() < 0.72
                wide = 1 if GRADE == 0 else 1.5
                if i == k:
                    card(p - d * 0.15, d, (UP - d * d.z).normalized(), 0.45 + 0.24 * L, (0.32 + 0.12 * L) * wide, snowy, 0.16)
                    continue
                for sd in (-1, 1):
                    a2 = sd * random.uniform(0.65, 1.0)
                    dd = (Matrix.Rotation(a2, 3, 'Z') @ d); dd.z -= random.uniform(0.04, 0.3) * (1 - 0.6 * t); dd.normalize()
                    l = (0.3 + 0.36 * L * (1 - 0.55 * s)) * (1 if GRADE == 0 else 1.25) * random.uniform(0.85, 1.2)
                    card(p, dd, (UP - dd * dd.z).normalized(), l, l * 0.56 * wide, snowy, random.uniform(0.1, 0.34))
                if GRADE == 0 and random.random() < 0.5:  # and the ones that hang below it
                    dd = (d * 0.5 - UP * random.uniform(0.5, 0.9)).normalized()
                    card(p, dd, out.cross(dd).cross(dd).normalized() * -1, 0.3 + 0.13 * L, 0.24 + 0.07 * L, False, 0.05)
        h += (K['step'] - 0.5 * K['step'] * t) * (TALL / 24) ** 0.5 * random.uniform(0.85, 1.15) * (1, 1.12, 1.45)[GRADE]
    for i in range(5):
        az = i * 1.26
        card(trunk_at(TALL - 0.5), Vector((math.cos(az) * 0.35, math.sin(az) * 0.35, 1)).normalized(), Vector((math.cos(az), math.sin(az), -0.3)).normalized(), 0.75, 0.3, i % 2 == 0, 0.05)

    tree = mesh(f'lod{GRADE}', V, F, UV, [bark, bough], M)
    # light it as one round mass, not as a heap of flat cards: normals lean outward from the trunk
    me = tree.data
    nrm = []
    mat = [0] * len(me.vertices)
    for p in me.polygons:
        for v in p.vertices: mat[v] = p.material_index
    for v in me.vertices:
        nn = v.normal.copy()
        if mat[v.index]:
            if nn.z < 0: nn = -nn
            o = Vector((v.co.x, v.co.y, 0)); o = o.normalized() if o.length > 0.01 else UP
            nn = (nn * 0.45 + o * 0.5 + UP * 0.45).normalized()
        nrm.append(nn)
    me.normals_split_custom_set_from_vertices(nrm)
    TREES.append(tree)
    print('GRADE', GRADE, len(me.polygons) * 2)
export(OUT, TREES)
if PRE and PRE != '-':
    for i, t in enumerate(TREES): t.location.x = (i - 1) * TALL * 0.42
    preview(PRE, (0, 0, TALL * 0.47), TALL * 2.1, azimuth=-90, size=(1100, 900))
