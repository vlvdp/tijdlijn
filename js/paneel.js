/* Paneel: het verhaal van de gekozen kaart, plus zoeken, de menu's in de kop, de gidsen en de toetsen.
   Een gids neemt je mee op een korte reis: je ziet dan alleen de haltes van die reis (T.reis) en de gids vertelt.
   Kiest een kaart door T.gekozen te zetten; de weergaven reageren daar zelf op. */
import { T, zet, op, actief, $, esc, plat, slug, md, beeldPad, gidsKop } from './kern.js';

const REISDUUR = 7000;

export function maakPaneel(D, tijdlijn) {
  const paneel = $('#paneel'), alle = D.kaarten;
  const lijst = () => T.reis ? T.reis.haltes.map(h => h.kaart) : alle.filter(actief);
  let fase = '';                                           // op reis met een gids: 'welkom' | 'onderweg' | 'slot'

  /* ---------- voorlezen (als de bezoeker dat aanzet en de browser het kan) ---------- */
  const kanSpreken = 'speechSynthesis' in window; let voorlezen = false;
  try { voorlezen = kanSpreken && localStorage.getItem('voorlezen') === '1'; } catch (e) { }
  const zwijg = () => { if (kanSpreken) speechSynthesis.cancel(); };
  function spreek(tekst) {
    zwijg(); if (!voorlezen || !tekst) return;
    const u = new SpeechSynthesisUtterance(tekst), stem = speechSynthesis.getVoices().find(v => /^nl/i.test(v.lang));
    u.lang = 'nl-NL'; if (stem) u.voice = stem; u.rate = 0.97; speechSynthesis.speak(u);
  }
  const leesKnop = () => kanSpreken ? `<button class="g-lees ${voorlezen ? 'aan' : ''}" data-a="voorlees" title="Laat de gids voorlezen">${voorlezen ? '🔊' : '🔈'}</button>` : '';

  /* ---------- de gids: welkom en afscheid ---------- */
  function toonGids() {
    const R = T.reis, slot = fase === 'slot', tekst = slot ? R.slot : R.welkom;
    paneel.style.setProperty('--k', R.kleur); paneel.classList.remove('reis');
    paneel.innerHTML = `
      <button class="p-sluit" data-a="stopgids" aria-label="Stop de reis">×</button>
      <div class="p-scroll g-voor">
        <div class="g-groot">${gidsKop(R)}</div>
        <div class="p-era">${esc(R.naam)}, ${esc(R.rol)} ${leesKnop()}</div>
        <h2>${esc(slot ? 'Tot slot' : R.reis)}</h2>
        ${!slot && R.wie ? `<p class="g-wie">${esc(R.wie)}</p>` : ''}
        <div class="g-tekst">${md(tekst)}</div>
        ${slot ? `<button class="g-knop" data-a="andere">Kies nog een reis</button><button class="g-knop stil" data-a="opnieuw">Deze reis opnieuw</button><button class="g-knop stil" data-a="stopgids">Zelf verder kijken</button>`
          : `<button class="g-knop" data-a="begin">Begin de reis →</button>${R.motto ? `<p class="g-motto">${esc(R.motto)}</p>` : ''}<p class="g-klein">${R.haltes.length} haltes · verder met → of de knop onderin · stoppen kan altijd</p>`}
      </div>`;
    paneel.classList.add('open'); document.body.classList.add('metpaneel');
    history.replaceState(null, '', location.pathname);
    spreek(tekst);
  }
  function naarHalte(i) {                                   // -1 = welkom, voorbij de laatste = afscheid
    const R = T.reis; if (!R) return;
    if (i < 0 || i >= R.haltes.length) { fase = i < 0 ? 'welkom' : 'slot'; if (T.gekozen) kies(null, 'gids'); else toonGids(); heleReis(); }
    else { fase = 'onderweg'; kies(R.haltes[i].kaart, 'gids'); }
  }
  function startGids(g) {
    stopReis(); sluitMenus(); fase = 'welkom';
    zet({ reis: g, tags: new Set(), gekozen: null }, 'gids');
    heleReis(); toonGids();
  }
  const heleReis = () => { const h = T.reis.haltes; tijdlijn.naarBereik(h[0].kaart.jaar, h[h.length - 1].kaart.jaar); };
  function stopGids() { if (!T.reis) return; fase = ''; zwijg(); zet({ reis: null, gekozen: null }, 'gids'); }
  addEventListener('click', e => { const b = e.target.closest('[data-gids]'); if (b) { const g = D.gidsen.find(x => x.id === b.dataset.gids); if (g) startGids(g); } });
  const kies = (k, bron) => zet({ gekozen: k }, bron || 'paneel');

  /* ---------- het verhaal ---------- */
  function toon(k) {
    if (!k && T.reis && (fase === 'welkom' || fase === 'slot')) return toonGids();
    if (!k) { zwijg(); paneel.classList.remove('open'); document.body.classList.remove('metpaneel'); history.replaceState(null, '', location.pathname); return; }
    const L = lijst(), i = L.indexOf(k), vorige = L[i - 1], volgende = L[i + 1];
    const R = T.reis, halte = R ? R.haltes[i] : null;       // op reis vertelt de gids; de kaarttekst zit eronder
    const tg = k.tags.map(id => D.themas.find(t => t.id === id)).filter(Boolean);
    // wie leefde er tegelijk? Bij een persoon: overlappende levens; bij een gebeurtenis: wie toen volwassen was
    const samen = (k.pers && k.eind
      ? alle.filter(o => o !== k && o.pers && o.eind && o.jaar < k.eind && o.eind > k.jaar).map(o => ({ o,
          s: Math.min(o.eind, k.eind) - Math.max(o.jaar, k.jaar) + 30 * o.tags.filter(t => t !== 'personen' && k.tags.includes(t)).length + (o.anker ? 15 : 0) }))
      : alle.filter(o => o.pers && o.eind && o.jaar + 15 <= k.jaar && o.eind >= k.jaar).map(o => ({ o, s: (o.anker ? 100 : 0) - Math.abs((o.jaar + o.eind) / 2 - k.jaar) }))
    ).sort((a, b) => b.s - a.s).slice(0, 6).map(x => x.o);
    const chips = (titel, rij) => rij.length ? `<div class="p-terug"><span>${titel}</span>${rij.map(t =>
      `<a class="wiki" data-naar="${t.idx}" style="--k:${t.era.kleur}">${esc(t.icoon)} ${esc(t.titel)}</a>`).join('')}</div>` : '';
    const opKaart = k.route ? 'Deze kaart heeft een route op de kaart.' : k.gebied.length ? 'Dit rijk staat als gebied op de kaart.' : k.bol ? '' : null;
    paneel.style.setProperty('--k', halte ? R.kleur : k.era.kleur);
    paneel.style.setProperty('--reisduur', REISDUUR + 'ms');
    paneel.innerHTML = `
      <button class="p-sluit" data-a="sluit" aria-label="Sluiten">×</button>
      <div class="p-scroll">
        ${halte ? `<div class="g-kop">${gidsKop(R)}<span><b>${esc(R.naam)}</b><small>${esc(R.reis)}</small></span>${leesKnop()}</div>` : `<div class="p-era">${esc(k.era.icoon)} ${esc(k.era.titel)}</div>`}
        ${k.beeld ? `<img class="p-beeld" src="${esc(beeldPad(k.beeld))}" alt="" onerror="this.outerHTML='<div class=&quot;p-icoon&quot;>${esc(k.icoon)}</div>'">` : `<div class="p-icoon">${esc(k.icoon)}</div>`}
        <h2>${esc(k.titel)}</h2>
        <div class="p-meta"><b>${esc(k.wanneer)}</b>${k.plaats ? ' · ' + esc(k.plaats) : ''}</div>
        ${halte ? `<div class="g-tekst">${md(halte.tekst)}</div><details class="g-meer"><summary>Het hele verhaal bij deze halte</summary>` : ''}
        <div class="p-tekst">${md(k.tekst, D.zoek)}</div>
        ${opKaart !== null && T.stand !== 'kaart' ? `<button class="p-opkaart" data-a="kaart">🗺 Bekijk op de kaart${opKaart ? `<small>${opKaart}</small>` : ''}</button>` : ''}
        ${chips('Verbonden met', D.buren(k))}
        ${chips(k.pers ? 'Tijdgenoten' : 'Leefden toen', samen)}
        ${tg.length ? `<div class="p-tags">${tg.map(t => `<button data-tag="${esc(t.id)}" title="Toon alleen dit thema">${esc(t.icoon)} ${esc(t.naam)}</button>`).join('')}</div>` : ''}
        ${k.wiki ? `<div class="p-wiki">Beeld en meer lezen: <a href="${esc(k.wiki)}" target="_blank" rel="noopener">Wikipedia</a></div>` : ''}
        ${k.bron ? `<div class="p-bron">🎧 Verder luisteren: ${esc(k.bron)}</div>` : ''}
        ${halte ? '</details>' : ''}
      </div>
      <div class="p-voortgang"></div>
      <div class="p-nav">
        <button data-a="vorige" ${vorige ? '' : 'disabled'}>← ${vorige ? esc(vorige.titel) : ''}</button>
        <span>${halte ? 'halte ' : ''}${i + 1} / ${L.length}</span>
        <button data-a="volgende" ${volgende || halte ? '' : 'disabled'}>${volgende ? esc(volgende.titel) : halte ? 'Tot slot' : ''} →</button>
      </div>`;
    paneel.classList.add('open'); document.body.classList.add('metpaneel');
    history.replaceState(null, '', '#' + slug(k.titel));
    if (halte) spreek(halte.tekst); else zwijg();
  }
  const stap = d => {
    if (T.reis && fase) return naarHalte((T.gekozen ? lijst().indexOf(T.gekozen) : fase === 'slot' ? T.reis.haltes.length : -1) + d);
    const L = lijst(), k = L[(T.gekozen ? L.indexOf(T.gekozen) : -1) + d]; if (k) kies(k);
  };
  paneel.addEventListener('click', e => {
    const w = e.target.closest('[data-naar]'), tag = e.target.closest('[data-tag]');
    if (w) { e.preventDefault(); return kies(alle[+w.dataset.naar]); }
    if (tag) { fase = ''; return zet({ tags: new Set([tag.dataset.tag]), reis: null }, 'paneel'); }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'sluit') kies(null);
    else if (a === 'stopgids') stopGids();
    else if (a === 'begin' || a === 'opnieuw') naarHalte(0);
    else if (a === 'andere') { stopGids(); $('#mGids').parentNode.classList.add('open'); }
    else if (a === 'voorlees') { voorlezen = !voorlezen; try { localStorage.setItem('voorlezen', voorlezen ? '1' : '0'); } catch (e) { } if (T.gekozen) toon(T.gekozen); else toonGids(); }
    else if (a === 'kaart') zet({ stand: 'kaart' }, 'paneel');
    else if (a) stap(a === 'vorige' ? -1 : 1);
  });

  /* ---------- menu's in de kop ---------- */
  const sluitMenus = () => document.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.menu > button').forEach(b => b.addEventListener('click', () => {
    const m = b.parentNode, was = m.classList.contains('open'); sluitMenus(); m.classList.toggle('open', !was);
  }));
  addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) sluitMenus(); });

  const chipsEl = $('#chips');
  chipsEl.innerHTML = '<button class="chip" data-v="-1"><i style="background:#fff"></i>Hele tijdlijn</button>' + D.tijdvakken.map((t, i) =>
    `<button class="chip" data-v="${i}" style="--k:${t.kleur}"><i></i>${esc(t.titel)}<small>${t.kaarten.length}</small></button>`).join('');
  chipsEl.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    stopReis(); sluitMenus();
    if (+b.dataset.v < 0) { kies(null); tijdlijn.naarOverzicht(); } else tijdlijn.naarTijdvak(D.tijdvakken[+b.dataset.v]);
  });

  const themasEl = $('#themas'), gebruikt = D.themas.filter(t => alle.some(k => k.tags.includes(t.id)));
  themasEl.innerHTML = '<button>Alles</button>' + gebruikt.map((t, i) => (t.groep && (!i || gebruikt[i - 1].groep !== t.groep) ? `<h6>${esc(t.groep)}</h6>` : '') +
    `<button data-t="${esc(t.id)}">${esc(t.icoon)} ${esc(t.naam)}<small>${alle.filter(k => k.tags.includes(t.id)).length}</small></button>`).join('');
  themasEl.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    stopReis(); fase = '';
    const tags = new Set(b.dataset.t ? T.tags : []);
    if (b.dataset.t) tags.has(b.dataset.t) ? tags.delete(b.dataset.t) : tags.add(b.dataset.t);
    zet({ tags, reis: null }, 'paneel');
  });
  // het menu Gidsen: de personages, en onderaan de rondgang langs de hoogtepunten zonder gids
  $('#gidsen').innerHTML = `<button class="g-stop" data-a="stopgids" hidden>✕ Stop deze reis</button>` + D.gidsen.map(g =>
    `<button class="g-item" data-gids="${esc(g.id)}" style="--k:${esc(g.kleur)}">${gidsKop(g)}<span><b>${esc(g.naam)}</b>, ${esc(g.rol)}<small>${esc(g.reis)} · ${g.haltes.length} haltes</small></span></button>`).join('') +
    `<h6>Zonder gids</h6><button id="reis" title="Speelt alle ankerpunten vanzelf af">▶ Hoogtepunten vanzelf</button>`;
  $('#gidsen').addEventListener('click', e => { if (e.target.closest('[data-a="stopgids"]')) { stopGids(); sluitMenus(); } });
  function werkMenusBij() {
    const mg = $('#mGids'); mg.classList.toggle('gezet', !!T.reis); mg.lastChild.innerHTML = T.reis ? `${gidsKop(T.reis)}${esc(T.reis.naam)}` : 'Gidsen';
    $('#gidsen .g-stop').hidden = !T.reis;
    $('#gidsen').querySelectorAll('[data-gids]').forEach(b => b.classList.toggle('actief', !!T.reis && T.reis.id === b.dataset.gids));
    themasEl.querySelectorAll('button').forEach(b => b.classList.toggle('actief', b.dataset.t ? T.tags.has(b.dataset.t) : !T.tags.size));
    const mt = $('#mTags'); mt.classList.toggle('gezet', T.tags.size > 0); mt.lastChild.textContent = T.tags.size ? `Thema's · ${T.tags.size}` : `Thema's`;
    const vk = T.venster, mv = $('#mTijd'); mv.lastChild.textContent = vk.overzicht || !vk.tijdvak ? 'Tijdvakken' : vk.tijdvak.titel; mv.classList.toggle('gezet', !vk.overzicht);
    chipsEl.querySelectorAll('button').forEach(b => b.classList.toggle('actief', !vk.overzicht && D.tijdvakken[+b.dataset.v] === vk.tijdvak));
  }

  /* ---------- de Reis langs de ankerpunten ---------- */
  const reisKnop = $('#reis'); let reisT = null;
  function reisStap() {
    const ankers = lijst().filter(k => k.anker), volgende = T.gekozen ? ankers.find(k => k.jaar > T.gekozen.jaar) : ankers[0];
    if (!volgende) return stopReis();
    paneel.classList.add('reis'); kies(volgende, 'reis');
    reisT = setTimeout(reisStap, REISDUUR);
  }
  function stopReis() {
    if (!reisT) return;
    clearTimeout(reisT); reisT = null; paneel.classList.remove('reis');
    reisKnop.classList.remove('aan'); reisKnop.textContent = '▶ Hoogtepunten vanzelf';
  }
  reisKnop.onclick = () => {
    if (reisT) return stopReis();
    stopGids(); sluitMenus();
    if (T.gekozen && !lijst().some(k => k.anker && k.jaar > T.gekozen.jaar)) kies(null);
    reisKnop.classList.add('aan'); reisKnop.textContent = '❚❚ Pauze'; reisT = 1; reisStap();
  };
  $('#stage').addEventListener('gebruiker', stopReis);

  /* ---------- zoeken ---------- */
  const zoek = $('#zoek'), zoekRes = $('#zoekRes'); let treffers = [], zi = 0;
  alle.forEach(k => {
    k.zKop = plat(k.titel);
    k.zAl = plat([k.titel, k.wanneer, k.plaats, k.era.titel, k.tags.map(id => (D.themas.find(t => t.id === id) || {}).naam || id).join(' '), k.bron, k.tekst].join(' '));
  });
  function toonTreffers() {
    const q = zoek.value.trim();
    zoekRes.classList.toggle('open', !!q);
    zoekRes.innerHTML = treffers.map((k, i) => `<button data-i="${i}" class="${i === zi ? 'op' : ''}" style="--k:${esc(k.era.kleur)}">
      <span class="ico">${esc(k.icoon)}</span><span><b>${esc(k.titel)}</b><small>${esc(k.wanneer)} · ${esc(k.era.titel)}</small></span></button>`).join('') || (q ? '<p>Niets gevonden.</p>' : '');
    zoekRes.querySelector('.op')?.scrollIntoView({ block: 'nearest' });
  }
  function kiesTreffer(k) {
    if (!k) return;
    zoek.value = ''; treffers = []; toonTreffers(); zoek.blur(); stopReis();
    if (!actief(k)) { fase = ''; zet({ tags: new Set(), reis: null }, 'paneel'); }
    kies(k);
  }
  zoek.addEventListener('input', () => {
    const q = plat(zoek.value.trim()), w = q.split(/\s+/).filter(Boolean);
    treffers = !w.length ? [] : alle.filter(k => w.every(x => k.zAl.includes(x))).sort((a, b) => (b.zKop.includes(q) - a.zKop.includes(q)) || (a.jaar - b.jaar)).slice(0, 8);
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
  zoekRes.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); kiesTreffer(treffers[+b.dataset.i]); } });
  zoek.addEventListener('blur', () => setTimeout(() => zoekRes.classList.remove('open'), 150));
  zoek.addEventListener('focus', toonTreffers);

  /* ---------- toetsen ---------- */
  addEventListener('keydown', e => {
    if (e.target.matches('input, textarea')) return;
    if (e.key === '/') { e.preventDefault(); zoek.focus(); return; }
    if (e.key === 'ArrowRight') { stopReis(); stap(1); }
    else if (e.key === 'ArrowLeft') { stopReis(); stap(-1); }
    else if (e.key === 'Escape') { sluitMenus(); stopReis(); if (T.gekozen) kies(null); else stopGids(); }
    else if (e.key === '+' || e.key === '=') tijdlijn.zoom(1.5);
    else if (e.key === '-') tijdlijn.zoom(1 / 1.5);
    else if (e.key === '0') tijdlijn.naarOverzicht();
    else if ('123'.includes(e.key)) zet({ stand: ['tijdlijn', 'kaart', 'aarde']['123'.indexOf(e.key)] }, 'toets');
    else return;
    e.preventDefault();
  });

  /* ---------- reageren op de toestand ---------- */
  op((w, bron) => {
    if ('gekozen' in w) {
      if (bron !== 'reis') stopReis();
      if (T.reis && T.gekozen) { if (T.reis.set.has(T.gekozen)) fase = 'onderweg'; else { fase = ''; zet({ reis: null }, 'gids'); } }   // een kaart buiten de reis: de reis is voorbij
      toon(T.gekozen);
    }
    if ('reis' in w && !('gekozen' in w)) toon(T.gekozen);
    if ('tags' in w) { if (T.gekozen && !actief(T.gekozen)) kies(null); else if (T.gekozen) toon(T.gekozen); }
    if ('stand' in w && T.gekozen) toon(T.gekozen);
    if ('tags' in w || 'venster' in w || 'reis' in w) werkMenusBij();
  });
  werkMenusBij();
  return { stopReis };
}
