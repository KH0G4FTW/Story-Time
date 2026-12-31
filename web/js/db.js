// Stockage local (IndexedDB). Les messages sont à part : ouvrir une longue histoire reste instantané.
import { uid } from './util.js';

const STORES = ['persos', 'profils', 'histoires', 'messages'];
// Les livres-jeux vivent dans leur propre base : une version plus ancienne de l'app peut l'ignorer sans casser.
const LIVRES = ['livres', 'pages'];
let db, dbl;
const p = r => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

export async function ouvrir() {
  const r = indexedDB.open('storytime', 1);
  r.onupgradeneeded = () => {
    for (const s of STORES) r.result.createObjectStore(s, { keyPath: 'id' });
    r.result.createObjectStore('kv');
    r.transaction.objectStore('messages').createIndex('histoire', ['histoire', 'rang']);
    r.transaction.objectStore('histoires').createIndex('perso', 'perso');
  };
  db = await p(r);
  const l = indexedDB.open('storytime-livres', 1);
  l.onupgradeneeded = () => {
    for (const s of LIVRES) l.result.createObjectStore(s, { keyPath: 'id' });
    l.transaction.objectStore('pages').createIndex('livre', 'livre');
  };
  dbl = await p(l);
  navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {});
}
const st = (s, m = 'readonly') => (LIVRES.includes(s) ? dbl : db).transaction(s, m).objectStore(s);
export const tout = s => p(st(s).getAll());
export const lire = (s, id) => p(st(s).get(id));
export const poser = async (s, o) => { if (!o.id) o.id = uid(); await p(st(s, 'readwrite').put(o)); return o; };
export const oter = (s, id) => p(st(s, 'readwrite').delete(id));
export const kv = async (k, d) => { const v = await p(st('kv').get(k)); return v === undefined ? d : v; };
export const setKv = (k, v) => p(st('kv', 'readwrite').put(v, k));

const borne = id => IDBKeyRange.bound([id, -Infinity], [id, Infinity]);
export const messages = id => p(st('messages').index('histoire').getAll(borne(id)));
export const histoiresDe = id => p(st('histoires').index('perso').getAll(id));

export const pagesDe = id => p(st('pages').index('livre').getAll(id));
export async function oterLivre(id) {
  const t = dbl.transaction(LIVRES, 'readwrite');
  t.objectStore('livres').delete(id);
  for (const k of await p(t.objectStore('pages').index('livre').getAllKeys(id))) t.objectStore('pages').delete(k);
  return new Promise((ok, ko) => { t.oncomplete = ok; t.onerror = () => ko(t.error); });
}

export async function oterHistoire(id) {
  const t = db.transaction(['messages', 'histoires'], 'readwrite');
  t.objectStore('histoires').delete(id);
  for (const k of await p(t.objectStore('messages').index('histoire').getAllKeys(borne(id)))) t.objectStore('messages').delete(k);
  return new Promise((ok, ko) => { t.oncomplete = ok; t.onerror = () => ko(t.error); });
}
export async function oterPerso(id) {
  for (const x of await histoiresDe(id)) await oterHistoire(x.id);
  await oter('persos', id);
}

export async function exporter() {
  const o = { app: 'storytime', v: 1, le: new Date().toISOString() };
  for (const s of [...STORES, ...LIVRES]) o[s] = await tout(s);
  const r = { ...(await kv('reglages', {})) };
  delete r.pc; // les clés d'accès au PC restent sur le téléphone
  o.reglages = r;
  return JSON.stringify(o);
}
export async function restaurer(texte) {
  const o = JSON.parse(texte);
  if (o.app !== 'storytime') throw new Error("Ce fichier n'est pas une sauvegarde Story Time.");
  const t = db.transaction(STORES, 'readwrite');
  for (const s of STORES) for (const x of o[s] || []) t.objectStore(s).put(x);
  await new Promise((ok, ko) => { t.oncomplete = ok; t.onerror = () => ko(t.error); });
  const l = dbl.transaction(LIVRES, 'readwrite');
  for (const s of LIVRES) for (const x of o[s] || []) l.objectStore(s).put(x);
  await new Promise((ok, ko) => { l.oncomplete = ok; l.onerror = () => ko(l.error); });
  return { persos: (o.persos || []).length, livres: (o.livres || []).length };
}
