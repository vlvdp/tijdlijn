/* Overlapcontrole: zet de site in een reeks toestanden en schermmaten, vraagt van elk zichtbaar blok de rechthoek op
   en meldt elke overlap die niet bedoeld is. Bestuurt (net als rooktest.mjs) een onzichtbare Chrome via het
   DevTools-protocol, zonder pakketten.

   Gebruik:  node tools/overlap.mjs [map-voor-schermafbeeldingen] [--maat 390x844] [--toestand kaart] [--fotos]
             --maat en --toestand beperken de ronde (toestand: begin van de naam, bv. "tijdlijn" of "kaart: laag");
             --fotos bewaart van elke toestand een schermafbeelding, niet alleen van de gevallen
   Vereist:  de site draait op http://localhost:8765 (./start.sh) en Google Chrome is geïnstalleerd.
   Foutcode 1 als er iets overlapt.

   Blokken: de kop (als balk, en zijn onderdelen onderling), de titel (#hero), elk kaartje, het verhaalpaneel,
   #teller, #hint, #lagen, de tekst bij de aarde en de bol, #mini, uitgeklapte menu's, de zoekresultaten, en op de
   kaart de spelden, een popup en de bronvermelding. De as, de stelen, de bogen en de levensduurbalk zijn dunne
   lijnen en geen blokken: die mogen achter kaartjes door. */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL0 = process.env.SITE || 'http://localhost:8765/';
const args = process.argv.slice(2), optie = n => { const i = args.indexOf('--' + n); return i < 0 ? '' : args.splice(i, 2)[1] || ''; };
const ALLE_FOTOS = args.includes('--fotos') && !!args.splice(args.indexOf('--fotos'), 1);   // ook van toestanden zonder overlap
const ALLEEN_MAAT = optie('maat'), ALLEEN_TOESTAND = optie('toestand').toLowerCase();
const UIT = args[0] || join(tmpdir(), 'tijdlijn-overlap');
mkdirSync(UIT, { recursive: true });

const MATEN = [
  { w: 1440, h: 860 }, { w: 1280, h: 720 }, { w: 1024, h: 700 },
  { w: 820, h: 1100, naam: 'tablet staand' }, { w: 390, h: 844, mobiel: true, naam: 'telefoon' }, { w: 844, h: 390, mobiel: true, naam: 'telefoon liggend' }
];

/* ---------- bedoelde overlappen, elk met een reden ---------- */
const UITZONDERINGEN = [
  { reden: 'een uitgeklapt menu of de zoekresultaten vallen tijdelijk over de inhoud eronder (en liggen dan bovenop)',
    als: (a, b) => (a.soort === 'menu') !== (b.soort === 'menu') && ![a, b].some(x => x.soort === 'kop' || x.soort === 'kopdeel' || x.soort === 'mini'), bovenop: 'menu' },
  // Op een telefoon is het verhaal een blad over de onderste helft. Het dekt tijdelijk de onderrand af: de grafiekwaarde,
  // de kaartlagen met de bronvermelding en de tekst bij de aarde. Vrij blijven: de kop, de titel, de kaartjes (het gekozen
  // kaartje staat erboven), de spelden (de gekozen speld staat erboven) en de bol. De strook onder kaart of aarde ligt
  // er ook onder; daar staan dan alleen stippen.
  { reden: 'telefoon: het verhaalblad dekt tijdelijk de onderrand af (grafiekwaarde, kaartlagen, bronvermelding, tekst bij de aarde)',
    als: (a, b) => [a, b].some(x => x.soort === 'paneel' && x.blad) && [a, b].some(x => ['teller', 'lagen', 'bron', 'azij'].includes(x.soort)) }
];

/* ---------- Chrome ---------- */
const POORT = 9800 + Math.floor(Math.random() * 500);
const wacht = ms => new Promise(r => setTimeout(r, ms));
const profiel = mkdtempSync(join(tmpdir(), 'chr-overlap-'));
const chrome = spawn(CHROME, ['--headless=new', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--remote-debugging-port=${POORT}`,
  `--user-data-dir=${profiel}`, '--window-size=1440,860', ...(process.env.CHROME_ARGS || '').split('|').filter(Boolean), 'about:blank'], { stdio: 'ignore' });
let gesloten = false;
const sluit = () => { if (gesloten) return; gesloten = true; try { ws.close(); } catch (e) { } try { chrome.kill(); } catch (e) { } try { rmSync(profiel, { recursive: true, force: true }); } catch (e) { } };
process.on('exit', sluit);                                 // ook bij een fout: alleen de eigen Chrome sluiten
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { sluit(); process.exit(130); });
process.on('uncaughtException', e => { console.error('AFGEBROKEN: ' + e.message); sluit(); process.exit(2); });
process.on('unhandledRejection', e => { console.error('AFGEBROKEN: ' + (e && e.message || e)); sluit(); process.exit(2); });

let ws, nr = 0;
const open_ = new Map(), fouten = [];
async function verbind() {
  for (let i = 0; i < 50; i++) {
    try {
      const lijst = await (await fetch(`http://127.0.0.1:${POORT}/json`)).json();
      const pag = lijst.find(p => p.type === 'page');
      if (pag) { ws = new WebSocket(pag.webSocketDebuggerUrl); break; }
    } catch (e) { }
    await wacht(200);
  }
  if (!ws) throw new Error('Chrome start niet');
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', m => {
    const d = JSON.parse(m.data);
    if (d.id && open_.has(d.id)) { open_.get(d.id)(d); open_.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') fouten.push('UITZONDERING: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') fouten.push('console.error: ' + d.params.args.map(a => a.value ?? a.description).join(' '));
  });
}
const stuur = (method, params = {}) => new Promise((ok, fout) => {
  const id = ++nr; open_.set(id, d => d.error ? fout(new Error(method + ': ' + d.error.message)) : ok(d.result));
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async expr => {
  const r = await stuur('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('js: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n  in: ' + expr.slice(0, 120));
  return r.result.value;
};
const muis = (type, x, y, extra = {}) => stuur('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
const klik = async (x, y) => { await muis('mouseMoved', x, y, { buttons: 0 }); await muis('mousePressed', x, y); await muis('mouseReleased', x, y); };
const wiel = (x, y, dy) => stuur('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy });
const toets = async (key, code = key, vk = 0) => {
  await stuur('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
  await stuur('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
};
const esc = () => toets('Escape', 'Escape', 27);
const klikOp = async sel => {
  const m = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getClientRects()[0]; return r ? [r.left + Math.min(r.width / 2, 20), r.top + r.height / 2, r.width] : null; })()`);
  if (!m || !m[2]) throw new Error('niet zichtbaar: ' + sel);
  await klik(m[0], m[1]);
};
const foto = async naam => {
  const r = await stuur('Page.captureScreenshot', { format: 'png' });
  const pad = join(UIT, naam + '.png'); writeFileSync(pad, Buffer.from(r.data, 'base64')); return pad;
};
const scherm = (w, h, mobiel = false) => stuur('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobiel ? 2 : 1, mobile: mobiel });
const laad = async () => {
  await stuur('Page.navigate', { url: 'about:blank' }); await wacht(100);
  await stuur('Page.navigate', { url: URL0 + '?intro=0' });
  for (let i = 0; i < 100; i++) { await wacht(150); if (await js(`!!window.tijdlijnApp && document.querySelectorAll('.ev').length > 0 && document.querySelector('#stage').classList.contains('klaar')`).catch(() => false)) break; }
  await wacht(700);
};

/* ---------- in de pagina: de blokken opvragen ---------- */
const BLOKKEN = `(() => {
  const uit = [], vw = innerWidth, vh = innerHeight;
  const zicht = e => { if (!e) return false; const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05; };
  const vak = r => [r.left, r.top, r.right, r.bottom];
  const snij = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  const voeg = (soort, naam, r, extra) => { if (r[2] - r[0] > 0.5 && r[3] - r[1] > 0.5) uit.push({ soort, naam, r: r.map(x => Math.round(x * 10) / 10), ...extra }); };
  const el = (soort, naam, sel, extra) => { const e = typeof sel === 'string' ? document.querySelector(sel) : sel; if (zicht(e)) voeg(soort, naam, vak(e.getBoundingClientRect()), extra); };
  // de tekst zelf (niet het vak eromheen), plus knoppen en plaatjes
  const inkt = e => { const r = [1e9, 1e9, -1e9, -1e9], neem = q => { if (q.width > 0 && q.height > 0) { r[0] = Math.min(r[0], q.left); r[1] = Math.min(r[1], q.top); r[2] = Math.max(r[2], q.right); r[3] = Math.max(r[3], q.bottom); } };
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), rg = document.createRange();
    for (let n; (n = w.nextNode());) { if (!n.nodeValue.trim() || !zicht(n.parentElement)) continue; rg.selectNodeContents(n); const p = n.parentElement.closest('p, h1, div, button').getBoundingClientRect(); for (const q of rg.getClientRects()) if (q.top < p.bottom - 2 && q.left < p.right - 2) neem({ left: q.left, top: q.top, right: Math.min(q.right, p.right), bottom: q.bottom, width: q.width, height: q.height }); }   // afgekapte tekst telt tot waar hij zichtbaar is
    e.querySelectorAll('button, img').forEach(b => { if (zicht(b)) neem(b.getBoundingClientRect()); });
    return r; };

  const kop = document.querySelector('.kop'), delen = [['.merk', 'het merk'], ['#zoek', 'het zoekveld'], ['#standen', 'de standen'], ['#mTijd', 'knop Tijdvakken'], ['#mTags', "knop Thema's"], ['#mGids', 'knop Gidsen']];
  let onder = 0;
  for (const [s, n] of delen) { const e = document.querySelector(s); if (zicht(e)) { const r = e.getBoundingClientRect(); if (r.width > 0) { onder = Math.max(onder, r.bottom); voeg('kopdeel', n, vak(r), {}); } } }
  if (zicht(kop)) voeg('kop', 'de kop', [0, 0, vw, onder], {});

  const stage = document.querySelector('#stage'), sr = vak(stage.getBoundingClientRect());
  const hero = document.querySelector('#hero'); if (zicht(hero)) voeg('hero', 'de titel (#hero)', inkt(hero), {});
  for (const ev of document.querySelectorAll('#evs .ev')) {
    if (ev.style.display === 'none' || ev.classList.contains('stip')) continue;
    const k = ev.querySelector('.kaart'); if (!zicht(k) || !zicht(ev)) continue;
    const r = vak(k.getBoundingClientRect()), s = snij(r, sr);
    voeg('kaartje', 'kaartje "' + k.querySelector('b').textContent + '"', s, { gekozen: ev.classList.contains('gekozen'), afgesneden: r[1] < sr[1] - 1 || r[3] > sr[3] + 1 });
  }
  const pan = document.querySelector('#paneel.open'); if (zicht(pan)) { const r = pan.getBoundingClientRect(); voeg('paneel', 'het verhaalpaneel', vak(r), { blad: vw <= 700 && r.width > vw * 0.8 }); }
  el('teller', 'de grafiekwaarde (#teller)', '#teller');
  const hint = document.querySelector('#hint'); if (zicht(hint) && !hint.classList.contains('weg')) voeg('hint', 'de hint', vak(hint.getBoundingClientRect()), {});
  const lagen = document.querySelector('#lagen'); if (lagen && !lagen.hidden) el('lagen', 'de kaartlagen (#lagen)', lagen);
  if (document.body.dataset.stand === 'aarde') { el('azij', 'de tekst bij de aarde', '#aarde .a-zij'); el('bol', 'de bol', '#aarde canvas'); }
  el('mini', 'de minibalk', '#mini');
  document.querySelectorAll('.menu.open .uitklap').forEach(m => el('menu', 'menu ' + m.getAttribute('aria-label'), m, { sel: '#' + m.id }));
  el('menu', 'de zoekresultaten', '#zoekRes.open', { sel: '#zoekRes' });
  if (document.body.dataset.stand === 'kaart') {
    const kr = vak(document.querySelector('#kaart').getBoundingClientRect());
    document.querySelectorAll('#kaart .speld').forEach(s => { if (zicht(s)) voeg('speld', 'speld "' + (s.dataset.n || '').split(' · ')[0] + '"', snij(vak(s.getBoundingClientRect()), kr), { gekozen: s.classList.contains('gekozen') }); });
    el('popup', 'de popup', '#kaart .maplibregl-popup-content');
    el('bron', 'de bronvermelding', '#kaart .maplibregl-ctrl-attrib');
  }
  return { vw, vh, stand: document.body.dataset.stand, blokken: uit, gekozen: !!tijdlijnApp.T.gekozen, heeftBol: !!(tijdlijnApp.T.gekozen && tijdlijnApp.T.gekozen.bol) };
})()`;
const RUST = `(() => { const a = window.tijdlijnApp; if (!a) return 'laden'; if (a.tijdlijn.loopt()) return 'tijdlijn beweegt';
  const m = a.T.stand === 'kaart' && a.kaart.map; if (a.T.stand === 'kaart' && !(m && m.getLayer && m.getLayer('tl-kaarten') && m.loaded() && !m.isMoving())) return 'kaart beweegt'; return ''; })()`;
const handtekening = m => m.blokken.map(b => b.soort + b.naam + b.r.map(Math.round).join(',')).join('|');
async function meet() {                                     // wacht tot alles stilstaat en geef dan de blokken
  let vorige = '', m = null;
  for (let i = 0; i < 40; i++) {
    await wacht(250);
    if (await js(RUST)) { vorige = ''; continue; }
    m = await js(BLOKKEN); const h = handtekening(m);
    if (h === vorige) return m; vorige = h;
  }
  return m || await js(BLOKKEN);
}

/* ---------- beoordelen ---------- */
const px = n => Math.round(n);
async function beoordeel(m, verwacht = {}) {
  const gevallen = [], B = m.blokken;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    const a = B[i], b = B[j];
    if ((a.soort === 'kop' && b.soort === 'kopdeel') || (a.soort === 'kopdeel' && b.soort === 'kop')) continue;   // de kop bestaat uit zijn delen
    const x0 = Math.max(a.r[0], b.r[0]), y0 = Math.max(a.r[1], b.r[1]), x1 = Math.min(a.r[2], b.r[2]), y1 = Math.min(a.r[3], b.r[3]);
    if (x1 - x0 < 1 || y1 - y0 < 1) continue;
    const u = UITZONDERINGEN.find(u => u.als(a, b));
    if (u && u.bovenop) {                                    // mag alleen als het menu ook echt bovenop ligt
      const menu = a.soort === u.bovenop ? a : b, boven = await js(`(() => { const e = document.elementFromPoint(${(x0 + x1) / 2}, ${(y0 + y1) / 2}); return !!(e && e.closest(${JSON.stringify(menu.sel)})); })()`);
      if (!boven) gevallen.push({ tekst: `${menu.naam} ligt ónder ${(menu === a ? b : a).naam} (${px(x1 - x0)} × ${px(y1 - y0)} px)`, vak: [[x0, y0, x1, y1]] });
      continue;
    }
    if (u) continue;
    gevallen.push({ tekst: `${a.naam} × ${b.naam}: ${px(x1 - x0)} × ${px(y1 - y0)} px`, vak: [[x0, y0, x1, y1]] });
  }
  for (const b of B) {                                       // niets valt buiten het scherm of wordt afgesneden
    if (['kopdeel', 'menu', 'paneel', 'lagen', 'hero', 'teller', 'popup', 'azij', 'bol', 'hint'].includes(b.soort) && (b.r[0] < -1 || b.r[2] > m.vw + 1 || b.r[1] < -1 || b.r[3] > m.vh + 1))
      gevallen.push({ tekst: `${b.naam} valt buiten het scherm (${b.r.map(px).join(', ')})`, vak: [b.r] });
    if (b.afgesneden) gevallen.push({ tekst: `${b.naam} wordt boven of onder afgesneden`, vak: [b.r] });
  }
  // wat de bezoeker nodig heeft, moet er staan: niet oplossen door te verbergen
  for (const s of verwacht.soorten || []) if (!B.some(b => b.soort === s)) gevallen.push({ tekst: `ontbreekt: ${s}`, vak: [] });
  if (verwacht.gekozen && m.stand === 'tijdlijn' && !B.some(b => b.soort === 'kaartje' && b.gekozen)) gevallen.push({ tekst: 'het gekozen kaartje staat niet in beeld', vak: [] });
  if (verwacht.gekozen && m.stand === 'kaart' && m.heeftBol && !B.some(b => b.soort === 'speld' && b.gekozen)) gevallen.push({ tekst: 'de gekozen speld staat niet in beeld', vak: [] });
  if (m.vh < 500) verwacht = { ...verwacht, kaartjes: Math.min(1, verwacht.kaartjes || 0), spelden: 0 };   // liggende telefoon: één rij kaartjes, en een kaart van een paar vingers hoog
  if (verwacht.kaartjes && B.filter(b => b.soort === 'kaartje').length < verwacht.kaartjes) gevallen.push({ tekst: `maar ${B.filter(b => b.soort === 'kaartje').length} kaartjes in beeld (verwacht minstens ${verwacht.kaartjes})`, vak: [] });
  if (verwacht.spelden && B.filter(b => b.soort === 'speld').length < verwacht.spelden) gevallen.push({ tekst: `maar ${B.filter(b => b.soort === 'speld').length} spelden in beeld (verwacht minstens ${verwacht.spelden})`, vak: [] });
  return gevallen;
}
const markeer = vakken => js(`(() => { const d = document.createElement('div'); d.id = 'overlapmerk'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;pointer-events:none';
  for (const v of ${JSON.stringify(vakken)}) { const i = document.createElement('i'); i.style.cssText = 'position:absolute;box-sizing:border-box;border:2px solid #ff2d55;background:rgba(255,45,85,.3);left:' + (v[0] - 2) + 'px;top:' + (v[1] - 2) + 'px;width:' + (v[2] - v[0] + 4) + 'px;height:' + (v[3] - v[1] + 4) + 'px'; d.append(i); }
  document.body.append(d); })()`);

/* ---------- toestanden ---------- */
const A = 'tijdlijnApp';
const zet = w => js(`void ${A}.zet(${w}, 'test')`);
const kies = titel => js(`(() => { const k = ${A}.D.zoek(${JSON.stringify(titel)}); if (!k) throw new Error('kaart bestaat niet: ' + ${JSON.stringify(titel)}); ${A}.zet({ gekozen: k }, 'test'); })()`);
const vakNr = n => js(`void ${A}.tijdlijn.naarTijdvak(${A}.D.tijdvakken[${n}])`);
const stand = async s => { if (await js(`${A}.T.stand`) !== s) { await zet(`{ stand: '${s}' }`); await wacht(500); } if (s === 'kaart') await kaartKlaar(); };
const kaartKlaar = async () => { for (let i = 0; i < 100; i++) { if (await js(`(() => { const m = ${A}.kaart.map; return !!(m && m.getLayer && m.getLayer('tl-kaarten') && m.loaded()); })()`).catch(() => false)) return; await wacht(250); } throw new Error('kaart laadt niet'); };
const kaal = async () => {                                  // alles dicht en uit, terug naar het overzicht
  await js(`(() => { const z = document.querySelector('#zoek'); z.value = ''; z.dispatchEvent(new Event('input')); z.blur(); document.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open'));
    document.querySelectorAll('#lagen details[open]').forEach(d => d.open = false); })()`);
  await esc(); await esc();
  await js(`(() => { const a = ${A}; if (a.T.reis || a.T.gekozen) a.zet({ reis: null, gekozen: null }, 'gids'); if (a.T.tags.size) a.zet({ tags: new Set() }, 'test'); if (a.T.laag) a.zet({ laag: '' }, 'test');
    if (a.kaart.map && a.T.stand === 'kaart') a.kaart.map.jumpTo({ center: [20, 28], zoom: 1.3 }); })()`);   // kaart terug naar de hele wereld (een popup verdwijnt dan ook)
};
const overzicht = async () => { await js(`void ${A}.tijdlijn.naarOverzicht()`); await wacht(300); };
const hintTerug = () => js(`void document.querySelector('#hint').classList.remove('weg')`);   // de hint staat er de eerste 9 tellen: die toestand vasthouden
const menu = async id => { await js(`document.querySelector('#${id}').click()`); await wacht(350); };
const typ = async tekst => { await js(`document.querySelector('#zoek').focus()`); await stuur('Input.insertText', { text: tekst }); await wacht(400); };
const eersteKaartje = () => js(`(() => { const e = [...document.querySelectorAll('#evs .ev:not(.stip)')].filter(e => e.style.display !== 'none'); const k = e[Math.floor(e.length / 2)]; if (!k) throw new Error('geen kaartje in beeld'); k.querySelector('.kaart').click(); })()`);
const gids = async n => { await js(`document.querySelectorAll('#gidsen [data-gids]')[${n}].click()`); await wacht(600); };
const kaartNaar = (lon, lat, z) => js(`void ${A}.kaart.map.jumpTo({ center: [${lon}, ${lat}], zoom: ${z} })`);
const popup = async () => {                                 // klik op een gebied zonder eigen kaart
  const p = await js(`(() => { const m = ${A}.kaart.map, r = document.querySelector('#kaart').getBoundingClientRect();
    for (let y = 60; y < r.height - 20; y += 18) for (let x = 30; x < r.width - 30; x += 18) {
      const f = m.queryRenderedFeatures([x, y], { layers: ['tl-rijken-vlak'] })[0];
      if (f && f.properties.idx < 0 && document.elementFromPoint(r.left + x, r.top + y) === m.getCanvas() && !m.queryRenderedFeatures([x, y], { layers: ['tl-kaarten', 'tl-routes', 'tl-routes-rand'] }).length) return [r.left + x, r.top + y];
    } return null; })()`);
  if (!p) throw new Error('geen gebied zonder kaart in beeld');
  await klik(p[0], p[1]); await wacht(500);
  if (!(await js(`!!document.querySelector('.tl-popup')`))) throw new Error('popup verscheen niet');
};

// elke toestand: naam, hoe je er komt (vanuit een kale pagina in de genoemde stand), en wat er minstens moet staan
const TOESTANDEN = [
  ['tijdlijn: overzicht', 'tijdlijn', async () => { await overzicht(); await hintTerug(); }, { soorten: ['kop', 'hero', 'teller', 'mini'], kaartjes: 3 }],
  ['tijdlijn: tijdvak Oudheid', 'tijdlijn', async () => { await vakNr(4); await hintTerug(); }, { soorten: ['hero', 'teller'], kaartjes: 3 }],
  ['tijdlijn: tijdvak Kosmos (begin van de tijd)', 'tijdlijn', async () => { await vakNr(0); }, { soorten: ['hero'], kaartjes: 1 }],
  ['tijdlijn: tijdvak Moderne tijd (eind van de tijd)', 'tijdlijn', async () => { await vakNr(8); }, { soorten: ['hero'], kaartjes: 2 }],
  ['tijdlijn: diep ingezoomd', 'tijdlijn', async m => { await vakNr(6); await wacht(1500); for (let i = 0; i < 5; i++) { await wiel(m.w * 0.55, m.h * 0.5, -400); await wacht(60); } }, { soorten: ['hero'], kaartjes: 2 }],
  ['tijdlijn: kaart gekozen', 'tijdlijn', async () => { await vakNr(5); await wacht(1500); await eersteKaartje(); }, { soorten: ['paneel', 'hero'], gekozen: true }],
  ['tijdlijn: persoon gekozen (met bogen)', 'tijdlijn', async () => { await kies('Voltaire'); }, { soorten: ['paneel'], gekozen: true }],
  ['tijdlijn: kaart gekozen vanuit het overzicht', 'tijdlijn', async () => { await overzicht(); await kies('De oerknal'); }, { soorten: ['paneel'], gekozen: true }],
  ['tijdlijn: thema aan (overzicht)', 'tijdlijn', async () => { await overzicht(); await zet(`{ tags: new Set(['muziek']) }`); await hintTerug(); }, { soorten: ['hero'], kaartjes: 3 }],
  ['tijdlijn: thema aan (tijdvak)', 'tijdlijn', async () => { await zet(`{ tags: new Set(['kennis']) }`); await vakNr(7); }, { soorten: ['hero'], kaartjes: 2 }],
  ['tijdlijn: gids welkom', 'tijdlijn', async () => { await gids(0); }, { soorten: ['paneel', 'hero'], kaartjes: 1 }],
  ['tijdlijn: gids halte 1', 'tijdlijn', async () => { await gids(1); await wacht(900); await js(`document.querySelector('#paneel [data-a="begin"]').click()`); }, { soorten: ['paneel', 'hero'], gekozen: true }],
  ['tijdlijn: gids halte 3', 'tijdlijn', async () => { await gids(2); await wacht(900); await js(`document.querySelector('#paneel [data-a="begin"]').click()`); for (let i = 0; i < 2; i++) { await wacht(1300); await toets('ArrowRight', 'ArrowRight', 39); } }, { soorten: ['paneel'], gekozen: true }],
  ['tijdlijn: menu Tijdvakken open', 'tijdlijn', async () => { await menu('mTijd'); }, { soorten: ['menu'] }],
  ["tijdlijn: menu Thema's open", 'tijdlijn', async () => { await menu('mTags'); }, { soorten: ['menu'] }],
  ['tijdlijn: menu Gidsen open', 'tijdlijn', async () => { await menu('mGids'); }, { soorten: ['menu'] }],
  ["tijdlijn: menu Thema's open naast het verhaal", 'tijdlijn', async () => { await kies('Het Romeinse Rijk'); await wacht(1500); await menu('mTags'); }, { soorten: ['menu', 'paneel'] }],
  ['tijdlijn: menu Gidsen open naast het verhaal', 'tijdlijn', async () => { await kies('Het Romeinse Rijk'); await wacht(1500); await menu('mGids'); }, { soorten: ['menu', 'paneel'] }],
  ['tijdlijn: zoekresultaten open', 'tijdlijn', async () => { await typ('rome'); }, { soorten: ['menu'] }],
  ['tijdlijn: zoekresultaten open naast het verhaal', 'tijdlijn', async () => { await kies('Voltaire'); await wacht(1500); await typ('de'); }, { soorten: ['menu', 'paneel'] }],

  ['kaart: overzicht, geen laag', 'kaart', async () => { await overzicht(); }, { soorten: ['lagen'], spelden: 3 }],
  ['kaart: tijdvak Oudheid, geen laag', 'kaart', async () => { await vakNr(4); }, { soorten: ['lagen'], spelden: 3, kaartjes: 1 }],
  ['kaart: ingezoomd op Europa', 'kaart', async () => { await vakNr(6); await wacht(1500); await kaartNaar(10, 47, 3.6); }, { soorten: ['lagen'], spelden: 2 }],
  ['kaart: laag Rijken en staten', 'kaart', async () => { await vakNr(4); await zet(`{ laag: 'rijken' }`); await wacht(2500); }, { soorten: ['lagen'], spelden: 1 }],
  ['kaart: laag Landgebruik (legenda)', 'kaart', async () => { await vakNr(5); await zet(`{ laag: 'landgebruik' }`); await wacht(2500); }, { soorten: ['lagen'], spelden: 2 }],
  ['kaart: laag Bevolking, toelichting open', 'kaart', async () => { await vakNr(7); await zet(`{ laag: 'bevolking' }`); await wacht(2500); await js(`void (document.querySelector('#lagen details').open = true)`); await wacht(300); await js(`void ${A}.kaart.map.fire('moveend')`); }, { soorten: ['lagen'] }],
  ['kaart: kaart gekozen', 'kaart', async () => { await vakNr(4); await wacht(1500); await kies('Het Romeinse Rijk'); await wacht(2500); }, { soorten: ['paneel', 'lagen'], gekozen: true }],
  ['kaart: persoon gekozen (met bogen)', 'kaart', async () => { await kies('Voltaire'); await wacht(2500); }, { soorten: ['paneel', 'lagen'], gekozen: true }],
  ['kaart: laag en gekozen kaart', 'kaart', async () => { await zet(`{ laag: 'landgebruik' }`); await kies('De zijderoute'); await wacht(3000); }, { soorten: ['paneel', 'lagen'] }],
  ['kaart: gids halte 1', 'kaart', async () => { await gids(4); await wacht(900); await js(`document.querySelector('#paneel [data-a="begin"]').click()`); await wacht(2500); }, { soorten: ['paneel', 'lagen'] }],
  ['kaart: popup bij een gebied zonder kaart', 'kaart', async () => { await vakNr(4); await zet(`{ laag: 'rijken' }`); await wacht(3000); await popup(); }, { soorten: ['popup', 'lagen'] }],
  ["kaart: menu Thema's open", 'kaart', async () => { await vakNr(4); await wacht(1200); await menu('mTags'); }, { soorten: ['menu'] }],
  ['kaart: zoekresultaten open', 'kaart', async () => { await vakNr(4); await wacht(1200); await typ('rome'); }, { soorten: ['menu'] }],

  ['aarde: nu, tekst ernaast', 'aarde', async () => { await overzicht(); }, { soorten: ['azij', 'bol', 'lagen'] }],
  ['aarde: tijdvak Kosmos', 'aarde', async () => { await vakNr(0); await wacht(2500); }, { soorten: ['azij', 'bol', 'lagen'] }],
  ['aarde: tijdvak Leven', 'aarde', async () => { await vakNr(1); await wacht(2500); }, { soorten: ['azij', 'bol', 'lagen'] }],
  ['aarde: tijdvak Mens', 'aarde', async () => { await vakNr(2); await wacht(2500); }, { soorten: ['azij', 'bol', 'lagen'] }],
  ['aarde: laag Begroeiing (legenda)', 'aarde', async () => { await vakNr(2); await zet(`{ laag: 'begroeiing' }`); await wacht(2500); }, { soorten: ['azij', 'bol', 'lagen'] }],
  ['aarde: laag Temperatuur, toelichting open', 'aarde', async () => { await vakNr(2); await zet(`{ laag: 'temperatuur' }`); await wacht(2000); await js(`void (document.querySelector('#lagen details').open = true)`); }, { soorten: ['azij', 'bol', 'lagen'] }],
  ['aarde: kaart gekozen', 'aarde', async () => { await kies('Het koudste moment'); await wacht(2500); }, { soorten: ['paneel', 'bol', 'lagen'] }],
  ['aarde: laag en gekozen kaart', 'aarde', async () => { await zet(`{ laag: 'begroeiing' }`); await kies('Het koudste moment'); await wacht(2500); }, { soorten: ['paneel', 'bol', 'lagen'] }],
  ['aarde: menu Tijdvakken open', 'aarde', async () => { await menu('mTijd'); }, { soorten: ['menu'] }]
];

/* ---------- de ronde ---------- */
let gemeten = 0, totaal = 0, kapot = 0;
const perMaat = [];
try {
  await verbind();
  await stuur('Runtime.enable'); await stuur('Page.enable');
  await scherm(1440, 860);
  await stuur('Page.navigate', { url: URL0 + '?intro=0' }); await wacht(1200);
  await js(`localStorage.clear()`);
  for (const m of MATEN) {
    const maat = `${m.w}×${m.h}`;
    if (ALLEEN_MAAT && ALLEEN_MAAT.replace('×', 'x') !== `${m.w}x${m.h}`) continue;
    console.log(`\n${maat}${m.naam ? ' (' + m.naam + ')' : ''}`);
    await scherm(m.w, m.h, !!m.mobiel); await js(`localStorage.clear()`); await laad();
    let n = 0;
    for (const [naam, st, maak, verwacht] of TOESTANDEN) {
      if (ALLEEN_TOESTAND && !naam.toLowerCase().startsWith(ALLEEN_TOESTAND)) continue;
      try {
        await kaal(); await stand(st); await overzicht(); await wacht(200);
        await maak(m);
        const gevallen = await beoordeel(await meet(), verwacht);
        gemeten++; n += gevallen.length; totaal += gevallen.length;
        const bestand = `${m.w}x${m.h} ${naam.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
        if (!gevallen.length) { console.log('  ok    ' + naam); if (ALLE_FOTOS) await foto(bestand); continue; }
        console.log(`  FOUT  ${naam}: ${gevallen.length}`);
        gevallen.slice(0, 14).forEach(g => console.log('          ' + g.tekst));
        if (gevallen.length > 14) console.log(`          … en nog ${gevallen.length - 14}`);
        await markeer(gevallen.flatMap(g => g.vak));
        await foto(bestand);
        await js(`document.querySelector('#overlapmerk')?.remove()`);
      } catch (e) { kapot++; console.log(`  ?     ${naam}: niet gemeten (${String(e.message).split('\n')[0]})`); }
    }
    perMaat.push(`${maat}: ${n}`);
  }
  await js(`localStorage.clear()`);
} catch (e) { kapot++; console.log('AFGEBROKEN: ' + e.message); }

console.log(`\n${gemeten} toestanden gemeten, ${totaal} overlappen${perMaat.length ? ' (' + perMaat.join(' · ') + ')' : ''}${kapot ? `, ${kapot} niet gemeten` : ''}.`);
console.log('Bedoeld en daarom niet geteld:'); UITZONDERINGEN.forEach(u => console.log('  - ' + u.reden));
if (totaal) console.log('Schermafbeeldingen van de gevallen in ' + UIT);
if (fouten.length) { console.log('Fouten in de pagina:'); [...new Set(fouten)].slice(0, 12).forEach(f => console.log('  ' + f.slice(0, 300))); }
sluit();
process.exit(totaal || kapot || fouten.length ? 1 : 0);
