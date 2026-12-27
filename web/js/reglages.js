import * as db from './db.js';
import { h, iconBtn, btn, toast, confirmer, choisirFichier, nomComplet } from './util.js';
import { aller, retour, declarer } from './nav.js';
import { choix, curseur, bascule } from './champs.js';
import { R, garder } from './etat.js';
import { appel, infos, on } from './natif.js';
import { etat, actualiser, envoyerSauvegarde, recupererSauvegarde } from './pc.js';
import { LONGUEURS } from './recit.js';
import { enBase64 } from './cartes.js';

export const appliquerTaille = () => document.documentElement.style.setProperty('--lecture', R.taille + 'px');

export async function sauverSurPc() {
  await envoyerSauvegarde(await db.exporter());
  await db.setKv('derniere-sauvegarde', Date.now());
}

declarer('reglages', async () => {
  const profil = R.profil ? await db.lire('profils', R.profil) : null;
  const le = await db.kv('derniere-sauvegarde', 0);
  const etatSauv = h('p.aide', null, le ? 'Dernière sauvegarde sur le PC : ' + new Date(le).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Aucune sauvegarde sur le PC pour le moment.');
  const voix = h('select', { id: 'voix', 'aria-label': 'Voix', onchange: e => garder({ voix: e.target.value }) }, h('option', { value: '' }, 'Voix par défaut du téléphone'));
  const finVoix = on('voices', l => { l.forEach((v, i) => voix.append(h('option', { value: v, selected: v === R.voix }, `Voix ${i + 1} (${v})`))); });
  const vers = h('p.aide');
  const zoneMaj = h('div');
  const rendreMaj = () => {
    const i = infos();
    vers.textContent = `Interface version ${i.web ?? '?'}, moteur version ${i.apk ?? '?'}.` + (i.updateError ? ' Dernière vérification impossible, sans doute pas de réseau.' : '');
    zoneMaj.replaceChildren(i.pendingWeb ? btn("Recharger avec la nouvelle version", () => appel('reload'), 'large', 'refaire') : i.pendingApk ? btn('Installer le nouveau moteur', () => appel('installUpdate'), 'large', 'telecharger')
      : btn('Chercher une mise à jour', () => { toast('Vérification'); appel('checkUpdate'); }, 'calme petit'));
  };
  rendreMaj();
  const finMaj = on('update', rendreMaj);
  const restaurer = async lire => {
    if (!await confirmer('Restaurer ?', "Les personnages et histoires de la sauvegarde s'ajoutent aux tiens. Ceux qui existent déjà reprennent la version sauvegardée.", 'Restaurer', '')) return;
    try { const t = await lire(); if (!t) return; const n = await db.restaurer(t); toast(`${n} personnage${n > 1 ? 's' : ''} restauré${n > 1 ? 's' : ''}.`); } catch (e) { toast(e.message); }
  };
  const auPc = f => async () => { await actualiser(); if (['injoignable', 'a-jumeler', 'inconnu'].includes(etat.phase) || R.pc.mode === 'direct') { toast('Il faut que le PC soit allumé et relié au compagnon.'); return; } try { await f(); } catch (e) { toast(e.message); } };

  const el = h('main.page', null, h('header.tete', null, iconBtn('retour', 'Retour', retour), h('h1', null, 'Réglages')),
    h('section', null, h('h2', null, 'Toi'), h('p.aide', null, profil ? `Tu joues ${nomComplet(profil)}.` : "Crée ton profil pour que les personnages sachent qui tu es."), btn(profil ? 'Mes profils' : 'Créer mon profil', () => aller('profils'), 'calme petit', 'profil')),
    h('section', null, h('h2', null, 'Écriture'),
      choix('Longueur des réponses', Object.entries(LONGUEURS).map(([k, v]) => [k, v.nom]), R.longueur, v => garder({ longueur: v })),
      choix('Narration', [['3', 'Il ou elle'], ['1', 'Je']], R.personne, v => garder({ personne: v })),
      curseur('Créativité', .4, 1.4, .05, R.creativite, v => garder({ creativite: v })),
      h('p.aide', null, "Baisse si les réponses partent dans tous les sens, monte si elles sont trop sages."),
      curseur('Contre les répétitions', 1, 1.2, .01, R.repetition, v => garder({ repetition: v })),
      bascule('Laisser le modèle réfléchir', R.reflexion, v => garder({ reflexion: v }), 'Plus cohérent, mais plus lent à répondre')),
    h('section', null, h('h2', null, 'Lecture'),
      curseur('Taille du texte', 15, 24, 1, R.taille, v => { garder({ taille: v }); appliquerTaille(); }),
      h('div.champ', null, h('label', { for: 'voix' }, 'Voix'), voix),
      curseur('Vitesse de la voix', .6, 1.6, .1, R.vitesse, v => garder({ vitesse: v })),
      curseur('Ton de la voix', .6, 1.4, .1, R.ton, v => garder({ ton: v })),
      btn('Écouter un essai', () => appel('speak', 'Il était une fois, quelque part, une histoire qui commençait par toi.', R.voix, R.vitesse, R.ton), 'calme petit', 'voix'),
      bascule('Lire chaque réponse à voix haute', R.lectureAuto, v => garder({ lectureAuto: v }))),
    h('section', null, h('h2', null, 'LM Studio'), bascule("Le lancer à l'ouverture de l'app", R.ouvertureAuto, v => garder({ ouvertureAuto: v })), btn('Ton PC et tes modèles', () => aller('pc'), 'calme petit', 'pc')),
    h('section', null, h('h2', null, 'Sauvegarde'), etatSauv,
      bascule('Sauvegarder chaque jour sur le PC', R.sauvegardeAuto, v => garder({ sauvegardeAuto: v })),
      h('div.rang', null, btn('Sauvegarder sur le PC', auPc(async () => { await sauverSurPc(); toast('Sauvegardé sur le PC.'); etatSauv.textContent = "Dernière sauvegarde sur le PC : à l'instant"; }), 'calme petit'), btn('Restaurer du PC', auPc(() => restaurer(recupererSauvegarde)), 'calme petit'),
        btn('Exporter un fichier', async () => appel('save', 'story-time.json', 'application/json', enBase64(await db.exporter())), 'calme petit'),
        btn('Restaurer un fichier', () => restaurer(async () => { const f = await choisirFichier('application/json,.json'); return f && f.text(); }), 'calme petit'))),
    h('section', null, h('h2', null, 'Mises à jour'), vers, zoneMaj));
  return { el, apres: () => appel('voices'), fin: () => { finVoix(); finMaj(); } };
});
