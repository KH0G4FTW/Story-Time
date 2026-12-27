import * as db from './db.js';
import { h, btn, iconBtn, toast, confirmer, nomComplet, autosize, portrait } from './util.js';
import { aller, retour, declarer } from './nav.js';
import { champ, champPhoto, SEXES, bascule } from './champs.js';
import { nouvelleHistoire, CUIRS, bandeauPc } from './accueil.js';
import { discuter, etat, lancer } from './pc.js';
import { promptFiche, lireFiche, ficheEnCours } from './recit.js';
import { R, garder } from './etat.js';

declarer('fiche', async ({ id, depart }) => {
  const c = id ? await db.lire('persos', id) : { cuir: CUIRS[Math.floor(Math.random() * CUIRS.length)], ...depart };
  const avant = JSON.stringify(c);
  const F = {
    prenom: champ(c, 'prenom', 'Prénom'), nom: champ(c, 'nom', 'Nom'),
    age: champ(c, 'age', 'Âge', { aide: 'Par exemple 34 ans' }), sexe: champ(c, 'sexe', 'Sexe', { liste: SEXES }),
    comportement: champ(c, 'comportement', 'Comportement', { lignes: 3, aide: 'Comment il ou elle parle, réagit, se tient. Une contradiction rend le personnage vivant.' }),
    interets: champ(c, 'interets', "Centres d'intérêt", { lignes: 2 }), obsessions: champ(c, 'obsessions', 'Obsessions', { lignes: 2, aide: "Ce qui l'empêche de dormir" }),
    naimepas: champ(c, 'naimepas', "N'aime pas", { lignes: 2 }),
    details: champ(c, 'details', 'Détails supplémentaires', { lignes: 4, aide: 'Apparence, passé, secrets, lien avec toi, univers' }),
    scene: champ(c, 'scene', 'Situation de départ', { lignes: 2, aide: 'Où vous êtes, ce qui se passe quand ça commence' }),
    premier: champ(c, 'premier', 'Première réplique', { lignes: 3, aide: "Laisse vide pour que le personnage l'invente" }),
  };
  const photo = champPhoto(c);
  const pc = bandeauPc({ discret: true });

  // --- écriture assistée
  let idee = '', ctrl = null;
  const zone = autosize(h('textarea', { rows: 2, placeholder: 'Une gardienne de phare bourrue qui cherche une épave', 'aria-label': 'Ton idée', oninput: e => { idee = e.target.value; } }));
  const info = h('p.aide', { hidden: true });
  const ecrire = btn('Écrire la fiche', async () => {
    if (ctrl) { ctrl.abort(); return; }
    ctrl = new AbortController();
    const dit = t => { info.hidden = false; info.textContent = t; };
    ecrire.lastChild.textContent = 'Arrêter';
    // Seuls les champs vides au départ sont remplis, au fur et à mesure de l'écriture.
    const vides = new Set(Object.keys(F).filter(k => !(c[k] || '').trim()));
    const nb = vides.size;
    const remplir = f => { for (const [k, v] of Object.entries(f)) if (vides.has(k) && v) { vides.delete(k); c[k] = v; F[k].maj(); if (k === 'scene' || k === 'premier') plus.open = true; } };
    try {
      if (etat.phase !== 'pret') await lancer(dit);
      dit('Le modèle imagine ton personnage');
      const { texte } = await discuter({ messages: promptFiche(idee.trim(), c), max: 1200, temperature: Math.max(.9, R.creativite), signal: ctrl.signal, onTexte: t => { remplir(ficheEnCours(t)); dit(`Écriture de la fiche : ${nb - vides.size} champs sur ${nb}`); } });
      if (vides.size) { try { remplir(lireFiche(texte)); } catch (e) { if (vides.size === nb) throw e; } }
      dit(nb === 0 ? 'Tous les champs étaient déjà remplis.' : 'Fiche complétée. Relis et change ce que tu veux.');
    } catch (e) { if (e.name === 'AbortError') info.hidden = true; else dit(e.message); }
    ctrl = null;
    ecrire.lastChild.textContent = 'Écrire la fiche';
  }, 'petit', 'etincelle');

  const plus = h('details.plus', { open: !!(c.scene || c.premier) }, h('summary', null, "Début de l'histoire"), F.scene, F.premier);
  const cuirs = h('div.cuirs', { role: 'radiogroup', 'aria-label': 'Couleur du livre' });
  const rendreCuirs = () => cuirs.replaceChildren(...CUIRS.map(k => h('button', { type: 'button', role: 'radio', 'aria-label': 'Cuir ' + k, 'aria-checked': String(c.cuir === k), class: 'cuir-' + k, onclick: () => { c.cuir = k; rendreCuirs(); } })));
  rendreCuirs();

  let garde = false;
  const enregistrer = async () => {
    if (!(c.prenom || '').trim() && !(c.nom || '').trim()) { toast('Donne au moins un prénom.'); F.prenom.querySelector('input').focus(); return null; }
    if (!c.creeLe) c.creeLe = Date.now();
    await db.poser('persos', c);
    garde = true;
    return c;
  };
  const el = h('main.page', null,
    h('header.tete', null, iconBtn('retour', 'Retour', retour), h('h1', null, id ? nomComplet(c) : 'Nouveau personnage')),
    pc.el,
    !id && h('section.idee', null, h('h2', null, 'Pars d\'une idée'), h('p.aide', null, 'Écris une phrase, ton modèle remplit les champs vides. Tu peux aussi tout remplir toi-même.'), zone, h('div.rang', null, ecrire), info),
    photo, h('div.deux', null, F.prenom, F.nom), h('div.deux', null, F.age, F.sexe),
    F.comportement, F.interets, F.obsessions, F.naimepas, F.details, plus,
    h('div.champ', null, h('div.etiquette', null, 'Couleur du livre'), cuirs),
    h('div.pied', null, id
      ? btn('Enregistrer', async () => { if (await enregistrer()) { toast('Fiche enregistrée.'); retour(); } }, 'large', 'coche')
      : btn("Lancer l'histoire", async () => { if (await enregistrer()) aller('chat', { id: (await nouvelleHistoire(c)).id, ouvrir: true }, { remplacer: true }); }, 'large', 'livre')));
  return {
    el, fin: () => { pc.fin(); ctrl && ctrl.abort(); },
    avantRetour: async () => garde || JSON.stringify(c) === avant || await confirmer('Quitter sans enregistrer ?', 'Tes changements sur cette fiche seront perdus.', 'Quitter'),
  };
});

// ------------------------------------------------------------ profils du joueur

declarer('profils', async () => {
  const l = await db.tout('profils');
  const el = h('main.page', null,
    h('header.tete', null, iconBtn('retour', 'Retour', retour), h('h1', null, l.length > 1 ? 'Tes profils' : 'Ton profil')),
    h('p.aide', null, "Ton profil est transmis au modèle : les personnages savent à qui ils ont affaire. Tu peux en avoir plusieurs et en choisir un différent pour chaque histoire."),
    h('div.menu.profils', null, l.map(p => h('button', { type: 'button', onclick: () => aller('profil', { id: p.id }) },
      h('div.vignette', null, portrait(p)), h('span', null, h('b', null, nomComplet(p)), h('small', null, p.id === R.profil ? 'Utilisé par défaut' : [p.age, p.sexe].filter(Boolean).join(', ')))))),
    h('div.pied', null, btn(l.length ? 'Nouveau profil' : 'Créer mon profil', () => aller('profil'), 'large', 'plus')));
  return { el };
});

declarer('profil', async ({ id }) => {
  const p = id ? await db.lire('profils', id) : {};
  const avant = JSON.stringify(p);
  let defaut = !R.profil || R.profil === id, garde = false;
  const prenom = champ(p, 'prenom', 'Prénom');
  const el = h('main.page', null,
    h('header.tete', null, iconBtn('retour', 'Retour', retour), h('h1', null, id ? nomComplet(p) : 'Nouveau profil'),
      id && iconBtn('poubelle', 'Supprimer ce profil', async () => {
        if (!await confirmer('Supprimer ce profil ?', 'Tes histoires sont conservées. Elles utiliseront ton profil par défaut.', 'Supprimer')) return;
        await db.oter('profils', id);
        if (R.profil === id) await garder({ profil: (await db.tout('profils'))[0]?.id || '' });
        garde = true; retour();
      })),
    champPhoto(p), h('div.deux', null, prenom, champ(p, 'nom', 'Nom')),
    h('div.deux', null, champ(p, 'age', 'Âge'), champ(p, 'sexe', 'Sexe', { liste: SEXES })),
    champ(p, 'apparence', 'Apparence', { lignes: 2, aide: 'Ce que les autres voient en premier' }),
    champ(p, 'caractere', 'Caractère', { lignes: 2 }), champ(p, 'interets', "Centres d'intérêt", { lignes: 2 }),
    champ(p, 'details', 'Détails supplémentaires', { lignes: 3, aide: 'Métier, passé, ce que les personnages peuvent savoir de toi' }),
    bascule('Profil par défaut', defaut, v => { defaut = v; }, 'Utilisé dans toutes les histoires sans profil choisi'),
    h('div.pied', null, btn('Enregistrer', async () => {
      if (!(p.prenom || '').trim() && !(p.nom || '').trim()) { toast('Donne au moins un prénom.'); prenom.querySelector('input').focus(); return; }
      await db.poser('profils', p);
      if (defaut) await garder({ profil: p.id }); else if (R.profil === p.id) await garder({ profil: '' });
      garde = true; toast('Profil enregistré.'); retour();
    }, 'large', 'coche')));
  return { el, avantRetour: async () => garde || JSON.stringify(p) === avant || await confirmer('Quitter sans enregistrer ?', 'Tes changements sur ce profil seront perdus.', 'Quitter') };
});
