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
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chr-'))}`, '--window-size=1440,860', 'about:blank'], { stdio: 'ignore' });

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
  await stuur('Page.navigate', { url: URL0 + hash });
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

try {
  await verbind();
  await stuur('Runtime.enable'); await stuur('Page.enable');
  await scherm(1440, 860);
  await laad();
  console.log('Tijdlijn');
  await test('laadt alle kaarten', async () => { const n = await js(`document.querySelectorAll('.ev').length`); eis(n > 300, 'maar ' + n + ' kaarten'); return n + ' kaarten'; });
  await foto('tijdlijn-overzicht');
  await test('kaart aanklikken opent het verhaal', async () => {
    await klikOp('.ev:not(.stip) .kaart'); await wacht(1500);
    const t = await paneelTitel(); eis(t, 'paneel bleef dicht'); return t;
  });
  await test('pijltje rechts gaat naar de volgende kaart', async () => {
    const a = await paneelTitel(); await toets('ArrowRight', 'ArrowRight', 39); await wacht(1400);
    const b = await paneelTitel(); eis(b && b !== a, 'titel bleef ' + a); return a + ' → ' + b;
  });
  await test('adres van de kaart staat in de adresbalk', async () => { const h = await js('location.hash'); eis(h.length > 2 && !/^#\d+$/.test(h), 'hash is ' + h); return h; });
  await test('Esc sluit het verhaal', async () => { await toets('Escape', 'Escape', 27); await wacht(700); eis(!(await paneelTitel()), 'paneel bleef open'); });
  await test('in het overzicht staan alleen ankerpunten als kaart', async () => {
    await overzicht();
    const r = await js(`(() => { const k = [...document.querySelectorAll('.ev:not(.stip)')].filter(e => e.style.display !== 'none'); return [k.length, k.filter(e => !e.classList.contains('anker')).length]; })()`);
    eis(r[0] > 5 && r[1] === 0, `${r[0]} kaarten, waarvan ${r[1]} geen anker`); return r[0] + ' ankerkaarten';
  });
  await test('scrollen zoomt in', async () => {
    const a = await hero(); for (let i = 0; i < 4; i++) { await wiel(900, 430, -400); await wacht(60); } await wacht(600);
    const b = await hero(); eis(b !== a, 'kop bleef "' + a + '"'); return b;
  });
  await test('slepen verschuift de tijd', async () => {
    const a = await js(`document.querySelector('#ticks').textContent`); await sleep(700, 300, 250, 300); await wacht(400);
    const b = await js(`document.querySelector('#ticks').textContent`); eis(a !== b, 'schaal veranderde niet');
  });
  await test('menu Tijdvakken springt naar een tijdperk', async () => {
    await klikOp('#mTijd'); await wacht(300); eis(await js(`!!document.querySelector('.menu.open #chips')`), 'menu klapte niet uit');
    await klikOp('#chips .chip:nth-child(6)'); await wacht(1700);
    const h = await hero(); eis(/Middeleeuwen/.test(h), 'kop is ' + h); return h;
  });
  await test('werelddelen staan in het themamenu', async () => {
    const n = await js(`document.querySelectorAll('#themas button[data-t="afrika"], #themas button[data-t="oost-azie"]').length`); eis(n === 2, 'ontbreken');
  });
  await test('themafilter verbergt andere kaarten', async () => {
    const zicht = `[...document.querySelectorAll('.ev')].filter(e => e.style.display !== 'none').length`;
    const a = await js(zicht);
    await klikOp('#mTags'); await wacht(300); await klikOp('#themas button[data-t="muziek"]'); await wacht(500);
    const b = await js(zicht); eis(b < a && b >= 0, `zichtbaar ${a} → ${b}`);
    await klikOp('#themas button:not([data-t])'); await wacht(300); await toets('Escape', 'Escape', 27);
    return `${a} → ${b} zichtbaar`;
  });
  await test('zoeken vindt en opent een kaart', async () => {
    await klikOp('#zoek'); await stuur('Input.insertText', { text: 'voltaire' }); await wacht(400);
    eis(await js(`document.querySelectorAll('#zoekRes button').length > 0`), 'geen treffers');
    await toets('Enter', 'Enter', 13); await wacht(1600);
    const t = await paneelTitel(); eis(/Voltaire/.test(t), 'opende ' + t); return t;
  });
  await test('wiki-link in het verhaal springt naar een andere kaart', async () => {
    const a = await paneelTitel(); await klikOp('#paneel .p-tekst a.wiki'); await wacht(1600);
    const b = await paneelTitel(); eis(b && b !== a, 'bleef op ' + a); return a + ' → ' + b;
  });
  await test('tijdgenoten staan bij een persoon', async () => { const n = await js(`document.querySelectorAll('#paneel .p-terug a').length`); eis(n > 0, 'geen'); return n + ' links'; });
  await foto('tijdlijn-kaart');
  await toets('Escape', 'Escape', 27); await wacht(500);
  await test('grafiek wisselt bij klik op het getal', async () => {
    const a = await js(`document.querySelector('#teller').textContent`); await klikOp('#teller b'); await wacht(400);
    const b = await js(`document.querySelector('#teller').textContent`); eis(a !== b, 'bleef gelijk'); return b.slice(0, 40);
  });
  await test('Reis opent achtereenvolgens ankerpunten', async () => {
    await overzicht(); await klikOp('#reis'); await wacht(1800);
    const a = await paneelTitel(); eis(a, 'niets geopend'); await klikOp('#reis'); await toets('Escape', 'Escape', 27); await wacht(500); await overzicht(); return a;
  });

  console.log('Wereldkaart');
  const kaartKlaar = async () => { for (let i = 0; i < 60; i++) { if (await js(`!!(window.Kaart && Kaart.map && Kaart.map.getLayer && Kaart.map.getLayer('tl-plaats') && Kaart.map.loaded())`).catch(() => false)) return; await wacht(250); } throw new Error('kaart laadt niet'); };
  const spelden = () => js(`document.querySelectorAll('.b-map .speld').length`);
  const beeld = () => js(`JSON.stringify([Kaart.map.getCenter().lng.toFixed(2), Kaart.map.getCenter().lat.toFixed(2), Kaart.map.getZoom().toFixed(2)])`);
  await test('knop Kaart opent de OpenStreetMap-kaart met spelden', async () => {
    await klikOp('#kaartknop'); await wacht(1500);
    eis(await js(`document.querySelector('#bol').classList.contains('groot')`), 'ging niet open');
    eis(await js(`document.querySelector('#bol').classList.contains('plat')`), 'niet in platte stand');
    await kaartKlaar(); await wacht(1500);
    const n = await spelden(); eis(n > 0, 'geen spelden');
    const lagen = await js(`Kaart.map.getStyle().layers.length`); return `${n} spelden, ${lagen} kaartlagen`;
  });
  await test('ondergrond toont standaard geen steden en wegen van nu', async () => {
    const zicht = await js(`Kaart.map.getStyle().layers.filter(l => ['place', 'transportation', 'boundary'].includes(l['source-layer']) && Kaart.map.getLayoutProperty(l.id, 'visibility') !== 'none').length`);
    eis(zicht === 0, zicht + ' moderne lagen zichtbaar');
  });
  await test('tijdbalk aanklikken verandert het moment', async () => {
    const a = await js(`document.querySelector('.b-tijd').textContent`);
    const m = await midden('.b-tijdlijn'); await klik(m[0] + m[2] * 0.22, m[1]); await wacht(3000);
    const b = await js(`document.querySelector('.b-tijd').textContent`); eis(a !== b, 'bleef ' + a); return a + ' → ' + b;
  });
  await test('speld aanklikken opent het verhaal', async () => {
    const p = await js(`(() => { const s = [...document.querySelectorAll('.b-map .speld')].map(s => s.getBoundingClientRect()).find(r => r.left > 80 && r.left < 900 && r.top > 80 && r.top < 700); return s ? [s.left + s.width / 2, s.top + s.height / 2] : null; })()`);
    eis(p, 'geen speld in beeld'); await klik(p[0], p[1]); await wacht(1500); const t = await paneelTitel(); eis(t, 'paneel bleef dicht'); return t;
  });
  await test('Esc sluit eerst het verhaal, niet de kaart', async () => {
    await toets('Escape', 'Escape', 27); await wacht(600);
    eis(!(await paneelTitel()), 'paneel bleef open'); eis(await js(`document.querySelector('#bol').classList.contains('groot')`), 'kaart ging ook dicht');
  });
  await test('kaart slepen en zoomen verandert het beeld', async () => {
    const m = await midden('.b-plat'); const a = await beeld();
    await sleep(m[0], m[1], m[0] - 200, m[1] + 60); await wacht(700); const b = await beeld(); eis(a !== b, 'slepen deed niets');
    for (let i = 0; i < 3; i++) { await wiel(m[0], m[1], -300); await wacht(120); } await wacht(900);
    const c = await beeld(); eis(c !== b, 'zoomen deed niets'); return b + ' → ' + c;
  });
  await wacht(2500); await foto('kaart-osm');
  await test('een gegevenslaag kiezen legt een kaartbeeld over de kaart en toont een legenda', async () => {
    await js(`[...document.querySelectorAll('.b-lagen button')].find(b => /Begroeiing/.test(b.textContent)).click()`); await wacht(3500);
    eis(await js(`Kaart.map.getPaintProperty('tl-raster', 'raster-opacity') > 0`), 'laag niet zichtbaar');
    eis(await js(`document.querySelectorAll('.b-legenda span').length > 0`), 'geen legenda');
    await foto('kaart-laag'); await klikOp('.b-lagen button:nth-child(1)'); await wacht(800);
    eis(await js(`Kaart.map.getPaintProperty('tl-raster', 'raster-opacity') === 0`), 'laag bleef staan');
  });
  await test('laag Rijken en staten tekent grenzen en namen', async () => {
    for (let i = 0; i < 4; i++) { await klikOp('.b-uit'); await wacht(350); }
    await js(`[...document.querySelectorAll('.b-lagen button')].find(b => /Rijken/.test(b.textContent)).click()`); await wacht(4000);
    const n = await js(`Kaart.map.querySourceFeatures('tl-rijken').length`); eis(n > 5, 'geen rijken (' + n + ')');
    eis(/Grenzen rond/.test(await js(`document.querySelector('.b-status').textContent`)), 'geen status');
    eis(!(await js(`/undefined/.test(document.querySelector('.b-legenda').textContent)`)), 'legenda toont undefined');
    await foto('kaart-rijken'); await klikOp('.b-lagen button:nth-child(1)'); await wacht(600); return n + ' vlakken';
  });
  await test('namen en routes kunnen uit en aan', async () => {
    const zicht = () => js(`Kaart.map.getLayoutProperty('tl-plaats', 'visibility') + '/' + Kaart.map.getLayoutProperty('tl-routes', 'visibility')`);
    eis((await zicht()) === 'visible/visible', 'stonden niet aan');
    await klikOp('.b-toon button[data-t="namen"]'); await klikOp('.b-toon button[data-t="routes"]'); await wacht(500);
    eis((await zicht()) === 'none/none', 'bleven aan: ' + await zicht());
    await klikOp('.b-toon button[data-t="namen"]'); await klikOp('.b-toon button[data-t="routes"]'); await wacht(300);
  });
  await test('Wereld van nu zet steden en wegen van vandaag aan', async () => {
    await klikOp('.b-nu'); await wacht(600);
    const n = await js(`Kaart.map.getStyle().layers.filter(l => l['source-layer'] === 'place' && Kaart.map.getLayoutProperty(l.id, 'visibility') !== 'none').length`); eis(n > 0, 'bleven uit');
    await klikOp('.b-nu'); await wacht(300);
  });
  await test('thema wisselen houdt de eigen lagen', async () => {
    const a = await js(`Kaart.thema`); await klikOp('.b-thema'); await wacht(1500); await kaartKlaar(); await wacht(1500);
    const b = await js(`Kaart.thema`); eis(a !== b, 'bleef ' + a); eis((await spelden()) > 0, 'spelden weg na themawissel');
    await foto('kaart-thema-' + b);
    await js(`Kaart.zetThema('liberty')`); await wacht(1200); await kaartKlaar(); return a + ' → ' + b;
  });
  await test('wisselen naar de bol en terug', async () => {
    await klikOp('.b-wissel'); await wacht(700); eis(!(await js(`document.querySelector('#bol').classList.contains('plat')`)), 'bleef plat');
    await foto('bol'); await klikOp('.b-wissel'); await wacht(500); eis(await js(`document.querySelector('#bol').classList.contains('plat')`), 'kwam niet terug');
  });
  await test('afspelen laat de tijd lopen', async () => {
    const a = await js(`document.querySelector('.b-tijd').textContent`); await klikOp('.b-speel'); await wacht(2500);
    const b = await js(`document.querySelector('.b-tijd').textContent`); await klikOp('.b-speel'); eis(a !== b, 'tijd stond stil op ' + a); return a + ' → ' + b;
  });
  await test('sluiten', async () => { await klikOp('.b-sluit'); await wacht(600); eis(!(await js(`document.querySelector('#bol').classList.contains('groot')`)), 'bleef open'); });

  console.log('Telefoon (390 × 844)');
  await scherm(390, 844, true); await laad();
  await test('past binnen het scherm', async () => { const w = await js('document.documentElement.scrollWidth'); eis(w <= 392, 'pagina is ' + w + ' breed'); });
  await foto('mobiel-overzicht');
  await test('kaart aantikken opent het verhaal onderin', async () => {
    await klikOp('.ev:not(.stip) .kaart'); await wacht(1500); eis(await paneelTitel(), 'paneel bleef dicht');
    const r = await js(`(() => { const r = document.querySelector('#paneel').getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; })()`);
    eis(r[0] >= 0 && r[1] <= 391, 'paneel valt buiten beeld: ' + r.map(Math.round));
  });
  await foto('mobiel-verhaal'); await klikOp('.p-sluit'); await wacht(500); await overzicht();
  await test('wereldkaart opent en past', async () => {
    await klikOp('#kaartknop'); await wacht(2500); eis(await js(`document.querySelector('#bol').classList.contains('plat')`), 'niet open');
    await kaartKlaar(); await wacht(2000);
    const r = await js(`(() => { const r = document.querySelector('.b-plat').getBoundingClientRect(); return [r.width, r.height]; })()`); eis(r[0] > 300 && r[1] > 200, 'kaart is ' + r.map(Math.round));
  });
  await foto('mobiel-kaart');
} catch (e) { mis++; console.log('AFGEBROKEN: ' + e.message); }

console.log(`\n${goed} geslaagd, ${mis} mislukt. Schermafbeeldingen in ${UIT}`);
if (fouten.length) { console.log('Fouten in de pagina:'); [...new Set(fouten)].slice(0, 12).forEach(f => console.log('  ' + f.slice(0, 300))); }
try { ws.close(); } catch (e) { }
chrome.kill();
process.exit(mis || fouten.length ? 1 : 0);
