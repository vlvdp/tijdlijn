#!/usr/bin/env python3
# Rivieren en meren als oriëntatielaag voor de wereldkaart -> content/wereld/water.json
#
# Bron: Natural Earth 1:50m physical (publiek domein), https://www.naturalearthdata.com/
#   https://naciscdn.org/naturalearth/50m/physical/ne_50m_rivers_lake_centerlines.zip  (v5.0.0)
#   https://naciscdn.org/naturalearth/50m/physical/ne_50m_lakes.zip                    (v5.0.0)
#   https://naciscdn.org/naturalearth/50m/physical/ne_50m_land.zip                     (v4.1.0)
#     (alleen voor de Kaspische Zee: die zit op 1:50m niet in de merenlaag maar als gat in het land)
#
# Elk zip-bestand uitpakken in een eigen map met dezelfde naam in de data-map, dan:
#   venv/bin/python -I tools/water.py <data-map> [uitvoer.json]
# Schrijft ook <data-map>/controle.png (1440x720, equirectangulair).

import json
import math
import os
import sys

import shapefile

DATA = sys.argv[1]
UIT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "content", "wereld", "water.json")

MAX_SCALERANK = 6      # rivieren t/m deze scalerank (7+ zijn alleen kanaalstukjes in Noord-Rusland)
MIN_AFSTAND = 0.08     # graden; punten dichter bij het vorige behouden punt vallen weg
MIN_MEER = 0.3         # vierkante graden
ALTIJD_MEREN = {"Lake Chad", "Dead Sea"}   # klein, maar wel als oriëntatiepunt gewenst

# Nederlandse naam -> Natural Earth-namen van de deelstukken (+ optioneel bbox w,z,o,n bij dubbele namen)
RIVIEREN = [
    ("Nijl", ["Nile"]),
    ("Witte Nijl", ["El Bahr el Abyad"]),
    ("Blauwe Nijl", ["El Bahr el Azraq", "Abay"]),
    ("Eufraat", ["Euphrates", "Al Furat", "Firat"]),
    ("Tigris", ["Tigris", "Dicle"]),
    ("Jordaan", ["Jordan"]),
    ("Indus", ["Indus"]),
    ("Ganges", ["Ganges"]),
    ("Brahmaputra", ["Brahmaputra", "Dihang", "Yarlung"]),
    ("Gele Rivier", ["Huang"]),
    ("Yangtze", ["Yangtze", "Chang Jiang", "Jinsha"]),
    ("Mekong", ["Mekong", "Lancang"]),
    ("Irrawaddy", ["Ayeyarwady"]),
    ("Salween", ["Salween", "Nu"]),
    ("Amoer", ["Amur", "Heilong Jiang"]),
    ("Lena", ["Lena"]),
    ("Jenisej", ["Yenisey"]),
    ("Ob", ["Ob"]),
    ("Irtysj", ["Irtysh", "Ertis", "Ertix"]),
    ("Kolyma", ["Kolyma"]),
    ("Amu Darja", ["Amu Darya"]),
    ("Syr Darja", ["Syr Darya"]),
    ("Tarim", ["Tarim"]),
    ("Oeral", ["Ural"]),
    ("Wolga", ["Volga"]),
    ("Don", ["Don"]),
    ("Dnjepr", ["Dnipro", "Dnepre"]),
    ("Donau", ["Danube", "Donau"]),
    ("Rijn", ["Rhine", "Rhein", "Rhin"]),
    ("Elbe", ["Elbe"]),
    ("Oder", ["Oder"]),
    ("Seine", ["Seine"]),
    ("Loire", ["Loire"]),
    ("Rhône", ["Rhône"]),
    ("Po", ["Po"]),
    ("Ebro", ["Ebro"]),
    ("Taag", ["Tajo", "Tejo"]),
    ("Theems", ["Thames"]),
    ("Amazone", ["Amazonas"]),
    ("Orinoco", ["Orinoco"]),
    ("Paraná", ["Paraná"], (-61, -35, -50, -18)),   # zonder het stuk dat eigenlijk de Paraguay is
    ("São Francisco", ["São Francisco"]),
    ("Mississippi", ["Mississippi"]),
    ("Missouri", ["Missouri"]),
    ("Ohio", ["Ohio"]),
    ("Colorado", ["Colorado"], (-116, 31, -105, 41)),
    ("Rio Grande", ["Rio Grande"]),
    ("Columbia", ["Columbia"]),
    ("Yukon", ["Yukon"]),
    ("Mackenzie", ["Mackenzie"]),
    ("Sint-Laurens", ["Saint Lawrence"]),
    ("Congo", ["Congo"]),
    ("Niger", ["Niger"]),
    ("Senegal", ["Sénégal"]),
    ("Zambezi", ["Zambezi"]),
    ("Limpopo", ["Limpopo"]),
    ("Oranjerivier", ["Orange"]),
    ("Murray", ["Murray"]),
    ("Darling", ["Darling"]),
]
MEREN = [
    ("Kaspische Zee", "Caspian Sea"),
    ("Aralmeer", "North Aral Sea"),
    ("Baikalmeer", "Lake Baikal"),
    ("Balkasjmeer", "Lake Balkhash"),
    ("Ladogameer", "Lake Ladoga"),
    ("Dode Zee", "Dead Sea"),
    ("Victoriameer", "Lake Victoria"),
    ("Tanganyikameer", "Lake Tanganyika"),
    ("Malawimeer", "Lake Malawi"),
    ("Tsjaadmeer", "Lake Chad"),
    ("Bovenmeer", "Lake Superior"),
    ("Michiganmeer", "Lake Michigan"),
    ("Huronmeer", "Lake Huron"),
    ("Eriemeer", "Lake Erie"),
    ("Ontariomeer", "Lake Ontario"),
    ("Groot Berenmeer", "Great Bear Lake"),
    ("Groot Slavenmeer", "Great Slave Lake"),
    ("Titicacameer", "Lago Titicaca"),
]


def lees(naam):
    return shapefile.Reader(os.path.join(DATA, naam, naam + ".shp"), encoding="utf-8")


def delen(shape):
    ps = list(shape.parts) + [len(shape.points)]
    return [[(p[0], p[1]) for p in shape.points[ps[i]:ps[i + 1]]] for i in range(len(ps) - 1)]


def opp(ring):  # getekend; shapefile-buitenring (met de klok mee) is negatief
    return sum(ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1] for i in range(len(ring) - 1)) / 2


def dunnen(pts, sluit=False):
    uit = [pts[0]]
    for p in pts[1:-1]:
        if math.hypot(p[0] - uit[-1][0], p[1] - uit[-1][1]) >= MIN_AFSTAND:
            uit.append(p)
    uit.append(pts[-1])
    uit = [(round(x, 2), round(y, 2)) for x, y in uit]
    schoon = [uit[0]]
    for p in uit[1:]:
        if p != schoon[-1]:
            schoon.append(p)
    return schoon


def plat(pts):
    return [c for p in pts for c in p]


def lengte(pts):
    return sum(math.hypot((b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), b[1] - a[1])
               for a, b in zip(pts, pts[1:]))


def keten(stukken, tol=0.12):
    """Langste doorgaande route (naar lengte) door het netwerk van deelstukken; vertakkingen tellen niet mee."""
    stukken = [s for s in stukken if len(s) > 1]
    knopen = []

    def knoop(p):
        for i, q in enumerate(knopen):
            if math.hypot(p[0] - q[0], p[1] - q[1]) < tol:
                return i
        knopen.append(p)
        return len(knopen) - 1

    randen = [(knoop(s[0]), knoop(s[-1]), lengte(s), s) for s in stukken]
    best = [0.0, []]

    def zoek(k, gebruikt, pad, l):
        if l > best[0]:
            best[0], best[1] = l, list(pad)
        for i, (a, b, ll, s) in enumerate(randen):
            if i in gebruikt or a == b:
                continue
            if a == k:
                zoek(b, gebruikt | {i}, pad + [s], l + ll)
            elif b == k:
                zoek(a, gebruikt | {i}, pad + [s[::-1]], l + ll)

    for k in range(len(knopen)):
        zoek(k, frozenset(), [], 0.0)
    route = list(best[1][0])
    for s in best[1][1:]:
        route += s[1:]
    return route, sum(r[2] for r in randen)


def halverwege(pts):
    doel, s = lengte(pts) / 2, 0.0
    for a, b in zip(pts, pts[1:]):
        l = math.hypot((b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), b[1] - a[1])
        if s + l >= doel and l > 0:
            t = (doel - s) / l
            return (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))
        s += l
    return pts[-1]


def op_lijn(p, lijnen):
    """Dichtstbijzijnde punt op de (vereenvoudigde) uitvoerlijnen."""
    best, bd = p, 1e9
    for l in lijnen:
        for a, b in zip(l, l[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            n = dx * dx + dy * dy
            t = 0 if n == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / n))
            q = (a[0] + t * dx, a[1] + t * dy)
            dd = math.hypot(q[0] - p[0], q[1] - p[1])
            if dd < bd:
                best, bd = q, dd
    return best, bd


def binnen(p, ring):
    x, y, c = p[0], p[1], False
    for a, b in zip(ring, ring[1:]):
        if (a[1] > y) != (b[1] > y) and x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]):
            c = not c
    return c


def meerpunt(ring):
    """Zwaartepunt; ligt dat buiten het meer, dan het midden van de breedste doorsnede op die breedtegraad."""
    A = opp(ring)
    cx = sum((a[0] + b[0]) * (a[0] * b[1] - b[0] * a[1]) for a, b in zip(ring, ring[1:])) / (6 * A)
    cy = sum((a[1] + b[1]) * (a[0] * b[1] - b[0] * a[1]) for a, b in zip(ring, ring[1:])) / (6 * A)
    if binnen((cx, cy), ring):
        return (cx, cy)
    xs = sorted(a[0] + (cy - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
                for a, b in zip(ring, ring[1:]) if (a[1] > cy) != (b[1] > cy))
    w, x0, x1 = max((xs[i + 1] - xs[i], xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2))
    return ((x0 + x1) / 2, cy)


# ---- rivieren
ruw = {}          # NE-naam -> lijst deelstukken (onvereenvoudigd)
rivieren = []
n_features = 0
for sr in lees("ne_50m_rivers_lake_centerlines").iterShapeRecords():
    if sr.record["scalerank"] > MAX_SCALERANK:
        continue
    n_features += 1
    for d in delen(sr.shape):
        if len(d) < 2:
            continue
        ruw.setdefault(sr.record["name"], []).append(d)
        l = dunnen(d)
        if len(l) >= 2:
            rivieren.append(l)

# ---- meren
meren, meerring = [], {}
for sr in lees("ne_50m_lakes").iterShapeRecords():
    naam = sr.record["name"]
    for ring in delen(sr.shape):
        a = opp(ring)
        if a >= 0:                       # gat (eiland)
            continue
        if -a < MIN_MEER and naam not in ALTIJD_MEREN:
            continue
        if naam in ALTIJD_MEREN and -a < 0.03:
            continue
        meren.append(dunnen(ring))
        if naam not in meerring or -a > -opp(meerring[naam]):
            meerring[naam] = ring
for s in lees("ne_50m_land").iterShapes():   # Kaspische Zee = gat in het land
    for ring in delen(s):
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        if opp(ring) > 5 and 45 < min(xs) and max(xs) < 56 and 35 < min(ys) and max(ys) < 48:
            ring = ring[::-1]
            meren.append(dunnen(ring))
            meerring["Caspian Sea"] = ring
meren.sort(key=lambda r: opp(r))         # grootste eerst

# ---- namen
namen, log = [], []
for item in RIVIEREN:
    nl, ne = item[0], item[1]
    bbox = item[2] if len(item) > 2 else None
    stukken = [s for n in ne for s in ruw.get(n, [])]
    if bbox:
        stukken = [s for s in stukken if bbox[0] <= s[0][0] <= bbox[2] and bbox[1] <= s[0][1] <= bbox[3]]
    if not stukken:
        log.append(f"ONTBREEKT rivier {nl}")
        continue
    k, totaal = keten(stukken)
    p, afw = op_lijn(halverwege(k), rivieren)
    namen.append({"n": nl, "p": [round(p[0], 2), round(p[1], 2)]})
    log.append(f"{nl:14s} keten {lengte(k):6.1f}° van {totaal:6.1f}° ({len(stukken)} stukken)  p={namen[-1]['p']}  snap {afw:.3f}")
for nl, ne in MEREN:
    if ne not in meerring:
        log.append(f"ONTBREEKT meer {nl}")
        continue
    p = meerpunt(meerring[ne])
    namen.append({"n": nl, "p": [round(p[0], 2), round(p[1], 2)]})
    log.append(f"{nl:16s} p={namen[-1]['p']} opp {-opp(meerring[ne]):.2f}")

uit = {
    "bron": "Natural Earth 1:50m physical, rivers + lake centerlines en lakes v5.0.0 (Kaspische Zee uit land v4.1.0), "
            "publiek domein, https://www.naturalearthdata.com/downloads/50m-physical-vectors/",
    "rivieren": [plat(l) for l in rivieren],
    "meren": [plat(l) for l in meren],
    "namen": namen,
}
with open(UIT, "w", encoding="utf-8") as f:
    json.dump(uit, f, ensure_ascii=False, separators=(",", ":"))

print("\n".join(log))
print(f"rivieren: {n_features} features, {len(rivieren)} lijnen, {sum(len(l) for l in rivieren)} punten")
print(f"meren: {len(meren)} ringen, {sum(len(l) for l in meren)} punten; namen: {len(namen)}")
print(f"{UIT}: {os.path.getsize(UIT)} bytes")

# ---- controlekaart
from PIL import Image, ImageDraw
B, H = 1440, 720
im = Image.new("RGB", (B, H), (18, 22, 30))
dr = ImageDraw.Draw(im)
xy = lambda lon, lat: ((lon + 180) / 360 * B, (90 - lat) / 180 * H)
kust = os.path.join(os.path.dirname(UIT), "kustlijnen.json")
for lon in range(-180, 181, 30):
    dr.line([xy(lon, 90), xy(lon, -90)], fill=(40, 46, 58))
for lat in range(-60, 91, 30):
    dr.line([xy(-180, lat), xy(180, lat)], fill=(40, 46, 58))
for m in uit["meren"]:
    dr.polygon([xy(m[i], m[i + 1]) for i in range(0, len(m), 2)], fill=(60, 120, 200), outline=(120, 180, 255))
for r in uit["rivieren"]:
    dr.line([xy(r[i], r[i + 1]) for i in range(0, len(r), 2)], fill=(110, 170, 255), width=1)
for n in namen:
    x, y = xy(*n["p"])
    dr.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(255, 210, 80))
    dr.text((x + 3, y - 5), n["n"], fill=(255, 235, 170))
im.save(os.path.join(DATA, "controle.png"))
