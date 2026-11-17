/* Tijdlijn — het instrument.
   Leest content/index.md en de daarin genoemde tijdperk-bestanden,
   en tekent een zoombare tijdlijn. Inhoud staat volledig in Markdown. */
(async function () {
  'use strict';

  const NU = new Date().getFullYear();
  const REF = NU + 4;                               // nulpunt van de logaritmische schaal
  const U = jaar => -Math.log10(REF - jaar);        // jaar -> schaalpositie (verleden links)
  const jaarVan = u => REF - Math.pow(10, -u);
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plat = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const opTitel = new Map();                        // titel -> moment, voor [[wiki-links]]
  const REISDUUR = 7000;
  const KAART_H = 60, RIJ = 76, EERSTE = 36;        // kaartmaten voor de indeling

  /* ================= Markdown inlezen ================= */

  // "13,8 miljard jaar geleden", "300.000 jaar geleden", "ca. 3300 v.Chr.", "1939–1945", "nu"
  function parseWanneer(t) {
    const s = String(t || '').toLowerCase().trim();
    if (s === 'nu' || s === 'heden') return NU;
    const m = s.match(/\d[\d.,]*/);
    if (!m) return NaN;
    let n = parseFloat(m[0].replace(/[.,]+$/, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'));
    if (/miljard|mld/.test(s)) n *= 1e9;
    else if (/miljoen|mln/.test(s)) n *= 1e6;
    if (/geleden/.test(s)) return NU - n;
    if (/v\.?\s?chr|voor chr/.test(s)) return -n;
    return n;
  }

  // "551–479 v.Chr." -> begin en eind; bij één jaartal is eind leeg
  function parseBereik(t) {
    const d = String(t || '').replace(/(\d)\s*-\s*(\d)/, '$1–$2').split(/\s*[–—]\s*/);
    if (d.length === 2 && /\d/.test(d[0]) && /\d|nu|heden/i.test(d[1])) {
      const merk = d[1].match(/v\.?\s?chr\.?|(miljard|miljoen|mld|mln)?\s*(jaar\s*)?geleden/i);
      const a = /v\.?\s?chr|geleden|n\.?\s?chr/i.test(d[0]) || !merk ? d[0] : d[0] + ' ' + merk[0];
      const jaar = parseWanneer(a), eind = parseWanneer(d[1]);
      return { jaar, eind: eind > jaar ? eind : null };
    }
    return { jaar: parseWanneer(t), eind: null };
  }

  function splitFront(src) {
    const meta = {};
    const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
    if (m) {
      m[1].split('\n').forEach(l => {
        const i = l.indexOf(':');
        if (i > 0) meta[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      });
      src = src.slice(m[0].length);
    }
    return { meta, body: src };
  }

  function parseEra(src, bestand) {
    const { meta, body } = splitFront(src);
    const delen = body.split(/^## +/m);
    const era = {
      titel: meta.titel || bestand, icoon: meta.icoon || '', kleur: meta.kleur || '#8b7cf6',
      van: parseWanneer(meta.van), tot: parseWanneer(meta.tot), vanTxt: meta.van, totTxt: meta.tot,
      intro: delen[0].trim(), events: []
    };
    delen.slice(1).forEach(deel => {
      const regels = deel.split('\n');
      const titel = regels.shift().trim();
      const m = {};
      while (regels.length && !regels[0].trim()) regels.shift();
      while (regels.length && /^- *[a-zé]+ *:/i.test(regels[0])) {
        const l = regels.shift().replace(/^- */, ''), i = l.indexOf(':');
        m[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
      }
      const { jaar, eind } = parseBereik(m.wanneer);
      if (isNaN(jaar)) { console.warn(`${bestand}: "${titel}" heeft geen leesbaar 'wanneer'`); return; }
      era.events.push({
        titel, jaar, eind, wanneer: m.wanneer, plaats: m.plaats || '', icoon: m.icoon || '•',
        anker: /^(ja|true|x)$/i.test(m.anker || ''), beeld: m.beeld || '', geenBeeld: /^geen$/i.test(m.beeld || ''),
        punten: m.punten || '', kleur: m.kleur || '', kaartTitel: m.kaart || '',
        bol: m.bol ? m.bol.split(',').map(x => parseFloat(x.replace('−', '-'))) : null,
        tags: (m.tags || m.thema || '').toLowerCase().split(',').map(t => t.trim()).filter(Boolean), bron: m.bron || '',
        tekst: regels.join('\n').trim(), era
      });
    });
    return era;
  }

  const pad = u => /^(https?:|\/|data:)/.test(u) ? u : 'content/' + u;
  function inline(s) {
    return esc(s)
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, t, label) => {
        const ev = opTitel.get(plat(t.trim()));
        return ev ? `<a class="wiki" data-naar="${ev.idx}" style="--k:${ev.era.kleur}" title="${ev.wanneer}">${label || t}</a>`
          : `<span class="wiki dood" title="Nog geen kaart met deze titel">${label || t}</span>`;
      })
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, a, u) => `<img alt="${a}" src="${pad(u)}">`)
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');
  }
  function md(src) {
    return src.split(/\n{2,}/).map(b => {
      b = b.trim(); if (!b) return '';
      const L = b.split('\n');
      if (L.every(l => /^> ?/.test(l))) return `<blockquote>${inline(L.map(l => l.replace(/^> ?/, '')).join(' '))}</blockquote>`;
      if (L.every(l => /^[-*] /.test(l))) return `<ul>${L.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
      if (/^### /.test(b)) return `<h4>${inline(b.slice(4))}</h4>`;
      return `<p>${inline(L.join(' '))}</p>`;
    }).join('');
  }

  async function haal(p) {
    const r = await fetch('content/' + p, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${p}: ${r.status}`);
    return (await r.text()).replace(/\r\n/g, '\n');
  }

  const stage = $('#stage');
  let site, eras, alle, themas = [], grafieken = [];
  try {
    const idx = splitFront(await haal('index.md'));
    const bestanden = [...idx.body.matchAll(/\(([^)]+\.md)\)/g)].map(m => m[1]);
    site = {
      titel: idx.meta.titel || 'Tijdlijn', ondertitel: idx.meta.ondertitel || '',
      intro: idx.body.split(/^## /m)[0].split('\n').filter(l => l.trim() && !/^[-*] /.test(l)).join(' ')
    };
    // thema's: regels als "- religie: 🕊️ Geloof en ideeën"
    let groep = '';
    idx.body.split('\n').forEach(l => {
      const g = l.match(/^### +(.+)$/); if (g) groep = g[1].trim();
      const m = l.match(/^- *([a-zé-]+) *: *(\S+) +(.+)$/i);
      if (m) themas.push({ id: m[1].toLowerCase(), icoon: m[2], naam: m[3].trim(), groep });
    });
    // grafieken: tabellen "wanneer | waarde"
    const namen = (idx.meta.grafieken || idx.meta.grafiek || '').split(',').map(x => x.trim()).filter(Boolean);
    for (const naam of namen) {
      try {
        const g = splitFront(await haal(naam));
        const punten = g.body.split('\n')
          .map(l => l.split('|').map(c => c.trim()).filter(Boolean))
          .map(c => ({ jaar: parseWanneer(c[0]), n: parseFloat(String(c[1]).replace(/\./g, '').replace(',', '.').replace('−', '-')) }))
          .filter(p => !isNaN(p.jaar) && !isNaN(p.n)).sort((a, b) => a.jaar - b.jaar);
        if (punten.length > 1) grafieken.push({
          id: naam.replace(/\.md$/, ''), titel: g.meta.titel || naam, eenheid: g.meta.eenheid || '', soort: g.meta.soort || '',
          log: g.meta.schaal === 'log', dec: +(g.meta.decimalen || 0),
          nul: g.meta.basis !== 'min' && punten.every(p => p.n >= 0), punten
        });
      } catch (e) { console.warn('Grafiek overgeslagen: ' + e.message); }
    }
    eras = (await Promise.all(bestanden.map(async b => {
      try { return parseEra(await haal(b), b); } catch (e) { console.warn('Overgeslagen: ' + e.message); return null; }
    }))).filter(Boolean);
    if (idx.meta.wereld && window.Wereldbol) {
      const w = splitFront(await haal(idx.meta.wereld));
      const getal = c => parseFloat(String(c).replace(/\./g, '').replace(',', '.'));
      const rijen = w.body.split('\n').map(l => l.split('|').map(c => c.trim()).filter(Boolean))
        .filter(c => c.length >= 4 && !isNaN(getal(c[0])) && !isNaN(getal(c[1])))
        .map(c => ({ van: getal(c[0]), tot: getal(c[1]), titel: c[2], tekst: c[3] }));
      const zee = grafieken.find(g => g.id === 'zeespiegel');
      let plaatsen = [], routes = [];
      if (w.meta.plaatsen) try {
        plaatsen = (await haal(w.meta.plaatsen)).split('\n').map(l => l.split('|').map(c => c.trim()).filter(Boolean))
          .filter(c => c.length >= 7 && !isNaN(parseFloat(c[1])))
          .map(c => ({ naam: c[0], lat: +c[1], lon: +c[2], van: parseWanneer(c[3]), tot: parseWanneer(c[4]), gewicht: +c[5] || 3, soort: c[6] }))
          .filter(p => !isNaN(p.van) && !isNaN(p.tot) && !isNaN(p.lat) && !isNaN(p.lon));
      } catch (e) { console.warn('Plaatsen overgeslagen: ' + e.message); }
      if (w.meta.routes) try {
        routes = parseEra(await haal(w.meta.routes), 'routes').events.filter(e => e.punten).map(e => ({
          naam: e.titel, jaar: e.jaar, eind: e.eind, kleur: e.kleur || '#ffffff', kaart: e.kaartTitel,
          punten: e.punten.split(';').map(p => p.split(',').map(Number)).filter(p => p.length === 2 && !p.some(isNaN)) }));
      } catch (e) { console.warn('Routes overgeslagen: ' + e.message); }
      const kaal = t => String(t || '').replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').replace(/[*_>]/g, '').replace(/\s+/g, ' ').trim();
      Wereldbol.start({ rijen, tijdperken: eras.filter(e => !isNaN(e.van) && !isNaN(e.tot)).sort((a, b) => a.van - b.van)
        .map(e => ({ titel: e.titel, kleur: e.kleur, van: e.van, tot: e.tot, intro: kaal(e.intro) })),
        plaatsen, routes, kaarten: () => lijst, opKlik: i => { stopReis(); kies(alle[i]); },
        opSluit: m => {                                                  // tijdlijn volgt het moment waar de kaart op stond
          const j = Math.min(NU, NU - m * 1e6), era = eras.find(e => j >= e.van && j < e.tot) || eras[eras.length - 1];
          vlieg(U(j), Math.max(v.s, eraS(era)));
        }, zeespiegel: zee ? zee.punten : null, lagen: (w.meta.lagen || '').split(',').map(x => x.trim()).filter(Boolean) });
    }
  } catch (e) {
    stage.innerHTML = `<div class="fout"><div><h2>Inhoud niet gevonden</h2>
      <p>De tijdlijn leest Markdown via een lokale server. Start die met <code>./start.sh</code><br>
      en open <code>http://localhost:8765</code>.</p><p style="opacity:.5">${esc(e.message)}</p></div></div>`;
    return;
  }
  // bestanden zonder van/tot zijn losse kaartenbakken: hun kaarten vallen vanzelf in het juiste tijdperk
  const loseKaarten = eras.filter(e => isNaN(e.van) || isNaN(e.tot)).flatMap(e => e.events);
  eras = eras.filter(e => !isNaN(e.van) && !isNaN(e.tot)).sort((a, b) => a.van - b.van);
  loseKaarten.forEach(ev => {
    ev.era = eras.find(e => ev.jaar >= e.van && ev.jaar < e.tot) || (ev.jaar < eras[0].van ? eras[0] : eras[eras.length - 1]);
    ev.era.events.push(ev);
  });
  alle = eras.flatMap(e => e.events).sort((a, b) => a.jaar - b.jaar);
  // werelddeel afleiden uit de coördinaten; wordt een tag als index.md hem onder Tags noemt
  const regioVan = (lat, lon) => {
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
  };
  alle.forEach(e => {
    if (!e.bol || e.bol.length !== 2 || e.bol.some(isNaN)) return;
    const r = regioVan(e.bol[0], e.bol[1]);
    if (r && themas.some(t => t.id === r) && !e.tags.includes(r)) e.tags.push(r);
  });
  // afbeeldingen van Wikipedia (content/beelden.json, gemaakt door tools/beelden.py); een eigen `beeld:` gaat voor
  try {
    const r = await fetch('content/beelden.json', { cache: 'no-store' });
    const beelden = r.ok ? await r.json() : {};
    alle.forEach(e => {                                   // `- beeld: geen` in de Markdown houdt een verkeerde treffer tegen
      if (e.geenBeeld) { e.beeld = ''; return; }
      const b = beelden[e.titel]; if (b) { e.wiki = b.wiki; if (!e.beeld) e.beeld = b.beeld; }
    });
  } catch (e) { /* geen beelden: emoji volstaan */ }
  const klein = u => u.replace(/\/\d+px-/, '/120px-');                // kleine versie voor op de kaart
  const slug = t => plat(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  alle.forEach((e, i) => { e.idx = i; e.terug = []; e.uit = []; e.pers = e.tags.includes('personen');
    if (opTitel.has(plat(e.titel))) console.warn(`Dubbele titel: ${e.titel}`);
    opTitel.set(plat(e.titel), e); });
  alle.forEach(e => {                               // terugverwijzingen verzamelen
    for (const m of e.tekst.matchAll(/\[\[([^\]|]+)/g)) {
      const doel = opTitel.get(plat(m[1].trim()));
      if (!doel) console.warn(`"${e.titel}" verwijst naar onbekende kaart [[${m[1]}]]`);
      else if (doel !== e) { if (!doel.terug.includes(e)) doel.terug.push(e); if (!e.uit.includes(doel)) e.uit.push(doel); }
    }
  });
  document.title = site.titel;
  $('#siteTitel').textContent = site.titel;

  /* ================= Beeld (view) ================= */

  const UMIN = U(Math.min(eras[0].van, alle[0].jaar)), UMAX = U(NU);
  const B0 = UMIN - 0.5, B1 = UMAX + 0.3;                // vaste schaal van de minikaart
  let U0 = UMIN - 0.95, U1 = UMAX + 0.45;                 // grenzen van het beeld; schalen mee met de schermbreedte
  const v = { o: U0, s: 1 };                         // o = schaalpositie linkerrand, s = pixels per eenheid
  let W = 0, H = 0, asY = 0, sMin = 1, sMax = 1, vuil = true, anim = null;
  let gekozen = null, reisT = null, heroSleutel = null, lijst = alle;
  const aan = new Set();                            // ingeschakelde tags; leeg = alles tonen
  const actief = ev => !aan.size || ev.tags.some(t => aan.has(t));

  // waarde van een grafiek op een bepaald jaar
  let gi = 0;
  try { gi = Math.max(0, grafieken.findIndex(g => g.id === localStorage.getItem('grafiek'))); } catch (e) { }
  function waardeOp(G, j) {
    const P = G.punten;
    if (j <= P[0].jaar) return P[0].n;
    if (j >= P[P.length - 1].jaar) return P[P.length - 1].n;
    let i = 1; while (P[i].jaar < j) i++;
    const a = P[i - 1], b = P[i], t = (j - a.jaar) / (b.jaar - a.jaar);
    return G.log ? Math.exp(Math.log(a.n) + (Math.log(b.n) - Math.log(a.n)) * t) : a.n + (b.n - a.n) * t;
  }
  const fmtWaarde = (G, n) => G.soort === 'bevolking' ? fmtBev(n)
    : `${n.toLocaleString('nl-NL', { maximumFractionDigits: G.dec }).replace('-', '−')} ${G.eenheid}`;
  const rond2 = n => { const m = Math.pow(10, Math.floor(Math.log10(n)) - 1); return Math.round(n / m) * m; };
  const fmtBev = n => n >= 1000 ? (n / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 }) + ' miljard'
    : (n < 20 ? n.toLocaleString('nl-NL', { maximumFractionDigits: 1 }) : Math.round(n / 5) * 5) + ' miljoen';

  const X = jaar => (U(jaar) - v.o) * v.s;
  const klemS = s => Math.min(sMax, Math.max(sMin, s));
  function klem() {
    v.s = klemS(v.s);
    v.o = Math.min(U1 - W / v.s, Math.max(U0, v.o));
  }
  const paneel = $('#paneel');
  const focusX = () => (paneel.classList.contains('open') && W > 900) ? (W - 430) / 2 : W / 2;
  const eraS = era => klemS((W > 900 && paneel.classList.contains('open') ? W - 430 : W) * 0.8 / (U(era.tot) - U(era.van)));
  const overzicht = () => v.s < sMin * 1.2;

  function vlieg(cU, s, fx = focusX(), ms = 1200) {
    s = klemS(s);
    const c0 = v.o + fx / v.s;
    const sprong = Math.min(1.5, Math.abs(cU - c0) * Math.min(v.s, s) / W * 0.35);
    anim = { c0, c1: cU, l0: Math.log(v.s), l1: Math.log(s), fx, t0: performance.now(), ms, sprong };
  }
  function zoomOm(px, f) {
    const c = v.o + px / v.s;
    v.s = klemS(v.s * f);
    v.o = c - px / v.s;
    klem(); vuil = true;
  }
  const naarEra = era => vlieg((U(era.van) + U(era.tot)) / 2, eraS(era));
  const naarOverzicht = () => vlieg((U0 + U1) / 2, sMin, W / 2);

  /* ================= DOM opbouwen ================= */

  const chips = $('#chips'), erasEl = $('#eras'), evsEl = $('#evs'), ticksEl = $('#ticks'), hero = $('#hero');
  eras.forEach((era, i) => {
    era.chip = Object.assign(document.createElement('button'), { className: 'chip', innerHTML: `<i></i>${esc(era.titel)}<small>${era.events.length}</small>` });
    era.chip.style.setProperty('--k', era.kleur);
    era.chip.onclick = () => { stopReis(); sluitMenus(); naarEra(era); };
    chips.append(era.chip);

    era.el = Object.assign(document.createElement('div'), { className: 'era', innerHTML: `<span>${esc(era.icoon)} ${esc(era.titel)}</span>` });
    era.el.style.setProperty('--k', era.kleur);
    era.el.onclick = () => { if (!gesleept) naarEra(era); };
    erasEl.append(era.el);

    const m = Object.assign(document.createElement('div'), { className: 'm-era', textContent: era.titel });
    m.style.setProperty('--k', era.kleur);
    m.style.left = (U(era.van) - B0) / (B1 - B0) * 100 + '%';
    m.style.width = (U(era.tot) - U(era.van)) / (B1 - B0) * 100 + '%';
    $('#miniEras').append(m);
  });
  alle.forEach(ev => {
    ev.el = document.createElement('div');
    ev.el.className = 'ev stip' + (ev.anker ? ' anker' : '') + (ev.pers ? ' persoon' : '');
    ev.el.style.setProperty('--k', ev.era.kleur);
    ev.el.style.setProperty('--d', (ev.idx / alle.length * 1.1).toFixed(2) + 's');   // van links naar rechts verschijnen, samen ruim een seconde
    ev.el.innerHTML = `<i class="steel"></i><i class="punt" title="${esc(ev.titel)} — ${esc(ev.wanneer)}"></i>
      <button class="kaart"><span class="ico">${esc(ev.icoon)}${ev.beeld ? `<img loading="lazy" alt="" src="${esc(klein(pad(ev.beeld)))}" onerror="this.remove()">` : ''}</span>
      <span class="txt"><b>${esc(ev.titel)}</b><small>${esc(ev.wanneer)}</small></span></button>`;
    ev.el.addEventListener('click', () => { if (!gesleept) { stopReis(); kies(ev); } });
    evsEl.append(ev.el);
  });

  // themafilter
  const themasEl = $('#themas');
  function zetThema(t, alleen) {                    // t = null: alles; alleen = true: uitsluitend deze tag
    if (!t || alleen) aan.clear();
    if (t) aan.has(t) ? aan.delete(t) : aan.add(t);
    lijst = alle.filter(actief);
    [...themasEl.querySelectorAll('button')].forEach(b => b.classList.toggle('actief', b.dataset.t ? aan.has(b.dataset.t) : !aan.size));
    const mt = $('#mTags');
    mt.classList.toggle('gezet', aan.size > 0);
    mt.lastChild.textContent = aan.size ? `Thema's · ${aan.size}` : `Thema's`;
    stage.classList.toggle('bev', aan.has('bevolking'));
    if (gekozen && !actief(gekozen)) sluit();
    vuil = true;
  }
  const gebruikt = themas.filter(t => alle.some(e => e.tags.includes(t.id)));
  if (gebruikt.length) {
    themasEl.innerHTML = '<button class="actief">Alles</button>' +
      gebruikt.map((t, i) => (t.groep && (!i || gebruikt[i - 1].groep !== t.groep) ? `<h6>${esc(t.groep)}</h6>` : '') + `<button data-t="${esc(t.id)}">${esc(t.icoon)} ${esc(t.naam)}<small>${alle.filter(e => e.tags.includes(t.id)).length}</small></button>`).join('');
    themasEl.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { stopReis(); zetThema(b.dataset.t || null); } });
  } else themasEl.parentNode.remove();

  // uitklapmenu's in de kop
  const sluitMenus = () => document.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.menu > button').forEach(b => b.addEventListener('click', () => {
    const m = b.parentNode, was = m.classList.contains('open');
    sluitMenus(); m.classList.toggle('open', !was);
  }));
  addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) sluitMenus(); });

  /* ================= Tekenen ================= */

  const fmtGeleden = a => a >= 1e9 ? `${a / 1e9} mld jaar geleden` : a >= 1e6 ? `${a / 1e6} mln jaar geleden` : `${a.toLocaleString('nl-NL')} jaar geleden`;
  const fmtJaar = j => j < 0 ? `${-j} v.Chr.` : j === 0 ? 'begin jaartelling' : String(j);

  function tikken() {
    const ja = jaarVan(v.o), jb = Math.min(NU, jaarVan(v.o + W / v.s));
    const gezet = []; let html = '';
    const probeer = (j, label) => {
      const x = X(j);
      if (x < -20 || x > W + 20 || gezet.some(g => Math.abs(g - x) < 120)) return;
      gezet.push(x);
      html += `<div class="tick" style="transform:translateX(${x.toFixed(1)}px)"><i></i><span>${label}</span></div>`;
    };
    const diep = m => { for (let n = 10; n >= 4; n--) { const a = m * 10 ** n; if (a <= 14e9 && a >= 2e4) probeer(NU - a, fmtGeleden(a)); } };
    const kal = stap => {
      const a = Math.max(ja, -10000);
      if ((jb - a) / stap > 600) return;
      for (let j = Math.ceil(a / stap) * stap; j <= jb; j += stap) probeer(j, fmtJaar(j));
    };
    probeer(NU, 'nu'); diep(1); kal(1000); diep(5); diep(2);
    [500, 100, 50, 10, 5, 1].forEach(kal);
    ticksEl.innerHTML = html;
  }

  function indeel() {
    const top = W < 700 ? 150 : 232;
    const nBoven = Math.max(1, Math.floor((asY - top - EERSTE - KAART_H) / RIJ) + 1);
    const nOnder = Math.max(1, Math.floor((H - asY - 44 - EERSTE - KAART_H) / RIJ) + 1);
    const banen = {};
    if (!indeel.volgorde) indeel.volgorde = [...alle].sort((a, b) => (b.anker - a.anker) || (a.pers - b.pers) || (a.jaar - b.jaar));
    const volgorde = indeel.volgorde, rustig = overzicht() && !aan.size;   // in het overzicht alleen ankerpunten als kaart
    for (const ev of volgorde) {
      const x = X(ev.jaar), half = (ev.anker ? 200 : 172) / 2 + 7;
      ev.x = x; ev.baan = null;
      if (!actief(ev) || x < -500 || x > W + 500 || (rustig && !ev.anker)) continue;
      const eerstOnder = ev.idx % 2 === 1;
      for (let k = 0; k < Math.max(nBoven, nOnder) && !ev.baan; k++) {
        for (const onder of [eerstOnder, !eerstOnder]) {
          if (k >= (onder ? nOnder : nBoven)) continue;
          const id = (onder ? 'o' : 'b') + k, bezet = banen[id] || (banen[id] = []);
          if (bezet.some(([a, b]) => x - half < b && x + half > a)) continue;
          bezet.push([x - half, x + half]);
          ev.baan = { onder, k };
          break;
        }
      }
    }
  }

  function teken() {
    stage.style.setProperty('--as', asY + 'px');

    for (const era of eras) {
      const x0 = X(era.van), x1 = X(era.tot), w = x1 - x0 - 2;
      era.el.style.transform = `translateX(${x0}px)`;
      era.el.style.width = Math.max(0, w) + 'px';
      const span = era.el.firstChild;
      span.style.display = w < 90 ? 'none' : '';
      span.style.transform = `translateX(${Math.max(0, Math.min(12 - x0, w - 150))}px)`;
    }

    indeel();
    for (const ev of alle) {
      const zicht = actief(ev) && ev.x > -300 && ev.x < W + 300;
      ev.el.style.display = zicht ? '' : 'none';
      if (!zicht) continue;
      ev.el.style.transform = `translate3d(${ev.x.toFixed(1)}px,0,0)`;
      ev.el.classList.toggle('stip', !ev.baan);
      if (ev.baan) {
        const d = EERSTE + ev.baan.k * RIJ;
        ev.el.classList.toggle('onder', ev.baan.onder);
        ev.el.style.setProperty('--len', d + 'px');
        ev.el.style.setProperty('--y', (ev.baan.onder ? d : -(d + KAART_H)) + 'px');
      }
    }

    tikken();

    // welk tijdperk staat in het midden?
    const jm = jaarVan(v.o + focusX() / v.s);
    const era = eras.find(e => jm >= e.van && jm < e.tot) || (jm < eras[0].van ? eras[0] : eras[eras.length - 1]);
    const sleutel = overzicht() ? 'alles' : era.titel;
    if (sleutel !== heroSleutel) {
      heroSleutel = sleutel;
      const o = sleutel === 'alles';
      hero.innerHTML = o
        ? `<div class="h-oog">${esc(site.ondertitel)}</div><h1>${esc(site.titel)}</h1>${md(site.intro)}`
        : `<div class="h-oog">${esc(era.vanTxt)} – ${esc(era.totTxt)} · ${era.events.length} momenten</div>
           <h1>${esc(era.icoon)} ${esc(era.titel)}</h1>${md(era.intro)}`;
      hero.style.animation = 'none'; void hero.offsetWidth; hero.style.animation = '';
      eras.forEach(e => e.chip.classList.toggle('actief', !o && e === era));
      const mt = $('#mTijd');
      mt.lastChild.textContent = o ? 'Tijdvakken' : era.titel;
      mt.classList.toggle('gezet', !o);
    }
    document.documentElement.style.setProperty('--era', era.kleur);

    if (window.Wereldbol) Wereldbol.zetTijd(overzicht() ? 0 : (NU - jm) / 1e6);
    const duur = $('#duur');
    if (gekozen && gekozen.eind) {
      const x0 = X(gekozen.jaar), x1 = X(gekozen.eind);
      duur.style.cssText = `display:block;transform:translateX(${x0}px);width:${Math.max(2, x1 - x0)}px;--k:${gekozen.era.kleur}`;
    } else duur.style.display = 'none';
    // bogen naar de kaarten waarmee de gekozen kaart verbonden is
    let bogen = '';
    if (gekozen) {
      const x0 = X(gekozen.jaar);
      for (const o of new Set([...gekozen.uit, ...gekozen.terug])) {
        if (!actief(o)) continue;
        const x1 = Math.max(-1500, Math.min(W + 1500, X(o.jaar)));
        if ((x0 < 0 && x1 < 0) || (x0 > W && x1 > W) || Math.abs(x1 - x0) < 3) continue;
        const h = Math.min(asY - 150, 16 + Math.abs(x1 - x0) * 0.22);
        bogen += `M${x0.toFixed(1)},${asY}Q${((x0 + x1) / 2).toFixed(1)},${(asY - 2 * h).toFixed(1)} ${x1.toFixed(1)},${asY}`;
      }
    }
    $('#gBogen').setAttribute('d', bogen);

    const G = grafieken[gi];
    if (G) {
      const P = G.punten, basis = H, hoog = Math.min(H - asY - 70, H * 0.3);
      const jl = Math.max(P[0].jaar, jaarVan(v.o)), jr = Math.min(P[P.length - 1].jaar, jaarVan(v.o + W / v.s));
      let d = '', dv = '';
      if (jr > jl) {
        const pts = [{ jaar: jl, n: waardeOp(G, jl) }, ...P.filter(p => p.jaar > jl && p.jaar < jr), { jaar: jr, n: waardeOp(G, jr) }];
        let hi = Math.max(...pts.map(p => p.n)), lo = G.nul ? 0 : Math.min(...pts.map(p => p.n));
        if (hi - lo < 1e-9) { hi += 1; if (!G.nul) lo -= 1; }
        const yv = n => basis - 6 - (G.nul ? 0 : hoog * 0.1) - (n - lo) / (hi - lo) * hoog * (G.nul ? 1 : 0.85);
        d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.jaar).toFixed(1)},${yv(p.n).toFixed(1)}`).join('');
        dv = `${d}L${X(jr).toFixed(1)},${basis}L${X(jl).toFixed(1)},${basis}Z`;
      }
      $('#gLijn').setAttribute('d', d); $('#gVlak').setAttribute('d', dv);
      const jt = overzicht() ? NU : jm;
      const tijd = jt >= NU - 1 ? 'nu' : NU - jt > 15000 ? fmtGeleden(rond2(NU - jt)) : 'rond ' + fmtJaar(Math.round(jt));
      const inhoud = jt >= P[0].jaar ? '≈ ' + fmtWaarde(G, waardeOp(G, jt))
        : G.soort === 'bevolking' ? 'minder dan ' + fmtBev(P[0].n) : 'geen gegevens zo ver terug';
      const html = `${esc(G.titel)} ${tijd}<br><b>${inhoud}</b>` + (grafieken.length > 1
        ? `<small>${grafieken.map((g, i) => i === gi ? '●' : '○').join('')} klik voor een andere grafiek</small>` : '');
      const tl = $('#teller'); if (tl.dataset.h !== html) { tl.dataset.h = html; tl.innerHTML = html; }
    }

    const mv = $('#miniVenster'), mw = $('#mini').clientWidth - 24;
    const ml = Math.max(0, (v.o - B0) / (B1 - B0)), mr = Math.min(1, (v.o + W / v.s - B0) / (B1 - B0));
    mv.style.left = 12 + ml * mw + 'px';
    mv.style.width = Math.max(0, mr - ml) * mw + 'px';
  }

  /* ================= Sterrenhemel ================= */

  const cv = $('#sterren'), ctx = cv.getContext('2d');
  const sterren = Array.from({ length: 240 }, () => ({
    x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.3, d: Math.random() * 0.8 + 0.2, f: Math.random() * 6.28
  }));
  const rustig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tekenSterren(t) {
    const dpr = devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const schuif = (v.o + W / 2 / v.s) * 260;
    for (const s of sterren) {
      const x = (((s.x * W - schuif * s.d) % W) + W) % W;
      ctx.globalAlpha = rustig ? 0.5 : 0.3 + 0.35 * (1 + Math.sin(t / 900 + s.f)) / 2;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x, s.y * H, s.r, 0, 6.28); ctx.fill();
    }
  }

  function meet() {
    const pasend = W === 0 || overzicht();
    W = stage.clientWidth; H = stage.clientHeight;
    asY = Math.round(H * (W < 700 ? 0.46 : 0.56));
    const rand = Math.min(120, W * 0.21);                  // ruimte links en rechts in pixels, zodat randkaarten passen
    sMin = (W - 2 * rand) / (UMAX - UMIN); U0 = UMIN - rand / sMin; U1 = UMAX + rand / sMin; sMax = sMin * 400;
    if (pasend) { v.s = sMin; v.o = U0; }
    klem();
    const dpr = devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    vuil = true;
  }

  function frame(t) {
    if (anim) {
      let p = Math.min(1, (t - anim.t0) / anim.ms);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      v.s = Math.exp(anim.l0 + (anim.l1 - anim.l0) * e - anim.sprong * Math.sin(Math.PI * e));
      v.o = anim.c0 + (anim.c1 - anim.c0) * e - anim.fx / v.s;
      klem(); vuil = true;
      if (p === 1) anim = null;
    }
    if (vuil) { teken(); vuil = false; }
    tekenSterren(t);
    requestAnimationFrame(frame);
  }

  /* ================= Verhaalpaneel ================= */

  function kies(ev) {
    if (gekozen) gekozen.el.classList.remove('gekozen');
    gekozen = ev;
    ev.el.classList.add('gekozen');
    if (!actief(ev)) zetThema(null);
    const i = lijst.indexOf(ev), vorige = lijst[i - 1], volgende = lijst[i + 1];
    const tg = ev.tags.map(id => themas.find(t => t.id === id)).filter(Boolean);
    // wie leefde er tegelijk? Bij een persoon: overlappende levens; bij een gebeurtenis: wie toen volwassen was
    const samen = (ev.pers && ev.eind
      ? alle.filter(o => o !== ev && o.pers && o.eind && o.jaar < ev.eind && o.eind > ev.jaar).map(o => ({ o,
          s: Math.min(o.eind, ev.eind) - Math.max(o.jaar, ev.jaar) + 30 * o.tags.filter(t => t !== 'personen' && ev.tags.includes(t)).length + (o.anker ? 15 : 0) }))
      : alle.filter(o => o.pers && o.eind && o.jaar + 15 <= ev.jaar && o.eind >= ev.jaar).map(o => ({ o,
          s: (o.anker ? 100 : 0) - Math.abs((o.jaar + o.eind) / 2 - ev.jaar) }))
    ).sort((a, b) => b.s - a.s).slice(0, 6).map(x => x.o);
    paneel.style.setProperty('--k', ev.era.kleur);
    paneel.style.setProperty('--reisduur', REISDUUR + 'ms');
    paneel.innerHTML = `
      <button class="p-sluit" data-a="sluit" aria-label="Sluiten">×</button>
      <div class="p-scroll">
        <div class="p-era">${esc(ev.era.icoon)} ${esc(ev.era.titel)}</div>
        ${ev.beeld ? `<img class="p-beeld" src="${esc(pad(ev.beeld))}" alt="" onerror="this.outerHTML='<div class=&quot;p-icoon&quot;>${esc(ev.icoon)}</div>'">` : `<div class="p-icoon">${esc(ev.icoon)}</div>`}
        <h2>${esc(ev.titel)}</h2>
        <div class="p-meta"><b>${esc(ev.wanneer)}</b>${ev.plaats ? ' · ' + esc(ev.plaats) : ''}</div>
        <div class="p-tekst">${md(ev.tekst)}</div>
        ${ev.terug.length ? `<div class="p-terug"><span>Ook genoemd in</span>${ev.terug.map(t =>
          `<a class="wiki" data-naar="${t.idx}" style="--k:${t.era.kleur}">${esc(t.icoon)} ${esc(t.titel)}</a>`).join('')}</div>` : ''}
        ${samen.length ? `<div class="p-terug"><span>${ev.pers ? 'Tijdgenoten' : 'Leefden toen'}</span>${samen.map(t =>
          `<a class="wiki" data-naar="${t.idx}" style="--k:${t.era.kleur}">${esc(t.icoon)} ${esc(t.titel)}</a>`).join('')}</div>` : ''}
        ${tg.length ? `<div class="p-tags">${tg.map(t => `<button data-tag="${esc(t.id)}" title="Toon alleen dit thema">${esc(t.icoon)} ${esc(t.naam)}</button>`).join('')}</div>` : ''}
        ${ev.wiki ? `<div class="p-wiki">Beeld en meer lezen: <a href="${esc(ev.wiki)}" target="_blank" rel="noopener">Wikipedia</a></div>` : ''}
        ${ev.bron ? `<div class="p-bron">🎧 Verder luisteren: ${esc(ev.bron)}</div>` : ''}
      </div>
      <div class="p-voortgang"></div>
      <div class="p-nav">
        <button data-a="vorige" ${vorige ? '' : 'disabled'}>← ${vorige ? esc(vorige.titel) : ''}</button>
        <span>${i + 1} / ${lijst.length}</span>
        <button data-a="volgende" ${volgende ? '' : 'disabled'}>${volgende ? esc(volgende.titel) : ''} →</button>
      </div>`;
    paneel.classList.add('open'); document.body.classList.add('metpaneel');
    if (window.Wereldbol) (ev.bol && ev.bol.length === 2 && !ev.bol.some(isNaN)) ? Wereldbol.kijkNaar(ev.bol[0], ev.bol[1]) : Wereldbol.kijkNaar(null);
    vlieg(U(ev.jaar), Math.max(v.s, eraS(ev.era)));
    $('#hint').classList.add('weg');
    history.replaceState(null, '', '#' + slug(ev.titel));
  }
  function sluit() {
    stopReis();
    history.replaceState(null, '', location.pathname);
    paneel.classList.remove('open'); document.body.classList.remove('metpaneel');
    if (window.Wereldbol) Wereldbol.kijkNaar(null);
    if (gekozen) gekozen.el.classList.remove('gekozen');
    gekozen = null;
  }
  const stap = d => { const e = lijst[(gekozen ? lijst.indexOf(gekozen) : -1) + d]; if (e) kies(e); };
  paneel.addEventListener('click', e => {
    const w = e.target.closest('[data-naar]'), tag = e.target.closest('[data-tag]');
    if (w) { e.preventDefault(); stopReis(); return kies(alle[+w.dataset.naar]); }
    if (tag) { stopReis(); return zetThema(tag.dataset.tag, true); }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'sluit') return sluit();
    stopReis(); stap(a === 'vorige' ? -1 : 1);
  });

  /* ================= Reis langs ankerpunten ================= */

  const reisKnop = $('#reis');
  function reisStap() {
    const ankers = lijst.filter(e => e.anker);
    const volgende = gekozen ? ankers.find(e => e.jaar > gekozen.jaar) : ankers[0];
    if (!volgende) return stopReis();
    paneel.classList.add('reis');
    kies(volgende);
    reisT = setTimeout(reisStap, REISDUUR);
  }
  function stopReis() {
    if (!reisT) return;
    clearTimeout(reisT); reisT = null;
    paneel.classList.remove('reis');
    reisKnop.classList.remove('aan'); reisKnop.textContent = '▶ Reis';
  }
  reisKnop.onclick = () => {
    if (reisT) return stopReis();
    reisKnop.classList.add('aan'); reisKnop.textContent = '❚❚ Pauze';
    if (gekozen && !lijst.some(e => e.anker && e.jaar > gekozen.jaar)) sluit(), reisKnop.classList.add('aan'), reisKnop.textContent = '❚❚ Pauze';
    reisT = 1; reisStap();
  };
  $('#alles').onclick = () => { sluit(); naarOverzicht(); };
  $('#kaartknop').onclick = () => window.Wereldbol && Wereldbol.open();
  $('#vol').onclick = () => window.Wereldbol && Wereldbol.volledigScherm();

  /* ================= Bediening ================= */

  const wijzers = new Map();
  let sleep = null, knijp = 0, gesleept = false;
  $('#teller').addEventListener('click', () => {
    if (grafieken.length < 2) return;
    gi = (gi + 1) % grafieken.length; vuil = true;
    try { localStorage.setItem('grafiek', grafieken[gi].id); } catch (e) { }
  });
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('#teller')) return;
    wijzers.set(e.pointerId, e);
    anim = null;
    if (wijzers.size === 1) sleep = { x: e.clientX, o: v.o, bezig: false };
    else if (wijzers.size === 2) { const [a, b] = [...wijzers.values()]; knijp = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); sleep = null; }
  });
  stage.addEventListener('pointermove', e => {
    if (!wijzers.has(e.pointerId)) return;
    wijzers.set(e.pointerId, e);
    if (wijzers.size === 1 && sleep) {
      const dx = e.clientX - sleep.x;
      if (!sleep.bezig && Math.abs(dx) > 4) {
        sleep.bezig = true; stopReis();
        stage.setPointerCapture(e.pointerId); stage.classList.add('sleept'); $('#hint').classList.add('weg');
      }
      if (sleep.bezig) { v.o = sleep.o - dx / v.s; klem(); vuil = true; }
    } else if (wijzers.size === 2) {
      const [a, b] = [...wijzers.values()];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (knijp) zoomOm((a.clientX + b.clientX) / 2 - stage.getBoundingClientRect().left, d / knijp);
      knijp = d;
    }
  });
  const los = e => {
    wijzers.delete(e.pointerId);
    if (sleep && sleep.bezig) { gesleept = true; setTimeout(() => gesleept = false, 60); }
    sleep = null; knijp = 0;
    stage.classList.remove('sleept');
  };
  stage.addEventListener('pointerup', los);
  stage.addEventListener('pointercancel', los);

  stage.addEventListener('wheel', e => {
    e.preventDefault();
    anim = null; stopReis(); $('#hint').classList.add('weg');
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
      zoomOm(e.clientX - stage.getBoundingClientRect().left, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    } else { v.o += e.deltaX / v.s; klem(); vuil = true; }
  }, { passive: false });

  const mini = $('#mini');
  let miniSleep = false;
  const miniNaar = e => {
    const r = mini.getBoundingClientRect();
    const u = B0 + Math.min(1, Math.max(0, (e.clientX - r.left - 12) / (r.width - 24))) * (B1 - B0);
    if (overzicht()) {
      const j = jaarVan(u), era = eras.find(x => j >= x.van && j < x.tot);
      if (era) naarEra(era);
      return;
    }
    anim = null; v.o = u - W / v.s / 2; klem(); vuil = true;
  };
  mini.addEventListener('pointerdown', e => { stopReis(); miniSleep = !overzicht(); mini.setPointerCapture(e.pointerId); miniNaar(e); });
  mini.addEventListener('pointermove', e => { if (miniSleep) miniNaar(e); });
  mini.addEventListener('pointerup', () => miniSleep = false);

  /* ================= Zoeken ================= */

  const zoek = $('#zoek'), zoekRes = $('#zoekRes');
  let treffers = [], zi = 0;
  alle.forEach(ev => {
    const th = ev.tags.map(id => (themas.find(t => t.id === id) || {}).naam || id).join(' ');
    ev.zKop = plat(ev.titel);
    ev.zAl = plat([ev.titel, ev.wanneer, ev.plaats, ev.era.titel, th, ev.bron, ev.tekst].join(' '));
  });
  function toonTreffers() {
    const q = zoek.value.trim();
    zoekRes.classList.toggle('open', !!q);
    zoekRes.innerHTML = treffers.map((ev, i) => `<button data-i="${i}" class="${i === zi ? 'op' : ''}" style="--k:${esc(ev.era.kleur)}">
      <span class="ico">${esc(ev.icoon)}</span><span><b>${esc(ev.titel)}</b><small>${esc(ev.wanneer)} · ${esc(ev.era.titel)}</small></span></button>`).join('')
      || (q ? '<p>Niets gevonden.</p>' : '');
    zoekRes.querySelector('.op')?.scrollIntoView({ block: 'nearest' });
  }
  function kiesTreffer(ev) {
    if (!ev) return;
    zoek.value = ''; treffers = []; toonTreffers(); zoek.blur();
    stopReis(); kies(ev);
  }
  zoek.addEventListener('input', () => {
    const q = plat(zoek.value.trim()), w = q.split(/\s+/).filter(Boolean);
    treffers = !w.length ? [] : alle.filter(ev => w.every(x => ev.zAl.includes(x)))
      .sort((a, b) => (b.zKop.includes(q) - a.zKop.includes(q)) || (a.jaar - b.jaar)).slice(0, 8);
    zi = 0; toonTreffers();
  });
  zoek.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') zi = Math.min(treffers.length - 1, zi + 1);
    else if (e.key === 'ArrowUp') zi = Math.max(0, zi - 1);
    else if (e.key === 'Enter') return kiesTreffer(treffers[zi]);
    else if (e.key === 'Escape') { zoek.value = ''; treffers = []; zoek.blur(); }
    else return;
    e.preventDefault(); toonTreffers();
  });
  zoekRes.addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (b) { e.preventDefault(); kiesTreffer(treffers[+b.dataset.i]); }
  });
  zoek.addEventListener('blur', () => setTimeout(() => zoekRes.classList.remove('open'), 150));
  zoek.addEventListener('focus', toonTreffers);

  addEventListener('keydown', e => {
    if (e.target === zoek) return;
    if (e.key === '/') { e.preventDefault(); zoek.focus(); return; }
    if (e.key === 'ArrowRight') { stopReis(); stap(1); }
    else if (e.key === 'ArrowLeft') { stopReis(); stap(-1); }
    else if (e.key === 'Escape') { sluitMenus(); sluit(); }
    else if (e.key === '+' || e.key === '=') zoomOm(focusX(), 1.5);
    else if (e.key === '-') zoomOm(focusX(), 1 / 1.5);
    else if (e.key === '0') naarOverzicht();
    else if (e.key === 'f' && window.Wereldbol) Wereldbol.volledigScherm();
    else return;
    e.preventDefault();
  });

  addEventListener('resize', meet);
  meet();
  requestAnimationFrame(frame);
  requestAnimationFrame(() => stage.classList.add('klaar'));
  setTimeout(() => $('#hint').classList.add('weg'), 9000);
  // deeplink: #de-val-van-rome opent die kaart (oude vorm #12 werkt ook nog)
  const h = decodeURIComponent(location.hash.slice(1));
  const start = alle.find(e => slug(e.titel) === h) || (/^\d+$/.test(h) ? alle[+h - 1] : null);
  if (start) kies(start);
})();
