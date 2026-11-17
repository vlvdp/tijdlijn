#!/usr/bin/env python3
"""HYDE 3.2.1 -> kaartlagen `landgebruik` en `bevolking` voor de wereldbol, plus content/landbouwgrond.md.

Bron
----
Klein Goldewijk, K., Beusen, A., Doelman, J. & Stehfest, E. (2017). Anthropogenic land-use estimates for the
Holocene; HYDE 3.2. Earth System Science Data 9, 927-953. Dataset HYDE 3.2.1 (baseline), DANS Data Station
Archaeology, https://doi.org/10.17026/dans-25g-gez3  (licentie: CC0 volgens DANS, CC BY 3.0 volgens de readme).

Downloads (curl -L -A "timeline-client" -o <naam> <url>), zet ze in DATA/raw/:
  baseline.zip (5,3 GB)  https://archaeology.datastations.nl/api/access/datafile/5490328   (HYDE3_2_1-baseline.zip)
  general.zip  (24 MB)   https://archaeology.datastations.nl/api/access/datafile/5490327   (HYDE3_2_1-general_supplementary.zip)
  readme                 https://archaeology.datastations.nl/api/access/datafile/5396388
Bestandenlijst: https://archaeology.datastations.nl/api/datasets/:persistentId/?persistentId=doi:10.17026/DANS-25G-GEZ3
(De nieuwere HYDE 3.3 staat op geo.public.data.uu.nl, maar die server zit achter een bot-controle.)

Gebruik:  <venv>/bin/python -I tools/hyde.py [DATA-map]

De ASCII-grids (4320x2160, 5 boogminuten, km2 per cel c.q. inwoners per cel) worden in blokken van 6x6
opgeteld naar 720x360. Aandeel = som(areaal) / som(landoppervlak); dichtheid = som(inwoners) / som(landoppervlak).
Dat is hetzelfde als oppervlakte-gewogen middelen.
"""
import io
import json
import os
import re
import struct
import subprocess
import sys
import zipfile
import zlib

import numpy as np
from PIL import Image

HIER = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HIER)
DATA = sys.argv[1] if len(sys.argv) > 1 else (
    "/private/tmp/claude-501/-Users-vincent-Timeline/2b9ecdbc-c6e1-4386-b2f8-76349cc6300c/scratchpad/data/hyde")
RAW = os.path.join(DATA, "raw")
CACHE = os.path.join(DATA, "cache")          # 720x360 tussenresultaten (.npz)
UIT = os.path.join(PROJECT, "content", "wereld")
MD = os.path.join(PROJECT, "content", "landbouwgrond.md")

BRON = ("Klein Goldewijk, Beusen, Doelman & Stehfest (2017), Anthropogenic land-use estimates for the Holocene; "
        "HYDE 3.2 (versie 3.2.1, baseline), Earth System Science Data 9, 927-953; "
        "data: DANS, https://doi.org/10.17026/dans-25g-gez3")

JAREN = ([-10000, -8000, -6000, -5000, -4000, -3000, -2000, -1000]
         + list(range(0, 1701, 100)) + [1750, 1800, 1850, 1900]
         + list(range(1910, 2011, 10)) + [2017])

W, H, F = 720, 360, 6
MIN_AANDEEL = 0.02     # minder landbouwgrond: doorzichtig
MIN_DICHTHEID = 0.1    # inw/km2; daaronder doorzichtig

# kleurstops: (waarde, hex)
AKKER = [(0.02, "#f6e58d"), (0.15, "#f7c948"), (0.40, "#f29a2e"), (0.70, "#e06a1b"), (1.00, "#b8440e")]
WEIDE = [(0.02, "#d4e8a4"), (0.15, "#b2cf72"), (0.40, "#8fae4a"), (0.70, "#74892f"), (1.00, "#5a6620")]
# bevolking: stops op log10(inw/km2)
BEVOLKING = [(-1, "#33235c"), (0, "#6b2a80"), (1, "#b23a6f"), (2, "#ee6f3a"), (3, "#fdd245"), (4, "#fffbe6")]


def hexrgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def kleur(waarden, stops):
    """Lineaire interpolatie tussen kleurstops -> uint8 (..., 3)."""
    x = np.array([s[0] for s in stops], dtype=float)
    c = np.array([hexrgb(s[1]) for s in stops], dtype=float)
    v = np.clip(waarden, x[0], x[-1])
    return np.stack([np.interp(v, x, c[:, k]) for k in range(3)], axis=-1).round().astype(np.uint8)


def lees_asc(data):
    """ESRI ASCII-grid (bytes) -> float32 (2160, 4320); NODATA -> 0. Rij 0 = noord, kolom 0 = -180."""
    kop, pos = {}, 0
    for _ in range(6):
        eind = data.index(b"\n", pos)
        k, v = data[pos:eind].split()
        kop[k.decode().lower()] = float(v)
        pos = eind + 1
    assert int(kop["ncols"]) == 4320 and int(kop["nrows"]) == 2160, kop
    assert abs(kop["xllcorner"] + 180) < 1e-6 and abs(kop["yllcorner"] + 90) < 1e-6, kop
    a = np.array(data[pos:].split(), dtype=np.float32).reshape(2160, 4320)
    a[a == np.float32(kop["nodata_value"])] = 0
    return a


def lees_lid(zf, naam):
    """Lees een lid uit de zip. HYDE gebruikt Deflate64 (methode 9); dat kan Python's zipfile niet, en
    /usr/bin/unzip struikelt over de zip van 5 GB. Daarom: de ruwe gecomprimeerde stroom overzetten naar een
    klein zipje met een enkel lid en dat door `unzip -p` laten uitpakken (Info-ZIP kent Deflate64)."""
    info = zf.getinfo(naam)
    if info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
        return zf.read(naam)
    assert info.compress_type == 9, info.compress_type
    with open(zf.filename, "rb") as f:
        f.seek(info.header_offset)
        kop = f.read(30)
        assert kop[:4] == b"PK\x03\x04"
        nlen, xlen = struct.unpack("<HH", kop[26:30])
        f.seek(info.header_offset + 30 + nlen + xlen)
        ruw = f.read(info.compress_size)
    assert len(ruw) == info.compress_size
    n = b"lid.asc"
    vast = struct.pack("<HHHHHIII", 20, 0, 9, 0, 0x21, info.CRC, info.compress_size, info.file_size)
    lokaal = b"PK\x03\x04" + vast + struct.pack("<HH", len(n), 0) + n
    centraal = (b"PK\x01\x02" + struct.pack("<H", 20) + vast
                + struct.pack("<HHHHHII", len(n), 0, 0, 0, 0, 0, 0) + n)
    eind = b"PK\x05\x06" + struct.pack("<HHHHIIH", 0, 0, 1, 1, len(centraal), len(lokaal) + len(ruw), 0)
    tijdelijk = os.path.join(CACHE, "lid.zip")
    with open(tijdelijk, "wb") as f:
        f.write(lokaal + ruw + centraal + eind)
    try:
        uit = subprocess.run(["/usr/bin/unzip", "-p", tijdelijk, "lid.asc"], check=True, capture_output=True).stdout
    finally:
        os.remove(tijdelijk)
    assert len(uit) == info.file_size and (zlib.crc32(uit) & 0xFFFFFFFF) == info.CRC, naam
    return uit


def blok(a):
    """6x6 optellen: (2160, 4320) -> (360, 720)."""
    return a.reshape(H, F, W, F).sum(axis=(1, 3), dtype=np.float64)


def vind(zf, patroon):
    r = re.compile(patroon, re.I)
    namen = [n for n in zf.namelist() if r.search(n)]
    assert len(namen) == 1, (patroon, namen)
    return namen[0]


def label(jaar):
    return f"{-jaar}BC" if jaar < 0 else f"{jaar}AD"


def landoppervlak():
    pad = os.path.join(CACHE, "land.npy")
    if os.path.exists(pad):
        return np.load(pad)
    with zipfile.ZipFile(os.path.join(RAW, "general.zip")) as z:
        land = blok(lees_asc(lees_lid(z, vind(z, r"(^|/)maxln_cr\.asc$"))))
    np.save(pad, land)
    return land


def stap(basis, jaar):
    """Sommen per 0,5-gradencel: akkers (km2), graasland (km2), inwoners."""
    pad = os.path.join(CACHE, f"{jaar}.npz")
    if os.path.exists(pad):
        d = np.load(pad)
        return d["akker"], d["weide"], d["inw"]
    lab = label(jaar)
    akker = blok(lees_asc(lees_lid(basis, vind(basis, rf"/{lab}_lu/cropland{lab}\.asc$"))))
    weide = blok(lees_asc(lees_lid(basis, vind(basis, rf"/{lab}_lu/grazing{lab}\.asc$"))))
    inw = blok(lees_asc(lees_lid(basis, vind(basis, rf"/{lab}_pop/popc_{lab}\.asc$"))))
    np.savez_compressed(pad, akker=akker, weide=weide, inw=inw)
    return akker, weide, inw


def schrijf_png(pad, rgb, alpha):
    rgba = np.dstack([rgb, np.where(alpha, 255, 0).astype(np.uint8)])
    rgba[~alpha] = 0
    Image.fromarray(rgba, "RGBA").save(pad, optimize=True)


def wanneer(jaar):
    if jaar < 0:
        return f"{-jaar:,}".replace(",", ".") + " v.Chr." if -jaar >= 10000 else f"{-jaar} v.Chr."
    return str(max(jaar, 1))   # het jaar 0 bestaat niet in de kalender


def main():
    os.makedirs(CACHE, exist_ok=True)
    for laag in ("landgebruik", "bevolking"):
        os.makedirs(os.path.join(UIT, laag), exist_ok=True)
    land = landoppervlak()
    island = land > 0
    veilig = np.where(island, land, 1.0)
    totalen = []
    basis = zipfile.ZipFile(os.path.join(RAW, "baseline.zip"))
    for jaar in JAREN:
        akker, weide, inw = stap(basis, jaar)
        totalen.append((jaar, akker.sum() / 1e4, weide.sum() / 1e4, inw.sum() / 1e6))
        fa = np.minimum(akker / veilig, 1.0)
        fw = np.minimum(weide / veilig, 1.0)
        akkerwint = fa >= fw
        rgb = np.where(akkerwint[..., None], kleur(fa, AKKER), kleur(fw, WEIDE))
        schrijf_png(os.path.join(UIT, "landgebruik", f"{jaar}.png"), rgb, island & (fa + fw >= MIN_AANDEEL))
        dichtheid = inw / veilig
        zichtbaar = island & (dichtheid >= MIN_DICHTHEID)
        rgb = kleur(np.log10(np.maximum(dichtheid, 1e-6)), BEVOLKING)
        schrijf_png(os.path.join(UIT, "bevolking", f"{jaar}.png"), rgb, zichtbaar)
        print(f"{jaar:7d}  akkers {totalen[-1][1]:7.1f} Mha  graasland {totalen[-1][2]:7.1f} Mha  "
              f"bevolking {totalen[-1][3]:8.1f} mln", flush=True)

    stappen = [{"jaar": j, "bestand": f"{j}.png"} for j in JAREN]
    pct = lambda v: f"{round(v * 100)}%"
    index = {
        "landgebruik": {
            "id": "landgebruik",
            "titel": "Akkers en weiden",
            "toelichting": ("Aandeel van het land dat als akker (geel tot oranje) of als graasland (lichtgroen tot olijf) "
                            "in gebruik is; per cel wint het grootste aandeel. Een modelreconstructie (HYDE 3.2): "
                            "vóór 1960 teruggerekend uit bevolkingsschattingen, hoe verder terug hoe onzekerder."),
            "bron": BRON,
            "legenda": ([{"kleur": c, "label": f"Akkers {pct(v)}"} for v, c in AKKER[1:4]]
                        + [{"kleur": c, "label": f"Graasland {pct(v)}"} for v, c in WEIDE[1:4]]),
            "stappen": stappen,
        },
        "bevolking": {
            "id": "bevolking",
            "titel": "Bevolkingsdichtheid",
            "toelichting": ("Inwoners per vierkante kilometer land, op een logaritmische schaal van donker naar licht. "
                            "Een modelreconstructie (HYDE 3.2): historische schattingen per land, over de kaart verdeeld."),
            "bron": BRON,
            "legenda": [{"kleur": c, "label": (f"{10.0 ** v:g}".replace(".", ",") + (" inw/km²" if v < 4 else "+ inw/km²"))}
                        for v, c in BEVOLKING],
            "stappen": stappen,
        },
    }
    for laag, inhoud in index.items():
        with open(os.path.join(UIT, laag, "index.json"), "w", encoding="utf-8") as f:
            json.dump(inhoud, f, ensure_ascii=False, indent=1)
            f.write("\n")

    with open(MD, "w", encoding="utf-8") as f:
        f.write("---\ntitel: Akkers en weiden\neenheid: miljoen hectare\n"
                "bron: HYDE 3.2.1 (Klein Goldewijk e.a. 2017), https://doi.org/10.17026/dans-25g-gez3\n---\n\n"
                "Wereldwijd oppervlak aan akkers en graasland samen, opgeteld uit de kaarten van de HYDE-reconstructie "
                "(basisschatting). Alles vóór 1960 is teruggerekend uit bevolkingsschattingen en dus onzeker.\n\n"
                "| wanneer | waarde |\n|---|---|\n")
        for jaar, a, w, _ in totalen:
            f.write(f"| {wanneer(jaar)} | {round(a + w)} |\n")


if __name__ == "__main__":
    main()
