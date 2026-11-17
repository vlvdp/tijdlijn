#!/usr/bin/env python3
# Kaartlaag "wegen" voor de wereldbol: Romeinse wegen en hoofdwegen van nu.
#
# Bronnen
#   Romeins: de Soto, P., Pažout, A., Brughmans, T. e.a. (2025). A High-Resolution Dataset of Roads
#            of the Roman Empire: Itiner-e static version 2024. Zenodo, doi:10.5281/zenodo.17122148
#            https://zenodo.org/api/records/17122148/files/itinere_roads.geojson/content
#            (GeoJSON in EPSG:3395, World Mercator op de WGS84-ellipsoïde, meters)
#   Nu:      Natural Earth 1:10m roads, versie 5.0.0 (publiek domein)
#            https://naciscdn.org/naturalearth/10m/cultural/ne_10m_roads.zip
#
# Gebruik:
#   python -I wegen.py [data-map] [uitvoermap]
#   data-map bevat  itinere/itinere_roads.geojson  en  ne/ne_10m_roads.{shp,dbf,shx}
#
# Uitvoer: romeins.json, nu.json (array van lijnen, elke lijn [lon, lat, lon, lat, ...] in graden
# WGS84, 2 decimalen) en index.json.

import json
import math
import os
import sys

import shapefile  # pyshp

DATA = sys.argv[1] if len(sys.argv) > 1 else (
    "/private/tmp/claude-501/-Users-vincent-Timeline/2b9ecdbc-c6e1-4386-b2f8-76349cc6300c/scratchpad/data/wegen")
UIT = sys.argv[2] if len(sys.argv) > 2 else "/Users/vincent/Timeline/content/wereld/wegen"

MIN_STAP = 0.05    # graden: punten dichter bij het vorige punt vervallen
MIN_LIJN = 0.10    # graden: kortere lijnen vervallen (na aaneenrijgen)
NE_MAX_SCALERANK = 4   # Natural Earth: alleen wegen van de hoogste rang (scalerank 3 en 4)

# --- EPSG:3395 (ellipsoïdische Mercator) -> WGS84 graden -------------------------------------
_A = 6378137.0
_F = 1 / 298.257223563
_E2 = _F * (2 - _F)
_E4, _E6, _E8 = _E2 ** 2, _E2 ** 3, _E2 ** 4
_C2 = _E2 / 2 + 5 * _E4 / 24 + _E6 / 12 + 13 * _E8 / 360
_C4 = 7 * _E4 / 48 + 29 * _E6 / 240 + 811 * _E8 / 11520
_C6 = 7 * _E6 / 120 + 81 * _E8 / 1120
_C8 = 4279 * _E8 / 161280


def mercator_naar_graden(x, y):
    chi = math.pi / 2 - 2 * math.atan(math.exp(-y / _A))
    phi = (chi + _C2 * math.sin(2 * chi) + _C4 * math.sin(4 * chi)
           + _C6 * math.sin(6 * chi) + _C8 * math.sin(8 * chi))
    return math.degrees(x / _A), math.degrees(phi)


# --- vereenvoudigen ---------------------------------------------------------------------------
def afstand(a, b):
    # graden, lengtegraad gecorrigeerd voor de breedte
    dx = (a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot(dx, a[1] - b[1])


def lengte(p):
    return sum(afstand(p[i], p[i + 1]) for i in range(len(p) - 1))


def dun_uit(p):
    """Laat punten weg die dichter dan MIN_STAP bij het vorige behouden punt liggen;
    begin- en eindpunt blijven, zodat lijnen op elkaar blijven aansluiten."""
    if len(p) < 3:
        return p
    uit = [p[0]]
    for q in p[1:-1]:
        if afstand(uit[-1], q) >= MIN_STAP:
            uit.append(q)
    if len(uit) > 1 and afstand(uit[-1], p[-1]) < MIN_STAP / 2:
        uit.pop()   # voorlaatste punt ligt vrijwel op het eindpunt
    uit.append(p[-1])
    return uit


def splits_datumgrens(p):
    delen, huidig = [], [p[0]]
    for q in p[1:]:
        if abs(q[0] - huidig[-1][0]) > 180:
            delen.append(huidig)
            huidig = []
        huidig.append(q)
    delen.append(huidig)
    return [d for d in delen if len(d) > 1]


def rijg_aaneen(lijnen):
    """Plak lijnen aan elkaar op knopen waar precies twee lijnuiteinden samenkomen.
    Scheelt bestandsgrootte en voorkomt gaten door het weglaten van korte segmenten."""
    lijnen = [list(l) for l in lijnen]
    knoop = {}
    for i, l in enumerate(lijnen):
        for eind in (l[0], l[-1]):
            knoop.setdefault(eind, []).append(i)
    levend = [True] * len(lijnen)
    for k in list(knoop):
        ids = knoop[k]
        if len(ids) != 2 or ids[0] == ids[1]:
            continue
        a, b = ids
        if not (levend[a] and levend[b]):
            continue
        la, lb = lijnen[a], lijnen[b]
        if la[-1] != k:
            la.reverse()
        if lb[0] != k:
            lb.reverse()
        if la[-1] != k or lb[0] != k:
            continue
        nieuw = la + lb[1:]
        lijnen[a] = nieuw
        levend[b] = False
        # verwijzingen van b's andere uiteinde omzetten naar a
        ander = nieuw[-1]
        knoop[ander] = [a if j == b else j for j in knoop[ander]]
        knoop[k] = []
    return [l for l, ok in zip(lijnen, levend) if ok]


def verwerk(ruwe_lijnen):
    """ruwe_lijnen: iterabele van lijsten (lon, lat). Geeft platte, afgeronde lijnen terug."""
    tussen = []
    for p in ruwe_lijnen:
        for deel in splits_datumgrens(p):
            deel = dun_uit(deel)
            r = []
            for lon, lat in deel:
                q = (round(lon, 2), round(lat, 2))
                if not r or r[-1] != q:
                    r.append(q)
            if len(r) > 1:
                tussen.append(r)
    samen = rijg_aaneen(tussen)
    uit = []
    for l in samen:
        if lengte(l) < MIN_LIJN:
            continue
        vlak = []
        for lon, lat in l:
            vlak.append(lon)
            vlak.append(lat)
        uit.append(vlak)
    uit.sort(key=lambda v: (v[0], v[1], len(v)))
    return uit, len(tussen)


def schrijf(naam, lijnen):
    pad = os.path.join(UIT, naam)
    with open(pad, "w") as f:
        json.dump(lijnen, f, separators=(",", ":"))
    lons = [v for l in lijnen for v in l[0::2]]
    lats = [v for l in lijnen for v in l[1::2]]
    print(f"{naam}: {len(lijnen)} lijnen, {len(lons)} punten, "
          f"lon {min(lons)}..{max(lons)}, lat {min(lats)}..{max(lats)}, "
          f"{os.path.getsize(pad) / 1e6:.2f} MB")


# --- Romeins ----------------------------------------------------------------------------------
def romeins():
    with open(os.path.join(DATA, "itinere", "itinere_roads.geojson")) as f:
        gj = json.load(f)
    assert "3395" in gj["crs"]["properties"]["name"], gj["crs"]

    def lijnen():
        for feat in gj["features"]:
            g = feat["geometry"]
            if not g:
                continue
            delen = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
            for deel in delen:
                if len(deel) > 1:
                    yield [mercator_naar_graden(c[0], c[1]) for c in deel]

    uit, n = verwerk(lijnen())
    print(f"Itiner-e: {len(gj['features'])} features, {n} lijndelen voor aaneenrijgen")
    schrijf("romeins.json", uit)


# --- Nu ---------------------------------------------------------------------------------------
def nu():
    r = shapefile.Reader(os.path.join(DATA, "ne", "ne_10m_roads.shp"))
    gekozen = 0

    def lijnen():
        nonlocal gekozen
        for sr in r.iterShapeRecords():
            rec = sr.record
            if rec["featurecla"] != "Road" or rec["scalerank"] > NE_MAX_SCALERANK:
                continue
            if rec["type"].startswith("Ferry") or rec["type"] == "Track":
                continue
            gekozen += 1
            pts = sr.shape.points
            parts = list(sr.shape.parts) + [len(pts)]
            for a, b in zip(parts[:-1], parts[1:]):
                if b - a > 1:
                    yield [(x, y) for x, y in pts[a:b]]

    uit, n = verwerk(lijnen())
    print(f"Natural Earth: {gekozen} van {len(r)} wegen gekozen, {n} lijndelen voor aaneenrijgen")
    schrijf("nu.json", uit)


INDEX = {
    "id": "wegen",
    "titel": "Wegen",
    "toelichting": ("Het wegennet van het Romeinse Rijk op zijn grootst (rond 150 n.Chr.), naast de "
                    "hoofdwegen van nu. Van de Romeinse wegen is het precieze tracé vaak een "
                    "reconstructie: slechts een klein deel is in het veld teruggevonden."),
    "bron": ("Romeins: de Soto, P., Pažout, A., Brughmans, T. e.a. (2025), A High-Resolution Dataset "
             "of Roads of the Roman Empire: Itiner-e static version 2024, Zenodo, "
             "https://doi.org/10.5281/zenodo.17122148 (hoofd- en secundaire wegen). "
             "Nu: Natural Earth (2021), 1:10m Roads v5.0.0, wegen van de hoogste rang "
             "(scalerank 3-4, zonder veerverbindingen), https://www.naturalearthdata.com/"),
    "stappen": [
        {"van": -300, "tot": 500, "bestand": "romeins.json", "titel": "Romeinse wegen", "kleur": "#ffcf6b"},
        {"van": 1950, "tot": 2100, "bestand": "nu.json", "titel": "Hoofdwegen van nu", "kleur": "#ff8a5c"},
    ],
}

if __name__ == "__main__":
    os.makedirs(UIT, exist_ok=True)
    romeins()
    nu()
    with open(os.path.join(UIT, "index.json"), "w") as f:
        json.dump(INDEX, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("index.json geschreven")
