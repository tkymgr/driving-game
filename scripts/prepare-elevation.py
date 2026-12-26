"""Resample GSI DEM10B PNG tiles on the same west/north grid as the street map."""
import io
import math
from pathlib import Path
import sys
import subprocess

import numpy as np
from PIL import Image

CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)
ZOOM = 14
SIZE = 256 * 2**ZOOM
SOURCE = 'https://cyberjapandata.gsi.go.jp/xyz/dem_png'
LAT, LON = 35.60775, 139.4326
# Include enough margin for smoothing along the map edges.
metres = np.arange(-5080, 5081, 10)
lon = LON - metres / (111320 * math.cos(math.radians(LAT)))
lat = LAT + metres / 111132
px = (lon + 180) / 360 * SIZE - .5
py = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * SIZE / 2 - .5


def tile(x, y):
    path = CACHE / f'{ZOOM}-{x}-{y}.png'
    if not path.exists():
        data = subprocess.check_output(['curl', '-fsSL', '--retry', '3', '--max-time', '30',
                                        f'{SOURCE}/{ZOOM}/{x}/{y}.png'])
        Image.open(io.BytesIO(data)).verify()
        path.write_bytes(data)
    rgb = np.asarray(Image.open(path).convert('RGB'), dtype=np.int32)
    cm = rgb @ [65536, 256, 1]
    if np.any(cm == 2**23):
        raise ValueError(f'Missing samples in {path}')
    return np.where(cm > 2**23, cm - 2**24, cm) / 100


def span(p):
    return range(int(p.min())//256, (int(p.max())+1)//256+1)


xs, ys = span(px), span(py)
grid = np.block([[tile(x,y) for x in xs] for y in ys])
px -= xs.start * 256
py -= ys.start * 256
# Bilinear sampling, then soften abrupt slope changes for the raycast suspension.
rows = np.array([np.interp(px, np.arange(len(row)), row) for row in grid])
raw = np.array([np.interp(py, np.arange(len(col)), col) for col in rows.T]).T
kernel = np.exp(-.5*(np.arange(-8,9)/2.2)**2)
kernel /= kernel.sum()
height = raw
for axis in (0,1):
    height = np.apply_along_axis(lambda a: np.convolve(a,kernel,'valid'),axis,height)
if height.shape != (1001,1001) or not (0 < height.min() < height.max() < 655):
    raise ValueError('Unexpected DEM extent or range')
out = Path(__file__).resolve().parents[1]/'public/maps/elevation.bin'
np.rint(height*100).astype('<u2').tofile(out)
print(len(xs)*len(ys), 'tiles; raw centre', raw[508,508], 'smoothed centre', height[500,500],
      'min/max', height.min(),height.max(), 'max slope', np.hypot(*np.gradient(height,10)).max())
