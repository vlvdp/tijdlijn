/* Data: leest alle inhoud uit content/ en maakt er één samenhangend geheel van.

   Uitkomst `D`:
     site        titel, ondertitel, intro
     tijdvakken  de tijdperken (met hun kaarten)
     kaarten     alle kaarten, op tijd gesorteerd; elke kaart kent zijn tijdvak, verbindingen, plek en eventuele vorm
     themas      de tags uit index.md
     grafieken   de cijferreeksen
     lagen       de kaartlagen (manifesten uit content/wereld/<laag>/index.json)
     plaatsen    historische plaatsnamen
     aarde       teksten bij de aarde door de tijd
     gidsen      personages met een reis langs een handvol kaarten
     opTitel     opzoektabel titel -> kaart */
import { NU, plat, splitFront, parseWanneer, parseKaarten } from './kern.js';

async function haal(p) {
  const r = await fetch('content/' + p, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return (await r.text()).replace(/\r\n/g, '\n');
}
const getal = c => parseFloat(String(c).replace(/\./g, '').replace(',', '.').replace('−', '-'));
const tabel = tekst => tekst.split('\n').map(l => l.split('|').map(c => c.trim()).filter(Boolean)).filter(c => c.length > 1);

// werelddeel uit de coördinaten; wordt een tag als index.md hem onder Tags noemt
function werelddeel(lat, lon) {
  if (lat < -60) return '';
  if ((lat < -10.5 && lon > 110) || (lon >= 130 && lon <= 155 && lat < -1) || (lon > 155 && lat < 25) || (lon < -120 && lat < 25) || (lon < -100 && lat < 0)) return 'oceanie';
  if (lon < -30) return lat < 24.5 ? 'latijns-amerika' : 'noord-amerika';
  if (lon >= -20 && lon <= 52) {
    const noord = lon < -1 ? 35.9 : lon < 11.5 ? 37.4 : 35.0;                 // zuidkust van de Middellandse Zee
    const rodeZee = 33.5 + (30 - lat) * 0.42;                                  // middellijn van de Rode Zee
    if ((lon < 32.5 && lat < noord) || lat < 12 || (lat < 30 && lon < rodeZee)) return 'afrika';
  }
  if (lat > 35 && lon > -25 && lon < 60 && !(lon > 26.6 && lat < 40.9) && !(lon > 45 && lat < 50)) return 'europa';
  if (lon >= 26 && lon < 61 && lat >= 12 && lat < 42) return 'midden-oosten';
  if (lon >= 61 && lon < 92.5 && lat < 36 && !(lat > 28.5 && lon > 80)) return 'zuid-azie';
  if (lon >= 92.5 && lon <= 141 && lat >= -11 && lat < (lon > 105 ? 21.5 : lon > 97.5 ? 23.5 : 28)) return 'zuidoost-azie';
  if (lon >= 73 && lon <= 146 && lat >= 18 && lat < 54) return 'oost-azie';
  return 'centraal-azie';
}

export async function laad() {
  const idx = splitFront(await haal('index.md'));
  const site = {
    titel: idx.meta.titel || 'Tijdlijn', ondertitel: idx.meta.ondertitel || '',
    intro: idx.body.split(/^## /m)[0].split('\n').filter(l => l.trim() && !/^[-*] /.test(l)).join(' ')
  };

  // thema's: regels als "- religie: 🕊️ Geloof en ideeën", gegroepeerd onder een ### kopje
  const themas = []; let groep = '';
  idx.body.split('\n').forEach(l => {
    const g = l.match(/^### +(.+)$/); if (g) groep = g[1].trim();
    const m = l.match(/^- *([a-zé-]+) *: *(\S+) +(.+)$/i);
    if (m) themas.push({ id: m[1].toLowerCase(), icoon: m[2], naam: m[3].trim(), groep });
  });

  // grafieken: tabellen "wanneer | waarde"
  const grafieken = (await Promise.all((idx.meta.grafieken || '').split(',').map(x => x.trim()).filter(Boolean).map(async naam => {
    try {
      const g = splitFront(await haal(naam));
      const punten = tabel(g.body).map(c => ({ jaar: parseWanneer(c[0]), n: getal(c[1]) })).filter(p => !isNaN(p.jaar) && !isNaN(p.n)).sort((a, b) => a.jaar - b.jaar);
      return punten.length > 1 ? {
        id: naam.replace(/\.md$/, ''), titel: g.meta.titel || naam, eenheid: g.meta.eenheid || '', soort: g.meta.soort || '',
        log: g.meta.schaal === 'log', dec: +(g.meta.decimalen || 0), nul: g.meta.basis !== 'min' && punten.every(p => p.n >= 0), punten
      } : null;
    } catch (e) { console.warn('Grafiek overgeslagen: ' + e.message); return null; }
  }))).filter(Boolean);

  // kaartbestanden: met van/tot is het een tijdvak, zonder is het een losse bak die over de tijdvakken wordt verdeeld
  const bestanden = [...idx.body.matchAll(/\(([^)]+\.md)\)/g)].map(m => m[1]);
  const blokken = (await Promise.all(bestanden.map(async b => {
    try { return parseKaarten(await haal(b), b); } catch (e) { console.warn('Overgeslagen: ' + e.message); return null; }
  }))).filter(Boolean);
  const tijdvakken = blokken.filter(b => !isNaN(b.van) && !isNaN(b.tot)).sort((a, b) => a.van - b.van);
  let kaarten = blokken.flatMap(b => b.kaarten);

  // de aarde door de tijd, plaatsnamen, routes en kaartlagen
  let aarde = { rijen: [] }, plaatsen = [], lagen = [];
  if (idx.meta.wereld) try {
    const w = splitFront(await haal(idx.meta.wereld));
    aarde.rijen = tabel(w.body).filter(c => c.length >= 4 && !isNaN(getal(c[0])) && !isNaN(getal(c[1]))).map(c => ({ van: getal(c[0]), tot: getal(c[1]), titel: c[2], tekst: c[3] }));
    if (w.meta.plaatsen) plaatsen = tabel(await haal(w.meta.plaatsen)).filter(c => c.length >= 7 && !isNaN(parseFloat(c[1])))
      .map(c => ({ naam: c[0], lat: +c[1], lon: +c[2], van: parseWanneer(c[3]), tot: parseWanneer(c[4]), gewicht: +c[5] || 3, soort: c[6] }))
      .filter(p => !isNaN(p.van) && !isNaN(p.tot) && !isNaN(p.lat) && !isNaN(p.lon));
    // routes: horen bij een bestaande kaart (`- kaart: Titel`) of worden zelf een kaart
    if (w.meta.routes) {
      const opNaam = new Map(kaarten.map(k => [plat(k.titel), k]));
      for (const r of parseKaarten(await haal(w.meta.routes), w.meta.routes).kaarten) {
        if (r.punten.length < 2) continue;
        const route = { punten: r.punten, kleur: r.kleur || '#f2c14e', jaar: r.jaar, eind: r.eind || r.jaar, naam: r.titel };
        const bestaand = opNaam.get(plat(r.hoortBij));
        if (bestaand && !bestaand.route) bestaand.route = route;
        else if (!opNaam.has(plat(r.titel))) kaarten.push(Object.assign(r, { route, icoon: '🧭', tags: ['migratie'], bol: r.punten[0], plaats: r.plaats || '' }));
      }
    }
    lagen = (await Promise.all((w.meta.lagen || '').split(',').map(x => x.trim()).filter(Boolean).map(async id => {
      try { const r = await fetch(`content/wereld/${id}/index.json`, { cache: 'no-cache' }); if (!r.ok) return null; const L = await r.json(); L.id = id; return L; } catch (e) { return null; }
    }))).filter(Boolean);
  } catch (e) { console.warn('Wereld overgeslagen: ' + e.message); }

  // elke kaart krijgt zijn tijdvak
  tijdvakken.forEach(t => { t.kaarten = []; });
  kaarten.sort((a, b) => a.jaar - b.jaar);
  kaarten.forEach(k => {
    k.era = tijdvakken.find(t => k.jaar >= t.van && k.jaar < t.tot) || (k.jaar < tijdvakken[0].van ? tijdvakken[0] : tijdvakken[tijdvakken.length - 1]);
    k.era.kaarten.push(k);
  });

  // werelddeel, beelden, verbindingen
  kaarten.forEach(k => { if (k.bol) { const r = werelddeel(k.bol[0], k.bol[1]); if (r && themas.some(t => t.id === r) && !k.tags.includes(r)) k.tags.push(r); } });
  try {
    const r = await fetch('content/beelden.json', { cache: 'no-cache' }), beelden = r.ok ? await r.json() : {};
    kaarten.forEach(k => { if (k.geenBeeld) return; const b = beelden[k.titel]; if (b) { k.wiki = b.wiki; if (!k.beeld) k.beeld = b.beeld; } });
  } catch (e) { /* geen beelden: emoji volstaan */ }
  const opTitel = new Map();
  kaarten.forEach((k, i) => {
    k.idx = i; k.terug = []; k.uit = []; k.pers = k.tags.includes('personen');
    if (opTitel.has(plat(k.titel))) console.warn(`Dubbele titel: ${k.titel}`);
    opTitel.set(plat(k.titel), k);
  });
  kaarten.forEach(k => {
    for (const m of k.tekst.matchAll(/\[\[([^\]|]+)/g)) {
      const doel = opTitel.get(plat(m[1].trim()));
      if (!doel) console.warn(`"${k.titel}" verwijst naar onbekende kaart [[${m[1]}]]`);
      else if (doel !== k) { if (!doel.terug.includes(k)) doel.terug.push(k); if (!k.uit.includes(doel)) k.uit.push(doel); }
    }
    k.buren = null;                                     // verbonden kaarten, pas berekend als ze nodig zijn
  });
  // gidsen: een personage met een korte reis langs bestaande kaarten (content/gidsen/*.md)
  const gidsen = (await Promise.all((idx.meta.gidsen || '').split(',').map(x => x.trim()).filter(Boolean).map(async pad => {
    try {
      const g = splitFront(await haal(pad)), delen = g.body.split(/^## /m), haltes = []; let slot = '';
      delen.slice(1).forEach(d => {
        const i = d.indexOf('\n'), titel = (i < 0 ? d : d.slice(0, i)).trim(), tekst = i < 0 ? '' : d.slice(i + 1).trim(), kaart = opTitel.get(plat(titel));
        if (/^tot slot$/i.test(titel)) slot = tekst;
        else if (kaart) haltes.push({ kaart, tekst });
        else console.warn(`Gids ${pad}: onbekende kaart "${titel}"`);
      });
      if (haltes.length < 2) return null;
      return { id: pad.replace(/^.*\//, '').replace(/\.md$/, ''), naam: g.meta.naam || 'Gids', rol: g.meta.rol || '', icoon: g.meta.icoon || '🧭', kleur: g.meta.kleur || '#f2c14e',
        reis: g.meta.reis || '', belofte: g.meta.belofte || '', wie: g.meta.wie || '', motto: g.meta.motto || '',
        portret: 'content/' + (g.meta.portret || pad.replace(/\.md$/, '.svg')), welkom: delen[0].trim(), slot, haltes, set: new Set(haltes.map(h => h.kaart)) };
    } catch (e) { console.warn('Gids overgeslagen: ' + e.message); return null; }
  }))).filter(Boolean);

  const opGebied = new Map();                           // naam in de rijkenlaag -> kaart
  kaarten.forEach(k => k.gebied.forEach(n => opGebied.set(n, k)));

  return {
    site, tijdvakken, kaarten, themas, grafieken, lagen, plaatsen, aarde, opTitel, opGebied, gidsen,
    zoek: titel => opTitel.get(plat(titel)),
    buren: k => k.buren || (k.buren = [...new Set([...k.uit, ...k.terug])]),
    // waar een kaart mee verbonden is: op reis de vorige en de volgende halte, anders zijn eigen verbindingen
    naast(k, reis) { if (!reis) return this.buren(k); const i = reis.haltes.findIndex(h => h.kaart === k); return i < 0 ? [] : [reis.haltes[i - 1], reis.haltes[i + 1]].filter(Boolean).map(h => h.kaart); },
    zeespiegel: (grafieken.find(g => g.id === 'zeespiegel') || {}).punten || null, NU
  };
}
