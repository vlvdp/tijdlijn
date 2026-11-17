/* Tijdlijn: de kaarten langs een logaritmische tijdas. Dit is ook de tijdregelaar voor de kaart en de aarde:
   wat hier in beeld is (T.venster) bepaalt wat de andere weergaven tonen. */
import { T, zet, op, actief, U, jaarVan, NU, $, esc, md, beeldPad, fmtJaar, fmtGeleden, fmtMoment, fmtBev, paneelVak, paneelOpen, kopOnder, raakt, gidsKop } from './kern.js';

const KAART_H = 60, RIJ = 76, EERSTE = 36, RUIM = 6;      // kaartmaten voor de indeling; RUIM = lucht rond wat er al staat
const klein = u => u.replace(/\/\d+px-/, '/120px-');       // kleine versie van een Wikipedia-beeld

export function maakTijdlijn(D) {
  const stage = $('#stage'), erasEl = $('#eras'), evsEl = $('#evs'), ticksEl = $('#ticks'), hero = $('#hero'), bogenEl = $('#gBogen'), tellerEl = $('#teller'), hintEl = $('#hint');
  const tijdvakken = D.tijdvakken, alle = D.kaarten;
  const UMIN = U(Math.min(tijdvakken[0].van, alle[0].jaar)), UMAX = U(NU);
  const B0 = UMIN - 0.5, B1 = UMAX + 0.3;                  // vaste schaal van de balk onderin
  let U0 = UMIN - 0.95, U1 = UMAX + 0.45;                  // grenzen van het beeld; schalen mee met de schermbreedte
  const v = { o: U0, s: 1 };                               // o = schaalpositie linkerrand, s = pixels per eenheid
  let W = 0, H = 0, asY = 0, sMin = 1, sMax = 1, vuil = true, anim = null, heroSleutel = null, vensterSleutel = '', gesleept = false;
  let gidsU = 0, gidsVan = null, nogEens = false;
  const gidsje = $('#gidsje');
  let gi = 0, tikHtml = '', asGezet = -1, eraGezet = '', vorigeGekozen = null, sterT = 0;
  try { gi = Math.max(0, D.grafieken.findIndex(g => g.id === localStorage.getItem('grafiek'))); } catch (e) { }
  // Wat er over de tijdlijn heen staat (kop, titel, teller, hint, verhaal): kaartjes ontwijken die vakken.
  // Gemeten bij veranderingen (grootte, stand, andere titel, verhaal open of dicht), niet per beeldje.
  let hind = [], hindVuil = true, tellerMaat = '', pan = { l: 0, t: 0, r: 0, b: 0, zij: false };

  const X = jaar => (U(jaar) - v.o) * v.s;
  const zij = () => pan.zij ? W - pan.l + 14 : 0;           // de breedte die het verhaal rechts inneemt (0: het is een blad onderin)
  const klemS = s => Math.min(sMax, Math.max(sMin * (T.reis && pan.zij ? (W - zij()) / W : 1), s));   // op reis past de hele tijd naast het paneel
  const metPaneel = () => !!(T.gekozen || T.reis) && pan.zij;   // het verhaal staat rechts: het midden schuift naar links
  const vrijB = () => metPaneel() ? W - zij() : W;          // de breedte naast het verhaal
  const klem = () => { v.s = klemS(v.s); v.o = Math.min(U1 - vrijB() / v.s, Math.max(U0, v.o)); };   // met het paneel open mag het eind van de tijd ernaast staan
  const focusX = () => vrijB() / 2;
  const vakS = t => klemS(vrijB() * 0.8 / (U(t.tot) - U(t.van)));
  const overzicht = () => v.s < sMin * 1.2;

  function vlieg(cU, s, fx = focusX(), ms = 1200, lineair = false) {
    s = klemS(s);
    const c0 = v.o + fx / v.s;
    anim = { c0, c1: cU, l0: Math.log(v.s), l1: Math.log(s), fx, t0: performance.now(), ms, lineair, sprong: lineair ? 0 : Math.min(1.5, Math.abs(cU - c0) * Math.min(v.s, s) / W * 0.35) };
  }
  function zoomOm(px, f) { const c = v.o + px / v.s; v.s = klemS(v.s * f); v.o = c - px / v.s; klem(); vuil = true; }
  const naarTijdvak = t => vlieg((U(t.van) + U(t.tot)) / 2, vakS(t));
  const naarOverzicht = () => vlieg((U0 + U1) / 2, sMin, W / 2);
  // een stuk van de tijd passend in beeld, naast het paneel als dat open is (voor de reis van een gids)
  const naarBereik = (j0, j1) => { const vrij = vrijB(), a = U(j0), b = U(Math.min(NU, j1)); vlieg((a + b) / 2, Math.max(vrij * 0.4, vrij - 300) / Math.max(1e-9, b - a), vrij / 2); };

  /* ---------- opbouw ---------- */
  tijdvakken.forEach(t => {
    t.el = Object.assign(document.createElement('div'), { className: 'era', innerHTML: `<span>${esc(t.icoon)} ${esc(t.titel)}</span>` });
    t.el.style.setProperty('--k', t.kleur);
    t.el.onclick = () => { if (!gesleept) naarTijdvak(t); };
    erasEl.append(t.el);
    const m = Object.assign(document.createElement('div'), { className: 'm-era', textContent: t.titel });
    m.style.setProperty('--k', t.kleur);
    m.style.left = (U(t.van) - B0) / (B1 - B0) * 100 + '%';
    m.style.width = (U(t.tot) - U(t.van)) / (B1 - B0) * 100 + '%';
    $('#miniEras').append(m);
  });
  alle.forEach(k => {
    k.el = document.createElement('div');
    k.el.className = 'ev stip' + (k.anker ? ' anker' : '') + (k.pers ? ' persoon' : '');
    k.el.style.setProperty('--k', k.era.kleur);
    k.el.style.setProperty('--d', (k.idx / alle.length * 1.1).toFixed(2) + 's');
    k.el.innerHTML = `<i class="punt" title="${esc(k.titel)} — ${esc(k.wanneer)}"></i>`;
    k.el.style.display = 'none';
    k.t = { zicht: false, x: '', baan: '', buur: false, buiten: false, steel: null, kaart: null };   // wat er nu in de pagina staat
    k.stip = false;                                        // getekend als stip op het tekenvlak
    k.el.addEventListener('click', () => { if (!gesleept) zet({ gekozen: k }, 'tijdlijn'); });
    evsEl.append(k.el);
  });
  // Het kaartje zelf (met zijn plaatje) komt pas in de pagina als het voor het eerst getoond wordt:
  // de meeste momenten zijn alleen een stip, en zo blijft de pagina licht.
  function vulKaart(k) {
    const steel = Object.assign(document.createElement('i'), { className: 'steel' });
    const b = Object.assign(document.createElement('button'), { className: 'kaart' });
    b.innerHTML = `<span class="ico">${esc(k.icoon)}${k.beeld ? `<img alt="" decoding="async" src="${esc(klein(beeldPad(k.beeld)))}" onerror="this.remove()">` : ''}</span>
      <span class="txt"><b>${esc(k.titel)}</b><small>${esc(k.wanneer)}</small></span>`;
    k.el.prepend(steel); k.el.append(b); k.t.steel = steel; k.t.kaart = b;
  }
  const volgorde = [...alle].sort((a, b) => (b.anker - a.anker) || (a.pers - b.pers) || (a.jaar - b.jaar));   // wie het eerst een plek krijgt

  /* ---------- tekenen ---------- */
  function tikken() {
    const ja = jaarVan(v.o), jb = Math.min(NU, jaarVan(v.o + W / v.s)), gezet = []; let html = '';
    const probeer = (j, label) => {
      const x = X(j);
      if (x < -20 || x > W + 20 || gezet.some(g => Math.abs(g - x) < 120)) return;
      gezet.push(x); html += `<div class="tick" style="transform:translateX(${x.toFixed(1)}px)"><i></i><span>${label}</span></div>`;
    };
    const diep = m => { for (let n = 10; n >= 4; n--) { const a = m * 10 ** n; if (a <= 14e9 && a >= 2e4) probeer(NU - a, fmtGeleden(a)); } };
    const kal = stap => { const a = Math.max(ja, -10000); if ((jb - a) / stap > 600) return; for (let j = Math.ceil(a / stap) * stap; j <= jb; j += stap) probeer(j, fmtJaar(j)); };
    probeer(NU, 'nu'); diep(1); kal(1000); diep(5); diep(2);
    [500, 100, 50, 10, 5, 1].forEach(kal);
    if (html !== tikHtml) { tikHtml = html; ticksEl.innerHTML = html; }
  }

  const inGebied = k => { const g = T.gebied; if (!g || !k.bol) return true; const lon = k.bol[1]; return k.bol[0] >= g[1] && k.bol[0] <= g[3] && (g[0] <= g[2] ? lon >= g[0] && lon <= g[2] : lon >= g[0] || lon <= g[2]); };

  function meetHind() {
    hindVuil = false;
    const s = stage.getBoundingClientRect(), lijst = [];
    const vak = (l, t, w, h) => { if (w > 0 && h > 0) lijst.push({ l, t, r: l + w, b: t + h }); };
    vak(0, -9999, W, 9999 + kopOnder() - s.top);            // de kop ligt over de bovenrand
    if (hero.offsetWidth) { let w = 0; for (const c of hero.children) w = Math.max(w, c.offsetLeft + c.offsetWidth); vak(hero.offsetLeft, hero.offsetTop, w, hero.offsetHeight); }
    if (tellerEl.offsetWidth) vak(tellerEl.offsetLeft, tellerEl.offsetTop, Math.ceil(tellerEl.offsetWidth / 40) * 40, tellerEl.offsetHeight);   // ruim gemeten: het getal verandert onderweg
    if (hintEl.offsetWidth && !hintEl.classList.contains('weg')) vak(hintEl.offsetLeft, hintEl.offsetTop, hintEl.offsetWidth, hintEl.offsetHeight);
    if (paneelOpen()) vak(pan.l - s.left, pan.t - s.top, pan.r - pan.l, pan.b - pan.t);
    hind = lijst;
    // de as: midden in de strook, iets lager in de volle tijdlijn. Is de strook te laag voor twee rijen, dan onderaan;
    // staat het verhaal als blad onderin, dan erboven, zodat de gekozen kaart vrij blijft.
    const strook = T.stand !== 'tijdlijn', blad = pan.t - s.top - 34;
    let y = strook ? (H < 200 ? H - 30 : H * 0.5) : H * (W < 700 ? 0.46 : H < 420 ? 0.66 : 0.56);
    if (!pan.zij && paneelOpen() && blad > H * 0.25) y = Math.min(y, blad);
    asY = Math.round(y);
  }
  const hintWeg = () => { if (!hintEl.classList.contains('weg')) { hintEl.classList.add('weg'); hindVuil = vuil = true; } };

  function indeel() {
    const strook = T.stand !== 'tijdlijn';
    const nBoven = Math.max(0, Math.floor((asY - 4 - EERSTE - KAART_H) / RIJ) + 1);
    const nOnder = Math.max(0, Math.floor((H - asY - (strook ? 6 : 16) - EERSTE - KAART_H) / RIJ) + 1);
    const banen = {}, rustig = overzicht() && !T.tags.size && !T.gebied && !T.reis;      // in het overzicht alleen ankerpunten als kaart
    const plaats = k => {                                    // een vrije baan, of geen: dan blijft het een stip
      const x = k.x, hb = (k.anker ? 200 : 172) / 2, half = hb + 7, eerstOnder = k.idx % 2 === 1, vk = { l: x - hb, r: x + hb, t: 0, b: 0 };
      for (let n = 0; n < Math.max(nBoven, nOnder); n++) for (const onder of [eerstOnder, !eerstOnder]) {
        if (n >= (onder ? nOnder : nBoven)) continue;
        const id = (onder ? 'o' : 'b') + n, bezet = banen[id] || (banen[id] = []);
        if (bezet.some(([a, b]) => x - half < b && x + half > a)) continue;
        vk.t = onder ? asY + EERSTE + n * RIJ : asY - EERSTE - n * RIJ - KAART_H; vk.b = vk.t + KAART_H;
        if (hind.some(h => raakt(vk, h, RUIM))) continue;     // daar staat al iets: de titel, de teller, de hint of het verhaal
        bezet.push([x - half, x + half]); k.baan = { onder, k: n }; return;
      }
    };
    for (const k of alle) { k.x = X(k.jaar); k.baan = null; k.buiten = !!T.gebied && !inGebied(k); }
    // voorrang: de gekozen kaart en zijn verbindingen, dan wat op de kaart in beeld is, dan de rest
    const voor = T.gekozen ? [T.gekozen, ...D.naast(T.gekozen, T.reis)] : [];
    for (const k of voor) if (actief(k) && k.x > -500 && k.x < W + 500) plaats(k);
    for (const ronde of [false, true]) for (const k of volgorde) {
      if (k.baan || k.buiten !== ronde || !actief(k) || k.x < -500 || k.x > W + 500 || (rustig && !k.anker)) continue;
      plaats(k);
    }
  }

  function teken() {
    // welk tijdvak staat in het midden? De titel hoort daarbij, en de indeling houdt er rekening mee.
    const jm = Math.min(NU, jaarVan(v.o + focusX() / v.s));
    const vak = tijdvakken.find(t => jm >= t.van && jm < t.tot) || (jm < tijdvakken[0].van ? tijdvakken[0] : tijdvakken[tijdvakken.length - 1]);
    const R = T.reis, sleutel = R ? 'reis:' + R.id : overzicht() ? 'alles' : vak.titel;
    if (sleutel !== heroSleutel) {
      heroSleutel = sleutel;
      hero.innerHTML = R ? `<div class="h-oog" style="color:${esc(R.kleur)}">Op reis met ${esc(R.naam)}, ${esc(R.rol)}</div><h1>${esc(R.reis)}</h1><p>${esc(R.belofte)}</p>`
        : sleutel === 'alles'
        ? `<div class="h-oog">${esc(D.site.ondertitel)}</div><h1>${esc(D.site.titel)}</h1>${md(D.site.intro)}` + (D.gidsen.length ? `<div class="h-gidsen"><span>Of reis mee met een gids</span>${D.gidsen.map(g =>
            `<button data-gids="${esc(g.id)}" style="--k:${esc(g.kleur)}" title="${esc(g.naam)}, ${esc(g.rol)}: ${esc(g.reis)}">${gidsKop(g)}${esc(g.naam)}</button>`).join('')}</div>` : '')
        : `<div class="h-oog">${esc(vak.vanTxt)} – ${esc(vak.totTxt)} · ${vak.kaarten.length} kaarten</div><h1>${esc(vak.icoon)} ${esc(vak.titel)}</h1>${md(vak.intro, D.zoek)}`;
      hero.style.animation = 'none'; void hero.offsetWidth; hero.style.animation = '';
      hindVuil = true;
    }
    if (hindVuil) meetHind();
    if (asY !== asGezet) { asGezet = asY; stage.style.setProperty('--as', asY + 'px'); }
    for (const t of tijdvakken) {
      const x0 = X(t.van), w = X(t.tot) - x0 - 2;
      t.el.style.transform = `translateX(${x0}px)`; t.el.style.width = Math.max(0, w) + 'px';
      const span = t.el.firstChild;
      span.style.display = w < 90 ? 'none' : '';
      span.style.transform = `translateX(${Math.max(0, Math.min(12 - x0, w - 150))}px)`;
    }
    indeel();
    const buren = T.gekozen ? new Set(D.naast(T.gekozen, T.reis)) : null;
    // Alleen momenten met een kaartje staan als onderdeel in de pagina; de rest is een stip op één tekenvlak.
    // En alleen aanraken wat veranderd is: de pagina hoeft dan per beeldje bijna niets opnieuw uit te rekenen.
    for (const k of alle) {
      const t = k.t, el = k.el, inBeeld = actief(k) && k.x > -300 && k.x < W + 300, zicht = inBeeld && !!k.baan;
      k.stip = inBeeld && !k.baan;
      if (zicht !== t.zicht) { t.zicht = zicht; el.style.display = zicht ? '' : 'none'; }
      if (k.buiten !== t.buiten) { t.buiten = k.buiten; el.classList.toggle('buiten', k.buiten); }
      const buur = !!buren && buren.has(k);
      if (buur !== t.buur) { t.buur = buur; el.classList.toggle('buur', buur); }
      if (!zicht) continue;
      const x = k.x.toFixed(1);
      if (x !== t.x) { t.x = x; el.style.transform = `translate3d(${x}px,0,0)`; }
      const baan = k.baan ? (k.baan.onder ? 'o' : 'b') + k.baan.k : '';
      if (baan !== t.baan) {
        t.baan = baan; el.classList.toggle('stip', !k.baan);
        if (k.baan) {
          if (!t.kaart) vulKaart(k);
          const d = EERSTE + k.baan.k * RIJ;
          el.classList.toggle('onder', k.baan.onder);
          t.steel.style.transform = k.baan.onder ? `scaleY(${d})` : `translateY(${-d}px) scaleY(${d})`;
          t.kaart.style.transform = `translate(-50%,${k.baan.onder ? d : -(d + KAART_H)}px)`;
        }
      }
    }
    tekenStippen(buren);
    tikken();

    if (vak.kleur !== eraGezet) { eraGezet = vak.kleur; document.documentElement.style.setProperty('--era', vak.kleur); }

    // levensduur van de gekozen kaart
    const duur = $('#duur'), g = T.gekozen;

    // de gids staat bij de halte, en loopt over de as naar de volgende
    if (R && g && R.set.has(g)) {
      const doel = U(g.jaar);
      if (gidsVan !== R) { gidsVan = R; gidsU = doel; gidsje.innerHTML = gidsKop(R); gidsje.style.setProperty('--k', R.kleur); gidsje.hidden = false; }
      gidsU += (doel - gidsU) * 0.12;
      if (Math.abs(doel - gidsU) * v.s < 0.5) gidsU = doel; else nogEens = true;
      gidsje.style.transform = `translate3d(${((gidsU - v.o) * v.s).toFixed(1)}px,0,0)`;
      gidsje.classList.toggle('loopt', gidsU !== doel);
    } else if (gidsVan) { gidsVan = null; gidsje.hidden = true; }

    if (g && g.eind) { const x0 = X(g.jaar); duur.style.cssText = `display:block;transform:translateX(${x0}px);width:${Math.max(2, X(g.eind) - x0)}px;--k:${g.era.kleur}`; }
    else duur.style.display = 'none';

    // bogen naar de kaarten waarmee de gekozen kaart verbonden is; elke boog is aanklikbaar
    let bogen = '';
    if (g) {
      const x0 = X(g.jaar);
      for (const o of D.naast(g, T.reis)) {
        if (!actief(o)) continue;
        const x1 = Math.max(-1500, Math.min(W + 1500, X(o.jaar)));
        if ((x0 < 0 && x1 < 0) || (x0 > W && x1 > W) || Math.abs(x1 - x0) < 3) continue;
        const h = Math.min(asY - 20, 16 + Math.abs(x1 - x0) * 0.22);
        const d = `M${x0.toFixed(1)},${asY}Q${((x0 + x1) / 2).toFixed(1)},${(asY - 2 * h).toFixed(1)} ${x1.toFixed(1)},${asY}`;
        bogen += `<path class="boog" d="${d}" style="--k:${o.era.kleur}"/><path class="boog-raak" d="${d}" data-naar="${o.idx}"><title>${esc(o.titel)} · ${esc(o.wanneer)}</title></path>`;
      }
    }
    if (bogenEl.dataset.h !== bogen) { bogenEl.dataset.h = bogen; bogenEl.innerHTML = bogen; }

    // grafiek
    const G = D.grafieken[gi];
    if (G) {
      const P = G.punten, basis = H, hoog = Math.min(H - asY - 70, H * 0.3);
      const jl = Math.max(P[0].jaar, jaarVan(v.o)), jr = Math.min(P[P.length - 1].jaar, jaarVan(v.o + W / v.s));
      let d = '', dv = '';
      if (jr > jl && hoog > 20) {
        const pts = [{ jaar: jl, n: waardeOp(G, jl) }, ...P.filter(p => p.jaar > jl && p.jaar < jr), { jaar: jr, n: waardeOp(G, jr) }];
        let hi = Math.max(...pts.map(p => p.n)), lo = G.nul ? 0 : Math.min(...pts.map(p => p.n));
        if (hi - lo < 1e-9) { hi += 1; if (!G.nul) lo -= 1; }
        const yv = n => basis - 6 - (G.nul ? 0 : hoog * 0.1) - (n - lo) / (hi - lo) * hoog * (G.nul ? 1 : 0.85);
        d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.jaar).toFixed(1)},${yv(p.n).toFixed(1)}`).join('');
        dv = `${d}L${X(jr).toFixed(1)},${basis}L${X(jl).toFixed(1)},${basis}Z`;
      }
      $('#gLijn').setAttribute('d', d); $('#gVlak').setAttribute('d', dv);
      const jt = overzicht() ? NU : jm, moment = fmtMoment(jt);
      const inhoud = jt >= P[0].jaar ? '≈ ' + fmtWaarde(G, waardeOp(G, jt)) : G.soort === 'bevolking' ? 'minder dan ' + fmtBev(P[0].n) : 'geen gegevens zo ver terug';
      const html = `${esc(G.titel)} ${moment === 'nu' || NU - jt > 15000 ? moment : 'rond ' + moment}<br><b>${inhoud}</b>` + (D.grafieken.length > 1
        ? `<small>${D.grafieken.map((x, i) => i === gi ? '●' : '○').join('')} klik voor een andere grafiek</small>` : '');
      if (tellerEl.dataset.h !== html) { tellerEl.dataset.h = html; tellerEl.innerHTML = html; }
    }

    const mv = $('#miniVenster'), mw = $('#mini').clientWidth - 24;
    const ml = Math.max(0, (v.o - B0) / (B1 - B0)), mr = Math.min(1, (v.o + W / v.s - B0) / (B1 - B0));
    mv.style.left = 12 + ml * mw + 'px'; mv.style.width = Math.max(0, mr - ml) * mw + 'px';

    // de rest van het instrument laten weten wat er in beeld is
    const van = jaarVan(v.o), tot = Math.min(NU, jaarVan(v.o + W / v.s)), ov = overzicht();
    const vs = [Math.round(v.o * 400), Math.round(v.s * 4), ov, Math.round(U(jm) * 400)].join('|');
    if (vs !== vensterSleutel) { vensterSleutel = vs; zet({ venster: { van, tot, midden: ov ? NU : jm, overzicht: ov, tijdvak: vak } }, 'tijdlijn'); }
  }

  function waardeOp(G, j) {
    const P = G.punten;
    if (j <= P[0].jaar) return P[0].n;
    if (j >= P[P.length - 1].jaar) return P[P.length - 1].n;
    let i = 1; while (P[i].jaar < j) i++;
    const a = P[i - 1], b = P[i], t = (j - a.jaar) / (b.jaar - a.jaar);
    return G.log ? Math.exp(Math.log(a.n) + (Math.log(b.n) - Math.log(a.n)) * t) : a.n + (b.n - a.n) * t;
  }
  const fmtWaarde = (G, n) => G.soort === 'bevolking' ? fmtBev(n) : `${n.toLocaleString('nl-NL', { maximumFractionDigits: G.dec }).replace('-', '−')} ${G.eenheid}`;

  /* ---------- stippen: de momenten zonder kaartje ---------- */
  const sv = $('#stippen'), sx = sv.getContext('2d'), BG = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#0b0d1a';
  let zweef = null;                                        // de stip onder de muis
  function tekenStippen(buren) {
    const dpr = devicePixelRatio || 1;
    sx.setTransform(dpr, 0, 0, dpr, 0, 0); sx.clearRect(0, 0, W, 40);
    for (const ronde of [0, 1]) for (const k of alle) {     // eerst de randen in de achtergrondkleur, dan de stippen zelf
      if (!k.stip || k.x < -12 || k.x > W + 12) continue;
      const r = (k.anker ? 7 : 5) * (k === zweef ? 1.4 : 1);
      sx.globalAlpha = k.buiten ? 0.22 : 1;
      sx.beginPath(); sx.arc(k.x, 20, ronde ? r : r + 3, 0, 6.2832);
      sx.fillStyle = ronde ? k.era.kleur : BG; sx.fill();
      if (ronde && buren && buren.has(k)) { sx.beginPath(); sx.arc(k.x, 20, r + 4, 0, 6.2832); sx.strokeStyle = 'rgba(255,255,255,.7)'; sx.lineWidth = 2; sx.stroke(); }
    }
    sx.globalAlpha = 1;
  }
  function stipBij(e, marge) {
    const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (Math.abs(y - asY) > marge + 4 || e.target.closest('.kaart, .punt, #teller, .boog-raak')) return null;
    let beste = null, afstand = marge + 1;
    for (const k of alle) if (k.stip) { const d = Math.abs(k.x - x) - (k.anker ? 7 : 5); if (d < afstand) { afstand = d; beste = k; } }
    return beste;
  }
  stage.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || wijzers.size) return;
    const k = stipBij(e, 3);
    if (k !== zweef) { zweef = k; sv.parentNode.style.cursor = k ? 'pointer' : ''; stage.title = k ? `${k.titel} — ${k.wanneer}` : ''; vuil = true; }
  });
  stage.addEventListener('click', e => { if (gesleept) return; const k = stipBij(e, e.pointerType === 'mouse' ? 3 : 12); if (k) zet({ gekozen: k }, 'tijdlijn'); });

  /* ---------- sterrenhemel ---------- */
  const cv = $('#sterren'), ctx = cv.getContext('2d');
  const sterren = Array.from({ length: 240 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.3, d: Math.random() * 0.8 + 0.2, f: Math.random() * 6.28 }));
  const kalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tekenSterren(t) {
    const dpr = devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const schuif = (v.o + W / 2 / v.s) * 260;
    for (const s of sterren) {
      ctx.globalAlpha = kalm ? 0.5 : 0.3 + 0.35 * (1 + Math.sin(t / 900 + s.f)) / 2; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc((((s.x * W - schuif * s.d) % W) + W) % W, s.y * H, s.r, 0, 6.28); ctx.fill();
    }
  }

  function meet() {
    const pasend = W === 0 || overzicht(), midden = W ? v.o + W / 2 / v.s : 0, oudeS = v.s / (sMin || 1);
    W = stage.clientWidth; H = stage.clientHeight;
    if (!W || !H) return;
    pan = paneelVak(); hindVuil = true;
    const rand = Math.min(120, W * 0.21);                    // ruimte links en rechts, zodat randkaarten passen
    sMin = (W - 2 * rand) / (UMAX - UMIN); U0 = UMIN - rand / sMin; U1 = UMAX + rand / sMin; sMax = sMin * 400;
    if (pasend) { v.s = sMin; v.o = U0; } else { v.s = klemS(oudeS * sMin); v.o = midden - W / 2 / v.s; }   // zelfde moment in het midden houden
    klem();
    const dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr;
    sv.width = W * dpr; sv.height = 40 * dpr;
    vuil = true;
  }

  function frame(t) {
    if (anim) {
      const p = Math.min(1, (t - anim.t0) / anim.ms), e = anim.lineair ? p : p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      v.s = Math.exp(anim.l0 + (anim.l1 - anim.l0) * e - anim.sprong * Math.sin(Math.PI * e));
      v.o = anim.c0 + (anim.c1 - anim.c0) * e - anim.fx / v.s;
      klem(); vuil = true;
      if (p === 1) { const klaar = anim.klaar; anim = null; if (klaar) klaar(); }
    }
    if (W !== stage.clientWidth || H !== stage.clientHeight) meet();
    const beweegt = vuil;
    if (vuil && W) { nogEens = false; teken(); vuil = nogEens; }
    if (W && (beweegt || t - sterT > 66)) { sterT = t; tekenSterren(t); }      // in rust volstaat het fonkelen op 15 beeldjes per seconde
    requestAnimationFrame(frame);
  }

  /* ---------- reageren op de toestand ---------- */
  op((w, bron) => {
    if ('gekozen' in w) {
      if (vorigeGekozen) vorigeGekozen.el.classList.remove('gekozen');
      const k = vorigeGekozen = T.gekozen;
      if (k) {
        k.el.classList.add('gekozen');
        const x = X(k.jaar), inBeeld = !overzicht() && x > 90 && x < vrijB() - 90;
        if (!(bron === 'kaart' && inBeeld)) vlieg(U(k.jaar), Math.max(v.s, vakS(k.era)));   // vanaf de kaart gekozen en al in beeld: laat de tijd staan
      }
    }
    if (T.gekozen || T.reis) hintWeg();
    if ('stand' in w) requestAnimationFrame(meet);
    if (!('venster' in w)) vuil = hindVuil = true;          // het verhaal kan open of dicht zijn gegaan, de titel anders
  });

  /* ---------- bediening ---------- */
  const wijzers = new Map(); let sleep = null, knijp = 0;
  const stop = () => { anim = null; };
  $('#teller').addEventListener('click', () => {
    if (D.grafieken.length < 2) return;
    gi = (gi + 1) % D.grafieken.length; vuil = true;
    try { localStorage.setItem('grafiek', D.grafieken[gi].id); } catch (e) { }
  });
  bogenEl.addEventListener('click', e => { const p = e.target.closest('[data-naar]'); if (p) zet({ gekozen: alle[+p.dataset.naar] }, 'tijdlijn'); });
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('#teller, .boog-raak, .h-gidsen')) return;
    wijzers.set(e.pointerId, e); stop();
    if (wijzers.size === 1) sleep = { x: e.clientX, o: v.o, bezig: false };
    else if (wijzers.size === 2) { const [a, b] = [...wijzers.values()]; knijp = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); sleep = null; }
  });
  stage.addEventListener('pointermove', e => {
    if (!wijzers.has(e.pointerId)) return;
    wijzers.set(e.pointerId, e);
    if (wijzers.size === 1 && sleep) {
      const dx = e.clientX - sleep.x;
      if (!sleep.bezig && Math.abs(dx) > 4) { sleep.bezig = true; stage.dispatchEvent(new CustomEvent('gebruiker')); stage.setPointerCapture(e.pointerId); stage.classList.add('sleept'); hintWeg(); }
      if (sleep.bezig) { v.o = sleep.o - dx / v.s; klem(); vuil = true; }
    } else if (wijzers.size === 2) {
      const [a, b] = [...wijzers.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (knijp) zoomOm((a.clientX + b.clientX) / 2 - stage.getBoundingClientRect().left, d / knijp);
      knijp = d;
    }
  });
  const los = e => { wijzers.delete(e.pointerId); if (sleep && sleep.bezig) { gesleept = true; setTimeout(() => gesleept = false, 60); } sleep = null; knijp = 0; stage.classList.remove('sleept'); };
  stage.addEventListener('pointerup', los); stage.addEventListener('pointercancel', los);
  stage.addEventListener('wheel', e => {
    e.preventDefault(); stop(); stage.dispatchEvent(new CustomEvent('gebruiker')); hintWeg();
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomOm(e.clientX - stage.getBoundingClientRect().left, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    else { v.o += e.deltaX / v.s; klem(); vuil = true; }
  }, { passive: false });

  const mini = $('#mini'); let miniSleep = false;
  const miniNaar = e => {
    const r = mini.getBoundingClientRect(), u = B0 + Math.min(1, Math.max(0, (e.clientX - r.left - 12) / (r.width - 24))) * (B1 - B0);
    if (overzicht()) { const j = jaarVan(u), t = tijdvakken.find(x => j >= x.van && j < x.tot); if (t) naarTijdvak(t); return; }
    stop(); v.o = u - W / v.s / 2; klem(); vuil = true;
  };
  mini.addEventListener('pointerdown', e => { stage.dispatchEvent(new CustomEvent('gebruiker')); miniSleep = !overzicht(); mini.setPointerCapture(e.pointerId); miniNaar(e); });
  mini.addEventListener('pointermove', e => { if (miniSleep) miniNaar(e); });
  mini.addEventListener('pointerup', () => miniSleep = false);

  addEventListener('resize', meet);
  meet();
  requestAnimationFrame(frame);
  requestAnimationFrame(() => stage.classList.add('klaar'));
  setTimeout(hintWeg, 9000);
  // titel of teller van maat veranderd (andere tekst, ander lettertype): opnieuw meten
  new ResizeObserver(() => { vuil = hindVuil = true; }).observe(hero);
  new ResizeObserver(r => { const m = Math.ceil(r[0].contentRect.width / 40) + '|' + Math.round(r[0].contentRect.height); if (m !== tellerMaat) { tellerMaat = m; vuil = hindVuil = true; } }).observe(tellerEl);

  return {
    naarTijdvak, naarOverzicht, naarBereik, stop,
    zoom: f => zoomOm(focusX(), f),
    naarJaar: (jaar, s) => vlieg(U(Math.min(NU, jaar)), s || v.s),
    // de tijd laten lopen van het ene jaar naar het andere, op het huidige zoomniveau
    speelAf(vanJaar, totJaar, ms, klaar) {
      const s = klemS(Math.max(v.s, sMin * 3.2));
      v.s = s; v.o = U(vanJaar) - focusX() / s; klem();
      vlieg(U(Math.min(NU, totJaar)), s, focusX(), ms, true); anim.klaar = klaar;
    },
    loopt: () => !!anim,
    tel: () => ({ kaartjes: alle.filter(k => k.t.zicht).length, stippen: alle.filter(k => k.stip).length, gedimd: alle.filter(k => (k.stip || k.t.zicht) && k.buiten).length })   // voor de rooktest
  };
}
