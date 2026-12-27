// Navigation : une pile de vues, le bouton retour d'Android dépile.
import { $, closeTopSheet, closeAllSheets } from './util.js';
const vues = {};
const pile = [];
let active = null, tour = 0;
export const declarer = (nom, f) => { vues[nom] = f; };

async function montrer() {
  const t = ++tour, { nom, params } = pile[pile.length - 1];
  const v = await vues[nom](params || {});
  if (t !== tour) { v.fin && v.fin(); return; }
  if (active && active.fin) active.fin();
  active = v;
  $('#app').replaceChildren(v.el);
  v.apres && v.apres();
}
export function aller(nom, params, { remplacer } = {}) {
  closeAllSheets();
  if (remplacer) pile.pop();
  pile.push({ nom, params });
  return montrer();
}
export async function retour() {
  if (closeTopSheet()) return true;
  if (active && active.avantRetour && await active.avantRetour() === false) return true;
  if (pile.length < 2) return false;
  pile.pop();
  montrer();
  return true;
}
export const accueil = () => { closeAllSheets(); pile.length = 0; pile.push({ nom: 'accueil' }); return montrer(); };
export const rafraichir = () => montrer();
window.__retour = () => {
  if (closeTopSheet()) return true;
  if (pile.length < 2) return false;
  retour();
  return true;
};
