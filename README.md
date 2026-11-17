# Tijdlijn

Interactieve tijdlijn van de wereldgeschiedenis, van de oerknal tot nu. Inhoud en instrument staan los van elkaar:

| Wat | Waar |
|---|---|
| Inhoud: kaarten, cijfers, plaatsnamen, routes, kaartlagen | `content/` |
| Instrument: tijdlijn, kaart, aarde, verhaalpaneel | `index.html`, `style.css`, `js/`, `lib/` |
| Gereedschap: controle, test, omzetscripts | `tools/` |

## Starten

```sh
./start.sh
```

Opent `http://localhost:8765`. Er is geen build-stap: pas een Markdown-bestand aan en ververs de pagina. De kaart haalt zijn ondergrond van internet; de tijdlijn en de aarde werken zonder.

## Drie standen, één set kaarten

Bovenin kies je de stand (ook met de toetsen `1`, `2`, `3`):

- **Tijdlijn**: alle kaarten langs een logaritmische tijdas. Hoe dichter bij nu, hoe meer ruimte.
- **Kaart**: dezelfde kaarten op hun plek op een wereldkaart, met de tijdlijn als strook eronder. De tijdlijn is de tijdregelaar: wat daar in beeld is, staat op de kaart. Omgekeerd licht op de tijdlijn op wat in het kaartbeeld ligt; de rest dimt.
- **Aarde**: de wereld zoals die er door de tijd uitzag, op een bol: verschuivende continenten, ijstijden, een zeespiegel die daalt en stijgt. Ook hier stuurt de tijdlijn het moment.

Een kaart kiezen werkt overal hetzelfde en opent hetzelfde verhaal. Aanklikbaar zijn: kaarten op de tijdlijn, spelden en stippen op de kaart, routes, rijken en gebieden, en de **verbindingsbogen** (de stippellijnen van de gekozen kaart naar de kaarten waarmee hij verbonden is, op de tijdlijn én op de kaart).

Verder: slepen = reizen · scrollen of knijpen = zoomen · ← → = vorige/volgende kaart · `/` = zoeken · `0` = overzicht · Esc = sluiten · **Reis** speelt de ankerpunten af · elke kaart heeft een eigen adres, zoals `#de-val-van-rome` · het menu *Thema's* bepaalt welke kaarten je ziet (thema's, personen, werelddelen).

## Inhoud bewerken

### `content/index.md`

Titel, intro, en drie lijsten:

```markdown
- [Oudheid](05-oudheid.md)            ← een bestand met kaarten
- religie: 🕊️ Geloof en ideeën        ← een tag: sleutel, icoon, naam
```

Een bestand met `van` en `tot` bovenin is een **tijdvak**. Een bestand zonder (zoals `personen/filosofen-oud.md`, `themas/voedsel.md`, `regio/afrika.md`) is een losse bak: elke kaart valt vanzelf in het tijdvak waarin hij hoort. Een `### Kopje` boven een groep tags wordt een tussenkop in het menu. Bovenin staan ook `grafieken:` (de cijferreeksen) en `wereld:` (de instellingen van kaart en aarde).

### Een kaart

```markdown
## Het Romeinse Rijk
- wanneer: 27 v.Chr.–476 n.Chr.
- tags: rijken
- plaats: Rome, Italië
- bol: 41.9, 12.5
- icoon: 🏛️
- anker: ja
- gebied: Roman Empire; Western Roman Empire
- bron: Hardcore History – Death Throes of the Republic

Het verhaal, in gewone Markdown: alinea's, **vet**, *cursief*, > citaten, - lijstjes.
Verwijs naar een andere kaart met [[Augustus]] of [[De val van Rome|eigen linktekst]].
```

| Regel | Betekenis |
|---|---|
| `wanneer` | Verplicht. Eén moment (`1969`, `ca. 3300 v.Chr.`, `66 miljoen jaar geleden`, `nu`) of een periode (`1632–1677`, `551–479 v.Chr.`). Een periode geeft een balk op de tijdlijn als de kaart gekozen is. |
| `tags` | Thema's uit `index.md`, gescheiden door komma's. `personen` maakt het een persoonskaart. |
| `bol` | Breedte, lengte in graden (zuid en west negatief). Zet de kaart op de wereldkaart; ook het werelddeel wordt hieruit afgeleid. |
| `anker` | `ja`: ankerpunt. Groter, als eerste zichtbaar, onderdeel van de Reis. |
| `gebied` | Namen uit de rijkenlaag (puntkomma's ertussen). De kaart ís dan dat rijk: het gebied verschijnt op de kaart en is aanklikbaar. |
| `beeld` | Eigen afbeelding (pad binnen `content/`), of `geen` om een verkeerde Wikipedia-treffer tegen te houden. |
| `bron` | Verschijnt onder het verhaal als "Verder luisteren". |

Na de `- sleutel: waarde`-regels hoort een lege regel; daarna begint het verhaal. De volgorde van kaarten in een bestand maakt niet uit.

### Verbindingen

`[[Titel]]` in een verhaal legt een verbinding tussen twee kaarten, in beide richtingen. Verbonden kaarten staan onderaan het verhaal, krijgen een boog op de tijdlijn en de kaart, en krijgen voorrang bij het tonen. De titel moet exact kloppen (hoofdletters en accenten maken niet uit).

### Routes: `content/wereld/routes.md`

Een route is een kaart met een lijn. Met `- kaart: Titel` hoort de lijn bij een bestaande kaart (de zijderoute, Marco Polo); zonder die regel wordt de route zelf een kaart.

```markdown
## De reizen van Zheng He
- wanneer: 1405–1433
- kleur: #f2c14e
- kaart: De vloot van Zheng He
- punten: 32.1,118.8; 24.5,118.1; 10.8,106.7
```

### Plaatsnamen: `content/wereld/plaatsen.md`

Tabel `naam | breedte | lengte | van | tot | gewicht | soort`. Een naam is alleen zichtbaar tussen `van` en `tot` (Byzantion, dan Constantinopel, dan Istanbul). Gewicht 1 is altijd zichtbaar, 2 en 3 pas bij inzoomen. Soort is `stad`, `streek` of `water`.

### Grafieken

Onderin de tijdlijn loopt een grafiek mee; klik op het getal linksonder om te wisselen. Elke grafiek is een bestand met een tabel `wanneer | waarde` (`bevolking.md`, `temperatuur.md`, `zeespiegel.md`, `co2.md`, `bos.md`, `landbouwgrond.md`). Bovenin: `titel`, `eenheid`, en naar wens `schaal: log`, `decimalen: 1`, `basis: min`. Decimalen met een komma. `zeespiegel.md` stuurt ook de zeespiegel op de aarde.

### Beelden

`tools/beelden.py` zoekt bij elke kaart een Wikipedia-pagina en bewaart afbeelding en link in `content/beelden.json`. Een treffer telt alleen als de inleiding van de pagina een jaartal van de kaart noemt. De afbeeldingen worden rechtstreeks van Wikimedia geladen.

## Gidsen

Een gids is een personage dat de bezoeker meeneemt op een korte reis langs een handvol bestaande kaarten.
Tijdens de reis zijn alleen die kaarten te zien, en bij elke halte vertelt de gids in eigen woorden; de
volledige kaarttekst zit eronder ("Het hele verhaal bij deze halte"). Kiezen kan via het menu **Gidsen** of
de knoppen onder de titel. Verder met → of de knop onderin; voorlezen kan met 🔈 (als de browser een
Nederlandse stem heeft).

Elke gids is één bestand in `content/gidsen/`, genoemd in `index.md` op de regel `gidsen:`.

    ---
    naam: Lucy
    rol: je over-over-overgrootmoeder
    icoon: 🦶
    kleur: "#e0a15e"
    reis: Hoe wij mens werden
    belofte: Van de eerste stap op twee benen tot de eerste stad, in 14 haltes.
    ---

    Welkomstwoord van de gids.

    ## Exacte titel van een bestaande kaart

    Wat de gids bij deze halte vertelt.

    ## Tot slot

    Het afscheid.

De haltes staan in de volgorde van het bestand. Een kop die geen bestaande kaart is, meldt `controleer.py`.

## De kaart

Getekend door MapLibre GL uit OpenStreetMap-gegevens, met een thema van OpenFreeMap. **De ondergrond is de wereld van nu.** Wegen, steden, grenzen en namen van vandaag staan daarom standaard uit; de knop *Wereld van nu* zet ze aan.

| Wat er overheen ligt | Bestand | Bron |
|---|---|---|
| Kaarten als spelden en stippen | de `bol`-regel van elke kaart | uit het hoofd, stadsniveau |
| Rijken en gebieden | `content/wereld/rijken/` | historical-basemaps (A. Ourednik), GPL-3.0 |
| Routes | `content/wereld/routes.md` | uit het hoofd |
| Plaatsnamen door de tijd | `content/wereld/plaatsen.md` | uit het hoofd |
| Akkers en weiden, bevolkingsdichtheid | `content/wereld/landgebruik/`, `bevolking/` | HYDE 3.2.1 |
| Wegen | `content/wereld/wegen/` | Itiner-e (Romeins), Natural Earth (nu) |

De rijkenlaag is grof: de bron noemt zichzelf werk in uitvoering, en vóór ongeveer 1650 is elke grens een benadering. Een gebied zonder eigen kaart geeft bij aanklikken alleen zijn naam. De GPL-licentie geldt voor de bestanden in `content/wereld/rijken/`.

## De aarde

| Periode | Wat je ziet | Bron |
|---|---|---|
| Ouder dan 6 miljoen jaar | Gereconstrueerde kustlijnen op 28 tijdstippen | GPlates, model Merdith e.a. 2021 |
| Jonger | Hoogte en diepte van nu, met meebewegende zeespiegel | ETOPO5 (NOAA) en `zeespiegel.md` |
| Laatste 120.000 jaar | Begroeiing, temperatuur, neerslag, en het echte landijs | Beyer, Krapp & Manica (2020) |

Schematisch zijn: de ijskappen vóór 120.000 jaar geleden, de zeespiegel vóór 140.000 jaar geleden, en de diepte waarop de Middellandse Zee opdroogt. Het reliëf is steeds dat van nu. De teksten bij de aarde staan in `content/wereld.md`.

## Het instrument

Eén gedeelde toestand, meerdere weergaven. Geen weergave praat rechtstreeks met een andere.

| Bestand | Rol |
|---|---|
| `js/kern.js` | De toestand (stand, thema's, gekozen kaart, kaartlaag, tijdvenster, kaartgebied) en hulpfuncties |
| `js/data.js` | Leest alle inhoud en koppelt kaarten, verbindingen, routes en gebieden |
| `js/tijdlijn.js` | De tijdlijn; meldt het tijdvenster |
| `js/kaart.js` | De kaart; meldt het gebied in beeld |
| `js/aarde.js` | De aarde door de tijd |
| `js/paneel.js` | Verhaal, zoeken, menu's, Reis, toetsen |
| `js/app.js` | Start alles op en regelt de standen en kaartlagen |
| `js/intro.js` | De oerknal-intro bij het openen (overslaan: klik of toets; uit: `?intro=0`) |
| `lib/` | MapLibre GL (BSD-licentie) |

**Niets over elkaar.** Een kaartje op de tijdlijn of een speld op de kaart krijgt alleen een plek waar niets anders staat: de kop, de titel, de grafiekwaarde, de hint, de kaartlagen, het verhaal, een ander kaartje. Past het nergens, dan blijft het moment een stip. De weergaven meten die vakken bij veranderingen (schermgrootte, stand, andere titel, verhaal open of dicht) en onthouden ze; `paneelVak()` en `kopOnder()` in `kern.js` geven de ruimte van het verhaal en de kop. De aarde houdt met `--lagen-h` ruimte vrij voor de kaartlagen.

## Stijl

Hoe de site eruitziet en klinkt staat in [STIJL.md](STIJL.md): de bouwstenen (kleur, letter, vorm, beweging) bovenaan `style.css`, de onderdelen, de tekenstijl van de portretten en de schrijfstijl. Wie iets toevoegt, gebruikt die bouwstenen.

## Controleren en testen

- `python3 tools/controleer.py` loopt alle kaarten na op kapotte `[[links]]`, dubbele titels, onbekende tags en onleesbare jaartallen. Draai het na elke bewerking van de inhoud.
- `node tools/rooktest.mjs` bestuurt een onzichtbare Chrome en loopt 38 handelingen na in alle drie de standen en op telefoonformaat. De site moet draaien. Draai het na elke wijziging aan het instrument.
- `node tools/overlap.mjs [map]` controleert dat onderdelen van het scherm elkaar nergens overlappen. Het zet de site (ook met een onzichtbare Chrome) in ruim veertig toestanden (overzicht, tijdvak, gekozen kaart, thema, gids, elk menu, zoeken, kaart met en zonder laag, aarde) op zes schermmaten van 1440×860 tot een liggende telefoon, vraagt van elk blok de rechthoek op en meldt per toestand welke twee blokken over elkaar vallen en hoeveel pixels. Foutcode 1 als er iets overlapt; van elk geval komt een schermafbeelding in de map. Met `--maat 390x844` en `--toestand kaart` beperk je de ronde, `--fotos` bewaart ook de goede toestanden. Wat wél over elkaar mag (een uitgeklapt menu over de inhoud; op een telefoon het verhaalblad over de onderrand) staat met reden bovenin het script. Draai het na elke wijziging aan de opmaak of de indeling.
- De omzetscripts voor de kaartlagen staan in `tools/` (`relief.py`, `klimaat.py`, `hyde.py`, `wegen.py`, `rijken.py`), met de bron-URL's bovenaan. De ruwe downloads staan niet in het project.
