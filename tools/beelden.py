"""Zoekt bij elke kaart een afbeelding op Wikipedia en schrijft content/beelden.json.

Per kaart wordt de pagina met dezelfde titel opgevraagd (eerst nl.wikipedia, dan en.wikipedia).
Een treffer telt alleen als het geen doorverwijspagina is en de inleiding een jaartal uit `wanneer` bevat
(bij kaarten zonder bruikbaar jaartal: als de paginatitel exact gelijk is aan de kaarttitel).
Een `beeld:`-regel in de Markdown gaat altijd voor op dit bestand.

Het script is hervatbaar: wat al in beelden.json staat wordt niet opnieuw gezocht, en bij een limiet van
Wikipedia (HTTP 429) wacht het en probeert het opnieuw.

Gebruik: python3 tools/beelden.py     (alleen de standaardbibliotheek nodig)
"""
import glob, json, os, re, time, unicodedata, urllib.error, urllib.parse, urllib.request

def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub(r'[^a-z0-9]+', ' ', ''.join(c for c in s if unicodedata.category(c) != 'Mn')).strip()

kaarten = []
for f in sorted(glob.glob('content/0*.md') + glob.glob('content/personen/*.md') + glob.glob('content/themas/*.md') + glob.glob('content/regio/*.md')):
    for blok in re.split(r'^## ', open(f, encoding='utf-8').read(), flags=re.M)[1:]:
        titel = blok.split('\n')[0].strip()
        w = re.search(r'^- wanneer: (.+)$', blok, re.M)
        wanneer = w.group(1) if w else ''
        jaren = [] if re.search(r'geleden', wanneer) else re.findall(r'(?<![\d.,])\d{3,4}(?![\d.,]*\d)', wanneer)
        kaarten.append({'titel': titel, 'jaren': jaren, 'eigen': bool(re.search(r'^- beeld:', blok, re.M))})

def vraag(taal, titels):
    q = urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'redirects': 1, 'titles': '|'.join(titels),
        'prop': 'pageimages|extracts|info|pageprops', 'inprop': 'url', 'ppprop': 'disambiguation',
        'piprop': 'thumbnail', 'pithumbsize': 500, 'pilimit': 50,
        'exintro': 1, 'explaintext': 1, 'exlimit': 20})
    req = urllib.request.Request(f'https://{taal}.wikipedia.org/w/api.php?{q}', headers={'User-Agent': 'timeline-client/1.0'})
    for poging in range(6):
        try:
            d = json.load(urllib.request.urlopen(req, timeout=40)).get('query', {}); break
        except urllib.error.HTTPError as e:
            if e.code != 429 or poging == 5: raise
            time.sleep(int(e.headers.get('Retry-After') or 0) or 20 * (poging + 1))
    door = {}
    for stap in ('normalized', 'redirects'):
        for r in d.get(stap, []): door[r['from']] = r['to']
    paginas = {p['title']: p for p in d.get('pages', {}).values() if 'missing' not in p}
    uit = {}
    for t in titels:
        x = t
        for _ in range(3): x = door.get(x, x)
        if x in paginas: uit[t] = paginas[x]
    return uit

UIT = 'content/beelden.json'
gevonden = json.load(open(UIT, encoding='utf-8')) if os.path.exists(UIT) else {}
gevonden = {k: v for k, v in gevonden.items() if any(x['titel'] == k for x in kaarten)}
for taal in ('nl', 'en'):
    open_ = [k for k in kaarten if k['titel'] not in gevonden and not k['eigen']]
    for i in range(0, len(open_), 20):
        groep = open_[i:i + 20]
        try: res = vraag(taal, [k['titel'] for k in groep])
        except Exception as e: print('fout', taal, i, e); continue
        for k in groep:
            p = res.get(k['titel'])
            if not p or 'thumbnail' not in p or 'disambiguation' in p.get('pageprops', {}): continue
            tekst = p.get('extract', '')
            ok = any(j in tekst for j in k['jaren']) if k['jaren'] else norm(p['title']) == norm(k['titel'])
            if ok: gevonden[k['titel']] = {'beeld': p['thumbnail']['source'], 'wiki': p['fullurl']}
        time.sleep(2.5)
        json.dump(dict(sorted(gevonden.items())), open(UIT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(taal, 'totaal gevonden:', len(gevonden), 'van', len(kaarten))


# Tweede ronde: voor wat nog geen beeld heeft de zoekfunctie van Wikipedia gebruiken (de titel van de kaart is dan
# geen paginatitel). Een treffer telt alleen als de inleiding een jaartal van de kaart noemt EN een betekenisvol woord
# uit de kaarttitel in de paginatitel of inleiding staat.
STOP = {'eerste', 'laatste', 'grote', 'groot', 'nieuwe', 'tussen', 'tegen', 'onder', 'jaar', 'wordt', 'worden', 'mensen'}
def zoek(taal, titel):
    q = urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'generator': 'search', 'gsrsearch': titel, 'gsrlimit': 4, 'gsrnamespace': 0,
        'prop': 'pageimages|extracts|info|pageprops', 'inprop': 'url', 'ppprop': 'disambiguation',
        'piprop': 'thumbnail', 'pithumbsize': 500, 'pilimit': 4, 'exintro': 1, 'explaintext': 1, 'exlimit': 4})
    req = urllib.request.Request(f'https://{taal}.wikipedia.org/w/api.php?{q}', headers={'User-Agent': 'timeline-client/1.0'})
    for poging in range(6):
        try:
            d = json.load(urllib.request.urlopen(req, timeout=40)).get('query', {}); break
        except urllib.error.HTTPError as e:
            if e.code != 429 or poging == 5: raise
            time.sleep(int(e.headers.get('Retry-After') or 0) or 20 * (poging + 1))
    return sorted(d.get('pages', {}).values(), key=lambda p: p.get('index', 99))

rest = [k for k in kaarten if k['titel'] not in gevonden and not k['eigen'] and k['jaren']]
print('tweede ronde voor', len(rest), 'kaarten')
for n, k in enumerate(rest):
    woorden = [w for w in norm(k['titel']).split() if len(w) >= 5 and w not in STOP]
    try: paginas = zoek('nl', k['titel'])
    except Exception as e: print('fout', k['titel'], e); continue
    for p in paginas:
        if 'thumbnail' not in p or 'disambiguation' in p.get('pageprops', {}): continue
        tekst = p.get('extract', ''); alles = norm(p['title'] + ' ' + tekst)
        if any(j in tekst for j in k['jaren']) and (not woorden or any(w in alles for w in woorden)):
            gevonden[k['titel']] = {'beeld': p['thumbnail']['source'], 'wiki': p['fullurl']}; break
    time.sleep(1.5)
    if n % 25 == 24: json.dump(dict(sorted(gevonden.items())), open(UIT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('na tweede ronde:', len(gevonden), 'van', len(kaarten))
json.dump(dict(sorted(gevonden.items())), open(UIT, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
