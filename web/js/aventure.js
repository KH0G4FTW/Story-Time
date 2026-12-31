// Moteur des livres-jeux. L'app tient la structure (chapitres, pièges, boucles, fins, dés) ;
// le modèle écrit à l'intérieur de ce cadre, à partir d'un plan secret fixé avant la première page.
import { ficheProfil, mineur, enHtml } from './recit.js';
import { nomComplet } from './util.js';
import { R } from './etat.js';

export const THEMES = [
  ['horreur', 'Horreur', 'crane'], ['enquete', 'Enquête', 'loupe'], ['fantasy', 'Fantasy', 'epee'], ['sf', 'Science-fiction', 'fusee'],
  ['postapo', 'Post-apocalypse', 'masque'], ['pirates', 'Piraterie', 'ancre'], ['western', 'Western', 'cactus'], ['cyberpunk', 'Cyberpunk', 'puce'],
  ['mythes', 'Mythologie', 'temple'], ['espions', 'Espionnage', 'oeil'], ['survie', 'Survie', 'feu'], ['conte', 'Conte noir', 'lune'],
];
export const TAILLES = {
  court: { nom: 'Court', detail: 'environ 15 pages', etapes: 3, besoin: 3, mortel: 1 },
  moyen: { nom: 'Moyen', detail: 'environ 25 pages', etapes: 5, besoin: 3, mortel: .65 },
  long: { nom: 'Long', detail: 'environ 45 pages', etapes: 7, besoin: 4, mortel: .35 },
};
export const DANGERS = {
  clement: { nom: 'Clément', mort: .15, ecart: 6 }, equilibre: { nom: 'Équilibré', mort: .3, ecart: 4 }, impitoyable: { nom: 'Impitoyable', mort: .55, ecart: 2 },
};
export const REGLES = [
  ['inventaire', 'Inventaire', 'Tu ramasses des objets. Certains choix en demandent un.'],
  ['indices', "Carnet d'indices", "Ce que tu découvres est noté, pour t'aider à deviner la vérité."],
  ['vie', 'Points de vie', 'Tu commences avec 5 cœurs. À zéro, tu meurs. Un chapitre terminé en rend un.'],
  ['des', 'Dés', 'Certains choix risqués se jouent à deux dés.'],
];
export const VIE_MAX = 5;
const LONG = { court: ['70 à 110', 500], moyen: ['120 à 180', 750], long: ['190 à 270', 1050] };
export const longueurPage = () => LONG[R.longueur] || LONG.moyen;

// ------------------------------------------------------------ hasard
export const alea = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
export const chance = p => alea(10000) < p * 10000;
const tirer = l => l[alea(l.length)];
export const melanger = l => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = alea(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };

// ------------------------------------------------------------ schémas
const T = { type: 'string' };
const O = p => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
const L = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems });

// Ingrédients tirés au sort : ils éloignent le modèle de ses histoires habituelles.
const LIEUX = ['un hôtel dont un étage manque', 'un barrage en pleine nuit', 'un village qui refuse de donner la date', 'un train de nuit sans contrôleur', "une station-service au bout d'une route coupée", 'un musée en déménagement', "une île d'éleveurs d'abeilles", 'un opéra transformé en hôpital', 'une mine rouverte par erreur', 'une fête foraine en hiver', 'un phare habité par deux familles ennemies', 'un marché qui ne se tient que sous terre', 'une ville construite sur des ponts', "un observatoire fermé par décret", 'un pensionnat bâti autour d\'un arbre', "un cargo qui n'apparaît sur aucun registre"];
const RESSORTS = ['le commanditaire ment sur la raison, pas sur le danger', "quelqu'un que tout le monde croit mort tire les ficelles, pour protéger et non pour nuire", 'le héros a déjà vécu cette situation et a choisi de l\'oublier', "l'objet recherché n'a de valeur que pour celui qui le perd", "deux camps opposés veulent la même chose sans le savoir", "la victime a organisé sa propre disparition", "ce qui semble surnaturel est un mensonge utile à toute une communauté", "ce qui semble un mensonge est vrai", "l'allié le plus sincère est la cause involontaire du drame", "le temps presse moins qu'on ne le dit : quelqu'un a intérêt à cette urgence", "la règle que tous respectent a été inventée pour cacher une faute", "l'ennemi essaie d'empêcher quelque chose de pire"];
const TONS = ['une tension sourde, sans effets faciles', 'une étrangeté calme', 'un humour noir discret', 'une mélancolie tenace', 'une urgence nerveuse', 'un émerveillement inquiet'];
const INTERDITS = 'Elara, Elias, Elian, Kael, Lyra, Aria, Thorne, Voss, Blackwood, Seraphina, Alaric, Valerius, Lucien, Malakai, Orion';
export const ingredients = () => ({ lieu: tirer(LIEUX), ressort: tirer(RESSORTS), ton: tirer(TONS) });

const AUTEUR = "Tu es un romancier français, auteur de livres-jeux remarqués pour leurs intrigues serrées et leurs choix trompeurs. Tu écris un français soigné, uniquement en français. Tu évites les clichés, les élus, les prophéties, les amnésies gratuites et les complots mondiaux.";

// ------------------------------------------------------------ création
export const SCHEMA_IDEES = O({ livres: L(O({ titre: T, accroche: T }), 3, 3) });
export function promptIdees(o, dejaVus = []) {
  const g = [ingredients(), ingredients(), ingredients()];
  return [{ role: 'system', content: AUTEUR + ' Tu réponds uniquement en JSON valide.' }, {
    role: 'user', content: `Propose trois livres-jeux originaux et très différents les uns des autres.
Thème voulu : ${o.theme}.
${o.heros === 'profil' ? `Héros : ${nomComplet(o.profil)}, joué par le lecteur.\n` : ''}Pour t'éloigner des histoires attendues, pars de ces germes, un par livre, adaptés au thème (transforme-les librement) :
${g.map((x, i) => `${i + 1}. ${x.lieu} ; ${x.ton}`).join('\n')}
${dejaVus.length ? `N'imite pas ces livres déjà proposés : ${dejaVus.slice(-12).join(' ; ')}.\n` : ''}
Pour chacun :
- titre : 2 à 6 mots, concret, sans deux-points.
- accroche : le texte du dos du livre, 45 à 70 mots, à la deuxième personne du pluriel (« vous »). Une situation précise, un but clair, un détail qui dérange, une question sans réponse. Ne révèle aucun secret.
N'utilise pas ces prénoms ou noms usés : ${INTERDITS}.
Format : {"livres":[{"titre":"","accroche":""},{"titre":"","accroche":""},{"titre":"","accroche":""}]}`,
  }];
}
export const verifierIdees = o => !Array.isArray(o.livres) || o.livres.length < 2 || o.livres.some(l => !l.titre || !l.accroche) ? 'il faut trois livres, chacun avec un titre et une accroche' : '';

export function schemaPlan(o) {
  const n = TAILLES[o.taille].etapes;
  return O({
    decor: T, but: T, enjeu: T, verite: T,
    heros: O(o.heros === 'profil' ? { role: T, motivation: T, faille: T } : { nom: T, age: T, role: T, apparence: T, motivation: T, faille: T }),
    adversaire: O({ nom: T, veut: T, methode: T }),
    personnages: L(O({ nom: T, role: T, allure: T, veut: T, cache: T }), 3, 5),
    lieux: L(O({ nom: T, ambiance: T, secret: T }), 4, 6),
    chapitres: L(O({ titre: T, objectif: T, obstacle: T, revelation: T }), n, n),
    indices: L(T, 4, 6), objets: L(T, 4, 6), lois: L(T, 2, 4),
    victoire: T, fin_amere: T, morts: L(T, 3, 4),
  });
}
export const CLES_PLAN = { decor: 'Le décor', verite: 'La vérité cachée', heros: 'Le héros', adversaire: "L'adversaire", personnages: 'Les personnages', lieux: 'Les lieux', chapitres: 'Les chapitres', indices: 'Les indices', victoire: 'Les fins' };
export function promptPlan(o) {
  const n = TAILLES[o.taille].etapes, g = ingredients();
  return [{ role: 'system', content: AUTEUR + ' Tu réponds uniquement en JSON valide.' }, {
    role: 'user', content: `Écris le plan secret de ce livre-jeu. Le lecteur ne le verra pas. Il servira à écrire chaque page sans jamais se contredire.

Titre : ${o.titre}
Accroche : ${o.accroche}
Thème : ${o.theme}
${o.heros === 'profil' ? `Le héros est le lecteur :\n${ficheProfil(o.profil)}` : 'Le héros est un personnage que tu inventes, adulte.'}
Ressort possible pour la vérité cachée, à adapter ou à remplacer par mieux : ${g.ressort}.

Champs, une ou deux phrases chacun, concrètes :
- decor : où et quand. but : ce que le héros cherche, connu du lecteur dès la première page. enjeu : ce qu'il perd s'il échoue.
- verite : ce qui se passe réellement. Surprenant mais logique, et déductible des indices.
- heros : ${o.heros === 'profil' ? 'role dans cette histoire, motivation, faille' : 'nom, age, role, apparence, motivation, faille'}.
- adversaire : une personne, une chose ou une force, avec une raison compréhensible.
- personnages : 3 à 5, chacun veut quelque chose et cache quelque chose.
- lieux : 4 à 6, reliés entre eux, chacun avec un secret.
- chapitres : exactement ${n}, enchaînés par cause et conséquence. Chaque révélation change ce que le lecteur croyait. La dernière dévoile la vérité.
- indices : 4 à 6 détails concrets, semés dans les pages, qui mènent à la vérité.
- objets : 4 à 6 objets courts (2 ou 3 mots), utiles, qui se trouvent dans l'histoire.
- lois : 2 à 4 règles du monde qui ne changent jamais.
- victoire : la meilleure fin et ce qu'elle exige d'avoir compris. fin_amere : une fin où le but est atteint à un prix. morts : 3 ou 4 morts possibles, préparées par le décor.
N'utilise pas ces noms : ${INTERDITS}. Donne des noms variés, adaptés au lieu.
Format : un seul objet JSON avec exactement ces champs, dans cet ordre : decor, but, enjeu, verite, heros, adversaire{nom,veut,methode}, personnages[{nom,role,allure,veut,cache}], lieux[{nom,ambiance,secret}], chapitres[{titre,objectif,obstacle,revelation}], indices[], objets[], lois[], victoire, fin_amere, morts[].`,
  }];
}
export function verifierPlan(p, o) {
  const n = TAILLES[o.taille].etapes;
  for (const k of ['decor', 'but', 'verite', 'victoire', 'fin_amere']) if (!p[k]) return `le champ ${k} manque`;
  if (!p.heros || (o.heros !== 'profil' && !p.heros.nom)) return 'le héros est incomplet';
  if (!Array.isArray(p.chapitres) || p.chapitres.length < n) return `il faut ${n} chapitres`;
  if (!Array.isArray(p.lieux) || p.lieux.length < 2 || !Array.isArray(p.personnages) || !p.personnages.length) return 'il manque des lieux ou des personnages';
  for (const k of ['indices', 'objets', 'lois', 'morts']) if (!Array.isArray(p[k])) p[k] = [];
  p.chapitres = p.chapitres.slice(0, n);
  p.objets = p.objets.map(x => String(x).slice(0, 50));
  return '';
}

// ------------------------------------------------------------ structure : ce que l'app décide
export const etatInitial = regles => ({ vie: regles.vie ? VIE_MAX : null, objets: [], indices: [], lieu: '' });

/** Où en est-on après ce choix ? Tout est décidé ici, avant que le modèle n'écrive. */
export function avancer(livre, page, choix, reussi = null) {
  const t = TAILLES[livre.taille], rate = reussi === false;
  let issue = rate ? 'danger' : choix.issue;
  const s = { issue, suite: rate ? choix.echec : choix.suite, chapitre: page.chapitre, pas: page.pas, vie: page.etat.vie, tournant: false, apogee: false, degats: 0, retour: rate ? '' : choix.retour || '' };
  if (issue === 'avance') {
    s.pas++;
    if (s.pas >= t.besoin) {
      if (s.chapitre >= t.etapes - 1) s.apogee = true;
      else { s.chapitre++; s.pas = 0; s.tournant = true; if (s.vie != null) s.vie = Math.min(VIE_MAX, s.vie + 1); }
    }
  }
  if (issue === 'danger' && s.vie != null) {
    s.degats = livre.danger === 'impitoyable' && (rate || (choix.suite || '').length % 2) ? 2 : 1; // constant pour un même choix
    s.vie = Math.max(0, s.vie - s.degats);
    if (!s.vie) s.issue = 'mort';
  }
  s.fin = ['mort', 'victoire', 'amere'].includes(s.issue) ? s.issue : null;
  return s;
}

/** Composition des choix de la prochaine page : combien, et où mène chacun. Le lecteur ne voit rien de tout ça. */
export function composer(livre, chemin, s, etatJeu) {
  const rang = chemin.length + 1, d = DANGERS[livre.danger];
  if (s.apogee) {
    const n = tirer([3, 3, 4]);
    return ['victoire', 'amere', 'mort', 'amere'].slice(0, n).map(issue => ({ issue }));
  }
  const n = tirer([2, 3, 3, 3, 4, 4, 5]);
  const depuis = f => { for (let i = chemin.length - 1, k = 0; i >= 0; i--, k++) if (f(chemin[i])) return k; return 99; };
  const enlise = chemin.slice(-3).length === 3 && chemin.slice(-3).every(p => p.issue && p.issue !== 'avance');
  const l = [{ issue: 'avance' }];
  if (rang >= 4 && !enlise && depuis(p => (p.choix || []).some(c => c.issue === 'mort')) >= d.ecart && chance(d.mort * TAILLES[livre.taille].mortel)) l.push({ issue: 'mort' });
  const cible = rang >= 4 && !enlise && depuis(p => p.issue === 'boucle' || (p.choix || []).some(c => c.issue === 'boucle')) >= 4
    ? [...new Set(chemin.slice(Math.max(0, chemin.length - 7), -1).map(p => p.etat.lieu).filter(x => x && x !== chemin[chemin.length - 1].etat.lieu))] : [];
  if (l.length < n && cible.length && chance(.4)) l.push({ issue: 'boucle', retour: tirer(cible) });
  while (l.length < n) l.push({ issue: enlise ? tirer(['avance', 'danger']) : tirer(livre.regles.vie && livre.danger !== 'impitoyable' ? ['avance', 'avance', 'detour', 'detour', 'detour', 'danger', 'danger'] : ['avance', 'avance', 'detour', 'detour', 'danger', 'danger']) });
  if (livre.regles.des && chance(.65)) {
    const c = l.find(x => x.issue === 'avance' || x.issue === 'detour');
    // le chemin sans dés reste toujours possible
    if (c && l.length > 2) c.seuil = tirer([5, 7, 7, 9]);
  }
  if (livre.regles.inventaire && n >= 4 && (livre.plan.objets || []).length && chance(.45)) {
    const libre = l.slice(1).find(x => !x.seuil && x.issue !== 'mort' && x.issue !== 'boucle');
    if (libre) { libre.exige = etatJeu.objets.length && chance(.6) ? tirer(etatJeu.objets) : tirer(livre.plan.objets); if (etatJeu.objets.includes(libre.exige)) libre.issue = 'avance'; }
  }
  return l;
}
export const possede = (etatJeu, objet) => etatJeu.objets.some(x => x.toLowerCase() === String(objet).toLowerCase());
export const lancerDes = () => [1 + alea(6), 1 + alea(6)];

// ------------------------------------------------------------ ce que le modèle lit
const puces = l => (l || []).map(x => '- ' + x).join('\n');
export function systeme(livre) {
  const p = livre.plan, h = p.heros, u = livre.heros;
  const nom = u.type === 'profil' ? nomComplet(u) : h.nom;
  const jeune = u.type === 'profil' ? mineur(u) : mineur(h);
  return `${AUTEUR}

Tu écris « ${livre.titre} », un livre dont le lecteur est le héros. Tu suis le plan ci-dessous du début à la fin.

# Écriture
- Raconte au présent, à la deuxième personne du pluriel : « vous » est ${nom}. Accorde selon son genre.
- Prose de roman, concrète et sensorielle : des gestes, des sons, des détails qui servent l'intrigue. Dialogues entre « guillemets ».
- Phrases variées. Pas de titre, pas de liste, pas d'astérisques, pas de résumé, pas de morale.
- N'écris jamais les choix, ne pose pas de question au lecteur et ne décide pas à sa place : la page s'arrête juste avant sa décision.

# Fidélité
- Le plan est la vérité. N'ajoute ni pouvoir, ni personnage important, ni retournement qui n'y soit pas.
- Ne révèle jamais une révélation avant son chapitre, ni la vérité avant la fin. Sème des indices discrets.
- Respecte ce qui a déjà eu lieu : un mort reste mort, un objet perdu reste perdu, un lieu garde sa forme.
- Chaque évènement découle du précédent. Aucun hasard ne sauve ou ne condamne le héros.
- Le danger peut être dur, jamais complaisant. Aucun contenu sexuel avec un personnage mineur ou d'apparence enfantine.${jeune ? ' Le héros est mineur : aucune romance ni séduction autour de lui.' : ''}

# Plan secret
Décor : ${p.decor}
But du héros : ${p.but}
Enjeu : ${p.enjeu}
Vérité cachée : ${p.verite}
Héros : ${nom}. ${u.type === 'profil' ? ficheProfil(u).replace(/^Nom : .*\n/, '').trim().replace(/\n/g, '. ') + '. ' : `${h.age || ''}. ${h.apparence || ''} `}Rôle : ${h.role}. Motivation : ${h.motivation}. Faille : ${h.faille}.
Adversaire : ${p.adversaire?.nom}. Veut : ${p.adversaire?.veut}. Méthode : ${p.adversaire?.methode}.
Personnages :
${puces(p.personnages.map(x => `${x.nom}, ${x.role}. ${x.allure} Veut : ${x.veut} Cache : ${x.cache}`))}
Lieux :
${puces(p.lieux.map(x => `${x.nom} : ${x.ambiance} Secret : ${x.secret}`))}
Chapitres :
${p.chapitres.map((x, i) => `${i + 1}. ${x.titre}. Objectif : ${x.objectif} Obstacle : ${x.obstacle} Révélation : ${x.revelation}`).join('\n')}
Indices à semer :
${puces(p.indices)}
${livre.regles.inventaire ? `Objets de l'histoire : ${p.objets.join(', ')}.\n` : ''}Lois du monde :
${puces(p.lois)}
Meilleure fin : ${p.victoire}
Fin amère : ${p.fin_amere}
Morts possibles :
${puces(p.morts)}`;
}

const COMMENT = {
  avance: "Cette décision fait progresser l'intrigue.",
  detour: "Cette décision mène à un détour : une rencontre, un lieu ou une information utile, sans faire avancer directement le but.",
  danger: 'Cette décision tourne mal : complication sérieuse, mais le héros survit.',
  boucle: 'Cette décision ramène le héros en arrière.',
};
function directive(livre, chemin, s, choix) {
  const p = livre.plan, c = p.chapitres[s.chapitre], t = TAILLES[livre.taille], [mots] = longueurPage();
  const e = chemin.length ? chemin[chemin.length - 1].etat : etatInitial(livre.regles);
  const l = [];
  if (!chemin.length) l.push("Écris la page 1. Installe le lieu, le héros et la situation, fais comprendre son but sans l'énoncer platement, et termine sur un premier évènement qui oblige à agir.");
  else {
    l.push(`Le lecteur a choisi : « ${choix.texte} »`);
    l.push(`Conséquence, décidée d'avance : ${s.suite || 'à toi de la déduire du plan.'}`);
    if (s.fin === 'mort') l.push(`Écris la dernière page : le héros meurt. ${s.degats ? 'Il succombe à ses blessures.' : ''} Une mort logique, préparée par ce qui précède, marquante, sans complaisance. Ne révèle pas toute la vérité : laisse deviner ce qui lui a échappé. Termine l'histoire.`);
    else if (s.fin) l.push(`Écris la dernière page du livre. ${s.fin === 'victoire' ? `C'est la meilleure fin : ${p.victoire}` : `C'est la fin amère : ${p.fin_amere}`} Dévoile la vérité cachée à travers la scène, réponds aux questions ouvertes, et finis sur une image forte.`);
    else {
      if (s.issue !== 'avance' || !s.tournant) l.push(COMMENT[s.issue] || '');
      if (s.degats) l.push(`Le héros est blessé dans l'affaire : montre-le.`);
      if (s.issue === 'boucle') l.push(`Il se retrouve de nouveau à cet endroit : ${s.retour}. Il garde tout ce qu'il a appris, et quelque chose a changé sur place.`);
      if (s.tournant) l.push(`Le chapitre « ${p.chapitres[s.chapitre - 1].titre} » se termine : amène sa révélation (${p.chapitres[s.chapitre - 1].revelation}), puis ouvre le chapitre suivant.`);
      if (s.apogee) l.push(`C'est l'apogée : amène la révélation finale (${c.revelation}) et place le héros devant la décision qui conclura tout.`);
    }
  }
  if (!s.fin) {
    l.push(`Chapitre ${s.chapitre + 1} sur ${t.etapes} : « ${c.titre} ». Objectif : ${c.objectif} Obstacle : ${c.obstacle}`);
    if (!s.apogee && !s.tournant) l.push(`À garder pour plus tard, ne pas révéler : ${c.revelation}`);
  }
  if (livre.regles.inventaire) l.push(`Le héros porte : ${e.objets.join(', ') || 'rien de particulier'}.`);
  if (livre.regles.vie && !s.fin) l.push(`État du héros : ${s.vie >= 4 ? 'en forme' : s.vie >= 2 ? 'blessé, affaibli' : 'à bout de forces'}. N'écris jamais de chiffre de points de vie.`);
  l.push(`${s.fin ? '150 à 260' : mots} mots. Écris seulement le texte de la page.`);
  return l.filter(Boolean).join('\n');
}

/** Conversation pour écrire une page : plan, résumé de tout ce qui précède, dernières pages en entier. */
export function messagesPage(livre, chemin, s, choix) {
  const N = 4, vieux = chemin.slice(0, -N), recents = chemin.slice(-N);
  const l = [{ role: 'system', content: systeme(livre) }];
  let avant = vieux.length ? `Déjà écrit, dans l'ordre :\n${vieux.map((p, i) => `Page ${i + 1} : ${p.resume || p.texte.slice(0, 200)}`).join('\n')}\n\n` : '';
  recents.forEach((p, i) => {
    const prec = i ? recents[i - 1] : vieux[vieux.length - 1];
    const ch = prec && prec.choix && p.parChoix != null ? prec.choix[p.parChoix] : null;
    l.push({ role: 'user', content: `${avant}${ch ? `Le lecteur a choisi : « ${ch.texte} »\n` : ''}Écris la page ${vieux.length + i + 1}.` }, { role: 'assistant', content: p.texte });
    avant = '';
  });
  l.push({ role: 'user', content: directive(livre, chemin, s, choix) });
  return l;
}

const BUTS = {
  avance: 'fait progresser vers le but, avec un prix ou une surprise',
  detour: "mène à un détour intéressant, sans faire avancer le but",
  danger: 'tourne mal : blessure, perte ou complication, sans tuer',
  boucle: 'ramène le héros à un endroit déjà visité',
  mort: "tue le héros. Un indice déjà présent dans les pages doit permettre à un lecteur attentif de s'en méfier",
  victoire: 'mène à la meilleure fin. Demande d\'avoir compris la vérité : ne doit pas sembler le bon choix à un lecteur distrait',
  amere: 'mène à la fin amère. Paraît raisonnable, voire généreux',
};
export function schemaSuite(livre, compo, etatJeu) {
  const p = { resume: T, lieu: T };
  if (livre.regles.inventaire) { p.objets_gagnes = L(T, 0, 2); if (etatJeu.objets.length) p.objets_perdus = L({ type: 'string', enum: [...new Set(etatJeu.objets)] }, 0, 1); }
  if (livre.regles.indices) p.indices = L(T, 0, 1);
  compo.forEach((c, i) => { p['choix_' + (i + 1)] = O(c.seuil ? { texte: T, suite: T, echec: T } : { texte: T, suite: T }); });
  return O(p);
}
/** Après la page : résumé, objets, indices, et les choix avec leur conséquence cachée. */
export function messagesSuite(livre, chemin, s, choix, texte, compo, etatJeu) {
  const dejaIci = [...chemin.flatMap((p, i) => (chemin[i + 1] && p.choix ? [p.choix[chemin[i + 1].parChoix].texte] : [])), ...(choix ? [choix.texte] : [])].slice(-8);
  return [...messagesPage(livre, chemin, s, choix), { role: 'assistant', content: texte }, {
    role: 'user', content: `Prépare maintenant la suite de cette page, en JSON.
- resume : ce qui vient de se passer, en une phrase précise de 15 à 30 mots, avec les noms.
- lieu : l'endroit où se trouve le héros à la fin de la page, 2 à 5 mots. Reprends le même nom si l'endroit est déjà connu${[...new Set(chemin.map(p => p.etat.lieu).filter(Boolean))].length ? ` (${[...new Set(chemin.map(p => p.etat.lieu).filter(Boolean))].slice(-8).join(', ')})` : ''}.
${livre.regles.inventaire ? `- objets_gagnes : seulement ce que le héros a réellement pris dans cette page, sinon liste vide.${etatJeu.objets.length ? '\n- objets_perdus : seulement ce qu\'il a perdu, donné ou usé dans cette page, sinon liste vide.' : ''}\n` : ''}${livre.regles.indices ? '- indices : un détail important remarqué dans cette page, décrit sans l\'expliquer, sinon liste vide.\n' : ''}- choix : exactement ${compo.length}. Pour chacun, texte est ce que lit le lecteur, suite est la conséquence secrète.
${compo.map((c, i) => `  choix_${i + 1} : ${BUTS[c.issue]}${c.retour ? ` (${c.retour})` : ''}.${c.exige ? ` Il utilise cet objet : ${c.exige}. Nomme l'objet dans texte.` : ''}${c.seuil ? " C'est une action risquée : suite si elle réussit, echec si elle rate (sans mourir)." : ''}`).join('\n')}

Règles pour texte :
- 6 à 18 mots, à l'infinitif ou à la deuxième personne du pluriel, une action concrète et précise, liée à cette page.
- Aucun choix ne doit paraître bon, mauvais ou mortel. Chacun a un attrait et un risque. La prudence n'est pas toujours récompensée, l'audace non plus.
- Ne laisse rien deviner de la suite. Pas de « peut-être », pas de « au risque de ».
- Des intentions vraiment différentes, pas des variantes de la même action. Jamais « ne rien faire » ni « abandonner ».
${dejaIci.length ? `- Déjà fait, à ne pas reproposer : ${dejaIci.join(' ; ')}.\n` : ''}Règles pour suite : une phrase, conforme au plan, au présent, qui dit ce qui arrive vraiment.${s.apogee ? ' Les choix concluent le livre.' : ''}
Format : ${JSON.stringify(Object.fromEntries(Object.entries(schemaSuite(livre, compo, etatJeu).properties).map(([k, v]) => [k, v.type === 'array' ? [] : v.type === 'object' ? Object.fromEntries(Object.keys(v.properties).map(x => [x, ''])) : ''])))}`,
  }];
}
const nette = t => String(t || '').replace(/^\s*(?:\d+[.)]|[-•])\s*/, '').replace(/\*/g, '').trim();
export function verifierSuite(o, compo, souple) {
  const vus = new Set();
  for (let i = 1; i <= compo.length; i++) {
    const c = o['choix_' + i], t = c && nette(c.texte);
    if (!t || !c.suite) return `choix_${i} est incomplet`;
    if (vus.has(t.toLowerCase()) && !souple) return 'deux choix sont identiques';
    vus.add(t.toLowerCase());
  }
  return vus.size < 2 ? 'les choix sont identiques' : '';
}
export function lireSuite(o, livre, compo, s, etatJeu) {
  const e = structuredClone(etatJeu);
  e.vie = s.vie;
  e.lieu = nette(o.lieu).slice(0, 60);
  const propre = l => (Array.isArray(l) ? l : []).map(nette).filter(Boolean).map(x => x.slice(0, 160));
  const gagnes = [], perdus = [];
  if (livre.regles.inventaire) {
    for (const x of propre(o.objets_perdus)) if (possede(e, x)) { e.objets = e.objets.filter(y => y.toLowerCase() !== x.toLowerCase()); perdus.push(x); }
    for (const x of propre(o.objets_gagnes)) if (!possede(e, x) && e.objets.length < 12) { e.objets.push(x.slice(0, 50)); gagnes.push(x.slice(0, 50)); }
  }
  const indices = livre.regles.indices ? propre(o.indices).filter(x => !e.indices.includes(x)) : [];
  e.indices.push(...indices);
  const vus = new Set();
  const choix = melanger(compo.map((c, i) => {
    const m = o['choix_' + (i + 1)];
    return { ...c, texte: nette(m.texte).replace(/^./, x => x.toUpperCase()), suite: nette(m.suite), ...(c.seuil ? { echec: nette(m.echec) || 'La tentative échoue et le héros se blesse.' } : {}) };
  }).filter(c => !vus.has(c.texte.toLowerCase()) && vus.add(c.texte.toLowerCase())));
  return { resume: nette(o.resume), etat: e, choix, gagnes, perdus, indices };
}

// ------------------------------------------------------------ export
export const FINS = { mort: 'Vous êtes mort', victoire: 'Victoire', amere: 'Fin amère' };
export function enTexte(livre, chemin) {
  const l = [livre.titre.toUpperCase(), '', livre.accroche, '', ''];
  chemin.forEach((p, i) => {
    l.push(`PAGE ${i + 1}`, '', p.texte, '');
    if (p.fin) l.push(FINS[p.fin].toUpperCase(), '');
    else if (p.choix) { p.choix.forEach((c, k) => l.push(`${chemin[i + 1] && chemin[i + 1].parChoix === k ? '>' : ' '} ${k + 1}. ${c.texte}`)); l.push('', ''); }
  });
  return l.join('\n');
}
export const prose = t => enHtml(t.replace(/\*/g, ''));
