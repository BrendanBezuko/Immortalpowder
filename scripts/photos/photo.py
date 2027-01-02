# One photo of rock or bark made into a surface: lighting evened out, edges that meet, and a height worked out from light and dark.
import bpy
import numpy as np

def blur(a, r):
    """A box blur that wraps round, twice: near enough to a soft one."""
    for _ in range(2):
        for ax in (0, 1):
            k = min(r, a.shape[ax] // 2 - 1)
            c = np.cumsum(np.concatenate([np.take(a, range(-k - 1, 0), ax), a, np.take(a, range(0, k), ax)], ax), ax, dtype='f8')
            n = a.shape[ax]
            a = ((np.take(c, range(2 * k + 1, 2 * k + 1 + n), ax) - np.take(c, range(0, n), ax)) / (2 * k + 1)).astype('f4')
    return a

def surface(path, N=1024):
    """(colour N x N x 3 in linear light, height N x N from -1 to 1), both tiling, bottom row first."""
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[..., :3]
    s = min(w, h); px = px[(h - s) // 2:(h + s) // 2, (w - s) // 2:(w + s) // 2]
    at = (np.arange(N) + 0.5) * s / N
    if s > 2 * N:  # averaged down, so that fine grain does not turn into noise
        f = s // N; m = N * f; px = px[:m, :m].reshape(N, f, N, f, 3).mean((1, 3))
    else:
        i = at.astype(int).clip(0, s - 1); px = px[np.ix_(i, i)]
    c = np.where(px < 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
    lum = c.mean(-1, keepdims=True)
    c = c * (lum.mean() / np.maximum(blur(lum, N // 6), 0.02))  # the sun's side and the shady side alike
    # edges that meet: towards the rim it fades into a copy of itself moved by half
    t = np.minimum(np.arange(N), np.arange(N)[::-1]) / (N * 0.16)
    t = np.clip(t, 0, 1); t = t * t * (3 - 2 * t)
    for ax in (0, 1):
        k = t.reshape((N, 1, 1) if ax == 0 else (1, N, 1))
        c = c * k + np.roll(c, N // 2, ax) * (1 - k)
    lum = c.mean(-1)
    d = (lum - blur(lum[..., None], N // 20)[..., 0]) * 0.6 + (blur(lum[..., None], 3)[..., 0] - blur(lum[..., None], N // 8)[..., 0])
    d = np.clip(d / max(1e-4, np.percentile(np.abs(d), 97)), -1, 1)  # cracks are dark, so dark is deep
    return np.clip(c, 0, 1).astype('f4'), d.astype('f4')

def sample(tex, u, v):
    """Smoothly read, repeating."""
    N = tex.shape[0]
    x, y = (u % 1) * N, (v % 1) * N
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = (x - i).astype('f4'), (y - j).astype('f4')
    if tex.ndim == 3: a, b = a[..., None], b[..., None]
    g = lambda p, q: tex[(j + q) % N, (i + p) % N]
    return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b

def wrapped(tex, P, n, metres):
    """The surface laid on from three sides, each where the rock faces that way."""
    w = np.abs(n) ** 4; w = (w / w.sum(-1, keepdims=True)).astype('f4')
    Q = P / metres
    parts = [sample(tex, Q[..., 1], Q[..., 2]), sample(tex, Q[..., 0], Q[..., 2]), sample(tex, Q[..., 0], Q[..., 1])]
    return sum(p * (w[..., k, None] if tex.ndim == 3 else w[..., k]) for k, p in enumerate(parts))
