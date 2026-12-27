import { h, iconBtn, btn, toast, go, confirmer } from './util.js';
import { retour, declarer } from './nav.js';
import { champ, choix, bascule } from './champs.js';
import { R, garder } from './etat.js';
import { suivre, etat, lancer, actualiser, jumeler, telecharger, liberer, modeleCible, CONSEILLES } from './pc.js';
import { direEtat } from './accueil.js';

declarer('pc', async () => {
  const corps = h('div.pc-corps');
  let texte = '', tache = null, erreur = '', occupe = false;
  const faire = async (f, fin) => {
    if (occupe) return;
    occupe = true; erreur = ''; texte = 'Un instant'; tache = null; rendre();
    try { const r = await f((t, j) => { texte = t; tache = j || null; rendre(); }); fin && fin(r); } catch (e) { erreur = e.message; }
    occupe = false; texte = ''; tache = null; rendre();
  };

  const relier = () => {
    const o = { adresse: R.pc.hote, code: '' };
    const code = champ(o, 'code', 'Code affiché sur le PC', { type: 'tel', aide: '6 chiffres' });
    code.querySelector('input').maxLength = 7;
    return h('section', null, h('h2', null, 'Relier ton PC'),
      h('ol', null, h('li', null, 'Sur le PC, télécharge et ouvre ', h('b', null, 'StoryTime-PC.exe'), ' depuis la page du projet :', h('span.adresse', null, 'github.com/KH0G4FTW/Story-Time/releases/latest')),
        h('li', null, 'Une page s\'ouvre avec un code à 6 chiffres.'), h('li', null, 'Recopie-le ici, avec ton téléphone sur le Wi-Fi de la maison.')),
      h('div.deux', null, champ(o, 'adresse', 'Adresse du PC', { aide: '192.168.1.10' }), code),
      btn('Relier', () => faire(async () => { await jumeler(o.adresse, o.code); return 1; }, () => toast('PC relié.')), 'large', 'pc'));
  };
  const modeles = () => {
    const cible = modeleCible();
    const l = etat.modeles;
    if (etat.phase === 'occupe' && !l.length) return null;
    return h('section', null, h('h2', null, 'Modèle'),
      CONSEILLES.map(c => {
        const m = l.find(x => c.motif.test(x.key + ' ' + x.name));
        return !m && ['arrete', 'sans-modele', 'a-regler', 'pret'].includes(etat.phase) && h('div.conseil', null,
          h('h3', null, c.nom), h('p', null, c.texte), h('p.aide', null, `${c.taille} à télécharger sur le PC`),
          btn('Télécharger', async () => { if (await confirmer('Télécharger ' + c.nom + ' ?', `Le PC va télécharger ${c.taille}. Tu peux fermer l'app pendant ce temps.`, 'Télécharger', '')) faire(d => telecharger(c, d), m2 => m2 && toast('Modèle installé.')); }, 'petit', 'telecharger'));
      }),
      l.length ? h('div.liste', { role: 'radiogroup', 'aria-label': 'Modèle à utiliser' }, l.map(m => h('button', { type: 'button', role: 'radio', 'aria-checked': String(cible && cible.key === m.key), onclick: async () => { await garder({ modele: m.key }); actualiser(); rendre(); } },
        h('span', null, h('b', null, m.name || m.key), h('small', null, [m.quant, m.size && go(m.size), m.loaded && `chargé, contexte ${m.context.toLocaleString('fr-FR')}`].filter(Boolean).join(', '))))))
        : etat.phase === 'arrete' && h('p.aide', null, 'Lance LM Studio pour voir tes modèles.'));
  };
  const reglages = () => h('section', null, h('h2', null, 'Connexion'),
    R.pc.jeton && choix('Mémoire du modèle', [[8192, '8 000'], [16384, '16 000'], [24576, '24 000'], [32768, '32 000']], R.contexte, v => garder({ contexte: v }), 'En jetons. Plus grand : il se souvient de plus de pages, mais prend plus de place sur la carte graphique. 16 000 convient à 24 Go.'),
    (R.pc.jeton || R.pc.mode === 'direct') && champPc('hote', 'Adresse à la maison'),
    R.pc.jeton && R.pc.mode === 'compagnon' && champPc('distant', 'Adresse hors de la maison', "Facultatif. Il faut rediriger le port TCP 3335 de ta box vers le PC."),
    R.pc.mode === 'direct' && champPc('cle', 'Clé API LM Studio', 'Seulement si tu en as mis une.'),
    bascule('Connexion directe à LM Studio', R.pc.mode === 'direct', async v => { R.pc.mode = v ? 'direct' : 'compagnon'; await garder(); await actualiser(); rendre(); }, 'Sans le compagnon : tu lances LM Studio toi-même et tu actives « Serve on Local Network ».'),
    R.pc.jeton && R.pc.mode === 'compagnon' && btn('Relier un autre PC', async () => { if (await confirmer('Relier un autre PC ?', "Ce téléphone oubliera le PC actuel.", 'Continuer', '')) { Object.assign(R.pc, { jeton: '', empreinte: '', mac: [] }); await garder(); actualiser(); } }, 'calme petit'));
  const champPc = (k, t, aide) => {
    const e = champ(R.pc, k, t);
    if (aide) e.append(h('p.aide', null, aide));
    e.querySelector('input').addEventListener('change', async () => { R.pc[k] = R.pc[k].trim(); await garder(); actualiser(); });
    return e;
  };

  let phaseVue = '';
  function rendre(force) {
    const p = etat.phase;
    // ne pas reconstruire un formulaire pendant qu'on y écrit
    if (!force && phaseVue === p && corps.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) { statut(); return; }
    phaseVue = p;
    corps.replaceChildren(...[etatEl, p === 'a-jumeler' && relier(), p !== 'a-jumeler' && modeles(), reglages()].filter(Boolean));
    statut();
  }
  const etatEl = h('section.pc-grand');
  function statut() {
    const p = etat.phase, lancable = !occupe && ['arrete', 'sans-modele', 'a-regler', 'injoignable'].includes(p) && R.pc.mode === 'compagnon';
    const t = texte || (p === 'pret' && !etat.vieux ? 'Prêt à écrire' : direEtat(etat));
    etatEl.className = 'pc-grand ' + (occupe ? 'occupe' : p);
    etatEl.replaceChildren(...[
      h('div.pc-ligne', null, h('span.voyant'), h('div', null, h('b', null, t), p === 'pret' && !texte && h('small', null, (etat.charge.name || etat.charge.key) + (etat.charge.speed ? `, ${Math.round(etat.charge.speed)} jetons par seconde` : '') + (etat.via === 'distant' ? ', à distance' : '')))),
      tache && tache.total ? h('div', null, h('div.jauge', null, h('span', { style: `width:${tache.done / tache.total * 100}%` })), h('p.aide', null, `${go(tache.done)} sur ${go(tache.total)}${tache.speed ? `, encore ${Math.max(1, Math.round((tache.total - tache.done) / tache.speed / 60))} min` : ''}`)) : null,
      (erreur || (p === 'a-jumeler' && etat.erreur)) && h('p.alerte', null, erreur || etat.erreur),
      lancable && btn(p === 'a-regler' ? 'Accélérer le modèle' : p === 'injoignable' ? 'Réveiller le PC et lancer LM Studio' : 'Lancer LM Studio', () => faire(lancer), 'large', 'etincelle'),
      p === 'pret' && !occupe && cibleDiffere() && btn('Charger ' + modeleCible().name, () => faire(lancer), 'large', 'etincelle'),
      etat.vieux && !occupe && h('p.alerte', null, 'Cette version du compagnon charge les modèles trop lentement. Redémarre le PC, ou ferme puis rouvre « Story Time PC » : la mise à jour se fait toute seule.'),
      p === 'pret' && !occupe && etat.charge.speed > 0 && etat.charge.speed < 8 && h('p.alerte', null, 'Ta carte graphique manque de place. Ferme les jeux, ComfyUI et les fenêtres gourmandes, puis refais le test. Sinon, prends Cydonia, plus léger.'),
      p === 'pret' && !occupe && etat.charge.speed > 0 && btn('Refaire le test de vitesse', () => faire(d => lancer(d, true)), 'calme petit', 'refaire'),
      p === 'pret' && !occupe && R.pc.mode === 'compagnon' && btn('Libérer la carte graphique', () => faire(liberer, () => toast('Modèle déchargé. Ta carte est libre pour jouer.')), 'calme petit'),
    ].filter(Boolean));
  }
  const cibleDiffere = () => { const m = modeleCible(); return m && etat.charge && m.key !== etat.charge.key; };
  const fin = suivre(() => rendre());
  rendre(true);
  const horloge = setInterval(() => { if (!document.hidden && !occupe) actualiser(); }, 5000);
  // Un téléchargement lancé plus tôt continue côté PC : on affiche sa progression.
  const suivi = suivre(e => { if (!occupe) { tache = e.tache && e.tache.total ? e.tache : null; } });
  return { el: h('main.page', null, h('header.tete', null, iconBtn('retour', 'Retour', retour), h('h1', null, 'Ton PC')), corps), fin: () => { fin(); suivi(); clearInterval(horloge); }, apres: actualiser };
});
