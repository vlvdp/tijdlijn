/* App: leest de inhoud, maakt de weergaven en regelt de drie standen.
     Tijdlijn  alleen de tijdlijn
     Kaart     de kaart, met de tijdlijn als strook eronder
     Aarde     de aarde door de tijd, met de tijdlijn als strook eronder
   De weergaven kennen elkaar niet; ze delen de toestand uit kern.js. */
import { T, zet, op, $, esc, slug } from './kern.js';
import { laad } from './data.js';
import { maakTijdlijn } from './tijdlijn.js';
import { maakPaneel } from './paneel.js';
import { maakKaart } from './kaart.js';
import { maakAarde } from './aarde.js';
import { speelIntro } from './intro.js';

const LAGEN = { kaart: ['rijken', 'landgebruik', 'bevolking', 'wegen'], aarde: ['begroeiing', 'temperatuur', 'neerslag'], tijdlijn: [] };

(async () => {
  const intro = speelIntro();                               // speelt terwijl de inhoud laadt
  let D;
  try { D = await laad(); }
  catch (e) {
    intro.klaar();
    $('#stage').innerHTML = `<div class="fout"><div><h2>Inhoud niet gevonden</h2><p>De tijdlijn leest Markdown via een lokale server. Start die met <code>./start.sh</code><br>
      en open <code>http://localhost:8765</code>.</p><p style="opacity:.5">${esc(e.message)}</p></div></div>`;
    return;
  }
  document.title = D.site.titel; $('#siteTitel').textContent = D.site.titel;

  const tijdlijn = maakTijdlijn(D);
  maakPaneel(D, tijdlijn);
  const kaart = maakKaart(D), aarde = maakAarde(D);

  /* ---------- kaartlagen: kiezer, legenda en toelichting ---------- */
  const balk = $('#lagen'); let status = '';
  function tekenLagen() {
    const ids = LAGEN[T.stand], rij = ids.map(id => D.lagen.find(l => l.id === id)).filter(Boolean), L = rij.find(l => l.id === T.laag);
    balk.hidden = T.stand === 'tijdlijn';
    if (balk.hidden) return;
    const legenda = !L ? '' : L.soort === 'vlakken' ? '<span>Elke kleur is een rijk of staat. Klik op een gebied voor het verhaal.</span>'
      : (L.legenda || L.stappen.map(s => ({ kleur: s.kleur, label: s.titel }))).map(x => `<span><i style="background:${esc(x.kleur)}"></i>${esc(x.label)}</span>`).join('');
    balk.innerHTML = `<div class="l-rij"><button data-l="" class="${T.laag ? '' : 'aan'}">Geen laag</button>${rij.map(l => `<button data-l="${l.id}" class="${l.id === T.laag ? 'aan' : ''}">${esc(l.titel)}</button>`).join('')}
        ${T.stand === 'kaart' ? `<button data-nu class="schakel ${T.nu ? 'aan' : ''}" title="Wegen, steden, grenzen en namen van vandaag">Wereld van nu</button>` : `<button data-speel class="schakel">▶ Speel af<span> vanaf 540 miljoen jaar geleden</span></button>`}</div>
      ${legenda ? `<div class="l-legenda">${legenda}</div>` : ''}<div class="l-status">${esc(status)}</div>
      ${L ? `<details class="l-bron"><summary>Over deze laag</summary>${esc(L.toelichting || '')} Bron: ${esc(L.bron || '')}</details>` : ''}`;
  }
  balk.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('nu' in b.dataset) zet({ nu: !T.nu }, 'lagen');
    else if ('speel' in b.dataset) { if (tijdlijn.loopt()) tijdlijn.stop(); else { zet({ gekozen: null }, 'lagen'); tijdlijn.speelAf(-540e6, D.NU, 55000); } }
    else zet({ laag: b.dataset.l }, 'lagen');
  });
  // de aarde houdt onderin ruimte vrij voor deze balk: zijn hoogte doorgeven als hij verandert
  new ResizeObserver(() => { if (!balk.hidden) $('#boven').style.setProperty('--lagen-h', balk.offsetHeight + 'px'); }).observe(balk);
  const zetStatus = t => { if (t !== status) { status = t; const s = balk.querySelector('.l-status'); if (s) s.textContent = t; } };
  kaart.opStatus(t => { if (T.stand === 'kaart') zetStatus(t); });
  aarde.opStatus(t => { if (T.stand === 'aarde') zetStatus(t); });

  /* ---------- standen ---------- */
  const knoppen = $('#standen');
  knoppen.addEventListener('click', e => { const b = e.target.closest('button'); if (b) zet({ stand: b.dataset.s }, 'kop'); });
  function toonStand() {
    document.body.dataset.stand = T.stand;
    knoppen.querySelectorAll('button').forEach(b => b.classList.toggle('aan', b.dataset.s === T.stand));
    try { localStorage.setItem('stand', T.stand); } catch (e) { }
  }
  op(w => {
    if ('stand' in w) {
      if (T.laag && !LAGEN[T.stand].includes(T.laag)) { T.laag = ''; }
      if (T.stand !== 'kaart' && T.gebied) zet({ gebied: null }, 'app');      // zonder kaart geen gebied om op te lichten
      status = ''; toonStand(); tekenLagen();
    }
    if ('laag' in w || 'nu' in w) tekenLagen();
  });

  // begin: de stand van de vorige keer, en een kaart als het adres er een noemt
  let stand = 'tijdlijn';
  try { stand = localStorage.getItem('stand') || 'tijdlijn'; } catch (e) { }
  if (!(stand in LAGEN)) stand = 'tijdlijn';
  document.body.dataset.stand = stand;
  zet({ stand }, 'app');
  const h = decodeURIComponent(location.hash.slice(1)), start = D.kaarten.find(k => slug(k.titel) === h);
  if (start) zet({ gekozen: start }, 'app');
  intro.klaar();
  window.tijdlijnApp = { T, D, zet, kaart, tijdlijn };                // voor de rooktest en voor wie in de console wil kijken
})();
