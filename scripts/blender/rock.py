# Cliff faces and boulders: rock worked out as a field 2048 dots across, of which the mesh takes the shape and the normal map the rest.
#   Blender ... -P scripts/blender/rock.py -- <out.glb> <preview.png|-> <face|boulder> [seed] [metres] [points across] [texture size] [photo of rock] [metres the photo spans]
import sys, os, math, tempfile
sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'photos'))
from lib import *
import numpy as np

A = args()
OUT, PRE, KIND = A[0], A[1], A[2]
SEED, SIZE, GRID, N = int(A[3]) if len(A) > 3 else 1, float(A[4]) if len(A) > 4 else 12.0, int(A[5]) if len(A) > 5 else 300, int(A[6]) if len(A) > 6 else 2048
PHOTO, SPAN = A[7] if len(A) > 7 else '', float(A[8]) if len(A) > 8 else 3.0
rng = np.random.default_rng(SEED)
TMP = tempfile.mkdtemp()
empty()
hashes = [np.random.default_rng(SEED * 100 + k) for k in range(40)]

def value3(P, f, k):
    """Smooth noise at the points P (..., 3)."""
    g = np.random.default_rng(SEED * 100 + k).random(4096).astype('f4')
    q = P * f; i = np.floor(q).astype(np.int64); t = (q - i).astype('f4'); t = t * t * (3 - 2 * t)
    at = lambda a, b, c: g[((i[..., 0] + a) * 73 + (i[..., 1] + b) * 179 + (i[..., 2] + c) * 283) & 4095]
    x = lambda b, c: at(0, b, c) * (1 - t[..., 0]) + at(1, b, c) * t[..., 0]
    y = lambda c: x(0, c) * (1 - t[..., 1]) + x(1, c) * t[..., 1]
    return y(0) * (1 - t[..., 2]) + y(1) * t[..., 2]
def fbm(P, f, k, o=5):
    s, w = 0, 0.5
    for j in range(o): s = s + w * value3(P, f * 2.03 ** j, k + j); w *= 0.5
    return s
def blocks(P, f, k):
    """Broken rock: cells, each with a height and a tilt of its own. Returns the height and how near the crack beside it is."""
    q = P * f; i = np.floor(q).astype(np.int64)
    d1 = np.full(P.shape[:-1], 9.0, 'f4'); d2 = d1.copy(); h = np.zeros_like(d1)
    g = np.random.default_rng(SEED * 100 + k).random((4096, 7)).astype('f4')
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                j = i + np.array([a, b, c]); r = g[(j[..., 0] * 73 + j[..., 1] * 179 + j[..., 2] * 283) & 4095]
                e = q - j - r[..., :3]; d = np.sqrt((e * e).sum(-1))
                v = r[..., 3] + ((r[..., 4:7] - 0.5) * e).sum(-1) * 1.1
                n = d < d1
                d2 = np.where(n, d1, np.minimum(d2, d)); h = np.where(n, v, h); d1 = np.where(n, d, d1)
    return h, np.clip((d2 - d1) * 5, 0, 1)

def rock(P, big):
    """How far the rock stands out at P, metres, and its cracks."""
    w = np.stack([fbm(P, 1.1 / big, 1, 3), fbm(P, 1.1 / big, 5, 3), fbm(P, 1.1 / big, 9, 3)], -1) - 0.5
    Q = P + w * big * 0.16
    bed = Q * np.array([0.75, 0.75, 1.55]) + np.stack([0.18 * Q[..., 2], 0 * Q[..., 0], 0.22 * Q[..., 0]], -1)  # beds lie flatter than they are wide, and dip
    h1, c1 = blocks(bed, 4.2 / big, 12)
    h2, c2 = blocks(bed + 3.7, 11.0 / big, 13)
    h3, c3 = blocks(bed + 9.1, 31.0 / big, 14)
    d = big * (0.12 * h1 + 0.045 * h2 * c1 + 0.014 * h3 - 0.022 * (1 - c1) ** 2 - 0.008 * (1 - c2) ** 2) + big * 0.09 * (fbm(P, 0.9 / big, 20, 3) - 0.5)
    fine = 0.035 * (fbm(P, 9.0, 24, 5) - 0.5) + 0.012 * (1 - c3) * -1
    return d, fine, np.minimum(c1, c2 * 0.6 + 0.4)

U, V = np.meshgrid(np.linspace(0, 1, N, dtype='f4'), np.linspace(0, 1, N, dtype='f4'))
if KIND == 'face':
    base = np.stack([(U - 0.5) * SIZE, np.zeros_like(U), V * SIZE], -1)
    out = np.zeros_like(base); out[..., 1] = -1  # it looks towards -y
    d, fine, crack = rock(base + SEED * 31.7, SIZE)
    edge = np.clip(np.minimum(np.minimum(U, 1 - U), np.minimum(V + 0.2, 1 - V)) * 7, 0, 1); edge = edge * edge * (3 - 2 * edge)
    d = (d - np.percentile(d, 8)) * edge - SIZE * 0.05 * (1 - edge)  # its rim goes back into the hill
else:
    th, ph = U * 2 * np.pi, (V - 0.5) * np.pi
    out = np.stack([np.cos(ph) * np.cos(th), np.cos(ph) * np.sin(th), np.sin(ph)], -1)
    n = rng.normal(size=(15, 3)); n /= np.linalg.norm(n, axis=1)[:, None]; far = rng.uniform(0.74, 1.0, 15)
    r = np.full(U.shape, 1.25, 'f4')
    for a, b in zip(n, far):
        c = (out * a).sum(-1); r = np.minimum(r, np.where(c > 0.12, b / np.maximum(c, 0.12), 9))  # sheared off along planes
    R = SIZE / 2
    base = out * (r * R * 0.86)[..., None] * np.array([1.0, 0.86, 0.72])
    d, fine, crack = rock(base + SEED * 31.7, SIZE * 1.3)
    d = (d - d.mean()) * 0.26  # its planes make the shape, the cracks only mark it
if PHOTO:  # a real rock's own grain and cracks in place of the made-up fine ones
    from photo import surface, wrapped
    skin, deep = surface(PHOTO)
    rough_n = np.cross(np.gradient(base + out * d[..., None], axis=1), np.gradient(base + out * d[..., None], axis=0))
    rough_n /= np.maximum(np.linalg.norm(rough_n, axis=-1, keepdims=True), 1e-9)
    fine = wrapped(deep, base + out * d[..., None], rough_n, SPAN) * SPAN * 0.011
full = base + out * (d + fine)[..., None]
shape = base + out * d[..., None]

def normals(P, wrap):
    du = np.roll(P, -1, 1) - np.roll(P, 1, 1) if wrap else np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    n = np.cross(du, dv); return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9), du, dv
nf, _, _ = normals(full, KIND != 'face')
# what the mesh can show, to leave out of the normal map
step = N / (GRID - 1)
def coarse(P):
    at = np.linspace(0, N - 1, GRID).round().astype(int); G = P[np.ix_(at, at)]
    x = np.linspace(0, GRID - 1.001, N); i = x.astype(int); t = (x - i)[:, None]
    H = G[i] * (1 - t[..., None]) + G[i + 1] * t[..., None]
    t = (x - i)[None, :, None]
    return H[:, i] * (1 - t) + H[:, i + 1] * t, G
low, G = coarse(shape)
nl, du, dv = normals(low, KIND != 'face')
T = du / np.maximum(np.linalg.norm(du, axis=-1, keepdims=True), 1e-9); T = T - nl * (T * nl).sum(-1, keepdims=True); T /= np.maximum(np.linalg.norm(T, axis=-1, keepdims=True), 1e-9)
B = np.cross(nl, T)
nm = np.stack([(nf * T).sum(-1), (nf * B).sum(-1), np.clip((nf * nl).sum(-1), 0.15, 1)], -1); nm /= np.linalg.norm(nm, axis=-1, keepdims=True)
# colour: grey gneiss in bands, rust in the cracks, lichen, black water streaks, and snow on whatever faces up
Pn = base + SEED * 31.7
band = fbm(Pn * np.array([0.5, 0.5, 3.2]) + 0.6 * fbm(Pn, 0.5, 30, 3)[..., None], 1.1, 31, 4)
tone = 0.1 + 0.2 * band + 0.1 * (fbm(Pn, 6.0, 33, 4) - 0.5)
col = tone[..., None] * np.array([1.0, 0.965, 0.92])
rust = np.clip((fbm(Pn, 0.8, 35, 4) - 0.52) * 5, 0, 1) * (0.4 + 0.6 * (1 - crack)); col = col * (1 - rust[..., None] * 0.55) + np.array([0.23, 0.13, 0.065]) * rust[..., None] * 0.55
lich = np.clip((fbm(Pn, 3.1, 37, 5) - 0.6) * 9, 0, 1) * np.clip(nf[..., 2] + 0.6, 0, 1); col = col * (1 - lich[..., None] * 0.5) + np.array([0.2, 0.21, 0.1]) * lich[..., None] * 0.5
streak = np.clip((fbm(Pn * np.array([2.6, 2.6, 0.16]), 1.0, 39, 4) - 0.55) * 6, 0, 1) * np.clip(1.1 - np.abs(nf[..., 2]) * 2, 0, 1); col = col * (1 - 0.6 * streak[..., None])
col = col * (0.35 + 0.65 * crack[..., None])
if PHOTO: col = wrapped(skin, shape, rough_n, SPAN) * (0.6 + 0.4 * crack[..., None])
snow = np.clip((nl[..., 2] * 0.55 + nf[..., 2] * 0.45 + 0.22 * (fbm(Pn, 2.4, 41, 4) - 0.5) - 0.56) * 7, 0, 1); snow = snow * snow * (3 - 2 * snow)
col = col * (1 - snow[..., None]) + np.array([0.86, 0.9, 0.96]) * snow[..., None]
nm = nm * (1 - 0.8 * snow[..., None]) + np.array([0, 0, 1]) * 0.8 * snow[..., None]; nm /= np.linalg.norm(nm, axis=-1, keepdims=True)
rough = 0.86 - 0.4 * streak * (1 - snow) - 0.06 * band + 0.06 * snow
srgb = np.where(col < 0.0031308, col * 12.92, 1.055 * np.clip(col, 1e-6, 1) ** (1 / 2.4) - 0.055)
full4 = lambda c: np.dstack([np.clip(c, 0, 1), np.ones((N, N))])
m = pbr('rock', color_map=image('rock', N, N, full4(srgb), TMP), normal_map=image('rock_n', N, N, full4(nm * 0.5 + 0.5), TMP), rough_map=image('rock_r', N, N, full4(np.stack([0 * rough + 1, rough, 0 * rough], -1)), TMP))

g = np.linspace(0, 1, GRID); uv = [(float(a), float(b)) for b in g for a in g]
faces = [(j * GRID + i, j * GRID + i + 1, (j + 1) * GRID + i + 1, (j + 1) * GRID + i) for j in range(GRID - 1) for i in range(GRID - 1)]
if KIND != 'face':
    G[:, -1] = G[:, 0]; G[0] = G[0].mean(0); G[-1] = G[-1].mean(0)
    G = G - np.array([0, 0, G[..., 2].min() + SIZE * 0.12])  # a little of it is in the ground
ob = mesh(KIND, [tuple(map(float, p)) for p in G.reshape(-1, 3)], faces, uv, [m])
if KIND != 'face':
    # one seam up its back: both sides of it share their normals
    me = ob.data; ns = [v.normal.copy() for v in me.vertices]
    for j in range(GRID):
        a, b = j * GRID, j * GRID + GRID - 1; q = (ns[a] + ns[b]).normalized(); ns[a] = q; ns[b] = q
    me.normals_split_custom_set_from_vertices(ns)
export(OUT, [ob])
if PRE != '-': preview(PRE, (0, 0, SIZE * (0.5 if KIND == 'face' else 0.26)), SIZE * (1.9 if KIND == 'face' else 2.1), azimuth=-65, height=0.3, size=(900, 800))
