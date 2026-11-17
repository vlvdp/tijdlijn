/* Kaart — de platte wereldkaart, getekend door MapLibre GL uit OpenStreetMap-gegevens.

   Ondergrond: vectortegels en thema's van OpenFreeMap (gegevens © OpenStreetMap-bijdragers, schema OpenMapTiles).
   Alles van de tijdlijn ligt er als laag overheen: rijken en staten, gegevenslagen (begroeiing, temperatuur, ...),
   wegen, routes, historische plaatsnamen en de kaarten zelf als spelden.

   De ondergrond toont de wereld van nu. Wegen, steden, grenzen en namen van vandaag staan daarom standaard uit
   (knop "Wereld van nu" zet ze aan). Vóór ongeveer 10.000 v.Chr. lag de kust anders; dan neemt de bol het over. */
window.Kaart = (function () {
  'use strict';
  const NU = new Date().getFullYear();
  const THEMAS = [['liberty', 'Kleur'], ['positron', 'Licht'], ['dark', 'Donker']];
  // lagen van de ondergrond die bij de wereld van nu horen
  const MODERN = new Set(['transportation', 'transportation_name', 'boundary', 'place', 'poi', 'aeroway', 'aerodrome_label', 'building', 'housenumber', 'landuse', 'park', 'water_name', 'mountain_peak']);
  const LEEG = { type: 'FeatureCollection', features: [] };
  const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const HOEKEN = [[-180, 85.0511], [180, 85.0511], [180, -85.0511], [-180, -85.0511]];

  let map = null, opt = {}, klaar = false, thema = 'liberty', modern = false, status = '';
  let st = { jaar: NU, laag: '', toon: { spelden: true, namen: true, water: true, routes: true } };
  let vorige = {}, markers = [], markSleutel = '', zetSleutel = '';
  const cache = new Map();
  try { thema = localStorage.getItem('kaartthema') || 'liberty'; modern = localStorage.getItem('kaartmodern') === '1'; } catch (e) { }
  if (!THEMAS.some(t => t[0] === thema)) thema = 'liberty';

  const fmtJaar = j => j < 0 ? `${Math.round(-j).toLocaleString('nl-NL')} v.Chr.` : String(Math.round(j));
  const tint = n => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
  const GEENRIJK = /hunter|gatherer|cultur|complex|paleo|nomad|peoples?\b|tribes?\b|farmers|herders|foragers|pastoral/i;

  function maak(el, opties) {
    opt = opties || {};
    map = new maplibregl.Map({
      container: el, style: `https://tiles.openfreemap.org/styles/${thema}`, center: [20, 28], zoom: 1.3, minZoom: 0.6, maxZoom: 17,
      dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true }, renderWorldCopies: true
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disable();
    map.on('style.load', opgezet);
    map.on('error', e => console.warn('Kaart:', e && e.error ? e.error.message : e));
    return map;
  }

  function opgezet() {                                  // na het laden van een thema: ondergrond opschonen en eigen lagen terugzetten
    if (!map.getStyle() || map.getSource('tl-raster')) return;
    klaar = true; ondergrond(); eigenLagen(); vorige = {}; markSleutel = ''; zetSleutel = ''; werkBij();
  }

  // de ondergrond ontdoen van (of aanvullen met) de wereld van nu
  function ondergrond() {
    for (const l of map.getStyle().layers) {
      const sl = l['source-layer'];
      const nuLaag = MODERN.has(sl) || (sl === 'waterway' && l.type === 'symbol');
      if (nuLaag) map.setLayoutProperty(l.id, 'visibility', modern ? 'visible' : 'none');
      if (sl === 'waterway' && l.type === 'line') map.setLayoutProperty(l.id, 'visibility', st.toon.water ? 'visible' : 'none');
    }
  }

  function eigenLagen() {
    const tekst = thema === 'dark' ? '#f2efe6' : '#1c2433', halo = thema === 'dark' ? 'rgba(10,14,24,.9)' : 'rgba(255,255,255,.92)';
    map.addSource('tl-raster', { type: 'image', url: PIXEL, coordinates: HOEKEN });
    map.addLayer({ id: 'tl-raster', type: 'raster', source: 'tl-raster', paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } });
    map.addSource('tl-rijken', { type: 'geojson', data: LEEG });
    map.addLayer({ id: 'tl-rijken-vlak', type: 'fill', source: 'tl-rijken', paint: { 'fill-color': ['get', 'k'], 'fill-opacity': ['case', ['get', 'vaag'], 0.16, 0.5] } });
    map.addLayer({ id: 'tl-rijken-rand', type: 'line', source: 'tl-rijken', filter: ['!', ['get', 'vaag']], paint: { 'line-color': ['get', 'r'], 'line-width': 1.1, 'line-opacity': 0.9 } });
    map.addSource('tl-wegen', { type: 'geojson', data: LEEG });
    map.addLayer({ id: 'tl-wegen', type: 'line', source: 'tl-wegen', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'k'], 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.8, 10, 3] } });
    map.addSource('tl-routes', { type: 'geojson', data: routesGeo() });
    map.addLayer({ id: 'tl-routes-rand', type: 'line', source: 'tl-routes', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': 'rgba(12,20,36,.75)', 'line-width': 5 } });
    map.addLayer({ id: 'tl-routes', type: 'line', source: 'tl-routes', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'k'], 'line-width': 2.6, 'line-dasharray': [2, 1.4] } });
    map.addLayer({ id: 'tl-routes-naam', type: 'symbol', source: 'tl-routes', layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'symbol-spacing': 420, 'text-offset': [0, -0.9] },
      paint: { 'text-color': ['get', 'k'], 'text-halo-color': 'rgba(12,20,36,.9)', 'text-halo-width': 1.6 } });
    map.addSource('tl-rijknamen', { type: 'geojson', data: LEEG });
    map.addLayer({ id: 'tl-rijknamen', type: 'symbol', source: 'tl-rijknamen',
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-transform': 'uppercase', 'text-letter-spacing': 0.14, 'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'a']],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, ['interpolate', ['linear'], ['get', 'a'], 4, 8, 300, 12, 3000, 16], 6, ['interpolate', ['linear'], ['get', 'a'], 4, 13, 300, 20, 3000, 28]] },
      paint: { 'text-color': tekst, 'text-halo-color': halo, 'text-halo-width': 1.8 } });
    map.addSource('tl-plaatsen', { type: 'geojson', data: plaatsenGeo() });
    map.addLayer({ id: 'tl-stip', type: 'circle', source: 'tl-plaatsen', filter: ['==', ['get', 's'], 'stad'],
      paint: { 'circle-radius': ['match', ['get', 'g'], 1, 3.2, 2.4], 'circle-color': '#fff', 'circle-stroke-color': '#1c2433', 'circle-stroke-width': 1.2 } });
    map.addLayer({ id: 'tl-plaats', type: 'symbol', source: 'tl-plaatsen',
      layout: { 'text-field': ['get', 'n'], 'symbol-sort-key': ['get', 'g'],
        'text-font': ['case', ['==', ['get', 's'], 'stad'], ['literal', ['Noto Sans Bold']], ['literal', ['Noto Sans Italic']]],
        'text-size': ['case', ['==', ['get', 's'], 'stad'], ['match', ['get', 'g'], 1, 13, 2, 12, 11], 13],
        'text-letter-spacing': ['case', ['==', ['get', 's'], 'stad'], 0, 0.18],
        'text-anchor': ['case', ['==', ['get', 's'], 'stad'], 'left', 'center'], 'text-offset': ['case', ['==', ['get', 's'], 'stad'], ['literal', [0.6, 0]], ['literal', [0, 0]]] },
      paint: { 'text-color': ['match', ['get', 's'], 'water', thema === 'dark' ? '#9fd0f5' : '#1f5f8f', 'streek', thema === 'dark' ? '#e9dcae' : '#6b4a1f', tekst], 'text-halo-color': halo, 'text-halo-width': 1.6 } });
  }

  function plaatsenGeo() {
    return { type: 'FeatureCollection', features: (opt.plaatsen || []).map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: { n: p.naam, v: p.van, t: p.tot, g: p.gewicht, s: p.soort } })) };
  }
  function routesGeo() {
    return { type: 'FeatureCollection', features: (opt.routes || []).filter(r => r.punten.length > 1).map(r => {
      const m = Math.max(12, (NU - r.jaar) * 0.1); let lon = r.punten[0][1];
      const lijn = r.punten.map((p, i) => { if (i) lon += ((p[1] - r.punten[i - 1][1]) % 360 + 540) % 360 - 180; return [lon, p[0]]; });   // niet terugspringen bij de datumgrens
      return { type: 'Feature', geometry: { type: 'LineString', coordinates: lijn }, properties: { n: r.naam, k: r.kleur, v: r.jaar - m, t: (r.eind || r.jaar) + m } };
    }) };
  }

  // ---- gegevens ophalen ----
  function uit(url, maker) {                             // geeft de waarde, of null zolang die laadt
    const v = cache.get(url);
    if (v === undefined) { cache.set(url, null); maker().then(d => { cache.set(url, d); vorige = {}; }).catch(e => console.warn('Kaart: ' + url, e)); return null; }
    return v;
  }
  const plaatje = url => new Promise((ok, fout) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = 720; c.height = 360; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 720, 360); ok(x.getImageData(0, 0, 720, 360).data); };
    im.onerror = () => fout(new Error(url)); im.src = url;
  });
  const json = url => fetch(url).then(r => r.json());

  // rasterkaartje (equirectangulair, 720x360) omzetten naar Mercator en als afbeelding op de kaart leggen
  function rasterNaarKaart(a, b, f) {
    const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), im = x.createImageData(N, N), d = im.data, D = Math.PI / 180;
    for (let y = 0; y < N; y++) {
      const my = 180 - (y + 0.5) / N * 360, lat = (2 * Math.atan(Math.exp(my * D)) - Math.PI / 2) / D;
      const rij = Math.min(359, Math.max(0, ((90 - lat) / 180 * 360) | 0)) * 720;
      for (let xx = 0, o = y * N * 4; xx < N; xx++, o += 4) {
        const q = (rij + ((xx / N * 720) | 0)) * 4;
        let R = a[q], G = a[q + 1], B = a[q + 2], A = a[q + 3];
        if (b) { const A2 = b[q + 3]; if (A || A2) { const wa = A * (1 - f), wb = A2 * f, w = wa + wb || 1; R = (R * wa + b[q] * wb) / w; G = (G * wa + b[q + 1] * wb) / w; B = (B * wa + b[q + 2] * wb) / w; A = wa + wb; } }
        d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = A;
      }
    }
    x.putImageData(im, 0, 0);
    return c.toDataURL('image/png');
  }

  // ---- alles in overeenstemming brengen met tijd, laag en schakelaars ----
  function werkBij() {
    if (!klaar || !map) return;
    const jaar = st.jaar, L = (opt.lagen || []).find(l => l.id === st.laag);
    status = '';

    // gegevenslaag als raster
    let rasterSleutel = '';
    if (L && L.soort !== 'vlakken' && !L.vector && L.stappen.length) {
      const S = L.stappen, eerste = S[0].jaar, laatste = S[S.length - 1].jaar;
      if (jaar < eerste - Math.abs(S[1] ? S[1].jaar - eerste : 0) || jaar > Math.max(laatste, NU)) status = `Deze laag heeft gegevens van ${fmtJaar(eerste)} tot ${fmtJaar(laatste)}.`;
      else {
        let i = 0; while (i < S.length - 2 && S[i + 1].jaar < jaar) i++;
        const A = S[i], B = S[Math.min(i + 1, S.length - 1)];
        const f = B.jaar === A.jaar ? 0 : Math.round(Math.min(1, Math.max(0, (jaar - A.jaar) / (B.jaar - A.jaar))) * 10) / 10;
        const ua = `content/wereld/${L.id}/${A.bestand}`, ub = `content/wereld/${L.id}/${B.bestand}`;
        const a = uit(ua, () => plaatje(ua)), b = f > 0 ? uit(ub, () => plaatje(ub)) : null;
        if (a && (f === 0 || b)) {
          rasterSleutel = ua + ub + f;
          if (rasterSleutel !== vorige.raster) { map.getSource('tl-raster').updateImage({ url: rasterNaarKaart(a, b, f), coordinates: HOEKEN }); map.setPaintProperty('tl-raster', 'raster-opacity', 0.72); }
        } else rasterSleutel = vorige.raster || '';
      }
    }
    if (!rasterSleutel && vorige.raster) map.setPaintProperty('tl-raster', 'raster-opacity', 0);
    vorige.raster = rasterSleutel;

    // rijken en staten
    let rijkSleutel = '';
    if (L && L.soort === 'vlakken') {
      let stap = null; for (const x of L.stappen) if (x.jaar <= jaar) stap = x;
      if (!stap) status = `Deze laag begint in ${fmtJaar(L.stappen[0].jaar)}.`;
      else {
        const url = `content/wereld/${L.id}/${stap.bestand}`, staten = uit(url, () => json(url));
        status = 'Grenzen rond ' + fmtJaar(stap.jaar);
        if (staten) {
          rijkSleutel = url;
          if (url !== vorige.rijk) {
            const vlakken = [], namen = [];
            for (const s of staten) {
              const vaag = GEENRIJK.test(s.n), h = tint(s.o || s.n);
              vlakken.push({ type: 'Feature', properties: { k: vaag ? '#8a8f98' : `hsl(${h},62%,54%)`, r: `hsl(${h},60%,26%)`, vaag },
                geometry: { type: 'MultiPolygon', coordinates: s.p.map(r => { const ring = []; for (let i = 0; i < r.length; i += 2) ring.push([r[i], r[i + 1]]); return [ring]; }) } });
              if (!vaag && s.c && s.a > 3) namen.push({ type: 'Feature', properties: { n: (L.namen && L.namen[s.n]) || s.n, a: s.a * Math.cos(s.c[1] * Math.PI / 180) }, geometry: { type: 'Point', coordinates: s.c } });
            }
            map.getSource('tl-rijken').setData({ type: 'FeatureCollection', features: vlakken });
            map.getSource('tl-rijknamen').setData({ type: 'FeatureCollection', features: namen });
          }
        } else rijkSleutel = vorige.rijk || '';
      }
    }
    if (!rijkSleutel && vorige.rijk) { map.getSource('tl-rijken').setData(LEEG); map.getSource('tl-rijknamen').setData(LEEG); }
    vorige.rijk = rijkSleutel;

    // wegen
    let wegSleutel = '';
    if (L && L.vector) {
      const stap = L.stappen.find(s => jaar >= s.van && jaar <= s.tot);
      if (!stap) status = `Geen wegenkaart voor dit moment (wel voor: ${L.stappen.map(s => s.titel).join(', ')}).`;
      else {
        const url = `content/wereld/${L.id}/${stap.bestand}`, lijnen = uit(url, () => json(url));
        status = stap.titel;
        if (lijnen) {
          wegSleutel = url;
          if (url !== vorige.weg) map.getSource('tl-wegen').setData({ type: 'Feature', properties: { k: thema === 'dark' ? stap.kleur || '#ffcf6b' : '#b3402e' },
            geometry: { type: 'MultiLineString', coordinates: lijnen.map(l => { const p = []; for (let i = 0; i < l.length; i += 2) p.push([l[i], l[i + 1]]); return p; }) } });
        } else wegSleutel = vorige.weg || '';
      }
    }
    if (!wegSleutel && vorige.weg) map.getSource('tl-wegen').setData(LEEG);
    vorige.weg = wegSleutel;

    // namen en routes van dit moment
    const j = Math.round(jaar), tijd = ['all', ['<=', ['get', 'v'], j], ['>=', ['get', 't'], j]];
    if (j !== vorige.jaar || st.toon.namen !== vorige.namen || st.toon.routes !== vorige.routes || st.toon.water !== vorige.water) {
      const z = ['case', ['==', ['get', 'g'], 1], 0, ['==', ['get', 'g'], 2], 3.2, 5];
      map.setFilter('tl-plaats', ['all', tijd, ['>=', ['zoom'], z]]);
      map.setFilter('tl-stip', ['all', tijd, ['==', ['get', 's'], 'stad'], ['>=', ['zoom'], z]]);
      for (const id of ['tl-routes', 'tl-routes-rand', 'tl-routes-naam']) map.setFilter(id, tijd);
      for (const id of ['tl-plaats', 'tl-stip']) map.setLayoutProperty(id, 'visibility', st.toon.namen ? 'visible' : 'none');
      for (const id of ['tl-routes', 'tl-routes-rand', 'tl-routes-naam']) map.setLayoutProperty(id, 'visibility', st.toon.routes ? 'visible' : 'none');
      if (st.toon.water !== vorige.water) ondergrond();
      vorige.jaar = j; vorige.namen = st.toon.namen; vorige.routes = st.toon.routes; vorige.water = st.toon.water;
    }
    spelden(jaar);
  }

  // de kaarten van dit moment als spelden
  function spelden(jaar) {
    const lijst = st.toon.spelden && opt.kaarten ? opt.kaarten() : [];
    const u = j => -Math.log10(4 + Math.max(0, NU - j)), nuU = u(jaar);
    const sleutelTijd = Math.round(nuU * 300) + '|' + lijst.length + '|' + st.laag;
    if (sleutelTijd === vorige.speldTijd) return;
    vorige.speldTijd = sleutelTijd;
    const kies = lijst.filter(e => e.bol && e.bol.length === 2 && !isNaN(e.bol[0]) && !isNaN(e.bol[1])).map(e => {
      const afstand = Math.abs(u(e.jaar) - nuU), leeft = e.eind && e.jaar <= jaar && jaar <= e.eind;
      return (afstand < 0.07 || leeft) ? { e, s: (e.anker ? 0 : 1) + (e.pers ? 1 : 0) + Math.min(1, afstand * 6) } : null;
    }).filter(Boolean).sort((a, b) => a.s - b.s).slice(0, 70).map(x => x.e);
    const sleutel = kies.map(e => e.idx).join(',') + '|' + (st.laag === 'rijken');
    if (sleutel === markSleutel) return;
    markSleutel = sleutel;
    markers.forEach(m => m.remove()); markers = [];
    const bezet = new Map();
    for (const e of kies) {
      const k = document.createElement('button');
      k.className = 'speld' + (e.anker ? ' anker' : '') + (st.laag === 'rijken' ? ' klein' : '');
      k.style.setProperty('--k', e.era.kleur); k.dataset.n = `${e.titel} · ${e.wanneer}`; k.dataset.i = e.idx; k.textContent = e.icoon;
      k.addEventListener('click', ev => { ev.stopPropagation(); if (opt.opKlik) opt.opKlik(e.idx); });
      const plek = Math.round(e.bol[0] * 2) + ',' + Math.round(e.bol[1] * 2), n = bezet.get(plek) || 0; bezet.set(plek, n + 1);
      const hoek = n * 2.4, straal = n ? 16 + 5 * n : 0;                  // kaarten op dezelfde plek waaieren uit
      markers.push(new maplibregl.Marker({ element: k, offset: [Math.cos(hoek) * straal, Math.sin(hoek) * straal] }).setLngLat([e.bol[1], e.bol[0]]).addTo(map));
    }
  }

  return {
    maak,
    zet(nieuw) {                                        // { jaar, laag, toon }
      const k = Math.round(nieuw.jaar * 2) / 2 + '|' + nieuw.laag + '|' + JSON.stringify(nieuw.toon);
      if (k === zetSleutel && vorige.gezet) return;       // niets veranderd en alle gegevens zijn binnen
      zetSleutel = k; st = { jaar: nieuw.jaar, laag: nieuw.laag, toon: Object.assign({}, nieuw.toon) };
      werkBij(); vorige.gezet = true;
    },
    ververs() { vorige.gezet = false; if (map) map.resize(); },
    kijkNaar(lat, lon) { if (map) map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 3.2), duration: 900 }); },
    zoom(d) { if (map) map.easeTo({ zoom: map.getZoom() + d, duration: 300 }); },
    status: () => status,
    themas: THEMAS,
    get thema() { return thema; },
    zetThema(t) { thema = t; klaar = false; markSleutel = ''; try { localStorage.setItem('kaartthema', t); } catch (e) { } if (map) { map.setStyle(`https://tiles.openfreemap.org/styles/${t}`, { diff: false }); map.once('idle', opgezet); } },
    get modern() { return modern; },
    zetModern(aan) { modern = aan; try { localStorage.setItem('kaartmodern', aan ? '1' : '0'); } catch (e) { } if (klaar) ondergrond(); },
    get map() { return map; }
  };
})();
