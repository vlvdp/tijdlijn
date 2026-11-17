/* Rooktest: bestuurt een echte (onzichtbare) Chrome en loopt de belangrijkste handelingen na.

   Gebruik:  node tools/rooktest.mjs [map-voor-schermafbeeldingen]
   Vereist:  de site draait op http://localhost:8765 (./start.sh) en Google Chrome is geïnstalleerd.
   Geen pakketten nodig; praat rechtstreeks met Chrome via het DevTools-protocol. */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL0 = process.env.SITE || 'http://localhost:8765/';
const UIT = process.argv[2] || join(tmpdir(), 'tijdlijn-rooktest');
mkdirSync(UIT, { recursive: true });
const POORT = 9300 + Math.floor(Math.random() * 500);
const wacht = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--remote-debugging-port=${POORT}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chr-'))}`, '--window-size=1440,860', ...(process.env.CHROME_ARGS || '').split('|').filter(Boolean), 'about:blank'], { stdio: 'ignore' });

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
const sleep = async (x1, y1, x2, y2) => {
  await muis('mousePressed', x1, y1);
  for (let i = 1; i <= 8; i++) { await muis('mouseMoved', x1 + (x2 - x1) * i / 8, y1 + (y2 - y1) * i / 8); await wacht(16); }
  await muis('mouseReleased', x2, y2);
};
const wiel = (x, y, dy) => stuur('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy });
const toets = async (key, code = key, vk = 0) => {
  await stuur('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
  await stuur('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
};
const midden = sel => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })()`);
const klikOp = async sel => {                       // klikt op het eerste zichtbare stuk van het element (ook bij een link over twee regels)
  const m = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getClientRects()[0]; return r ? [r.left + Math.min(r.width / 2, 20), r.top + r.height / 2, r.width] : null; })()`);
  if (!m || !m[2]) throw new Error('niet zichtbaar: ' + sel);
  await klik(m[0], m[1]);
};
const overzicht = async () => { await toets('0', 'Digit0', 48); await wacht(1600); };
const foto = async naam => {
  const r = await stuur('Page.captureScreenshot', { format: 'png' });
  const pad = join(UIT, naam + '.png'); writeFileSync(pad, Buffer.from(r.data, 'base64')); return pad;
};
const scherm = (w, h, mobiel = false) => stuur('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobiel ? 2 : 1, mobile: mobiel });
const laad = async (hash = '') => {
  await stuur('Page.navigate', { url: 'about:blank' }); await wacht(100);
  await stuur('Page.navigate', { url: URL0 + '?intro=0' + hash });
  for (let i = 0; i < 100; i++) { await wacht(150); if (await js(`document.querySelectorAll('.ev').length > 0 && document.querySelector('#stage').classList.contains('klaar')`).catch(() => false)) break; }
  await wacht(900);
};

let goed = 0, mis = 0;
async function test(naam, fn) {
  try { const extra = await fn(); goed++; console.log('  ok   ' + naam + (extra ? '  (' + extra + ')' : '')); }
  catch (e) { mis++; console.log('  FOUT ' + naam + '\n       ' + String(e.message).split('\n')[0]); }
}
const eis = (v, tekst) => { if (!v) throw new Error(tekst); };
const paneelTitel = () => js(`document.querySelector('#paneel.open h2')?.textContent || ''`);
const hero = () => js(`document.querySelector('#hero h1')?.textContent.trim() || ''`);

const stand = async naam => { await klikOp(`#standen button[data-s="${naam}"]`); await wacht(900); };
const kaartKlaar = async () => { for (let i = 0; i < 80; i++) { if (await js(`(() => { const m = window.tijdlijnApp && tijdlijnApp.kaart.map; return !!(m && m.getLayer && m.getLayer('tl-kaarten') && m.loaded()); })()`).catch(() => false)) return; await wacht(250); } throw new Error('kaart laadt niet'); };
const spelden = () => js(`[...document.querySelectorAll('#kaart .speld')].map(s => s.dataset.n).join('|')`);
const beeld = () => js(`(() => { const m = tijdlijnApp.kaart.map; return [m.getCenter().lng.toFixed(2), m.getCenter().lat.toFixed(2), m.getZoom().toFixed(2)].join(' '); })()`);
const kies = titel => js(`tijdlijnApp.zet({ gekozen: tijdlijnApp.D.zoek(${JSON.stringify(titel)}) }, 'test')`);
const naarVak = async n => { await klikOp('#mTijd'); await wacht(250); await klikOp(`#chips .chip[data-v="${n}"]`); await wacht(1800); };

try {
  await verbind();
  await stuur('Runtime.enable'); await stuur('Page.enable');
  await scherm(1440, 860);
  await stuur('Page.navigate', { url: URL0 }); await wacht(1500);
  await js(`localStorage.clear()`); await laad();

  console.log('Tijdlijn');
  await test('laadt alle kaarten', async () => { const n = await js(`document.querySelectorAll('.ev').length`); eis(n > 1000, 'maar ' + n + ' kaarten'); return n + ' kaarten'; });
  await test('in het overzicht staan alleen ankerpunten als kaart', async () => {
    const r = await js(`(() => { const k = [...document.querySelectorAll('.ev:not(.stip)')].filter(e => e.style.display !== 'none'); return [k.length, k.filter(e => !e.classList.contains('anker')).length]; })()`);
    eis(r[0] > 5 && r[1] === 0, `${r[0]} kaarten, waarvan ${r[1]} geen anker`); return r[0] + ' ankerkaarten';
  });
  await foto('tijdlijn-overzicht');
  await test('kaart aanklikken opent het verhaal', async () => { await klikOp('.ev:not(.stip) .kaart'); await wacht(1500); const t = await paneelTitel(); eis(t, 'paneel bleef dicht'); return t; });
  await test('pijltje rechts gaat naar de volgende kaart', async () => { const a = await paneelTitel(); await toets('ArrowRight', 'ArrowRight', 39); await wacht(1400); const b = await paneelTitel(); eis(b && b !== a, 'titel bleef ' + a); return a + ' → ' + b; });
  await test('adres van de kaart staat in de adresbalk', async () => { const h = await js('location.hash'); eis(h.length > 2 && !/^#\d+$/.test(h), 'hash is ' + h); return h; });
  await test('Esc sluit het verhaal', async () => { await toets('Escape', 'Escape', 27); await wacht(700); eis(!(await paneelTitel()), 'paneel bleef open'); });
  await test('scrollen zoomt in', async () => { await overzicht(); const a = await hero(); for (let i = 0; i < 4; i++) { await wiel(900, 430, -400); await wacht(60); } await wacht(600); const b = await hero(); eis(b !== a, 'kop bleef "' + a + '"'); return b; });
  await test('slepen verschuift de tijd', async () => { const a = await js(`document.querySelector('#ticks').textContent`); await sleep(700, 300, 250, 300); await wacht(400); const b = await js(`document.querySelector('#ticks').textContent`); eis(a !== b, 'schaal veranderde niet'); });
  await test('menu Tijdvakken springt naar een tijdperk', async () => { await naarVak(5); const h = await hero(); eis(/Middeleeuwen/.test(h), 'kop is ' + h); return h; });
  await test('themafilter verbergt andere kaarten, werelddelen staan erbij', async () => {
    const zicht = `(() => { const t = tijdlijnApp.tijdlijn.tel(); return t.kaartjes + t.stippen; })()`, a = await js(zicht);
    await klikOp('#mTags'); await wacht(300);
    eis(await js(`document.querySelectorAll('#themas button[data-t="afrika"], #themas button[data-t="oost-azie"]').length`) === 2, 'werelddelen ontbreken');
    await klikOp('#themas button[data-t="muziek"]'); await wacht(500); const b = await js(zicht); eis(b < a, `zichtbaar ${a} → ${b}`);
    await klikOp('#themas button:not([data-t])'); await wacht(300); await toets('Escape', 'Escape', 27); return `${a} → ${b} zichtbaar`;
  });
  await test('zoeken vindt en opent een kaart', async () => {
    await klikOp('#zoek'); await stuur('Input.insertText', { text: 'voltaire' }); await wacht(400);
    eis(await js(`document.querySelectorAll('#zoekRes button').length > 0`), 'geen treffers');
    await toets('Enter', 'Enter', 13); await wacht(1600); const t = await paneelTitel(); eis(/Voltaire/.test(t), 'opende ' + t); return t;
  });
  await test('wiki-link in het verhaal springt naar een andere kaart', async () => { const a = await paneelTitel(); await klikOp('#paneel .p-tekst a.wiki'); await wacht(1600); const b = await paneelTitel(); eis(b && b !== a, 'bleef op ' + a); return a + ' → ' + b; });
  await test('verbonden kaarten en tijdgenoten staan in het verhaal', async () => { const n = await js(`document.querySelectorAll('#paneel .p-terug a').length`); eis(n > 3, 'maar ' + n); return n + ' links'; });
  await test('verbindingsboog op de tijdlijn is aanklikbaar', async () => {
    const a = await paneelTitel(), n = await js(`document.querySelectorAll('.boog-raak').length`); eis(n > 0, 'geen bogen');
    const p = await js(`(() => { for (const b of document.querySelectorAll('.boog-raak')) { const L = b.getTotalLength(); for (const f of [0.5, 0.35, 0.65]) { const q = b.getPointAtLength(L * f), r = document.querySelector('#grafiek').getBoundingClientRect(), x = r.left + q.x, y = r.top + q.y; if (x > 60 && x < 950 && y > 70 && document.elementFromPoint(x, y) === b) return [x, y]; } } return null; })()`);
    eis(p, 'geen vrij stuk boog in beeld'); await klik(p[0], p[1]); await wacht(1600);
    const b = await paneelTitel(); eis(b && b !== a, 'bleef op ' + a); return `${n} bogen; ${a} → ${b}`;
  });
  await foto('tijdlijn-kaart');
  await toets('Escape', 'Escape', 27); await wacht(500);
  await test('grafiek wisselt bij klik op het getal', async () => { const a = await js(`document.querySelector('#teller').textContent`); await klikOp('#teller b'); await wacht(400); const b = await js(`document.querySelector('#teller').textContent`); eis(a !== b, 'bleef gelijk'); return b.slice(0, 40); });
  await test('gids: alleen de haltes van de reis zijn te zien, de gids vertelt', async () => {
    await overzicht(); const voor = await js(`(() => { const t = tijdlijnApp.tijdlijn.tel(); return t.kaartjes + t.stippen; })()`);
    await klikOp('#mGids'); await wacht(300); await klikOp('#gidsen [data-gids]'); await wacht(1600);
    const n = await js(`tijdlijnApp.T.reis.haltes.length`), zicht = await js(`(() => { const t = tijdlijnApp.tijdlijn.tel(); return t.kaartjes + t.stippen; })()`);
    eis(zicht === n && zicht < voor, `${zicht} te zien, reis heeft ${n} haltes`); eis(await js(`!!document.querySelector('#paneel.open .g-knop[data-a="begin"]')`), 'geen welkom');
    await foto('gids-welkom');
    await klikOp('#paneel [data-a="begin"]'); await wacht(1600);
    eis(await js(`!!document.querySelector('#paneel .g-tekst') && document.querySelector('#paneel .p-nav span').textContent.startsWith('halte 1 /')`), 'geen vertelling bij halte 1');
    const a = await paneelTitel(); await toets('ArrowRight', 'ArrowRight', 39); await wacht(1500); const b = await paneelTitel(); eis(b && b !== a, 'pijltje gaat niet naar de volgende halte'); await foto('gids-halte');
    for (let i = 0; i < n; i++) { await toets('ArrowRight', 'ArrowRight', 39); await wacht(250); }
    await wacht(1300); eis(await js(`document.querySelector('#paneel h2').textContent`) === 'Tot slot', 'geen afscheid aan het eind');
    await klikOp('#paneel [data-a="stopgids"]:not(.p-sluit)'); await wacht(900);
    eis(await js(`!tijdlijnApp.T.reis && !document.querySelector('#paneel.open')`), 'reis stopte niet');
    eis(await js(`(() => { const t = tijdlijnApp.tijdlijn.tel(); return t.kaartjes + t.stippen; })()`) === voor, 'niet alles kwam terug');
    return `${n} haltes van ${voor}`;
  });
  await test('Reis opent achtereenvolgens ankerpunten', async () => { await overzicht(); await klikOp('#mGids'); await wacht(300); await klikOp('#reis'); await wacht(1800); const a = await paneelTitel(); eis(a, 'niets geopend'); await klikOp('#mGids'); await wacht(300); await klikOp('#reis'); await toets('Escape', 'Escape', 27); await wacht(500); return a; });

  console.log('Kaart: tweede blik op dezelfde kaarten');
  await naarVak(4);
  await test('stand Kaart toont de kaart boven de tijdlijn', async () => {
    await stand('kaart'); await kaartKlaar(); await wacht(1800);
    const r = await js(`(() => { const k = document.querySelector('#kaart').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return [k.height, s.height, s.top - k.bottom]; })()`);
    eis(r[0] > 300 && r[1] > 200 && Math.abs(r[2]) < 3, 'indeling: ' + r.map(Math.round)); const n = (await spelden()).split('|').length; eis(n > 5, 'maar ' + n + ' spelden'); return `kaart ${Math.round(r[0])} px, tijdlijn ${Math.round(r[1])} px, ${n} spelden`;
  });
  await test('ondergrond toont standaard geen steden en wegen van nu', async () => {
    const n = await js(`(() => { const m = tijdlijnApp.kaart.map; return m.getStyle().layers.filter(l => ['place', 'transportation', 'boundary'].includes(l['source-layer']) && m.getLayoutProperty(l.id, 'visibility') !== 'none').length; })()`); eis(n === 0, n + ' moderne lagen zichtbaar');
  });
  await test('tijdlijn bepaalt de kaart: ander tijdvak, andere spelden', async () => { const a = await spelden(); await naarVak(7); await wacht(900); const b = await spelden(); eis(a !== b, 'spelden bleven gelijk'); return 'Oudheid → Revoluties'; });
  await test('kaart bepaalt de tijdlijn: wat buiten beeld ligt wordt gedimd', async () => {
    eis(await js(`document.querySelectorAll('.ev.buiten').length`) === 0, 'al gedimd bij de hele wereld');
    await js(`void tijdlijnApp.kaart.map.jumpTo({ center: [105, 34], zoom: 3.6 })`); await wacht(1200);
    const r = await js(`(() => { const t = tijdlijnApp.tijdlijn.tel(); return [document.querySelectorAll('.ev.buiten').length, t.kaartjes + t.stippen - t.gedimd]; })()`);
    eis(r[0] > 20 && r[1] > 0, `gedimd ${r[0]}, in beeld ${r[1]}`); await foto('kaart-china'); return `${r[0]} gedimd, ${r[1]} in het gebied`;
  });
  await test('kaart slepen en zoomen werkt', async () => {
    const m = await midden('#kaart'), a = await beeld(); await sleep(m[0], m[1], m[0] - 180, m[1] + 40); await wacht(700); const b = await beeld(); eis(a !== b, 'slepen deed niets');
    for (let i = 0; i < 3; i++) { await wiel(m[0], m[1], 300); await wacht(120); } await wacht(900); const c = await beeld(); eis(c !== b, 'zoomen deed niets');
    await js(`void tijdlijnApp.kaart.map.jumpTo({ center: [20, 30], zoom: 1.4 })`); await wacht(900);
  });
  await test('speld aanklikken opent hetzelfde verhaal en licht op in de tijdlijn', async () => {
    const p = await js(`(() => { const r = [...document.querySelectorAll('#kaart .speld')].map(s => s.getBoundingClientRect()).find(r => r.left > 80 && r.left < 950 && r.top > 80 && r.top < 480); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`);
    eis(p, 'geen speld in beeld'); await klik(p[0], p[1]); await wacht(1600); const t = await paneelTitel(); eis(t, 'paneel bleef dicht');
    eis(await js(`document.querySelector('.ev.gekozen b').textContent`) === t, 'tijdlijn licht iets anders op'); eis(await js(`!!document.querySelector('#kaart .speld.gekozen')`), 'speld niet gemarkeerd'); return t;
  });
  await test('Esc sluit het verhaal, de kaart blijft', async () => { await toets('Escape', 'Escape', 27); await wacht(600); eis(!(await paneelTitel()), 'paneel bleef open'); eis(await js(`document.body.dataset.stand`) === 'kaart', 'stand veranderde'); });
  await test('rijk kiezen toont zijn gebied en een balk van opkomst tot val', async () => {
    await kies('Het Romeinse Rijk'); await wacht(3500);
    const n = await js(`tijdlijnApp.kaart.map.querySourceFeatures('tl-rijken').filter(f => f.properties.gekozen).length`); eis(n > 0, 'gebied niet getekend');
    eis(await js(`getComputedStyle(document.querySelector('#duur')).display`) !== 'none', 'geen levensduurbalk'); await foto('kaart-romeinse-rijk'); return n + ' vlakken';
  });
  await test('laag Rijken en staten: klik op een gebied opent het rijk', async () => {
    await toets('Escape', 'Escape', 27); await naarVak(4); await klikOp('#lagen button[data-l="rijken"]'); await wacht(3500);
    eis(await js(`tijdlijnApp.kaart.map.querySourceFeatures('tl-rijken').length`) > 5, 'geen rijken'); eis(/Grenzen rond/.test(await js(`document.querySelector('.l-status').textContent`)), 'geen status');
    await js(`void tijdlijnApp.kaart.map.jumpTo({ center: [8, 44], zoom: 3.4 })`); await wacht(1500);
    const p = await js(`(() => { const m = tijdlijnApp.kaart.map, q = m.project([9.0, 40.1]), r = document.querySelector('#kaart').getBoundingClientRect(); return [r.left + q.x, r.top + q.y]; })()`);
    await klik(p[0], p[1]); await wacht(1800); const t = await paneelTitel(); eis(/Romeinse/.test(t), 'opende "' + t + '"'); await foto('kaart-rijken'); return t;
  });
  await test('gebied zonder eigen kaart geeft naam en moment', async () => {
    await toets('Escape', 'Escape', 27); await wacht(400);
    const p = await js(`(() => { const m = tijdlijnApp.kaart.map, r = document.querySelector('#kaart').getBoundingClientRect();
      for (let y = 110; y < r.height - 40; y += 22) for (let x = 60; x < Math.min(r.width, 960) - 40; x += 22) {
        const f = m.queryRenderedFeatures([x, y], { layers: ['tl-rijken-vlak'] })[0];
        if (f && f.properties.idx < 0 && !f.properties.vaag && document.elementFromPoint(r.left + x, r.top + y) === m.getCanvas() && !m.queryRenderedFeatures([x, y], { layers: ['tl-kaarten', 'tl-routes', 'tl-routes-rand'] }).length) return [r.left + x, r.top + y, f.properties.nl];
      } return null; })()`);
    if (!p) return 'alle gebieden in beeld hebben een kaart';
    await klik(p[0], p[1]); await wacht(700); const t = await js(`document.querySelector('.tl-popup')?.textContent || ''`); eis(t, 'geen melding bij ' + p[2]); return t.slice(0, 60);
  });
  await test('route is een kaart met een lijn: de zijderoute', async () => {
    await klikOp('#lagen button[data-l=""]'); await kies('De zijderoute'); await wacht(2500);
    const n = await js(`tijdlijnApp.kaart.map.querySourceFeatures('tl-routes').filter(f => f.properties.gekozen).length`); eis(n > 0, 'route niet getekend'); await foto('kaart-zijderoute'); return await paneelTitel();
  });
  await test('verbindingsbogen op de kaart, en aanklikbaar', async () => {
    await kies('Voltaire'); await wacht(2500);
    const n = await js(`tijdlijnApp.kaart.map.querySourceFeatures('tl-bogen').length`); eis(n > 0, 'geen bogen');
    const p = await js(`(() => { const m = tijdlijnApp.kaart.map, r = document.querySelector('#kaart').getBoundingClientRect(); for (const f of m.querySourceFeatures('tl-bogen')) { const c = f.geometry.coordinates; for (const i of [Math.floor(c.length * 0.5), Math.floor(c.length * 0.7), Math.floor(c.length * 0.3)]) { const q = m.project(c[i]), x = r.left + q.x, y = r.top + q.y; if (x > 60 && x < 950 && y > 80 && y < 500 && document.elementFromPoint(x, y) === m.getCanvas()) return [x, y]; } } return null; })()`);
    eis(p, 'geen vrij stuk boog in beeld'); await klik(p[0], p[1]); await wacht(1600); const t = await paneelTitel(); eis(t && !/Voltaire/.test(t), 'bleef op ' + t); await foto('kaart-bogen'); return `${n} bogen; klik opent ${t}`;
  });
  await test('gegevenslaag ligt over de kaart, met legenda', async () => {
    await toets('Escape', 'Escape', 27); await klikOp('#lagen button[data-l="landgebruik"]'); await wacht(3500);
    eis(await js(`tijdlijnApp.kaart.map.getPaintProperty('tl-raster', 'raster-opacity') > 0`), 'laag niet zichtbaar'); eis(await js(`document.querySelectorAll('.l-legenda span').length > 0`), 'geen legenda');
    await klikOp('#lagen button[data-l=""]'); await wacht(600); eis(await js(`tijdlijnApp.kaart.map.getPaintProperty('tl-raster', 'raster-opacity') === 0`), 'laag bleef staan');
  });
  await test('Wereld van nu zet steden en wegen van vandaag aan', async () => {
    await klikOp('#lagen button[data-nu]'); await wacht(600);
    eis(await js(`(() => { const m = tijdlijnApp.kaart.map; return m.getStyle().layers.filter(l => l['source-layer'] === 'place' && m.getLayoutProperty(l.id, 'visibility') !== 'none').length; })()`) > 0, 'bleven uit'); await klikOp('#lagen button[data-nu]'); await wacht(300);
  });

  console.log('Aarde door de tijd');
  await test('stand Aarde toont de bol met tekst', async () => {
    await stand('aarde'); await wacht(2500);
    eis(await js(`document.querySelectorAll('.ev.buiten').length`) === 0, 'tijdlijn bleef gedimd na het verlaten van de kaart');
    const vol = await js(`(() => { const c = document.querySelector('#aarde canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 400) if (d[i]) n++; return n; })()`);
    eis(vol > 200, 'bol is leeg'); eis((await js(`document.querySelector('.a-titel').textContent`)).length > 2, 'geen tekst'); await foto('aarde-nu');
  });
  await test('de tijdlijn stuurt de aarde: ijstijd met lagere zee', async () => {
    await naarVak(2); await wacht(2500); const t = await js(`document.querySelector('.a-tijd').textContent`); eis(/geleden/.test(t), 'tijd is ' + t);
    await js(`tijdlijnApp.zet({ gekozen: tijdlijnApp.D.zoek('Het koudste moment') }, 'test')`); await wacht(3500);
    const s = await js(`document.querySelector('.l-status').textContent`); eis(/Zeespiegel −1[0-3]\d m/.test(s), 'status: ' + s); await foto('aarde-ijstijd'); await toets('Escape', 'Escape', 27); return s;
  });
  await test('gegevenslaag op de aarde, en afspelen laat de tijd lopen', async () => {
    await klikOp('#lagen button[data-l="begroeiing"]'); await wacht(2500); eis(await js(`document.querySelectorAll('.l-legenda span').length > 3`), 'geen legenda'); await foto('aarde-begroeiing');
    await klikOp('#lagen button[data-l=""]'); await klikOp('#lagen button[data-speel]'); await wacht(1500); const a = await js(`document.querySelector('.a-tijd').textContent`); await wacht(2500);
    const b = await js(`document.querySelector('.a-tijd').textContent`); await foto('aarde-diepe-tijd'); await klikOp('#lagen button[data-speel]'); eis(a !== b && /miljoen/.test(a), `tijd ${a} → ${b}`); return a + ' → ' + b;
  });
  await test('terug naar Tijdlijn herstelt de volle tijdlijn', async () => {
    await stand('tijdlijn'); await wacht(600); eis(await js(`getComputedStyle(document.querySelector('#boven')).display`) === 'none', 'kaartdeel bleef staan');
    eis(await js(`document.querySelector('#stage').clientHeight`) > 600, 'tijdlijn niet volledig');
  });

  console.log('Telefoon (390 × 844)');
  await scherm(390, 844, true); await laad();
  await test('past binnen het scherm', async () => { const w = await js('document.documentElement.scrollWidth'); eis(w <= 392, 'pagina is ' + w + ' breed'); });
  await foto('mobiel-overzicht');
  await test('kaart aantikken opent het verhaal onderin', async () => {
    await klikOp('.ev:not(.stip) .kaart'); await wacht(1500); eis(await paneelTitel(), 'paneel bleef dicht');
    const r = await js(`(() => { const r = document.querySelector('#paneel').getBoundingClientRect(); return [r.left, r.right]; })()`); eis(r[0] >= 0 && r[1] <= 391, 'paneel valt buiten beeld: ' + r.map(Math.round));
  });
  await klikOp('.p-sluit'); await wacht(500);
  await test('stand Kaart past op een telefoon', async () => {
    await stand('kaart'); await kaartKlaar(); await wacht(2000);
    const r = await js(`(() => { const k = document.querySelector('#kaart').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return [k.width, k.height, s.height]; })()`); eis(r[0] > 380 && r[1] > 250 && r[2] > 180, 'indeling: ' + r.map(Math.round)); await foto('mobiel-kaart'); return r.map(Math.round).join(' × ');
  });
  await js(`localStorage.clear()`);
} catch (e) { mis++; console.log('AFGEBROKEN: ' + e.message); }

console.log(`\n${goed} geslaagd, ${mis} mislukt. Schermafbeeldingen in ${UIT}`);
if (fouten.length) { console.log('Fouten in de pagina:'); [...new Set(fouten)].slice(0, 12).forEach(f => console.log('  ' + f.slice(0, 300))); }
try { ws.close(); } catch (e) { }
chrome.kill();
process.exit(mis || fouten.length ? 1 : 0);
