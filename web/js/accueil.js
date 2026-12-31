import * as db from './db.js';
import { h, icon, iconBtn, btn, menu, confirmer, toast, quand, nomComplet, portrait, sheet, choisirFichier, lirePhoto } from './util.js';
import { aller, declarer, rafraichir } from './nav.js';
import { R, garder } from './etat.js';
import { rayonAventures } from './livres.js';
import { suivre, etat, lancer, actualiser } from './pc.js';
import { importer, exporterPng } from './cartes.js';
import { appel } from './natif.js';

export const CUIRS = ['rouge', 'nuit', 'sapin', 'prune', 'tabac'];

export const MOTS = {
  inconnu: 'Recherche du PC', injoignable: 'PC injoignable', 'a-jumeler': 'Relie ton PC pour commencer', arrete: 'LM Studio est arrêté',
  'sans-modele': 'Aucun modèle chargé', 'a-regler': 'Modèle mal réglé, il sera lent', occupe: '', pret: '',
};
export const direEtat = e => e.vieux && e.phase !== 'occupe' ? 'Compagnon à mettre à jour : redémarre ton PC' : e.phase === 'pret' ? (e.charge.name || e.charge.key) : e.phase === 'occupe' ? e.tache.text : MOTS[e.phase];

/** Bandeau d'état du PC, avec le bouton pour lancer LM Studio. */
export function bandeauPc({ discret } = {}) {
  const el = h('div.pc-etat');
  let texte = '', erreur = '';
  const agir = async e => {
    e.stopPropagation();
    erreur = '';
    texte = 'Un instant';
    rendre();
    try { await lancer((t, j) => { texte = t + (j && j.total ? ` (${Math.round(j.done / j.total * 100)} %)` : ''); rendre(); }); } catch (x) {
      erreur = x.message;
      if (x.choisir) { texte = ''; aller('pc'); return; }
    }
    texte = '';
    rendre();
  };
  const rendre = () => {
    const p = etat.phase;
    if (discret && p === 'pret' && !texte && !erreur) { el.hidden = true; return; }
    el.hidden = false;
    el.className = 'pc-etat ' + (texte ? 'occupe' : p);
    const lancable = !texte && ['arrete', 'sans-modele', 'a-regler', 'injoignable'].includes(p) && R.pc.mode === 'compagnon' && R.pc.jeton;
    el.replaceChildren(
      h('button.pc-dire', { type: 'button', onclick: () => aller('pc') }, h('span.voyant'), h('span', null, erreur || texte || direEtat(etat))),
      ...(lancable ? [btn(p === 'injoignable' ? 'Réveiller' : p === 'a-regler' ? 'Accélérer' : 'Lancer', agir, 'petit')] : p === 'a-jumeler' && !texte ? [btn('Relier', () => aller('pc'), 'petit')] : []));
  };
  rendre();
  const fin = suivre(rendre);
  return { el, fin, agir };
}

export async function nouvelleHistoire(c, extra = {}) {
  const s = await db.poser('histoires', { perso: c.id, titre: '', profil: '', scene: c.scene || '', consigne: '', faits: '', memoire: { texte: '', jusqua: -1 }, creeLe: Date.now(), majLe: Date.now(), apercu: '', ...extra });
  if (c.premier) await db.poser('messages', { histoire: s.id, rang: 0, role: 'perso', variantes: [c.premier], v: 0, le: Date.now() });
  return s;
}
export async function ouvrirPerso(c) {
  const l = (await db.histoiresDe(c.id)).sort((a, b) => b.majLe - a.majLe);
  aller('chat', { id: (l[0] || await nouvelleHistoire(c)).id });
}
export function listeHistoires(c, l) {
  sheet('Histoires avec ' + (c.prenom || c.nom), close => [
    h('div.menu', null, l.map(s => h('button', { type: 'button', onclick: () => { close(); aller('chat', { id: s.id }); } }, icon('livre'),
      h('span', null, h('b', null, s.titre || 'Histoire du ' + new Date(s.creeLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })), h('small', null, s.apercu || 'Page blanche'))))),
    btn('Nouvelle histoire', async () => { close(); aller('chat', { id: (await nouvelleHistoire(c)).id }); }, 'large', 'plus')]);
}
export async function exporterCarte(c) {
  appel('save', nomComplet(c).replace(/[^\p{L}\d ._-]/gu, '') + '.png', 'image/png', await exporterPng(c));
}
export async function menuPerso(c) {
  const l = (await db.histoiresDe(c.id)).sort((a, b) => b.majLe - a.majLe);
  menu(nomComplet(c), [
    ['crayon', 'Modifier la fiche', () => aller('fiche', { id: c.id })],
    ['plus', 'Nouvelle histoire', async () => aller('chat', { id: (await nouvelleHistoire(c)).id })],
    l.length > 1 && ['livre', `Ses histoires (${l.length})`, () => listeHistoires(c, l)],
    ['telecharger', 'Exporter la carte', () => exporterCarte(c)],
    ['poubelle', 'Supprimer', async () => {
      if (await confirmer(`Supprimer ${nomComplet(c)} ?`, l.length ? `Sa fiche et ${l.length > 1 ? `ses ${l.length} histoires` : 'son histoire'} seront effacées du téléphone.` : 'Sa fiche sera effacée du téléphone.', 'Supprimer')) {
        await db.oterPerso(c.id);
        rafraichir();
      }
    }, 'danger'],
  ]);
}
export async function importerCarte() {
  const f = await choisirFichier('.png,.json,image/png,application/json');
  if (!f) return;
  try {
    const { fiche, image } = await importer(f);
    if (image) fiche.photo = await lirePhoto(image);
    aller('fiche', { depart: fiche });
  } catch (e) { toast(e.message); }
}

declarer('accueil', async () => {
  const [persos, histoires, profil] = await Promise.all([db.tout('persos'), db.tout('histoires'), R.profil ? db.lire('profils', R.profil) : null]);
  const vu = {};
  for (const s of histoires) if (!vu[s.perso] || vu[s.perso].majLe < s.majLe) vu[s.perso] = s;
  const date = c => vu[c.id] ? vu[c.id].majLe : c.creeLe;
  persos.sort((a, b) => date(b) - date(a));
  const pc = bandeauPc();
  const livre = c => h('div.case', null,
    h('button.livre', { type: 'button', class: 'cuir-' + (c.cuir || 'rouge'), onclick: () => ouvrirPerso(c), 'aria-label': 'Ouvrir ' + nomComplet(c) },
      h('div.fenetre', null, portrait(c)), h('div.titre', null, c.prenom || c.nom)),
    h('div.sous-livre', null, h('span', null, quand(date(c))), iconBtn('points', 'Options de ' + nomComplet(c), () => menuPerso(c))));

  const onglet = R.onglet === 'aventures' ? 'aventures' : 'persos';
  const onglets = h('div.onglets', { role: 'tablist' }, [['persos', 'Personnages', 'profil'], ['aventures', 'Aventures', 'livre']].map(([k, t, ic]) =>
    h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === onglet), onclick: async () => { if (k === onglet) return; await garder({ onglet: k }); rafraichir(); } }, icon(ic), h('span', null, t))));
  const corps = onglet === 'aventures' ? await rayonAventures() : [
    persos.length
      ? h('div.etagere', null, persos.map(livre), persos.length % 2 && h('div.case', { 'aria-hidden': 'true' }, h('div.creux'), h('div.sous-livre')))
      : h('div.vide-accueil', null, h('img', { src: 'img/logo.png', alt: '' }), h('p', null, 'Ta bibliothèque est vide.'), h('p.aide', null, 'Crée un personnage : sa fiche devient un livre, et le livre s\'ouvre sur votre première scène.')),
    h('div.pied', null, btn('Nouveau personnage', () => aller('fiche'), 'large', 'plus'), iconBtn('telecharger', 'Importer une carte SillyTavern', importerCarte, 'carre'))];
  const el = h('main.accueil', null,
    h('header.tete', null, h('img.logo', { src: 'img/logo.png', alt: '' }), h('h1', null, 'Story Time'),
      h('button.moi', { type: 'button', 'aria-label': 'Ton profil', onclick: () => aller('profils') }, profil ? portrait(profil) : icon('profil')),
      iconBtn('reglages', 'Réglages', () => aller('reglages'))),
    pc.el, onglets, corps);
  return { el, fin: pc.fin, apres: actualiser };
});
