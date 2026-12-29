#!/usr/bin/env python3
# Cuts the recordings in public/sounds out of the originals listed in docs/references.md. Needs ffmpeg; plain Python.
#   python3 scripts/make-sounds.py <folder with the originals> public/sounds
# Loops are folded over themselves so they repeat without a seam, with PAD seconds of the loop repeated at each end:
# mp3 adds silence to the ends of a file, so the game loops from PAD to the end less PAD (see src/audio.js).
import array, math, random, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from glob import glob
SRC, OUT, SR, PAD = sys.argv[1], sys.argv[2], 44100, 0.25

def read(path, start=0, length=None, ch=1, af='anull'):
    cut = ['-ss', str(start)] + (['-t', str(length)] if length else [])
    raw = subprocess.run(['ffmpeg', '-v', 'error', *cut, '-i', f'{SRC}/{path}', '-af', af, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return array.array('f', raw)

def level(d, rms=None, peak=0.89):
    # to a set loudness, but never past the peak
    k = peak / max(1e-6, max(max(d), -min(d)))
    if rms: k = min(k, rms / max(1e-6, math.sqrt(sum(x * x for x in d[::7]) / len(d[::7]))))
    return array.array('f', (x * k for x in d))

def loop(d, ch, fade):
    n, f = len(d) // ch, int(fade * SR)
    m = n - f  # the last `fade` seconds are laid over the first, equal power
    out = array.array('f', d[:m * ch])
    for i in range(f):
        a, b = math.sin(i / f * math.pi / 2), math.cos(i / f * math.pi / 2)
        for c in range(ch): out[i * ch + c] = d[i * ch + c] * a + d[(m + i) * ch + c] * b
    p = int(PAD * SR) * ch
    return out[-p:] + out + out[:p]

def shot(d, ch, rise, fall):
    n, a, b = len(d) // ch, int(rise * SR), int(fall * SR)
    for i in range(n):
        k = min(1, i / a if a else 1, (n - i) / b)
        if k < 1:
            for c in range(ch): d[i * ch + c] *= k * k
    return d

def write(name, d, ch, rate):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-map_metadata', '-1', '-b:a', rate, f'{OUT}/{name}.mp3'], input=d.tobytes(), check=True)
    return name

steps = sorted(glob(f'{SRC}/steps/*/*.flac'))
def crunch(files, secs, every, seed, lo, hi):
    # one long tread of a board through snow: dozens of real footsteps laid over each other, each at its own speed
    rnd, n = random.Random(seed), int(secs * SR)
    grains, out = [read(f[len(SRC) + 1:], af=f'highpass=f={lo},lowpass=f={hi}') for f in files], array.array('f', bytes(4 * n))
    grains = [level(g, 0.1) for g in grains]
    for _ in range(int(secs / every)):
        g, at, rate, vol = rnd.choice(grains), rnd.randrange(n), 0.7 + rnd.random() * 0.7, 0.4 + rnd.random() * 0.6
        m = int(len(g) / rate) - 1
        for i in range(m): out[(at + i) % n] += g[int(i * rate)] * vol * math.sin(math.pi * i / m)  # wraps, so it loops
    p = int(PAD * SR)
    return out[-p:] + out + out[:p]

ROLL = [(10, 27), (74, 12), (115, 13), (145, 26)]  # the four best rolls of a long afternoon in Yellowstone
jobs = [
    lambda: write('wind', level(loop(read('arwen/a.flac', 104, 34, 2, 'highpass=f=45'), 2, 5), 0.13), 2, '112k'),
    lambda: write('gale', level(loop(read('arwen/a.flac', 49, 39, 2, 'highpass=f=35'), 2, 5), 0.13), 2, '128k'),
    lambda: write('thunder_near', level(shot(read('thunderC/a.ogg', 20.95, 23, 2, 'afftdn=nr=10:nf=-38'), 2, 0.01, 7)), 2, '112k'),
    lambda: write('thunder_mid', level(shot(read('thunderB/a.mp3', 2.6, 33), 1, 0.15, 9)), 1, '80k'),
    *[lambda i=i, a=a, n=n: write(f'thunder_far{i + 1}', level(shot(read('thunderA/a.mp3', a, n, 1, 'lowpass=f=1800'), 1, 1.2, 4), 0.2), 1, '64k') for i, (a, n) in enumerate(ROLL)],
    lambda: write('slide', level(shot(read('aval/a.mp3', 0.5, 5.6), 1, 0.4, 2.2)), 1, '64k'),
    lambda: write('fire', level(loop(read('fire/a.wav', 0, 20, 1, 'highpass=f=60'), 1, 2), 0.09), 1, '80k'),
    lambda: write('crowd', level(loop(read('crowd/a.ogg', 1, 20), 1, 3), 0.12), 1, '64k'),
    lambda: write('creak', level(shot(read('creak/a.ogg'), 1, 0.05, 0.5)), 1, '64k'),
    lambda: write('carve', level(crunch(steps[:24], 7, 0.012, 3, 180, 9000), 0.14), 1, '96k'),
    *[lambda i=i: write(f'step{i + 1}', level(shot(read(steps[i * 7][len(SRC) + 1:]), 1, 0.005, 0.1)), 1, '80k') for i in range(6)],
]
with ThreadPoolExecutor(4) as pool:
    for i, name in enumerate(pool.map(lambda j: j(), jobs)): print(f'[{i + 1}/{len(jobs)}] {name}', flush=True)
