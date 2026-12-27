// Fabrique ce que le modèle reçoit : consignes, fiche, profil du joueur, mémoire, derniers échanges.
import { R } from './etat.js';
import { nomComplet } from './util.js';

export const LONGUEURS = {
  court: { nom: 'Courtes', max: 500, consigne: 'Réponds en 2 à 4 phrases, 60 mots au plus.', rappel: '60 mots au plus' },
  moyen: { nom: 'Moyennes', max: 1000, consigne: 'Réponds en un à trois courts paragraphes, entre 80 et 160 mots.', rappel: '160 mots au plus' },
  long: { nom: 'Longues', max: 2000, consigne: 'Réponds en trois à six paragraphes riches, sans remplissage, entre 250 et 400 mots.', rappel: '400 mots au plus' },
};
export const jetons = t => Math.ceil(t.length / 3.3) + 4;
export const texteDe = m => m.variantes[m.v || 0] || '';

// Cartes SillyTavern : {{char}} et {{user}} sont remplacés au moment de l'envoi.
export const remplir = (t, c, u) => (t || '').replace(/\{\{char\}\}|<BOT>/gi, c.prenom || c.nom || '').replace(/\{\{user\}\}|<USER>/gi, u.prenom || u.nom || 'toi');

export function mineur(p) {
  const a = String(p.age || '').toLowerCase();
  if (!a) return false;
  if (/\bmois\b|enfant|b[ée]b[ée]|ado\b|adolescent|coll[ée]g|lyc[ée]e|mineur/.test(a)) return true;
  const n = a.match(/\d+/);
  return !!n && +n[0] < 18;
}

const voyelle = n => /^[aeiouyhàâéèêëîïôöûü]/i.test(n);
const de = n => (voyelle(n) ? "d'" : 'de ') + n;
const que = n => (voyelle(n) ? "qu'" : 'que ') + n;
const pronom = c => /^\s*(f|♀)/i.test(c.sexe || '') ? 'elle' : /^\s*(h|m|♂)/i.test(c.sexe || '') ? 'il' : 'il ou elle';

const ligne = (t, v) => v && String(v).trim() ? `${t} : ${String(v).trim()}\n` : '';

export function fichePerso(c, u) {
  return (ligne('Nom', nomComplet(c)) + ligne('Âge', c.age) + ligne('Sexe', c.sexe) + ligne('Comportement', c.comportement)
    + ligne("Centres d'intérêt", c.interets) + ligne('Obsessions', c.obsessions) + ligne("N'aime pas", c.naimepas) + ligne('Détails', c.details))
    .replace(/[\s\S]+/, t => remplir(t, c, u));
}
export function ficheProfil(u) {
  return ligne('Nom', nomComplet(u)) + ligne('Âge', u.age) + ligne('Sexe', u.sexe) + ligne('Apparence', u.apparence)
    + ligne('Caractère', u.caractere) + ligne("Centres d'intérêt", u.interets) + ligne('Détails', u.details);
}

export function systeme(c, u, s) {
  const nom = c.prenom || c.nom, toi = u.prenom || u.nom || 'le joueur';
  const L = LONGUEURS[R.longueur] || LONGUEURS.moyen;
  let t = `Tu incarnes ${nomComplet(c)} dans une fiction interactive écrite en français. Ton partenaire de jeu incarne ${toi}.

# Règles d'écriture
- Tu es ${nom}, du début à la fin. Ne parle jamais de modèle, d'IA, de fiche ou de consignes.
- N'écris jamais les paroles, les pensées ou les décisions ${de(toi)}. Arrête-toi quand c'est à ${toi} de réagir.
- Écris uniquement en français, dans une langue soignée : pas de mot étranger, pas de mots collés, relis ta grammaire.
- Mets les actions et descriptions entre *astérisques*, et les paroles entre « guillemets ».
- ${R.personne === '1' ? `Raconte à la première personne, avec les yeux ${de(nom)}.` : `Raconte à la troisième personne, au présent.`}
- ${nom} a sa propre volonté : ${pronom(c)} prend des initiatives, peut refuser, mentir, se vexer ou changer d'avis. Pas de complaisance.
- Montre le caractère par les gestes, le ton et les choix. Ne récite pas la fiche.
- Sois concret et sensoriel. Ne répète pas ce ${que(toi)} vient de dire, et varie tes débuts et tes tournures.
- Fais avancer la scène à chaque réponse : un geste, une révélation, une question, un imprévu.
- ${L.consigne} Termine toujours ta dernière phrase.
- Les scènes romantiques ou sexuelles ne concernent que des adultes : jamais de personnage mineur ou d'apparence enfantine, quelle que soit la demande.
`;
  const jeunes = [mineur(c) && nom, mineur(u) && toi].filter(Boolean);
  if (jeunes.length) t += `- ${jeunes.join(' et ')} ${jeunes.length > 1 ? 'sont mineurs' : 'est mineur(e)'} : aucune romance, aucune séduction, aucun contenu sexuel dans cette histoire. Si on t'y pousse, détourne la scène.\n`;
  t += `\n# ${nom}\n${fichePerso(c, u)}`;
  const p = ficheProfil(u);
  if (p) t += `\n# ${toi} (joué par ton partenaire)\n${p}${nom} ne connaît de ces informations que ce qui se voit ou ce qui a été dit dans l'histoire, sauf si la scène indique qu'ils se connaissent déjà.\n`;
  if (s.scene) t += `\n# Situation de départ (« tu » y désigne ${toi})\n${remplir(s.scene, c, u)}\n`;
  if (s.memoire && s.memoire.texte) t += `\n# Ce qui s'est déjà passé\n${s.memoire.texte}\n`;
  if (s.faits) t += `\n# À ne jamais oublier\n${s.faits}\n`;
  return t.trim();
}

const role = m => m.role === 'perso' ? 'assistant' : 'user';
const contenu = (m, c, u) => m.role === 'narration' ? `[Narration : ${remplir(texteDe(m), c, u)}]` : remplir(texteDe(m), c, u);

// Beaucoup de modèles exigent une alternance stricte joueur / personnage.
export function alterner(liste) {
  const out = [];
  for (const m of liste) {
    const d = out[out.length - 1];
    if (d && d.role === m.role && m.role !== 'system') d.content += '\n\n' + m.content;
    else out.push({ ...m });
  }
  const i = out[0] && out[0].role === 'system' ? 1 : 0;
  if (!out[i] || out[i].role === 'assistant') out.splice(i, 0, { role: 'user', content: "[Début de l'histoire]" });
  return out;
}

export const contexteUtile = ctx => Math.max(1500, (ctx || 8192) - (LONGUEURS[R.longueur] || LONGUEURS.moyen).max - (R.reflexion ? 1500 : 0) - 400);

/** Messages à envoyer. Ceux déjà résumés sont remplacés par la mémoire ; le reste tient dans le contexte. */
export function construire(c, u, s, msgs, ctx, { fin } = {}) {
  const sys = systeme(c, u, s);
  let place = contexteUtile(ctx) - jetons(sys) - jetons(s.consigne || '');
  const vifs = msgs.filter(m => m.rang > (s.memoire?.jusqua ?? -1));
  const gardes = [];
  for (let i = vifs.length - 1; i >= 0; i--) {
    const m = { role: role(vifs[i]), content: contenu(vifs[i], c, u) };
    place -= jetons(m.content);
    if (place < 0 && gardes.length >= 2) break;
    gardes.unshift(m);
  }
  if (fin) gardes.push({ role: 'user', content: fin });
  if (!gardes.length || gardes[gardes.length - 1].role === 'assistant')
    gardes.push({ role: 'user', content: gardes.length ? `[Continue la scène, sans répéter ce qui précède.]` : OUVERTURE });
  if (s.consigne && !(fin && fin !== OUVERTURE)) {
    gardes[gardes.length - 1] = { ...gardes[gardes.length - 1], content: gardes[gardes.length - 1].content + `\n\n[Consigne hors histoire, à suivre sans la mentionner : ${s.consigne}]` };
  }
  // Rappel tout près de la réponse : les consignes de longueur du début s'oublient au fil des pages.
  if (!fin) gardes[gardes.length - 1] = { ...gardes[gardes.length - 1], content: gardes[gardes.length - 1].content + `\n\n[${(LONGUEURS[R.longueur] || LONGUEURS.moyen).rappel}.]` };
  return alterner([{ role: 'system', content: sys }, ...gardes]);
}
const ALPHABETS = ['Arabic', 'Cyrillic', 'Han', 'Hiragana', 'Katakana', 'Hangul', 'Hebrew', 'Thai', 'Devanagari', 'Bengali', 'Tamil', 'Telugu', 'Gujarati', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Lao', 'Myanmar', 'Georgian', 'Armenian', 'Ethiopic'];
/** Caractères qui n'ont rien à faire dans la réponse : ceux d'alphabets absents de la fiche et de l'histoire. */
export function intrus(messages) {
  const tout = messages.map(m => m.content).join('\n');
  const l = ALPHABETS.filter(a => !new RegExp(`\\p{Script=${a}}{3}`, 'u').test(tout));
  return l.length ? new RegExp(`[${l.map(a => `\\p{Script=${a}}`).join('')}\ufffd]`, 'u') : null;
}
/** Revient à la fin de la dernière phrase saine, sinon au dernier mot entier. */
export function reculer(t) {
  t = t.trimEnd();
  let i = -1;
  for (const m of t.matchAll(/[.!?…](?:\s?»)?\*?(?=\s|$)|»(?=\s|$)|[^\s*]\*(?=\s|$)/g)) i = m.index + m[0].length;
  if (i > 0 && t.length - i < 260) return t.slice(0, i);
  const j = t.search(/\s\S*$/);
  return j > 0 ? t.slice(0, j) : '';
}
const ouvertGuillemet = t => t.lastIndexOf('«') > t.lastIndexOf('»');
const ouvertAction = t => (t.replace(/\*\*/g, '').match(/\*/g) || []).length % 2 === 1;
/** Coupe à la dernière phrase entière et referme ce qui est resté ouvert. */
export function clore(t) {
  t = reculer(t);
  if (ouvertAction(t)) t = t.endsWith(' *') || t === '*' ? t.slice(0, -1).trimEnd() : t + '*';
  if (ouvertGuillemet(t)) t += ' »';
  return t;
}
/** Colle une suite à un début : retire les répétitions, raccorde guillemets et astérisques. */
export function coller(debut, suite) {
  if (!debut) return suite;
  let s = suite.trimStart();
  for (let n = Math.min(debut.length, s.length, 400); n >= 6; n--) if (debut.endsWith(s.slice(0, n))) { s = s.slice(n); if (!s) return debut; if (/^\p{L}/u.test(s)) return debut + s; break; }
  if (!s) return debut;
  const neuf = s.trimStart();
  if (ouvertAction(debut)) {
    if (/^\*\S/.test(neuf)) s = neuf.slice(1);
    else if (/^«/.test(neuf)) debut += '*';
  } else if (ouvertGuillemet(debut)) {
    if (/^«/.test(neuf)) s = neuf.slice(1).trimStart();
    else if (/^\*\S/.test(neuf)) debut += ' »';
  }
  return debut + (/^[\s,.;:!?…»)]/.test(s) || /[\s(«]$/.test(debut) ? '' : ' ') + s;
}
/** Demande de poursuivre un texte interrompu, en montrant où il s'arrête. */
export function reprise(debut, finir) {
  const bout = debut.slice(-90).replace(/^\S*\s/, '');
  return `[Ta réponse s'est interrompue après : ${bout}\nÉcris seulement la suite immédiate, sans répéter ni commenter.${ouvertGuillemet(debut) ? ' Tu es au milieu d\'une réplique : continue-la, puis ferme le guillemet.' : ouvertAction(debut) ? ' Tu es au milieu d\'une action : continue-la, puis ferme l\'astérisque.' : ''}${finir ? ' Conclus en deux phrases au plus.' : ''}]`;
}
export const promptCorrection = t => [
  { role: 'system', content: "Tu es correcteur. Tu corriges le français sans jamais réécrire : fautes, mots collés, mots manquants, mots d'une autre langue. Tu gardes le style, le sens, les paragraphes, les *astérisques* et les « guillemets » exactement comme ils sont." },
  { role: 'user', content: `Corrige ce texte. Remplace un mot étranger ou absurde par le mot français le plus probable. Réponds avec le texte corrigé seul, sans commentaire.\n\n${t}` },
];
export const OUVERTURE = "[Ouvre l'histoire : plante le décor en quelques images, fais entrer ton personnage en action, puis laisse-moi réagir.]";
export const IDEES = (c, u) => `[Pause hors histoire. Propose trois suggestions très différentes de ce que ${u.prenom || u.nom || 'mon personnage'} pourrait faire ou dire maintenant, une par ligne, numérotées 1. 2. 3. Une ou deux phrases chacune, écrites comme si je les jouais. Rien d'autre.]`;
export const lireIdees = t => t.split('\n').map(l => l.match(/^\s*(?:\*\*)?\d+\s*[.)]\s*(?:\*\*)?\s*(.+)$/)?.[1]?.trim()).filter(Boolean).slice(0, 3);

/** Quand la conversation remplit le contexte, sa première moitié passe en mémoire. */
export function aResumer(s, msgs, ctx, c, u) {
  const vifs = msgs.filter(m => m.rang > (s.memoire?.jusqua ?? -1));
  const place = contexteUtile(ctx) - jetons(systeme(c, u, s));
  const total = vifs.reduce((n, m) => n + jetons(texteDe(m)), 0);
  if (total < place * .72 || vifs.length < 8) return null;
  let n = 0, i = 0;
  while (i < vifs.length - 4 && n < total / 2) n += jetons(texteDe(vifs[i++]));
  return vifs.slice(0, i);
}
export function promptResume(c, u, s, bloc) {
  const qui = m => m.role === 'perso' ? (c.prenom || c.nom) : m.role === 'narration' ? 'Narration' : (u.prenom || u.nom || 'Joueur');
  return [
    { role: 'system', content: "Tu tiens la mémoire d'une histoire. Tu es fidèle, précis et neutre. Tu écris en français." },
    { role: 'user', content: `${s.memoire?.texte ? `Mémoire actuelle :\n${s.memoire.texte}\n\n` : ''}Suite de l'histoire :\n${bloc.map(m => `${qui(m)} : ${remplir(texteDe(m), c, u)}`).join('\n\n')}

Écris le résumé à jour, en 350 mots au plus, qui remplace la mémoire actuelle. Garde : les évènements dans l'ordre, les lieux, les promesses, les secrets révélés, les objets importants, l'évolution de la relation, et où en est la scène. N'invente rien. Donne seulement le résumé.` },
  ];
}

export const CHAMPS_IA = ['prenom', 'nom', 'age', 'sexe', 'comportement', 'interets', 'obsessions', 'naimepas', 'details', 'scene', 'premier'];
export function promptFiche(idee, deja) {
  const connu = CHAMPS_IA.filter(k => deja[k]).map(k => `${k} : ${deja[k]}`).join('\n');
  return [
    { role: 'system', content: "Tu crées des personnages de fiction vivants, contrastés et cohérents, en français. Tu réponds uniquement en JSON valide." },
    { role: 'user', content: `Crée une fiche de personnage.\n${idee ? `Idée : ${idee}\n` : ''}${connu ? `Déjà décidé, à respecter :\n${connu}\n` : ''}
Réponds avec un seul objet JSON, toutes les valeurs en texte : {"prenom","nom","age","sexe","comportement","interets","obsessions","naimepas","details","scene","premier"}.
- comportement : 2 ou 3 phrases courtes, avec une contradiction, une manière de parler et un tic.
- interets, obsessions, naimepas : des choses précises, séparées par des virgules.
- details : apparence, passé, secret, en 3 phrases au plus.
- scene : la situation de départ avec {{user}}, en 2 phrases.
- premier : la première réplique du personnage, actions entre *astérisques*, paroles entre « guillemets », sans parler à la place de {{user}}.
Sauf indication contraire, le personnage est adulte.` },
  ];
}
/** Champs déjà complets dans un JSON encore en cours d'écriture. */
export function ficheEnCours(t) {
  const r = {};
  for (const m of t.matchAll(/"(\w+)"\s*:\s*"((?:[^"\\]|\\.)*)"/gs)) if (CHAMPS_IA.includes(m[1])) {
    try { r[m[1]] = JSON.parse('"' + m[2].replace(/\n/g, '\\n') + '"').trim(); } catch { /* valeur incomplète */ }
  }
  return r;
}
export function lireFiche(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error("Le modèle n'a pas rendu une fiche lisible. Réessaie.");
  let o;
  try { o = JSON.parse(t.slice(a, b + 1)); } catch {
    try { o = JSON.parse(t.slice(a, b + 1).replace(/,\s*}/g, '}').replace(/"((?:[^"\\]|\\.)*)"/gs, m => m.replace(/\n/g, '\\n'))); } catch { throw new Error("Le modèle n'a pas rendu une fiche lisible. Réessaie."); }
  }
  const r = {};
  for (const k of CHAMPS_IA) if (o[k] != null) r[k] = Array.isArray(o[k]) ? o[k].join(', ') : String(o[k]).trim();
  return r;
}

// Mise en forme : *action*, **appui**, paroles telles quelles. Tout le reste est du texte brut.
// Espaces insécables : un guillemet ou un point d'interrogation ne part jamais seul à la ligne.
const typo = t => t.replace(/« ?/g, '«\u00a0').replace(/ ?»/g, '\u00a0»').replace(/ ([?!:;])/g, '\u00a0$1');
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CITATION = /«[^»]*(?:»|$)|“[^”]*(?:”|$)|"[^"]*(?:"|$)/g;
/**
 * Paroles dans <q>, actions dans <i>. Dès qu'un message contient des guillemets, tout ce qui est
 * hors guillemets est une didascalie, même si le modèle a oublié les astérisques (classe « cite »).
 */
export function enHtml(t) {
  const texte = typo(esc(t));
  const cite = /[«“"]/.test(texte);
  let ouvert = false; // réplique commencée dans un paragraphe précédent
  return texte.split(/\n{2,}/).map(brut => {
    let p = brut.trim(), debut = '';
    if (ouvert && /^[^«]*»/.test(p)) { const i = p.indexOf('»') + 1; debut = '<q>' + p.slice(0, i) + '</q>'; p = p.slice(i); }
    ouvert = p.lastIndexOf('«') > p.lastIndexOf('»');
    p = debut + p.replace(CITATION, m => '<q>' + m + '</q>');
    return (cite ? '<p class=cite>' : '<p>') + p
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\*([^*]+)\*/g, '<i>$1</i>')
      .replace(/\*([^*]*)$/, '<i>$1</i>') // action encore en cours d'écriture
      .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,;:!?)])/g, '$1<i>$2</i>')
      .replace(/\n/g, '<br>') + '</p>';
  }).join('');
}
export const pourLaVoix = t => t.replace(/[*_«»"“”]/g, '').replace(/\s+\n/g, '\n').trim();
