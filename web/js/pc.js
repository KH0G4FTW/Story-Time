// Tout ce qui touche au PC : connexion, lancement de LM Studio, modèles, discussion.
import { R, garder } from './etat.js';
import { requete, appel, ErreurHttp } from './natif.js';
import { sleep } from './util.js';

export const CONSEILLES = [
  { id: 'artemis', nom: 'Artemis 31B v1.2 heretic', url: 'https://huggingface.co/mradermacher/Artemis-31B-v1.2-heretic-GGUF', quant: 'Q4_K_S', taille: '17,9 Go',
    motif: /artemis.*31b.*v?1\.2.*heretic/i, texte: 'Le plus immersif pour ta carte de 24 Go : garde le fil, dialogues naturels, très peu de refus.' },
  { id: 'cydonia', nom: 'Cydonia 24B v4.3 absolute heresy', url: 'https://huggingface.co/mradermacher/Cydonia-24B-v4.3-absolute-heresy-GGUF', quant: 'Q4_K_M', taille: '14,4 Go',
    motif: /cydonia.*4\.3.*heresy/i, texte: "Plus léger et plus rapide, presque aucun refus. Pratique si le PC fait autre chose en même temps." },
];

export const PC_VOULU = 2; // version du compagnon qui sait régler la vitesse
// etat.phase : inconnu, injoignable, a-jumeler, arrete, sans-modele, a-regler, occupe, pret
export const etat = { phase: 'inconnu', modeles: [], charge: null, tache: null, erreur: '', via: '' };
const abonnes = new Set();
export const suivre = f => { abonnes.add(f); return () => abonnes.delete(f); };
const dire = () => abonnes.forEach(f => f(etat));

const compagnon = () => R.pc.mode !== 'direct';
let hote = '';

const adresses = () => {
  const l = [R.pc.hote, R.pc.distant].map(x => (x || '').trim()).filter(Boolean);
  return hote && l.includes(hote) ? [hote, ...l.filter(x => x !== hote)] : l;
};
const base = h => compagnon() ? `https://${h}:${R.pc.port}` : `http://${h}:${R.pc.portDirect}`;
const auth = () => compagnon() ? { Authorization: 'Bearer ' + R.pc.jeton } : R.pc.cle ? { Authorization: 'Bearer ' + R.pc.cle } : {};
const opt = o => ({ empreinte: compagnon() ? R.pc.empreinte : null, ...o, entetes: { 'Content-Type': 'application/json', ...auth(), ...(o && o.entetes) } });
const json = async (m, h, chemin, corps, delai) => JSON.parse((await requete(m, base(h) + chemin, opt({ corps: corps == null ? null : JSON.stringify(corps), delai }))).texte || '{}');

let enCours = null;
export function actualiser() { return enCours || (enCours = verifier().finally(() => { enCours = null; })); }

async function verifier() {
  if (compagnon() && !R.pc.jeton) { etat.phase = 'a-jumeler'; dire(); return etat; }
  let derniere = null;
  for (const h of adresses()) {
    try {
      const s = compagnon()
        ? await json('GET', h, '/status', null, h === R.pc.hote ? 5000 : 8000)
        : { server: true, models: normaliser(await json('GET', h, '/api/v1/models', null, 5000)) };
      hote = h;
      etat.via = h === R.pc.distant ? 'distant' : 'maison';
      etat.erreur = '';
      if (s.mac && s.mac.length && String(s.mac) !== String(R.pc.mac)) { R.pc.mac = s.mac; garder(); }
      etat.tache = s.job && s.job.running ? s.job : null;
      etat.echec = s.job && s.job.error || '';
      etat.vieux = compagnon() && +s.version > 0 && +s.version < PC_VOULU;
      etat.modeles = s.models || [];
      const charges = etat.modeles.filter(m => m.loaded);
      etat.charge = charges.find(m => m.key === R.modele) || charges[0] || null;
      etat.phase = etat.tache ? 'occupe' : !s.server ? 'arrete' : !etat.charge ? 'sans-modele' : etat.charge.tune ? 'a-regler' : 'pret';
      dire();
      return etat;
    } catch (e) {
      derniere = e;
      if (e.statut === 401 && compagnon()) { etat.phase = 'a-jumeler'; etat.erreur = 'Ce téléphone a été oublié par le PC. Relie-le à nouveau.'; dire(); return etat; }
      if (/empreinte/.test(e.message)) { etat.phase = 'a-jumeler'; etat.erreur = "Le PC a changé d'identité. Relie-le à nouveau."; dire(); return etat; }
    }
  }
  etat.phase = 'injoignable';
  etat.charge = etat.tache = null;
  etat.erreur = derniere ? derniere.message : '';
  dire();
  return etat;
}
const normaliser = r => (r.models || []).filter(m => m.type === 'llm').map(m => ({
  key: m.key, name: m.display_name, size: m.size_bytes, quant: m.quantization?.name || '', max: m.max_context_length,
  loaded: m.loaded_instances?.[0]?.id, context: m.loaded_instances?.[0]?.config?.context_length,
}));

export async function jumeler(adresse, code) {
  const h = adresse.trim();
  const b = `https://${h}:${R.pc.port}`;
  let e1;
  try { e1 = await requete('GET', b + '/hello', { empreinte: '?', delai: 6000 }); }
  catch { throw new Error(`Aucun compagnon Story Time à l'adresse ${h}. Vérifie qu'il est lancé sur le PC et que ton téléphone est sur le même Wi-Fi.`); }
  if (JSON.parse(e1.texte).app !== 'storytime') throw new Error("Ce n'est pas le compagnon Story Time qui répond.");
  const r = JSON.parse((await requete('POST', b + '/pair', { empreinte: e1.empreinte, delai: 8000, entetes: { 'Content-Type': 'application/json' },
    corps: JSON.stringify({ code, device: (window.Android && JSON.parse(Android.info()).model) || 'Téléphone' }) })).texte);
  Object.assign(R.pc, { mode: 'compagnon', hote: h, jeton: r.token, empreinte: e1.empreinte, mac: r.mac || [], nom: r.name });
  await garder();
  hote = h;
  return actualiser();
}

// Modèle à lancer : celui choisi, sinon celui conseillé, sinon le seul installé.
export function modeleCible() {
  const l = etat.modeles;
  return l.find(m => m.key === R.modele) || CONSEILLES.map(c => l.find(m => c.motif.test(m.key + ' ' + m.name))).find(Boolean) || (l.length === 1 ? l[0] : null);
}

let lancementEnCours = null;
export const lancer = (dit, retest) => lancementEnCours || (lancementEnCours = _lancer(dit || (() => {}), retest).finally(() => { lancementEnCours = null; }));
async function _lancer(dit, retest) {
  dit('Recherche du PC');
  await actualiser();
  if (etat.phase === 'a-jumeler') throw new Error('Relie d\'abord ton PC.');
  if (etat.phase === 'injoignable') {
    if (!compagnon()) throw new Error("LM Studio ne répond pas. En connexion directe, c'est à toi de le lancer sur le PC.");
    if (!R.pc.mac.length) throw new Error("Le PC ne répond pas. Allume-le et vérifie que le compagnon tourne.");
    dit('Réveil du PC');
    const limite = Date.now() + 75000;
    for (let i = 0; Date.now() < limite && etat.phase === 'injoignable'; i++) {
      dit(`Réveil du PC (${Math.ceil((limite - Date.now()) / 1000)} s)`);
      if (i % 4 === 0) appel('wake', JSON.stringify(R.pc.mac), R.pc.hote);
      await sleep(1500);
      await actualiser();
    }
    if (etat.phase === 'injoignable') throw new Error("Le PC ne se réveille pas. Il est peut-être éteint, ou le réveil par le réseau n'est pas activé.");
  }
  if (etat.phase === 'pret' && !retest && (!R.modele || etat.charge.key === R.modele)) return etat;
  if (!compagnon()) throw new Error('Charge un modèle dans LM Studio sur le PC.');
  if (etat.phase !== 'occupe') {
    if (etat.phase === 'arrete' && !R.modele) { // on démarre d'abord le serveur pour connaître les modèles
      await json('POST', hote, '/start', {}, 10000);
      await attendre(dit);
    }
    const m = R.modele && etat.phase === 'arrete' ? { key: R.modele } : modeleCible();
    if (!m) {
      const e = new Error(etat.modeles.length ? 'Choisis le modèle à charger.' : "Aucun modèle n'est installé dans LM Studio.");
      e.choisir = true;
      throw e;
    }
    if (R.modele !== m.key) await garder({ modele: m.key });
    await json('POST', hote, '/start', { model: m.key, context: R.contexte, retest: !!retest }, 10000);
  }
  await attendre(dit);
  if (etat.phase !== 'pret') throw new Error('Le modèle ne s\'est pas chargé.');
  return etat;
}
async function attendre(dit) {
  let rate = 0;
  for (;;) {
    await sleep(900);
    await actualiser();
    if (etat.phase === 'injoignable') { if (++rate > 8) throw new Error('Connexion au PC perdue.'); continue; }
    rate = 0;
    if (!etat.tache) break;
    dit(etat.tache.text, etat.tache);
  }
  if (etat.echec) throw new Error(etat.echec);
}
export async function telecharger(c, dit) {
  await actualiser();
  if (etat.phase === 'injoignable') throw new Error('Le PC ne répond pas.');
  if (etat.phase !== 'occupe') await json('POST', hote, '/download', { model: c.url, quant: c.quant }, 10000);
  await attendre(dit || (() => {}));
  const m = etat.modeles.find(x => c.motif.test(x.key + ' ' + x.name));
  if (m) await garder({ modele: m.key });
  return m;
}
/** Demande au compagnon de chercher sa mise à jour (sans effet s'il est trop ancien). */
export const majCompagnon = () => json('POST', hote, '/update', {}, 5000).catch(() => {});
export async function liberer() { await json('POST', hote, '/stop', {}, 60000); await actualiser(); }
export const envoyerSauvegarde = texte => requete('PUT', base(hote) + '/backup', opt({ corps: texte, delai: 120000 }));
export const recupererSauvegarde = async () => (await requete('GET', base(hote) + '/backup', opt({ delai: 120000 }))).texte;

// Retire le raisonnement que certains modèles écrivent avant de répondre.
export function sansReflexion(t) {
  const f = t.lastIndexOf('</think>');
  if (f >= 0) t = t.slice(f + 8);
  const g = t.lastIndexOf('<channel|>');
  if (g >= 0) t = t.slice(g + 10);
  t = t.replace(/<think>[\s\S]*$/, '').replace(/<\|channel>[\s\S]*$/, '');
  // balise en train d'arriver : on attend la suite avant d'afficher
  const q = t.trimStart();
  if (q && ('<think>'.startsWith(q) || '<|channel>'.startsWith(q))) return '';
  return t.replace(/^\s+/, '');
}

export const DELAIS = { verifier: 15, entreMots: 30, premierMot: 120 }; // en secondes
let sansSchema = false;
let sansOptions = false; // vrai si ce LM Studio refuse les options de raisonnement
export async function discuter({ messages, max = 600, onTexte, onReflexion, signal, temperature, stop, intrus, onAttente, schema }) {
  if (!hote) await actualiser();
  const corps = {
    model: etat.charge ? etat.charge.loaded : R.modele, messages, stream: true, max_tokens: max + (R.reflexion && !schema ? 1500 : 0),
    temperature: temperature ?? R.creativite, top_p: R.topP, top_k: 40, min_p: 0.1, repeat_penalty: R.repetition,
  };
  if (stop) corps.stop = stop;
  if (schema && !sansSchema) corps.response_format = { type: 'json_schema', json_schema: { name: 'reponse', strict: true, schema } };
  if (!sansOptions) {
    corps.chat_template_kwargs = { enable_thinking: !!R.reflexion && !schema };
    if (!R.reflexion || schema) corps.reasoning_effort = 'none';
  }
  // Coupe-circuit : on arrête le modèle dès qu'un caractère d'un autre alphabet apparaît.
  const interne = new AbortController();
  const relais = () => interne.abort();
  if (signal) { if (signal.aborted) relais(); else signal.addEventListener('abort', relais); }
  let coupe = null;
  let tampon = '', brut = '', fin = '', reflechi = 0, erreur = '';
  // Garde : un PC qui se tait ne doit jamais laisser l'app attendre sans fin.
  let dernier = Date.now(), tic = dernier, debut = 0, morceaux = 0, bloque = '', verifie = 0;
  const vivant = () => { dernier = Date.now(); if (!debut) debut = dernier; morceaux++; };
  const garde = setInterval(async () => {
    const t = Date.now();
    if (t - tic > 5000) dernier = t; // l'app revient de l'arrière-plan : on laisse le temps au texte d'arriver
    tic = t;
    const s = Math.round((t - dernier) / 1000);
    onAttente && onAttente(s, !!debut);
    if (s > (debut ? DELAIS.entreMots : DELAIS.premierMot)) { bloque = 'Le modèle a cessé de répondre.'; interne.abort(); return; }
    if (s >= DELAIS.verifier && t - verifie > 10000) {
      verifie = t;
      await actualiser();
      if (coupe === null && !fini && ['injoignable', 'arrete', 'sans-modele'].includes(etat.phase)) {
        bloque = etat.phase === 'injoignable' ? 'Le PC ne répond plus. Il est peut-être en veille.' : "LM Studio s'est arrêté sur le PC.";
        interne.abort();
      }
    }
  }, 1000);
  let fini = false, complet = false;
  const lireFlux = morceau => {
    if (coupe !== null) return;
    tampon += morceau;
    let i;
    while ((i = tampon.indexOf('\n')) >= 0) {
      const l = tampon.slice(0, i).trim();
      tampon = tampon.slice(i + 1);
      if (!l.startsWith('data:')) continue;
      const d = l.slice(5).trim();
      if (d === '[DONE]') { complet = true; continue; }
      let j;
      try { j = JSON.parse(d); } catch { continue; }
      if (j.error) { erreur = j.error.message || String(j.error); continue; }
      const c = j.choices && j.choices[0];
      if (!c) continue;
      if (c.finish_reason) { fin = c.finish_reason; complet = true; }
      const r = c.delta && (c.delta.reasoning_content || c.delta.reasoning);
      if (r) { vivant(); reflechi += r.length; onReflexion && onReflexion(reflechi); }
      if (c.delta && c.delta.content) {
        vivant();
        brut += c.delta.content;
        const t = sansReflexion(brut);
        const i = t && intrus ? t.search(intrus) : -1;
        if (i >= 0) { coupe = t.slice(0, i); interne.abort(); return; }
        if (!t) { onReflexion && onReflexion(brut.length); } else onTexte && onTexte(t);
      }
    }
  };
  const chemin = (compagnon() ? '/lm' : '') + '/v1/chat/completions';
  try {
    await requete('POST', base(hote || R.pc.hote) + chemin, opt({ corps: JSON.stringify(corps), delai: 180000, onData: lireFlux, signal: interne.signal }));
  } catch (e) {
    if (coupe !== null && !(signal && signal.aborted)) return { texte: coupe, fin: 'intrus', reflechi };
    if (e.statut === 400 && schema && !sansSchema) { // ce LM Studio ne sait pas imposer un format : le prompt le décrit aussi
      sansSchema = true;
      return discuter({ messages, max, onTexte, onReflexion, signal, temperature, stop, intrus, onAttente, schema });
    }
    if (e.statut === 400 && !sansOptions) {
      sansOptions = true;
      return discuter({ messages, max, onTexte, onReflexion, signal, temperature, stop, intrus, onAttente, schema });
    }
    if (bloque && !(signal && signal.aborted)) {
      if (!sansReflexion(brut)) throw Object.assign(new Error(bloque), { bloque: true });
    } else if (e.name === 'AbortError') throw e;
    else if (!brut) { actualiser(); throw e instanceof ErreurHttp && e.statut ? e : new Error('Connexion au PC interrompue.'); }
    fin = 'coupure';
  } finally { fini = true; clearInterval(garde); signal && signal.removeEventListener('abort', relais); }
  if (coupe !== null) return { texte: coupe, fin: 'intrus', reflechi };
  if (!complet && !erreur) { // le flux s'est fermé avant la fin annoncée
    if (!sansReflexion(brut)) throw Object.assign(new Error('Connexion au PC interrompue.'), { bloque: true });
    fin = 'coupure';
  }
  const texte = sansReflexion(brut).trimEnd();
  if (!texte && erreur) throw new Error(erreur);
  if (!texte) throw new Error(reflechi || brut ? "Le modèle a réfléchi sans répondre. Coupe « Thinking » pour ce modèle dans LM Studio, ou allonge les réponses." : "Le modèle n'a rien répondu. Réessaie.");
  const duree = (dernier - debut) / 1000;
  return { texte, fin, reflechi, vitesse: morceaux > 30 && duree > 1 ? morceaux / duree : 0 };
}
