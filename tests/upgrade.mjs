// Test de mise à jour du service worker (portail 1.5.4).
// Un client qui a un ancien SW (1.5.0, 1.5.2, 1.5.3) recharge après le déploiement de la version courante.
// Attendu dès le 1er rechargement : 45 tuiles, pas de « Impossible de charger la liste », pied de page = version courante, 0 erreur console.
// Usage : node tests/upgrade.mjs        (les anciennes versions sont extraites de git dans /tmp/portail-upgrade/<commit>)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ANCIENNES = { '1.5.0': '00bfd76', '1.5.2': '483ed7e', '1.5.3': '5a8ec95' };
const COURANTE = REPO;
const attendu = (fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/const VERSION = '([\d.]+)'/) || [])[1];
const base = '/tmp/portail-upgrade'; fs.mkdirSync(base, { recursive: true });
for (const c of Object.values(ANCIENNES)) {
  const d = path.join(base, c);
  if (!fs.existsSync(d)) { fs.mkdirSync(d); execSync(`git -C ${REPO} archive ${c} | tar -x -C ${d}`); }
}
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
let root = COURANTE;
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html';
  const f = path.join(root, u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const O = `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let echecs = 0;
const etat = (p) => p.evaluate(async () => ({
  caches: await caches.keys(),
  pied: document.getElementById('version')?.textContent,
  jeux: document.querySelectorAll('#rail-jeux .tile').length,
  tuiles: document.querySelectorAll('.tile').length,
  erreur: /Impossible de charger la liste/.test(document.body.innerText),
  lecteur: document.querySelectorAll('#lecteur, .player, audio').length,
}));
for (const [v, c] of Object.entries(ANCIENNES)) {
  root = path.join(base, c);
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'allow' });
  const p = await ctx.newPage(); let cons = [];
  p.on('console', (m) => m.type() === 'error' && cons.push(m.text().slice(0, 120))); p.on('pageerror', (e) => cons.push('PAGEERROR ' + e.message));
  await p.goto(O + '/'); await p.waitForSelector('.tile'); await p.waitForTimeout(2500);
  await p.reload(); await p.waitForSelector('.tile'); await p.waitForTimeout(1500);
  const avant = await etat(p);
  root = COURANTE;
  for (let i = 1; i <= 2; i++) {
    cons = [];
    await p.reload(); await p.waitForTimeout(3500);
    const s = await etat(p);
    const ok = s.tuiles === 45 && !s.erreur && s.pied === `Version ${attendu}.` && cons.length === 0 && s.lecteur === 0;
    if (i === 1 && !ok) echecs++;
    console.log(`${ok ? 'OK  ' : (i === 1 ? 'FAIL' : 'warn')} client ${v} (${c}) → ${attendu}, rechargement #${i} : ${JSON.stringify(s)} console=${JSON.stringify(cons)}${i === 1 ? '' : ''}`);
  }
  console.log(`     (avant bascule : ${JSON.stringify(avant)})`);
  await ctx.close();
}
await b.close(); srv.close();
console.log(echecs ? `ÉCHEC : ${echecs} mise(s) à jour cassée(s) au 1er rechargement` : 'TOUTES LES MISES À JOUR SONT BONNES AU 1er RECHARGEMENT');
process.exitCode = echecs ? 1 : 0;
