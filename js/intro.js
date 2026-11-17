/* Intro: een korte oerknal bij het openen. Uit het donker een flits, dan een vlucht door de sterren
   naar de aarde, terwijl de inhoud op de achtergrond laadt. Onderweg: planeten, een ufo, een pot
   petunia's en een dolfijn (met dank aan The Hitchhiker's Guide to the Galaxy).
   Een klik of toets slaat hem over; `?intro=0` in het adres of "minder beweging" in het systeem zet hem uit. */
export function speelIntro() {
  if (/[?&]intro=0/.test(location.search) || matchMedia('(prefers-reduced-motion: reduce)').matches) return { klaar() { } };

  const cv = Object.assign(document.createElement('canvas'), { id: 'intro' }), ctx = cv.getContext('2d');
  document.body.append(cv);
  let W = 0, H = 0, cx = 0, cy = 0;
  const maat = () => { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cx = W / 2; cy = H / 2; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  maat(); addEventListener('resize', maat);

  const KNAL = 0.7, AARDE = 1.5, KORTST = 3.4, SLOT = 1.1;           // seconden
  const wil = (a, b) => a + Math.random() * (b - a);
  const ster = (z = wil(0.05, 1)) => ({ x: wil(-1, 1), y: wil(-1, 1), z, k: ['#ffffff', '#cfe0ff', '#ffe9c4', '#d9c8ff'][Math.random() * 4 | 0] });
  const sterren = Array.from({ length: 380 }, () => ster());
  // wat er langs komt: teken, plek naast de koers (x, y), begin (s), duur (s), grootte, draaiing per seconde
  const dingen = [
    { e: '🪐', x: -0.34, y: -0.16, t: 0.95, d: 1.6, g: 50, r: 0.3 },
    { e: '🪴', x: 0.30, y: 0.20, t: 1.35, d: 1.6, g: 42, r: -1.6 },
    { e: '🛸', x: 0.26, y: -0.24, t: 1.75, d: 1.4, g: 40, r: 0.15 },
    { e: '🌕', x: -0.28, y: 0.26, t: 2.05, d: 1.4, g: 36, r: 0.2 },
    { e: '☄️', x: -0.12, y: -0.32, t: 2.4, d: 1.2, g: 34, r: 0 }
  ];
  const zacht = p => p < 0 ? 0 : p > 1 ? 1 : p * p * (3 - 2 * p);

  function aarde(r, licht) {
    const g = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.5);
    g.addColorStop(0, `rgba(120,190,255,${0.5 * licht})`); g.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 1.5, 0, 6.2832); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.2832); ctx.clip();
    const zee = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    zee.addColorStop(0, '#5fb4ff'); zee.addColorStop(0.55, '#1c64c4'); zee.addColorStop(1, '#06204d');
    ctx.fillStyle = zee; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.fillStyle = '#3fa56a';                              // een paar werelddelen, losjes: Europa en Afrika, Azië, Amerika
    for (const [x, y, a, b, h] of [[0.02, 0.18, 0.2, 0.36, 0.1], [0.0, -0.34, 0.22, 0.13, -0.3], [0.42, -0.3, 0.4, 0.24, 0.2], [-0.72, -0.1, 0.2, 0.4, 0.35], [0.62, 0.42, 0.14, 0.09, 0.2]]) {
      ctx.beginPath(); ctx.ellipse(cx + x * r, cy + y * r, a * r, b * r, h, 0, 6.2832); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.55)';                // wolken en de poolkappen
    for (const [x, y, a, b, h] of [[-0.3, 0.3, 0.3, 0.05, -0.2], [0.3, 0.02, 0.26, 0.045, 0.25], [-0.15, -0.55, 0.3, 0.05, 0.1], [0, -0.97, 0.5, 0.1, 0], [0, 0.99, 0.55, 0.1, 0]]) {
      ctx.beginPath(); ctx.ellipse(cx + x * r, cy + y * r, a * r, b * r, h, 0, 6.2832); ctx.fill();
    }
    const nacht = ctx.createRadialGradient(cx - r * 0.5, cy - r * 0.5, r * 0.3, cx, cy, r * 1.25);
    nacht.addColorStop(0, 'rgba(0,0,0,0)'); nacht.addColorStop(1, 'rgba(0,0,20,.75)');
    ctx.fillStyle = nacht; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.restore();
  }

  let t0 = performance.now(), vorige = t0, geladen = false, slotOp = Infinity, weg = false;
  function frame(nu) {
    if (weg) return;
    const t = (nu - t0) / 1000, dt = Math.min(0.05, (nu - vorige) / 1000); vorige = nu;
    if (slotOp === Infinity && geladen && t >= KORTST) slotOp = t;
    const p = zacht((t - slotOp) / SLOT);                   // 0..1 tijdens het slot
    if (p >= 1) return einde();
    const maatS = Math.max(W, H);
    ctx.globalAlpha = 1; ctx.fillStyle = '#03040b'; ctx.fillRect(0, 0, W, H);

    if (t < KNAL) {                                         // het punt waar alles in zit
      const r = 1.5 + 2.5 * (t / KNAL) + Math.sin(t * 40) * 0.6;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 9);
      g.addColorStop(0, '#fff'); g.addColorStop(0.15, 'rgba(255,230,190,.9)'); g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 9, 0, 6.2832); ctx.fill();
    } else {
      // de vlucht: sterren schieten langs, eerst hard, bij de aarde rustiger
      const v = (0.25 + 1.5 * Math.exp(-(t - KNAL) * 1.1)) * (1 - 0.7 * p), opkomst = zacht((t - KNAL) / 0.5);
      ctx.lineCap = 'round';
      for (const s of sterren) {
        const z1 = s.z; s.z -= v * dt * (0.35 + s.z);
        if (s.z < 0.03) { Object.assign(s, ster(1)); continue; }
        const x1 = cx + s.x / z1 * maatS * 0.5, y1 = cy + s.y / z1 * maatS * 0.5, x2 = cx + s.x / s.z * maatS * 0.5, y2 = cy + s.y / s.z * maatS * 0.5;
        if (x2 < -50 || x2 > W + 50 || y2 < -50 || y2 > H + 50) { Object.assign(s, ster(1)); continue; }
        ctx.globalAlpha = Math.min(1, (1 - s.z) * 1.3) * opkomst; ctx.strokeStyle = s.k; ctx.lineWidth = 0.6 + (1 - s.z) * 1.8;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 + 0.01, y2); ctx.stroke();
      }
      // de aarde komt dichterbij
      if (t > AARDE) {
        const r0 = Math.min(W, H) * (0.004 + 0.11 * zacht((t - AARDE) / (KORTST - AARDE)) + 0.004 * Math.max(0, t - KORTST));
        ctx.globalAlpha = zacht((t - AARDE) / 0.5);
        aarde(r0 * Math.exp(p * 3.4), 1 - p);
      }
      // wat er onderweg langs komt
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const d of dingen) {
        const q = (t - d.t) / d.d; if (q <= 0 || q >= 1) continue;
        const z = 1 - 0.93 * q * q, g = Math.min(170, d.g / z);
        ctx.save(); ctx.globalAlpha = zacht(q * 5) * zacht((1 - q) * 6) * (1 - p);
        ctx.translate(cx + d.x / z * maatS * 0.5, cy + d.y / z * maatS * 0.5); ctx.rotate(d.r * (t - d.t));
        ctx.font = `${g}px serif`; ctx.fillText(d.e, 0, 0); ctx.restore();
      }
      // de dolfijn zwemt dwars door het beeld
      const q = (t - 1.7) / 2.3;
      if (q > 0 && q < 1) {
        const x = -40 + (W + 80) * q, y = H * (0.72 - 0.34 * q) + Math.sin(q * 15) * 16, helling = Math.atan2(-0.34 * H + Math.cos(q * 15) * 16 * 15, W + 80);
        ctx.save(); ctx.globalAlpha = 1 - p; ctx.translate(x, y); ctx.rotate(helling); ctx.scale(-1, 1);
        ctx.font = `${Math.max(30, Math.min(52, W * 0.05))}px serif`; ctx.fillText('🐬', 0, 0); ctx.restore();
      }
      // de flits van de knal
      const f = (t - KNAL) / 0.9;
      if (f < 1) {
        const r = maatS * (0.05 + f * 1.4), g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(255,255,255,${1 - f})`); g.addColorStop(0.4, `rgba(255,220,170,${0.7 * (1 - f)})`); g.addColorStop(1, 'rgba(255,160,90,0)');
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
    }
    cv.style.opacity = 1 - p * p;
    requestAnimationFrame(frame);
  }
  function einde() { if (weg) return; weg = true; cv.remove(); removeEventListener('resize', maat); removeEventListener('pointerdown', sla, true); removeEventListener('keydown', sla, true); }
  function sla() {                                          // overslaan: meteen naar het slot, en dat wat sneller
    if (slotOp !== Infinity) return;
    geladen = true; const t = (performance.now() - t0) / 1000;
    slotOp = t - SLOT * 0.55;
  }
  addEventListener('pointerdown', sla, true); addEventListener('keydown', sla, true);
  requestAnimationFrame(frame);
  return { klaar() { geladen = true; } };
}
