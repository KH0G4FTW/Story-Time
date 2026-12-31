// Réglages de l'app, gardés en mémoire et enregistrés à chaque changement.
import * as db from './db.js';

export const DEFAUTS = {
  modele: '', contexte: 16384, longueur: 'moyen', creativite: 0.8, topP: 0.9, repetition: 1, version: 2,
  personne: '3', reflexion: false, taille: 18, parole: '#ffd76a', didascalie: '#c9b0c4', voix: '', vitesse: 1, ton: 1, lectureAuto: false, sauvegardeAuto: true,
  profil: '', ouvertureAuto: false, onglet: 'persos',
  aventure: { taille: 'court', danger: 'equilibre', heros: 'profil', regles: { inventaire: false, indices: false, vie: false, des: false } },
  pc: { mode: 'compagnon', hote: '192.168.1.10', port: 3335, distant: '', jeton: '', empreinte: '', mac: [], nom: '', portDirect: 1234, cle: '' },
};
export let R = structuredClone(DEFAUTS);
export async function charger() {
  const s = await db.kv('reglages', {});
  // Version 2 : tirage plus strict. Les anciens réglages laissaient passer des mots étrangers ou collés.
  if (Object.keys(s).length && !(s.version >= 2)) {
    if (s.creativite === 0.9) s.creativite = DEFAUTS.creativite;
    if (s.repetition === 1.05) s.repetition = DEFAUTS.repetition;
    if (s.topP === 0.95) s.topP = DEFAUTS.topP;
    s.version = 2;
  }
  R = { ...structuredClone(DEFAUTS), ...s, pc: { ...DEFAUTS.pc, ...(s.pc || {}) } };
}
export const garder = o => { if (o) Object.assign(R, o); return db.setKv('reglages', R); };
