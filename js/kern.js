/* Kern: de gedeelde toestand en de hulpfuncties die elke weergave nodig heeft.

   Eén toestand, meerdere weergaven. De tijdlijn, de kaart en de aarde lezen allemaal `T` en melden wijzigingen
   via `zet()`. Geen weergave praat rechtstreeks met een andere. */

export const NU = new Date().getFullYear();
const REF = NU + 4;                                        // nulpunt van de logaritmische tijdschaal
export const U = jaar => -Math.log10(REF - jaar);          // jaar -> positie op de schaal (verleden links)
export const jaarVan = u => REF - Math.pow(10, -u);

/* ---------- toestand ---------- */
export const T = {
  reis: null, stand: 'tijdlijn',        // 'tijdlijn' | 'kaart' | 'aarde'
  tags: new Set(),          // ingeschakelde thema's; leeg = alles
  gekozen: null,            // de geopende kaart
  laag: '',                 // gekozen kaartlaag ('' = geen)
  nu: false,                // wegen, steden en namen van vandaag tonen op de kaart
  venster: { van: -13.8e9, tot: NU, midden: NU, overzicht: true },   // wat de tijdlijn laat zien
  gebied: null              // wat de kaart laat zien: [west, zuid, oost, noord], of null als de hele wereld in beeld is
};
const luisteraars = new Set();
export const op = fn => { luisteraars.add(fn); return () => luisteraars.delete(fn); };
export function zet(wijziging, bron) {                     // bron = naam van de weergave die het meldt
  Object.assign(T, wijziging);
  luisteraars.forEach(fn => fn(wijziging, bron));
}
// met een gids op reis zie je alleen de haltes van die reis; anders bepalen de thema's wat meedoet
export const actief = kaart => T.reis ? T.reis.set.has(kaart) : !T.tags.size || kaart.tags.some(t => T.tags.has(t));

/* ---------- wat er over de weergaven heen staat ---------- */
// Het vak van het verhaalpaneel volgens de opmaak, in schermcoördinaten. Het klopt ook als het paneel dicht is of
// nog inschuift (dat is alleen een verschuiving). Een blad onderin telt met zijn grootste hoogte, zodat de indeling
// niet verspringt per verhaal. `zij`: het staat als kolom rechts, met ruimte ernaast.
export function paneelVak() {
  const p = $('#paneel'), l = p.offsetLeft, b = p.offsetTop + p.offsetHeight, hoogst = parseFloat(getComputedStyle(p).maxHeight) || 0;
  return { l, t: Math.min(p.offsetTop, b - hoogst), r: l + p.offsetWidth, b, zij: l >= 240 };
}
export const paneelOpen = () => document.body.classList.contains('metpaneel');
export const kopOnder = () => { const k = $('.kop'); return k.offsetHeight - parseFloat(getComputedStyle(k).paddingBottom); };   // onderkant van de knoppen in de kop
export const raakt = (a, b, m = 0) => a.l < b.r + m && a.r > b.l - m && a.t < b.b + m && a.b > b.t - m;

/* ---------- tekst ---------- */
export const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const plat = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const slug = t => plat(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const fmtJaar = j => j < 0 ? `${Math.round(-j).toLocaleString('nl-NL')} v.Chr.` : j === 0 ? 'begin jaartelling' : String(Math.round(j));
export const fmtGeleden = a => a >= 1e9 ? `${(a / 1e9).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} mld jaar geleden`
  : a >= 1e6 ? `${(a / 1e6).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} mln jaar geleden` : `${a.toLocaleString('nl-NL')} jaar geleden`;
export const rond2 = n => { const m = Math.pow(10, Math.floor(Math.log10(n)) - 1); return Math.round(n / m) * m; };
export const fmtMoment = j => j >= NU - 1 ? 'nu' : NU - j > 15000 ? fmtGeleden(rond2(NU - j)) : fmtJaar(j);
export const fmtBev = n => n >= 1000 ? (n / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 }) + ' miljard'
  : (n < 20 ? n.toLocaleString('nl-NL', { maximumFractionDigits: 1 }) : Math.round(n / 5) * 5) + ' miljoen';

/* ---------- Markdown inlezen ---------- */
// "13,8 miljard jaar geleden", "300.000 jaar geleden", "ca. 3300 v.Chr.", "1939", "nu"
export function parseWanneer(t) {
  const s = String(t || '').toLowerCase().trim();
  if (s === 'nu' || s === 'heden') return NU;
  const m = s.match(/\d[\d.,]*/);
  if (!m) return NaN;
  let n = parseFloat(m[0].replace(/[.,]+$/, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'));
  if (/miljard|mld/.test(s)) n *= 1e9; else if (/miljoen|mln/.test(s)) n *= 1e6;
  if (/geleden/.test(s)) return NU - n;
  if (/v\.?\s?chr|voor chr/.test(s)) return -n;
  return n;
}
// "551–479 v.Chr." -> begin en eind; bij één jaartal is eind leeg
export function parseBereik(t) {
  const d = String(t || '').replace(/(\d)\s*-\s*(\d)/, '$1–$2').split(/\s*[–—]\s*/);
  if (d.length === 2 && /\d/.test(d[0]) && /\d|nu|heden/i.test(d[1])) {
    const merk = d[1].match(/v\.?\s?chr\.?|(miljard|miljoen|mld|mln)?\s*(jaar\s*)?geleden/i);
    const a = /v\.?\s?chr|geleden|n\.?\s?chr/i.test(d[0]) || !merk ? d[0] : d[0] + ' ' + merk[0];
    const jaar = parseWanneer(a), eind = parseWanneer(d[1]);
    return { jaar, eind: eind > jaar ? eind : null };
  }
  return { jaar: parseWanneer(t), eind: null };
}
export function splitFront(src) {
  const meta = {}, m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (m) {
    m[1].split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, ''); });
    src = src.slice(m[0].length);
  }
  return { meta, body: src };
}
const paar = t => String(t || '').split(',').map(x => parseFloat(x.replace('−', '-')));
// een bestand met kaarten: frontmatter, intro, en per kaart een `## Titel` met `- sleutel: waarde`-regels en een verhaal
export function parseKaarten(src, bestand) {
  const { meta, body } = splitFront(src), delen = body.split(/^## +/m);
  const blok = {
    titel: meta.titel || bestand, icoon: meta.icoon || '', kleur: meta.kleur || '#8b7cf6',
    van: parseWanneer(meta.van), tot: parseWanneer(meta.tot), vanTxt: meta.van, totTxt: meta.tot, intro: delen[0].trim(), kaarten: []
  };
  delen.slice(1).forEach(deel => {
    const regels = deel.split('\n'), titel = regels.shift().trim(), m = {};
    while (regels.length && !regels[0].trim()) regels.shift();
    while (regels.length && /^- *[a-zé]+ *:/i.test(regels[0])) { const l = regels.shift().replace(/^- */, ''), i = l.indexOf(':'); m[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
    const { jaar, eind } = parseBereik(m.wanneer);
    if (isNaN(jaar)) { console.warn(`${bestand}: "${titel}" heeft geen leesbaar 'wanneer'`); return; }
    const bol = m.bol ? paar(m.bol) : null;
    blok.kaarten.push({
      titel, jaar, eind, wanneer: m.wanneer, plaats: m.plaats || '', icoon: m.icoon || '•', bron: m.bron || '',
      anker: /^(ja|true|x)$/i.test(m.anker || ''), beeld: /^geen$/i.test(m.beeld || '') ? '' : (m.beeld || ''), geenBeeld: /^geen$/i.test(m.beeld || ''),
      tags: (m.tags || m.thema || '').toLowerCase().split(',').map(t => t.trim()).filter(Boolean),
      bol: bol && bol.length === 2 && !bol.some(isNaN) ? bol : null,
      gebied: (m.gebied || '').split(';').map(x => x.trim()).filter(Boolean),          // namen uit de rijkenlaag
      punten: (m.punten || '').split(';').map(paar).filter(p => p.length === 2 && !p.some(isNaN)),   // route als lijn
      kleur: m.kleur || '', hoortBij: m.kaart || '',
      tekst: regels.join('\n').trim()
    });
  });
  return blok;
}

const pad = u => /^(https?:|\/|data:)/.test(u) ? u : 'content/' + u;
export const beeldPad = pad;
// Markdown naar HTML; `zoek(titel)` geeft de kaart bij een [[wiki-link]]
export function md(src, zoek) {
  const inline = s => esc(s)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, t, label) => {
      const k = zoek ? zoek(t.trim()) : null;
      return k ? `<a class="wiki" data-naar="${k.idx}" style="--k:${k.era.kleur}" title="${esc(k.wanneer)}">${label || t}</a>`
        : `<span class="wiki dood" title="Nog geen kaart met deze titel">${label || t}</span>`;
    })
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, a, u) => `<img alt="${a}" src="${pad(u)}">`)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
  return src.split(/\n{2,}/).map(b => {
    b = b.trim(); if (!b) return '';
    const L = b.split('\n');
    if (L.every(l => /^> ?/.test(l))) return `<blockquote>${inline(L.map(l => l.replace(/^> ?/, '')).join(' '))}</blockquote>`;
    if (L.every(l => /^[-*] /.test(l))) return `<ul>${L.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    if (/^### /.test(b)) return `<h4>${inline(b.slice(4))}</h4>`;
    return `<p>${inline(L.join(' '))}</p>`;
  }).join('');
}
export const kaal = t => String(t || '').replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').replace(/[*_>]/g, '').replace(/\s+/g, ' ').trim();

/* ---------- gidsen ---------- */
// het portret van een gids: de tekening, met het teken eronder voor als het beeld ontbreekt
export const gidsKop = g => `<i class="g-p" style="--k:${esc(g.kleur)}">${esc(g.icoon)}<img src="${esc(g.portret)}" alt="" onerror="this.remove()"></i>`;
