#!/usr/bin/env python3
# Kaartlagen 'begroeiing', 'temperatuur' en 'neerslag' voor de wereldbol (laatste 120.000 jaar).
#
# Bron: Beyer, R.M., Krapp, M. & Manica, A. (2020). High-resolution terrestrial climate, bioclimate and
#       vegetation for the last 120,000 years. Scientific Data 7, 236. https://doi.org/10.1038/s41597-020-0552-1
# Data: figshare "Late Quaternary climate, bioclimate and vegetation", https://doi.org/10.6084/m9.figshare.12293345.v4
#       (CC BY 4.0) — metadata: https://api.figshare.com/v2/articles/12293345
# Bestand: LateQuaternary_Environment.nc (1,33 GB, md5 d23abb7ce8671433ea36a2cae814ebab)
#       https://ndownloader.figshare.com/files/22659026
#
# Downloaden:
#   curl -L -A "timeline-client" -o <data-map>/LateQuaternary_Environment.nc https://ndownloader.figshare.com/files/22659026
# Draaien (python met numpy, pillow, netCDF4):
#   python tools/klimaat.py [data-map] [uitvoer-map]
#
# Opbouw van het bestand: 0,5°-raster, lengtegraad −179,75…179,75, breedtegraad −59,75…89,75 (zuid→noord,
# dus zonder Antarctica), 72 tijdstappen in 'years since present' (−120000…0; present = 1950).
# Gebruikte variabelen: biome (BIOME4-klassen), BIO1 (jaargemiddelde temperatuur, °C), BIO12 (jaarneerslag, mm).

import json
import math
import os
import sys

import numpy as np
import netCDF4
from PIL import Image

HIER = os.path.dirname(os.path.abspath(__file__))
DATA = sys.argv[1] if len(sys.argv) > 1 else \
    "/private/tmp/claude-501/-Users-vincent-Timeline/2b9ecdbc-c6e1-4386-b2f8-76349cc6300c/scratchpad/data/klimaat"
UIT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HIER, "..", "content", "wereld")
NC = os.path.join(DATA, "LateQuaternary_Environment.nc")

B, H = 720, 360
BRON = ("Beyer, Krapp & Manica (2020), High-resolution terrestrial climate, bioclimate and vegetation for the "
        "last 120,000 years, Scientific Data 7:236, https://doi.org/10.1038/s41597-020-0552-1 "
        "(data: https://doi.org/10.6084/m9.figshare.12293345, CC BY 4.0)")

# --- begroeiing: BIOME4-klassen -> 9 groepen. Klasse 0 (water) blijft doorzichtig.
GROEPEN = [
    ("#1f7a3d", "Tropisch regenwoud", [1, 2]),
    ("#a8b04a", "Savanne en droog bos", [3, 12]),
    ("#c98f4e", "Droog struikland", [13, 14, 15]),
    ("#e0d27c", "Grasland en steppe", [19, 20]),
    ("#ecd9b0", "Woestijn en kale grond", [21, 27]),
    ("#6cbf5c", "Gematigd bos", [4, 5, 6, 7, 16]),
    ("#2c7068", "Naaldbos en taiga", [8, 9, 10, 11, 17, 18]),
    ("#9aaec0", "Toendra", [22, 23, 24, 25, 26]),
    ("#ffffff", "Landijs", [28]),
]

# --- doorlopende schalen: (waarde, kleur); lineair ertussen, daarbuiten afgekapt.
TEMP = [(-40, "#2a2c8c"), (-25, "#3d6cc2"), (-10, "#7db5e0"), (0, "#e9eef0"),
        (10, "#f5d47c"), (20, "#ee8a45"), (30, "#c22f2a")]
NEERSLAG = [(25, "#ead8ab"), (100, "#d9d08c"), (250, "#aacb7f"), (500, "#5fb68b"),
            (1000, "#2f97a4"), (2000, "#2566a9"), (4000, "#1b2f7a")]   # logaritmisch geïnterpoleerd


def rgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


NIVEAUS = 56   # aantal kleurtrapjes over de hele schaal; houdt de PNG's klein en is op de bol niet te zien


def schaal(waarden, stops, log=False):
    """waarden (2D, NaN = geen gegevens) -> RGB-array via stuksgewijs lineaire kleurschaal."""
    xs = np.array([math.log(s[0]) if log else s[0] for s in stops], dtype=float)
    w = np.nan_to_num(waarden, nan=stops[0][0]).astype(float)
    if log:
        w = np.log(np.maximum(w, stops[0][0]))
    stap = (xs[-1] - xs[0]) / NIVEAUS
    w = xs[0] + np.round((np.clip(w, xs[0], xs[-1]) - xs[0]) / stap) * stap
    kl = np.array([rgb(s[1]) for s in stops], dtype=float)
    return np.stack([np.interp(w, xs, kl[:, k]) for k in range(3)], axis=-1).round().astype(np.uint8)


def bewaar(rgb_arr, geldig, pad):
    """Zet het raster (rij 0 = noordelijkste rij met gegevens) in een 720x360 RGBA-beeld."""
    beeld = np.zeros((H, B, 4), dtype=np.uint8)
    n = rgb_arr.shape[0]
    beeld[RIJ0:RIJ0 + n, :, :3] = np.where(geldig[..., None], rgb_arr, 0)
    beeld[RIJ0:RIJ0 + n, :, 3] = np.where(geldig, 255, 0)
    Image.fromarray(beeld, "RGBA").save(pad, optimize=True)


def fmt(v, eenheid):
    return (f"{v}".replace("-", "−")) + " " + eenheid


d = netCDF4.Dataset(NC)
lon = np.asarray(d.variables["longitude"][:], dtype=float)
lat = np.asarray(d.variables["latitude"][:], dtype=float)
tijd = np.asarray(d.variables["time"][:], dtype=int)          # jaren t.o.v. 1950 (negatief = verleden)

# Oriëntatie: lengtegraad moet −179,75 → 179,75 lopen; breedtegraad draaien we naar noord → zuid.
assert len(lon) == B and abs(lon[0] + 179.75) < 1e-3 and abs(lon[-1] - 179.75) < 1e-3, "onverwachte lengtegraad-as"
assert abs(abs(lat[1] - lat[0]) - 0.5) < 1e-3, "onverwachte resolutie"
OMKEREN = lat[0] < lat[-1]
RIJ0 = int(round((89.75 - lat.max()) / 0.5))                  # rij van de noordelijkste gegevensrij
assert 0 <= RIJ0 and RIJ0 + len(lat) <= H

LAGEN = {
    "begroeiing": dict(
        titel="Begroeiing",
        toelichting="Het natuurlijke vegetatietype dat bij het klimaat van dat moment past, zonder menselijk "
                    "landgebruik. Een modelreconstructie (klimaatmodel plus vegetatiemodel BIOME4) per 1000 tot "
                    "2000 jaar, geen waarneming; Antarctica ontbreekt in de dataset.",
        legenda=[{"kleur": k, "label": l} for k, l, _ in GROEPEN]),
    "temperatuur": dict(
        titel="Temperatuur",
        toelichting="Jaargemiddelde temperatuur boven land, met dezelfde kleurschaal voor alle tijdstappen. "
                    "Een modelreconstructie per 1000 tot 2000 jaar, geen meting; Antarctica ontbreekt in de dataset.",
        legenda=[{"kleur": k, "label": fmt(v, "°C")} for v, k in TEMP]),
    "neerslag": dict(
        titel="Neerslag",
        toelichting="Jaarlijkse neerslag boven land, met dezelfde (logaritmische) kleurschaal voor alle "
                    "tijdstappen. Een modelreconstructie per 1000 tot 2000 jaar, geen meting; Antarctica "
                    "ontbreekt in de dataset.",
        legenda=[{"kleur": k, "label": fmt(v, "mm per jaar")} for v, k in NEERSLAG]),
}

tabel = np.zeros((29, 3), dtype=np.uint8)
bekend = np.zeros(29, dtype=bool)
for kleur, _, klassen in GROEPEN:
    for c in klassen:
        tabel[c] = rgb(kleur)
        bekend[c] = True

stappen = {k: [] for k in LAGEN}
for k in LAGEN:
    os.makedirs(os.path.join(UIT, k), exist_ok=True)

for i, t in enumerate(tijd):
    jaar = 1950 + int(t)
    naam = f"{jaar}.png"

    def lees(var):
        a = np.ma.filled(d.variables[var][i].astype(float), np.nan)
        return a[::-1] if OMKEREN else a

    bio = lees("biome")
    klasse = np.nan_to_num(bio, nan=0).astype(int)
    bewaar(tabel[klasse], ~np.isnan(bio) & bekend[klasse], os.path.join(UIT, "begroeiing", naam))

    temp = lees("BIO1")
    bewaar(schaal(temp, TEMP), ~np.isnan(temp), os.path.join(UIT, "temperatuur", naam))

    neer = lees("BIO12")
    bewaar(schaal(neer, NEERSLAG, log=True), ~np.isnan(neer), os.path.join(UIT, "neerslag", naam))

    for k in LAGEN:
        stappen[k].append({"jaar": jaar, "bestand": naam})

for k, info in LAGEN.items():
    index = {"id": k, "titel": info["titel"], "toelichting": info["toelichting"], "bron": BRON,
             "legenda": info["legenda"], "stappen": sorted(stappen[k], key=lambda s: s["jaar"])}
    with open(os.path.join(UIT, k, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=2)
    grootte = sum(os.path.getsize(os.path.join(UIT, k, s["bestand"])) for s in index["stappen"])
    print(f"{k}: {len(index['stappen'])} stappen, {grootte / 1e6:.2f} MB")
