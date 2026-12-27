import * as db from './db.js';
import { h, icon, iconBtn, btn, menu, sheet, confirmer, toast, autosize, nomComplet, portrait, uid } from './util.js';
import { aller, retour, declarer } from './nav.js';
import { champ, choix } from './champs.js';
import { R } from './etat.js';
import { appel, on } from './natif.js';
import { etat, lancer, actualiser, discuter } from './pc.js';
import { bandeauPc, nouvelleHistoire, listeHistoires } from './accueil.js';
import * as recit from './recit.js';

const PAGE = 40;

declarer('chat', async ({ id }) => {
  const s = await db.lire('histoires', id);
  const c = await db.lire('persos', s.perso);
  const lireProfil = async () => (await db.lire('profils', s.profil || R.profil || '-')) || (await db.lire('profils', R.profil || '-')) || {};
  let u = await lireProfil();
  let msgs = await db.messages(id);
  let ctrl = null, affiches = PAGE, choisi = null, narration = false, erreur = '', lu = null, vivant = true;
  let resumeCtrl = null, relance = {}, ralentiDit = false;
  const nom = c.prenom || c.nom;
  const ctx = () => (etat.charge && etat.charge.context) || R.contexte;

  // ---------------------------------------------------------- en-tête
  const sous = h('span.sous');
  const direSous = t => { sous.textContent = t || ''; };
  const pc = bandeauPc({ discret: true });
  const tete = h('header.tete.chat-tete', null, iconBtn('retour', 'Retour', retour),
    h('button.qui', { type: 'button', onclick: () => direction() }, h('div.vignette', null, portrait(c)), h('span', null, h('b', null, nomComplet(c)), sous)),
    iconBtn('points', "Options de l'histoire", () => options()));

  // ---------------------------------------------------------- messages
  const fil = h('div.fil');
  const noeuds = new Map();
  const defile = h('div.defile', { onclick: e => { if (e.target === fil || e.target === defile) choisir(null); } }, fil);
  // L'écran suit l'écriture tant que tu restes en bas. Dès que tu remontes, il ne bouge plus,
  // jusqu'à ce que tu reviennes en bas ou que tu touches la flèche.
  let suit = true, doigt = false, haut = 0;
  const reste = () => defile.scrollHeight - defile.scrollTop - defile.clientHeight;
  const descendre = () => { suit = true; defile.scrollTop = defile.scrollHeight; haut = defile.scrollTop; fleche(); };
  const suivreTexte = () => { if (suit && !doigt) descendre(); else fleche(); };
  const versBas = iconBtn('bas', 'Revenir en bas', () => descendre(), 'vers-bas');
  const fleche = () => { versBas.hidden = suit || reste() < 60; };
  versBas.hidden = true;
  defile.addEventListener('scroll', () => {
    const t = defile.scrollTop, r = reste();
    if (t < haut - 1 && r > 2) suit = false;
    else if (t > haut && r < 24) suit = true;
    haut = t;
    fleche();
  }, { passive: true });
  // Le texte touché peut être redessiné pendant le geste : on écoute la fin du geste sur lui directement.
  defile.addEventListener('touchstart', e => {
    doigt = true;
    const lever = x => { if (x.touches.length) return; doigt = false; e.target.removeEventListener('touchend', lever); e.target.removeEventListener('touchcancel', lever); };
    e.target.addEventListener('touchend', lever);
    e.target.addEventListener('touchcancel', lever);
  }, { passive: true });

  const frontispice = () => h('section.frontispice', null, h('div.fenetre', null, portrait(c)), h('h2', null, nomComplet(c)), s.scene && h('p', null, recit.remplir(s.scene, c, u)));

  function noeud(m) {
    let e = noeuds.get(m.id);
    if (!e) {
      e = h('article.msg', { class: m.role });
      e.texte = h('div.texte', { onclick: () => { if (!String(getSelection())) choisir(choisi === m.id ? null : m.id); } });
      e.outils = h('div.outils');
      e.append(e.texte, e.outils);
      noeuds.set(m.id, e);
    }
    return e;
  }
  function peindre(m) {
    const e = noeud(m), dernier = msgs[msgs.length - 1] === m, ecrit = ctrl && ctrl.cible === m;
    const t = recit.texteDe(m);
    e.texte.innerHTML = t ? recit.enHtml(recit.remplir(t, c, u)) : '<p class="attente"><span></span><span></span><span></span></p>';
    e.classList.toggle('choisi', choisi === m.id);
    e.classList.toggle('ecrit', !!ecrit);
    e.outils.replaceChildren(...(ecrit ? [] : [
      m.role === 'perso' && (dernier || m.variantes.length > 1 && choisi === m.id) && h('div', null, variantes(m, dernier)),
      choisi === m.id && h('div', null, actions(m))].filter(Boolean)));
    return e;
  }
  const variantes = (m, dernier) => [
    m.variantes.length > 1 && iconBtn('gauche', 'Version précédente', () => tourner(m, -1)),
    m.variantes.length > 1 && h('span.compte', null, `${(m.v || 0) + 1}/${m.variantes.length}`),
    m.variantes.length > 1 && iconBtn('droite', 'Version suivante', () => tourner(m, 1)),
    dernier && iconBtn('refaire', 'Autre version', () => generer({ variante: m })),
    dernier && m.coupe && h('button.lien', { type: 'button', onclick: () => generer({ suite: m }) }, 'Finir la réponse'),
  ].filter(Boolean);
  const actions = m => [
    iconBtn(lu === m.id ? 'stop' : 'voix', lu === m.id ? 'Arrêter la lecture' : 'Lire à voix haute', () => lire(m)),
    iconBtn('retenir', 'Retenir', () => retenir()),
    iconBtn('crayon', 'Modifier', () => modifier(m)),
    m.role === 'perso' && iconBtn('etincelle', 'Corriger le français', () => corriger(m)),
    iconBtn('copier', 'Copier', async () => { try { await navigator.clipboard.writeText(recit.texteDe(m)); toast('Copié.'); } catch { toast('Copie impossible.'); } }),
    iconBtn('branche', "Repartir d'ici", () => brancher(m)),
    iconBtn('poubelle', 'Supprimer', () => supprimer(m)),
  ].filter(Boolean);
  function rendre() {
    const debut = Math.max(0, msgs.length - affiches);
    fil.replaceChildren(
      ...(debut ? [btn('Voir plus haut', () => { const a = defile.scrollHeight; affiches += PAGE; rendre(); defile.scrollTop += defile.scrollHeight - a; }, 'calme petit')] : [frontispice()]),
      ...msgs.slice(debut).map(peindre),
      ...(erreur ? [h('div.erreur', null, h('p', null, erreur), btn('Réessayer', () => generer(relance), 'petit', 'refaire'))] : []));
    boutonEnvoi();
  }
  function choisir(x) {
    const a = choisi;
    choisi = x;
    for (const k of [a, x]) { const m = msgs.find(y => y.id === k); if (m) peindre(m); }
    if (x && msgs[msgs.length - 1]?.id === x) descendre();
  }
  const garder = m => db.poser('messages', m);
  async function toucher() {
    s.majLe = Date.now();
    const d = msgs[msgs.length - 1];
    s.apercu = d ? recit.remplir(recit.texteDe(d), c, u).replace(/[*_]/g, '').replace(/\s+/g, ' ').slice(0, 90) : '';
    await db.poser('histoires', s);
  }
  async function tourner(m, k) { if (ctrl) return; m.v = ((m.v || 0) + k + m.variantes.length) % m.variantes.length; m.coupe = false; await garder(m); peindre(m); toucher(); }

  // ---------------------------------------------------------- génération
  async function generer({ variante, suite }) {
    if (ctrl) return;
    resumeCtrl && resumeCtrl.abort();
    erreur = '';
    relance = { variante, suite };
    const mien = ctrl = new AbortController();
    boutonEnvoi();
    if (etat.phase !== 'pret') {
      try {
        rendre(); direSous('Préparation du PC');
        await lancer(t => direSous(t));
      } catch (e) {
        ctrl = null; direSous('');
        if (!vivant) return;
        if (e.choisir) { aller('pc'); return; }
        erreur = e.message; rendre(); descendre();
        return;
      }
      if (mien.signal.aborted) { ctrl = null; direSous(''); rendre(); return; }
    }
    let m = variante || suite, base = msgs, prefixe = '', avant = '';
    if (variante) {
      base = msgs.slice(0, msgs.indexOf(m));
      m.variantes.push(''); m.v = m.variantes.length - 1;
    } else if (suite) {
      avant = recit.texteDe(m).trimEnd();
      prefixe = recit.reculer(avant); // on repart d'une phrase entière, pas d'un mot coupé
    } else {
      m = { id: uid(), histoire: id, rang: (msgs[msgs.length - 1]?.rang ?? -1) + 1, role: 'perso', variantes: [''], v: 0, le: Date.now() };
      msgs.push(m);
      base = msgs.slice(0, -1);
    }
    m.coupe = false;
    mien.cible = m;
    choisi = null;
    rendre(); descendre();
    direSous('écrit');
    appel('keepAwake', true);
    const colle = t => recit.coller(prefixe, t);
    let image = 0, dernierTexte = '';
    const peu = () => { image = 0; if (!vivant) return; m.variantes[m.v] = dernierTexte; peindre(m); suivreTexte(); };
    const toi = u.prenom || u.nom;
    try {
      let r, etrangers = 0, coupures = 0, finir = false;
      for (;;) {
        // prefixe non vide : le modèle doit voir son propre début avant de le poursuivre
        const vus = prefixe ? [...msgs.slice(0, msgs.indexOf(m)), { ...m, variantes: [prefixe], v: 0 }] : base;
        const messages = recit.construire(c, u, s, vus, ctx(), { fin: prefixe ? recit.reprise(prefixe, finir) : undefined });
        const filtre = recit.intrus(messages);
        try {
          r = await discuter({
            messages, max: finir ? 260 : recit.LONGUEURS[R.longueur].max, signal: mien.signal, stop: toi ? [`\n${toi} :`, `\n${toi}:`] : undefined,
            intrus: etrangers < 3 ? filtre : null,
            onTexte: t => { dernierTexte = colle(t); if (!image) image = requestAnimationFrame(peu); direSous('écrit'); },
            onReflexion: () => direSous('réfléchit'),
            onAttente: (sec, commence) => { if (sec >= (commence ? 5 : 3)) direSous(commence ? `attend le PC (${sec} s)` : `lit l'histoire (${sec} s)`); },
          });
        } catch (e) {
          // Aucun mot reçu : une seconde chance, en remettant le PC en route s'il s'est endormi.
          if (!e.bloque || coupures++) throw e;
          direSous('Reconnexion au PC');
          await actualiser();
          if (etat.phase !== 'pret') await lancer(t => direSous(t));
          if (mien.signal.aborted) throw new DOMException('Arrêté', 'AbortError');
          continue;
        }
        if (r.fin === 'intrus') { // mot d'un autre alphabet : retour à la phrase d'avant
          etrangers++;
          prefixe = recit.reculer(colle(r.texte));
          direSous('se reprend');
        } else if (r.fin === 'coupure' && coupures++ < 2) { // connexion perdue en route
          prefixe = recit.reculer(colle(r.texte));
          direSous('Reconnexion au PC');
          await actualiser();
          if (etat.phase !== 'pret') await lancer(t => direSous(t));
          if (mien.signal.aborted) throw new DOMException('Arrêté', 'AbortError');
        } else if (r.fin === 'length' && !finir) { // trop long : le modèle conclut tout seul
          finir = true;
          prefixe = recit.reculer(colle(r.texte));
        } else break;
        dernierTexte = prefixe;
        if (!image) image = requestAnimationFrame(peu);
      }
      let texte = colle(r.texte);
      if (etrangers >= 3) { const f = recit.intrus([{ content: '' }]); texte = texte.replace(new RegExp(f.source + '+', 'gu'), ''); }
      m.variantes[m.v] = r.fin === 'length' ? recit.clore(texte) : texte;
      m.coupe = r.fin === 'coupure';
      if (r.vitesse && r.vitesse < 4 && !ralentiDit) { ralentiDit = true; toast('Le modèle tourne au ralenti. Un jeu ou ComfyUI occupe peut-être ta carte graphique.', 6000); }
    } catch (e) {
      if (dernierTexte && dernierTexte.length >= avant.length) m.variantes[m.v] = dernierTexte;
      else if (suite) m.variantes[m.v] = avant;
      else if (variante) { m.variantes.pop(); m.v = Math.max(0, m.variantes.length - 1); } else msgs.pop();
      if (dernierTexte || suite) { m.coupe = true; relance = { suite: m }; }
      if (e.name !== 'AbortError') erreur = e.message;
    }
    cancelAnimationFrame(image);
    ctrl = null;
    appel('keepAwake', false);
    if (msgs.includes(m)) await garder(m);
    await toucher();
    if (!vivant) return;
    direSous('');
    rendre();
    suivreTexte();
    if (erreur && !suit) toast(erreur, 5000);
    if (!erreur && msgs.includes(m)) {
      appel('haptic', 12);
      if (R.lectureAuto && !document.hidden) lire(m);
      resumer();
    }
  }

  async function resumer(force) {
    if (resumeCtrl || ctrl) return false;
    const bloc = force ? msgs.filter(m => m.rang > (s.memoire?.jusqua ?? -1)).slice(0, -2) : recit.aResumer(s, msgs, ctx(), c, u);
    if (!bloc || !bloc.length) return false;
    const k = resumeCtrl = new AbortController();
    direSous('met en mémoire');
    try {
      const r = await discuter({ messages: recit.promptResume(c, u, s, bloc), max: 900, temperature: .3, signal: k.signal });
      if (r.fin !== 'coupure') {
        s.memoire = { texte: r.texte, jusqua: bloc[bloc.length - 1].rang };
        await db.poser('histoires', s);
      }
    } catch { /* on réessaiera après la prochaine réponse */ }
    resumeCtrl = null;
    if (vivant && !ctrl) direSous('');
    return true;
  }

  // ---------------------------------------------------------- saisie
  const zone = autosize(h('textarea', { rows: 1, placeholder: 'Ta réplique', 'aria-label': 'Ta réplique', oninput: () => boutonEnvoi(), onfocus: () => setTimeout(suivreTexte, 250) }));
  const envoi = iconBtn('envoyer', 'Envoyer', () => {
    if (ctrl) { ctrl.abort(); return; }
    const t = zone.value.trim();
    if (!t) { generer({}); return; }
    envoyer(t);
  }, 'envoi');
  function boutonEnvoi() {
    const [ic, l] = ctrl ? ['stop', 'Arrêter'] : zone.value.trim() ? ['envoyer', 'Envoyer'] : ['suite', msgs.length ? 'Laisser continuer' : "Ouvrir l'histoire"];
    envoi.replaceChildren(icon(ic));
    envoi.title = l; envoi.setAttribute('aria-label', l);
  }
  async function envoyer(t) {
    const m = { id: uid(), histoire: id, rang: (msgs[msgs.length - 1]?.rang ?? -1) + 1, role: narration ? 'narration' : 'joueur', variantes: [t], v: 0, le: Date.now() };
    msgs.push(m);
    zone.value = ''; zone.dispatchEvent(new Event('input'));
    if (narration) basculerNarration();
    db.setKv('brouillon-' + id, '');
    rendre(); descendre();
    await garder(m);
    await toucher();
    generer({});
  }
  const entourer = (a, b) => {
    const { selectionStart: i, selectionEnd: j, value: v } = zone;
    zone.value = v.slice(0, i) + a + v.slice(i, j) + b + v.slice(j);
    zone.focus();
    const p = i === j ? i + a.length : j + a.length + b.length;
    zone.setSelectionRange(p, p);
    zone.dispatchEvent(new Event('input'));
  };
  const bNarr = h('button.puce', { type: 'button', 'aria-pressed': 'false', onclick: () => basculerNarration() }, 'Narration');
  function basculerNarration() {
    narration = !narration;
    bNarr.setAttribute('aria-pressed', String(narration));
    zone.placeholder = narration ? 'Un évènement : la pluie cesse, quelqu\'un entre' : 'Ta réplique';
  }
  const barre = h('div.saisie', null,
    h('div.puces', { onmousedown: e => e.preventDefault() },
      h('button.puce', { type: 'button', onclick: () => entourer('*', '*') }, h('i', null, 'Action')),
      h('button.puce', { type: 'button', onclick: () => entourer('« ', ' »') }, '« Parole »'),
      bNarr, h('button.puce', { type: 'button', onclick: () => idees() }, 'Des idées')),
    h('div.ligne', null, zone, envoi));

  async function idees() {
    if (ctrl) return;
    if (!msgs.length) { toast("Ouvre d'abord l'histoire."); return; }
    const k = new AbortController();
    resumeCtrl && resumeCtrl.abort();
    const corps = h('div', null, h('p.aide', null, 'Le modèle cherche trois pistes.'));
    const fermer = sheet('Que faire ensuite ?', corps, { onclose: () => k.abort() });
    try {
      if (etat.phase !== 'pret') await lancer(t => { corps.firstChild.textContent = t; });
      const { texte } = await discuter({ messages: recit.construire(c, u, s, msgs, ctx(), { fin: recit.IDEES(c, u) }), max: 400, signal: k.signal });
      const l = recit.lireIdees(texte);
      if (!l.length) throw new Error('Pas de piste cette fois. Réessaie.');
      corps.replaceChildren(h('div.idees', null, l.map(t => h('button', { type: 'button', html: recit.enHtml(t), onclick: () => { fermer(); zone.value = t; zone.dispatchEvent(new Event('input')); zone.focus(); } }))));
    } catch (e) { if (e.name !== 'AbortError') corps.replaceChildren(h('p', null, e.message)); }
  }

  // ---------------------------------------------------------- actions sur un message
  function lire(m) {
    if (lu) { appel('hush'); const a = msgs.find(x => x.id === lu), meme = lu === m.id; lu = null; if (a) peindre(a); if (meme) return; }
    lu = m.id; peindre(m);
    appel('speak', recit.pourLaVoix(recit.remplir(recit.texteDe(m), c, u)), R.voix || '', R.vitesse, R.ton);
  }
  const finVoix = on('speech', v => { const a = msgs.find(x => x.id === lu); lu = null; if (a) peindre(a); if (v === 'error') toast("La voix du téléphone n'est pas disponible en français."); });

  function modifier(m) {
    const o = { t: recit.texteDe(m) };
    sheet('Modifier le message', close => [champ(o, 't', 'Texte', { lignes: 6 }), h('div.rang', null, btn('Annuler', close, 'calme'), btn('Enregistrer', async () => {
      if (!o.t.trim()) { toast('Le message est vide. Utilise Supprimer pour le retirer.'); return; }
      m.variantes[m.v || 0] = o.t.trim(); m.coupe = false;
      await garder(m); await toucher(); peindre(m); close();
    }))]);
  }
  // Relecture par le modèle : le texte corrigé devient une version de plus, l'original reste accessible.
  async function corriger(m) {
    if (ctrl) return;
    resumeCtrl && resumeCtrl.abort();
    const mien = ctrl = new AbortController(), t = recit.texteDe(m);
    boutonEnvoi(); direSous('relit le texte');
    try {
      if (etat.phase !== 'pret') await lancer(x => direSous(x));
      const messages = recit.promptCorrection(t);
      const r = await discuter({ messages, max: Math.ceil(t.length / 2) + 200, temperature: .1, signal: mien.signal });
      const n = r.texte.trim();
      if (n === t.trim()) toast('Rien à corriger.');
      else if (r.fin === 'length' || r.fin === 'coupure' || n.length < t.length * .7 || n.length > t.length * 1.3) toast("La correction s'éloignait trop du texte. Touche le crayon pour corriger à la main.", 5000);
      else {
        m.variantes.splice((m.v || 0) + 1, 0, n); m.v = (m.v || 0) + 1;
        await garder(m); await toucher();
        toast("Texte corrigé. L'original reste dans les versions.");
      }
    } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
    ctrl = null;
    if (!vivant) return;
    direSous(''); rendre();
  }
  function supprimer(m) {
    if (ctrl) return;
    const i = msgs.indexOf(m), apres = msgs.length - 1 - i;
    const retirer = async l => {
      for (const x of l) { await db.oter('messages', x.id); noeuds.delete(x.id); }
      msgs = msgs.filter(x => !l.includes(x));
      choisi = null;
      const d = msgs[msgs.length - 1]?.rang ?? -1;
      if ((s.memoire?.jusqua ?? -1) > d) { s.memoire.jusqua = d; toast('Relis la mémoire : elle parle peut-être de ce que tu viens d\'effacer.'); }
      await toucher(); rendre();
    };
    if (!apres) confirmer('Supprimer ce message ?', 'Il sera effacé de l\'histoire.', 'Supprimer').then(v => v && retirer([m]));
    else menu('Supprimer', [['poubelle', 'Seulement ce message', () => retirer([m])], ['poubelle', `Ce message et ${apres > 1 ? `les ${apres} suivants` : 'le suivant'}`, () => retirer(msgs.slice(i)), 'danger']]);
  }
  async function brancher(m) {
    const n = await db.poser('histoires', { ...structuredClone(s), id: uid(), titre: (s.titre || 'Histoire') + ' (bis)', creeLe: Date.now(), majLe: Date.now() });
    if (n.memoire && n.memoire.jusqua > m.rang) n.memoire = { texte: '', jusqua: -1 };
    for (const x of msgs.slice(0, msgs.indexOf(m) + 1)) await db.poser('messages', { ...structuredClone(x), id: uid(), histoire: n.id });
    await db.poser('histoires', n);
    toast("Nouvelle branche. L'original est conservé.");
    aller('chat', { id: n.id }, { remplacer: true });
  }
  function retenir() {
    s.faits = (s.faits || '').trimEnd() + (s.faits ? '\n' : '') + '- ';
    direction('faits');
  }

  // ---------------------------------------------------------- direction de l'histoire
  async function direction(vers) {
    const profils = await db.tout('profils');
    const o = { ...s, mem: s.memoire?.texte || '' };
    const poids = recit.construire(c, u, s, msgs, ctx()).reduce((n, m) => n + recit.jetons(m.content), 0);
    const cf = champ(o, 'faits', 'À ne jamais oublier', { lignes: 3, aide: "- Il m'a promis de m'emmener à l'île\n- Je suis blessé à la main" });
    const mem = champ(o, 'mem', 'Mémoire', { lignes: 5, aide: "Se remplit toute seule quand l'histoire devient longue" });
    sheet("Direction de l'histoire", close => [
      champ(o, 'consigne', 'Consigne du moment', { lignes: 2, aide: 'Ralentis, tension qui monte, un orage approche' }),
      cf, mem,
      msgs.length > 6 && btn('Résumer maintenant', async e => {
        const b = e.currentTarget; b.disabled = true; b.lastChild.textContent = 'Résumé en cours';
        const ok = etat.phase === 'pret' && await resumer(true);
        o.mem = s.memoire.texte; mem.maj(); b.disabled = false; b.lastChild.textContent = ok ? 'Résumé à jour' : 'Rien à résumer pour le moment';
      }, 'calme petit'),
      champ(o, 'scene', 'Situation de départ', { lignes: 2 }), champ(o, 'titre', "Titre de l'histoire"),
      profils.length > 1 && choix('Tu joues', [['', 'Par défaut'], ...profils.map(p => [p.id, nomComplet(p)])], o.profil || '', v => { o.profil = v; }),
      h('p.aide', null, `Mémoire vive du modèle : environ ${Math.min(100, Math.round(poids / ctx() * 100))} % utilisée.`),
      h('div.pied', null, btn('Enregistrer', async () => {
        Object.assign(s, { consigne: o.consigne, faits: (o.faits || '').replace(/\n?-\s*$/, ''), scene: o.scene, titre: o.titre, profil: o.profil, memoire: { ...s.memoire, texte: o.mem } });
        await db.poser('histoires', s);
        u = await lireProfil();
        rendre(); close(); toast('Enregistré.');
      }, 'large', 'coche'))], { onclose: () => { s.faits = (s.faits || '').replace(/\n?-\s*$/, ''); } });
    if (vers === 'faits') { const t = cf.querySelector('textarea'); setTimeout(() => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.scrollIntoView({ block: 'center' }); }, 60); }
  }
  async function options() {
    const l = (await db.histoiresDe(c.id)).sort((a, b) => b.majLe - a.majLe);
    menu(s.titre || nomComplet(c), [
      ['etincelle', "Direction de l'histoire", () => direction()],
      ['crayon', 'Modifier la fiche', () => aller('fiche', { id: c.id })],
      ['plus', 'Nouvelle histoire', async () => aller('chat', { id: (await nouvelleHistoire(c)).id }, { remplacer: true })],
      l.length > 1 && ['livre', `Ses histoires (${l.length})`, () => listeHistoires(c, l)],
      msgs.length && ['telecharger', 'Exporter le texte', () => {
        const t = `${nomComplet(c)}\n${s.titre || ''}\n\n${s.scene ? recit.remplir(s.scene, c, u) + '\n\n' : ''}` + msgs.map(m => `${m.role === 'perso' ? nom : m.role === 'narration' ? 'Narration' : u.prenom || 'Moi'}\n${recit.remplir(recit.texteDe(m), c, u)}`).join('\n\n');
        import('./cartes.js').then(x => appel('save', (s.titre || 'Histoire avec ' + nom).replace(/[^\p{L}\d ._-]/gu, '') + '.txt', 'text/plain', x.enBase64(t)));
      }],
      ['poubelle', "Supprimer l'histoire", async () => {
        if (!await confirmer("Supprimer l'histoire ?", 'Tous ses messages seront effacés du téléphone.', 'Supprimer')) return;
        ctrl && ctrl.abort(); await db.oterHistoire(id); retour();
      }, 'danger'],
    ]);
  }

  zone.value = await db.kv('brouillon-' + id, '');
  const el = h('main.chat', null, tete, pc.el, h('div.pages', null, defile, versBas), barre);
  const finRepli = (() => { const v = window.visualViewport; if (!v) return () => {}; let av = v.height; const f = () => { if (v.height < av - 80) suivreTexte(); av = v.height; }; v.addEventListener('resize', f); return () => v.removeEventListener('resize', f); })();
  return {
    el,
    apres: () => {
      rendre(); descendre(); boutonEnvoi();
      zone.dispatchEvent(new Event('input'));
      // Première ouverture d'une histoire sans première réplique : le personnage entre en scène.
      if (!msgs.length) generer({}); else actualiser();
    },
    fin: () => { vivant = false; ctrl && ctrl.abort(); resumeCtrl && resumeCtrl.abort(); pc.fin(); finVoix(); finRepli(); appel('hush'); appel('keepAwake', false); db.setKv('brouillon-' + id, zone.value); },
  };
});
