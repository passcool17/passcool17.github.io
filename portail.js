// Portail PassCool_17 — rendu des rangées depuis apps.json (aucune étape de build)
export const VERSION = '1.5.2';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const k of kids) if (k) n.append(k);
  return n;
};
const svgIcon = (d, cls = '') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s;
};
const norm = (s) => s.replace(/[\u00a0\u202f]/g, ' ').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Filtre : 'tout' | 'jeu' | 'app' (type) | '2D' | '3D' | 'éducatif' (tag)
const FILTRES = ['tout', 'jeu', 'app', '2D', '3D', 'éducatif'];
export function correspond(p, filtre, q) {
  const okFiltre = filtre === 'tout' || (filtre === 'jeu' ? p.type === 'jeu' : filtre === 'app' ? p.type === 'app' : p.tags.includes(filtre));
  if (!okFiltre) return false;
  if (!q) return true;
  const anciennes = (p.archives || []).map((x) => `v${x.version}`).join(' ');
  const hay = norm(`${p.nom} ${p.court || ''} ${p.description} ${p.tags.join(' ')} ${p.prototype ? 'prototype' : ''} ${anciennes}`);
  return norm(q).split(/\s+/).filter(Boolean).every((m) => hay.includes(m));
}

const dateCourte = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric' });
const TAG = { app: 'App', 'éducatif': 'Éducatif' };

// Une phrase courte par carte : le champ « court » d’apps.json. Sans lui (carte ajoutée à la hâte),
// on prend la première phrase de la description, coupée sur un mot entier.
export function court(p) {
  if (p.court) return p.court;
  const s = p.description.replace(/\s+/g, ' ').trim();
  const t = (s.match(/^(.+?[.!?])(\s|$)/) || [, s])[1];
  return t.length > 60 ? t.slice(0, 60).replace(/\s+\S*$/, '') + '…' : t;
}

// Ligne sous le titre : « Bientôt » puis au plus deux étiquettes (« son » ne dit rien à l’œil)
const meta = (p) => [...new Set([p.statut === 'bientôt' && 'Bientôt', ...p.tags.filter((t) => t !== 'son').map((t) => TAG[t] || t)].filter(Boolean))].slice(0, 2).join(' · ');

// Une tuile = une photo, un nom, une phrase. Le lien principal et les liens en plus (Wi-Fi Radar) sont des frères,
// jamais imbriqués. `vite` : image chargée tout de suite (au-dessus de la ligne de flottaison) ; les autres, à la demande.
function tuile(p, vite) {
  const paysage = p.format === 'paysage';
  const photo = p.capture
    ? el('span', { class: 'ph' }, el('img', { src: p.capture, alt: '', decoding: 'async', width: paysage ? 720 : 360, height: paysage ? 324 : 800, ...(vite ? { fetchpriority: 'high' } : { loading: 'lazy' }) }))
    : el('span', { class: 'ph soon', 'aria-hidden': 'true' }, el('span', { text: p.materiel || '' }));
  const m = meta(p);
  const corps = [photo, el('h3', { text: p.nom }), el('p', { class: 'one', text: court(p) }), m ? el('p', { class: 'meta', text: m }) : null];
  const t = el('article', { class: 'tile', 'data-id': p.id },
    p.url ? el('a', { class: 'main', href: p.url }, ...corps) : el('div', { class: 'main' }, ...corps));
  if (p.liens && p.liens.length) t.append(el('div', { class: 'xlinks' }, ...p.liens.map((l) => el('a', { href: l.url, text: l.label }))));
  return t;
}

// Anciennes versions : un seul bloc replié, rangées de 48 px, groupées par projet
function anciennes(actifs) {
  const avec = actifs.filter((p) => p.archives && p.archives.length);
  const blocs = new Map();
  const nodes = avec.map((p) => {
    const b = el('div', { 'data-id': p.id }, el('h3', { text: p.nom }),
      el('ul', {}, ...p.archives.map((v) => el('li', {}, el('a', { href: v.url, 'aria-label': `Ouvrir la version ${v.version} de ${p.nom}` },
        el('span', { class: 'v', text: `v${v.version}` }), el('span', { class: 'd', text: dateCourte(v.ajoute) }))))));
    blocs.set(p.id, b);
    return b;
  });
  $('#liste-anciennes').append(...nodes);
  return { blocs, total: avec.reduce((n, p) => n + p.archives.length, 0), liste: avec };
}

// projets : tuiles groupées en rangées (Jeux, Applis, ESP32, Prototypes). Recherche et filtres valent pour toutes.
function initProjets(tous) {
  const archivesDe = new Map();
  for (const p of tous.filter((x) => x.archive_de)) archivesDe.set(p.archive_de, [...(archivesDe.get(p.archive_de) || []), p]);
  const actifs = tous.filter((p) => !p.archive_de).map((p) => (archivesDe.has(p.id) ? { ...p, archives: archivesDe.get(p.id) } : p));
  const esp = actifs.filter((p) => p.categorie === 'esp32').sort((a, b) => (a.statut === 'live' ? 0 : 1) - (b.statut === 'live' ? 0 : 1));
  const main = actifs.filter((p) => p.categorie === 'jeux-apps');
  const rangees = [
    { id: 'rail-jeux', liste: main.filter((p) => p.type === 'jeu'), groupe: $('#grp-jeux'), vite: 2 },
    { id: 'rail-applis', liste: main.filter((p) => p.type === 'app'), groupe: $('#applis'), vite: 0 },
    { id: 'rail-esp32', liste: esp, groupe: $('#esp32'), vite: 0 },
    { id: 'rail-protos', liste: actifs.filter((p) => p.categorie === 'prototypes'), groupe: $('#prototypes'), vite: 0 },
  ];
  for (const r of rangees) {
    r.tuiles = new Map(r.liste.map((p, i) => [p.id, tuile(p, i < r.vite)]));
    $('#' + r.id).replaceChildren(...r.tuiles.values());
    r.n = r.groupe.querySelector('.n');
  }
  const arch = anciennes(actifs);
  $('#anciennes').hidden = !arch.total;

  const q = $('#q'), chips = [...document.querySelectorAll('#chips .chip')], vide = $('#vide'), count = $('#count');
  const params = new URLSearchParams(location.search);
  let filtre = FILTRES.includes(params.get('filtre')) ? params.get('filtre') : 'tout';
  q.value = params.get('q') || '';

  function maj() {
    const mot = q.value.trim();
    const actif = filtre !== 'tout' || !!mot;
    let total = 0;
    for (const r of rangees) {
      let n = 0;
      for (const p of r.liste) { const ok = correspond(p, filtre, mot); r.tuiles.get(p.id).hidden = !ok; n += ok; }
      total += n;
      const proto = r.id === 'rail-protos';
      // Les prototypes restent repliés : le compteur dit combien correspondent
      r.n.textContent = proto && actif ? `${n} sur ${r.liste.length}` : String(actif ? n : r.liste.length);
      r.groupe.hidden = n === 0 && (actif || !r.liste.length);
    }
    let na = 0;
    for (const p of arch.liste) { const ok = correspond(p, filtre, mot); arch.blocs.get(p.id).hidden = !ok; na += ok ? p.archives.length : 0; }
    $('#nb-anciennes').textContent = String(actif ? na : arch.total);
    $('#anciennes').hidden = !na;
    for (const b of chips) b.setAttribute('aria-pressed', String(b.dataset.filtre === filtre));
    vide.hidden = total > 0;
    count.textContent = actif ? `${total} ${total > 1 ? 'résultats' : 'résultat'}` : '';
    const u = new URL(location.href);
    filtre === 'tout' ? u.searchParams.delete('filtre') : u.searchParams.set('filtre', filtre);
    mot ? u.searchParams.set('q', mot) : u.searchParams.delete('q');
    history.replaceState(null, '', u);
  }
  for (const b of chips) b.addEventListener('click', () => { filtre = b.dataset.filtre; maj(); });
  q.addEventListener('input', maj);
  $('#reset').addEventListener('click', () => { filtre = 'tout'; q.value = ''; maj(); q.focus(); });
  maj();
}

// Doublon = app Grok qui pointe vers une page GitHub déjà en carte plus haut
export const estDoublon = (a) => /\.github\.io$/.test(a.hote);

function initGrok(grok) {
  const q = $('#qg'), count = $('#count-grok'), details = $('#doublons');
  const d = new Date(grok.date + 'T12:00:00');
  $('#grok-sub').textContent = `La liste publique de mon ancien site, copiée le ${d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric' })}.`;
  const ligne = (a, i) => {
    const li = el('li', {}, el('a', { href: a.url, rel: 'noopener' },
      el('span', { class: 'i', text: String(i + 1).padStart(2, '0') }),
      el('span', {}, el('span', { class: 'gn', text: a.nom }), el('span', { class: 'gh', text: a.hote }), a.description ? el('span', { class: 'gd', text: a.description }) : null),
      svgIcon('M7 17 17 7M9 7h8v8')));
    li.dataset.hay = norm(`${a.nom} ${a.hote} ${a.description}`);
    return li;
  };
  const seuls = grok.apps.filter((a) => !estDoublon(a)).map(ligne);
  const doubles = grok.apps.filter(estDoublon).map(ligne);
  $('#liste-grok').replaceChildren(...seuls);
  $('#liste-grok-dups').replaceChildren(...doubles);
  $('#nb-dups').textContent = `(${doubles.length})`;
  const maj = () => {
    const m = norm(q.value.trim()).split(/\s+/).filter(Boolean);
    const filtrer = (items) => items.reduce((n, li) => { const ok = m.every((x) => li.dataset.hay.includes(x)); li.hidden = !ok; return n + ok; }, 0);
    const n1 = filtrer(seuls), n2 = filtrer(doubles);
    $('#nb-dups').textContent = m.length ? `(${n2} sur ${doubles.length})` : `(${doubles.length})`;
    details.hidden = m.length > 0 && n2 === 0;
    if (m.length && n2 && !n1) details.open = true;
    count.textContent = m.length
      ? `${n1 + n2} sur ${grok.apps.length} apps`
      : `${seuls.length} apps seulement sur Grok · ${doubles.length} aussi plus haut`;
  };
  q.addEventListener('input', maj);
  maj();
}

function initSuno(suno) {
  const comptes = suno.comptes;
  const seg = $('#comptes');
  const date = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric' });
  const montrer = (i) => {
    const s = comptes[i];
    for (const [j, b] of [...seg.children].entries()) b.setAttribute('aria-pressed', String(j === i));
    const eq = el('span', { class: 'eq', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i'));
    const meta = [s.ecoutes && `${s.ecoutes} écoutes`, s.chansons && `${s.chansons} chansons`].filter(Boolean).join(' · ');
    $('#artiste').replaceChildren(
      el('img', { src: s.avatar, alt: '', width: 72, height: 72, loading: 'lazy' }),
      el('div', {}, el('div', { class: 'who' }, document.createTextNode(s.pseudo), eq),
        el('div', { class: 'nom', text: s.nom }),
        el('div', { class: 'meta', text: meta }),
        el('span', { class: 'date', text: `au ${date(s.date)}` })));
    $('#top').replaceChildren(...s.top.map((t) => el('li', {}, el('a', { href: t.url, rel: 'noopener', 'aria-label': `${t.titre}, ${t.ecoutes} écoutes, écouter sur Suno` },
      el('span', { class: 'r', text: String(t.rang) }),
      el('img', { src: t.pochette, alt: '', width: 56, height: 56, loading: 'lazy' }),
      el('span', { class: 't' }, document.createTextNode(t.titre), el('span', { class: 'p', text: `${t.ecoutes} écoutes` }))))));
    const lien = $('#profil-suno'); lien.href = s.profil; lien.textContent = `Écouter ${s.pseudo} sur Suno`;
  };
  seg.replaceChildren(...comptes.map((c, i) => {
    const b = el('button', { type: 'button', class: 'chip', 'data-compte': c.pseudo, 'aria-pressed': 'false' }, document.createTextNode(c.pseudo));
    b.addEventListener('click', () => montrer(i));
    return b;
  }));
  montrer(0);
}

function initMateriel(esp) {
  const bloc = (titre, items) => el('div', {}, el('h3', { text: titre }), el('ul', {}, ...items.map((t) => el('li', { text: t }))));
  $('#materiel').replaceChildren(el('div', { class: 'gear-cols' }, bloc('Sur la carte', esp.materiel.carte), bloc('Dans le kit', esp.materiel.kit)));
}

// Lecteur du top 5 Suno. Aucun octet audio avant le premier toucher : l’élément <audio>
// est créé au premier « Lire », sans préchargement. Pas de lecture automatique.
export const minutes = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function initLecteur(lecteur) {
  const pistes = lecteur.pistes, n = pistes.length;
  const boite = $('#lecteur'), play = $('#pl-play'), seek = $('#pl-seek'), err = $('#pl-err');
  // enLecture suit les événements de l’élément audio (play/playing/pause/error), jamais le toucher
  let i = 0, audio = null, attente = 0, glisse = false, enLecture = false;
  const p = () => pistes[i];
  const duree = () => (audio && Number.isFinite(audio.duration) && audio.duration) || p().duree;
  const temps = () => (audio && audio.src === p().audio ? audio.currentTime : attente);
  const majTemps = () => {
    const t = temps(), d = duree();
    if (!glisse) seek.value = String(Math.floor(t));
    seek.max = String(Math.ceil(d));
    seek.style.setProperty('--p', `${d ? (Math.min(t, d) / d) * 100 : 0}%`);
    $('#pl-t').textContent = minutes(t); $('#pl-d').textContent = minutes(d);
    seek.setAttribute('aria-valuetext', `${minutes(t)} sur ${minutes(d)}`);
  };
  const joue = () => enLecture;
  const majBouton = () => {
    boite.classList.toggle('joue', joue());
    play.setAttribute('aria-label', p().audio ? `${joue() ? 'Pause' : 'Lire'} « ${p().titre} »` : `« ${p().titre} » : pas d’audio public ici`);
    play.setAttribute('aria-disabled', String(!p().audio));
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = joue() ? 'playing' : 'paused';
  };
  const majSession = () => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: p().titre, artist: 'PassCool_17', album: 'Top 5 Suno',
      artwork: [{ src: new URL('/' + p().pochette, location.href).href, sizes: '160x160', type: 'image/webp' }] });
  };
  const afficher = (annoncer) => {
    $('#pl-titre').textContent = p().titre;
    $('#pl-n').textContent = `${i + 1} sur ${n}`;
    $('#pl-cover').src = '/' + p().pochette;
    err.hidden = !!p().audio;
    seek.disabled = !p().audio;
    if (!p().audio) err.replaceChildren(document.createTextNode('Suno ne rend pas cette chanson publique en dehors de son site. '), el('a', { href: p().url, rel: 'noopener', text: 'L’écouter sur Suno' }));
    if (annoncer) $('#pl-live').textContent = `Chanson ${i + 1} sur ${n} : ${p().titre}`;
    majTemps(); majBouton();
  };
  const charger = () => {
    if (!audio) {
      audio = new Audio();
      audio.preload = 'none';
      audio.addEventListener('timeupdate', majTemps);
      audio.addEventListener('loadedmetadata', majTemps);
      const etat = (v) => () => { enLecture = v; if (!v) boite.classList.remove('charge'); majBouton(); };
      audio.addEventListener('play', () => { enLecture = true; boite.classList.add('charge'); majBouton(); });
      audio.addEventListener('playing', () => { enLecture = true; boite.classList.remove('charge'); err.hidden = !!p().audio; majBouton(); });
      for (const ev of ['pause', 'ended', 'emptied']) audio.addEventListener(ev, etat(false));
      audio.addEventListener('waiting', () => boite.classList.add('charge'));
      audio.addEventListener('ended', () => { if (i < n - 1 && pistes[i + 1].audio) aller(i + 1, true); else aller(i < n - 1 ? i + 1 : 0, false); });
      audio.addEventListener('error', () => { if (audio.getAttribute('src')) echec(); });
      if ('mediaSession' in navigator) {
        const ms = navigator.mediaSession;
        ms.setActionHandler('play', () => lire());
        ms.setActionHandler('pause', () => audio.pause());
        ms.setActionHandler('previoustrack', () => precedente());
        ms.setActionHandler('nexttrack', () => aller((i + 1) % n, joue()));
        try { ms.setActionHandler('seekto', (e) => { audio.currentTime = e.seekTime; majTemps(); }); } catch {}
      }
    }
    if (audio.src !== p().audio) {
      audio.src = p().audio;
      if (attente) { const t = attente; audio.addEventListener('loadedmetadata', () => { audio.currentTime = t; }, { once: true }); }
      attente = 0;
      majSession();
    }
  };
  // Échec (hors ligne, fichier retiré par Suno…) : on revient à « Lire », on vide la source
  // pour que le prochain toucher recharge proprement, et on garde la position.
  const echec = () => {
    if (!audio) return;
    if (audio.getAttribute('src')) {
      const t = audio.currentTime || 0;
      audio.pause(); audio.removeAttribute('src'); audio.load();
      attente = t;
    }
    enLecture = false; boite.classList.remove('charge');
    majTemps(); majBouton();
    // Suno a fermé ses fichiers audio directs (403 « MissingKey », déc. 2026) : on le dit et on propose la chanson sur Suno, en bouton.
    err.replaceChildren(document.createTextNode(navigator.onLine === false ? 'Pas de connexion\u00a0: la chanson ne peut pas se lancer. Vérifie ta connexion.' : 'Suno ne permet plus de lire ses chansons en dehors de son site.'),
      el('a', { class: 'btn alt pl-suno', href: p().url, rel: 'noopener', target: '_blank', text: 'Écouter sur Suno' }));
    err.hidden = false;
  };
  const lire = () => {
    if (!p().audio) { err.hidden = false; return; }
    err.hidden = true; charger();
    audio.play().catch((e) => { if (e && e.name === 'AbortError') { enLecture = !audio.paused; majBouton(); } else echec(); });
  };
  const aller = (j, continuer) => {
    i = (j + n) % n; attente = 0;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    boite.classList.remove('charge');
    afficher(true);
    if (continuer) lire();
  };
  const precedente = () => { if (temps() > 3) { if (audio && audio.src) { audio.currentTime = 0; } else attente = 0; majTemps(); } else aller(i - 1, joue()); };
  play.addEventListener('click', () => (joue() ? audio.pause() : lire()));
  $('#pl-prev').addEventListener('click', precedente);
  $('#pl-next').addEventListener('click', () => aller(i + 1, joue()));
  seek.addEventListener('input', () => { glisse = true; const t = Number(seek.value); $('#pl-t').textContent = minutes(t); seek.style.setProperty('--p', `${(t / duree()) * 100}%`); });
  seek.addEventListener('change', () => {
    glisse = false; const t = Number(seek.value);
    if (audio && audio.src === p().audio) audio.currentTime = t; else attente = t;
    majTemps();
  });
  afficher(false);
}

// Une adresse (/#prototypes, lien du menu) qui vise un bloc replié l’ouvre, pour que la cible soit visible.
// Au chargement (`placer`), la page vient de grandir (rangées, Suno) : on remet la cible sous le bandeau.
function ouvrirCible(placer) {
  const c = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!c) return;
  for (let d = c.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  if (placer === true) requestAnimationFrame(() => c.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const titre = c.matches('h1, h2, summary') ? c : c.querySelector(':scope > summary');
  if (titre) { if (!titre.hasAttribute('tabindex')) titre.setAttribute('tabindex', '-1'); titre.focus({ preventScroll: true }); }
}
// Lien du menu vers un bloc replié : on l’ouvre même si l’adresse est déjà #esp32 (pas de hashchange alors)
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const d = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
  if (d && d.matches('details.fold') && location.hash === a.getAttribute('href')) { d.open = true; d.scrollIntoView({ block: 'start' }); }
});

function initInstallation() {
  const b = $('#installer');
  let invite = null;
  const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); if (installee()) return; invite = e; b.hidden = false; });
  addEventListener('appinstalled', () => { invite = null; b.hidden = true; });
  b.addEventListener('click', async () => {
    if (!invite) return;
    b.hidden = true;
    invite.prompt();
    await invite.userChoice.catch(() => null);
    invite = null;
  });
}

async function demarrer() {
  $('#version').textContent = `Version ${VERSION}.`;
  initInstallation();
  try {
    const r = await fetch('/apps.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    initProjets(data.projets);
    initMateriel(data.esp32);
    if (data.suno.lecteur) initLecteur(data.suno.lecteur);
    $('#nb-grok').textContent = data.grok.apps.length;
    initSuno(data.suno); // sous la ligne de flottaison : son contenu doit être là avant un saut vers #musique
    // Grok (66 lignes) : dessiné à la première ouverture du bloc
    const grok = $('#grok');
    grok.addEventListener('toggle', () => grok.open && initGrok(data.grok), { once: true });
    ouvrirCible(true);
    addEventListener('hashchange', () => ouvrirCible());
  } catch (e) {
    console.error('Portail : chargement impossible', e);
    $('#rail-jeux').replaceChildren(el('p', { class: 'loading', text: 'Impossible de charger la liste. Vérifie ta connexion puis recharge la page.' }));
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
}
if (typeof document !== 'undefined') demarrer();
