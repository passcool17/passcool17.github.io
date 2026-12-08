// Test de bout en bout du portail 1.5.0 (rangées par catégorie). Usage : node tests/e2e.mjs [URL]  (sans URL : serveur local)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer, root } from './server.mjs';
import { verifierAncres } from './ancres.mjs';
const SHOTS = '/workspace/apps/portail-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let base = process.argv[2], server;
if (!base) ({ server, base } = await startServer());
base = base.replace(/\/$/, '');
const live = base.startsWith('https://');
const data = JSON.parse(fs.readFileSync(`${root}/apps.json`, 'utf8'));
const actifs = data.projets.filter((p) => !p.archive_de);
const rangees = {
  'rail-jeux': actifs.filter((p) => p.categorie === 'jeux-apps' && p.type === 'jeu'),
  'rail-applis': actifs.filter((p) => p.categorie === 'jeux-apps' && p.type === 'app'),
  'rail-esp32': actifs.filter((p) => p.categorie === 'esp32').sort((a, c) => (a.statut === 'live' ? 0 : 1) - (c.statut === 'live' ? 0 : 1)),
  'rail-protos': actifs.filter((p) => p.categorie === 'prototypes'),
};
const ok = (m) => console.log('OK  ' + m);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
ctx.setDefaultTimeout(20000);
const p = await ctx.newPage();
const media = []; p.on('request', (r) => { if (/suno\.ai\/.*\.(mp4|mp3)/.test(r.url())) media.push(r.url()); });
const shotsVus = []; p.on('request', (r) => { const m = r.url().match(/\/shots\/([\w.-]+\.webp)/); if (m) shotsVus.push(m[1]); });
const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });

await p.goto(base + '/', { waitUntil: 'networkidle' });
await p.waitForSelector('.tile');
// --- structure : une rangée par catégorie, tuiles tirées d’apps.json ---
for (const [id, liste] of Object.entries(rangees)) {
  assert.deepEqual(await p.$$eval(`#${id} .tile`, (t) => t.map((x) => x.dataset.id)), liste.map((x) => x.id), id);
}
ok(`4 rangées : Jeux ${rangees['rail-jeux'].length}, Applis ${rangees['rail-applis'].length}, ESP32 ${rangees['rail-esp32'].length}, Prototypes ${rangees['rail-protos'].length}`);
assert.equal(await p.$$eval('.card, .grid, .shelf, .stats', (e) => e.length), 0); ok('plus d’ancienne grille, de héros à captures ni de compteurs');
assert.equal(await p.$eval('.tile[data-id="entite-mallette"] a.main', (a) => a.href), 'https://passcool17.github.io/entite-mallette/');
assert.equal(await p.$eval('#rail-jeux .tile:first-child', (t) => t.dataset.id), 'entite-mallette'); ok('La mallette de l’Entité en tête des jeux, lien exact');
assert.equal(await p.$$eval('.tile a.main a, .tile a a', (a) => a.length), 0); ok('aucun lien dans un lien');
// --- descriptions d’une ligne : écrites à la main, jamais coupées ---
const sans = actifs.filter((x) => !x.court); assert.deepEqual(sans.map((x) => x.id), []);
const mauvais = actifs.filter((x) => x.court.length > 60 || !/[.!?]$/.test(x.court)); assert.deepEqual(mauvais.map((x) => x.id), []);
const coupees = await p.$$eval('.tile .one', (l) => l.filter((x) => x.offsetParent && x.scrollHeight > x.clientHeight + 1).map((x) => x.textContent)); assert.deepEqual(coupees, []);
ok(`${actifs.length} descriptions « court » ≤ 60 car., finies par un point, aucune coupée par la mise en page`);
// --- rendu : pas de cache-cache, pas de saut ---
assert.equal(await p.$eval('main', (m) => getComputedStyle(m).visibility), 'visible');
assert.equal(await p.evaluate(() => document.documentElement.className === '' && !('dir' in document.documentElement.dataset)), true); ok('rien ne cache la page en attendant le script');
const cls = await p.evaluate(() => window.__cls); assert.ok(cls < 0.01, 'CLS ' + cls); ok(`décalage de mise en page (CLS) : ${cls.toFixed(4)}`);
const hauts = await p.$$eval('.rail', (r) => r.filter((x) => x.offsetParent).map((x) => [x.id, x.getBoundingClientRect().height, Math.max(...[...x.children].map((c) => c.getBoundingClientRect().height)) + 14]));
for (const [id, h, besoin] of hauts) assert.ok(h >= besoin - 0.5, `${id} : hauteur réservée ${h} < contenu ${besoin}`); ok('hauteur de chaque rangée réservée ≥ son contenu : ' + hauts.map(([id, h]) => `${id.slice(5)} ${Math.round(h)}`).join(', '));
// --- images : seules les 2 premières tout de suite, le reste à la demande, rien dans les blocs repliés ---
const imgs = await p.$$eval('.tile img', (i) => i.map((x) => [x.closest('.rail').id, x.getAttribute('loading'), x.closest('details') ? 1 : 0]));
assert.equal(imgs.filter(([, l]) => l !== 'lazy').length, 2); assert.ok(imgs.filter(([r]) => r === 'rail-jeux').slice(0, 2).every(([, l]) => l !== 'lazy'));
const protosVus = shotsVus.filter((s) => rangees['rail-protos'].some((x) => x.capture === 'shots/' + s)); assert.deepEqual(protosVus, []);
ok(`images : 2 tout de suite, ${imgs.length - 2} en lazy ; ${shotsVus.length} captures demandées au chargement sur ${imgs.length} ; 0 prototype`);
await p.screenshot({ path: `${SHOTS}/1-accueil.png` });
// --- menu : 4 liens ≥ 44 ---
assert.deepEqual(await p.$$eval('.top nav a', (a) => a.map((x) => x.textContent)), ['Jeux', 'Applis', 'ESP32', 'Musique']);
const navR = await p.$$eval('.top nav a, .brand', (a) => a.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.right, r.width, r.height]; }));
assert.ok(navR.every(([l, r, w, h]) => l >= 0 && r <= 412 && w >= 44 && h >= 44), JSON.stringify(navR)); ok('menu : 4 liens visibles à 412, cibles ≥ 44');
assert.equal(await p.getByRole('link', { name: /^PassCool_17.*retour en haut$/ }).count(), 1); ok('nom du logo commence par le texte visible');
// --- cibles tactiles ≥ 44 px sur tout ce qui se touche ---
await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
await p.waitForTimeout(300);
const petits = await p.$$eval('a[href], button, summary, input, .chip', (els) => els.filter((e) => e.offsetParent && !e.closest('.grok, .tracks') && !e.matches('#pl-seek')).map((e) => { const r = e.getBoundingClientRect(); return [e.matches('input') ? 'input' : (e.textContent.trim() || e.getAttribute('aria-label') || e.className).slice(0, 30), Math.round(r.width), Math.round(r.height)]; }).filter(([, w, h]) => w < 44 || h < 44));
assert.deepEqual(petits, []); ok('toutes les cibles tactiles visibles ≥ 44×44 (menu, filtres, liens en plus, versions, résumés)');
const xl = await p.$$eval('.xlinks a', (a) => a.map((x) => [x.textContent, Math.round(x.getBoundingClientRect().height)])); assert.equal(xl.length, 2); ok('Wi-Fi Radar : ' + xl.map((x) => `« ${x[0]} » ${x[1]} px`).join(', '));
await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = false)));

// --- 1.5.1 : Cours ESP32-S3 en tête des Applis ; titres de tuile jamais coupés ; typographie ---
assert.equal(await p.$eval('#rail-applis .tile:first-child', (t) => t.dataset.id), 'esp32-course'); ok('Cours ESP32-S3 en tête de la rangée Applis');
const titresCoupes = await p.$$eval('.tile h3', (l) => l.filter((x) => x.offsetParent && x.scrollHeight > x.clientHeight + 1).map((x) => x.textContent));
assert.deepEqual(titresCoupes, []); ok('aucun titre de tuile coupé (jusqu’à 4 lignes)');
await p.evaluate(() => { document.querySelector('#grok').open = true; });
await p.waitForFunction(() => document.querySelectorAll('#liste-grok li, #liste-grok-dups li').length > 0);
const texte = await p.evaluate(() => document.body.innerText);
assert.equal(/&(quot|#34|#x27|amp);/.test(texte), false, 'entité HTML affichée en clair');
assert.equal(/[A-Za-zÀ-ÿ]'[A-Za-zÀ-ÿ]/.test(texte.replace(/Don't go toward the light/g, '')), false, 'apostrophe droite');
assert.equal(/\S :/.test(texte.replace(/https?:\S+/g, '')), false, 'deux-points sans espace insécable');
ok('texte visible : aucune entité HTML en clair, aucune apostrophe droite, deux-points précédé d’une espace insécable');
await p.evaluate(() => { document.querySelector('#grok').open = false; });

// --- les liens : tous ceux d’apps.json sont dans la page (blocs ouverts) ---
const voulus = new Set(); for (const x of data.projets) { if (x.url) voulus.add(x.url.replace(/\/$/, '')); for (const l of x.liens || []) voulus.add(l.url.replace(/\/$/, '')); }
await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
const vus = new Set(await p.$$eval('a[href]', (a) => a.map((x) => x.href.replace(/\/$/, ''))));
assert.deepEqual([...voulus].filter((u) => !vus.has(u)), []); ok(`${voulus.size} liens de projets (principaux, en plus, anciennes versions) présents`);
const archives = data.projets.filter((x) => x.archive_de);
assert.equal(await p.$$eval('#liste-anciennes li a', (a) => a.length), archives.length); assert.equal(await p.textContent('#nb-anciennes'), String(archives.length)); ok(`Anciennes versions : ${archives.length}, groupées par projet`);
await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = false)));
const hrefs = [...voulus];
const bad = [];
await Promise.all(hrefs.map(async (h) => { const r = await ctx.request.get(h, { maxRedirects: 5, timeout: 30000 }).catch((e) => ({ status: () => e.message })); if (r.status() !== 200) bad.push(`${r.status()} ${h}`); }));
assert.deepEqual(bad, []); ok(`${hrefs.length} liens de projets répondent 200`);

// --- recherche et filtres ---
await p.click('#chips [data-filtre="3D"]');
assert.equal(await p.getAttribute('#chips [data-filtre="3D"]', 'aria-pressed'), 'true');
const n3d = actifs.filter((x) => x.tags.includes('3D')).length;
assert.equal(await p.$$eval('.tile:not([hidden])', (t) => t.length), n3d); ok(`filtre 3D : ${n3d} tuiles`);
await p.click('#chips [data-filtre="app"]');
assert.equal(await p.$$eval('.tile:not([hidden])', (t) => t.length), actifs.filter((x) => x.type === 'app').length);
assert.equal(await p.isHidden('#grp-jeux'), true); ok('filtre Applis : la rangée Jeux disparaît');
await p.click('#chips [data-filtre="tout"]');
await p.fill('#q', 'merlin');
assert.equal(await p.$$eval('.tile:not([hidden])', (t) => t.length), 1);
assert.match(await p.textContent('#prototypes > summary'), /1 sur \d+/); assert.equal(await p.isVisible('#vide'), false); assert.match(await p.textContent('#count'), /1 résultat/); ok('la recherche trouve un prototype (« 1 sur 8 » dans le résumé replié)');
await p.fill('#q', 'v0.9.4'); assert.ok((await p.$$eval('#liste-anciennes > div:not([hidden])', (d) => d.length)) >= 1); ok('la recherche trouve une ancienne version');
await p.fill('#q', 'zzzzz');
assert.equal(await p.isVisible('#vide'), true); ok('état vide'); await p.click('#reset');
assert.equal(await p.inputValue('#q'), ''); assert.equal(await p.$$eval('.tile:not([hidden])', (t) => t.length), actifs.length); ok('« Tout afficher » remet tout');
assert.equal(new URL(p.url()).search, ''); ok('l’adresse revient propre');
await p.goto(base + '/?filtre=2D&q=neon', { waitUntil: 'networkidle' }); assert.equal(await p.inputValue('#q'), 'neon'); assert.equal(await p.getAttribute('#chips [data-filtre="2D"]', 'aria-pressed'), 'true'); ok('?filtre= et ?q= repris à l’ouverture');
await p.goto(base + '/', { waitUntil: 'networkidle' });

// --- lecteur Suno (déplacé dans « Ma musique ») ---
const L = data.suno.lecteur;
assert.equal(L.pistes.length, 5);
assert.equal(await p.$eval('#lecteur', (e) => e.closest('#musique') !== null), true); ok('le lecteur est dans la section Ma musique');
assert.equal(await p.$$eval('#liste-grok li, #liste-grok-dups li', (l) => l.length), 0); ok('Grok pas encore dessiné au chargement (dessiné à l’ouverture du bloc)');
assert.equal(await p.textContent('#pl-titre'), L.pistes[0].titre);
assert.equal(media.length, 0, 'aucun audio avant le toucher'); assert.equal(await p.$$eval('audio', (a) => a.length), 0); ok('pas de lecture automatique, 0 octet audio avant le toucher');
await p.click('.top nav a[href="#musique"]'); await p.waitForTimeout(1200);
const cibl = await p.$$eval('#pl-prev, #pl-play, #pl-next, #pl-seek', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.id, r.width, r.height]; }));
assert.ok(cibl.every(([id, w, h]) => h >= 44 && w >= 44), JSON.stringify(cibl)); ok('cibles du lecteur ≥ 44×44');
for (const id of ['#pl-prev', '#pl-play', '#pl-next', '#pl-seek']) assert.ok((await p.getAttribute(id, 'aria-label'))?.length > 3, id);
// Vrai audio Suno : requête réelle (statut + type). Depuis déc. 2026, la CDN de Suno répond 403 « MissingKey » (clé signée exigée).
const sonde = [];
for (const t of L.pistes.filter((x) => x.audio)) {
  const r = await ctx.request.get(t.audio, { headers: { Range: 'bytes=0-15' } }).catch(() => null);
  sonde.push({ titre: t.titre, statut: r ? r.status() : 0, type: r ? (r.headers()['content-type'] || '') : '' });
}
const audioOk = sonde.every((x) => [200, 206].includes(x.statut) && /^(audio|video)\//.test(x.type));
console.log(`${audioOk ? 'OK ' : 'FAIL'} vrai audio Suno : ` + sonde.map((x) => `${x.statut} ${x.type}`).join(' | '));

// Commandes du lecteur (précédente / suivante / boucle) : aucun son requis
await p.click('#pl-next');
assert.equal(await p.textContent('#pl-titre'), L.pistes[1].titre); assert.equal(await p.textContent('#pl-live'), `Chanson 2 sur 5\u00a0: ${L.pistes[1].titre}`);
await p.click('#pl-prev'); assert.equal(await p.textContent('#pl-titre'), L.pistes[0].titre); ok('suivante / précédente changent le titre (annoncé en aria-live)');
for (let k = 0; k < 4; k++) await p.click('#pl-next');
assert.equal(await p.textContent('#pl-titre'), L.pistes[4].titre);
await p.click('#pl-next'); assert.equal(await p.textContent('#pl-titre'), L.pistes[0].titre); ok('boucle 5 → 1');

// Toucher « Lire » : soit la chanson joue (le vrai fichier répond), soit le lecteur échoue proprement avec un bouton vers Suno
await p.click('#pl-play');
if (audioOk) {
  await p.waitForFunction(() => document.querySelector('#pl-t').textContent !== '0:00', null, { timeout: 20000 });
  assert.match(await p.getAttribute('#pl-play', 'aria-label'), /^Pause/); ok(`lecture réelle : le temps avance (${await p.textContent('#pl-t')})`);
  await p.click('#pl-play'); await p.waitForTimeout(300); assert.ok(!(await p.$eval('#lecteur', (e) => e.classList.contains('joue')))); ok('pause');
  await p.fill('#pl-seek', '30'); await p.dispatchEvent('#pl-seek', 'change'); await p.waitForTimeout(300); assert.equal(await p.textContent('#pl-t'), '0:30'); ok('barre de position : 0:30');
} else {
  await p.waitForFunction(() => !document.querySelector('#pl-err').hidden, null, { timeout: 20000 });
  assert.match(await p.getAttribute('#pl-play', 'aria-label'), /^Lire/);
  assert.equal(await p.getAttribute('#pl-err a', 'href'), L.pistes[0].url);
  const bs = await p.$eval('#pl-err a', (a) => { const r = a.getBoundingClientRect(); return [r.width, r.height]; });
  assert.ok(bs[0] >= 44 && bs[1] >= 44, JSON.stringify(bs));
  ok('le vrai fichier Suno est bloqué : le lecteur revient à « Lire » et propose « Écouter sur Suno » (≥ 44 px)');
}

// --- Suno : deux comptes ---
const attendu = { '@passcool17': 10, '@coolcamille7': 8 };
for (const [i, c] of data.suno.comptes.entries()) {
  assert.equal(c.top.length, attendu[c.pseudo]);
  await p.click(`.seg .chip >> nth=${i}`);
  assert.equal(await p.$$eval('#top li', (l) => l.length), attendu[c.pseudo]);
  assert.deepEqual(await p.$$eval('#top a', (a) => a.map((x) => x.getAttribute('href'))), c.top.map((t) => t.url));
  assert.equal(await p.getAttribute('#profil-suno', 'href'), c.profil);
  ok(`Suno ${c.pseudo} : ${c.top.length} chansons, liens exacts`);
  await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/5-musique-${i + 1}.png` });
  const sunoBad = [];
  await Promise.all([...c.top.map((t) => t.url), c.profil].map(async (h) => { const r = await ctx.request.get(h, { timeout: 30000 }).catch(() => null); if (!r || r.status() !== 200) sunoBad.push(h); }));
  assert.deepEqual(sunoBad, []); ok(`Suno ${c.pseudo} : ${c.top.length + 1} liens répondent 200`);
}

// --- Grok : dessiné à la première ouverture ---
assert.equal(await p.$$eval('#liste-grok li, #liste-grok-dups li', (l) => l.length), 0);
await p.goto(base + '/#grok', { waitUntil: 'networkidle' });
await p.waitForFunction((n) => document.querySelectorAll('#liste-grok li, #liste-grok-dups li').length === n, data.grok.apps.length);
assert.equal(await p.$$eval('#liste-grok li, #liste-grok-dups li', (l) => l.length), data.grok.apps.length); ok(`${data.grok.apps.length} apps Grok dessinées à l’ouverture du bloc`);
await p.fill('#qg', 'tribu'); assert.match(await p.textContent('#count-grok'), /sur \d+ apps/); await p.fill('#qg', '');
assert.deepEqual(await p.$$eval('#liste-grok a, #liste-grok-dups a', (a) => a.map((x) => x.getAttribute('href'))).then((l) => l.sort()), data.grok.apps.map((a) => a.url).sort()); ok('liens Grok exacts');
// --- ESP32, matériel ---
const bientot = await p.$$eval('#rail-esp32 .tile:not(:has(a.main))', (t) => t.map((x) => x.dataset.id)); assert.deepEqual(bientot, rangees['rail-esp32'].filter((x) => !x.url).map((x) => x.id)); ok('cartes ESP32 sans lien : ' + bientot.join(', '));
// --- 1.5.2 : « Mes montages ESP32 » est un bloc replié, fermé par défaut, avec son compte ; les liens en plus restent dedans ---
assert.equal(await p.$eval('#esp32', (d) => d.matches('details.fold') && !d.open), true); ok('Mes montages ESP32 : bloc replié, fermé par défaut');
assert.equal(await p.textContent('#esp32 > summary .n'), String(rangees['rail-esp32'].length));
assert.equal(await p.$$eval('#esp32 .xlinks a', (a) => a.length), 2); ok('les 2 liens en plus du Wi-Fi Radar sont dans le bloc');
await p.goto(base + '/#jeux', { waitUntil: 'networkidle' });
await p.click('.top nav a[href="#esp32"]'); await p.waitForTimeout(900);
assert.equal(await p.$eval('#esp32', (d) => d.open), true); ok('lien ESP32 du menu : ouvre le bloc');
await p.goto(base + '/', { waitUntil: 'networkidle' });
await p.goto(base + '/#esp32', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
assert.equal(await p.$eval('#esp32', (d) => d.open), true);
const ec = await p.evaluate(() => Math.round(document.querySelector('#esp32').getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom));
assert.ok(ec >= -4 && ec <= 12, 'écart ' + ec); ok(`adresse /#esp32 : bloc ouvert, à ${ec} px sous le bandeau`);
await p.goto(base + '/#esp32', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
await p.evaluate(() => { document.querySelector('#esp32').open = false; });
await p.click('.top nav a[href="#esp32"]'); await p.waitForTimeout(500);
assert.equal(await p.$eval('#esp32', (d) => d.open), true); ok('lien ESP32 du menu quand l’adresse est déjà #esp32 : rouvre le bloc');
await p.click('#materiel-fold > summary'); assert.ok((await p.$$eval('#materiel li', (l) => l.length)) > 5); ok('Mon matériel : listes dans le bloc replié');

// --- installation (PWA) ---
assert.equal(await p.isVisible('#installer'), false);
await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); dispatchEvent(e); });
assert.equal(await p.isVisible('#installer'), true);
await p.evaluate(() => dispatchEvent(new Event('appinstalled'))); assert.equal(await p.isVisible('#installer'), false); ok('bouton Installer : caché / visible avec invite / caché après installation');

// --- service worker et hors ligne ---
const etat = await p.evaluate(async () => Promise.race([navigator.serviceWorker.ready.then(() => 'pret'), new Promise((s) => setTimeout(() => s('timeout'), 15000))]));
assert.equal(etat, 'pret'); ok('service worker installé');
const caches = await p.evaluate(async () => (await window.caches.keys())); assert.deepEqual(caches, ['portail-1.5.2']); ok('un seul cache : portail-1.5.2');
await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(500);
assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller)); ok('page contrôlée par le SW');
await ctx.setOffline(true);
await p.goto(base + '/', { waitUntil: 'load' }); await p.waitForSelector('.tile');
assert.equal(await p.$$eval('.tile', (t) => t.length), actifs.length);
assert.ok(await p.$eval('#rail-jeux .tile img', (i) => i.complete && i.naturalWidth > 0)); ok('rechargement hors ligne (tuiles et captures)');
await p.evaluate(() => { document.querySelector('#prototypes').open = true; for (const i of document.querySelectorAll('#rail-protos img')) i.loading = 'eager'; });
await p.waitForTimeout(1500);
const protoCasses = await p.$$eval('#rail-protos img', (l) => l.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')));
assert.deepEqual(protoCasses, []); ok(`hors ligne, sans les avoir vues avant : ${await p.$$eval('#rail-protos img', (l) => l.length)} captures de Prototypes affichées`);
await ctx.setOffline(false);

// --- paysage, bureau : pas de débordement horizontal, rangées défilables ---
for (const [w, h] of [[915, 412], [1440, 900], [360, 740]]) {
  const q = await b.newPage({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, serviceWorkers: 'block' });
  await q.goto(base + '/', { waitUntil: 'networkidle' });
  const d = await q.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('#rail-jeux').scrollWidth > document.querySelector('#rail-jeux').clientWidth]);
  assert.equal(d[0], 0, `${w}x${h} déborde`); assert.equal(d[1], true);
  ok(`${w}x${h} : aucun débordement horizontal, rangée Jeux défilable`); await q.close();
}
// --- manifeste ---
const man = await (await ctx.request.get(base + '/manifest.webmanifest')).json();
assert.deepEqual(man.shortcuts.map((x) => x.url), ['/#jeux', '/#esp32', '/#musique']);
for (const sc of man.screenshots) { const r = await ctx.request.get(base + sc.src); assert.equal(r.status(), 200, sc.src); }
ok(`manifeste : ${man.shortcuts.length} raccourcis, ${man.screenshots.length} captures (200)`);
if (live) {
  for (const [path, re] of [['/test-qi/', /QI/i], ['/la-tribu/', /tribu/i], ['/wifi-radar/', /radar/i], ['/dossier-baass/', /baass/i]]) {
    const r = await p.goto(base + path, { waitUntil: 'load' });
    assert.equal(r.status(), 200); assert.match(await p.title(), re);
    ok(`${path} charge encore avec le SW du portail installé (« ${await p.title()} »)`);
  }
}
await verifierAncres(b, base, ok);
const vraies = errs.filter((e) => !/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED/.test(e));
assert.deepEqual(vraies, []); ok('console propre');
await b.close(); server?.close();
if (!audioOk) { console.log('ÉCHEC : le vrai audio Suno ne répond pas (voir plus haut). Le reste du portail est vérifié.'); process.exitCode = 1; } else console.log('TOUT EST OK');
