import * as db from './db.js';
import { $, h, btn, iconBtn, toast } from './util.js';
import { charger, R } from './etat.js';
import { accueil } from './nav.js';
import { appel, infos, on } from './natif.js';
import { actualiser, lancer, suivre, etat, majCompagnon } from './pc.js';
import './accueil.js';
import './fiche.js';
import './chat.js';
import './livres.js';
import './ordi.js';
import { appliquerLecture, sauverSurPc } from './reglages.js';

function bandeauMaj() {
  const i = infos();
  document.querySelector('.maj')?.remove();
  if (!i.pendingWeb && !i.pendingApk) return;
  const el = h('div.maj', null, h('span', null, i.pendingWeb ? 'Une nouvelle version est prête.' : 'Un nouveau moteur est prêt.'),
    btn(i.pendingWeb ? 'Recharger' : 'Installer', () => appel(i.pendingWeb ? 'reload' : 'installUpdate'), 'petit'), iconBtn('fermer', 'Plus tard', () => el.remove()));
  document.body.prepend(el);
}

async function sauvegardeDuJour() {
  if (!R.sauvegardeAuto || R.pc.mode === 'direct' || !['arrete', 'sans-modele', 'a-regler', 'pret'].includes(etat.phase)) return;
  const le = await db.kv('derniere-sauvegarde', 0);
  if (Date.now() - le < 20 * 36e5 || !((await db.tout('persos')).length + (await db.tout('livres')).length)) return;
  try { await sauverSurPc(); } catch { /* prochaine ouverture */ }
}

(async () => {
  try {
    await db.ouvrir();
    await charger();
    appliquerLecture();
    await accueil();
    appel('ready');
    on('update', bandeauMaj);
    on('install', m => toast(m, 7000));
    on('saved', ok => toast(ok ? 'Fichier enregistré.' : "Le fichier n'a pas pu être enregistré."));
    on('resume', () => actualiser());
    bandeauMaj();
    let fait = false;
    suivre(e => { if (!fait && !['inconnu', 'injoignable', 'a-jumeler'].includes(e.phase)) { fait = true; majCompagnon(); sauvegardeDuJour(); } });
    await actualiser();
    if (R.ouvertureAuto && ['arrete', 'sans-modele', 'a-regler', 'injoignable'].includes(etat.phase)) lancer().catch(() => {});
  } catch (e) {
    console.error(e);
    $('#app').replaceChildren(h('main.page', null, h('h1', null, 'Story Time ne démarre pas'), h('p', null, String(e.message || e)), btn('Réessayer', () => location.reload())));
  }
})();
