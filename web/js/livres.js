// « L'aventure dont vous êtes le héros » : étagère, création d'un livre, lecture page par page.
import * as db from './db.js';
import { h, icon, iconBtn, btn, menu, sheet, confirmer, toast, sleep, uid, nomComplet, choisirFichier, autosize } from './util.js';
import { aller, retour, declarer, rafraichir } from './nav.js';
import { choix as champChoix, bascule } from './champs.js';
import { R, garder } from './etat.js';
import { appel, on } from './natif.js';
import { actualiser } from './pc.js';
import { bandeauPc, CUIRS } from './accueil.js';
import { ecrire, demander, preparer, creativite } from './plume.js';
import { enBase64 } from './cartes.js';
import { reprise, pourLaVoix } from './recit.js';
import * as jeu from './aventure.js';

const iconeDe = l => (jeu.THEMES.find(t => t[0] === l.genre) || [])[2] || 'livre';
const nomFichier = t => t.replace(/[^\p{L}\d ._-]/gu, '').trim() || 'Aventure';
const statut = l => ({ creation: 'À écrire', encours: `Page ${l.chemin.length}`, mort: `Mort, page ${l.chemin.length}`, victoire: 'Victoire', amere: 'Fin amère' })[l.statut];

// ------------------------------------------------------------ étagère
export async function rayonAventures() {
  const l = (await db.tout('livres')).sort((a, b) => b.majLe - a.majLe);
  const tome = x => h('div.case', null,
    h('button.livre.tome', { type: 'button', class: 'cuir-' + x.cuir, 'aria-label': 'Ouvrir ' + x.titre, onclick: () => aller('livre', { id: x.id }) },
      h('div.fenetre', null, icon(x.statut === 'mort' ? 'crane' : iconeDe(x)), h('span', null, x.titre))),
    h('div.sous-livre', null, h('span', null, statut(x)), iconBtn('points', 'Options de ' + x.titre, () => menuLivre(x))));
  return [
    l.length ? h('div.etagere', null, l.map(tome), l.length % 2 && h('div.case', { 'aria-hidden': 'true' }, h('div.creux'), h('div.sous-livre')))
      : h('div.vide-accueil', null, h('img', { src: 'img/logo.png', alt: '' }), h('p', null, "L'aventure dont vous êtes le héros"), h('p.aide', null, "Choisis un thème : l'IA invente un livre entier, avec son secret et ses fins. À chaque page, c'est toi qui décides de la suite.")),
    h('div.pied', null, btn('Nouveau livre', () => aller('nouveau-livre'), 'large', 'plus'), iconBtn('telecharger', 'Importer un livre', importerLivre, 'carre'))];
}

async function exporterTexte(l) {
  const p = Object.fromEntries((await db.pagesDe(l.id)).map(x => [x.id, x]));
  appel('save', nomFichier(l.titre) + '.txt', 'text/plain', enBase64(jeu.enTexte(l, l.chemin.map(i => p[i]).filter(Boolean))));
}
async function exporterLivre(l) {
  appel('save', nomFichier(l.titre) + '.livre.json', 'application/json', enBase64(JSON.stringify({ app: 'storytime-livre', v: 1, livre: l, pages: await db.pagesDe(l.id) })));
}
async function importerLivre() {
  const f = await choisirFichier('application/json,.json');
  if (!f) return;
  try {
    const o = JSON.parse(await f.text());
    if (o.app !== 'storytime-livre' || !o.livre || !o.livre.titre || !Array.isArray(o.pages)) throw new Error();
    const ids = Object.fromEntries(o.pages.map(p => [p.id, uid()])), id = uid();
    for (const p of o.pages) await db.poser('pages', { ...p, id: ids[p.id], livre: id, parent: p.parent ? ids[p.parent] : null });
    const l = o.livre;
    await db.poser('livres', { ...l, id, chemin: (l.chemin || []).map(x => ids[x]).filter(Boolean), attente: l.attente ? { ...l.attente, parent: l.attente.parent ? ids[l.attente.parent] : null } : null, fins: (l.fins || []).map(x => ({ ...x, page: ids[x.page] })), majLe: Date.now() });
    toast(`« ${l.titre} » est sur l'étagère.`);
    rafraichir();
  } catch { toast("Ce fichier n'est pas un livre Story Time."); }
}
const recommencer = async l => {
  l.chemin = l.chemin.slice(0, 1);
  l.attente = l.chemin.length ? null : l.plan ? { parent: null } : null;
  l.statut = l.plan ? 'encours' : 'creation';
  l.essais = (l.essais || 1) + 1;
  l.majLe = Date.now();
  await db.poser('livres', l);
};
const demanderRecommencer = l => ['encours'].includes(l.statut) && l.chemin.length > 1
  ? confirmer('Recommencer ce livre ?', `Tu repars de la page 1. Ta partie en cours, page ${l.chemin.length}, sera abandonnée.`, 'Recommencer') : Promise.resolve(true);
const supprimerLivre = async l => {
  if (!await confirmer(`Supprimer « ${l.titre} » ?`, 'Le livre et toutes ses pages seront effacés du téléphone.', 'Supprimer')) return false;
  await db.oterLivre(l.id);
  return true;
};
const exports_ = l => menu('Exporter', [
  ['copier', "Ton histoire, en texte à lire", () => exporterTexte(l)],
  ['livre', 'Le livre entier, à rejouer ou à partager', () => exporterLivre(l)],
]);
function menuLivre(l) {
  menu(l.titre, [
    ['livre', 'Ouvrir', () => aller('livre', { id: l.id })],
    l.chemin.length > 0 && ['refaire', 'Recommencer depuis le début', async () => { if (await demanderRecommencer(l)) { await recommencer(l); aller('livre', { id: l.id }); } }],
    l.chemin.length > 0 && ['telecharger', 'Exporter', () => exports_(l)],
    ['poubelle', 'Supprimer', async () => { if (await supprimerLivre(l)) rafraichir(); }, 'danger'],
  ]);
}

// ------------------------------------------------------------ nouveau livre
declarer('nouveau-livre', async () => {
  const profil = R.profil ? await db.lire('profils', R.profil) : null;
  const o = structuredClone(R.aventure);
  if (!profil) o.heros = 'invente';
  const genres = new Set();
  let idee = '', monTheme = '', ctrl = null, vus = (await db.tout('livres')).map(l => l.titre);
  const pc = bandeauPc({ discret: true });
  const corps = h('div.page-corps');

  const formulaire = () => {
    const tuiles = h('div.tuiles');
    const libre = h('div.champ', null, h('label', { for: 'c-theme' }, 'Ton thème'), h('input', { id: 'c-theme', type: 'text', maxlength: '120', autocomplete: 'off', value: monTheme, placeholder: 'Conquête spatiale soviétique, cuisine de palace, Vikings', oninput: e => { monTheme = e.target.value; } }));
    const rendre = () => { libre.hidden = !genres.has('perso'); tuiles.replaceChildren(...[...jeu.THEMES, ['perso', 'Écrire mon thème', 'crayon']].map(([k, nom, ic]) => h('button', { type: 'button', class: k === 'perso' ? 'large' : '', 'aria-pressed': String(genres.has(k)), onclick: () => {
      if (genres.has(k)) genres.delete(k); else { if (genres.size >= 2) genres.delete([...genres][0]); genres.add(k); }
      rendre();
      if (k === 'perso' && genres.has(k)) libre.querySelector('input').focus();
    } }, icon(ic), h('span', null, nom)))); };
    rendre();
    const garderChoix = () => garder({ aventure: { taille: o.taille, danger: o.danger, heros: o.heros, regles: o.regles } });
    corps.replaceChildren(
      h('section', null, h('h2', null, 'Thème'), h('p.aide', null, 'Un ou deux au choix, ou écris le tien. Laisse vide pour une surprise.'), tuiles, libre,
        h('div.champ', null, h('label', { for: 'c-idee' }, 'Une idée précise ? (facultatif)'), autosize(h('textarea', { id: 'c-idee', rows: 2, value: idee, placeholder: 'Un huis clos dans un sous-marin, années 60', oninput: e => { idee = e.target.value; } })))),
      h('section', null, h('h2', null, 'Livre'),
        champChoix('Longueur', Object.entries(jeu.TAILLES).map(([k, v]) => [k, v.nom]), o.taille, v => { o.taille = v; aideTaille(); }),
        noteTaille,
        champChoix('Danger', Object.entries(jeu.DANGERS).map(([k, v]) => [k, v.nom]), o.danger, v => { o.danger = v; }, 'La mort est définitive : le livre se termine et se recommence à la page 1.'),
        champChoix('Héros', [['profil', profil ? profil.prenom || profil.nom : 'Mon profil'], ['invente', "Inventé par l'IA"]], o.heros, v => {
          if (v === 'profil' && !profil) { toast("Crée d'abord ton profil, depuis l'accueil."); o.heros = 'invente'; formulaire(); return; }
          o.heros = v;
        })),
      h('section', null, h('h2', null, 'Règles'), h('p.aide', null, 'Coche ce que tu veux. Sans rien, tu joues seulement avec tes choix.'),
        jeu.REGLES.map(([k, t, a]) => bascule(t, o.regles[k], v => { o.regles[k] = v; }, a))),
      h('div.pied', null, btn('Imaginer trois livres', () => {
        if (genres.has('perso') && !monTheme.trim()) { toast('Écris ton thème, ou touche une autre tuile.'); libre.querySelector('input').focus(); libre.scrollIntoView({ block: 'center' }); return; }
        garderChoix(); proposer();
      }, 'large', 'etincelle')));
    aideTaille();
  };
  const noteTaille = h('p.aide');
  const aideTaille = () => { const t = jeu.TAILLES[o.taille]; noteTaille.textContent = `${t.etapes} chapitres, ${t.detail}.`; };
  const theme = () => {
    const g = genres.size ? [...genres] : [jeu.THEMES[jeu.alea(jeu.THEMES.length)][0]];
    o.genre = g.find(k => k !== 'perso') || 'perso';
    return [g.map(k => k === 'perso' ? monTheme.trim() : jeu.THEMES.find(t => t[0] === k)[1]).join(' et '), idee.trim() && `idée du lecteur, à respecter : ${idee.trim()}`].filter(Boolean).join('. ');
  };

  async function proposer() {
    if (ctrl) return;
    const mien = ctrl = new AbortController();
    o.theme = theme();
    o.profil = profil;
    const info = h('p.aide', null, 'Un instant');
    corps.replaceChildren(h('div.attente-livre', null, h('img', { src: 'img/logo.png', alt: '' }), h('h2', null, "L'IA imagine trois livres"), info, btn('Annuler', () => { mien.abort(); }, 'calme petit')));
    try {
      await preparer(mien.signal, t => { info.textContent = t; });
      info.textContent = "Elle écrit le dos de chaque livre";
      const r = await demander({ messages: jeu.promptIdees(o, vus), schema: jeu.SCHEMA_IDEES, max: 1100, signal: mien.signal, temperature: 1, verifier: jeu.verifierIdees, onEtat: t => { info.textContent = t; },
        onTexte: t => { const n = (t.match(/"titre"/g) || []).length; if (n) info.textContent = `Livre ${Math.min(3, n)} sur 3`; } });
      ctrl = null;
      vus.push(...r.livres.map(l => l.titre));
      resultats(r.livres);
    } catch (e) {
      ctrl = null;
      if (e.name === 'AbortError') { if (corps.isConnected) formulaire(); return; }
      corps.replaceChildren(h('div.attente-livre', null, h('h2', null, "Les livres ne sont pas arrivés"), h('p', null, e.message), h('div.rang', null, btn('Modifier', formulaire, 'calme'), btn('Réessayer', proposer, '', 'refaire'))));
    }
  }
  function resultats(l) {
    corps.replaceChildren(h('p.aide', null, 'Lequel veux-tu ouvrir ?'),
      ...l.map((x, i) => h('article.dos', { class: 'cuir-' + CUIRS[i % CUIRS.length] }, h('h2', null, x.titre), h('p', null, x.accroche), btn('Ouvrir ce livre', async e => {
        e.currentTarget.disabled = true;
        const v = await db.poser('livres', {
          titre: x.titre.trim(), accroche: x.accroche.trim(), theme: o.theme, genre: o.genre, taille: o.taille, danger: o.danger, regles: { ...o.regles },
          heros: o.heros === 'profil' ? (({ photo, id, ...p }) => ({ type: 'profil', ...p }))(profil) : { type: 'invente' },
          plan: null, chemin: [], attente: null, statut: 'creation', fins: [], essais: 1, cuir: CUIRS[i % CUIRS.length], creeLe: Date.now(), majLe: Date.now(),
        });
        aller('livre', { id: v.id }, { remplacer: true });
      }, '', 'livre'))),
      h('div.pied', null, btn('Modifier', formulaire, 'calme'), btn('Trois autres', proposer, 'large', 'refaire')));
    corps.closest('main').scrollTop = 0;
  }
  const el = h('main.page', null, h('header.tete', null, iconBtn('retour', 'Retour', retour), h('h1', null, 'Nouveau livre')), pc.el, corps);
  formulaire();
  return { el, apres: actualiser, fin: () => { ctrl && ctrl.abort(); pc.fin(); } };
});

// ------------------------------------------------------------ lecture
declarer('livre', async ({ id }) => {
  const L = await db.lire('livres', id);
  const pages = new Map((await db.pagesDe(id)).map(p => [p.id, p]));
  L.chemin = L.chemin.filter(x => pages.has(x));
  const chemin = () => L.chemin.map(x => pages.get(x));
  let vue = Math.max(0, L.chemin.length - 1); // page affichée
  let ctrl = null, erreur = '', vivant = true, info = '', enCours = null, lit = false;
  const signal = () => { ctrl = new AbortController(); return ctrl.signal; };
  const garderLivre = () => { L.majLe = Date.now(); return db.poser('livres', L); };

  const sous = h('span.sous');
  const direSous = () => { sous.textContent = L.plan ? (vue < L.chemin.length && chemin()[vue] ? `Chapitre ${chemin()[vue].chapitre + 1}, page ${vue + 1}` : `Page ${L.chemin.length + 1}`) : 'Écriture du livre'; };
  const pc = bandeauPc({ discret: true });
  const feuille = h('div.defile.feuillet');
  const pied = h('div.reglette');
  const el = h('main.chat.lecture', null,
    h('header.tete.chat-tete', null, iconBtn('retour', 'Retour', retour), h('button.qui', { type: 'button', onclick: () => fiche() }, h('span', null, h('b', null, L.titre), sous)), iconBtn('points', 'Options du livre', () => options())),
    pc.el, feuille, pied);

  // ---------------------------------------------------------- rendu
  const note = h('p.aide.etat-page');
  const dire = t => { info = t; note.textContent = t; };
  function rendre({ haut } = {}) {
    if (!vivant) return;
    direSous();
    if (!L.plan) { rendrePlan(); return; }
    const c = chemin(), p = c[vue], ecrit = enCours && vue === c.length;
    const corps = [];
    if (ecrit) corps.push(...entete(enCours.s, c.length), h('div.prose', { html: enCours.texte ? jeu.prose(enCours.texte) : '' }), !enCours.texte && attente());
    else if (p) {
      corps.push(...entete(p, vue), h('div.prose', { html: jeu.prose(p.texte) }), evenements(p));
      if (p.fin) corps.push(finDuLivre(p));
      else if (p.choix) corps.push(choixDe(p, vue < c.length - 1 ? c[vue + 1].parChoix : null));
      else if (vue === c.length - 1 && !erreur) corps.push(attente());
    }
    if (erreur && vue >= c.length - 1) corps.push(h('div.erreur', null, h('p', null, erreur), btn('Réessayer', () => continuer(), 'petit', 'refaire')));
    feuille.replaceChildren(h('div.fil', null, corps.filter(Boolean)));
    if (haut) feuille.scrollTop = 0;
    rendrePied();
  }
  const attente = () => h('div.attente-page', null, h('p.attente', null, h('span'), h('span'), h('span')), note);
  const entete = (p, i) => (i === 0 || p.tournant) ? [h('div.chapitre', null, h('span', null, `Chapitre ${p.chapitre + 1}`), h('h2', null, L.plan.chapitres[p.chapitre].titre))] : [];
  const evenements = p => {
    const l = [
      p.degats && ['coeurvide', p.degats > 1 ? `Vous perdez ${p.degats} cœurs` : 'Vous perdez un cœur', 'mal'], p.tournant && L.regles.vie && p.soin && ['coeur', 'Vous reprenez un cœur'],
      ...(p.gagnes || []).map(x => ['sac', 'Pris : ' + x]), ...(p.perdus || []).map(x => ['sac', 'Perdu : ' + x, 'mal']), ...(p.indices || []).map(x => ['carnet', x]),
    ].filter(Boolean);
    return l.length ? h('ul.evenements', null, l.map(([ic, t, cl]) => h('li', { class: cl || '' }, icon(ic), h('span', null, t)))) : null;
  };
  function choixDe(p, fait) {
    return h('div.choix-page', null, p.choix.map((c, i) => {
      const ferme = c.exige && !jeu.possede(p.etat, c.exige);
      return h('button', { type: 'button', disabled: fait != null || ferme || !!ctrl, class: fait === i ? 'fait' : '', onclick: () => choisir(p, i) },
        h('span.num', null, String(i + 1)), h('span', null, c.texte, ferme ? h('small', null, icon('cadenas'), 'Il te faut : ' + c.exige) : c.exige ? h('small', null, icon('sac'), c.exige) : c.seuil ? h('small', null, icon('de'), `Deux dés : ${c.seuil} ou plus`) : null));
    }));
  }
  function finDuLivre(p) {
    const n = new Set(L.fins.map(f => f.page)).size;
    return h('section.fin', { class: p.fin }, icon(p.fin === 'mort' ? 'crane' : p.fin === 'victoire' ? iconeDe(L) : 'lune'), h('h2', null, jeu.FINS[p.fin]),
      h('p.aide', null, `${L.chemin.length} pages lues. ${n > 1 ? `${n} fins découvertes.` : 'Une fin découverte.'}`),
      btn('Recommencer ce livre', () => refaire(), 'large', 'refaire'), btn('Nouveau livre', () => aller('nouveau-livre', null, { remplacer: true }), 'calme large', 'plus'),
      h('div.rang', null, btn('La vérité cachée', () => verite(), 'calme petit', 'oeil'), btn('Exporter', () => exports_(L), 'calme petit', 'telecharger')));
  }
  function rendrePied() {
    const c = chemin(), n = c.length + (enCours ? 1 : 0), e = (c[Math.min(vue, c.length - 1)] || {}).etat;
    pied.replaceChildren(...[
      iconBtn('gauche', 'Page précédente', () => { if (vue > 0) { vue--; rendre({ haut: true }); } }),
      h('span.folio', null, `${Math.min(vue + 1, n)} / ${n}`),
      iconBtn('droite', 'Page suivante', () => { if (vue < n - 1) { vue++; rendre({ haut: true }); } }),
      h('span.vide'),
      e && L.regles.vie && h('button.vies', { type: 'button', 'aria-label': `${e.vie} cœurs sur ${jeu.VIE_MAX}`, onclick: () => fiche() }, Array.from({ length: jeu.VIE_MAX }, (_, i) => icon(i < e.vie ? 'coeur' : 'coeurvide'))),
      e && L.regles.inventaire && h('button.poche', { type: 'button', 'aria-label': `Inventaire, ${e.objets.length}`, onclick: () => fiche() }, icon('sac'), String(e.objets.length)),
      e && L.regles.indices && h('button.poche', { type: 'button', 'aria-label': `Carnet, ${e.indices.length}`, onclick: () => fiche() }, icon('carnet'), String(e.indices.length)),
    ].filter(Boolean));
    pied.children[0].disabled = vue === 0;
    pied.children[2].disabled = vue >= n - 1;
  }
  const etapes = h('ul.etapes');
  function rendrePlan() {
    feuille.replaceChildren(h('div.attente-livre', null, h('img', { src: 'img/logo.png', alt: '' }), h('h2', null, L.titre), h('p', null, L.accroche),
      erreur ? h('div.erreur', null, h('p', null, erreur), btn('Réessayer', () => continuer(), 'petit', 'refaire')) : [etapes, note]));
    pied.replaceChildren();
  }

  // ---------------------------------------------------------- écriture
  async function ecrirePlan(sg) {
    const o = { titre: L.titre, accroche: L.accroche, theme: L.theme, taille: L.taille, heros: L.heros.type, profil: L.heros };
    const noms = Object.entries(jeu.CLES_PLAN);
    const montrer = t => {
      const ici = noms.map(([k]) => t.includes(`"${k}"`)).lastIndexOf(true);
      etapes.replaceChildren(...noms.map(([, n], i) => h('li', { class: i < ici ? 'fait' : i === ici ? 'ici' : '' }, icon(i < ici ? 'coche' : 'livre'), n)));
    };
    montrer('');
    dire('Le livre se prépare. Compte environ une minute.');
    L.plan = await demander({ messages: jeu.promptPlan(o), schema: jeu.schemaPlan(o), max: 3600, signal: sg, temperature: .85, verifier: p => jeu.verifierPlan(p, o), onEtat: dire, onTexte: montrer });
    L.statut = 'encours';
    L.attente = { parent: null };
    await garderLivre();
  }
  /** Reprend là où le livre en est : plan, page à écrire, ou choix à préparer. */
  async function continuer() {
    if (ctrl) return;
    const sg = signal();
    erreur = '';
    appel('keepAwake', true);
    try {
      if (!L.plan) { rendre(); await preparer(sg, dire); await ecrirePlan(sg); }
      if (L.attente) await tourner(sg);
      const d = chemin()[L.chemin.length - 1];
      if (d && !d.fin && !d.choix) { rendre(); await preparer(sg, dire); await preparerChoix(d, sg); }
    } catch (e) {
      if (e.name !== 'AbortError') erreur = e.message;
      if (e.choisir && vivant) { enCours = null; ctrl = null; aller('pc'); return; }
    }
    enCours = null;
    ctrl = null;
    appel('keepAwake', false);
    vue = Math.min(vue, Math.max(0, L.chemin.length - 1));
    rendre();
  }
  async function tourner(sg) {
    const a = L.attente, c = chemin(), dernier = c[c.length - 1] || null;
    const choix = dernier ? dernier.choix[a.choix] : null;
    // Un livre ne change pas : le même choix au même endroit mène toujours à la même page.
    const connue = [...pages.values()].find(p => p.parent === a.parent && (a.parent === null || (p.parChoix === a.choix && (p.reussi ?? null) === (a.reussi ?? null))));
    if (connue) { await poserPage(connue); return; }
    const s = dernier ? jeu.avancer(L, dernier, choix, a.reussi ?? null) : { issue: null, chapitre: 0, pas: 0, vie: L.regles.vie ? jeu.VIE_MAX : null, fin: null };
    enCours = { s, texte: '' };
    vue = c.length;
    dire('La page s\'écrit');
    rendre({ haut: true });
    await preparer(sg, dire);
    let image = 0;
    const base = jeu.messagesPage(L, c, s, choix);
    const r = await ecrire({
      messages: (debut, finir) => debut ? [...base, { role: 'assistant', content: debut }, { role: 'user', content: reprise(debut, finir) }] : base,
      max: s.fin ? 1100 : jeu.longueurPage()[1], signal: sg, temperature: creativite(), attente: 'La page se prépare',
      onTexte: t => { enCours.texte = t; if (!image) image = requestAnimationFrame(() => { image = 0; if (!enCours || !vivant) return; if (vue === c.length) { const z = feuille.querySelector('.prose'); if (z) { z.innerHTML = jeu.prose(enCours.texte); feuille.querySelector('.attente-page')?.remove(); } } }); },
      onEtat: t => dire(t === 'écrit' ? 'La page s\'écrit' : t),
    });
    cancelAnimationFrame(image);
    if (r.fin === 'coupure') throw new Error("La page n'est pas arrivée en entier.");
    const avant = dernier ? dernier.etat : jeu.etatInitial(L.regles);
    await poserPage({
      id: uid(), livre: id, parent: a.parent, parChoix: a.choix ?? null, reussi: a.reussi ?? null, texte: r.texte.replace(/\*/g, '').trim(), resume: '', choix: null, fin: s.fin, issue: s.issue,
      chapitre: s.chapitre, pas: s.pas, tournant: s.tournant, apogee: s.apogee, degats: s.degats, suite: s.suite, retour: s.retour, soin: s.vie > avant.vie, etat: { ...structuredClone(avant), vie: s.vie }, le: Date.now(),
    });
    appel('haptic', 12);
    if (R.lectureAuto && !document.hidden) lire();
  }
  async function poserPage(p) {
    pages.set(p.id, p);
    await db.poser('pages', p);
    enCours = null;
    L.chemin.push(p.id);
    L.attente = null;
    if (p.fin) { L.statut = p.fin; if (!L.fins.some(f => f.page === p.id)) L.fins.push({ type: p.fin, page: p.id }); }
    await garderLivre();
    const suivait = vue >= L.chemin.length - 1;
    if (suivait || vue === L.chemin.length - 2) { const memeVue = vue === L.chemin.length - 1; vue = L.chemin.length - 1; rendre({ haut: !memeVue }); } else rendre();
  }
  async function preparerChoix(p, sg) {
    const c = chemin(), avant = c.slice(0, -1), prec = avant[avant.length - 1];
    const s = { ...p, vie: p.etat.vie }, choix = prec ? prec.choix[p.parChoix] : null;
    const compo = jeu.composer(L, avant, s, p.etat);
    dire('Tes choix se préparent');
    const o = await demander({
      messages: jeu.messagesSuite(L, avant, s, choix, p.texte, compo, p.etat), schema: jeu.schemaSuite(L, compo, p.etat), max: 900, signal: sg, temperature: .75,
      verifier: (x, souple) => jeu.verifierSuite(x, compo, souple), onEtat: t => dire('Tes choix se préparent, ' + t),
    });
    Object.assign(p, jeu.lireSuite(o, L, compo, s, p.etat));
    await db.poser('pages', p);
    await garderLivre();
  }

  // ---------------------------------------------------------- jeu
  async function choisir(p, i) {
    if (ctrl || L.attente || p.id !== L.chemin[L.chemin.length - 1]) return;
    const c = p.choix[i];
    lit && lire();
    const a = { parent: p.id, choix: i };
    if (c.seuil) { a.des = jeu.lancerDes(); a.reussi = a.des[0] + a.des[1] >= c.seuil; }
    L.attente = a; // enregistré avant d'écrire : quitter l'app ne permet pas de relancer les dés
    await garderLivre();
    if (c.seuil) await montrerDes(c, a);
    if (vivant) continuer();
  }
  function montrerDes(c, a) {
    return new Promise(ok => {
      const face = n => h('div.face', { 'aria-hidden': 'true' }, Array.from({ length: 9 }, (_, k) => h('i', { class: ({ 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] })[n].includes(k) ? 'p' : '' })));
      const table = h('div.des'), dit = h('p.verdict', { role: 'status' }, `Il faut ${c.seuil} ou plus`);
      const suite = btn('Tourner la page', () => fermer(), 'large', 'suite');
      suite.disabled = true;
      const fermer = sheet('Lancer de dés', [h('p', null, c.texte), table, dit, suite], { onclose: ok });
      (async () => {
        for (let k = 0; k < 9; k++) { table.replaceChildren(face(1 + jeu.alea(6)), face(1 + jeu.alea(6))); await sleep(50 + k * 14); }
        table.replaceChildren(face(a.des[0]), face(a.des[1]));
        table.classList.add(a.reussi ? 'gagne' : 'rate');
        dit.textContent = `${a.des[0] + a.des[1]} pour ${c.seuil} : ${a.reussi ? 'réussi' : 'raté'}`;
        appel('haptic', a.reussi ? 20 : 45);
        suite.disabled = false;
      })();
    });
  }
  async function refaire() {
    if (!await demanderRecommencer(L)) return;
    ctrl && ctrl.abort();
    while (ctrl) await sleep(30);
    await recommencer(L);
    vue = 0; erreur = '';
    rendre({ haut: true });
    continuer();
  }
  function lire() {
    if (lit) { appel('hush'); lit = false; return; }
    const p = chemin()[vue];
    if (!p) return;
    lit = true;
    const ch = !p.fin && p.choix ? '\n' + p.choix.map((c, i) => `Choix ${i + 1}. ${c.texte}`).join('.\n') : '';
    appel('speak', pourLaVoix(p.texte + ch), R.voix || '', R.vitesse, R.ton);
  }
  const finVoix = on('speech', v => { lit = false; if (v === 'error') toast("La voix du téléphone n'est pas disponible en français."); });

  // ---------------------------------------------------------- feuilles
  function fiche() {
    if (!L.plan) return;
    const e = (chemin()[Math.min(vue, L.chemin.length - 1)] || { etat: jeu.etatInitial(L.regles) }).etat, h0 = L.plan.heros;
    const bloc = (ic, t, l, vide) => h('div.bloc', null, h('h3', null, icon(ic), t), l.length ? h('ul', null, l.map(x => h('li', null, x))) : h('p.aide', null, vide));
    sheet(L.titre, [
      h('div.bloc', null, h('h3', null, icon('livre'), 'Ton but'), h('p', null, L.plan.but)),
      h('div.bloc', null, h('h3', null, icon('profil'), 'Ton héros'), h('p', null, [L.heros.type === 'profil' ? nomComplet(L.heros) : h0.nom, h0.role].filter(Boolean).join('. '))),
      L.regles.vie && h('div.bloc', null, h('h3', null, icon('coeur'), 'Vie'), h('p', null, `${e.vie} cœur${e.vie > 1 ? 's' : ''} sur ${jeu.VIE_MAX}`)),
      L.regles.inventaire && bloc('sac', 'Inventaire', e.objets, 'Tu ne portes rien.'),
      L.regles.indices && bloc('carnet', "Carnet d'indices", e.indices, 'Aucun indice pour le moment.'),
    ].filter(Boolean));
  }
  async function verite() {
    if (!await confirmer('Lire la vérité cachée ?', "Elle révèle tout le secret du livre. Si tu veux le recommencer pour trouver une autre fin, garde-la pour plus tard.", 'Révéler')) return;
    const p = L.plan;
    sheet('La vérité cachée', [h('p', null, p.verite), h('div.bloc', null, h('h3', null, "L'adversaire"), h('p', null, `${p.adversaire?.nom}. ${p.adversaire?.veut}`)), h('div.bloc', null, h('h3', null, 'La meilleure fin'), h('p', null, p.victoire)),
      h('div.bloc', null, h('h3', null, 'Ce qui te mettait sur la voie'), h('ul', null, p.indices.map(x => h('li', null, x))))]);
  }
  function options() {
    const d = chemin()[L.chemin.length - 1], enfants = d && [...pages.values()].some(p => p.parent === d.id);
    menu(L.titre, [
      ['coche', 'Enregistrer et quitter', async () => { await garderLivre(); toast(L.chemin.length ? `Livre enregistré à la page ${L.chemin.length}.` : 'Livre enregistré.'); retour(); }],
      L.chemin.length && [lit ? 'stop' : 'voix', lit ? 'Arrêter la lecture' : 'Lire la page à voix haute', () => lire()],
      d && !enfants && !ctrl && !L.attente && ['etincelle', 'Réécrire la dernière page', () => reecrire(d)],
      L.chemin.length && ['refaire', 'Recommencer depuis le début', () => refaire()],
      L.chemin.length && ['telecharger', 'Exporter', () => exports_(L)],
      ['plus', 'Nouveau livre', () => aller('nouveau-livre', null, { remplacer: true })],
      ['poubelle', 'Supprimer ce livre', async () => { if (await supprimerLivre(L)) { vivant = false; ctrl && ctrl.abort(); retour(); } }, 'danger'],
    ]);
  }
  /** Même conséquence, mêmes dés, autres mots : pour une page mal écrite, pas pour échapper à son sort. */
  async function reecrire(d) {
    if (!await confirmer('Réécrire cette page ?', "Le texte et les choix changent, mais pas ce qui t'arrive.", 'Réécrire', '')) return;
    L.chemin.pop();
    L.fins = L.fins.filter(f => f.page !== d.id);
    if (L.statut !== 'encours') L.statut = 'encours';
    L.attente = { parent: d.parent, choix: d.parChoix, reussi: d.reussi };
    pages.delete(d.id);
    await db.oter('pages', d.id);
    await garderLivre();
    continuer();
  }

  return {
    el, apres: () => { rendre({ haut: true }); const d = chemin()[L.chemin.length - 1]; if (!L.plan || L.attente || (d && !d.fin && !d.choix)) continuer(); else actualiser(); },
    fin: () => { vivant = false; ctrl && ctrl.abort(); pc.fin(); finVoix(); appel('hush'); appel('keepAwake', false); },
  };
});
