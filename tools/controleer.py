"""Controleert de inhoud: kapotte [[links]], dubbele titels, onbekende tags, ontbrekend of onleesbaar `wanneer`.

Gebruik: python3 tools/controleer.py     (stopt met foutcode 1 als er iets mis is)
"""
import collections, glob, re, sys

index = open('content/index.md', encoding='utf-8').read()
tags_bekend = set(re.findall(r'^- ([a-zé-]+): ', index, re.M))
bestanden = ['content/' + b for b in re.findall(r'\(([^)]+\.md)\)', index)]
titels, links, fouten, n_tags = collections.Counter(), [], [], collections.Counter()
for f in bestanden:
    try: tekst = open(f, encoding='utf-8').read()
    except FileNotFoundError: fouten.append(f'{f}: staat in index.md maar bestaat niet'); continue
    for blok in re.split(r'^## ', tekst, flags=re.M)[1:]:
        titel = blok.split('\n')[0].strip()
        titels[titel.lower()] += 1
        w = re.search(r'^- wanneer: (.+)$', blok, re.M)
        if not w or not re.search(r'\d|^nu$|^heden$', w.group(1).strip()): fouten.append(f'{f}: "{titel}" heeft geen leesbaar wanneer')
        t = re.search(r'^- tags: (.+)$', blok, re.M)
        for tag in (t.group(1).split(',') if t else []):
            tag = tag.strip().lower(); n_tags[tag] += 1
            if tag not in tags_bekend: fouten.append(f'{f}: "{titel}" gebruikt onbekende tag "{tag}"')
        b = re.search(r'^- bol: (.+)$', blok, re.M)
        if b and not re.fullmatch(r'\s*[-−]?\d+(\.\d+)?\s*,\s*[-−]?\d+(\.\d+)?\s*', b.group(1)): fouten.append(f'{f}: "{titel}" heeft een onleesbare bol-regel')
        links += [(f, titel, l.strip()) for l in re.findall(r'\[\[([^\]|]+)', blok)]
fouten += [f'dubbele titel: {t}' for t, n in titels.items() if n > 1]
fouten += [f'{f}: "{van}" verwijst naar onbekende kaart [[{naar}]]' for f, van, naar in links if naar.lower() not in titels]
print(f'{sum(titels.values())} kaarten in {len(bestanden)} bestanden, {len(links)} links, {len(n_tags)} tags in gebruik')
for x in fouten: print('FOUT', x)
print('Alles in orde.' if not fouten else f'{len(fouten)} problemen.')
sys.exit(1 if fouten else 0)
