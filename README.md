# Tijdlijn

Interactieve tijdlijn van de wereldgeschiedenis. Inhoud en instrument staan los van elkaar:

| Wat | Waar |
|---|---|
| Inhoud (tekst, jaartallen, iconen, kleuren, tags, cijfers) | `content/` (tijdperken, `personen/`, `themas/`, `regio/`, `wereld/`) |
| Instrument (tekenen, zoomen, zoeken, animatie) | `index.html`, `style.css`, `app.js`, `kaart.js`, `wereldbol.js`, `lib/` |

## Starten

```sh
./start.sh
```

Opent `http://localhost:8765`. Er is geen build-stap: pas een Markdown-bestand aan en ververs de pagina.

## Inhoud bewerken

### `content/index.md`

Titel, introtekst, de lijst met tijdperken (links naar bestanden) en de lijst met tags:

```markdown
- [Oudheid](05-oudheid.md)          ← een tijdperk
- religie: 🕊️ Geloof en ideeën      ← een tag: sleutel, icoon, naam
```

Een tag verschijnt in het menu *Thema's* zodra minstens één kaart hem gebruikt.

Onder `## Kaarten` staan bestanden zonder eigen tijdvak (zoals `personen/filosofen-oud.md` en `themas/voedsel.md`). Hun kaarten vallen vanzelf in het tijdperk waarin ze horen. Zo kun je per onderwerp een eigen bestand bijhouden. Een `### Kopje` boven een groep tags wordt een tussenkop in het menu.

### Een tijdperk

```markdown
---
titel: Oudheid
icoon: 🏛️
kleur: "#e0645a"
van: 800 v.Chr.
tot: 476
---

Introtekst van het tijdperk.

## Carthago verwoest
- wanneer: 146 v.Chr.
- tags: rijken, oorlog, veldslagen
- plaats: bij het huidige Tunis
- icoon: ⚓
- anker: ja
- bron: Fall of Civilizations – Carthage: Empire of the Phoenicians
- beeld: beelden/carthago.jpg

Het verhaal, in gewone Markdown: alinea's, **vet**, *cursief*, > citaten,
- lijstjes, [links](https://…) en ![afbeeldingen](beelden/x.jpg).

Verwijs naar een andere kaart met [[Het alfabet]] of [[Het alfabet|eigen linktekst]].
```

- Alleen `wanneer` is verplicht. De volgorde van kaarten in het bestand maakt niet uit.
- `anker: ja` maakt de kaart een ankerpunt: groter, als eerste zichtbaar, onderdeel van de Reis.
- `tags` is een lijst met sleutels uit `index.md`, gescheiden door komma's.
- `bron` verschijnt onder het verhaal als "Verder luisteren".
- `wanneer`, `van` en `tot` begrijpen: `1969`, `1939–1945`, `ca. 3300 v.Chr.`, `300.000 jaar geleden`, `66 miljoen jaar geleden`, `13,8 miljard jaar geleden`, `nu`. De tekst wordt getoond zoals je hem schrijft.
- Na de regels met `- sleutel: waarde` hoort een lege regel; daarna begint het verhaal.
- Paden van afbeeldingen zijn relatief aan `content/`.

### Personen

Een kaart met de tag `personen` is een persoonskaart: ronde afbeelding, gestippelde rand. Schrijf bij `wanneer` de levensjaren (`1632–1677`, `551–479 v.Chr.`, `1935–nu`); de kaart staat dan op het geboortejaar en bij aanklikken licht de hele levensduur op de tijdlijn op. Gebeurtenissen krijgen bij het indelen voorrang op personen; zet een persoonstag aan in het menu om ze naar voren te halen.

### Beelden

`tools/beelden.py` zoekt bij elke kaart de Wikipedia-pagina met dezelfde titel en bewaart de afbeelding en de link in `content/beelden.json`. Een treffer telt alleen als de inleiding van de pagina een jaartal uit `wanneer` bevat, zodat een naamgenoot niet meetelt. De afbeelding staat rond op de kaart en groot in het verhaal, met een link naar Wikipedia. Een eigen `- beeld:` in de Markdown gaat altijd voor, en `- beeld: geen` houdt een verkeerde treffer tegen. De afbeeldingen worden rechtstreeks van Wikimedia geladen; zonder internet zie je de emoji.

### Controleren en testen

- `python3 tools/controleer.py` loopt alle kaarten na op kapotte `[[links]]`, dubbele titels, onbekende tags en onleesbare jaartallen. Draai het na elke bewerking van de inhoud.
- `node tools/rooktest.mjs` bestuurt een onzichtbare Chrome en loopt 33 handelingen na: kaart openen, pijltjes, zoeken, filteren, slepen, zoomen, de wereldkaart met spelden, lagen en tijdbalk, en de telefoonweergave. De site moet draaien (`./start.sh`). Draai het na elke wijziging aan het instrument.

### Wiki-links

`[[Titel van een kaart]]` wordt een link waarmee je kriskras door de tijd springt. De titel moet exact overeenkomen (hoofdletters en accenten maken niet uit). Elke kaart toont onderaan automatisch *Ook genoemd in*: de kaarten die ernaar verwijzen. Een link naar een kaart die niet bestaat wordt grijs getoond en gemeld in de browserconsole.

### Grafieken

Onderin loopt een grafiek mee met de tijdlijn; klik op het getal linksonder om te wisselen. Elke grafiek is een bestand met een tabel `wanneer | waarde`, genoemd in `index.md` onder `grafieken:`. Nu: `bevolking.md`, `temperatuur.md`, `zeespiegel.md`, `co2.md`, `bos.md` en `landbouwgrond.md`.

Bovenaan het bestand: `titel`, `eenheid`, en naar wens `schaal: log`, `decimalen: 1` en `basis: min` (de grafiek begint dan bij de laagste waarde in beeld in plaats van bij nul). Decimalen met een komma. De grafiek schaalt mee met het deel van de tijdlijn dat in beeld is.

`zeespiegel.md` stuurt ook de zeespiegel op de wereldbol.

### De wereldkaart

De knop **Kaart** bovenin (of een klik op het kaartje rechtsboven) opent de grote weergave. De kaart wordt getekend door MapLibre GL uit OpenStreetMap-gegevens, met een thema van OpenFreeMap. Je sleept en zoomt zoals in elke kaart-app, tot op straatniveau. Alles van de tijdlijn ligt er als laag overheen. De tijdbalk onderin heeft dezelfde tijdvakken als de tijdlijn; sluit je de kaart, dan springt de tijdlijn naar het moment waar de kaart op stond.

**De ondergrond is de wereld van nu.** Wegen, steden, grenzen en namen van vandaag staan daarom standaard uit; de knop *Wereld van nu* zet ze aan. Met *Thema* wissel je tussen kleur, licht en donker. De kaart heeft internet nodig.

Wat er als laag overheen ligt, en waar het vandaan komt:

| Onderdeel | Bestand | Bron |
|---|---|---|
| Kaarten als spelden | de `- bol: 41.9, 12.5`-regel van elke kaart | uit het hoofd, stadsniveau |
| Plaatsnamen, streken en zeeën door de tijd | `content/wereld/plaatsen.md` | uit het hoofd |
| Routes en tochten | `content/wereld/routes.md` | uit het hoofd |
| Rijken en staten | `content/wereld/rijken/` | historical-basemaps (A. Ourednik), licentie GPL-3.0 |
| Begroeiing, temperatuur, neerslag, landgebruik, bevolking, wegen | `content/wereld/<laag>/` | zie de tabel bij *De wereldbol* |

- Een kaart komt op de wereldkaart als hij een regel `- bol: 41.9, 12.5` heeft (breedte, lengte in graden; zuid en west negatief). Zonder die regel staat hij alleen op de tijdlijn. Uit dezelfde regel wordt het werelddeel afgeleid waarop je in het menu *Thema's* kunt filteren.
- `plaatsen.md` is een tabel `naam | breedte | lengte | van | tot | gewicht | soort`. Een naam is alleen zichtbaar tussen `van` en `tot` (Byzantion, dan Constantinopel, dan Istanbul). Gewicht 1 is altijd zichtbaar, 2 en 3 pas bij inzoomen.
- `routes.md` heeft per route een `## Naam`, `- wanneer:`, `- kleur:` en `- punten:` (tussenstops als `breedte,lengte; breedte,lengte; ...`).
- Onder de lagen zet je kaarten, namen, rivieren en routes los aan en uit.
- **Vóór ongeveer 10.000 v.Chr.** lag de kust anders (ijstijd, lagere zeespiegel) en nog eerder lagen de continenten elders. OpenStreetMap kan dat niet tonen; de weergave schakelt dan vanzelf over op de bol.
- De rijkenlaag is grof: de bron noemt zichzelf werk in uitvoering, en vóór ongeveer 1650 zijn alle grenzen een benadering. De GPL-licentie van die data geldt voor de bestanden in `content/wereld/rijken/`.
- De kaartcode staat in `kaart.js`; de bibliotheek MapLibre GL (BSD-licentie) staat in `lib/`.

### De wereldbol

De bol is er voor de tijd waarin de wereld er anders uitzag dan nu: de ijstijden (lagere zeespiegel, ijskappen) en de diepe tijd (verschuivende continenten). In de grote weergave wissel je met de knop rechtsboven tussen kaart en bol. Sleep om te draaien en te kantelen.

- **Ouder dan 6 miljoen jaar:** gereconstrueerde kustlijnen op 28 tijdstippen (`content/wereld/kustlijnen.json`, GPlates Web Service, model Merdith e.a. 2021). Tussen twee tijdstippen vloeit het beeld over.
- **Jonger:** de huidige hoogte- en dieptekaart (`content/wereld/relief.png`, ETOPO5 van NOAA) met een zeespiegel die meebeweegt. Zo vallen Doggerland, Beringia en de bodem van de Middellandse Zee droog.
- **Kaartlagen** staan elk in een map `content/wereld/<laag>/` met een `index.json` (titel, toelichting, bron, legenda, tijdstappen) en per tijdstap een kaartje van 720×360 pixels. Welke lagen worden aangeboden staat in `content/wereld.md` onder `lagen:`.

| Laag | Bron | Bereik |
|---|---|---|
| `begroeiing`, `temperatuur`, `neerslag` | Beyer, Krapp & Manica (2020) | 120.000 jaar geleden tot 1950 |
| `landgebruik`, `bevolking` | HYDE (Klein Goldewijk e.a.) | 10.000 v.Chr. tot nu |
| `wegen` | Itiner-e (2025) en Natural Earth | Romeinse tijd en nu |

- `content/wereld.md` bevat de titels en teksten per periode (tabel `van | tot | titel | tekst`, in miljoenen jaren geleden).
- Een kaart kan de bol sturen met `- bol: 36, 15` (breedte, lengte in graden; zuid en west negatief): bij aanklikken draait de bol naar die plek.
- De scripts waarmee de lagen zijn gemaakt staan in `tools/` (`relief.py`, `klimaat.py`, `hyde.py`, `wegen.py`, `rijken.py`, `beelden.py`), met de bron-URL's bovenaan. Ze hebben Python met numpy, pillow, netCDF4 en pyshp nodig; de ruwe downloads staan niet in het project.

Wat schematisch is: de ijskappen (cirkels in `wereldbol.js`), de zeespiegel vóór 140.000 jaar geleden, en de diepte waarop de Middellandse Zee opdroogt. Het reliëf is steeds dat van nu; rivieren, delta's en kusten die sindsdien verschoven zijn, zie je dus niet.

## Bediening

Slepen = reizen · scrollen of knijpen = zoomen · klik = verhaal · ← → = vorige/volgende kaart · `/` = zoeken · `0` = overzicht · `f` = volledig scherm · Esc = sluiten · **Reis** speelt de ankerpunten af · elke kaart heeft een eigen adres, zoals `#de-val-van-rome`.

Het menu *Thema's* bepaalt welke kaarten zichtbaar zijn (meerdere tegelijk mogelijk); een tag aanklikken in een kaart toont alleen dat thema.

De schaal is logaritmisch: hoe dichter bij nu, hoe meer ruimte. Anders zou alles na de dinosauriërs in één pixel vallen.
