"""Makes every surface texture from noise. Original work, no photos. Run: python tools/textures.py"""
import numpy as np
from PIL import Image
from pathlib import Path

N = 1024
OUT = Path(__file__).resolve().parent.parent / 'engine/assets/tex'
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')


def noise(power=2.0, sx=1.0, sy=1.0, low=1.0, high=N):
    """Tileable noise from 0 to 1. sx and sy stretch it, power sets how smooth it is."""
    r = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2)
    amp = np.where((r >= low) & (r <= high), 1 / np.maximum(r, 1e-6) ** (power / 2 + .5), 0)
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    n = (n - n.mean()) / n.std()
    return np.clip(n / 6 + .5, 0, 1)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ramp(x, stops):
    p = [s[0] for s in stops]
    return np.stack([np.interp(x, p, [s[1][k] for s in stops]) for k in range(3)], -1)


def normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return (n / np.linalg.norm(n, axis=-1, keepdims=True)) * .5 + .5


def save(name, a, quality=80):
    a = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, -1)
    Image.fromarray(a).save(OUT / f'{name}.webp', quality=quality, method=6)


# honed travertine: soft bands, veins and small filled pits along the bands
wave = noise(3.4, 1, 1, 1, 8) - .5
band = noise(1.7, 5, .55, 1, 260)
band = np.stack([np.roll(band[:, i], int(wave[N // 2, i] * 80)) for i in range(N)], 1)
fine = noise(1.1, 2.4, .8, 6, 500)
cloud = noise(3, 1.6, 1, 1, 30)
v = np.clip(.62 * band + .2 * fine + .3 * cloud - .06, 0, 1)
alb = ramp(v, [(.2, (.50, .43, .345)), (.38, (.63, .565, .475)), (.52, (.735, .68, .6)), (.66, (.80, .755, .685)), (.85, (.865, .835, .78))])
pit = step(.70, .74, noise(1.0, 2.6, 1, 22, 420)) * step(.44, .6, band)
hair = step(.018, 0, np.abs(noise(2.6, 3.2, 1, 2, 120) - .5)) * step(.5, .62, cloud) * .5
alb = alb * (1 - .3 * pit[..., None]) * (1 - .16 * hair[..., None])
save('travertine', alb)
save('travertine_n', normal(-pit * .9 + fine * .12, 2.2))
save('travertine_r', .34 + .34 * pit + .22 * (noise(2, 1, 1, 2, 300) - .5) + .12 * hair)

# trowelled plaster, also used for ceramic and concrete with other tints
big, mid, tiny = noise(3, 1, 1, 1, 24), noise(2.1, 1, 1, 6, 200), noise(.7, 1, 1, 80, 512)
save('plaster', np.clip(.9 + .16 * (big - .5) + .10 * (mid - .5) + .05 * (tiny - .5), 0, 1))
save('plaster_n', normal(mid * .55 + tiny * .07, 4.5))
save('plaster_r', .78 + .3 * (mid - .5) + .2 * (big - .5))

# brushed aluminium: long fine lines, faint smudges
lines = noise(.35, .012, 1, 5, 512)
smudge = noise(2.8, 1, 1, 1, 40)
save('brushed_n', normal(lines, 1.1))
save('brushed_r', .31 + .34 * (lines - .5) + .34 * (smudge - .5))

# paper
fib = noise(1.0, 1, 1, 30, 500)
save('paper', np.clip(.93 + .09 * (fib - .5) + .06 * (big - .5), 0, 1))
save('paper_n', normal(fib, 1.4))

# leather: small rounded cells with creases between them
from scipy.spatial import cKDTree
M = 512
pts = (np.stack(np.meshgrid(np.arange(34), np.arange(34), indexing='ij'), -1).reshape(-1, 2) + rng.uniform(.08, .92, (34 * 34, 2))) / 34
yy, xx = np.meshgrid(np.arange(M) / M, np.arange(M) / M, indexing='ij')
d, _ = cKDTree(pts, boxsize=1).query(np.stack([yy, xx], -1).reshape(-1, 2), k=2)
crease = step(0, .011, (d[:, 1] - d[:, 0]).reshape(M, M))
grain = noise(1.2, 1, 1, 4, 300)[::2, ::2]
save('leather_n', normal(crease * .8 + grain * .5, 2.4))
save('leather_r', .72 - .22 * crease + .2 * (grain - .5))
