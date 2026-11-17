/* Wereldbol — draaiende aarde die meeverandert met de tijd.

   Twee tekenwijzen:
   - ouder dan 6 miljoen jaar: gereconstrueerde kustlijnen (content/wereld/kustlijnen.json, GPlates, Merdith e.a. 2021)
   - jonger: de huidige hoogte- en dieptekaart (content/wereld/relief.png, ETOPO5) met een zeespiegel die meebeweegt,
     zodat drooggevallen land (Doggerland, Beringia) en de opgedroogde Middellandse Zee zichtbaar worden.
   Daaroverheen een kaartlaag naar keuze uit content/wereld/<laag>/index.json (begroeiing, temperatuur, wegen, ...).
   IJskappen zijn schematisch. Teksten komen uit content/wereld.md (via app.js). */
window.Wereldbol = (function () {
  'use strict';
  const D = Math.PI / 180, TW = 1440, TH = 720, NU = new Date().getFullYear(), MIN = 1e-5;
  let el, cv, ctx, maat = 0, pix = 0, schaal = 1;
  let snaps = null, rijen = [], zeeTabel = null;
  let ma = 0, doelMa = 0, lon0 = 10, lat0 = 18, doelLon = null, doelLat = 18, rustTot = 0, groot = false;
  let s0 = Math.sin(lat0 * D), c0 = Math.cos(lat0 * D);
  let sleep = null, speel = false, laatste = 0;
  let relief = null, tex = null, texSleutel = '', beeld = null, opzoek = null, status = '';
  const lagen = [], cache = new Map();
  let laag = '', zoom = 1, echtIjs = false, wegen = null, wegKleur = '#ffcf6b', balk = null;
  const vingers = new Map();
  // de platte kaart staat in kaart.js; hier alleen of hij gekozen is
  let plat = true;
  let merk = null, mcv, mctx, mData = null, kaartGemaakt = false, kaartVers = true, kaartDoel = null, kaartOpties = {};            // minikaartje in de hoek + plek van de gekozen kaart
  let rijkLabels = null, tijdperken = [], opSluit = null, tijdGewijzigd = false;
  const toon = { spelden: true, namen: true, water: true, routes: true };
  try { Object.assign(toon, JSON.parse(localStorage.getItem('kaarttoon') || '{}')); } catch (e) { }

  /* ---------- laden ---------- */
  async function laadKust() {
    try {
      const j = await (await fetch('content/wereld/kustlijnen.json')).json();
      snaps = j.map(s => ({
        t: s.t,
        r: s.r.map(f => {
          const n = f.length / 2, a = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) { const lat = f[2 * i + 1] * D; a[3 * i] = f[2 * i] * D; a[3 * i + 1] = Math.sin(lat); a[3 * i + 2] = Math.cos(lat); }
          return a;
        })
      })).sort((a, b) => a.t - b.t);
    } catch (e) { console.warn('Wereldbol: kustlijnen niet geladen', e); }
  }
  function plaatje(url, w, h) {                       // -> Promise<Uint8ClampedArray> (RGBA, w x h)
    return new Promise((ok, fout) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(im, 0, 0, w, h); ok(x.getImageData(0, 0, w, h).data);
      };
      im.onerror = () => fout(new Error(url));
      im.src = url;
    });
  }
  async function laadRelief() {
    try {
      const d = await plaatje('content/wereld/relief.png', TW, TH);
      const h = new Int16Array(TW * TH), med = new Uint8Array(TW * TH);
      for (let i = 0, j = 0; i < h.length; i++, j += 4) { h[i] = ((d[j] << 8) | d[j + 1]) - 11000; med[i] = d[j + 2] > 127 ? 1 : 0; }
      relief = { h, med }; tex = new Uint8ClampedArray(TW * TH * 4); texSleutel = '';
    } catch (e) { console.warn('Wereldbol: relief niet geladen', e); }
  }
  async function laadLagen(ids) {
    for (const id of ids) {
      try {
        const r = await fetch(`content/wereld/${id}/index.json`, { cache: 'no-store' });
        if (!r.ok) continue;
        const L = await r.json();
        L.id = id; L.vector = L.soort !== 'vlakken' && L.stappen.length > 0 && L.stappen[0].van !== undefined;
        lagen.push(L);
      } catch (e) { /* laag ontbreekt: overslaan */ }
    }
    tekenKiezer();
  }
  function uitCache(url, maker) {                     // geeft data, of null zolang het laadt
    const v = cache.get(url);
    if (v === undefined) {
      cache.set(url, null);
      maker().then(d => { cache.set(url, d); texSleutel = ''; if (cache.size > 30) cache.delete(cache.keys().next().value); })
        .catch(e => console.warn('Wereldbol: laag niet geladen', e));
      return null;
    }
    return v;
  }
  const tint = n => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
  const GEENRIJK = /hunter|gatherer|cultur|nomad|peoples?\b|tribes?\b|farmers|herders|foragers|pastoral/i;   // leefwijzen, geen staten
  async function rijkenRaster(url, L) {                // staten als gekleurde vlakken + labelpunten
    const staten = await (await fetch(url)).json();
    const c = document.createElement('canvas'); c.width = TW; c.height = TH;
    const x = c.getContext('2d', { willReadFrequently: true });
    const labels = [];
    for (const st of staten) {
      const vaag = GEENRIJK.test(st.n), h = tint(st.o || st.n);
      x.beginPath();
      for (const r of st.p) {
        for (let i = 0; i < r.length; i += 2) { const px = (r[i] + 180) / 360 * TW, py = (90 - r[i + 1]) / 180 * TH; if (i) x.lineTo(px, py); else x.moveTo(px, py); }
        x.closePath();
      }
      x.fillStyle = `hsla(${h},${vaag ? 15 : 60}%,${vaag ? 50 : 56}%,${vaag ? 0.22 : 0.74})`; x.fill();
      if (!vaag) { x.strokeStyle = `hsla(${h},60%,26%,0.95)`; x.lineWidth = 1; x.stroke(); }
      if (!vaag && st.c && st.a > 3) labels.push({ n: (L.namen && L.namen[st.n]) || st.n, lon: st.c[0], lat: st.c[1], a: st.a * Math.cos(st.c[1] * D), h });
    }
    return { data: x.getImageData(0, 0, TW, TH).data, labels: labels.sort((a, b) => b.a - a.a) };
  }
  async function wegenLijnen(url) {                   // -> lijnen als [lon(rad), sin(lat), cos(lat), ...]
    const lijnen = await (await fetch(url)).json();
    return lijnen.map(l => {
      const n = l.length / 2, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const lat = l[2 * i + 1] * D; a[3 * i] = l[2 * i] * D; a[3 * i + 1] = Math.sin(lat); a[3 * i + 2] = Math.cos(lat); }
      return a;
    });
  }

  /* ---------- zeespiegel en ijs (schematisch buiten de tabel) ---------- */
  function ijstijd(y) {                               // hoeveel landijs op het noorden (0..1), y = jaren geleden
    if (y < 11700) return 0;
    if (y < 19000) return (y - 11700) / 7300;
    if (y < 26000) return 1;
    if (y < 115000) return 1 - 0.65 * (y - 26000) / 89000;
    if (y < 130000) return 0.35 * (130000 - y) / 15000;
    if (y < 1e6) return 0.5 + 0.5 * Math.cos(2 * Math.PI * (y - 140000) / 100000);
    if (y < 2.6e6) return 0.3 + 0.3 * Math.cos(2 * Math.PI * y / 41000);
    return 0;
  }
  function zeeNiveau(m) {                             // meters ten opzichte van nu
    const jaar = NU - m * 1e6, P = zeeTabel;
    if (P && jaar >= P[0].jaar) {
      if (jaar >= P[P.length - 1].jaar) return P[P.length - 1].n;
      let i = 1; while (P[i].jaar < jaar) i++;
      const a = P[i - 1], b = P[i];
      return a.n + (b.n - a.n) * (jaar - a.jaar) / (b.jaar - a.jaar);
    }
    if (m < 2.6) return -120 * ijstijd(m * 1e6);
    return m < 5.33 ? 15 : 0;
  }
  function medNiveau(m, zee) {                        // Middellandse Zee: opgedroogd 5,97–5,33 miljoen jaar geleden
    if (m > 5.33 && m < 5.97) return -1500 * Math.min(1, (5.97 - m) / 0.07, (m - 5.33) / 0.004);
    return zee;
  }
  function kap(lat, lon, r) {
    const n = 90, a = new Float32Array(n * 3), f1 = lat * D, l1 = lon * D, rr = r * D;
    for (let i = 0; i < n; i++) {
      const b = i / n * 2 * Math.PI;
      const sf = Math.sin(f1) * Math.cos(rr) + Math.cos(f1) * Math.sin(rr) * Math.cos(b);
      a[3 * i] = l1 + Math.atan2(Math.sin(b) * Math.sin(rr) * Math.cos(f1), Math.cos(rr) - Math.sin(f1) * sf);
      a[3 * i + 1] = sf; a[3 * i + 2] = Math.sqrt(Math.max(0, 1 - sf * sf));
    }
    return a;
  }
  function ijsRingen(m, raster) {
    const r = [], g = ijstijd(m * 1e6);
    if (!raster && m < 34) r.push(kap(-90, 0, m < 14 ? 22 : 17));     // Antarctica (in de rasterstand zit het in de kaart)
    if (m < 3) r.push(kap(73, -41, 8));                               // Groenland
    if (g > 0.05) [[62, -88, 24], [56, -128, 9], [64, 22, 15], [56, -4, 5], [76, 55, 10], [-48, -73, 6], [46.5, 10, 2.5]]
      .forEach(([la, lo, rad]) => r.push(kap(la, lo, rad * g)));
    if (m > 265 && m < 335) r.push(kap(-90, 0, 32 * Math.sin(Math.PI * (m - 265) / 70)));
    if (m > 442 && m < 448) r.push(kap(-90, 0, 26));
    return r;
  }

  /* ---------- rasterkaart opbouwen ---------- */
  const LAND = (() => {                                // kleur naar hoogte, per 10 meter
    const stops = [[0, [98, 148, 86]], [300, [128, 160, 96]], [1000, [170, 162, 112]], [2500, [158, 130, 104]], [4500, [200, 196, 196]], [7000, [246, 246, 250]]];
    const lut = new Uint8Array(701 * 3);
    for (let k = 0; k <= 700; k++) {
      const e = k * 10; let i = 1; while (i < stops.length - 1 && stops[i][0] < e) i++;
      const [e0, a] = stops[i - 1], [e1, b] = stops[i], f = Math.min(1, (e - e0) / (e1 - e0));
      for (let c = 0; c < 3; c++) lut[k * 3 + c] = a[c] + (b[c] - a[c]) * f;
    }
    return lut;
  })();
  const fmtJaar = j => j < 0 ? `${Math.round(-j).toLocaleString('nl-NL')} v.Chr.` : String(Math.round(j));

  function kiesOverlay(jaar) {
    status = ''; echtIjs = false; wegen = null; rijkLabels = null;
    let L = lagen.find(l => l.id === laag), alleenIjs = false;
    if (!L) {                                           // geen laag gekozen: toon wel het landijs uit de begroeiingsdata
      L = lagen.find(l => l.id === 'begroeiing'); alleenIjs = true;
      if (!L) return null;
    }
    if (L.soort === 'vlakken') {
      let st = null; for (const x of L.stappen) if (x.jaar <= jaar) st = x;
      if (!st) { status = `Deze laag begint in ${fmtJaar(L.stappen[0].jaar)}.`; return null; }
      const url = `content/wereld/${L.id}/${st.bestand}`;
      const r = uitCache(url, () => rijkenRaster(url, L));
      rijkLabels = r ? r.labels : null; status = 'Grenzen rond ' + fmtJaar(st.jaar);
      return r ? { a: r.data, b: null, f: 0, deel: 1, sleutel: url } : null;
    }
    if (L.vector) {
      const s = L.stappen.find(s => jaar >= s.van && jaar <= s.tot);
      if (!s) { status = `Geen wegenkaart voor dit moment (wel voor: ${L.stappen.map(s => s.titel).join(', ')}).`; return null; }
      const url = `content/wereld/${L.id}/${s.bestand}`;
      wegen = uitCache(url, () => wegenLijnen(url)); wegKleur = s.kleur || '#ffcf6b';
      status = s.titel;
      return null;
    }
    const S = L.stappen, eerste = S[0].jaar, laatsteJ = S[S.length - 1].jaar;
    if (jaar < eerste - Math.abs(S[1] ? S[1].jaar - eerste : 0) || jaar > Math.max(laatsteJ, NU)) {
      if (!alleenIjs) status = `Deze laag heeft gegevens van ${fmtJaar(eerste)} tot ${fmtJaar(laatsteJ)}.`;
      return null;
    }
    let i = 0; while (i < S.length - 2 && S[i + 1].jaar < jaar) i++;
    const A = S[i], B = S[Math.min(i + 1, S.length - 1)];
    let f = B.jaar === A.jaar ? 0 : Math.min(1, Math.max(0, (jaar - A.jaar) / (B.jaar - A.jaar)));
    f = Math.round(f * 20) / 20;
    const ua = `content/wereld/${L.id}/${A.bestand}`, ub = `content/wereld/${L.id}/${B.bestand}`;
    const a = uitCache(ua, () => plaatje(ua, 720, 360)), b = f > 0 ? uitCache(ub, () => plaatje(ub, 720, 360)) : null;
    if (!a || (f > 0 && !b)) return null;
    echtIjs = alleenIjs || L.id === 'begroeiing';
    return { a, b, f, deel: 2, alleenIjs, sleutel: ua + ub + f + alleenIjs };
  }

  function bepaal() {                                   // zeespiegel en kaartlaag van dit moment
    const jaar = NU - ma * 1e6;
    const zee = Math.round(zeeNiveau(ma) / 2) * 2, med = Math.round(medNiveau(ma, zee) / 10) * 10;
    const ov = kiesOverlay(jaar);
    return { jaar, zee, med, ov, sleutel: zee + '|' + med + '|' + laag + '|' + (ov ? ov.sleutel : '') };
  }
  function bouwTex() {
    const { zee, med, ov, sleutel } = bepaal();
    if (sleutel === texSleutel) return;
    texSleutel = sleutel;
    const h = relief.h, m = relief.med, t = tex, zuid = TW * 600;       // onder 60°Z: Antarctisch ijs
    let i = 0, j = 0;
    for (let rij = 0; rij < TH; rij++) {
      for (let kol = 0; kol < TW; kol++, i++, j += 4) {
        const e = h[i], sl = m[i] ? med : zee;
        let r, g, b;
        if (e < sl) {                                                   // water
          const k = Math.sqrt(Math.min(1, (sl - e) / 5000));
          r = 52 - 40 * k; g = 124 - 92 * k; b = 178 - 108 * k;
        } else if (e < 0) {                                             // drooggevallen zeebodem
          if (m[i] && med < -100) { r = 216; g = 206; b = 176; } else { r = 182; g = 184; b = 122; }
        } else if (i >= zuid) { r = 240; g = 244; b = 248; }
        else { const k = Math.min(700, (e / 10) | 0) * 3; r = LAND[k]; g = LAND[k + 1]; b = LAND[k + 2]; }
        if (ov) {
          const o = ov.deel === 2 ? ((rij >> 1) * 720 + (kol >> 1)) * 4 : j;
          let R = ov.a[o], G = ov.a[o + 1], B = ov.a[o + 2], A = ov.a[o + 3];
          if (ov.b) { const f = ov.f, g1 = 1 - f; const A2 = ov.b[o + 3];
            if (A2 || A) { const wa = A * g1, wb = A2 * f, w = wa + wb || 1;
              R = (R * wa + ov.b[o] * wb) / w; G = (G * wa + ov.b[o + 1] * wb) / w; B = (B * wa + ov.b[o + 2] * wb) / w; A = wa + wb; } }
          if (ov.alleenIjs && (R < 235 || G < 235 || B < 235)) A = 0;
          if (A) { const al = A / 255 * 0.92; r += (R - r) * al; g += (G - g) * al; b += (B - b) * al; }
        }
        t[j] = r; t[j + 1] = g; t[j + 2] = b; t[j + 3] = 255;
      }
    }
  }

  function bouwOpzoek() {                              // per schermpixel: welke kaartrij en lengte-afwijking
    const n = pix, R = (n / 2 - 6 * schaal) * zoom, cx = n / 2, cy = n / 2;
    const idx = [], rij = [], kol = [], licht = [];
    for (let py = 0; py < n; py++) {
      for (let px = 0; px < n; px++) {
        const x = (px + 0.5 - cx) / R, y = (cy - py - 0.5) / R, r2 = x * x + y * y;
        if (r2 > 1) continue;
        const z = Math.sqrt(1 - r2);
        const lat = Math.asin(Math.max(-1, Math.min(1, z * s0 + y * c0)));
        const lon = Math.atan2(x, z * c0 - y * s0);
        idx.push(py * n + px);
        rij.push(Math.min(TH - 1, Math.max(0, ((90 - lat / D) / 180 * TH) | 0)) * TW);
        kol.push(lon / D / 360 * TW);
        const glans = Math.max(0, 1 - Math.hypot(x + 0.38, y - 0.42) * 1.1);
        licht.push(Math.round(256 * Math.min(1.12, (0.42 + 0.58 * Math.pow(z, 0.6)) * (1 + 0.16 * glans))));
      }
    }
    opzoek = { pix: n, lat: lat0, zoom, idx: Int32Array.from(idx), rij: Int32Array.from(rij), kol: Float32Array.from(kol), licht: Uint16Array.from(licht) };
    beeld = ctx.createImageData(n, n);
  }

  /* ---------- tekenen ---------- */
  function pad(ringen, R, cx, cy) {
    const l0 = lon0 * D;
    ctx.beginPath();
    for (const a of ringen) {
      const n = a.length / 3;
      let zicht = false;
      for (let i = 0; i < n && !zicht; i += 4) if (s0 * a[3 * i + 1] + c0 * a[3 * i + 2] * Math.cos(a[3 * i] - l0) > 0) zicht = true;
      if (!zicht) continue;
      for (let i = 0; i < n; i++) {
        const l = a[3 * i] - l0, sf = a[3 * i + 1], cf = a[3 * i + 2], cl = Math.cos(l);
        let x = cf * Math.sin(l), y = c0 * sf - s0 * cf * cl;
        if (s0 * sf + c0 * cf * cl < 0) { const m = Math.hypot(x, y) || 1; x /= m; y /= m; }
        if (i) ctx.lineTo(cx + R * x, cy - R * y); else ctx.moveTo(cx + R * x, cy - R * y);
      }
      ctx.closePath();
    }
  }

  function teken() {
    const R = (maat / 2 - 6) * zoom, cx = maat / 2, cy = maat / 2;
    const raster = ma <= 6 && relief;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pix, pix);
    if (raster) {
      bouwTex();
      if (!opzoek || opzoek.pix !== pix || opzoek.lat !== lat0 || opzoek.zoom !== zoom) bouwOpzoek();
      const { idx, rij, kol, licht } = opzoek, uit = beeld.data, t = tex, n = idx.length;
      const schuif = (lon0 + 180) / 360 * TW;
      for (let k = 0; k < n; k++) {
        let c = kol[k] + schuif; c -= TW * Math.floor(c / TW);
        const s = (rij[k] + (c | 0)) * 4, o = idx[k] * 4, L = licht[k];
        uit[o] = t[s] * L >> 8; uit[o + 1] = t[s + 1] * L >> 8; uit[o + 2] = t[s + 2] * L >> 8; uit[o + 3] = 255;
      }
      ctx.putImageData(beeld, 0, 0);
    }
    ctx.setTransform(schaal, 0, 0, schaal, 0, 0);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7);
    if (!raster) {
      const oud = ma > 4000;
      const zee = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      if (oud) { zee.addColorStop(0, '#ffb35c'); zee.addColorStop(1, '#7a1d0c'); }
      else { zee.addColorStop(0, '#2f6fa8'); zee.addColorStop(1, '#0c2444'); }
      ctx.fillStyle = zee; ctx.fill(); ctx.clip();
      if (snaps && !oud) {
        const m = Math.min(ma, 540);
        let i = 0; while (i < snaps.length - 2 && snaps[i + 1].t < m) i++;
        const a = snaps[i], b = snaps[i + 1], f = Math.min(1, Math.max(0, (m - a.t) / (b.t - a.t)));
        const vaag = ma > 540 ? 0.3 : 1;
        ctx.fillStyle = '#6f9a5b';
        if (f < 0.999) { ctx.globalAlpha = (1 - f) * vaag; pad(a.r, R, cx, cy); ctx.fill(); }
        if (f > 0.001) { ctx.globalAlpha = f * vaag; pad(b.r, R, cx, cy); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      const schaduw = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.2, cx, cy, R * 1.02);
      schaduw.addColorStop(0, 'rgba(255,255,255,.14)'); schaduw.addColorStop(0.6, 'rgba(0,0,0,0)'); schaduw.addColorStop(1, 'rgba(0,0,10,.6)');
      ctx.fillStyle = schaduw; ctx.fillRect(0, 0, maat, maat);
      if (laag) status = 'Kaartlagen zijn er alleen voor de recente tijd; zo ver terug zijn er alleen kustlijnen.';
    } else ctx.clip();
    if (!raster || (!echtIjs && !laag)) {                              // schematisch ijs alleen waar geen gegevens zijn
      ctx.globalAlpha = 0.9; ctx.fillStyle = '#f4f8fc';
      pad(ijsRingen(ma, raster), R, cx, cy); ctx.fill(); ctx.globalAlpha = 1;
    }
    if (raster && wegen) {                                             // wegen als scherpe lijnen
      const l0 = lon0 * D;
      ctx.beginPath();
      for (const a of wegen) {
        let pen = false;
        for (let i = 0, n = a.length / 3; i < n; i++) {
          const l = a[3 * i] - l0, sf = a[3 * i + 1], cf = a[3 * i + 2], cl = Math.cos(l);
          if (s0 * sf + c0 * cf * cl < 0.02) { pen = false; continue; }
          const x = cx + R * cf * Math.sin(l), y = cy - R * (c0 * sf - s0 * cf * cl);
          if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          pen = true;
        }
      }
      ctx.strokeStyle = wegKleur; ctx.lineWidth = groot ? Math.min(2.2, 0.9 + zoom * 0.25) : 0.6; ctx.lineJoin = 'round'; ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, R + 0.5, 0, 7);
    ctx.strokeStyle = 'rgba(160,200,255,.4)'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  /* De platte kaart zelf staat in kaart.js (MapLibre met OpenStreetMap-gegevens). */

  // klein pixelkaartje in de hoek van de tijdlijn, met een knipperend blokje op de plek van de gekozen kaart
  function tekenMini(t) {
    const W = mcv.clientWidth, H = mcv.clientHeight; if (!W || !H) return;
    const P = 1, w = Math.ceil(W / P), h = Math.ceil(H / P);
    if (mcv.width !== w || mcv.height !== h || !mData) { mcv.width = w; mcv.height = h; mData = mctx.createImageData(w, h); }
    bouwTex();
    const d = mData.data, tx = tex, midden = 15;                         // 15°O in het midden: de Oude Wereld ongedeeld
    let o = 0;
    for (let y = 0; y < h; y++) {
      const rb = Math.min(TH - 1, Math.max(0, ((y + 0.5) / h * 0.94 * TH) | 0)) * TW;   // onderste 6% (Antarctica) weglaten
      for (let x = 0; x < w; x++, o += 4) {
        let c = (midden - 180 + (x + 0.5) / w * 360 + 180) / 360 * TW; c -= TW * Math.floor(c / TW);
        const q = (rb + (c | 0)) * 4;
        d[o] = tx[q]; d[o + 1] = tx[q + 1]; d[o + 2] = tx[q + 2]; d[o + 3] = 255;
      }
    }
    mctx.putImageData(mData, 0, 0);
    if (merk && Math.floor(t / 450) % 2 === 0) {
      const x = ((((merk.lon - midden) % 360 + 540) % 360) / 360) * w, y = (90 - merk.lat) / 180 / 0.94 * h;
      mctx.beginPath(); mctx.arc(x, y, 5.5, 0, 7); mctx.fillStyle = '#fff'; mctx.fill();
      mctx.beginPath(); mctx.arc(x, y, 3.5, 0, 7); mctx.fillStyle = '#ff3b6b'; mctx.fill();
    }
  }

  /* ---------- tekst en bediening ---------- */
  const fmt = m => {
    if (m >= 1000) return `${(m / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} miljard jaar geleden`;
    if (m >= 1) return `${m.toLocaleString('nl-NL', { maximumFractionDigits: m < 10 ? 2 : 0 })} miljoen jaar geleden`;
    if (m >= 0.012) return `${(Math.round(m * 1000) * 1000).toLocaleString('nl-NL')} jaar geleden`;
    const j = NU - m * 1e6;
    return NU - j < 3 ? 'nu' : j < 0 ? `${(Math.round(-j / 10) * 10).toLocaleString('nl-NL')} v.Chr.` : String(Math.round(j));
  };
  let laatsteTekst = '';
  function tekst() {
    let rij = rijen.find(r => ma <= r.van && ma >= r.tot) || rijen[rijen.length - 1] || { titel: '', tekst: '' };
    if (ma < 0.0117 && tijdperken.length) {                             // sinds de ijstijd: het tijdvak van de tijdlijn
      const j = NU - ma * 1e6, tp = tijdperken.find(e => j >= e.van && j < e.tot) || tijdperken[tijdperken.length - 1];
      rij = { titel: tp.titel, tekst: tp.intro || '' };
    }
    if (groot && plat && ma > 0.0125) status = ma > 6 ? 'Zo ver terug lagen de continenten anders; daarom zie je hier de bol.' : 'In de ijstijd lag de kust anders dan op de kaart van nu; daarom zie je hier de bol.';
    const L = lagen.find(l => l.id === laag);
    const zee = ma <= 6 ? Math.round(zeeNiveau(ma)) : null;
    const sleutel = rij.titel + fmt(ma) + laag + status + zee + groot;
    if (sleutel === laatsteTekst) return;
    laatsteTekst = sleutel;
    el.querySelector('.b-titel').textContent = rij.titel;
    el.querySelector('.b-tijd').textContent = fmt(ma) + (L ? ' · ' + L.titel : '');
    el.querySelector('.b-tekst').textContent = rij.tekst;
    el.querySelector('.b-status').textContent = [
      zee !== null && Math.abs(zee) >= 2 ? `Zeespiegel ${zee > 0 ? '+' : '−'}${Math.abs(zee)} m` : '', status].filter(Boolean).join(' · ');
  }
  function tekenKiezer() {
    if (!el) return;
    const k = el.querySelector('.b-lagen');
    k.innerHTML = lagen.length ? ['<button data-l="">Alleen land en zee</button>']
      .concat(lagen.map(l => `<button data-l="${l.id}">${l.titel}</button>`)).join('') : '';
    [...k.children].forEach(b => b.classList.toggle('aan', b.dataset.l === laag));
    const L = lagen.find(l => l.id === laag), leg = el.querySelector('.b-legenda');
    leg.innerHTML = !L ? '' : L.soort === 'vlakken' ? '<span>Elke kleur is een rijk of staat; grijze vlakken zijn leefgebieden zonder staat.</span>'
      : (L.legenda || L.stappen.map(s => ({ kleur: s.kleur, label: s.titel })))
      .map(x => `<span><i style="background:${x.kleur}"></i>${x.label}</span>`).join('');
    el.querySelector('.b-bron').textContent = L ? `${L.toelichting || ''} Bron: ${L.bron || ''}`
      : el.classList.contains('plat') ? 'Ondergrond: OpenStreetMap-gegevens, getekend met een thema van OpenFreeMap. De ondergrond is de wereld van nu; wat daar historisch overheen ligt komt van de tijdlijn.'
      : 'Kustlijnen: GPlates (Merdith e.a. 2021). Hoogte en diepte: ETOPO5 (NOAA). IJskappen en zeespiegel vóór 140.000 jaar geleden schematisch.';
  }
  function zetLaag(id) { laag = lagen.some(l => l.id === id) ? id : ''; texSleutel = ''; laatsteTekst = ''; tekenKiezer(); }

  // tijdbalk: dezelfde logaritmische schaal als de tijdlijn (4 jaar voorbij nu als nulpunt)
  const uVan = m => -Math.log10(4 + m * 1e6);
  const fracVan = m => Math.min(1, Math.max(0, (uVan(m) - balk.u0) / (balk.u1 - balk.u0)));
  const maVan = f => Math.max(0, (Math.pow(10, -(balk.u0 + f * (balk.u1 - balk.u0))) - 4) / 1e6);

  function pasMaat() {
    maat = cv.clientWidth;
    schaal = Math.min(devicePixelRatio || 1, 2, 1150 / Math.max(1, maat));   // grote bol: niet meer pixels dan nodig
    pix = Math.round(maat * schaal);
    cv.width = cv.height = pix;
  }
  function zetGroot(g) {
    groot = g;
    el.classList.toggle('groot', g);
    zoom = 1;
    if (!g) { stopSpeel(); if (opSluit && tijdGewijzigd) opSluit(ma); }
    tijdGewijzigd = false;
    requestAnimationFrame(pasMaat);
  }
  function stopSpeel() { speel = false; if (el) el.querySelector('.b-speel').textContent = '▶'; }

  function lus(t) {
    requestAnimationFrame(lus);
    if (document.hidden || t - laatste < 30) return;
    const dt = Math.min(100, t - laatste); laatste = t;
    if (doelLon !== null) {                                            // naar een plek draaien
      let d = ((doelLon - lon0) % 360 + 540) % 360 - 180;
      lon0 += d * Math.min(1, dt / 350);
      if (Math.abs(d) < 0.3) doelLon = null;
    } else if (!sleep && t > rustTot && zoom < 1.2) lon0 += dt * 0.006;
    if (!sleep && Math.abs(doelLat - lat0) > 0.2) {
      lat0 += (doelLat - lat0) * Math.min(1, dt / 350);
      s0 = Math.sin(lat0 * D); c0 = Math.cos(lat0 * D);
    }
    if (speel) {
      const f = Math.min(1, fracVan(doelMa) + dt / 75000);              // de hele balk in ruim een minuut
      doelMa = maVan(f);
      if (f >= 1) { doelMa = 0; stopSpeel(); }
    }
    const a = Math.log(ma + 1e-6), b = Math.log(doelMa + 1e-6);
    ma = Math.abs(a - b) < 0.002 ? doelMa : Math.exp(a + (b - a) * Math.min(1, dt / 220)) - 1e-6;
    const toonPlat = groot && plat && ma <= 0.0125 && !!window.Kaart && !!window.maplibregl;   // sinds de ijstijd: kust van nu, dus OpenStreetMap
    if (el.classList.contains('plat') !== toonPlat) { el.classList.toggle('plat', toonPlat); kaartVers = true; tekenKiezer(); el.querySelector('.b-wissel').textContent = toonPlat ? '🌐' : '🗺️'; }
    const toonMini = !groot && ma <= 6 && !!relief;
    if (el.classList.contains('mini') !== toonMini) el.classList.toggle('mini', toonMini);
    if (toonPlat) {
      if (!kaartGemaakt) { kaartGemaakt = true; window.Kaart.maak(el.querySelector('.b-map'), Object.assign({}, kaartOpties, { lagen })); }
      if (kaartVers) { kaartVers = false; window.Kaart.ververs(); if (kaartDoel) { window.Kaart.kijkNaar(kaartDoel.lat, kaartDoel.lon); kaartDoel = null; } }
      window.Kaart.zet({ jaar: NU - ma * 1e6, laag, toon });
      status = window.Kaart.status(); tekst();
    }
    else if (toonMini) { tekenMini(t); tekst(); }
    else {
      if (maat !== cv.clientWidth) pasMaat();
      if (maat > 0) { teken(); tekst(); }
    }
    if (groot) {
      const w = el.querySelector('.b-wijzer');
      w.style.left = fracVan(ma) * 100 + '%'; w.firstChild.textContent = fmt(ma);
    }
  }

  function start(opties) {
    opties = opties || {};
    rijen = opties.rijen || [];
    zeeTabel = opties.zeespiegel && opties.zeespiegel.length > 1 ? opties.zeespiegel : null;
    el = document.createElement('div');
    el.id = 'bol';
    el.innerHTML = `<div class="b-doos">
        <div class="b-knoppen">
          <button class="b-wissel" title="Wissel tussen platte kaart en bol">🌐</button>
          <button class="b-uit" title="Uitzoomen">−</button>
          <button class="b-in" title="Inzoomen (ook: scrollen, knijpen of dubbelklikken)">+</button>
          <button class="b-vol" title="Volledig scherm (f)">⛶</button>
          <button class="b-sluit" title="Sluiten (Esc)">×</button>
        </div>
        <canvas title="Sleep om te draaien · klik voor de grote wereldbol"></canvas>
        <canvas class="b-mini" title="Klik voor de wereldkaart"></canvas>
        <div class="b-plat"><div class="b-map"></div></div>
        <div class="b-zij">
          <div class="b-kop"><b class="b-titel"></b><span class="b-tijd"></span></div>
          <p class="b-tekst"></p>
          <div class="b-status"></div>
          <div class="b-lagen"></div>
          <div class="b-legenda"></div>
          <div class="b-toon"><button data-t="spelden">Kaarten</button><button data-t="namen">Namen</button><button data-t="water">Rivieren</button><button data-t="routes">Routes</button><button class="b-nu" title="Wegen, steden, grenzen en namen van vandaag">Wereld van nu</button><button class="b-thema" title="Wissel het kaartthema"></button></div>
          <small class="b-bron"></small>
        </div>
        <div class="b-balk">
          <button class="b-speel" title="Speel af tot nu">▶</button>
          <div class="b-tijdlijn" title="Klik of sleep om door de tijd te gaan"><div class="b-eras"></div><div class="b-wijzer"><span></span></div></div>
        </div>
      </div>`;
    const tp = (opties.tijdperken || []).filter(e => e.tot > e.van);
    const oudste = tp.length ? (NU - tp[0].van) / 1e6 : 540;
    balk = { u0: uVan(oudste), u1: uVan(0) };
    el.querySelector('.b-eras').innerHTML = tp.map(e => {
      const a = fracVan((NU - e.van) / 1e6), b = fracVan(Math.max(0, NU - e.tot) / 1e6);
      return `<div style="left:${a * 100}%;width:${(b - a) * 100}%;--k:${e.kleur}">${e.titel}</div>`;
    }).join('');
    document.body.append(el);
    cv = el.querySelector('canvas'); ctx = cv.getContext('2d');

    mcv = el.querySelector('.b-mini'); mctx = mcv.getContext('2d');
    mcv.addEventListener('click', () => { kaartDoel = merk; zetGroot(true); });
    tijdperken = opties.tijdperken || []; opSluit = opties.opSluit || null; kaartOpties = opties;
    const toonKnoppen = () => {
      el.querySelectorAll('.b-toon button[data-t]').forEach(b => b.classList.toggle('aan', !!toon[b.dataset.t]));
      const K = window.Kaart; if (!K) return;
      el.querySelector('.b-nu').classList.toggle('aan', K.modern);
      el.querySelector('.b-thema').textContent = 'Thema: ' + (K.themas.find(t => t[0] === K.thema) || ['', ''])[1];
    };
    el.querySelector('.b-toon').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const K = window.Kaart;
      if (b.classList.contains('b-nu')) K.zetModern(!K.modern);
      else if (b.classList.contains('b-thema')) { const i = K.themas.findIndex(t => t[0] === K.thema); K.zetThema(K.themas[(i + 1) % K.themas.length][0]); }
      else { toon[b.dataset.t] = !toon[b.dataset.t]; try { localStorage.setItem('kaarttoon', JSON.stringify(toon)); } catch (e) { } }
      toonKnoppen();
    });
    toonKnoppen();
    el.querySelector('.b-wissel').onclick = () => { plat = !plat; };
    const zetZoom = z => { if (el.classList.contains('plat')) return window.Kaart.zoom(z > zoom ? 1 : -1); zoom = groot ? Math.max(1, Math.min(6, z)) : 1; };
    cv.addEventListener('wheel', e => { if (!groot) return; e.preventDefault(); zetZoom(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))); }, { passive: false });
    cv.addEventListener('dblclick', () => zetZoom(zoom > 1.05 ? 1 : 2.5));
    cv.addEventListener('pointerdown', e => { vingers.set(e.pointerId, e); if (vingers.size === 2) { sleep = null; return; } sleep = { x: e.clientX, y: e.clientY, l: lon0, b: lat0, bewogen: false }; doelLon = null; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (vingers.has(e.pointerId) && vingers.size === 2) {              // knijpen
        const voor = [...vingers.values()]; vingers.set(e.pointerId, e); const na = [...vingers.values()];
        const afst = p => Math.hypot(p[0].clientX - p[1].clientX, p[0].clientY - p[1].clientY);
        if (afst(voor) > 0) zetZoom(zoom * afst(na) / afst(voor));
        return;
      }
      if (!sleep) return;
      const dx = e.clientX - sleep.x, dy = e.clientY - sleep.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) sleep.bewogen = true;
      lon0 = sleep.l - dx / maat * 180 / zoom;
      lat0 = doelLat = Math.max(-85, Math.min(85, sleep.b + dy / maat * 140 / zoom));
      s0 = Math.sin(lat0 * D); c0 = Math.cos(lat0 * D);
    });
    cv.addEventListener('pointerup', e => { vingers.delete(e.pointerId); if (sleep && !sleep.bewogen && !groot) zetGroot(true); if (sleep && sleep.bewogen) rustTot = performance.now() + 8000; sleep = null; });
    cv.addEventListener('pointercancel', e => { vingers.delete(e.pointerId); sleep = null; });
    el.querySelector('.b-sluit').onclick = () => zetGroot(false);
    el.querySelector('.b-vol').onclick = volledigScherm;
    el.querySelector('.b-in').onclick = () => zetZoom(zoom * 1.5);
    el.querySelector('.b-uit').onclick = () => zetZoom(zoom / 1.5);
    el.addEventListener('pointerdown', e => { if (e.target === el) zetGroot(false); });
    el.querySelector('.b-lagen').addEventListener('click', e => { const b = e.target.closest('button'); if (b) zetLaag(b.dataset.l); });
    const tl = el.querySelector('.b-tijdlijn');
    let tlSleep = false;
    const tlNaar = e => { const r = tl.getBoundingClientRect(); stopSpeel(); tijdGewijzigd = true; doelMa = maVan(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); if (doelMa < 2e-6) doelMa = 0; };
    tl.addEventListener('pointerdown', e => { tlSleep = true; tl.setPointerCapture(e.pointerId); tlNaar(e); });
    tl.addEventListener('pointermove', e => { if (tlSleep) tlNaar(e); });
    tl.addEventListener('pointerup', () => tlSleep = false);
    el.querySelector('.b-speel').onclick = () => {
      if (speel) return stopSpeel();
      if (fracVan(doelMa) > 0.985) ma = doelMa = Math.min(540, maVan(0));   // aan het eind: begin opnieuw bij de oudste kaart
      speel = true; tijdGewijzigd = true; el.querySelector('.b-speel').textContent = '❚❚';
    };
    addEventListener('keydown', e => { if (e.key === 'Escape' && groot && !document.body.classList.contains('metpaneel')) zetGroot(false); });
    addEventListener('resize', pasMaat);
    pasMaat(); tekenKiezer();
    laadKust(); laadRelief(); laadLagen(opties.lagen || []);
    requestAnimationFrame(lus);
  }

  function volledigScherm() {
    const d = document, r = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
  }

  // m = miljoen jaar geleden; genegeerd zolang de grote bol open staat
  function zetTijd(m, direct) { if (el && !groot) { doelMa = Math.max(0, m); if (direct) ma = doelMa; } }
  // draai naar een plek (graden; noord en oost positief) en blijf daar even staan
  function kijkNaar(lat, lon) {
    if (!el) return;
    if (lat === null || lat === undefined) { merk = null; return; }
    merk = { lat, lon };
    if (groot) { if (window.Kaart && el.classList.contains('plat')) window.Kaart.kijkNaar(lat, lon); return; }
    doelLon = lon; doelLat = Math.max(-55, Math.min(55, lat * 0.75)); rustTot = performance.now() + 20000;
  }

  return { start, zetTijd, kijkNaar, zetLaag, volledigScherm, open: () => zetGroot(true) };
})();
