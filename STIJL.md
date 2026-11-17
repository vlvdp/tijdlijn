# Stijl van De lange lijn

Zo ziet de tijdlijn eruit en zo klinkt hij. Wie iets toevoegt of verandert, houdt zich hieraan, zodat de
site één geheel blijft. De bouwstenen staan bovenaan `style.css` in `:root`; dit bestand legt uit wat ze
betekenen en wanneer je welke gebruikt.

## Het idee

- **Nacht met licht erin.** De achtergrond is een donkere sterrenhemel. Inhoud ligt daar als licht op: een
  gekleurde lijn, kaartjes van donker glas, één accentkleur per tijdvak.
- **De tijd is de hoofdpersoon.** Niets mag de as en de kaartjes in de weg zitten. De kop is bijna
  onzichtbaar tot je hem gebruikt; knoppen zijn klein en stil.
- **Eén ding tegelijk.** Eén verhaal open, één accentkleur, één beweging. Wat niet meedoet, wordt een stip
  of verdwijnt.
- **Niets over elkaar.** Kaartjes, titel, paneel, legenda en spelden raken elkaar nooit. De indeling meet
  wat er staat en wijkt uit; `tools/overlap.mjs` controleert het.
- **Rustig.** Beweging helpt je volgen waar je heen gaat, en is daarna stil.

## Kleur

| Bouwsteen | Waarde | Waarvoor |
|---|---|---|
| `--bg` | `#0b0d17` | De nacht: achtergrond van alles |
| `--vlak` | `#161929` | Een vlak dat op de nacht ligt |
| `--glas` | `rgba(22, 25, 42, .95)` | Hetzelfde vlak, zwevend boven inhoud: kaartje, paneel, menu, speld, popup |
| `--tekst` | `#eceaf4` | Tekst |
| `--zacht` | tekst op 62% | Bijschrift, tweede regel |
| `--flauw` | tekst op 45% | Hint, uitgeschakeld, nog niet gekozen |
| `--lijn` | wit op 14% | Scheidslijn en rand |
| `--wit-1`, `-2`, `-3` | wit op 5%, 9%, 16% | Vulling van een knop: in rust, onder de muis, gekozen |

**Accentkleuren.** Er zijn er twee soorten, en ze komen altijd uit de inhoud, nooit uit de opmaak:

- `--era`: de kleur van het tijdvak dat in het midden staat. Kleurt de gloed achter de as, het logo, de
  grafiek en wat in de kop gekozen is. Verloopt in 1,2 seconde naar de volgende.
- `--k`: de kleur van één ding: een kaartje (zijn tijdvak), een gids, een route. Zet hem op het onderdeel
  zelf; de rand, de steel, het vlakje achter het teken en de gloed volgen daaruit.

De negen tijdvakken, van oud naar jong: paars `#8b7cf6`, groen `#34c08a`, oranje `#e08a4a`, geel `#e6c35c`,
rood `#e0645a`, lila `#b96bc4`, blauw `#45b3d9`, amber `#f0a03c`, roze `#ff6f91`. Een nieuwe kleur (een gids,
een route) kies je in dezelfde familie: helder maar niet fel, leesbaar als rand op de nacht.

Gebruik voor een tint van een accent altijd `color-mix(in srgb, var(--k) N%, transparent)`: 16–30% voor een
vlakje, 45% voor een rand in rust, 100% voor een rand die gekozen is. Wit (`#fff`) is alleen voor wat nu
gekozen is.

## Letter

- `--serif` (Iowan Old Style, Palatino, Georgia): titels en alles wat verteld wordt. De titel van de site,
  de kop van een verhaal, de vertelling van een gids, de waarde in de teller.
- `--sans` (de systeemletter): al het andere.

| Bouwsteen | Grootte | Waarvoor |
|---|---|---|
| `--t-xxs` | 10,5 px | Schaalstreepjes, tweede regel op een kaartje |
| `--t-xs` | 11,5 px | Labels in kleine hoofdletters, bronvermelding |
| `--t-s` | 12,5 px | Knoppen, menu's, bijschriften |
| `--t-m` | 13 px | Invoer, lijstjes |
| `--t-b` | 14 px | Lopende tekst |
| `--t-l` | 16 px | Merknaam, kleine kop |
| `--t-xl` | 18 px | Teken in een knop |
| vast | 17 px serif | De vertelling van een gids |
| vast | 28–38 px serif | Koppen: verhaal 28, titel 38 |

Een **label** (boven een titel, boven een rij knoppen) is `--t-xs`, hoofdletters, letterafstand .12–.14em,
in de accentkleur of `--zacht`. Vet (600) alleen voor de titel op een kaartje en de naam van een gids.

## Vorm

| Bouwsteen | Waarde | Waarvoor |
|---|---|---|
| `--r-xs` | 4 px | Vinkje, streepje |
| `--r-s` | 8 px | Klein knopje, speld |
| `--r-m` | 12 px | Knop, menu-item, vlakje achter een teken |
| `--r-l` | 16 px | Kaartje, beeld in het verhaal |
| `--r-xl` | 22 px | Paneel |
| `--r-rond` | 99 px | Pil: zoekveld, standen, gidsknoppen |

Rond (`50%`) is voor stippen en portretten. Randen zijn 1 px (1,5 px voor een speld), in `--lijn` of in de
accentkleur.

Schaduw: `--schaduw-s` voor iets kleins dat zweeft (speld), `--schaduw-m` voor een popup, `--schaduw-l`
voor een paneel of menu. Een gekozen kaartje krijgt geen zwarte schaduw maar een gloed in zijn eigen kleur.

## Onderdelen

- **Kaartje** (`.kaart`): 172 × 60 px (ankerpunt 200), `--glas`, rand in `--k` op 45%, vlakje van 40 px met
  het teken of het beeld, titel in twee regels, daaronder wanneer. Ankerpunt: volle rand en een verloop in
  zijn kleur. Persoon: stippelrand. Gekozen: witte rand en gloed. Verbonden met de gekozen kaart: witte
  stippelrand.
- **Stip**: een moment zonder kaartje. 10 px (ankerpunt 14) in de kleur van het tijdvak, met een rand in
  `--bg` zodat hij loskomt van de as.
- **Paneel** (`#paneel`): het verhaal, rechts (op een telefoon een blad onderin). `--glas`, `--r-xl`,
  `--schaduw-l`. Bovenaan het label, dan beeld, titel, wanneer, tekst; onderaan vorige en volgende.
- **Knop**: in rust `--wit-1`, onder de muis `--wit-2`, gekozen `--wit-3` of de accentkleur met donkere
  tekst. De ene knop die ertoe doet (Begin de reis) is vol in de accentkleur.
- **Menu** (`.uitklap`): `--glas`, `--schaduw-l`, items van `--r-m`. Groepskopjes als label.
- **Speld** op de kaart (`.speld`): een klein kaartje, `--glas` met rand in `--k`.
- **Portret van een gids** (`.g-p`): rond, altijd met de kleur van de gids eromheen.

## Beweging

| Bouwsteen | Duur | Waarvoor |
|---|---|---|
| `--snel` | 0,2 s | Reactie op de muis: kleur, rand, een klein beetje groter |
| `--vlot` | 0,3 s | Verschijnen en verdwijnen |
| `--rustig` | 0,5 s | Iets dat van plaats wisselt: een kaartje naar een andere baan, het paneel |
| `--traag` | 0,7 s | De eerste opkomst van de pagina |

- Verplaatsen gaat met `--veer`: snel weg, zacht aankomen.
- Een vlucht door de tijd duurt ongeveer 1,2 seconde; de Reis en de aarde spelen lineair af.
- Alleen wat gekozen is, mag blijven bewegen (de puls van de gekozen stip, de gids die deint).
- Animeer alleen `transform` en `opacity`; nooit hoogte, breedte of positie.
- Alles staat stil bij "minder beweging" in het systeem.

## Beeld

- **Tekens.** Elke kaart heeft één emoji. Die is het beeld als er geen foto is, en hij staat ook op de
  speld. Kies er één die het ding zelf toont, geen stemming.
- **Foto's** komen van Wikipedia (`content/beelden.json`), klein op het kaartje, groot in het verhaal,
  altijd afgesneden op de vorm van het vak.
- **Portretten van de gidsen** (`content/gidsen/<id>.svg`): vlakke illustratie, gevulde vormen zonder
  lijnen, schaduw als een donkerdere tint, licht van linksboven. Borstbeeld in een cirkel met de kleur van
  de gids, donker gemaakt. Zelfde hoofdgrootte en ooghoogte voor allemaal. Ogen: donkere ovaal met een
  lichtpuntje. Eén kenmerk dat je op 40 px nog ziet (sjaal, baard, hoofddoek). Ze knipperen eens in de
  5,6 seconden en hebben één eigen, kleine beweging. Vriendelijk en waardig; geen karikaturen.
- **De kaart** (MapLibre, tegels van OpenFreeMap): de wereld van nu zonder de wereld van nu. Wegen, steden
  en grenzen van vandaag staan uit tot je "Wereld van nu" aanzet. Eigen namen in Noto Sans: rijken in
  hoofdletters met letterafstand, steden recht, water en streken cursief (water `#1f5f8f`, streek
  `#6b4a1f`). Rijken zijn gekleurde vlakken; routes en bogen lijnen in hun eigen kleur.
- **De aarde**: zee van `#2f6fa8` naar donker, land in gedekt groen `#6f9a5b`, ijs bijna wit `#f4f8fc`,
  gloeiend oranje `#ffb35c` voor de jonge aarde. Een dunne lichtrand als dampkring.
- **De intro**: zelfde nacht, warme flits, sterren in wit, lichtblauw, crème en lila.

## Indeling

- Tijdlijn: titel linksboven, de as iets onder het midden, kaartjes in banen erboven en eronder, de teller
  linksonder, de balk met tijdvakken helemaal onderin.
- Kaart en Aarde: boven de kaart of de bol, daaronder de tijdlijn als strook. De kaartlagen staan
  linksonder in beeld.
- Het verhaal staat rechts; de tijdlijn schuift op zodat de gekozen kaart ernaast staat, nooit eronder.
- Een nieuw blok dat in beeld komt te staan, meld je aan bij de indeling (de vakken die kaartjes en spelden
  ontwijken) en bij `tools/overlap.mjs`.

## Taal

- **Overal:** gewoon Nederlands, korte zinnen, geen plechtige of ambtelijke woorden, geen Engels waar een
  Nederlands woord bestaat. Knoppen zeggen wat ze doen ("Bekijk op de kaart", "Begin de reis").
- **Kaarten:** tegenwoordige tijd, feitelijk, één alinea die zegt wat er gebeurt en waarom het ertoe doet.
  Onzekerheid benoemen ("naar schatting", "onderzoekers zijn het niet eens").
- **Gidsen:** ik-vorm, "je" tegen de bezoeker, 40 tot 85 woorden per halte. De gids vertelt waarom we hier
  stoppen en legt het verband met de vorige halte; de kaart legt uit. Elke gids heeft een eigen leven, een
  voorwerp en een motief dat twee of drie keer terugkomt. Geen feit dat de kaart tegenspreekt.
- **Getallen en tijd:** "13,8 miljard jaar geleden", "ca. 2500 v.Chr.", "1543". Een komma voor decimalen,
  een punt voor duizendtallen.

## Als je iets nieuws maakt

1. Gebruik de bouwstenen. Staat de waarde die je nodig hebt er niet tussen, neem dan de dichtstbijzijnde.
   Een nieuwe bouwsteen komt in `:root` en in dit bestand, niet los in een regel.
2. Kleur komt uit de inhoud (`--era`, `--k`), niet uit de opmaak.
3. Draai `node tools/rooktest.mjs` en `node tools/overlap.mjs`.
4. Kijk naar het scherm op 1440 px, op een tablet en op een telefoon.
