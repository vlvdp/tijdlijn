"""Hoogte- en dieptekaart voor de wereldbol.

Bron: ETOPO5 (NOAA NGDC, 5 boogminuten), little-endian int16, 2160 x 4320, rij 0 = 90N, kolom 0 = 0E oostwaarts.
  https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DOS

Uitvoer: content/wereld/relief.png, 1440 x 720 RGBA, equirectangulair (kolom 0 = -180, rij 0 = 90N).
  R,G = hoogte in meters + 11000 (R = hoge byte, G = lage byte)
  B   = 255 in het bekken van de Middellandse Zee (voor de opdroging 5,97-5,33 miljoen jaar geleden), anders 0
  A   = 255

Gebruik: python tools/relief.py <pad naar ETOPO5.DOS>
"""
import sys, collections
import numpy as np
from PIL import Image

src = sys.argv[1]
a = np.fromfile(src, dtype='<i2').reshape(2160, 4320).astype(np.float32)
a = a.reshape(720, 3, 1440, 3).mean(axis=(1, 3))          # naar 0,25 graad
a = np.roll(a, 720, axis=1)                                # Greenwich naar het midden
H, W = a.shape
lat = 90 - (np.arange(H) + 0.5) * 0.25
lon = -180 + (np.arange(W) + 0.5) * 0.25

# bekken van de Middellandse Zee: vloedvulling vanaf een punt in de Ionische Zee, afgesloten bij Gibraltar en de Dardanellen
mask = np.zeros((H, W), np.uint8)
r0, c0 = int((90 - 35.0) / 0.25), int((18.0 + 180) / 0.25)
q = collections.deque([(r0, c0)]); mask[r0, c0] = 255
while q:
    r, c = q.popleft()
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        rr, cc = r + dr, c + dc
        if not (0 <= rr < H and 0 <= cc < W) or mask[rr, cc] or a[rr, cc] >= 0: continue
        if lon[cc] < -5.4 or (lon[cc] > 26.0 and lat[rr] > 40.0) or lat[rr] > 46.5 or lat[rr] < 30.0 or lon[cc] > 37: continue
        mask[rr, cc] = 255; q.append((rr, cc))

v = np.clip(np.round(a) + 11000, 0, 65535).astype(np.uint16)
img = np.dstack([(v >> 8).astype(np.uint8), (v & 255).astype(np.uint8), mask, np.full((H, W), 255, np.uint8)])
Image.fromarray(img, 'RGBA').save('content/wereld/relief.png', optimize=True)
print('klaar', a.min(), a.max(), 'cellen Middellandse Zee:', int((mask > 0).sum()))
# controleplaatje: land/zee
Image.fromarray(np.where(a >= 0, 200, 40).astype(np.uint8)).save(sys.argv[2] if len(sys.argv) > 2 else '/dev/null', 'PNG')
