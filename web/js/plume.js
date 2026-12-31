// Écriture d'un texte par le modèle, avec reprise automatique : mot étranger, coupure, texte trop long.
import { discuter, etat, lancer, actualiser } from './pc.js';
import * as recit from './recit.js';
import { R } from './etat.js';

const arret = s => { if (s.aborted) throw new DOMException('Arrêté', 'AbortError'); };
export async function preparer(signal, dit = () => {}) {
  if (etat.phase !== 'pret') await actualiser();
  if (etat.phase !== 'pret') await lancer(dit);
  arret(signal);
}

/**
 * messages(debut, finir) renvoie la conversation à envoyer ; debut est le texte déjà écrit, s'il y en a.
 * Renvoie { texte, fin, vitesse } ; fin vaut 'coupure' si le texte est resté incomplet.
 */
export async function ecrire({ messages, debut = '', max, signal, stop, temperature, onTexte = () => {}, onEtat = () => {}, attente = "lit l'histoire" }) {
  let prefixe = debut, etrangers = 0, coupures = 0, finir = false, r;
  const colle = t => recit.coller(prefixe, t);
  const reconnecter = async () => {
    onEtat('Reconnexion au PC');
    await actualiser();
    if (etat.phase !== 'pret') await lancer(onEtat);
    arret(signal);
  };
  for (;;) {
    const envoi = messages(prefixe, finir);
    const filtre = recit.intrus(envoi);
    try {
      r = await discuter({
        messages: envoi, max: finir ? 260 : max, signal, stop, temperature, intrus: etrangers < 3 ? filtre : null,
        onTexte: t => { onTexte(colle(t)); onEtat('écrit'); },
        onReflexion: () => onEtat('réfléchit'),
        onAttente: (sec, commence) => { if (sec >= (commence ? 5 : 3)) onEtat(commence ? `attend le PC (${sec} s)` : `${attente} (${sec} s)`); },
      });
    } catch (e) {
      // Aucun mot reçu : une seconde chance, en remettant le PC en route s'il s'est endormi.
      if (!e.bloque || coupures++) throw e;
      await reconnecter();
      continue;
    }
    if (r.fin === 'intrus') { // mot d'un autre alphabet : retour à la phrase d'avant
      etrangers++;
      prefixe = recit.reculer(colle(r.texte));
      onEtat('se reprend');
    } else if (r.fin === 'coupure' && coupures++ < 2) { // connexion perdue en route
      prefixe = recit.reculer(colle(r.texte));
      await reconnecter();
    } else if (r.fin === 'length' && !finir) { // trop long : le modèle conclut tout seul
      finir = true;
      prefixe = recit.reculer(colle(r.texte));
    } else break;
    onTexte(prefixe);
  }
  let texte = colle(r.texte);
  if (etrangers >= 3) texte = texte.replace(new RegExp(recit.intrus([{ content: '' }]).source + '+', 'gu'), '');
  if (r.fin === 'length') texte = recit.clore(texte);
  return { texte, fin: r.fin, vitesse: r.vitesse };
}

const reparer = t => {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  const c = t.slice(a, b + 1);
  for (const x of [c, c.replace(/,\s*([}\]])/g, '$1'), c.replace(/"((?:[^"\\]|\\.)*)"/gs, m => m.replace(/\n/g, '\\n')).replace(/,\s*([}\]])/g, '$1')]) {
    try { return JSON.parse(x); } catch { /* essai suivant */ }
  }
  return null;
};
/** Demande un objet JSON conforme au schéma. verifier(o) renvoie un reproche, ou rien si tout va bien ; dernier essai : il peut être plus souple. */
export async function demander({ messages, schema, max, signal, temperature = .8, verifier = () => '', onTexte, onEtat = () => {} }) {
  let suite = messages, dernier = '';
  for (let essai = 0; essai < 3; essai++) {
    let r;
    try {
      r = await discuter({ messages: suite, max, signal, temperature, schema, onTexte, intrus: essai < 2 ? recit.intrus(messages) : null, onAttente: (s, c) => { if (s >= 5) onEtat(c ? `attend le PC (${s} s)` : `réfléchit (${s} s)`); } });
    } catch (e) {
      if (!e.bloque || essai) throw e;
      onEtat('Reconnexion au PC');
      await preparer(signal, onEtat);
      continue;
    }
    const o = r.fin === 'intrus' ? null : reparer(r.texte);
    dernier = !o ? (r.fin === 'length' ? 'ta réponse était trop longue, sois plus bref' : 'ta réponse était incomplète') : verifier(o, essai === 2);
    if (!dernier) return o;
    suite = [...messages.slice(0, -1), { ...messages[messages.length - 1], content: messages[messages.length - 1].content + `\n\n(Attention : ${dernier}.)` }];
  }
  throw new Error("Le modèle n'a pas suivi le format demandé. Réessaie.");
}
export const creativite = () => Math.min(.85, R.creativite);
