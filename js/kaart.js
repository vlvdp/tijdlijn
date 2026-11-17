/* Kaart: dezelfde kaarten als op de tijdlijn, maar dan op hun plek. Getekend door MapLibre GL uit
   OpenStreetMap-gegevens (thema van OpenFreeMap). Wat de tijdlijn in beeld heeft (T.venster) bepaalt wat hier staat;
   wat hier in beeld is (T.gebied) licht op de tijdlijn op.

   Aanklikbaar: spelden en stippen (kaarten), routes, rijken en gebieden, en de verbindingsbogen van de gekozen kaart.
   De ondergrond is de wereld van nu; wegen, steden en namen van vandaag staan uit tenzij T.nu aan staat. */
import { T, zet, op, actief, NU, U, $, esc, fmtJaar, paneelVak, paneelOpen, kopOnder, raakt } from './kern.js';

const THEMA = 'https://tiles.openfreemap.org/styles/liberty';
const MODERN = new Set(['transportation', 'transportation_name', 'boundary', 'place', 'poi', 'aeroway', 'aerodrome_label', 'building', 'housenumber', 'landuse', 'park', 'water_name', 'mountain_peak']);
const LEEG = { type: 'FeatureCollection', features: [] };
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const HOEKEN = [[-180, 85.0511], [180, 85.0511], [180, -85.0511], [-180, -85.0511]];
const GEENRIJK = /hunter|gatherer|cultur|complex|paleo|nomad|peoples?\b|tribes?\b|farmers|herders|foragers|pastoral/i;   // leefwijzen, geen staten
const tint = n => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const R = Math.PI / 180;

// boog over de aardbol tussen twee plekken
function boog(a, b, n = 28) {
  const [f1, l1, f2, l2] = [a[0] * R, a[1] * R, b[0] * R, b[1] * R];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d < 1e-6) return [[a[1], a[0]], [b[1], b[0]]];
  const uit = []; let vorige = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
    const x = A * Math.cos(f1) * Math.cos(l1) + B * Math.cos(f2) * Math.cos(l2), y = A * Math.cos(f1) * Math.sin(l1) + B * Math.cos(f2) * Math.sin(l2), z = A * Math.sin(f1) + B * Math.sin(f2);
    let lon = Math.atan2(y, x) / R; const lat = Math.atan2(z, Math.hypot(x, y)) / R;
    if (vorige !== null) lon = vorige + (((lon - vorige) % 360 + 540) % 360 - 180);   // niet terugspringen bij de datumgrens
    vorige = lon; uit.push([lon, lat]);
  }
  return uit;
}

export function maakKaart(D) {
  const el = $('#kaart');
  let map = null, klaar = false, vorige = {}, markers = [], markSleutel = '', status = '', wacht = null, popup = null;
  const cache = new Map();

  // MapLibre is bijna 1 MB: pas ophalen als de kaart voor het eerst opengaat
  let bibliotheek = null;
  const haalBibliotheek = () => bibliotheek || (bibliotheek = new Promise((ok, fout) => {
    if (window.maplibregl) return ok();
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'lib/maplibre-gl.css' }));
    document.head.append(Object.assign(document.createElement('script'), { src: 'lib/maplibre-gl.js', onload: ok, onerror: () => { bibliotheek = null; fout(new Error('lib/maplibre-gl.js')); } }));
  }));
  function begin() {
    map = new maplibregl.Map({ container: el, style: THEMA, center: [20, 28], zoom: 1.3, minZoom: 0.6, maxZoom: 17, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
    map.touchZoomRotate.disableRotation(); map.keyboard.disable();
    map.on('style.load', () => { klaar = true; ondergrond(); lagen(); klikken(); vorige = {}; werkBij(); });
    map.on('moveend', meldGebied);
    map.on('moveend', () => { if (speldKeus && T.stand === 'kaart') spelden(...speldKeus); schift(); }); map.on('move', () => { if (!schiftT) schiftT = setTimeout(schift, 120); });
    map.on('movestart', () => { if (popup) sluitPopup(); });   // een melding hoort bij het beeld waarin je klikte
    map.once('load', () => { const b = el.querySelector('.maplibregl-ctrl-attrib'); if (b) { b.classList.remove('maplibregl-compact-show'); b.removeAttribute('open'); new ResizeObserver(schift).observe(b); } });   // bronvermelding begint ingeklapt
    map.on('error', e => console.warn('Kaart:', e && e.error ? e.error.message : e));
  }
  function meldGebied() {
    if (T.stand !== 'kaart') return;                       // een verborgen kaart heeft niets te melden
    let g = null;
    if (map.getZoom() >= 2.6) { const b = map.getBounds(), w = b.getWest(), o = b.getEast(); if (o - w < 300) g = [((w + 540) % 360) - 180, b.getSouth(), ((o + 540) % 360) - 180, b.getNorth()]; }
    if (JSON.stringify(g) !== JSON.stringify(T.gebied)) zet({ gebied: g }, 'kaart');
  }

  // de ondergrond: wereld van nu aan of uit
  function ondergrond() {
    for (const l of map.getStyle().layers) {
      const sl = l['source-layer'];
      if (MODERN.has(sl) || (sl === 'waterway' && l.type === 'symbol')) map.setLayoutProperty(l.id, 'visibility', T.nu ? 'visible' : 'none');
    }
  }

  function lagen() {
    const tekst = '#1c2433', halo = 'rgba(255,255,255,.92)', rond = { 'line-join': 'round', 'line-cap': 'round' };
    const bron = (id, data) => map.addSource(id, { type: 'geojson', data: data || LEEG });
    map.addSource('tl-raster', { type: 'image', url: PIXEL, coordinates: HOEKEN });
    map.addLayer({ id: 'tl-raster', type: 'raster', source: 'tl-raster', paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } });
    bron('tl-rijken');
    map.addLayer({ id: 'tl-rijken-vlak', type: 'fill', source: 'tl-rijken', paint: { 'fill-color': ['get', 'k'], 'fill-opacity': ['case', ['get', 'gekozen'], 0.72, ['get', 'vaag'], 0.16, 0.48] } });
    map.addLayer({ id: 'tl-rijken-rand', type: 'line', source: 'tl-rijken', filter: ['!', ['get', 'vaag']], paint: { 'line-color': ['get', 'r'], 'line-width': ['case', ['get', 'gekozen'], 3, 1.1], 'line-opacity': 0.9 } });
    bron('tl-wegen');
    map.addLayer({ id: 'tl-wegen', type: 'line', source: 'tl-wegen', layout: rond, paint: { 'line-color': '#b3402e', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.8, 10, 3] } });
    bron('tl-routes');
    map.addLayer({ id: 'tl-routes-rand', type: 'line', source: 'tl-routes', layout: rond, paint: { 'line-color': 'rgba(12,20,36,.8)', 'line-width': ['case', ['get', 'gekozen'], 8, 5] } });
    map.addLayer({ id: 'tl-routes', type: 'line', source: 'tl-routes', layout: rond, paint: { 'line-color': ['get', 'k'], 'line-width': ['case', ['get', 'gekozen'], 4.5, 2.6], 'line-dasharray': [2, 1.4] } });
    map.addLayer({ id: 'tl-routes-naam', type: 'symbol', source: 'tl-routes', layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'symbol-spacing': 420, 'text-offset': [0, -0.9] },
      paint: { 'text-color': ['get', 'k'], 'text-halo-color': 'rgba(12,20,36,.9)', 'text-halo-width': 1.6 } });
    bron('tl-bogen');
    map.addLayer({ id: 'tl-bogen', type: 'line', source: 'tl-bogen', layout: rond, paint: { 'line-color': '#fff', 'line-width': 1.8, 'line-dasharray': [1.5, 2], 'line-opacity': 0.95 } });
    map.addLayer({ id: 'tl-bogen-raak', type: 'line', source: 'tl-bogen', paint: { 'line-color': '#000', 'line-opacity': 0.01, 'line-width': 16 } });
    bron('tl-rijknamen');
    map.addLayer({ id: 'tl-rijknamen', type: 'symbol', source: 'tl-rijknamen',
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-transform': 'uppercase', 'text-letter-spacing': 0.14, 'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'a']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, ['interpolate', ['linear'], ['get', 'a'], 4, 8, 300, 12, 3000, 16], 6, ['interpolate', ['linear'], ['get', 'a'], 4, 13, 300, 20, 3000, 28]] },
      paint: { 'text-color': tekst, 'text-halo-color': halo, 'text-halo-width': 1.8 } });
    bron('tl-plaatsen', { type: 'FeatureCollection', features: D.plaatsen.map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { n: p.naam, v: p.van, t: p.tot, g: p.gewicht, s: p.soort } })) });
    map.addLayer({ id: 'tl-stip', type: 'circle', source: 'tl-plaatsen', paint: { 'circle-radius': ['match', ['get', 'g'], 1, 3, 2.3], 'circle-color': '#fff', 'circle-stroke-color': tekst, 'circle-stroke-width': 1.1 } });
    map.addLayer({ id: 'tl-plaats', type: 'symbol', source: 'tl-plaatsen',
      layout: { 'text-field': ['get', 'n'], 'symbol-sort-key': ['get', 'g'],
        'text-font': ['case', ['==', ['get', 's'], 'stad'], ['literal', ['Noto Sans Regular']], ['literal', ['Noto Sans Italic']]],
        'text-size': ['case', ['==', ['get', 's'], 'stad'], ['match', ['get', 'g'], 1, 12.5, 11.5], 13], 'text-letter-spacing': ['case', ['==', ['get', 's'], 'stad'], 0, 0.18],
        'text-anchor': ['case', ['==', ['get', 's'], 'stad'], 'left', 'center'], 'text-offset': ['case', ['==', ['get', 's'], 'stad'], ['literal', [0.6, 0]], ['literal', [0, 0]]] },
      paint: { 'text-color': ['match', ['get', 's'], 'water', '#1f5f8f', 'streek', '#6b4a1f', tekst], 'text-halo-color': halo, 'text-halo-width': 1.6 } });
    bron('tl-kaarten');                                   // alle kaarten van dit moment als stip; de belangrijkste krijgen een speld
    map.addLayer({ id: 'tl-kaarten', type: 'circle', source: 'tl-kaarten', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3, 6, 5.5], 'circle-color': ['get', 'k'], 'circle-stroke-color': '#0c1830', 'circle-stroke-width': 1.3 } });
  }

  // alles wat op de kaart staat is aanklikbaar
  function klikken() {
    const kies = idx => zet({ gekozen: D.kaarten[idx] }, 'kaart');
    const wijs = id => { map.on('mouseenter', id, () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', id, () => map.getCanvas().style.cursor = ''); };
    for (const id of ['tl-kaarten', 'tl-routes', 'tl-routes-rand', 'tl-bogen-raak']) { wijs(id); map.on('click', id, e => { e.originalEvent.gestopt = true; kies(e.features[0].properties.idx); }); }
    wijs('tl-rijken-vlak');
    map.on('click', e => { if (popup && !map.queryRenderedFeatures(e.point, { layers: ['tl-rijken-vlak'] }).length) sluitPopup(); });
    map.on('click', 'tl-rijken-vlak', e => {
      if (e.originalEvent.gestopt) return;
      const p = e.features[0].properties;
      if (p.idx >= 0) return kies(p.idx);
      toonPopup(e.lngLat, `<b>${esc(p.nl || p.n)}</b><small>${p.vaag ? 'leefgebied, geen staat' : 'rond ' + esc(fmtJaar(p.jaar))} · nog geen eigen kaart</small>`);   // gebied zonder eigen kaart: naam en moment
    });
  }

  /* ---------- niets over elkaar: wat er over de kaart heen staat, en wie daar plaats voor maakt ---------- */
  const lagenEl = $('#lagen');
  const vakVan = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  function hindernissen(metPopup = true) {                 // de kop, de kaartlagen, het verhaal, de bronvermelding en een melding
    const k = vakVan(el), lijst = [{ l: k.l, r: k.r, t: k.t - 9999, b: kopOnder() }];
    if (!lagenEl.hidden) lijst.push(vakVan(lagenEl));
    if (paneelOpen()) lijst.push(paneelVak());
    for (const s of ['.maplibregl-ctrl-attrib', metPopup ? '.maplibregl-popup-content' : null]) { const e = s && el.querySelector(s); if (e) lijst.push(vakVan(e)); }
    return lijst;
  }
  // Een speld die onder iets anders zou vallen (de kop, de legenda, het verhaal, een belangrijker speld) wijkt:
  // het moment blijft dan als stip op de kaart staan. De volgorde van `markers` is de volgorde van belang.
  let schiftT = null, speldKeus = null;                    // speldKeus: waaruit de spelden het laatst gekozen zijn
  function schift() {
    clearTimeout(schiftT); schiftT = null;
    if (!map || T.stand !== 'kaart' || !markers.length) return;
    const hind = hindernissen(), k = vakVan(el), staat = [];
    markers.forEach(m => m.getElement().classList.remove('weg'));
    const vakken = markers.map(m => vakVan(m.getElement()));   // eerst alles meten, dan pas wijzigen
    markers.forEach((m, i) => {
      const v = vakken[i], vrij = v.l >= k.l && v.r <= k.r && v.t >= k.t && v.b <= k.b && !hind.some(h => raakt(v, h, 2)) && !staat.some(h => raakt(v, h, 1));
      if (vrij) staat.push(v);
      m.getElement().classList.toggle('weg', !vrij);
    });
  }
  const sluitPopup = () => { if (popup) { popup.remove(); popup = null; schift(); } };
  // de melding komt op een vrije plek: boven het punt, en anders eronder of ernaast
  function toonPopup(plek, html) {
    if (popup) popup.remove();
    const hind = hindernissen(false), k = vakVan(el);
    const maak = anchor => new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'tl-popup', anchor }).setLngLat(plek).setHTML(html).addTo(map);
    const past = q => { const v = vakVan(q.getElement().querySelector('.maplibregl-popup-content')); return v.l >= k.l && v.r <= k.r && v.t >= k.t && v.b <= k.b && !hind.some(h => raakt(v, h, 2)); };
    popup = null;
    for (const anchor of ['bottom', 'top', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']) { const q = maak(anchor); if (past(q)) { popup = q; break; } q.remove(); }
    if (!popup) popup = maak();
    schift();
  }

  /* ---------- gegevens ophalen ---------- */
  function uit(url, maker) {                               // geeft de waarde, of null zolang die laadt
    const v = cache.get(url);
    if (v === undefined) { cache.set(url, null); maker().then(d => { cache.set(url, d); plan(); }).catch(e => console.warn('Kaart: ' + url, e)); return null; }
    return v;
  }
  const plaatje = url => new Promise((ok, fout) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = 720; c.height = 360; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 720, 360); ok(x.getImageData(0, 0, 720, 360).data); };
    im.onerror = () => fout(new Error(url)); im.src = url;
  });
  const json = url => fetch(url).then(r => r.json());
  // rasterkaartje (720x360, graden) omzetten naar de projectie van de kaart
  function rasterNaarKaart(a, b, f) {
    const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), im = x.createImageData(N, N), d = im.data;
    for (let y = 0; y < N; y++) {
      const lat = (2 * Math.atan(Math.exp((180 - (y + 0.5) / N * 360) * R)) - Math.PI / 2) / R, rij = Math.min(359, Math.max(0, ((90 - lat) / 180 * 360) | 0)) * 720;
      for (let xx = 0, o = y * N * 4; xx < N; xx++, o += 4) {
        const q = (rij + ((xx / N * 720) | 0)) * 4; let Rr = a[q], G = a[q + 1], B = a[q + 2], A = a[q + 3];
        if (b) { const A2 = b[q + 3]; if (A || A2) { const wa = A * (1 - f), wb = A2 * f, w = wa + wb || 1; Rr = (Rr * wa + b[q] * wb) / w; G = (G * wa + b[q + 1] * wb) / w; B = (B * wa + b[q + 2] * wb) / w; A = wa + wb; } }
        d[o] = Rr; d[o + 1] = G; d[o + 2] = B; d[o + 3] = A;
      }
    }
    x.putImageData(im, 0, 0); return c.toDataURL('image/png');
  }

  /* ---------- kaart in overeenstemming brengen met de toestand ---------- */
  const plan = () => { if (!wacht) wacht = setTimeout(() => { wacht = null; werkBij(); }, 90); };   // niet vaker dan nodig
  function werkBij() {
    if (!klaar || T.stand !== 'kaart') return;
    const vk = T.venster, jaar = vk.midden, L = D.lagen.find(l => l.id === T.laag), gk = T.gekozen;
    status = '';

    // gegevenslaag als beeld
    let rs = '';
    if (L && L.soort !== 'vlakken' && L.stappen.length && L.stappen[0].jaar !== undefined) {
      const S = L.stappen, eerste = S[0].jaar, laatste = S[S.length - 1].jaar;
      if (jaar < eerste - Math.abs(S[1] ? S[1].jaar - eerste : 0)) status = `Deze laag heeft gegevens van ${fmtJaar(eerste)} tot ${fmtJaar(laatste)}.`;
      else {
        let i = 0; while (i < S.length - 2 && S[i + 1].jaar < jaar) i++;
        const A = S[i], B = S[Math.min(i + 1, S.length - 1)], f = B.jaar === A.jaar ? 0 : Math.round(Math.min(1, Math.max(0, (jaar - A.jaar) / (B.jaar - A.jaar))) * 10) / 10;
        const ua = `content/wereld/${L.id}/${A.bestand}`, ub = `content/wereld/${L.id}/${B.bestand}`, a = uit(ua, () => plaatje(ua)), b = f > 0 ? uit(ub, () => plaatje(ub)) : null;
        if (a && (f === 0 || b)) { rs = ua + ub + f; if (rs !== vorige.raster) { map.getSource('tl-raster').updateImage({ url: rasterNaarKaart(a, b, f), coordinates: HOEKEN }); map.setPaintProperty('tl-raster', 'raster-opacity', 0.72); } }
        else rs = vorige.raster || '';
        status = `Stand rond ${fmtJaar(f < 0.5 ? A.jaar : B.jaar)}`;
      }
    }
    if (!rs && vorige.raster) map.setPaintProperty('tl-raster', 'raster-opacity', 0);
    vorige.raster = rs;

    // rijken en gebieden: de hele laag, of alleen het gebied van de gekozen kaart
    const rijkLaag = D.lagen.find(l => l.soort === 'vlakken'), alles = L && L.soort === 'vlakken', focus = !alles && gk && gk.gebied.length ? new Set(gk.gebied) : null;
    let ks = '';
    if (rijkLaag && (alles || focus)) {
      let stap = null, staten = null, url = '';
      if (focus) {                                          // gekozen rijk: de tijdstap binnen zijn levensduur die het dichtst bij het moment ligt en hem bevat
        const doel = Math.max(gk.jaar, Math.min(gk.eind || gk.jaar, jaar)), eind = gk.eind || gk.jaar;
        const rij = [...rijkLaag.stappen].sort((a, b) => ((a.jaar < gk.jaar || a.jaar > eind) - (b.jaar < gk.jaar || b.jaar > eind)) || Math.abs(a.jaar - doel) - Math.abs(b.jaar - doel)).slice(0, 8);
        for (const x of rij) {
          url = `content/wereld/${rijkLaag.id}/${x.bestand}`; staten = uit(url, () => json(url)); stap = x;
          if (!staten || staten.some(s => focus.has(s.n))) break;
        }
      } else {
        for (const x of rijkLaag.stappen) if (x.jaar <= jaar) stap = x;
        if (stap) { url = `content/wereld/${rijkLaag.id}/${stap.bestand}`; staten = uit(url, () => json(url)); }
      }
      if (!stap) status = `De rijkenkaart begint in ${fmtJaar(rijkLaag.stappen[0].jaar)}.`;
      else {
        if (alles) status = 'Grenzen rond ' + fmtJaar(stap.jaar);
        ks = url + '|' + (focus ? [...focus].join(';') : '') + '|' + (gk ? gk.idx : '');
        if (staten && ks !== vorige.rijk) {
          const vlakken = [], namen = [], gekozenNamen = gk ? new Set(gk.gebied) : new Set();
          for (const s of staten) {
            if (focus && !focus.has(s.n)) continue;
            const vaag = GEENRIJK.test(s.n), h = tint(s.o || s.n), k = D.opGebied.get(s.n), nl = (rijkLaag.namen && rijkLaag.namen[s.n]) || s.n;
            vlakken.push({ type: 'Feature', properties: { n: s.n, nl, jaar: stap.jaar, idx: k ? k.idx : -1, gekozen: gekozenNamen.has(s.n), k: vaag ? '#8a8f98' : `hsl(${h},62%,54%)`, r: `hsl(${h},60%,26%)`, vaag },
              geometry: { type: 'MultiPolygon', coordinates: s.p.map(r => { const ring = []; for (let i = 0; i < r.length; i += 2) ring.push([r[i], r[i + 1]]); return [ring]; }) } });
            if (!vaag && s.c && s.a > 3) namen.push({ type: 'Feature', properties: { n: nl, a: s.a * Math.cos(s.c[1] * R) }, geometry: { type: 'Point', coordinates: s.c } });
          }
          map.getSource('tl-rijken').setData({ type: 'FeatureCollection', features: vlakken });
          map.getSource('tl-rijknamen').setData({ type: 'FeatureCollection', features: namen });
        } else if (!staten) ks = vorige.rijk || '';
      }
    }
    if (!ks && vorige.rijk) { map.getSource('tl-rijken').setData(LEEG); map.getSource('tl-rijknamen').setData(LEEG); }
    vorige.rijk = ks;

    // wegen
    let ws = '';
    if (L && L.stappen.length && L.stappen[0].van !== undefined) {
      const stap = L.stappen.find(s => jaar >= s.van && jaar <= s.tot);
      if (!stap) status = `Geen wegenkaart voor dit moment (wel voor: ${L.stappen.map(s => s.titel).join(', ')}).`;
      else {
        const url = `content/wereld/${L.id}/${stap.bestand}`, lijnen = uit(url, () => json(url));
        status = stap.titel; ws = lijnen ? url : (vorige.weg || '');
        if (lijnen && url !== vorige.weg) map.getSource('tl-wegen').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lijnen.map(l => { const p = []; for (let i = 0; i < l.length; i += 2) p.push([l[i], l[i + 1]]); return p; }) } });
      }
    }
    if (!ws && vorige.weg) map.getSource('tl-wegen').setData(LEEG);
    vorige.weg = ws;

    // plaatsnamen van dit moment
    const j = Math.round(jaar);
    if (j !== vorige.jaar) {
      const tijd = ['all', ['<=', ['get', 'v'], j], ['>=', ['get', 't'], j]], z = ['case', ['==', ['get', 'g'], 1], 0, ['==', ['get', 'g'], 2], 3.2, 5];
      map.setFilter('tl-plaats', ['all', tijd, ['>=', ['zoom'], z]]);
      map.setFilter('tl-stip', ['all', tijd, ['==', ['get', 's'], 'stad'], ['>=', ['zoom'], z]]);
      vorige.jaar = j;
    }

    // kaarten, routes en verbindingsbogen
    const sleutel = [Math.round(U(vk.van) * 300), Math.round(U(vk.tot) * 300), [...T.tags].join(','), gk ? gk.idx : '', T.laag].join('|');
    if (sleutel !== vorige.kaarten) {
      vorige.kaarten = sleutel;
      const marge = vk.overzicht ? 0 : (vk.tot - vk.van) * 0.02;
      const inTijd = k => k.jaar <= vk.tot + marge && (k.eind || k.jaar) >= vk.van - marge;
      const zicht = D.kaarten.filter(k => actief(k) && (k === gk || inTijd(k)));
      map.getSource('tl-kaarten').setData({ type: 'FeatureCollection', features: zicht.filter(k => k.bol).map(k => ({ type: 'Feature', properties: { idx: k.idx, k: k.era.kleur }, geometry: { type: 'Point', coordinates: [k.bol[1], k.bol[0]] } })) });
      map.getSource('tl-routes').setData({ type: 'FeatureCollection', features: zicht.filter(k => k.route).map(k => {
        let lon = k.route.punten[0][1];
        return { type: 'Feature', properties: { idx: k.idx, n: k.route.naam, k: k.route.kleur, gekozen: k === gk },
          geometry: { type: 'LineString', coordinates: k.route.punten.map((p, i) => { if (i) lon += ((p[1] - k.route.punten[i - 1][1]) % 360 + 540) % 360 - 180; return [lon, p[0]]; }) } };
      }) });
      map.getSource('tl-bogen').setData({ type: 'FeatureCollection', features: gk && gk.bol ? D.buren(gk).filter(o => o.bol && actief(o) && (o.bol[0] !== gk.bol[0] || o.bol[1] !== gk.bol[1]))
        .map(o => ({ type: 'Feature', properties: { idx: o.idx }, geometry: { type: 'LineString', coordinates: boog(gk.bol, o.bol) } })) : [] });
      speldKeus = [zicht.filter(k => k.bol), vk, gk]; spelden(...speldKeus); schift();
    }
    meldStatus();
  }

  // de belangrijkste kaarten als speld; de gekozen kaart en zijn verbindingen eerst
  function spelden(zicht, vk, gk) {
    const buren = gk ? new Set(D.buren(gk)) : new Set(), um = U(vk.midden), b = map.getBounds(), w = b.getWest(), o = b.getEast();
    const inBeeld = k => k.bol[0] >= b.getSouth() && k.bol[0] <= b.getNorth() && (o - w >= 360 || ((k.bol[1] - w) % 360 + 360) % 360 <= o - w);   // wat de kaart nu toont gaat voor
    const kies = zicht.map(k => ({ k, s: k === gk ? -10 : buren.has(k) ? -5 : (k.anker ? 0 : 1) + (k.pers ? 1 : 0) + (vk.overzicht ? 0 : Math.min(1, Math.abs(U(k.jaar) - um) * 4)) + (inBeeld(k) ? 0 : 3) }))
      .sort((a, b) => a.s - b.s).slice(0, 60).map(x => x.k);
    const sleutel = kies.map(k => k.idx).join(',') + '|' + (gk ? gk.idx : '') + '|' + (T.laag === 'rijken');
    if (sleutel === markSleutel) return;
    markSleutel = sleutel;
    markers.forEach(m => m.remove()); markers = [];
    const bezet = new Map();
    for (const k of kies) {
      const b = document.createElement('button');
      b.className = 'speld' + (k.anker ? ' anker' : '') + (k === gk ? ' gekozen' : buren.has(k) ? ' buur' : '') + (T.laag === 'rijken' && k !== gk ? ' klein' : '');
      b.style.setProperty('--k', k.era.kleur); b.dataset.n = `${k.titel} · ${k.wanneer}`; b.textContent = k.icoon;
      b.addEventListener('click', e => { e.stopPropagation(); zet({ gekozen: k }, 'kaart'); });
      const plek = Math.round(k.bol[0] * 2) + ',' + Math.round(k.bol[1] * 2), n = bezet.get(plek) || 0; bezet.set(plek, n + 1);
      const hoek = n * 2.4, straal = n ? 26 + 8 * n : 0;        // kaarten op dezelfde plek waaieren uit, zonder elkaar te raken
      markers.push(new maplibregl.Marker({ element: b, offset: [Math.cos(hoek) * straal, Math.sin(hoek) * straal] }).setLngLat([k.bol[1], k.bol[0]]).addTo(map));
    }
  }

  let statusMelder = null;
  function meldStatus() {
    if (T.venster.midden < -10500) status = 'De kaart toont de kust van nu. In de ijstijd en daarvoor zag de wereld er anders uit: kijk daarvoor bij Aarde.';
    if (statusMelder) statusMelder(status);
  }

  // naar de plek van de gekozen kaart
  function kijkNaar(k) {
    if (!map || !k) return;
    // de plek komt in het vrije deel van de kaart: onder de kop, boven de kaartlagen en naast (of boven) het verhaal
    const kv = vakVan(el), p = paneelOpen() || T.gekozen || T.reis ? paneelVak() : null, boven = kopOnder() - kv.t;
    const onder = Math.max(lagenEl.hidden ? 0 : kv.b - lagenEl.getBoundingClientRect().top, p && !p.zij ? kv.b - p.t : 0);
    const lucht = Math.max(4, Math.min(26, (kv.b - kv.t - boven - onder - 60) / 4));   // op een lage kaart blijft er weinig over: dan precies in het midden
    const opvul = { top: boven + lucht, bottom: onder + lucht, left: 40, right: 40 + (p && p.zij ? Math.max(0, kv.r - p.l) : 0) };
    if (k.route) { const b = new maplibregl.LngLatBounds(); let lon = k.route.punten[0][1]; k.route.punten.forEach((p, i) => { if (i) lon += ((p[1] - k.route.punten[i - 1][1]) % 360 + 540) % 360 - 180; b.extend([lon, p[0]]); }); map.fitBounds(b, { padding: opvul, duration: 900, maxZoom: 6 }); }
    else if (k.bol) map.easeTo({ center: [k.bol[1], k.bol[0]], zoom: Math.max(map.getZoom(), k.gebied.length ? 2.6 : 3.4), padding: opvul, duration: 900 });
  }

  op((w, bron) => {
    if (T.stand !== 'kaart') return;
    if (!map) { haalBibliotheek().then(() => { if (!map) begin(); }).catch(e => console.warn('Kaart: bibliotheek niet geladen', e)); return; }
    if ('stand' in w) requestAnimationFrame(() => { map.resize(); meldGebied(); if (T.gekozen) kijkNaar(T.gekozen); });
    if ('nu' in w && klaar) ondergrond();
    if ('gekozen' in w) { if (popup) sluitPopup(); if (bron !== 'kaart' || (T.gekozen && (T.gekozen.route || T.gekozen.gebied.length))) kijkNaar(T.gekozen); }
    if ('venster' in w) plan(); else if (!('gebied' in w)) { werkBij(); requestAnimationFrame(schift); }   // daarna: het verhaal of de legenda kan veranderd zijn
  });
  new ResizeObserver(schift).observe(lagenEl);
  new ResizeObserver(() => { if (map && T.stand === 'kaart') map.resize(); }).observe(el);

  return { opStatus: fn => { statusMelder = fn; }, get map() { return map; } };
}
