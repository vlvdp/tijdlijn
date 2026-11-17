/* Aarde: de wereld zoals die er door de tijd uitzag, op een bol. Voor wat de kaart van nu niet kan tonen:
   verschuivende continenten, ijstijden en een zeespiegel die stijgt en daalt. Volgt het midden van de tijdlijn.

   - ouder dan 6 miljoen jaar: gereconstrueerde kustlijnen (content/wereld/kustlijnen.json, GPlates, Merdith e.a. 2021)
   - jonger: de hoogte- en dieptekaart van nu (content/wereld/relief.png, ETOPO5) met een meebewegende zeespiegel
   - daaroverheen een gegevenslaag (begroeiing, temperatuur, neerslag) als die gekozen is
   IJskappen vóór 120.000 jaar geleden en de zeespiegel vóór 140.000 jaar geleden zijn schematisch. */
import { T, op, NU, $, kaal, fmtJaar } from './kern.js';

const R = Math.PI / 180, TW = 1440, TH = 720;

export function maakAarde(D) {
  const el = $('#aarde'), cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  let maat = 0, pix = 0, schaal = 1, gestart = false;
  let snaps = null, relief = null, tex = null, texSleutel = '', beeld = null, opzoek = null;
  let ma = 0, lon0 = 10, lat0 = 18, s0 = Math.sin(lat0 * R), c0 = Math.cos(lat0 * R), zoom = 1, sleep = null, rustTot = 0, laatste = 0;
  let status = '', echtIjs = false, statusMelder = null, tekstSleutel = '';
  const cache = new Map(), vingers = new Map();

  /* ---------- laden ---------- */
  function plaatje(url, w, h) {
    return new Promise((ok, fout) => {
      const im = new Image();
      im.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h); ok(x.getImageData(0, 0, w, h).data); };
      im.onerror = () => fout(new Error(url)); im.src = url;
    });
  }
  async function laad() {
    fetch('content/wereld/kustlijnen.json').then(r => r.json()).then(j => {
      snaps = j.map(s => ({ t: s.t, r: s.r.map(f => {
        const n = f.length / 2, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { const lat = f[2 * i + 1] * R; a[3 * i] = f[2 * i] * R; a[3 * i + 1] = Math.sin(lat); a[3 * i + 2] = Math.cos(lat); }
        return a;
      }) })).sort((a, b) => a.t - b.t);
    }).catch(e => console.warn('Aarde: kustlijnen niet geladen', e));
    plaatje('content/wereld/relief.png', TW, TH).then(d => {
      const h = new Int16Array(TW * TH), med = new Uint8Array(TW * TH);
      for (let i = 0, j = 0; i < h.length; i++, j += 4) { h[i] = ((d[j] << 8) | d[j + 1]) - 11000; med[i] = d[j + 2] > 127 ? 1 : 0; }
      relief = { h, med }; tex = new Uint8ClampedArray(TW * TH * 4); texSleutel = '';
    }).catch(e => console.warn('Aarde: reliëf niet geladen', e));
  }
  function uit(url) {                                      // geeft het kaartje, of null zolang het laadt
    const v = cache.get(url);
    if (v === undefined) { cache.set(url, null); plaatje(url, 720, 360).then(d => { cache.set(url, d); texSleutel = ''; if (cache.size > 30) cache.delete(cache.keys().next().value); }).catch(() => { }); return null; }
    return v;
  }

  /* ---------- zeespiegel en ijs (schematisch buiten de gegevens) ---------- */
  function ijstijd(y) {                                    // hoeveel landijs op het noorden (0..1), y = jaren geleden
    if (y < 11700) return 0;
    if (y < 19000) return (y - 11700) / 7300;
    if (y < 26000) return 1;
    if (y < 115000) return 1 - 0.65 * (y - 26000) / 89000;
    if (y < 130000) return 0.35 * (130000 - y) / 15000;
    if (y < 1e6) return 0.5 + 0.5 * Math.cos(2 * Math.PI * (y - 140000) / 100000);
    if (y < 2.6e6) return 0.3 + 0.3 * Math.cos(2 * Math.PI * y / 41000);
    return 0;
  }
  function zeeNiveau(m) {                                  // meters ten opzichte van nu
    const jaar = NU - m * 1e6, P = D.zeespiegel;
    if (P && jaar >= P[0].jaar) {
      if (jaar >= P[P.length - 1].jaar) return P[P.length - 1].n;
      let i = 1; while (P[i].jaar < jaar) i++;
      const a = P[i - 1], b = P[i];
      return a.n + (b.n - a.n) * (jaar - a.jaar) / (b.jaar - a.jaar);
    }
    if (m < 2.6) return -120 * ijstijd(m * 1e6);
    return m < 5.33 ? 15 : 0;
  }
  const medNiveau = (m, zee) => m > 5.33 && m < 5.97 ? -1500 * Math.min(1, (5.97 - m) / 0.07, (m - 5.33) / 0.004) : zee;   // Middellandse Zee droog
  function kap(lat, lon, r) {                              // cirkel op de bol
    const n = 90, a = new Float32Array(n * 3), f1 = lat * R, l1 = lon * R, rr = r * R;
    for (let i = 0; i < n; i++) {
      const b = i / n * 2 * Math.PI, sf = Math.sin(f1) * Math.cos(rr) + Math.cos(f1) * Math.sin(rr) * Math.cos(b);
      a[3 * i] = l1 + Math.atan2(Math.sin(b) * Math.sin(rr) * Math.cos(f1), Math.cos(rr) - Math.sin(f1) * sf); a[3 * i + 1] = sf; a[3 * i + 2] = Math.sqrt(Math.max(0, 1 - sf * sf));
    }
    return a;
  }
  function ijsRingen(m, raster) {
    const r = [], g = ijstijd(m * 1e6);
    if (!raster && m < 34) r.push(kap(-90, 0, m < 14 ? 22 : 17));
    if (m < 3) r.push(kap(73, -41, 8));
    if (g > 0.05) [[62, -88, 24], [56, -128, 9], [64, 22, 15], [56, -4, 5], [76, 55, 10], [-48, -73, 6], [46.5, 10, 2.5]].forEach(([la, lo, rad]) => r.push(kap(la, lo, rad * g)));
    if (m > 265 && m < 335) r.push(kap(-90, 0, 32 * Math.sin(Math.PI * (m - 265) / 70)));
    if (m > 442 && m < 448) r.push(kap(-90, 0, 26));
    return r;
  }

  /* ---------- kaartbeeld opbouwen ---------- */
  const LAND = (() => {
    const stops = [[0, [98, 148, 86]], [300, [128, 160, 96]], [1000, [170, 162, 112]], [2500, [158, 130, 104]], [4500, [200, 196, 196]], [7000, [246, 246, 250]]], lut = new Uint8Array(701 * 3);
    for (let k = 0; k <= 700; k++) {
      const e = k * 10; let i = 1; while (i < stops.length - 1 && stops[i][0] < e) i++;
      const [e0, a] = stops[i - 1], [e1, b] = stops[i], f = Math.min(1, (e - e0) / (e1 - e0));
      for (let c = 0; c < 3; c++) lut[k * 3 + c] = a[c] + (b[c] - a[c]) * f;
    }
    return lut;
  })();
  function kiesLaag(jaar) {
    status = ''; echtIjs = false;
    let L = D.lagen.find(l => l.id === T.laag && l.stappen.length && l.stappen[0].jaar !== undefined && l.soort !== 'vlakken'), alleenIjs = false;
    if (!L) { L = D.lagen.find(l => l.id === 'begroeiing'); alleenIjs = true; if (!L) return null; }   // geen laag: wel het landijs uit de begroeiingsdata
    const S = L.stappen, eerste = S[0].jaar, laatsteJ = S[S.length - 1].jaar;
    if (jaar < eerste - Math.abs(S[1] ? S[1].jaar - eerste : 0)) { if (!alleenIjs) status = `Deze laag heeft gegevens van ${fmtJaar(eerste)} tot ${fmtJaar(laatsteJ)}; verder terug zie je alleen land en zee.`; return null; }
    let i = 0; while (i < S.length - 2 && S[i + 1].jaar < jaar) i++;
    const A = S[i], B = S[Math.min(i + 1, S.length - 1)], f = B.jaar === A.jaar ? 0 : Math.round(Math.min(1, Math.max(0, (jaar - A.jaar) / (B.jaar - A.jaar))) * 20) / 20;
    const ua = `content/wereld/${L.id}/${A.bestand}`, ub = `content/wereld/${L.id}/${B.bestand}`, a = uit(ua), b = f > 0 ? uit(ub) : null;
    if (!a || (f > 0 && !b)) return null;
    echtIjs = alleenIjs || L.id === 'begroeiing';
    return { a, b, f, alleenIjs, sleutel: ua + ub + f + alleenIjs };
  }
  function bouwTex() {
    const jaar = NU - ma * 1e6, zee = Math.round(zeeNiveau(ma) / 2) * 2, med = Math.round(medNiveau(ma, zee) / 10) * 10, ov = kiesLaag(jaar);
    const sleutel = zee + '|' + med + '|' + T.laag + '|' + (ov ? ov.sleutel : '');
    if (sleutel === texSleutel) return;
    texSleutel = sleutel;
    const h = relief.h, m = relief.med, t = tex, zuid = TW * 600;
    let i = 0, j = 0;
    for (let rij = 0; rij < TH; rij++) for (let kol = 0; kol < TW; kol++, i++, j += 4) {
      const e = h[i], sl = m[i] ? med : zee; let r, g, b;
      if (e < sl) { const k = Math.sqrt(Math.min(1, (sl - e) / 5000)); r = 52 - 40 * k; g = 124 - 92 * k; b = 178 - 108 * k; }
      else if (e < 0) { if (m[i] && med < -100) { r = 216; g = 206; b = 176; } else { r = 182; g = 184; b = 122; } }   // drooggevallen zeebodem
      else if (i >= zuid) { r = 240; g = 244; b = 248; }
      else { const k = Math.min(700, (e / 10) | 0) * 3; r = LAND[k]; g = LAND[k + 1]; b = LAND[k + 2]; }
      if (ov) {
        const o = ((rij >> 1) * 720 + (kol >> 1)) * 4; let Rr = ov.a[o], G = ov.a[o + 1], B = ov.a[o + 2], A = ov.a[o + 3];
        if (ov.b) { const f = ov.f, A2 = ov.b[o + 3]; if (A2 || A) { const wa = A * (1 - f), wb = A2 * f, w = wa + wb || 1; Rr = (Rr * wa + ov.b[o] * wb) / w; G = (G * wa + ov.b[o + 1] * wb) / w; B = (B * wa + ov.b[o + 2] * wb) / w; A = wa + wb; } }
        if (ov.alleenIjs && (Rr < 235 || G < 235 || B < 235)) A = 0;
        if (A) { const al = A / 255 * 0.92; r += (Rr - r) * al; g += (G - g) * al; b += (B - b) * al; }
      }
      t[j] = r; t[j + 1] = g; t[j + 2] = b; t[j + 3] = 255;
    }
  }
  function bouwOpzoek() {                                  // per schermpixel: welke kaartrij en lengte-afwijking
    const n = pix, straal = (n / 2 - 6 * schaal) * zoom, cx = n / 2, cy = n / 2, idx = [], rij = [], kol = [], licht = [];
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const x = (px + 0.5 - cx) / straal, y = (cy - py - 0.5) / straal, r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2), lat = Math.asin(Math.max(-1, Math.min(1, z * s0 + y * c0))), lon = Math.atan2(x, z * c0 - y * s0);
      idx.push(py * n + px); rij.push(Math.min(TH - 1, Math.max(0, ((90 - lat / R) / 180 * TH) | 0)) * TW); kol.push(lon / R / 360 * TW);
      const glans = Math.max(0, 1 - Math.hypot(x + 0.38, y - 0.42) * 1.1);
      licht.push(Math.round(256 * Math.min(1.12, (0.42 + 0.58 * Math.pow(z, 0.6)) * (1 + 0.16 * glans))));
    }
    opzoek = { pix: n, lat: lat0, zoom, idx: Int32Array.from(idx), rij: Int32Array.from(rij), kol: Float32Array.from(kol), licht: Uint16Array.from(licht) };
    beeld = ctx.createImageData(n, n);
  }

  /* ---------- tekenen ---------- */
  function pad(ringen, straal, cx, cy) {
    const l0 = lon0 * R;
    ctx.beginPath();
    for (const a of ringen) {
      const n = a.length / 3; let zicht = false;
      for (let i = 0; i < n && !zicht; i += 4) if (s0 * a[3 * i + 1] + c0 * a[3 * i + 2] * Math.cos(a[3 * i] - l0) > 0) zicht = true;
      if (!zicht) continue;
      for (let i = 0; i < n; i++) {
        const l = a[3 * i] - l0, sf = a[3 * i + 1], cf = a[3 * i + 2], cl = Math.cos(l);
        let x = cf * Math.sin(l), y = c0 * sf - s0 * cf * cl;
        if (s0 * sf + c0 * cf * cl < 0) { const m = Math.hypot(x, y) || 1; x /= m; y /= m; }   // achterkant: naar de rand
        if (i) ctx.lineTo(cx + straal * x, cy - straal * y); else ctx.moveTo(cx + straal * x, cy - straal * y);
      }
      ctx.closePath();
    }
  }
  function teken() {
    const straal = (maat / 2 - 6) * zoom, cx = maat / 2, cy = maat / 2, raster = ma <= 6 && relief;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pix, pix);
    if (raster) {
      bouwTex();
      if (!opzoek || opzoek.pix !== pix || opzoek.lat !== lat0 || opzoek.zoom !== zoom) bouwOpzoek();
      const { idx, rij, kol, licht } = opzoek, u = beeld.data, t = tex, n = idx.length, schuif = (lon0 + 180) / 360 * TW;
      for (let k = 0; k < n; k++) {
        let c = kol[k] + schuif; c -= TW * Math.floor(c / TW);
        const s = (rij[k] + (c | 0)) * 4, o = idx[k] * 4, L = licht[k];
        u[o] = t[s] * L >> 8; u[o + 1] = t[s + 1] * L >> 8; u[o + 2] = t[s + 2] * L >> 8; u[o + 3] = 255;
      }
      ctx.putImageData(beeld, 0, 0);
    }
    ctx.setTransform(schaal, 0, 0, schaal, 0, 0);
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, straal, 0, 7);
    if (!raster) {
      const gloeiend = ma > 4000, zee = ctx.createRadialGradient(cx - straal * 0.35, cy - straal * 0.4, straal * 0.1, cx, cy, straal);
      if (gloeiend) { zee.addColorStop(0, '#ffb35c'); zee.addColorStop(1, '#7a1d0c'); } else { zee.addColorStop(0, '#2f6fa8'); zee.addColorStop(1, '#0c2444'); }
      ctx.fillStyle = zee; ctx.fill(); ctx.clip();
      if (snaps && !gloeiend) {
        const m = Math.min(ma, 540); let i = 0; while (i < snaps.length - 2 && snaps[i + 1].t < m) i++;
        const a = snaps[i], b = snaps[i + 1], f = Math.min(1, Math.max(0, (m - a.t) / (b.t - a.t))), vaag = ma > 540 ? 0.3 : 1;
        ctx.fillStyle = '#6f9a5b';
        if (f < 0.999) { ctx.globalAlpha = (1 - f) * vaag; pad(a.r, straal, cx, cy); ctx.fill(); }
        if (f > 0.001) { ctx.globalAlpha = f * vaag; pad(b.r, straal, cx, cy); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
      const sch = ctx.createRadialGradient(cx - straal * 0.4, cy - straal * 0.45, straal * 0.2, cx, cy, straal * 1.02);
      sch.addColorStop(0, 'rgba(255,255,255,.14)'); sch.addColorStop(0.6, 'rgba(0,0,0,0)'); sch.addColorStop(1, 'rgba(0,0,10,.6)');
      ctx.fillStyle = sch; ctx.fillRect(0, 0, maat, maat);
      status = T.laag ? 'Zo ver terug zijn er alleen kustlijnen; gegevenslagen beginnen 120.000 jaar geleden.' : '';
    } else ctx.clip();
    if (!raster || !echtIjs) { ctx.globalAlpha = 0.9; ctx.fillStyle = '#f4f8fc'; pad(ijsRingen(ma, raster), straal, cx, cy); ctx.fill(); ctx.globalAlpha = 1; }   // schematisch ijs waar gegevens ontbreken
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, Math.min(straal, maat) + 0.5, 0, 7); ctx.strokeStyle = 'rgba(160,200,255,.4)'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  const fmt = m => {
    if (m >= 1000) return `${(m / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} miljard jaar geleden`;
    if (m >= 1) return `${m.toLocaleString('nl-NL', { maximumFractionDigits: m < 10 ? 2 : 0 })} miljoen jaar geleden`;
    if (m >= 0.012) return `${(Math.round(m * 1000) * 1000).toLocaleString('nl-NL')} jaar geleden`;
    const j = NU - m * 1e6; return NU - j < 3 ? 'nu' : fmtJaar(j < 0 ? Math.round(j / 10) * 10 : j);
  };
  function tekst() {
    let rij = D.aarde.rijen.find(r => ma <= r.van && ma >= r.tot) || D.aarde.rijen[D.aarde.rijen.length - 1] || { titel: '', tekst: '' };
    const vak = T.venster.tijdvak;
    if (ma < 0.0117 && vak) rij = { titel: 'De wereld van ' + (ma < 2e-6 ? 'nu' : fmt(ma)), tekst: 'Sinds de laatste ijstijd is de kustlijn nauwelijks veranderd. Voor deze tijd vertelt de kaart meer: daar staan de rijken, steden en routes.' };
    const zee = ma <= 6 ? Math.round(zeeNiveau(ma)) : null;
    const sleutel = rij.titel + fmt(ma) + status + zee;
    if (sleutel === tekstSleutel) return;
    tekstSleutel = sleutel;
    el.querySelector('.a-titel').textContent = rij.titel; el.querySelector('.a-tijd').textContent = fmt(ma); el.querySelector('.a-tekst').textContent = kaal(rij.tekst);
    if (statusMelder) statusMelder([zee !== null && Math.abs(zee) >= 2 ? `Zeespiegel ${zee > 0 ? '+' : '−'}${Math.abs(zee)} m` : '', status].filter(Boolean).join(' · '));
  }

  function pasMaat() {
    maat = cv.clientWidth; schaal = Math.min(devicePixelRatio || 1, 2, 1150 / Math.max(1, maat)); pix = Math.round(maat * schaal); cv.width = cv.height = pix;
  }
  function lus(t) {
    requestAnimationFrame(lus);
    if (T.stand !== 'aarde' || document.hidden || t - laatste < 30) return;
    const dt = Math.min(100, t - laatste); laatste = t;
    if (!sleep && t > rustTot && zoom < 1.2) lon0 += dt * 0.006;
    const doel = T.venster.overzicht ? 0 : Math.max(0, (NU - T.venster.midden) / 1e6);
    const a = Math.log(ma + 1e-6), b = Math.log(doel + 1e-6);
    ma = Math.abs(a - b) < 0.002 ? doel : Math.exp(a + (b - a) * Math.min(1, dt / 160)) - 1e-6;   // vloeiend naar het moment van de tijdlijn
    if (maat !== cv.clientWidth) pasMaat();
    if (maat > 0) { teken(); tekst(); }
  }

  /* ---------- draaien en zoomen ---------- */
  const zetZoom = z => { zoom = Math.max(1, Math.min(6, z)); };
  cv.addEventListener('wheel', e => { e.preventDefault(); zetZoom(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))); }, { passive: false });
  cv.addEventListener('dblclick', () => zetZoom(zoom > 1.05 ? 1 : 2.5));
  cv.addEventListener('pointerdown', e => { vingers.set(e.pointerId, e); if (vingers.size === 2) { sleep = null; return; } sleep = { x: e.clientX, y: e.clientY, l: lon0, b: lat0 }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (vingers.has(e.pointerId) && vingers.size === 2) {
      const voor = [...vingers.values()]; vingers.set(e.pointerId, e); const na = [...vingers.values()], afst = p => Math.hypot(p[0].clientX - p[1].clientX, p[0].clientY - p[1].clientY);
      if (afst(voor) > 0) zetZoom(zoom * afst(na) / afst(voor)); return;
    }
    if (!sleep) return;
    lon0 = sleep.l - (e.clientX - sleep.x) / maat * 180 / zoom;
    lat0 = Math.max(-85, Math.min(85, sleep.b + (e.clientY - sleep.y) / maat * 140 / zoom)); s0 = Math.sin(lat0 * R); c0 = Math.cos(lat0 * R);
  });
  const los = e => { vingers.delete(e.pointerId); if (sleep) rustTot = performance.now() + 8000; sleep = null; };
  cv.addEventListener('pointerup', los); cv.addEventListener('pointercancel', los);

  op(w => {
    if (T.stand !== 'aarde') return;
    if (!gestart) { gestart = true; laad(); requestAnimationFrame(lus); }
    if ('laag' in w) { texSleutel = ''; tekstSleutel = ''; }
    if ('stand' in w) { tekstSleutel = ''; requestAnimationFrame(pasMaat); }
  });
  return { opStatus: fn => { statusMelder = fn; } };
}
