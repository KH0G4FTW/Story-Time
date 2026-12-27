// Lien avec le moteur Android (window.Android).
const A = window.Android;
const ecoute = {};
const vols = new Map();
let n = 0;

export const on = (nom, f) => ((ecoute[nom] = ecoute[nom] || []).push(f), () => { ecoute[nom] = ecoute[nom].filter(x => x !== f); });
window.__natif = (nom, data) => {
  if (nom === 'http') return vols.get(data.id)?.(data);
  (ecoute[nom] || []).forEach(f => f(data));
};
export const infos = () => { try { return JSON.parse(A.info()); } catch { return {}; } };
export const appel = (m, ...a) => { try { return A[m](...a); } catch (e) { console.warn('natif', m, e); } };

export class ErreurHttp extends Error {
  constructor(message, statut = 0, empreinte = '') { super(message); this.statut = statut; this.empreinte = empreinte; }
}

// Requête HTTP faite par Android. onData reçoit le texte au fil de l'eau.
export function requete(methode, url, { entetes = {}, corps = null, empreinte = null, delai = 15000, onData, signal } = {}) {
  return new Promise((ok, ko) => {
    const id = 'r' + ++n;
    let statut = 0, texte = '', vue = '';
    const fin = f => { vols.delete(id); signal && signal.removeEventListener('abort', stop); f(); };
    const stop = () => { appel('abort', id); fin(() => ko(new DOMException('Arrêté', 'AbortError'))); };
    if (signal && signal.aborted) return ko(new DOMException('Arrêté', 'AbortError'));
    signal && signal.addEventListener('abort', stop);
    vols.set(id, e => {
      if (e.pin) vue = e.pin;
      if (e.type === 'open') statut = e.value;
      else if (e.type === 'data') { if (onData && statut < 400) onData(e.value); else texte += e.value; }
      else if (e.type === 'end') fin(() => {
        if (statut < 400) return ok({ statut, texte, empreinte: vue });
        let m = '';
        try { const j = JSON.parse(texte); m = j.error?.message || j.error || ''; } catch { /* réponse sans détail */ }
        ko(new ErreurHttp(typeof m === 'string' && m ? m : 'Réponse ' + statut, statut));
      });
      else fin(() => ko(e.type === 'abort' ? new DOMException('Arrêté', 'AbortError') : new ErreurHttp(e.value, 0, vue)));
    });
    A.request(id, methode, url, JSON.stringify(entetes), corps, empreinte, delai);
  });
}
