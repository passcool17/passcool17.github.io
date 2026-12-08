// Navigation par ancres (portail 1.5.0) : la cible doit finir juste sous le bandeau collant,
// une fois le défilement vraiment terminé, par le menu comme par une adresse avec #.
import assert from 'node:assert/strict';

export const VUES = [[412, 915, true], [915, 412, true], [1280, 800, false]];
export const SECTIONS = ['jeux', 'applis', 'esp32', 'musique'];

export async function attendreArret(p, max = 3500) {
  await p.waitForFunction((max) => new Promise((ok) => {
    const t0 = performance.now(); let y = scrollY, stable = t0;
    const tic = () => { const t = performance.now(); if (scrollY !== y) { y = scrollY; stable = t; } if (t - stable >= 500 || t - t0 > max) ok(true); else requestAnimationFrame(tic); };
    requestAnimationFrame(tic);
  }), max, { timeout: max + 2000 });
}

export const ecartSousEntete = (p, id) => p.evaluate((id) => {
  const c = document.getElementById(id).getBoundingClientRect().top;
  const e = document.querySelector('.top').getBoundingClientRect().bottom;
  return { cible: Math.round(c), entete: Math.round(e), ecart: Math.round(c - e) };
}, id);

export async function verifierAncres(b, base, ok) {
  for (const [w, h, mobile] of VUES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    const res = [];
    const verifier = async (id, quoi) => {
      await attendreArret(p);
      const r = await ecartSousEntete(p, id);
      // La dernière section ne peut pas monter plus haut que la fin de la page : elle doit alors être entièrement dans l’écran.
      const fin = await p.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2);
      assert.ok((r.ecart >= -4 && r.ecart <= 12) || (fin && r.ecart >= -4 && r.cible < h), `${w}x${h} ${quoi} → #${id} à ${r.cible}, bandeau ${r.entete}`);
      res.push(`${id}:${r.ecart}`);
    };
    for (const id of SECTIONS) {
      await p.goto(base + '/?v=' + Date.now(), { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
      await p.click(`.top nav a[href="#${id}"]`);
      await verifier(id, 'menu');
      assert.equal(new URL(p.url()).hash, '#' + id);
    }
    // adresses qui visent un bloc replié : il s’ouvre
    for (const id of ['prototypes', 'esp32', 'grok', 'anciennes', 'materiel-fold']) {
      await p.goto(base + '/?v=' + Date.now() + '#' + id, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
      assert.equal(await p.$eval('#' + id, (d) => d.open), true, `#${id} ouvert`);
      await verifier(id, 'adresse # (bloc replié)');
    }
    for (const id of SECTIONS) {
      await p.goto(base + '/?v=' + Date.now() + '#' + id, { waitUntil: 'networkidle' });
      await verifier(id, 'adresse #');
    }
    ok(`ancres ${w}x${h} : menu ×4, adresse #×4, blocs repliés ouverts ×5 — écart cible/bandeau ${res.join(' ')}`);
    await ctx.close();
  }
}
